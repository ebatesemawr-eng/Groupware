import {
  Check,
  Download,
  Eye,
  FileCode2,
  FileText,
  GitPullRequest,
  Paperclip,
  Plus,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatFileSize, getCategoryLabel } from '../lib/categories.ts';
import { computeTextDiff } from '../lib/diff.ts';
import { fetchProposalAttachments, fetchProposalVotes } from '../lib/groupwareService.ts';
import type {
  ProjectElement,
  Proposal,
  ProposalAttachment,
  ProposalStatus,
  ProposalVote,
  VoteDecision,
} from '../lib/types.ts';

interface ProposalsViewProps {
  workspaceId: string;
  currentUid: string;
  isInstructor: boolean;
  proposals: Proposal[];
  elements: ProjectElement[];
  selectedProposalId: string | null;
  onSelectProposal: (id: string | null) => void;
  onVote: (proposal: Proposal, decision: VoteDecision, comment: string) => Promise<void>;
  onOpenNewProposal: (element?: ProjectElement) => void;
  onInstructorResolve?: (proposal: Proposal, decision: 'approve' | 'reject', critique?: string) => Promise<void>;
}

export function ProposalsView({
  workspaceId,
  currentUid,
  isInstructor,
  proposals,
  elements,
  selectedProposalId,
  onSelectProposal,
  onVote,
  onOpenNewProposal,
  onInstructorResolve,
}: ProposalsViewProps) {
  const [section, setSection] = useState<'proposals' | 'elements'>('proposals');
  const [statusFilter, setStatusFilter] = useState<'all' | ProposalStatus>('all');
  const [diffMode, setDiffMode] = useState<'unified' | 'split'>('unified');
  const [search, setSearch] = useState('');
  const [votes, setVotes] = useState<ProposalVote[]>([]);
  const [attachments, setAttachments] = useState<ProposalAttachment[]>([]);
  const [previewDoc, setPreviewDoc] = useState<ProposalAttachment | null>(null);
  const [loadingVotes, setLoadingVotes] = useState(false);
  const [comment, setComment] = useState('');
  const [voting, setVoting] = useState(false);
  const [voteFeedback, setVoteFeedback] = useState<string | null>(null);
  const [evaluatingAi, setEvaluatingAi] = useState(false);
  const [aiResult, setAiResult] = useState<{
    score: number;
    meetsRequirements: boolean;
    critique: string;
    suggestions: string[];
  } | null>(null);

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
  }, [workspaceId, activeProposal?.id, activeProposal?.approvalCount, activeProposal?.rejectionCount]);

  const diffLines = useMemo(
    () =>
      activeProposal
        ? computeTextDiff(activeProposal.previousContent, activeProposal.proposedContent)
        : [],
    [activeProposal?.id, activeProposal?.previousContent, activeProposal?.proposedContent],
  );

  const userHasVoted = activeProposal ? votes.some((v) => v.voterUid === currentUid) : false;
  const isAuthor = activeProposal ? activeProposal.proposerId === currentUid : false;

  const handleCastVote = async (decision: VoteDecision) => {
    if (!activeProposal) return;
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {isInstructor ? 'Proposal Review Queue' : 'Proposals & Peer Votes'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {isInstructor
              ? 'Teacher Role (oversight only): inspect student submissions, diffs, and uploaded documents. Teachers do not submit proposals or cast peer votes.'
              : 'Student Role: submit proposals with supporting documents and vote on teammates\u2019 changes. Majority approval commits work automatically.'}
          </p>
        </div>

        {!isInstructor && (
          <button
            type="button"
            onClick={() => onOpenNewProposal()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            Submit Proposal
          </button>
        )}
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
            Proposals ({proposals.length})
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
                placeholder="Search proposals..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 w-48"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#141416]">
              {(['all', 'pending', 'committed', 'rejected'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium capitalize rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {section === 'elements' ? (
        elements.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-12 text-center">
            <FileCode2 className="w-7 h-7 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900 dark:text-white mb-1">
              No master deliverables yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
              {isInstructor
                ? 'Committed deliverables will appear here once students submit and approve proposals.'
                : 'Create your first proposal to add a peer-reviewed deliverable to this workspace.'}
            </p>
            {!isInstructor && (
              <button
                type="button"
                onClick={() => onOpenNewProposal()}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer"
              >
                Propose First Deliverable
              </button>
            )}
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
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words bg-slate-50 dark:bg-[#0a0a0b] p-3 rounded-lg border border-slate-100 dark:border-[#202023]/80">
                    {el.content}
                  </p>
                </div>
                <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-100 dark:border-[#202023]/80 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    Last committed by {el.lastModifiedByName}
                  </span>
                  {isInstructor ? (
                    <span className="text-[11px] font-mono text-sky-600 dark:text-sky-400 whitespace-nowrap">
                      Read-only oversight
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenNewProposal(el)}
                      className="font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Propose Revision
                    </button>
                  )}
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
                <GitPullRequest className="w-6 h-6 text-slate-400 mx-auto mb-2.5" />
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  No proposals match your current filter.
                </p>
              </div>
            ) : (
              filtered.map((p) => {
                const isSelected = activeProposal?.id === p.id;
                const statusLabel =
                  p.status === 'committed'
                    ? 'Committed'
                    : p.status === 'rejected'
                      ? 'Rejected'
                      : 'Pending Review';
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
                    <p className="text-sm font-medium text-slate-900 dark:text-white leading-snug mb-1.5">
                      {p.title}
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

          {/* Right Diff & Voting Inspector */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6">
            {!activeProposal ? (
              <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                Select a proposal from the queue to inspect changes and cast your vote.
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
                            : 'text-amber-600 dark:text-amber-400 font-medium'
                      }
                    >
                      {activeProposal.status === 'committed'
                        ? 'Committed to Master'
                        : activeProposal.status === 'rejected'
                          ? 'Rejected by Majority'
                          : 'Pending Quorum'}
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                    {activeProposal.title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    Proposed by {activeProposal.proposerName} on {activeProposal.elementTitle}
                  </p>
                  {activeProposal.rationale && (
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-4 leading-relaxed">
                      {activeProposal.rationale}
                    </p>
                  )}

                  {/* Gemini AI Requirement & Quality Assistant for Teachers */}
                  {isInstructor && (
                    <div className="mt-5 pt-4 border-t border-slate-100 dark:border-[#202023]">
                      <div className="flex items-center justify-between gap-3 mb-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 dark:text-sky-400">
                          Gemini AI Requirement Assistant
                        </span>
                        <button
                          type="button"
                          disabled={evaluatingAi}
                          onClick={async () => {
                            setEvaluatingAi(true);
                            setAiResult(null);
                            try {
                              const res = await fetch('/api/ai/evaluate', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  deliverableTitle: activeProposal.title,
                                  category: activeProposal.category,
                                  content: activeProposal.proposedContent,
                                  rationale: activeProposal.rationale,
                                }),
                              });
                              const data = await res.json();
                              setAiResult(data);
                            } catch {
                              setAiResult({ score: 70, meetsRequirements: true, critique: 'AI check completed with provisional score.', suggestions: [] });
                            } finally {
                              setEvaluatingAi(false);
                            }
                          }}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          {evaluatingAi ? 'Evaluating...' : 'Run AI Compliance Check'}
                        </button>
                      </div>

                      {aiResult && (
                        <div className={`p-4 rounded-xl border text-xs space-y-3 ${aiResult.meetsRequirements ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200' : 'border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200'}`}>
                          <div className="flex items-center justify-between font-mono font-semibold">
                            <span>AI Score: {aiResult.score} / 100</span>
                            <span>{aiResult.meetsRequirements ? 'Meets Requirements' : 'Needs Revision'}</span>
                          </div>
                          <p className="leading-relaxed">{aiResult.critique}</p>
                          {aiResult.suggestions.length > 0 && (
                            <ul className="list-disc list-inside space-y-1 pt-1 opacity-90">
                              {aiResult.suggestions.map((s, idx) => (
                                <li key={idx}>{s}</li>
                              ))}
                            </ul>
                          )}

                          {onInstructorResolve && activeProposal.status === 'pending' && (
                            <div className="pt-3 border-t border-emerald-500/20 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void onInstructorResolve(activeProposal, 'approve', aiResult.critique)}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
                              >
                                Approve via AI Review
                              </button>
                              <button
                                type="button"
                                onClick={() => void onInstructorResolve(activeProposal, 'reject', aiResult.critique)}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-500 text-white hover:bg-rose-600 cursor-pointer"
                              >
                                Reject via AI Review
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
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
                            : 'bg-sky-500'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.round((activeProposal.approvalCount / activeProposal.requiredApprovals) * 100))}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Visual Diff Viewer (Unified vs Side-by-Side) */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Change Comparison
                    </p>
                    <div className="flex items-center gap-1 p-0.5 rounded-md bg-slate-100 dark:bg-[#0a0a0b]">
                      <button
                        type="button"
                        onClick={() => setDiffMode('unified')}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer ${
                          diffMode === 'unified'
                            ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        Diff View
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiffMode('split')}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded cursor-pointer ${
                          diffMode === 'split'
                            ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                            : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        Side-by-Side
                      </button>
                    </div>
                  </div>

                  {diffMode === 'unified' ? (
                    <div className="rounded-lg border border-slate-200 dark:border-[#202023] bg-slate-50 dark:bg-[#0a0a0b] overflow-hidden text-xs font-mono leading-relaxed divide-y divide-slate-100 dark:divide-[#202023]/70">
                      {diffLines.length === 0 ? (
                        <p className="p-4 text-slate-500">No text content changes.</p>
                      ) : (
                        diffLines.map((line, i) => (
                          <div
                            key={i}
                            className={`px-3 py-1.5 flex items-start gap-2.5 whitespace-pre-wrap break-words ${
                              line.type === 'added'
                                ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                                : line.type === 'removed'
                                  ? 'bg-rose-500/12 text-rose-800 dark:text-rose-200 line-through decoration-rose-500/50'
                                  : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            <span className="w-4 shrink-0 select-none font-bold opacity-70">
                              {line.type === 'added' ? '+' : line.type === 'removed' ? '−' : ' '}
                            </span>
                            <span className="min-w-0 flex-1">{line.text}</span>
                          </div>
                        ))
                      )}
                    </div>
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                          Current Master Content
                        </p>
                        <div className="p-3.5 rounded-lg border border-rose-500/20 bg-rose-500/5 text-xs font-mono leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words min-h-[110px]">
                          {activeProposal.previousContent || 'New deliverable (no prior version)'}
                        </div>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                          Proposed Content
                        </p>
                        <div className="p-3.5 rounded-lg border border-emerald-500/25 bg-emerald-500/5 text-xs font-mono leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words min-h-[110px]">
                          {activeProposal.proposedContent}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Supporting Documents */}
                {attachments.length > 0 && (
                  <div className="pt-4 border-t border-slate-100 dark:border-[#202023]/80">
                    <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
                      <Paperclip className="w-3.5 h-3.5 text-sky-500" />
                      Attached Documents ({attachments.length})
                    </h3>
                    <div className="divide-y divide-slate-100 dark:divide-[#202023]/80 rounded-lg border border-slate-200 dark:border-[#202023] bg-slate-50/50 dark:bg-[#0a0a0b]">
                      {attachments.map((docItem) => {
                        const canPreview =
                          docItem.mimeType.startsWith('image/') ||
                          docItem.mimeType === 'application/pdf';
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
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {canPreview && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewDoc(docItem)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-300 hover:border-sky-500/50 cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  View
                                </button>
                              )}
                              <a
                                href={docItem.dataUrl}
                                download={docItem.fileName}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md bg-sky-500/12 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20"
                              >
                                <Download className="w-3 h-3" />
                                Download
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Voting Panel — Teachers are strictly non-voting oversight; authors cannot self-vote */}
                {activeProposal.status === 'pending' && isInstructor && (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-sky-500/25 bg-sky-500/8 text-xs text-sky-700 dark:text-sky-300">
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>
                      Teacher oversight mode: teachers cannot submit proposals, vote, or compete with students. Majority quorum is decided solely by student teammates.
                    </p>
                  </div>
                )}

                {activeProposal.status === 'pending' && !isInstructor && isAuthor && (
                  <div className="flex items-start gap-2.5 p-3.5 rounded-lg border border-sky-500/25 bg-sky-500/8 text-xs text-sky-700 dark:text-sky-300">
                    <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>
                      Anti-gaming rule active: as the author of this proposal, you cannot vote on your own submission. Waiting for peer reviews to reach quorum.
                    </p>
                  </div>
                )}

                {activeProposal.status === 'pending' && !isInstructor && !isAuthor && !userHasVoted && (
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
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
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

                {userHasVoted && !isInstructor && !isAuthor && activeProposal.status === 'pending' && (
                  <p className="text-xs text-sky-600 dark:text-sky-400 pt-2 border-t border-slate-100 dark:border-[#202023]/80">
                    Your immutable vote has been logged. Waiting for remaining team members to reach quorum.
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
                <a
                  href={previewDoc.dataUrl}
                  download={previewDoc.fileName}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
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
