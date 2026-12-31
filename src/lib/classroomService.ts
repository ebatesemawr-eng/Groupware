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
  where,
  writeBatch,
} from 'firebase/firestore';
import type { AutoAssignTeamOutput } from './autoAssign.ts';
import { generateInviteToken, generateSafeId, generateShortCode } from './crypto.ts';
import { auth, db } from './firebase.ts';
import { handleFirestoreError, OperationType } from './firestoreErrors.ts';
import { createWorkspace, joinWorkspaceByCode } from './groupwareService.ts';
import { sendUserNotification } from './notificationService.ts';
import type {
  ClassEnrollment,
  ClassJoinRequest,
  ClassRecord,
  ClassTask,
  ClassTeam,
  CodeResolutionResult,
  GradingEngineSnapshot,
  RemainderMode,
  TaskGroupLayout,
  TaskQuestionMode,
  TaskQuestionPayload,
  TeacherProfile,
  UserClassEnrollment,
  UserClassJoinRequest,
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
  maxGroupSize?: number | null;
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

  const targetGroupSize = Math.floor(input.targetGroupSize);
  if (!Number.isFinite(targetGroupSize) || targetGroupSize < 2 || targetGroupSize > 200) {
    throw new Error('Minimum group size must be at least 2 (between 2 and 200).');
  }
  const hasMax = input.maxGroupSize !== null && input.maxGroupSize !== undefined;
  const maxGroupSize = hasMax ? Math.floor(input.maxGroupSize!) : null;
  if (hasMax && (!Number.isFinite(maxGroupSize!) || maxGroupSize! < targetGroupSize || maxGroupSize! > 200)) {
    throw new Error(`Max group size must be between ${targetGroupSize} and 200.`);
  }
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
    maxGroupSize?: number | null;
    allowStudentCreateGroup: boolean;
    remainderMode: RemainderMode;
    formationDeadline: string;
  },
): Promise<void> {
  const target = Math.floor(rules.targetGroupSize);
  if (!Number.isFinite(target) || target < 2 || target > 200) {
    throw new Error('Minimum group size must be at least 2 (between 2 and 200).');
  }
  const hasMax = rules.maxGroupSize !== null && rules.maxGroupSize !== undefined;
  const max = hasMax ? Math.floor(rules.maxGroupSize!) : null;
  if (hasMax && (!Number.isFinite(max!) || max! < target || max! > 200)) {
    throw new Error(`Max group size must be between ${target} and 200.`);
  }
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

export async function getTeacherProfile(teacherUid: string): Promise<TeacherProfile | null> {
  if (!teacherUid) return null;
  try {
    const snap = await getDoc(doc(db, 'teacherProfiles', teacherUid));
    if (snap.exists()) {
      return snap.data() as TeacherProfile;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `teacherProfiles/${teacherUid}`);
    return null;
  }
}

export async function updateClassTeacherProfile(
  classId: string,
  profile: {
    instructorBio?: string;
    instructorTeaches?: string;
    instructorAdvice?: string;
  },
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (profile.instructorBio !== undefined) {
    payload.instructorBio = cleanStr(profile.instructorBio, 1000);
  }
  if (profile.instructorTeaches !== undefined) {
    payload.instructorTeaches = cleanStr(profile.instructorTeaches, 300);
  }
  if (profile.instructorAdvice !== undefined) {
    payload.instructorAdvice = cleanStr(profile.instructorAdvice, 2000);
  }
  try {
    await updateDoc(doc(db, 'classes', classId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `classes/${classId}`);
  }
}

export async function updateClassAiAutoApproval(
  classId: string,
  enabled: boolean,
  rosterCsv?: string,
): Promise<void> {
  const payload: Record<string, unknown> = {
    aiAutoApprovalEnabled: enabled,
    updatedAt: serverTimestamp(),
  };
  if (rosterCsv !== undefined) {
    payload.rosterCsv = rosterCsv.slice(0, 100000);
  }
  try {
    await updateDoc(doc(db, 'classes', classId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `classes/${classId}`);
  }
}

export function parseRosterEmailsAndNames(rawCsv: string): { email: string; name?: string }[] {
  if (!rawCsv || !rawCsv.trim()) return [];
  const lines = rawCsv.split(/\r?\n/);
  const results: { email: string; name?: string }[] = [];
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(emailRegex);
    if (match) {
      const email = match[0].toLowerCase();
      const parts = trimmed.split(/[,;\t]/).map((p) => p.trim());
      const nonEmailPart = parts.find((p) => !p.includes('@') && p.length > 1);
      results.push({ email, name: nonEmailPart });
    }
  }
  return results;
}

export async function aiAutoApproveMatchingRequests(input: {
  classId: string;
  className: string;
  classCode: string;
  instructorUid: string;
  instructorName: string;
  requests: ClassJoinRequest[];
  rosterCsv: string;
}): Promise<{ approvedCount: number; matchedStudents: string[] }> {
  const rosterEntries = parseRosterEmailsAndNames(input.rosterCsv);
  if (rosterEntries.length === 0 || input.requests.length === 0) {
    return { approvedCount: 0, matchedStudents: [] };
  }

  const rosterEmailSet = new Set(rosterEntries.map((e) => e.email.toLowerCase()));
  const rosterNameLowerSet = new Set(
    rosterEntries.map((e) => (e.name ? e.name.toLowerCase().trim() : '')).filter(Boolean),
  );

  const matchedRequests = input.requests.filter((req) => {
    const reqEmail = (req.email || '').toLowerCase().trim();
    const reqName = (req.displayName || '').toLowerCase().trim();
    return (
      (reqEmail && rosterEmailSet.has(reqEmail)) ||
      (reqName && rosterNameLowerSet.has(reqName))
    );
  });

  if (matchedRequests.length === 0) {
    return { approvedCount: 0, matchedStudents: [] };
  }

  const count = await approveClassJoinRequestsBatch({
    classId: input.classId,
    className: input.className,
    classCode: input.classCode,
    instructorUid: input.instructorUid,
    instructorName: input.instructorName,
    requests: matchedRequests,
    approvedBy: 'ai_auto',
  });

  return {
    approvedCount: count,
    matchedStudents: matchedRequests.map((r) => r.displayName || r.email),
  };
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

  const [fromIndex, ownedSnap] = await Promise.all([
    Promise.all(
      indexRows.map(async (row) => {
        try {
          const s = await getDoc(doc(db, 'classes', row.classId));
          return s.exists() ? (s.data() as ClassRecord) : null;
        } catch {
          return null;
        }
      }),
    ),
    getDocs(query(collection(db, 'classes'), where('instructorId', '==', uid), limit(40))).catch(() => null),
  ]);

  const byId = new Map<string, ClassRecord>();
  for (const cls of fromIndex) {
    if (cls) byId.set(cls.id, cls);
  }
  if (ownedSnap) {
    for (const d of ownedSnap.docs) {
      const cls = d.data() as ClassRecord;
      if (!byId.has(cls.id)) {
        byId.set(cls.id, cls);
      }
    }
  }
  return Array.from(byId.values());
}


export async function fetchUserClassJoinRequests(uid: string): Promise<UserClassJoinRequest[]> {
  const path = `users/${uid}/classJoinRequests`;
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserClassJoinRequest);
  } catch {
    return [];
  }
}

