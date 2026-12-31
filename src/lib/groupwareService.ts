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
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { computeRequiredApprovals } from './assessmentMath.ts';
import { computeAuditDigestClient, generateInviteCode, generateSafeId, GENESIS_HASH } from './crypto.ts';
import { auth, db } from './firebase.ts';
import { handleFirestoreError, OperationType } from './firestoreErrors.ts';
import { sendUserNotification } from './notificationService.ts';
import type {
  AuditAction,
  ChangeType,
  ElementCategory,
  EquityCurve,
  EvaluationPanel,
  EvaluationPanelId,
  ProjectElement,
  Proposal,
  ProposalAttachment,
  ProposalAttachmentChunk,
  QuorumMode,
  RubricWeights,
  SubjectDomain,
  UserMembership,
  VoteDecision,
  Workspace,
  WorkspaceJoinRequest,
  WorkspaceMember,
} from './types.ts';

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const INLINE_DATA_URL_MAX_LEN = 600000;
const CHUNK_CHAR_SIZE = 550000;

export interface PendingAttachmentInput {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}


function sanitizeStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

async function getLatestAuditHash(workspaceId: string): Promise<string> {
  const path = `workspaces/${workspaceId}/auditLogs`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) return GENESIS_HASH;
    const data = snap.docs[0].data();
    return typeof data.digest === 'string' && /^[a-f0-9]{64}$/.test(data.digest)
      ? data.digest
      : GENESIS_HASH;
  } catch {
    return GENESIS_HASH;
  }
}

export async function createWorkspace(input: {
  uid: string;
  displayName: string;
  photoURL?: string;
  title: string;
  courseCode: string;
  description: string;
  maxMarks: number;
  weights: RubricWeights;
  equityCurve: EquityCurve;
  quorumMode: QuorumMode;
  subjectDomain?: SubjectDomain;
  creatorRole?: 'instructor' | 'lead';
  instructorName?: string;
}): Promise<string> {
  const workspaceId = generateSafeId('ws');
  const inviteCode = generateInviteCode();
  const title = sanitizeStr(input.title, 100);
  const courseCode = sanitizeStr(input.courseCode.toUpperCase(), 40);
  const description = sanitizeStr(input.description, 600);
  const displayName = sanitizeStr(input.displayName || 'Team Lead', 80);
  const workspaceInstructorName = sanitizeStr(input.instructorName || displayName, 80);
  const creatorRole: 'instructor' | 'lead' = input.creatorRole === 'lead' ? 'lead' : 'instructor';

  // Batch 1: Create parent workspace document first so subcollection security rules can inspect it
  try {
    await setDoc(doc(db, 'workspaces', workspaceId), {
      id: workspaceId,
      title,
      courseCode,
      description,
      instructorId: input.uid,
      instructorName: workspaceInstructorName,
      maxMarks: Math.max(1, Math.min(1000, Math.round(input.maxMarks))),
      weightProposals: input.weights.proposals,
      weightCommits: input.weights.commits,
      weightReviews: input.weights.reviews,
      weightConsistency: input.weights.consistency,
      equityCurve: input.equityCurve,
      quorumMode: input.quorumMode,
      ...(input.subjectDomain ? { subjectDomain: input.subjectDomain } : {}),
      inviteCode,
      memberCount: 1,
      proposalCount: 0,
      committedCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `workspaces/${workspaceId}`);
  }

  // Batch 2: Create invite code, owner membership index, owner member doc, and genesis audit log
  const logId = generateSafeId('log');
  const summary = `Workspace ${courseCode} initialized with ${input.maxMarks} max marks`;
  const digest = await computeAuditDigestClient({
    id: logId,
    workspaceId,
    actorId: input.uid,
    action: 'element_initialized',
    targetId: workspaceId,
    summary,
    weightPoints: 0,
    prevHash: GENESIS_HASH,
  });

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'inviteCodes', inviteCode), {
      code: inviteCode,
      workspaceId,
      title,
      courseCode,
      instructorId: input.uid,
      instructorName: displayName,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', input.uid, 'memberships', workspaceId), {
      workspaceId,
      title,
      courseCode,
      teamRole: creatorRole,
      joinedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'members', input.uid), {
      uid: input.uid,
      workspaceId,
      displayName,
      avatarUrl: sanitizeStr(input.photoURL || '', 500),
      teamRole: creatorRole,
      isDemoRoster: false,
      proposalsCreated: 0,
      proposalsCommitted: 0,
      proposalsRejected: 0,
      reviewsCast: 0,
      weightedImpact: 0,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      actorId: input.uid,
      actorName: displayName,
      action: 'element_initialized' as AuditAction,
      targetType: 'workspace',
      targetId: workspaceId,
      summary: sanitizeStr(summary, 300),
      weightPoints: 0,
      prevHash: GENESIS_HASH,
      digest,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}`);
  }

  return workspaceId;
}

export async function joinWorkspaceByCode(input: {
  uid: string;
  displayName: string;
  email?: string;
  photoURL?: string;
  rawCode: string;
}): Promise<{ workspaceId: string; title: string; pending: boolean }> {
  const code = input.rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9-]+$/.test(code) || code.length < 4 || code.length > 32) {
    throw new Error('Enter a valid invite code (for example: GW-ABC-123).');
  }

  let inviteData: {
    workspaceId: string;
    title: string;
    courseCode: string;
    instructorId: string;
    instructorName: string;
  } | null = null;
  try {
    const snap = await getDoc(doc(db, 'inviteCodes', code));
    if (!snap.exists()) {
      throw new Error('No workspace matched that invite code.');
    }
    const d = snap.data();
    inviteData = {
      workspaceId: String(d.workspaceId),
      title: sanitizeStr(String(d.title || 'Workspace'), 100),
      courseCode: sanitizeStr(String(d.courseCode || 'TEAM'), 40),
      instructorId: String(d.instructorId || ''),
      instructorName: sanitizeStr(String(d.instructorName || 'Instructor'), 80),
    };
  } catch (error) {
    if (error instanceof Error && error.message === 'No workspace matched that invite code.') {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, `inviteCodes/${code}`);
  }

  const { workspaceId, title, courseCode, instructorId, instructorName } = inviteData;
  if (instructorId === input.uid) {
    return { workspaceId, title, pending: false };
  }

  const memberRef = doc(db, 'workspaces', workspaceId, 'members', input.uid);
  const existingMember = await getDoc(memberRef).catch(() => null);
  if (existingMember && existingMember.exists()) {
    return { workspaceId, title, pending: false };
  }

  const reqRef = doc(db, 'workspaces', workspaceId, 'joinRequests', input.uid);
  const userReqRef = doc(db, 'users', input.uid, 'workspaceJoinRequests', workspaceId);
  const existingReq = await getDoc(reqRef).catch(() => null);
  const existingUserReq = await getDoc(userReqRef).catch(() => null);

  if (existingReq && existingReq.exists() && existingReq.data()?.status === 'pending') {
    return { workspaceId, title, pending: true };
  }

  const displayName = sanitizeStr(input.displayName || 'Student', 80);
  const cleanEmail = sanitizeStr(input.email || auth.currentUser?.email || 'student@groupware.local', 160);
  const cleanAvatar = sanitizeStr(input.photoURL || '', 500);

  try {
    const batch = writeBatch(db);
    if (existingReq && existingReq.exists()) {
      batch.update(reqRef, {
        status: 'pending',
        displayName,
        avatarUrl: cleanAvatar,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(reqRef, {
        userId: input.uid,
        workspaceId,
        workspaceTitle: title,
        courseCode,
        displayName,
        email: cleanEmail,
        avatarUrl: cleanAvatar,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (existingUserReq && existingUserReq.exists()) {
      batch.update(userReqRef, {
        status: 'pending',
        workspaceTitle: title,
        courseCode,
        instructorName,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(userReqRef, {
        workspaceId,
        workspaceTitle: title,
        courseCode,
        instructorName,
        status: 'pending',
        requestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}/joinRequests/${input.uid}`);
  }

  if (instructorId && instructorId !== input.uid) {
    void sendUserNotification({
      userId: instructorId,
      targetMode: 'instructor',
      type: 'join_request',
      title: `Workspace join request · ${courseCode}`,
      message: `${displayName} requested to join "${title}" and is waiting for your approval.`,
      actorName: displayName,
      workspaceId,
    });
  }

  return { workspaceId, title, pending: true };
}

