import { AlertTriangle, Award, CheckCircle2, Download, Printer, RotateCcw, Save, Sparkles, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { calculateAssessment, getWorkSplitLabel } from '../lib/assessmentMath.ts';
import { getSubjectLabel } from '../lib/categories.ts';
import { fetchWorkspaceEvaluations, saveEvaluationPanel } from '../lib/groupwareService.ts';
import {
  DEFAULT_GRADING_ENGINE,
  formatEngineWeightLine,
} from '../lib/gradingEngineService.ts';
import type {
  AssessmentMemberInput,
  AssessmentReport,
  EquityCurve,
  EvaluationPanel,
  GradingEngine,
  QuorumMode,
  RubricWeights,
  Workspace,
} from '../lib/types.ts';
import { Avatar } from './Avatar.tsx';
import { GradingEnginesPanel } from './GradingEnginesPanel.tsx';

interface AssessmentViewProps {
  workspace: Workspace;
  currentUid: string;
  currentUserName: string;
  memberInputs: AssessmentMemberInput[];
  isInstructor: boolean;
  gradingEngines?: GradingEngine[];
  onToast?: (msg: string) => void;
  onSaveRubric: (payload: {
    maxMarks: number;
    weights: RubricWeights;
    equityCurve: EquityCurve;
    quorumMode: QuorumMode;
  }) => Promise<void>;
  onSaveFinalMarks: (
    grades: Array<{ uid: string; displayName: string; finalMark: number; feedback?: string }>,
  ) => Promise<void>;
}

export function AssessmentView({
  workspace,
  currentUid,
  currentUserName,
  memberInputs,
  isInstructor,
  gradingEngines = [],
  onToast,
  onSaveRubric,
  onSaveFinalMarks,
}: AssessmentViewProps) {
  const [sectionTab, setSectionTab] = useState<'team' | 'engines'>('team');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [maxMarks, setMaxMarks] = useState(workspace.maxMarks);
  const [weights, setWeights] = useState<RubricWeights>({
    proposals: workspace.weightProposals,
    commits: workspace.weightCommits,
    reviews: workspace.weightReviews,
    consistency: workspace.weightConsistency,
  });
  const [equityCurve, setEquityCurve] = useState<EquityCurve>(workspace.equityCurve);
  const [quorumMode, setQuorumMode] = useState<QuorumMode>(workspace.quorumMode);
  const [freeRiderThreshold, setFreeRiderThreshold] = useState<number>(55);
  const [report, setReport] = useState<AssessmentReport>(() =>
    calculateAssessment(memberInputs, workspace.maxMarks, weights, workspace.equityCurve),
  );
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingGrades, setSavingGrades] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [gradeStatusMessage, setGradeStatusMessage] = useState<string | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);

  // Teacher-only per-student final mark drafts
  const [gradeDrafts, setGradeDrafts] = useState<
    Record<string, { finalMark: string; feedback: string }>
  >({});

  // Single Teacher Final Evaluation state (Staff & Dean removed)
  const [instructorEval, setInstructorEval] = useState<{
    evaluatorName: string;
    score: number;
    remarks: string;
  }>({
    evaluatorName: currentUserName,
    score: 0,
    remarks: '',
  });
  const [savingEval, setSavingEval] = useState(false);
  const [evalFeedback, setEvalFeedback] = useState<string | null>(null);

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

  // Sync grade drafts from memberInputs whenever workspace members update
  useEffect(() => {
    setGradeDrafts((prev) => {
      const next: Record<string, { finalMark: string; feedback: string }> = {};
      for (const m of memberInputs) {
        const existingDraft = prev[m.uid];
        if (m.instructorFinalMark !== undefined) {
          next[m.uid] = {
            finalMark: String(m.instructorFinalMark),
            feedback: m.instructorFeedback ?? '',
          };
        } else if (existingDraft) {
          next[m.uid] = existingDraft;
        } else {
          next[m.uid] = {
            finalMark: '',
            feedback: m.instructorFeedback ?? '',
          };
        }
      }
      return next;
    });
  }, [workspace.id, memberInputs]);

  useEffect(() => {
    let cancelled = false;
    fetchWorkspaceEvaluations(workspace.id).then((rows: EvaluationPanel[]) => {
      if (cancelled) return;
      const teacherRow = rows.find((r) => r.panelId === 'instructor');
      if (teacherRow) {
        setInstructorEval({
          evaluatorName: teacherRow.evaluatorName,
          score: teacherRow.score,
          remarks: teacherRow.remarks,
        });
      } else {
        setInstructorEval({
          evaluatorName: currentUserName,
          score: 0,
          remarks: '',
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [workspace.id, currentUserName]);

  // Call Express backend assessment engine asynchronously whenever inputs change
  const effectiveTeamScore = instructorEval.score > 0 ? instructorEval.score : undefined;

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCalculating(true);
      try {
        const res = await fetch('/api/assessment/calculate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            members: memberInputs,
            maxMarks,
            weights,
            equityCurve,
            teamScore: effectiveTeamScore,
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as AssessmentReport;
          setReport(data);
        } else {
          setReport(calculateAssessment(memberInputs, maxMarks, weights, equityCurve, effectiveTeamScore));
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setReport(calculateAssessment(memberInputs, maxMarks, weights, equityCurve, effectiveTeamScore));
        }
      } finally {
        setCalculating(false);
      }
    }, 120);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [memberInputs, maxMarks, weights, equityCurve, effectiveTeamScore]);

  const weightSum = weights.proposals + weights.commits + weights.reviews + weights.consistency;
  const freeRiderCutoffPct = (report.equalBaselinePercent * freeRiderThreshold) / 100;
  const flaggedCount =
    report.totalActivityEvents > 0
      ? report.members.filter((m) => m.contributionPercent < freeRiderCutoffPct).length
      : 0;

  const gradedTotal = report.members.reduce(
    (sum, m) => sum + (m.instructorFinalMark !== undefined ? m.instructorFinalMark : 0),
    0,
  );
  const gradedCount = report.members.filter((m) => m.instructorFinalMark !== undefined).length;

  const updateWeight = (key: keyof RubricWeights, val: number) => {
    setStatusMessage(null);
    setWeights((prev) => ({ ...prev, [key]: val }));
  };

  const handleNormalizeWeights = () => {
    if (weightSum === 0) {
      setWeights({ proposals: 40, commits: 25, reviews: 25, consistency: 10 });
      return;
    }
    const entries: Array<{ key: keyof RubricWeights; exact: number; floored: number; frac: number }> = (
      ['proposals', 'commits', 'reviews', 'consistency'] as const
    ).map((key) => {
      const exact = (weights[key] / weightSum) * 100;
      const floored = Math.floor(exact);
      return { key, exact, floored, frac: exact - floored };
    });
    let remainder = 100 - entries.reduce((sum, e) => sum + e.floored, 0);
    const byFrac = [...entries].sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < byFrac.length && remainder > 0; i += 1) {
      byFrac[i].floored += 1;
      remainder -= 1;
    }
    setWeights({
      proposals: entries[0].floored,
      commits: entries[1].floored,
      reviews: entries[2].floored,
      consistency: entries[3].floored,
    });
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
    setFreeRiderThreshold(55);
    setSelectedPresetId('');
    setStatusMessage(null);
  };

  const handleLoadEnginePreset = (engine: GradingEngine) => {
    setMaxMarks(engine.maxMarks);
    setWeights({
      proposals: engine.weightProposals,
      commits: engine.weightCommits,
      reviews: engine.weightReviews,
      consistency: engine.weightConsistency,
    });
    setEquityCurve(engine.equityCurve);
    setQuorumMode(engine.quorumMode);
    setFreeRiderThreshold(engine.freeRiderThreshold);
    setSelectedPresetId(engine.id);
    setStatusMessage(`Loaded "${engine.name}". Click Save Rubric to apply it to this team.`);
    setSectionTab('team');
    onToast?.(`Loaded grading engine "${engine.name}" into scoring formula.`);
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

  const handleApplySuggestedMarks = () => {
    setGradeStatusMessage(null);
    setGradeDrafts((prev) => {
      const next = { ...prev };
      for (const m of report.members) {
        next[m.uid] = {
          finalMark: m.roundedMark.toFixed(1),
          feedback: prev[m.uid]?.feedback || '',
        };
      }
      return next;
    });
    setGradeStatusMessage('Suggested activity marks pre-filled. Review and click Publish Final Marks to award grades.');
  };

  const handlePublishFinalMarks = async () => {
    if (!isInstructor) return;
    const gradesToSave: Array<{ uid: string; displayName: string; finalMark: number; feedback?: string }> = [];
    for (const m of report.members) {
      const draft = gradeDrafts[m.uid];
      if (!draft || draft.finalMark.trim() === '') continue;
      const numeric = Number(draft.finalMark);
      if (Number.isNaN(numeric)) continue;
      gradesToSave.push({
        uid: m.uid,
        displayName: m.displayName,
        finalMark: Math.max(0, Math.min(maxMarks, numeric)),
        feedback: draft.feedback.trim(),
      });
    }

    if (gradesToSave.length === 0) {
      setGradeStatusMessage('Enter at least one student final mark before publishing.');
      return;
    }

    setSavingGrades(true);
    setGradeStatusMessage(null);
    try {
      await onSaveFinalMarks(gradesToSave);
      setGradeStatusMessage(`Published official final marks for ${gradesToSave.length} student${gradesToSave.length === 1 ? '' : 's'}.`);
    } catch (err) {
      setGradeStatusMessage(err instanceof Error ? err.message : 'Unable to publish final marks.');
    } finally {
      setSavingGrades(false);
    }
  };

  const handleSaveInstructorEval = async () => {
    if (!isInstructor) return;
    setSavingEval(true);
    setEvalFeedback(null);
    try {
      await saveEvaluationPanel({
        workspaceId: workspace.id,
        panelId: 'instructor',
        panelTitle: 'Course Instructor Final Evaluation',
        evaluatorName: instructorEval.evaluatorName || currentUserName || 'Instructor',
        score: instructorEval.score,
        maxScore: maxMarks,
        remarks: instructorEval.remarks,
        updatedBy: currentUid,
      });
      setEvalFeedback('Saved instructor final evaluation.');
    } catch (err) {
      setEvalFeedback(err instanceof Error ? err.message : 'Unable to save instructor evaluation.');
    } finally {
      setSavingEval(false);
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
            teamScore: effectiveTeamScore,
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
          'Submissions Created',
          'Approved Submissions',
          'Rejected Submissions',
          'Reviews Cast',
          'Approval Rate (%)',
          'Contribution Share (%)',
          'Equal Baseline (%)',
          'Standing',
          `Suggested Mark (/ ${report.maxMarks})`,
          `Instructor Final Mark (/ ${report.maxMarks})`,
          'Instructor Feedback',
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
            m.roundedMark,
            m.instructorFinalMark !== undefined ? m.instructorFinalMark : 'Pending Teacher',
            m.instructorFeedback || '',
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
            {isInstructor ? 'Grading Engine & Final Marks' : 'My Grades & Assessment'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {isInstructor
              ? 'Teacher Role: review activity metrics, assign official student final marks, record instructor evaluation feedback, and export transcripts.'
              : 'Student Role (read-only): view your contribution metrics and your official teacher-assigned final mark once graded.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowPrintModal(true)}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap ${
              isInstructor ? 'hover:border-sky-500/50' : 'hover:border-emerald-500/50'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            Official Report
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap ${
              isInstructor ? 'hover:border-sky-500/50' : 'hover:border-emerald-500/50'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
          {isInstructor && sectionTab === 'team' && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Rubric'}
            </button>
          )}
        </div>
      </div>

      {/* Instructor Segmented View Switch */}
      {isInstructor && (
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0a0a0b] w-fit">
          <button
            type="button"
            onClick={() => setSectionTab('team')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              sectionTab === 'team'
                ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Team Grading
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('engines')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              sectionTab === 'engines'
                ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Grading Engines ({gradingEngines.length + 1})
          </button>
        </div>
      )}

      {isInstructor && sectionTab === 'engines' ? (
        <GradingEnginesPanel
          ownerUid={currentUid}
          engines={gradingEngines}
          activeWorkspaceTitle={workspace.title}
          onApplyEngine={handleLoadEnginePreset}
          onToast={onToast}
          compactHeader
        />
      ) : (
        <>

      {/* Student Personal Grade Card */}
      {!isInstructor && (() => {
        const me = report.members.find((m) => m.uid === currentUid);
        if (!me) return null;
        const hasTeacherGrade = me.instructorFinalMark !== undefined;
        return (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-5 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300">Official Final Mark</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white mt-1">
                  {hasTeacherGrade ? (
                    <>
                      {me.instructorFinalMark!.toFixed(1)}
                      <span className="text-xs font-normal text-slate-500 ml-1">/ {report.maxMarks}</span>
                    </>
                  ) : (
                    <span className="text-base text-amber-600 dark:text-amber-400">Pending Teacher</span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300">Suggested Activity Share</p>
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
            {me.instructorFeedback && (
              <p className="text-xs text-slate-700 dark:text-slate-200 pt-3 border-t border-emerald-500/20">
                <span className="font-semibold">Teacher Feedback:</span> {me.instructorFeedback}
              </p>
            )}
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

          {isInstructor && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Load Grading Engine
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={selectedPresetId}
                  onChange={(e) => {
                    const id = e.target.value;
                    if (!id) return;
                    const found =
                      id === 'default'
                        ? DEFAULT_GRADING_ENGINE
                        : gradingEngines.find((eng) => eng.id === id);
                    if (found) handleLoadEnginePreset(found);
                  }}
                  className="flex-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="">Choose preset to load...</option>
                  <option value="default">
                    Default ({formatEngineWeightLine(DEFAULT_GRADING_ENGINE)})
                  </option>
                  {gradingEngines.map((eng) => (
                    <option key={eng.id} value={eng.id}>
                      {eng.name} ({formatEngineWeightLine(eng)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setSectionTab('engines')}
                  className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Manage
                </button>
              </div>
            </div>
          )}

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
                className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed ${
                  isInstructor ? 'focus:border-sky-500' : 'focus:border-emerald-500'
                }`}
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
                className={`w-full px-2.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed ${
                  isInstructor ? 'focus:border-sky-500' : 'focus:border-emerald-500'
                }`}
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
                &lt; {freeRiderThreshold}% of equal share ({freeRiderCutoffPct.toFixed(1)}%)
              </span>
            </div>
            <input
              type="range"
              min={20}
              max={85}
              step={5}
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
                {Math.round(weightSum) !== 100 && isInstructor && (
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

            <div
              className="w-full h-2 rounded-full overflow-hidden flex bg-slate-100 dark:bg-[#1c1c1f]"
              role="img"
              aria-label={`Weights: ${weights.proposals}% submissions, ${weights.commits}% approved, ${weights.reviews}% reviews, ${weights.consistency}% quality`}
            >
              {([
                { key: 'proposals', cls: 'bg-sky-500' },
                { key: 'commits', cls: 'bg-emerald-500' },
                { key: 'reviews', cls: 'bg-indigo-400' },
                { key: 'consistency', cls: 'bg-amber-400' },
              ] as const).map((seg) => {
                const val = Math.max(0, weights[seg.key]);
                const pct = weightSum > 0 ? (val / weightSum) * 100 : 25;
                if (pct <= 0) return null;
                return (
                  <div
                    key={seg.key}
                    className={`${seg.cls} transition-all duration-200`}
                    style={{ width: `${pct}%` }}
                  />
                );
              })}
            </div>

            {([
              { key: 'proposals', label: 'Submissions Created', hint: 'Reward initiative & authorship', dot: 'bg-sky-500' },
              { key: 'commits', label: 'Approved Impact', hint: 'Approved deliverables weighted by complexity', dot: 'bg-emerald-500' },
              { key: 'reviews', label: 'Peer Reviews Cast', hint: 'Reward active governance voting', dot: 'bg-indigo-400' },
              { key: 'consistency', label: 'Approval Quality', hint: 'Ratio of approved vs. rejected work', dot: 'bg-amber-400' },
            ] as const).map((slider) => (
              <div key={slider.key}>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="inline-flex items-center gap-2 text-slate-800 dark:text-slate-200 font-medium">
                    <span className={`w-2 h-2 rounded-full ${slider.dot}`} />
                    {slider.label}
                  </span>
                  <span className={`font-mono tabular-nums ${isInstructor ? 'text-sky-600 dark:text-sky-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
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
            <p className={`text-xs font-medium pt-2 ${isInstructor ? 'text-sky-600 dark:text-sky-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
              {statusMessage}
            </p>
          )}
          {!isInstructor && (
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-[#202023]/80">
              Student View (read-only): only the course teacher can award official final marks and configure rubric weights.
            </p>
          )}
        </div>

        {/* Individual Mark Distribution & Teacher Grading Table */}
        <div className="lg:col-span-7 min-w-0 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] flex flex-col">
          <div className="p-6 pb-4 border-b border-slate-100 dark:border-[#202023]/80 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {isInstructor ? 'Teacher Final Grading & Activity Breakdown' : 'Individual Activity & Official Final Marks'}
              </h2>
              <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1">
                {calculating
                  ? 'Recalculating...'
                  : `${gradedCount}/${report.members.length} graded (${gradedTotal.toFixed(1)} awarded)`}
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span title="Shows how evenly work is shared across the team: Balanced, Moderate, or Uneven.">
                  Work Split: {getWorkSplitLabel(report.giniCoefficient)}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {flaggedCount > 0 ? (
                <span className="inline-flex items-center gap-1 text-xs font-mono text-rose-600 dark:text-rose-400 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {flaggedCount} Free-Rider Flag{flaggedCount === 1 ? '' : 's'}
                </span>
              ) : (
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  Equal Baseline: {report.equalBaselinePercent.toFixed(1)}%
                </span>
              )}
            </div>
          </div>

          {isInstructor && report.members.length > 0 && (
            <div className="px-6 py-3 bg-sky-500/5 border-b border-slate-100 dark:border-[#202023]/80 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Only you (the teacher) can assign official final marks after inspecting submissions and AI checks.
              </p>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleApplySuggestedMarks}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-sky-500" />
                  Apply Suggested Marks
                </button>
                <button
                  type="button"
                  disabled={savingGrades}
                  onClick={() => void handlePublishFinalMarks()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {savingGrades ? 'Publishing...' : 'Publish Final Marks'}
                </button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-[#202023]/80 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-6 pr-3 font-medium">Student</th>
                  <th className="py-3 px-3 font-medium text-right">P / C / R</th>
                  <th className="py-3 px-3 font-medium text-right">Share</th>
                  <th className="py-3 px-3 font-medium text-right">Suggested</th>
                  <th className="py-3 pl-3 pr-6 font-medium text-right">Teacher Final Mark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#202023]/70">
                {report.members.map((m) => {
                  const isFreeRider =
                    report.totalActivityEvents > 0 && m.contributionPercent < freeRiderCutoffPct;
                  const isMe = m.uid === currentUid;
                  const draft = gradeDrafts[m.uid] || { finalMark: '', feedback: '' };
                  const hasOfficialGrade = m.instructorFinalMark !== undefined;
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
                            {isInstructor && (
                              <input
                                type="text"
                                maxLength={200}
                                value={draft.feedback}
                                onChange={(e) =>
                                  setGradeDrafts((prev) => ({
                                    ...prev,
                                    [m.uid]: {
                                      finalMark: prev[m.uid]?.finalMark ?? '',
                                      feedback: e.target.value,
                                    },
                                  }))
                                }
                                placeholder="Optional grade remark..."
                                className="mt-1.5 w-full px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-700 dark:text-slate-200 focus:outline-none focus:border-sky-500"
                              />
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {m.proposalsCreated} / {m.proposalsCommitted} / {m.reviewsCast}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-900 dark:text-white font-medium">
                        {m.contributionPercent.toFixed(1)}%
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {m.roundedMark.toFixed(1)}
                      </td>
                      <td className="py-3.5 pl-3 pr-6 text-right font-mono tabular-nums whitespace-nowrap">
                        {isInstructor ? (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={maxMarks}
                              step={0.5}
                              value={draft.finalMark}
                              placeholder="—"
                              onChange={(e) =>
                                setGradeDrafts((prev) => ({
                                  ...prev,
                                  [m.uid]: {
                                    finalMark: e.target.value,
                                    feedback: prev[m.uid]?.feedback ?? '',
                                  },
                                }))
                              }
                              className="w-20 px-2.5 py-1 text-right text-sm font-semibold rounded-md border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                            />
                            <span className="text-xs text-slate-400">/ {maxMarks}</span>
                          </div>
                        ) : hasOfficialGrade ? (
                          <div>
                            <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                              {m.instructorFinalMark!.toFixed(1)}
                            </span>
                            <span className="text-xs text-slate-400 ml-1">/ {report.maxMarks}</span>
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                            Pending Teacher
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {gradeStatusMessage && (
            <div className="px-6 py-3 border-t border-slate-100 dark:border-[#202023]/80 text-xs font-medium text-sky-600 dark:text-sky-400">
              {gradeStatusMessage}
            </div>
          )}

          <div className="mt-auto p-5 border-t border-slate-100 dark:border-[#202023]/80 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Suggested marks scale from {effectiveTeamScore !== undefined ? `your Team Score (${effectiveTeamScore.toFixed(1)} / ${maxMarks})` : `Max Marks (${maxMarks})`} using the selected equity curve, capped at {maxMarks}. Set a Team Evaluation Score below to tailor suggestions. Official Final Marks are issued exclusively by the course teacher.
          </div>
        </div>
      </div>

      {/* Instructor-Only Overall Evaluation (Dean & Department Staff removed) */}
      <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Award className={`w-4 h-4 ${isInstructor ? 'text-sky-500' : 'text-emerald-500'}`} />
              Course Instructor Final Evaluation
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Official overall team assessment and remarks recorded exclusively by the course teacher.
            </p>
          </div>
          <div className="text-right font-mono tabular-nums">
            <span className="text-2xl font-semibold text-slate-900 dark:text-white">
              {Number(instructorEval.score || 0).toFixed(1)}
            </span>
            <span className="text-xs text-slate-400 ml-1">/ {maxMarks}</span>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Instructor Name
            </label>
            <input
              type="text"
              maxLength={80}
              disabled={!isInstructor}
              value={instructorEval.evaluatorName}
              onChange={(e) =>
                setInstructorEval((prev) => ({ ...prev, evaluatorName: e.target.value }))
              }
              placeholder="Prof. / Instructor"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Team Evaluation Score (0 – {maxMarks})
            </label>
            <input
              type="number"
              min={0}
              max={maxMarks}
              step={0.5}
              disabled={!isInstructor}
              value={instructorEval.score}
              onChange={(e) =>
                setInstructorEval((prev) => ({
                  ...prev,
                  score: Math.max(0, Math.min(maxMarks, Number(e.target.value) || 0)),
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Instructor Evaluation Remarks
            </label>
            <input
              type="text"
              maxLength={1200}
              disabled={!isInstructor}
              value={instructorEval.remarks}
              onChange={(e) =>
                setInstructorEval((prev) => ({ ...prev, remarks: e.target.value }))
              }
              placeholder="Quality, concept accuracy, and final justification."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] disabled:opacity-60"
            />
          </div>
        </div>

        {isInstructor && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {evalFeedback ? (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {evalFeedback}
              </p>
            ) : (
              <span />
            )}
            <button
              type="button"
              disabled={savingEval}
              onClick={() => void handleSaveInstructorEval()}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 disabled:opacity-60 cursor-pointer"
            >
              {savingEval ? 'Saving...' : 'Save Instructor Evaluation'}
            </button>
          </div>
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
                Individual Contribution &amp; Teacher Final Marks
              </h3>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-300 text-slate-600">
                    <th className="py-2 pr-2">Rank</th>
                    <th className="py-2 px-2">Student</th>
                    <th className="py-2 px-2 text-right">P / C / R</th>
                    <th className="py-2 px-2 text-right">Share</th>
                    <th className="py-2 px-2 text-right">Suggested</th>
                    <th className="py-2 pl-2 text-right">Final Mark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {report.members.map((m) => (
                    <tr key={m.uid}>
                      <td className="py-2 pr-2 font-mono">#{m.rank}</td>
                      <td className="py-2 px-2 font-medium">
                        {m.displayName}
                        {m.instructorFeedback && (
                          <span className="block text-[11px] font-normal text-slate-500">
                            {m.instructorFeedback}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right font-mono">
                        {m.proposalsCreated} / {m.proposalsCommitted} / {m.reviewsCast}
                      </td>
                      <td className="py-2 px-2 text-right font-mono">
                        {m.contributionPercent.toFixed(1)}%
                      </td>
                      <td className="py-2 px-2 text-right font-mono text-slate-500">
                        {m.roundedMark.toFixed(1)}
                      </td>
                      <td className="py-2 pl-2 text-right font-mono font-semibold">
                        {m.instructorFinalMark !== undefined
                          ? `${m.instructorFinalMark.toFixed(1)} / ${report.maxMarks}`
                          : 'Pending Teacher'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mb-6">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                Course Instructor Evaluation
              </h3>
              <div className="border border-slate-200 rounded-lg p-3 flex items-start justify-between gap-4 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">
                    Instructor: {instructorEval.evaluatorName || workspace.instructorName}
                  </p>
                  {instructorEval.remarks && (
                    <p className="text-slate-700 mt-1">{instructorEval.remarks}</p>
                  )}
                </div>
                <span className="font-mono font-semibold whitespace-nowrap">
                  {Number(instructorEval.score || 0).toFixed(1)} / {maxMarks}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 pt-4 border-t border-slate-200">
              Weights: {report.weights.proposals.toFixed(0)}% proposals · {report.weights.commits.toFixed(0)}% commits · {report.weights.reviews.toFixed(0)}% reviews · {report.weights.consistency.toFixed(0)}% quality. Equity curve: {report.equityCurve}. Work split: {getWorkSplitLabel(report.giniCoefficient)}.
            </p>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
