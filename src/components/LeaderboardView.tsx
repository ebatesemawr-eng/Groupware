import { Award, Users } from 'lucide-react';
import { getSubjectLabel } from '../lib/categories.ts';
import { getWorkSplitLabel } from '../lib/assessmentMath.ts';
import type { AssessmentReport, TeamRole, Workspace } from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

interface LeaderboardViewProps {
  report: AssessmentReport;
  currentUid: string;
  isInstructor: boolean;
  darkMode: boolean;
  workspace?: Workspace | null;
  onChangeRole: (memberUid: string, role: TeamRole) => Promise<void>;
}

export function LeaderboardView({
  report,
  currentUid,
  isInstructor,
  darkMode: _darkMode,
  workspace,
  onChangeRole,
}: LeaderboardViewProps) {
  if (isInstructor) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Class Roster &amp; Student Management
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Teacher Management Panel: oversee enrolled students, assign team leadership roles, and review individual participation across {workspace?.title || 'this course'}.
          </p>
        </div>

        {/* Summary Roster Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-[#2a2a2d] rounded-xl bg-white dark:bg-[#141416] divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-[#2a2a2d]">
          <div className="p-4">
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Total Enrolled Students</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
              {report.members.length}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Course Code</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-sky-600 dark:text-sky-400 mt-1">
              {workspace?.courseCode || 'CLS-GEN'}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Subject Domain</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
              {workspace ? getSubjectLabel(workspace.subjectDomain) : 'General'}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Max Assignment Marks</p>
            <p className="font-mono text-xl font-semibold tabular-nums text-sky-600 dark:text-sky-400 mt-1">
              {report.maxMarks}
            </p>
          </div>
        </div>

        {/* Roster Management Table */}
        <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] overflow-hidden">
          <div className="p-5 border-b border-slate-100 dark:border-[#202023]/80 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-500" />
              Enrolled Student Roster ({report.members.length})
            </h2>
            <span className="text-xs font-mono text-slate-500">
              Instructor Administration
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-[#202023]/80 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-6 pr-3 font-medium">Student Name</th>
                  <th className="py-3 px-3 font-medium">Assigned Role</th>
                  <th className="py-3 px-3 font-medium text-right">Submissions (Created / Approved)</th>
                  <th className="py-3 px-3 font-medium text-right">Reviews Cast</th>
                  <th className="py-3 pl-3 pr-6 font-medium text-right">Current Mark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#202023]/70">
                {report.members.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                      No students have joined this workspace yet. Share the invite code with students to populate the roster.
                    </td>
                  </tr>
                ) : (
                  report.members.map((m) => (
                    <tr key={m.uid} className="hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors">
                      <td className="py-3.5 pl-6 pr-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                          <div>
                            <p className="text-sm font-medium text-slate-900 dark:text-white">
                              {m.displayName}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500">
                              UID: {m.uid.slice(0, 10)}...
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <select
                          value={m.teamRole}
                          onChange={(e) => void onChangeRole(m.uid, e.target.value as TeamRole)}
                          className="text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-700 dark:text-slate-300 px-2.5 py-1.5 focus:outline-none focus:border-sky-500"
                        >
                          <option value="lead">Team Lead</option>
                          <option value="member">Contributor</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {m.proposalsCreated} / {m.proposalsCommitted}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                        {m.reviewsCast}
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right font-mono tabular-nums">
                        {m.instructorFinalMark !== undefined ? (
                          <>
                            <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                              {m.instructorFinalMark.toFixed(1)}
                            </span>
                            <span className="text-xs text-slate-400 ml-1">/ {report.maxMarks}</span>
                          </>
                        ) : (
                          <div>
                            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                              Pending Teacher
                            </span>
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              Suggested: {m.roundedMark.toFixed(1)}
                            </p>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // Student View (Team Standings & Group Ranking)
  const topThree = report.members.slice(0, 3);
  const maxShare = Math.max(1, ...report.members.map((m) => m.contributionPercent));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Team Standings &amp; Group Ranking
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Student Portal: track your group ranking, peer contributions, and personal project standing.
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
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Team Balance</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
            {getWorkSplitLabel(report.giniCoefficient)}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Max Assignment Marks</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {report.maxMarks}
          </p>
        </div>
        <div className="p-4">
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Team Members</p>
          <p className="font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
            {report.members.length}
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
                  <p className="text-[11px] font-sans text-slate-500">Approved</p>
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

      {/* Ranked Standings Table */}
      <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-[#202023]/80 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-500" />
            Complete Group Standings
          </h2>
          <span className="text-xs font-mono text-slate-500">
            Live Peer Ranking
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-[#202023]/80 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <th className="py-3 pl-6 pr-2 font-medium">Rank</th>
                <th className="py-3 px-3 font-medium">Student Name</th>
                <th className="py-3 px-3 font-medium">Role</th>
                <th className="py-3 px-3 font-medium">Contribution Share</th>
                <th className="py-3 pl-3 pr-6 font-medium text-right">Projected Mark</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#202023]/70">
              {report.members.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                    No team members enrolled yet.
                  </td>
                </tr>
              ) : (
                report.members.map((m) => {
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
                      <td className="py-3.5 pl-6 pr-2 font-mono text-xs tabular-nums text-slate-400">
                        #{m.rank}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center gap-3">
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
                        <span
                          className={`text-xs font-medium ${
                            m.teamRole === 'lead'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {m.teamRole === 'lead' ? 'Team Lead' : 'Contributor'}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 min-w-[180px]">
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
                                  : 'bg-emerald-400'
                            }`}
                            style={{ width: `${Math.round((m.contributionPercent / maxShare) * 100)}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right font-mono tabular-nums whitespace-nowrap">
                        {m.instructorFinalMark !== undefined ? (
                          <>
                            <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                              {m.instructorFinalMark.toFixed(1)}
                            </span>
                            <span className="text-xs text-slate-400 ml-1">/ {report.maxMarks}</span>
                          </>
                        ) : (
                          <div>
                            <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                              Pending Teacher
                            </span>
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              Suggested: {m.roundedMark.toFixed(1)}
                            </p>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
