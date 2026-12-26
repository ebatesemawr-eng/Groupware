import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Scale,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { calculateAssessment } from '../lib/assessmentMath.ts';
import type { AssessmentMemberInput, EquityCurve } from '../lib/types.ts';
import { GroupwareLogo } from './GroupwareLogo.tsx';

const HERO_BG = '/src/assets/images/students_collab_hero_1798296886358.jpg';
const REVIEW_PHOTO = '/src/assets/images/students_peer_review_1798296885919.jpg';

const PREVIEW_MEMBERS: AssessmentMemberInput[] = [
  {
    uid: 'preview_maya',
    displayName: 'Maya Chen',
    teamRole: 'lead',
    avatarUrl: '/src/assets/images/avatar_student_one_1798296215921.jpg',
    proposalsCreated: 5,
    proposalsCommitted: 4,
    proposalsRejected: 1,
    reviewsCast: 7,
    weightedImpact: 19,
  },
  {
    uid: 'preview_devon',
    displayName: 'Devon Park',
    teamRole: 'member',
    avatarUrl: '/src/assets/images/avatar_student_two_1798296216113.jpg',
    proposalsCreated: 3,
    proposalsCommitted: 2,
    proposalsRejected: 0,
    reviewsCast: 4,
    weightedImpact: 9,
  },
  {
    uid: 'preview_sam',
    displayName: 'Sam Brooks',
    teamRole: 'member',
    avatarUrl: '',
    proposalsCreated: 1,
    proposalsCommitted: 0,
    proposalsRejected: 1,
    reviewsCast: 1,
    weightedImpact: 1,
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
      'Every teammate receives a real-time alert to review the before-and-after diff and submit an immutable approve or request-changes vote.',
  },
  {
    number: '03.',
    title: 'Atomic Commit & Hash-Chained Ledger',
    description:
      'Once majority approval is reached, the system commits the revision atomically and logs a SHA-256 linked audit entry that cannot be deleted.',
  },
  {
    number: '04.',
    title: 'Automated Individual Marks',
    description:
      'Instructors set the total assignment marks and formula weights, and the backend computes reconciled individual grades for every student.',
  },
];

function getPasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: 'bg-slate-700' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-rose-500' };
  if (score === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500' };
  if (score === 3) return { score: 3, label: 'Good', color: 'bg-sky-400' };
  return { score: 4, label: 'Strong', color: 'bg-emerald-500' };
}

