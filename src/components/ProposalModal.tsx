import { FileText, Paperclip, Trash2, UploadCloud, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { CATEGORY_OPTIONS, formatFileSize, SUBJECT_DOMAINS } from '../lib/categories.ts';
import type { PendingAttachmentInput } from '../lib/groupwareService.ts';
import type { ChangeType, ElementCategory, ProjectElement, SubjectDomain } from '../lib/types.ts';

const MAX_ATTACHMENTS = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB max per uploaded document (chunked transparently in Firestore)
const ACCEPTED_TYPES =
  '.pdf,.doc,.docx,.txt,.md,.csv,.json,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,.webp';

interface ProposalModalProps {
  elements: ProjectElement[];
  defaultElement?: ProjectElement | null;
  subjectDomain?: SubjectDomain;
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
    isFinalSubmission: boolean;
    attachments: PendingAttachmentInput[];
  }) => Promise<void>;
}

const GROUPS: Array<'Documents & Writing' | 'Presentations, Design & Data'> = [
  'Documents & Writing',
  'Presentations, Design & Data',
];

function isTextFile(file: File): boolean {
  if (file.type.startsWith('text/')) return true;
  return /\.(txt|md|csv|json)$/i.test(file.name);
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}.`));
    reader.readAsText(file);
  });
}

export function ProposalModal({
  elements,
  defaultElement = null,
  subjectDomain = 'general',
  requiredApprovals,
  onClose,
  onSubmit,
}: ProposalModalProps) {
  const defaultCat =
    SUBJECT_DOMAINS.find((d) => d.value === subjectDomain)?.defaultCategory || 'research';

  const [changeType, setChangeType] = useState<ChangeType>(
    defaultElement ? 'modify' : elements.length > 0 ? 'modify' : 'create',
  );
  const [selectedId, setSelectedId] = useState<string>(defaultElement?.id || elements[0]?.id || '');
  const activeElement = changeType === 'create' ? null : elements.find((e) => e.id === selectedId) || null;

  const [elementTitle, setElementTitle] = useState(activeElement?.title || '');
  const [category, setCategory] = useState<ElementCategory>(activeElement?.category || defaultCat);
  const [title, setTitle] = useState('');
  const [rationale, setRationale] = useState('');
  const [proposedContent, setProposedContent] = useState(activeElement?.content || '');
  const [complexityWeight, setComplexityWeight] = useState(activeElement?.complexityWeight || 3);
  const [isFinalSubmission, setIsFinalSubmission] = useState(false);
  const [attachments, setAttachments] = useState<PendingAttachmentInput[]>([]);
  const [textPreviewByIdx, setTextPreviewByIdx] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const remaining = MAX_ATTACHMENTS - attachments.length;
    if (remaining <= 0) {
      setError(`You can attach up to ${MAX_ATTACHMENTS} supporting documents per proposal.`);
      e.target.value = '';
      return;
    }

    const picked = Array.from(fileList).slice(0, remaining);
    const nextAttachments: PendingAttachmentInput[] = [];
    const nextTexts: Record<number, string> = { ...textPreviewByIdx };

    for (const file of picked) {
      if (file.size === 0) {
        setError(`"${file.name}" is empty.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError(`"${file.name}" exceeds 5 MB. Please upload a file that is 5 MB or smaller.`);
        continue;
      }
      try {
        const dataUrl = await readAsDataUrl(file);
        const idx = attachments.length + nextAttachments.length;
        nextAttachments.push({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          dataUrl,
        });
        if (isTextFile(file)) {
          const text = await readAsText(file);
          nextTexts[idx] = text.slice(0, 4000);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : `Unable to attach ${file.name}.`);
      }
    }

    if (nextAttachments.length > 0) {
      setAttachments((prev) => [...prev, ...nextAttachments]);
      setTextPreviewByIdx(nextTexts);
    }
    e.target.value = '';
  };

  const handleRemoveAttachment = (index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
    setTextPreviewByIdx((prev) => {
      const updated: Record<number, string> = {};
      Object.entries(prev).forEach(([k, v]) => {
        const num = Number(k);
        if (num < index) updated[num] = v;
        else if (num > index) updated[num - 1] = v;
      });
      return updated;
    });
  };

  const handleInsertText = (index: number) => {
    const snippet = textPreviewByIdx[index];
    if (!snippet) return;
    setProposedContent((prev) => (prev.trim() ? `${prev.trim()}\n\n${snippet}` : snippet).slice(0, 4000));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const finalElementTitle =
      changeType === 'create' ? elementTitle.trim() : activeElement?.title || elementTitle.trim();
    if (finalElementTitle.length < 2) {
      setError('Specify a deliverable title (at least 2 characters).');
      return;
    }
    if (title.trim().length < 3) {
      setError('Proposal summary must be at least 3 characters.');
      return;
    }
    if (changeType !== 'delete' && proposedContent.trim().length < 3 && attachments.length === 0) {
      setError('Provide proposed content or attach a supporting document.');
      return;
    }
    setBusy(true);
    try {
      const contentFallback =
        changeType === 'delete'
          ? 'Archive deliverable pending team confirmation.'
          : proposedContent.trim() ||
            `Submitted supporting document(s): ${attachments.map((a) => a.fileName).join(', ')}`;

      await onSubmit({
        targetElement: activeElement,
        changeType,
        elementTitle: finalElementTitle,
        category,
        title: title.trim(),
        rationale: rationale.trim(),
        proposedContent: contentFallback,
        complexityWeight,
        isFinalSubmission,
        attachments,
      });
      onClose();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Unable to submit proposal.';
      if (raw.startsWith('{') && raw.includes('Missing or insufficient permissions')) {
        setError('Permission denied submitting proposal. Confirm your email is verified and you belong to this workspace.');
      } else {
        setError(raw);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
        <div className="flex items-start justify-between mb-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Submit Deliverable for Review
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Submissions gather peer review ({requiredApprovals} approval{requiredApprovals === 1 ? '' : 's'} target) and wait for your instructor&apos;s approval before publishing to Master Deliverables.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0a0a0b]">
            {(['modify', 'create', 'delete'] as ChangeType[]).map((t) => (
              <button
                key={t}
                type="button"
                disabled={t !== 'create' && elements.length === 0}
                onClick={() => handleTypeSwitch(t)}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  changeType === t
                    ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t === 'create'
                  ? 'New Deliverable'
                  : t === 'modify'
                    ? 'Update Deliverable'
                    : 'Archive Deliverable'}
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
                  placeholder="Literature Review, Lab Findings, or Research Report"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              ) : (
                <select
                  value={selectedId}
                  onChange={(e) => handleSelectChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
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
                Deliverable Type
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ElementCategory)}
                className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              >
                {GROUPS.map((group) => (
                  <optgroup key={group} label={group}>
                    {CATEGORY_OPTIONS.filter((c) => c.group === group).map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </optgroup>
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
                placeholder="Update findings section with verified survey data"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Impact Weight
              </label>
              <select
                value={complexityWeight}
                onChange={(e) => setComplexityWeight(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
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
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
            />
          </div>

          {changeType !== 'delete' && (
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Deliverable Content / Written Summary
              </label>
              <textarea
                rows={5}
                maxLength={4000}
                value={proposedContent}
                onChange={(e) => setProposedContent(e.target.value)}
                placeholder="Write your essay section, lab findings, case study summary, or deliverable notes (or attach documents below)."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 leading-relaxed"
              />
            </div>
          )}

          {/* Supporting Document Uploader */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                <Paperclip className="w-3.5 h-3.5" />
                Supporting Documents (optional · up to {MAX_ATTACHMENTS} files, 5 MB each)
              </label>
              <span className="font-mono text-[11px] text-slate-400">
                {attachments.length} / {MAX_ATTACHMENTS}
              </span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_TYPES}
              onChange={(e) => void handleFilesSelected(e)}
              className="hidden"
            />

            <button
              type="button"
              disabled={attachments.length >= MAX_ATTACHMENTS}
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 text-xs font-medium rounded-lg border border-dashed border-slate-300 dark:border-[#2a2a2d] bg-slate-50/70 dark:bg-[#0a0a0b] text-slate-600 dark:text-slate-300 hover:border-sky-500 hover:text-sky-600 dark:hover:text-sky-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <UploadCloud className="w-4 h-4" />
              Attach PDF, Word, Slides, Spreadsheet, Text, CSV, or Image
            </button>

            {attachments.length > 0 && (
              <div className="mt-2.5 divide-y divide-slate-100 dark:divide-[#202023]/80 rounded-lg border border-slate-200 dark:border-[#202023] bg-slate-50/50 dark:bg-[#0a0a0b]">
                {attachments.map((att, idx) => (
                  <div key={`${att.fileName}-${idx}`} className="px-3 py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-sky-500 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                          {att.fileName}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {formatFileSize(att.sizeBytes)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {textPreviewByIdx[idx] && changeType !== 'delete' && (
                        <button
                          type="button"
                          onClick={() => handleInsertText(idx)}
                          className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
                        >
                          Insert Text
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(idx)}
                        aria-label={`Remove ${att.fileName}`}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50/70 dark:bg-[#0a0a0b] cursor-pointer">
            <input
              type="checkbox"
              checked={isFinalSubmission}
              onChange={(e) => setIsFinalSubmission(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-sky-500 focus:ring-sky-500"
            />
            <div>
              <span className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
                Mark as Final Submission
              </span>
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Alerts your instructor immediately that this deliverable is a final project submission ready for evaluation.
              </span>
            </div>
          </label>

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {busy ? 'Submitting...' : 'Submit Deliverable'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
