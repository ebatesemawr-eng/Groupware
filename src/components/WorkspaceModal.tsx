import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

function friendlyModalError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  if (raw.startsWith('{') && raw.includes('Missing or insufficient permissions')) {
    return 'Permission denied for this code or action. Make sure your email is verified, the code is spelled correctly, and try again.';
  }
  return raw;
}

interface WorkspaceModalProps {
  activeMode?: 'instructor' | 'student';
  onClose: () => void;
  onJoin: (code: string) => Promise<void>;
}

export function WorkspaceModal({
  activeMode = 'student',
  onClose,
  onJoin,
}: WorkspaceModalProps) {
  const isStudentTheme = activeMode === 'student';
  const [inviteCode, setInviteCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!inviteCode.trim()) {
      setError('Enter the class or team join code.');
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
            Join Class or Team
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

        <form onSubmit={handleJoinSubmit} className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Enter a Class Code (<span className="font-mono">CLS-</span>) or Team Join Code (<span className="font-mono">GRP-</span>).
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
              placeholder="CLS-4F9A or GRP-7A2F"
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
      </div>
    </div>
  );
}
