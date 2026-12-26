import { Check, FileCode2, GitPullRequest, Plus, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fetchProposalVotes } from '../lib/groupwareService.ts';
import type { ProjectElement, Proposal, ProposalStatus, ProposalVote, VoteDecision } from '../lib/types.ts';

interface ProposalsViewProps {
  workspaceId: string;
  currentUid: string;
  proposals: Proposal[];
  elements: ProjectElement[];
  selectedProposalId: string | null;
  onSelectProposal: (id: string | null) => void;
  onVote: (proposal: Proposal, decision: VoteDecision, comment: string) => Promise<void>;
  onOpenNewProposal: (element?: ProjectElement) => void;
}

export function ProposalsView({
  workspaceId,
  currentUid,
  proposals,
  elements,
  selectedProposalId,
  onSelectProposal,
  onVote,
  onOpenNewProposal,
}: ProposalsViewProps) {
  const [section, setSection] = useState<'proposals' | 'elements'>('proposals');
  const [statusFilter, setStatusFilter] = useState<'all' | ProposalStatus>('all');
  const [search, setSearch] = useState('');
  const [votes, setVotes] = useState<ProposalVote[]>([]);
  const [loadingVotes, setLoadingVotes] = useState(false);
  const [comment, setComment] = useState('');
  const [voting, setVoting] = useState(false);
  const [voteFeedback, setVoteFeedback] = useState<string | null>(null);

  const filtered = proposals.filter((p) => {
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.elementTitle.toLowerCase().includes(q) ||
        p.proposerName.toLowerCase().includes(q)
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
      return;
    }
    let cancelled = false;
    setLoadingVotes(true);
    setVoteFeedback(null);
    fetchProposalVotes(workspaceId, activeProposal.id)
      .then((list) => {
        if (!cancelled) setVotes(list as ProposalVote[]);
      })
      .catch(() => {
        if (!cancelled) setVotes([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingVotes(false);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, activeProposal?.id, activeProposal?.approvalCount, activeProposal?.rejectionCount]);

  const userHasVoted = activeProposal ? votes.some((v) => v.voterUid === currentUid) : false;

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
            Propose-Approve-Commit
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            No member can overwrite master deliverables directly. Majority peer approval commits changes automatically.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenNewProposal()}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Proposal
        </button>
      </div>

      {/* Mode Switch + Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-[#1E293B]">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0E1522] self-start">
          <button
            type="button"
            onClick={() => setSection('proposals')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              section === 'proposals'
                ? 'bg-white dark:bg-[#1A2538] text-slate-900 dark:text-white shadow-sm'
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
                ? 'bg-white dark:bg-[#1A2538] text-slate-900 dark:text-white shadow-sm'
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
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 w-48"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0E1522]">
              {(['all', 'pending', 'committed', 'rejected'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 text-xs font-medium capitalize rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-white dark:bg-[#1A2538] text-slate-900 dark:text-white shadow-sm'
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
          <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-12 text-center">
            <FileCode2 className="w-7 h-7 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900 dark:text-white mb-1">
              No master deliverables yet
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
              Create your first proposal to add a peer-reviewed deliverable to this workspace.
            </p>
            <button
              type="button"
              onClick={() => onOpenNewProposal()}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
            >
              Propose First Deliverable
            </button>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {elements.map((el) => (
              <div
                key={el.id}
                className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 mb-2">
                    <span className="capitalize">{el.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>v{el.version}</span>
                    <span aria-hidden="true">·</span>
                    <span>Weight {el.complexityWeight}</span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-2">
                    {el.title}
                  </h3>
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap break-words bg-slate-50 dark:bg-[#070B12] p-3 rounded-lg border border-slate-100 dark:border-slate-800/80">
                    {el.content}
                  </p>
                </div>
                <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    Last committed by {el.lastModifiedByName}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenNewProposal(el)}
                    className="font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer whitespace-nowrap"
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
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] divide-y divide-slate-100 dark:divide-slate-800/80">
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
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                      <span className={`font-medium ${statusColor}`}>{statusLabel}</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {p.approvalCount}/{p.requiredApprovals} approvals
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white leading-snug mb-1.5">
                      {p.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="capitalize">{p.changeType}</span>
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
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-6">
            {!activeProposal ? (
              <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                Select a proposal from the queue to inspect changes and cast your vote.
              </div>
            ) : (
              <div className="space-y-6">
                <div className="pb-5 border-b border-slate-100 dark:border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400 mb-2">
                    <span className="capitalize">{activeProposal.changeType}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{activeProposal.category}</span>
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
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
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

                {/* Before / After Diff */}
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                      Current Master Content
                    </p>
                    <div className="p-3.5 rounded-lg border border-rose-500/20 bg-rose-500/5 text-xs font-mono leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words min-h-[110px]">
                      {activeProposal.previousContent || 'New deliverable (no prior version)'}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                      Proposed Content
                    </p>
                    <div className="p-3.5 rounded-lg border border-emerald-500/25 bg-emerald-500/5 text-xs font-mono leading-relaxed text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words min-h-[110px]">
                      {activeProposal.proposedContent}
                    </div>
                  </div>
                </div>

                {/* Voting Panel */}
                {activeProposal.status === 'pending' && !userHasVoted && (
                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Peer Review Comment (optional)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={600}
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Add technical feedback, verification notes, or requested revisions."
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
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

                {userHasVoted && activeProposal.status === 'pending' && (
                  <p className="text-xs text-sky-600 dark:text-sky-400 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    Your immutable vote has been logged. Waiting for remaining team members to reach quorum.
                  </p>
                )}

                {voteFeedback && (
                  <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {voteFeedback}
                  </p>
                )}

                {/* Vote History */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-3">
                    Recorded Peer Reviews ({votes.length})
                  </h3>
                  {loadingVotes ? (
                    <p className="text-xs text-slate-500">Loading votes...</p>
                  ) : votes.length === 0 ? (
                    <p className="text-xs text-slate-500">No votes cast yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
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
    </div>
  );
}
