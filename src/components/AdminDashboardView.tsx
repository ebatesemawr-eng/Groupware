import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Download,
  FileText,
  GraduationCap,
  KeyRound,
  Layers,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  adminCreateTeacherInviteCode,
  adminDeleteClass,
  adminDeleteTeacherInviteCode,
  adminToggleTeacherInviteCode,
  adminUpdateUserRole,
  fetchAdminDashboardData,
  fetchAdminSystemStatus,
  formatFirestoreDate,
  generateTeacherInviteCode,
  type AdminSystemStatus,
  type TeacherInviteCode,
} from '../lib/adminService.ts';
import type { ClassRecord, GlobalRole, TeacherProfile, UserProfile, Workspace } from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

type AdminTab = 'overview' | 'users' | 'classes' | 'workspaces' | 'codes';

interface AdminDashboardViewProps {
  currentUserEmail: string;
  currentUid: string;
  onOpenInstructorWorkspace: () => void;
  onOpenStudentWorkspace: () => void;
  onToast: (message: string) => void;
}

export function AdminDashboardView({
  currentUserEmail,
  currentUid,
  onOpenInstructorWorkspace,
  onOpenStudentWorkspace,
  onToast,
}: AdminDashboardViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [classes, setClasses] = useState<ClassRecord[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [inviteCodes, setInviteCodes] = useState<TeacherInviteCode[]>([]);
  const [teacherProfiles, setTeacherProfiles] = useState<TeacherProfile[]>([]);
  const [dataErrors, setDataErrors] = useState<Record<string, string>>({});
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [systemStatus, setSystemStatus] = useState<AdminSystemStatus | null>(null);

  // Filters
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | GlobalRole>('all');
  const [classSearch, setClassSearch] = useState('');
  const [workspaceSearch, setWorkspaceSearch] = useState('');

  // Mutations state
  const [busyUserUid, setBusyUserUid] = useState<string | null>(null);
  const [confirmDeleteClassId, setConfirmDeleteClassId] = useState<string | null>(null);
  const [busyClassId, setBusyClassId] = useState<string | null>(null);
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // New invite code form
  const [newCode, setNewCode] = useState(() => generateTeacherInviteCode());
  const [newLabel, setNewLabel] = useState('');
  const [newMaxUses, setNewMaxUses] = useState('10');
  const [creatingCode, setCreatingCode] = useState(false);
  const [codeFormError, setCodeFormError] = useState<string | null>(null);

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const [snapshot, status] = await Promise.all([
        fetchAdminDashboardData(),
        fetchAdminSystemStatus(),
      ]);
      setUsers(snapshot.users);
      setClasses(snapshot.classes);
      setWorkspaces(snapshot.workspaces);
      setInviteCodes(snapshot.inviteCodes);
      setTeacherProfiles(snapshot.teacherProfiles);
      setDataErrors(snapshot.errors);
      setPermissionDenied(snapshot.permissionDenied);
      setSystemStatus(status);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

  const stats = useMemo(() => {
    const instructorCount = users.filter((u) => u.globalRole === 'instructor').length;
    const studentCount = users.filter((u) => u.globalRole === 'student').length;
    const telegramLinkedCount = users.filter((u) => Boolean(u.telegramChatId)).length;
    const totalProposals = workspaces.reduce((sum, w) => sum + (Number(w.proposalCount) || 0), 0);
    const totalCommits = workspaces.reduce((sum, w) => sum + (Number(w.committedCount) || 0), 0);
    const totalEnrollments = classes.reduce((sum, c) => sum + (Number(c.studentCount) || 0), 0);
    const totalTeams = classes.reduce((sum, c) => sum + (Number(c.teamCount) || 0), 0);
    const activeCodes = inviteCodes.filter((c) => c.isActive).length;
    const totalRedemptions = inviteCodes.reduce((sum, c) => sum + (Number(c.usedCount) || 0), 0);

    return {
      totalUsers: users.length,
      instructorCount,
      studentCount,
      telegramLinkedCount,
      totalClasses: classes.length,
      totalEnrollments,
      totalTeams,
      totalWorkspaces: workspaces.length,
      totalProposals,
      totalCommits,
      activeCodes,
      totalCodes: inviteCodes.length,
      totalRedemptions,
      teacherProfilesCount: teacherProfiles.length,
    };
  }, [users, classes, workspaces, inviteCodes, teacherProfiles]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userRoleFilter !== 'all' && u.globalRole !== userRoleFilter) return false;
      if (!q) return true;
      return (
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.uid || '').toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, userRoleFilter]);

  const filteredClasses = useMemo(() => {
    const q = classSearch.trim().toLowerCase();
    if (!q) return classes;
    return classes.filter(
      (c) =>
        (c.className || '').toLowerCase().includes(q) ||
        (c.classCode || '').toLowerCase().includes(q) ||
        (c.instructorName || '').toLowerCase().includes(q),
    );
  }, [classes, classSearch]);

  const filteredWorkspaces = useMemo(() => {
    const q = workspaceSearch.trim().toLowerCase();
    if (!q) return workspaces;
    return workspaces.filter(
      (w) =>
        (w.title || '').toLowerCase().includes(q) ||
        (w.courseCode || '').toLowerCase().includes(q) ||
        (w.instructorName || '').toLowerCase().includes(q),
    );
  }, [workspaces, workspaceSearch]);

  const handleToggleUserRole = async (target: UserProfile) => {
    const nextRole: GlobalRole = target.globalRole === 'instructor' ? 'student' : 'instructor';
    setBusyUserUid(target.uid);
    try {
      await adminUpdateUserRole(target.uid, nextRole);
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, globalRole: nextRole } : u)),
      );
      onToast(`${target.displayName || target.email} updated to ${nextRole}.`);
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to update user role.');
    } finally {
      setBusyUserUid(null);
    }
  };

  const handleDeleteClass = async (cls: ClassRecord) => {
    setBusyClassId(cls.id);
    try {
      await adminDeleteClass(cls.id);
      setClasses((prev) => prev.filter((c) => c.id !== cls.id));
      setConfirmDeleteClassId(null);
      onToast(`Class "${cls.className}" removed.`);
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to delete class.');
    } finally {
      setBusyClassId(null);
    }
  };

  const handleCreateInviteCode = async (e: FormEvent) => {
    e.preventDefault();
    setCodeFormError(null);
    setCreatingCode(true);
    try {
      const created = await adminCreateTeacherInviteCode({
        code: newCode,
        label: newLabel,
        maxUses: Number(newMaxUses),
        createdBy: currentUid,
      });
      setInviteCodes((prev) => [created, ...prev.filter((c) => c.code !== created.code)]);
      setNewCode(generateTeacherInviteCode());
      setNewLabel('');
      setNewMaxUses('10');
      onToast(`Teacher invite code ${created.code} created.`);
    } catch (error) {
      setCodeFormError(error instanceof Error ? error.message : 'Unable to create invite code.');
    } finally {
      setCreatingCode(false);
    }
  };

  const handleToggleCodeActive = async (item: TeacherInviteCode) => {
    setBusyCode(item.code);
    try {
      await adminToggleTeacherInviteCode(item.code, !item.isActive);
      setInviteCodes((prev) =>
        prev.map((c) => (c.code === item.code ? { ...c, isActive: !item.isActive } : c)),
      );
      onToast(`Code ${item.code} ${!item.isActive ? 'activated' : 'disabled'}.`);
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to update code status.');
    } finally {
      setBusyCode(null);
    }
  };

  const handleDeleteInviteCode = async (code: string) => {
    setBusyCode(code);
    try {
      await adminDeleteTeacherInviteCode(code);
      setInviteCodes((prev) => prev.filter((c) => c.code !== code));
      setConfirmDeleteCode(null);
      onToast(`Invite code ${code} deleted.`);
    } catch (error) {
      onToast(error instanceof Error ? error.message : 'Unable to delete invite code.');
    } finally {
      setBusyCode(null);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      onToast(`Copied ${code} to clipboard.`);
      setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 1800);
    } catch {
      onToast('Clipboard unavailable — select and copy manually.');
    }
  };

  const handleExportUsersCsv = () => {
    const escapeCsv = (val: unknown) => {
      let s = String(val ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['UID', 'Display Name', 'Email', 'Global Role', 'Telegram Linked', 'Joined'];
    const rows = users.map((u) => [
      u.uid,
      u.displayName,
      u.email,
      u.globalRole,
      u.telegramChatId ? 'Yes' : 'No',
      formatFirestoreDate(u.createdAt),
    ]);
    const csv = [header.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'groupware_users_directory.csv';
    a.click();
    URL.revokeObjectURL(url);
    onToast('Exported users directory CSV.');
  };

  const tabs: { id: AdminTab; label: string; icon: typeof ShieldCheck; count?: number }[] = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'users', label: 'Users', icon: Users, count: stats.totalUsers },
    { id: 'classes', label: 'Classes', icon: GraduationCap, count: stats.totalClasses },
    { id: 'workspaces', label: 'Workspaces', icon: Layers, count: stats.totalWorkspaces },
    { id: 'codes', label: 'Teacher Codes', icon: KeyRound, count: stats.activeCodes },
  ];

  return (
    <div className="space-y-6">
      {/* Executive Header */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-sky-500" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Admin Dashboard
                </h1>
                <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold uppercase tracking-wide bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                  Global Admin
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                Signed in as <span className="font-mono text-slate-700 dark:text-slate-200">{currentUserEmail}</span>
                {' · '}Platform governance, user roles, classes, and teacher invite codes.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAll(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#1c1c1f] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onOpenInstructorWorkspace}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
            >
              Teacher View
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenStudentWorkspace}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors cursor-pointer"
            >
              Student View
            </button>
          </div>
        </div>

        {/* Sub-navigation tabs */}
        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-[#222226] flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1e1e22]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
                {typeof tab.count === 'number' && (
                  <span
                    className={`ml-0.5 px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                      active
                        ? 'bg-slate-950/15 text-slate-950'
                        : 'bg-slate-200/70 dark:bg-[#2a2a2d] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Permission Warning Banner if Firestore Rules not yet deployed */}
      {permissionDenied && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-800 dark:text-amber-200 space-y-1">
            <p className="font-semibold">Firestore security rules need to be published for live admin reads.</p>
            <p className="text-amber-700/90 dark:text-amber-200/80">
              <span className="font-mono">firestore.rules</span> has been updated locally to authorize{' '}
              <span className="font-mono">{currentUserEmail}</span>. Publish it in Firebase Console → Firestore Database → Rules to unlock full platform management.
            </p>
          </div>
        </div>
      )}

      {/* KPI Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Total Users</span>
            <Users className="w-4 h-4 text-sky-500" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {loading ? '—' : stats.totalUsers}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 font-mono">
            {stats.instructorCount} instructors · {stats.studentCount} students
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Active Classes</span>
            <GraduationCap className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {loading ? '—' : stats.totalClasses}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 font-mono">
            {stats.totalEnrollments} enrollments · {stats.totalTeams} teams
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Team Workspaces</span>
            <Layers className="w-4 h-4 text-sky-500" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {loading ? '—' : stats.totalWorkspaces}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 font-mono">
            {stats.totalProposals} proposals · {stats.totalCommits} commits
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Teacher Invite Codes</span>
            <KeyRound className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-2">
            {loading ? '—' : stats.activeCodes}
            <span className="text-sm font-normal text-slate-400"> / {stats.totalCodes}</span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 font-mono">
            {stats.totalRedemptions} total redemptions
          </p>
        </div>
      </section>

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-4">
            {/* Recent Users */}
            <section className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Platform Directory Preview</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('users')}
                  className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Manage all ({stats.totalUsers})
                </button>
              </div>
              {loading ? (
                <div className="h-28 rounded-xl bg-slate-100 dark:bg-[#1c1c1f] animate-pulse" />
              ) : users.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {dataErrors.users || 'No user records found yet.'}
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-[#222226]">
                  {users.slice(0, 6).map((u) => (
                    <div key={u.uid} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={u.photoURL} name={u.displayName || u.email} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {u.displayName || 'Unnamed User'}
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                            {u.email}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase shrink-0 ${
                          u.globalRole === 'instructor'
                            ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {u.globalRole}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Recent Classes */}
            <section className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Classes Overview</h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('classes')}
                  className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  Inspect all ({stats.totalClasses})
                </button>
              </div>
              {loading ? (
                <div className="h-24 rounded-xl bg-slate-100 dark:bg-[#1c1c1f] animate-pulse" />
              ) : classes.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {dataErrors.classes || 'No classes created yet.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {classes.slice(0, 4).map((cls) => (
                    <div
                      key={cls.id}
                      className="rounded-xl border border-slate-200 dark:border-[#242428] bg-slate-50/70 dark:bg-[#18181b] p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-semibold text-sky-600 dark:text-sky-400">
                          {cls.classCode}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                          {cls.studentCount} students · {cls.teamCount} teams
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white mt-1 truncate">
                        {cls.className}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        Instructor: {cls.instructorName}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: System Health & Docs */}
          <div className="space-y-4">
            <section className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 space-y-3.5">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-500" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">System Status</h2>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-[#222226]">
                  <span className="text-slate-500 dark:text-slate-400">Backend API</span>
                  <span
                    className={`font-mono font-semibold ${
                      systemStatus?.apiOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                    }`}
                  >
                    {systemStatus ? (systemStatus.apiOk ? 'ONLINE' : 'OFFLINE') : 'CHECKING'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-[#222226]">
                  <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Send className="w-3 h-3" /> Telegram Bot
                  </span>
                  <span className="font-mono text-slate-700 dark:text-slate-200">
                    {systemStatus?.telegramConfigured
                      ? `LIVE${systemStatus.telegramBotUsername ? ` (@${systemStatus.telegramBotUsername})` : ''}`
                      : systemStatus?.telegramMode?.toUpperCase() || 'MOCK'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-[#222226]">
                  <span className="text-slate-500 dark:text-slate-400">Telegram Linked Users</span>
                  <span className="font-mono text-slate-900 dark:text-white tabular-nums">
                    {stats.telegramLinkedCount}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-slate-500 dark:text-slate-400">Public Teacher Profiles</span>
                  <span className="font-mono text-slate-900 dark:text-white tabular-nums">
                    {stats.teacherProfilesCount}
                  </span>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 space-y-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-sky-500" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Quick Actions &amp; Docs</h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('codes')}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Generate Teacher Invite Code
              </button>
              <button
                type="button"
                onClick={handleExportUsersCsv}
                disabled={users.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                Export Users CSV
              </button>
              <div className="pt-2 border-t border-slate-100 dark:border-[#222226] space-y-2">
                <a
                  href="/GROUPWARE_Project_Knowledge.pdf"
                  download="GROUPWARE_Project_Knowledge.pdf"
                  className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg bg-slate-50 dark:bg-[#1c1c1f] text-slate-700 dark:text-slate-200 hover:text-sky-500 transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-sky-500" />
                    Project Knowledge PDF
                  </span>
                  <Download className="w-3.5 h-3.5" />
                </a>
                <a
                  href="/GROUPWARE_Workflows_Presentation.pptx"
                  download="GROUPWARE_Workflows_Presentation.pptx"
                  className="w-full inline-flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg bg-slate-50 dark:bg-[#1c1c1f] text-slate-700 dark:text-slate-200 hover:text-emerald-500 transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <Presentation className="w-3.5 h-3.5 text-emerald-500" />
                    Workflows PowerPoint
                  </span>
                  <Download className="w-3.5 h-3.5" />
                </a>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* USERS TAB */}
      {activeTab === 'users' && (
        <section className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, email, or UID..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#1a1a1d] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {(['all', 'instructor', 'student'] as const).map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => setUserRoleFilter(role)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer transition-colors ${
                    userRoleFilter === role
                      ? 'bg-sky-500 text-slate-950'
                      : 'border border-slate-200 dark:border-[#2a2a2d] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1e1e22]'
                  }`}
                >
                  {role}
                </button>
              ))}
              <button
                type="button"
                onClick={handleExportUsersCsv}
                disabled={users.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            </div>
          </div>

          {filteredUsers.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              {dataErrors.users || 'No matching users found.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#26262a] text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4">User</th>
                    <th className="py-2.5 px-3">Email</th>
                    <th className="py-2.5 px-3">Role</th>
                    <th className="py-2.5 px-3">Telegram</th>
                    <th className="py-2.5 px-3">Joined</th>
                    <th className="py-2.5 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#202024] text-xs">
                  {filteredUsers.map((u) => {
                    const isSelf = u.uid === currentUid;
                    return (
                      <tr key={u.uid} className="hover:bg-slate-50/60 dark:hover:bg-[#19191d] transition-colors">
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2.5 min-w-[160px]">
                            <Avatar src={u.photoURL} name={u.displayName || u.email} size="sm" />
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 dark:text-white truncate">
                                {u.displayName || 'Unnamed User'}
                                {isSelf && (
                                  <span className="ml-1.5 text-[10px] font-mono text-emerald-500">(you)</span>
                                )}
                              </p>
                              <p className="text-[10px] font-mono text-slate-400 truncate max-w-[160px]">
                                {u.uid}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {u.email}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold ${
                              u.globalRole === 'instructor'
                                ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                                : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {u.globalRole}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {u.telegramChatId ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                              <UserCheck className="w-3 h-3" /> Linked
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatFirestoreDate(u.createdAt)}
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={busyUserUid === u.uid}
                            onClick={() => void handleToggleUserRole(u)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                              u.globalRole === 'instructor'
                                ? 'border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 hover:text-emerald-500'
                                : 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20'
                            }`}
                          >
                            {busyUserUid === u.uid
                              ? 'Saving...'
                              : u.globalRole === 'instructor'
                                ? 'Set Student'
                                : 'Make Instructor'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* CLASSES TAB */}
      {activeTab === 'classes' && (
        <section className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 space-y-4">
          <div className="relative max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={classSearch}
              onChange={(e) => setClassSearch(e.target.value)}
              placeholder="Search class name, code, or instructor..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#1a1a1d] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
            />
          </div>

          {filteredClasses.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              {dataErrors.classes || 'No classes found.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#26262a] text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4">Class</th>
                    <th className="py-2.5 px-3">Join Code</th>
                    <th className="py-2.5 px-3">Instructor</th>
                    <th className="py-2.5 px-3">Students</th>
                    <th className="py-2.5 px-3">Teams</th>
                    <th className="py-2.5 px-3">Created</th>
                    <th className="py-2.5 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#202024] text-xs">
                  {filteredClasses.map((cls) => (
                    <tr key={cls.id} className="hover:bg-slate-50/60 dark:hover:bg-[#19191d] transition-colors">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{cls.className}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                          {cls.description || 'No description'}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(cls.classCode)}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400 font-mono text-[11px] font-semibold cursor-pointer hover:bg-sky-500/20"
                        >
                          {cls.classCode}
                          {copiedCode === cls.classCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        </button>
                      </td>
                      <td className="py-3 px-3 text-slate-700 dark:text-slate-200">{cls.instructorName}</td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {cls.studentCount}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {cls.teamCount}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatFirestoreDate(cls.createdAt)}
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        {confirmDeleteClassId === cls.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyClassId === cls.id}
                              onClick={() => void handleDeleteClass(cls)}
                              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-500 text-white hover:bg-rose-400 cursor-pointer disabled:opacity-50"
                            >
                              {busyClassId === cls.id ? 'Removing...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteClassId(null)}
                              className="px-2 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-[#2a2a2d] text-slate-600 dark:text-slate-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteClassId(cls.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Delete
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* WORKSPACES TAB */}
      {activeTab === 'workspaces' && (
        <section className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 space-y-4">
          <div className="relative max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={workspaceSearch}
              onChange={(e) => setWorkspaceSearch(e.target.value)}
              placeholder="Search workspace title, code, or instructor..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#1a1a1d] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
            />
          </div>

          {filteredWorkspaces.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              {dataErrors.workspaces || 'No workspaces found.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#26262a] text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 pr-4">Workspace</th>
                    <th className="py-2.5 px-3">Course Code</th>
                    <th className="py-2.5 px-3">Members</th>
                    <th className="py-2.5 px-3">Proposals / Commits</th>
                    <th className="py-2.5 px-3">Grading Engine</th>
                    <th className="py-2.5 pl-3">Quorum / Curve</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#202024] text-xs">
                  {filteredWorkspaces.map((ws) => (
                    <tr key={ws.id} className="hover:bg-slate-50/60 dark:hover:bg-[#19191d] transition-colors">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{ws.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {ws.instructorName}
                        </p>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                        {ws.courseCode}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {ws.memberCount}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {ws.proposalCount} / <span className="text-emerald-600 dark:text-emerald-400">{ws.committedCount}</span>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {ws.weightProposals}/{ws.weightCommits}/{ws.weightReviews}/{ws.weightConsistency} · {ws.maxMarks}m
                      </td>
                      <td className="py-3 pl-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {ws.quorumMode} · {ws.equityCurve}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TEACHER INVITE CODES TAB */}
      {activeTab === 'codes' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form
            onSubmit={handleCreateInviteCode}
            className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 space-y-4 h-fit"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-sky-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">New Teacher Code</h2>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Invite Code
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                  placeholder="TCH-XXXXXX"
                  className="flex-1 px-3 py-2 text-xs font-mono uppercase rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#1a1a1d] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setNewCode(generateTeacherInviteCode())}
                  className="px-2.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] text-slate-600 dark:text-slate-300 hover:border-sky-500/50 cursor-pointer"
                  title="Generate random code"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Label
              </label>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g. Fall 2026 Faculty"
                maxLength={120}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#1a1a1d] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Max Uses <span className="text-slate-400">(0 = unlimited)</span>
              </label>
              <input
                type="number"
                min={0}
                max={1000}
                value={newMaxUses}
                onChange={(e) => setNewMaxUses(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#1a1a1d] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            {codeFormError && (
              <p className="text-xs text-rose-500">{codeFormError}</p>
            )}

            <button
              type="submit"
              disabled={creatingCode}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-3.5 h-3.5" />
              {creatingCode ? 'Creating...' : 'Create Invite Code'}
            </button>
          </form>

          <section className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Issued Teacher Codes ({inviteCodes.length})
            </h2>

            {inviteCodes.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
                {dataErrors.inviteCodes || 'No teacher invite codes issued yet.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {inviteCodes.map((item) => (
                  <div
                    key={item.code}
                    className="rounded-xl border border-slate-200 dark:border-[#26262a] bg-slate-50/70 dark:bg-[#18181b] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(item.code)}
                          className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-slate-900 dark:text-white hover:text-sky-500 cursor-pointer"
                        >
                          {item.code}
                          {copiedCode === item.code ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </button>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold ${
                            item.isActive
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : 'bg-slate-200 dark:bg-[#2a2a2d] text-slate-500'
                          }`}
                        >
                          {item.isActive ? 'Active' : 'Disabled'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        {item.label} · Used <span className="font-mono text-slate-700 dark:text-slate-200">{item.usedCount}</span>
                        {' / '}
                        <span className="font-mono">{item.maxUses === 0 ? '∞' : item.maxUses}</span>
                        {' · '}Created {formatFirestoreDate(item.createdAt)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyCode === item.code}
                        onClick={() => void handleToggleCodeActive(item)}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 cursor-pointer disabled:opacity-50"
                      >
                        {item.isActive ? 'Disable' : 'Activate'}
                      </button>

                      {confirmDeleteCode === item.code ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyCode === item.code}
                            onClick={() => void handleDeleteInviteCode(item.code)}
                            className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-rose-500 text-white hover:bg-rose-400 cursor-pointer disabled:opacity-50"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCode(null)}
                            className="px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-[#2a2a2d] text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCode(item.code)}
                          className="p-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                          title="Delete code"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
