import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Bell,
  Calculator,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  ScrollText,
  Send,
  Settings,
  Sun,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AssessmentView } from './components/AssessmentView.tsx';
import { AuditTrailView } from './components/AuditTrailView.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { Avatar } from './components/Avatar.tsx';
import { ClassesView } from './components/ClassesView.tsx';
import { EditProfileModal } from './components/EditProfileModal.tsx';
import { GroupwareLogo } from './components/GroupwareLogo.tsx';
import { LeaderboardView } from './components/LeaderboardView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { ProposalModal } from './components/ProposalModal.tsx';
import { ProposalsView } from './components/ProposalsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { TeacherProfileModal } from './components/TeacherProfileModal.tsx';
import { VerifyEmailScreen } from './components/VerifyEmailScreen.tsx';
import { WorkspaceModal } from './components/WorkspaceModal.tsx';
import { useAuth } from './context/AuthContext.tsx';
import { calculateAssessment, computeRequiredApprovals } from './lib/assessmentMath.ts';
import {
  ensureTeamWorkspaceAccess,
  fetchUserClasses,
  getTeacherProfile,
  resolveAndApplyCode,
} from './lib/classroomService.ts';
import { db } from './lib/firebase.ts';
import { handleFirestoreError, OperationType } from './lib/firestoreErrors.ts';
import {
  formatDeadlineCountdown,
  markAllUserNotificationsRead,
  markSingleNotificationRead,
} from './lib/notificationService.ts';
import { formatDeadlineDisplay } from './lib/taskQuestionService.ts';
import {
  approveWorkspaceJoinRequestsBatch,
  castVoteOnProposal,
  createProposal,
  createWorkspace,
  deleteWorkspaceMember,
  fetchUserWorkspaces,
  isLegacyDemoWorkspaceId,
  rejectWorkspaceJoinRequest,
  saveInstructorStudentGrades,
  updateMemberRole,
  updateWorkspaceRubric,
  type PendingAttachmentInput,
} from './lib/groupwareService.ts';
import type {
  AssessmentMemberInput,
  AuditLog,
  ChangeType,
  ClassJoinRequest,
  ClassRecord,
  ClassTask,
  ElementCategory,
  EquityCurve,
  ProjectElement,
  Proposal,
  QuorumMode,
  RubricWeights,
  SubjectDomain,
  TeacherProfile,
  TeamNotification,
  TeamRole,
  UserClassJoinRequest,
  UserMembership,
  UserNotification,
  UserWorkspaceJoinRequest,
  VoteDecision,
  Workspace,
  WorkspaceJoinRequest,
  WorkspaceMember,
} from './lib/types.ts';

type ActiveView = 'overview' | 'classes' | 'proposals' | 'assessment' | 'leaderboard' | 'audit' | 'settings';

const TEACHER_NAV_ITEMS: { id: ActiveView; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'classes', label: 'My Classes', icon: GraduationCap },
  { id: 'proposals', label: 'Master Deliverables', icon: FileText },
  { id: 'assessment', label: 'Grading Engine', icon: Calculator },
  { id: 'leaderboard', label: 'Class Rankings', icon: Trophy },
  { id: 'audit', label: 'Audit Ledger', icon: ScrollText },
];

