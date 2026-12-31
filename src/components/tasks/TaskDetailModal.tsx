import {
  AlertTriangle,
  Calendar,
  Download,
  FileText,
  Lock,
  Paperclip,
  Pencil,
  Plus,
  Shuffle,
  Trash2,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { db } from '../../lib/firebase.ts';
import { handleFirestoreError, OperationType } from '../../lib/firestoreErrors.ts';
import { formatDeadlineCountdown } from '../../lib/notificationService.ts';
import {
  applyBulkAssignments,
  assignQuestionToTeam,
  buildBalancedRandomAssignments,
  clearTeamAssignment,
  createTaskQuestion,
  deleteTaskQuestion,
  formatDeadlineDisplay,
  readFileAsDataUrl,
  resolveTaskAttachmentDataUrl,
  updateTaskQuestion,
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
  ClassTeam,
  GradingEngine,
  TaskAssignment,
  TaskAttachmentMeta,
  TaskQuestion,
} from '../../lib/types.ts';

interface TaskDetailModalProps {
  task: ClassTask | null;
  activeClass: ClassRecord;
  teams: ClassTeam[];
  instructorUid: string;
  instructorName: string;
  gradingEngines?: GradingEngine[];
  onChangeGradingEngine?: (task: ClassTask, engineId: string) => Promise<void>;
  initialTab?: 'overview' | 'questions' | 'assignments';
  onClose: () => void;
  onEditTask: (task: ClassTask) => void;
  onDeleteTask: (task: ClassTask) => Promise<void>;
  onToast: (msg: string) => void;
}

function triggerDownload(dataUrl: string, fileName: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function TaskDetailModal({
  task,
  activeClass,
  teams,
  instructorUid,
  instructorName,
  gradingEngines = [],
  onChangeGradingEngine,
  initialTab = 'overview',
  onClose,
  onEditTask,
  onDeleteTask,
  onToast,
}: TaskDetailModalProps) {
  const [tab, setTab] = useState<'overview' | 'questions' | 'assignments'>(initialTab);
  const [questions, setQuestions] = useState<TaskQuestion[]>([]);
  const [assignments, setAssignments] = useState<TaskAssignment[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteTask, setConfirmDeleteTask] = useState(false);

  // Question Bank form state
  const [editingQuestion, setEditingQuestion] = useState<TaskQuestion | null>(null);
  const [qTitle, setQTitle] = useState('');
  const [qBody, setQBody] = useState('');
  const [qFile, setQFile] = useState<PendingTaskFile | null>(null);
  const [qRemoveFile, setQRemoveFile] = useState(false);
  const [syncAssigned, setSyncAssigned] = useState(true);
  const [confirmDeleteQ, setConfirmDeleteQ] = useState<TaskQuestion | null>(null);
  const qFileInputRef = useRef<HTMLInputElement | null>(null);

  // Random Assign preview state
  const [randomScope, setRandomScope] = useState<'unassigned' | 'all'>('unassigned');
  const [randomPreview, setRandomPreview] = useState<Array<{ teamId: string; teamName: string; questionId: string }> | null>(null);

  useEffect(() => {
    setTab(initialTab);
    setConfirmDeleteTask(false);
    setConfirmDeleteQ(null);
    setRandomPreview(null);
    resetQuestionForm();
  }, [task?.id, initialTab]);

  useEffect(() => {
    if (!task) {
      setQuestions([]);
      setAssignments([]);
      return;
    }
    const taskPath = `classes/${activeClass.id}/tasks/${task.id}`;
    const u1 = onSnapshot(
      query(collection(db, `${taskPath}/questions`), orderBy('createdAt', 'asc'), limit(100)),
      (snap) => setQuestions(snap.docs.map((d) => d.data() as TaskQuestion)),
      (err) => handleFirestoreError(err, OperationType.LIST, `${taskPath}/questions`),
    );
    const u2 = onSnapshot(
      query(collection(db, `${taskPath}/assignments`), limit(100)),
      (snap) => setAssignments(snap.docs.map((d) => d.data() as TaskAssignment)),
      (err) => handleFirestoreError(err, OperationType.LIST, `${taskPath}/assignments`),
    );
    return () => {
      u1();
      u2();
    };
  }, [activeClass.id, task?.id]);

  const assignmentByTeamId = useMemo(() => {
    const map = new Map<string, TaskAssignment>();
    for (const a of assignments) map.set(a.teamId, a);
    return map;
  }, [assignments]);

  const questionsById = useMemo(() => {
    const map = new Map<string, TaskQuestion>();
    for (const q of questions) map.set(q.id, q);
    return map;
  }, [questions]);

  const assignedTeamsByQuestionId = useMemo(() => {
    const map = new Map<string, TaskAssignment[]>();
    for (const a of assignments) {
      const list = map.get(a.questionId) || [];
      list.push(a);
      map.set(a.questionId, list);
    }
    return map;
  }, [assignments]);

  if (!task) return null;

  const isPerGroup = task.questionMode === 'per_group';
  const countdown = task.dueDate ? formatDeadlineCountdown(task.dueDate) : null;
  const unassignedTeams = teams.filter((t) => !assignmentByTeamId.has(t.id));

  function resetQuestionForm() {
    setEditingQuestion(null);
    setQTitle('');
    setQBody('');
    setQFile(null);
    setQRemoveFile(false);
    setSyncAssigned(true);
  }

  const startEditQuestion = (q: TaskQuestion) => {
    setEditingQuestion(q);
    setQTitle(q.title);
    setQBody(q.body);
    setQFile(null);
    setQRemoveFile(false);
    setSyncAssigned(true);
  };

  const handleQFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await readFileAsDataUrl(file);
      setQFile(parsed);
      setQRemoveFile(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to read file.');
    }
    e.target.value = '';
  };

  const handleSaveQuestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!qTitle.trim() && !qBody.trim() && !qFile && !(editingQuestion?.attachment && !qRemoveFile)) {
      onToast('Write a question title, prompt, or attach a file.');
      return;
    }
    setBusy(true);
    try {
      if (editingQuestion) {
        const assignedTeams = assignedTeamsByQuestionId.get(editingQuestion.id) || [];
        await updateTaskQuestion({
          classId: activeClass.id,
          taskId: task.id,
          taskTitle: task.title,
          question: editingQuestion,
          instructorUid,
          instructorName,
          title: qTitle,
          body: qBody,
          newFile: qFile,
          removeFile: qRemoveFile,
          syncAssignedTeamIds: syncAssigned ? assignedTeams.map((a) => a.teamId) : [],
        });
        onToast(
          syncAssigned && assignedTeams.length > 0
            ? `Question updated & synced to ${assignedTeams.length} group${assignedTeams.length === 1 ? '' : 's'} (notified).`
            : 'Question updated in bank.',
        );
      } else {
        await createTaskQuestion({
          classId: activeClass.id,
          taskId: task.id,
          instructorUid,
          title: qTitle,
          body: qBody,
          file: qFile,
        });
        onToast('Question added to bank.');
      }
      resetQuestionForm();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save question.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteQuestion = async () => {
    if (!confirmDeleteQ) return;
    setBusy(true);
    try {
      const assigned = assignedTeamsByQuestionId.get(confirmDeleteQ.id) || [];
      await deleteTaskQuestion({
        classId: activeClass.id,
        taskId: task.id,
        questionId: confirmDeleteQ.id,
        unassignTeamIds: assigned.map((a) => a.teamId),
      });
      if (editingQuestion?.id === confirmDeleteQ.id) resetQuestionForm();
      setConfirmDeleteQ(null);
      onToast('Question deleted.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to delete question.');
    } finally {
      setBusy(false);
    }
  };

  const handleManualAssign = async (team: ClassTeam, questionId: string) => {
    setBusy(true);
    try {
      if (!questionId) {
        await clearTeamAssignment(activeClass.id, task.id, team.id);
        onToast(`Unassigned question from ${team.teamName}.`);
        return;
      }
      const q = questionsById.get(questionId);
      if (!q) return;
      const isSwap = assignmentByTeamId.has(team.id);
      await assignQuestionToTeam({
        classId: activeClass.id,
        taskId: task.id,
        taskTitle: task.title,
        team,
        question: q,
        instructorUid,
        instructorName,
        mode: 'manual',
        isSwap,
      });
      onToast(
        isSwap
          ? `Swapped ${team.teamName}'s question and notified members.`
          : `Assigned question to ${team.teamName} and notified members.`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to assign question.');
    } finally {
      setBusy(false);
    }
  };

  const handleBuildRandomPreview = () => {
    const targetTeams = randomScope === 'all' ? teams : unassignedTeams;
    if (targetTeams.length === 0) {
      onToast('No teams available to assign in this scope.');
      return;
    }
    if (questions.length === 0) {
      onToast('Add at least one question to the Question Bank first.');
      return;
    }
    setRandomPreview(buildBalancedRandomAssignments(targetTeams, questions));
  };

  const handleApplyRandomPreview = async () => {
    if (!randomPreview || randomPreview.length === 0) return;
    setBusy(true);
    try {
      await applyBulkAssignments({
        classId: activeClass.id,
        taskId: task.id,
        taskTitle: task.title,
        teams,
        questionsById,
        previousAssignedTeamIds: new Set(assignmentByTeamId.keys()),
        pairs: randomPreview.map((p) => ({ teamId: p.teamId, questionId: p.questionId })),
        instructorUid,
        instructorName,
        mode: 'random',
      });
      onToast(`Randomly assigned questions to ${randomPreview.length} group${randomPreview.length === 1 ? '' : 's'} and notified members.`);
      setRandomPreview(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to apply random assignments.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadAttachment = async (
    chunksPath: string,
    attachment: TaskAttachmentMeta,
  ) => {
    try {
      const url = await resolveTaskAttachmentDataUrl(chunksPath, attachment);
      if (!url) {
        onToast('Attachment data is unavailable.');
        return;
      }
      triggerDownload(url, attachment.fileName);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to download attachment.');
    }
  };

  const editingAssignedCount = editingQuestion
    ? (assignedTeamsByQuestionId.get(editingQuestion.id) || []).length
    : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/65 backdrop-blur-sm">
      <div className="w-full sm:max-w-3xl rounded-t-[18px] sm:rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] flex flex-col max-h-[92vh] overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-[#2a2a2d] shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-[#2a2a2d] mx-auto mb-3 sm:hidden" />
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono mb-1">
                <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold">
                  {isPerGroup ? 'Per-group questions' : 'Shared question'}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {task.maxMarks} max marks
                </span>
                {countdown && (
                  <span
                    className={`px-2 py-0.5 rounded-md font-semibold ${
                      countdown.isExpired
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : countdown.isUrgent
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {countdown.shortLabel}
                  </span>
                )}
              </div>
              <h2 className="font-display text-lg sm:text-xl font-semibold text-slate-900 dark:text-white truncate">
                {task.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 mt-4 rounded-lg bg-slate-100 dark:bg-[#0a0a0b] w-fit">
            {([
              { id: 'overview', label: 'Overview & Deadline' },
              ...(isPerGroup
                ? [
                    { id: 'questions', label: `Question Bank (${questions.length})` },
                    { id: 'assignments', label: `Groups (${assignments.length}/${teams.length})` },
                  ]
                : []),
            ] as Array<{ id: 'overview' | 'questions' | 'assignments'; label: string }>).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-5">
          {/* OVERVIEW TAB */}
          {tab === 'overview' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-slate-50/60 dark:bg-[#0a0a0b] p-4 space-y-2.5">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Calendar className="w-3.5 h-3.5 text-sky-500" />
                    {task.dueDate ? formatDeadlineDisplay(task.dueDate) : 'No deadline set'}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-sky-500" />
                    {task.minGroupSize != null
                      ? `Groups: ${task.minGroupSize}${task.maxGroupSize != null ? `–${task.maxGroupSize}` : '+'} members`
                      : `Class default: ${activeClass.targetGroupSize}${activeClass.maxGroupSize != null ? `–${activeClass.maxGroupSize}` : '+'} members`}
                  </span>
                </div>
                {task.description && (
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed pt-1">
                    {task.description}
                  </p>
                )}
              </div>

              {(() => {
                const engineId = task.gradingEngineId || 'default';
                const liveEngine =
                  engineId === 'default'
                    ? DEFAULT_GRADING_ENGINE
                    : gradingEngines.find((eng) => eng.id === engineId) ||
                      task.gradingEngineSnapshot ||
                      DEFAULT_GRADING_ENGINE;
                return (
                  <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        Grading Engine: {task.gradingEngineName || liveEngine.name}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {formatEngineWeightLine(liveEngine)} · {formatEquityCurveLabel(liveEngine.equityCurve)} · {formatQuorumModeLabel(liveEngine.quorumMode)} · Flag &lt; {liveEngine.freeRiderThreshold}%
                      </p>
                    </div>
                    {onChangeGradingEngine && (
                      <select
                        aria-label="Change task grading engine"
                        disabled={busy}
                        value={engineId}
                        onChange={async (e) => {
                          const nextId = e.target.value;
                          setBusy(true);
                          try {
                            await onChangeGradingEngine(task, nextId);
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="w-full sm:w-56 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 disabled:opacity-50"
                      >
                        <option value="default">
                          Default ({formatEngineWeightLine(DEFAULT_GRADING_ENGINE)})
                        </option>
                        {gradingEngines.map((eng) => (
                          <option key={eng.id} value={eng.id}>
                            {eng.name} ({formatEngineWeightLine(eng)})
                          </option>
                        ))}
                        {task.gradingEngineId &&
                          task.gradingEngineId !== 'default' &&
                          !gradingEngines.some((eng) => eng.id === task.gradingEngineId) && (
                            <option value={task.gradingEngineId}>
                              {task.gradingEngineName || 'Saved Engine'}
                            </option>
                          )}
                      </select>
                    )}
                  </div>
                );
              })()}

              {!isPerGroup && (
                <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                    <FileText className="w-3.5 h-3.5 text-sky-500" />
                    Shared Question (Visible to all groups)
                  </div>
                  {task.sharedQuestion?.title || task.sharedQuestion?.body || task.sharedQuestion?.attachment ? (
                    <div className="space-y-2">
                      {task.sharedQuestion.title && (
                        <p className="text-sm font-medium text-slate-900 dark:text-white">
                          {task.sharedQuestion.title}
                        </p>
                      )}
                      {task.sharedQuestion.body && (
                        <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                          {task.sharedQuestion.body}
                        </p>
                      )}
                      {task.sharedQuestion.attachment && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleDownloadAttachment(
                              `classes/${activeClass.id}/tasks/${task.id}/chunks`,
                              task.sharedQuestion!.attachment!,
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {task.sharedQuestion.attachment.fileName}
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      No shared question added yet. Click &ldquo;Edit Task&rdquo; to add text or attach a file.
                    </p>
                  )}
                </div>
              )}

              {isPerGroup && (
                <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                      <Lock className="w-3.5 h-3.5 text-sky-500" />
                      Private Per-Group Mode
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {questions.length} question{questions.length === 1 ? '' : 's'} in bank · {assignments.length} of {teams.length} group{teams.length === 1 ? '' : 's'} assigned.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setTab('questions')}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-sky-500/40 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10 cursor-pointer"
                    >
                      Question Bank
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('assignments')}
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
                    >
                      Assign Groups
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-[#202023]">
                {confirmDeleteTask ? (
                  <div className="inline-flex items-center gap-2 text-xs">
                    <span className="text-rose-600 dark:text-rose-400 font-medium">
                      Delete this task permanently?
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onDeleteTask(task);
                          onClose();
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-2.5 py-1 rounded bg-rose-500 text-white font-semibold hover:bg-rose-400 cursor-pointer"
                    >
                      Yes, Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTask(false)}
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-[#2a2a2d] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteTask(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Task
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onEditTask(task)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit Task &amp; Deadline
                </button>
              </div>
            </div>
          )}

          {/* QUESTION BANK TAB (instructor-only) */}
          {tab === 'questions' && isPerGroup && (
            <div className="space-y-5">
              <form
                onSubmit={handleSaveQuestion}
                className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-slate-50/70 dark:bg-[#0a0a0b] p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    {editingQuestion ? 'Edit Question' : 'Add Question to Bank'}
                  </p>
                  {editingQuestion && (
                    <button
                      type="button"
                      onClick={resetQuestionForm}
                      className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <input
                  type="text"
                  maxLength={140}
                  value={qTitle}
                  onChange={(e) => setQTitle(e.target.value)}
                  placeholder="Question title (e.g. Question 1: E-commerce Landing Page)"
                  className="w-full px-3 py-2 text-base sm:text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
                <textarea
                  rows={3}
                  maxLength={4000}
                  value={qBody}
                  onChange={(e) => setQBody(e.target.value)}
                  placeholder="Write the question prompt here (optional if uploading a file)."
                  className="w-full px-3 py-2 text-base sm:text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-900 dark:text-white resize-y focus:outline-none focus:border-sky-500"
                />

                <input
                  ref={qFileInputRef}
                  type="file"
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.md,.png,.jpg,.jpeg,.webp"
                  onChange={(e) => void handleQFileChange(e)}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => qFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 cursor-pointer"
                  >
                    <UploadCloud className="w-3.5 h-3.5 text-sky-500" />
                    {qFile || (editingQuestion?.attachment && !qRemoveFile) ? 'Replace File' : 'Upload File (max 5 MB)'}
                  </button>
                  {qFile && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-emerald-600 dark:text-emerald-400">
                      <Paperclip className="w-3 h-3" />
                      {qFile.fileName}
                      <button
                        type="button"
                        onClick={() => setQFile(null)}
                        className="text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                  {!qFile && editingQuestion?.attachment && !qRemoveFile && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-600 dark:text-slate-300">
                      <Paperclip className="w-3 h-3" />
                      {editingQuestion.attachment.fileName}
                      <button
                        type="button"
                        onClick={() => setQRemoveFile(true)}
                        className="text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                </div>

                {editingQuestion && editingAssignedCount > 0 && (
                  <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={syncAssigned}
                      onChange={(e) => setSyncAssigned(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      Update {editingAssignedCount} group{editingAssignedCount === 1 ? '' : 's'} already assigned this question (and notify their members)
                    </span>
                  </label>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {busy ? 'Saving...' : editingQuestion ? 'Save Question' : 'Add Question'}
                  </button>
                </div>
              </form>

              {questions.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500 dark:text-slate-400">
                  No questions yet. Add written prompts or upload PDF/document files above.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#2a2a2d] rounded-xl border border-slate-200 dark:border-[#2a2a2d] overflow-hidden">
                  {questions.map((q, idx) => {
                    const assignedTo = assignedTeamsByQuestionId.get(q.id) || [];
                    const isDeletingThis = confirmDeleteQ?.id === q.id;
                    return (
                      <div key={q.id} className="p-4 bg-white dark:bg-[#141416] space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 mb-0.5">
                              <span className="font-mono text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                                Q{idx + 1}
                              </span>
                              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {q.title || 'Untitled Question'}
                              </p>
                              {assignedTo.length > 0 && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                                  {assignedTo.length} group{assignedTo.length === 1 ? '' : 's'}
                                </span>
                              )}
                            </div>
                            {q.body && (
                              <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap line-clamp-3">
                                {q.body}
                              </p>
                            )}
                            {q.attachment && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleDownloadAttachment(
                                    `classes/${activeClass.id}/tasks/${task.id}/questions/${q.id}/chunks`,
                                    q.attachment!,
                                  )
                                }
                                className="mt-2 inline-flex items-center gap-1.5 text-xs font-mono text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                              >
                                <Paperclip className="w-3 h-3" />
                                {q.attachment.fileName}
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditQuestion(q)}
                              aria-label="Edit question"
                              className="p-1.5 text-slate-400 hover:text-sky-500 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteQ(q)}
                              aria-label="Delete question"
                              className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {isDeletingThis && (
                          <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-300">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              {assignedTo.length > 0
                                ? `Used by ${assignedTo.map((a) => a.teamName).join(', ')}. Deleting will unassign them.`
                                : 'Delete this question from the bank?'}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleConfirmDeleteQuestion()}
                                className="px-2.5 py-1 rounded bg-rose-500 text-white font-semibold hover:bg-rose-400 cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteQ(null)}
                                className="px-2.5 py-1 rounded border border-slate-300 dark:border-[#2a2a2d] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* GROUP ASSIGNMENTS TAB (instructor-only) */}
          {tab === 'assignments' && isPerGroup && (
            <div className="space-y-4">
              {teams.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No teams formed in this class yet. Create or group students first, then come back to assign questions.
                </div>
              ) : (
                <>
                  {/* Random Assign Toolbar */}
                  <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                        <Shuffle className="w-3.5 h-3.5 text-sky-500" />
                        Random Assign
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Shuffles questions evenly across groups (repeats evenly when fewer questions than groups).
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={randomScope}
                        onChange={(e) => setRandomScope(e.target.value as 'unassigned' | 'all')}
                        className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-900 dark:text-white"
                      >
                        <option value="unassigned">Unassigned only ({unassignedTeams.length})</option>
                        <option value="all">All groups ({teams.length})</option>
                      </select>
                      <button
                        type="button"
                        disabled={busy || questions.length === 0}
                        onClick={handleBuildRandomPreview}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        {randomPreview ? 'Re-shuffle' : 'Preview Shuffle'}
                      </button>
                    </div>
                  </div>

                  {/* Random Assign Preview */}
                  {randomPreview && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          Shuffle Preview ({randomPreview.length} group{randomPreview.length === 1 ? '' : 's'})
                        </p>
                        <button
                          type="button"
                          onClick={() => setRandomPreview(null)}
                          className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                      <div className="divide-y divide-amber-200/50 dark:divide-amber-500/20 rounded-lg border border-amber-200/60 dark:border-amber-500/30 bg-white/80 dark:bg-[#141416]/80">
                        {randomPreview.map((p) => {
                          const q = questionsById.get(p.questionId);
                          const qIdx = questions.findIndex((item) => item.id === p.questionId);
                          return (
                            <div key={p.teamId} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                              <span className="font-semibold text-slate-900 dark:text-white">{p.teamName}</span>
                              <span className="font-mono text-sky-700 dark:text-sky-300 truncate">
                                Q{qIdx + 1}: {q?.title || 'Untitled Question'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleApplyRandomPreview()}
                          className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 cursor-pointer"
                        >
                          {busy ? 'Assigning...' : 'Save & Notify Affected Groups'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Per-Group Manual Picker */}
                  <div className="divide-y divide-slate-200 dark:divide-[#2a2a2d] rounded-xl border border-slate-200 dark:border-[#2a2a2d] overflow-hidden">
                    {teams.map((team) => {
                      const assigned = assignmentByTeamId.get(team.id);
                      return (
                        <div
                          key={team.id}
                          className="p-4 bg-white dark:bg-[#141416] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {team.teamName}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {team.maxMembers != null
                                ? `${team.memberCount} / ${team.maxMembers} members`
                                : `${team.memberCount} member${team.memberCount === 1 ? '' : 's'}`}
                              {assigned ? ` · ${assigned.assignedMode === 'random' ? 'Random' : 'Manual'}` : ' · Unassigned'}
                            </p>
                          </div>
                          <select
                            disabled={busy || questions.length === 0}
                            value={assigned?.questionId || ''}
                            onChange={(e) => void handleManualAssign(team, e.target.value)}
                            className="w-full sm:w-64 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 disabled:opacity-50"
                          >
                            <option value="">— Unassigned —</option>
                            {questions.map((q, idx) => (
                              <option key={q.id} value={q.id}>
                                Q{idx + 1}: {q.title || 'Untitled Question'}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
