import {
  ArrowDownAZ,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileSpreadsheet,
  Link2,
  Lock,
  Plus,
  Settings2,
  Shuffle,
  Sparkles,
  Unlock,
  UploadCloud,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { computeAutoAssignPlan, type AutoAssignTeamOutput, type GroupingMethod } from '../lib/autoAssign.ts';
import {
  approveClassJoinRequestsBatch,
  createClass,
  createClassTask,
  createClassTeam,
  deleteClassTask,
  executeAutoAssign,
  joinClassTeamTransactional,
  leaveClass,
  leaveClassTeamTransactional,
  rejectClassJoinRequest,
  toggleTeamLock,
  updateClassAiAutoApproval,
  updateClassRules,
} from '../lib/classroomService.ts';
import { db } from '../lib/firebase.ts';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors.ts';
import { formatDeadlineCountdown, parseDeadlineEndMs } from '../lib/notificationService.ts';
import {
  saveSharedQuestionAttachment,
  updateClassTask,
} from '../lib/taskQuestionService.ts';
import {
  DEFAULT_GRADING_ENGINE,
  toGradingEngineSnapshot,
  updateClassTaskGradingEngine,
} from '../lib/gradingEngineService.ts';
import type {
  ClassEnrollment,
  ClassJoinRequest,
  ClassRecord,
  ClassTask,
  ClassTeam,
  GradingEngine,
  RemainderMode,
  UserClassJoinRequest,
  UserWorkspaceJoinRequest,
} from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';
import { ClassTasksSection } from './tasks/ClassTasksSection.tsx';
import { TaskDetailModal } from './tasks/TaskDetailModal.tsx';
import { TaskFormModal, type TaskFormSubmitValues } from './tasks/TaskFormModal.tsx';

interface ClassesViewProps {
  currentUid: string;
  displayName: string;
  avatarUrl: string;
  isGlobalAdmin: boolean;
  isInstructorAccount: boolean;
  activeMode: 'instructor' | 'student';
  onSwitchToInstructor?: () => Promise<void>;
  classes: ClassRecord[];
  selectedClassId: string | null;
  initialDetailTab?: 'teams' | 'students' | 'tasks';
  gradingEngines?: GradingEngine[];
  pendingRequestsByClassId?: Record<string, ClassJoinRequest[]>;
  studentJoinRequests?: UserClassJoinRequest[];
  studentWorkspaceJoinRequests?: UserWorkspaceJoinRequest[];
  onSelectClass: (classId: string | null, tab?: 'teams' | 'students' | 'tasks') => void;
  onRefreshClasses: (selectId?: string) => Promise<void>;
  onOpenWorkspace: (workspaceId: string, meta?: { title: string; courseCode: string; classId?: string }) => void;
  onWorkspaceSynced?: (workspaceId?: string) => Promise<void>;
  onSubmitJoinCode?: (code: string) => Promise<void>;
  onViewTeacherProfile?: (teacher: { instructorId: string; instructorName: string; className?: string }) => void;
  onToast: (msg: string) => void;
}

interface RosterCsvEntry {
  name: string;
  email: string;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseRosterCsvText(rawText: string): RosterCsvEntry[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const entries: RosterCsvEntry[] = [];
  const seenEmails = new Set<string>();

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    const delimiter = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    const parts = splitCsvLine(line, delimiter).filter(Boolean);
    if (parts.length < 2) continue;

    // Detect email column automatically
    const emailIdx = parts.findIndex((p) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p));
    if (emailIdx === -1) {
      // Skip header row gracefully
      continue;
    }
    const email = parts[emailIdx].trim();
    const nameParts = parts.filter((_, i) => i !== emailIdx);
    const name = nameParts.join(' ').trim() || email.split('@')[0];
    const normalizedEmail = email.toLowerCase();
    if (!seenEmails.has(normalizedEmail)) {
      seenEmails.add(normalizedEmail);
      entries.push({ name: name.slice(0, 120), email: email.slice(0, 160) });
    }
  }
  return entries.slice(0, 250);
}

const CLASS_BANNERS = [
  'bg-gradient-to-br from-sky-600 to-cyan-700',
  'bg-gradient-to-br from-blue-600 to-sky-700',
  'bg-gradient-to-br from-indigo-600 to-blue-700',
  'bg-gradient-to-br from-slate-700 to-slate-900',
  'bg-gradient-to-br from-amber-600 to-orange-700',
  'bg-gradient-to-br from-rose-600 to-pink-700',
];

function getClassBanner(code: string): string {
  let hash = 0;
  for (let i = 0; i < code.length; i += 1) {
    hash = (hash * 31 + code.charCodeAt(i)) >>> 0;
  }
  return CLASS_BANNERS[hash % CLASS_BANNERS.length];
}

