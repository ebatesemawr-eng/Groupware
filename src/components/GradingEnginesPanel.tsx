import {
  Check,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  createGradingEngine,
  DEFAULT_GRADING_ENGINE,
  deleteGradingEngine,
  formatEquityCurveLabel,
  formatQuorumModeLabel,
  getNextCustomEngineName,
  normalizeRubricWeights,
  updateGradingEngine,
} from '../lib/gradingEngineService.ts';
import type {
  EquityCurve,
  GradingEngine,
  QuorumMode,
  RubricWeights,
} from '../lib/types.ts';

interface GradingEnginesPanelProps {
  ownerUid: string;
  engines: GradingEngine[];
  activeWorkspaceTitle?: string;
  onApplyEngine?: (engine: GradingEngine) => Promise<void> | void;
  onToast?: (msg: string) => void;
  compactHeader?: boolean;
}

const PILLARS: Array<{
  key: keyof RubricWeights;
  field: 'weightProposals' | 'weightCommits' | 'weightReviews' | 'weightConsistency';
  label: string;
  shortLabel: string;
  hint: string;
  barClass: string;
  dotClass: string;
}> = [
  {
    key: 'proposals',
    field: 'weightProposals',
    label: 'Submissions Created',
    shortLabel: 'Submissions',
    hint: 'Initiative and authorship volume',
    barClass: 'bg-sky-500',
    dotClass: 'bg-sky-500',
  },
  {
    key: 'commits',
    field: 'weightCommits',
    label: 'Approved Impact',
    shortLabel: 'Approved',
    hint: 'Peer-approved work weighted by complexity',
    barClass: 'bg-emerald-500',
    dotClass: 'bg-emerald-500',
  },
  {
    key: 'reviews',
    field: 'weightReviews',
    label: 'Peer Reviews Cast',
    shortLabel: 'Reviews',
    hint: 'Active participation in quorum voting',
    barClass: 'bg-indigo-400',
    dotClass: 'bg-indigo-400',
  },
  {
    key: 'consistency',
    field: 'weightConsistency',
    label: 'Approval Quality',
    shortLabel: 'Quality',
    hint: 'Ratio of approved versus rejected work',
    barClass: 'bg-amber-400',
    dotClass: 'bg-amber-400',
  },
];

function WeightAllocationBar({
  weights,
  heightClass = 'h-2',
}: {
  weights: RubricWeights;
  heightClass?: string;
}) {
  const sum = weights.proposals + weights.commits + weights.reviews + weights.consistency;
  const safeTotal = sum > 0 ? sum : 100;
  return (
    <div
      className={`w-full ${heightClass} rounded-full overflow-hidden flex bg-slate-100 dark:bg-[#1c1c1f]`}
      role="img"
      aria-label={`Weights: ${weights.proposals}% submissions, ${weights.commits}% approved, ${weights.reviews}% reviews, ${weights.consistency}% quality`}
    >
      {PILLARS.map((p) => {
        const val = Math.max(0, weights[p.key]);
        const pct = (val / safeTotal) * 100;
        if (pct <= 0) return null;
        return (
          <div
            key={p.key}
            className={`${p.barClass} transition-all duration-200 first:rounded-l-full last:rounded-r-full`}
            style={{ width: `${pct}%` }}
            title={`${p.label}: ${val}%`}
          />
        );
      })}
    </div>
  );
}

interface EngineEditorModalProps {
  open: boolean;
  editingEngine: GradingEngine | null;
  suggestedName: string;
  busy: boolean;
  onClose: () => void;
  onSave: (payload: {
    name: string;
    description: string;
    maxMarks: number;
    weights: RubricWeights;
    equityCurve: EquityCurve;
    quorumMode: QuorumMode;
    freeRiderThreshold: number;
  }) => Promise<void>;
}

