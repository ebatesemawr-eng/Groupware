import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { AutoAssignTeamOutput } from './autoAssign.ts';
import { generateInviteToken, generateSafeId, generateShortCode } from './crypto.ts';
import { db } from './firebase.ts';
import { handleFirestoreError, OperationType } from './firestoreErrors.ts';
import { createWorkspace, joinWorkspaceByCode } from './groupwareService.ts';
import type {
  ClassEnrollment,
  ClassRecord,
  ClassTask,
  ClassTeam,
  CodeResolutionResult,
  RemainderMode,
  UserClassEnrollment,
} from './types.ts';

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

function cleanStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

// --- A. Class Creation & Management ---

export async function createClass(input: {
  instructorUid: string;
  instructorName: string;
  className: string;
  customCode?: string;
  description: string;
  targetGroupSize: number;
  maxGroupSize: number;
  allowStudentCreateGroup: boolean;
  remainderMode: RemainderMode;
  formationDeadline: string;
}): Promise<ClassRecord> {
  const classId = generateSafeId('cls');
  const classCode = input.customCode?.trim()
    ? normalizeCode(input.customCode)
    : generateShortCode('CLS', 5);
  if (classCode.length < 3 || classCode.length > 24) {
    throw new Error('Class code must be 3–24 letters, digits, or hyphens.');
  }

  const codeSnap = await getDoc(doc(db, 'classCodes', classCode));
  if (codeSnap.exists()) {
    throw new Error(`Class code ${classCode} is already in use. Choose another.`);
  }

  const targetGroupSize = Math.max(2, Math.min(20, Math.floor(input.targetGroupSize || 3)));
  const maxGroupSize = Math.max(targetGroupSize, Math.min(20, Math.floor(input.maxGroupSize || targetGroupSize + 1)));
  const className = cleanStr(input.className, 150);
  const instructorName = cleanStr(input.instructorName || 'Instructor', 80);

  // Batch 1: Parent class doc so subcollection & classCode rules can verify ownership
  const classDocData = {
    id: classId,
    className,
    classCode,
    description: cleanStr(input.description, 300),
    instructorId: input.instructorUid,
    instructorName,
    targetGroupSize,
    maxGroupSize,
    allowStudentCreateGroup: input.allowStudentCreateGroup,
    remainderMode: input.remainderMode,
    formationDeadline: cleanStr(input.formationDeadline, 40),
    studentCount: 0,
    teamCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'classes', classId), classDocData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `classes/${classId}`);
  }

  // Batch 2: Exact-match classCode lookup + instructor's class index
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'classCodes', classCode), {
      code: classCode,
      classId,
      className,
      instructorId: input.instructorUid,
      instructorName,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', input.instructorUid, 'classEnrollments', classId), {
      classId,
      className,
      classCode,
      role: 'instructor',
      joinedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `classes/${classId}`);
  }

  return classDocData as unknown as ClassRecord;
}

