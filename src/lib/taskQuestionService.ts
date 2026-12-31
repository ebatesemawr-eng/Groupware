import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { generateSafeId } from './crypto.ts';
import { db } from './firebase.ts';
import { handleFirestoreError, OperationType } from './firestoreErrors.ts';
import type {
  ClassEnrollment,
  ClassTeam,
  ClassTeamMember,
  GradingEngineSnapshot,
  TaskAttachmentChunk,
  TaskAttachmentMeta,
  TaskGroupLayout,
  TaskQuestion,
  TaskQuestionMode,
  TaskQuestionPayload,
  UserNotificationType,
} from './types.ts';

export const MAX_TASK_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const CHUNK_CHAR_SIZE = 550000;

export interface PendingTaskFile {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

function cleanStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function readFileAsDataUrl(file: File): Promise<PendingTaskFile> {
  if (file.size > MAX_TASK_ATTACHMENT_BYTES) {
    return Promise.reject(new Error(`"${file.name}" exceeds the 5 MB limit.`));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        fileName: cleanStr(file.name, 180) || 'attachment',
        mimeType: cleanStr(file.type || 'application/octet-stream', 120),
        sizeBytes: Math.max(1, file.size),
        dataUrl: String(reader.result || ''),
      });
    };
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export function formatDeadlineDisplay(dateStr: string): string {
  const trimmed = dateStr.trim();
  if (!trimmed) return 'No deadline';
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(trimmed);
  if (!match) return trimmed;
  const [, y, m, d, hh, mm] = match;
  const dateObj = new Date(
    Number(y),
    Number(m) - 1,
    Number(d),
    hh ? Number(hh) : 23,
    mm ? Number(mm) : 59,
  );
  if (Number.isNaN(dateObj.getTime())) return trimmed;
  const datePart = dateObj.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timePart = dateObj.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${datePart} · ${timePart}`;
}

export function splitDeadlineParts(dateStr: string): { date: string; time: string } {
  const trimmed = (dateStr || '').trim();
  const match = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/.exec(trimmed);
  if (match) {
    return { date: match[1], time: match[2] || '23:59' };
  }
  return { date: '', time: '23:59' };
}

export function joinDeadlineParts(date: string, time: string): string {
  const cleanDate = date.trim();
  if (!cleanDate) return '';
  const cleanTime = /^\d{2}:\d{2}$/.test(time.trim()) ? time.trim() : '23:59';
  return `${cleanDate}T${cleanTime}`;
}

async function clearChunks(chunksCollectionPath: string): Promise<void> {
  const snap = await getDocs(query(collection(db, chunksCollectionPath), limit(40))).catch(() => null);
  if (!snap || snap.empty) return;
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit().catch(() => undefined);
}

async function writeAttachmentToPath(
  chunksCollectionPath: string,
  file: PendingTaskFile,
  uploaderUid: string,
): Promise<TaskAttachmentMeta> {
  await clearChunks(chunksCollectionPath);
  if (file.dataUrl.length <= CHUNK_CHAR_SIZE) {
    return {
      fileName: cleanStr(file.fileName, 180),
      mimeType: cleanStr(file.mimeType || 'application/octet-stream', 120),
      sizeBytes: Math.max(1, file.sizeBytes),
      dataUrl: file.dataUrl,
      isChunked: false,
      chunkCount: 0,
    };
  }
  const chunks: string[] = [];
  for (let i = 0; i < file.dataUrl.length; i += CHUNK_CHAR_SIZE) {
    chunks.push(file.dataUrl.slice(i, i + CHUNK_CHAR_SIZE));
  }
  if (chunks.length > 30) {
    throw new Error('File is too large to store. Please upload a file under 5 MB.');
  }
  const batch = writeBatch(db);
  chunks.forEach((data, index) => {
    const chunkId = `chk_${String(index).padStart(3, '0')}`;
    batch.set(doc(db, chunksCollectionPath, chunkId), {
      id: chunkId,
      index,
      data,
      uploadedBy: uploaderUid,
      createdAt: serverTimestamp(),
    });
  });
  await batch.commit();
  return {
    fileName: cleanStr(file.fileName, 180),
    mimeType: cleanStr(file.mimeType || 'application/octet-stream', 120),
    sizeBytes: Math.max(1, file.sizeBytes),
    isChunked: true,
    chunkCount: chunks.length,
  };
}

async function copyChunksBetweenPaths(
  srcChunksPath: string,
  destChunksPath: string,
  uploaderUid: string,
): Promise<void> {
  await clearChunks(destChunksPath);
  const snap = await getDocs(query(collection(db, srcChunksPath), orderBy('index', 'asc'), limit(40)));
  if (snap.empty) return;
  const batch = writeBatch(db);
  snap.docs.forEach((d) => {
    const row = d.data() as TaskAttachmentChunk;
    batch.set(doc(db, destChunksPath, d.id), {
      id: row.id,
      index: row.index,
      data: row.data,
      uploadedBy: uploaderUid,
      createdAt: serverTimestamp(),
    });
  });
  await batch.commit();
}

export async function resolveTaskAttachmentDataUrl(
  chunksCollectionPath: string,
  attachment: TaskAttachmentMeta,
): Promise<string> {
  if (!attachment.isChunked && attachment.dataUrl) {
    return attachment.dataUrl;
  }
  const snap = await getDocs(query(collection(db, chunksCollectionPath), orderBy('index', 'asc'), limit(40)));
  return snap.docs
    .map((d) => (d.data() as TaskAttachmentChunk).data || '')
    .join('');
}

// --- Notifications (privacy-safe: only task title + change type, never question prompt) ---

async function notifyUsers(input: {
  userIds: string[];
  type: UserNotificationType;
  title: string;
  message: string;
  actorName: string;
  classId: string;
}): Promise<void> {
  const uniqueIds = Array.from(new Set(input.userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;
  const safeTitle = cleanStr(input.title, 120);
  const safeMsg = cleanStr(input.message, 280);
  const safeActor = cleanStr(input.actorName || 'Instructor', 80);

  try {
    for (let i = 0; i < uniqueIds.length; i += 200) {
      const batch = writeBatch(db);
      for (const uid of uniqueIds.slice(i, i + 200)) {
        const nid = generateSafeId('unotif');
        batch.set(doc(db, 'users', uid, 'notifications', nid), {
          id: nid,
          userId: uid,
          targetMode: 'student',
          type: input.type,
          title: safeTitle,
          message: safeMsg,
          actorName: safeActor,
          classId: input.classId,
          read: false,
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch {
    // Non-blocking notification failure
  }
}

async function getEnrolledStudentIds(classId: string, excludeUid: string): Promise<string[]> {
  const snap = await getDocs(query(collection(db, 'classes', classId, 'enrollments'), limit(150)));
  return snap.docs
    .map((d) => (d.data() as ClassEnrollment).userId)
    .filter((uid) => uid && uid !== excludeUid);
}

async function getTeamMemberIds(classId: string, teamId: string, excludeUid: string): Promise<string[]> {
  const snap = await getDocs(
    query(collection(db, 'classes', classId, 'teams', teamId, 'members'), limit(40)),
  );
  return snap.docs
    .map((d) => (d.data() as ClassTeamMember).userId)
    .filter((uid) => uid && uid !== excludeUid);
}

// --- Balanced Random Assignment (pure helper for easy verification) ---

export function buildBalancedRandomAssignments(
  teams: Array<{ id: string; teamName: string }>,
  questions: Array<{ id: string }>,
): Array<{ teamId: string; teamName: string; questionId: string }> {
  if (teams.length === 0 || questions.length === 0) return [];
  const shuffledQ = [...questions];
  for (let i = shuffledQ.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledQ[i], shuffledQ[j]] = [shuffledQ[j], shuffledQ[i]];
  }
  const shuffledTeams = [...teams];
  for (let i = shuffledTeams.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledTeams[i], shuffledTeams[j]] = [shuffledTeams[j], shuffledTeams[i]];
  }
  // Round-robin after shuffle so questions repeat evenly when questions.length < teams.length
  return shuffledTeams.map((team, idx) => ({
    teamId: team.id,
    teamName: team.teamName,
    questionId: shuffledQ[idx % shuffledQ.length].id,
  }));
}

// --- Task Umbrella Updates (with targeted change notifications) ---

export async function updateClassTask(input: {
  classId: string;
  taskId: string;
  instructorUid: string;
  instructorName: string;
  previousTitle: string;
  previousDueDate: string;
  previousQuestionMode?: TaskQuestionMode;
  previousSharedQuestion?: TaskQuestionPayload | null;
  title: string;
  description: string;
  maxMarks: number;
  dueDate: string;
  groupLayout?: TaskGroupLayout;
  minGroupSize?: number;
  maxGroupSize?: number | null;
  allowStudentCreateGroup?: boolean;
  questionMode: TaskQuestionMode;
  sharedQuestionTitle?: string;
  sharedQuestionBody?: string;
  sharedAttachmentFile?: PendingTaskFile | null;
  removeSharedAttachment?: boolean;
  gradingEngineId?: string | null;
  gradingEngineName?: string | null;
  gradingEngineSnapshot?: GradingEngineSnapshot | null;
}): Promise<void> {
  const cleanTitle = cleanStr(input.title, 140);
  const cleanDue = cleanStr(input.dueDate, 40);
  const taskPath = `classes/${input.classId}/tasks/${input.taskId}`;
  const chunksPath = `${taskPath}/chunks`;

  let nextSharedQuestion: TaskQuestionPayload | null = input.previousSharedQuestion || null;
  let sharedQuestionChanged = false;

  if (input.questionMode === 'shared') {
    const qTitle = cleanStr(input.sharedQuestionTitle || '', 140);
    const qBody = cleanStr(input.sharedQuestionBody || '', 4000);
    let attachment: TaskAttachmentMeta | null = input.previousSharedQuestion?.attachment || null;

    if (input.removeSharedAttachment) {
      await clearChunks(chunksPath);
      attachment = null;
      sharedQuestionChanged = true;
    } else if (input.sharedAttachmentFile) {
      attachment = await writeAttachmentToPath(chunksPath, input.sharedAttachmentFile, input.instructorUid);
      sharedQuestionChanged = true;
    }

    if (
      qTitle !== (input.previousSharedQuestion?.title || '') ||
      qBody !== (input.previousSharedQuestion?.body || '')
    ) {
      sharedQuestionChanged = true;
    }
    nextSharedQuestion = qTitle || qBody || attachment ? { title: qTitle, body: qBody, attachment } : null;
  }

  const payload: Record<string, unknown> = {
    title: cleanTitle,
    description: cleanStr(input.description, 1000),
    maxMarks: Math.max(1, Math.min(1000, Math.round(input.maxMarks))),
    dueDate: cleanDue,
    questionMode: input.questionMode,
    sharedQuestion: input.questionMode === 'shared' ? nextSharedQuestion : null,
    updatedAt: serverTimestamp(),
  };

  if (input.groupLayout) payload.groupLayout = input.groupLayout;
  if (input.minGroupSize !== undefined) {
    const safeMin = Math.max(2, Math.min(200, Math.floor(input.minGroupSize)));
    payload.minGroupSize = safeMin;
    if (input.maxGroupSize === null) {
      payload.maxGroupSize = null;
    } else if (input.maxGroupSize !== undefined) {
      const safeMax = Math.max(safeMin, Math.min(200, Math.floor(input.maxGroupSize)));
      payload.maxGroupSize = safeMax;
    }
  }
  if (input.allowStudentCreateGroup !== undefined) {
    payload.allowStudentCreateGroup = input.allowStudentCreateGroup;
  }
  if (input.gradingEngineId !== undefined) {
    payload.gradingEngineId = input.gradingEngineId;
  }
  if (input.gradingEngineName !== undefined) {
    payload.gradingEngineName = input.gradingEngineName ? cleanStr(input.gradingEngineName, 80) : null;
  }
  if (input.gradingEngineSnapshot !== undefined) {
    payload.gradingEngineSnapshot = input.gradingEngineSnapshot;
  }

  try {
    await updateDoc(doc(db, taskPath), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, taskPath);
  }

  const deadlineChanged = cleanDue !== (input.previousDueDate || '').trim();
  const modeChanged = input.questionMode !== (input.previousQuestionMode || 'shared');

  if (deadlineChanged || (input.questionMode === 'shared' && (sharedQuestionChanged || modeChanged))) {
    const studentIds = await getEnrolledStudentIds(input.classId, input.instructorUid);
    if (deadlineChanged) {
      const displayDue = cleanDue ? formatDeadlineDisplay(cleanDue) : 'removed';
      await notifyUsers({
        userIds: studentIds,
        type: 'task_deadline_changed',
        title: `Deadline updated · ${cleanTitle}`,
        message: `New deadline for "${cleanTitle}": ${displayDue}.`,
        actorName: input.instructorName,
        classId: input.classId,
      });
    }
    if (input.questionMode === 'shared' && (sharedQuestionChanged || modeChanged)) {
      await notifyUsers({
        userIds: studentIds,
        type: 'task_question_updated',
        title: `Question updated · ${cleanTitle}`,
        message: `The question for "${cleanTitle}" was updated. Open the task to view it.`,
        actorName: input.instructorName,
        classId: input.classId,
      });
    }
  }
}

export async function saveSharedQuestionAttachment(input: {
  classId: string;
  taskId: string;
  instructorUid: string;
  questionTitle: string;
  questionBody: string;
  file: PendingTaskFile;
}): Promise<TaskQuestionPayload> {
  const taskPath = `classes/${input.classId}/tasks/${input.taskId}`;
  const attachment = await writeAttachmentToPath(
    `${taskPath}/chunks`,
    input.file,
    input.instructorUid,
  );
  const sharedQuestion: TaskQuestionPayload = {
    title: cleanStr(input.questionTitle, 140),
    body: cleanStr(input.questionBody, 4000),
    attachment,
  };
  await updateDoc(doc(db, taskPath), {
    sharedQuestion,
    updatedAt: serverTimestamp(),
  });
  return sharedQuestion;
}

// --- Question Bank CRUD (instructor-only) ---

export async function createTaskQuestion(input: {
  classId: string;
  taskId: string;
  instructorUid: string;
  title: string;
  body: string;
  file?: PendingTaskFile | null;
}): Promise<TaskQuestion> {
  const questionId = generateSafeId('qst');
  const qPath = `classes/${input.classId}/tasks/${input.taskId}/questions/${questionId}`;
  let attachment: TaskAttachmentMeta | null = null;
  if (input.file) {
    attachment = await writeAttachmentToPath(`${qPath}/chunks`, input.file, input.instructorUid);
  }
  const data = {
    id: questionId,
    taskId: input.taskId,
    classId: input.classId,
    title: cleanStr(input.title, 140),
    body: cleanStr(input.body, 4000),
    attachment,
    createdBy: input.instructorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, qPath), data);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, qPath);
  }
  return data as unknown as TaskQuestion;
}

export async function updateTaskQuestion(input: {
  classId: string;
  taskId: string;
  taskTitle: string;
  question: TaskQuestion;
  instructorUid: string;
  instructorName: string;
  title: string;
  body: string;
  newFile?: PendingTaskFile | null;
  removeFile?: boolean;
  syncAssignedTeamIds: string[];
}): Promise<void> {
  const qPath = `classes/${input.classId}/tasks/${input.taskId}/questions/${input.question.id}`;
  let attachment: TaskAttachmentMeta | null = input.question.attachment || null;

  if (input.removeFile) {
    await clearChunks(`${qPath}/chunks`);
    attachment = null;
  } else if (input.newFile) {
    attachment = await writeAttachmentToPath(`${qPath}/chunks`, input.newFile, input.instructorUid);
  }

  const nextTitle = cleanStr(input.title, 140);
  const nextBody = cleanStr(input.body, 4000);

  try {
    await updateDoc(doc(db, qPath), {
      title: nextTitle,
      body: nextBody,
      attachment,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, qPath);
  }

  // Sync changes to groups already assigned this question (if checked by instructor)
  if (input.syncAssignedTeamIds.length > 0) {
    const notifiedUids: string[] = [];
    for (const teamId of input.syncAssignedTeamIds) {
      const assignPath = `classes/${input.classId}/tasks/${input.taskId}/assignments/${teamId}`;
      if (input.removeFile) {
        await clearChunks(`${assignPath}/chunks`);
      } else if (input.newFile && attachment?.isChunked) {
        await copyChunksBetweenPaths(`${qPath}/chunks`, `${assignPath}/chunks`, input.instructorUid);
      } else if (input.newFile && !attachment?.isChunked) {
        await clearChunks(`${assignPath}/chunks`);
      }
      await updateDoc(doc(db, assignPath), {
        title: nextTitle,
        body: nextBody,
        attachment,
        updatedAt: serverTimestamp(),
      });
      const memberIds = await getTeamMemberIds(input.classId, teamId, input.instructorUid);
      notifiedUids.push(...memberIds);
    }

    await notifyUsers({
      userIds: notifiedUids,
      type: 'task_question_updated',
      title: `Question updated · ${input.taskTitle}`,
      message: `Your group's question for "${input.taskTitle}" was updated. Open the task to view the latest version.`,
      actorName: input.instructorName,
      classId: input.classId,
    });
  }
}

