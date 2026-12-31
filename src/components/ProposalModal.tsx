import { ClipboardList, FileText, Paperclip, Trash2, UploadCloud, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { CATEGORY_OPTIONS, formatFileSize, SUBJECT_DOMAINS } from '../lib/categories.ts';
import type { PendingAttachmentInput } from '../lib/groupwareService.ts';
import type { ChangeType, ClassTask, ElementCategory, ProjectElement, SubjectDomain } from '../lib/types.ts';

const MAX_ATTACHMENTS = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB max per uploaded document (chunked transparently in Firestore)
const ACCEPTED_TYPES =
  '.pdf,.doc,.docx,.txt,.md,.csv,.json,.ppt,.pptx,.xls,.xlsx,.png,.jpg,.jpeg,.webp';

interface ProposalModalProps {
  elements?: ProjectElement[];
  tasks?: ClassTask[];
  defaultTaskId?: string;
  defaultElement?: ProjectElement | null;
  mode?: ChangeType;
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
    taskId?: string;
    taskTitle?: string;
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
  tasks = [],
  defaultTaskId,
  defaultElement = null,
  mode,
  subjectDomain = 'general',
  requiredApprovals,
  onClose,
  onSubmit,
}: ProposalModalProps) {
  const defaultCat =
    SUBJECT_DOMAINS.find((d) => d.value === subjectDomain)?.defaultCategory || 'research';

  const changeType: ChangeType = defaultElement
    ? mode === 'delete'
      ? 'delete'
      : 'modify'
    : 'create';
  const activeElement = changeType === 'create' ? null : defaultElement;

  const initialTaskId = (() => {
    const candidate = defaultTaskId || activeElement?.taskId || '';
    if (candidate && tasks.some((t) => t.id === candidate)) return candidate;
    if (changeType === 'create' && tasks.length === 1) return tasks[0].id;
    if (changeType === 'modify' && tasks.length > 0 && !activeElement?.taskId) return 'general';
    return '';
  })();

  const [selectedTaskId, setSelectedTaskId] = useState(initialTaskId);
  const [elementTitle, setElementTitle] = useState(activeElement?.title || '');
  const [category, setCategory] = useState<ElementCategory>(activeElement?.category || defaultCat);
  const [title, setTitle] = useState('');
  const [rationale, setRationale] = useState('');
  const [proposedContent, setProposedContent] = useState(
    changeType === 'modify' ? activeElement?.content || '' : '',
  );
  const [complexityWeight, setComplexityWeight] = useState(activeElement?.complexityWeight || 3);
  const [attachments, setAttachments] = useState<PendingAttachmentInput[]>([]);
  const [textPreviewByIdx, setTextPreviewByIdx] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedTask =
    selectedTaskId && selectedTaskId !== 'general'
      ? tasks.find((t) => t.id === selectedTaskId) || null
      : null;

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
    if (tasks.length > 0 && changeType === 'create' && !selectedTaskId) {
      setError('Please choose which class task you are submitting for.');
      return;
    }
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

      const resolvedTaskId =
        changeType === 'delete'
          ? activeElement?.taskId
          : selectedTask?.id;
      const resolvedTaskTitle =
        changeType === 'delete'
          ? activeElement?.taskTitle
          : selectedTask?.title;

      await onSubmit({
        targetElement: activeElement,
        changeType,
        elementTitle: finalElementTitle,
        category,
        title: title.trim(),
        rationale: rationale.trim(),
        proposedContent: contentFallback,
        complexityWeight,
        isFinalSubmission: false,
        taskId: resolvedTaskId,
        taskTitle: resolvedTaskTitle,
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
              {changeType === 'create'
                ? 'Submit New Deliverable'
                : changeType === 'modify'
                  ? 'Propose Update'
                  : 'Propose Archive'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {changeType === 'delete'
                ? `Your team must approve (${requiredApprovals} approval${requiredApprovals === 1 ? '' : 's'} required) before archiving this Master Deliverable. Its history stays safe in the Audit Ledger.`
                : `Your team reviews and votes Approve or Reject (${requiredApprovals} approval${requiredApprovals === 1 ? '' : 's'} required). Approved work publishes automatically to Master Deliverables for your instructor to review.`}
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
          {changeType !== 'delete' && tasks.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50/70 dark:bg-[#0a0a0b] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <ClipboardList className="w-3.5 h-3.5 text-emerald-500" />
                  Submitting For Task
                </label>
                <span className="text-[11px] font-mono text-slate-400">
                  {tasks.length} class task{tasks.length === 1 ? '' : 's'}
                </span>
              </div>
              <select
                value={selectedTaskId}
                onChange={(e) => setSelectedTaskId(e.target.value)}
                required={changeType === 'create'}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="">-- Choose a class task --</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} · {t.maxMarks} marks{t.dueDate ? ` · Due ${t.dueDate}` : ''}
                  </option>
                ))}
                <option value="general">General workspace deliverable (no specific task)</option>
              </select>
              {selectedTask && (
                <div className="text-xs text-slate-600 dark:text-slate-400 pt-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                    <span>{selectedTask.maxMarks} max marks</span>
                    {selectedTask.dueDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Due {selectedTask.dueDate}</span>
                      </>
                    )}
                  </div>
                  {selectedTask.description && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {selectedTask.description}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {changeType === 'create' ? (
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Deliverable Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={elementTitle}
                  onChange={(e) => setElementTitle(e.target.value)}
                  placeholder="Literature Review, Lab Findings, or Research Report"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Deliverable Type
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ElementCategory)}
                  className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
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
          ) : (
            <div
              className={`rounded-lg border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                changeType === 'delete'
                  ? 'border-amber-500/30 bg-amber-500/10'
                  : 'border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b]'
              }`}
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {changeType === 'delete' ? 'Archiving Master Deliverable' : 'Updating Master Deliverable'}
                </p>
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {activeElement?.title}
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 shrink-0">
                v{activeElement?.version}
              </span>
            </div>
          )}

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
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Impact Weight
              </label>
              <select
                value={complexityWeight}
                onChange={(e) => setComplexityWeight(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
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
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 resize-none"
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
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 leading-relaxed"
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
              className="w-full flex items-center justify-center gap-2 px-4 py-3 text-xs font-semibold rounded-lg border border-dashed border-slate-300 dark:border-[#2a2a2d] bg-slate-50/70 dark:bg-[#0a0a0b] text-slate-600 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <UploadCloud className="w-4 h-4" />
              Attach PDF, Word, Slides, Spreadsheet, Text, CSV, or Image
            </button>

            {attachments.length > 0 && (
              <div className="mt-2.5 divide-y divide-slate-100 dark:divide-[#202023]/80 rounded-lg border border-slate-200 dark:border-[#202023] bg-slate-50/50 dark:bg-[#0a0a0b]">
                {attachments.map((att, idx) => (
                  <div key={`${att.fileName}-${idx}`} className="px-3 py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-emerald-500 shrink-0" />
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
                          className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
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

          {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`px-4 py-2 text-xs font-semibold rounded-lg disabled:opacity-60 transition-colors cursor-pointer ${
                changeType === 'delete'
                  ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              {busy
                ? 'Submitting...'
                : changeType === 'create'
                  ? 'Submit Deliverable'
                  : changeType === 'modify'
                    ? 'Submit Update'
                    : 'Submit Archive Request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
