import {
  Award,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileText,
  FolderCheck,
  Inbox,
  Loader2,
  Paperclip,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatFileSize, getCategoryLabel } from '../lib/categories.ts';
import {
  fetchProposalAttachments,
  fetchProposalVotes,
  resolveAttachmentDataUrl,
} from '../lib/groupwareService.ts';
import type {
  AssessedMemberResult,
  ProjectElement,
  Proposal,
  ProposalAttachment,
  ProposalStatus,
  ProposalVote,
  VoteDecision,
} from '../lib/types.ts';

interface ProposalsViewProps {
  workspaceId: string;
  workspaceDescription?: string;
  maxMarks?: number;
  gradedMembers?: AssessedMemberResult[];
  currentUid: string;
  isInstructor: boolean;
  proposals: Proposal[];
  elements: ProjectElement[];
  selectedProposalId: string | null;
  onSelectProposal: (id: string | null) => void;
  onVote: (proposal: Proposal, decision: VoteDecision, comment: string) => Promise<void>;
  onOpenNewProposal: (element?: ProjectElement) => void;
  onInstructorResolve?: (proposal: Proposal, decision: 'approve' | 'reject', critique?: string) => Promise<void>;
  onGradeStudent?: (
    studentUid: string,
    studentName: string,
    finalMark: number,
    feedback?: string,
  ) => Promise<void>;
}

interface AiEvaluationResult {
  score: number;
  meetsRequirements: boolean;
  critique: string;
  suggestions: string[];
}

