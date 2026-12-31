import { Paperclip, Trash2, UploadCloud, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  readFileAsDataUrl,
  type PendingTaskFile,
} from '../../lib/taskQuestionService.ts';
import {
  DEFAULT_GRADING_ENGINE,
  formatEngineWeightLine,
  formatEquityCurveLabel,
  formatQuorumModeLabel,
} from '../../lib/gradingEngineService.ts';
import type {
  ClassRecord,
  ClassTask,
  GradingEngine,
  TaskGroupLayout,
  TaskQuestionMode,
} from '../../lib/types.ts';
import { isDeadlineInPast, SmartDeadlinePicker } from './SmartDeadlinePicker.tsx';

export interface TaskFormSubmitValues {
  title: string;
  description: string;
  maxMarks: number;
  dueDate: string;
  groupLayout: TaskGroupLayout;
  minGroupSize: number;
  maxGroupSize: number | null;
  allowStudentCreateGroup: boolean;
  questionMode: TaskQuestionMode;
  sharedQuestionTitle: string;
  sharedQuestionBody: string;
  sharedAttachmentFile: PendingTaskFile | null;
  removeSharedAttachment: boolean;
  gradingEngineId: string;
  openGroupBuilderAfter: boolean;
  openQuestionsAfter: boolean;
}

interface TaskFormModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  activeClass: ClassRecord;
  teamsCount: number;
  unassignedCount: number;
  gradingEngines?: GradingEngine[];
  initialTask?: ClassTask | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (values: TaskFormSubmitValues) => Promise<void>;
  onError: (msg: string) => void;
}

