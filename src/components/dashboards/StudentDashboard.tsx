import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  Clock,
  FileText,
  Plus,
  ScrollText,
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

interface StudentDashboardProps {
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

export function StudentDashboard({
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
}: StudentDashboardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const myStanding = report.members.find((m) => m.uid === currentUid) || null;
  const peerPending = proposals.filter((p) => p.status === 'pending' && p.proposerId !== currentUid);
  const myProposals = proposals.filter((p) => p.proposerId === currentUid);
  const myCommitted = myProposals.filter((p) => p.status === 'committed').length;
  const myLogs = auditLogs.filter((l) => l.actorId === currentUid).slice(0, 6);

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
    uid: m.uid,
    name: m.uid === currentUid ? 'You' : m.displayName.split(' ')[0],
    share: m.contributionPercent,
  }));

  const axisColor = darkMode ? '#94A3B8' : '#475569';
  const gridColor = darkMode ? '#2a2a2d' : '#E2E8F0';
  const tooltipBg = darkMode ? '#141416' : '#FFFFFF';
  const tooltipBorder = darkMode ? '#3a3a3f' : '#CBD5E1';

  const belowBaseline = myStanding ? myStanding.standing === 'below_baseline' : false;
  const hasActivity = report.totalActivityEvents > 0;

  return (
    <div className="space-y-8">
      {/* Student Personal Progress Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-[#2a2a2d]">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Student Dashboard</span>
            <span aria-hidden="true">·</span>
            <span>{workspace.courseCode}</span>
            <span aria-hidden="true">·</span>
            <span>{getSubjectLabel(workspace.subjectDomain)}</span>
            <span aria-hidden="true">·</span>
            <span>{elements.length} deliverables</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            {workspace.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">
            Your personal tasks, peer reviews waiting for your vote, and live audited grade standing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-auto">
          <button
            type="button"
            onClick={() => onOpenNewProposal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Submit Proposal
          </button>
          <button
            type="button"
            onClick={() => onNavigate('assessment')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Calculator className="w-3.5 h-3.5 text-emerald-500" />
            My Grades
          </button>
        </div>
      </div>

      {/* Personal Student KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-[#2a2a2d] rounded-xl bg-white dark:bg-[#141416] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-[#2a2a2d]">
        <button
          type="button"
          onClick={() => onNavigate('assessment')}
          className="p-5 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Official Final Mark</p>
          <p className="font-mono text-3xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {myStanding?.instructorFinalMark !== undefined
              ? myStanding.instructorFinalMark.toFixed(1)
              : 'Pending'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {myStanding?.instructorFinalMark !== undefined
              ? `out of ${report.maxMarks} (teacher graded)`
              : hasActivity
                ? `Suggested share: ${myStanding ? myStanding.roundedMark.toFixed(1) : '0.0'} / ${report.maxMarks}`
                : 'No submissions yet'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('leaderboard')}
          className="p-5 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Your Share &amp; Rank</p>
          <p className="font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {hasActivity && myStanding ? `${myStanding.contributionPercent.toFixed(1)}%` : '0.0%'}
          </p>
          <p className={`text-xs mt-1.5 ${belowBaseline ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>
            {hasActivity && myStanding
              ? `Rank #${myStanding.rank} of ${report.members.length}`
              : 'No team activity yet'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('proposals')}
          className="p-5 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Reviews Waiting</p>
          <p className={`font-mono text-3xl font-semibold tabular-nums ${peerPending.length > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'}`}>
            {peerPending.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            peer proposals to vote
          </p>
        </button>

        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">My Approved Work</p>
          <p className="font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {myCommitted}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            of {myProposals.length} submitted
          </p>
        </div>
      </div>

      {/* Non-disturbing Personal Final Deadline Countdown */}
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

      {/* Personal Tasks & Peer Reviews Row */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6 flex flex-col">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1">
            Your Next Tasks
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Complete these actions to keep your contribution share verified.
          </p>
          <div className="divide-y divide-slate-100 dark:divide-[#202023]/80 flex-1">
            <button
              type="button"
              onClick={() => onNavigate('proposals')}
              className="w-full py-3 first:pt-1 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <FileText className={`w-4 h-4 shrink-0 ${peerPending.length > 0 ? 'text-amber-500' : 'text-emerald-500'}`} />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">Review Teammates&apos; Proposals</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {peerPending.length > 0 ? `${peerPending.length} awaiting peer votes` : 'All caught up'}
                  </p>
                </div>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onOpenNewProposal()}
              className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Plus className="w-4 h-4 text-emerald-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">Submit Deliverable Proposal</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {studentTasks.length > 0
                      ? `Choose from ${studentTasks.length} class task${studentTasks.length === 1 ? '' : 's'} & attach work`
                      : belowBaseline
                        ? `Boost share above equal ${report.equalBaselinePercent.toFixed(1)}%`
                        : 'Attach supporting documents or edits'}
                  </p>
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
                <Calculator className="w-4 h-4 text-emerald-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">Inspect Your Grade Formula</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {myStanding ? `${myStanding.approvalRate.toFixed(0)}% approval rate` : 'Read-only rubric breakdown'}
                  </p>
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
                <ScrollText className="w-4 h-4 text-emerald-500 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white">Verify Your Activity Proof</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {auditLogs.filter((l) => l.actorId === currentUid).length} personal records in ledger
                  </p>
                </div>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Peer Proposals Awaiting Your Vote
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Peer reviews count directly toward your contribution percentage.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('proposals')}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
            >
              All Proposals <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {peerPending.length === 0 ? (
            <div className="py-10 text-center">
              <CheckCircle2 className="w-6 h-6 text-emerald-500 mx-auto mb-2.5" />
              <p className="text-sm font-medium text-slate-900 dark:text-white">You&apos;re All Caught Up</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                No teammate proposals need your vote right now.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#202023]/80">
              {peerPending.slice(0, 5).map((p) => {
                const progress = Math.min(100, Math.round((p.approvalCount / p.requiredApprovals) * 100));
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectProposal(p.id)}
                    className="w-full text-left py-3.5 first:pt-1 last:pb-1 hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{p.title}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                        {p.taskTitle ? `${p.taskTitle} · ` : ''}{p.elementTitle} · by {p.proposerName}
                      </p>
                    </div>
                    <div className="shrink-0 sm:w-36">
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 mb-1.5">
                        <span>{p.approvalCount}/{p.requiredApprovals}</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Vote</span>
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
      </div>

      {/* Personal Benchmark & Activity History */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 min-w-0 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6 flex flex-col">
          <div className="mb-5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Your Share vs. Team Baseline
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Your bar is highlighted in emerald. Equal share is {report.equalBaselinePercent.toFixed(1)}%.
            </p>
          </div>
          <div className="h-[230px] w-full min-w-0 mt-auto">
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
                  formatter={(val: unknown) => [`${Number(val).toFixed(2)}%`, 'Contribution Share']}
                />
                <ReferenceLine y={report.equalBaselinePercent} stroke="#94A3B8" strokeDasharray="4 4" />
                <Bar dataKey="share" radius={[6, 6, 0, 0]} maxBarSize={52}>
                  {shareChartData.map((entry, idx) => (
                    <Cell
                      key={`cell-${idx}`}
                      fill={entry.uid === currentUid ? '#71d167' : darkMode ? '#3a3a3f' : '#CBD5E1'}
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
              My Logged Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              View Proof
            </button>
          </div>
          {myLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              Submit a proposal or vote to build your verified activity trail.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#202023]/80">
              {myLogs.map((log) => (
                <div key={log.id} className="py-2.5 first:pt-1 last:pb-1 flex items-start justify-between gap-3">
                  <p className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2">{log.summary}</p>
                  <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 shrink-0 tabular-nums">
                    +{log.weightPoints}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
