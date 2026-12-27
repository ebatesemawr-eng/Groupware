import type {
  AssessmentReport,
  AuditLog,
  ClassRecord,
  ProjectElement,
  Proposal,
  TeamRole,
  Workspace,
} from '../lib/types.ts';
import { InstructorDashboard } from './dashboards/InstructorDashboard.tsx';
import { StudentDashboard } from './dashboards/StudentDashboard.tsx';
import { TeamLeadDashboard } from './dashboards/TeamLeadDashboard.tsx';

interface OverviewViewProps {
  workspace: Workspace;
  classes: ClassRecord[];
  report: AssessmentReport;
  proposals: Proposal[];
  elements: ProjectElement[];
  auditLogs: AuditLog[];
  darkMode: boolean;
  activeMode: 'instructor' | 'student';
  myTeamRole: TeamRole;
  currentUid: string;
  onSelectProposal: (proposalId: string) => void;
  onNavigate: (view: 'overview' | 'classes' | 'proposals' | 'assessment' | 'leaderboard' | 'audit') => void;
  onOpenNewProposal: (element?: ProjectElement) => void;
}

export function OverviewView({
  workspace,
  classes,
  report,
  proposals,
  elements,
  auditLogs,
  darkMode,
  activeMode,
  myTeamRole,
  currentUid,
  onSelectProposal,
  onNavigate,
  onOpenNewProposal,
}: OverviewViewProps) {
  if (activeMode === 'instructor') {
    return (
      <InstructorDashboard
        workspace={workspace}
        classes={classes}
        report={report}
        proposals={proposals}
        elements={elements}
        auditLogs={auditLogs}
        darkMode={darkMode}
        currentUid={currentUid}
        onSelectProposal={onSelectProposal}
        onNavigate={onNavigate}
      />
    );
  }

  if (myTeamRole === 'lead') {
    return (
      <TeamLeadDashboard
        workspace={workspace}
        report={report}
        proposals={proposals}
        elements={elements}
        auditLogs={auditLogs}
        darkMode={darkMode}
        currentUid={currentUid}
        onSelectProposal={onSelectProposal}
        onNavigate={onNavigate}
        onOpenNewProposal={onOpenNewProposal}
      />
    );
  }

  return (
    <StudentDashboard
      workspace={workspace}
      report={report}
      proposals={proposals}
      elements={elements}
      auditLogs={auditLogs}
      darkMode={darkMode}
      currentUid={currentUid}
      onSelectProposal={onSelectProposal}
      onNavigate={onNavigate}
      onOpenNewProposal={onOpenNewProposal}
    />
  );
}
