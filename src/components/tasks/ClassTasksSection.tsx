import {
  Calendar,
  ClipboardList,
  Download,
  FileText,
  Lock,
  Pencil,
  Plus,
  Shuffle,
  Trash2,
  Users,
} from 'lucide-react';
import { collection, doc, limit, onSnapshot } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../../lib/firebase.ts';
import {
  DEFAULT_GRADING_ENGINE,
  formatEngineWeightLine,
} from '../../lib/gradingEngineService.ts';
import { formatDeadlineCountdown } from '../../lib/notificationService.ts';
import {
  formatDeadlineDisplay,
  resolveTaskAttachmentDataUrl,
} from '../../lib/taskQuestionService.ts';
import type {
  ClassRecord,
  ClassTask,
  ClassTeam,
  GradingEngine,
  TaskAssignment,
  TaskAttachmentMeta,
} from '../../lib/types.ts';

interface ClassTasksSectionProps {
  activeClass: ClassRecord;
  tasks: ClassTask[];
  teams: ClassTeam[];
  myTeamId: string;
  isClassInstructor: boolean;
  unassignedCount: number;
  gradingEngines?: GradingEngine[];
  onChangeGradingEngine?: (task: ClassTask, engineId: string) => Promise<void>;
  onAddTask: () => void;
  onOpenTaskDetail: (task: ClassTask, tab: 'overview' | 'questions' | 'assignments') => void;
  onEditTask: (task: ClassTask) => void;
  onDeleteTask: (task: ClassTask) => Promise<void>;
  onOpenAutoAssign: (min?: number, max?: number | null) => void;
  onToast: (msg: string) => void;
}

