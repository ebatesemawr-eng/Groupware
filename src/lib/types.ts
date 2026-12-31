export type GlobalRole = 'student' | 'instructor';
export type TeamRole = 'instructor' | 'lead' | 'member';
export type EquityCurve = 'linear' | 'dampened' | 'tiered';
export type QuorumMode = 'strict_majority' | 'two_thirds' | 'unanimous';
export type SubjectDomain =
  | 'general'
  | 'computing'
  | 'science'
  | 'business'
  | 'humanities'
  | 'engineering'
  | 'health'
  | 'arts';
export type ElementCategory =
  | 'research'
  | 'writing'
  | 'report'
  | 'presentation'
  | 'literature'
  | 'case_study'
  | 'design'
  | 'media'
  | 'documentation'
  | 'experiment'
  | 'methodology'
  | 'analysis'
  | 'dataset'
  | 'architecture'
  | 'backend'
  | 'frontend'
  | 'database'
  | 'security';
export type ChangeType = 'create' | 'modify' | 'delete';
export type ProposalStatus = 'pending' | 'committed' | 'rejected';
export type VoteDecision = 'approve' | 'reject';
export type AuditAction =
  | 'proposal_created'
  | 'vote_approve'
  | 'vote_reject'
  | 'proposal_committed'
  | 'proposal_rejected'
  | 'element_initialized'
  | 'rubric_updated'
  | 'grades_published'
  | 'member_joined';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  globalRole: GlobalRole;
  activeRoleMode?: GlobalRole;
  roleSelected?: boolean;
  bio?: string;
  teaches?: string;
  studentAdvice?: string;
  telegramChatId?: string;
  telegramUsername?: string;
  telegramDeadlinesEnabled?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeacherProfile {
  uid: string;
  displayName: string;
  photoURL?: string;
  teaches?: string;
  bio?: string;
  studentAdvice?: string;
  updatedAt?: unknown;
}

export interface UserMembership {
  workspaceId: string;
  title: string;
  courseCode: string;
  teamRole: TeamRole;
  joinedAt?: unknown;
}

export interface RubricWeights {
  proposals: number;
  commits: number;
  reviews: number;
  consistency: number;
}

