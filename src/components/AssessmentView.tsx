import { AlertTriangle, Award, Download, Printer, RotateCcw, Save, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { calculateAssessment } from '../lib/assessmentMath.ts';
import { getSubjectLabel } from '../lib/categories.ts';
import { fetchWorkspaceEvaluations, saveEvaluationPanel } from '../lib/groupwareService.ts';
import type {
  AssessmentMemberInput,
  AssessmentReport,
  EquityCurve,
  EvaluationPanel,
  EvaluationPanelId,
  QuorumMode,
  RubricWeights,
  Workspace,
} from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';

interface AssessmentViewProps {
  workspace: Workspace;
  currentUid: string;
  currentUserName: string;
  memberInputs: AssessmentMemberInput[];
  isInstructor: boolean;
  onSaveRubric: (payload: {
    maxMarks: number;
    weights: RubricWeights;
    equityCurve: EquityCurve;
    quorumMode: QuorumMode;
  }) => Promise<void>;
}

const DEFAULT_PANELS: Array<{ id: EvaluationPanelId; title: string; maxScore: number; subtitle: string }> = [
  { id: 'instructor', title: 'Panel I — Course Instructor', maxScore: 40, subtitle: 'Execution, quality & methodology' },
  { id: 'staff', title: 'Panel II — Department Staff', maxScore: 30, subtitle: 'Academic & peer technical review' },
  { id: 'dean', title: 'Panel III — Dean / External', maxScore: 30, subtitle: 'Institutional review & presentation' },
];

export function AssessmentView({
  workspace,
  currentUid,
  currentUserName,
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
  const [freeRiderThreshold, setFreeRiderThreshold] = useState<number>(15);
  const [report, setReport] = useState<AssessmentReport>(() =>
    calculateAssessment(memberInputs, workspace.maxMarks, weights, workspace.equityCurve),
  );
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);

  // 3-Panel Multi-Tiered Rubric state
  const [panelDrafts, setPanelDrafts] = useState<
    Record<EvaluationPanelId, { evaluatorName: string; score: number; remarks: string }>
  >({
    instructor: { evaluatorName: currentUserName, score: 0, remarks: '' },
    staff: { evaluatorName: '', score: 0, remarks: '' },
    dean: { evaluatorName: '', score: 0, remarks: '' },
  });
  const [savingPanel, setSavingPanel] = useState<EvaluationPanelId | null>(null);
  const [panelFeedback, setPanelFeedback] = useState<string | null>(null);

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
  }, [
    workspace.id,
    workspace.maxMarks,
    workspace.weightProposals,
    workspace.weightCommits,
    workspace.weightReviews,
    workspace.weightConsistency,
    workspace.equityCurve,
    workspace.quorumMode,
  ]);

  useEffect(() => {
    let cancelled = false;
    fetchWorkspaceEvaluations(workspace.id).then((rows: EvaluationPanel[]) => {
      if (cancelled || rows.length === 0) return;
      setPanelDrafts((prev) => {
        const next = { ...prev };
        for (const r of rows) {
          if (r.panelId in next) {
            next[r.panelId] = {
              evaluatorName: r.evaluatorName,
              score: r.score,
              remarks: r.remarks,
            };
          }
        }
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [workspace.id]);

  // Call Express backend assessment engine asynchronously whenever inputs change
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
  const flaggedCount =
    report.totalActivityEvents > 0
      ? report.members.filter((m) => m.contributionPercent < freeRiderThreshold).length
      : 0;
  const totalPanelScore =
    Number(panelDrafts.instructor.score || 0) +
    Number(panelDrafts.staff.score || 0) +
    Number(panelDrafts.dean.score || 0);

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
    setFreeRiderThreshold(15);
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

  const handleSavePanel = async (panel: (typeof DEFAULT_PANELS)[number]) => {
    setSavingPanel(panel.id);
    setPanelFeedback(null);
    try {
      const draft = panelDrafts[panel.id];
      await saveEvaluationPanel({
        workspaceId: workspace.id,
        panelId: panel.id,
        panelTitle: panel.title,
        evaluatorName: draft.evaluatorName || currentUserName || 'Evaluator',
        score: draft.score,
        maxScore: panel.maxScore,
        remarks: draft.remarks,
        updatedBy: currentUid,
      });
      setPanelFeedback(`Saved ${panel.title} evaluation score.`);
    } catch (err) {
      setPanelFeedback(err instanceof Error ? err.message : 'Unable to save panel score.');
    } finally {
      setSavingPanel(null);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const safeName = `${workspace.courseCode.replace(/[^a-zA-Z0-9_-]/g, '_')}_grades.csv`;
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
        if (res.ok) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = safeName;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
          return;
        }
      } catch {
        // Fall through to client-side CSV generation (static deployments)
      }

      const escapeCell = (val: unknown) => {
        let s = String(val ?? '');
        if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const csvLines = [
        ['GROUPWARE Assessment Report', workspace.courseCode, workspace.title].map(escapeCell).join(','),
        [
          `Equity Curve: ${report.equityCurve}`,
          `Max Marks: ${report.maxMarks}`,
          `Weights (P/C/R/Q): ${report.weights.proposals}/${report.weights.commits}/${report.weights.reviews}/${report.weights.consistency}`,
          `Gini Index: ${report.giniCoefficient}`,
        ].map(escapeCell).join(','),
        '',
        [
          'Rank',
          'Student Name',
          'Role',
          'Proposals Created',
          'Proposals Committed',
          'Proposals Rejected',
          'Reviews Cast',
          'Approval Rate (%)',
          'Contribution Share (%)',
          'Equal Baseline (%)',
          'Standing',
          `Exact Mark (/ ${report.maxMarks})`,
          `Final Mark (/ ${report.maxMarks})`,
        ].map(escapeCell).join(','),
        ...report.members.map((m) =>
          [
            m.rank,
            m.displayName,
            m.teamRole,
            m.proposalsCreated,
            m.proposalsCommitted,
            m.proposalsRejected,
            m.reviewsCast,
            m.approvalRate,
            m.contributionPercent,
            m.equalBaselinePercent,
            m.standing === 'below_baseline' ? 'Below Baseline' : m.standing === 'leading' ? 'Leading' : 'On Track',
            m.finalMark,
            m.roundedMark,
          ].map(escapeCell).join(','),
        ),
      ];
      const blob = new Blob([csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = safeName;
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
            {isInstructor ? 'Grading Engine & Rubric' : 'My Grades & Assessment'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {isInstructor
              ? 'Teacher Role: tune weighting formulas, flag free-rider risk, record 3-panel evaluation scores, and export official transcripts.'
              : 'Student Role (read-only): view your exact calculated mark, contribution share, and instructor evaluation feedback.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowPrintModal(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Official Report
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 transition-colors cursor-pointer whitespace-nowrap"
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

      {/* Student Personal Grade Card */}
      {!isInstructor && (() => {
        const me = report.members.find((m) => m.uid === currentUid);
        if (!me) return null;
        return (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300">Your Final Mark</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
                {me.roundedMark.toFixed(1)}
                <span className="text-xs font-normal text-slate-500 ml-1">/ {report.maxMarks}</span>
              </p>
            </div>
            <div>
              <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300">Contribution Share</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
                {me.contributionPercent.toFixed(1)}%
              </p>
            </div>
            <div>
              <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300">Team Rank</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
                #{me.rank}
                <span className="text-xs font-normal text-slate-500 ml-1">of {report.members.length}</span>
              </p>
            </div>
            <div>
              <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300">Approval Rate</p>
              <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
                {me.approvalRate.toFixed(0)}%
              </p>
            </div>
          </div>
        );
      })()}

      {/* Rubric Control Surface */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Scoring Formula
            </h2>
            {isInstructor && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            )}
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
                disabled={!isInstructor}
                value={maxMarks}
                onChange={(e) => setMaxMarks(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Quorum Rule
              </label>
              <select
                value={quorumMode}
                disabled={!isInstructor}
                onChange={(e) => setQuorumMode(e.target.value as QuorumMode)}
                className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <option value="strict_majority">Strict Majority</option>
                <option value="two_thirds">Two-Thirds</option>
                <option value="unanimous">Unanimous</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-slate-600 dark:text-slate-400">
                Free-Rider Warning Threshold
              </span>
              <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400">
                &lt; {freeRiderThreshold}%
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={35}
              step={1}
              disabled={!isInstructor}
              value={freeRiderThreshold}
              onChange={(e) => setFreeRiderThreshold(Number(e.target.value))}
              className="w-full gw-slider disabled:opacity-50"
            />
          </div>

          <div>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
              Equity Distribution Curve
            </p>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0a0a0b]">
              {([
                { key: 'linear', label: 'Linear Merit' },
                { key: 'dampened', label: 'Dampened' },
                { key: 'tiered', label: 'Tiered Floor' },
              ] as const).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  disabled={!isInstructor}
                  onClick={() => setEquityCurve(item.key)}
                  className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap disabled:cursor-not-allowed ${
                    equityCurve === item.key
                      ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  } ${isInstructor ? 'cursor-pointer' : 'opacity-75'}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-[#202023]/80">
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
              { key: 'commits', label: 'Committed Impact', hint: 'Approved deliverables weighted by complexity' },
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
                  disabled={!isInstructor}
                  value={weights[slider.key]}
                  onChange={(e) => updateWeight(slider.key, Number(e.target.value))}
                  className="w-full gw-slider disabled:opacity-50"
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
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-[#202023]/80">
              Student View (read-only): rubric weights, max marks, and 3-panel evaluation scores are controlled by the instructor.
            </p>
          )}
        </div>

        {/* Calculated Grade Distribution Table */}
        <div className="lg:col-span-7 min-w-0 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] flex flex-col">
          <div className="p-6 pb-4 border-b border-slate-100 dark:border-[#202023]/80 flex flex-wrap items-center justify-between gap-4">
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
              {flaggedCount > 0 ? (
                <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {flaggedCount} Free-Rider Flag{flaggedCount === 1 ? '' : 's'}
                </span>
              ) : (
                `Equal Baseline: ${report.equalBaselinePercent.toFixed(1)}%`
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-[#202023]/80 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-6 pr-3 font-medium">Member</th>
                  <th className="py-3 px-3 font-medium text-right">P / C / R</th>
                  <th className="py-3 px-3 font-medium text-right">Approval</th>
                  <th className="py-3 px-3 font-medium text-right">Share</th>
                  <th className="py-3 px-3 font-medium text-right">Delta</th>
                  <th className="py-3 pl-3 pr-6 font-medium text-right">Final Mark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#202023]/70">
                {report.members.map((m) => {
                  const isFreeRider =
                    report.totalActivityEvents > 0 && m.contributionPercent < freeRiderThreshold;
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
                      <td className="py-3.5 pl-6 pr-3">
                        <div className="flex items-center gap-3 min-w-[155px]">
                          <Avatar name={m.displayName} src={m.avatarUrl} size="sm" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                              {m.displayName}
                              {isMe && (
                                <span className="ml-1.5 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                                  (You)
                                </span>
                              )}
                            </p>
                            <p
                              className={`text-[11px] inline-flex items-center gap-1 ${
                                isFreeRider
                                  ? 'text-rose-600 dark:text-rose-400 font-medium'
                                  : m.standing === 'leading'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {isFreeRider && <AlertTriangle className="w-3 h-3 shrink-0" />}
                              {isFreeRider
                                ? 'Free-Rider Warning'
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
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-auto p-5 border-t border-slate-100 dark:border-[#202023]/80 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Marks use largest-remainder rounding to 0.1 precision so individual grades sum exactly to {report.maxMarks} marks.
            Rejected proposals never earn committed impact weight.
          </div>
        </div>
      </div>

      {/* Multi-Tiered 3-Panel Evaluation Rubric */}
      <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Award className="w-4 h-4 text-sky-500" />
              Multi-Tiered Evaluation Rubric (3 Panels)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Record structured institutional marks across instructor, department staff, and dean or external reviewer panels.
            </p>
          </div>
          <div className="text-right font-mono tabular-nums">
            <span className="text-2xl font-semibold text-slate-900 dark:text-white">
              {totalPanelScore.toFixed(1)}
            </span>
            <span className="text-xs text-slate-400 ml-1">/ 100</span>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          {DEFAULT_PANELS.map((panel) => {
            const draft = panelDrafts[panel.id];
            return (
              <div
                key={panel.id}
                className="rounded-lg border border-slate-200 dark:border-[#202023] bg-slate-50/70 dark:bg-[#0a0a0b] p-4 space-y-3 flex flex-col"
              >
                <div>
                  <div className="flex items-center justify-between text-xs font-mono text-sky-600 dark:text-sky-400 mb-1">
                    <span>Max {panel.maxScore}</span>
                    <span>{((Number(draft.score || 0) / panel.maxScore) * 100).toFixed(0)}%</span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {panel.title}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">{panel.subtitle}</p>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Evaluator Name
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    disabled={!isInstructor}
                    value={draft.evaluatorName}
                    onChange={(e) =>
                      setPanelDrafts((prev) => ({
                        ...prev,
                        [panel.id]: { ...prev[panel.id], evaluatorName: e.target.value },
                      }))
                    }
                    placeholder="Dr. / Prof. Evaluator"
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Score (0 – {panel.maxScore})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={panel.maxScore}
                    step={0.5}
                    disabled={!isInstructor}
                    value={draft.score}
                    onChange={(e) =>
                      setPanelDrafts((prev) => ({
                        ...prev,
                        [panel.id]: {
                          ...prev[panel.id],
                          score: Math.max(0, Math.min(panel.maxScore, Number(e.target.value) || 0)),
                        },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums rounded-md border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] disabled:opacity-60"
                  />
                </div>

                <div className="flex-1">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Remarks
                  </label>
                  <textarea
                    rows={2}
                    maxLength={1200}
                    disabled={!isInstructor}
                    value={draft.remarks}
                    onChange={(e) =>
                      setPanelDrafts((prev) => ({
                        ...prev,
                        [panel.id]: { ...prev[panel.id], remarks: e.target.value },
                      }))
                    }
                    placeholder="Strengths, evidence, and recommendations."
                    className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] resize-none disabled:opacity-60"
                  />
                </div>

                {isInstructor && (
                  <button
                    type="button"
                    disabled={savingPanel === panel.id}
                    onClick={() => void handleSavePanel(panel)}
                    className="w-full py-1.5 text-xs font-medium rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 disabled:opacity-60 cursor-pointer"
                  >
                    {savingPanel === panel.id ? 'Saving...' : 'Save Panel Score'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {panelFeedback && (
          <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
            {panelFeedback}
          </p>
        )}
      </div>

      {/* Printable Official Assessment Transcript Modal */}
      {showPrintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm print:static print:bg-white print:p-0">
          <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-xl bg-white text-slate-900 p-8 shadow-2xl print:max-h-none print:shadow-none print:rounded-none">
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-200 mb-6 print:mb-4">
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-slate-500">
                  GROUPWARE · Official Assessment Transcript
                </p>
                <h2 className="font-display text-2xl font-semibold text-slate-900 mt-1">
                  {workspace.title}
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  {workspace.courseCode} · {getSubjectLabel(workspace.subjectDomain)} · Max Marks: {report.maxMarks} · Generated {new Date().toLocaleDateString()}
                </p>
              </div>
              <div className="flex items-center gap-2 print:hidden shrink-0">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrintModal(false)}
                  aria-label="Close report"
                  className="p-1.5 text-slate-400 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="mb-6">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                Individual Contribution &amp; Mark Distribution
              </h3>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-300 text-slate-600">
                    <th className="py-2 pr-2">Rank</th>
                    <th className="py-2 px-2">Student</th>
                    <th className="py-2 px-2 text-right">P / C / R</th>
                    <th className="py-2 px-2 text-right">Share</th>
                    <th className="py-2 px-2">Standing</th>
                    <th className="py-2 pl-2 text-right">Mark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {report.members.map((m) => {
                    const isFreeRider =
                      report.totalActivityEvents > 0 && m.contributionPercent < freeRiderThreshold;
                    return (
                      <tr key={m.uid}>
                        <td className="py-2 pr-2 font-mono">#{m.rank}</td>
                        <td className="py-2 px-2 font-medium">{m.displayName}</td>
                        <td className="py-2 px-2 text-right font-mono">
                          {m.proposalsCreated} / {m.proposalsCommitted} / {m.reviewsCast}
                        </td>
                        <td className="py-2 px-2 text-right font-mono">
                          {m.contributionPercent.toFixed(1)}%
                        </td>
                        <td className="py-2 px-2">
                          {isFreeRider ? 'Below Threshold Flag' : m.standing === 'leading' ? 'Leading' : 'On Track'}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono font-semibold">
                          {m.roundedMark.toFixed(1)} / {report.maxMarks}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mb-6">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                Multi-Tiered Panel Evaluation Summary ({totalPanelScore.toFixed(1)} / 100)
              </h3>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {DEFAULT_PANELS.map((panel) => {
                  const d = panelDrafts[panel.id];
                  return (
                    <div key={panel.id} className="p-3 flex items-start justify-between gap-4 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{panel.title}</p>
                        <p className="text-slate-500">Evaluator: {d.evaluatorName || 'Pending'}</p>
                        {d.remarks && <p className="text-slate-700 mt-1">{d.remarks}</p>}
                      </div>
                      <span className="font-mono font-semibold whitespace-nowrap">
                        {Number(d.score || 0).toFixed(1)} / {panel.maxScore}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="text-[11px] text-slate-500 pt-4 border-t border-slate-200">
              Weights: {report.weights.proposals.toFixed(0)}% proposals · {report.weights.commits.toFixed(0)}% commits · {report.weights.reviews.toFixed(0)}% reviews · {report.weights.consistency.toFixed(0)}% quality. Equity curve: {report.equityCurve}. Gini index: {report.giniCoefficient.toFixed(2)}.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
