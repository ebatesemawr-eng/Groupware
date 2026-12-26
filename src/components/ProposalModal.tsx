import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ChangeType, ElementCategory, ProjectElement } from '../lib/types.ts';

interface ProposalModalProps {
  elements: ProjectElement[];
  defaultElement?: ProjectElement | null;
  requiredApprovals: number;
  onClose: () => void;
  onSubmit: (payload: {
    targetElement: ProjectElement | null;
    changeType: ChangeType;
    elementTitle: string;
    category: ElementCategory;
    title: string;
    rationale: string;
    proposedContent: string;
    complexityWeight: number;
  }) => Promise<void>;
}

const CATEGORIES: ElementCategory[] = [
  'architecture',
  'backend',
  'frontend',
  'database',
  'security',
  'documentation',
];

export function ProposalModal({
  elements,
  defaultElement = null,
  requiredApprovals,
  onClose,
  onSubmit,
}: ProposalModalProps) {
  const [changeType, setChangeType] = useState<ChangeType>(defaultElement ? 'modify' : elements.length > 0 ? 'modify' : 'create');
  const [selectedId, setSelectedId] = useState<string>(defaultElement?.id || elements[0]?.id || '');
  const activeElement = changeType === 'create' ? null : elements.find((e) => e.id === selectedId) || null;

  const [elementTitle, setElementTitle] = useState(activeElement?.title || '');
  const [category, setCategory] = useState<ElementCategory>(activeElement?.category || 'backend');
  const [title, setTitle] = useState('');
  const [rationale, setRationale] = useState('');
  const [proposedContent, setProposedContent] = useState(activeElement?.content || '');
  const [complexityWeight, setComplexityWeight] = useState(activeElement?.complexityWeight || 3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSelectChange = (id: string) => {
    setSelectedId(id);
    const el = elements.find((item) => item.id === id);
    if (el) {
      setElementTitle(el.title);
      setCategory(el.category);
      setProposedContent(el.content);
      setComplexityWeight(el.complexityWeight);
    }
  };

  const handleTypeSwitch = (nextType: ChangeType) => {
    setChangeType(nextType);
    if (nextType === 'create') {
      setElementTitle('');
      setProposedContent('');
    } else if (elements[0]) {
      handleSelectChange(selectedId || elements[0].id);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const finalElementTitle = changeType === 'create' ? elementTitle.trim() : activeElement?.title || elementTitle.trim();
    if (finalElementTitle.length < 2) {
      setError('Specify a deliverable title (at least 2 characters).');
      return;
    }
    if (title.trim().length < 3) {
      setError('Proposal summary must be at least 3 characters.');
      return;
    }
    if (changeType !== 'delete' && proposedContent.trim().length < 3) {
      setError('Provide the proposed content for review.');
      return;
    }
    setBusy(true);
    try {
      await onSubmit({
        targetElement: activeElement,
        changeType,
        elementTitle: finalElementTitle,
        category,
        title: title.trim(),
        rationale: rationale.trim(),
        proposedContent: changeType === 'delete' ? 'Archive deliverable pending team confirmation.' : proposedContent.trim(),
        complexityWeight,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit proposal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-6">
        <div className="flex items-start justify-between mb-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Submit Proposal for Peer Review
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Changes stay pending until {requiredApprovals} team approval{requiredApprovals === 1 ? '' : 's'} commit them to the master database.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#070B12]">
            {(['modify', 'create', 'delete'] as ChangeType[]).map((t) => (
              <button
                key={t}
                type="button"
                disabled={t !== 'create' && elements.length === 0}
                onClick={() => handleTypeSwitch(t)}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  changeType === t
                    ? 'bg-white dark:bg-[#162033] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t} Element
              </button>
            ))}
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                {changeType === 'create' ? 'New Deliverable Title' : 'Target Deliverable'}
              </label>
              {changeType === 'create' ? (
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={elementTitle}
                  onChange={(e) => setElementTitle(e.target.value)}
                  placeholder="API Rate Limiting Specification"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              ) : (
                <select
                  value={selectedId}
                  onChange={(e) => handleSelectChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  {elements.map((el) => (
                    <option key={el.id} value={el.id}>
                      {el.title} (v{el.version})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ElementCategory)}
                className="w-full px-2.5 py-2 text-sm capitalize rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid sm:grid-cols-4 gap-3">
            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Proposal Summary
              </label>
              <input
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Add token bucket throttling for public endpoints"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Impact Weight
              </label>
              <select
                value={complexityWeight}
                onChange={(e) => setComplexityWeight(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              >
                {[1, 2, 3, 4, 5].map((w) => (
                  <option key={w} value={w}>
                    Weight {w}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Rationale
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              placeholder="Explain why this change improves the deliverable so reviewers can evaluate fairly."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
            />
          </div>

          {changeType !== 'delete' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Proposed Deliverable Content
              </label>
              <textarea
                rows={5}
                required
                maxLength={4000}
                value={proposedContent}
                onChange={(e) => setProposedContent(e.target.value)}
                placeholder="Write the updated specification, contract, or architecture decision."
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 leading-relaxed"
              />
            </div>
          )}

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {busy ? 'Submitting...' : 'Submit Proposal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
