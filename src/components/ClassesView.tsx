import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Copy,
  Link2,
  Lock,
  Plus,
  Settings2,
  Trash2,
  Unlock,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { computeAutoAssignPlan, type AutoAssignTeamOutput } from '../lib/autoAssign.ts';
import {
  createClass,
  createClassTask,
  createClassTeam,
  deleteClassTask,
  executeAutoAssign,
  joinClassTeamTransactional,
  leaveClass,
  toggleTeamLock,
  updateClassRules,
} from '../lib/classroomService.ts';
import { db } from '../lib/firebase.ts';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors.ts';
import type {
  ClassEnrollment,
  ClassRecord,
  ClassTask,
  ClassTeam,
  RemainderMode,
} from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

interface ClassesViewProps {
  currentUid: string;
  displayName: string;
  avatarUrl: string;
  isGlobalAdmin: boolean;
  isInstructorAccount: boolean;
  activeMode: 'instructor' | 'student';
  onSwitchToInstructor: () => Promise<void>;
  classes: ClassRecord[];
  selectedClassId: string | null;
  onSelectClass: (classId: string | null) => void;
  onRefreshClasses: (selectId?: string) => Promise<void>;
  onOpenWorkspace: (workspaceId: string, meta?: { title: string; courseCode: string }) => void;
  onOpenJoinCode: () => void;
  onToast: (msg: string) => void;
}

