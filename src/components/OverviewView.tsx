import { ArrowRight, CheckCircle2, Copy, GitPullRequest, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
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
import type {
  AssessmentReport,
  AuditLog,
  ProjectElement,
  Proposal,
  Workspace,
} from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

interface OverviewViewProps {
  workspace: Workspace;
  report: AssessmentReport;
  proposals: Proposal[];
  elements: ProjectElement[];
  auditLogs: AuditLog[];
  darkMode: boolean;
  onSelectProposal: (proposalId: string) => void;
  onNavigate: (view: 'overview' | 'proposals' | 'assessment' | 'leaderboard' | 'audit') => void;
  onOpenNewProposal: (element?: ProjectElement) => void;
}

export function OverviewView({
  workspace,
  report,
  proposals,
  elements,
  auditLogs,
  darkMode,
  onSelectProposal,
  onNavigate,
  onOpenNewProposal,
}: OverviewViewProps) {
  const [copiedCode, setCopiedCode] = useState(false);

  const pendingProposals = proposals.filter((p) => p.status === 'pending');
  const shareChartData = report.members.map((m) => ({
    name: m.displayName.split(' ')[0],
    fullName: m.displayName,
    share: m.contributionPercent,
    mark: m.roundedMark,
    standing: m.standing,
  }));

  const activityChartData = report.members.map((m) => ({
    name: m.displayName.split(' ')[0],
    Proposals: m.proposalsCreated,
    Committed: m.proposalsCommitted,
    Reviews: m.reviewsCast,
  }));

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(workspace.inviteCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  };

  const axisColor = darkMode ? '#94A3B8' : '#475569';
  const gridColor = darkMode ? '#1E293B' : '#E2E8F0';
  const tooltipBg = darkMode ? '#0E1522' : '#FFFFFF';
  const tooltipBorder = darkMode ? '#334155' : '#CBD5E1';

  return (
    <div className="space-y-8">
      {/* Compact Workspace Hero Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200 dark:border-[#1E293B]">
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 mb-2">
            <span>{workspace.courseCode}</span>
            <span aria-hidden="true">·</span>
            <span>{workspace.maxMarks} max marks</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{workspace.quorumMode.replace('_', ' ')} quorum</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            {workspace.title}
          </h1>
          {workspace.description && (
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
              {workspace.description}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleCopyInvite}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] text-slate-700 dark:text-slate-300 hover:border-sky-500/50 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start md:self-auto"
        >
          <span>{copiedCode ? 'Copied Code' : `Invite: ${workspace.inviteCode}`}</span>
          {copiedCode ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
        </button>
      </div>

      {/* 4-Column Full-Width KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-[#1E293B] rounded-xl bg-white dark:bg-[#0E1522] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-[#1E293B]">
        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Pending Proposals</p>
          <p className="font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {pendingProposals.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            {workspace.proposalCount} total submitted
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Committed Deliverables</p>
          <p className="font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {elements.length}
          </p>
          <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1.5">
            {workspace.committedCount} majority-approved edits
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Equity Index (Gini)</p>
          <p className="font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {report.giniCoefficient.toFixed(2)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            0.00 balanced · 1.00 concentrated
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">Below Baseline Risk</p>
          <p className="font-mono text-3xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {report.freeRiderCount}
          </p>
          <p className={`text-xs mt-1.5 ${report.freeRiderCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {report.freeRiderCount > 0
              ? `Under ${(report.equalBaselinePercent * 0.55).toFixed(1)}% equal share`
              : 'All members above threshold'}
          </p>
        </div>
      </div>

      {/* Analytics Visualization Row */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 min-w-0 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Contribution Share vs. Equal Baseline
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Automated weighting ({workspace.weightProposals}% proposals · {workspace.weightCommits}% commits · {workspace.weightReviews}% reviews · {workspace.weightConsistency}% quality)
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

          <div className="h-[260px] w-full min-w-0 mt-auto">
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
                            ? '#10B981'
                            : entry.standing === 'below_baseline'
                              ? '#F59E0B'
                              : '#38BDF8'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                Add team members to view contribution share.
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
              Leading
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-400" />
              On Track
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
              Below Baseline
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 min-w-0 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-6 flex flex-col">
          <div className="mb-5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Participation Breakdown
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Raw logged events across creation, approved commits, and peer reviews
            </p>
          </div>
          <div className="h-[260px] w-full min-w-0 mt-auto">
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
                <Bar dataKey="Proposals" stackId="a" fill="#38BDF8" maxBarSize={42} />
                <Bar dataKey="Committed" stackId="a" fill="#10B981" maxBarSize={42} />
                <Bar dataKey="Reviews" stackId="a" fill="#64748B" radius={[4, 4, 0, 0]} maxBarSize={42} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-400" />
              Proposals
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
              Committed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-slate-500" />
              Reviews
            </span>
          </div>
        </div>
      </div>

      {/* Action Queue & Standings Snapshot */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Pending Approval Queue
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
            <div className="py-10 text-center">
              <GitPullRequest className="w-6 h-6 text-slate-400 mx-auto mb-2.5" />
              <p className="text-sm text-slate-600 dark:text-slate-400 mb-3">
                All proposals have reached quorum. No pending reviews right now.
              </p>
              <button
                type="button"
                onClick={() => onOpenNewProposal()}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
              >
                Submit Proposal
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {pendingProposals.slice(0, 4).map((p) => {
                const progress = Math.min(100, Math.round((p.approvalCount / p.requiredApprovals) * 100));
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectProposal(p.id)}
                    className="w-full text-left py-4 first:pt-1 last:pb-1 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {p.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1">
                        <span>{p.elementTitle}</span>
                        <span aria-hidden="true">·</span>
                        <span>by {p.proposerName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">Weight {p.complexityWeight}</span>
                      </div>
                    </div>
                    <div className="shrink-0 sm:w-36">
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 mb-1.5">
                        <span>{p.approvalCount}/{p.requiredApprovals} approvals</span>
                        <span>{progress}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-sky-500 rounded-full transition-transform origin-left"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Live Standings Snapshot
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('leaderboard')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              Leaderboard <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {report.members.slice(0, 5).map((m) => (
              <div key={m.uid} className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-xs text-slate-400 w-5 tabular-nums">
                    #{m.rank}
                  </span>
                  <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {m.displayName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      {m.standing === 'below_baseline' && (
                        <ShieldAlert className="w-3 h-3 text-amber-500 shrink-0" />
                      )}
                      <span>
                        {m.standing === 'below_baseline'
                          ? 'Below Baseline'
                          : m.standing === 'leading'
                            ? 'Leading'
                            : 'On Track'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{m.contributionPercent.toFixed(1)}%</span>
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                    {m.roundedMark.toFixed(1)}
                  </p>
                  <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                    / {report.maxMarks}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{auditLogs.length} audit events logged</span>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
            >
              Verify Ledger
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
