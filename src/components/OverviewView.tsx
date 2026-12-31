import type {
  AssessmentReport,
  AuditLog,
  ClassRecord,
  ClassTask,
  ProjectElement,
  Proposal,
  TeamRole,
  Workspace,
  WorkspaceJoinRequest,
} from '../lib/types.ts';
import { InstructorDashboard } from './dashboards/InstructorDashboard.tsx';
import { StudentDashboard } from './dashboards/StudentDashboard.tsx';
import { TeamLeadDashboard } from './dashboards/TeamLeadDashboard.tsx';

interface OverviewViewProps {
  workspace: Workspace;
  classes: ClassRecord[];
  selectedClass?: ClassRecord | null;
  studentTasks?: Array<ClassTask & { className?: string }>;
  report: AssessmentReport;
  proposals: Proposal[];
  elements: ProjectElement[];
  auditLogs: AuditLog[];
  darkMode: boolean;
  activeMode: 'instructor' | 'student';
  myTeamRole: TeamRole;
  currentUid: string;
  pendingWorkspaceRequests?: WorkspaceJoinRequest[];
  onApproveWorkspaceRequest?: (req: WorkspaceJoinRequest) => Promise<void>;
  onApproveAllWorkspaceRequests?: () => Promise<void>;
  onRejectWorkspaceRequest?: (req: WorkspaceJoinRequest) => Promise<void>;
  onSelectProposal: (proposalId: string) => void;
  onNavigate: (view: 'overview' | 'classes' | 'proposals' | 'assessment' | 'leaderboard' | 'audit') => void;
  onOpenNewProposal: (
    element?: ProjectElement,
    mode?: 'create' | 'modify' | 'delete',
    defaultTaskId?: string,
  ) => void;
  onOpenClassTasks?: () => void;
}

export function OverviewView({
  workspace,
  classes,
  selectedClass = null,
  studentTasks = [],
  report,
  proposals,
  elements,
  auditLogs,
  darkMode,
  activeMode,
  myTeamRole,
  currentUid,
  pendingWorkspaceRequests,
  onApproveWorkspaceRequest,
  onApproveAllWorkspaceRequests,
  onRejectWorkspaceRequest,
  onSelectProposal,
  onNavigate,
  onOpenNewProposal,
  onOpenClassTasks,
}: OverviewViewProps) {
  if (activeMode === 'instructor') {
    return (
      <InstructorDashboard
        workspace={workspace}
        classes={classes}
        selectedClass={selectedClass}
        report={report}
        proposals={proposals}
        elements={elements}
        auditLogs={auditLogs}
        darkMode={darkMode}
        currentUid={currentUid}
        pendingWorkspaceRequests={pendingWorkspaceRequests}
        onApproveWorkspaceRequest={onApproveWorkspaceRequest}
        onApproveAllWorkspaceRequests={onApproveAllWorkspaceRequests}
        onRejectWorkspaceRequest={onRejectWorkspaceRequest}
        onSelectProposal={onSelectProposal}
        onNavigate={onNavigate}
      />
    );
  }

  if (myTeamRole === 'lead') {
    return (
      <TeamLeadDashboard
        workspace={workspace}
        classes={classes}
        studentTasks={studentTasks}
        report={report}
        proposals={proposals}
        elements={elements}
        auditLogs={auditLogs}
        darkMode={darkMode}
        currentUid={currentUid}
        onSelectProposal={onSelectProposal}
        onNavigate={onNavigate}
        onOpenNewProposal={onOpenNewProposal}
        onOpenClassTasks={onOpenClassTasks}
      />
    );
  }

  return (
    <StudentDashboard
      workspace={workspace}
      classes={classes}
      studentTasks={studentTasks}
      report={report}
      proposals={proposals}
      elements={elements}
      auditLogs={auditLogs}
      darkMode={darkMode}
      currentUid={currentUid}
      onSelectProposal={onSelectProposal}
      onNavigate={onNavigate}
      onOpenNewProposal={onOpenNewProposal}
      onOpenClassTasks={onOpenClassTasks}
    />
  );
}