export interface Workspace {
  id: string;
  title: string;
  courseCode: string;
  description: string;
  instructorId: string;
  instructorName: string;
  maxMarks: number;
  weightProposals: number;
  weightCommits: number;
  weightReviews: number;
  weightConsistency: number;
  equityCurve: EquityCurve;
  quorumMode: QuorumMode;
  subjectDomain?: SubjectDomain;
  inviteCode: string;
  memberCount: number;
  proposalCount: number;
  committedCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkspaceMember {
  uid: string;
  workspaceId: string;
  displayName: string;
  avatarUrl: string;
  teamRole: TeamRole;
  isDemoRoster: boolean;
  proposalsCreated: number;
  proposalsCommitted: number;
  proposalsRejected: number;
  reviewsCast: number;
  weightedImpact: number;
  instructorFinalMark?: number;
  instructorFeedback?: string;
  gradedBy?: string;
  gradedAt?: unknown;
  joinedAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectElement {
  id: string;
  workspaceId: string;
  title: string;
  category: ElementCategory;
  content: string;
  version: number;
  complexityWeight: number;
  lastModifiedBy: string;
  lastModifiedByName: string;
  lastProposalId: string;
  taskId?: string;
  taskTitle?: string;
  updatedAt?: unknown;
}

export interface Proposal {
  id: string;
  workspaceId: string;
  elementId: string;
  elementTitle: string;
  changeType: ChangeType;
  category: ElementCategory;
  title: string;
  rationale: string;
  previousContent: string;
  proposedContent: string;
  complexityWeight: number;
  proposerId: string;
  proposerName: string;
  status: ProposalStatus;
  approvalCount: number;
  rejectionCount: number;
  requiredApprovals: number;
  memberCountSnapshot: number;
  attachmentCount?: number;
  isFinalSubmission?: boolean;
  taskId?: string;
  taskTitle?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  resolvedAt?: unknown;
}

export interface ProposalAttachment {
  id: string;
  proposalId: string;
  workspaceId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  isChunked?: boolean;
  chunkCount?: number;
  uploadedBy: string;
  uploadedByName: string;
  createdAt?: unknown;
}

export interface ProposalAttachmentChunk {
  id: string;
  attachmentId: string;
  proposalId: string;
  workspaceId: string;
  index: number;
  data: string;
  uploadedBy: string;
  createdAt?: unknown;
}

export type EvaluationPanelId = 'instructor';

export interface EvaluationPanel {
  panelId: EvaluationPanelId;
  workspaceId: string;
  panelTitle: string;
  evaluatorName: string;
  score: number;
  maxScore: number;
  remarks: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface ProposalVote {
  voterUid: string;
  voterName: string;
  proposalId: string;
  workspaceId: string;
  decision: VoteDecision;
  comment: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  workspaceId: string;
  actorId: string;
  actorName: string;
  action: AuditAction;
  targetType: 'proposal' | 'element' | 'workspace' | 'member';
  targetId: string;
  summary: string;
  weightPoints: number;
  prevHash: string;
  digest: string;
  createdAt?: unknown;
}

export interface TeamNotification {
  id: string;
  workspaceId: string;
  actorName: string;
  type: 'proposal_pending' | 'proposal_committed' | 'proposal_rejected' | 'vote_cast' | 'rubric_changed';
  message: string;
  proposalId: string;
  createdAt?: unknown;
}

export interface AssessmentMemberInput {
  uid: string;
  displayName: string;
  teamRole: TeamRole;
  avatarUrl: string;
  proposalsCreated: number;
  proposalsCommitted: number;
  proposalsRejected: number;
  reviewsCast: number;
  weightedImpact: number;
  instructorFinalMark?: number;
  instructorFeedback?: string;
  gradedBy?: string;
  gradedAt?: unknown;
}

export interface AssessedMemberResult extends AssessmentMemberInput {
  rank: number;
  proposalScore: number;
  commitScore: number;
  reviewScore: number;
  consistencyScore: number;
  approvalRate: number;
  rawComposite: number;
  contributionPercent: number;
  equalBaselinePercent: number;
  deviationPercent: number;
  finalMark: number;
  roundedMark: number;
  standing: 'leading' | 'on_track' | 'below_baseline';
}

export interface AssessmentReport {
  maxMarks: number;
  teamScore?: number;
  equityCurve: EquityCurve;
  weights: RubricWeights;
  totalActivityEvents: number;
  equalBaselinePercent: number;
  giniCoefficient: number;
  freeRiderCount: number;
  distributedTotal: number;
  reconciled: boolean;
  calculatedAt: string;
  members: AssessedMemberResult[];
}

export type RemainderMode = 'spread' | 'small_group';

export interface ClassRecord {
  id: string;
  className: string;
  classCode: string;
  description: string;
  instructorId: string;
  instructorName: string;
  targetGroupSize: number;
  maxGroupSize: number | null;
  allowStudentCreateGroup: boolean;
  remainderMode: RemainderMode;
  formationDeadline: string;
  studentCount: number;
  teamCount: number;
  aiAutoApprovalEnabled?: boolean;
  rosterCsv?: string;
  instructorBio?: string;
  instructorTeaches?: string;
  instructorAdvice?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserClassEnrollment {
  classId: string;
  className: string;
  classCode: string;
  role: 'instructor' | 'student';
  joinedAt?: unknown;
}

export interface ClassEnrollment {
  userId: string;
  classId: string;
  displayName: string;
  avatarUrl: string;
  teamId: string;
  teamName: string;
  joinedAt?: unknown;
}

export interface ClassTeam {
  id: string;
  classId: string;
  workspaceId: string;
  teamName: string;
  joinCode: string;
  inviteToken: string;
  minMembers?: number;
  maxMembers: number | null;
  memberCount: number;
  isLocked: boolean;
  createdBy: string;
  leaderUserId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClassTeamMember {
  userId: string;
  teamId: string;
  classId: string;
  displayName: string;
  avatarUrl: string;
  joinedAt?: unknown;
}

export type TaskGroupLayout = 'first_layout' | 'custom_layout';
export type TaskQuestionMode = 'shared' | 'per_group';

export interface TaskAttachmentMeta {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl?: string;
  isChunked?: boolean;
  chunkCount?: number;
}

export interface TaskQuestionPayload {
  title: string;
  body: string;
  attachment?: TaskAttachmentMeta | null;
}

export interface GradingEngineSnapshot {
  id: string;
  name: string;
  maxMarks: number;
  weightProposals: number;
  weightCommits: number;
  weightReviews: number;
  weightConsistency: number;
  equityCurve: EquityCurve;
  quorumMode: QuorumMode;
  freeRiderThreshold: number;
}

export interface GradingEngine extends GradingEngineSnapshot {
  ownerId: string;
  description?: string;
  isDefault?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClassTask {
  id: string;
  classId: string;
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
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaskQuestion {
  id: string;
  taskId: string;
  classId: string;
  title: string;
  body: string;
  attachment?: TaskAttachmentMeta | null;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaskAssignment {
  teamId: string;
  teamName: string;
  taskId: string;
  classId: string;
  questionId: string;
  title: string;
  body: string;
  attachment?: TaskAttachmentMeta | null;
  assignedBy: string;
  assignedMode: 'manual' | 'random';
  assignedAt?: unknown;
  updatedAt?: unknown;
}

export interface TaskAttachmentChunk {
  id: string;
  index: number;
  data: string;
  uploadedBy: string;
  createdAt?: unknown;
}

export type JoinRequestStatus = 'pending' | 'approved' | 'rejected';

export interface ClassJoinRequest {
  userId: string;
  classId: string;
  className: string;
  classCode: string;
  displayName: string;
  email: string;
  avatarUrl: string;
  status: JoinRequestStatus;
  approvedBy?: 'instructor' | 'ai_auto';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserClassJoinRequest {
  classId: string;
  className: string;
  classCode: string;
  instructorName: string;
  status: JoinRequestStatus;
  requestedAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkspaceJoinRequest {
  userId: string;
  workspaceId: string;
  workspaceTitle: string;
  courseCode: string;
  displayName: string;
  email: string;
  avatarUrl: string;
  status: JoinRequestStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserWorkspaceJoinRequest {
  workspaceId: string;
  workspaceTitle: string;
  courseCode: string;
  instructorName: string;
  status: JoinRequestStatus;
  requestedAt?: unknown;
  updatedAt?: unknown;
}

export type UserNotificationType =
  | 'join_request'
  | 'class_approved'
  | 'class_rejected'
  | 'proposal_submitted'
  | 'final_submitted'
  | 'proposal_approved'
  | 'proposal_rejected'
  | 'grade_published'
  | 'task_assigned'
  | 'task_updated'
  | 'task_deadline_changed'
  | 'task_question_assigned'
  | 'task_question_updated'
  | 'deadline_reminder';

export interface UserNotification {
  id: string;
  userId: string;
  targetMode: 'student' | 'instructor';
  type: UserNotificationType;
  title: string;
  message: string;
  actorName: string;
  classId?: string;
  workspaceId?: string;
  proposalId?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface CodeResolutionResult {
  kind: 'class_code' | 'join_request' | 'team_join' | 'workspace_invite' | 'workspace_join_request' | 'none';
  code: string;
  label: string;
  pending?: boolean;
  roleApplied?: 'instructor' | 'student';
  classId?: string;
  teamId?: string;
  workspaceId?: string;
}
