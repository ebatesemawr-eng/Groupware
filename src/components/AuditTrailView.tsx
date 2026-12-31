import { CheckCircle2, Download, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { computeAuditDigestClient, GENESIS_HASH } from '../lib/crypto.ts';
import type { AuditAction, AuditLog } from '../lib/types.ts';

interface AuditTrailViewProps {
  logs: AuditLog[];
  isInstructor: boolean;
}

interface VerificationState {
  valid: boolean;
  checkedCount: number;
  brokenLogId: string | null;
  reason: string | null;
  verifiedAt: string;
}

const ACTION_LABELS: Record<AuditAction, string> = {
  proposal_created: 'Proposal Created',
  vote_approve: 'Vote Approved',
  vote_reject: 'Vote Rejected',
  proposal_committed: 'Master Published',
  proposal_rejected: 'Proposal Rejected',
  element_initialized: 'Initialized',
  rubric_updated: 'Rubric Updated',
  grades_published: 'Grades Published',
  member_joined: 'Member Joined',
};

function formatTimestamp(ts: unknown): string {
  if (!ts) return 'Just now';
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Synced';
}

export function AuditTrailView({ logs, isInstructor }: AuditTrailViewProps) {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | AuditAction>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verification, setVerification] = useState<VerificationState | null>(null);

  const filtered = logs.filter((log) => {
    if (actionFilter !== 'all' && log.action !== actionFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        log.summary.toLowerCase().includes(q) ||
        log.actorName.toLowerCase().includes(q) ||
        log.digest.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleVerifyIntegrity = async () => {
    setVerifying(true);
    try {
      const payload = logs.map((l) => ({
        id: l.id,
        workspaceId: l.workspaceId,
        actorId: l.actorId,
        action: l.action,
        targetId: l.targetId,
        summary: l.summary,
        weightPoints: l.weightPoints,
        prevHash: l.prevHash,
        digest: l.digest,
      }));
      try {
        const res = await fetch('/api/audit/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ logs: payload }),
        });
        if (res.ok) {
          const data = (await res.json()) as VerificationState;
          setVerification(data);
          return;
        }
      } catch {
        // Fall through to client-side WebCrypto verification (e.g., static deployments)
      }

      const digestSet = new Set(payload.map((l) => l.digest));
      let brokenLogId: string | null = null;
      let reason: string | null = null;
      for (const log of payload) {
        const expected = await computeAuditDigestClient(log);
        if (expected !== log.digest) {
          brokenLogId = log.id;
          reason = 'Payload digest mismatch detected.';
          break;
        }
        if (log.prevHash !== GENESIS_HASH && !digestSet.has(log.prevHash)) {
          brokenLogId = log.id;
          reason = 'Broken chain link: previous hash missing from ledger.';
          break;
        }
      }
      setVerification({
        valid: brokenLogId === null,
        checkedCount: payload.length,
        brokenLogId,
        reason,
        verifiedAt: new Date().toISOString(),
      });
    } catch {
      setVerification({
        valid: false,
        checkedCount: logs.length,
        brokenLogId: null,
        reason: 'Could not verify audit chain in this browser context.',
        verifiedAt: new Date().toISOString(),
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleExportLedgerJson = () => {
    const exported = {
      exportedAt: new Date().toISOString(),
      eventCount: logs.length,
      algorithm: 'SHA-256',
      records: logs.map((l) => ({
        id: l.id,
        workspaceId: l.workspaceId,
        actorId: l.actorId,
        actorName: l.actorName,
        action: l.action,
        targetType: l.targetType,
        targetId: l.targetId,
        summary: l.summary,
        weightPoints: l.weightPoints,
        prevHash: l.prevHash,
        digest: l.digest,
      })),
    };
    const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `groupware_audit_ledger_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const totalPoints = logs.reduce((sum, l) => sum + (Number(l.weightPoints) || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {isInstructor ? 'Audit Ledger' : 'Activity Proof'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {isInstructor
              ? 'Teacher Role: verify SHA-256 chain integrity and export the immutable ledger for grading records.'
              : 'Student Role (read-only): verify your logged submissions, votes, and published work in the SHA-256 chain.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
          {isInstructor && (
            <button
              type="button"
              onClick={handleExportLedgerJson}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:border-sky-500/50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
          )}
          <button
            type="button"
            onClick={handleVerifyIntegrity}
            disabled={verifying || logs.length === 0}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-800 dark:text-slate-100 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap ${
              isInstructor ? 'hover:border-sky-500/50' : 'hover:border-emerald-500/50'
            }`}
          >
            <ShieldCheck className={`w-4 h-4 ${isInstructor ? 'text-sky-500' : 'text-emerald-500'}`} />
            {verifying ? 'Verifying Chain...' : 'Verify Ledger Integrity'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-500 dark:text-slate-400">
        <span>{logs.length} immutable records</span>
        <span aria-hidden="true">·</span>
        <span>{totalPoints} total activity points logged</span>
        <span aria-hidden="true">·</span>
        <span>Showing {filtered.length}</span>
      </div>

      {verification && (
        <div
          className={`flex items-center gap-3 p-4 rounded-xl border text-xs ${
            verification.valid
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {verification.valid ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0" />
          )}
          <div>
            <span className="font-medium">
              {verification.valid
                ? `Hash chain verified across ${verification.checkedCount} audit records.`
                : `Integrity warning: ${verification.reason || 'Mismatch detected.'}`}
            </span>
            {verification.brokenLogId && (
              <span className="ml-2 font-mono">Log ID: {verification.brokenLogId}</span>
            )}
          </div>
        </div>
      )}

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actor, summary, or SHA-256 hash..."
            className={`w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-900 dark:text-white focus:outline-none ${
              isInstructor ? 'focus:border-sky-500' : 'focus:border-emerald-500'
            }`}
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value as 'all' | AuditAction)}
          className={`px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-800 dark:text-slate-200 focus:outline-none self-start sm:self-auto ${
            isInstructor ? 'focus:border-sky-500' : 'focus:border-emerald-500'
          }`}
        >
          <option value="all">All Event Types</option>
          {(Object.keys(ACTION_LABELS) as AuditAction[]).map((k) => (
            <option key={k} value={k}>
              {ACTION_LABELS[k]}
            </option>
          ))}
        </select>
      </div>

      {/* Audit Ledger Table */}
      <div className="rounded-xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-[#202023]/80 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <th className="py-3 pl-5 pr-3 font-medium">Time</th>
                <th className="py-3 px-3 font-medium">Actor</th>
                <th className="py-3 px-3 font-medium">Event</th>
                <th className="py-3 px-3 font-medium">Summary</th>
                <th className="py-3 px-3 font-medium text-right">Points</th>
                <th className="py-3 pl-3 pr-5 font-medium text-right">Digest</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#202023]/70">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-sm text-slate-500">
                    No audit records match your filter.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => {
                  const isExpanded = expandedId === log.id;
                  return (
                    <tr
                      key={log.id}
                      onClick={() => setExpandedId(isExpanded ? null : log.id)}
                      className="hover:bg-slate-50/70 dark:hover:bg-[#1c1c1f]/30 transition-colors cursor-pointer align-top"
                    >
                      <td className="py-3.5 pl-5 pr-3 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatTimestamp(log.createdAt)}
                      </td>
                      <td className="py-3.5 px-3 text-xs font-medium text-slate-900 dark:text-white whitespace-nowrap">
                        {log.actorName}
                      </td>
                      <td className={`py-3.5 px-3 text-xs whitespace-nowrap ${isInstructor ? 'text-sky-600 dark:text-sky-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                        {ACTION_LABELS[log.action]}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600 dark:text-slate-300 max-w-md">
                        <p>{log.summary}</p>
                        {isExpanded && (
                          <div className="mt-2.5 p-2.5 rounded-lg bg-slate-50 dark:bg-[#0a0a0b] font-mono text-[11px] text-slate-500 dark:text-slate-400 space-y-1 break-all">
                            <p>Log ID: {log.id}</p>
                            <p>Prev: {log.prevHash}</p>
                            <p className={isInstructor ? 'text-sky-600 dark:text-sky-400' : 'text-emerald-600 dark:text-emerald-400'}>SHA-256: {log.digest}</p>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        +{log.weightPoints}
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {log.digest.slice(0, 10)}…
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
