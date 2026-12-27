import {
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import type { AssessmentReport, TeamRole } from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

interface LeaderboardViewProps {
  report: AssessmentReport;
  currentUid: string;
  isInstructor: boolean;
  darkMode: boolean;
  onChangeRole: (memberUid: string, role: TeamRole) => Promise<void>;
}

const RADAR_COLORS = ['#71d167', '#6ec9d4', '#f5b366'];

export function LeaderboardView({
  report,
  currentUid,
  isInstructor,
  darkMode,
  onChangeRole,
}: LeaderboardViewProps) {
  const topThree = report.members.slice(0, 3);
  const maxShare = Math.max(1, ...report.members.map((m) => m.contributionPercent));

  const radarData = [
    {
      metric: 'Proposals',
      ...Object.fromEntries(topThree.map((m) => [m.uid, m.proposalScore])),
    },
    {
      metric: 'Commits',
      ...Object.fromEntries(topThree.map((m) => [m.uid, m.commitScore])),
    },
    {
      metric: 'Reviews',
      ...Object.fromEntries(topThree.map((m) => [m.uid, m.reviewScore])),
    },
    {
      metric: 'Consistency',
      ...Object.fromEntries(topThree.map((m) => [m.uid, m.consistencyScore])),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          {isInstructor ? 'Class Rankings' : 'Team Standings'}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          {isInstructor
            ? 'Teacher Role (non-competing): monitor student team balance, fairness indices, and assign team leads.'
            : 'Student Role (read-only): track live group rankings and your personal standing.'}
        </p>
      </div>

      {/* Live Fairness & Pool Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-[#2a2a2d] rounded-xl bg-white dark:bg-[#141416] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-[#2a2a2d]">
        <div className="p-4">
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Equal Baseline</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
            {report.equalBaselinePercent.toFixed(1)}%
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Gini Equity Index</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
            {report.giniCoefficient.toFixed(2)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Reconciled Pool</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {report.distributedTotal.toFixed(1)} / {report.maxMarks}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Below Baseline</p>
          <p className={`font-mono text-xl font-semibold tabular-nums mt-1 ${report.freeRiderCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'}`}>
            {report.freeRiderCount}
          </p>
        </div>
      </div>

      {/* Top 3 Contributors Strip */}
      {topThree.length > 0 && (
        <div className="grid md:grid-cols-3 gap-4">
          {topThree.map((m) => (
            <div
              key={m.uid}
              className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5"
            >
              <div className="flex items-center justify-between mb-4">
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Rank #{m.rank}
                </span>
                <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {m.contributionPercent.toFixed(1)}% share
                </span>
              </div>
              <div className="flex items-center gap-3.5 mb-4">
                <Avatar name={m.displayName} src={m.avatarUrl} size="lg" />
                <div className="min-w-0">
                  <p className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
                    {m.displayName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                    {m.teamRole}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-[#202023]/80 text-center font-mono tabular-nums">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {m.proposalsCreated}
                  </p>
                  <p className="text-[11px] font-sans text-slate-500">Proposed</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {m.proposalsCommitted}
                  </p>
                  <p className="text-[11px] font-sans text-slate-500">Committed</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {m.reviewsCast}
                  </p>
                  <p className="text-[11px] font-sans text-slate-500">Reviews</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        {/* Ranked Standings Table */}
        <div className="lg:col-span-8 min-w-0 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] overflow-hidden">
          <div className="p-5 border-b border-slate-100 dark:border-[#202023]/80">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Complete Team Standings
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-[#202023]/80 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-5 pr-2 font-medium">#</th>
                  <th className="py-3 px-3 font-medium">Member</th>
                  <th className="py-3 px-3 font-medium">Role</th>
                  <th className="py-3 px-3 font-medium">Contribution</th>
                  <th className="py-3 pl-3 pr-5 font-medium text-right">Projected Mark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#202023]/70">
                {report.members.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 px-5 text-center text-xs text-slate-500 dark:text-slate-400">
                      No students enrolled in this workspace yet. Teachers supervise and grade without competing in rankings.
                    </td>
                  </tr>
                )}
                {report.members.map((m) => {
                  const isMe = m.uid === currentUid;
                  return (
                  <tr
                    key={m.uid}
                    className={`transition-colors ${
                      isMe
                        ? 'bg-emerald-500/8 hover:bg-emerald-500/12'
                        : 'hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30'
                    }`}
                  >
                    <td className="py-3.5 pl-5 pr-2 font-mono text-xs tabular-nums text-slate-400">
                      {m.rank}
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="flex items-center gap-2.5 min-w-[140px]">
                        <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                        <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                          {m.displayName}
                          {isMe && (
                            <span className="ml-1.5 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                              (You)
                            </span>
                          )}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 px-3">
                      {isInstructor && m.teamRole !== 'instructor' ? (
                        <select
                          value={m.teamRole}
                          onChange={(e) => void onChangeRole(m.uid, e.target.value as TeamRole)}
                          className="text-xs rounded-md border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-700 dark:text-slate-300 px-2 py-1 focus:outline-none focus:border-sky-500"
                        >
                          <option value="lead">Team Lead</option>
                          <option value="member">Contributor</option>
                        </select>
                      ) : (
                        <span
                          className={`text-xs font-medium ${
                            m.teamRole === 'instructor'
                              ? 'text-sky-600 dark:text-sky-400'
                              : m.teamRole === 'lead'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {m.teamRole === 'instructor'
                            ? 'Instructor'
                            : m.teamRole === 'lead'
                              ? 'Team Lead'
                              : 'Contributor'}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 min-w-[160px]">
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums mb-1">
                        <span className="text-slate-800 dark:text-slate-200">
                          {m.contributionPercent.toFixed(1)}%
                        </span>
                        <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400">
                          {m.standing === 'below_baseline'
                            ? 'Below Baseline'
                            : m.standing === 'leading'
                              ? 'Leading'
                              : 'On Track'}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#1c1c1f] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            m.standing === 'leading'
                              ? 'bg-emerald-500'
                              : m.standing === 'below_baseline'
                                ? 'bg-amber-500'
                                : 'bg-sky-400'
                          }`}
                          style={{ width: `${Math.round((m.contributionPercent / maxShare) * 100)}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3.5 pl-3 pr-5 text-right font-mono tabular-nums whitespace-nowrap">
                      <div>
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {m.roundedMark.toFixed(1)}
                        </span>
                        <span className="text-xs text-slate-400 ml-1">/ {report.maxMarks}</span>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {m.contributionPercent.toFixed(1)}% × {report.maxMarks}
                      </p>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Radar Comparison */}
        <div className="lg:col-span-4 min-w-0 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 flex flex-col">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-1">
            Pillar Balance
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Top {topThree.length} contributor profiles across four metrics
          </p>

          <div className="h-[260px] w-full min-w-0 mt-auto">
            {topThree.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData}>
                  <PolarGrid stroke={darkMode ? '#2a2a2d' : '#CBD5E1'} />
                  <PolarAngleAxis
                    dataKey="metric"
                    tick={{ fill: darkMode ? '#94A3B8' : '#475569', fontSize: 11 }}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: darkMode ? '#141416' : '#FFFFFF',
                      borderColor: darkMode ? '#3a3a3f' : '#CBD5E1',
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  {topThree.map((m, idx) => (
                    <Radar
                      key={m.uid}
                      name={m.displayName}
                      dataKey={m.uid}
                      stroke={RADAR_COLORS[idx]}
                      fill={RADAR_COLORS[idx]}
                      fillOpacity={0.14}
                      strokeWidth={2}
                    />
                  ))}
                </RadarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No contributors to chart yet.
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3 pt-3 mt-2 border-t border-slate-100 dark:border-[#202023]/80 text-xs text-slate-600 dark:text-slate-400">
            {topThree.map((m, idx) => (
              <span key={m.uid} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm"
                  style={{ backgroundColor: RADAR_COLORS[idx] }}
                />
                {m.displayName.split(' ')[0]}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