export async function deleteTaskQuestion(input: {
  classId: string;
  taskId: string;
  questionId: string;
  unassignTeamIds?: string[];
}): Promise<void> {
  const qPath = `classes/${input.classId}/tasks/${input.taskId}/questions/${input.questionId}`;
  try {
    await clearChunks(`${qPath}/chunks`);
    await deleteDoc(doc(db, qPath));
    if (input.unassignTeamIds && input.unassignTeamIds.length > 0) {
      for (const teamId of input.unassignTeamIds) {
        const assignPath = `classes/${input.classId}/tasks/${input.taskId}/assignments/${teamId}`;
        await clearChunks(`${assignPath}/chunks`);
        await deleteDoc(doc(db, assignPath));
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, qPath);
  }
}

// --- Private Per-Group Assignment CRUD ---

export async function assignQuestionToTeam(input: {
  classId: string;
  taskId: string;
  taskTitle: string;
  team: ClassTeam;
  question: TaskQuestion;
  instructorUid: string;
  instructorName: string;
  mode: 'manual' | 'random';
  isSwap: boolean;
}): Promise<void> {
  const qChunksPath = `classes/${input.classId}/tasks/${input.taskId}/questions/${input.question.id}/chunks`;
  const assignPath = `classes/${input.classId}/tasks/${input.taskId}/assignments/${input.team.id}`;

  if (input.question.attachment?.isChunked) {
    await copyChunksBetweenPaths(qChunksPath, `${assignPath}/chunks`, input.instructorUid);
  } else {
    await clearChunks(`${assignPath}/chunks`);
  }

  const data = {
    teamId: input.team.id,
    teamName: cleanStr(input.team.teamName, 150),
    taskId: input.taskId,
    classId: input.classId,
    questionId: input.question.id,
    title: cleanStr(input.question.title, 140),
    body: cleanStr(input.question.body, 4000),
    attachment: input.question.attachment || null,
    assignedBy: input.instructorUid,
    assignedMode: input.mode,
    assignedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, assignPath), data);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, assignPath);
  }

  const memberIds = await getTeamMemberIds(input.classId, input.team.id, input.instructorUid);
  await notifyUsers({
    userIds: memberIds,
    type: input.isSwap ? 'task_question_updated' : 'task_question_assigned',
    title: input.isSwap
      ? `Question changed · ${input.taskTitle}`
      : `Question assigned · ${input.taskTitle}`,
    message: input.isSwap
      ? `Your group's question for "${input.taskTitle}" was changed. Open the task to view it.`
      : `Your group was assigned a question for "${input.taskTitle}". Open the task to view it.`,
    actorName: input.instructorName,
    classId: input.classId,
  });
}

