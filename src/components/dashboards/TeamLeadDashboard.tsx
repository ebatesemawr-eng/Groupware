import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Plus,
  Users,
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
  ClassTask,
  ProjectElement,
  Proposal,
  Workspace,
} from '../../lib/types.ts';
import { Avatar } from '../Avatar.tsx';

interface TeamLeadDashboardProps {
  workspace: Workspace;
  classes?: ClassRecord[];
  studentTasks?: Array<ClassTask & { className?: string }>;
  report: AssessmentReport;
  proposals: Proposal[];
  elements: ProjectElement[];
  auditLogs: AuditLog[];
  darkMode: boolean;
  currentUid: string;
  onSelectProposal: (proposalId: string) => void;
  onNavigate: (view: 'overview' | 'classes' | 'proposals' | 'assessment' | 'leaderboard' | 'audit') => void;
  onOpenNewProposal: (
    element?: ProjectElement,
    mode?: 'create' | 'modify' | 'delete',
    defaultTaskId?: string,
  ) => void;
  onOpenClassTasks?: () => void;
}

export function TeamLeadDashboard({
  workspace,
  classes = [],
  studentTasks = [],
  report,
  proposals,
  elements,
  auditLogs,
  darkMode,
  currentUid,
  onSelectProposal,
  onNavigate,
  onOpenNewProposal,
  onOpenClassTasks,
}: TeamLeadDashboardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const myStanding = report.members.find((m) => m.uid === currentUid) || null;
  const pendingProposals = proposals.filter((p) => p.status === 'pending');
  const needsMyVote = pendingProposals.filter((p) => p.proposerId !== currentUid);
  const laggingMembers = report.members.filter(
    (m) => m.standing === 'below_baseline' || m.reviewsCast === 0,
  );
  const recentTeamLogs = auditLogs.slice(0, 6);

  const studentDeadlines = [
    ...studentTasks
      .filter((t) => Boolean(t.dueDate))
      .map((t) => {
        const countdown = formatDeadlineCountdown(t.dueDate, nowMs);
        return countdown
          ? {
              id: `task-${t.id}`,
              taskId: t.id,
              title: t.title,
              subtitle: t.className ? `${t.className} · Task` : 'Assigned Task',
              dateStr: t.dueDate,
              countdown,
            }
          : null;
      }),
  ]
    .filter((d): d is NonNullable<typeof d> => d !== null && !d.countdown.isExpired)
    .sort((a, b) => a.countdown.targetMs - b.countdown.targetMs)
    .slice(0, 4);

  const shareChartData = report.members.map((m) => ({
    name: m.uid === currentUid ? `${m.displayName.split(' ')[0]} (You)` : m.displayName.split(' ')[0],
    share: m.contributionPercent,
    standing: m.standing,
  }));

  const axisColor = darkMode ? '#94A3B8' : '#475569';
  const gridColor = darkMode ? '#2a2a2d' : '#E2E8F0';
  const tooltipBg = darkMode ? '#141416' : '#FFFFFF';
  const tooltipBorder = darkMode ? '#3a3a3f' : '#CBD5E1';

  return (
    <div className="space-y-8">
      {/* Team Lead Coordinator Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-[#2a2a2d]">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Team Lead Dashboard</span>
            <span aria-hidden="true">·</span>
            <span>{workspace.courseCode}</span>
            <span aria-hidden="true">·</span>
            <span>{getSubjectLabel(workspace.subjectDomain)}</span>
            <span aria-hidden="true">·</span>
            <span>{report.members.length} team members</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            {workspace.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
            Coordinate team Approve / Reject reviews so approved proposals publish to Master Deliverables for instructor review.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-auto">
          <button
            type="button"
            onClick={() => onOpenNewProposal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Proposal
          </button>
          <button
            type="button"
            onClick={() => onNavigate('proposals')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-emerald-500" />
            Review Queue ({needsMyVote.length})
          </button>
        </div>
      </div>

      {/* Team Lead Coordination KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-[#2a2a2d] rounded-xl bg-white dark:bg-[#141416] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-[#2a2a2d]">
        <button
          type="button"
          onClick={() => onNavigate('proposals')}
          className="p-5 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Awaiting Quorum</p>
          <p className="font-mono text-3xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
            {pendingProposals.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {needsMyVote.length} need your vote
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('leaderboard')}
          className="p-5 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Members Needing Check-In</p>
          <p className={`font-mono text-3xl font-semibold tabular-nums ${laggingMembers.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {laggingMembers.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            low share or 0 reviews
          </p>
        </button>

        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Team Deliverables</p>
          <p className="font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {elements.length}
          </p>
          <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1.5">
            {workspace.committedCount} approved revisions
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('assessment')}
          className="p-5 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Your Projected Mark</p>
          <p className="font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {myStanding ? myStanding.roundedMark.toFixed(1) : '0.0'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {myStanding ? `Rank #${myStanding.rank} · ${myStanding.contributionPercent.toFixed(1)}%` : `of ${report.maxMarks}`}
          </p>
        </button>
      </div>

      {/* Non-disturbing Student Final Deadline Countdown */}
      {studentDeadlines.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] px-5 py-4">
          <div className="flex items-center justify-between gap-4 mb-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-emerald-500 shrink-0" />
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Your Upcoming Final Deadlines
              </h2>
            </div>
            <button
              type="button"
              onClick={() => (onOpenClassTasks ? onOpenClassTasks() : onNavigate('classes'))}
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              View Class Tasks
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {studentDeadlines.map((item) => (
              <div
                key={item.id}
                className="text-left p-3 rounded-lg border border-slate-200/80 dark:border-[#26262a] bg-slate-50/60 dark:bg-[#19191d]/60 hover:border-emerald-500/40 transition-colors flex flex-col justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() => (onOpenClassTasks ? onOpenClassTasks() : onNavigate('classes'))}
                  className="text-left cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {item.subtitle}
                    </span>
                    <span
                      className={`font-mono text-[11px] font-medium px-2 py-0.5 rounded-full shrink-0 ${
                        item.countdown.isUrgent
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {item.countdown.shortLabel}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {item.title}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 mt-1">
                    Due {item.dateStr}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenNewProposal(undefined, 'create', item.taskId)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer self-start"
                >
                  <Plus className="w-3 h-3" />
                  Submit for task
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Team Coordination Focus Row */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Quorum Bottlenecks
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Follow up on open submissions so peer reviews complete and reach your instructor for approval.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('proposals')}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              Open Queue <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {pendingProposals.length === 0 ? (
            <div className="py-10 text-center">
              <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-slate-900 dark:text-white">No Blocked Proposals</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Your team has cleared every open review. Submit the next milestone proposal to keep momentum.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#202023]/80">
              {pendingProposals.map((p) => {
                const progress = Math.min(100, Math.round((p.approvalCount / p.requiredApprovals) * 100));
                const remaining = Math.max(0, p.requiredApprovals - p.approvalCount);
                const canVote = p.proposerId !== currentUid;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectProposal(p.id)}
                    className="w-full text-left py-3.5 first:pt-1 last:pb-1 hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {p.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                        {p.taskTitle ? `${p.taskTitle} · ` : ''}by {p.proposerName} · needs {remaining} more approval{remaining === 1 ? '' : 's'}
                        {canVote ? ' · Review now' : ' · Your proposal'}
                      </p>
                    </div>
                    <div className="shrink-0 sm:w-36">
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 mb-1.5">
                        <span>{p.approvalCount}/{p.requiredApprovals}</span>
                        <span>{progress}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#1c1c1f] overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${progress}%` }} />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Teammate Balance
            </h2>
            <Users className="w-4 h-4 text-emerald-500 shrink-0" />
          </div>
          <div className="divide-y divide-slate-100 dark:divide-[#202023]/80">
            {report.members.map((m) => (
              <div key={m.uid} className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                      {m.displayName}
                      {m.uid === currentUid && (
                        <span className="ml-1.5 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">(You)</span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      {(m.standing === 'below_baseline' || m.reviewsCast === 0) && (
                        <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
                      )}
                      <span>{m.proposalsCommitted} approved · {m.reviewsCast} reviews</span>
                    </p>
                  </div>
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                  {m.contributionPercent.toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Share Balance & Activity Feed */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 min-w-0 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Team Workload Distribution
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Equal baseline is {report.equalBaselinePercent.toFixed(1)}% per teammate.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('leaderboard')}
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Standings
            </button>
          </div>
          <div className="h-[240px] w-full min-w-0 mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={shareChartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="name" tick={{ fill: axisColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: axisColor, fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: tooltipBg,
                    borderColor: tooltipBorder,
                    borderRadius: 8,
                    fontSize: 12,
                    color: darkMode ? '#F1F5F9' : '#0F172A',
                  }}
                  formatter={(val: unknown) => [`${Number(val).toFixed(2)}%`, 'Share']}
                />
                <ReferenceLine y={report.equalBaselinePercent} stroke="#94A3B8" strokeDasharray="4 4" />
                <Bar dataKey="share" radius={[6, 6, 0, 0]} maxBarSize={52}>
                  {shareChartData.map((entry, idx) => (
                    <Cell
                      key={`cell-${idx}`}
                      fill={
                        entry.standing === 'below_baseline'
                          ? '#f5b366'
                          : entry.standing === 'leading'
                            ? '#71d167'
                            : '#6ec9d4'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Recent Team Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Activity Proof
            </button>
          </div>
          {recentTeamLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No activity logged yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#202023]/80">
              {recentTeamLogs.map((log) => (
                <div key={log.id} className="py-2.5 first:pt-1 last:pb-1">
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    {log.actorName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                    {log.summary}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
