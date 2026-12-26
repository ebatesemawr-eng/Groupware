import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { EquityCurve, QuorumMode } from '../lib/types.ts';

interface WorkspaceModalProps {
  initialTab?: 'create' | 'join';
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    courseCode: string;
    description: string;
    maxMarks: number;
    equityCurve: EquityCurve;
    quorumMode: QuorumMode;
  }) => Promise<void>;
  onJoin: (code: string) => Promise<void>;
}

export function WorkspaceModal({
  initialTab = 'create',
  onClose,
  onCreate,
  onJoin,
}: WorkspaceModalProps) {
  const [tab, setTab] = useState<'create' | 'join'>(initialTab);
  const [title, setTitle] = useState('');
  const [courseCode, setCourseCode] = useState('CS-401');
  const [description, setDescription] = useState('');
  const [maxMarks, setMaxMarks] = useState(50);
  const [equityCurve, setEquityCurve] = useState<EquityCurve>('linear');
  const [quorumMode, setQuorumMode] = useState<QuorumMode>('strict_majority');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (title.trim().length < 2) {
      setError('Workspace title must be at least 2 characters.');
      return;
    }
    if (courseCode.trim().length < 2) {
      setError('Course or team code must be at least 2 characters.');
      return;
    }
    setBusy(true);
    try {
      await onCreate({
        title: title.trim(),
        courseCode: courseCode.trim().toUpperCase(),
        description: description.trim(),
        maxMarks,
        equityCurve,
        quorumMode,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create workspace.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!inviteCode.trim()) {
      setError('Enter the workspace invite code.');
      return;
    }
    setBusy(true);
    try {
      await onJoin(inviteCode.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join workspace.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0E1522] p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Team Workspace
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#070B12] mb-5">
          <button
            type="button"
            onClick={() => {
              setTab('create');
              setError(null);
            }}
            className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'create'
                ? 'bg-white dark:bg-[#162033] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Create Workspace
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('join');
              setError(null);
            }}
            className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'join'
                ? 'bg-white dark:bg-[#162033] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Join by Code
          </button>
        </div>

        {tab === 'create' ? (
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Project Title
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Distributed Task Scheduler"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Course Code
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  placeholder="CS-401"
                  className="w-full px-3 py-2 text-sm font-mono uppercase rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Description
              </label>
              <textarea
                rows={2}
                maxLength={600}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Scope, key deliverables, and assessment goals."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Max Marks
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={maxMarks}
                  onChange={(e) => setMaxMarks(Math.max(1, Number(e.target.value) || 50))}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Equity Curve
                </label>
                <select
                  value={equityCurve}
                  onChange={(e) => setEquityCurve(e.target.value as EquityCurve)}
                  className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="linear">Linear</option>
                  <option value="dampened">Dampened</option>
                  <option value="tiered">Tiered</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Quorum Rule
                </label>
                <select
                  value={quorumMode}
                  onChange={(e) => setQuorumMode(e.target.value as QuorumMode)}
                  className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="strict_majority">Majority</option>
                  <option value="two_thirds">Two-Thirds</option>
                  <option value="unanimous">Unanimous</option>
                </select>
              </div>
            </div>

            {error && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {busy ? 'Creating...' : 'Create Workspace'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleJoinSubmit} className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Enter any code: a Teacher Invite (<span className="font-mono">TCH-</span>), Class Code (<span className="font-mono">CLS-</span>), Team Join Code (<span className="font-mono">GRP-</span>), or Workspace Code (<span className="font-mono">GW-</span>).
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Invite or Join Code
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="CLS-4F9A, GRP-7A2F, TCH-9X2K, or GW-ABC-123"
                className="w-full px-3 py-2.5 text-sm font-mono uppercase tracking-wider rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#070B12] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            {error && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {busy ? 'Checking Code...' : 'Apply Code'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
