import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  GraduationCap,
  ScrollText,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getSubjectLabel } from '../../lib/categories.ts';
import { formatDeadlineCountdown } from '../../lib/notificationService.ts';
import type {
  AssessmentReport,
  AuditLog,
  ClassRecord,
  ProjectElement,
  Proposal,
  Workspace,
  WorkspaceJoinRequest,
} from '../../lib/types.ts';
import { Avatar } from '../Avatar.tsx';

interface InstructorDashboardProps {
  workspace: Workspace;
  classes: ClassRecord[];
  report: AssessmentReport;
  proposals: Proposal[];
  elements: ProjectElement[];
  auditLogs: AuditLog[];
  darkMode: boolean;
  currentUid: string;
  pendingWorkspaceRequests?: WorkspaceJoinRequest[];
  onApproveWorkspaceRequest?: (req: WorkspaceJoinRequest) => Promise<void>;
  onApproveAllWorkspaceRequests?: () => Promise<void>;
  onRejectWorkspaceRequest?: (req: WorkspaceJoinRequest) => Promise<void>;
  onSelectProposal: (proposalId: string) => void;
  onNavigate: (view: 'overview' | 'classes' | 'proposals' | 'assessment' | 'leaderboard' | 'audit') => void;
}

export function InstructorDashboard({
  workspace,
  classes,
  report,
  proposals,
  elements,
  auditLogs,
  darkMode,
  currentUid,
  pendingWorkspaceRequests,
  onApproveWorkspaceRequest,
  onApproveAllWorkspaceRequests,
  onRejectWorkspaceRequest,
  onSelectProposal,
  onNavigate,
}: InstructorDashboardProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const pendingProposals = proposals.filter((p) => p.status === 'pending');
  const taughtClasses = classes.filter((c) => c.instructorId === currentUid);
  const totalEnrolledStudents = taughtClasses.reduce((sum, c) => sum + (c.studentCount || 0), 0);
  const atRiskMembers = report.members.filter(
    (m) => m.standing === 'below_baseline' || (m.proposalsCreated === 0 && m.reviewsCast === 0),
  );

  const shareChartData = report.members.map((m) => ({
    name: m.displayName.split(' ')[0],
    share: m.contributionPercent,
    standing: m.standing,
  }));

  const activityChartData = report.members.map((m) => ({
    name: m.displayName.split(' ')[0],
    Submissions: m.proposalsCreated,
    Approved: m.proposalsCommitted,
    Reviews: m.reviewsCast,
  }));

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(workspace.inviteCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const axisColor = darkMode ? '#94A3B8' : '#475569';
  const gridColor = darkMode ? '#2a2a2d' : '#E2E8F0';
  const tooltipBg = darkMode ? '#141416' : '#FFFFFF';
  const tooltipBorder = darkMode ? '#3a3a3f' : '#CBD5E1';

  return (
    <div className="space-y-8">
      {/* Teacher Oversight Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-[#2a2a2d]">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-sky-600 dark:text-sky-400 font-semibold">Instructor Dashboard</span>
            <span aria-hidden="true">·</span>
            <span>{workspace.courseCode}</span>
            <span aria-hidden="true">·</span>
            <span>{getSubjectLabel(workspace.subjectDomain)}</span>
            <span aria-hidden="true">·</span>
            <span>{workspace.maxMarks} max marks</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{workspace.quorumMode.replace('_', ' ')} quorum</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            {workspace.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
            Governance, grading fairness, and free-rider monitoring across your class and team workspaces.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-auto">
          <button
            type="button"
            onClick={() => onNavigate('assessment')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Calculator className="w-3.5 h-3.5 text-sky-500" />
            Grading Engine
          </button>
          <button
            type="button"
            onClick={handleCopyInvite}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-300 hover:border-sky-500/50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>{copiedCode ? 'Copied' : workspace.inviteCode}</span>
            {copiedCode ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
          </button>
        </div>
      </div>

      {/* Instructor Task KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-[#2a2a2d] rounded-xl bg-white dark:bg-[#141416] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-[#2a2a2d]">
        <button
          type="button"
          onClick={() => onNavigate('proposals')}
          className="p-5 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Review Queue</p>
          <p className="font-mono text-3xl font-semibold tabular-nums text-sky-600 dark:text-sky-400">
            {pendingProposals.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            pending · {workspace.proposalCount} total
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('leaderboard')}
          className="p-5 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Participation Flags</p>
          <p className={`font-mono text-3xl font-semibold tabular-nums ${atRiskMembers.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {atRiskMembers.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            below baseline or inactive
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('assessment')}
          className="p-5 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Reconciled Mark Pool</p>
          <p className="font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {report.distributedTotal.toFixed(1)}
          </p>
          <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1.5">
            of {report.maxMarks} max · Gini {report.giniCoefficient.toFixed(2)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('classes')}
          className="p-5 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Classes You Teach</p>
          <p className="font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {taughtClasses.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {totalEnrolledStudents} enrolled students
          </p>
        </button>
      </div>

      {/* Pending Workspace Join Requests Approval Desk */}
      {pendingWorkspaceRequests && pendingWorkspaceRequests.length > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-50/50 dark:bg-amber-950/20 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Students Waiting for Workspace Approval ({pendingWorkspaceRequests.length})
                </h2>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Students submitted this workspace&apos;s invite code and require your approval before gaining access.
              </p>
            </div>
            {onApproveAllWorkspaceRequests && pendingWorkspaceRequests.length > 1 && (
              <button
                type="button"
                onClick={() => void onApproveAllWorkspaceRequests()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer self-start sm:self-auto"
              >
                <Check className="w-3.5 h-3.5" />
                Approve All ({pendingWorkspaceRequests.length})
              </button>
            )}
          </div>
          <div className="divide-y divide-amber-200/50 dark:divide-amber-500/20 rounded-lg border border-amber-200/60 dark:border-amber-500/30 bg-white/80 dark:bg-[#141416]/80">
            {pendingWorkspaceRequests.map((req) => (
              <div key={req.userId} className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={req.displayName} src={req.avatarUrl || undefined} size="sm" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {req.displayName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {req.email || 'Student'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {onApproveWorkspaceRequest && (
                    <button
                      type="button"
                      onClick={() => void onApproveWorkspaceRequest(req)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      Approve
                    </button>
                  )}
                  {onRejectWorkspaceRequest && (
                    <button
                      type="button"
                      onClick={() => void onRejectWorkspaceRequest(req)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      Decline
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Per-Class Independent Deadline Countdowns */}
      {taughtClasses.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5">
          <div className="flex items-center justify-between gap-4 mb-3.5">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-500 shrink-0" />
              <div>
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Class Deadlines Overview
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Each class maintains its own independent final deadline countdown.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('classes')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Manage Classes <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {taughtClasses.map((cls) => {
              const countdown = cls.formationDeadline
                ? formatDeadlineCountdown(cls.formationDeadline, nowMs)
                : null;
              return (
                <button
                  key={cls.id}
                  type="button"
                  onClick={() => onNavigate('classes')}
                  className="text-left p-3.5 rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50/70 dark:bg-[#1a1a1e]/60 hover:border-sky-500/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-mono text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                      {cls.classCode}
                    </span>
                    <span
                      className={`text-[11px] font-mono font-medium px-2 py-0.5 rounded-full ${
                        !countdown
                          ? 'bg-slate-200/70 dark:bg-[#232327] text-slate-500 dark:text-slate-400'
                          : countdown.isExpired
                            ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                            : countdown.isUrgent
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-sky-500/10 text-sky-700 dark:text-sky-300'
                      }`}
                    >
                      {countdown ? countdown.shortLabel : 'No deadline'}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {cls.className}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {cls.formationDeadline
                      ? `Final date: ${cls.formationDeadline}`
                      : `${cls.studentCount} students · Set date in class settings`}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Instructor Task Focus Row: Risk Watchlist & Governance Checklist */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Free-Rider &amp; Equity Watchlist
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Students falling under {(report.equalBaselinePercent * 0.55).toFixed(1)}% equal baseline share or showing zero peer reviews.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('leaderboard')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Manage Roles <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {atRiskMembers.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <CheckCircle2 className="w-7 h-7 text-emerald-500 mb-2.5" />
              <p className="text-sm font-medium text-slate-900 dark:text-white">Balanced Team Contributions</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                Every member is participating above the warning threshold. Continue monitoring as new proposals are submitted.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#202023]/80">
              {atRiskMembers.map((m) => (
                <div key={m.uid} className="py-3.5 first:pt-1 last:pb-1 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {m.displayName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                        <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
                        <span className="capitalize">{m.teamRole}</span>
                        <span aria-hidden="true">·</span>
                        <span>{m.proposalsCreated} proposed · {m.reviewsCast} reviews</span>
                      </p>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <p className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                      {m.contributionPercent.toFixed(1)}%
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {m.instructorFinalMark !== undefined
                        ? `Final: ${m.instructorFinalMark.toFixed(1)} / ${report.maxMarks}`
                        : `Suggested: ${m.roundedMark.toFixed(1)} / ${report.maxMarks}`}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6 flex flex-col">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1">
            Instructor Task Checklist
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Quick jump links for your course governance duties.
          </p>

          <div className="divide-y divide-slate-100 dark:divide-[#202023]/80 flex-1">
            <button
              type="button"
              onClick={() => onNavigate('proposals')}
              className="w-full py-3 first:pt-1 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <FileText className="w-4 h-4 text-sky-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">Inspect Pending Proposals</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{pendingProposals.length} awaiting your approval</p>
                </div>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('assessment')}
              className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Calculator className="w-4 h-4 text-sky-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">Assign Final Marks &amp; Rubric</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Teacher-only final grades &amp; evaluation</p>
                </div>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('classes')}
              className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <GraduationCap className="w-4 h-4 text-sky-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">Manage Classes &amp; Team Locks</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{taughtClasses.length} classes · {elements.length} master deliverables</p>
                </div>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="w-full py-3 last:pb-1 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <ScrollText className="w-4 h-4 text-sky-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">Verify &amp; Export Audit Ledger</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{auditLogs.length} SHA-256 chained records</p>
                </div>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          </div>
        </div>
      </div>

      {/* Analytics Visualization Row */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 min-w-0 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Contribution Share vs. Equal Baseline
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {workspace.weightProposals}% submissions · {workspace.weightCommits}% approved · {workspace.weightReviews}% reviews · {workspace.weightConsistency}% quality
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('assessment')}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Adjust Rubric
            </button>
          </div>

          <div className="h-[250px] w-full min-w-0 mt-auto">
            {shareChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={shareChartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                  <Tooltip
                    cursor={{ fill: darkMode ? 'rgba(56,189,248,0.06)' : 'rgba(14,165,233,0.06)' }}
                    contentStyle={{
                      backgroundColor: tooltipBg,
                      borderColor: tooltipBorder,
                      borderRadius: 8,
                      fontSize: 12,
                      color: darkMode ? '#F1F5F9' : '#0F172A',
                    }}
                    formatter={(val: unknown) => [`${Number(val).toFixed(2)}%`, 'Contribution Share']}
                  />
                  <ReferenceLine
                    y={report.equalBaselinePercent}
                    stroke="#94A3B8"
                    strokeDasharray="4 4"
                    label={{
                      value: `Equal ${report.equalBaselinePercent.toFixed(1)}%`,
                      position: 'insideTopRight',
                      fill: axisColor,
                      fontSize: 11,
                    }}
                  />
                  <Bar dataKey="share" radius={[6, 6, 0, 0]} maxBarSize={56}>
                    {shareChartData.map((entry, idx) => (
                      <Cell
                        key={`cell-${idx}`}
                        fill={
                          entry.standing === 'leading'
                            ? '#71d167'
                            : entry.standing === 'below_baseline'
                              ? '#f5b366'
                              : '#6ec9d4'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-500 text-center px-4">
                No students enrolled yet. Teachers do not compete or appear in contribution charts.
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 min-w-0 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6 flex flex-col">
          <div className="mb-5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Participation Breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Logged submissions, approved deliverables, and peer reviews by member
            </p>
          </div>
          <div className="h-[250px] w-full min-w-0 mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activityChartData} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="name" tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    borderColor: tooltipBorder,
                    borderRadius: 8,
                    fontSize: 12,
                    color: darkMode ? '#F1F5F9' : '#0F172A',
                  }}
                />
                <Bar dataKey="Submissions" stackId="a" fill="#6ec9d4" maxBarSize={42} />
                <Bar dataKey="Approved" stackId="a" fill="#71d167" maxBarSize={42} />
                <Bar dataKey="Reviews" stackId="a" fill="#64748B" radius={[4, 4, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Queue & Rankings Snapshot */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Incoming Review Queue
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('proposals')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              View All <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {pendingProposals.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              All proposals have been evaluated and resolved.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#202023]/80">
              {pendingProposals.slice(0, 4).map((p) => {
                const progress = Math.min(100, Math.round((p.approvalCount / p.requiredApprovals) * 100));
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectProposal(p.id)}
                    className="w-full text-left py-3.5 first:pt-1 last:pb-1 hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {p.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {p.elementTitle} · by {p.proposerName} · Weight {p.complexityWeight}
                      </p>
                    </div>
                    <div className="shrink-0 sm:w-36">
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 mb-1.5">
                        <span>{p.approvalCount}/{p.requiredApprovals}</span>
                        <span>{progress}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#1c1c1f] overflow-hidden">
                        <div className="h-full bg-sky-500 rounded-full" style={{ width: `${progress}%` }} />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Class Rankings Snapshot
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('leaderboard')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              Full Table <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-[#202023]/80">
            {report.members.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No student rankings yet. Teachers supervise without competing.
              </p>
            ) : (
              report.members.slice(0, 5).map((m) => (
                <div key={m.uid} className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs text-slate-400 w-5 tabular-nums">#{m.rank}</span>
                    <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {m.displayName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        {m.standing === 'below_baseline' && <ShieldAlert className="w-3 h-3 text-amber-500 shrink-0" />}
                        <span className="capitalize">{m.teamRole === 'lead' ? 'Team Lead' : 'Contributor'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{m.contributionPercent.toFixed(1)}%</span>
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white shrink-0">
                    {m.roundedMark.toFixed(1)}<span className="text-xs text-slate-400 font-normal"> / {report.maxMarks}</span>
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
