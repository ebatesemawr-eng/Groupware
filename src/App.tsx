import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Bell,
  Calculator,
  GitPullRequest,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  ScrollText,
  Sun,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AssessmentView } from './components/AssessmentView.tsx';
import { AuditTrailView } from './components/AuditTrailView.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { Avatar } from './components/Avatar.tsx';
import { ClassesView } from './components/ClassesView.tsx';
import { GroupwareLogo } from './components/GroupwareLogo.tsx';
import { LeaderboardView } from './components/LeaderboardView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { ProposalModal } from './components/ProposalModal.tsx';
import { ProposalsView } from './components/ProposalsView.tsx';
import { VerifyEmailScreen } from './components/VerifyEmailScreen.tsx';
import { WorkspaceModal } from './components/WorkspaceModal.tsx';
import { useAuth } from './context/AuthContext.tsx';
import { calculateAssessment, computeRequiredApprovals } from './lib/assessmentMath.ts';
import {
  ensureTeamWorkspaceAccess,
  fetchUserClasses,
  resolveAndApplyCode,
} from './lib/classroomService.ts';
import { db } from './lib/firebase.ts';
import { handleFirestoreError, OperationType } from './lib/firestoreErrors.ts';
import {
  castVoteOnProposal,
  createProposal,
  createWorkspace,
  deleteWorkspaceMember,
  fetchUserWorkspaces,
  instructorResolveProposal,
  isLegacyDemoWorkspaceId,
  updateMemberRole,
  updateWorkspaceRubric,
  type PendingAttachmentInput,
} from './lib/groupwareService.ts';
import type {
  AssessmentMemberInput,
  AuditLog,
  ChangeType,
  ClassRecord,
  ElementCategory,
  EquityCurve,
  ProjectElement,
  Proposal,
  QuorumMode,
  RubricWeights,
  SubjectDomain,
  TeamNotification,
  TeamRole,
  VoteDecision,
  Workspace,
  WorkspaceMember,
} from './lib/types.ts';

type ActiveView = 'overview' | 'classes' | 'proposals' | 'assessment' | 'leaderboard' | 'audit';

const TEACHER_NAV_ITEMS: { id: ActiveView; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'classes', label: 'My Classes', icon: GraduationCap },
  { id: 'proposals', label: 'Review Queue', icon: GitPullRequest },
  { id: 'assessment', label: 'Grading Engine', icon: Calculator },
  { id: 'leaderboard', label: 'Class Rankings', icon: Trophy },
  { id: 'audit', label: 'Audit Ledger', icon: ScrollText },
];

const STUDENT_NAV_ITEMS: { id: ActiveView; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'My Progress', icon: LayoutDashboard },
  { id: 'classes', label: 'Enrolled Classes', icon: GraduationCap },
  { id: 'proposals', label: 'Proposals & Votes', icon: GitPullRequest },
  { id: 'assessment', label: 'My Grades', icon: Calculator },
  { id: 'leaderboard', label: 'Team Standings', icon: Trophy },
  { id: 'audit', label: 'Activity Proof', icon: ScrollText },
];

