import { MailCheck, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { GroupwareLogo } from './GroupwareLogo.tsx';

export function VerifyEmailScreen() {
  const {
    user,
    authError,
    clearAuthError,
    applyEmailVerification,
    resendVerificationEmail,
    refreshUserSession,
    logOut,
  } = useAuth();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const lastAutoCheckRef = useRef(0);
  const appliedCodeRef = useRef(false);

  useEffect(() => {
    if (appliedCodeRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const code = params.get('oobCode');
    if (mode !== 'verifyEmail' || !code) return;

    appliedCodeRef.current = true;
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('mode');
    cleanUrl.searchParams.delete('oobCode');
    cleanUrl.searchParams.delete('apiKey');
    cleanUrl.searchParams.delete('lang');
    window.history.replaceState({}, '', cleanUrl.pathname + (cleanUrl.search || '') + cleanUrl.hash);

    setBusy(true);
    setMessage(null);
    clearAuthError();
    void applyEmailVerification(code)
      .catch((err) => {
        setMessage(err instanceof Error ? err.message : 'Verification link is invalid or expired. Request a new email below.');
      })
      .finally(() => {
        setBusy(false);
      });
  }, [applyEmailVerification, clearAuthError]);

  useEffect(() => {
    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden' || busy) return;
      const now = Date.now();
      if (now - lastAutoCheckRef.current < 4000) return;
      lastAutoCheckRef.current = now;
      void refreshUserSession().catch(() => {});
    };

    window.addEventListener('focus', onVisibilityOrFocus);
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    return () => {
      window.removeEventListener('focus', onVisibilityOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
    };
  }, [busy, refreshUserSession]);

  const handleCheckVerified = async () => {
    setBusy(true);
    setMessage(null);
    clearAuthError();
    try {
      const ok = await refreshUserSession();
      if (!ok) {
        setMessage('Your email is not verified yet. Please click the verification link in your inbox (and check Spam/Junk), then try again.');
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Unable to check verification status right now. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setBusy(true);
    setMessage(null);
    clearAuthError();
    try {
      await resendVerificationEmail();
      setMessage(`Verification email resent to ${user?.email || 'your address'}. Check your inbox and Spam folder.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setMessage(
        /too-many-requests/i.test(msg)
          ? 'Too many requests. Please wait a minute before requesting another verification email.'
          : 'Unable to resend verification email right now. Please try again in a moment.',
      );
    } finally {
      setBusy(false);
    }
  };

  const displayBanner = message || authError;

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[#0a0a0b] text-[#ededee]">
      <div className="max-w-md w-full rounded-2xl border border-[#2a2a2d] bg-[#141416] p-8 text-center">
        <div className="flex justify-center mb-6">
          <GroupwareLogo size="sm" />
        </div>
        <div className="w-12 h-12 rounded-full bg-[#71d167]/12 border border-[#71d167]/25 flex items-center justify-center mx-auto mb-4">
          <MailCheck className="w-6 h-6 text-[#71d167]" />
        </div>
        <h1 className="font-display text-2xl font-semibold text-white mb-2 [text-wrap:balance]">
          Verify your email address
        </h1>
        <p className="text-sm text-[#9a9a9d] leading-relaxed mb-6">
          We sent a verification link to <span className="text-white font-medium">{user?.email}</span>.
          Verify your email to unlock classes, peer-review voting, and workspace access.
        </p>

        {displayBanner && (
          <div className="mb-5 p-3 rounded-xl border border-[#6ec9d4]/30 bg-[#6ec9d4]/10 text-xs text-[#9be0e8] text-left">
            {displayBanner}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCheckVerified()}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-full bg-[#71d167] text-[#0a0a0b] font-bold text-sm hover:bg-[#80da77] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
            I&apos;ve Verified — Continue
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleResend()}
            className="w-full py-2.5 rounded-full border border-[#2a2a2d] bg-[#1c1c1f] text-[#ededee] text-sm font-medium hover:border-[#3a3a3f] disabled:opacity-60 transition-colors cursor-pointer"
          >
            Resend Verification Email
          </button>
          <button
            type="button"
            onClick={() => void logOut()}
            className="w-full py-2 text-xs text-[#9a9a9d] hover:text-white transition-colors cursor-pointer"
          >
            Sign out and use another account
          </button>
        </div>
      </div>
    </div>
  );
}
