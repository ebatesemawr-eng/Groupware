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
  ClassTask,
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
  tasks?: ClassTask[];
  currentUid: string;
  isInstructor: boolean;
  proposals: Proposal[];
  elements: ProjectElement[];
  selectedProposalId: string | null;
  onSelectProposal: (id: string | null) => void;
  onVote: (proposal: Proposal, decision: VoteDecision, comment: string) => Promise<void>;
  onOpenNewProposal: (
    element?: ProjectElement,
    mode?: 'create' | 'modify' | 'delete',
    defaultTaskId?: string,
  ) => void;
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
  tasks = [],
  currentUid,
  isInstructor,
  proposals,
  elements,
  selectedProposalId,
  onSelectProposal,
  onVote,
  onOpenNewProposal,
  onGradeStudent,
}: ProposalsViewProps) {
  const [section, setSection] = useState<'proposals' | 'elements'>('proposals');
  const [statusFilter, setStatusFilter] = useState<'all' | ProposalStatus>('all');
  const [taskFilter, setTaskFilter] = useState<string>('all');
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

  // Instructor AI compliance & grading state (Master Deliverables ONLY)
  const [requirementsInput, setRequirementsInput] = useState(workspaceDescription);
  const [aiResultsById, setAiResultsById] = useState<Record<string, AiEvaluationResult>>({});
  const [aiErrorById, setAiErrorById] = useState<Record<string, string>>({});
  const [evaluatingElementId, setEvaluatingElementId] = useState<string | null>(null);
  const [runningAllAi, setRunningAllAi] = useState(false);
  const [markInput, setMarkInput] = useState('');
  const [feedbackInput, setFeedbackInput] = useState('');
  const [savingMark, setSavingMark] = useState(false);
  const [gradeStatusMsg, setGradeStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setRequirementsInput(workspaceDescription);
    setAiResultsById({});
    setAiErrorById({});
    setTaskFilter('all');
  }, [workspaceId, workspaceDescription]);

  const taskFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tasks) {
      map.set(t.id, t.title);
    }
    for (const p of proposals) {
      if (p.taskId && p.taskTitle && !map.has(p.taskId)) {
        map.set(p.taskId, p.taskTitle);
      }
    }
    for (const el of elements) {
      if (el.taskId && el.taskTitle && !map.has(el.taskId)) {
        map.set(el.taskId, el.taskTitle);
      }
    }
    return Array.from(map.entries()).map(([id, title]) => ({ id, title }));
  }, [tasks, proposals, elements]);

  const filtered = proposals.filter((p) => {
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    if (taskFilter !== 'all' && p.taskId !== taskFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.elementTitle.toLowerCase().includes(q) ||
        p.proposerName.toLowerCase().includes(q) ||
        (p.taskTitle || '').toLowerCase().includes(q) ||
        getCategoryLabel(p.category).toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredElements = elements.filter((el) => {
    if (taskFilter !== 'all' && el.taskId !== taskFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      el.title.toLowerCase().includes(q) ||
      el.lastModifiedByName.toLowerCase().includes(q) ||
      (el.taskTitle || '').toLowerCase().includes(q) ||
      getCategoryLabel(el.category).toLowerCase().includes(q)
    );
  });

  const activeProposal =
    filtered.find((p) => p.id === selectedProposalId) ||
    proposals.find((p) => p.id === selectedProposalId) ||
    filtered[0] ||
    null;

  const activeElement =
    filteredElements.find((el) => el.id === selectedProposalId) ||
    elements.find((el) => el.id === selectedProposalId) ||
    filteredElements[0] ||
    null;

  const memberByUid = useMemo(() => {
    const map = new Map<string, AssessedMemberResult>();
    for (const m of gradedMembers) {
      map.set(m.uid, m);
    }
    return map;
  }, [gradedMembers]);

  const activeAuthorMember = isInstructor
    ? activeElement
      ? memberByUid.get(activeElement.lastModifiedBy) || null
      : null
    : activeProposal
      ? memberByUid.get(activeProposal.proposerId) || null
      : null;

  useEffect(() => {
    setContentViewMode('document');
    setGradeStatusMsg(null);
    if (!isInstructor) return;
    if (!activeElement) {
      setMarkInput('');
      setFeedbackInput('');
      return;
    }
    const author = memberByUid.get(activeElement.lastModifiedBy);
    setMarkInput(author?.instructorFinalMark !== undefined ? String(author.instructorFinalMark) : '');
    setFeedbackInput(author?.instructorFeedback || '');
  }, [isInstructor, activeElement?.id, activeElement?.lastModifiedBy, memberByUid]);

  useEffect(() => {
    if (isInstructor || !activeProposal) {
      setVotes([]);
      setAttachments([]);
      return;
    }
    let cancelled = false;
    setLoadingVotes(true);
    setVoteFeedback(null);
    Promise.all([
      fetchProposalVotes(workspaceId, activeProposal.id).catch(() => []),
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
          : 'Rejection recorded permanently in the audit log.',
      );
    } catch (err) {
      setVoteFeedback(err instanceof Error ? err.message : 'Unable to cast vote.');
    } finally {
      setVoting(false);
    }
  };

  const evaluateMasterDeliverable = async (el: ProjectElement) => {
    setEvaluatingElementId(el.id);
    setAiErrorById((prev) => {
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
          rationale: `${el.taskTitle ? `Task: ${el.taskTitle}. ` : ''}Student-approved Master Deliverable v${el.version} authored by ${el.lastModifiedByName}.`,
          requirements: requirementsInput.trim() || undefined,
          evaluationTarget: 'master_deliverable',
        }),
      });
      const body = (await res.json().catch(() => ({}))) as AiEvaluationResult & { error?: string };
      if (!res.ok) {
        throw new Error(body.error || 'AI compliance check failed.');
      }
      setAiResultsById((prev) => ({ ...prev, [el.id]: body }));
    } catch (err) {
      setAiErrorById((prev) => ({
        ...prev,
        [el.id]: err instanceof Error ? err.message : 'Unable to run AI compliance check.',
      }));
    } finally {
      setEvaluatingElementId((curr) => (curr === el.id ? null : curr));
    }
  };

  const handleRunAiCheck = async (el: ProjectElement) => {
    if (!isInstructor) return;
    await evaluateMasterDeliverable(el);
  };

  const handleRunAllAiChecks = async () => {
    if (!isInstructor || elements.length === 0) return;
    setRunningAllAi(true);
    try {
      for (const el of elements) {
        await evaluateMasterDeliverable(el);
      }
    } finally {
      setRunningAllAi(false);
    }
  };

  const handleApplyAiToMark = (result: AiEvaluationResult) => {
    const scaled = Math.max(0, Math.min(maxMarks, Math.round((result.score / 100) * maxMarks * 10) / 10));
    setMarkInput(String(scaled));
    if (!feedbackInput.trim()) {
      setFeedbackInput(result.critique.slice(0, 600));
    }
    setGradeStatusMsg(`Applied AI-assisted score (${scaled} / ${maxMarks}). Click Save Student Mark to publish.`);
  };

  const handleSaveStudentMark = async () => {
    if (!activeElement || !onGradeStudent || !isInstructor) return;
    const parsed = Number(markInput);
    if (Number.isNaN(parsed) || parsed < 0 || parsed > maxMarks) {
      setGradeStatusMsg(`Enter a valid mark between 0 and ${maxMarks}.`);
      return;
    }
    setSavingMark(true);
    setGradeStatusMsg(null);
    try {
      await onGradeStudent(
        activeElement.lastModifiedBy,
        activeElement.lastModifiedByName,
        parsed,
        feedbackInput.trim() || undefined,
      );
      setGradeStatusMsg(`Official mark (${parsed.toFixed(1)} / ${maxMarks}) saved for ${activeElement.lastModifiedByName}.`);
    } catch (err) {
      setGradeStatusMsg(err instanceof Error ? err.message : 'Unable to save student mark.');
    } finally {
      setSavingMark(false);
    }
  };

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
          <Paperclip className="w-3.5 h-3.5 text-emerald-500" />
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
                  <FileText className="w-4 h-4 text-emerald-500 shrink-0" />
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
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-300 hover:border-emerald-500/50 cursor-pointer disabled:opacity-50"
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
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 cursor-pointer disabled:opacity-50"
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
  // VIEW 1: INSTRUCTOR MASTER DELIVERABLES REVIEW & AI COMPLIANCE DESK
  // ============================================================================
  if (isInstructor) {
    const activeAi = activeElement ? aiResultsById[activeElement.id] : undefined;
    const activeAiErr = activeElement ? aiErrorById[activeElement.id] : undefined;
    const isActiveEvaluating = activeElement ? evaluatingElementId === activeElement.id : false;

    return (
      <div className="space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-sky-600 dark:text-sky-400 mb-1">
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Instructor Review Desk</span>
            </div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Master Deliverables &amp; AI Compliance
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Individual student submissions are reviewed and voted on strictly by teammates. Only student-approved Master Deliverables appear here for AI compliance review and grading.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono shrink-0">
            <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416]">
              <span className="text-slate-500 dark:text-slate-400">Master Deliverables: </span>
              <span className="font-semibold text-sky-600 dark:text-sky-400">{elements.length}</span>
            </div>
            <div className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416]">
              <span className="text-slate-500 dark:text-slate-400">Students Graded: </span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {gradedStudentCount}/{gradedMembers.length}
              </span>
            </div>
          </div>
        </div>

        {/* Instructor Requirements Bar + Search */}
        <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
                <Sparkles className="w-4 h-4 text-sky-500" />
                Task / Master Deliverable Requirements (Gemini AI)
              </h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                Define the criteria Gemini AI checks when reviewing student-approved Master Deliverables.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {taskFilterOptions.length > 0 && (
                <select
                  value={taskFilter}
                  onChange={(e) => setTaskFilter(e.target.value)}
                  aria-label="Filter by task"
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 max-w-[180px]"
                >
                  <option value="all">All Tasks</option>
                  {taskFilterOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              )}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter deliverables..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 w-44"
                />
              </div>
              {elements.length > 0 && (
                <button
                  type="button"
                  disabled={runningAllAi || evaluatingElementId !== null}
                  onClick={() => void handleRunAllAiChecks()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {runningAllAi ? 'Analyzing All...' : 'Analyze All Master Deliverables'}
                </button>
              )}
            </div>
          </div>

          <textarea
            rows={2}
            maxLength={1500}
            value={requirementsInput}
            onChange={(e) => setRequirementsInput(e.target.value)}
            placeholder="Specify required sections, evidence, citations, formatting, or learning outcomes for Master Deliverables..."
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
          />
        </div>

        {elements.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-12 text-center">
            <FolderCheck className="w-7 h-7 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900 dark:text-white mb-1">
              No student-approved Master Deliverables yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Once student teammates approve a proposal by reaching peer quorum, it automatically publishes here for your review, AI compliance check, and grading.
            </p>
          </div>
        ) : (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            {/* Left Master Deliverables List */}
            <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] divide-y divide-slate-100 dark:divide-[#202023]/80">
              {filteredElements.length === 0 ? (
                <div className="p-10 text-center">
                  <Inbox className="w-6 h-6 text-slate-400 mx-auto mb-2.5" />
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    No Master Deliverables match your filter.
                  </p>
                </div>
              ) : (
                filteredElements.map((el) => {
                  const isSelected = activeElement?.id === el.id;
                  const elAi = aiResultsById[el.id];
                  const authorStats = memberByUid.get(el.lastModifiedBy);
                  const hasOfficialMark = authorStats?.instructorFinalMark !== undefined;

                  return (
                    <button
                      key={el.id}
                      type="button"
                      onClick={() => onSelectProposal(el.id)}
                      className={`w-full text-left p-4 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-sky-50/70 dark:bg-sky-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-[#1c1c1f]/35'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                        <span className="font-mono text-sky-600 dark:text-sky-400 font-semibold">
                          v{el.version} · Approved by Team
                        </span>
                        <span
                          className={`font-mono tabular-nums ${
                            hasOfficialMark
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {hasOfficialMark
                            ? `Graded: ${authorStats?.instructorFinalMark?.toFixed(1)}/${maxMarks}`
                            : 'Not Graded'}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-slate-900 dark:text-white leading-snug mb-1.5 flex items-center justify-between gap-2">
                        <span className="truncate">{el.title}</span>
                        {elAi && (
                          <span
                            className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                              elAi.meetsRequirements
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            AI {elAi.score}/100
                          </span>
                        )}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {el.lastModifiedByName}
                        </span>
                        {el.taskTitle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-sky-600 dark:text-sky-400 font-medium truncate max-w-[160px]">
                              {el.taskTitle}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{getCategoryLabel(el.category)}</span>
                        <span aria-hidden="true">·</span>
                        <span>Weight {el.complexityWeight}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Right Master Deliverable Inspector: AI Compliance + Official Mark */}
            <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
              {!activeElement ? (
                <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                  Select a Master Deliverable to run AI compliance check and assign a mark.
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="pb-5 border-b border-slate-100 dark:border-[#202023]/80">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                        <span>{getCategoryLabel(activeElement.category)}</span>
                        <span aria-hidden="true">·</span>
                        <span>Version v{activeElement.version}</span>
                        <span aria-hidden="true">·</span>
                        <span>Weight {activeElement.complexityWeight}</span>
                        {activeElement.taskTitle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-sky-600 dark:text-sky-400 font-sans font-semibold">
                              Task: {activeElement.taskTitle}
                            </span>
                          </>
                        )}
                      </div>
                      <span className="text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                        Peer-Approved Master Deliverable
                      </span>
                    </div>

                    <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                      {activeElement.title}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                      Last contributed by{' '}
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {activeElement.lastModifiedByName}
                      </span>
                    </p>
                  </div>

                  {/* Master Deliverable Content */}
                  <div>
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                      Published Master Deliverable Content
                    </p>
                    <div className="p-4 rounded-lg border border-slate-200 dark:border-[#202023] bg-slate-50/80 dark:bg-[#0a0a0b] text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
                      {activeElement.content}
                    </div>
                  </div>

                  {/* AI Compliance Check Panel */}
                  <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-300">
                        <Sparkles className="w-4 h-4 text-sky-500" />
                        AI Requirement Compliance Check
                      </span>
                      <button
                        type="button"
                        disabled={isActiveEvaluating || runningAllAi}
                        onClick={() => void handleRunAiCheck(activeElement)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {isActiveEvaluating
                          ? 'Checking Requirements...'
                          : activeAi
                            ? 'Re-check with AI'
                            : 'Run AI Compliance Check'}
                      </button>
                    </div>

                    {activeAiErr && (
                      <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
                        {activeAiErr}
                      </div>
                    )}

                    {activeAi && (
                      <div
                        className={`p-4 rounded-xl border text-xs space-y-3 ${
                          activeAi.meetsRequirements
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-950 dark:text-emerald-100'
                            : 'border-amber-500/35 bg-amber-500/10 text-amber-950 dark:text-amber-100'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono font-semibold">
                          <span>AI Compliance Score: {activeAi.score} / 100</span>
                          <span className="inline-flex items-center gap-1">
                            {activeAi.meetsRequirements ? (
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
                        <p className="leading-relaxed">{activeAi.critique}</p>
                        {activeAi.suggestions.length > 0 && (
                          <ul className="list-disc list-inside space-y-1 opacity-90">
                            {activeAi.suggestions.map((s, idx) => (
                              <li key={idx}>{s}</li>
                            ))}
                          </ul>
                        )}

                        {onGradeStudent && (
                          <div className="pt-3 border-t border-current/15">
                            <button
                              type="button"
                              onClick={() => handleApplyAiToMark(activeAi)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
                            >
                              <Award className="w-3.5 h-3.5" />
                              Use AI Score ({Math.round((activeAi.score / 100) * maxMarks * 10) / 10} / {maxMarks}) in Mark
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Instructor Official Mark Contribution */}
                  {onGradeStudent && (
                    <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                            <Award className="w-4 h-4 text-sky-500" />
                            Contribute Official Mark for {activeElement.lastModifiedByName}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Only you (the teacher) can assign official final marks after reviewing Master Deliverables.
                          </p>
                        </div>
                        <div className="text-right font-mono text-xs">
                          {activeAuthorMember?.instructorFinalMark !== undefined ? (
                            <span className="text-sky-600 dark:text-sky-400 font-semibold">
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
                                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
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
                                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="text-xs text-sky-700 dark:text-sky-300 min-h-[1rem]">
                              {gradeStatusMsg}
                            </div>
                            <button
                              type="button"
                              disabled={savingMark || markInput.trim() === ''}
                              onClick={() => void handleSaveStudentMark()}
                              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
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
            Submit deliverables with supporting documents (up to 5 MB) and simply approve or reject teammates&apos; proposals. Once peer quorum is reached, approved work publishes to Master Deliverables for instructor review.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenNewProposal(undefined, 'create', taskFilter !== 'all' ? taskFilter : undefined)}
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

        <div className="flex flex-wrap items-center gap-2">
          {taskFilterOptions.length > 0 && (
            <select
              value={taskFilter}
              onChange={(e) => setTaskFilter(e.target.value)}
              aria-label="Filter by class task"
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 max-w-[190px]"
            >
              <option value="all">All Class Tasks</option>
              {taskFilterOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          )}

          {section === 'proposals' && (
            <>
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
            </>
          )}
        </div>
      </div>

      {section === 'elements' ? (
        filteredElements.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-12 text-center">
            <FolderCheck className="w-7 h-7 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900 dark:text-white mb-1">
              {elements.length === 0 ? 'No master deliverables yet' : 'No master deliverables match this task filter'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
              Submit your first deliverable proposal to add peer-reviewed work to this workspace.
            </p>
            <button
              type="button"
              onClick={() => onOpenNewProposal(undefined, 'create', taskFilter !== 'all' ? taskFilter : undefined)}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer"
            >
              Submit First Deliverable
            </button>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {filteredElements.map((el) => (
              <div
                key={el.id}
                className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 mb-2">
                    <span>{getCategoryLabel(el.category)}</span>
                    <span aria-hidden="true">·</span>
                    <span>v{el.version}</span>
                    <span aria-hidden="true">·</span>
                    <span>Weight {el.complexityWeight}</span>
                    {el.taskTitle && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans font-semibold text-emerald-600 dark:text-emerald-400 truncate max-w-[200px]">
                          {el.taskTitle}
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-2">
                    {el.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words bg-slate-50 dark:bg-[#0a0a0b] p-3.5 rounded-lg border border-slate-100 dark:border-[#202023]/80">
                    {el.content}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-3 mt-4 pt-3 border-t border-slate-100 dark:border-[#202023]/80 text-xs">
                  <span className="text-slate-500 dark:text-slate-400 truncate">
                    Last updated by {el.lastModifiedByName}
                  </span>
                  <div className="flex items-center gap-3 shrink-0">
                    {!el.content.includes('[Archived via peer-approved deletion proposal]') && (
                      <button
                        type="button"
                        onClick={() => onOpenNewProposal(el, 'delete')}
                        className="font-medium text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer whitespace-nowrap"
                      >
                        Archive
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenNewProposal(el, 'modify')}
                      className="font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Propose Update
                    </button>
                  </div>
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
                    ? 'Published to Master'
                    : p.status === 'rejected'
                      ? 'Rejected'
                      : 'Pending Peer Review';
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
                        ? 'bg-emerald-50/70 dark:bg-emerald-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-[#1c1c1f]/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                      <span className={`font-medium ${statusColor}`}>{statusLabel}</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 inline-flex items-center gap-2">
                        {(p.attachmentCount ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <Paperclip className="w-3 h-3" />
                            {p.attachmentCount}
                          </span>
                        )}
                        {p.approvalCount}/{p.requiredApprovals} approvals
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white leading-snug mb-1.5">
                      {p.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      {p.taskTitle && (
                        <>
                          <span className="font-medium text-emerald-600 dark:text-emerald-400 truncate max-w-[170px]">
                            {p.taskTitle}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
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
                    {activeProposal.taskTitle && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-sans font-semibold text-emerald-600 dark:text-emerald-400">
                          Task: {activeProposal.taskTitle}
                        </span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        activeProposal.status === 'committed'
                          ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                          : activeProposal.status === 'rejected'
                            ? 'text-rose-600 dark:text-rose-400 font-medium'
                            : 'text-amber-600 dark:text-amber-400 font-medium'
                      }
                    >
                      {activeProposal.status === 'committed'
                        ? 'Published to Master'
                        : activeProposal.status === 'rejected'
                          ? 'Rejected'
                          : 'Pending Peer Review Quorum'}
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                    {activeProposal.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    Submitted by {activeProposal.proposerName} for {activeProposal.elementTitle}
                    {activeProposal.taskTitle ? ` (${activeProposal.taskTitle})` : ''}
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
                  <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-emerald-500/25 bg-emerald-500/8 text-xs text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>
                      Anti-gaming rule active: as the author, you cannot vote on your own proposal. Once peer quorum is reached, it publishes automatically to Master Deliverables for instructor review.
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
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        {voting ? 'Recording...' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        disabled={voting}
                        onClick={() => handleCastVote('reject')}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        {voting ? 'Recording...' : 'Reject'}
                      </button>
                    </div>
                  </div>
                )}

                {userHasVoted && !isAuthor && activeProposal.status === 'pending' && (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 pt-2 border-t border-slate-100 dark:border-[#202023]/80">
                    Your immutable vote has been logged. Once peer quorum is reached, approved work publishes automatically to Master Deliverables for instructor review.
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
                            {v.decision === 'approve' ? 'Approved' : 'Rejected'}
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
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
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