export async function requestToJoinClass(input: {
  classId: string;
  className: string;
  classCode: string;
  instructorId: string;
  instructorName: string;
  userId: string;
  displayName: string;
  email: string;
  avatarUrl: string;
}): Promise<{
  status: 'pending' | 'already_enrolled' | 'is_owner';
  className: string;
  classCode: string;
}> {
  if (input.instructorId && input.instructorId === input.userId) {
    return { status: 'is_owner', className: input.className, classCode: input.classCode };
  }

  const enrollmentRef = doc(db, 'classes', input.classId, 'enrollments', input.userId);
  const existingEnrollment = await getDoc(enrollmentRef).catch(() => null);
  if (existingEnrollment && existingEnrollment.exists()) {
    return { status: 'already_enrolled', className: input.className, classCode: input.classCode };
  }

  const reqRef = doc(db, 'classes', input.classId, 'joinRequests', input.userId);
  const userReqRef = doc(db, 'users', input.userId, 'classJoinRequests', input.classId);
  const existingReq = await getDoc(reqRef).catch(() => null);
  const existingUserReq = await getDoc(userReqRef).catch(() => null);

  const safeDisplayName = cleanStr(input.displayName || 'Student', 80);
  const safeEmail = cleanStr(input.email || auth.currentUser?.email || 'student@unknown.edu', 160);
  const safeAvatar = cleanStr(input.avatarUrl || '', 500);
  const safeClassName = cleanStr(input.className || 'Class', 150);
  const safeClassCode = cleanStr(input.classCode || 'CLS', 24);
  const safeInstructorName = cleanStr(input.instructorName || 'Instructor', 80);

  if (existingReq && existingReq.exists()) {
    const prev = existingReq.data() as ClassJoinRequest;
    if (prev.status === 'pending') {
      return { status: 'pending', className: safeClassName, classCode: safeClassCode };
    }
    if (prev.status === 'rejected') {
      try {
        const batch = writeBatch(db);
        batch.update(reqRef, {
          status: 'pending',
          displayName: safeDisplayName,
          avatarUrl: safeAvatar,
          updatedAt: serverTimestamp(),
        });
        if (existingUserReq && existingUserReq.exists()) {
          batch.update(userReqRef, {
            status: 'pending',
            className: safeClassName,
            classCode: safeClassCode,
            instructorName: safeInstructorName,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(userReqRef, {
            classId: input.classId,
            className: safeClassName,
            classCode: safeClassCode,
            instructorName: safeInstructorName,
            status: 'pending',
            requestedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, reqRef.path);
      }
    }
  } else {
    try {
      const batch = writeBatch(db);
      batch.set(reqRef, {
        userId: input.userId,
        classId: input.classId,
        className: safeClassName,
        classCode: safeClassCode,
        displayName: safeDisplayName,
        email: safeEmail,
        avatarUrl: safeAvatar,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(userReqRef, {
        classId: input.classId,
        className: safeClassName,
        classCode: safeClassCode,
        instructorName: safeInstructorName,
        status: 'pending',
        requestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, reqRef.path);
    }
  }

  if (input.instructorId) {
    await sendUserNotification({
      userId: input.instructorId,
      targetMode: 'instructor',
      type: 'join_request',
      title: `New class join request · ${safeClassCode}`,
      message: `${safeDisplayName} (${safeEmail}) requested to join ${safeClassName}.`,
      actorName: safeDisplayName,
      classId: input.classId,
    });
  }

  return { status: 'pending', className: safeClassName, classCode: safeClassCode };
}

export async function approveClassJoinRequestsBatch(input: {
  classId: string;
  className: string;
  classCode: string;
  instructorUid: string;
  instructorName: string;
  requests: ClassJoinRequest[];
  approvedBy: 'instructor' | 'ai_auto';
}): Promise<number> {
  if (input.requests.length === 0) return 0;

  let approvedCount = 0;
  const cleanClassName = cleanStr(input.className, 150);
  const cleanClassCode = cleanStr(input.classCode, 24);
  const cleanInstructor = cleanStr(input.instructorName || 'Instructor', 80);

  for (let i = 0; i < input.requests.length; i += 75) {
    const chunk = input.requests.slice(i, i + 75);
    const checks = await Promise.all(
      chunk.map(async (req) => {
        const enrSnap = await getDoc(doc(db, 'classes', input.classId, 'enrollments', req.userId)).catch(() => null);
        const userReqSnap = await getDoc(doc(db, 'users', req.userId, 'classJoinRequests', input.classId)).catch(() => null);
        return {
          req,
          alreadyEnrolled: Boolean(enrSnap && enrSnap.exists()),
          hasUserReqDoc: Boolean(userReqSnap && userReqSnap.exists()),
        };
      }),
    );

    const batch = writeBatch(db);
    let newlyEnrolledInChunk = 0;

    for (const item of checks) {
      const { req, alreadyEnrolled, hasUserReqDoc } = item;
      const reqRef = doc(db, 'classes', input.classId, 'joinRequests', req.userId);
      const userReqRef = doc(db, 'users', req.userId, 'classJoinRequests', input.classId);

      batch.update(reqRef, {
        status: 'approved',
        approvedBy: input.approvedBy,
        updatedAt: serverTimestamp(),
      });
      if (hasUserReqDoc) {
        batch.update(userReqRef, {
          status: 'approved',
          updatedAt: serverTimestamp(),
        });
      }

      if (!alreadyEnrolled) {
        newlyEnrolledInChunk += 1;
        batch.set(doc(db, 'classes', input.classId, 'enrollments', req.userId), {
          userId: req.userId,
          classId: input.classId,
          displayName: cleanStr(req.displayName || 'Student', 80),
          avatarUrl: cleanStr(req.avatarUrl || '', 500),
          teamId: '',
          teamName: '',
          joinedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'users', req.userId, 'classEnrollments', input.classId), {
          classId: input.classId,
          className: cleanClassName,
          classCode: cleanClassCode,
          role: 'student',
          joinedAt: serverTimestamp(),
        });
      }

      const notifId = generateSafeId('unotif');
      batch.set(doc(db, 'users', req.userId, 'notifications', notifId), {
        id: notifId,
        userId: req.userId,
        targetMode: 'student',
        type: 'class_approved',
        title: `Approved for ${cleanClassName}`,
        message:
          input.approvedBy === 'ai_auto'
            ? `Your join request for ${cleanClassName} (${cleanClassCode}) was verified and approved.`
            : `${cleanInstructor} approved your request to join ${cleanClassName} (${cleanClassCode}).`,
        actorName: cleanInstructor,
        classId: input.classId,
        read: false,
        createdAt: serverTimestamp(),
      });
      approvedCount += 1;
    }

    if (newlyEnrolledInChunk > 0) {
      batch.update(doc(db, 'classes', input.classId), {
        studentCount: increment(newlyEnrolledInChunk),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `classes/${input.classId}/joinRequests`);
    }
  }

  return approvedCount;
}

export async function rejectClassJoinRequest(input: {
  classId: string;
  className: string;
  instructorName: string;
  request: ClassJoinRequest;
}): Promise<void> {
  const reqRef = doc(db, 'classes', input.classId, 'joinRequests', input.request.userId);
  const userReqRef = doc(db, 'users', input.request.userId, 'classJoinRequests', input.classId);
  const userReqSnap = await getDoc(userReqRef).catch(() => null);
  const cleanInstructor = cleanStr(input.instructorName || 'Instructor', 80);

  try {
    const batch = writeBatch(db);
    batch.update(reqRef, {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
    if (userReqSnap && userReqSnap.exists()) {
      batch.update(userReqRef, {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
    }
    const notifId = generateSafeId('unotif');
    batch.set(doc(db, 'users', input.request.userId, 'notifications', notifId), {
      id: notifId,
      userId: input.request.userId,
      targetMode: 'student',
      type: 'class_rejected',
      title: `Join request declined · ${input.request.classCode}`,
      message: `${cleanInstructor} declined your request to join ${cleanStr(input.className, 120)}.`,
      actorName: cleanInstructor,
      classId: input.classId,
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, reqRef.path);
  }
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
  customMinMembers?: number;
  customMaxMembers?: number | null;
  addCreatorAsMember: boolean;
}): Promise<ClassTeam> {
  const { classRecord } = input;
  const teamName = cleanStr(input.teamName, 150);
  if (teamName.length < 2) {
    throw new Error('Team name must be at least 2 characters.');
  }

  if (!input.isInstructor) {
    if (!classRecord.allowStudentCreateGroup) {
      throw new Error('Your instructor disabled student team creation for this class.');
    }
    const existingEnrollSnap = await getDoc(
      doc(db, 'classes', classRecord.id, 'enrollments', input.creatorUid),
    ).catch(() => null);
    if (!existingEnrollSnap || !existingEnrollSnap.exists()) {
      throw new Error('Wait for teacher approval before creating a team in this class.');
    }
    const existingEnroll = existingEnrollSnap.data() as ClassEnrollment;
    if (existingEnroll.teamId) {
      throw new Error(`You are already in ${existingEnroll.teamName || 'a team'} for this class.`);
    }
  }

  const teamId = generateSafeId('tm');
  const joinCode = generateShortCode('GRP', 5);
  const inviteToken = generateInviteToken();

  // Enforce class rule cap when a student creates a team (never trust browser-sent maxMembers)
  const maxMembers: number | null = input.isInstructor
    ? input.customMaxMembers !== undefined
      ? input.customMaxMembers === null
        ? null
        : Math.max(2, Math.min(200, Math.floor(input.customMaxMembers)))
      : classRecord.maxGroupSize ?? null
    : classRecord.maxGroupSize ?? null;
  const minMembers = input.isInstructor && input.customMinMembers
    ? Math.max(2, maxMembers !== null ? Math.min(maxMembers, Math.floor(input.customMinMembers)) : Math.floor(input.customMinMembers))
    : Math.max(2, maxMembers !== null ? Math.min(maxMembers, classRecord.targetGroupSize) : classRecord.targetGroupSize);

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
    creatorRole: input.isInstructor ? 'instructor' : 'lead',
    instructorName: classRecord.instructorName,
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
      minMembers,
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
    minMembers,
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
  const classRef = doc(db, 'classes', input.classId);
  const enrollmentRef = doc(db, 'classes', input.classId, 'enrollments', input.userId);
  const teamRef = doc(db, 'classes', input.classId, 'teams', input.teamId);
  const memberRef = doc(db, 'classes', input.classId, 'teams', input.teamId, 'members', input.userId);

  const preEnrollSnap = await getDoc(enrollmentRef).catch(() => null);
  if (!preEnrollSnap || !preEnrollSnap.exists()) {
    throw new Error('Wait for your instructor to approve your class join request before joining a team.');
  }

  let joined: { teamName: string; workspaceId: string; className: string; classCode: string };
  try {
    joined = await runTransaction(db, async (tx) => {
      const classSnap = await tx.get(classRef);
      if (!classSnap.exists()) throw new Error('Class does not exist.');
      const cls = classSnap.data() as ClassRecord;

      // Instructor-approved class enrollment + single-group lock check
      const enrollSnap = await tx.get(enrollmentRef);
      if (!enrollSnap.exists()) {
        throw new Error('Wait for your instructor to approve your class join request before joining a team.');
      }
      const enr = enrollSnap.data() as ClassEnrollment;
      if (enr.teamId && enr.teamId !== input.teamId) {
        throw new Error(`You are already assigned to ${enr.teamName || 'another team'} in this class.`);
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
      if (team.maxMembers !== null && team.maxMembers !== undefined && team.memberCount >= team.maxMembers) {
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
      tx.update(enrollmentRef, {
        teamId: input.teamId,
        teamName: team.teamName,
      });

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
      /wait for|approve|deadline|already assigned|locked|capacity|does not exist/i.test(error.message)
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
    });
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

export async function leaveClassTeamTransactional(input: {
  classId: string;
  teamId: string;
  userId: string;
}): Promise<void> {
  const classRef = doc(db, 'classes', input.classId);
  const enrollmentRef = doc(db, 'classes', input.classId, 'enrollments', input.userId);
  const teamRef = doc(db, 'classes', input.classId, 'teams', input.teamId);
  const memberRef = doc(db, 'classes', input.classId, 'teams', input.teamId, 'members', input.userId);

  try {
    await runTransaction(db, async (tx) => {
      const classSnap = await tx.get(classRef);
      if (!classSnap.exists()) throw new Error('Class does not exist.');

      const teamSnap = await tx.get(teamRef);
      if (!teamSnap.exists()) throw new Error('Team does not exist.');
      const team = teamSnap.data() as ClassTeam;

      if (team.isLocked) {
        throw new Error('This team is locked by the instructor. You cannot leave a locked team.');
      }

      const memberSnap = await tx.get(memberRef);
      if (!memberSnap.exists()) {
        throw new Error('You are not a member of this team.');
      }

      const allMembersSnap = await getDocs(collection(db, `classes/${input.classId}/teams/${input.teamId}/members`));
      const currentMemberCount = allMembersSnap.size;
      const minRequired = team.minMembers || 2;

      if (currentMemberCount <= minRequired) {
        const teamsSnap = await getDocs(collection(db, `classes/${input.classId}/teams`));
        const otherTeams = teamsSnap.docs
          .map((d) => d.data() as ClassTeam)
          .filter((t) => t.id !== input.teamId && !t.isLocked);

        const hasAvailableGroup = otherTeams.some((t) => {
          if (t.maxMembers === null || t.maxMembers === undefined) return true;
          return t.memberCount < t.maxMembers;
        });

        if (!hasAvailableGroup) {
          throw new Error(
            `Cannot leave this team because it has reached the minimum required size (${minRequired} members) and no other open teams exist with available capacity.`
          );
        }
      }

      tx.delete(memberRef);
      tx.update(teamRef, {
        memberCount: Math.max(0, team.memberCount - 1),
        updatedAt: serverTimestamp(),
      });
      tx.update(enrollmentRef, {
        teamId: '',
        teamName: '',
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      /locked|minimum|not a member|exist|capacity|exist|does not exist/i.test(error.message)
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `classes/${input.classId}/teams/${input.teamId}`);
  }
}

export async function executeAutoAssign(input: {
  classRecord: ClassRecord;
  instructorUid: string;
  instructorName: string;
  plan: AutoAssignTeamOutput[];
  lockAfterAssign: boolean;
  existingTeams: ClassTeam[];
  minMembers?: number;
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
        customMinMembers: input.minMembers,
        customMaxMembers: item.maxMembers,
        addCreatorAsMember: false,
      });
      targetTeamId = created.id;
      newTeamsCreated += 1;
    }

    const safeMaxMembers =
      item.maxMembers === null || item.maxMembers === undefined
        ? null
        : Math.min(200, Math.max(2, item.maxMembers, item.finalCount));
    const batch = writeBatch(db);
    const teamRef = doc(db, 'classes', classRecord.id, 'teams', targetTeamId);
    batch.update(teamRef, {
      maxMembers: safeMaxMembers,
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
  email?: string;
  avatarUrl: string;
}): Promise<CodeResolutionResult> {
  const code = normalizeCode(input.rawCode);
  if (!code || code.length < 3 || code.length > 32) {
    return { kind: 'none', code, label: 'Enter a valid invite code.' };
  }

  // 1. Check classCodes -> create pending join request for teacher approval
  const clsLookupSnap = await getDoc(doc(db, 'classCodes', code)).catch(() => null);
  if (clsLookupSnap && clsLookupSnap.exists()) {
    const data = clsLookupSnap.data();
    const classId = String(data.classId);
    const className = String(data.className || 'Class');
    const classCode = String(data.code || code);
    const instructorId = String(data.instructorId || '');
    const instructorName = String(data.instructorName || 'Instructor');

    const reqRes = await requestToJoinClass({
      classId,
      className,
      classCode,
      instructorId,
      instructorName,
      userId: input.userId,
      displayName: input.displayName,
      email: input.email || auth.currentUser?.email || '',
      avatarUrl: input.avatarUrl,
    });

    if (reqRes.status === 'is_owner') {
      return {
        kind: 'class_code',
        code,
        label: `Opened your class ${reqRes.className}.`,
        roleApplied: 'instructor',
        classId,
      };
    }

    if (reqRes.status === 'already_enrolled') {
      return {
        kind: 'class_code',
        code,
        label: `Already approved in ${reqRes.className}.`,
        roleApplied: 'student',
        classId,
      };
    }

    return {
      kind: 'join_request',
      pending: true,
      code,
      label: `Join request sent for ${reqRes.className}. Waiting for teacher approval.`,
      roleApplied: 'student',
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

  // 4. Fallback: standalone workspace invite code (GW-XXX-XXX) -> request instructor approval
  const wsLookupSnap = await getDoc(doc(db, 'inviteCodes', code)).catch(() => null);
  if (wsLookupSnap && wsLookupSnap.exists()) {
    const joined = await joinWorkspaceByCode({
      uid: input.userId,
      displayName: input.displayName,
      email: input.email || auth.currentUser?.email || '',
      photoURL: input.avatarUrl,
      rawCode: code,
    });
    if (joined.pending) {
      return {
        kind: 'workspace_join_request',
        pending: true,
        code,
        label: `Join request sent for ${joined.title}. Waiting for instructor approval.`,
        roleApplied: 'student',
        workspaceId: joined.workspaceId,
      };
    }
    return {
      kind: 'workspace_invite',
      pending: false,
      code,
      label: `Opened workspace ${joined.title}.`,
      roleApplied: 'student',
      workspaceId: joined.workspaceId,
    };
  }

  throw new Error('No teacher, class, or team matched that invite code.');
}

// --- F. Class Tasks ---

export async function createClassTask(input: {
  classId: string;
  className?: string;
  instructorUid: string;
  instructorName?: string;
  title: string;
  description: string;
  maxMarks: number;
  dueDate: string;
  groupLayout?: TaskGroupLayout;
  minGroupSize?: number;
  maxGroupSize?: number | null;
  allowStudentCreateGroup?: boolean;
  questionMode?: TaskQuestionMode;
  sharedQuestion?: TaskQuestionPayload | null;
  gradingEngineId?: string | null;
  gradingEngineName?: string | null;
  gradingEngineSnapshot?: GradingEngineSnapshot | null;
}): Promise<ClassTask> {
  const taskId = generateSafeId('tsk');
  const cleanTitle = cleanStr(input.title, 140);
  const cleanDue = cleanStr(input.dueDate, 40);
  const safeMin =
    input.minGroupSize !== undefined
      ? Math.max(2, Math.min(200, Math.floor(input.minGroupSize)))
      : undefined;
  const safeMax =
    input.maxGroupSize === null
      ? null
      : input.maxGroupSize !== undefined
        ? Math.max(safeMin ?? 2, Math.min(200, Math.floor(input.maxGroupSize)))
        : undefined;
  const data: Record<string, unknown> = {
    id: taskId,
    classId: input.classId,
    title: cleanTitle,
    description: cleanStr(input.description, 1000),
    maxMarks: Math.max(1, Math.min(1000, Math.round(input.maxMarks))),
    dueDate: cleanDue,
    questionMode: input.questionMode || 'shared',
    createdBy: input.instructorUid,
    createdAt: serverTimestamp(),
  };
  if (input.sharedQuestion !== undefined) {
    data.sharedQuestion = input.sharedQuestion;
  }
  if (input.groupLayout) {
    data.groupLayout = input.groupLayout;
  }
  if (safeMin !== undefined) {
    data.minGroupSize = safeMin;
  }
  if (safeMax !== undefined) {
    data.maxGroupSize = safeMax;
  }
  if (input.allowStudentCreateGroup !== undefined) {
    data.allowStudentCreateGroup = input.allowStudentCreateGroup;
  }
  if (input.gradingEngineId !== undefined) {
    data.gradingEngineId = input.gradingEngineId;
  }
  if (input.gradingEngineName !== undefined) {
    data.gradingEngineName = input.gradingEngineName ? cleanStr(input.gradingEngineName, 80) : null;
  }
  if (input.gradingEngineSnapshot !== undefined) {
    data.gradingEngineSnapshot = input.gradingEngineSnapshot;
  }
  try {
    await setDoc(doc(db, 'classes', input.classId, 'tasks', taskId), data);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `classes/${input.classId}/tasks/${taskId}`);
  }

  // Notify enrolled students about the newly assigned task & deadline
  try {
    const enrSnap = await getDocs(query(collection(db, 'classes', input.classId, 'enrollments'), limit(100)));
    const students = enrSnap.docs
      .map((d) => d.data() as ClassEnrollment)
      .filter((s) => s.userId !== input.instructorUid);
    const actor = cleanStr(input.instructorName || 'Instructor', 80);
    const clsLabel = input.className ? ` (${cleanStr(input.className, 60)})` : '';
    const dueNote = cleanDue ? ` Due ${cleanDue}.` : '';

    for (let i = 0; i < students.length; i += 200) {
      const batch = writeBatch(db);
      for (const s of students.slice(i, i + 200)) {
        const nid = generateSafeId('unotif');
        batch.set(doc(db, 'users', s.userId, 'notifications', nid), {
          id: nid,
          userId: s.userId,
          targetMode: 'student',
          type: 'task_assigned',
          title: `New task assigned${clsLabel}`,
          message: `"${cleanTitle}" (${data.maxMarks} marks).${dueNote}`,
          actorName: actor,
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

  return data as unknown as ClassTask;
}

export async function deleteClassTask(classId: string, taskId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'classes', classId, 'tasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `classes/${classId}/tasks/${taskId}`);
  }
}
