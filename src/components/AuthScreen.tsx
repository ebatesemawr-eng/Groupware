import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { GroupwareLogo } from './GroupwareLogo.tsx';
import { TurnstileWidget } from './TurnstileWidget.tsx';

const TURNSTILE_SITE_KEY = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() || '';

const HERO_BG = '/src/assets/images/students_collab_hero_1798296886358.jpg';
const REVIEW_PHOTO = '/src/assets/images/students_peer_review_1798296885919.jpg';

const ASSESSMENT_PILLARS = [
  {
    label: 'Proposals Created',
    weight: '40%',
    detail: 'Weighted by deliverable complexity and approved documentation attachments.',
  },
  {
    label: 'Approved Deliverables',
    weight: '25%',
    detail: 'Counts only work approved by majority team quorum and published to master deliverables.',
  },
  {
    label: 'Peer Reviews Cast',
    weight: '25%',
    detail: 'Rewards constructive votes and review feedback on teammates’ pending proposals.',
  },
  {
    label: 'Quality & Consistency',
    weight: '10%',
    detail: 'Tracks approval rate so careful, accurate submissions earn higher weight.',
  },
];

const EQUITY_CURVES = [
  {
    title: 'Linear Merit',
    detail: 'Distributes marks in direct proportion to each member’s audited contribution share.',
  },
  {
    title: 'Dampened Curve',
    detail: 'Smooths extreme gaps while keeping higher contributors clearly ahead.',
  },
  {
    title: 'Tiered Floor',
    detail: 'Applies instructor-defined minimum floors and highlights below-baseline risk.',
  },
];

const WORKFLOW_STEPS = [
  {
    number: '01.',
    title: 'Propose Changes Without Overwriting',
    description:
      'Whenever a student drafts or edits a project deliverable, the update is stored as a pending proposal instead of modifying master work directly.',
  },
  {
    number: '02.',
    title: 'Democratic Peer Review & Quorum',
    description:
      'Every teammate receives a real-time alert to inspect the submitted document and submit an immutable approve or request-changes vote.',
  },
  {
    number: '03.',
    title: 'Master Deliverables & Instructor Review',
    description:
      'Individual submissions are approved or rejected strictly by teammates. Once peer quorum approves a proposal, it publishes to Master Deliverables for teacher review, AI compliance check, and grading.',
  },
  {
    number: '04.',
    title: 'Automated Individual Marks',
    description:
      'Instructors set the total assignment marks and formula weights, and the backend computes reconciled individual grades for every student.',
  },
];

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: 'bg-slate-200 dark:bg-slate-700' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-rose-500' };
  if (score === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500' };
  if (score === 3) return { score: 3, label: 'Good', color: 'bg-sky-500 dark:bg-sky-400' };
  return { score: 4, label: 'Strong', color: 'bg-emerald-600 dark:bg-emerald-500' };
}

interface AuthScreenProps {
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
}