const STUDENT_NAV_ITEMS: { id: ActiveView; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'My Progress', icon: LayoutDashboard },
  { id: 'classes', label: 'Enrolled Classes', icon: GraduationCap },
  { id: 'proposals', label: 'Proposals & Votes', icon: FileText },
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
    updateUserProfile,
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
  const [selectedProgressClassId, setSelectedProgressClassId] = useState<string | null>(null);
  const [selectedProgressWorkspaceId, setSelectedProgressWorkspaceId] = useState<string | null>(null);
  const [initialClassDetailTab, setInitialClassDetailTab] = useState<'teams' | 'students' | 'tasks'>('teams');
  const autoRedeemedRef = useRef(false);
  const syncedApprovedClassesRef = useRef<Set<string>>(new Set());

  const [userNotifications, setUserNotifications] = useState<UserNotification[]>([]);
  const [studentJoinRequests, setStudentJoinRequests] = useState<UserClassJoinRequest[]>([]);
  const [studentWorkspaceJoinRequests, setStudentWorkspaceJoinRequests] = useState<UserWorkspaceJoinRequest[]>([]);
  const [pendingRequestsByClassId, setPendingRequestsByClassId] = useState<Record<string, ClassJoinRequest[]>>({});
  const [pendingWorkspaceRequests, setPendingWorkspaceRequests] = useState<WorkspaceJoinRequest[]>([]);
  const [studentTasks, setStudentTasks] = useState<Array<ClassTask & { className: string }>>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [memberships, setMemberships] = useState<UserMembership[]>([]);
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
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [teacherProfileModal, setTeacherProfileModal] = useState<{
    open: boolean;
    instructorId: string;
    instructorName: string;
    classTitle?: string;
    profile: TeacherProfile | null;
    loading: boolean;
  }>({
    open: false,
    instructorId: '',
    instructorName: '',
    profile: null,
    loading: false,
  });
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [tgModalOpen, setTgModalOpen] = useState(false);
  const [tgBotUsername, setTgBotUsername] = useState<string | null>(null);
  const [tgBusy, setTgBusy] = useState(false);
  const [tgError, setTgError] = useState<string | null>(null);
  const [tgFeedback, setTgFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/telegram/status')
      .then((res) => res.json())
      .then((data: { botUsername?: string | null }) => {
        if (active && data.botUsername) setTgBotUsername(data.botUsername);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Auto-complete Telegram linking when returning from the bot's /start button
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    const params = new URLSearchParams(window.location.search);
    const tgChatId = params.get('tg_chat_id')?.trim();
    const tgUid = params.get('tg_uid')?.trim();
    if (!tgChatId) return;
    if (tgUid && tgUid !== user.uid) return;

    const tgUser = params.get('tg_user')?.trim() || '';
    params.delete('tg_chat_id');
    params.delete('tg_user');
    params.delete('tg_uid');
    const cleanSearch = params.toString();
    const nextUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);

    void updateUserProfile({
      telegramChatId: tgChatId.slice(0, 64),
      telegramUsername: tgUser.slice(0, 64),
      telegramDeadlinesEnabled: true,
    })
      .then(() => {
        showToast(
          `Telegram connected${tgUser ? ` (@${tgUser})` : ''}! Deadline alerts are now active.`,
        );
      })
      .catch(() => {
        showToast('Could not save Telegram connection. Try again from your profile menu.');
      });
  }, [authReady, user?.uid, user?.emailVerified]);
  const [viewHistory, setViewHistory] = useState<ActiveView[]>([]);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const navigateToView = (next: ActiveView) => {
    setViewHistory((prev) => (activeView !== next ? [...prev.slice(-10), activeView] : prev));
    setActiveView(next);
  };

  const handleHeaderBack = () => {
    if (activeView === 'overview' && (selectedProgressClassId || selectedProgressWorkspaceId)) {
      setSelectedProgressClassId(null);
      setSelectedProgressWorkspaceId(null);
      return;
    }
    if (activeView === 'classes' && selectedClassId) {
      setSelectedClassId(null);
      return;
    }
    if (activeView === 'proposals' && selectedProposalId) {
      setSelectedProposalId(null);
      return;
    }
    if (viewHistory.length > 0) {
      const prev = viewHistory[viewHistory.length - 1];
      setViewHistory((h) => h.slice(0, -1));
      setActiveView(prev);
      return;
    }
    setActiveView('overview');
  };

  const canGoBack =
    activeView !== 'overview' || Boolean(selectedClassId) || Boolean(selectedProposalId);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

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

  useEffect(() => {
    document.documentElement.setAttribute('data-role', activeMode);
  }, [activeMode]);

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
      setMemberships([]);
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
      fetchUserWorkspaces(user.uid).catch(() => ({
        memberships: [] as UserMembership[],
        workspaces: [] as Workspace[],
      })),
      fetchUserClasses(user.uid).catch(() => [] as ClassRecord[]),
    ])
      .then(([{ memberships: memList, workspaces: list }, classList]) => {
        if (cancelled) return;
        setMemberships(memList);
        setWorkspaces(list);
        setClasses(classList);
        const roleMap = new Map(memList.map((m) => [m.workspaceId, m.teamRole]));
        const modeFiltered = list.filter((w) => {
          const role = roleMap.get(w.id);
          return activeMode === 'instructor'
            ? role
              ? role === 'instructor'
              : w.instructorId === user.uid
            : role !== 'instructor';
        });
        const savedId = localStorage.getItem(`gw_active_ws_${user.uid}_${activeMode}`) ||
          localStorage.getItem(`gw_active_ws_${user.uid}`);
        if (savedId && !isLegacyDemoWorkspaceId(savedId) && modeFiltered.some((w) => w.id === savedId)) {
          setActiveWorkspaceId(savedId);
        } else {
          if (savedId && isLegacyDemoWorkspaceId(savedId)) {
            localStorage.removeItem(`gw_active_ws_${user.uid}`);
          }
          if (modeFiltered[0]) {
            setActiveWorkspaceId(modeFiltered[0].id);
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

  // Clear any legacy pending signup code and auto-apply explicit ?class_code= or ?invite= share links once authenticated
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !profile || autoRedeemedRef.current) return;

    localStorage.removeItem('gw_pending_code');
    const params = new URLSearchParams(window.location.search);
    const urlClassCode = params.get('class_code')?.trim() || '';
    const urlInvite = params.get('invite')?.trim() || '';

    const codeToApply = urlClassCode || urlInvite;
    if (!codeToApply) return;

    autoRedeemedRef.current = true;
    window.history.replaceState({}, '', window.location.pathname);

    void resolveAndApplyCode({
      rawCode: codeToApply,
      userId: user.uid,
      displayName: profile.displayName || user.displayName || 'Student',
      email: user.email || profile.email || '',
      avatarUrl: user.photoURL || '',
    })
      .then(async (res) => {
        if (res.roleApplied === 'instructor') {
          await refreshProfile();
          await setUserRoleMode('instructor', { markSelected: true, elevateRole: false }).catch(() => undefined);
        } else {
          await setUserRoleMode('student', { markSelected: true, elevateRole: false }).catch(() => undefined);
        }
        const [{ memberships: nextMem, workspaces: nextWs }, nextClasses] = await Promise.all([
          fetchUserWorkspaces(user.uid).catch(() => ({
            memberships: [] as UserMembership[],
            workspaces: [] as Workspace[],
          })),
          fetchUserClasses(user.uid).catch(() => [] as ClassRecord[]),
        ]);
        setMemberships(nextMem);
        setWorkspaces(nextWs);
        setClasses(nextClasses);
        if (res.kind === 'join_request' || res.kind === 'workspace_join_request') {
          setSelectedClassId(null);
          setActiveView('classes');
        } else if (res.classId) {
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

  // Real-time user notifications & student class join requests
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setUserNotifications([]);
      setStudentJoinRequests([]);
      setStudentWorkspaceJoinRequests([]);
      syncedApprovedClassesRef.current.clear();
      return;
    }

    const notifPath = `users/${user.uid}/notifications`;
    const unsubUserNotifs = onSnapshot(
      query(collection(db, notifPath), orderBy('createdAt', 'desc'), limit(40)),
      (snap) => setUserNotifications(snap.docs.map((d) => d.data() as UserNotification)),
      (err) => handleFirestoreError(err, OperationType.LIST, notifPath),
    );

    const joinReqPath = `users/${user.uid}/classJoinRequests`;
    const unsubJoinReqs = onSnapshot(
      query(collection(db, joinReqPath), orderBy('updatedAt', 'desc'), limit(40)),
      (snap) => setStudentJoinRequests(snap.docs.map((d) => d.data() as UserClassJoinRequest)),
      (err) => handleFirestoreError(err, OperationType.LIST, joinReqPath),
    );

    const wsJoinReqPath = `users/${user.uid}/workspaceJoinRequests`;
    const unsubWsJoinReqs = onSnapshot(
      query(collection(db, wsJoinReqPath), orderBy('updatedAt', 'desc'), limit(40)),
      (snap) => setStudentWorkspaceJoinRequests(snap.docs.map((d) => d.data() as UserWorkspaceJoinRequest)),
      (err) => handleFirestoreError(err, OperationType.LIST, wsJoinReqPath),
    );

    return () => {
      unsubUserNotifs();
      unsubJoinReqs();
      unsubWsJoinReqs();
    };
  }, [authReady, user?.uid, user?.emailVerified]);

  // Automatically refresh enrolled classes when an instructor approves a pending join request
  useEffect(() => {
    if (!user || !user.emailVerified) return;
    const newlyApproved = studentJoinRequests.filter(
      (req) =>
        req.status === 'approved' &&
        !classes.some((c) => c.id === req.classId) &&
        !syncedApprovedClassesRef.current.has(req.classId),
    );
    if (newlyApproved.length === 0) return;

    newlyApproved.forEach((r) => syncedApprovedClassesRef.current.add(r.classId));
    void fetchUserClasses(user.uid)
      .then((nextClasses) => setClasses(nextClasses))
      .catch(() => undefined);
  }, [user?.uid, user?.emailVerified, studentJoinRequests, classes]);

  // Live pending join-request listeners across all taught classes (Teacher Mode)
  const taughtClassIdsKey = useMemo(
    () =>
      classes
        .filter((c) => user && c.instructorId === user.uid)
        .map((c) => c.id)
        .sort()
        .join(','),
    [classes, user?.uid],
  );

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || activeMode !== 'instructor' || !taughtClassIdsKey) {
      setPendingRequestsByClassId({});
      return;
    }

    const classIds = taughtClassIdsKey.split(',').filter(Boolean);
    const unsubs = classIds.map((classId) => {
      const path = `classes/${classId}/joinRequests`;
      return onSnapshot(
        query(collection(db, path), orderBy('createdAt', 'desc'), limit(120)),
        (snap) => {
          const pending = snap.docs
            .map((d) => d.data() as ClassJoinRequest)
            .filter((r) => r.status === 'pending');
          setPendingRequestsByClassId((prev) => ({
            ...prev,
            [classId]: pending,
          }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, path),
      );
    });

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user?.uid, user?.emailVerified, activeMode, taughtClassIdsKey]);

  // Live class tasks listeners for enrolled student classes (Deadline Countdowns & Reminders)
  const enrolledStudentClasses = useMemo(
    () => (user ? classes.filter((c) => c.instructorId !== user.uid) : []),
    [classes, user?.uid],
  );
  const enrolledClassIdsKey = useMemo(
    () => enrolledStudentClasses.map((c) => c.id).sort().join(','),
    [enrolledStudentClasses],
  );

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !enrolledClassIdsKey) {
      setStudentTasks([]);
      return;
    }

    const classMap = new Map(enrolledStudentClasses.map((c) => [c.id, c.className]));
    const tasksByClass: Record<string, Array<ClassTask & { className: string }>> = {};

    const unsubs = Array.from(classMap.entries()).map(([classId, className]) => {
      const path = `classes/${classId}/tasks`;
      return onSnapshot(
        query(collection(db, path), orderBy('createdAt', 'desc'), limit(20)),
        (snap) => {
          tasksByClass[classId] = snap.docs.map((d) => ({
            ...(d.data() as ClassTask),
            className,
          }));
          const flattened = Object.values(tasksByClass).flat();
          setStudentTasks(flattened);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, path),
      );
    });

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user?.uid, user?.emailVerified, enrolledClassIdsKey]);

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

    localStorage.setItem(`gw_active_ws_${user.uid}_${activeMode}`, activeWorkspaceId);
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
      unsubAudit();
      unsubNotifs();
    };
  }, [authReady, user?.uid, user?.emailVerified, activeWorkspaceId]);

  const activeMembershipRoleForQuery = activeWorkspaceId
    ? memberships.find((m) => m.workspaceId === activeWorkspaceId)?.teamRole
    : undefined;
  const activeWsForQuery = activeWorkspaceId
    ? workspaces.find((w) => w.id === activeWorkspaceId)
    : undefined;
  const isInstructorOnWorkspace = Boolean(
    user &&
      activeWorkspaceId &&
      (activeMode === 'instructor' ||
        activeMembershipRoleForQuery === 'instructor' ||
        (activeMembershipRoleForQuery !== 'member' &&
          activeMembershipRoleForQuery !== 'lead' &&
          activeWsForQuery?.instructorId === user.uid)),
  );

  // Student proposals & submitted files are peer-only; teachers only read Master Deliverables
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !activeWorkspaceId || isInstructorOnWorkspace) {
      setProposals([]);
      return;
    }
    const proposalsPath = `workspaces/${activeWorkspaceId}/proposals`;
    const unsubProposals = onSnapshot(
      query(collection(db, proposalsPath), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => setProposals(snap.docs.map((d) => d.data() as Proposal)),
      (err) => handleFirestoreError(err, OperationType.LIST, proposalsPath),
    );
    return () => unsubProposals();
  }, [authReady, user?.uid, user?.emailVerified, activeWorkspaceId, isInstructorOnWorkspace]);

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
          instructorFinalMark: m.instructorFinalMark,
          instructorFeedback: m.instructorFeedback,
          gradedBy: m.gradedBy,
          gradedAt: m.gradedAt,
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

  // Isolate workspaces strictly by active role mode (never mix enrolled student workspaces into Teacher mode or vice versa)
  const visibleWorkspaces = useMemo(() => {
    if (!user) return [];
    const roleMap = new Map(memberships.map((m) => [m.workspaceId, m.teamRole]));
    return workspaces.filter((ws) => {
      const role = roleMap.get(ws.id);
      if (activeMode === 'instructor') {
        return role ? role === 'instructor' : ws.instructorId === user.uid;
      }
      return role !== 'instructor';
    });
  }, [workspaces, memberships, activeMode, user]);

  useEffect(() => {
    if (loadingWorkspaces || !user) return;
    if (visibleWorkspaces.length === 0) {
      if (activeWorkspaceId !== null) setActiveWorkspaceId(null);
      return;
    }
    if (!activeWorkspaceId || !visibleWorkspaces.some((w) => w.id === activeWorkspaceId)) {
      const savedModeId = localStorage.getItem(`gw_active_ws_${user.uid}_${activeMode}`);
      const next =
        savedModeId && visibleWorkspaces.some((w) => w.id === savedModeId)
          ? savedModeId
          : visibleWorkspaces[0].id;
      setActiveWorkspaceId(next);
    }
  }, [loadingWorkspaces, user?.uid, activeMode, visibleWorkspaces, activeWorkspaceId]);

  const activeMembershipRole = activeWorkspace
    ? memberships.find((m) => m.workspaceId === activeWorkspace.id)?.teamRole
    : undefined;
  const isInstructor = Boolean(
    activeWorkspace &&
      user &&
      (activeMembershipRole === 'instructor' ||
        (activeMembershipRole !== 'member' &&
          activeMembershipRole !== 'lead' &&
          activeWorkspace.instructorId === user.uid)),
  );
  // In Student Mode, instructors experience the authentic learner/team-member view
  const effectiveIsInstructor = activeMode === 'instructor' && isInstructor;
  const visibleProposals = useMemo(
    () => (effectiveIsInstructor ? [] : proposals),
    [effectiveIsInstructor, proposals],
  );
  const visibleWorkspaceNotifications = useMemo(
    () =>
      activeMode === 'instructor'
        ? notifications.filter(
            (n) => n.type === 'proposal_committed' || n.type === 'rubric_changed',
          )
        : notifications,
    [activeMode, notifications],
  );

  // Live pending workspace join requests for instructors
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !activeWorkspaceId || !effectiveIsInstructor) {
      setPendingWorkspaceRequests([]);
      return;
    }
    const path = `workspaces/${activeWorkspaceId}/joinRequests`;
    const unsub = onSnapshot(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(80)),
      (snap) => {
        setPendingWorkspaceRequests(
          snap.docs
            .map((d) => d.data() as WorkspaceJoinRequest)
            .filter((r) => r.status === 'pending'),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path),
    );
    return () => unsub();
  }, [authReady, user?.uid, user?.emailVerified, activeWorkspaceId, effectiveIsInstructor]);

  const handleOpenTeacherProfile = (teacher: {
    instructorId: string;
    instructorName: string;
    className?: string;
  }) => {
    setTeacherProfileModal({
      open: true,
      instructorId: teacher.instructorId,
      instructorName: teacher.instructorName,
      classTitle: teacher.className,
      profile: null,
      loading: true,
    });
    void getTeacherProfile(teacher.instructorId)
      .then((tp) => {
        setTeacherProfileModal((prev) => ({ ...prev, profile: tp, loading: false }));
      })
      .catch(() => {
        setTeacherProfileModal((prev) => ({ ...prev, loading: false }));
      });
  };

  const handleApproveWorkspaceRequest = async (req: WorkspaceJoinRequest) => {
    if (!user || !activeWorkspace || !effectiveIsInstructor) return;
    await approveWorkspaceJoinRequestsBatch({
      workspace: activeWorkspace,
      requests: [req],
      instructorName: profile?.displayName || user.displayName || activeWorkspace.instructorName || 'Instructor',
    });
    showToast(`Approved ${req.displayName} to join ${activeWorkspace.courseCode}.`);
  };

  const handleApproveAllWorkspaceRequests = async () => {
    if (!user || !activeWorkspace || !effectiveIsInstructor || pendingWorkspaceRequests.length === 0) return;
    const count = await approveWorkspaceJoinRequestsBatch({
      workspace: activeWorkspace,
      requests: pendingWorkspaceRequests,
      instructorName: profile?.displayName || user.displayName || activeWorkspace.instructorName || 'Instructor',
    });
    showToast(`Approved ${count} waiting student${count === 1 ? '' : 's'} into ${activeWorkspace.courseCode}.`);
  };

  const handleRejectWorkspaceRequest = async (req: WorkspaceJoinRequest) => {
    if (!user || !activeWorkspace || !effectiveIsInstructor) return;
    await rejectWorkspaceJoinRequest({
      workspace: activeWorkspace,
      request: req,
      instructorName: profile?.displayName || user.displayName || activeWorkspace.instructorName || 'Instructor',
    });
    showToast(`Declined workspace join request from ${req.displayName}.`);
  };

  const refreshClasses = async (selectId?: string) => {
    if (!user) return;
    const list = await fetchUserClasses(user.uid);
    setClasses(list);
    if (selectId) {
      setSelectedClassId(selectId);
    }
  };

  const syncWorkspaces = async (selectId?: string) => {
    if (!user) return;
    const { memberships: memList, workspaces: list } = await fetchUserWorkspaces(user.uid);
    setMemberships(memList);
    setWorkspaces(list);
    if (selectId) {
      setActiveWorkspaceId(selectId);
    } else if (!activeWorkspaceId && list.length > 0) {
      const roleMap = new Map(memList.map((m) => [m.workspaceId, m.teamRole]));
      const match = list.find((w) => {
        const role = roleMap.get(w.id);
        return activeMode === 'instructor'
          ? role
            ? role === 'instructor'
            : w.instructorId === user.uid
          : role !== 'instructor';
      });
      if (match) setActiveWorkspaceId(match.id);
    }
  };

  const refreshWorkspacesAndSelect = async (newId: string) => {
    await syncWorkspaces(newId);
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
    if (activeMode !== 'instructor') {
      throw new Error('Only instructors can create a workspace. Switch to Instructor mode first.');
    }
    const wsId = await createWorkspace({
      uid: user.uid,
      displayName: profile?.displayName || user.displayName || 'Instructor',
      photoURL: user.photoURL || undefined,
      ...payload,
      weights: { proposals: 40, commits: 25, reviews: 25, consistency: 10 },
      creatorRole: 'instructor',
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
      email: user.email || profile?.email || '',
      avatarUrl: user.photoURL || '',
    });
    if (res.roleApplied === 'instructor') {
      await refreshProfile();
      await setUserRoleMode('instructor', { markSelected: true, elevateRole: false }).catch(() => undefined);
    }
    const [{ memberships: nextMem, workspaces: nextWs }, nextClasses] = await Promise.all([
      fetchUserWorkspaces(user.uid).catch(() => ({
        memberships: [] as UserMembership[],
        workspaces: [] as Workspace[],
      })),
      fetchUserClasses(user.uid).catch(() => [] as ClassRecord[]),
    ]);
    setMemberships(nextMem);
    setWorkspaces(nextWs);
    setClasses(nextClasses);
    if (res.kind === 'join_request' || res.kind === 'workspace_join_request') {
      setSelectedClassId(null);
      setActiveView('classes');
    } else if (res.classId) {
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
    isFinalSubmission: boolean;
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
    showToast(
      `Proposal submitted${docNote}. Teammates were notified for Approve / Reject peer review.`,
    );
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
      showToast(`Peer quorum reached! "${proposal.title}" is now published to Master Deliverables for instructor review.`);
    } else if (res.newStatus === 'rejected') {
      showToast(`Peer quorum rejected "${proposal.title}".`);
    } else {
      showToast(`Recorded your ${decision} vote. Approved work publishes automatically to Master Deliverables once quorum is met.`);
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

  const handleSaveFinalMarks = async (
    grades: Array<{ uid: string; displayName: string; finalMark: number; feedback?: string }>,
  ) => {
    if (!user || !activeWorkspace || !effectiveIsInstructor) return;
    await saveInstructorStudentGrades({
      workspaceId: activeWorkspace.id,
      maxMarks: activeWorkspace.maxMarks,
      instructorUid: user.uid,
      instructorName: profile?.displayName || user.displayName || 'Instructor',
      grades,
    });
    showToast('Official student final marks published by teacher.');
  };

  const handleGradeSingleStudent = async (
    studentUid: string,
    studentName: string,
    finalMark: number,
    feedback?: string,
  ) => {
    if (!user || !activeWorkspace || !effectiveIsInstructor) return;
    await saveInstructorStudentGrades({
      workspaceId: activeWorkspace.id,
      maxMarks: activeWorkspace.maxMarks,
      instructorUid: user.uid,
      instructorName: profile?.displayName || user.displayName || 'Instructor',
      grades: [
        {
          uid: studentUid,
          displayName: studentName,
          finalMark,
          feedback,
        },
      ],
    });
    showToast(`Saved official mark (${finalMark.toFixed(1)} / ${activeWorkspace.maxMarks}) for ${studentName}.`);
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
    setShowEditProfileModal(false);
    setNotifOpen(false);
    setProfileMenuOpen(false);
    setSelectedProposalId(null);
    setSelectedClassId(null);
    setSelectedProgressClassId(null);
    setSelectedProgressWorkspaceId(null);
    setActiveWorkspaceId(null);
    setActiveWorkspace(null);
    await setUserRoleMode(mode, { markSelected: true, elevateRole: mode === 'instructor' });
    showToast(
      mode === 'instructor'
        ? 'Instructor mode active — showing only classes and teams you teach.'
        : 'Student mode active — showing only classes and teams you joined.',
    );
  };

  const myTeamRole: TeamRole =
    members.find((m) => m.uid === user.uid)?.teamRole ||
    (isInstructor ? 'instructor' : 'member');
  const isTeamLead = activeMode === 'student' && myTeamRole === 'lead';
  const navItems = activeMode === 'instructor' ? TEACHER_NAV_ITEMS : STUDENT_NAV_ITEMS;
  const activeNavLabel =
    activeView === 'settings'
      ? 'Settings'
      : navItems.find((n) => n.id === activeView)?.label || navItems[0].label;
  const needsMyVoteCount = visibleProposals.filter((p) => p.status === 'pending' && p.proposerId !== user.uid).length;

  const taughtClassesList = classes.filter((c) => c.instructorId === user.uid);
  const enrolledClassesList = classes.filter((c) => c.instructorId !== user.uid);
  const taughtClassCodeSet = new Set(taughtClassesList.map((c) => c.classCode));
  const enrolledClassCodeSet = new Set(enrolledClassesList.map((c) => c.classCode));
  const standaloneTeacherWorkspaces =
    activeMode === 'instructor'
      ? visibleWorkspaces.filter((w) => !taughtClassCodeSet.has(w.courseCode))
      : [];
  const standaloneStudentWorkspaces =
    activeMode === 'student'
      ? visibleWorkspaces.filter((w) => !enrolledClassCodeSet.has(w.courseCode))
      : [];
  const pendingApprovalClasses = taughtClassesList
    .map((cls) => ({
      cls,
      requests: pendingRequestsByClassId[cls.id] || [],
    }))
    .filter((entry) => entry.requests.length > 0);
  const totalPendingApprovals = pendingApprovalClasses.reduce(
    (sum, entry) => sum + entry.requests.length,
    0,
  );
  const modeUserNotifications = userNotifications.filter((n) => {
    if (n.targetMode !== activeMode) return false;
    if (activeMode === 'instructor' && n.type === 'proposal_submitted') return false;
    return true;
  });
  const unreadModeNotifCount = modeUserNotifications.filter((n) => !n.read).length;

  const approachingDeadlines =
    activeMode === 'student'
      ? [
          ...enrolledStudentClasses
            .filter((c) => Boolean(c.formationDeadline))
            .map((c) => {
              const countdown = formatDeadlineCountdown(c.formationDeadline, nowMs);
              return countdown && !countdown.isExpired && countdown.isUrgent
                ? {
                    id: `dl-cls-${c.id}`,
                    title: `${c.className} final deadline`,
                    dateStr: c.formationDeadline,
                    countdown,
                    classId: c.id,
                  }
                : null;
            }),
          ...studentTasks
            .filter((t) => Boolean(t.dueDate))
            .map((t) => {
              const countdown = formatDeadlineCountdown(t.dueDate, nowMs);
              return countdown && !countdown.isExpired && countdown.isUrgent
                ? {
                    id: `dl-task-${t.id}`,
                    title: `${t.className}: ${t.title}`,
                    dateStr: t.dueDate,
                    countdown,
                    classId: t.classId,
                  }
                : null;
            }),
        ]
          .filter((x): x is NonNullable<typeof x> => x !== null)
          .sort((a, b) => a.countdown.targetMs - b.countdown.targetMs)
      : [];

  const headerNotifBadgeCount =
    activeMode === 'instructor'
      ? totalPendingApprovals + pendingWorkspaceRequests.length + unreadModeNotifCount
      : unreadModeNotifCount + approachingDeadlines.length;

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

        {/* Workspace Quick Actions (no dropdowns; classes & workspaces are picked from the dashboard grid) */}
        <div className="p-4 border-b border-slate-200 dark:border-[#2a2a2d] space-y-2">
          {activeMode === 'instructor' ? (
            <>
              {taughtClassesList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProgressClassId(null);
                    setSelectedProgressWorkspaceId(null);
                    navigateToView('overview');
                    setMobileMenuOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg border border-sky-500/25 bg-sky-500/5 hover:bg-sky-500/10 text-[11px] font-medium text-sky-700 dark:text-sky-300 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span>
                    {taughtClassesList.length} teaching class{taughtClassesList.length === 1 ? '' : 'es'}
                  </span>
                  <ArrowRight className="w-3 h-3 shrink-0" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setWorkspaceModalOpen('create')}
                className="w-full px-3 py-2 text-[11px] font-semibold rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 hover:bg-sky-500/25 transition-colors cursor-pointer whitespace-nowrap"
              >
                + New Team Workspace
              </button>
            </>
          ) : (
            <>
              {enrolledClassesList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProgressClassId(null);
                    setSelectedProgressWorkspaceId(null);
                    navigateToView('overview');
                    setMobileMenuOpen(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/5 hover:bg-emerald-500/10 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span>
                    {enrolledClassesList.length} enrolled class{enrolledClassesList.length === 1 ? '' : 'es'}
                  </span>
                  <ArrowRight className="w-3 h-3 shrink-0" />
                </button>
              )}
              {activeWorkspace && (selectedProgressClassId || selectedProgressWorkspaceId) && (
                <button
                  type="button"
                  onClick={() =>
                    handleOpenTeacherProfile({
                      instructorId: activeWorkspace.instructorId,
                      instructorName: activeWorkspace.instructorName,
                      className: activeWorkspace.title,
                    })
                  }
                  className="w-full text-left px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50/70 dark:bg-[#141416] hover:border-emerald-500/40 text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="truncate">
                    Instructor: <strong className="text-slate-900 dark:text-white">{activeWorkspace.instructorName}</strong>
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">Bio</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setWorkspaceModalOpen('join')}
                className="w-full px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer whitespace-nowrap"
              >
                + Join Class / Team
              </button>
            </>
          )}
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
                : 'text-emerald-500';
            const badgeCount =
              item.id === 'classes' && activeMode === 'instructor'
                ? totalPendingApprovals
                : item.id === 'proposals'
                  ? activeMode === 'instructor'
                    ? 0
                    : myTeamRole === 'instructor'
                      ? 0
                      : needsMyVoteCount
                  : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'classes') {
                    setInitialClassDetailTab('teams');
                  }
                  if (item.id === 'overview') {
                    setSelectedProgressClassId(null);
                    setSelectedProgressWorkspaceId(null);
                  }
                  navigateToView(item.id);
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

        {/* Signed-in User Profile Card & Popover Menu */}
        <div ref={profileMenuRef} className="relative p-3 border-t border-slate-200 dark:border-[#2a2a2d]">
          {profileMenuOpen && (
            <div
              role="menu"
              aria-label="Account and settings menu"
              className="gw-popover-in absolute bottom-full left-3 right-3 mb-2 z-50 rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] shadow-2xl overflow-hidden"
            >
              {/* Popover Header */}
              <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100 dark:border-[#202023]">
                <Avatar
                  name={profile?.displayName || user.displayName || 'User'}
                  src={user.photoURL || undefined}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {profile?.displayName || user.displayName || 'Authenticated User'}
                  </p>
                  <p className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {activeMode === 'instructor'
                        ? 'Instructor'
                        : isTeamLead
                          ? 'Team Lead'
                          : 'Student'}{' '}
                      · Synced
                    </span>
                  </p>
                </div>
              </div>

              {/* Popover Actions */}
              <div className="p-1.5 space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    void (async () => {
                      await Promise.all([
                        refreshClasses(),
                        refreshProfile(),
                      ]);
                      showToast('Workspace data refreshed.');
                    })();
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>Sync Workspace Data</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const nextMode = activeMode === 'instructor' ? 'student' : 'instructor';
                    void handleModeSwitch(nextMode);
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
                >
                  <ArrowLeftRight className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>
                    {activeMode === 'instructor' ? 'Switch to Student Mode' : 'Switch to Instructor Mode'}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setMobileMenuOpen(false);
                    setTgError(null);
                    setTgFeedback(null);
                    if (!profile?.telegramChatId && tgBotUsername && user?.uid) {
                      window.open(
                        `https://t.me/${tgBotUsername}?start=${encodeURIComponent(user.uid)}`,
                        '_blank',
                        'noopener,noreferrer',
                      );
                    }
                    setTgModalOpen(true);
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3">
                    <Send className={`w-4 h-4 shrink-0 ${activeMode === 'instructor' ? 'text-sky-500' : 'text-emerald-500'}`} />
                    <span>Telegram Alerts</span>
                  </span>
                  {profile?.telegramChatId && profile?.telegramDeadlinesEnabled && (
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-label="Connected" />
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setMobileMenuOpen(false);
                    navigateToView('settings');
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-xl transition-colors cursor-pointer ${
                    activeView === 'settings'
                      ? 'bg-slate-100 dark:bg-[#1c1c1f] text-slate-900 dark:text-white'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1c1c1f]'
                  }`}
                >
                  <Settings className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>Settings</span>
                </button>
              </div>

              {/* Popover Sign Out */}
              <div className="p-1.5 border-t border-slate-100 dark:border-[#202023]">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    void logOut();
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setProfileMenuOpen((prev) => !prev)}
            aria-expanded={profileMenuOpen}
            aria-haspopup="menu"
            className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl border transition-all cursor-pointer active:scale-[0.98] ${
              profileMenuOpen
                ? activeMode === 'instructor'
                  ? 'border-sky-500/60 bg-slate-100 dark:bg-[#1c1c1f] ring-2 ring-sky-500/20'
                  : 'border-emerald-500/60 bg-slate-100 dark:bg-[#1c1c1f] ring-2 ring-emerald-500/20'
                : 'border-slate-200 dark:border-[#2a2a2d] bg-slate-50/70 dark:bg-[#141416] hover:bg-slate-100 dark:hover:bg-[#1c1c1f]'
            }`}
          >
            <div className="relative shrink-0">
              <Avatar
                name={profile?.displayName || user.displayName || 'User'}
                src={user.photoURL || undefined}
                size="sm"
              />
              <span
                className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#141416]"
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0 flex-1 text-left">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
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
                {activeMode === 'instructor'
                  ? 'Instructor'
                  : isTeamLead
                    ? 'Team Lead'
                    : 'Student'}
              </p>
            </div>
            <ChevronRight
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
                profileMenuOpen
                  ? `-rotate-90 ${activeMode === 'instructor' ? 'text-sky-500' : 'text-emerald-500'}`
                  : ''
              }`}
              aria-hidden="true"
            />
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
            {canGoBack && (
              <button
                type="button"
                onClick={handleHeaderBack}
                aria-label="Go back"
                title="Back"
                className="w-8 h-8 inline-flex items-center justify-center rounded-full border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer shrink-0 active:scale-[0.96]"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
              <span className="hidden sm:inline font-mono">
                {activeView === 'classes' || activeView === 'settings'
                  ? 'GROUPWARE'
                  : activeWorkspace?.courseCode || 'Workspaces'}
              </span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 dark:text-white whitespace-nowrap">
                {activeNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
                className={`hidden sm:inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-[#ededee] transition-colors cursor-pointer whitespace-nowrap ${
                  activeMode === 'instructor' ? 'hover:border-sky-500/50' : 'hover:border-emerald-500/50'
                }`}
              >
                {activeMode === 'instructor' ? '+ Workspace' : 'Join Code'}
              </button>
            )}

            {/* Top-bar Notification Button (identically aligned across Teacher and Student modes) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label={activeMode === 'instructor' ? 'Instructor notifications' : 'Student notifications'}
                className="w-9 h-9 inline-flex items-center justify-center rounded-full border border-slate-200 dark:border-[#2a2a2d] dark:bg-[#141416] text-slate-600 dark:text-[#b8b8bb] hover:bg-slate-100 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer relative"
              >
                <Bell className="w-4 h-4" />
                {headerNotifBadgeCount > 0 && (
                  <span
                    className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono font-bold flex items-center justify-center tabular-nums shadow-sm ${
                      activeMode === 'instructor'
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-emerald-500 text-slate-950'
                    }`}
                  >
                    {headerNotifBadgeCount > 99 ? '99+' : headerNotifBadgeCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] shadow-xl p-4 z-50">
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-[#222226]">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {activeMode === 'instructor' ? 'Instructor Notifications' : 'Student Notifications'}
                    </span>
                    <div className="flex items-center gap-3">
                      {unreadModeNotifCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void markAllUserNotificationsRead(user.uid, modeUserNotifications)}
                          className={`inline-flex items-center gap-1 text-[11px] font-medium hover:underline cursor-pointer ${
                            activeMode === 'instructor'
                              ? 'text-sky-600 dark:text-sky-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          <CheckCheck className="w-3 h-3" />
                          Mark all read
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>

                  <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-[#202023]/80">
                    {/* Instructor Pending Class Approvals Summary */}
                    {activeMode === 'instructor' && pendingApprovalClasses.length > 0 && (
                      <div className="py-2.5 space-y-1.5">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-sky-600 dark:text-sky-400 flex items-center gap-1.5">
                          <UserCheck className="w-3.5 h-3.5" />
                          {totalPendingApprovals} Student{totalPendingApprovals === 1 ? '' : 's'} Waiting Approval
                        </p>
                        {pendingApprovalClasses.map(({ cls, requests }) => (
                          <button
                            key={cls.id}
                            type="button"
                            onClick={() => {
                              setSelectedClassId(cls.id);
                              setInitialClassDetailTab('students');
                              setActiveView('classes');
                              setNotifOpen(false);
                            }}
                            className="w-full text-left px-2.5 py-2 rounded-lg bg-sky-500/8 hover:bg-sky-500/15 border border-sky-500/20 transition-colors cursor-pointer flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                {cls.className}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {requests.slice(0, 2).map((r) => r.displayName).join(', ')}
                                {requests.length > 2 ? ` +${requests.length - 2} more` : ''}
                              </p>
                            </div>
                            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 shrink-0">
                              {requests.length}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Student Approaching Deadline Reminders */}
                    {activeMode === 'student' && approachingDeadlines.length > 0 && (
                      <div className="py-2.5 space-y-1.5">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" />
                          Deadline Reminders
                        </p>
                        {approachingDeadlines.map((dl) => (
                          <button
                            key={dl.id}
                            type="button"
                            onClick={() => {
                              setSelectedClassId(dl.classId);
                              setInitialClassDetailTab('tasks');
                              setActiveView('classes');
                              setNotifOpen(false);
                            }}
                            className="w-full text-left px-2.5 py-2 rounded-lg bg-amber-500/8 hover:bg-amber-500/15 border border-amber-500/20 transition-colors cursor-pointer flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-slate-900 dark:text-white truncate">
                                {dl.title}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Final date: {dl.dateStr}
                              </p>
                            </div>
                            <span className="font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-300 shrink-0">
                              {dl.countdown.shortLabel}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Mode-isolated Direct Notifications */}
                    {modeUserNotifications.length === 0 && visibleWorkspaceNotifications.length === 0 ? (
                      <p className="text-xs text-slate-500 py-5 text-center">
                        {activeMode === 'instructor' && totalPendingApprovals > 0
                          ? 'No extra submission alerts yet.'
                          : activeMode === 'student' && approachingDeadlines.length > 0
                            ? 'No extra course notifications yet.'
                            : 'No recent notifications.'}
                      </p>
                    ) : (
                      <>
                        {modeUserNotifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              if (!n.read) {
                                void markSingleNotificationRead(user.uid, n.id);
                              }
                              if (n.type === 'join_request' && n.classId) {
                                setSelectedClassId(n.classId);
                                setInitialClassDetailTab('students');
                                setActiveView('classes');
                              } else if (n.type === 'task_assigned' && n.classId) {
                                setSelectedClassId(n.classId);
                                setInitialClassDetailTab('tasks');
                                setActiveView('classes');
                              } else if ((n.type === 'class_approved' || n.type === 'class_rejected') && n.classId) {
                                if (n.type === 'class_approved') {
                                  void refreshClasses(n.classId);
                                  setSelectedClassId(n.classId);
                                } else {
                                  setSelectedClassId(null);
                                }
                                setInitialClassDetailTab('teams');
                                setActiveView('classes');
                              } else if (n.type === 'grade_published') {
                                if (n.workspaceId) setActiveWorkspaceId(n.workspaceId);
                                setActiveView('assessment');
                              } else if (n.proposalId) {
                                if (n.workspaceId) setActiveWorkspaceId(n.workspaceId);
                                setSelectedProposalId(n.proposalId);
                                setActiveView('proposals');
                              }
                              setNotifOpen(false);
                            }}
                            className={`w-full text-left py-2.5 px-1.5 hover:bg-slate-50 dark:hover:bg-[#1c1c1f]/40 transition-colors cursor-pointer flex items-start gap-2 ${
                              !n.read ? 'bg-slate-50/70 dark:bg-[#19191d]/50' : ''
                            }`}
                          >
                            <span
                              className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
                                n.read
                                  ? 'bg-transparent'
                                  : activeMode === 'instructor'
                                    ? 'bg-sky-500'
                                    : 'bg-emerald-500'
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {n.title}
                                </p>
                                {n.type === 'final_submitted' && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-mono font-semibold shrink-0">
                                    MASTER
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                {n.message}
                              </p>
                            </div>
                          </button>
                        ))}

                        {activeWorkspace &&
                          visibleWorkspaceNotifications.map((n) => (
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
                              className="w-full text-left py-2.5 px-1.5 hover:bg-slate-50 dark:hover:bg-[#1c1c1f]/40 transition-colors cursor-pointer"
                            >
                              <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                                {n.actorName}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                {n.message}
                              </p>
                            </button>
                          ))}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {activeWorkspace && activeMode === 'student' && myTeamRole !== 'instructor' && (
              <button
                type="button"
                onClick={() => setProposalModalState({ open: true, element: null })}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-full text-[#0a0a0b] bg-emerald-500 hover:bg-emerald-400 transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Proposal</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {toast && (
            <div
              className={`mb-5 px-4 py-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-4 ${
                activeMode === 'instructor'
                  ? 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              <span>{toast}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className={`hover:underline cursor-pointer shrink-0 ${
                  activeMode === 'instructor'
                    ? 'text-sky-600 dark:text-sky-300'
                    : 'text-emerald-600 dark:text-emerald-300'
                }`}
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
          ) : activeView === 'settings' ? (
            <SettingsView
              activeMode={activeMode}
              isInstructorAccount={isInstructorAccount}
              onSyncData={async () => {
                await Promise.all([refreshClasses(), refreshProfile()]);
              }}
              onToast={showToast}
            />
          ) : activeView === 'classes' ? (
            <ClassesView
              currentUid={user.uid}
              displayName={profile?.displayName || user.displayName || 'User'}
              avatarUrl={user.photoURL || ''}
              isGlobalAdmin={isGlobalAdmin}
              isInstructorAccount={isInstructorAccount}
              activeMode={activeMode}
              classes={classes}
              selectedClassId={selectedClassId}
              initialDetailTab={initialClassDetailTab}
              pendingRequestsByClassId={pendingRequestsByClassId}
              studentJoinRequests={studentJoinRequests}
              studentWorkspaceJoinRequests={studentWorkspaceJoinRequests}
              onSelectClass={(id) => {
                setInitialClassDetailTab('teams');
                setSelectedClassId(id);
              }}
              onRefreshClasses={refreshClasses}
              onOpenWorkspace={(wsId, meta) => void handleOpenTeamWorkspace(wsId, meta)}
              onWorkspaceSynced={syncWorkspaces}
              onOpenJoinCode={() => setWorkspaceModalOpen('join')}
              onSubmitJoinCode={handleJoinWorkspace}
              onViewTeacherProfile={handleOpenTeacherProfile}
              onToast={showToast}
            />
          ) : activeView === 'overview' ? (
            (() => {
              const isTeacherOverview = activeMode === 'instructor';
              const classList = isTeacherOverview ? taughtClassesList : enrolledClassesList;
              const standaloneList = isTeacherOverview ? standaloneTeacherWorkspaces : standaloneStudentWorkspaces;
              const selectedProgressClass = selectedProgressClassId
                ? classList.find((c) => c.id === selectedProgressClassId) || null
                : null;
              const selectedStandaloneWs = selectedProgressWorkspaceId
                ? standaloneList.find((w) => w.id === selectedProgressWorkspaceId) || null
                : null;

              const backLabel = isTeacherOverview ? 'All Classes' : 'All Enrolled Classes';
              const backTextClass = isTeacherOverview
                ? 'text-sky-700 dark:text-sky-400'
                : 'text-emerald-700 dark:text-emerald-400';
              const bannerGradient = isTeacherOverview
                ? 'bg-gradient-to-br from-sky-600 to-cyan-700'
                : 'bg-gradient-to-br from-emerald-600 to-teal-700';

              if (selectedProgressClass) {
                const classWorkspaces = visibleWorkspaces.filter(
                  (w) => w.courseCode === selectedProgressClass.classCode,
                );
                const activeMatchWs =
                  classWorkspaces.find((w) => w.id === activeWorkspaceId) || classWorkspaces[0] || null;
                const classTasks = studentTasks.filter((t) => t.classId === selectedProgressClass.id);
                const countdown = selectedProgressClass.formationDeadline
                  ? formatDeadlineCountdown(selectedProgressClass.formationDeadline, nowMs)
                  : null;
                const pendingCount = (pendingRequestsByClassId[selectedProgressClass.id] || []).length;

                return (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProgressClassId(null);
                          setSelectedProgressWorkspaceId(null);
                        }}
                        className={`inline-flex items-center gap-1.5 text-xs font-medium hover:underline cursor-pointer ${backTextClass}`}
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        {backLabel}
                      </button>

                      {isTeacherOverview && classWorkspaces.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {classWorkspaces.map((ws) => {
                            const isCurrent = activeMatchWs?.id === ws.id;
                            const label = ws.title.includes('—')
                              ? ws.title.split('—').slice(1).join('—').trim()
                              : ws.title;
                            return (
                              <button
                                key={ws.id}
                                type="button"
                                onClick={() => {
                                  setSelectedProposalId(null);
                                  setActiveWorkspaceId(ws.id);
                                }}
                                className={`px-3 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                                  isCurrent
                                    ? 'bg-sky-500 text-slate-950 border-sky-500 font-semibold'
                                    : 'border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-600 dark:text-slate-300 hover:border-sky-500/50'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {activeMatchWs ? (
                      activeWorkspace && activeWorkspace.id === activeMatchWs.id ? (
                        <OverviewView
                          workspace={activeWorkspace}
                          classes={classes}
                          studentTasks={studentTasks}
                          report={liveReport}
                          proposals={visibleProposals}
                          elements={elements}
                          auditLogs={auditLogs}
                          darkMode={darkMode}
                          activeMode={activeMode}
                          myTeamRole={myTeamRole}
                          currentUid={user.uid}
                          pendingWorkspaceRequests={pendingWorkspaceRequests}
                          onApproveWorkspaceRequest={handleApproveWorkspaceRequest}
                          onApproveAllWorkspaceRequests={handleApproveAllWorkspaceRequests}
                          onRejectWorkspaceRequest={handleRejectWorkspaceRequest}
                          onSelectProposal={(id) => {
                            setSelectedProposalId(id);
                            navigateToView('proposals');
                          }}
                          onNavigate={navigateToView}
                          onOpenNewProposal={(el) => setProposalModalState({ open: true, element: el || null })}
                        />
                      ) : (
                        <div className="space-y-4">
                          <div className="h-24 rounded-xl bg-slate-200/70 dark:bg-[#141416] animate-pulse" />
                          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            {[1, 2, 3, 4].map((i) => (
                              <div key={i} className="h-28 rounded-xl bg-slate-200/70 dark:bg-[#141416] animate-pulse" />
                            ))}
                          </div>
                        </div>
                      )
                    ) : (
                      <div className="space-y-6">
                        <div className={`rounded-2xl p-6 sm:p-8 text-white ${bannerGradient} flex flex-col lg:flex-row lg:items-end justify-between gap-6`}>
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-white/90 mb-2">
                              <span className="font-semibold">{selectedProgressClass.classCode}</span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/20 text-white font-semibold text-[10px]">
                                <CheckCircle2 className="w-3 h-3" />
                                {isTeacherOverview ? 'Teaching' : 'Approved'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{selectedProgressClass.studentCount} students</span>
                              <span aria-hidden="true">·</span>
                              <span>{selectedProgressClass.teamCount} teams</span>
                            </div>
                            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                              {selectedProgressClass.className}
                            </h1>
                            {selectedProgressClass.description && (
                              <p className="text-sm text-white/85 mt-1.5 max-w-2xl">
                                {selectedProgressClass.description}
                              </p>
                            )}
                            {!isTeacherOverview && (
                              <p className="text-xs text-white/85 mt-3">
                                Instructor:{' '}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenTeacherProfile({
                                      instructorId: selectedProgressClass.instructorId,
                                      instructorName: selectedProgressClass.instructorName,
                                      className: selectedProgressClass.className,
                                    })
                                  }
                                  className="font-semibold text-white underline underline-offset-2 decoration-white/60 hover:decoration-white cursor-pointer"
                                >
                                  {selectedProgressClass.instructorName}
                                </button>
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedClassId(selectedProgressClass.id);
                              setInitialClassDetailTab(
                                isTeacherOverview && pendingCount > 0 ? 'students' : 'teams',
                              );
                              navigateToView('classes');
                            }}
                            className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg bg-white hover:bg-white/90 cursor-pointer whitespace-nowrap self-start lg:self-auto ${
                              isTeacherOverview ? 'text-sky-900' : 'text-emerald-900'
                            }`}
                          >
                            {isTeacherOverview ? 'Open Class in My Classes' : 'Open Class & Join a Team'}
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid sm:grid-cols-3 gap-4">
                          <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5">
                            <p className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                              {isTeacherOverview ? 'Team Workspaces' : 'Team Status'}
                            </p>
                            <p className={`font-display text-lg font-semibold ${isTeacherOverview ? 'text-sky-600 dark:text-sky-400' : 'text-amber-600 dark:text-amber-400'}`}>
                              {isTeacherOverview ? 'No teams formed yet' : 'Not in a team yet'}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                              {isTeacherOverview
                                ? 'Add a task or create teams inside this class to launch live grading workspaces.'
                                : 'Join or create a team inside this class to unlock proposals, peer votes, and grade tracking.'}
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5">
                            <p className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">Class Deadline</p>
                            <p className="font-mono text-lg font-semibold text-slate-900 dark:text-white">
                              {selectedProgressClass.formationDeadline || 'None set'}
                            </p>
                            {countdown && (
                              <p
                                className={`text-xs mt-1 font-mono ${
                                  countdown.isUrgent
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : isTeacherOverview
                                      ? 'text-sky-600 dark:text-sky-400'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {countdown.shortLabel}
                              </p>
                            )}
                          </div>
                          <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5">
                            <p className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                              {isTeacherOverview ? 'Pending Approvals' : 'Assigned Tasks'}
                            </p>
                            <p className="font-mono text-lg font-semibold text-slate-900 dark:text-white">
                              {isTeacherOverview ? pendingCount : classTasks.length}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                              {isTeacherOverview
                                ? pendingCount > 0
                                  ? 'students waiting for review'
                                  : 'all join requests handled'
                                : `posted by ${selectedProgressClass.instructorName}`}
                            </p>
                          </div>
                        </div>

                        {!isTeacherOverview && classTasks.length > 0 && (
                          <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] overflow-hidden">
                            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-[#202023]/80">
                              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                                Class Tasks
                              </h2>
                            </div>
                            <div className="divide-y divide-slate-100 dark:divide-[#202023]/80">
                              {classTasks.map((t) => {
                                const taskCountdown = t.dueDate ? formatDeadlineCountdown(t.dueDate, nowMs) : null;
                                const isPerGroup = t.questionMode === 'per_group';
                                return (
                                  <div key={t.id} className="p-5 flex items-start justify-between gap-4">
                                    <div className="min-w-0">
                                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t.title}</h3>
                                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 mt-1">
                                        <span>{t.maxMarks} max marks</span>
                                        {t.dueDate && (
                                          <span>· Due {formatDeadlineDisplay(t.dueDate)}</span>
                                        )}
                                        {taskCountdown && (
                                          <span
                                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                              taskCountdown.isExpired
                                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                                : taskCountdown.isUrgent
                                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                            }`}
                                          >
                                            {taskCountdown.shortLabel}
                                          </span>
                                        )}
                                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-[#1c1c1f] text-slate-600 dark:text-slate-300">
                                          {isPerGroup ? 'Per-group question' : 'Shared question'}
                                        </span>
                                        {t.minGroupSize && t.maxGroupSize && (
                                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-100 dark:bg-[#1c1c1f] text-slate-600 dark:text-slate-300">
                                            Groups: {t.minGroupSize}–{t.maxGroupSize}
                                          </span>
                                        )}
                                      </div>
                                      {t.description && (
                                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                                          {t.description}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              }

              if (selectedStandaloneWs) {
                return (
                  <div className="space-y-6">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProgressClassId(null);
                        setSelectedProgressWorkspaceId(null);
                      }}
                      className={`inline-flex items-center gap-1.5 text-xs font-medium hover:underline cursor-pointer ${backTextClass}`}
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      {backLabel}
                    </button>
                    {activeWorkspace && activeWorkspace.id === selectedStandaloneWs.id ? (
                      <OverviewView
                        workspace={activeWorkspace}
                        classes={classes}
                        studentTasks={studentTasks}
                        report={liveReport}
                        proposals={visibleProposals}
                        elements={elements}
                        auditLogs={auditLogs}
                        darkMode={darkMode}
                        activeMode={activeMode}
                        myTeamRole={myTeamRole}
                        currentUid={user.uid}
                        pendingWorkspaceRequests={pendingWorkspaceRequests}
                        onApproveWorkspaceRequest={handleApproveWorkspaceRequest}
                        onApproveAllWorkspaceRequests={handleApproveAllWorkspaceRequests}
                        onRejectWorkspaceRequest={handleRejectWorkspaceRequest}
                        onSelectProposal={(id) => {
                          setSelectedProposalId(id);
                          navigateToView('proposals');
                        }}
                        onNavigate={navigateToView}
                        onOpenNewProposal={(el) => setProposalModalState({ open: true, element: el || null })}
                      />
                    ) : (
                      <div className="space-y-4">
                        <div className="h-24 rounded-xl bg-slate-200/70 dark:bg-[#141416] animate-pulse" />
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                          {[1, 2, 3, 4].map((i) => (
                            <div key={i} className="h-28 rounded-xl bg-slate-200/70 dark:bg-[#141416] animate-pulse" />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              }

              if (classList.length === 0 && standaloneList.length === 0) {
                return (
                  <div className="max-w-2xl mx-auto py-12 text-center">
                    <Users className={`w-8 h-8 mx-auto mb-4 ${isTeacherOverview ? 'text-sky-500' : 'text-emerald-500'}`} />
                    <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white mb-3 [text-wrap:balance]">
                      {isTeacherOverview
                        ? 'Launch your first governed course or workspace'
                        : 'Join a class or project workspace'}
                    </h1>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-8 max-w-lg mx-auto">
                      {isTeacherOverview
                        ? 'Create a class with shareable student codes or open a governed project workspace.'
                        : 'Enter a class, team, or workspace invite code (CLS-, GRP-, GW-) or open your enrolled classes.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => navigateToView('classes')}
                        className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg text-slate-950 transition-colors cursor-pointer ${
                          isTeacherOverview
                            ? 'bg-sky-500 hover:bg-sky-400'
                            : 'bg-emerald-500 hover:bg-emerald-400'
                        }`}
                      >
                        <GraduationCap className="w-4 h-4" />
                        {isTeacherOverview ? 'Open My Classes' : 'Open Enrolled Classes'}
                      </button>
                      {isTeacherOverview ? (
                        <button
                          type="button"
                          onClick={() => setWorkspaceModalOpen('create')}
                          className="px-5 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-[#2a2a2d] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1c1c1f]/60 transition-colors cursor-pointer"
                        >
                          Create Workspace
                        </button>
                      ) : (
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
                );
              }

              return (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                        {isTeacherOverview ? 'Dashboard' : 'My Progress'}
                      </h1>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                        {isTeacherOverview
                          ? 'Select a class or workspace below to view its live dashboard, deliverables, grading standings, and team analytics.'
                          : 'Select an enrolled class below to view your progress, team workspace, peer reviews, and grades.'}
                      </p>
                    </div>
                    {isTeacherOverview ? (
                      <button
                        type="button"
                        onClick={() => setWorkspaceModalOpen('create')}
                        className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer whitespace-nowrap self-start sm:self-auto"
                      >
                        + New Team Workspace
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setWorkspaceModalOpen('join')}
                        className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
                      >
                        Join with Code
                      </button>
                    )}
                  </div>

                  {classList.length > 0 && (
                    <div className="space-y-3">
                      <h2 className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400">
                        {isTeacherOverview
                          ? `Classes I Teach (${classList.length})`
                          : `Enrolled Classes (${classList.length})`}
                      </h2>
                      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {classList.map((cls) => {
                          const countdown = cls.formationDeadline
                            ? formatDeadlineCountdown(cls.formationDeadline, nowMs)
                            : null;
                          const matchedWorkspaces = visibleWorkspaces.filter((w) => w.courseCode === cls.classCode);
                          const matchedWs = matchedWorkspaces[0] || null;
                          const pendingCount = (pendingRequestsByClassId[cls.id] || []).length;
                          const taskCount = studentTasks.filter((t) => t.classId === cls.id).length;

                          return (
                            <button
                              key={cls.id}
                              type="button"
                              onClick={() => {
                                setSelectedProposalId(null);
                                if (matchedWs) {
                                  setActiveWorkspaceId(matchedWs.id);
                                }
                                setSelectedProgressWorkspaceId(null);
                                setSelectedProgressClassId(cls.id);
                              }}
                              className={`group text-left rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] overflow-hidden hover:shadow-md transition-all cursor-pointer flex flex-col justify-between ${
                                isTeacherOverview ? 'hover:border-sky-500/60' : 'hover:border-emerald-500/60'
                              }`}
                            >
                              <div className={`p-5 text-white ${bannerGradient}`}>
                                <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-white/90 mb-2">
                                  <span className="font-semibold">{cls.classCode}</span>
                                  {isTeacherOverview ? (
                                    pendingCount > 0 ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 font-bold text-[10px]">
                                        {pendingCount} waiting
                                      </span>
                                    ) : (
                                      <span>{matchedWorkspaces.length > 0 ? `${matchedWorkspaces.length} live` : 'Teaching'}</span>
                                    )
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-400 text-slate-950 font-bold text-[10px]">
                                      <CheckCircle2 className="w-3 h-3" />
                                      {matchedWs ? 'Active' : 'Approved'}
                                    </span>
                                  )}
                                </div>
                                <h3 className="font-display text-lg font-semibold text-white leading-snug line-clamp-1 group-hover:underline">
                                  {cls.className}
                                </h3>
                                <div className="flex items-center justify-between gap-2 mt-1">
                                  <p className="text-xs text-white/85 truncate">
                                    {cls.instructorName}
                                  </p>
                                  {!isTeacherOverview && (
                                    <span
                                      role="button"
                                      tabIndex={0}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenTeacherProfile({
                                          instructorId: cls.instructorId,
                                          instructorName: cls.instructorName,
                                          className: cls.className,
                                        });
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          handleOpenTeacherProfile({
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

                                <div
                                  className={`px-3 py-2 rounded-lg border text-[11px] font-mono flex items-center justify-between gap-2 ${
                                    countdown
                                      ? countdown.isExpired
                                        ? 'border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-500'
                                        : countdown.isUrgent
                                          ? 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                          : isTeacherOverview
                                            ? 'border-sky-500/25 bg-sky-500/5 text-sky-700 dark:text-sky-300'
                                            : 'border-emerald-500/25 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300'
                                      : 'border-slate-200/80 dark:border-[#202023] bg-slate-50/70 dark:bg-[#0a0a0b] text-slate-500'
                                  }`}
                                >
                                  <span className="inline-flex items-center gap-1.5 truncate">
                                    <Clock className="w-3 h-3 shrink-0" />
                                    <span>{cls.formationDeadline ? `Due ${cls.formationDeadline}` : 'No deadline set'}</span>
                                  </span>
                                  {countdown && (
                                    <span className="font-semibold shrink-0">{countdown.shortLabel}</span>
                                  )}
                                </div>

                                <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-[#202023]/80 text-xs font-mono text-slate-500 dark:text-slate-400">
                                  <span>
                                    {isTeacherOverview
                                      ? `${cls.studentCount} students · ${cls.teamCount} teams`
                                      : `${cls.studentCount} students · ${taskCount} task${taskCount === 1 ? '' : 's'}`}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 font-sans text-xs font-semibold ${
                                      isTeacherOverview
                                        ? 'text-sky-600 dark:text-sky-400'
                                        : 'text-emerald-600 dark:text-emerald-400'
                                    }`}
                                  >
                                    {isTeacherOverview ? 'Open Dashboard' : 'View Progress'}
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </span>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {standaloneList.length > 0 && (
                    <div className="space-y-3">
                      <h2 className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400">
                        {isTeacherOverview
                          ? `Standalone Team Workspaces (${standaloneList.length})`
                          : `Project Workspaces (${standaloneList.length})`}
                      </h2>
                      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {standaloneList.map((ws) => (
                          <button
                            key={ws.id}
                            type="button"
                            onClick={() => {
                              setSelectedProposalId(null);
                              setActiveWorkspaceId(ws.id);
                              setSelectedProgressClassId(null);
                              setSelectedProgressWorkspaceId(ws.id);
                            }}
                            className={`group text-left rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                              isTeacherOverview ? 'hover:border-sky-500/60' : 'hover:border-emerald-500/60'
                            }`}
                          >
                            <div>
                              <span
                                className={`font-mono text-[11px] font-semibold ${
                                  isTeacherOverview
                                    ? 'text-sky-600 dark:text-sky-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {ws.courseCode}
                              </span>
                              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mt-1 line-clamp-1 group-hover:underline">
                                {ws.title}
                              </h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                                {isTeacherOverview
                                  ? `${ws.memberCount} members · ${ws.maxMarks} max marks`
                                  : `Instructor: ${ws.instructorName}`}
                              </p>
                            </div>
                            <div
                              className={`flex items-center justify-between pt-3 border-t border-slate-100 dark:border-[#202023]/80 text-xs font-semibold ${
                                isTeacherOverview
                                  ? 'text-sky-600 dark:text-sky-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              <span>{isTeacherOverview ? 'Open Dashboard' : 'View Progress'}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()
          ) : !activeWorkspace ? (
            (() => {
              const isTeacher = activeMode === 'instructor';
              const modeClasses = isTeacher ? taughtClassesList : enrolledClassesList;
              const hasClasses = modeClasses.length > 0;
              const hasWorkspaces = visibleWorkspaces.length > 0;
              const classCountLabel = `${modeClasses.length} class${modeClasses.length === 1 ? '' : 'es'}`;

              const viewCopy: Record<
                Exclude<ActiveView, 'overview' | 'classes' | 'settings'>,
                { titleNoTeam: string; descNoTeam: string; titleNoWs: string; descNoWs: string; icon: typeof Users }
              > = isTeacher
                ? {
                    proposals: {
                      titleNoTeam: 'Create a team to review deliverables',
                      descNoTeam: `You teach ${classCountLabel}, but no team workspaces exist yet. Open a class to create or auto-assign teams so master deliverables appear here.`,
                      titleNoWs: 'Launch your first governed course or workspace',
                      descNoWs: 'Create a class with shareable student codes or open a governed project workspace to review master deliverables.',
                      icon: FileText,
                    },
                    assessment: {
                      titleNoTeam: 'Create a team to start grading',
                      descNoTeam: `You teach ${classCountLabel}, but no team workspaces exist yet. Open a class to create or auto-assign teams to configure rubrics and enter marks.`,
                      titleNoWs: 'Launch your first governed course or workspace',
                      descNoWs: 'Create a class or project workspace first to configure rubrics and run the grading engine.',
                      icon: Calculator,
                    },
                    leaderboard: {
                      titleNoTeam: 'Create a team to view class rankings',
                      descNoTeam: `You teach ${classCountLabel}, but no team workspaces exist yet. Open a class to create or auto-assign teams to track rankings.`,
                      titleNoWs: 'Launch your first governed course or workspace',
                      descNoWs: 'Create a class or project workspace first to compare student and team rankings.',
                      icon: Trophy,
                    },
                    audit: {
                      titleNoTeam: 'Create a team to view the audit ledger',
                      descNoTeam: `You teach ${classCountLabel}, but no team workspaces exist yet. Open a class to create or auto-assign teams to inspect activity logs.`,
                      titleNoWs: 'Launch your first governed course or workspace',
                      descNoWs: 'Create a class or project workspace first to inspect immutable audit logs.',
                      icon: ScrollText,
                    },
                  }
                : {
                    proposals: {
                      titleNoTeam: 'Join a team to unlock proposals & votes',
                      descNoTeam: `You're enrolled in ${classCountLabel}, but haven't joined a team yet. Open your class to join or create a team so you can submit proposals and cast peer votes.`,
                      titleNoWs: 'Join a class or project workspace',
                      descNoWs: 'Enter a class, team, or workspace invite code (CLS-, GRP-, GW-) or open your enrolled classes to get started with proposals.',
                      icon: FileText,
                    },
                    assessment: {
                      titleNoTeam: 'Join a team to view your grades',
                      descNoTeam: `You're enrolled in ${classCountLabel}, but haven't joined a team yet. Once you join a team, your contribution breakdown and published marks will appear here.`,
                      titleNoWs: 'Join a class or project workspace',
                      descNoWs: 'Enter a class, team, or workspace invite code (CLS-, GRP-, GW-) or open your enrolled classes to track your grades.',
                      icon: Calculator,
                    },
                    leaderboard: {
                      titleNoTeam: 'Join a team to view standings',
                      descNoTeam: `You're enrolled in ${classCountLabel}, but haven't joined a team yet. Join a team inside your class to see team standings and peer contributions.`,
                      titleNoWs: 'Join a class or project workspace',
                      descNoWs: 'Enter a class, team, or workspace invite code (CLS-, GRP-, GW-) or open your enrolled classes to view team standings.',
                      icon: Trophy,
                    },
                    audit: {
                      titleNoTeam: 'Join a team to view activity proof',
                      descNoTeam: `You're enrolled in ${classCountLabel}, but haven't joined a team yet. Join a team inside your class to see verified activity logs and commit proof.`,
                      titleNoWs: 'Join a class or project workspace',
                      descNoWs: 'Enter a class, team, or workspace invite code (CLS-, GRP-, GW-) or open your enrolled classes to view activity proof.',
                      icon: ScrollText,
                    },
                  };

              const meta = viewCopy[activeView as Exclude<ActiveView, 'overview' | 'classes' | 'settings'>] || {
                titleNoTeam: isTeacher ? 'Create a team to continue' : 'Join a team to continue',
                descNoTeam: isTeacher
                  ? `You teach ${classCountLabel}, but no team workspaces exist yet.`
                  : `You're enrolled in ${classCountLabel}, but haven't joined a team yet.`,
                titleNoWs: isTeacher
                  ? 'Launch your first governed course or workspace'
                  : 'Join a class or project workspace',
                descNoWs: isTeacher
                  ? 'Create a class with shareable student codes or open a governed project workspace.'
                  : 'Enter a class, team, or workspace invite code (CLS-, GRP-, GW-) or open your enrolled classes.',
                icon: Users,
              };
              const EmptyIcon = meta.icon;

              const heading = hasWorkspaces
                ? 'Select a workspace to continue'
                : hasClasses
                  ? meta.titleNoTeam
                  : meta.titleNoWs;
              const description = hasWorkspaces
                ? `You have ${visibleWorkspaces.length} workspace${visibleWorkspaces.length === 1 ? '' : 's'} available. Open your ${isTeacher ? 'dashboard' : 'progress page'} to select one.`
                : hasClasses
                  ? meta.descNoTeam
                  : meta.descNoWs;

              return (
                <div className="max-w-2xl mx-auto py-12 text-center">
                  <EmptyIcon className={`w-8 h-8 mx-auto mb-4 ${isTeacher ? 'text-sky-500' : 'text-emerald-500'}`} />
                  <h1 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white mb-3 [text-wrap:balance]">
                    {heading}
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-8 max-w-lg mx-auto">
                    {description}
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {hasWorkspaces ? (
                      <button
                        type="button"
                        onClick={() => navigateToView('overview')}
                        className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg text-slate-950 transition-colors cursor-pointer ${
                          isTeacher
                            ? 'bg-sky-500 hover:bg-sky-400'
                            : 'bg-emerald-500 hover:bg-emerald-400'
                        }`}
                      >
                        <LayoutDashboard className="w-4 h-4" />
                        {isTeacher ? 'Open Dashboard' : 'Open My Progress'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (hasClasses && modeClasses.length === 1) {
                            setSelectedClassId(modeClasses[0].id);
                            setInitialClassDetailTab('teams');
                          }
                          navigateToView('classes');
                        }}
                        className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg text-slate-950 transition-colors cursor-pointer ${
                          isTeacher
                            ? 'bg-sky-500 hover:bg-sky-400'
                            : 'bg-emerald-500 hover:bg-emerald-400'
                        }`}
                      >
                        <GraduationCap className="w-4 h-4" />
                        {hasClasses
                          ? isTeacher
                            ? modeClasses.length === 1
                              ? `Open ${modeClasses[0].className}`
                              : 'Open My Classes'
                            : modeClasses.length === 1
                              ? `Open ${modeClasses[0].className}`
                              : 'Open Enrolled Classes'
                          : isTeacher
                            ? 'Open My Classes'
                            : 'Open Enrolled Classes'}
                      </button>
                    )}
                    {isTeacher && !hasWorkspaces && (
                      <button
                        type="button"
                        onClick={() => setWorkspaceModalOpen('create')}
                        className="px-5 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-[#2a2a2d] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1c1c1f]/60 transition-colors cursor-pointer"
                      >
                        Create Workspace
                      </button>
                    )}
                    {!isTeacher && !hasClasses && !hasWorkspaces && (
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
              );
            })()
          ) : activeView === 'proposals' ? (
            <ProposalsView
              workspaceId={activeWorkspace.id}
              workspaceDescription={activeWorkspace.description}
              maxMarks={activeWorkspace.maxMarks}
              gradedMembers={liveReport.members}
              currentUid={user.uid}
              isInstructor={effectiveIsInstructor}
              proposals={visibleProposals}
              elements={elements}
              selectedProposalId={selectedProposalId}
              onSelectProposal={setSelectedProposalId}
              onVote={handleVote}
              onGradeStudent={handleGradeSingleStudent}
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
              onSaveFinalMarks={handleSaveFinalMarks}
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
          initialTab={activeMode === 'instructor' ? 'create' : 'join'}
          allowJoin={activeMode === 'student'}
          allowCreate={activeMode === 'instructor'}
          activeMode={activeMode}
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

      {activeMode === 'instructor' && isInstructorAccount && (
        <EditProfileModal
          isOpen={showEditProfileModal}
          onClose={() => setShowEditProfileModal(false)}
        />
      )}

      <TeacherProfileModal
        isOpen={teacherProfileModal.open}
        onClose={() => setTeacherProfileModal((prev) => ({ ...prev, open: false }))}
        instructorName={teacherProfileModal.instructorName}
        teacherProfile={teacherProfileModal.profile}
        loading={teacherProfileModal.loading}
        classTitle={teacherProfileModal.classTitle}
        isOwner={Boolean(
          user &&
            activeMode === 'instructor' &&
            isInstructorAccount &&
            teacherProfileModal.instructorId === user.uid,
        )}
        onEditIfOwner={() => setShowEditProfileModal(true)}
      />

      {tgModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => setTgModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tg-connect-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Send className={`w-4 h-4 ${activeMode === 'instructor' ? 'text-sky-500' : 'text-emerald-500'}`} />
                <h2 id="tg-connect-title" className="text-base font-semibold text-slate-900 dark:text-white">
                  Telegram Deadline Alerts
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setTgModalOpen(false)}
                aria-label="Close Telegram modal"
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1c1c1f] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!profile?.telegramChatId ? (
              <>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Link your Telegram to receive free, instant deadline reminders, new task alerts, and grade notifications.
                </p>
                <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal list-inside rounded-xl border border-slate-100 dark:border-[#202023] bg-slate-50/70 dark:bg-[#0a0a0b] p-3.5">
                  <li>
                    Tap <strong>Open Telegram Bot</strong>
                    {tgBotUsername ? <> (<span className="font-mono">@{tgBotUsername}</span>)</> : null} and press <strong>Start</strong>.
                  </li>
                  <li>Come back and tap <strong>Verify Connection</strong>.</li>
                </ol>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {tgBotUsername ? (
                    <a
                      href={`https://t.me/${tgBotUsername}?start=${encodeURIComponent(user.uid)}`}
                      target="_blank"
                      rel="noreferrer"
                      className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-slate-950 transition-colors ${
                        activeMode === 'instructor'
                          ? 'bg-sky-500 hover:bg-sky-400'
                          : 'bg-emerald-500 hover:bg-emerald-400'
                      }`}
                    >
                      <Send className="w-3.5 h-3.5" />
                      Open Telegram Bot
                    </a>
                  ) : (
                    <p className="w-full text-xs text-amber-600 dark:text-amber-400">
                      Bot username isn&apos;t set on this server yet. Add <span className="font-mono">TELEGRAM_BOT_USERNAME</span> in Vercel env vars and redeploy.
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={tgBusy}
                    onClick={() => {
                      setTgError(null);
                      setTgFeedback(null);
                      setTgBusy(true);
                      void (async () => {
                        try {
                          const res = await fetch('/api/telegram/check-link', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ linkCode: user.uid }),
                          });
                          const data = (await res.json()) as {
                            ok?: boolean;
                            provider?: string;
                            linked?: boolean;
                            chatId?: string;
                            username?: string;
                            error?: string;
                          };
                          if (!res.ok || !data.ok) {
                            setTgError(data.error || 'Unable to verify Telegram connection.');
                            return;
                          }
                          if (!data.linked || !data.chatId) {
                            setTgError('No /start message found yet. Open the bot, tap Start, then try again.');
                            return;
                          }
                          await updateUserProfile({
                            telegramChatId: data.chatId,
                            telegramUsername: data.username || '',
                            telegramDeadlinesEnabled: true,
                          });
                          const msg = `Connected to Telegram${data.username ? ` (@${data.username})` : ''}!`;
                          setTgFeedback(msg);
                          showToast(msg);
                        } catch {
                          setTgError('Unable to reach the Telegram server endpoint.');
                        } finally {
                          setTgBusy(false);
                        }
                      })();
                    }}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] disabled:opacity-60 transition-colors cursor-pointer ${
                      activeMode === 'instructor' ? 'hover:border-sky-500/50' : 'hover:border-emerald-500/50'
                    }`}
                  >
                    {tgBusy ? 'Checking...' : 'Verify Connection'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs text-emerald-700 dark:text-emerald-300">
                  Connected{profile.telegramUsername ? <> as <strong>@{profile.telegramUsername}</strong></> : ''}.
                  Deadline reminders and class updates will be sent automatically.
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={tgBusy}
                    onClick={() => {
                      setTgError(null);
                      setTgFeedback(null);
                      setTgBusy(true);
                      void (async () => {
                        try {
                          await updateUserProfile({
                            telegramChatId: '',
                            telegramUsername: '',
                            telegramDeadlinesEnabled: false,
                          });
                          showToast('Telegram disconnected.');
                        } catch (err) {
                          setTgError(err instanceof Error ? err.message : 'Unable to disconnect.');
                        } finally {
                          setTgBusy(false);
                        }
                      })();
                    }}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] disabled:opacity-60 transition-colors cursor-pointer ${
                      activeMode === 'instructor' ? 'hover:border-sky-500/50' : 'hover:border-emerald-500/50'
                    }`}
                  >
                    Disconnect
                  </button>
                </div>
              </>
            )}

            {tgError && <p className="text-xs text-rose-600 dark:text-rose-400">{tgError}</p>}
            {tgFeedback && (
              <p className={`text-xs ${activeMode === 'instructor' ? 'text-sky-600 dark:text-sky-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {tgFeedback}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
