import {
  collection,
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
import { db } from './firebase.ts';
import { handleFirestoreError, OperationType } from './firestoreErrors.ts';
import type {
  AuditAction,
  ChangeType,
  ElementCategory,
  EquityCurve,
  ProjectElement,
  Proposal,
  QuorumMode,
  RubricWeights,
  UserMembership,
  VoteDecision,
  Workspace,
  WorkspaceMember,
} from './types.ts';

export const DEMO_AVATARS = {
  instructor: '/src/assets/images/avatar_instructor_1798296214685.jpg',
  studentOne: '/src/assets/images/avatar_student_one_1798296215921.jpg',
  studentTwo: '/src/assets/images/avatar_student_two_1798296216113.jpg',
};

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
}): Promise<string> {
  const workspaceId = generateSafeId('ws');
  const inviteCode = generateInviteCode();
  const title = sanitizeStr(input.title, 100);
  const courseCode = sanitizeStr(input.courseCode.toUpperCase(), 40);
  const description = sanitizeStr(input.description, 600);
  const displayName = sanitizeStr(input.displayName || 'Team Lead', 80);

  // Batch 1: Create parent workspace document first so subcollection security rules can inspect it
  try {
    await setDoc(doc(db, 'workspaces', workspaceId), {
      id: workspaceId,
      title,
      courseCode,
      description,
      instructorId: input.uid,
      instructorName: displayName,
      maxMarks: Math.max(1, Math.min(1000, Math.round(input.maxMarks))),
      weightProposals: input.weights.proposals,
      weightCommits: input.weights.commits,
      weightReviews: input.weights.reviews,
      weightConsistency: input.weights.consistency,
      equityCurve: input.equityCurve,
      quorumMode: input.quorumMode,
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
      teamRole: 'instructor',
      joinedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'members', input.uid), {
      uid: input.uid,
      workspaceId,
      displayName,
      avatarUrl: sanitizeStr(input.photoURL || DEMO_AVATARS.instructor, 500),
      teamRole: 'instructor',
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

export async function seedDemoWorkspace(input: {
  uid: string;
  displayName: string;
  photoURL?: string;
}): Promise<string> {
  const workspaceId = generateSafeId('demo');
  const inviteCode = generateInviteCode();
  const ownerName = sanitizeStr(input.displayName || 'Alex Rivera', 80);

  // Batch 1: Parent workspace doc
  try {
    await setDoc(doc(db, 'workspaces', workspaceId), {
      id: workspaceId,
      title: 'Autonomous Telemetry Console',
      courseCode: 'CS-482',
      description:
        'Full-stack distributed sensor platform with peer-reviewed architecture specs, real-time ingestion pipelines, and automated individual merit auditing.',
      instructorId: input.uid,
      instructorName: ownerName,
      maxMarks: 50,
      weightProposals: 40,
      weightCommits: 25,
      weightReviews: 25,
      weightConsistency: 10,
      equityCurve: 'linear',
      quorumMode: 'strict_majority',
      inviteCode,
      memberCount: 4,
      proposalCount: 0,
      committedCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `workspaces/${workspaceId}`);
  }

  // Prepare deterministic audit hash chain
  const peerMaya = 'peer_maya_chen';
  const peerDevon = 'peer_devon_park';
  const peerSam = 'peer_sam_brooks';

  const elArchId = generateSafeId('el');
  const elApiId = generateSafeId('el');
  const elSecId = generateSafeId('el');
  const elUiId = generateSafeId('el');

  const propPending1 = generateSafeId('prop');
  const propPending2 = generateSafeId('prop');
  const propCommitted = generateSafeId('prop');

  const log1Id = generateSafeId('log');
  const log2Id = generateSafeId('log');
  const log3Id = generateSafeId('log');
  const log4Id = generateSafeId('log');

  const digest1 = await computeAuditDigestClient({
    id: log1Id,
    workspaceId,
    actorId: input.uid,
    action: 'element_initialized',
    targetId: elArchId,
    summary: 'Initialized baseline deliverables for CS-482',
    weightPoints: 5,
    prevHash: GENESIS_HASH,
  });
  const digest2 = await computeAuditDigestClient({
    id: log2Id,
    workspaceId,
    actorId: peerMaya,
    action: 'proposal_committed',
    targetId: propCommitted,
    summary: 'Committed JWT refresh rotation and RBAC middleware',
    weightPoints: 18,
    prevHash: digest1,
  });
  const digest3 = await computeAuditDigestClient({
    id: log3Id,
    workspaceId,
    actorId: peerDevon,
    action: 'proposal_created',
    targetId: propPending1,
    summary: 'Proposed WebSocket backpressure buffer for telemetry ingest',
    weightPoints: 10,
    prevHash: digest2,
  });
  const digest4 = await computeAuditDigestClient({
    id: log4Id,
    workspaceId,
    actorId: peerMaya,
    action: 'vote_approve',
    targetId: propPending1,
    summary: 'Approved telemetry backpressure spec with latency benchmark notes',
    weightPoints: 6,
    prevHash: digest3,
  });

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'inviteCodes', inviteCode), {
      code: inviteCode,
      workspaceId,
      title: 'Autonomous Telemetry Console',
      courseCode: 'CS-482',
      instructorId: input.uid,
      instructorName: ownerName,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'users', input.uid, 'memberships', workspaceId), {
      workspaceId,
      title: 'Autonomous Telemetry Console',
      courseCode: 'CS-482',
      teamRole: 'instructor',
      joinedAt: serverTimestamp(),
    });

    // Update counters to match seeded proposals
    batch.update(doc(db, 'workspaces', workspaceId), {
      proposalCount: 3,
      committedCount: 1,
      updatedAt: serverTimestamp(),
    });

    // 4 Team Members (1 real owner + 3 demo peers illustrating realistic contribution spread & free-rider risk)
    batch.set(doc(db, 'workspaces', workspaceId, 'members', input.uid), {
      uid: input.uid,
      workspaceId,
      displayName: ownerName,
      avatarUrl: sanitizeStr(input.photoURL || DEMO_AVATARS.instructor, 500),
      teamRole: 'instructor',
      isDemoRoster: false,
      proposalsCreated: 4,
      proposalsCommitted: 3,
      proposalsRejected: 0,
      reviewsCast: 6,
      weightedImpact: 14,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'members', peerMaya), {
      uid: peerMaya,
      workspaceId,
      displayName: 'Maya Chen',
      avatarUrl: DEMO_AVATARS.studentOne,
      teamRole: 'lead',
      isDemoRoster: true,
      proposalsCreated: 5,
      proposalsCommitted: 4,
      proposalsRejected: 1,
      reviewsCast: 7,
      weightedImpact: 19,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'members', peerDevon), {
      uid: peerDevon,
      workspaceId,
      displayName: 'Devon Park',
      avatarUrl: DEMO_AVATARS.studentTwo,
      teamRole: 'member',
      isDemoRoster: true,
      proposalsCreated: 3,
      proposalsCommitted: 2,
      proposalsRejected: 0,
      reviewsCast: 4,
      weightedImpact: 9,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'members', peerSam), {
      uid: peerSam,
      workspaceId,
      displayName: 'Sam Brooks',
      avatarUrl: '',
      teamRole: 'member',
      isDemoRoster: true,
      proposalsCreated: 1,
      proposalsCommitted: 0,
      proposalsRejected: 1,
      reviewsCast: 1,
      weightedImpact: 1,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 4 Master Project Deliverables
    batch.set(doc(db, 'workspaces', workspaceId, 'elements', elArchId), {
      id: elArchId,
      workspaceId,
      title: 'System Architecture Specification',
      category: 'architecture',
      content:
        'Event-driven ingestion pipeline built on stateless Express collectors writing verified telemetry frames into sharded Firestore collections with strict RBAC isolation.',
      version: 2,
      complexityWeight: 5,
      lastModifiedBy: peerMaya,
      lastModifiedByName: 'Maya Chen',
      lastProposalId: propCommitted,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'elements', elApiId), {
      id: elApiId,
      workspaceId,
      title: 'Real-Time Ingestion API Contract',
      category: 'backend',
      content:
        'POST /api/frames accepts signed JSON batches up to 256 KB. Rate-limited to 120 req/min per sensor node. Zod schema enforcement rejects malformed payloads before queueing.',
      version: 1,
      complexityWeight: 4,
      lastModifiedBy: peerDevon,
      lastModifiedByName: 'Devon Park',
      lastProposalId: propPending1,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'elements', elSecId), {
      id: elSecId,
      workspaceId,
      title: 'Zero-Trust Access & Security Policy',
      category: 'security',
      content:
        'All subcollections enforce Master Gate membership checks. PII isolated inside /users/{uid}. Audit logs use append-only SHA-256 hash chaining with zero client mutation rights.',
      version: 3,
      complexityWeight: 5,
      lastModifiedBy: input.uid,
      lastModifiedByName: ownerName,
      lastProposalId: propCommitted,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'elements', elUiId), {
      id: elUiId,
      workspaceId,
      title: 'Analytics Dashboard Wireframe Spec',
      category: 'frontend',
      content:
        'Responsive obsidian command console featuring live contribution leaderboard, proposal diff reviewer, tabular numeral discipline, and WCAG AA contrast compliance.',
      version: 2,
      complexityWeight: 3,
      lastModifiedBy: peerMaya,
      lastModifiedByName: 'Maya Chen',
      lastProposalId: propPending2,
      updatedAt: serverTimestamp(),
    });

    // 3 Proposals (2 pending for immediate voting, 1 committed history)
    batch.set(doc(db, 'workspaces', workspaceId, 'proposals', propPending1), {
      id: propPending1,
      workspaceId,
      elementId: elApiId,
      elementTitle: 'Real-Time Ingestion API Contract',
      changeType: 'modify',
      category: 'backend',
      title: 'Add adaptive backpressure ring buffer for burst ingestion',
      rationale:
        'Field sensors emit 4x traffic spikes after reconnects. Adding a bounded 2,000-frame ring buffer prevents dropped telemetry while maintaining p99 latency under 180ms.',
      previousContent:
        'POST /api/frames accepts signed JSON batches up to 256 KB. Rate-limited to 120 req/min per sensor node. Zod schema enforcement rejects malformed payloads before queueing.',
      proposedContent:
        'POST /api/frames accepts signed JSON batches up to 512 KB into a bounded 2,000-frame ring buffer with exponential backoff signals (HTTP 429 + Retry-After). Zod schema validation rejects malformed frames prior to enqueue. Dead-letter queue retains overflow frames for 15 minutes.',
      complexityWeight: 4,
      proposerId: peerDevon,
      proposerName: 'Devon Park',
      status: 'pending',
      approvalCount: 2,
      rejectionCount: 0,
      requiredApprovals: 3,
      memberCountSnapshot: 4,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'proposals', propPending1, 'votes', peerMaya), {
      voterUid: peerMaya,
      voterName: 'Maya Chen',
      proposalId: propPending1,
      workspaceId,
      decision: 'approve',
      comment: 'Verified buffer memory ceiling fits our 512 MB runtime target cleanly. One more approval commits this.',
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'proposals', propPending1, 'votes', peerDevon), {
      voterUid: peerDevon,
      voterName: 'Devon Park',
      proposalId: propPending1,
      workspaceId,
      decision: 'approve',
      comment: 'Self-attestation: benchmarked at 142ms p99 under simulated reconnect storm.',
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'workspaces', workspaceId, 'proposals', propPending2), {
      id: propPending2,
      workspaceId,
      elementId: elUiId,
      elementTitle: 'Analytics Dashboard Wireframe Spec',
      changeType: 'modify',
      category: 'frontend',
      title: 'Add keyboard-first diff review shortcuts and light theme parity',
      rationale:
        'Allows instructors to step through pending proposals with J/K keys and switch seamlessly to light mode during projector presentations.',
      previousContent:
        'Responsive obsidian command console featuring live contribution leaderboard, proposal diff reviewer, tabular numeral discipline, and WCAG AA contrast compliance.',
      proposedContent:
        'Dual-theme obsidian and slate command console featuring live contribution leaderboard, side-by-side proposal diff reviewer with keyboard navigation, tabular numeral discipline, CSV grade export, and verified WCAG AA contrast parity across light and dark modes.',
      complexityWeight: 3,
      proposerId: peerMaya,
      proposerName: 'Maya Chen',
      status: 'pending',
      approvalCount: 1,
      rejectionCount: 0,
      requiredApprovals: 3,
      memberCountSnapshot: 4,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'proposals', propPending2, 'votes', peerMaya), {
      voterUid: peerMaya,
      voterName: 'Maya Chen',
      proposalId: propPending2,
      workspaceId,
      decision: 'approve',
      comment: 'Verified contrast ratios exceed 4.5:1 in both themes.',
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'workspaces', workspaceId, 'proposals', propCommitted), {
      id: propCommitted,
      workspaceId,
      elementId: elSecId,
      elementTitle: 'Zero-Trust Access & Security Policy',
      changeType: 'modify',
      category: 'security',
      title: 'Enforce SHA-256 hash chaining on all audit trail entries',
      rationale:
        'Prevents post-hoc tampering or deletion of contribution records before final grade distribution.',
      previousContent:
        'All subcollections enforce Master Gate membership checks. PII isolated inside /users/{uid}.',
      proposedContent:
        'All subcollections enforce Master Gate membership checks. PII isolated inside /users/{uid}. Audit logs use append-only SHA-256 hash chaining with zero client mutation rights.',
      complexityWeight: 5,
      proposerId: peerMaya,
      proposerName: 'Maya Chen',
      status: 'committed',
      approvalCount: 3,
      rejectionCount: 0,
      requiredApprovals: 3,
      memberCountSnapshot: 4,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      resolvedAt: serverTimestamp(),
    });

    // 4 Chained Audit Logs
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', log1Id), {
      id: log1Id,
      workspaceId,
      actorId: input.uid,
      actorName: ownerName,
      action: 'element_initialized',
      targetType: 'element',
      targetId: elArchId,
      summary: 'Initialized baseline deliverables for CS-482',
      weightPoints: 5,
      prevHash: GENESIS_HASH,
      digest: digest1,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', log2Id), {
      id: log2Id,
      workspaceId,
      actorId: peerMaya,
      actorName: 'Maya Chen',
      action: 'proposal_committed',
      targetType: 'proposal',
      targetId: propCommitted,
      summary: 'Committed JWT refresh rotation and RBAC middleware',
      weightPoints: 18,
      prevHash: digest1,
      digest: digest2,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', log3Id), {
      id: log3Id,
      workspaceId,
      actorId: peerDevon,
      actorName: 'Devon Park',
      action: 'proposal_created',
      targetType: 'proposal',
      targetId: propPending1,
      summary: 'Proposed WebSocket backpressure buffer for telemetry ingest',
      weightPoints: 10,
      prevHash: digest2,
      digest: digest3,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', log4Id), {
      id: log4Id,
      workspaceId,
      actorId: peerMaya,
      actorName: 'Maya Chen',
      action: 'vote_approve',
      targetType: 'proposal',
      targetId: propPending1,
      summary: 'Approved telemetry backpressure spec with latency benchmark notes',
      weightPoints: 6,
      prevHash: digest3,
      digest: digest4,
      createdAt: serverTimestamp(),
    });

    // 2 Team Notifications
    const n1 = generateSafeId('notif');
    const n2 = generateSafeId('notif');
    batch.set(doc(db, 'workspaces', workspaceId, 'notifications', n1), {
      id: n1,
      workspaceId,
      actorName: 'Devon Park',
      type: 'proposal_pending',
      message: 'Proposed adaptive backpressure ring buffer (2/3 approvals — your vote commits it).',
      proposalId: propPending1,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'notifications', n2), {
      id: n2,
      workspaceId,
      actorName: 'Maya Chen',
      type: 'proposal_committed',
      message: 'Committed SHA-256 hash chaining policy to master database (3/3 approvals).',
      proposalId: propCommitted,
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
  photoURL?: string;
  rawCode: string;
}): Promise<{ workspaceId: string; title: string }> {
  const code = input.rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9-]+$/.test(code) || code.length < 4 || code.length > 32) {
    throw new Error('Enter a valid invite code (for example: GW-ABC-123).');
  }

  let inviteData: { workspaceId: string; title: string; courseCode: string } | null = null;
  try {
    const snap = await getDoc(doc(db, 'inviteCodes', code));
    if (!snap.exists()) {
      throw new Error('No workspace matched that invite code.');
    }
    const d = snap.data();
    inviteData = {
      workspaceId: String(d.workspaceId),
      title: String(d.title),
      courseCode: String(d.courseCode),
    };
  } catch (error) {
    if (error instanceof Error && error.message === 'No workspace matched that invite code.') {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, `inviteCodes/${code}`);
  }

  const { workspaceId, title, courseCode } = inviteData;
  const memberRef = doc(db, 'workspaces', workspaceId, 'members', input.uid);
  const existingMember = await getDoc(memberRef).catch(() => null);
  if (existingMember && existingMember.exists()) {
    return { workspaceId, title };
  }

  const prevHash = await getLatestAuditHash(workspaceId);
  const logId = generateSafeId('log');
  const displayName = sanitizeStr(input.displayName || 'Student', 80);
  const summary = `${displayName} joined workspace via invite code`;
  const digest = await computeAuditDigestClient({
    id: logId,
    workspaceId,
    actorId: input.uid,
    action: 'member_joined',
    targetId: input.uid,
    summary,
    weightPoints: 0,
    prevHash,
  });

  try {
    const batch = writeBatch(db);
    batch.set(memberRef, {
      uid: input.uid,
      workspaceId,
      displayName,
      avatarUrl: sanitizeStr(input.photoURL || '', 500),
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
    batch.set(doc(db, 'users', input.uid, 'memberships', workspaceId), {
      workspaceId,
      title,
      courseCode,
      teamRole: 'member',
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'workspaces', workspaceId), {
      memberCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspaceId, 'auditLogs', logId), {
      id: logId,
      workspaceId,
      actorId: input.uid,
      actorName: displayName,
      action: 'member_joined',
      targetType: 'member',
      targetId: input.uid,
      summary: sanitizeStr(summary, 300),
      weightPoints: 0,
      prevHash,
      digest,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspaceId}/members/${input.uid}`);
  }

  return { workspaceId, title };
}

export async function createProposal(input: {
  workspace: Workspace;
  proposerUid: string;
  proposerName: string;
  targetElement: ProjectElement | null;
  changeType: ChangeType;
  elementTitle: string;
  category: ElementCategory;
  title: string;
  rationale: string;
  proposedContent: string;
  complexityWeight: number;
}): Promise<string> {
  const { workspace } = input;
  const proposalId = generateSafeId('prop');
  const elementId = input.targetElement ? input.targetElement.id : generateSafeId('el');
  const requiredApprovals = computeRequiredApprovals(workspace.memberCount, workspace.quorumMode);
  const logId = generateSafeId('log');
  const notifId = generateSafeId('notif');
  const prevHash = await getLatestAuditHash(workspace.id);

  const cleanTitle = sanitizeStr(input.title, 140);
  const cleanElementTitle = sanitizeStr(input.elementTitle, 120);
  const summary = `Proposed ${input.changeType} on ${cleanElementTitle}: ${cleanTitle}`.slice(0, 300);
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
      proposerName: sanitizeStr(input.proposerName, 80),
      status: 'pending',
      approvalCount: 0,
      rejectionCount: 0,
      requiredApprovals,
      memberCountSnapshot: workspace.memberCount,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'workspaces', workspace.id), {
      proposalCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'workspaces', workspace.id, 'members', input.proposerUid), {
      proposalsCreated: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'workspaces', workspace.id, 'auditLogs', logId), {
      id: logId,
      workspaceId: workspace.id,
      actorId: input.proposerUid,
      actorName: sanitizeStr(input.proposerName, 80),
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
      actorName: sanitizeStr(input.proposerName, 80),
      type: 'proposal_pending',
      message: sanitizeStr(`New proposal awaiting ${requiredApprovals} approvals: ${cleanTitle}`, 240),
      proposalId,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspace.id}/proposals/${proposalId}`);
  }

  return proposalId;
}

export async function castVoteOnProposal(input: {
  workspace: Workspace;
  proposal: Proposal;
  voterUid: string;
  voterName: string;
  decision: VoteDecision;
  comment: string;
  existingElement?: ProjectElement | null;
}): Promise<{ newStatus: 'pending' | 'committed' | 'rejected' }> {
  const { workspace, proposal, voterUid, decision } = input;
  const voterName = sanitizeStr(input.voterName, 80);
  const voteRef = doc(db, 'workspaces', workspace.id, 'proposals', proposal.id, 'votes', voterUid);

  const existingVote = await getDoc(voteRef).catch((e) => {
    handleFirestoreError(e, OperationType.GET, voteRef.path);
  });
  if (existingVote.exists()) {
    throw new Error('You have already submitted an immutable vote on this proposal.');
  }

  const nextApprovals = proposal.approvalCount + (decision === 'approve' ? 1 : 0);
  const nextRejections = proposal.rejectionCount + (decision === 'reject' ? 1 : 0);

  let newStatus: 'pending' | 'committed' | 'rejected' = 'pending';
  if (nextApprovals >= proposal.requiredApprovals) {
    newStatus = 'committed';
  } else if (nextRejections >= proposal.requiredApprovals) {
    newStatus = 'rejected';
  }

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
      comment: sanitizeStr(input.comment || `${decision === 'approve' ? 'Approved' : 'Requested changes'}.`, 600),
      createdAt: serverTimestamp(),
    });

    // 2. Update proposal counters & status (terminal state lock enforced by rules)
    const propUpdate: Record<string, unknown> = {
      approvalCount: nextApprovals,
      rejectionCount: nextRejections,
      status: newStatus,
      updatedAt: serverTimestamp(),
    };
    if (newStatus !== 'pending') {
      propUpdate.resolvedAt = serverTimestamp();
    }
    batch.update(doc(db, 'workspaces', workspace.id, 'proposals', proposal.id), propUpdate);

    // 3. Increment voter's peer-review contribution counter
    batch.update(doc(db, 'workspaces', workspace.id, 'members', voterUid), {
      reviewsCast: increment(1),
      updatedAt: serverTimestamp(),
    });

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

    // 5. If majority reached -> atomically commit to master database element & award impact weight
    if (newStatus === 'committed') {
      const elementRef = doc(db, 'workspaces', workspace.id, 'elements', proposal.elementId);
      const nextVersion = (input.existingElement?.version ?? 0) + 1;

      if (proposal.changeType === 'delete' && input.existingElement) {
        batch.update(elementRef, {
          content: '[Archived via majority-approved deletion proposal]',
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
      batch.update(doc(db, 'workspaces', workspace.id, 'members', proposal.proposerId), {
        proposalsCommitted: increment(1),
        weightedImpact: increment(proposal.complexityWeight),
        updatedAt: serverTimestamp(),
      });

      const commitLogId = generateSafeId('log');
      const commitSummary = sanitizeStr(
        `Committed "${proposal.title}" to ${proposal.elementTitle} (v${nextVersion})`,
        300,
      );
      const commitDigest = await computeAuditDigestClient({
        id: commitLogId,
        workspaceId: workspace.id,
        actorId: voterUid,
        action: 'proposal_committed',
        targetId: proposal.id,
        summary: commitSummary,
        weightPoints: proposal.complexityWeight * 4,
        prevHash: voteDigest,
      });
      batch.set(doc(db, 'workspaces', workspace.id, 'auditLogs', commitLogId), {
        id: commitLogId,
        workspaceId: workspace.id,
        actorId: voterUid,
        actorName: voterName,
        action: 'proposal_committed',
        targetType: 'element',
        targetId: proposal.elementId,
        summary: commitSummary,
        weightPoints: proposal.complexityWeight * 4,
        prevHash: voteDigest,
        digest: commitDigest,
        createdAt: serverTimestamp(),
      });

      batch.set(doc(db, 'workspaces', workspace.id, 'notifications', notifId), {
        id: notifId,
        workspaceId: workspace.id,
        actorName: voterName,
        type: 'proposal_committed',
        message: sanitizeStr(`Majority reached (${nextApprovals}/${proposal.requiredApprovals}): committed "${proposal.title}".`, 240),
        proposalId: proposal.id,
        createdAt: serverTimestamp(),
      });
    } else if (newStatus === 'rejected') {
      batch.update(doc(db, 'workspaces', workspace.id, 'members', proposal.proposerId), {
        proposalsRejected: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'workspaces', workspace.id, 'notifications', notifId), {
        id: notifId,
        workspaceId: workspace.id,
        actorName: voterName,
        type: 'proposal_rejected',
        message: sanitizeStr(`Proposal rejected by majority (${nextRejections}/${proposal.requiredApprovals}): "${proposal.title}".`, 240),
        proposalId: proposal.id,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.set(doc(db, 'workspaces', workspace.id, 'notifications', notifId), {
        id: notifId,
        workspaceId: workspace.id,
        actorName: voterName,
        type: 'vote_cast',
        message: sanitizeStr(`Voted ${decision} on "${proposal.title}" (${nextApprovals}/${proposal.requiredApprovals} approvals).`, 240),
        proposalId: proposal.id,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `workspaces/${workspace.id}/proposals/${proposal.id}`);
  }

  return { newStatus };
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

  const results = await Promise.all(
    memberships.map(async (m) => {
      try {
        const wSnap = await getDoc(doc(db, 'workspaces', m.workspaceId));
        return wSnap.exists() ? (wSnap.data() as Workspace) : null;
      } catch {
        return null;
      }
    }),
  );

  return {
    memberships,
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