export function AuthScreen({ darkMode, onToggleDarkMode }: AuthScreenProps = {}) {
  const [localDarkMode, setLocalDarkMode] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    return document.documentElement.classList.contains('dark');
  });
  const isDark = darkMode ?? localDarkMode;

  const toggleTheme = () => {
    if (onToggleDarkMode) {
      onToggleDarkMode();
      return;
    }
    const next = !isDark;
    setLocalDarkMode(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('gw_theme', next ? 'dark' : 'light');
  };
  const {
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    resetPassword,
    verifyPasswordReset,
    confirmNewPassword,
    applyEmailVerification,
    authError,
    clearAuthError,
  } = useAuth();

  const [authModal, setAuthModal] = useState<null | 'login' | 'signup' | 'forgot' | 'reset_confirm' | 'verify_confirm'>(null);
  const [submitting, setSubmitting] = useState(false);
  const [heroFailed, setHeroFailed] = useState(false);
  const [reviewFailed, setReviewFailed] = useState(false);

  // Account creation, login & password reset form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);

  const resetCaptcha = () => {
    setCaptchaToken(null);
    setCaptchaResetKey((k) => k + 1);
  };

  const verifyCaptchaOnServer = async (token: string): Promise<boolean> => {
    try {
      const res = await fetch('/api/captcha/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setLocalError(data.error || 'CAPTCHA verification failed. Please try again.');
        resetCaptcha();
        return false;
      }
      return true;
    } catch {
      setLocalError('Unable to verify security check. Please try again.');
      resetCaptcha();
      return false;
    }
  };
  const [resetSentTo, setResetSentTo] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resetCode, setResetCode] = useState<string | null>(null);
  const [resetCodeEmail, setResetCodeEmail] = useState<string | null>(null);
  const [verifyingResetCode, setVerifyingResetCode] = useState(false);
  const [verifyingEmailLink, setVerifyingEmailLink] = useState(false);
  const [emailVerifySuccess, setEmailVerifySuccess] = useState(false);
  const [passwordResetDoneMsg, setPasswordResetDoneMsg] = useState<string | null>(null);

  // Detect Firebase password reset or email verification action links (?mode=resetPassword|verifyEmail&oobCode=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const code = params.get('oobCode');
    if (!code) return;

    if (mode === 'verifyEmail') {
      setAuthModal('verify_confirm');
      setVerifyingEmailLink(true);
      setEmailVerifySuccess(false);
      setLocalError(null);
      clearAuthError();

      void applyEmailVerification(code)
        .then(() => {
          setEmailVerifySuccess(true);
          clearResetQueryParams();
        })
        .catch((err) => {
          setLocalError(err instanceof Error ? err.message : 'Invalid or expired verification link.');
        })
        .finally(() => {
          setVerifyingEmailLink(false);
        });
      return;
    }

    if (mode !== 'resetPassword') return;

    setResetCode(code);
    setAuthModal('reset_confirm');
    setVerifyingResetCode(true);
    setLocalError(null);
    clearAuthError();

    void verifyPasswordReset(code)
      .then((verifiedEmail) => {
        setResetCodeEmail(verifiedEmail);
        setEmail(verifiedEmail);
      })
      .catch((err) => {
        setLocalError(err instanceof Error ? err.message : 'Invalid or expired reset link.');
      })
      .finally(() => {
        setVerifyingResetCode(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Countdown timer for resending password reset email
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  // Close modal on Escape
  useEffect(() => {
    if (!authModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        clearAuthError();
        setLocalError(null);
        setResetSent(false);
        setAuthModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModal, submitting, clearAuthError]);

  const pwStrength = getPasswordStrength(password);

  const clearResetQueryParams = () => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('oobCode') || url.searchParams.has('mode')) {
      url.searchParams.delete('mode');
      url.searchParams.delete('oobCode');
      url.searchParams.delete('apiKey');
      url.searchParams.delete('lang');
      window.history.replaceState({}, '', url.pathname + (url.search || '') + url.hash);
    }
  };

  const openModal = (mode: 'login' | 'signup' | 'forgot') => {
    clearAuthError();
    setLocalError(null);
    setResetSent(false);
    if (mode !== 'login') {
      setPasswordResetDoneMsg(null);
    }
    if (mode === 'forgot') {
      setPassword('');
      setConfirmPassword('');
    }
    resetCaptcha();
    setAuthModal(mode);
  };

  const closeModal = () => {
    if (submitting) return;
    clearAuthError();
    setLocalError(null);
    setResetSent(false);
    if (authModal === 'reset_confirm' || authModal === 'verify_confirm') {
      clearResetQueryParams();
      setResetCode(null);
      setResetCodeEmail(null);
      setEmailVerifySuccess(false);
    }
    resetCaptcha();
    setAuthModal(null);
  };

  const handleGoogleContinue = async () => {
    setLocalError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } finally {
      setSubmitting(false);
    }
  };

  const sendResetLink = async (targetEmail: string) => {
    const cleanEmail = targetEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Enter a valid email address.');
      return;
    }
    setLocalError(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await resetPassword(cleanEmail);
      setResetSentTo(cleanEmail);
      setResetSent(true);
      setResendCooldown(60);
    } catch {
      // Displayed via authError
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();
    setPasswordResetDoneMsg(null);

    if (authModal === 'reset_confirm') {
      if (!resetCode) {
        setLocalError('Reset link code is missing. Request a new password reset email.');
        return;
      }
      if (password.length < 6) {
        setLocalError('New password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        await confirmNewPassword(resetCode, password);
        clearResetQueryParams();
        setResetCode(null);
        setResetCodeEmail(null);
        setPassword('');
        setConfirmPassword('');
        setPasswordResetDoneMsg('Your password has been updated. You can now log in with your new password.');
        setAuthModal('login');
      } catch {
        // Displayed via authError
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setLocalError('Enter a valid email address.');
      return;
    }

    if (authModal === 'forgot') {
      if (!captchaToken) {
        setLocalError('Please complete the security check first.');
        return;
      }
      const verified = await verifyCaptchaOnServer(captchaToken);
      if (!verified) return;
      await sendResetLink(email);
      resetCaptcha();
      return;
    }

    if (authModal === 'signup') {
      if (fullName.trim().length < 2) {
        setLocalError('Enter your full name (at least 2 characters).');
        return;
      }
      if (password.length < 6) {
        setLocalError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
      if (!captchaToken) {
        setLocalError('Please complete the security check first.');
        return;
      }
      setSubmitting(true);
      try {
        const verified = await verifyCaptchaOnServer(captchaToken);
        if (!verified) return;
        const ok = await signUpWithEmail({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          intendedRole: 'student',
        });
        if (!ok) resetCaptcha();
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!password) {
      setLocalError('Enter your password.');
      return;
    }
    if (!captchaToken) {
      setLocalError('Please complete the security check first.');
      return;
    }
    setSubmitting(true);
    try {
      const verified = await verifyCaptchaOnServer(captchaToken);
      if (!verified) return;
      const ok = await signInWithEmail({ email: email.trim(), password });
      if (!ok) resetCaptcha();
    } finally {
      setSubmitting(false);
    }
  };

  const activeError = localError || authError;

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-[#0a0a0b] dark:text-slate-100 flex flex-col transition-colors duration-200">
      {/* Top Bar Contract: 3 zones — Logo / 4 links / Theme Toggle + Log In & Sign Up */}
      <header className="sticky top-0 z-40 h-16 px-5 sm:px-8 lg:px-12 border-b border-slate-200/80 bg-white/85 dark:border-white/10 dark:bg-[#0a0a0b]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#top"
            className="text-slate-900 dark:text-white hover:opacity-85 transition-opacity whitespace-nowrap shrink-0"
          >
            <GroupwareLogo size="md" />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm text-slate-600 dark:text-slate-300">
            <a
              href="#workflow"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <a
              href="#assessment"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Assessment
            </a>
            <a
              href="#security"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Security
            </a>
            <a
              href="#teams"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              For Teams
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-full border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:border-[#2a2a2d] dark:bg-[#141416] dark:text-slate-300 dark:hover:bg-[#1c1c1f] dark:hover:text-white transition-colors cursor-pointer shrink-0"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => openModal('login')}
              className="px-4 py-2 text-xs font-semibold rounded-full border border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-[#2a2a2d] dark:bg-[#141416] dark:text-[#ededee] dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => openModal('signup')}
              className="px-4 py-2 text-xs font-bold rounded-full bg-[#71d167] text-[#0a0a0b] hover:bg-[#5ec254] dark:hover:bg-[#80da77] shadow-[0_2px_0_#4aa735] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              Sign Up
            </button>
          </div>
        </div>
      </header>

      {/* Full-Bleed Hero with Students Helping Each Other */}
      <section
        id="top"
        className="relative min-h-[82vh] flex flex-col justify-between overflow-hidden border-b border-slate-200 dark:border-slate-800/80"
      >
        {!heroFailed ? (
          <img
            src={HERO_BG}
            alt="University students collaborating and helping each other around laptops and system architecture plans"
            referrerPolicy="no-referrer"
            onError={() => setHeroFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-emerald-50 via-white to-sky-50 dark:from-[#0B1526] dark:via-[#0a0a0b] dark:to-[#0A1D1B]" />
        )}

        <div className="absolute inset-0 bg-gradient-to-r from-white/95 via-white/85 to-white/40 dark:from-[#0a0a0b]/92 dark:via-[#0a0a0b]/68 dark:to-[#0a0a0b]/38" />
        <div className="absolute inset-0 bg-gradient-to-t from-white via-transparent to-white/60 dark:from-[#0a0a0b] dark:via-transparent dark:to-[#0a0a0b]/45" />

        <div className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 lg:px-12 pt-20 pb-16 sm:pt-28 sm:pb-20 my-auto">
          <div className="max-w-2xl">
            <p className="text-xs font-mono font-semibold text-emerald-700 dark:text-[#71d167] mb-4 tracking-wide">
              Academic Team Governance · Automated Assessment
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.06] mb-6 [text-wrap:balance]">
              Every student&apos;s work, seen and graded fairly.
            </h1>
            <p className="text-base sm:text-lg text-slate-700 dark:text-slate-200/90 leading-relaxed mb-9 max-w-xl">
              Built for courses and project teams. Teachers create classes with shareable codes and
              supervise without competing, while students collaborate, peer-review changes, and earn
              verified individual marks.
            </p>

            <div className="flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => openModal('signup')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#71d167] text-[#0a0a0b] font-bold text-sm hover:bg-[#5ec254] dark:hover:bg-[#80da77] shadow-[0_2px_0_#4aa735] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer whitespace-nowrap"
              >
                <span>Create Free Account</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openModal('login')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-full border border-slate-300 bg-white/90 text-slate-900 hover:bg-white dark:border-[#2a2a2d] dark:bg-[#141416]/85 dark:text-white dark:hover:bg-[#1c1c1f] backdrop-blur-sm font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Log In to Workspace
              </button>
            </div>
          </div>
        </div>

        <div className="relative z-10 border-t border-slate-200/80 bg-white/80 dark:border-white/10 dark:bg-[#0a0a0b]/70 backdrop-blur-md">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 py-5 grid sm:grid-cols-3 gap-6 text-sm">
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">Propose-Review-Publish</p>
              <p className="text-xs text-slate-600 dark:text-slate-300/80 mt-0.5">
                Majority quorum required before any master deliverable is updated.
              </p>
            </div>
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">Verified Activity History</p>
              <p className="text-xs text-slate-600 dark:text-slate-300/80 mt-0.5">
                Every contribution, edit, and approval is safely recorded and cannot be altered.
              </p>
            </div>
            <div>
              <p className="font-semibold text-slate-900 dark:text-white">Reconciled Auto-Grading</p>
              <p className="text-xs text-slate-600 dark:text-slate-300/80 mt-0.5">
                Distributed marks sum exactly to the assignment weight.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Section 01: Editorial Workflow Breakdown */}
      <section id="workflow" className="max-w-7xl w-full mx-auto px-5 sm:px-8 lg:px-12 py-20 lg:py-28">
        <div className="grid lg:grid-cols-12 gap-12 lg:gap-16 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-between">
            <div>
              <p className="text-xs font-mono font-semibold text-sky-700 dark:text-sky-400 mb-3">How It Works</p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.12] mb-4 [text-wrap:balance]">
                Collaboration stays supportive. Accountability stays automatic.
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed mb-8">
                Instead of punishing honest teammates or relying on vague end-of-term surveys,
                GROUPWARE verifies every review, submission, and revision as students build together.
              </p>
            </div>

            <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800/80 aspect-[4/3] bg-slate-100 dark:bg-[#141416] shadow-sm">
              {!reviewFailed ? (
                <img
                  src={REVIEW_PHOTO}
                  alt="Two university students collaborating side by side to review project documents"
                  referrerPolicy="no-referrer"
                  onError={() => setReviewFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-sky-50 to-emerald-50 dark:from-[#0E1729] dark:to-[#0A1F1C]">
                  <Users className="w-10 h-10 text-sky-700/60 dark:text-sky-400/60" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-900/75 via-slate-900/15 to-transparent dark:from-[#0a0a0b]/70 dark:via-transparent" />
              <p className="absolute bottom-3.5 left-4 right-4 text-xs text-white dark:text-slate-200 font-medium">
                Peer reviewers evaluate deliverable revisions together before publication.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 flex flex-col justify-center divide-y divide-slate-200 border-t border-b border-slate-200 dark:divide-slate-800/90 dark:border-slate-800/90">
            {WORKFLOW_STEPS.map((step) => (
              <div key={step.number} className="py-7 grid sm:grid-cols-12 gap-3 sm:gap-6 items-start">
                <span className="sm:col-span-2 font-mono text-sm font-semibold text-sky-700 dark:text-sky-400 tabular-nums">
                  {step.number}
                </span>
                <div className="sm:col-span-10">
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mb-2">
                    {step.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                    {step.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 02: Automated Assessment Engine */}
      <section
        id="assessment"
        className="border-t border-b border-slate-200 bg-slate-50 dark:border-slate-800/80 dark:bg-[#0c0c0d] py-20 lg:py-24"
      >
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 grid lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5">
            <p className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 mb-3">Automated Assessment Engine</p>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.14] mb-4 [text-wrap:balance]">
              Every mark is calculated strictly from real team activity.
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-8">
              Once your class joins and starts submitting and reviewing proposals, instructors can
              adjust rubric weights, total marks, and equity curves live inside the Grading Engine.
            </p>

            <div className="space-y-4 border-t border-slate-200 dark:border-slate-800 pt-6">
              {EQUITY_CURVES.map((curve) => (
                <div key={curve.title}>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{curve.title}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">{curve.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0a0a0b] overflow-hidden shadow-sm">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-slate-200">Default Rubric Pillars</span>
              <span className="font-mono">Configurable per workspace</span>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {ASSESSMENT_PILLARS.map((pillar) => (
                <div key={pillar.label} className="px-6 py-5 flex items-start justify-between gap-6">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{pillar.label}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">{pillar.detail}</p>
                  </div>
                  <span className="font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 shrink-0">
                    {pillar.weight}
                  </span>
                </div>
              ))}
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-[#0c0c0d]/60 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Includes largest-remainder activity suggestions, CSV grade export, and teacher-only official final mark approval.
            </div>
          </div>
        </div>
      </section>

      {/* Section 03: Security Foundations */}
      <section id="security" className="max-w-7xl w-full mx-auto px-5 sm:px-8 lg:px-12 py-20">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-mono font-semibold text-sky-700 dark:text-sky-400 mb-3">Built on Firebase Security</p>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            Protected from manipulation at the database layer.
          </h2>
        </div>

        <div className="grid md:grid-cols-3 border border-slate-200 rounded-xl bg-white shadow-sm divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:border-slate-800 dark:bg-[#0c0c0d] dark:divide-slate-800">
          <div className="p-7">
            <Lock className="w-5 h-5 text-sky-700 dark:text-sky-400 mb-4" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-2">
              Private Profile Isolation
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Email addresses remain strictly isolated inside owner-only profile records and are
              never exposed to team roster or leaderboard queries.
            </p>
          </div>
          <div className="p-7">
            <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400 mb-4" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-2">
              One Immutable Vote Per Member
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Votes are keyed directly to each authenticated user ID and permanently locked once
              cast, eliminating duplicate voting or tampering.
            </p>
          </div>
          <div className="p-7">
            <Scale className="w-5 h-5 text-amber-700 dark:text-amber-400 mb-4" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-2">
              Append-Only Audit Trail
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Firestore rules block updates and deletes on every audit log. Instructors can verify
              the complete SHA-256 hash chain with one click.
            </p>
          </div>
        </div>
      </section>

      {/* Section 04: Dedicated Teacher & Student Roles + Final CTA */}
      <section id="teams" className="border-t border-slate-200 bg-slate-50 dark:border-[#202023] dark:bg-[#0c0c0d] py-20 lg:py-24">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-mono font-semibold text-emerald-700 dark:text-[#71d167] mb-3">Clear Separation of Roles</p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.12] [text-wrap:balance]">
              Built for how teachers supervise and how students collaborate.
            </h2>
          </div>

          <div className="grid md:grid-cols-2 gap-6 mb-16">
            <div className="rounded-2xl border border-slate-200 bg-white dark:border-[#2a2a2d] dark:bg-[#141416] p-7 shadow-sm">
              <p className="text-xs font-mono font-semibold text-sky-700 dark:text-[#6ec9d4] mb-2">Teacher Mode</p>
              <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white mb-4">
                Supervise &amp; grade without competing
              </h3>
              <ul className="space-y-2.5 text-sm text-slate-600 dark:text-[#b8b8bb] leading-relaxed">
                <li>Create an account directly with your name, email, and password.</li>
                <li>Create classes and share one-click <span className="font-mono font-semibold text-slate-900 dark:text-white">CLS-</span> codes or links.</li>
                <li>Set team size caps, lock groups, or auto-assign unassigned students.</li>
                <li>Tune rubric weights, monitor free-rider flags, and export CSV or PDF reports.</li>
                <li>Read-only oversight on proposals — teachers never vote or take student marks.</li>
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white dark:border-[#2a2a2d] dark:bg-[#141416] p-7 shadow-sm">
              <p className="text-xs font-mono font-semibold text-emerald-700 dark:text-[#71d167] mb-2">Student Mode</p>
              <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white mb-4">
                Build together with verified credit
              </h3>
              <ul className="space-y-2.5 text-sm text-slate-600 dark:text-[#b8b8bb] leading-relaxed">
                <li>Join any course in seconds with your teacher&apos;s <span className="font-mono font-semibold text-slate-900 dark:text-white">CLS-</span> code or link.</li>
                <li>Join an open group, enter a <span className="font-mono font-semibold text-slate-900 dark:text-white">GRP-</span> code, or lead a team workspace.</li>
                <li>Submit proposals with supporting documents instead of overwriting teammates.</li>
                <li>Inspect deliverable documents and cast immutable approve or revision votes.</li>
                <li>Track your real-time contribution share, rank, and projected final mark.</li>
              </ul>
            </div>
          </div>

          <div className="max-w-3xl mx-auto text-center pt-6 border-t border-slate-200 dark:border-[#202023]">
            <div className="flex justify-center mb-6 pt-8">
              <GroupwareLogo size="lg" showWordmark={false} />
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white mb-4 [text-wrap:balance]">
              Ready to bring fair grading to your next group project?
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed mb-8 max-w-xl mx-auto">
              Create an account in seconds. Switch between Student and Teacher from your profile menu
              anytime after signing in.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => openModal('signup')}
                className="px-6 py-3 rounded-full bg-[#71d167] text-[#0a0a0b] font-bold text-sm hover:bg-[#5ec254] dark:hover:bg-[#80da77] shadow-[0_2px_0_#4aa735] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer whitespace-nowrap"
              >
                Sign Up Free
              </button>
              <button
                type="button"
                onClick={() => openModal('login')}
                className="px-6 py-3 rounded-full border border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-[#2a2a2d] dark:bg-[#141416] dark:text-white dark:hover:bg-[#1c1c1f] font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Log In
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white dark:border-slate-800/80 dark:bg-[#0a0a0b] py-8 px-5 sm:px-8 lg:px-12">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <GroupwareLogo size="sm" className="text-slate-900 dark:text-white" />
          <div className="flex flex-wrap items-center justify-center gap-6">
            <a href="#workflow" className="hover:text-slate-900 dark:hover:text-slate-300 transition-colors">Workflow</a>
            <a href="#assessment" className="hover:text-slate-900 dark:hover:text-slate-300 transition-colors">Assessment</a>
            <a href="#security" className="hover:text-slate-900 dark:hover:text-slate-300 transition-colors">Security</a>
          </div>
          <span>GROUPWARE · Fair Team Governance</span>
        </div>
      </footer>

      {/* Dedicated Professional Sign Up / Log In / Forgot Password Modal */}
      {authModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 dark:bg-black/75 backdrop-blur-sm overflow-y-auto"
          onClick={closeModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-modal-title"
            className="w-full max-w-md my-auto rounded-2xl border border-slate-200 bg-white text-slate-900 dark:border-[#2a2a2d] dark:bg-[#141416] dark:text-[#ededee] p-6 sm:p-7 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <GroupwareLogo size="sm" className="text-slate-900 dark:text-white" />
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                  title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                  className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
                >
                  {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Close authentication modal"
                  className="p-1.5 rounded-full text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {authModal !== 'forgot' && authModal !== 'reset_confirm' && authModal !== 'verify_confirm' && (
              <div className="flex items-center gap-1 p-1 rounded-full bg-slate-100 border border-slate-200 dark:bg-[#0a0a0b] dark:border-[#2a2a2d] mb-5">
                <button
                  type="button"
                  onClick={() => openModal('login')}
                  className={`flex-1 py-2 text-xs font-semibold rounded-full transition-colors cursor-pointer ${
                    authModal === 'login'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1c1c1f] dark:text-white dark:shadow-none'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Log In
                </button>
                <button
                  type="button"
                  onClick={() => openModal('signup')}
                  className={`flex-1 py-2 text-xs font-semibold rounded-full transition-colors cursor-pointer ${
                    authModal === 'signup'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#1c1c1f] dark:text-white dark:shadow-none'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Sign Up
                </button>
              </div>
            )}

            <h2 id="auth-modal-title" className="font-display text-2xl font-semibold text-slate-900 dark:text-white mb-1.5">
              {authModal === 'signup'
                ? 'Create your account'
                : authModal === 'forgot'
                  ? 'Reset your password'
                  : authModal === 'reset_confirm'
                    ? 'Set a new password'
                    : authModal === 'verify_confirm'
                      ? 'Email verification'
                      : 'Welcome back'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed mb-5">
              {authModal === 'signup'
                ? 'Enter your details below to create your GROUPWARE account.'
                : authModal === 'forgot'
                  ? 'Enter the email address linked to your account and we will send you a secure password reset link.'
                  : authModal === 'reset_confirm'
                    ? resetCodeEmail
                      ? `Choose a new password for ${resetCodeEmail}.`
                      : 'Verifying your password reset link...'
                    : authModal === 'verify_confirm'
                      ? verifyingEmailLink
                        ? 'Confirming your GROUPWARE email address...'
                        : emailVerifySuccess
                          ? 'Your email address has been verified for GROUPWARE.'
                          : 'We could not verify this link.'
                      : 'Log in to access your team workspaces, proposals, and grade standings.'}
            </p>

            {passwordResetDoneMsg && authModal === 'login' && (
              <div className="mb-4 p-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 text-xs leading-relaxed flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400" />
                <span>{passwordResetDoneMsg}</span>
              </div>
            )}

            {authModal === 'forgot' && resetSent ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10 text-center space-y-2">
                  <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center mx-auto">
                    <Mail className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                  </div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">Check your email</p>
                  <p className="text-xs text-emerald-800 dark:text-emerald-200/90 leading-relaxed">
                    We sent a password reset link to{' '}
                    <span className="font-semibold text-slate-900 dark:text-white">{resetSentTo || email}</span>.
                    Open the email and click the link to choose a new password.
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Didn&apos;t see it? Check your spam or junk folder.
                  </p>
                </div>

                {activeError && (
                  <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 text-xs leading-relaxed">
                    {activeError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={submitting || resendCooldown > 0}
                  onClick={() => void sendResetLink(resetSentTo || email)}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-full border border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-[#2a2a2d] dark:bg-[#0a0a0b] dark:text-white dark:hover:bg-[#1c1c1f] font-semibold text-xs disabled:opacity-55 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${submitting ? 'animate-spin' : ''}`} />
                  <span>
                    {submitting
                      ? 'Sending...'
                      : resendCooldown > 0
                        ? `Resend link in ${resendCooldown}s`
                        : 'Resend reset link'}
                  </span>
                </button>

                <div className="flex items-center justify-center gap-4 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      clearAuthError();
                      setLocalError(null);
                      setResetSent(false);
                    }}
                    className="text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    Use a different email
                  </button>
                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => openModal('login')}
                    className="text-sky-700 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                  >
                    Back to Log In
                  </button>
                </div>
              </div>
            ) : authModal === 'verify_confirm' ? (
              verifyingEmailLink ? (
                <div className="py-8 flex flex-col items-center justify-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                  <RefreshCw className="w-5 h-5 animate-spin text-emerald-700 dark:text-[#71d167]" />
                  <span>Verifying your GROUPWARE email link...</span>
                </div>
              ) : emailVerifySuccess ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10 text-center space-y-2">
                    <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-500/20 flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">Email verified</p>
                    <p className="text-xs text-emerald-800 dark:text-emerald-200/90 leading-relaxed">
                      Your GROUPWARE account is ready. Sign in below to open your classes and team workspaces.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openModal('login')}
                    className="w-full py-2.5 rounded-full bg-[#71d167] text-[#0a0a0b] font-bold text-sm hover:bg-[#5ec254] dark:hover:bg-[#80da77] shadow-[0_2px_0_#4aa735] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                  >
                    Continue to Log In
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 text-xs leading-relaxed">
                    {activeError || 'This verification link is invalid or has already been used.'}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      clearResetQueryParams();
                      openModal('login');
                    }}
                    className="w-full py-2.5 rounded-full bg-[#71d167] text-[#0a0a0b] font-bold text-sm hover:bg-[#5ec254] dark:hover:bg-[#80da77] shadow-[0_2px_0_#4aa735] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                  >
                    Log In to Resend Verification
                  </button>
                </div>
              )
            ) : authModal === 'reset_confirm' && verifyingResetCode ? (
              <div className="py-8 flex flex-col items-center justify-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                <RefreshCw className="w-5 h-5 animate-spin text-sky-700 dark:text-sky-400" />
                <span>Checking your password reset link...</span>
              </div>
            ) : authModal === 'reset_confirm' && !resetCodeEmail ? (
              <div className="space-y-4">
                <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 text-xs leading-relaxed">
                  {activeError || 'This password reset link is invalid or has expired.'}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    clearResetQueryParams();
                    setResetCode(null);
                    openModal('forgot');
                  }}
                  className="w-full py-2.5 rounded-full bg-[#71d167] text-[#0a0a0b] font-bold text-sm hover:bg-[#5ec254] dark:hover:bg-[#80da77] shadow-[0_2px_0_#4aa735] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
                >
                  Request a New Reset Link
                </button>
                <p className="text-center text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      clearResetQueryParams();
                      setResetCode(null);
                      openModal('login');
                    }}
                    className="text-sky-700 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                  >
                    Back to Log In
                  </button>
                </p>
              </div>
            ) : (
            <form onSubmit={handleEmailSubmit} className="space-y-4">
              {authModal === 'signup' && (
                <div>
                  <label
                    htmlFor="gw-fullname"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Full Name
                  </label>
                  <input
                    id="gw-fullname"
                    type="text"
                    required
                    maxLength={80}
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/15 dark:border-slate-700 dark:bg-[#0a0a0b] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-sky-400 dark:focus:ring-0 transition-colors"
                  />
                </div>
              )}

              {authModal !== 'reset_confirm' && (
              <div>
                <label
                  htmlFor="gw-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Email Address
                </label>
                <input
                  id="gw-email"
                  type="email"
                  required
                  maxLength={160}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/15 dark:border-slate-700 dark:bg-[#0a0a0b] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-sky-400 dark:focus:ring-0 transition-colors"
                />
              </div>
              )}

              {authModal !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="gw-password"
                      className="text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {authModal === 'reset_confirm' ? 'New Password' : 'Password'}
                    </label>
                    {authModal === 'login' && (
                      <button
                        type="button"
                        onClick={() => openModal('forgot')}
                        className="text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="gw-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={
                        authModal === 'signup' || authModal === 'reset_confirm'
                          ? 'new-password'
                          : 'current-password'
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        authModal === 'signup' || authModal === 'reset_confirm'
                          ? 'Minimum 6 characters'
                          : 'Enter your password'
                      }
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/15 dark:border-slate-700 dark:bg-[#0a0a0b] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-sky-400 dark:focus:ring-0 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {(authModal === 'signup' || authModal === 'reset_confirm') && password.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <div className="grid grid-cols-4 gap-1">
                        {[1, 2, 3, 4].map((level) => (
                          <div
                            key={level}
                            className={`h-1 rounded-full transition-colors ${
                              pwStrength.score >= level ? pwStrength.color : 'bg-slate-200 dark:bg-slate-800'
                            }`}
                          />
                        ))}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Strength: <span className="text-slate-800 dark:text-slate-200 font-medium">{pwStrength.label}</span>
                      </p>
                    </div>
                  )}
                </div>
              )}

              {(authModal === 'signup' || authModal === 'reset_confirm') && (
                <div>
                  <label
                    htmlFor="gw-confirm"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {authModal === 'reset_confirm' ? 'Confirm New Password' : 'Confirm Password'}
                  </label>
                  <div className="relative">
                    <input
                      id="gw-confirm"
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/15 dark:border-slate-700 dark:bg-[#0a0a0b] dark:text-white dark:placeholder:text-slate-500 dark:focus:border-sky-400 dark:focus:ring-0 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {authModal !== 'reset_confirm' && (
                <TurnstileWidget
                  siteKey={TURNSTILE_SITE_KEY}
                  resetKey={captchaResetKey}
                  theme={isDark ? 'dark' : 'light'}
                  onVerify={(token) => {
                    setCaptchaToken(token);
                    setLocalError((prev) =>
                      prev === 'Please complete the security check first.' ? null : prev,
                    );
                  }}
                  onExpire={() => setCaptchaToken(null)}
                  onError={(msg) => {
                    setCaptchaToken(null);
                    setLocalError(msg);
                  }}
                />
              )}

              {activeError && (
                <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 text-xs leading-relaxed space-y-1.5">
                  <p>{activeError}</p>
                  {authModal === 'login' && /incorrect email or password/i.test(activeError) && (
                    <button
                      type="button"
                      onClick={() => openModal('forgot')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      Reset your password
                    </button>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || (authModal !== 'reset_confirm' && !captchaToken)}
                className="w-full py-2.5 rounded-full bg-[#71d167] text-[#0a0a0b] font-bold text-sm hover:bg-[#5ec254] dark:hover:bg-[#80da77] shadow-[0_2px_0_#4aa735] active:translate-y-[1px] active:shadow-none disabled:opacity-60 disabled:shadow-none transition-all cursor-pointer"
              >
                {submitting
                  ? authModal === 'signup'
                    ? 'Creating Account...'
                    : authModal === 'forgot'
                      ? 'Sending Reset Link...'
                      : authModal === 'reset_confirm'
                        ? 'Updating Password...'
                        : 'Logging In...'
                  : authModal === 'signup'
                    ? 'Create Account'
                    : authModal === 'forgot'
                      ? 'Send Reset Link'
                      : authModal === 'reset_confirm'
                        ? 'Update Password'
                        : 'Log In'}
              </button>
            </form>
            )}

            {authModal !== 'forgot' && authModal !== 'reset_confirm' && authModal !== 'verify_confirm' && (
              <>
                <div className="relative my-5 flex items-center justify-center">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200 dark:border-[#202023]" />
                  </div>
                  <span className="relative bg-white dark:bg-[#141416] px-3 text-[11px] text-slate-500">
                    or continue with
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleGoogleContinue}
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-full border border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-[#2a2a2d] dark:bg-[#0a0a0b] dark:text-white dark:hover:bg-[#1c1c1f] font-semibold text-xs disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>{authModal === 'signup' ? 'Sign Up with Google' : 'Log In with Google'}</span>
                </button>
              </>
            )}

            {!(authModal === 'forgot' && resetSent) && authModal !== 'reset_confirm' && authModal !== 'verify_confirm' && (
            <p className="mt-5 text-center text-xs text-slate-600 dark:text-slate-400">
              {authModal === 'signup' ? (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => openModal('login')}
                    className="text-sky-700 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                  >
                    Log In
                  </button>
                </>
              ) : authModal === 'forgot' ? (
                <button
                  type="button"
                  onClick={() => openModal('login')}
                  className="text-sky-700 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                >
                  Back to Log In
                </button>
              ) : (
                <>
                  New to GROUPWARE?{' '}
                  <button
                    type="button"
                    onClick={() => openModal('signup')}
                    className="text-sky-700 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                  >
                    Create an account
                  </button>
                </>
              )}
            </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
