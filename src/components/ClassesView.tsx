import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Copy,
  KeyRound,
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
  createTeacherInviteCode,
  deleteClassTask,
  executeAutoAssign,
  fetchTeacherInviteCodes,
  joinClassTeamTransactional,
  toggleTeacherInviteCode,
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
  TeacherInviteCode,
} from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

interface ClassesViewProps {
  currentUid: string;
  displayName: string;
  avatarUrl: string;
  isGlobalAdmin: boolean;
  isInstructorAccount: boolean;
  classes: ClassRecord[];
  selectedClassId: string | null;
  onSelectClass: (classId: string | null) => void;
  onRefreshClasses: (selectId?: string) => Promise<void>;
  onOpenWorkspace: (workspaceId: string, meta?: { title: string; courseCode: string }) => void;
  onOpenJoinCode: () => void;
  onToast: (msg: string) => void;
}

export function ClassesView({
  currentUid,
  displayName,
  avatarUrl,
  isGlobalAdmin,
  isInstructorAccount,
  classes,
  selectedClassId,
  onSelectClass,
  onRefreshClasses,
  onOpenWorkspace,
  onOpenJoinCode,
  onToast,
}: ClassesViewProps) {
  const [directoryTab, setDirectoryTab] = useState<'classes' | 'teacher_codes'>('classes');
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

  // Admin Teacher Invite Codes
  const [teacherCodes, setTeacherCodes] = useState<TeacherInviteCode[]>([]);
  const [tchLabel, setTchLabel] = useState('');
  const [tchCustomCode, setTchCustomCode] = useState('');
  const [tchMaxUses, setTchMaxUses] = useState(5);

  // Live subcollections for selected class
  const activeClass = classes.find((c) => c.id === selectedClassId) || null;
  const isClassInstructor = Boolean(
    activeClass && (activeClass.instructorId === currentUid || isGlobalAdmin),
  );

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
    if (!isGlobalAdmin || directoryTab !== 'teacher_codes') return;
    fetchTeacherInviteCodes()
      .then(setTeacherCodes)
      .catch(() => setTeacherCodes([]));
  }, [isGlobalAdmin, directoryTab]);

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

  const handleCreateTeacherCode = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await createTeacherInviteCode({
        adminUid: currentUid,
        label: tchLabel,
        customCode: tchCustomCode,
        maxUses: tchMaxUses,
      });
      setTeacherCodes((prev) => [created, ...prev]);
      setTchLabel('');
      setTchCustomCode('');
      onToast(`Generated teacher invite code ${created.code}.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to generate code.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTeacherCode = async (code: string, isActive: boolean) => {
    await toggleTeacherInviteCode(code, !isActive);
    setTeacherCodes((prev) => prev.map((c) => (c.code === code ? { ...c, isActive: !isActive } : c)));
    onToast(`Code ${code} ${!isActive ? 'activated' : 'paused'}.`);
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

  // --- CLASS DETAIL PAGE ---
  if (activeClass) {
    const signupUrl = `${origin}/?code=${activeClass.classCode}`;
    const autoJoinUrl = `${origin}/?class_code=${activeClass.classCode}`;
    const canCreateTeam =
      isClassInstructor ||
      (activeClass.allowStudentCreateGroup && !myEnrollment?.teamId);

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => onSelectClass(null)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Classes
        </button>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-[#1E293B]">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 mb-2">
              <span className="text-sky-600 dark:text-sky-400 font-semibold">{activeClass.classCode}</span>
              <span aria-hidden="true">·</span>
              <span>{enrollments.length} enrolled</span>
              <span aria-hidden="true">·</span>
              <span>{teams.length} teams</span>
              <span aria-hidden="true">·</span>
              <span>Target {activeClass.targetGroupSize} / Max {activeClass.maxGroupSize}</span>
              {activeClass.formationDeadline && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Deadline {activeClass.formationDeadline}</span>
                </>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {activeClass.className}
            </h1>
            {activeClass.description && (
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-2xl">
                {activeClass.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void copyText(signupUrl, 'signup', 'Copied new-student signup link.')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 cursor-pointer whitespace-nowrap"
            >
              {copiedKey === 'signup' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <Link2 className="w-3.5 h-3.5" />}
              Signup Link
            </button>
            <button
              type="button"
              onClick={() => void copyText(autoJoinUrl, 'join', 'Copied auto-enroll link for existing students.')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 cursor-pointer whitespace-nowrap"
            >
              {copiedKey === 'join' ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              Auto-Join Link
            </button>
            {isClassInstructor && (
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
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 cursor-pointer whitespace-nowrap"
              >
                <Settings2 className="w-3.5 h-3.5" />
                Rules
              </button>
            )}
          </div>
        </div>

        {/* 3 Core Tabs: Teams, Students, Tasks */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0E1522]">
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
                    ? 'bg-white dark:bg-[#1A2538] text-slate-900 dark:text-white shadow-sm'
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
            <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-12 text-center">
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
                    className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-5 flex flex-col justify-between gap-4"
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
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${team.isLocked ? 'bg-amber-500' : 'bg-sky-400'}`}
                          style={{ width: `${Math.min(100, Math.round((team.memberCount / team.maxMembers) * 100))}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => void copyText(inviteLink, team.id, `Copied invite link for ${team.teamName}.`)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {copiedKey === team.id ? <CheckCircle2 className="w-3 h-3 text-emerald-500" /> : <Link2 className="w-3 h-3" />}
                        Invite
                      </button>

                      {isClassInstructor && (
                        <button
                          type="button"
                          onClick={() => void toggleTeamLock(activeClass.id, team.id, !team.isLocked)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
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
          <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center gap-4 text-xs font-mono text-slate-500 dark:text-slate-400">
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
                  <tr className="border-b border-slate-100 dark:border-slate-800/80 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    <th className="py-3 pl-5 pr-3 font-medium">Student</th>
                    <th className="py-3 px-3 font-medium">Assigned Team</th>
                    <th className="py-3 pl-3 pr-5 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {enrollments.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-10 text-center text-sm text-slate-500">
                        No students enrolled yet. Share the Signup or Auto-Join link above.
                      </td>
                    </tr>
                  ) : (
                    enrollments.map((s) => (
                      <tr key={s.userId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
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
            <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-12 text-center">
              <ClipboardList className="w-7 h-7 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900 dark:text-white mb-1">
                No tasks assigned yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Class tasks list shared milestones and maximum mark allocations for all teams.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E293B] rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522]">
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
            <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-6">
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
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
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
                      className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Maximum size is automatically set to {activeClass.maxGroupSize} members by class rules.
                  </p>
                )}
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowCreateTeam(false)} className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">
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
            <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-6">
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
                    <input type="number" min={2} max={20} value={ruleTarget} onChange={(e) => setRuleTarget(Number(e.target.value) || 3)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Max Cap</label>
                    <input type="number" min={ruleTarget} max={20} value={ruleMax} onChange={(e) => setRuleMax(Number(e.target.value) || ruleTarget)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Remainder Mode (Auto-Assign)</label>
                  <select value={ruleRemainder} onChange={(e) => setRuleRemainder(e.target.value as RemainderMode)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]">
                    <option value="spread">Spread (+1 seat to full groups)</option>
                    <option value="small_group">Small Group (1 remainder team)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Formation Deadline (optional)</label>
                  <input type="date" value={ruleDeadline} onChange={(e) => setRuleDeadline(e.target.value)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={ruleAllowCreate} onChange={(e) => setRuleAllowCreate(e.target.checked)} className="rounded" />
                  Allow students to create new teams
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowRulesModal(false)} className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">Cancel</button>
                  <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer">Save Rules</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Auto-Assign Preview Modal */}
        {autoAssignPlan && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
            <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-6">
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
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 mb-4">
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
                <button type="button" onClick={() => setAutoAssignPlan(null)} className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">Cancel</button>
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
            <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">Assign Class Task</h3>
                <button type="button" onClick={() => setShowCreateTask(false)} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreateTask} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Task Title</label>
                  <input type="text" required maxLength={140} value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Milestone 1: Architecture Spec" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Instructions</label>
                  <textarea rows={3} maxLength={1000} value={taskDesc} onChange={(e) => setTaskDesc(e.target.value)} placeholder="Deliverables and peer-review expectations." className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] resize-none" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Max Marks</label>
                    <input type="number" min={1} max={1000} value={taskMarks} onChange={(e) => setTaskMarks(Number(e.target.value) || 50)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Due Date</label>
                    <input type="date" value={taskDue} onChange={(e) => setTaskDue(e.target.value)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowCreateTask(false)} className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">Cancel</button>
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
            Classes &amp; Teams
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Organize courses, share invite links, form capped teams, and auto-assign unassigned students.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={onOpenJoinCode}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 cursor-pointer whitespace-nowrap"
          >
            Join with Code
          </button>
          {isInstructorAccount && (
            <button
              type="button"
              onClick={() => setShowCreateClass(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Class
            </button>
          )}
        </div>
      </div>

      {isGlobalAdmin && (
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0E1522] self-start w-fit">
          <button
            type="button"
            onClick={() => setDirectoryTab('classes')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              directoryTab === 'classes' ? 'bg-white dark:bg-[#1A2538] text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Classes ({classes.length})
          </button>
          <button
            type="button"
            onClick={() => setDirectoryTab('teacher_codes')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              directoryTab === 'teacher_codes' ? 'bg-white dark:bg-[#1A2538] text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            Teacher Invite Codes
          </button>
        </div>
      )}

      {directoryTab === 'teacher_codes' && isGlobalAdmin ? (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateTeacherCode}
            className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-5 space-y-4"
          >
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Issue Teacher Invite Code
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Share this code with instructors so they can safely unlock teacher privileges on signup or inside the app.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Label</label>
              <input type="text" required maxLength={120} value={tchLabel} onChange={(e) => setTchLabel(e.target.value)} placeholder="CS Faculty Fall 2026" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Custom Code</label>
                <input type="text" maxLength={24} value={tchCustomCode} onChange={(e) => setTchCustomCode(e.target.value.toUpperCase())} placeholder="Auto (TCH-...)" className="w-full px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Max Uses (0=∞)</label>
                <input type="number" min={0} max={1000} value={tchMaxUses} onChange={(e) => setTchMaxUses(Number(e.target.value) || 0)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
              </div>
            </div>
            <button type="submit" disabled={busy} className="w-full py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer">
              Generate Teacher Code
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800/80 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    <th className="py-3 pl-5 pr-3 font-medium">Code</th>
                    <th className="py-3 px-3 font-medium">Label</th>
                    <th className="py-3 px-3 font-medium text-right">Uses</th>
                    <th className="py-3 px-3 font-medium">Status</th>
                    <th className="py-3 pl-3 pr-5 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {teacherCodes.length === 0 ? (
                    <tr><td colSpan={5} className="py-10 text-center text-sm text-slate-500">No teacher codes issued yet.</td></tr>
                  ) : (
                    teacherCodes.map((c) => (
                      <tr key={c.code}>
                        <td className="py-3 pl-5 pr-3 font-mono text-xs font-semibold text-sky-600 dark:text-sky-400">{c.code}</td>
                        <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300">{c.label}</td>
                        <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
                          {c.usedCount} / {c.maxUses === 0 ? '∞' : c.maxUses}
                        </td>
                        <td className="py-3 px-3 text-xs">
                          <span className={c.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}>
                            {c.isActive ? 'Active' : 'Paused'}
                          </span>
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => void copyText(`${origin}/?code=${c.code}`, c.code, `Copied teacher signup link for ${c.code}.`)}
                            className="text-xs text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                          >
                            Copy Link
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleTeacherCode(c.code, c.isActive)}
                            className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            {c.isActive ? 'Pause' : 'Enable'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : classes.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-12 text-center">
          <Users className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-base font-medium text-slate-900 dark:text-white mb-1">
            No classes yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-5 max-w-md mx-auto">
            {isInstructorAccount
              ? 'Create your first class to generate shareable student links, team caps, and automated assignment tools.'
              : 'Join a class with the code shared by your instructor (or redeem a TCH- teacher code to teach your own class).'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {isInstructorAccount && (
              <button
                type="button"
                onClick={() => setShowCreateClass(true)}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
              >
                Create First Class
              </button>
            )}
            <button
              type="button"
              onClick={onOpenJoinCode}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              Enter Invite Code
            </button>
          </div>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {classes.map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => {
                setDetailTab('teams');
                onSelectClass(cls.id);
              }}
              className="text-left rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-5 hover:border-sky-500/50 transition-colors cursor-pointer flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-center justify-between text-xs font-mono mb-2">
                  <span className="text-sky-600 dark:text-sky-400 font-semibold">{cls.classCode}</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {cls.instructorId === currentUid ? 'Teaching' : 'Enrolled'}
                  </span>
                </div>
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-1">
                  {cls.className}
                </h3>
                {cls.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                    {cls.description}
                  </p>
                )}
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs font-mono text-slate-500 dark:text-slate-400">
                <span>{cls.studentCount} students · {cls.teamCount} teams</span>
                <ArrowRight className="w-3.5 h-3.5 text-sky-500" />
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Create Class Modal */}
      {showCreateClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-6">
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
                  <input type="text" required maxLength={150} value={className} onChange={(e) => setClassName(e.target.value)} placeholder="Database Systems — Sec A" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Custom Code</label>
                  <input type="text" maxLength={24} value={customClassCode} onChange={(e) => setCustomClassCode(e.target.value.toUpperCase())} placeholder="Auto (CLS-...)" className="w-full px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Description</label>
                <textarea rows={2} maxLength={300} value={classDesc} onChange={(e) => setClassDesc(e.target.value)} placeholder="Term overview and group project expectations." className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] resize-none" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Target Size</label>
                  <input type="number" min={2} max={20} value={targetSize} onChange={(e) => setTargetSize(Number(e.target.value) || 3)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Max Size</label>
                  <input type="number" min={targetSize} max={20} value={maxSize} onChange={(e) => setMaxSize(Number(e.target.value) || 4)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Remainder</label>
                  <select value={remainderMode} onChange={(e) => setRemainderMode(e.target.value as RemainderMode)} className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]">
                    <option value="spread">Spread</option>
                    <option value="small_group">Small Group</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">Formation Deadline</label>
                  <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12]" />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 mt-5 cursor-pointer">
                  <input type="checkbox" checked={allowStudentCreate} onChange={(e) => setAllowStudentCreate(e.target.checked)} />
                  Students can create teams
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateClass(false)} className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer">Cancel</button>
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