export function ClassesView({
  currentUid,
  displayName,
  avatarUrl,
  isGlobalAdmin,
  isInstructorAccount,
  activeMode,
  classes,
  selectedClassId,
  initialDetailTab,
  gradingEngines = [],
  pendingRequestsByClassId = {},
  studentJoinRequests = [],
  studentWorkspaceJoinRequests = [],
  onSelectClass,
  onRefreshClasses,
  onOpenWorkspace,
  onWorkspaceSynced,
  onSubmitJoinCode,
  onViewTeacherProfile,
  onToast,
}: ClassesViewProps) {
  const [detailTab, setDetailTab] = useState<'teams' | 'students' | 'tasks'>(initialDetailTab || 'teams');
  const [inlineJoinCode, setInlineJoinCode] = useState('');
  const [joiningInline, setJoiningInline] = useState(false);

  // Create Class Modal
  const [showCreateClass, setShowCreateClass] = useState(false);
  const [className, setClassName] = useState('');
  const [customClassCode, setCustomClassCode] = useState('');
  const [classDesc, setClassDesc] = useState('');
  const [busy, setBusy] = useState(false);

  // Live subcollections for selected class
  const activeClass = classes.find((c) => c.id === selectedClassId) || null;
  // Teacher controls strictly require owning the class AND being in Instructor mode
  const isClassOwner = Boolean(activeClass && activeClass.instructorId === currentUid);
  const isClassInstructor = Boolean(isClassOwner && activeMode === 'instructor');
  const [confirmLeave, setConfirmLeave] = useState(false);

  const [enrollments, setEnrollments] = useState<ClassEnrollment[]>([]);
  const [teams, setTeams] = useState<ClassTeam[]>([]);
  const [tasks, setTasks] = useState<ClassTask[]>([]);
  const [classJoinRequests, setClassJoinRequests] = useState<ClassJoinRequest[]>([]);

  // AI Roster Verification & Auto-Approval state
  const [rosterCsvText, setRosterCsvText] = useState('');
  const [rosterFileName, setRosterFileName] = useState<string | null>(null);
  const [aiAutoControl, setAiAutoControl] = useState(false);
  const [aiVerifying, setAiVerifying] = useState(false);
  const [aiVerifyReport, setAiVerifyReport] = useState<string | null>(null);
  const rosterFileInputRef = useRef<HTMLInputElement | null>(null);
  const autoCheckedKeyRef = useRef<string>('');

  // Modals inside Class Detail
  const [showCreateTeam, setShowCreateTeam] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamMin, setNewTeamMin] = useState(2);
  const [newTeamMaxInput, setNewTeamMaxInput] = useState('4');

  const [showRulesModal, setShowRulesModal] = useState(false);
  const [ruleTargetInput, setRuleTargetInput] = useState('3');
  const [ruleMaxInput, setRuleMaxInput] = useState('');
  const [ruleAllowCreate, setRuleAllowCreate] = useState(true);
  const [ruleRemainder, setRuleRemainder] = useState<RemainderMode>('spread');

  const [showCreateTask, setShowCreateTask] = useState(false);
  const [editingTask, setEditingTask] = useState<ClassTask | null>(null);
  const [activeTaskDetail, setActiveTaskDetail] = useState<ClassTask | null>(null);
  const [activeTaskDetailTab, setActiveTaskDetailTab] = useState<'overview' | 'questions' | 'assignments'>('overview');

  const [showAutoGroupModal, setShowAutoGroupModal] = useState(false);
  const [autoGroupSize, setAutoGroupSize] = useState(3);
  const [autoGroupMaxInput, setAutoGroupMaxInput] = useState('5');
  const [autoUseFirstLayout, setAutoUseFirstLayout] = useState(false);
  const [groupingMethod, setGroupingMethod] = useState<GroupingMethod>('random');
  const [fillExistingOpenTeams, setFillExistingOpenTeams] = useState(true);
  const [autoGroupShuffleSeed, setAutoGroupShuffleSeed] = useState(0);
  const [lockAfterAssign, setLockAfterAssign] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (initialDetailTab) {
      setDetailTab(initialDetailTab);
    }
  }, [initialDetailTab, selectedClassId]);

  const copyText = async (text: string, key: string, label = 'Copied to clipboard.') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onToast(label);
      setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
    } catch {
      onToast('Copy unavailable in this browser context.');
    }
  };

  useEffect(() => {
    if (!activeClass) {
      setEnrollments([]);
      setTeams([]);
      setTasks([]);
      setClassJoinRequests([]);
      setAiVerifyReport(null);
      setRosterCsvText('');
      setRosterFileName(null);
      setAiAutoControl(false);
      setShowAutoGroupModal(false);
      return;
    }

    setRosterCsvText(activeClass.rosterCsv || '');
    setAiAutoControl(Boolean(activeClass.aiAutoApprovalEnabled));
    setRosterFileName(null);
    autoCheckedKeyRef.current = '';

    const base = `classes/${activeClass.id}`;
    const u1 = onSnapshot(
      query(collection(db, `${base}/enrollments`), limit(100)),
      (s) => setEnrollments(s.docs.map((d) => d.data() as ClassEnrollment)),
      (e) => handleFirestoreError(e, OperationType.LIST, `${base}/enrollments`),
    );
    const u2 = onSnapshot(
      query(collection(db, `${base}/teams`), orderBy('createdAt', 'asc'), limit(60)),
      (s) => setTeams(s.docs.map((d) => d.data() as ClassTeam)),
      (e) => handleFirestoreError(e, OperationType.LIST, `${base}/teams`),
    );
    const u3 = onSnapshot(
      query(collection(db, `${base}/tasks`), orderBy('createdAt', 'desc'), limit(40)),
      (s) => setTasks(s.docs.map((d) => d.data() as ClassTask)),
      (e) => handleFirestoreError(e, OperationType.LIST, `${base}/tasks`),
    );
    let u4: (() => void) | undefined;
    if (isClassInstructor) {
      u4 = onSnapshot(
        query(collection(db, `${base}/joinRequests`), orderBy('createdAt', 'desc'), limit(100)),
        (s) => setClassJoinRequests(s.docs.map((d) => d.data() as ClassJoinRequest)),
        (e) => handleFirestoreError(e, OperationType.LIST, `${base}/joinRequests`),
      );
    } else {
      setClassJoinRequests([]);
    }
    return () => {
      u1();
      u2();
      u3();
      if (u4) u4();
    };
  }, [activeClass?.id, isClassInstructor]);

  const pendingJoinRequests = useMemo(
    () => classJoinRequests.filter((r) => r.status === 'pending'),
    [classJoinRequests],
  );
  const parsedRosterEntries = useMemo(() => parseRosterCsvText(rosterCsvText), [rosterCsvText]);

  const handleRosterFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onToast(`"${file.name}" exceeds 5 MB. Please upload a CSV file up to 5 MB.`);
      e.target.value = '';
      return;
    }
    try {
      const text = await file.text();
      setRosterCsvText(text);
      setRosterFileName(file.name);
      setAiVerifyReport(null);
      autoCheckedKeyRef.current = '';
      if (activeClass && isClassInstructor) {
        const persistedText = text.slice(0, 100000);
        await updateClassAiAutoApproval(activeClass.id, aiAutoControl, persistedText);
        onToast(
          text.length > 100000
            ? `Loaded ${file.name}. First 100 KB saved to class roster for AI verification.`
            : `Uploaded and saved roster ${file.name}.`,
        );
      }
    } catch {
      onToast(`Unable to read ${file.name}.`);
    }
    e.target.value = '';
  };

  const handleToggleAiAutoControl = async (enabled: boolean) => {
    setAiAutoControl(enabled);
    if (!activeClass || !isClassInstructor) return;
    try {
      await updateClassAiAutoApproval(activeClass.id, enabled, rosterCsvText.slice(0, 100000));
      autoCheckedKeyRef.current = '';
      onToast(
        enabled
          ? 'AI Assistant auto-approval turned ON for this class.'
          : 'AI Assistant auto-approval turned OFF. Students require manual approval.',
      );
    } catch (err) {
      setAiAutoControl(!enabled);
      onToast(err instanceof Error ? err.message : 'Unable to update AI auto-approval setting.');
    }
  };

  const handleSaveRosterCsv = async () => {
    if (!activeClass || !isClassInstructor) return;
    try {
      await updateClassAiAutoApproval(activeClass.id, aiAutoControl, rosterCsvText.slice(0, 100000));
      autoCheckedKeyRef.current = '';
      onToast('Saved class roster CSV for AI verification.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save roster CSV.');
    }
  };

  const handleApproveAllRequests = async () => {
    if (!activeClass || pendingJoinRequests.length === 0) return;
    setBusy(true);
    try {
      const count = await approveClassJoinRequestsBatch({
        classId: activeClass.id,
        className: activeClass.className,
        classCode: activeClass.classCode,
        instructorUid: currentUid,
        instructorName: displayName,
        requests: pendingJoinRequests,
        approvedBy: 'instructor',
      });
      await onRefreshClasses(activeClass.id);
      onToast(`Approved ${count} waiting student${count === 1 ? '' : 's'} into ${activeClass.className}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to approve all students.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveOneRequest = async (req: ClassJoinRequest) => {
    if (!activeClass) return;
    setBusy(true);
    try {
      await approveClassJoinRequestsBatch({
        classId: activeClass.id,
        className: activeClass.className,
        classCode: activeClass.classCode,
        instructorUid: currentUid,
        instructorName: displayName,
        requests: [req],
        approvedBy: 'instructor',
      });
      await onRefreshClasses(activeClass.id);
      onToast(`Approved ${req.displayName} for ${activeClass.className}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to approve student.');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectOneRequest = async (req: ClassJoinRequest) => {
    if (!activeClass) return;
    setBusy(true);
    try {
      await rejectClassJoinRequest({
        classId: activeClass.id,
        className: activeClass.className,
        instructorName: displayName,
        request: req,
      });
      onToast(`Declined join request from ${req.displayName}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to decline request.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunAiRosterVerify = async () => {
    if (!activeClass || parsedRosterEntries.length === 0 || pendingJoinRequests.length === 0) return;
    setAiVerifying(true);
    setAiVerifyReport(null);
    try {
      const res = await fetch('/api/ai/verify-roster', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roster: parsedRosterEntries,
          pendingRequests: pendingJoinRequests.map((r) => ({
            userId: r.userId,
            displayName: r.displayName,
            email: r.email,
          })),
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || 'AI roster verification failed.');
      }
      const matchIds = new Set<string>((payload.matches || []).map((m: { userId: string }) => m.userId));
      const matchedRequests = pendingJoinRequests.filter((r) => matchIds.has(r.userId));

      if (matchedRequests.length > 0) {
        await approveClassJoinRequestsBatch({
          classId: activeClass.id,
          className: activeClass.className,
          classCode: activeClass.classCode,
          instructorUid: currentUid,
          instructorName: displayName,
          requests: matchedRequests,
          approvedBy: 'ai_auto',
        });
        await onRefreshClasses(activeClass.id);
        const msg = `AI verified and auto-approved ${matchedRequests.length} student${matchedRequests.length === 1 ? '' : 's'} against the uploaded roster.`;
        setAiVerifyReport(msg);
        onToast(msg);
      } else {
        setAiVerifyReport(
          payload.summary || 'AI found no pending join requests matching the uploaded roster CSV.',
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to run AI roster verification.';
      setAiVerifyReport(msg);
      onToast(msg);
    } finally {
      setAiVerifying(false);
    }
  };

  // Automatic full-control AI mode when instructor enables AI Auto-Control with a loaded roster
  useEffect(() => {
    if (
      !isClassInstructor ||
      !activeClass ||
      !aiAutoControl ||
      aiVerifying ||
      parsedRosterEntries.length === 0 ||
      pendingJoinRequests.length === 0
    ) {
      return;
    }
    const batchKey = `${activeClass.id}:${pendingJoinRequests.map((r) => r.userId).join(',')}:${parsedRosterEntries.length}`;
    if (autoCheckedKeyRef.current === batchKey) return;
    autoCheckedKeyRef.current = batchKey;
    void handleRunAiRosterVerify();
  }, [isClassInstructor, activeClass?.id, aiAutoControl, aiVerifying, parsedRosterEntries.length, pendingJoinRequests]);

  const myEnrollment = useMemo(
    () => enrollments.find((e) => e.userId === currentUid) || null,
    [enrollments, currentUid],
  );

  const unassignedStudents = useMemo(
    () => enrollments.filter((e) => !e.teamId),
    [enrollments],
  );

  const handleCreateClassSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (className.trim().length < 2) {
      onToast('Class name must be at least 2 characters.');
      return;
    }
    setBusy(true);
    try {
      const created = await createClass({
        instructorUid: currentUid,
        instructorName: displayName,
        className,
        customCode: customClassCode,
        description: classDesc,
        targetGroupSize: 2,
        maxGroupSize: 5,
        allowStudentCreateGroup: true,
        remainderMode: 'spread',
        formationDeadline: '',
      });
      setShowCreateClass(false);
      setClassName('');
      setCustomClassCode('');
      setClassDesc('');
      await onRefreshClasses(created.id);
      setDetailTab('tasks');
      onToast(`Created class ${created.classCode}. Add a task to configure group sizes!`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to create class.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTeamSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeClass) return;
    const minVal = Math.floor(newTeamMin);
    const trimmedMax = newTeamMaxInput.trim();
    const maxVal: number | null = trimmedMax === '' ? null : Number.parseInt(trimmedMax, 10);
    if (isClassInstructor) {
      if (!Number.isFinite(minVal) || minVal < 2 || minVal > 200) {
        onToast('Min members must be between 2 and 200.');
        return;
      }
      if (maxVal !== null && (!Number.isFinite(maxVal) || maxVal < minVal || maxVal > 200)) {
        onToast(`Max members must be between ${minVal} and 200, or leave blank for no limit.`);
        return;
      }
    }
    setBusy(true);
    try {
      const createdTeam = await createClassTeam({
        classRecord: activeClass,
        creatorUid: currentUid,
        creatorName: displayName,
        avatarUrl,
        teamName: newTeamName,
        isInstructor: isClassInstructor,
        customMinMembers: isClassInstructor ? minVal : undefined,
        customMaxMembers: isClassInstructor ? maxVal : undefined,
        addCreatorAsMember: !isClassInstructor,
      });
      await onWorkspaceSynced?.(createdTeam.workspaceId);
      setShowCreateTeam(false);
      setNewTeamName('');
      onToast(`Team "${newTeamName}" created with a linked governance workspace.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to create team.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinTeam = async (team: ClassTeam) => {
    if (!activeClass) return;
    setBusy(true);
    try {
      const res = await joinClassTeamTransactional({
        classId: activeClass.id,
        teamId: team.id,
        userId: currentUid,
        displayName,
        avatarUrl,
      });
      await onWorkspaceSynced?.(res.workspaceId);
      onToast(`Joined ${res.teamName}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to join team.');
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveTeam = async (team: ClassTeam) => {
    if (!activeClass) return;
    setBusy(true);
    try {
      await leaveClassTeamTransactional({
        classId: activeClass.id,
        teamId: team.id,
        userId: currentUid,
      });
      await onWorkspaceSynced?.();
      onToast(`Left ${team.teamName}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to leave team.');
    } finally {
      setBusy(false);
    }
  };

  const parsedAutoMaxSize = useMemo<number | null>(() => {
    const trimmed = autoGroupMaxInput.trim();
    if (trimmed === '') return null;
    const n = Number.parseInt(trimmed, 10);
    if (!Number.isFinite(n)) return null;
    const cleanMin = Math.max(2, Math.min(200, Math.floor(autoGroupSize || 2)));
    return Math.max(cleanMin, Math.min(200, n));
  }, [autoGroupMaxInput, autoGroupSize]);

  const autoAssignPlan: AutoAssignTeamOutput[] = useMemo(() => {
    if (!showAutoGroupModal || !activeClass || unassignedStudents.length === 0) return [];
    const membersByTeam = new Map<string, string[]>();
    for (const enr of enrollments) {
      if (enr.teamId) {
        const list = membersByTeam.get(enr.teamId) || [];
        list.push(enr.userId);
        membersByTeam.set(enr.teamId, list);
      }
    }
    const cleanMinSize = Math.max(2, Math.min(200, Math.floor(autoGroupSize || 2)));
    const cleanMaxSize = parsedAutoMaxSize;
    return computeAutoAssignPlan({
      existingTeams: teams.map((t) => ({
        id: t.id,
        teamName: t.teamName,
        memberIds: membersByTeam.get(t.id) || [],
        maxMembers: autoUseFirstLayout
          ? t.maxMembers === null || cleanMaxSize === null
            ? null
            : Math.max(t.maxMembers, cleanMaxSize)
          : t.maxMembers,
        isLocked: t.isLocked,
      })),
      unassignedStudents: unassignedStudents.map((s) => ({
        userId: s.userId,
        displayName: s.displayName,
        avatarUrl: s.avatarUrl,
      })),
      targetSize: cleanMinSize,
      maxSize: cleanMaxSize,
      remainderMode: 'spread',
      groupingMethod,
      fillExistingOpenTeams: autoUseFirstLayout ? true : fillExistingOpenTeams,
    });
    // autoGroupShuffleSeed intentionally triggers fresh random shuffles on demand
  }, [
    showAutoGroupModal,
    activeClass,
    enrollments,
    teams,
    unassignedStudents,
    autoGroupSize,
    parsedAutoMaxSize,
    autoUseFirstLayout,
    groupingMethod,
    fillExistingOpenTeams,
    autoGroupShuffleSeed,
  ]);

  const handleOpenAutoAssign = (overrideMin?: number, overrideMax?: number | null) => {
    if (!activeClass) return;
    if (unassignedStudents.length === 0) {
      onToast('No unassigned students to group right now.');
      return;
    }
    const nextMin = Math.max(2, Math.min(200, overrideMin ?? activeClass.targetGroupSize));
    const resolvedMax = overrideMax !== undefined ? overrideMax : activeClass.maxGroupSize;
    const nextMax = resolvedMax != null ? Math.max(nextMin, Math.min(200, resolvedMax)) : null;
    setAutoGroupSize(nextMin);
    setAutoGroupMaxInput(nextMax !== null ? String(nextMax) : '');
    setAutoUseFirstLayout(teams.length > 0);
    setGroupingMethod('random');
    setFillExistingOpenTeams(true);
    setAutoGroupShuffleSeed((n) => n + 1);
    setShowAutoGroupModal(true);
  };

  const handleConfirmAutoAssign = async () => {
    if (!activeClass) return;
    const planToRun = autoUseFirstLayout && teams.length > 0
      ? autoAssignPlan.filter((item) => !item.isNew)
      : autoAssignPlan;
    if (autoUseFirstLayout && teams.length > 0 && planToRun.length === 0) {
      setShowAutoGroupModal(false);
      onToast('First group layout is already full. Increase max members or create new groups.');
      return;
    }
    if (planToRun.length === 0) return;
    setBusy(true);
    try {
      await executeAutoAssign({
        classRecord: activeClass,
        instructorUid: currentUid,
        instructorName: displayName,
        plan: planToRun,
        lockAfterAssign,
        existingTeams: teams,
        minMembers: Math.max(2, Math.min(200, Math.floor(autoGroupSize || 2))),
      });
      await onWorkspaceSynced?.();
      setShowAutoGroupModal(false);
      onToast(
        autoUseFirstLayout && teams.length > 0
          ? 'Students assigned into the first group layout.'
          : `${groupingMethod === 'random' ? 'Random' : 'Alphabetical'} grouping completed and team rosters updated.`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to group students.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRules = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeClass) return;
    const minSize = Number.parseInt(ruleTargetInput, 10);
    const trimmedMax = ruleMaxInput.trim();
    const maxSize: number | null = trimmedMax === '' ? null : Number.parseInt(trimmedMax, 10);
    if (!Number.isFinite(minSize) || minSize < 2 || minSize > 200) {
      onToast('Min group size must be greater than 1 (between 2 and 200).');
      return;
    }
    if (maxSize !== null && (!Number.isFinite(maxSize) || maxSize < minSize || maxSize > 200)) {
      onToast(`Max group size must be between ${minSize} and 200, or leave blank for no limit.`);
      return;
    }
    setBusy(true);
    try {
      await updateClassRules(activeClass.id, {
        targetGroupSize: minSize,
        maxGroupSize: maxSize,
        allowStudentCreateGroup: ruleAllowCreate,
        remainderMode: ruleRemainder,
        formationDeadline: '',
      });
      setShowRulesModal(false);
      await onRefreshClasses(activeClass.id);
      onToast('Class group-formation rules updated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update class rules.');
    } finally {
      setBusy(false);
    }
  };

  const resolveTaskEngine = (engineId: string): GradingEngine => {
    if (!engineId || engineId === 'default') return DEFAULT_GRADING_ENGINE;
    return gradingEngines.find((eng) => eng.id === engineId) || DEFAULT_GRADING_ENGINE;
  };

  const handleChangeTaskGradingEngine = async (task: ClassTask, engineId: string) => {
    if (!activeClass) return;
    const engine = resolveTaskEngine(engineId);
    const snapshot = toGradingEngineSnapshot(engine);
    try {
      await updateClassTaskGradingEngine({
        classId: activeClass.id,
        taskId: task.id,
        engine,
      });
      setActiveTaskDetail((prev) =>
        prev && prev.id === task.id
          ? {
              ...prev,
              gradingEngineId: snapshot.id,
              gradingEngineName: snapshot.name,
              gradingEngineSnapshot: snapshot,
            }
          : prev,
      );
      onToast(`Updated grading engine for "${task.title}" to ${snapshot.name}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update grading engine.');
    }
  };

  const handleSubmitTaskForm = async (values: TaskFormSubmitValues) => {
    if (!activeClass) return;
    setBusy(true);
    const chosenEngine = resolveTaskEngine(values.gradingEngineId);
    const engineSnapshot = toGradingEngineSnapshot(chosenEngine);
    try {
      if (editingTask) {
        await updateClassTask({
          classId: activeClass.id,
          taskId: editingTask.id,
          instructorUid: currentUid,
          instructorName: displayName,
          previousTitle: editingTask.title,
          previousDueDate: editingTask.dueDate,
          previousQuestionMode: editingTask.questionMode,
          previousSharedQuestion: editingTask.sharedQuestion,
          title: values.title,
          description: values.description,
          maxMarks: values.maxMarks,
          dueDate: values.dueDate,
          groupLayout: values.groupLayout,
          minGroupSize: values.minGroupSize,
          maxGroupSize: values.maxGroupSize,
          allowStudentCreateGroup: values.allowStudentCreateGroup,
          questionMode: values.questionMode,
          sharedQuestionTitle: values.sharedQuestionTitle,
          sharedQuestionBody: values.sharedQuestionBody,
          sharedAttachmentFile: values.sharedAttachmentFile,
          removeSharedAttachment: values.removeSharedAttachment,
          gradingEngineId: engineSnapshot.id,
          gradingEngineName: engineSnapshot.name,
          gradingEngineSnapshot: engineSnapshot,
        });
        // Sync activeTaskDetail if open for the same task
        setActiveTaskDetail((prev) =>
          prev && prev.id === editingTask.id
            ? {
                ...prev,
                title: values.title,
                description: values.description,
                maxMarks: values.maxMarks,
                dueDate: values.dueDate,
                groupLayout: values.groupLayout,
                minGroupSize: values.minGroupSize,
                maxGroupSize: values.maxGroupSize,
                allowStudentCreateGroup: values.allowStudentCreateGroup,
                questionMode: values.questionMode,
                gradingEngineId: engineSnapshot.id,
                gradingEngineName: engineSnapshot.name,
                gradingEngineSnapshot: engineSnapshot,
              }
            : prev,
        );
        setShowCreateTask(false);
        setEditingTask(null);
        await onRefreshClasses(activeClass.id);
        onToast('Task updated and affected students notified.');
      } else {
        const initialShared =
          values.questionMode === 'shared' &&
          (values.sharedQuestionTitle.trim() || values.sharedQuestionBody.trim())
            ? {
                title: values.sharedQuestionTitle.trim().slice(0, 140),
                body: values.sharedQuestionBody.trim().slice(0, 4000),
                attachment: null,
              }
            : null;

        const created = await createClassTask({
          classId: activeClass.id,
          className: activeClass.className,
          instructorUid: currentUid,
          instructorName: displayName,
          title: values.title,
          description: values.description,
          maxMarks: values.maxMarks,
          dueDate: values.dueDate,
          groupLayout: values.groupLayout,
          minGroupSize: values.minGroupSize,
          maxGroupSize: values.maxGroupSize,
          allowStudentCreateGroup: values.allowStudentCreateGroup,
          questionMode: values.questionMode,
          sharedQuestion: initialShared,
          gradingEngineId: engineSnapshot.id,
          gradingEngineName: engineSnapshot.name,
          gradingEngineSnapshot: engineSnapshot,
        });

        if (values.questionMode === 'shared' && values.sharedAttachmentFile) {
          await saveSharedQuestionAttachment({
            classId: activeClass.id,
            taskId: created.id,
            instructorUid: currentUid,
            questionTitle: values.sharedQuestionTitle,
            questionBody: values.sharedQuestionBody,
            file: values.sharedAttachmentFile,
          });
        }

        // Only update class-level rules when instructor explicitly chooses "Create new groups"
        if (values.groupLayout === 'custom_layout') {
          await updateClassRules(activeClass.id, {
            targetGroupSize: values.minGroupSize,
            maxGroupSize: values.maxGroupSize,
            allowStudentCreateGroup: values.allowStudentCreateGroup,
            remainderMode: activeClass.remainderMode,
            formationDeadline: '',
          }).catch(() => undefined);
        }

        setShowCreateTask(false);
        setEditingTask(null);
        await onRefreshClasses(activeClass.id);
        onToast(
          values.questionMode === 'per_group'
            ? 'Task posted. Add questions to its private Question Bank and assign groups.'
            : values.groupLayout === 'first_layout'
              ? 'Task posted using the existing group layout and students notified.'
              : 'Task assigned with group limits and enrolled students notified.',
        );
        if (values.openQuestionsAfter) {
          setActiveTaskDetailTab('questions');
          setActiveTaskDetail(created);
        } else if (values.openGroupBuilderAfter) {
          handleOpenAutoAssign(values.minGroupSize, values.maxGroupSize);
        }
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save task.');
    } finally {
      setBusy(false);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const handleLeaveClass = async () => {
    if (!activeClass) return;
    setBusy(true);
    try {
      await leaveClass(activeClass.id, currentUid);
      setConfirmLeave(false);
      onSelectClass(null);
      await onRefreshClasses();
      onToast(`Unenrolled from ${activeClass.className}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to leave class.');
    } finally {
      setBusy(false);
    }
  };

  // --- CLASS DETAIL PAGE (Google Classroom Style) ---
  if (activeClass) {
    const signupUrl = `${origin}/?code=${activeClass.classCode}`;
    const autoJoinUrl = `${origin}/?class_code=${activeClass.classCode}`;
    const canCreateTeam =
      isClassInstructor ||
      (!isClassOwner && activeClass.allowStudentCreateGroup && !myEnrollment?.teamId);
    const bannerClass = isClassInstructor
      ? getClassBanner(activeClass.classCode)
      : 'bg-gradient-to-br from-emerald-600 to-teal-700';

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => {
            setConfirmLeave(false);
            onSelectClass(null);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Classes
        </button>

        {/* Google Classroom Banner Header */}
        <div className={`rounded-2xl p-6 sm:p-8 text-white ${bannerClass} flex flex-col lg:flex-row lg:items-end justify-between gap-6`}>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-white/85 mb-2">
              <span className="font-semibold">{activeClass.classCode}</span>
              <span aria-hidden="true">·</span>
              <span>{enrollments.length} students</span>
              <span aria-hidden="true">·</span>
              <span>{teams.length} teams</span>
              <span aria-hidden="true">·</span>
              <span>{isClassInstructor ? 'Teacher Controls' : 'Student View'}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              {activeClass.className}
            </h1>
            {activeClass.description && (
              <p className="text-sm text-white/85 mt-1.5 max-w-2xl">
                {activeClass.description}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs text-white/80 mt-3">
              <span>Instructor:</span>
              <button
                type="button"
                onClick={() =>
                  onViewTeacherProfile?.({
                    instructorId: activeClass.instructorId,
                    instructorName: activeClass.instructorName,
                    className: activeClass.className,
                  })
                }
                className="font-semibold text-white underline underline-offset-2 decoration-white/60 hover:decoration-white cursor-pointer"
              >
                {activeClass.instructorName}
              </button>
              <button
                type="button"
                onClick={() =>
                  onViewTeacherProfile?.({
                    instructorId: activeClass.instructorId,
                    instructorName: activeClass.instructorName,
                    className: activeClass.className,
                  })
                }
                className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-[11px] font-medium text-white cursor-pointer transition-colors"
              >
                View Bio &amp; Student Advice
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Big Copyable Class Code Tile */}
            <button
              type="button"
              onClick={() => void copyText(activeClass.classCode, 'code', `Copied class code ${activeClass.classCode}.`)}
              className="px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/20 text-left cursor-pointer transition-colors"
            >
              <p className="text-[10px] uppercase tracking-wider text-white/75">Class Code</p>
              <p className="font-mono text-sm font-semibold text-white flex items-center gap-2 mt-0.5">
                {activeClass.classCode}
                {copiedKey === 'code' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5 text-white/80" />}
              </p>
            </button>

            {isClassInstructor && (
              <>
                <button
                  type="button"
                  onClick={() => void copyText(signupUrl, 'signup', 'Copied new-student signup link.')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/20 cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'signup' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" /> : <Link2 className="w-3.5 h-3.5" />}
                  Signup Link
                </button>
                <button
                  type="button"
                  onClick={() => void copyText(autoJoinUrl, 'join', 'Copied auto-join link for existing students.')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/20 cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'join' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                  Join Link
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRuleTargetInput(String(activeClass.targetGroupSize));
                    setRuleMaxInput(activeClass.maxGroupSize != null ? String(activeClass.maxGroupSize) : '');
                    setRuleAllowCreate(activeClass.allowStudentCreateGroup);
                    setRuleRemainder(activeClass.remainderMode);
                    setShowRulesModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-white text-slate-900 hover:bg-white/90 cursor-pointer whitespace-nowrap"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  Rules
                </button>
              </>
            )}

            {!isClassOwner && activeMode === 'student' && (
              confirmLeave ? (
                <div className="inline-flex items-center gap-1.5 bg-slate-950/60 border border-white/20 rounded-lg px-2.5 py-1.5">
                  <span className="text-[11px] text-white">Unenroll?</span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleLeaveClass()}
                    className="px-2 py-0.5 text-[11px] font-semibold rounded bg-rose-500 text-white hover:bg-rose-400 cursor-pointer"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmLeave(false)}
                    className="px-2 py-0.5 text-[11px] rounded bg-white/20 text-white hover:bg-white/30 cursor-pointer"
                  >
                    No
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmLeave(true)}
                  className="px-3 py-2 text-xs font-medium rounded-lg bg-white/15 hover:bg-rose-500/80 text-white border border-white/20 cursor-pointer whitespace-nowrap transition-colors"
                >
                  Leave Class
                </button>
              )
            )}
          </div>
        </div>

        {/* 3 Core Tabs: Teams, Students & Approvals, Tasks */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#141416]">
            {([
              { id: 'teams', label: `Teams (${teams.length})`, badge: 0 },
              {
                id: 'students',
                label: isClassInstructor
                  ? `Students & Approvals (${enrollments.length})`
                  : `Students (${enrollments.length})`,
                badge: isClassInstructor ? pendingJoinRequests.length : 0,
              },
              { id: 'tasks', label: `Tasks (${tasks.length})`, badge: 0 },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDetailTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  detailTab === tab.id
                    ? isClassInstructor
                      ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                {tab.badge > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold bg-amber-500 text-slate-950">
                    {tab.badge}
                  </span>
                )}
              </button>
            ))}
          </div>

          {detailTab === 'teams' && (
            <div className="flex flex-wrap items-center gap-2">
              {isClassInstructor && unassignedStudents.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleOpenAutoAssign()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 cursor-pointer whitespace-nowrap"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  Group {unassignedStudents.length} Students
                </button>
              )}
              {canCreateTeam && (
                <button
                  type="button"
                  onClick={() => {
                    setNewTeamMin(Math.max(2, activeClass.targetGroupSize));
                    setNewTeamMaxInput(activeClass.maxGroupSize != null ? String(Math.max(2, activeClass.maxGroupSize)) : '');
                    setShowCreateTeam(true);
                  }}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-slate-950 cursor-pointer whitespace-nowrap ${
                    isClassInstructor
                      ? 'bg-sky-500 hover:bg-sky-400'
                      : 'bg-emerald-500 hover:bg-emerald-400'
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Team
                </button>
              )}
            </div>
          )}

          {detailTab === 'tasks' && isClassInstructor && (
            <button
              type="button"
              onClick={() => {
                setEditingTask(null);
                setShowCreateTask(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Task
            </button>
          )}
        </div>

        {/* Student Team-Formation Requirements Banner */}
        {detailTab === 'teams' && !isClassInstructor && (
          <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600 dark:text-slate-300">
              <span>
                <span className="font-semibold text-slate-900 dark:text-white">Group Size:</span>{' '}
                Target {activeClass.targetGroupSize} · Max{' '}
                {activeClass.maxGroupSize != null ? `${activeClass.maxGroupSize} members` : 'No Limit'}
              </span>
              <span>
                <span className="font-semibold text-slate-900 dark:text-white">Self-Form Teams:</span>{' '}
                {!activeClass.allowStudentCreateGroup
                  ? 'Instructor-managed'
                  : 'Allowed (fulfills class cap & 1-team rule)'}
              </span>
            </div>
            <span
              className={`px-2.5 py-1 rounded-md font-semibold text-[11px] ${
                myEnrollment?.teamId
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {myEnrollment?.teamId ? `Joined: ${myEnrollment.teamName}` : 'Action needed: Join or create a team'}
            </span>
          </div>
        )}

        {/* TEAMS TAB */}
        {detailTab === 'teams' && (
          teams.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-12 text-center">
              <Users className="w-7 h-7 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900 dark:text-white mb-1">
                No teams formed yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-5 max-w-md mx-auto">
                Create groups directly or allow students to self-form using{' '}
                {activeClass.maxGroupSize != null
                  ? `the class cap of ${activeClass.maxGroupSize} members per team.`
                  : 'no member limit per team.'}
              </p>
              {canCreateTeam && (
                <button
                  type="button"
                  onClick={() => {
                    setNewTeamMin(Math.max(2, activeClass.targetGroupSize));
                    setNewTeamMaxInput(activeClass.maxGroupSize != null ? String(Math.max(2, activeClass.maxGroupSize)) : '');
                    setShowCreateTeam(true);
                  }}
                  className={`px-4 py-2 text-xs font-semibold rounded-lg text-slate-950 cursor-pointer ${
                    isClassInstructor
                      ? 'bg-sky-500 hover:bg-sky-400'
                      : 'bg-emerald-500 hover:bg-emerald-400'
                  }`}
                >
                  Create First Team
                </button>
              )}
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {teams.map((team) => {
                const isMember = myEnrollment?.teamId === team.id;
                const isFull = team.maxMembers !== null && team.memberCount >= team.maxMembers;
                const canJoin = !isClassInstructor && !myEnrollment?.teamId && !team.isLocked && !isFull;
                const canInvite = (isClassInstructor || isMember) && !team.isLocked && !isFull;
                const canOpenWorkspace = Boolean((isClassInstructor || isMember) && team.workspaceId);
                const hasFooterActions = canInvite || isClassInstructor || canJoin || canOpenWorkspace;
                const inviteLink = `${origin}/?invite=${team.joinCode}`;

                return (
                  <div
                    key={team.id}
                    className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs font-mono mb-2">
                        <span className="text-slate-500 dark:text-slate-400">{team.joinCode}</span>
                        <span className={team.isLocked ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}>
                          {team.isLocked ? 'Locked' : isFull ? 'Full' : 'Open'}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-2">
                        {team.teamName}
                      </h3>
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mb-1.5">
                        <span>
                          {team.maxMembers !== null
                            ? `${team.memberCount} / ${team.maxMembers} seats`
                            : `${team.memberCount} member${team.memberCount === 1 ? '' : 's'} (no cap)`}
                          {team.minMembers ? ` (min ${team.minMembers})` : ''}
                        </span>
                        <span>
                          {team.maxMembers !== null
                            ? `${Math.round((team.memberCount / team.maxMembers) * 100)}%`
                            : '∞'}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#1c1c1f] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            team.isLocked ? 'bg-amber-500' : isClassInstructor ? 'bg-sky-400' : 'bg-emerald-500'
                          }`}
                          style={{
                            width: `${
                              team.maxMembers !== null
                                ? Math.min(100, Math.round((team.memberCount / team.maxMembers) * 100))
                                : team.memberCount > 0
                                  ? 100
                                  : 0
                            }%`,
                          }}
                        />
                      </div>
                    </div>

                    {hasFooterActions && (
                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-[#202023]/80">
                      {canInvite && (
                        <button
                          type="button"
                          onClick={() => void copyText(inviteLink, team.id, `Copied invite link for ${team.teamName}.`)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#2a2a2d] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] cursor-pointer"
                        >
                          {copiedKey === team.id ? <CheckCircle2 className="w-3 h-3 text-emerald-500" /> : <Link2 className="w-3 h-3" />}
                          Invite
                        </button>
                      )}

                      {isClassInstructor && (
                        <button
                          type="button"
                          onClick={() => void toggleTeamLock(activeClass.id, team.id, !team.isLocked)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#2a2a2d] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] cursor-pointer"
                        >
                          {team.isLocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                          {team.isLocked ? 'Unlock' : 'Lock'}
                        </button>
                      )}

                      {canJoin && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleJoinTeam(team)}
                          className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Join Team
                        </button>
                      )}

                      {isMember && !team.isLocked && !isClassInstructor && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleLeaveTeam(team)}
                          className="ml-auto inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Leave Team
                        </button>
                      )}

                      {canOpenWorkspace && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenWorkspace(team.workspaceId, {
                              title: `${activeClass.className} — ${team.teamName}`.slice(0, 100),
                              courseCode: activeClass.classCode,
                              classId: activeClass.id,
                            })
                          }
                          className={`ml-auto inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-slate-950 transition-colors cursor-pointer whitespace-nowrap ${
                            isClassInstructor
                              ? 'bg-sky-500 hover:bg-sky-400'
                              : 'bg-emerald-500 hover:bg-emerald-400'
                          }`}
                        >
                          Open Workspace
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        )}

        {/* STUDENTS & APPROVALS TAB */}
        {detailTab === 'students' && (
          <div className="space-y-6">
            {isClassInstructor && (
              <div className="grid lg:grid-cols-12 gap-5 items-start">
                {/* Pending Join Requests Queue */}
                <div className="lg:col-span-7 rounded-xl border border-amber-500/30 bg-white dark:bg-[#141416] overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-100 dark:border-[#202023]/80 flex flex-wrap items-center justify-between gap-3 bg-amber-500/5">
                    <div>
                      <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                        <UserCheck className="w-4 h-4 text-amber-500" />
                        Students Waiting for Approval ({pendingJoinRequests.length})
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Cross-check student name and email below, approve individually, or approve all at once.
                      </p>
                    </div>
                    {pendingJoinRequests.length > 0 && (
                      <button
                        type="button"
                        disabled={busy || aiVerifying}
                        onClick={() => void handleApproveAllRequests()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Approve All ({pendingJoinRequests.length})
                      </button>
                    )}
                  </div>

                  {pendingJoinRequests.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                      No students waiting for approval in {activeClass.className}. Share class code{' '}
                      <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{activeClass.classCode}</span>{' '}
                      for students to submit join requests.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-[#202023]/70">
                      {pendingJoinRequests.map((req) => (
                        <div key={req.userId} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar name={req.displayName} src={req.avatarUrl} size="sm" />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                                {req.displayName}
                              </p>
                              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                                {req.email}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busy || aiVerifying}
                              onClick={() => void handleApproveOneRequest(req)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busy || aiVerifying}
                              onClick={() => void handleRejectOneRequest(req)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-60 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* AI Full-Control CSV Roster Auto-Approval Panel */}
                <div className="lg:col-span-5 rounded-xl border border-sky-500/30 bg-white dark:bg-[#141416] p-5 space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                        <Sparkles className="w-4 h-4 text-sky-500" />
                        AI Roster Verification &amp; Auto-Approve
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        Import a CSV roster (name &amp; email). Gemini AI cross-checks waiting students and approves verified matches automatically.
                      </p>
                    </div>
                  </div>

                  <input
                    ref={rosterFileInputRef}
                    type="file"
                    accept=".csv,.txt"
                    onChange={(e) => void handleRosterFileUpload(e)}
                    className="hidden"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => rosterFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-700 dark:text-slate-200 hover:border-sky-500/60 cursor-pointer"
                    >
                      <UploadCloud className="w-3.5 h-3.5 text-sky-500" />
                      {rosterFileName ? `CSV: ${rosterFileName}` : 'Upload Roster CSV'}
                    </button>
                    {parsedRosterEntries.length > 0 && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        {parsedRosterEntries.length} student{parsedRosterEntries.length === 1 ? '' : 's'} parsed
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        Or paste Student Name, Email list (CSV)
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleSaveRosterCsv()}
                        className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        Save Roster
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={rosterCsvText}
                      onChange={(e) => {
                        setRosterCsvText(e.target.value);
                        setAiVerifyReport(null);
                      }}
                      onBlur={() => {
                        if (activeClass && isClassInstructor && rosterCsvText !== (activeClass.rosterCsv || '')) {
                          void updateClassAiAutoApproval(activeClass.id, aiAutoControl, rosterCsvText.slice(0, 100000)).catch(() => undefined);
                        }
                      }}
                      placeholder={'Full Name, Email Address\nAda Lovelace, ada@university.edu\nAlan Turing, alan@university.edu'}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-sky-500/20 bg-sky-500/5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={aiAutoControl}
                      onChange={(e) => void handleToggleAiAutoControl(e.target.checked)}
                      className="mt-0.5 rounded text-sky-500"
                    />
                    <span className="text-[11px] text-slate-700 dark:text-slate-300 leading-snug">
                      <span className="font-semibold text-slate-900 dark:text-white block">
                        AI Assistant Auto-Approval: {aiAutoControl ? 'ON' : 'OFF'}
                      </span>
                      {aiAutoControl
                        ? 'Active — waiting students matching this roster are automatically approved without manual review.'
                        : 'Paused — all students remain pending until you approve them manually.'}
                    </span>
                  </label>

                  <button
                    type="button"
                    disabled={aiVerifying || parsedRosterEntries.length === 0 || pendingJoinRequests.length === 0}
                    onClick={() => void handleRunAiRosterVerify()}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {aiVerifying
                      ? 'AI Cross-Checking Roster...'
                      : `Run AI Verify & Approve (${pendingJoinRequests.length} waiting)`}
                  </button>

                  {aiVerifyReport && (
                    <p className="text-xs text-sky-700 dark:text-sky-300 bg-sky-500/10 border border-sky-500/25 rounded-lg p-2.5 leading-relaxed">
                      {aiVerifyReport}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-[#202023]/80 flex flex-wrap items-center gap-4 text-xs font-mono text-slate-500 dark:text-slate-400">
                <span>Approved Enrolled: {enrollments.length}</span>
                <span aria-hidden="true">·</span>
                <span>Assigned: {enrollments.length - unassignedStudents.length}</span>
                <span aria-hidden="true">·</span>
                <span className={unassignedStudents.length > 0 ? 'text-amber-600 dark:text-amber-400' : ''}>
                  Unassigned: {unassignedStudents.length}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-[#202023]/80 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      <th className="py-3 pl-5 pr-3 font-medium">Student</th>
                      <th className="py-3 px-3 font-medium">Assigned Team</th>
                      <th className="py-3 pl-3 pr-5 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#202023]/70">
                    {enrollments.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-10 text-center text-sm text-slate-500">
                          No approved students enrolled yet. Approve waiting requests above or share the class code.
                        </td>
                      </tr>
                    ) : (
                      enrollments.map((s) => (
                        <tr key={s.userId} className="hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30">
                          <td className="py-3 pl-5 pr-3">
                            <div className="flex items-center gap-3">
                              <Avatar name={s.displayName} src={s.avatarUrl} size="sm" />
                              <span className="text-sm font-medium text-slate-900 dark:text-white">
                                {s.displayName}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                            {s.teamName || '—'}
                          </td>
                          <td className="py-3 pl-3 pr-5 text-right text-xs font-medium">
                            <span className={s.teamId ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                              {s.teamId ? 'Assigned' : 'Approved · Unassigned'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TASKS TAB */}
        {detailTab === 'tasks' && (
          <ClassTasksSection
            activeClass={activeClass}
            tasks={tasks}
            teams={teams}
            myTeamId={myEnrollment?.teamId || ''}
            isClassInstructor={isClassInstructor}
            unassignedCount={unassignedStudents.length}
            gradingEngines={gradingEngines}
            onChangeGradingEngine={isClassInstructor ? handleChangeTaskGradingEngine : undefined}
            onAddTask={() => {
              setEditingTask(null);
              setShowCreateTask(true);
            }}
            onOpenTaskDetail={(task, tab) => {
              setActiveTaskDetailTab(tab);
              setActiveTaskDetail(task);
            }}
            onEditTask={(task) => {
              setEditingTask(task);
              setShowCreateTask(true);
            }}
            onDeleteTask={async (task) => {
              await deleteClassTask(activeClass.id, task.id);
              onToast(`Deleted "${task.title}".`);
            }}
            onOpenAutoAssign={(min, max) => handleOpenAutoAssign(min, max)}
            onToast={onToast}
          />
        )}

        {/* Create Team Modal */}
        {showCreateTeam && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">Create Team</h3>
                <button type="button" onClick={() => setShowCreateTeam(false)} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreateTeamSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Team Name</label>
                  <input
                    type="text"
                    required
                    maxLength={150}
                    value={newTeamName}
                    onChange={(e) => setNewTeamName(e.target.value)}
                    placeholder="Team Alpha"
                    className={`w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none ${
                      isClassInstructor ? 'focus:border-sky-500' : 'focus:border-emerald-500'
                    }`}
                  />
                </div>
                {isClassInstructor ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Min Members</label>
                      <input
                        type="number"
                        min={2}
                        max={200}
                        value={newTeamMin}
                        onChange={(e) => setNewTeamMin(Math.max(2, Math.min(200, Number(e.target.value) || 2)))}
                        className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Max Members</label>
                      <input
                        type="number"
                        min={Math.max(2, newTeamMin)}
                        max={200}
                        placeholder="No limit"
                        value={newTeamMaxInput}
                        onChange={(e) => setNewTeamMaxInput(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs text-slate-700 dark:text-slate-300 space-y-1">
                    <p className="font-semibold text-emerald-700 dark:text-emerald-300">
                      Team Requirements Applied Automatically
                    </p>
                    <p>
                      · Team size: min <span className="font-mono font-semibold">{activeClass.targetGroupSize}</span> · max{' '}
                      <span className="font-mono font-semibold">
                        {activeClass.maxGroupSize != null ? `${activeClass.maxGroupSize} members` : 'No Limit'}
                      </span>
                    </p>
                    <p>· One team per student · You are enrolled as Team Lead upon creation</p>
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateTeam(false)}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 transition-colors cursor-pointer ${
                      isClassInstructor ? 'hover:border-sky-500/50' : 'hover:border-emerald-500/50'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg text-slate-950 disabled:opacity-60 transition-colors cursor-pointer ${
                      isClassInstructor
                        ? 'bg-sky-500 hover:bg-sky-400'
                        : 'bg-emerald-500 hover:bg-emerald-400'
                    }`}
                  >
                    {busy ? 'Creating...' : 'Create Team'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Class Rules Modal */}
        {showRulesModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">Group Formation Rules</h3>
                <button type="button" onClick={() => setShowRulesModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSaveRules} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Min Size (&gt; 1)</label>
                    <input
                      type="number"
                      min={2}
                      max={200}
                      step={1}
                      required
                      value={ruleTargetInput}
                      onChange={(e) => setRuleTargetInput(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Max Size (Optional)</label>
                    <input
                      type="number"
                      min={Math.max(2, Number.parseInt(ruleTargetInput, 10) || 2)}
                      max={200}
                      step={1}
                      placeholder="No limit"
                      value={ruleMaxInput}
                      onChange={(e) => setRuleMaxInput(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 -mt-2">
                  Min size must be greater than 1 (2–200). Max size must be at least Min size (up to 200), or leave blank for no limit.
                </p>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Remainder Mode (Auto-Assign)</label>
                  <select value={ruleRemainder} onChange={(e) => setRuleRemainder(e.target.value as RemainderMode)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]">
                    <option value="spread">Spread (+1 seat to full groups)</option>
                    <option value="small_group">Small Group (1 remainder team)</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={ruleAllowCreate} onChange={(e) => setRuleAllowCreate(e.target.checked)} className="rounded" />
                  Allow students to create new teams
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowRulesModal(false)} className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] cursor-pointer">Cancel</button>
                  <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer">Save Rules</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Interactive Random & Alphabetical Group Formation Modal */}
        {showAutoGroupModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
            <div className="w-full max-w-xl rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Group Students ({unassignedStudents.length} Unassigned)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Reuse the first group layout or create new groups with minimum and maximum member limits.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAutoGroupModal(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {teams.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-[#0a0a0b] border border-slate-200 dark:border-[#2a2a2d]">
                  <button
                    type="button"
                    onClick={() => setAutoUseFirstLayout(true)}
                    className={`py-2 px-2.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      autoUseFirstLayout
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Use first group layout ({teams.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoUseFirstLayout(false)}
                    className={`py-2 px-2.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      !autoUseFirstLayout
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Create new groups
                  </button>
                </div>
              )}

              {/* Grouping Method + Min / Max Group Size */}
              <div className="grid sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-5">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Grouping Method
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-[#0a0a0b] border border-slate-200 dark:border-[#2a2a2d]">
                    <button
                      type="button"
                      onClick={() => setGroupingMethod('random')}
                      className={`inline-flex items-center justify-center gap-1 py-2 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        groupingMethod === 'random'
                          ? 'bg-sky-500 text-slate-950'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      Random
                    </button>
                    <button
                      type="button"
                      onClick={() => setGroupingMethod('alphabetical')}
                      className={`inline-flex items-center justify-center gap-1 py-2 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                        groupingMethod === 'alphabetical'
                          ? 'bg-sky-500 text-slate-950'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <ArrowDownAZ className="w-3.5 h-3.5" />
                      A–Z
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-7 flex items-end gap-2">
                  <div className="flex-1">
                    <label
                      htmlFor="gw-group-min"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Min Size
                    </label>
                    <input
                      id="gw-group-min"
                      type="number"
                      min={2}
                      max={200}
                      value={autoGroupSize}
                      onChange={(e) => {
                        const nextMin = Math.max(2, Math.min(200, Number(e.target.value) || 2));
                        setAutoGroupSize(nextMin);
                        if (parsedAutoMaxSize !== null && parsedAutoMaxSize < nextMin) {
                          setAutoGroupMaxInput(String(nextMin));
                        }
                      }}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div className="flex-1">
                    <label
                      htmlFor="gw-group-max"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                    >
                      Max Size
                    </label>
                    <input
                      id="gw-group-max"
                      type="number"
                      min={autoGroupSize}
                      max={200}
                      placeholder="No limit"
                      value={autoGroupMaxInput}
                      onChange={(e) => setAutoGroupMaxInput(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  {groupingMethod === 'random' && (
                    <button
                      type="button"
                      onClick={() => setAutoGroupShuffleSeed((n) => n + 1)}
                      title="Re-shuffle random groups"
                      className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] hover:bg-slate-100 dark:hover:bg-[#1c1c1f] text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                    >
                      Shuffle
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 space-y-1.5">
                {autoUseFirstLayout && teams.length > 0 ? (
                  <p>
                    Using the existing first group layout ({teams.length} teams). Unassigned students are placed into open seats up to{' '}
                    <span className="font-mono font-semibold">{parsedAutoMaxSize ?? 'No limit'}</span> members per team without creating new groups.
                  </p>
                ) : (
                  <p>
                    Groups target{' '}
                    <span className="font-mono font-semibold">
                      {autoGroupSize}{parsedAutoMaxSize !== null ? `–${parsedAutoMaxSize}` : '+'}
                    </span>{' '}
                    members. Remainder students are automatically placed into formed groups so nobody is left alone.
                  </p>
                )}
                {!autoUseFirstLayout && teams.some((t) => !t.isLocked && t.memberCount < autoGroupSize) && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={fillExistingOpenTeams}
                      onChange={(e) => setFillExistingOpenTeams(e.target.checked)}
                    />
                    Fill existing open groups under {autoGroupSize} members first
                  </label>
                )}
              </div>

              <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-[#202023]/80 border border-slate-200 dark:border-[#2a2a2d] rounded-lg px-4">
                {(autoUseFirstLayout && teams.length > 0
                  ? autoAssignPlan.filter((i) => !i.isNew)
                  : autoAssignPlan
                ).map((item) => (
                  <div key={item.teamId} className="py-3">
                    <div className="flex items-center justify-between text-xs font-medium mb-1">
                      <span className="text-slate-900 dark:text-white">
                        {item.teamName}{' '}
                        <span className="text-slate-500 dark:text-slate-400 font-normal">
                          {item.isNew ? '(New Group)' : '(First Group Layout)'}
                        </span>
                      </span>
                      <span className="font-mono text-slate-500">
                        {item.finalCount} / {item.maxMembers ?? '∞'}
                        {item.finalCount > autoGroupSize ? ' (+remainder)' : ''}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {item.addedStudents.map((s) => s.displayName).join(', ')}
                    </p>
                  </div>
                ))}
                {autoUseFirstLayout && teams.length > 0 && autoAssignPlan.filter((i) => !i.isNew).length === 0 && (
                  <p className="py-5 text-center text-xs text-slate-500">
                    All existing teams are full or locked. Increase Max Size or switch to &ldquo;Create new groups&rdquo;.
                  </p>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lockAfterAssign}
                  onChange={(e) => setLockAfterAssign(e.target.checked)}
                />
                Lock teams in this class after grouping finishes
              </label>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAutoGroupModal(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    busy ||
                    (autoUseFirstLayout && teams.length > 0
                      ? autoAssignPlan.filter((i) => !i.isNew).length === 0
                      : autoAssignPlan.length === 0)
                  }
                  onClick={() => void handleConfirmAutoAssign()}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 cursor-pointer"
                >
                  {busy
                    ? 'Saving Groups...'
                    : autoUseFirstLayout && teams.length > 0
                      ? 'Apply to First Layout'
                      : `Confirm & Group (${unassignedStudents.length})`}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Create / Edit Task Umbrella Modal */}
        <TaskFormModal
          open={showCreateTask}
          mode={editingTask ? 'edit' : 'create'}
          activeClass={activeClass}
          teamsCount={teams.length}
          unassignedCount={unassignedStudents.length}
          gradingEngines={gradingEngines}
          initialTask={editingTask}
          busy={busy}
          onClose={() => {
            setShowCreateTask(false);
            setEditingTask(null);
          }}
          onSubmit={handleSubmitTaskForm}
          onError={(msg) => onToast(msg)}
        />

        {/* Instructor Task Detail / Question Bank / Group Assignments Modal */}
        <TaskDetailModal
          task={isClassInstructor ? activeTaskDetail : null}
          activeClass={activeClass}
          teams={teams}
          instructorUid={currentUid}
          instructorName={displayName}
          gradingEngines={gradingEngines}
          onChangeGradingEngine={isClassInstructor ? handleChangeTaskGradingEngine : undefined}
          initialTab={activeTaskDetailTab}
          onClose={() => setActiveTaskDetail(null)}
          onEditTask={(task) => {
            setEditingTask(task);
            setShowCreateTask(true);
          }}
          onDeleteTask={async (task) => {
            await deleteClassTask(activeClass.id, task.id);
            onToast(`Deleted "${task.title}".`);
          }}
          onToast={onToast}
        />
      </div>
    );
  }

  // --- CLASSES DIRECTORY ---
  const teachingClasses = classes.filter((c) => c.instructorId === currentUid);
  const enrolledClasses = classes.filter((c) => c.instructorId !== currentUid);
  const enrolledClassIdSet = new Set(enrolledClasses.map((c) => c.id));
  const pendingOrRejectedRequests = [
    ...studentJoinRequests.filter(
      (r) => !enrolledClassIdSet.has(r.classId) && (r.status === 'pending' || r.status === 'rejected'),
    ),
    ...(studentWorkspaceJoinRequests || [])
      .filter((r) => r.status === 'pending' || r.status === 'rejected')
      .map((w) => ({
        classId: w.workspaceId,
        className: `${w.workspaceTitle} (Team Workspace)`,
        classCode: w.courseCode,
        instructorName: w.instructorName,
        status: w.status,
      })),
  ];
  const classesWithPendingApprovals = teachingClasses
    .map((cls) => ({
      cls,
      pending: pendingRequestsByClassId[cls.id] || [],
    }))
    .filter((item) => item.pending.length > 0);
  const totalWaitingAcrossClasses = classesWithPendingApprovals.reduce(
    (sum, item) => sum + item.pending.length,
    0,
  );

  const handleInlineJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const code = inlineJoinCode.trim().toUpperCase();
    if (!code || !onSubmitJoinCode) return;
    setJoiningInline(true);
    try {
      await onSubmitJoinCode(code);
      setInlineJoinCode('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to submit class code.');
    } finally {
      setJoiningInline(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {activeMode === 'instructor' ? 'My Classes' : 'Enrolled Classes'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {activeMode === 'instructor'
              ? 'Teacher Role: create classes, approve waiting students manually or via AI CSV roster check, and track each class deadline.'
              : 'Student Role: submit a teacher class code to request access, track Pending vs. Approved classes, and join project groups.'}
          </p>
        </div>

        {activeMode === 'instructor' && isInstructorAccount && (
          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setShowCreateClass(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Class
            </button>
          </div>
        )}
      </div>

      {/* Student Inline Join Class Request Bar */}
      {activeMode === 'student' && onSubmitJoinCode && (
        <form
          onSubmit={handleInlineJoinSubmit}
          className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-4 flex flex-col sm:flex-row sm:items-center gap-3"
        >
          <div className="flex-1 min-w-0">
            <label htmlFor="inline-cls-code" className="block text-xs font-semibold text-slate-900 dark:text-white">
              Submit Teacher Class Code
            </label>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Entering a <span className="font-mono">CLS-</span> code sends a join request to your instructor for approval.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <input
              id="inline-cls-code"
              type="text"
              maxLength={32}
              value={inlineJoinCode}
              onChange={(e) => setInlineJoinCode(e.target.value.toUpperCase())}
              placeholder="CLS-XXXXX"
              className="w-40 sm:w-48 px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={joiningInline || !inlineJoinCode.trim()}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {joiningInline ? 'Sending...' : 'Request Join'}
            </button>
          </div>
        </form>
      )}

      {/* Teacher Multi-Class Pending Join Requests Overview */}
      {activeMode === 'instructor' && classesWithPendingApprovals.length > 0 && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/5 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <UserCheck className="w-4 h-4 text-amber-500" />
                Students Waiting for Approval Across Your Classes ({totalWaitingAcrossClasses})
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Select any class below to approve all students at once, verify one-by-one, or run AI CSV roster auto-approval.
              </p>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {classesWithPendingApprovals.map(({ cls, pending }) => (
              <button
                key={cls.id}
                type="button"
                onClick={() => {
                  setDetailTab('students');
                  onSelectClass(cls.id, 'students');
                }}
                className="text-left rounded-lg border border-amber-500/30 bg-white dark:bg-[#141416] p-3.5 hover:border-amber-500 transition-colors cursor-pointer flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-mono text-amber-600 dark:text-amber-400 font-semibold">
                    {cls.classCode}
                  </p>
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {cls.className}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {pending.length} student{pending.length === 1 ? '' : 's'} waiting
                  </p>
                </div>
                <span className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-amber-500 text-slate-950 shrink-0">
                  Review
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Student Pending / Declined Join Status Cards (Orange for Pending) */}
      {activeMode === 'student' && pendingOrRejectedRequests.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400">
            Pending Class Join Requests ({pendingOrRejectedRequests.length})
          </h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {pendingOrRejectedRequests.map((req) => {
              const isPending = req.status === 'pending';
              return (
                <div
                  key={req.classId}
                  className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 bg-white dark:bg-[#141416] ${
                    isPending
                      ? 'border-orange-500/45'
                      : 'border-rose-500/40'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {req.classCode}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${
                          isPending
                            ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/40'
                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/40'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {isPending ? 'Pending Approval' : 'Declined'}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white leading-snug">
                      {req.className}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Instructor: {req.instructorName}
                    </p>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-[#202023]/80">
                    {isPending
                      ? 'Waiting for teacher confirmation. This badge turns green automatically once approved.'
                      : 'Your request was declined. Ask your instructor or re-submit the class code.'}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Enrolled / Teaching Classes List */}
      {(() => {
        const items = activeMode === 'instructor' ? teachingClasses : enrolledClasses;
        if (items.length === 0 && (activeMode === 'instructor' || pendingOrRejectedRequests.length === 0)) {
          return (
            <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-12 text-center">
              <Users className="w-8 h-8 text-slate-400 mx-auto mb-3" />
              <p className="text-base font-medium text-slate-900 dark:text-white mb-1">
                {activeMode === 'instructor' ? 'No classes you teach yet' : 'No approved classes yet'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-5 max-w-md mx-auto">
                {activeMode === 'instructor'
                  ? 'Create your first class to generate shareable student class codes, team caps, and deadline countdowns.'
                  : 'Submit the class code shared by your instructor above to request access.'}
              </p>
              {activeMode === 'instructor' && isInstructorAccount && (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateClass(true)}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
                  >
                    Create First Class
                  </button>
                </div>
              )}
            </div>
          );
        }

        if (items.length === 0) return null;

        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400">
                {activeMode === 'instructor'
                  ? `Classes I Teach (${items.length})`
                  : `Approved Classes (${items.length})`}
              </h2>
            </div>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {items.map((cls) => {
                const classPendingCount = (pendingRequestsByClassId[cls.id] || []).length;

                return (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => {
                      const targetTab = classPendingCount > 0 && activeMode === 'instructor' ? 'students' : 'teams';
                      setDetailTab(targetTab);
                      onSelectClass(cls.id, targetTab);
                    }}
                    className={`group text-left rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] overflow-hidden hover:shadow-md transition-all cursor-pointer flex flex-col justify-between ${
                      activeMode === 'student' ? 'hover:border-emerald-500/60' : 'hover:border-sky-500/60'
                    }`}
                  >
                    <div
                      className={`p-5 text-white ${
                        activeMode === 'student'
                          ? 'bg-gradient-to-br from-emerald-600 to-teal-700'
                          : getClassBanner(cls.classCode)
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-white/90 mb-2">
                        <span className="font-semibold">{cls.classCode}</span>
                        {activeMode === 'student' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-400 text-slate-950 font-bold text-[10px]">
                            <CheckCircle2 className="w-3 h-3" />
                            Approved
                          </span>
                        ) : classPendingCount > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 font-bold text-[10px]">
                            {classPendingCount} waiting
                          </span>
                        ) : (
                          <span>Teaching</span>
                        )}
                      </div>
                      <h3 className="font-display text-lg font-semibold text-white leading-snug line-clamp-1 group-hover:underline">
                        {cls.className}
                      </h3>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <p className="text-xs text-white/80 truncate">
                          {cls.instructorName}
                        </p>
                        {onViewTeacherProfile && activeMode === 'student' && (
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              onViewTeacherProfile({
                                instructorId: cls.instructorId,
                                instructorName: cls.instructorName,
                                className: cls.className,
                              });
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                onViewTeacherProfile({
                                  instructorId: cls.instructorId,
                                  instructorName: cls.instructorName,
                                  className: cls.className,
                                });
                              }
                            }}
                            className="text-[11px] font-medium text-white underline underline-offset-2 decoration-white/60 hover:decoration-white shrink-0"
                          >
                            Teacher Bio
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="p-4 flex flex-col justify-between gap-3 flex-1">
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed min-h-[2rem]">
                        {cls.description || 'Collaborative group project governed by peer review and transparent assessment.'}
                      </p>

                      <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-[#202023]/80 text-xs font-mono text-slate-500 dark:text-slate-400">
                        <span>{cls.studentCount} students · {cls.teamCount} teams</span>
                        <ArrowRight className={`w-3.5 h-3.5 ${activeMode === 'student' ? 'text-emerald-500' : 'text-sky-500'}`} />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Create Class Modal (group sizing configured during task creation) */}
      {showCreateClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">Create Class</h2>
              <button type="button" onClick={() => setShowCreateClass(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateClassSubmit} className="space-y-4">
              <div className="grid sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Class Name</label>
                  <input type="text" required minLength={2} maxLength={150} value={className} onChange={(e) => setClassName(e.target.value)} placeholder="Database Systems — Sec A" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] focus:outline-none focus:border-sky-500" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Custom Code</label>
                  <input type="text" maxLength={24} value={customClassCode} onChange={(e) => setCustomClassCode(e.target.value.toUpperCase())} placeholder="Optional" className="w-full px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] focus:outline-none focus:border-sky-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Description</label>
                <textarea rows={2} maxLength={300} value={classDesc} onChange={(e) => setClassDesc(e.target.value)} placeholder="Term overview and group project expectations." className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] resize-none focus:outline-none focus:border-sky-500" />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Group sizes, task deadlines, and team layout options are configured when you create a task inside this class.
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateClass(false)} className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] cursor-pointer">Cancel</button>
                <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer">
                  {busy ? 'Creating...' : 'Create Class'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