function downloadDataUrl(dataUrl: string, fileName: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function ClassTasksSection({
  activeClass,
  tasks,
  teams,
  myTeamId,
  isClassInstructor,
  unassignedCount,
  gradingEngines = [],
  onChangeGradingEngine,
  onAddTask,
  onOpenTaskDetail,
  onEditTask,
  onDeleteTask,
  onOpenAutoAssign,
  onToast,
}: ClassTasksSectionProps) {
  // Instructor-only: assignment counts per taskId
  const [assignmentCounts, setAssignmentCounts] = useState<Record<string, number>>({});
  // Student-only: their single private assignment doc per taskId (never reads other teams' docs!)
  const [myAssignmentsByTaskId, setMyAssignmentsByTaskId] = useState<Record<string, TaskAssignment | null>>({});
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(null);
  const [savingEngineTaskId, setSavingEngineTaskId] = useState<string | null>(null);

  const perGroupTaskIdsKey = tasks
    .filter((t) => t.questionMode === 'per_group')
    .map((t) => t.id)
    .join(',');

  // Instructor subscription for "X / Y groups assigned" badge
  useEffect(() => {
    if (!isClassInstructor || !perGroupTaskIdsKey) {
      setAssignmentCounts({});
      return;
    }
    const ids = perGroupTaskIdsKey.split(',').filter(Boolean);
    const unsubs = ids.map((taskId) =>
      onSnapshot(
        collection(db, `classes/${activeClass.id}/tasks/${taskId}/assignments`),
        (snap) => {
          setAssignmentCounts((prev) => ({ ...prev, [taskId]: snap.size }));
        },
        () => undefined,
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [activeClass.id, isClassInstructor, perGroupTaskIdsKey]);

  // Student subscription strictly to their OWN team's doc: assignments/{myTeamId}
  useEffect(() => {
    if (isClassInstructor || !myTeamId || !perGroupTaskIdsKey) {
      setMyAssignmentsByTaskId({});
      return;
    }
    const ids = perGroupTaskIdsKey.split(',').filter(Boolean);
    const unsubs = ids.map((taskId) =>
      onSnapshot(
        doc(db, `classes/${activeClass.id}/tasks/${taskId}/assignments/${myTeamId}`),
        (snap) => {
          setMyAssignmentsByTaskId((prev) => ({
            ...prev,
            [taskId]: snap.exists() ? (snap.data() as TaskAssignment) : null,
          }));
        },
        () => undefined,
      ),
    );
    return () => unsubs.forEach((u) => u());
  }, [activeClass.id, isClassInstructor, myTeamId, perGroupTaskIdsKey]);

  // Unused import guard for limit in case needed later
  void limit;

  const handleDownload = async (chunksPath: string, att: TaskAttachmentMeta) => {
    try {
      const url = await resolveTaskAttachmentDataUrl(chunksPath, att);
      if (!url) {
        onToast('Attachment unavailable.');
        return;
      }
      downloadDataUrl(url, att.fileName);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to download attachment.');
    }
  };

  if (tasks.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-12 text-center">
        <ClipboardList className="w-7 h-7 text-slate-400 mx-auto mb-3" />
        <p className="text-sm font-medium text-slate-900 dark:text-white mb-1">
          No tasks assigned yet
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-5 max-w-md mx-auto">
          Create a task umbrella with a due date and either one shared question or private per-group questions.
        </p>
        {isClassInstructor && (
          <button
            type="button"
            onClick={onAddTask}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add First Task
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-200 dark:divide-[#2a2a2d] rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416]">
      {tasks.map((t) => {
        const isPerGroup = t.questionMode === 'per_group';
        const countdown = t.dueDate ? formatDeadlineCountdown(t.dueDate) : null;
        const assignedCount = assignmentCounts[t.id] || 0;
        const myPrivateAssignment = myAssignmentsByTaskId[t.id] || null;

        return (
          <div key={t.id} className="p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => isClassInstructor && onOpenTaskDetail(t, 'overview')}
                  className={`text-left font-display text-base font-semibold text-slate-900 dark:text-white ${
                    isClassInstructor ? 'hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer' : 'cursor-default'
                  }`}
                >
                  {t.title}
                </button>

                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 mt-1.5">
                  <span>{t.maxMarks} max marks</span>
                  {t.dueDate && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      Due {formatDeadlineDisplay(t.dueDate)}
                    </span>
                  )}
                  {countdown && (
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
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
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                      isPerGroup
                        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'bg-slate-200/70 dark:bg-[#1c1c1f] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {isPerGroup ? <Lock className="w-2.5 h-2.5" /> : <FileText className="w-2.5 h-2.5" />}
                    {isPerGroup ? 'Per-group questions' : 'Shared question'}
                  </span>
                  {t.groupLayout && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#1c1c1f] text-slate-600 dark:text-slate-300 text-[10px]">
                      {t.groupLayout === 'first_layout' ? 'First layout' : 'New layout'}
                    </span>
                  )}
                  {t.minGroupSize != null && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#1c1c1f] text-slate-600 dark:text-slate-300 text-[10px]">
                      <Users className="w-2.5 h-2.5" />
                      {t.minGroupSize}{t.maxGroupSize != null ? `–${t.maxGroupSize}` : '+'}
                    </span>
                  )}
                  {isClassInstructor && isPerGroup && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                      {assignedCount} / {teams.length} groups assigned
                    </span>
                  )}
                  <span className="text-slate-500 dark:text-slate-400">
                    Engine:{' '}
                    <span className="text-slate-700 dark:text-slate-200 font-medium">
                      {t.gradingEngineName || t.gradingEngineSnapshot?.name || 'Default'}
                    </span>
                  </span>
                </div>

                {t.description && (
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                    {t.description}
                  </p>
                )}
              </div>

              {isClassInstructor && (
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {onChangeGradingEngine && (
                    <select
                      aria-label={`Grading engine for ${t.title}`}
                      value={t.gradingEngineId || 'default'}
                      disabled={savingEngineTaskId === t.id}
                      onChange={async (e) => {
                        const nextId = e.target.value;
                        setSavingEngineTaskId(t.id);
                        try {
                          await onChangeGradingEngine(t, nextId);
                        } finally {
                          setSavingEngineTaskId(null);
                        }
                      }}
                      className="px-2 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-700 dark:text-slate-200 focus:outline-none focus:border-sky-500 disabled:opacity-50 cursor-pointer max-w-[175px]"
                    >
                      <option value="default">
                        Default ({formatEngineWeightLine(DEFAULT_GRADING_ENGINE)})
                      </option>
                      {gradingEngines.map((eng) => (
                        <option key={eng.id} value={eng.id}>
                          {eng.name} ({formatEngineWeightLine(eng)})
                        </option>
                      ))}
                      {t.gradingEngineId &&
                        t.gradingEngineId !== 'default' &&
                        !gradingEngines.some((eng) => eng.id === t.gradingEngineId) && (
                          <option value={t.gradingEngineId}>
                            {t.gradingEngineName || 'Saved Engine'}
                          </option>
                        )}
                    </select>
                  )}
                  {isPerGroup && (
                    <button
                      type="button"
                      onClick={() => onOpenTaskDetail(t, 'assignments')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer whitespace-nowrap"
                    >
                      Manage Questions
                    </button>
                  )}
                  {unassignedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenAutoAssign(t.minGroupSize, t.maxGroupSize)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 cursor-pointer whitespace-nowrap"
                    >
                      <Shuffle className="w-3 h-3" />
                      Group
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onEditTask(t)}
                    aria-label="Edit task"
                    className="p-1.5 text-slate-400 hover:text-sky-500 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteTaskId(t.id)}
                    aria-label="Delete task"
                    className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {confirmDeleteTaskId === t.id && isClassInstructor && (
              <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-rose-700 dark:text-rose-300 font-medium">
                  Delete &ldquo;{t.title}&rdquo;? This cannot be undone.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteTask(t);
                      setConfirmDeleteTaskId(null);
                    }}
                    className="px-2.5 py-1 rounded bg-rose-500 text-white font-semibold hover:bg-rose-400 cursor-pointer"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteTaskId(null)}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-[#2a2a2d] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Shared question box (visible to everyone when questionMode === 'shared') */}
            {!isPerGroup && (t.sharedQuestion?.title || t.sharedQuestion?.body || t.sharedQuestion?.attachment) && (
              <div className="rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50/70 dark:bg-[#0a0a0b] p-3.5 space-y-1.5">
                <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Assigned Question
                </p>
                {t.sharedQuestion.title && (
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t.sharedQuestion.title}
                  </p>
                )}
                {t.sharedQuestion.body && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                    {t.sharedQuestion.body}
                  </p>
                )}
                {t.sharedQuestion.attachment && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleDownload(
                        `classes/${activeClass.id}/tasks/${t.id}/chunks`,
                        t.sharedQuestion!.attachment!,
                      )
                    }
                    className={`mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer ${
                      isClassInstructor
                        ? 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20'
                        : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                    }`}
                  >
                    <Download className="w-3 h-3" />
                    {t.sharedQuestion.attachment.fileName}
                  </button>
                )}
              </div>
            )}

            {/* Student private per-group question box */}
            {!isClassInstructor && isPerGroup && (
              <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-3.5 space-y-1.5">
                <p className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  <Lock className="w-3 h-3" />
                  Your Group&apos;s Private Question
                </p>
                {!myTeamId ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Join or form a team first to view your group&apos;s assigned question.
                  </p>
                ) : !myPrivateAssignment ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Waiting for your instructor to assign a question to your group.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {myPrivateAssignment.title && (
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {myPrivateAssignment.title}
                      </p>
                    )}
                    {myPrivateAssignment.body && (
                      <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {myPrivateAssignment.body}
                      </p>
                    )}
                    {myPrivateAssignment.attachment && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleDownload(
                            `classes/${activeClass.id}/tasks/${t.id}/assignments/${myTeamId}/chunks`,
                            myPrivateAssignment.attachment!,
                          )
                        }
                        className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        {myPrivateAssignment.attachment.fileName}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