export function AuthScreen() {
  const {
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    resetPassword,
    authError,
    clearAuthError,
  } = useAuth();

  const [authModal, setAuthModal] = useState<null | 'login' | 'signup' | 'forgot'>(null);
  const [submitting, setSubmitting] = useState(false);
  const [heroFailed, setHeroFailed] = useState(false);
  const [reviewFailed, setReviewFailed] = useState(false);

  // Account creation & login form fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  // Pre-fill smart invite code when arriving via ?code=... link
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('code')?.trim().toUpperCase();
    if (codeParam && /^[A-Z0-9-]+$/.test(codeParam)) {
      setInviteCode(codeParam.slice(0, 32));
      localStorage.setItem('gw_pending_code', codeParam.slice(0, 32));
      setAuthModal('signup');
    }
  }, []);

  // Interactive preview controls for homepage assessment showcase
  const [previewMaxMarks, setPreviewMaxMarks] = useState(50);
  const [previewCurve, setPreviewCurve] = useState<EquityCurve>('linear');

  const previewReport = useMemo(
    () =>
      calculateAssessment(
        PREVIEW_MEMBERS,
        previewMaxMarks,
        { proposals: 40, commits: 25, reviews: 25, consistency: 10 },
        previewCurve,
      ),
    [previewMaxMarks, previewCurve],
  );

  const pwStrength = getPasswordStrength(password);

  const openModal = (mode: 'login' | 'signup' | 'forgot') => {
    clearAuthError();
    setLocalError(null);
    setResetSent(false);
    setAuthModal(mode);
  };

  const closeModal = () => {
    if (submitting) return;
    clearAuthError();
    setLocalError(null);
    setResetSent(false);
    setAuthModal(null);
  };

  const handleGoogleContinue = async () => {
    setLocalError(null);
    if (authModal === 'signup' && inviteCode.trim()) {
      localStorage.setItem('gw_pending_code', inviteCode.trim().toUpperCase());
    }
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setLocalError('Enter a valid email address.');
      return;
    }

    if (authModal === 'forgot') {
      setSubmitting(true);
      try {
        await resetPassword(email);
        setResetSent(true);
      } catch {
        // Displayed via authError
      } finally {
        setSubmitting(false);
      }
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
      if (inviteCode.trim()) {
        localStorage.setItem('gw_pending_code', inviteCode.trim().toUpperCase());
      } else {
        localStorage.removeItem('gw_pending_code');
      }
      setSubmitting(true);
      try {
        await signUpWithEmail({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          intendedRole: inviteCode.trim().toUpperCase().startsWith('TCH-') ? 'instructor' : 'student',
        });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!password) {
      setLocalError('Enter your password.');
      return;
    }
    setSubmitting(true);
    try {
      await signInWithEmail({ email: email.trim(), password });
    } finally {
      setSubmitting(false);
    }
  };

  const activeError = localError || authError;

  return (
    <div className="min-h-screen bg-[#070B12] text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones — Logo / 4 links / Separate Log In & Sign Up */}
      <header className="sticky top-0 z-40 h-16 px-5 sm:px-8 lg:px-12 border-b border-white/10 bg-[#070B12]/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
          >
            <GroupwareLogo size="md" />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm text-slate-300">
            <a
              href="#workflow"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <a
              href="#assessment"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Assessment
            </a>
            <a
              href="#security"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Security
            </a>
            <a
              href="#teams"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              For Teams
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openModal('login')}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-white/20 text-slate-100 hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => openModal('signup')}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-sky-400 text-slate-950 hover:bg-sky-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Sign Up
            </button>
          </div>
        </div>
      </header>

      {/* Full-Bleed Hero with Students Helping Each Other */}
      <section
        id="top"
        className="relative min-h-[82vh] flex flex-col justify-between overflow-hidden border-b border-slate-800/80"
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
          <div className="absolute inset-0 bg-gradient-to-br from-[#0B1526] via-[#070B12] to-[#0A1D1B]" />
        )}

        <div className="absolute inset-0 bg-gradient-to-r from-[#070B12]/92 via-[#070B12]/68 to-[#070B12]/38" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070B12] via-transparent to-[#070B12]/45" />

        <div className="relative z-10 max-w-7xl w-full mx-auto px-5 sm:px-8 lg:px-12 pt-20 pb-16 sm:pt-28 sm:pb-20 my-auto">
          <div className="max-w-2xl">
            <p className="text-xs font-mono text-sky-300 mb-4 tracking-wide">
              Academic Team Governance · Automated Assessment
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight text-white leading-[1.06] mb-6 [text-wrap:balance]">
              Every student&apos;s work, seen and graded fairly.
            </h1>
            <p className="text-base sm:text-lg text-slate-200/90 leading-relaxed mb-9 max-w-xl">
              Built for project teams that help each other succeed. GROUPWARE locks master
              deliverables behind majority peer approval, records a tamper-evident audit trail, and
              distributes individual marks automatically.
            </p>

            <div className="flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => openModal('signup')}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-lg bg-sky-400 text-slate-950 font-semibold text-sm hover:bg-sky-300 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Create Free Account</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openModal('login')}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-lg border border-white/25 bg-[#070B12]/55 backdrop-blur-sm text-white font-medium text-sm hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap"
              >
                Log In to Workspace
              </button>
            </div>
          </div>
        </div>

        <div className="relative z-10 border-t border-white/10 bg-[#070B12]/70 backdrop-blur-sm">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 py-5 grid sm:grid-cols-3 gap-6 text-sm">
            <div>
              <p className="font-medium text-white">Propose-Approve-Commit</p>
              <p className="text-xs text-slate-300/80 mt-0.5">
                Majority quorum required before any master change is saved.
              </p>
            </div>
            <div>
              <p className="font-medium text-white">SHA-256 Audit Ledger</p>
              <p className="text-xs text-slate-300/80 mt-0.5">
                Append-only hash chain verifies every contribution event.
              </p>
            </div>
            <div>
              <p className="font-medium text-white">Reconciled Auto-Grading</p>
              <p className="text-xs text-slate-300/80 mt-0.5">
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
              <p className="text-xs font-mono text-sky-400 mb-3">How It Works</p>
              <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white leading-[1.12] mb-4 [text-wrap:balance]">
                Collaboration stays supportive. Accountability stays automatic.
              </h2>
              <p className="text-sm sm:text-base text-slate-400 leading-relaxed mb-8">
                Instead of punishing honest teammates or relying on vague end-of-term surveys,
                GROUPWARE verifies every review, commit, and revision as students build together.
              </p>
            </div>

            <div className="relative rounded-xl overflow-hidden border border-slate-800/80 aspect-[4/3] bg-[#0E1522]">
              {!reviewFailed ? (
                <img
                  src={REVIEW_PHOTO}
                  alt="Two engineering students collaborating side by side to review system architecture on a laptop"
                  referrerPolicy="no-referrer"
                  onError={() => setReviewFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#0E1729] to-[#0A1F1C]">
                  <Users className="w-10 h-10 text-sky-400/60" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#070B12]/70 via-transparent to-transparent" />
              <p className="absolute bottom-3.5 left-4 right-4 text-xs text-slate-200 font-medium">
                Peer reviewers evaluate architecture changes together before commit.
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 flex flex-col justify-center divide-y divide-slate-800/90 border-t border-b border-slate-800/90">
            {WORKFLOW_STEPS.map((step) => (
              <div key={step.number} className="py-7 grid sm:grid-cols-12 gap-3 sm:gap-6 items-start">
                <span className="sm:col-span-2 font-mono text-sm text-sky-400 tabular-nums">
                  {step.number}
                </span>
                <div className="sm:col-span-10">
                  <h3 className="font-display text-lg font-semibold text-white mb-2">
                    {step.title}
                  </h3>
                  <p className="text-sm text-slate-400 leading-relaxed max-w-xl">
                    {step.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 02: Interactive Automated Assessment Preview */}
      <section
        id="assessment"
        className="border-t border-b border-slate-800/80 bg-[#0A0F1A] py-20 lg:py-24"
      >
        <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-5">
            <p className="text-xs font-mono text-emerald-400 mb-3">Live Formula Preview</p>
            <h2 className="font-display text-3xl font-semibold tracking-tight text-white leading-[1.14] mb-4 [text-wrap:balance]">
              Test how grades adjust in real time.
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed mb-8">
              Slide the total assignment marks or switch the equity distribution curve to preview
              how GROUPWARE calculates merit-based individual scores from audited activity.
            </p>

            <div className="space-y-6">
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="text-slate-300 font-medium">Maximum Assignment Marks</span>
                  <span className="font-mono tabular-nums text-sky-400 text-sm font-semibold">
                    {previewMaxMarks} marks
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={100}
                  step={5}
                  value={previewMaxMarks}
                  onChange={(e) => setPreviewMaxMarks(Number(e.target.value))}
                  className="w-full gw-slider"
                />
              </div>

              <div>
                <p className="text-xs text-slate-300 font-medium mb-2">Equity Distribution Curve</p>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#070B12] border border-slate-800">
                  {([
                    { id: 'linear', label: 'Linear Merit' },
                    { id: 'dampened', label: 'Dampened' },
                    { id: 'tiered', label: 'Tiered Floor' },
                  ] as const).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setPreviewCurve(mode.id)}
                      className={`flex-1 px-3 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        previewCurve === mode.id
                          ? 'bg-[#162033] text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="text-xs font-mono text-slate-400 pt-2 flex flex-wrap items-center gap-2">
                <span>Distributed: {previewReport.distributedTotal.toFixed(1)} / {previewMaxMarks}</span>
                <span aria-hidden="true">·</span>
                <span>Gini {previewReport.giniCoefficient.toFixed(2)}</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#070B12] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium text-slate-200">Sample Team Distribution</span>
              <span className="font-mono">40% Prop · 25% Commit · 25% Review · 10% Quality</span>
            </div>
            <div className="divide-y divide-slate-800/80">
              {previewReport.members.map((m) => (
                <div key={m.uid} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between text-sm mb-1.5">
                      <span className="font-medium text-white">{m.displayName}</span>
                      <span className="font-mono text-xs tabular-nums text-slate-300">
                        {m.contributionPercent.toFixed(1)}% share
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${
                          m.standing === 'leading'
                            ? 'bg-emerald-500'
                            : m.standing === 'below_baseline'
                              ? 'bg-amber-500'
                              : 'bg-sky-400'
                        }`}
                        style={{ width: `${Math.min(100, m.contributionPercent * 1.4)}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 font-mono tabular-nums">
                      {m.proposalsCreated} proposed · {m.proposalsCommitted} committed · {m.reviewsCast} reviews ·{' '}
                      <span
                        className={
                          m.standing === 'leading'
                            ? 'text-emerald-400'
                            : m.standing === 'below_baseline'
                              ? 'text-amber-400'
                              : 'text-sky-400'
                        }
                      >
                        {m.standing === 'leading'
                          ? 'Leading'
                          : m.standing === 'below_baseline'
                            ? 'Below Baseline'
                            : 'On Track'}
                      </span>
                    </p>
                  </div>
                  <div className="text-right shrink-0 sm:w-28 font-mono tabular-nums">
                    <span className="text-xl font-semibold text-white">
                      {m.roundedMark.toFixed(1)}
                    </span>
                    <span className="text-xs text-slate-500 ml-1">/ {previewMaxMarks}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 03: Security Foundations */}
      <section id="security" className="max-w-7xl w-full mx-auto px-5 sm:px-8 lg:px-12 py-20">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-mono text-sky-400 mb-3">Built on Firebase Security</p>
          <h2 className="font-display text-3xl font-semibold tracking-tight text-white [text-wrap:balance]">
            Protected from manipulation at the database layer.
          </h2>
        </div>

        <div className="grid md:grid-cols-3 border border-slate-800 rounded-xl bg-[#0A0F1A] divide-y md:divide-y-0 md:divide-x divide-slate-800">
          <div className="p-7">
            <Lock className="w-5 h-5 text-sky-400 mb-4" />
            <h3 className="font-display text-base font-semibold text-white mb-2">
              Private Profile Isolation
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Email addresses remain strictly isolated inside owner-only profile records and are
              never exposed to team roster or leaderboard queries.
            </p>
          </div>
          <div className="p-7">
            <ShieldCheck className="w-5 h-5 text-emerald-400 mb-4" />
            <h3 className="font-display text-base font-semibold text-white mb-2">
              One Immutable Vote Per Member
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Votes are keyed directly to each authenticated user ID and permanently locked once
              cast, eliminating duplicate voting or tampering.
            </p>
          </div>
          <div className="p-7">
            <Scale className="w-5 h-5 text-amber-400 mb-4" />
            <h3 className="font-display text-base font-semibold text-white mb-2">
              Append-Only Audit Trail
            </h3>
            <p className="text-sm text-slate-400 leading-relaxed">
              Firestore rules block updates and deletes on every audit log. Instructors can verify
              the complete SHA-256 hash chain with one click.
            </p>
          </div>
        </div>
      </section>

      {/* Section 04: Final CTA */}
      <section id="teams" className="border-t border-slate-800/80 bg-[#0A0F1A] py-20">
        <div className="max-w-3xl mx-auto px-5 sm:px-8 text-center">
          <div className="flex justify-center mb-6">
            <GroupwareLogo size="lg" showWordmark={false} />
          </div>
          <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white mb-4 [text-wrap:balance]">
            Ready to bring fair grading to your next group project?
          </h2>
          <p className="text-sm sm:text-base text-slate-400 leading-relaxed mb-8 max-w-xl mx-auto">
            Create a new governed workspace as an instructor or lead, or join your team using a
            secure invite code.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => openModal('signup')}
              className="px-6 py-3 rounded-lg bg-sky-400 text-slate-950 font-semibold text-sm hover:bg-sky-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              Sign Up Free
            </button>
            <button
              type="button"
              onClick={() => openModal('login')}
              className="px-6 py-3 rounded-lg border border-white/20 text-white font-medium text-sm hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              Log In
            </button>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-800/80 bg-[#070B12] py-8 px-5 sm:px-8 lg:px-12">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <GroupwareLogo size="sm" />
          <div className="flex items-center gap-6">
            <a href="#workflow" className="hover:text-slate-300 transition-colors">Workflow</a>
            <a href="#assessment" className="hover:text-slate-300 transition-colors">Assessment</a>
            <a href="#security" className="hover:text-slate-300 transition-colors">Security</a>
          </div>
          <span>GROUPWARE · Fair Team Governance</span>
        </div>
      </footer>

      {/* Dedicated Professional Sign Up / Log In / Forgot Password Modal */}
      {authModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto"
          onClick={closeModal}
        >
          <div
            className="w-full max-w-md my-auto rounded-xl border border-slate-700/80 bg-[#0E1522] p-6 sm:p-7 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-5">
              <GroupwareLogo size="sm" />
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close authentication modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {authModal !== 'forgot' && (
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#070B12] border border-slate-800 mb-5">
                <button
                  type="button"
                  onClick={() => openModal('login')}
                  className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    authModal === 'login'
                      ? 'bg-[#1A2538] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Log In
                </button>
                <button
                  type="button"
                  onClick={() => openModal('signup')}
                  className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    authModal === 'signup'
                      ? 'bg-[#1A2538] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Sign Up
                </button>
              </div>
            )}

            <h2 className="font-display text-2xl font-semibold text-white mb-1.5">
              {authModal === 'signup'
                ? 'Create your account'
                : authModal === 'forgot'
                  ? 'Reset your password'
                  : 'Welcome back'}
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed mb-5">
              {authModal === 'signup'
                ? 'Enter your details below to create your GROUPWARE account.'
                : authModal === 'forgot'
                  ? 'Enter your email address and we will send a password reset link.'
                  : 'Log in to access your team workspaces, proposals, and grade standings.'}
            </p>

            <form onSubmit={handleEmailSubmit} className="space-y-4">
              {authModal === 'signup' && (
                <>
                  <div>
                    <label
                      htmlFor="gw-fullname"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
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
                      placeholder="Alex Rivera"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-700 bg-[#070B12] text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400 transition-colors"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="gw-invite-code"
                        className="text-xs font-medium text-slate-300"
                      >
                        Invite Code <span className="text-slate-500 font-normal">(optional)</span>
                      </label>
                      {inviteCode.trim() && (
                        <span className="text-[11px] font-mono text-sky-400">
                          {inviteCode.trim().toUpperCase().startsWith('TCH-')
                            ? 'Teacher Invite'
                            : inviteCode.trim().toUpperCase().startsWith('GRP-')
                              ? 'Team Join Code'
                              : inviteCode.trim().toUpperCase().startsWith('CLS-')
                                ? 'Class Code'
                                : 'Auto-Detect'}
                        </span>
                      )}
                    </div>
                    <input
                      id="gw-invite-code"
                      type="text"
                      maxLength={32}
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                      placeholder="TCH-XXXXX, CLS-XXXXX, or GRP-XXXXX"
                      className="w-full px-3.5 py-2.5 text-sm font-mono uppercase rounded-lg border border-slate-700 bg-[#070B12] text-white placeholder:text-slate-500 placeholder:normal-case focus:outline-none focus:border-sky-400 transition-colors"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Leave blank to register as a student and join classes anytime later.
                    </p>
                  </div>
                </>
              )}

              <div>
                <label
                  htmlFor="gw-email"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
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
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-700 bg-[#070B12] text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400 transition-colors"
                />
              </div>

              {authModal !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="gw-password"
                      className="text-xs font-medium text-slate-300"
                    >
                      Password
                    </label>
                    {authModal === 'login' && (
                      <button
                        type="button"
                        onClick={() => openModal('forgot')}
                        className="text-[11px] text-sky-400 hover:underline cursor-pointer"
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
                      autoComplete={authModal === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={authModal === 'signup' ? 'Minimum 6 characters' : 'Enter your password'}
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-lg border border-slate-700 bg-[#070B12] text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {authModal === 'signup' && password.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <div className="grid grid-cols-4 gap-1">
                        {[1, 2, 3, 4].map((level) => (
                          <div
                            key={level}
                            className={`h-1 rounded-full transition-colors ${
                              pwStrength.score >= level ? pwStrength.color : 'bg-slate-800'
                            }`}
                          />
                        ))}
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Strength: <span className="text-slate-200 font-medium">{pwStrength.label}</span>
                      </p>
                    </div>
                  )}
                </div>
              )}

              {authModal === 'signup' && (
                <div>
                  <label
                    htmlFor="gw-confirm"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Confirm Password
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
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-lg border border-slate-700 bg-[#070B12] text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {activeError && (
                <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-300 leading-relaxed">
                  {activeError}
                </div>
              )}

              {resetSent && authModal === 'forgot' && (
                <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-300 leading-relaxed">
                  Password reset link sent to {email}. Check your inbox and spam folder.
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-lg bg-sky-400 text-slate-950 font-semibold text-sm hover:bg-sky-300 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting
                  ? authModal === 'signup'
                    ? 'Creating Account...'
                    : authModal === 'forgot'
                      ? 'Sending Reset Link...'
                      : 'Logging In...'
                  : authModal === 'signup'
                    ? 'Create Account'
                    : authModal === 'forgot'
                      ? 'Send Reset Link'
                      : 'Log In'}
              </button>
            </form>

            {authModal !== 'forgot' && (
              <>
                <div className="relative my-5 flex items-center justify-center">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-800" />
                  </div>
                  <span className="relative bg-[#0E1522] px-3 text-[11px] text-slate-500">
                    or continue with
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleGoogleContinue}
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-3 px-4 py-2.5 rounded-lg border border-slate-700 bg-[#070B12] text-white font-medium text-xs hover:bg-slate-800/80 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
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

            <p className="mt-5 text-center text-xs text-slate-400">
              {authModal === 'signup' ? (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => openModal('login')}
                    className="text-sky-400 hover:underline font-medium cursor-pointer"
                  >
                    Log In
                  </button>
                </>
              ) : authModal === 'forgot' ? (
                <button
                  type="button"
                  onClick={() => openModal('login')}
                  className="text-sky-400 hover:underline font-medium cursor-pointer"
                >
                  Back to Log In
                </button>
              ) : (
                <>
                  New to GROUPWARE?{' '}
                  <button
                    type="button"
                    onClick={() => openModal('signup')}
                    className="text-sky-400 hover:underline font-medium cursor-pointer"
                  >
                    Create an account
                  </button>
                </>
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