export async function approveWorkspaceJoinRequestsBatch(input: {
  workspace: Workspace;
  requests: WorkspaceJoinRequest[];
  instructorName: string;
}): Promise<number> {
  const { workspace, requests } = input;
  if (requests.length === 0) return 0;

  let approvedCount = 0;
  const cleanInstructor = sanitizeStr(input.instructorName || workspace.instructorName || 'Instructor', 80);

  for (const req of requests) {
    const memberRef = doc(db, 'workspaces', workspace.id, 'members', req.userId);
    const existingMember = await getDoc(memberRef).catch(() => null);
    const alreadyMember = Boolean(existingMember && existingMember.exists());

    const reqRef = doc(db, 'workspaces', workspace.id, 'joinRequests', req.userId);
    const userReqRef = doc(db, 'users', req.userId, 'workspaceJoinRequests', workspace.id);
    const userMemRef = doc(db, 'users', req.userId, 'memberships', workspace.id);

    const prevHash = await getLatestAuditHash(workspace.id);
    const logId = generateSafeId('log');
    const studentName = sanitizeStr(req.displayName || 'Student', 80);
    const summary = sanitizeStr(`${cleanInstructor} approved ${studentName} to join workspace`, 300);
    const digest = await computeAuditDigestClient({
      id: logId,
      workspaceId: workspace.id,
      actorId: req.userId,
      action: 'member_joined',
      targetId: req.userId,
      summary,
      weightPoints: 0,
      prevHash,
    });

    try {
      const batch = writeBatch(db);
      if (!alreadyMember) {
        batch.set(memberRef, {
          uid: req.userId,
          workspaceId: workspace.id,
          displayName: studentName,
          avatarUrl: sanitizeStr(req.avatarUrl || '', 500),
          teamRole: 'member',
          isDemoRoster: false,
          proposalsCreated: 0,
          proposalsCommitted: 0,
          proposalsRejected: 0,
          reviewsCast: 0,
          weightedImpact: 0,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'workspaces', workspace.id), {
          memberCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(userMemRef, {
        workspaceId: workspace.id,
        title: sanitizeStr(workspace.title, 100),
        courseCode: sanitizeStr(workspace.courseCode, 40),
        teamRole: 'member',
        joinedAt: serverTimestamp(),
      });
      batch.update(reqRef, {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      batch.update(userReqRef, {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'workspaces', workspace.id, 'auditLogs', logId), {
        id: logId,
        workspaceId: workspace.id,
        actorId: req.userId,
        actorName: studentName,
        action: 'member_joined',
        targetType: 'member',
        targetId: req.userId,
        summary,
        weightPoints: 0,
        prevHash,
        digest,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      approvedCount += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspace.id}/joinRequests/${req.userId}`);
    }

    void sendUserNotification({
      userId: req.userId,
      targetMode: 'student',
      type: 'class_approved',
      title: `Workspace approved · ${workspace.courseCode}`,
      message: `${cleanInstructor} approved your request to join "${workspace.title}".`,
      actorName: cleanInstructor,
      workspaceId: workspace.id,
    });
  }

  return approvedCount;
}

export async function rejectWorkspaceJoinRequest(input: {
  workspace: Workspace;
  request: WorkspaceJoinRequest;
  instructorName: string;
}): Promise<void> {
  const { workspace, request } = input;
  const cleanInstructor = sanitizeStr(input.instructorName || workspace.instructorName || 'Instructor', 80);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', workspace.id, 'joinRequests', request.userId), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', request.userId, 'workspaceJoinRequests', workspace.id), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workspaces/${workspace.id}/joinRequests/${request.userId}`);
  }

  void sendUserNotification({
    userId: request.userId,
    targetMode: 'student',
    type: 'class_rejected',
    title: `Workspace request declined · ${workspace.courseCode}`,
    message: `Your request to join "${workspace.title}" was declined by ${cleanInstructor}.`,
    actorName: cleanInstructor,
    workspaceId: workspace.id,
  });
}

export async function resolveAttachmentDataUrl(
  workspaceId: string,
  proposalId: string,
  attachment: ProposalAttachment,
): Promise<string> {
  if (!attachment.isChunked && attachment.dataUrl) {
    return attachment.dataUrl;
  }
  const chunksRef = collection(
    db,
    'workspaces',
    workspaceId,
    'proposals',
    proposalId,
    'attachments',
    attachment.id,
    'chunks',
  );
  const snap = await getDocs(query(chunksRef, orderBy('index', 'asc'), limit(30)));
  const assembled = snap.docs
    .map((d) => d.data() as ProposalAttachmentChunk)
    .sort((a, b) => a.index - b.index)
    .map((c) => c.data)
    .join('');
  if (!assembled) {
    throw new Error(`Unable to load data for "${attachment.fileName}".`);
  }
  return assembled;
}

export async function createProposal(input: {
  workspace: Workspace;
  proposerUid: string;
  proposerName: string;
  proposerPhotoURL?: string;
  isInstructor?: boolean;
  studentCount?: number;
  targetElement: ProjectElement | null;
  changeType: ChangeType;
  elementTitle: string;
  category: ElementCategory;
  title: string;
  rationale: string;
  proposedContent: string;
  complexityWeight: number;
  isFinalSubmission?: boolean;
  taskId?: string;
  taskTitle?: string;
  attachments?: PendingAttachmentInput[];
}): Promise<string> {
  const { workspace } = input;
  if (input.isInstructor) {
    throw new Error('Teachers cannot submit proposals or compete in student workspaces.');
  }
  const proposalId = generateSafeId('prop');
  const elementId = input.targetElement ? input.targetElement.id : generateSafeId('el');
  const votingPoolCount = Math.max(1, input.studentCount ?? workspace.memberCount);
  const requiredApprovals = computeRequiredApprovals(votingPoolCount, workspace.quorumMode);
  const logId = generateSafeId('log');
  const notifId = generateSafeId('notif');
  const prevHash = await getLatestAuditHash(workspace.id);

  const validAttachments = (input.attachments || [])
    .filter((a) => a.sizeBytes > 0 && a.sizeBytes <= MAX_ATTACHMENT_BYTES && a.dataUrl.length >= 10 && a.dataUrl.length <= 7500000)
    .slice(0, 3);

  const memberRef = doc(db, 'workspaces', workspace.id, 'members', input.proposerUid);
  const memberSnap = await getDoc(memberRef).catch(() => null);
  const hasMemberDoc = Boolean(memberSnap && memberSnap.exists());

  const cleanTitle = sanitizeStr(input.title, 140);
  const cleanElementTitle = sanitizeStr(input.elementTitle, 120);
  const cleanProposerName = sanitizeStr(input.proposerName || 'Member', 80);
  const cleanTaskId = input.taskId ? sanitizeStr(input.taskId, 128) : '';
  const cleanTaskTitle = input.taskTitle ? sanitizeStr(input.taskTitle, 140) : '';
  const summary = `Proposed ${input.changeType} on ${cleanElementTitle}${cleanTaskTitle ? ` (${cleanTaskTitle})` : ''}: ${cleanTitle}`.slice(0, 300);
  const digest = await computeAuditDigestClient({
    id: logId,
    workspaceId: workspace.id,
    actorId: input.proposerUid,
    action: 'proposal_created',
    targetId: proposalId,
    summary,
    weightPoints: input.complexityWeight * 2,
    prevHash,
  });

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'workspaces', workspace.id, 'proposals', proposalId), {
      id: proposalId,
      workspaceId: workspace.id,
      elementId,
      elementTitle: cleanElementTitle,
      changeType: input.changeType,
      category: input.category,
      title: cleanTitle,
      rationale: sanitizeStr(input.rationale, 1000),
      previousContent: sanitizeStr(input.targetElement?.content || '', 4000),
      proposedContent: sanitizeStr(input.proposedContent, 4000),
      complexityWeight: Math.max(1, Math.min(5, Math.round(input.complexityWeight))),
      proposerId: input.proposerUid,
      proposerName: cleanProposerName,
      status: 'pending',
      approvalCount: 0,
      rejectionCount: 0,
      requiredApprovals,
      memberCountSnapshot: workspace.memberCount,
      attachmentCount: validAttachments.length,
      ...(input.isFinalSubmission ? { isFinalSubmission: true } : {}),
      ...(cleanTaskId ? { taskId: cleanTaskId } : {}),
      ...(cleanTaskTitle ? { taskTitle: cleanTaskTitle } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'workspaces', workspace.id), {
      proposalCount: increment(1),
      ...(hasMemberDoc ? {} : { memberCount: increment(1) }),
      updatedAt: serverTimestamp(),
    });
    if (hasMemberDoc) {
      batch.update(memberRef, {
        proposalsCreated: increment(1),
        updatedAt: serverTimestamp(),
      });
    } else {
      const isOwnerOrAdmin = input.isInstructor || workspace.instructorId === input.proposerUid;
      batch.set(memberRef, {
        uid: input.proposerUid,
        workspaceId: workspace.id,
        displayName: cleanProposerName,
        avatarUrl: sanitizeStr(input.proposerPhotoURL || '', 500),
        teamRole: isOwnerOrAdmin && workspace.instructorId === input.proposerUid ? 'instructor' : 'member',
        isDemoRoster: false,
        proposalsCreated: 1,
        proposalsCommitted: 0,
        proposalsRejected: 0,
        reviewsCast: 0,
        weightedImpact: 0,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'workspaces', workspace.id, 'auditLogs', logId), {
      id: logId,
      workspaceId: workspace.id,
      actorId: input.proposerUid,
      actorName: cleanProposerName,
      action: 'proposal_created',
      targetType: 'proposal',
      targetId: proposalId,
      summary,
      weightPoints: input.complexityWeight * 2,
      prevHash,
      digest,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspace.id, 'notifications', notifId), {
      id: notifId,
      workspaceId: workspace.id,
      actorName: cleanProposerName,
      type: 'proposal_pending',
      message: sanitizeStr(`New proposal awaiting ${requiredApprovals} approvals: ${cleanTitle}`, 240),
      proposalId,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspace.id}/proposals/${proposalId}`);
  }

  // Ensure user membership index exists if newly added as proposer (e.g., instructor/admin)
  if (!hasMemberDoc) {
    await setDoc(doc(db, 'users', input.proposerUid, 'memberships', workspace.id), {
      workspaceId: workspace.id,
      title: sanitizeStr(workspace.title, 100),
      courseCode: sanitizeStr(workspace.courseCode, 40),
      teamRole: workspace.instructorId === input.proposerUid ? 'instructor' : 'member',
      joinedAt: serverTimestamp(),
    }).catch(() => undefined);
  }

  // Store supporting document attachments (inline <= 600 KB dataUrl, chunked up to 5 MB)
  if (validAttachments.length > 0) {
    await Promise.all(
      validAttachments.map(async (att) => {
        const attId = generateSafeId('att');
        const attRef = doc(db, 'workspaces', workspace.id, 'proposals', proposalId, 'attachments', attId);
        const isChunked = att.dataUrl.length > INLINE_DATA_URL_MAX_LEN;
        const chunks: string[] = [];
        if (isChunked) {
          for (let offset = 0; offset < att.dataUrl.length; offset += CHUNK_CHAR_SIZE) {
            chunks.push(att.dataUrl.slice(offset, offset + CHUNK_CHAR_SIZE));
          }
        }
        try {
          await setDoc(attRef, {
            id: attId,
            proposalId,
            workspaceId: workspace.id,
            fileName: sanitizeStr(att.fileName || 'document', 180),
            mimeType: sanitizeStr(att.mimeType || 'application/octet-stream', 120),
            sizeBytes: Math.max(1, Math.min(MAX_ATTACHMENT_BYTES, Math.round(att.sizeBytes))),
            dataUrl: isChunked ? '' : att.dataUrl,
            isChunked,
            chunkCount: chunks.length,
            uploadedBy: input.proposerUid,
            uploadedByName: cleanProposerName,
            createdAt: serverTimestamp(),
          });
          if (isChunked) {
            for (let i = 0; i < chunks.length; i += 5) {
              const chunkBatch = writeBatch(db);
              for (const [subIdx, slice] of chunks.slice(i, i + 5).entries()) {
                const idx = i + subIdx;
                const chunkId = `chk_${String(idx).padStart(3, '0')}`;
                chunkBatch.set(doc(attRef, 'chunks', chunkId), {
                  id: chunkId,
                  attachmentId: attId,
                  proposalId,
                  workspaceId: workspace.id,
                  index: idx,
                  data: slice,
                  uploadedBy: input.proposerUid,
                  createdAt: serverTimestamp(),
                });
              }
              await chunkBatch.commit();
            }
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, attRef.path);
        }
      }),
    );
  }

  // All student submissions go strictly to teammates for peer review; teachers only see Master Deliverables
  void getDocs(query(collection(db, 'workspaces', workspace.id, 'members'), limit(30)))
    .then((snap) => {
      snap.docs.forEach((d) => {
        const m = d.data() as WorkspaceMember;
        if (!m.isDemoRoster && m.teamRole !== 'instructor' && m.uid !== input.proposerUid) {
          void sendUserNotification({
            userId: m.uid,
            targetMode: 'student',
            type: 'proposal_submitted',
            title: `Teammate submitted work · ${workspace.courseCode}`,
            message: `${cleanProposerName} submitted "${cleanTitle}" for peer review.`,
            actorName: cleanProposerName,
            workspaceId: workspace.id,
            proposalId,
          });
        }
      });
    })
    .catch(() => undefined);

  return proposalId;
}

export async function castVoteOnProposal(input: {
  workspace: Workspace;
  proposal: Proposal;
  voterUid: string;
  voterName: string;
  isInstructor?: boolean;
  decision: VoteDecision;
  comment: string;
  existingElement?: ProjectElement | null;
}): Promise<{ newStatus: 'pending' | 'committed' | 'rejected'; peerQuorumReached: boolean }> {
  const { workspace, proposal, voterUid, decision } = input;
  if (input.isInstructor) {
    throw new Error('Teachers cannot cast peer votes on student proposals.');
  }
  // Anti-gaming rule: authors cannot vote on their own proposals
  if (proposal.proposerId === voterUid) {
    throw new Error('Authors cannot vote on their own proposal (anti-gaming rule).');
  }
  const voterName = sanitizeStr(input.voterName, 80);
  const voteRef = doc(db, 'workspaces', workspace.id, 'proposals', proposal.id, 'votes', voterUid);
  const voterMemberRef = doc(db, 'workspaces', workspace.id, 'members', voterUid);
  const proposerMemberRef = doc(db, 'workspaces', workspace.id, 'members', proposal.proposerId);

  const [existingVote, voterMemberSnap, proposerMemberSnap] = await Promise.all([
    getDoc(voteRef).catch((e) => {
      handleFirestoreError(e, OperationType.GET, voteRef.path);
    }),
    getDoc(voterMemberRef).catch(() => null),
    getDoc(proposerMemberRef).catch(() => null),
  ]);
  if (existingVote && existingVote.exists()) {
    throw new Error('You have already submitted an immutable vote on this proposal.');
  }
  const hasVoterMember = Boolean(voterMemberSnap && voterMemberSnap.exists());
  const hasProposerMember = Boolean(proposerMemberSnap && proposerMemberSnap.exists());

  const nextApprovals = proposal.approvalCount + (decision === 'approve' ? 1 : 0);
  const nextRejections = proposal.rejectionCount + (decision === 'reject' ? 1 : 0);
  const approveQuorumReached = nextApprovals >= proposal.requiredApprovals;
  const rejectQuorumReached = nextRejections >= proposal.requiredApprovals;
  const shouldAutoCommit = approveQuorumReached;
  const shouldAutoReject = !shouldAutoCommit && rejectQuorumReached;
  const newStatus: 'pending' | 'committed' | 'rejected' = shouldAutoCommit
    ? 'committed'
    : shouldAutoReject
      ? 'rejected'
      : 'pending';
  const peerQuorumReached = approveQuorumReached;

  const prevHash = await getLatestAuditHash(workspace.id);
  const voteLogId = generateSafeId('log');
  const voteAction: AuditAction = decision === 'approve' ? 'vote_approve' : 'vote_reject';
  const voteSummary = sanitizeStr(
    `${voterName} voted to ${decision} "${proposal.title}"`,
    300,
  );
  const voteDigest = await computeAuditDigestClient({
    id: voteLogId,
    workspaceId: workspace.id,
    actorId: voterUid,
    action: voteAction,
    targetId: proposal.id,
    summary: voteSummary,
    weightPoints: 5,
    prevHash,
  });

  const outcomeLogId = shouldAutoCommit || shouldAutoReject ? generateSafeId('log') : '';
  const outcomeAction: AuditAction = shouldAutoCommit ? 'proposal_committed' : 'proposal_rejected';
  const outcomeSummary = sanitizeStr(
    shouldAutoCommit
      ? `Peer quorum (${nextApprovals}/${proposal.requiredApprovals}) approved and published "${proposal.title}"`
      : `Peer quorum (${nextRejections}/${proposal.requiredApprovals}) rejected "${proposal.title}"`,
    300,
  );
  const outcomeDigest = outcomeLogId
    ? await computeAuditDigestClient({
        id: outcomeLogId,
        workspaceId: workspace.id,
        actorId: voterUid,
        action: outcomeAction,
        targetId: shouldAutoCommit ? proposal.elementId : proposal.id,
        summary: outcomeSummary,
        weightPoints: shouldAutoCommit ? proposal.complexityWeight * 4 : 5,
        prevHash: voteDigest,
      })
    : '';

  const notifId = generateSafeId('notif');

  try {
    const batch = writeBatch(db);

    // 1. Immutable vote record keyed by voterUid
    batch.set(voteRef, {
      voterUid,
      voterName,
      proposalId: proposal.id,
      workspaceId: workspace.id,
      decision,
      comment: sanitizeStr(input.comment || `${decision === 'approve' ? 'Approved' : 'Rejected'}.`, 600),
      createdAt: serverTimestamp(),
    });

    // 2. Update proposal counters (auto-commit/reject regular proposals on peer quorum; finals wait for instructor)
    const proposalUpdate: Record<string, unknown> = {
      approvalCount: nextApprovals,
      rejectionCount: nextRejections,
      status: newStatus,
      updatedAt: serverTimestamp(),
    };
    if (shouldAutoCommit || shouldAutoReject) {
      proposalUpdate.resolvedAt = serverTimestamp();
    }
    batch.update(doc(db, 'workspaces', workspace.id, 'proposals', proposal.id), proposalUpdate);

    // 3. Increment voter's peer-review contribution counter (create member doc safely if missing)
    if (hasVoterMember) {
      batch.update(voterMemberRef, {
        reviewsCast: increment(1),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(voterMemberRef, {
        uid: voterUid,
        workspaceId: workspace.id,
        displayName: voterName,
        avatarUrl: '',
        teamRole: workspace.instructorId === voterUid ? 'instructor' : 'member',
        isDemoRoster: false,
        proposalsCreated: 0,
        proposalsCommitted: 0,
        proposalsRejected: 0,
        reviewsCast: 1,
        weightedImpact: 0,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 4. Write vote audit log
    batch.set(doc(db, 'workspaces', workspace.id, 'auditLogs', voteLogId), {
      id: voteLogId,
      workspaceId: workspace.id,
      actorId: voterUid,
      actorName: voterName,
      action: voteAction,
      targetType: 'proposal',
      targetId: proposal.id,
      summary: voteSummary,
      weightPoints: 5,
      prevHash,
      digest: voteDigest,
      createdAt: serverTimestamp(),
    });

    // 5. Auto-publish or auto-reject regular proposals when peer quorum is reached
    if (shouldAutoCommit) {
      const elementRef = doc(db, 'workspaces', workspace.id, 'elements', proposal.elementId);
      const nextVersion = (input.existingElement?.version ?? 0) + 1;
      if (proposal.changeType === 'delete' && input.existingElement) {
        batch.update(elementRef, {
          content: '[Archived via peer-approved deletion proposal]',
          version: nextVersion,
          lastModifiedBy: proposal.proposerId,
          lastModifiedByName: proposal.proposerName,
          lastProposalId: proposal.id,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(elementRef, {
          id: proposal.elementId,
          workspaceId: workspace.id,
          title: sanitizeStr(proposal.elementTitle, 120),
          category: proposal.category,
          content: sanitizeStr(proposal.proposedContent, 4000),
          version: nextVersion,
          complexityWeight: proposal.complexityWeight,
          lastModifiedBy: proposal.proposerId,
          lastModifiedByName: proposal.proposerName,
          lastProposalId: proposal.id,
          ...(proposal.taskId ? { taskId: sanitizeStr(proposal.taskId, 128) } : {}),
          ...(proposal.taskTitle ? { taskTitle: sanitizeStr(proposal.taskTitle, 140) } : {}),
          updatedAt: serverTimestamp(),
        });
      }
      batch.update(doc(db, 'workspaces', workspace.id), {
        committedCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      if (hasProposerMember) {
        batch.update(proposerMemberRef, {
          proposalsCommitted: increment(1),
          weightedImpact: increment(proposal.complexityWeight),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'workspaces', workspace.id, 'auditLogs', outcomeLogId), {
        id: outcomeLogId,
        workspaceId: workspace.id,
        actorId: voterUid,
        actorName: voterName,
        action: 'proposal_committed',
        targetType: 'element',
        targetId: proposal.elementId,
        summary: outcomeSummary,
        weightPoints: proposal.complexityWeight * 4,
        prevHash: voteDigest,
        digest: outcomeDigest,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'workspaces', workspace.id, 'notifications', notifId), {
        id: notifId,
        workspaceId: workspace.id,
        actorName: voterName,
        type: 'proposal_committed',
        message: sanitizeStr(
          `Peer quorum reached (${nextApprovals}/${proposal.requiredApprovals}) — "${proposal.title}" is now published to Master Deliverables.`,
          240,
        ),
        proposalId: proposal.id,
        createdAt: serverTimestamp(),
      });
    } else if (shouldAutoReject) {
      if (hasProposerMember) {
        batch.update(proposerMemberRef, {
          proposalsRejected: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'workspaces', workspace.id, 'auditLogs', outcomeLogId), {
        id: outcomeLogId,
        workspaceId: workspace.id,
        actorId: voterUid,
        actorName: voterName,
        action: 'proposal_rejected',
        targetType: 'proposal',
        targetId: proposal.id,
        summary: outcomeSummary,
        weightPoints: 5,
        prevHash: voteDigest,
        digest: outcomeDigest,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'workspaces', workspace.id, 'notifications', notifId), {
        id: notifId,
        workspaceId: workspace.id,
        actorName: voterName,
        type: 'proposal_rejected',
        message: sanitizeStr(
          `Peer quorum (${nextRejections}/${proposal.requiredApprovals}) rejected "${proposal.title}".`,
          240,
        ),
        proposalId: proposal.id,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.set(doc(db, 'workspaces', workspace.id, 'notifications', notifId), {
        id: notifId,
        workspaceId: workspace.id,
        actorName: voterName,
        type: 'vote_cast',
        message: sanitizeStr(
          `Voted ${decision} on "${proposal.title}" (${nextApprovals}/${proposal.requiredApprovals} peer approvals to publish).`,
          240,
        ),
        proposalId: proposal.id,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspace.id}/proposals/${proposal.id}`);
  }

  // Notify proposer when peer quorum finalizes a proposal
  if ((shouldAutoCommit || shouldAutoReject) && proposal.proposerId !== voterUid) {
    void sendUserNotification({
      userId: proposal.proposerId,
      targetMode: 'student',
      type: shouldAutoCommit ? 'proposal_approved' : 'proposal_rejected',
      title: shouldAutoCommit
        ? `Peer quorum approved · ${workspace.courseCode}`
        : `Peer quorum rejected · ${workspace.courseCode}`,
      message: shouldAutoCommit
        ? `"${proposal.title}" reached peer quorum (${nextApprovals}/${proposal.requiredApprovals}) and was published to Master Deliverables for instructor review.`
        : `"${proposal.title}" was rejected by peer review (${nextRejections}/${proposal.requiredApprovals}).`,
      actorName: voterName,
      workspaceId: workspace.id,
      proposalId: proposal.id,
    });
  }

  // Notify instructor ONLY once student peer review approves & publishes a Master Deliverable
  if (
    shouldAutoCommit &&
    workspace.instructorId &&
    workspace.instructorId !== voterUid
  ) {
    void sendUserNotification({
      userId: workspace.instructorId,
      targetMode: 'instructor',
      type: 'final_submitted',
      title: `Master deliverable ready · ${workspace.courseCode}`,
      message: `"${proposal.elementTitle}" (by ${proposal.proposerName}) was approved by student peer review and published to Master Deliverables for your review.`,
      actorName: voterName,
      workspaceId: workspace.id,
      proposalId: proposal.elementId,
    });
  }

  return { newStatus, peerQuorumReached };
}

export async function updateWorkspaceRubric(input: {
  workspaceId: string;
  actorUid: string;
  actorName: string;
  maxMarks: number;
  weights: RubricWeights;
  equityCurve: EquityCurve;
  quorumMode: QuorumMode;
}): Promise<void> {
  const sum =
    input.weights.proposals +
    input.weights.commits +
    input.weights.reviews +
    input.weights.consistency;
  if (Math.round(sum) !== 100) {
    throw new Error('Rubric weights must sum exactly to 100%.');
  }

  const prevHash = await getLatestAuditHash(input.workspaceId);
  const logId = generateSafeId('log');
  const summary = sanitizeStr(
    `Updated rubric: ${input.maxMarks} marks, ${input.equityCurve} curve (${input.weights.proposals}/${input.weights.commits}/${input.weights.reviews}/${input.weights.consistency})`,
    300,
  );
  const digest = await computeAuditDigestClient({
    id: logId,
    workspaceId: input.workspaceId,
    actorId: input.actorUid,
    action: 'rubric_updated',
    targetId: input.workspaceId,
    summary,
    weightPoints: 0,
    prevHash,
  });

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'workspaces', input.workspaceId), {
      maxMarks: Math.max(1, Math.min(1000, Math.round(input.maxMarks))),
      weightProposals: Math.round(input.weights.proposals),
      weightCommits: Math.round(input.weights.commits),
      weightReviews: Math.round(input.weights.reviews),
      weightConsistency: Math.round(input.weights.consistency),
      equityCurve: input.equityCurve,
      quorumMode: input.quorumMode,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', input.workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId: input.workspaceId,
      actorId: input.actorUid,
      actorName: sanitizeStr(input.actorName, 80),
      action: 'rubric_updated',
      targetType: 'workspace',
      targetId: input.workspaceId,
      summary,
      weightPoints: 0,
      prevHash,
      digest,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `workspaces/${input.workspaceId}`);
  }
}

export function isLegacyDemoWorkspaceId(workspaceId: string): boolean {
  return workspaceId.startsWith('demo_') || workspaceId.startsWith('demo-');
}

function isLegacyDemoWorkspace(ws: Partial<Workspace> & { id: string }): boolean {
  return (
    isLegacyDemoWorkspaceId(ws.id) ||
    (ws.title === 'Autonomous Telemetry Console' && ws.courseCode === 'CS-482')
  );
}

export async function purgeDemoWorkspaceRecord(uid: string, workspaceId: string, deleteParent: boolean): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'memberships', workspaceId));
  } catch {
    // Best-effort cleanup of stale demo index entry
  }
  if (deleteParent) {
    try {
      await deleteDoc(doc(db, 'workspaces', workspaceId));
    } catch {
      // Only workspace owner or admin may delete parent workspace
    }
  }
}