function EngineEditorModal({
  open,
  editingEngine,
  suggestedName,
  busy,
  onClose,
  onSave,
}: EngineEditorModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [maxMarks, setMaxMarks] = useState(50);
  const [weights, setWeights] = useState<RubricWeights>({
    proposals: 40,
    commits: 25,
    reviews: 25,
    consistency: 10,
  });
  const [equityCurve, setEquityCurve] = useState<EquityCurve>('linear');
  const [quorumMode, setQuorumMode] = useState<QuorumMode>('strict_majority');
  const [freeRiderThreshold, setFreeRiderThreshold] = useState(15);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingEngine) {
      setName(editingEngine.name);
      setDescription(editingEngine.description || '');
      setMaxMarks(editingEngine.maxMarks);
      setWeights({
        proposals: editingEngine.weightProposals,
        commits: editingEngine.weightCommits,
        reviews: editingEngine.weightReviews,
        consistency: editingEngine.weightConsistency,
      });
      setEquityCurve(editingEngine.equityCurve);
      setQuorumMode(editingEngine.quorumMode);
      setFreeRiderThreshold(editingEngine.freeRiderThreshold);
    } else {
      setName('');
      setDescription('');
      setMaxMarks(50);
      setWeights({ proposals: 40, commits: 25, reviews: 25, consistency: 10 });
      setEquityCurve('linear');
      setQuorumMode('strict_majority');
      setFreeRiderThreshold(15);
    }
  }, [open, editingEngine]);

  if (!open) return null;

  const weightSum = weights.proposals + weights.commits + weights.reviews + weights.consistency;
  const resolvedPreviewName = name.trim() || (editingEngine ? editingEngine.name : suggestedName);

  const handleNormalize = () => {
    setWeights(normalizeRubricWeights(weights));
    setError(null);
  };

  const handleResetDefaults = () => {
    setMaxMarks(50);
    setWeights({ proposals: 40, commits: 25, reviews: 25, consistency: 10 });
    setEquityCurve('linear');
    setQuorumMode('strict_majority');
    setFreeRiderThreshold(15);
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const safeMax = Math.max(1, Math.min(1000, Math.round(Number(maxMarks) || 50)));
    const finalWeights =
      Math.round(weightSum) === 100 ? weights : normalizeRubricWeights(weights);

    try {
      await onSave({
        name: name.trim(),
        description: description.trim(),
        maxMarks: safeMax,
        weights: finalWeights,
        equityCurve,
        quorumMode,
        freeRiderThreshold,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save grading engine.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/70 backdrop-blur-sm">
      <div className="w-full sm:max-w-2xl rounded-t-[18px] sm:rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] flex flex-col max-h-[92vh] overflow-hidden shadow-2xl">
        <div className="px-6 py-5 border-b border-slate-200 dark:border-[#2a2a2d] flex items-start justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
              {editingEngine ? `Edit ${editingEngine.name}` : 'New Grading Engine'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Configure reusable pillar weights, equity curve, and quorum rules for any class task.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 px-6 py-5 space-y-6">
          {/* Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Engine Name <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                type="text"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={editingEngine ? editingEngine.name : `Leave blank for ${suggestedName}`}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                Will be saved as <span className="font-mono font-medium text-slate-700 dark:text-slate-200">{resolvedPreviewName}</span>
              </p>
            </div>
            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Description <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                type="text"
                maxLength={300}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Heavy emphasis on peer review and quality"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          {/* Formula Parameters */}
          <div className="pt-5 border-t border-slate-100 dark:border-[#202023] space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Scoring Parameters
              </h3>
              <button
                type="button"
                onClick={handleResetDefaults}
                className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset defaults
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Default Max Marks
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={maxMarks}
                  onChange={(e) =>
                    setMaxMarks(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Quorum Rule
                </label>
                <select
                  value={quorumMode}
                  onChange={(e) => setQuorumMode(e.target.value as QuorumMode)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="strict_majority">Strict Majority</option>
                  <option value="two_thirds">Two-Thirds</option>
                  <option value="unanimous">Unanimous</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-600 dark:text-slate-400">
                    Free-Rider Flag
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
                  value={freeRiderThreshold}
                  onChange={(e) => setFreeRiderThreshold(Number(e.target.value))}
                  className="w-full gw-slider mt-2"
                />
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                Equity Distribution Curve
              </p>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0a0a0b]">
                {([
                  { key: 'linear', label: 'Linear Merit' },
                  { key: 'dampened', label: 'Dampened' },
                  { key: 'tiered', label: 'Tiered Floor' },
                ] as const).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setEquityCurve(item.key)}
                    className={`py-2 px-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      equityCurve === item.key
                        ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Weight Allocation */}
          <div className="pt-5 border-t border-slate-100 dark:border-[#202023] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Pillar Weight Allocation
              </h3>
              <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                <span
                  className={
                    Math.round(weightSum) === 100
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }
                >
                  Total {Math.round(weightSum)}%
                </span>
                {Math.round(weightSum) !== 100 && (
                  <button
                    type="button"
                    onClick={handleNormalize}
                    className="font-sans font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    Normalize to 100%
                  </button>
                )}
              </div>
            </div>

            <WeightAllocationBar weights={weights} heightClass="h-2.5" />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 pt-1">
              {PILLARS.map((p) => (
                <div key={p.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                      <span className={`w-2 h-2 rounded-full ${p.dotClass}`} />
                      {p.label}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {weights[p.key]}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={weights[p.key]}
                    onChange={(e) =>
                      setWeights((prev) => ({ ...prev, [p.key]: Number(e.target.value) }))
                    }
                    className="w-full gw-slider"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{p.hint}</p>
                </div>
              ))}
            </div>

            {Math.round(weightSum) !== 100 && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                Weights will be automatically normalized to 100% when saved.
              </p>
            )}
          </div>

          {error && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100 dark:border-[#202023]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {busy
                ? 'Saving...'
                : editingEngine
                  ? 'Save Changes'
                  : `Create ${resolvedPreviewName}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function GradingEnginesPanel({
  ownerUid,
  engines,
  activeWorkspaceTitle,
  onApplyEngine,
  onToast,
  compactHeader = false,
}: GradingEnginesPanelProps) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEngine, setEditingEngine] = useState<GradingEngine | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [appliedId, setAppliedId] = useState<string | null>(null);

  const suggestedName = getNextCustomEngineName(engines);

  const handleOpenCreate = () => {
    setEditingEngine(null);
    setEditorOpen(true);
  };

  const handleOpenEdit = (engine: GradingEngine) => {
    setEditingEngine(engine);
    setEditorOpen(true);
  };

  const handleSave = async (payload: {
    name: string;
    description: string;
    maxMarks: number;
    weights: RubricWeights;
    equityCurve: EquityCurve;
    quorumMode: QuorumMode;
    freeRiderThreshold: number;
  }) => {
    setBusy(true);
    try {
      if (editingEngine) {
        await updateGradingEngine(
          editingEngine.id,
          { ownerUid, ...payload },
          editingEngine.name,
        );
        onToast?.(`Updated grading engine "${payload.name || editingEngine.name}".`);
      } else {
        const created = await createGradingEngine({ ownerUid, ...payload }, engines);
        onToast?.(`Created grading engine "${created.name}".`);
      }
      setEditorOpen(false);
      setEditingEngine(null);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (engine: GradingEngine) => {
    setBusy(true);
    try {
      await deleteGradingEngine(ownerUid, engine.id);
      setConfirmDeleteId(null);
      onToast?.(`Deleted grading engine "${engine.name}".`);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Unable to delete grading engine.');
    } finally {
      setBusy(false);
    }
  };

  const handleApply = async (engine: GradingEngine) => {
    if (!onApplyEngine) return;
    setBusy(true);
    try {
      await onApplyEngine(engine);
      setAppliedId(engine.id);
      setTimeout(() => setAppliedId((cur) => (cur === engine.id ? null : cur)), 1800);
    } finally {
      setBusy(false);
    }
  };

  const renderCard = (engine: GradingEngine, isBuiltIn: boolean) => {
    const weights: RubricWeights = {
      proposals: engine.weightProposals,
      commits: engine.weightCommits,
      reviews: engine.weightReviews,
      consistency: engine.weightConsistency,
    };
    const isConfirmingDelete = confirmDeleteId === engine.id;
    const isJustApplied = appliedId === engine.id;

    return (
      <article
        key={engine.id}
        className={`rounded-xl border bg-white dark:bg-[#141416] p-6 flex flex-col justify-between gap-5 transition-colors ${
          isBuiltIn
            ? 'border-slate-200 dark:border-[#2a2a2d]'
            : 'border-slate-200 dark:border-[#2a2a2d] hover:border-sky-500/40'
        }`}
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1">
                {isBuiltIn ? 'System Baseline' : 'Custom Engine'}
              </p>
              <h3 className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-white truncate">
                {engine.name}
              </h3>
              {engine.description && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed line-clamp-2">
                  {engine.description}
                </p>
              )}
            </div>
            <div className="text-right shrink-0">
              <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-white leading-none">
                {engine.maxMarks}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">max marks</p>
            </div>
          </div>

          <div className="space-y-2.5">
            <WeightAllocationBar weights={weights} />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
              {PILLARS.map((p) => (
                <div key={p.key} className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${p.dotClass}`} />
                    <span className="truncate">{p.shortLabel}</span>
                  </div>
                  <p className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white mt-0.5 pl-3">
                    {weights[p.key]}%
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-[#202023] flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span>{formatEquityCurveLabel(engine.equityCurve)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatQuorumModeLabel(engine.quorumMode)}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Flag &lt; {engine.freeRiderThreshold}%</span>
          </div>
        </div>

        {isConfirmingDelete ? (
          <div className="pt-3 border-t border-rose-500/25 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-rose-600 dark:text-rose-400 font-medium">
              Delete &ldquo;{engine.name}&rdquo;?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDelete(engine)}
                className="px-3 py-1.5 rounded-md bg-rose-500 text-white font-semibold hover:bg-rose-400 disabled:opacity-60 cursor-pointer"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="pt-3 border-t border-slate-100 dark:border-[#202023] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {!isBuiltIn && (
                <>
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(engine)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(engine.id)}
                    aria-label={`Delete ${engine.name}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              {isBuiltIn && (
                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                  Fallback when no engine is selected
                </span>
              )}
            </div>

            {onApplyEngine && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApply(engine)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-60 ${
                  isJustApplied
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                }`}
              >
                {isJustApplied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Loaded
                  </>
                ) : (
                  'Load into Team'
                )}
              </button>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          {compactHeader ? (
            <h2 className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
              Grading Engine Library
            </h2>
          ) : (
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Grading Engines
            </h1>
          )}
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Build reusable scoring formulas with custom weights and equity curves. Leave the name blank to automatically label them{' '}
            <span className="font-mono text-xs text-slate-700 dark:text-slate-300">Custom A</span>,{' '}
            <span className="font-mono text-xs text-slate-700 dark:text-slate-300">Custom B</span>, and choose any engine when creating or editing tasks.
            {activeWorkspaceTitle ? ` Load any formula straight into ${activeWorkspaceTitle}.` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Grading Engine
        </button>
      </div>

      {/* Legend Bar */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pb-4 border-b border-slate-200 dark:border-[#2a2a2d] text-xs text-slate-500 dark:text-slate-400">
        <span className="font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
          <SlidersHorizontal className="w-3.5 h-3.5 text-sky-500" />
          {engines.length + 1} available ({engines.length} custom)
        </span>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {PILLARS.map((p) => (
            <span key={p.key} className="inline-flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${p.dotClass}`} />
              {p.label}
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {renderCard(DEFAULT_GRADING_ENGINE, true)}
        {engines.map((engine) => renderCard(engine, false))}

        {/* Clean Empty/Create Slot */}
        <button
          type="button"
          onClick={handleOpenCreate}
          className="rounded-xl border border-dashed border-slate-300 dark:border-[#2a2a2d] bg-slate-50/50 dark:bg-[#0e0e10] p-6 flex flex-col items-center justify-center text-center gap-2 min-h-[210px] hover:border-sky-500/60 hover:bg-sky-500/5 transition-colors cursor-pointer group"
        >
          <div className="w-10 h-10 rounded-full border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] flex items-center justify-center group-hover:border-sky-500/50 transition-colors">
            <Plus className="w-4 h-4 text-slate-500 group-hover:text-sky-500 transition-colors" />
          </div>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            Create Grading Engine
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
            Give it a custom name or leave blank to create{' '}
            <span className="font-mono text-slate-700 dark:text-slate-300">{suggestedName}</span>.
          </p>
        </button>
      </div>

      <EngineEditorModal
        open={editorOpen}
        editingEngine={editingEngine}
        suggestedName={suggestedName}
        busy={busy}
        onClose={() => {
          setEditorOpen(false);
          setEditingEngine(null);
        }}
        onSave={handleSave}
      />
    </div>
  );
}