export function TaskFormModal({
  open,
  mode,
  activeClass,
  teamsCount,
  unassignedCount,
  gradingEngines = [],
  initialTask,
  busy,
  onClose,
  onSubmit,
  onError,
}: TaskFormModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [maxMarks, setMaxMarks] = useState(50);
  const [dueDate, setDueDate] = useState('');
  const [gradingEngineId, setGradingEngineId] = useState<string>('default');
  const [groupLayout, setGroupLayout] = useState<TaskGroupLayout>('custom_layout');
  const [minGroupSize, setMinGroupSize] = useState('2');
  const [maxGroupSize, setMaxGroupSize] = useState('');
  const [allowStudentCreate, setAllowStudentCreate] = useState(true);
  const [questionMode, setQuestionMode] = useState<TaskQuestionMode>('shared');
  const [sharedTitle, setSharedTitle] = useState('');
  const [sharedBody, setSharedBody] = useState('');
  const [sharedFile, setSharedFile] = useState<PendingTaskFile | null>(null);
  const [removeExistingFile, setRemoveExistingFile] = useState(false);
  const [openGroupBuilderAfter, setOpenGroupBuilderAfter] = useState(false);
  const [openQuestionsAfter, setOpenQuestionsAfter] = useState(true);
  const [titleError, setTitleError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitleError(null);
    setSharedFile(null);
    setRemoveExistingFile(false);
    if (mode === 'edit' && initialTask) {
      setTitle(initialTask.title);
      setDescription(initialTask.description || '');
      setMaxMarks(initialTask.maxMarks || 50);
      setDueDate(initialTask.dueDate || '');
      setGradingEngineId(initialTask.gradingEngineId || 'default');
      setGroupLayout(initialTask.groupLayout || (teamsCount > 0 ? 'first_layout' : 'custom_layout'));
      setMinGroupSize(String(Math.max(2, initialTask.minGroupSize ?? activeClass.targetGroupSize ?? 2)));
      setMaxGroupSize(
        initialTask.maxGroupSize !== undefined
          ? initialTask.maxGroupSize !== null
            ? String(initialTask.maxGroupSize)
            : ''
          : activeClass.maxGroupSize != null
            ? String(activeClass.maxGroupSize)
            : '',
      );
      setAllowStudentCreate(
        initialTask.allowStudentCreateGroup ?? activeClass.allowStudentCreateGroup,
      );
      setQuestionMode(initialTask.questionMode || 'shared');
      setSharedTitle(initialTask.sharedQuestion?.title || '');
      setSharedBody(initialTask.sharedQuestion?.body || '');
      setOpenGroupBuilderAfter(false);
      setOpenQuestionsAfter(false);
    } else {
      setTitle('');
      setDescription('');
      setMaxMarks(50);
      setDueDate('');
      setGradingEngineId('default');
      setGroupLayout(teamsCount > 0 ? 'first_layout' : 'custom_layout');
      setMinGroupSize(String(Math.max(2, activeClass.targetGroupSize || 2)));
      setMaxGroupSize(activeClass.maxGroupSize != null ? String(Math.max(2, activeClass.maxGroupSize)) : '');
      setAllowStudentCreate(activeClass.allowStudentCreateGroup);
      setQuestionMode('shared');
      setSharedTitle('');
      setSharedBody('');
      setOpenGroupBuilderAfter(false);
      setOpenQuestionsAfter(true);
    }
  }, [open, mode, initialTask, activeClass, teamsCount]);

  if (!open) return null;

  const isFirstLayout = groupLayout === 'first_layout' && teamsCount > 0;

  const handleFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await readFileAsDataUrl(file);
      setSharedFile(parsed);
      setRemoveExistingFile(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to attach file.');
    }
    e.target.value = '';
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2) {
      setTitleError('Task title must be at least 2 characters.');
      return;
    }
    setTitleError(null);

    if (dueDate && isDeadlineInPast(dueDate)) {
      onError('Deadline cannot be in the past. Pick today with a future time or a later date.');
      return;
    }

    const parsedMin = isFirstLayout
      ? Math.max(2, activeClass.targetGroupSize || 2)
      : Number.parseInt(minGroupSize, 10);
    const trimmedMax = maxGroupSize.trim();
    const parsedMax: number | null = isFirstLayout
      ? activeClass.maxGroupSize == null
        ? null
        : Math.max(parsedMin, activeClass.maxGroupSize)
      : trimmedMax === ''
        ? null
        : Number.parseInt(trimmedMax, 10);

    if (!isFirstLayout) {
      if (!Number.isFinite(parsedMin) || parsedMin < 2 || parsedMin > 200) {
        onError('Minimum group size must be between 2 and 200.');
        return;
      }
      if (parsedMax !== null && (!Number.isFinite(parsedMax) || parsedMax < parsedMin || parsedMax > 200)) {
        onError(`Maximum group size must be between ${parsedMin} and 200, or leave blank for no limit.`);
        return;
      }
    }

    await onSubmit({
      title: trimmedTitle,
      description,
      maxMarks,
      dueDate,
      groupLayout: isFirstLayout ? 'first_layout' : 'custom_layout',
      minGroupSize: parsedMin,
      maxGroupSize: parsedMax,
      allowStudentCreateGroup: isFirstLayout
        ? activeClass.allowStudentCreateGroup
        : allowStudentCreate,
      questionMode,
      sharedQuestionTitle: sharedTitle,
      sharedQuestionBody: sharedBody,
      sharedAttachmentFile: sharedFile,
      removeSharedAttachment: removeExistingFile,
      gradingEngineId: gradingEngineId || 'default',
      openGroupBuilderAfter: !isFirstLayout && openGroupBuilderAfter && unassignedCount > 0,
      openQuestionsAfter: questionMode === 'per_group' && openQuestionsAfter,
    });
  };

  const existingSharedAttachment =
    mode === 'edit' && !removeExistingFile ? initialTask?.sharedQuestion?.attachment : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/65 backdrop-blur-sm">
      <div className="w-full sm:max-w-xl rounded-t-[18px] sm:rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 sm:p-6 max-h-[92vh] overflow-y-auto">
        <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-[#2a2a2d] mx-auto mb-4 sm:hidden" />
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              {mode === 'edit' ? 'Edit Task' : 'Assign Class Task'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Set the task umbrella first, then assign one shared question or separate questions per group.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Task Title (umbrella)
            </label>
            <input
              type="text"
              required
              maxLength={140}
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (titleError && e.target.value.trim().length >= 2) setTitleError(null);
              }}
              placeholder="e.g. Final Project or Web Fundamentals"
              className="w-full px-3 py-2 text-base sm:text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
            />
            {titleError ? (
              <p className="text-[11px] text-rose-500 mt-1">{titleError}</p>
            ) : (
              <p className="text-[11px] text-slate-400 mt-1">Minimum 2 characters.</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              General Instructions
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Submission rules, grading notes, or expectations shared with everyone."
              className="w-full px-3 py-2 text-base sm:text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white resize-none focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Max Marks
              </label>
              <input
                type="number"
                min={1}
                max={1000}
                value={maxMarks}
                onChange={(e) => setMaxMarks(Number(e.target.value) || 50)}
                className="w-full px-3 py-2 text-base sm:text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>
            <div className="sm:col-span-8">
              <SmartDeadlinePicker value={dueDate} onChange={setDueDate} />
            </div>
          </div>

          {/* Grading Engine Selector */}
          {(() => {
            const selectedEngine =
              gradingEngineId === 'default'
                ? DEFAULT_GRADING_ENGINE
                : gradingEngines.find((eng) => eng.id === gradingEngineId) || DEFAULT_GRADING_ENGINE;
            return (
              <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-slate-50/70 dark:bg-[#0a0a0b] p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-900 dark:text-white">
                    Grading Engine
                  </label>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Optional · defaults to Default
                  </span>
                </div>
                <select
                  value={gradingEngineId}
                  onChange={(e) => setGradingEngineId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="default">
                    Default — {formatEngineWeightLine(DEFAULT_GRADING_ENGINE)} ({formatEquityCurveLabel(DEFAULT_GRADING_ENGINE.equityCurve)})
                  </option>
                  {gradingEngines.map((eng) => (
                    <option key={eng.id} value={eng.id}>
                      {eng.name} — {formatEngineWeightLine(eng)} ({formatEquityCurveLabel(eng.equityCurve)})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {formatEngineWeightLine(selectedEngine)} (Submissions / Approved / Reviews / Quality) · {formatQuorumModeLabel(selectedEngine.quorumMode)} · Flag &lt; {selectedEngine.freeRiderThreshold}%
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  You can switch this grading engine anytime later from the task inside the class.
                </p>
              </div>
            );
          })()}

          {/* Question Mode */}
          <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-slate-50/70 dark:bg-[#0a0a0b] p-4 space-y-3">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Question Assignment Mode
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Per-group questions are strictly private — students only see their own group&apos;s question.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-white dark:bg-[#141416] border border-slate-200 dark:border-[#2a2a2d]">
              <button
                type="button"
                onClick={() => setQuestionMode('shared')}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  questionMode === 'shared'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                One question for all
              </button>
              <button
                type="button"
                onClick={() => setQuestionMode('per_group')}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  questionMode === 'per_group'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Per-group questions
              </button>
            </div>

            {questionMode === 'shared' ? (
              <div className="space-y-2.5 pt-1">
                <input
                  type="text"
                  maxLength={140}
                  value={sharedTitle}
                  onChange={(e) => setSharedTitle(e.target.value)}
                  placeholder="Question title (optional, e.g. Build a responsive portfolio)"
                  className="w-full px-3 py-2 text-base sm:text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
                <textarea
                  rows={3}
                  maxLength={4000}
                  value={sharedBody}
                  onChange={(e) => setSharedBody(e.target.value)}
                  placeholder="Write the actual question/prompt here (optional if attaching a file)."
                  className="w-full px-3 py-2 text-base sm:text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-900 dark:text-white resize-y focus:outline-none focus:border-sky-500"
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.md,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => void handleFilePick(e)}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 cursor-pointer"
                  >
                    <UploadCloud className="w-3.5 h-3.5 text-sky-500" />
                    {sharedFile || existingSharedAttachment ? 'Replace File' : 'Attach File (max 5 MB)'}
                  </button>
                  {sharedFile && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-600 dark:text-emerald-400">
                      <Paperclip className="w-3 h-3" />
                      {sharedFile.fileName}
                      <button
                        type="button"
                        onClick={() => setSharedFile(null)}
                        aria-label="Remove selected file"
                        className="text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                  {!sharedFile && existingSharedAttachment && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-600 dark:text-slate-300">
                      <Paperclip className="w-3 h-3" />
                      {existingSharedAttachment.fileName}
                      <button
                        type="button"
                        onClick={() => setRemoveExistingFile(true)}
                        aria-label="Remove existing file"
                        className="text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2 pt-1">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  After saving this task, you can add written or file-based questions to its private Question Bank and assign them manually or with <strong>Random Assign</strong> (repeating evenly if fewer questions than groups).
                </p>
                {mode === 'create' && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={openQuestionsAfter}
                      onChange={(e) => setOpenQuestionsAfter(e.target.checked)}
                    />
                    Open Question Bank right after creating this task
                  </label>
                )}
              </div>
            )}
          </div>

          {/* Group Creation & Layout */}
          <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-4 space-y-3">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Group Creation &amp; Layout
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Reuse the class&apos;s existing teams without changing class rules, or define new group limits.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-white dark:bg-[#0a0a0b] border border-slate-200 dark:border-[#2a2a2d]">
              <button
                type="button"
                disabled={teamsCount === 0}
                onClick={() => setGroupLayout('first_layout')}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  isFirstLayout
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Use first group layout
              </button>
              <button
                type="button"
                onClick={() => setGroupLayout('custom_layout')}
                className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  !isFirstLayout
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Create new groups
              </button>
            </div>

            {isFirstLayout ? (
              <p className="text-[11px] text-sky-700 dark:text-sky-300">
                Reuses the existing {teamsCount} team{teamsCount === 1 ? '' : 's'} ({Math.max(2, activeClass.targetGroupSize || 2)}
                {activeClass.maxGroupSize != null ? `–${activeClass.maxGroupSize}` : '+'} members). Class-level rules will not be overwritten.
              </p>
            ) : (
              <>
                {teamsCount === 0 && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    No groups exist yet — set a minimum size below (at least 2); maximum size is optional.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Minimum Group Size
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={200}
                      step={1}
                      required
                      value={minGroupSize}
                      onChange={(e) => setMinGroupSize(e.target.value)}
                      className="w-full px-3 py-2 text-base sm:text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                      Maximum Group Size (Optional)
                    </label>
                    <input
                      type="number"
                      min={Math.max(2, Number.parseInt(minGroupSize, 10) || 2)}
                      max={200}
                      step={1}
                      value={maxGroupSize}
                      placeholder="No limit"
                      onChange={(e) => setMaxGroupSize(e.target.value)}
                      className="w-full px-3 py-2 text-base sm:text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowStudentCreate}
                    onChange={(e) => setAllowStudentCreate(e.target.checked)}
                  />
                  Allow students to create their own groups
                </label>
                {mode === 'create' && unassignedCount > 0 && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={openGroupBuilderAfter}
                      onChange={(e) => setOpenGroupBuilderAfter(e.target.checked)}
                    />
                    Open group builder after posting ({unassignedCount} unassigned)
                  </label>
                )}
              </>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'Saving...' : mode === 'edit' ? 'Save Changes' : 'Post Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
