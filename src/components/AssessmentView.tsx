import { Download, RotateCcw, Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { calculateAssessment } from '../lib/assessmentMath.ts';
import type {
  AssessmentMemberInput,
  AssessmentReport,
  EquityCurve,
  QuorumMode,
  RubricWeights,
  Workspace,
} from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

interface AssessmentViewProps {
  workspace: Workspace;
  memberInputs: AssessmentMemberInput[];
  isInstructor: boolean;
  onSaveRubric: (payload: {
    maxMarks: number;
    weights: RubricWeights;
    equityCurve: EquityCurve;
    quorumMode: QuorumMode;
  }) => Promise<void>;
}

export function AssessmentView({
  workspace,
  memberInputs,
  isInstructor,
  onSaveRubric,
}: AssessmentViewProps) {
  const [maxMarks, setMaxMarks] = useState(workspace.maxMarks);
  const [weights, setWeights] = useState<RubricWeights>({
    proposals: workspace.weightProposals,
    commits: workspace.weightCommits,
    reviews: workspace.weightReviews,
    consistency: workspace.weightConsistency,
  });
  const [equityCurve, setEquityCurve] = useState<EquityCurve>(workspace.equityCurve);
  const [quorumMode, setQuorumMode] = useState<QuorumMode>(workspace.quorumMode);
  const [report, setReport] = useState<AssessmentReport>(() =>
    calculateAssessment(memberInputs, workspace.maxMarks, weights, workspace.equityCurve),
  );
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    setMaxMarks(workspace.maxMarks);
    setWeights({
      proposals: workspace.weightProposals,
      commits: workspace.weightCommits,
      reviews: workspace.weightReviews,
      consistency: workspace.weightConsistency,
    });
    setEquityCurve(workspace.equityCurve);
    setQuorumMode(workspace.quorumMode);
  }, [workspace.id, workspace.maxMarks, workspace.weightProposals, workspace.weightCommits, workspace.weightReviews, workspace.weightConsistency, workspace.equityCurve, workspace.quorumMode]);

  // Call Express backend assessment engine asynchronously whenever inputs change (no full page reload)
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCalculating(true);
      try {
        const res = await fetch('/api/assessment/calculate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ members: memberInputs, maxMarks, weights, equityCurve }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as AssessmentReport;
          setReport(data);
        } else {
          setReport(calculateAssessment(memberInputs, maxMarks, weights, equityCurve));
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setReport(calculateAssessment(memberInputs, maxMarks, weights, equityCurve));
        }
      } finally {
        setCalculating(false);
      }
    }, 120);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [memberInputs, maxMarks, weights, equityCurve]);

  const weightSum = weights.proposals + weights.commits + weights.reviews + weights.consistency;

  const updateWeight = (key: keyof RubricWeights, val: number) => {
    setStatusMessage(null);
    setWeights((prev) => ({ ...prev, [key]: val }));
  };

  const handleNormalizeWeights = () => {
    if (weightSum === 0) {
      setWeights({ proposals: 40, commits: 25, reviews: 25, consistency: 10 });
      return;
    }
    const p = Math.round((weights.proposals / weightSum) * 100);
    const c = Math.round((weights.commits / weightSum) * 100);
    const r = Math.round((weights.reviews / weightSum) * 100);
    const q = Math.max(0, 100 - p - c - r);
    setWeights({ proposals: p, commits: c, reviews: r, consistency: q });
  };

  const handleReset = () => {
    setMaxMarks(workspace.maxMarks);
    setWeights({
      proposals: workspace.weightProposals,
      commits: workspace.weightCommits,
      reviews: workspace.weightReviews,
      consistency: workspace.weightConsistency,
    });
    setEquityCurve(workspace.equityCurve);
    setQuorumMode(workspace.quorumMode);
    setStatusMessage(null);
  };

  const handleSave = async () => {
    if (Math.round(weightSum) !== 100) {
      handleNormalizeWeights();
      setStatusMessage('Weights must sum to 100%. Click Save again to apply normalized weights.');
      return;
    }
    setSaving(true);
    setStatusMessage(null);
    try {
      await onSaveRubric({ maxMarks, weights, equityCurve, quorumMode });
      setStatusMessage('Rubric saved to Firestore and recorded in the audit log.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to save rubric.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await fetch('/api/export/csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceTitle: workspace.title,
          courseCode: workspace.courseCode,
          members: memberInputs,
          maxMarks,
          weights,
          equityCurve,
        }),
      });
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${workspace.courseCode.replace(/[^a-zA-Z0-9_-]/g, '_')}_grades.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setStatusMessage('Unable to export CSV report.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Automated Assessment Engine
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Adjust assignment weightings and equity curves to preview live server-calculated individual marks.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
          {isInstructor && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Rubric'}
            </button>
          )}
        </div>
      </div>

      {/* Rubric Control Surface */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Scoring Formula
            </h2>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Max Assignment Marks
              </label>
              <input
                type="number"
                min={1}
                max={1000}
                value={maxMarks}
                onChange={(e) => setMaxMarks(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Quorum Rule
              </label>
              <select
                value={quorumMode}
                onChange={(e) => setQuorumMode(e.target.value as QuorumMode)}
                className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              >
                <option value="strict_majority">Strict Majority</option>
                <option value="two_thirds">Two-Thirds</option>
                <option value="unanimous">Unanimous</option>
              </select>
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
              Equity Distribution Curve
            </p>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#070B12]">
              {([
                { key: 'linear', label: 'Linear Merit' },
                { key: 'dampened', label: 'Dampened' },
                { key: 'tiered', label: 'Tiered Floor' },
              ] as const).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setEquityCurve(item.key)}
                  className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    equityCurve === item.key
                      ? 'bg-white dark:bg-[#162033] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-400">Weight Allocation</span>
              <span
                className={`font-mono tabular-nums ${
                  Math.round(weightSum) === 100
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                Total: {Math.round(weightSum)}%
                {Math.round(weightSum) !== 100 && (
                  <button
                    type="button"
                    onClick={handleNormalizeWeights}
                    className="ml-2 underline text-sky-600 dark:text-sky-400 cursor-pointer"
                  >
                    Normalize
                  </button>
                )}
              </span>
            </div>

            {([
              { key: 'proposals', label: 'Proposals Created', hint: 'Reward initiative & authorship' },
              { key: 'commits', label: 'Committed Impact', hint: 'Approved changes weighted by complexity' },
              { key: 'reviews', label: 'Peer Reviews Cast', hint: 'Reward active governance voting' },
              { key: 'consistency', label: 'Approval Quality', hint: 'Ratio of approved vs. rejected work' },
            ] as const).map((slider) => (
              <div key={slider.key}>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-800 dark:text-slate-200 font-medium">{slider.label}</span>
                  <span className="font-mono tabular-nums text-sky-600 dark:text-sky-400">
                    {weights[slider.key]}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={weights[slider.key]}
                  onChange={(e) => updateWeight(slider.key, Number(e.target.value))}
                  className="w-full gw-slider"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{slider.hint}</p>
              </div>
            ))}
          </div>

          {statusMessage && (
            <p className="text-xs font-medium text-sky-600 dark:text-sky-400 pt-2">
              {statusMessage}
            </p>
          )}
          {!isInstructor && (
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              Preview mode: anyone can simulate weights. Only the workspace instructor can save official rubric changes.
            </p>
          )}
        </div>

        {/* Calculated Grade Distribution Table */}
        <div className="lg:col-span-7 min-w-0 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] flex flex-col">
          <div className="p-6 pb-4 border-b border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Individual Mark Distribution
              </h2>
              <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                {calculating ? 'Recalculating...' : `Distributed ${report.distributedTotal.toFixed(1)} / ${report.maxMarks} marks`}
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{report.reconciled ? 'Reconciled' : 'Pending normalization'}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>Gini {report.giniCoefficient.toFixed(2)}</span>
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Equal Baseline: {report.equalBaselinePercent.toFixed(1)}%
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800/80 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-6 pr-3 font-medium">Member</th>
                  <th className="py-3 px-3 font-medium text-right">P / C / R</th>
                  <th className="py-3 px-3 font-medium text-right">Approval</th>
                  <th className="py-3 px-3 font-medium text-right">Share</th>
                  <th className="py-3 px-3 font-medium text-right">Delta</th>
                  <th className="py-3 pl-3 pr-6 font-medium text-right">Final Mark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {report.members.map((m) => (
                  <tr
                    key={m.uid}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3.5 pl-6 pr-3">
                      <div className="flex items-center gap-3 min-w-[150px]">
                        <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                            {m.displayName}
                          </p>
                          <p
                            className={`text-[11px] ${
                              m.standing === 'below_baseline'
                                ? 'text-amber-600 dark:text-amber-400'
                                : m.standing === 'leading'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {m.standing === 'below_baseline'
                              ? 'Below Baseline'
                              : m.standing === 'leading'
                                ? 'Leading'
                                : 'On Track'}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {m.proposalsCreated} / {m.proposalsCommitted} / {m.reviewsCast}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                      {m.approvalRate.toFixed(0)}%
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-white font-medium">
                      {m.contributionPercent.toFixed(1)}%
                    </td>
                    <td
                      className={`py-3.5 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                        m.deviationPercent >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {m.deviationPercent >= 0 ? '+' : ''}
                      {m.deviationPercent.toFixed(1)}%
                    </td>
                    <td className="py-3.5 pl-3 pr-6 text-right font-mono tabular-nums whitespace-nowrap">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {m.roundedMark.toFixed(1)}
                      </span>
                      <span className="text-xs text-slate-400 ml-1">/ {report.maxMarks}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-auto p-5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Marks use largest-remainder rounding to 0.1 precision so individual grades sum exactly to {report.maxMarks} marks.
            Rejected proposals never earn committed impact weight.
          </div>
        </div>
      </div>
    </div>
  );
}