export async function clearTeamAssignment(
  classId: string,
  taskId: string,
  teamId: string,
): Promise<void> {
  const assignPath = `classes/${classId}/tasks/${taskId}/assignments/${teamId}`;
  try {
    await clearChunks(`${assignPath}/chunks`);
    await deleteDoc(doc(db, assignPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, assignPath);
  }
}

export async function applyBulkAssignments(input: {
  classId: string;
  taskId: string;
  taskTitle: string;
  teams: ClassTeam[];
  questionsById: Map<string, TaskQuestion>;
  previousAssignedTeamIds: Set<string>;
  pairs: Array<{ teamId: string; questionId: string }>;
  instructorUid: string;
  instructorName: string;
  mode: 'manual' | 'random';
}): Promise<void> {
  const teamsById = new Map(input.teams.map((t) => [t.id, t]));
  for (const pair of input.pairs) {
    const team = teamsById.get(pair.teamId);
    const question = input.questionsById.get(pair.questionId);
    if (!team || !question) continue;
    await assignQuestionToTeam({
      classId: input.classId,
      taskId: input.taskId,
      taskTitle: input.taskTitle,
      team,
      question,
      instructorUid: input.instructorUid,
      instructorName: input.instructorName,
      mode: input.mode,
      isSwap: input.previousAssignedTeamIds.has(team.id),
    });
  }
}