const CLASS_BANNERS = [
  'bg-gradient-to-br from-sky-600 to-cyan-700',
  'bg-gradient-to-br from-emerald-600 to-teal-700',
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
  onSwitchToInstructor,
  classes,
  selectedClassId,
  onSelectClass,
  onRefreshClasses,
  onOpenWorkspace,
  onOpenJoinCode,
  onToast,
}: ClassesViewProps) {
  const [detailTab, setDetailTab] = useState<'teams' | 'students' | 'tasks'>('teams');

  // Create Class Modal
  const [showCreateClass, setShowCreateClass] = useState(false);
  const [className, setClassName] = useState('');
  const [customClassCode, setCustomClassCode] = useState('');
  const [classDesc, setClassDesc] = useState('');
  const [targetSize, setTargetSize] = useState(3);
  const [maxSize, setMaxSize] = useState(4);
  const [allowStudentCreate, setAllowStudentCreate] = useState(true);
  const [remainderMode, setRemainderMode] = useState<RemainderMode>('spread');
  const [deadline, setDeadline] = useState('');
  const [busy, setBusy] = useState(false);

  // Live subcollections for selected class
  const activeClass = classes.find((c) => c.id === selectedClassId) || null;
  // Teacher controls require owning the class (or global admin) AND being in Instructor mode
  const isClassOwner = Boolean(
    activeClass && (activeClass.instructorId === currentUid || isGlobalAdmin),
  );
  const isClassInstructor = Boolean(isClassOwner && activeMode === 'instructor');
  const [confirmLeave, setConfirmLeave] = useState(false);

  const [enrollments, setEnrollments] = useState<ClassEnrollment[]>([]);
  const [teams, setTeams] = useState<ClassTeam[]>([]);
  const [tasks, setTasks] = useState<ClassTask[]>([]);

  // Modals inside Class Detail
  const [showCreateTeam, setShowCreateTeam] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamMax, setNewTeamMax] = useState(4);

  const [showRulesModal, setShowRulesModal] = useState(false);
  const [ruleTarget, setRuleTarget] = useState(3);
  const [ruleMax, setRuleMax] = useState(4);
  const [ruleAllowCreate, setRuleAllowCreate] = useState(true);
  const [ruleRemainder, setRuleRemainder] = useState<RemainderMode>('spread');
  const [ruleDeadline, setRuleDeadline] = useState('');

  const [showCreateTask, setShowCreateTask] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskMarks, setTaskMarks] = useState(50);
  const [taskDue, setTaskDue] = useState('');

  const [autoAssignPlan, setAutoAssignPlan] = useState<AutoAssignTeamOutput[] | null>(null);
  const [lockAfterAssign, setLockAfterAssign] = useState(true);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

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
      return;
    }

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
    return () => {
      u1();
      u2();
      u3();
    };
  }, [activeClass?.id]);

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
    setBusy(true);
    try {
      const created = await createClass({
        instructorUid: currentUid,
        instructorName: displayName,
        className,
        customCode: customClassCode,
        description: classDesc,
        targetGroupSize: targetSize,
        maxGroupSize: maxSize,
        allowStudentCreateGroup: allowStudentCreate,
        remainderMode,
        formationDeadline: deadline,
      });
      setShowCreateClass(false);
      setClassName('');
      setCustomClassCode('');
      setClassDesc('');
      await onRefreshClasses(created.id);
      setDetailTab('teams');
      onToast(`Created class ${created.classCode}. Share the invite link with students!`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to create class.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTeamSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeClass) return;
    setBusy(true);
    try {
      await createClassTeam({
        classRecord: activeClass,
        creatorUid: currentUid,
        creatorName: displayName,
        avatarUrl,
        teamName: newTeamName,
        isInstructor: isClassInstructor,
        customMaxMembers: isClassInstructor ? newTeamMax : undefined,
        addCreatorAsMember: !isClassInstructor,
      });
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
      onToast(`Joined ${res.teamName}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to join team.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenAutoAssign = () => {
    if (!activeClass) return;
    const membersByTeam = new Map<string, string[]>();
    for (const enr of enrollments) {
      if (enr.teamId) {
        const list = membersByTeam.get(enr.teamId) || [];
        list.push(enr.userId);
        membersByTeam.set(enr.teamId, list);
      }
    }
    const plan = computeAutoAssignPlan({
      existingTeams: teams.map((t) => ({
        id: t.id,
        teamName: t.teamName,
        memberIds: membersByTeam.get(t.id) || [],
        maxMembers: t.maxMembers,
        isLocked: t.isLocked,
      })),
      unassignedStudents: unassignedStudents.map((s) => ({
        userId: s.userId,
        displayName: s.displayName,
        avatarUrl: s.avatarUrl,
      })),
      targetSize: activeClass.targetGroupSize,
      maxSize: activeClass.maxGroupSize,
      remainderMode: activeClass.remainderMode,
    });
    if (plan.length === 0) {
      onToast('No unassigned students to place right now.');
      return;
    }
    setAutoAssignPlan(plan);
  };

  const handleConfirmAutoAssign = async () => {
    if (!activeClass || !autoAssignPlan) return;
    setBusy(true);
    try {
      await executeAutoAssign({
        classRecord: activeClass,
        instructorUid: currentUid,
        instructorName: displayName,
        plan: autoAssignPlan,
        lockAfterAssign,
        existingTeams: teams,
      });
      setAutoAssignPlan(null);
      onToast('Auto-assign completed and team rosters updated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to auto-assign students.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRules = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeClass) return;
    setBusy(true);
    try {
      await updateClassRules(activeClass.id, {
        targetGroupSize: ruleTarget,
        maxGroupSize: ruleMax,
        allowStudentCreateGroup: ruleAllowCreate,
        remainderMode: ruleRemainder,
        formationDeadline: ruleDeadline,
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

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeClass) return;
    setBusy(true);
    try {
      await createClassTask({
        classId: activeClass.id,
        instructorUid: currentUid,
        title: taskTitle,
        description: taskDesc,
        maxMarks: taskMarks,
        dueDate: taskDue,
      });
      setShowCreateTask(false);
      setTaskTitle('');
      setTaskDesc('');
      setTaskDue('');
      onToast('Task assigned to class.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to create task.');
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
    const bannerClass = getClassBanner(activeClass.classCode);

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
            <p className="text-xs text-white/75 mt-3">
              Instructor: {activeClass.instructorName}
              {activeClass.formationDeadline ? ` · Team deadline ${activeClass.formationDeadline}` : ''}
            </p>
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
                    setRuleTarget(activeClass.targetGroupSize);
                    setRuleMax(activeClass.maxGroupSize);
                    setRuleAllowCreate(activeClass.allowStudentCreateGroup);
                    setRuleRemainder(activeClass.remainderMode);
                    setRuleDeadline(activeClass.formationDeadline);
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

        {/* 3 Core Tabs: Teams, Students, Tasks */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#141416]">
            {([
              { id: 'teams', label: `Teams (${teams.length})` },
              { id: 'students', label: `Students (${enrollments.length})` },
              { id: 'tasks', label: `Tasks (${tasks.length})` },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDetailTab(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  detailTab === tab.id
                    ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {detailTab === 'teams' && (
            <div className="flex flex-wrap items-center gap-2">
              {isClassInstructor && unassignedStudents.length > 0 && (
                <button
                  type="button"
                  onClick={handleOpenAutoAssign}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 cursor-pointer whitespace-nowrap"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Auto-Assign {unassignedStudents.length} Unassigned
                </button>
              )}
              {canCreateTeam && (
                <button
                  type="button"
                  onClick={() => {
                    setNewTeamMax(activeClass.maxGroupSize);
                    setShowCreateTeam(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer whitespace-nowrap"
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
              onClick={() => setShowCreateTask(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Task
            </button>
          )}
        </div>

        {/* TEAMS TAB */}
        {detailTab === 'teams' && (
          teams.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-12 text-center">
              <Users className="w-7 h-7 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900 dark:text-white mb-1">
                No teams formed yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-5 max-w-md mx-auto">
                Create groups directly or allow students to self-form using the class cap of {activeClass.maxGroupSize} members per team.
              </p>
              {canCreateTeam && (
                <button
                  type="button"
                  onClick={() => setShowCreateTeam(true)}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
                >
                  Create First Team
                </button>
              )}
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {teams.map((team) => {
                const isMember = myEnrollment?.teamId === team.id;
                const isFull = team.memberCount >= team.maxMembers;
                const canJoin = !isClassInstructor && !myEnrollment?.teamId && !team.isLocked && !isFull;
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
                        <span>{team.memberCount} / {team.maxMembers} seats</span>
                        <span>{Math.round((team.memberCount / team.maxMembers) * 100)}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#1c1c1f] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${team.isLocked ? 'bg-amber-500' : 'bg-sky-400'}`}
                          style={{ width: `${Math.min(100, Math.round((team.memberCount / team.maxMembers) * 100))}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-[#202023]/80">
                      <button
                        type="button"
                        onClick={() => void copyText(inviteLink, team.id, `Copied invite link for ${team.teamName}.`)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#2a2a2d] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] cursor-pointer"
                      >
                        {copiedKey === team.id ? <CheckCircle2 className="w-3 h-3 text-emerald-500" /> : <Link2 className="w-3 h-3" />}
                        Invite
                      </button>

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
                          className="ml-auto px-3 py-1.5 text-[11px] font-semibold rounded-md bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
                        >
                          Join Team
                        </button>
                      )}

                      {(isClassInstructor || isMember) && team.workspaceId && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenWorkspace(team.workspaceId, {
                              title: `${activeClass.className} — ${team.teamName}`.slice(0, 100),
                              courseCode: activeClass.classCode,
                            })
                          }
                          className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-medium rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                        >
                          Open Workspace
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {/* STUDENTS TAB */}
        {detailTab === 'students' && (
          <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-[#202023]/80 flex flex-wrap items-center gap-4 text-xs font-mono text-slate-500 dark:text-slate-400">
              <span>Total: {enrollments.length}</span>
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
                        No students enrolled yet. Share the Signup or Auto-Join link above.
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
                            {s.teamId ? 'Assigned' : 'Unassigned'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TASKS TAB */}
        {detailTab === 'tasks' && (
          tasks.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-12 text-center">
              <ClipboardList className="w-7 h-7 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900 dark:text-white mb-1">
                No tasks assigned yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Class tasks list shared milestones and maximum mark allocations for all teams.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#2a2a2d] rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416]">
              {tasks.map((t) => (
                <div key={t.id} className="p-5 flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      {t.title}
                    </h3>
                    <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 mt-1">
                      <span>{t.maxMarks} max marks</span>
                      {t.dueDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Due {t.dueDate}</span>
                        </>
                      )}
                    </div>
                    {t.description && (
                      <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                        {t.description}
                      </p>
                    )}
                  </div>
                  {isClassInstructor && (
                    <button
                      type="button"
                      onClick={() => void deleteClassTask(activeClass.id, t.id)}
                      aria-label="Delete task"
                      className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )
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
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                  />
                </div>
                {isClassInstructor ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Max Members</label>
                    <input
                      type="number"
                      min={2}
                      max={25}
                      value={newTeamMax}
                      onChange={(e) => setNewTeamMax(Number(e.target.value) || activeClass.maxGroupSize)}
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Maximum size is automatically set to {activeClass.maxGroupSize} members by class rules.
                  </p>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowCreateTeam(false)} className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] cursor-pointer">
                    Cancel
                  </button>
                  <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer">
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
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Target Size</label>
                    <input type="number" min={2} max={20} value={ruleTarget} onChange={(e) => setRuleTarget(Number(e.target.value) || 3)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Max Cap</label>
                    <input type="number" min={ruleTarget} max={20} value={ruleMax} onChange={(e) => setRuleMax(Number(e.target.value) || ruleTarget)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Remainder Mode (Auto-Assign)</label>
                  <select value={ruleRemainder} onChange={(e) => setRuleRemainder(e.target.value as RemainderMode)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]">
                    <option value="spread">Spread (+1 seat to full groups)</option>
                    <option value="small_group">Small Group (1 remainder team)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Formation Deadline (optional)</label>
                  <input type="date" value={ruleDeadline} onChange={(e) => setRuleDeadline(e.target.value)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]" />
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

        {/* Auto-Assign Preview Modal */}
        {autoAssignPlan && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
            <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                  Auto-Assign Preview ({activeClass.remainderMode === 'spread' ? 'Spread' : 'Small Group'})
                </h3>
                <button type="button" onClick={() => setAutoAssignPlan(null)} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Pass 1 fills under-sized unlocked teams smallest first. Pass 2 chunks leftovers into target size {activeClass.targetGroupSize}.
              </p>
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-[#202023]/80 mb-4">
                {autoAssignPlan.map((item) => (
                  <div key={item.teamId} className="py-3">
                    <div className="flex items-center justify-between text-xs font-medium mb-1">
                      <span className="text-slate-900 dark:text-white">
                        {item.teamName} {item.isNew ? '(New Team)' : '(Fill)'}
                      </span>
                      <span className="font-mono text-slate-500">{item.finalCount} / {item.maxMembers}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      + {item.addedStudents.map((s) => s.displayName).join(', ')}
                    </p>
                  </div>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 mb-4 cursor-pointer">
                <input type="checkbox" checked={lockAfterAssign} onChange={(e) => setLockAfterAssign(e.target.checked)} />
                Lock all teams in this class after auto-assign finishes
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAutoAssignPlan(null)} className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] cursor-pointer">Cancel</button>
                <button type="button" disabled={busy} onClick={() => void handleConfirmAutoAssign()} className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer">
                  {busy ? 'Assigning...' : 'Confirm & Assign'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Create Task Modal */}
        {showCreateTask && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">Assign Class Task</h3>
                <button type="button" onClick={() => setShowCreateTask(false)} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreateTask} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Task Title</label>
                  <input type="text" required maxLength={140} value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Milestone 1: Architecture Spec" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Instructions</label>
                  <textarea rows={3} maxLength={1000} value={taskDesc} onChange={(e) => setTaskDesc(e.target.value)} placeholder="Deliverables and peer-review expectations." className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] resize-none" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Max Marks</label>
                    <input type="number" min={1} max={1000} value={taskMarks} onChange={(e) => setTaskMarks(Number(e.target.value) || 50)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Due Date</label>
                    <input type="date" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]" />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowCreateTask(false)} className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] cursor-pointer">Cancel</button>
                  <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer">Post Task</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- CLASSES DIRECTORY & ADMIN TEACHER CODES ---
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {activeMode === 'instructor' ? 'My Classes' : 'Enrolled Classes'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {activeMode === 'instructor'
              ? 'Teacher Role: create courses, share class codes, form capped teams, and auto-assign students.'
              : 'Student Role: join classes with a code, view assigned tasks, and collaborate in your group workspace.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
          {activeMode === 'student' && (
            <button
              type="button"
              onClick={onOpenJoinCode}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer whitespace-nowrap"
            >
              Join with Code
            </button>
          )}
          {activeMode === 'instructor' && isInstructorAccount ? (
            <button
              type="button"
              onClick={() => setShowCreateClass(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Class
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void onSwitchToInstructor()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 cursor-pointer whitespace-nowrap"
            >
              Switch to Instructor
            </button>
          )}
        </div>
      </div>

      {classes.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-12 text-center">
          <Users className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-base font-medium text-slate-900 dark:text-white mb-1">
            No classes yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-5 max-w-md mx-auto">
            {activeMode === 'instructor'
              ? 'Create your first class to generate shareable student class codes, team caps, and automated assignment tools.'
              : 'Join a class with the code shared by your instructor—or switch to Instructor mode if you want to create your own class.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {activeMode === 'instructor' && isInstructorAccount ? (
              <button
                type="button"
                onClick={() => setShowCreateClass(true)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
              >
                Create First Class
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onOpenJoinCode}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
                >
                  Join with Invite Code
                </button>
                <button
                  type="button"
                  onClick={() => void onSwitchToInstructor()}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] cursor-pointer"
                >
                  Switch to Instructor Mode
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        (() => {
          const teachingClasses = classes.filter((c) => c.instructorId === currentUid);
          const enrolledClasses = classes.filter((c) => c.instructorId !== currentUid);
          const sections =
            activeMode === 'instructor'
              ? [{ title: 'Classes I Teach', items: teachingClasses, roleLabel: 'Teaching' }]
              : [{ title: 'Classes I Joined as Student', items: enrolledClasses, roleLabel: 'Enrolled' }];

          const visibleSections = sections.filter((s) => s.items.length > 0);
          if (visibleSections.length === 0) {
            return (
              <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-12 text-center">
                <Users className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <p className="text-base font-medium text-slate-900 dark:text-white mb-1">
                  {activeMode === 'instructor' ? 'No classes you teach yet' : 'No enrolled classes yet'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-5 max-w-md mx-auto">
                  {activeMode === 'instructor'
                    ? 'Create your first class to generate shareable student class codes and manage teams.'
                    : 'Join a class using the code shared by your instructor.'}
                </p>
                {activeMode === 'instructor' && isInstructorAccount ? (
                  <button
                    type="button"
                    onClick={() => setShowCreateClass(true)}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
                  >
                    Create First Class
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenJoinCode}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
                  >
                    Join with Invite Code
                  </button>
                )}
              </div>
            );
          }

          return (
            <div className="space-y-6">
              {visibleSections.map((section) => (
                  <div key={section.title} className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400">
                        {section.title} ({section.items.length})
                      </h2>
                    </div>
                    <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {section.items.map((cls) => (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => {
                            setDetailTab('teams');
                            onSelectClass(cls.id);
                          }}
                          className="group text-left rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] overflow-hidden hover:border-sky-500/60 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
                        >
                          <div className={`p-5 text-white ${getClassBanner(cls.classCode)}`}>
                            <div className="flex items-center justify-between text-[11px] font-mono text-white/85 mb-2">
                              <span className="font-semibold">{cls.classCode}</span>
                              <span>{section.roleLabel}</span>
                            </div>
                            <h3 className="font-display text-lg font-semibold text-white leading-snug line-clamp-1 group-hover:underline">
                              {cls.className}
                            </h3>
                            <p className="text-xs text-white/80 mt-1 truncate">
                              {cls.instructorName}
                            </p>
                          </div>
                          <div className="p-4 flex flex-col justify-between gap-3 flex-1">
                            <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed min-h-[2rem]">
                              {cls.description || 'Collaborative group project governed by peer review and transparent assessment.'}
                            </p>
                            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-[#202023]/80 text-xs font-mono text-slate-500 dark:text-slate-400">
                              <span>{cls.studentCount} students · {cls.teamCount} teams</span>
                              <ArrowRight className="w-3.5 h-3.5 text-sky-500" />
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          );
        })()
      )}

      {/* Create Class Modal */}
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
                  <input type="text" required maxLength={150} value={className} onChange={(e) => setClassName(e.target.value)} placeholder="Database Systems — Sec A" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Custom Code</label>
                  <input type="text" maxLength={24} value={customClassCode} onChange={(e) => setCustomClassCode(e.target.value.toUpperCase())} placeholder="Auto (CLS-...)" className="w-full px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Description</label>
                <textarea rows={2} maxLength={300} value={classDesc} onChange={(e) => setClassDesc(e.target.value)} placeholder="Term overview and group project expectations." className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] resize-none" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Target Size</label>
                  <input type="number" min={2} max={20} value={targetSize} onChange={(e) => setTargetSize(Number(e.target.value) || 3)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Max Size</label>
                  <input type="number" min={targetSize} max={20} value={maxSize} onChange={(e) => setMaxSize(Number(e.target.value) || 4)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Remainder</label>
                  <select value={remainderMode} onChange={(e) => setRemainderMode(e.target.value as RemainderMode)} className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]">
                    <option value="spread">Spread</option>
                    <option value="small_group">Small Group</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Formation Deadline</label>
                  <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]" />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 mt-5 cursor-pointer">
                  <input type="checkbox" checked={allowStudentCreate} onChange={(e) => setAllowStudentCreate(e.target.checked)} />
                  Students can create teams
                </label>
              </div>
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
