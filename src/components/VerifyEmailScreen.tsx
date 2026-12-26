import { MailCheck, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { GroupwareLogo } from './GroupwareLogo.tsx';

export function VerifyEmailScreen() {
  const { user, resendVerificationEmail, refreshUserSession, logOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleCheckVerified = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const ok = await refreshUserSession();
      if (!ok) {
        setMessage('Your email is not verified yet. Please click the verification link in your inbox, then check again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await resendVerificationEmail();
      setMessage(`Verification email resent to ${user?.email || 'your address'}.`);
    } catch {
      setMessage('Please wait a moment before requesting another verification email.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[#070B12] text-slate-100">
      <div className="max-w-md w-full rounded-xl border border-slate-800 bg-[#0E1522] p-8 text-center">
        <div className="flex justify-center mb-6">
          <GroupwareLogo size="sm" />
        </div>
        <div className="w-12 h-12 rounded-full bg-sky-500/15 border border-sky-500/25 flex items-center justify-center mx-auto mb-4">
          <MailCheck className="w-6 h-6 text-sky-400" />
        </div>
        <h1 className="font-display text-2xl font-semibold text-white mb-2">
          Verify your email address
        </h1>
        <p className="text-sm text-slate-400 leading-relaxed mb-6">
          We sent a verification link to <span className="text-white font-medium">{user?.email}</span>.
          Verify your email to unlock peer-review voting and workspace access.
        </p>

        {message && (
          <div className="mb-5 p-3 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs text-sky-300 text-left">
            {message}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCheckVerified()}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-sky-400 text-slate-950 font-semibold text-sm hover:bg-sky-300 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
            I&apos;ve Verified — Continue
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleResend()}
            className="w-full py-2.5 rounded-lg border border-slate-700 text-slate-200 text-sm font-medium hover:bg-slate-800/70 disabled:opacity-60 transition-colors cursor-pointer"
          >
            Resend Verification Email
          </button>
          <button
            type="button"
            onClick={() => void logOut()}
            className="w-full py-2 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            Sign out and use another account
          </button>
        </div>
      </div>
    </div>
  );
}
