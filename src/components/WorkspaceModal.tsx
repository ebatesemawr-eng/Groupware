import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { SUBJECT_DOMAINS } from '../lib/categories.ts';
import type { EquityCurve, QuorumMode, SubjectDomain } from '../lib/types.ts';

function friendlyModalError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  if (raw.startsWith('{') && raw.includes('Missing or insufficient permissions')) {
    return 'Permission denied for this code or action. Make sure your email is verified, the code is spelled correctly, and try again.';
  }
  return raw;
}

interface WorkspaceModalProps {
  initialTab?: 'create' | 'join';
  allowJoin?: boolean;
  allowCreate?: boolean;
  activeMode?: 'instructor' | 'student';
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    courseCode: string;
    description: string;
    maxMarks: number;
    equityCurve: EquityCurve;
    quorumMode: QuorumMode;
    subjectDomain: SubjectDomain;
  }) => Promise<void>;
  onJoin: (code: string) => Promise<void>;
}

export function WorkspaceModal({
  initialTab = 'create',
  allowJoin = true,
  allowCreate = true,
  activeMode,
  onClose,
  onCreate,
  onJoin,
}: WorkspaceModalProps) {
  const isStudentTheme = activeMode ? activeMode === 'student' : !allowCreate;
  const defaultTab: 'create' | 'join' = !allowCreate
    ? 'join'
    : !allowJoin
      ? 'create'
      : initialTab;
  const [tab, setTab] = useState<'create' | 'join'>(defaultTab);
  const [title, setTitle] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [subjectDomain, setSubjectDomain] = useState<SubjectDomain>('general');
  const [description, setDescription] = useState('');
  const [maxMarks, setMaxMarks] = useState(50);
  const [equityCurve, setEquityCurve] = useState<EquityCurve>('linear');
  const [quorumMode, setQuorumMode] = useState<QuorumMode>('strict_majority');
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedDomain = SUBJECT_DOMAINS.find((d) => d.value === subjectDomain) || SUBJECT_DOMAINS[0];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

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
        subjectDomain,
      });
      onClose();
    } catch (err) {
      setError(friendlyModalError(err, 'Unable to create workspace.'));
    } finally {
      setBusy(false);
    }
  };

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!inviteCode.trim()) {
      setError('Enter the invite or join code.');
      return;
    }
    setBusy(true);
    try {
      await onJoin(inviteCode.trim());
      onClose();
    } catch (err) {
      setError(friendlyModalError(err, 'Unable to apply invite code.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ws-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-6"
      >
        <div className="flex items-center justify-between mb-5">
          <h2 id="ws-modal-title" className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            {!allowCreate ? 'Join Class or Team' : allowJoin ? 'Class & Team Workspace' : 'New Team Workspace'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {allowJoin && allowCreate && (
          <div className="flex items-center gap-1 p-1 rounded-full bg-slate-100 dark:bg-[#0a0a0b] border border-slate-200/70 dark:border-[#2a2a2d] mb-5">
            <button
              type="button"
              onClick={() => {
                setTab('create');
                setError(null);
              }}
              className={`flex-1 px-3 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'create'
                  ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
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
              className={`flex-1 px-3 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'join'
                  ? 'bg-white dark:bg-[#1c1c1f] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Join by Code
            </button>
          </div>
        )}

        {allowCreate && tab === 'create' ? (
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Subject Area
              </label>
              <select
                value={subjectDomain}
                onChange={(e) => setSubjectDomain(e.target.value as SubjectDomain)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              >
                {SUBJECT_DOMAINS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>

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
                  placeholder={selectedDomain.examplePlaceholder}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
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
                  placeholder="BIO-201 / CS-401"
                  className="w-full px-3 py-2 text-sm font-mono uppercase rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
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
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-none"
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
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                  Equity Curve
                </label>
                <select
                  value={equityCurve}
                  onChange={(e) => setEquityCurve(e.target.value as EquityCurve)}
                  className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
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
                  className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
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
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {busy ? 'Creating...' : 'Create Workspace'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleJoinSubmit} className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Enter a Class Code (<span className="font-mono">CLS-</span>), Team Join Code (<span className="font-mono">GRP-</span>), or Workspace Code (<span className="font-mono">GW-</span>).
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Class or Team Code
              </label>
              <input
                type="text"
                required
                maxLength={32}
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="CLS-4F9A, GRP-7A2F, or GW-ABC-123"
                className={`w-full px-3 py-2.5 text-sm font-mono uppercase tracking-wider rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none ${
                  isStudentTheme ? 'focus:border-emerald-500' : 'focus:border-sky-500'
                }`}
              />
            </div>

            {error && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className={`px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer ${
                  isStudentTheme ? 'hover:border-emerald-500/50' : 'hover:border-sky-500/50'
                }`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className={`px-4 py-2 text-xs font-semibold rounded-lg text-slate-950 disabled:opacity-60 transition-colors cursor-pointer ${
                  isStudentTheme
                    ? 'bg-emerald-500 hover:bg-emerald-400'
                    : 'bg-sky-500 hover:bg-sky-400'
                }`}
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