export async function updateClassRules(
  classId: string,
  rules: {
    targetGroupSize: number;
    maxGroupSize: number;
    allowStudentCreateGroup: boolean;
    remainderMode: RemainderMode;
    formationDeadline: string;
  },
): Promise<void> {
  const target = Math.max(2, Math.min(20, Math.floor(rules.targetGroupSize)));
  const max = Math.max(target, Math.min(20, Math.floor(rules.maxGroupSize)));
  try {
    await updateDoc(doc(db, 'classes', classId), {
      targetGroupSize: target,
      maxGroupSize: max,
      allowStudentCreateGroup: rules.allowStudentCreateGroup,
      remainderMode: rules.remainderMode,
      formationDeadline: cleanStr(rules.formationDeadline, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `classes/${classId}`);
  }
}

export async function fetchUserClasses(uid: string): Promise<ClassRecord[]> {
  const idxPath = `users/${uid}/classEnrollments`;
  let indexRows: UserClassEnrollment[] = [];
  try {
    const q = query(collection(db, idxPath), orderBy('joinedAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    indexRows = snap.docs.map((d) => d.data() as UserClassEnrollment);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, idxPath);
  }

  const loaded = await Promise.all(
    indexRows.map(async (row) => {
      try {
        const s = await getDoc(doc(db, 'classes', row.classId));
        return s.exists() ? (s.data() as ClassRecord) : null;
      } catch {
        return null;
      }
    }),
  );
  return loaded.filter((c): c is ClassRecord => c !== null);
}

// --- C. Enroll Student in Class (Google Classroom Model, Idempotent) ---

export async function enrollStudentInClass(input: {
  classId: string;
  userId: string;
  displayName: string;
  avatarUrl: string;
  knownClassName?: string;
  knownClassCode?: string;
  knownInstructorId?: string;
}): Promise<{ alreadyEnrolled: boolean; isOwner?: boolean; className: string; classCode: string }> {
  const classRef = doc(db, 'classes', input.classId);
  const enrollmentRef = doc(db, 'classes', input.classId, 'enrollments', input.userId);
  const userIdxRef = doc(db, 'users', input.userId, 'classEnrollments', input.classId);

  // If the signed-in user owns this class, open it directly without adding them as a student
  if (input.knownInstructorId && input.knownInstructorId === input.userId) {
    return {
      alreadyEnrolled: true,
      isOwner: true,
      className: input.knownClassName || 'Your Class',
      classCode: input.knownClassCode || '',
    };
  }

  // Idempotency check (safe when user is already enrolled)
  const existingEnrollment = await getDoc(enrollmentRef).catch(() => null);
  if (existingEnrollment && existingEnrollment.exists()) {
    const classSnap = await getDoc(classRef).catch(() => null);
    const cData = classSnap && classSnap.exists() ? (classSnap.data() as ClassRecord) : null;
    return {
      alreadyEnrolled: true,
      isOwner: Boolean(cData && cData.instructorId === input.userId),
      className: cData?.className || input.knownClassName || 'Class',
      classCode: cData?.classCode || input.knownClassCode || '',
    };
  }

  // Resolve metadata safely: try reading class doc (succeeds for owner/admin), else use lookup metadata
  let className = input.knownClassName || 'Class';
  let classCode = input.knownClassCode || 'CLS';
  const classSnap = await getDoc(classRef).catch(() => null);
  if (classSnap && classSnap.exists()) {
    const cData = classSnap.data() as ClassRecord;
    className = cData.className;
    classCode = cData.classCode;
    if (cData.instructorId === input.userId) {
      return {
        alreadyEnrolled: true,
        isOwner: true,
        className,
        classCode,
      };
    }
  }

  try {
    const batch = writeBatch(db);
    batch.set(enrollmentRef, {
      userId: input.userId,
      classId: input.classId,
      displayName: cleanStr(input.displayName || 'Student', 80),
      avatarUrl: cleanStr(input.avatarUrl || '', 500),
      teamId: '',
      teamName: '',
      joinedAt: serverTimestamp(),
    });
    batch.set(userIdxRef, {
      classId: input.classId,
      className: cleanStr(className, 150),
      classCode: cleanStr(classCode, 24),
      role: 'student',
      joinedAt: serverTimestamp(),
    });
    batch.update(classRef, {
      studentCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `classes/${input.classId}/enrollments/${input.userId}`);
  }

  return {
    alreadyEnrolled: false,
    className,
    classCode,
  };
}

export async function leaveClass(classId: string, userId: string): Promise<void> {
  const classRef = doc(db, 'classes', classId);
  const enrollmentRef = doc(db, 'classes', classId, 'enrollments', userId);
  const userIdxRef = doc(db, 'users', userId, 'classEnrollments', classId);
  try {
    const enrSnap = await getDoc(enrollmentRef).catch(() => null);
    const hasEnrollment = Boolean(enrSnap && enrSnap.exists());
    const batch = writeBatch(db);
    if (hasEnrollment) {
      batch.delete(enrollmentRef);
      batch.update(classRef, {
        studentCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    }
    batch.delete(userIdxRef);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `classes/${classId}/enrollments/${userId}`);
  }
}

// --- D. Team Creation & Atomic Transactional Join ---

export async function createClassTeam(input: {
  classRecord: ClassRecord;
  creatorUid: string;
  creatorName: string;
  avatarUrl: string;
  teamName: string;
  isInstructor: boolean;
  customMaxMembers?: number;
  addCreatorAsMember: boolean;
}): Promise<ClassTeam> {
  const { classRecord } = input;
  const teamId = generateSafeId('tm');
  const joinCode = generateShortCode('GRP', 5);
  const inviteToken = generateInviteToken();
  const teamName = cleanStr(input.teamName, 150);

  // Enforce class rule cap when a student creates a team (never trust browser-sent maxMembers)
  const maxMembers = input.isInstructor && input.customMaxMembers
    ? Math.max(2, Math.min(25, Math.floor(input.customMaxMembers)))
    : classRecord.maxGroupSize;

  // Create linked governance workspace so the team automatically has Propose-Approve-Commit & Audit
  const workspaceId = await createWorkspace({
    uid: input.creatorUid,
    displayName: input.creatorName,
    photoURL: input.avatarUrl,
    title: `${classRecord.className} — ${teamName}`.slice(0, 100),
    courseCode: classRecord.classCode,
    description: `Governed team workspace inside ${classRecord.className}.`,
    maxMarks: 50,
    weights: { proposals: 40, commits: 25, reviews: 25, consistency: 10 },
    equityCurve: 'linear',
    quorumMode: 'strict_majority',
  });

  const initialCount = input.addCreatorAsMember ? 1 : 0;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'classes', classRecord.id, 'teams', teamId), {
      id: teamId,
      classId: classRecord.id,
      workspaceId,
      teamName,
      joinCode,
      inviteToken,
      maxMembers,
      memberCount: initialCount,
      isLocked: false,
      createdBy: input.creatorUid,
      leaderUserId: input.addCreatorAsMember ? input.creatorUid : '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'teamJoinCodes', joinCode), {
      code: joinCode,
      classId: classRecord.id,
      teamId,
      teamName,
      createdBy: input.creatorUid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'classes', classRecord.id), {
      teamCount: increment(1),
      updatedAt: serverTimestamp(),
    });

    if (input.addCreatorAsMember) {
      batch.set(doc(db, 'classes', classRecord.id, 'teams', teamId, 'members', input.creatorUid), {
        userId: input.creatorUid,
        teamId,
        classId: classRecord.id,
        displayName: cleanStr(input.creatorName, 80),
        avatarUrl: cleanStr(input.avatarUrl, 500),
        joinedAt: serverTimestamp(),
      });
      const enrollRef = doc(db, 'classes', classRecord.id, 'enrollments', input.creatorUid);
      const enrollSnap = await getDoc(enrollRef);
      if (enrollSnap.exists()) {
        batch.update(enrollRef, { teamId, teamName });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `classes/${classRecord.id}/teams/${teamId}`);
  }

  return {
    id: teamId,
    classId: classRecord.id,
    workspaceId,
    teamName,
    joinCode,
    inviteToken,
    maxMembers,
    memberCount: initialCount,
    isLocked: false,
    createdBy: input.creatorUid,
    leaderUserId: input.addCreatorAsMember ? input.creatorUid : '',
  };
}

/**
 * Ensures a class team member also holds a membership doc in the team's linked
 * governance workspace (handles both self-join and instructor auto-assign).
 */
export async function ensureTeamWorkspaceAccess(input: {
  workspaceId: string;
  userId: string;
  displayName: string;
  avatarUrl: string;
  title: string;
  courseCode: string;
  asInstructor?: boolean;
}): Promise<void> {
  if (!input.workspaceId) return;
  const userMemRef = doc(db, 'users', input.userId, 'memberships', input.workspaceId);
  const existingMem = await getDoc(userMemRef).catch(() => null);
  if (existingMem && existingMem.exists()) return;

  const targetRole = input.asInstructor ? 'instructor' : 'member';
  const wsMemberRef = doc(db, 'workspaces', input.workspaceId, 'members', input.userId);
  const wsRef = doc(db, 'workspaces', input.workspaceId);

  try {
    const existingWsMember = await getDoc(wsMemberRef).catch(() => null);
    const createdNewMember = !(existingWsMember && existingWsMember.exists());

    const batch = writeBatch(db);
    if (createdNewMember) {
      batch.set(wsMemberRef, {
        uid: input.userId,
        workspaceId: input.workspaceId,
        displayName: cleanStr(input.displayName || (input.asInstructor ? 'Instructor' : 'Student'), 80),
        avatarUrl: cleanStr(input.avatarUrl || '', 500),
        teamRole: targetRole,
        isDemoRoster: false,
        proposalsCreated: 0,
        proposalsCommitted: 0,
        proposalsRejected: 0,
        reviewsCast: 0,
        weightedImpact: 0,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(userMemRef, {
      workspaceId: input.workspaceId,
      title: cleanStr(input.title || 'Team Workspace', 100),
      courseCode: cleanStr(input.courseCode || 'TEAM', 40),
      teamRole: targetRole,
      joinedAt: serverTimestamp(),
    });
    await batch.commit();

    if (createdNewMember && !input.asInstructor) {
      await updateDoc(wsRef, {
        memberCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${input.workspaceId}/members/${input.userId}`);
  }
}

/**
 * Transactional team join mirroring SQL BEGIN ... FOR UPDATE ... COMMIT.
 * Prevents race conditions on last available seat and prevents joining two teams at once.
 */
export async function joinClassTeamTransactional(input: {
  classId: string;
  teamId: string;
  userId: string;
  displayName: string;
  avatarUrl: string;
}): Promise<{ teamName: string; workspaceId: string }> {
  // Ensure user is enrolled in the parent class first
  await enrollStudentInClass({
    classId: input.classId,
    userId: input.userId,
    displayName: input.displayName,
    avatarUrl: input.avatarUrl,
  });

  const classRef = doc(db, 'classes', input.classId);
  const enrollmentRef = doc(db, 'classes', input.classId, 'enrollments', input.userId);
  const teamRef = doc(db, 'classes', input.classId, 'teams', input.teamId);
  const memberRef = doc(db, 'classes', input.classId, 'teams', input.teamId, 'members', input.userId);

  let joined: { teamName: string; workspaceId: string; className: string; classCode: string };
  try {
    joined = await runTransaction(db, async (tx) => {
      const classSnap = await tx.get(classRef);
      if (!classSnap.exists()) throw new Error('Class does not exist.');
      const cls = classSnap.data() as ClassRecord;

      // Deadline guard
      if (cls.formationDeadline) {
        const deadlineMs = Date.parse(`${cls.formationDeadline}T23:59:59Z`);
        if (!Number.isNaN(deadlineMs) && Date.now() > deadlineMs) {
          throw new Error('The team formation deadline for this class has passed.');
        }
      }

      // Single-group lock check
      const enrollSnap = await tx.get(enrollmentRef);
      if (enrollSnap.exists()) {
        const enr = enrollSnap.data() as ClassEnrollment;
        if (enr.teamId && enr.teamId !== input.teamId) {
          throw new Error(`You are already assigned to ${enr.teamName || 'another team'} in this class.`);
        }
      }

      const memberSnap = await tx.get(memberRef);
      const teamSnap = await tx.get(teamRef);
      if (!teamSnap.exists()) throw new Error('Team does not exist.');
      const team = teamSnap.data() as ClassTeam;

      if (memberSnap.exists()) {
        return {
          teamName: team.teamName,
          workspaceId: team.workspaceId,
          className: cls.className,
          classCode: cls.classCode,
        };
      }

      if (team.isLocked) {
        throw new Error(`${team.teamName} is locked and no longer accepting new members.`);
      }
      if (team.memberCount >= team.maxMembers) {
        throw new Error(`${team.teamName} is already at full capacity (${team.maxMembers}/${team.maxMembers}).`);
      }

      tx.set(memberRef, {
        userId: input.userId,
        teamId: input.teamId,
        classId: input.classId,
        displayName: cleanStr(input.displayName || 'Student', 80),
        avatarUrl: cleanStr(input.avatarUrl || '', 500),
        joinedAt: serverTimestamp(),
      });
      tx.update(teamRef, {
        memberCount: team.memberCount + 1,
        updatedAt: serverTimestamp(),
      });
      if (enrollSnap.exists()) {
        tx.update(enrollmentRef, {
          teamId: input.teamId,
          teamName: team.teamName,
        });
      }

      return {
        teamName: team.teamName,
        workspaceId: team.workspaceId,
        className: cls.className,
        classCode: cls.classCode,
      };
    });
  } catch (error) {
    if (
      error instanceof Error &&
      /deadline|already assigned|locked|capacity|does not exist/i.test(error.message)
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `classes/${input.classId}/teams/${input.teamId}`);
  }

  // Ensure access to the team's linked governance workspace
  if (joined.workspaceId) {
    await ensureTeamWorkspaceAccess({
      workspaceId: joined.workspaceId,
      userId: input.userId,
      displayName: input.displayName,
      avatarUrl: input.avatarUrl,
      title: `${joined.className} — ${joined.teamName}`.slice(0, 100),
      courseCode: joined.classCode,
    }).catch(() => undefined);
  }

  return { teamName: joined.teamName, workspaceId: joined.workspaceId };
}

export async function toggleTeamLock(classId: string, teamId: string, isLocked: boolean): Promise<void> {
  const ref = doc(db, 'classes', classId, 'teams', teamId);
  try {
    await updateDoc(ref, {
      isLocked,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, ref.path);
  }
}

export async function executeAutoAssign(input: {
  classRecord: ClassRecord;
  instructorUid: string;
  instructorName: string;
  plan: AutoAssignTeamOutput[];
  lockAfterAssign: boolean;
  existingTeams: ClassTeam[];
}): Promise<void> {
  const { classRecord, plan, lockAfterAssign, existingTeams } = input;
  let newTeamsCreated = 0;

  for (const item of plan) {
    let targetTeamId = item.teamId;
    if (item.isNew) {
      const created = await createClassTeam({
        classRecord,
        creatorUid: input.instructorUid,
        creatorName: input.instructorName,
        avatarUrl: '',
        teamName: item.teamName,
        isInstructor: true,
        customMaxMembers: item.maxMembers,
        addCreatorAsMember: false,
      });
      targetTeamId = created.id;
      newTeamsCreated += 1;
    }

    const batch = writeBatch(db);
    const teamRef = doc(db, 'classes', classRecord.id, 'teams', targetTeamId);
    batch.update(teamRef, {
      maxMembers: item.maxMembers,
      memberCount: item.finalCount,
      ...(lockAfterAssign ? { isLocked: true } : {}),
      updatedAt: serverTimestamp(),
    });

    for (const s of item.addedStudents) {
      batch.set(doc(db, 'classes', classRecord.id, 'teams', targetTeamId, 'members', s.userId), {
        userId: s.userId,
        teamId: targetTeamId,
        classId: classRecord.id,
        displayName: cleanStr(s.displayName, 80),
        avatarUrl: cleanStr(s.avatarUrl, 500),
        joinedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'classes', classRecord.id, 'enrollments', s.userId), {
        teamId: targetTeamId,
        teamName: item.teamName,
      });
    }
    await batch.commit();
  }

  if (lockAfterAssign) {
    const batch = writeBatch(db);
    for (const t of existingTeams) {
      if (!t.isLocked) {
        batch.update(doc(db, 'classes', classRecord.id, 'teams', t.id), {
          isLocked: true,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  }

  void newTeamsCreated;
}

// --- E. Smart 1-Box Invite Code Resolution (Exact Blueprint Order) ---

export async function resolveAndApplyCode(input: {
  rawCode: string;
  userId: string;
  displayName: string;
  avatarUrl: string;
}): Promise<CodeResolutionResult> {
  const code = normalizeCode(input.rawCode);
  if (!code || code.length < 3 || code.length > 32) {
    return { kind: 'none', code, label: 'Enter a valid invite code.' };
  }

  // 1. Check classCodes (Google Classroom student enrollment)
  const clsLookupSnap = await getDoc(doc(db, 'classCodes', code)).catch(() => null);
  if (clsLookupSnap && clsLookupSnap.exists()) {
    const data = clsLookupSnap.data();
    const classId = String(data.classId);
    const enrolled = await enrollStudentInClass({
      classId,
      userId: input.userId,
      displayName: input.displayName,
      avatarUrl: input.avatarUrl,
      knownClassName: String(data.className || 'Class'),
      knownClassCode: String(data.code || code),
      knownInstructorId: String(data.instructorId || ''),
    });
    return {
      kind: 'class_code',
      code,
      label: enrolled.isOwner
        ? `Opened your class ${enrolled.className}.`
        : enrolled.alreadyEnrolled
          ? `Already enrolled in ${enrolled.className}.`
          : `Joined class ${enrolled.className}.`,
      roleApplied: enrolled.isOwner ? 'instructor' : 'student',
      classId,
    };
  }

  // 3. Check teamJoinCodes (join specific group inside class with transaction lock)
  const teamLookupSnap = await getDoc(doc(db, 'teamJoinCodes', code)).catch(() => null);
  if (teamLookupSnap && teamLookupSnap.exists()) {
    const data = teamLookupSnap.data();
    const classId = String(data.classId);
    const teamId = String(data.teamId);
    const res = await joinClassTeamTransactional({
      classId,
      teamId,
      userId: input.userId,
      displayName: input.displayName,
      avatarUrl: input.avatarUrl,
    });
    return {
      kind: 'team_join',
      code,
      label: `Joined team ${res.teamName}.`,
      roleApplied: 'student',
      classId,
      teamId,
      workspaceId: res.workspaceId,
    };
  }

  // 4. Fallback: standalone workspace invite code (GW-XXX-XXX)
  const wsLookupSnap = await getDoc(doc(db, 'inviteCodes', code)).catch(() => null);
  if (wsLookupSnap && wsLookupSnap.exists()) {
    const joined = await joinWorkspaceByCode({
      uid: input.userId,
      displayName: input.displayName,
      photoURL: input.avatarUrl,
      rawCode: code,
    });
    return {
      kind: 'workspace_invite',
      code,
      label: `Joined workspace ${joined.title}.`,
      roleApplied: 'student',
      workspaceId: joined.workspaceId,
    };
  }

  throw new Error('No teacher, class, or team matched that invite code.');
}

// --- F. Class Tasks ---

export async function createClassTask(input: {
  classId: string;
  instructorUid: string;
  title: string;
  description: string;
  maxMarks: number;
  dueDate: string;
}): Promise<ClassTask> {
  const taskId = generateSafeId('tsk');
  const data = {
    id: taskId,
    classId: input.classId,
    title: cleanStr(input.title, 140),
    description: cleanStr(input.description, 1000),
    maxMarks: Math.max(1, Math.min(1000, Math.round(input.maxMarks))),
    dueDate: cleanStr(input.dueDate, 40),
    createdBy: input.instructorUid,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'classes', input.classId, 'tasks', taskId), data);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `classes/${input.classId}/tasks/${taskId}`);
  }
  return data as unknown as ClassTask;
}

export async function deleteClassTask(classId: string, taskId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'classes', classId, 'tasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `classes/${classId}/tasks/${taskId}`);
  }
}