export default function App() {
  const {
    user,
    profile,
    authReady,
    isGlobalAdmin,
    isInstructorAccount,
    activeMode,
    setUserRoleMode,
    refreshProfile,
    logOut,
  } = useAuth();

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('gw_theme');
    return saved ? saved === 'dark' : true;
  });
  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const autoRedeemedRef = useRef(false);

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [loadingWorkspaces, setLoadingWorkspaces] = useState(true);

  const [activeWorkspace, setActiveWorkspace] = useState<Workspace | null>(null);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [elements, setElements] = useState<ProjectElement[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notifications, setNotifications] = useState<TeamNotification[]>([]);

  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(null);
  const [workspaceModalOpen, setWorkspaceModalOpen] = useState<false | 'create' | 'join'>(false);
  const [proposalModalState, setProposalModalState] = useState<{ open: boolean; element: ProjectElement | null }>({
    open: false,
    element: null,
  });
  const [notifOpen, setNotifOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('gw_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('gw_theme', 'light');
    }
  }, [darkMode]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3600);
  };

  // Load workspaces and classes on auth ready
  useEffect(() => {
    if (!authReady) return;
    if (!user || !user.emailVerified) {
      setWorkspaces([]);
      setClasses([]);
      setSelectedClassId(null);
      setActiveWorkspaceId(null);
      setLoadingWorkspaces(false);
      autoRedeemedRef.current = false;
      return;
    }

    let cancelled = false;
    setLoadingWorkspaces(true);
    Promise.all([
      fetchUserWorkspaces(user.uid).catch(() => ({ workspaces: [] as Workspace[] })),
      fetchUserClasses(user.uid).catch(() => [] as ClassRecord[]),
    ])
      .then(([{ workspaces: list }, classList]) => {
        if (cancelled) return;
        setWorkspaces(list);
        setClasses(classList);
        const savedId = localStorage.getItem(`gw_active_ws_${user.uid}`);
        if (savedId && !isLegacyDemoWorkspaceId(savedId) && list.some((w) => w.id === savedId)) {
          setActiveWorkspaceId(savedId);
        } else {
          if (savedId && isLegacyDemoWorkspaceId(savedId)) {
            localStorage.removeItem(`gw_active_ws_${user.uid}`);
          }
          if (list[0]) {
            setActiveWorkspaceId(list[0].id);
          } else {
            setActiveWorkspaceId(null);
            setActiveView('classes');
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingWorkspaces(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid, user?.emailVerified]);

  // Auto-redeem pending signup code or ?class_code= / ?invite= URL params once authenticated
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !profile || autoRedeemedRef.current) return;

    const params = new URLSearchParams(window.location.search);
    const urlClassCode = params.get('class_code')?.trim() || '';
    const urlInvite = params.get('invite')?.trim() || '';
    const urlCode = params.get('code')?.trim() || '';
    const storedPending = localStorage.getItem('gw_pending_code')?.trim() || '';

    const codeToApply = storedPending || urlClassCode || urlInvite || urlCode;
    if (!codeToApply) return;

    autoRedeemedRef.current = true;
    if (storedPending) {
      localStorage.removeItem('gw_pending_code');
    }
    if (urlClassCode || urlInvite || urlCode) {
      window.history.replaceState({}, '', window.location.pathname);
    }

    void resolveAndApplyCode({
      rawCode: codeToApply,
      userId: user.uid,
      displayName: profile.displayName || user.displayName || 'Student',
      avatarUrl: user.photoURL || '',
    })
      .then(async (res) => {
        if (res.roleApplied === 'instructor') {
          await refreshProfile();
          await setUserRoleMode('instructor', { markSelected: true, elevateRole: false }).catch(() => undefined);
        } else {
          await setUserRoleMode('student', { markSelected: true, elevateRole: false }).catch(() => undefined);
        }
        const [{ workspaces: nextWs }, nextClasses] = await Promise.all([
          fetchUserWorkspaces(user.uid).catch(() => ({ workspaces: [] as Workspace[] })),
          fetchUserClasses(user.uid).catch(() => [] as ClassRecord[]),
        ]);
        setWorkspaces(nextWs);
        setClasses(nextClasses);
        if (res.classId) {
          setSelectedClassId(res.classId);
          setActiveView('classes');
        } else if (res.workspaceId) {
          setActiveWorkspaceId(res.workspaceId);
          setActiveView('overview');
        } else if (res.roleApplied === 'instructor') {
          setActiveView('classes');
        }
        showToast(res.label);
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Unable to apply invite code.');
      });
  }, [authReady, user?.uid, user?.emailVerified, Boolean(profile)]);

  // Real-time Firestore subscriptions for active workspace
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !activeWorkspaceId) {
      setActiveWorkspace(null);
      setMembers([]);
      setElements([]);
      setProposals([]);
      setAuditLogs([]);
      setNotifications([]);
      return;
    }

    localStorage.setItem(`gw_active_ws_${user.uid}`, activeWorkspaceId);

    const wsPath = `workspaces/${activeWorkspaceId}`;
    const unsubWs = onSnapshot(
      doc(db, wsPath),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Workspace;
          setActiveWorkspace(data);
          setWorkspaces((prev) =>
            prev.some((w) => w.id === data.id)
              ? prev.map((w) => (w.id === data.id ? data : w))
              : [data, ...prev],
          );
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, wsPath),
    );

    const membersPath = `${wsPath}/members`;
    const unsubMembers = onSnapshot(
      query(collection(db, membersPath), limit(50)),
      (snap) => {
        const all = snap.docs.map((d) => d.data() as WorkspaceMember);
        const demoPeers = all.filter((m) => m.isDemoRoster);
        if (demoPeers.length > 0 && isGlobalAdmin) {
          demoPeers.forEach((p) => {
            void deleteWorkspaceMember(activeWorkspaceId, p.uid);
          });
        }
        setMembers(all.filter((m) => !m.isDemoRoster));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, membersPath),
    );

    const elementsPath = `${wsPath}/elements`;
    const unsubElements = onSnapshot(
      query(collection(db, elementsPath), limit(50)),
      (snap) => setElements(snap.docs.map((d) => d.data() as ProjectElement)),
      (err) => handleFirestoreError(err, OperationType.LIST, elementsPath),
    );

    const proposalsPath = `${wsPath}/proposals`;
    const unsubProposals = onSnapshot(
      query(collection(db, proposalsPath), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => setProposals(snap.docs.map((d) => d.data() as Proposal)),
      (err) => handleFirestoreError(err, OperationType.LIST, proposalsPath),
    );

    const auditPath = `${wsPath}/auditLogs`;
    const unsubAudit = onSnapshot(
      query(collection(db, auditPath), orderBy('createdAt', 'desc'), limit(60)),
      (snap) => setAuditLogs(snap.docs.map((d) => d.data() as AuditLog)),
      (err) => handleFirestoreError(err, OperationType.LIST, auditPath),
    );

    const notifPath = `${wsPath}/notifications`;
    const unsubNotifs = onSnapshot(
      query(collection(db, notifPath), orderBy('createdAt', 'desc'), limit(20)),
      (snap) => setNotifications(snap.docs.map((d) => d.data() as TeamNotification)),
      (err) => handleFirestoreError(err, OperationType.LIST, notifPath),
    );

    return () => {
      unsubWs();
      unsubMembers();
      unsubElements();
      unsubProposals();
      unsubAudit();
      unsubNotifs();
    };
  }, [authReady, user?.uid, user?.emailVerified, activeWorkspaceId]);

  const memberInputs: AssessmentMemberInput[] = useMemo(
    () =>
      members
        .filter((m) => m.teamRole !== 'instructor')
        .map((m) => ({
          uid: m.uid,
          displayName: m.displayName,
          teamRole: m.teamRole,
          avatarUrl: m.avatarUrl,
          proposalsCreated: m.proposalsCreated,
          proposalsCommitted: m.proposalsCommitted,
          proposalsRejected: m.proposalsRejected,
          reviewsCast: m.reviewsCast,
          weightedImpact: m.weightedImpact,
        })),
    [members],
  );

  const liveReport = useMemo(() => {
    if (!activeWorkspace) {
      return calculateAssessment([], 50, { proposals: 40, commits: 25, reviews: 25, consistency: 10 }, 'linear');
    }
    return calculateAssessment(
      memberInputs,
      activeWorkspace.maxMarks,
      {
        proposals: activeWorkspace.weightProposals,
        commits: activeWorkspace.weightCommits,
        reviews: activeWorkspace.weightReviews,
        consistency: activeWorkspace.weightConsistency,
      },
      activeWorkspace.equityCurve,
    );
  }, [activeWorkspace, memberInputs]);

  const pendingCount = proposals.filter((p) => p.status === 'pending').length;
  const isInstructor = Boolean(
    activeWorkspace && user && (activeWorkspace.instructorId === user.uid || isGlobalAdmin),
  );
  // In Student Mode, instructors experience the authentic learner/team-member view
  const effectiveIsInstructor = activeMode === 'instructor' && isInstructor;

  const refreshClasses = async (selectId?: string) => {
    if (!user) return;
    const list = await fetchUserClasses(user.uid);
    setClasses(list);
    if (selectId) {
      setSelectedClassId(selectId);
    }
  };

  const refreshWorkspacesAndSelect = async (newId: string) => {
    if (!user) return;
    const { workspaces: list } = await fetchUserWorkspaces(user.uid);
    setWorkspaces(list);
    setActiveWorkspaceId(newId);
    setActiveView('overview');
  };

  const handleOpenTeamWorkspace = async (
    workspaceId: string,
    meta?: { title: string; courseCode: string },
  ) => {
    if (!user) return;
    try {
      if (meta) {
        await ensureTeamWorkspaceAccess({
          workspaceId,
          userId: user.uid,
          displayName: profile?.displayName || user.displayName || (activeMode === 'instructor' ? 'Instructor' : 'Student'),
          avatarUrl: user.photoURL || '',
          title: meta.title,
          courseCode: meta.courseCode,
          asInstructor: activeMode === 'instructor',
        });
      }
      await refreshWorkspacesAndSelect(workspaceId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to open team workspace.');
    }
  };

  const handleCreateWorkspace = async (payload: {
    title: string;
    courseCode: string;
    description: string;
    maxMarks: number;
    equityCurve: EquityCurve;
    quorumMode: QuorumMode;
    subjectDomain: SubjectDomain;
  }) => {
    if (!user) return;
    const wsId = await createWorkspace({
      uid: user.uid,
      displayName: profile?.displayName || user.displayName || (activeMode === 'instructor' ? 'Instructor' : 'Team Lead'),
      photoURL: user.photoURL || undefined,
      ...payload,
      weights: { proposals: 40, commits: 25, reviews: 25, consistency: 10 },
      creatorRole: activeMode === 'instructor' ? 'instructor' : 'lead',
    });
    await refreshWorkspacesAndSelect(wsId);
    showToast(`Created workspace ${payload.courseCode}.`);
  };

  const handleJoinWorkspace = async (rawCode: string) => {
    if (!user) return;
    const res = await resolveAndApplyCode({
      rawCode,
      userId: user.uid,
      displayName: profile?.displayName || user.displayName || 'Student',
      avatarUrl: user.photoURL || '',
    });
    if (res.roleApplied === 'instructor') {
      await refreshProfile();
      await setUserRoleMode('instructor', { markSelected: true, elevateRole: false }).catch(() => undefined);
    }
    const [{ workspaces: nextWs }, nextClasses] = await Promise.all([
      fetchUserWorkspaces(user.uid).catch(() => ({ workspaces: [] as Workspace[] })),
      fetchUserClasses(user.uid).catch(() => [] as ClassRecord[]),
    ]);
    setWorkspaces(nextWs);
    setClasses(nextClasses);
    if (res.classId) {
      setSelectedClassId(res.classId);
      setActiveView('classes');
    } else if (res.workspaceId) {
      setActiveWorkspaceId(res.workspaceId);
      setActiveView('overview');
    } else if (res.roleApplied === 'instructor') {
      setActiveView('classes');
    }
    showToast(res.label);
  };

  const handleSubmitProposal = async (payload: {
    targetElement: ProjectElement | null;
    changeType: ChangeType;
    elementTitle: string;
    category: ElementCategory;
    title: string;
    rationale: string;
    proposedContent: string;
    complexityWeight: number;
    attachments: PendingAttachmentInput[];
  }) => {
    if (!user || !activeWorkspace) return;
    if (effectiveIsInstructor || activeMode === 'instructor' || myTeamRole === 'instructor') {
      throw new Error('Teachers cannot submit proposals or compete in student workspaces.');
    }
    const studentCount = memberInputs.length;
    const propId = await createProposal({
      workspace: activeWorkspace,
      proposerUid: user.uid,
      proposerName: profile?.displayName || user.displayName || 'Member',
      proposerPhotoURL: user.photoURL || undefined,
      isInstructor: false,
      studentCount: Math.max(1, studentCount),
      ...payload,
    });
    setSelectedProposalId(propId);
    setActiveView('proposals');
    const docNote =
      payload.attachments.length > 0
        ? ` with ${payload.attachments.length} document${payload.attachments.length === 1 ? '' : 's'}`
        : '';
    showToast(`Proposal submitted${docNote} and team notified for peer review.`);
  };

  const handleVote = async (proposal: Proposal, decision: VoteDecision, comment: string) => {
    if (!user || !activeWorkspace) return;
    if (effectiveIsInstructor || activeMode === 'instructor' || myTeamRole === 'instructor') {
      throw new Error('Teachers cannot cast peer votes on student proposals.');
    }
    const existingElement = elements.find((el) => el.id === proposal.elementId) || null;
    const res = await castVoteOnProposal({
      workspace: activeWorkspace,
      proposal,
      voterUid: user.uid,
      voterName: profile?.displayName || user.displayName || 'Student',
      isInstructor: false,
      decision,
      comment,
      existingElement,
    });
    if (res.newStatus === 'committed') {
      showToast(`Quorum reached! "${proposal.title}" is now committed to the master database.`);
    } else if (res.newStatus === 'rejected') {
      showToast(`Majority rejected "${proposal.title}".`);
    } else {
      showToast(`Recorded your ${decision} vote.`);
    }
  };

  const handleSaveRubric = async (payload: {
    maxMarks: number;
    weights: RubricWeights;
    equityCurve: EquityCurve;
    quorumMode: QuorumMode;
  }) => {
    if (!user || !activeWorkspace) return;
    await updateWorkspaceRubric({
      workspaceId: activeWorkspace.id,
      actorUid: user.uid,
      actorName: profile?.displayName || user.displayName || 'Instructor',
      ...payload,
    });
    showToast('Assessment rubric saved and logged to audit trail.');
  };

  const handleRoleChange = async (memberUid: string, role: TeamRole) => {
    if (!activeWorkspace) return;
    await updateMemberRole(activeWorkspace.id, memberUid, role);
    showToast('Member role updated.');
  };

  const handleInstructorResolve = async (
    proposal: Proposal,
    decision: 'approve' | 'reject',
    critique?: string,
  ) => {
    if (!user || !activeWorkspace || !effectiveIsInstructor) return;
    const existingElement = elements.find((el) => el.id === proposal.elementId) || null;
    await instructorResolveProposal({
      workspace: activeWorkspace,
      proposal,
      instructorUid: user.uid,
      instructorName: profile?.displayName || user.displayName || 'Instructor',
      decision,
      aiCritique: critique,
      existingElement,
    });
    showToast(
      decision === 'approve'
        ? `AI Verified: Approved "${proposal.title}" and committed deliverable to master.`
        : `AI Failed: Rejected "${proposal.title}".`,
    );
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0a0a0b] text-slate-500">
        <span className="font-mono text-xs tracking-wide">Initializing GROUPWARE...</span>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  if (!user.emailVerified) {
    return <VerifyEmailScreen />;
  }

  const handleModeSwitch = async (mode: 'instructor' | 'student') => {
    setProposalModalState({ open: false, element: null });
    setWorkspaceModalOpen(false);
    setNotifOpen(false);
    await setUserRoleMode(mode, { markSelected: true, elevateRole: mode === 'instructor' });
    showToast(
      mode === 'instructor'
        ? 'Instructor mode active — create classes, manage rubrics, and grade teams.'
        : 'Student mode active — join classes, submit proposals, and review peers.',
    );
  };

  const myTeamRole: TeamRole =
    members.find((m) => m.uid === user.uid)?.teamRole ||
    (isInstructor ? 'instructor' : 'member');
  const isTeamLead = activeMode === 'student' && myTeamRole === 'lead';
  const navItems = activeMode === 'instructor' ? TEACHER_NAV_ITEMS : STUDENT_NAV_ITEMS;
  const activeNavLabel = navItems.find((n) => n.id === activeView)?.label || navItems[0].label;
  const needsMyVoteCount = proposals.filter((p) => p.status === 'pending' && p.proposerId !== user.uid).length;

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-[252px] flex flex-col border-r border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#0c0c0d] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-[#2a2a2d]">
          <GroupwareLogo size="sm" className="text-slate-900 dark:text-white" />
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="lg:hidden p-1 text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Workspace Switcher */}
        <div className="p-4 border-b border-slate-200 dark:border-[#2a2a2d] space-y-2">
          <label className="block text-[11px] font-mono text-slate-500 dark:text-slate-400">
            Active Workspace
          </label>
          {workspaces.length > 0 ? (
            <select
              value={activeWorkspaceId || ''}
              onChange={(e) => setActiveWorkspaceId(e.target.value)}
              className="w-full px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.courseCode} · {ws.title}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-xs text-slate-500">No workspace selected</p>
          )}
          <div className="pt-1">
            {activeMode === 'instructor' ? (
              <button
                type="button"
                onClick={() => setWorkspaceModalOpen('create')}
                className="w-full px-3 py-2 text-[11px] font-semibold rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 hover:bg-sky-500/25 transition-colors cursor-pointer whitespace-nowrap"
              >
                + New Team Workspace
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setWorkspaceModalOpen('join')}
                className="w-full px-3 py-2 text-[11px] font-semibold rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 transition-colors cursor-pointer whitespace-nowrap"
              >
                + Join Class / Team
              </button>
            )}
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 p-3 space-y-1">
          <p className="px-3 pt-1 pb-1.5 text-[10px] font-mono uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {activeMode === 'instructor'
              ? 'Teacher Workspace'
              : isTeamLead
                ? 'Team Lead Portal'
                : 'Student Portal'}
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            const activeIconClass =
              activeMode === 'instructor'
                ? 'text-sky-500'
                : isTeamLead
                  ? 'text-amber-500'
                  : 'text-emerald-500';
            const badgeCount =
              item.id === 'proposals'
                ? activeMode === 'instructor'
                  ? pendingCount
                  : myTeamRole === 'instructor'
                    ? 0
                    : needsMyVoteCount
                : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between h-10 px-3.5 rounded-full text-sm font-semibold transition-all cursor-pointer whitespace-nowrap active:scale-[0.98] ${
                  active
                    ? 'bg-slate-200/80 text-slate-900 dark:bg-[#1c1c1f] dark:text-[#ededee]'
                    : 'text-slate-600 dark:text-[#ededee]/65 hover:bg-slate-100 dark:hover:bg-[#1c1c1f]/70 hover:text-slate-900 dark:hover:text-[#ededee]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? activeIconClass : ''}`} />
                  <span>{item.label}</span>
                </span>
                {badgeCount > 0 && (
                  <span className="font-mono text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Signed-in User Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-[#2a2a2d]">
          <div className="flex items-center gap-3 mb-3">
            <Avatar
              name={profile?.displayName || user.displayName || 'User'}
              src={user.photoURL || undefined}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                {profile?.displayName || user.displayName || 'Authenticated User'}
              </p>
              <p
                className={`text-[11px] truncate font-medium ${
                  activeMode === 'instructor'
                    ? 'text-sky-600 dark:text-sky-400'
                    : isTeamLead
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {isGlobalAdmin
                  ? `Admin · ${activeMode === 'instructor' ? 'Teacher Role' : isTeamLead ? 'Team Lead' : 'Student Role'}`
                  : activeMode === 'instructor'
                    ? 'Teacher · Full Control'
                    : isTeamLead
                      ? 'Team Lead · Coordinator'
                      : 'Student · Contributor'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logOut()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-full border border-slate-200 dark:border-[#2a2a2d] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract (compact 56px single row) */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-[#2a2a2d] bg-white/90 dark:bg-[#0a0a0b]/90 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1c1c1f]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
              <span className="hidden sm:inline font-mono">
                {activeView === 'classes' ? 'GROUPWARE' : activeWorkspace?.courseCode || 'Workspaces'}
              </span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 dark:text-white whitespace-nowrap">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Top Nav Bar Role Switcher (Student | Instructor) */}
            <div
              role="group"
              aria-label="Switch active role"
              className="flex items-center gap-0.5 p-1 rounded-full bg-slate-100 dark:bg-[#141416] border border-slate-200 dark:border-[#2a2a2d]"
            >
              <button
                type="button"
                onClick={() => {
                  if (activeMode !== 'student') void handleModeSwitch('student');
                }}
                className={`px-3 sm:px-3.5 py-1 text-[11px] rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                  activeMode === 'student'
                    ? 'bg-emerald-500 text-[#0a0a0b] font-bold'
                    : 'text-slate-600 dark:text-[#9a9a9d] hover:text-slate-900 dark:hover:text-[#ededee] font-semibold'
                }`}
              >
                Student
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeMode !== 'instructor') void handleModeSwitch('instructor');
                }}
                className={`px-3 sm:px-3.5 py-1 text-[11px] rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                  activeMode === 'instructor'
                    ? 'bg-sky-500 text-[#0a0a0b] font-bold'
                    : 'text-slate-600 dark:text-[#9a9a9d] hover:text-slate-900 dark:hover:text-[#ededee] font-semibold'
                }`}
              >
                Instructor
              </button>
            </div>

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label="Toggle color theme"
              className="w-9 h-9 inline-flex items-center justify-center rounded-full border border-slate-200 dark:border-[#2a2a2d] dark:bg-[#141416] text-slate-600 dark:text-[#b8b8bb] hover:bg-slate-100 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {activeView === 'classes' && !activeWorkspace && (
              <button
                type="button"
                onClick={() => setWorkspaceModalOpen(activeMode === 'instructor' ? 'create' : 'join')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-full border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-[#ededee] hover:border-emerald-500/50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {activeMode === 'instructor' ? '+ Workspace' : 'Join Code'}
              </button>
            )}

            {activeWorkspace && (
              <>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setNotifOpen((prev) => !prev)}
                    aria-label="Team notifications"
                    className="w-9 h-9 inline-flex items-center justify-center rounded-full border border-slate-200 dark:border-[#2a2a2d] dark:bg-[#141416] text-slate-600 dark:text-[#b8b8bb] hover:bg-slate-100 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer relative"
                  >
                    <Bell className="w-4 h-4" />
                    {notifications.length > 0 && (
                      <span className="sr-only">{notifications.length} notifications</span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] shadow-xl p-4 z-50">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white">
                          Team Activity
                        </span>
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          className="text-xs text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          Close
                        </button>
                      </div>
                      {notifications.length === 0 ? (
                        <p className="text-xs text-slate-500 py-4 text-center">No recent activity.</p>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-[#202023]/80 max-h-72 overflow-y-auto">
                          {notifications.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                if (n.proposalId) {
                                  setSelectedProposalId(n.proposalId);
                                  setActiveView('proposals');
                                }
                                setNotifOpen(false);
                              }}
                              className="w-full text-left py-2.5 hover:bg-slate-50 dark:hover:bg-[#1c1c1f]/40 transition-colors cursor-pointer"
                            >
                              <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                                {n.actorName}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                {n.message}
                              </p>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {activeMode === 'student' && myTeamRole !== 'instructor' && (
                  <button
                    type="button"
                    onClick={() => setProposalModalState({ open: true, element: null })}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-full text-[#0a0a0b] bg-emerald-500 hover:bg-emerald-400 transition-all cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Proposal</span>
                  </button>
                )}
              </>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {toast && (
            <div className="mb-5 px-4 py-3 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs font-medium text-sky-700 dark:text-sky-300 flex items-center justify-between gap-4">
              <span>{toast}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-sky-600 dark:text-sky-300 hover:underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {loadingWorkspaces ? (
            <div className="space-y-4">
              <div className="h-24 rounded-xl bg-slate-200/70 dark:bg-[#141416] animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-28 rounded-xl bg-slate-200/70 dark:bg-[#141416] animate-pulse" />
                ))}
              </div>
            </div>
          ) : activeView === 'classes' ? (
            <ClassesView
              currentUid={user.uid}
              displayName={profile?.displayName || user.displayName || 'User'}
              avatarUrl={user.photoURL || ''}
              isGlobalAdmin={isGlobalAdmin}
              isInstructorAccount={isInstructorAccount}
              activeMode={activeMode}
              onSwitchToInstructor={() => handleModeSwitch('instructor')}
              classes={classes}
              selectedClassId={selectedClassId}
              onSelectClass={setSelectedClassId}
              onRefreshClasses={refreshClasses}
              onOpenWorkspace={(wsId, meta) => void handleOpenTeamWorkspace(wsId, meta)}
              onOpenJoinCode={() => setWorkspaceModalOpen('join')}
              onToast={showToast}
            />
          ) : !activeWorkspace ? (
            <div className="max-w-2xl mx-auto py-12 text-center">
              <Users className="w-8 h-8 text-sky-500 mx-auto mb-4" />
              <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white mb-3 [text-wrap:balance]">
                {activeMode === 'instructor'
                  ? 'Launch your first governed course or workspace'
                  : 'Join a class or project workspace'}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-8 max-w-lg mx-auto">
                {activeMode === 'instructor'
                  ? 'Create a class with shareable student codes or open a governed project workspace.'
                  : 'Enter a class, team, or workspace invite code (CLS-, GRP-, GW-), open your enrolled classes, or start a new team workspace.'}
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setActiveView('classes')}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg text-slate-950 transition-colors cursor-pointer ${
                    activeMode === 'instructor'
                      ? 'bg-sky-500 hover:bg-sky-400'
                      : 'bg-emerald-500 hover:bg-emerald-400'
                  }`}
                >
                  <GraduationCap className="w-4 h-4" />
                  {activeMode === 'instructor' ? 'Open My Classes' : 'Open Enrolled Classes'}
                </button>
                <button
                  type="button"
                  onClick={() => setWorkspaceModalOpen('create')}
                  className="px-5 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-[#2a2a2d] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1c1c1f]/60 transition-colors cursor-pointer"
                >
                  Create Workspace
                </button>
                {activeMode === 'student' && (
                  <button
                    type="button"
                    onClick={() => setWorkspaceModalOpen('join')}
                    className="px-5 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-[#2a2a2d] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1c1c1f]/60 transition-colors cursor-pointer"
                  >
                    Join by Code
                  </button>
                )}
              </div>
            </div>
          ) : activeView === 'overview' ? (
            <OverviewView
              workspace={activeWorkspace}
              classes={classes}
              report={liveReport}
              proposals={proposals}
              elements={elements}
              auditLogs={auditLogs}
              darkMode={darkMode}
              activeMode={activeMode}
              myTeamRole={myTeamRole}
              currentUid={user.uid}
              onSelectProposal={(id) => {
                setSelectedProposalId(id);
                setActiveView('proposals');
              }}
              onNavigate={setActiveView}
              onOpenNewProposal={(el) => setProposalModalState({ open: true, element: el || null })}
            />
          ) : activeView === 'proposals' ? (
            <ProposalsView
              workspaceId={activeWorkspace.id}
              currentUid={user.uid}
              isInstructor={effectiveIsInstructor}
              proposals={proposals}
              elements={elements}
              selectedProposalId={selectedProposalId}
              onSelectProposal={setSelectedProposalId}
              onVote={handleVote}
              onInstructorResolve={handleInstructorResolve}
              onOpenNewProposal={(el) => {
                if (activeMode !== 'instructor' && myTeamRole !== 'instructor') {
                  setProposalModalState({ open: true, element: el || null });
                }
              }}
            />
          ) : activeView === 'assessment' ? (
            <AssessmentView
              workspace={activeWorkspace}
              currentUid={user.uid}
              currentUserName={profile?.displayName || user.displayName || 'Instructor'}
              memberInputs={memberInputs}
              isInstructor={effectiveIsInstructor}
              onSaveRubric={handleSaveRubric}
            />
          ) : activeView === 'leaderboard' ? (
            <LeaderboardView
              report={liveReport}
              currentUid={user.uid}
              isInstructor={effectiveIsInstructor}
              darkMode={darkMode}
              workspace={activeWorkspace}
              onChangeRole={handleRoleChange}
            />
          ) : (
            <AuditTrailView logs={auditLogs} isInstructor={effectiveIsInstructor} />
          )}
        </main>
      </div>

      {/* Modals */}
      {workspaceModalOpen && (
        <WorkspaceModal
          initialTab={activeMode === 'instructor' ? 'create' : workspaceModalOpen}
          allowJoin={activeMode === 'student'}
          onClose={() => setWorkspaceModalOpen(false)}
          onCreate={handleCreateWorkspace}
          onJoin={handleJoinWorkspace}
        />
      )}

      {proposalModalState.open && activeWorkspace && activeMode === 'student' && myTeamRole !== 'instructor' && (
        <ProposalModal
          elements={elements}
          defaultElement={proposalModalState.element}
          subjectDomain={activeWorkspace.subjectDomain}
          requiredApprovals={computeRequiredApprovals(activeWorkspace.memberCount, activeWorkspace.quorumMode)}
          onClose={() => setProposalModalState({ open: false, element: null })}
          onSubmit={handleSubmitProposal}
        />
      )}
    </div>
  );
}