export function ProposalsView({
  workspaceId,
  workspaceDescription = '',
  maxMarks = 50,
  gradedMembers = [],
  currentUid,
  isInstructor,
  proposals,
  elements,
  selectedProposalId,
  onSelectProposal,
  onVote,
  onOpenNewProposal,
  onInstructorResolve,
  onGradeStudent,
}: ProposalsViewProps) {
  const [section, setSection] = useState<'proposals' | 'elements'>('proposals');
  const [statusFilter, setStatusFilter] = useState<'all' | ProposalStatus>('all');
  const [contentViewMode, setContentViewMode] = useState<'document' | 'compare'>('document');
  const [search, setSearch] = useState('');
  const [votes, setVotes] = useState<ProposalVote[]>([]);
  const [attachments, setAttachments] = useState<ProposalAttachment[]>([]);
  const [previewDoc, setPreviewDoc] = useState<ProposalAttachment | null>(null);
  const [loadingVotes, setLoadingVotes] = useState(false);
  const [loadingAttachmentId, setLoadingAttachmentId] = useState<string | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [resolvedDataUrls, setResolvedDataUrls] = useState<Record<string, string>>({});

  // Student peer-voting state
  const [comment, setComment] = useState('');
  const [voting, setVoting] = useState(false);
  const [voteFeedback, setVoteFeedback] = useState<string | null>(null);

  // Instructor AI requirements & grading desk state
  const [requirementsInput, setRequirementsInput] = useState(workspaceDescription);
  const [evaluatingAi, setEvaluatingAi] = useState(false);
  const [aiResult, setAiResult] = useState<AiEvaluationResult | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [markInput, setMarkInput] = useState('');
  const [feedbackInput, setFeedbackInput] = useState('');
  const [savingMark, setSavingMark] = useState(false);
  const [gradeStatusMsg, setGradeStatusMsg] = useState<string | null>(null);

  // Instructor AI compliance check state for Master Deliverables
  const [masterAiResults, setMasterAiResults] = useState<Record<string, AiEvaluationResult>>({});
  const [masterAiLoadingId, setMasterAiLoadingId] = useState<string | null>(null);
  const [masterAiRunningAll, setMasterAiRunningAll] = useState(false);
  const [masterAiErrorById, setMasterAiErrorById] = useState<Record<string, string>>({});

  useEffect(() => {
    setRequirementsInput(workspaceDescription);
    setMasterAiResults({});
    setMasterAiErrorById({});
  }, [workspaceId, workspaceDescription]);

  const filtered = proposals.filter((p) => {
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.elementTitle.toLowerCase().includes(q) ||
        p.proposerName.toLowerCase().includes(q) ||
        getCategoryLabel(p.category).toLowerCase().includes(q)
      );
    }
    return true;
  });

  const activeProposal =
    filtered.find((p) => p.id === selectedProposalId) ||
    proposals.find((p) => p.id === selectedProposalId) ||
    filtered[0] ||
    null;

  const memberByUid = useMemo(() => {
    const map = new Map<string, AssessedMemberResult>();
    for (const m of gradedMembers) {
      map.set(m.uid, m);
    }
    return map;
  }, [gradedMembers]);

  const activeAuthorMember = activeProposal ? memberByUid.get(activeProposal.proposerId) || null : null;

  useEffect(() => {
    setAiResult(null);
    setAiError(null);
    setContentViewMode('document');
    setGradeStatusMsg(null);
    if (!activeProposal) {
      setMarkInput('');
      setFeedbackInput('');
      return;
    }
    const author = memberByUid.get(activeProposal.proposerId);
    setMarkInput(author?.instructorFinalMark !== undefined ? String(author.instructorFinalMark) : '');
    setFeedbackInput(author?.instructorFeedback || '');
  }, [activeProposal?.id, activeProposal?.proposerId, memberByUid]);

  useEffect(() => {
    if (!activeProposal) {
      setVotes([]);
      setAttachments([]);
      return;
    }
    let cancelled = false;
    setLoadingVotes(true);
    setVoteFeedback(null);
    Promise.all([
      isInstructor ? Promise.resolve([]) : fetchProposalVotes(workspaceId, activeProposal.id).catch(() => []),
      fetchProposalAttachments(workspaceId, activeProposal.id).catch(() => []),
    ])
      .then(([voteList, attList]) => {
        if (cancelled) return;
        setVotes(voteList as ProposalVote[]);
        setAttachments(attList as ProposalAttachment[]);
      })
      .finally(() => {
        if (!cancelled) setLoadingVotes(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, activeProposal?.id, activeProposal?.approvalCount, activeProposal?.rejectionCount, isInstructor]);

  const userHasVoted = activeProposal ? votes.some((v) => v.voterUid === currentUid) : false;
  const isAuthor = activeProposal ? activeProposal.proposerId === currentUid : false;

  const handleCastVote = async (decision: VoteDecision) => {
    if (!activeProposal || isInstructor) return;
    setVoting(true);
    setVoteFeedback(null);
    try {
      await onVote(activeProposal, decision, comment);
      setComment('');
      setVoteFeedback(
        decision === 'approve'
          ? 'Approval recorded permanently in the audit log.'
          : 'Change request recorded permanently in the audit log.',
      );
    } catch (err) {
      setVoteFeedback(err instanceof Error ? err.message : 'Unable to cast vote.');
    } finally {
      setVoting(false);
    }
  };

  const handleRunAiCheck = async () => {
    if (!activeProposal || !isInstructor) return;
    setEvaluatingAi(true);
    setAiResult(null);
    setAiError(null);
    try {
      const attachmentNames = attachments.map((a) => a.fileName).join(', ');
      const rationaleWithDocs = [
        activeProposal.rationale?.trim(),
        attachmentNames ? `Attached documents: ${attachmentNames}` : '',
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 1000);

      const res = await fetch('/api/ai/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deliverableTitle: activeProposal.title,
          category: getCategoryLabel(activeProposal.category),
          content: activeProposal.proposedContent,
          rationale: rationaleWithDocs || undefined,
          requirements: requirementsInput.trim() || undefined,
          evaluationTarget: 'submission',
        }),
      });
      const body = (await res.json().catch(() => ({}))) as AiEvaluationResult & { error?: string };
      if (!res.ok) {
        throw new Error(body.error || 'AI compliance check failed.');
      }
      setAiResult(body);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to run AI compliance check.');
    } finally {
      setEvaluatingAi(false);
    }
  };

  const evaluateMasterDeliverable = async (el: ProjectElement) => {
    setMasterAiLoadingId(el.id);
    setMasterAiErrorById((prev) => {
      const next = { ...prev };
      delete next[el.id];
      return next;
    });
    try {
      const res = await fetch('/api/ai/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deliverableTitle: el.title,
          category: getCategoryLabel(el.category),
          content: el.content,
          rationale: `Master deliverable v${el.version} maintained by ${el.lastModifiedByName}.`,
          requirements: requirementsInput.trim() || undefined,
          evaluationTarget: 'master_deliverable',
        }),
      });
      const body = (await res.json().catch(() => ({}))) as AiEvaluationResult & { error?: string };
      if (!res.ok) {
        throw new Error(body.error || 'AI compliance check failed.');
      }
      setMasterAiResults((prev) => ({ ...prev, [el.id]: body }));
    } catch (err) {
      setMasterAiErrorById((prev) => ({
        ...prev,
        [el.id]: err instanceof Error ? err.message : 'Unable to analyze master deliverable.',
      }));
    } finally {
      setMasterAiLoadingId((curr) => (curr === el.id ? null : curr));
    }
  };

  const handleRunMasterAiCheck = async (el: ProjectElement) => {
    if (!isInstructor) return;
    await evaluateMasterDeliverable(el);
  };

  const handleRunAllMasterAiChecks = async () => {
    if (!isInstructor || elements.length === 0) return;
    setMasterAiRunningAll(true);
    try {
      for (const el of elements) {
        await evaluateMasterDeliverable(el);
      }
    } finally {
      setMasterAiRunningAll(false);
    }
  };

  const handleApplyAiToMark = () => {
    if (!aiResult) return;
    const scaled = Math.max(0, Math.min(maxMarks, Math.round((aiResult.score / 100) * maxMarks * 10) / 10));
    setMarkInput(String(scaled));
    if (!feedbackInput.trim()) {
      setFeedbackInput(aiResult.critique.slice(0, 600));
    }
    setGradeStatusMsg(`Applied AI-assisted score (${scaled} / ${maxMarks}). Click Save Student Mark to publish.`);
  };

  const handleResolveSubmission = async (decision: 'approve' | 'reject') => {
    if (!activeProposal || !onInstructorResolve || !isInstructor) return;
    setResolving(true);
    try {
      await onInstructorResolve(activeProposal, decision, aiResult?.critique);
    } finally {
      setResolving(false);
    }
  };

  const handleSaveStudentMark = async () => {
    if (!activeProposal || !onGradeStudent || !isInstructor) return;
    const parsed = Number(markInput);
    if (Number.isNaN(parsed) || parsed < 0 || parsed > maxMarks) {
      setGradeStatusMsg(`Enter a valid mark between 0 and ${maxMarks}.`);
      return;
    }
    setSavingMark(true);
    setGradeStatusMsg(null);
    try {
      await onGradeStudent(
        activeProposal.proposerId,
        activeProposal.proposerName,
        parsed,
        feedbackInput.trim() || undefined,
      );
      setGradeStatusMsg(`Official mark (${parsed.toFixed(1)} / ${maxMarks}) saved for ${activeProposal.proposerName}.`);
    } catch (err) {
      setGradeStatusMsg(err instanceof Error ? err.message : 'Unable to save student mark.');
    } finally {
      setSavingMark(false);
    }
  };

  const pendingReviewCount = proposals.filter((p) => p.status === 'pending').length;
  const gradedStudentCount = gradedMembers.filter((m) => m.instructorFinalMark !== undefined).length;

  // ============================================================================
  // SHARED DOCUMENT CONTENT & ATTACHMENTS BLOCKS
  // ============================================================================
  const renderDeliverableViewer = () => {
    if (!activeProposal) return null;
    const hasPriorVersion =
      activeProposal.changeType === 'modify' && Boolean(activeProposal.previousContent?.trim());

    return (
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Deliverable Content
          </p>
          {hasPriorVersion && (
            <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#0a0a0b]">
              <button
                type="button"
                onClick={() => setContentViewMode('document')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer ${
                  contentViewMode === 'document'
                    ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Document View
              </button>
              <button
                type="button"
                onClick={() => setContentViewMode('compare')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer ${
                  contentViewMode === 'compare'
                    ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Compare Versions
              </button>
            </div>
          )}
        </div>

        {contentViewMode === 'compare' && hasPriorVersion ? (
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Previous Master Version
              </p>
              <div className="p-4 rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50/70 dark:bg-[#0a0a0b] text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-wrap break-words min-h-[120px]">
                {activeProposal.previousContent}
              </div>
            </div>
            <div>
              <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 mb-1.5">
                Submitted Revision
              </p>
              <div className="p-4 rounded-lg border border-emerald-500/25 bg-emerald-500/5 text-xs sm:text-sm leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words min-h-[120px]">
                {activeProposal.proposedContent}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-lg border border-slate-200 dark:border-[#202023] bg-slate-50/80 dark:bg-[#0a0a0b] text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
            {activeProposal.proposedContent || 'No written summary provided; inspect attached documents above.'}
          </div>
        )}
      </div>
    );
  };

  const handleViewAttachment = async (proposalId: string, docItem: ProposalAttachment) => {
    setAttachmentError(null);
    try {
      let url = resolvedDataUrls[docItem.id] || docItem.dataUrl;
      if (!url || docItem.isChunked) {
        setLoadingAttachmentId(docItem.id);
        url = await resolveAttachmentDataUrl(workspaceId, proposalId, docItem);
        setResolvedDataUrls((prev) => ({ ...prev, [docItem.id]: url }));
      }
      setPreviewDoc({ ...docItem, dataUrl: url });
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Unable to load document.');
    } finally {
      setLoadingAttachmentId(null);
    }
  };

  const handleDownloadAttachment = async (proposalId: string, docItem: ProposalAttachment) => {
    setAttachmentError(null);
    try {
      let url = resolvedDataUrls[docItem.id] || docItem.dataUrl;
      if (!url || docItem.isChunked) {
        setLoadingAttachmentId(docItem.id);
        url = await resolveAttachmentDataUrl(workspaceId, proposalId, docItem);
        setResolvedDataUrls((prev) => ({ ...prev, [docItem.id]: url }));
      }
      const res = await fetch(url);
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = docItem.fileName || 'document';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Unable to download document.');
    } finally {
      setLoadingAttachmentId(null);
    }
  };

  const renderAttachments = () => {
    if (attachments.length === 0) return null;
    const currentPropId = activeProposal?.id || '';
    return (
      <div className="pt-4 border-t border-slate-100 dark:border-[#202023]/80">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
          <Paperclip className="w-3.5 h-3.5 text-sky-500" />
          Attached Documents ({attachments.length} · up to 5 MB each)
        </h3>
        {attachmentError && (
          <p className="text-xs text-rose-500 dark:text-rose-400 mb-2">{attachmentError}</p>
        )}
        <div className="divide-y divide-slate-100 dark:divide-[#202023]/80 rounded-lg border border-slate-200 dark:border-[#202023] bg-slate-50/50 dark:bg-[#0a0a0b]">
          {attachments.map((docItem) => {
            const canPreview =
              docItem.mimeType.startsWith('image/') ||
              docItem.mimeType === 'application/pdf';
            const isBusy = loadingAttachmentId === docItem.id;
            return (
              <div key={docItem.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 text-sky-500 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {docItem.fileName}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">
                      {formatFileSize(docItem.sizeBytes)} · by {docItem.uploadedByName}
                      {docItem.isChunked && ' · 5 MB verified'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {canPreview && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleViewAttachment(currentPropId, docItem)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-300 hover:border-sky-500/50 cursor-pointer disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Eye className="w-3 h-3" />
                      )}
                      View
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDownloadAttachment(currentPropId, docItem)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md bg-sky-500/12 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 cursor-pointer disabled:opacity-50"
                  >
                    {isBusy ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Download className="w-3 h-3" />
                    )}
                    Download
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // ============================================================================
  // VIEW 1: INSTRUCTOR SUBMISSION REVIEW & AI GRADING DESK
  // ============================================================================
  if (isInstructor) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-sky-600 dark:text-sky-400 mb-1">
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Teacher Assessment Desk</span>
            </div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Submission Review &amp; AI Grading
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Verify student submissions against task requirements using Gemini AI, approve or reject work, and assign official marks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono shrink-0">
            <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416]">
              <span className="text-slate-500 dark:text-slate-400">Awaiting Review: </span>
              <span className="font-semibold text-amber-600 dark:text-amber-400">{pendingReviewCount}</span>
            </div>
            <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416]">
              <span className="text-slate-500 dark:text-slate-400">Students Graded: </span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {gradedStudentCount}/{gradedMembers.length}
              </span>
            </div>
          </div>
        </div>

        {/* Instructor Navigation Tabs + Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-[#2a2a2d]">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#141416] self-start">
            <button
              type="button"
              onClick={() => setSection('proposals')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                section === 'proposals'
                  ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Student Submissions ({proposals.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('elements')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                section === 'elements'
                  ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Master Deliverables ({elements.length})
            </button>
          </div>

          {section === 'proposals' && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter by student or title..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 w-52"
                />
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#141416]">
                {(['all', 'pending', 'committed', 'rejected'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      statusFilter === st
                        ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {st === 'all'
                      ? 'All'
                      : st === 'pending'
                        ? 'Needs Review'
                        : st === 'committed'
                          ? 'Approved'
                          : 'Rejected'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {section === 'elements' ? (
          elements.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-12 text-center">
              <FolderCheck className="w-7 h-7 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-900 dark:text-white mb-1">
                No approved master deliverables yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Approved student submissions will be published here as master deliverables for inspection.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Instructor AI Compliance Requirements Panel for Master Deliverables */}
              <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-sky-700 dark:text-sky-300">
                      <Sparkles className="w-4 h-4 text-sky-500" />
                      AI Master Deliverable Compliance Check
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      Analyze published master deliverables with Gemini AI to verify completeness and alignment with course requirements.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={masterAiRunningAll || masterAiLoadingId !== null}
                    onClick={() => void handleRunAllMasterAiChecks()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {masterAiRunningAll ? 'Analyzing All Deliverables...' : 'Analyze All Master Deliverables'}
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Task / Master Deliverable Requirements (checked by Gemini AI)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={1500}
                    value={requirementsInput}
                    onChange={(e) => setRequirementsInput(e.target.value)}
                    placeholder="Specify required sections, evidence, citations, formatting, or learning outcomes for the master deliverables..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
                  />
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {elements.map((el) => {
                  const elAi = masterAiResults[el.id];
                  const elErr = masterAiErrorById[el.id];
                  const isBusy = masterAiLoadingId === el.id;

                  return (
                    <div
                      key={el.id}
                      className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                            <span>{getCategoryLabel(el.category)}</span>
                            <span aria-hidden="true">·</span>
                            <span>v{el.version}</span>
                            <span aria-hidden="true">·</span>
                            <span>Weight {el.complexityWeight}</span>
                          </div>
                          <span className="text-[11px] font-mono text-sky-600 dark:text-sky-400">
                            Master Deliverable
                          </span>
                        </div>

                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                          {el.title}
                        </h3>

                        <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words bg-slate-50 dark:bg-[#0a0a0b] p-3.5 rounded-lg border border-slate-100 dark:border-[#202023]/80">
                          {el.content}
                        </p>

                        {elErr && (
                          <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
                            {elErr}
                          </div>
                        )}

                        {elAi && (
                          <div
                            className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                              elAi.meetsRequirements
                                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100'
                                : 'border-amber-500/35 bg-amber-500/10 text-amber-950 dark:text-amber-100'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 font-mono font-semibold">
                              <span>Compliance Score: {elAi.score} / 100</span>
                              <span className="inline-flex items-center gap-1">
                                {elAi.meetsRequirements ? (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                    Fulfills Requirements
                                  </>
                                ) : (
                                  <>
                                    <XCircle className="w-3.5 h-3.5 text-amber-500" />
                                    Missing Requirements
                                  </>
                                )}
                              </span>
                            </div>
                            <p className="leading-relaxed">{elAi.critique}</p>
                            {elAi.suggestions.length > 0 && (
                              <ul className="list-disc list-inside space-y-0.5 opacity-90">
                                {elAi.suggestions.map((s, idx) => (
                                  <li key={idx}>{s}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-[#202023]/80 text-xs">
                        <span className="text-slate-500 dark:text-slate-400">
                          Author: {el.lastModifiedByName}
                        </span>
                        <button
                          type="button"
                          disabled={isBusy || masterAiRunningAll}
                          onClick={() => void handleRunMasterAiCheck(el)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500/15 text-sky-700 dark:text-sky-300 hover:bg-sky-500/25 disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {isBusy ? 'Analyzing...' : elAi ? 'Re-check with AI' : 'Analyze Compliance with AI'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )
        ) : (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Left Teacher Queue */}
            <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] divide-y divide-slate-100 dark:divide-[#202023]/80">
              {filtered.length === 0 ? (
                <div className="p-10 text-center">
                  <Inbox className="w-6 h-6 text-slate-400 mx-auto mb-2.5" />
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    No student submissions match your current filter.
                  </p>
                </div>
              ) : (
                filtered.map((p) => {
                  const isSelected = activeProposal?.id === p.id;
                  const authorStats = memberByUid.get(p.proposerId);
                  const hasOfficialMark = authorStats?.instructorFinalMark !== undefined;
                  const statusLabel =
                    p.status === 'committed'
                      ? 'Approved'
                      : p.status === 'rejected'
                        ? 'Rejected'
                        : 'Needs Review';
                  const statusColor =
                    p.status === 'committed'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : p.status === 'rejected'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400';

                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectProposal(p.id)}
                      className={`w-full text-left p-4 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-sky-50/70 dark:bg-sky-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-[#1c1c1f]/35'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                        <span className={`font-semibold ${statusColor}`}>{statusLabel}</span>
                        <span className="font-mono tabular-nums inline-flex items-center gap-2">
                          {(p.attachmentCount ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400">
                              <Paperclip className="w-3 h-3" />
                              {p.attachmentCount}
                            </span>
                          )}
                          <span
                            className={
                              hasOfficialMark
                                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                : 'text-slate-500 dark:text-slate-400'
                            }
                          >
                            {hasOfficialMark
                              ? `Graded: ${authorStats?.instructorFinalMark?.toFixed(1)}/${maxMarks}`
                              : 'Not Graded'}
                          </span>
                        </span>
                      </div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white leading-snug mb-1.5 flex items-center gap-2 flex-wrap">
                        <span>{p.title}</span>
                        {p.isFinalSubmission && (
                          <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30">
                            FINAL
                          </span>
                        )}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {p.proposerName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{getCategoryLabel(p.category)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[150px]">{p.elementTitle}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Right Teacher Inspector: AI Requirements Check + Content + Direct Mark Contribution */}
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
              {!activeProposal ? (
                <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                  Select a student submission from the queue to check requirements with AI and assign a mark.
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Submission Header */}
                  <div className="pb-5 border-b border-slate-100 dark:border-[#202023]/80">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                        <span className="capitalize">{activeProposal.changeType}</span>
                        <span aria-hidden="true">·</span>
                        <span>{getCategoryLabel(activeProposal.category)}</span>
                        <span aria-hidden="true">·</span>
                        <span>Weight {activeProposal.complexityWeight}</span>
                      </div>
                      <span
                        className={`text-xs font-mono font-semibold ${
                          activeProposal.status === 'committed'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : activeProposal.status === 'rejected'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {activeProposal.status === 'committed'
                          ? 'Approved & Published'
                          : activeProposal.status === 'rejected'
                            ? 'Rejected'
                            : 'Awaiting Instructor Review'}
                      </span>
                    </div>

                    <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white flex items-center gap-2.5 flex-wrap">
                      <span>{activeProposal.title}</span>
                      {activeProposal.isFinalSubmission && (
                        <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30">
                          Final Submission
                        </span>
                      )}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                      Submitted by <span className="font-semibold text-slate-700 dark:text-slate-200">{activeProposal.proposerName}</span> for {activeProposal.elementTitle}
                    </p>
                    {activeProposal.rationale && (
                      <div className="mt-3 p-3 rounded-lg bg-slate-50 dark:bg-[#0a0a0b] border border-slate-100 dark:border-[#202023]/80">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                          Student Notes
                        </p>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {activeProposal.rationale}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* 1. Gemini AI Requirements Verification & Approval Panel */}
                  <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
                        <Sparkles className="w-4 h-4 text-sky-500" />
                        AI Requirement Compliance Check
                      </span>
                      <button
                        type="button"
                        disabled={evaluatingAi}
                        onClick={() => void handleRunAiCheck()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {evaluatingAi ? 'Checking Requirements...' : 'Run AI Compliance Check'}
                      </button>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Task / Assignment Requirements (checked by Gemini AI)
                      </label>
                      <textarea
                        rows={2}
                        maxLength={1500}
                        value={requirementsInput}
                        onChange={(e) => setRequirementsInput(e.target.value)}
                        placeholder="Describe required deliverables, formatting, citations, or technical criteria to verify against this submission..."
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
                      />
                    </div>

                    {aiError && (
                      <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
                        {aiError}
                      </div>
                    )}

                    {aiResult && (
                      <div
                        className={`p-4 rounded-xl border text-xs space-y-3 ${
                          aiResult.meetsRequirements
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100'
                            : 'border-amber-500/35 bg-amber-500/10 text-amber-950 dark:text-amber-100'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono font-semibold">
                          <span>AI Compliance Score: {aiResult.score} / 100</span>
                          <span className="inline-flex items-center gap-1">
                            {aiResult.meetsRequirements ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                                Fulfills Requirements
                              </>
                            ) : (
                              <>
                                <XCircle className="w-3.5 h-3.5 text-amber-500" />
                                Missing Requirements
                              </>
                            )}
                          </span>
                        </div>
                        <p className="leading-relaxed">{aiResult.critique}</p>
                        {aiResult.suggestions.length > 0 && (
                          <ul className="list-disc list-inside space-y-1 opacity-90">
                            {aiResult.suggestions.map((s, idx) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ul>
                        )}

                        <div className="pt-3 border-t border-current/15 flex flex-wrap items-center gap-2">
                          {onGradeStudent && (
                            <button
                              type="button"
                              onClick={handleApplyAiToMark}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
                            >
                              <Award className="w-3.5 h-3.5" />
                              Use AI Score ({Math.round((aiResult.score / 100) * maxMarks * 10) / 10} / {maxMarks}) in Mark
                            </button>
                          )}
                          {onInstructorResolve && activeProposal.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                disabled={resolving}
                                onClick={() => void handleResolveSubmission('approve')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Approve &amp; Publish
                              </button>
                              <button
                                type="button"
                                disabled={resolving}
                                onClick={() => void handleResolveSubmission('reject')}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-500 text-white hover:bg-rose-600 disabled:opacity-60 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {!aiResult && onInstructorResolve && activeProposal.status === 'pending' && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Run AI check above or resolve submission directly:
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={resolving}
                            onClick={() => void handleResolveSubmission('approve')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-60 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={resolving}
                            onClick={() => void handleResolveSubmission('reject')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-60 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 2. Attached Documents & Deliverable Content */}
                  {renderAttachments()}
                  {renderDeliverableViewer()}

                  {/* 3. Instructor Mark Contribution Card */}
                  {onGradeStudent && (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                            <Award className="w-4 h-4 text-emerald-500" />
                            Contribute Official Mark for {activeProposal.proposerName}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Only teachers can assign official final marks. Your score is saved directly to the student&apos;s grade record.
                          </p>
                        </div>
                        <div className="text-right font-mono text-xs">
                          {activeAuthorMember?.instructorFinalMark !== undefined ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                              Saved: {activeAuthorMember.instructorFinalMark.toFixed(1)} / {maxMarks}
                            </span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400">Pending Teacher Grade</span>
                          )}
                        </div>
                      </div>

                      {activeAuthorMember ? (
                        <>
                          <div className="grid sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                                Teacher Mark (0 – {maxMarks})
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={maxMarks}
                                step="0.5"
                                value={markInput}
                                onChange={(e) => setMarkInput(e.target.value)}
                                placeholder={`Suggested: ${activeAuthorMember.roundedMark.toFixed(1)}`}
                                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                              />
                              <p className="text-[11px] font-mono text-slate-500 mt-1">
                                Activity suggestion: {activeAuthorMember.roundedMark.toFixed(1)} / {maxMarks}
                              </p>
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                                Instructor Grading Remark (optional)
                              </label>
                              <textarea
                                rows={2}
                                maxLength={600}
                                value={feedbackInput}
                                onChange={(e) => setFeedbackInput(e.target.value)}
                                placeholder="Explain requirement fulfillment, strengths, or mark deductions..."
                                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 resize-none"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="text-xs text-emerald-700 dark:text-emerald-300 min-h-[1rem]">
                              {gradeStatusMsg}
                            </div>
                            <button
                              type="button"
                              disabled={savingMark || markInput.trim() === ''}
                              onClick={() => void handleSaveStudentMark()}
                              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              {savingMark ? 'Saving Mark...' : 'Save Student Mark'}
                            </button>
                          </div>
                        </>
                      ) : (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          This author does not have an active student member record in this workspace roster.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Safe Inline Attachment Preview Modal */}
        {previewDoc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
            <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#2a2a2d] flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                  {previewDoc.fileName}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleDownloadAttachment(previewDoc.proposalId || (activeProposal?.id ?? ''), previewDoc)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(null)}
                    aria-label="Close preview"
                    className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-4 overflow-auto flex-1 flex items-center justify-center bg-slate-100 dark:bg-[#0a0a0b]">
                {previewDoc.mimeType.startsWith('image/') ? (
                  <img
                    src={previewDoc.dataUrl}
                    alt={previewDoc.fileName}
                    className="max-h-[70vh] w-auto rounded-lg object-contain"
                  />
                ) : (
                  <iframe
                    src={previewDoc.dataUrl}
                    title={previewDoc.fileName}
                    className="w-full h-[70vh] rounded-lg bg-white"
                  />
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // VIEW 2: STUDENT PROPOSALS & PEER VOTES PORTAL
  // ============================================================================
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Proposals &amp; Peer Votes
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Submit deliverables with supporting documents (up to 5 MB) and review teammates&apos; submissions. Deliverables wait for instructor approval before publishing to Master Deliverables.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenNewProposal()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Submit Deliverable
        </button>
      </div>

      {/* Mode Switch + Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-[#2a2a2d]">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#141416] self-start">
          <button
            type="button"
            onClick={() => setSection('proposals')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              section === 'proposals'
                ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Submissions ({proposals.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('elements')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              section === 'elements'
                ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Master Deliverables ({elements.length})
          </button>
        </div>

        {section === 'proposals' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search submissions..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 w-48"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#141416]">
              {(['all', 'pending', 'committed', 'rejected'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {st === 'all'
                    ? 'All'
                    : st === 'pending'
                      ? 'Pending'
                      : st === 'committed'
                        ? 'Approved'
                        : 'Rejected'}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {section === 'elements' ? (
        elements.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-12 text-center">
            <FolderCheck className="w-7 h-7 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900 dark:text-white mb-1">
              No master deliverables yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
              Submit your first deliverable proposal to add peer-reviewed work to this workspace.
            </p>
            <button
              type="button"
              onClick={() => onOpenNewProposal()}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer"
            >
              Submit First Deliverable
            </button>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {elements.map((el) => (
              <div
                key={el.id}
                className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 mb-2">
                    <span>{getCategoryLabel(el.category)}</span>
                    <span aria-hidden="true">·</span>
                    <span>v{el.version}</span>
                    <span aria-hidden="true">·</span>
                    <span>Weight {el.complexityWeight}</span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-2">
                    {el.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words bg-slate-50 dark:bg-[#0a0a0b] p-3.5 rounded-lg border border-slate-100 dark:border-[#202023]/80">
                    {el.content}
                  </p>
                </div>
                <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-100 dark:border-[#202023]/80 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    Last updated by {el.lastModifiedByName}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenNewProposal(el)}
                    className="font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Propose Revision
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left Queue */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] divide-y divide-slate-100 dark:divide-[#202023]/80">
            {filtered.length === 0 ? (
              <div className="p-10 text-center">
                <Inbox className="w-6 h-6 text-slate-400 mx-auto mb-2.5" />
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  No submissions match your current filter.
                </p>
              </div>
            ) : (
              filtered.map((p) => {
                const isSelected = activeProposal?.id === p.id;
                const statusLabel =
                  p.status === 'committed'
                    ? 'Published'
                    : p.status === 'rejected'
                      ? 'Rejected'
                      : p.approvalCount >= p.requiredApprovals
                        ? 'Awaiting Instructor'
                        : 'Pending Peer Review';
                const statusColor =
                  p.status === 'committed'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : p.status === 'rejected'
                      ? 'text-rose-600 dark:text-rose-400'
                      : p.approvalCount >= p.requiredApprovals
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-amber-600 dark:text-amber-400';

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectProposal(p.id)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50/70 dark:bg-emerald-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-[#1c1c1f]/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                      <span className={`font-medium ${statusColor}`}>{statusLabel}</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 inline-flex items-center gap-2">
                        {(p.attachmentCount ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400">
                            <Paperclip className="w-3 h-3" />
                            {p.attachmentCount}
                          </span>
                        )}
                        {p.approvalCount}/{p.requiredApprovals} approvals
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white leading-snug mb-1.5 flex items-center gap-2 flex-wrap">
                      <span>{p.title}</span>
                      {p.isFinalSubmission && (
                        <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                          FINAL
                        </span>
                      )}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{getCategoryLabel(p.category)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[160px]">{p.elementTitle}</span>
                      <span aria-hidden="true">·</span>
                      <span>{p.proposerName}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right Deliverable & Peer Voting Inspector */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
            {!activeProposal ? (
              <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                Select a submission from the queue to inspect documents and cast your vote.
              </div>
            ) : (
              <div className="space-y-6">
                <div className="pb-5 border-b border-slate-100 dark:border-[#202023]/80">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 mb-2">
                    <span className="capitalize">{activeProposal.changeType}</span>
                    <span aria-hidden="true">·</span>
                    <span>{getCategoryLabel(activeProposal.category)}</span>
                    <span aria-hidden="true">·</span>
                    <span>Weight {activeProposal.complexityWeight}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        activeProposal.status === 'committed'
                          ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                          : activeProposal.status === 'rejected'
                            ? 'text-rose-600 dark:text-rose-400 font-medium'
                            : activeProposal.approvalCount >= activeProposal.requiredApprovals
                              ? 'text-sky-600 dark:text-sky-400 font-medium'
                              : 'text-amber-600 dark:text-amber-400 font-medium'
                      }
                    >
                      {activeProposal.status === 'committed'
                        ? 'Published to Master'
                        : activeProposal.status === 'rejected'
                          ? 'Rejected'
                          : activeProposal.approvalCount >= activeProposal.requiredApprovals
                            ? 'Peer Reviewed · Awaiting Instructor Approval'
                            : 'Pending Peer Review & Instructor Approval'}
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                    {activeProposal.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    Submitted by {activeProposal.proposerName} for {activeProposal.elementTitle}
                  </p>
                  {activeProposal.rationale && (
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-4 leading-relaxed">
                      {activeProposal.rationale}
                    </p>
                  )}
                </div>

                {/* Quorum Meter */}
                <div>
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums mb-2">
                    <span className="text-slate-600 dark:text-slate-300">
                      Approval Quorum: {activeProposal.approvalCount} / {activeProposal.requiredApprovals} required
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {activeProposal.rejectionCount} rejection{activeProposal.rejectionCount === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-[#1c1c1f] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        activeProposal.status === 'committed'
                          ? 'bg-emerald-500'
                          : activeProposal.status === 'rejected'
                            ? 'bg-rose-500'
                            : 'bg-emerald-500'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.round((activeProposal.approvalCount / activeProposal.requiredApprovals) * 100))}%`,
                      }}
                    />
                  </div>
                </div>

                {renderAttachments()}
                {renderDeliverableViewer()}

                {activeProposal.status === 'pending' && isAuthor && (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-sky-500/25 bg-sky-500/8 text-xs text-sky-700 dark:text-sky-300">
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>
                      Anti-gaming rule active: as the author of this proposal, you cannot vote on your own submission. Submissions wait for peer reviews and your instructor&apos;s approval before publishing.
                    </p>
                  </div>
                )}

                {activeProposal.status === 'pending' && !isAuthor && !userHasVoted && (
                  <div className="pt-4 border-t border-slate-100 dark:border-[#202023]/80 space-y-3">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Peer Review Comment (optional)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={600}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Add review feedback, citations, or requested revisions."
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 resize-none"
                    />
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={voting}
                        onClick={() => handleCastVote('approve')}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {voting ? 'Recording...' : 'Approve Proposal'}
                      </button>
                      <button
                        type="button"
                        disabled={voting}
                        onClick={() => handleCastVote('reject')}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        Request Changes
                      </button>
                    </div>
                  </div>
                )}

                {userHasVoted && !isAuthor && activeProposal.status === 'pending' && (
                  <p className="text-xs text-sky-600 dark:text-sky-400 pt-2 border-t border-slate-100 dark:border-[#202023]/80">
                    Your immutable vote has been logged. Deliverables wait for peer reviews and your instructor&apos;s approval before publishing.
                  </p>
                )}

                {voteFeedback && (
                  <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {voteFeedback}
                  </p>
                )}

                {/* Vote History */}
                <div className="pt-4 border-t border-slate-100 dark:border-[#202023]/80">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                    Recorded Peer Reviews ({votes.length})
                  </h3>
                  {loadingVotes ? (
                    <p className="text-xs text-slate-500">Loading votes...</p>
                  ) : votes.length === 0 ? (
                    <p className="text-xs text-slate-500">No votes cast yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-[#202023]/60">
                      {votes.map((v) => (
                        <div key={v.voterUid} className="py-2.5 flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                              {v.voterName}
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                              {v.comment}
                            </p>
                          </div>
                          <span
                            className={`text-xs font-mono shrink-0 ${
                              v.decision === 'approve'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {v.decision === 'approve' ? 'Approved' : 'Changes Requested'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Safe Inline Attachment Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#2a2a2d] flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                {previewDoc.fileName}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleDownloadAttachment(previewDoc.proposalId || (activeProposal?.id ?? ''), previewDoc)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  aria-label="Close preview"
                  className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-auto flex-1 flex items-center justify-center bg-slate-100 dark:bg-[#0a0a0b]">
              {previewDoc.mimeType.startsWith('image/') ? (
                <img
                  src={previewDoc.dataUrl}
                  alt={previewDoc.fileName}
                  className="max-h-[70vh] w-auto rounded-lg object-contain"
                />
              ) : (
                <iframe
                  src={previewDoc.dataUrl}
                  title={previewDoc.fileName}
                  className="w-full h-[70vh] rounded-lg bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