export async function deleteWorkspaceMember(workspaceId: string, memberUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'members', memberUid));
  } catch {
    // Best-effort cleanup of legacy demo roster entry
  }
}

export async function fetchUserWorkspaces(uid: string): Promise<{
  memberships: UserMembership[];
  workspaces: Workspace[];
}> {
  const memPath = `users/${uid}/memberships`;
  let memberships: UserMembership[] = [];
  try {
    const q = query(collection(db, memPath), orderBy('joinedAt', 'desc'), limit(25));
    const snap = await getDocs(q);
    memberships = snap.docs.map((d) => d.data() as UserMembership);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, memPath);
  }

  const realMemberships: UserMembership[] = [];
  const results = await Promise.all(
    memberships.map(async (m) => {
      if (isLegacyDemoWorkspaceId(m.workspaceId)) {
        void purgeDemoWorkspaceRecord(uid, m.workspaceId, true);
        return null;
      }
      try {
        const wSnap = await getDoc(doc(db, 'workspaces', m.workspaceId));
        if (!wSnap.exists()) return null;
        const data = wSnap.data() as Workspace;
        if (isLegacyDemoWorkspace(data)) {
          void purgeDemoWorkspaceRecord(uid, m.workspaceId, data.instructorId === uid);
          return null;
        }
        realMemberships.push(m);
        return data;
      } catch {
        return null;
      }
    }),
  );

  return {
    memberships: realMemberships,
    workspaces: results.filter((w): w is Workspace => w !== null),
  };
}

export async function fetchProposalVotes(workspaceId: string, proposalId: string) {
  const path = `workspaces/${workspaceId}/proposals/${proposalId}/votes`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchProposalAttachments(
  workspaceId: string,
  proposalId: string,
): Promise<ProposalAttachment[]> {
  const path = `workspaces/${workspaceId}/proposals/${proposalId}/attachments`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(10));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ProposalAttachment);
  } catch {
    return [];
  }
}

export async function fetchWorkspaceEvaluations(workspaceId: string): Promise<EvaluationPanel[]> {
  const path = `workspaces/${workspaceId}/evaluations`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(10)));
    return snap.docs.map((d) => d.data() as EvaluationPanel);
  } catch {
    return [];
  }
}

export async function saveEvaluationPanel(input: {
  workspaceId: string;
  panelId: EvaluationPanelId;
  panelTitle: string;
  evaluatorName: string;
  score: number;
  maxScore: number;
  remarks: string;
  updatedBy: string;
}): Promise<void> {
  const path = `workspaces/${input.workspaceId}/evaluations/${input.panelId}`;
  const maxScore = Math.max(1, Math.min(1000, Math.round(input.maxScore)));
  const score = Math.max(0, Math.min(maxScore, Number(input.score.toFixed(1))));
  try {
    await setDoc(doc(db, path), {
      panelId: input.panelId,
      workspaceId: input.workspaceId,
      panelTitle: sanitizeStr(input.panelTitle, 120),
      evaluatorName: sanitizeStr(input.evaluatorName || 'Instructor', 80),
      score,
      maxScore,
      remarks: sanitizeStr(input.remarks, 1200),
      updatedBy: input.updatedBy,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveInstructorStudentGrades(input: {
  workspaceId: string;
  maxMarks: number;
  instructorUid: string;
  instructorName: string;
  grades: Array<{
    uid: string;
    displayName: string;
    finalMark: number;
    feedback?: string;
  }>;
}): Promise<void> {
  const { workspaceId, maxMarks, instructorUid } = input;
  if (input.grades.length === 0) return;

  const instructorName = sanitizeStr(input.instructorName || 'Instructor', 80);
  const prevHash = await getLatestAuditHash(workspaceId);
  const logId = generateSafeId('log');
  const summary = sanitizeStr(
    `Instructor ${instructorName} published final marks for ${input.grades.length} student${input.grades.length === 1 ? '' : 's'} (out of ${maxMarks})`,
    300,
  );
  const digest = await computeAuditDigestClient({
    id: logId,
    workspaceId,
    actorId: instructorUid,
    action: 'grades_published',
    targetId: workspaceId,
    summary,
    weightPoints: 0,
    prevHash,
  });

  const batch = writeBatch(db);
  for (const entry of input.grades) {
    const safeMark = Math.max(0, Math.min(maxMarks, Number(entry.finalMark.toFixed(1))));
    const memberRef = doc(db, 'workspaces', workspaceId, 'members', entry.uid);
    batch.update(memberRef, {
      instructorFinalMark: safeMark,
      instructorFeedback: sanitizeStr(entry.feedback || '', 600),
      gradedBy: instructorUid,
      gradedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
    id: logId,
    workspaceId,
    actorId: instructorUid,
    actorName: instructorName,
    action: 'grades_published' as AuditAction,
    targetType: 'workspace',
    targetId: workspaceId,
    summary,
    weightPoints: 0,
    prevHash,
    digest,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}/members`);
  }

  for (const entry of input.grades) {
    const safeMark = Math.max(0, Math.min(maxMarks, Number(entry.finalMark.toFixed(1))));
    void sendUserNotification({
      userId: entry.uid,
      targetMode: 'student',
      type: 'grade_published',
      title: 'Official mark published',
      message: `${instructorName} assigned your mark: ${safeMark.toFixed(1)} / ${maxMarks}.`,
      actorName: instructorName,
      workspaceId,
    });
  }
}

export async function updateMemberRole(workspaceId: string, memberUid: string, teamRole: WorkspaceMember['teamRole']) {
  const path = `workspaces/${workspaceId}/members/${memberUid}`;
  try {
    await updateDoc(doc(db, path), {
      teamRole,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function instructorResolveProposal(input: {
  workspace: Workspace;
  proposal: Proposal;
  instructorUid: string;
  instructorName: string;
  decision: 'approve' | 'reject';
  aiCritique?: string;
  existingElement?: ProjectElement | null;
}): Promise<void> {
  const { workspace, proposal, instructorUid, decision } = input;
  if (!proposal.isFinalSubmission) {
    throw new Error('Instructors can only review and resolve Final Submissions.');
  }
  const instructorName = sanitizeStr(input.instructorName, 80);
  const newStatus = decision === 'approve' ? 'committed' : 'rejected';

  const propRef = doc(db, 'workspaces', workspace.id, 'proposals', proposal.id);
  const proposerMemberRef = doc(db, 'workspaces', workspace.id, 'members', proposal.proposerId);
  const [prevHash, proposerMemberSnap] = await Promise.all([
    getLatestAuditHash(workspace.id),
    getDoc(proposerMemberRef).catch(() => null),
  ]);
  const hasProposerMember = Boolean(proposerMemberSnap && proposerMemberSnap.exists());

  const logId = generateSafeId('log');
  const notifId = generateSafeId('notif');
  const action: AuditAction = decision === 'approve' ? 'proposal_committed' : 'proposal_rejected';
  const summary = sanitizeStr(
    `Instructor ${instructorName} ${decision === 'approve' ? 'approved and published' : 'rejected'} proposal "${proposal.title}"`,
    300,
  );
  const digest = await computeAuditDigestClient({
    id: logId,
    workspaceId: workspace.id,
    actorId: instructorUid,
    action,
    targetId: proposal.id,
    summary,
    weightPoints: decision === 'approve' ? proposal.complexityWeight * 4 : 5,
    prevHash,
  });

  const batch = writeBatch(db);

  batch.update(propRef, {
    status: newStatus,
    resolvedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'workspaces', workspace.id, 'auditLogs', logId), {
    id: logId,
    workspaceId: workspace.id,
    actorId: instructorUid,
    actorName: instructorName,
    action,
    targetType: decision === 'approve' ? 'element' : 'proposal',
    targetId: decision === 'approve' ? proposal.elementId : proposal.id,
    summary,
    weightPoints: decision === 'approve' ? proposal.complexityWeight * 4 : 5,
    prevHash,
    digest,
    createdAt: serverTimestamp(),
  });

  if (newStatus === 'committed') {
    const elementRef = doc(db, 'workspaces', workspace.id, 'elements', proposal.elementId);
    const nextVersion = (input.existingElement?.version ?? 0) + 1;
    if (proposal.changeType === 'delete' && input.existingElement) {
      batch.update(elementRef, {
        content: '[Archived via instructor-approved deletion proposal]',
        version: nextVersion,
        lastModifiedBy: proposal.proposerId,
        lastModifiedByName: proposal.proposerName,
        lastProposalId: proposal.id,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(elementRef, {
        id: proposal.elementId,
        workspaceId: workspace.id,
        title: sanitizeStr(proposal.elementTitle, 120),
        category: proposal.category,
        content: sanitizeStr(proposal.proposedContent, 4000),
        version: nextVersion,
        complexityWeight: proposal.complexityWeight,
        lastModifiedBy: proposal.proposerId,
        lastModifiedByName: proposal.proposerName,
        lastProposalId: proposal.id,
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'workspaces', workspace.id), {
      committedCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    if (hasProposerMember) {
      batch.update(proposerMemberRef, {
        proposalsCommitted: increment(1),
        weightedImpact: increment(proposal.complexityWeight),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'workspaces', workspace.id, 'notifications', notifId), {
      id: notifId,
      workspaceId: workspace.id,
      actorName: instructorName,
      type: 'proposal_committed',
      message: sanitizeStr(`${instructorName} approved and published "${proposal.title}" to master deliverables.`, 240),
      proposalId: proposal.id,
      createdAt: serverTimestamp(),
    });
  } else {
    if (hasProposerMember) {
      batch.update(proposerMemberRef, {
        proposalsRejected: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'workspaces', workspace.id, 'notifications', notifId), {
      id: notifId,
      workspaceId: workspace.id,
      actorName: instructorName,
      type: 'proposal_rejected',
      message: sanitizeStr(`${instructorName} rejected "${proposal.title}".`, 240),
      proposalId: proposal.id,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspace.id}/proposals/${proposal.id}`);
  }

  void sendUserNotification({
    userId: proposal.proposerId,
    targetMode: 'student',
    type: newStatus === 'committed' ? 'proposal_approved' : 'proposal_rejected',
    title:
      newStatus === 'committed'
        ? `Submission approved · ${workspace.courseCode}`
        : `Submission rejected · ${workspace.courseCode}`,
    message:
      newStatus === 'committed'
        ? `${instructorName} approved "${proposal.title}" and published it to master deliverables.`
        : `${instructorName} rejected "${proposal.title}".`,
    actorName: instructorName,
    workspaceId: workspace.id,
    proposalId: proposal.id,
  });
}

