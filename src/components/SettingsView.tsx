import {
  ArrowLeftRight,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  LogOut,
  Mail,
  MessageSquare,
  Pencil,
  RefreshCw,
  Send,
  ShieldCheck,
  Unlink,
  User as UserIcon,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { Avatar } from './Avatar.tsx';

interface SettingsViewProps {
  activeMode: 'instructor' | 'student';
  isInstructorAccount: boolean;
  onSyncData: () => Promise<void>;
  onToast: (message: string) => void;
}

export function SettingsView({
  activeMode,
  isInstructorAccount,
  onSyncData,
  onToast,
}: SettingsViewProps) {
  const { user, profile, updateUserProfile, resetPassword, logOut } = useAuth();
  const canEditInstructorBio = Boolean(isInstructorAccount && activeMode === 'instructor');

  const [displayName, setDisplayName] = useState('');
  const [photoURL, setPhotoURL] = useState('');
  const [teaches, setTeaches] = useState('');
  const [bio, setBio] = useState('');
  const [studentAdvice, setStudentAdvice] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [smsDeadlinesEnabled, setSmsDeadlinesEnabled] = useState(false);

  const [savingSms, setSavingSms] = useState(false);
  const [smsSaved, setSmsSaved] = useState(false);
  const [smsError, setSmsError] = useState<string | null>(null);
  const [sendingTestSms, setSendingTestSms] = useState(false);
  const [testSmsFeedback, setTestSmsFeedback] = useState<string | null>(null);

  const [telegramBotUsername, setTelegramBotUsername] = useState<string | null>(null);
  const [telegramChatId, setTelegramChatId] = useState('');
  const [telegramUsername, setTelegramUsername] = useState('');
  const [telegramDeadlinesEnabled, setTelegramDeadlinesEnabled] = useState(false);
  const [checkingTelegramLink, setCheckingTelegramLink] = useState(false);
  const [savingTelegram, setSavingTelegram] = useState(false);
  const [telegramError, setTelegramError] = useState<string | null>(null);
  const [telegramFeedback, setTelegramFeedback] = useState<string | null>(null);
  const [sendingTestTelegram, setSendingTestTelegram] = useState(false);

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);

  const [savingInstructor, setSavingInstructor] = useState(false);
  const [instructorError, setInstructorError] = useState<string | null>(null);
  const [instructorSaved, setInstructorSaved] = useState(false);

  const [sendingReset, setSendingReset] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    setDisplayName(profile?.displayName || user?.displayName || '');
    setPhotoURL(profile?.photoURL || user?.photoURL || '');
    setTeaches(profile?.teaches || '');
    setBio(profile?.bio || '');
    setStudentAdvice(profile?.studentAdvice || '');
    setPhoneNumber(profile?.phoneNumber || '');
    setSmsDeadlinesEnabled(Boolean(profile?.smsDeadlinesEnabled));
    setTelegramChatId(profile?.telegramChatId || '');
    setTelegramUsername(profile?.telegramUsername || '');
    setTelegramDeadlinesEnabled(Boolean(profile?.telegramDeadlinesEnabled));
  }, [profile, user]);

  useEffect(() => {
    let active = true;
    fetch('/api/telegram/status')
      .then((res) => res.json())
      .then((data: { botUsername?: string | null }) => {
        if (active && data.botUsername) setTelegramBotUsername(data.botUsername);
      })
      .catch(() => {
        // Non-blocking status lookup
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      setProfileError('Display name cannot be empty.');
      return;
    }
    setProfileError(null);
    setProfileSaved(false);
    setSavingProfile(true);
    try {
      await updateUserProfile({
        displayName: cleanName.slice(0, 80),
        photoURL: photoURL.trim().slice(0, 500) || undefined,
      });
      setProfileSaved(true);
      onToast('Profile updated.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveInstructorBio = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEditInstructorBio) return;
    setInstructorError(null);
    setInstructorSaved(false);
    setSavingInstructor(true);
    try {
      await updateUserProfile({
        displayName: (displayName.trim() || profile?.displayName || user?.displayName || 'Instructor').slice(0, 80),
        teaches: teaches.trim().slice(0, 300) || undefined,
        bio: bio.trim().slice(0, 1000) || undefined,
        studentAdvice: studentAdvice.trim().slice(0, 2000) || undefined,
      });
      setInstructorSaved(true);
      onToast('Instructor profile updated.');
    } catch (err) {
      setInstructorError(err instanceof Error ? err.message : 'Unable to save instructor profile.');
    } finally {
      setSavingInstructor(false);
    }
  };

  const handleSendPasswordReset = async () => {
    const email = user?.email || profile?.email;
    if (!email) return;
    setResetError(null);
    setResetSent(false);
    setSendingReset(true);
    try {
      await resetPassword(email);
      setResetSent(true);
      onToast(`Password reset email sent to ${email}.`);
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Unable to send reset email.');
    } finally {
      setSendingReset(false);
    }
  };

  const handleVerifyTelegramLink = async () => {
    const linkCode = user?.uid || '';
    if (!linkCode) return;
    setTelegramError(null);
    setTelegramFeedback(null);
    setCheckingTelegramLink(true);
    try {
      const res = await fetch('/api/telegram/check-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ linkCode }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        provider?: string;
        linked?: boolean;
        chatId?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setTelegramError(data.error || 'Unable to verify Telegram connection.');
        return;
      }
      if (!data.linked || !data.chatId) {
        setTelegramError('No /start message found yet. Open the bot link, tap Start, then try again.');
        return;
      }
      await updateUserProfile({
        telegramChatId: data.chatId,
        telegramUsername: data.username || '',
        telegramDeadlinesEnabled: true,
      });
      setTelegramChatId(data.chatId);
      setTelegramUsername(data.username || '');
      setTelegramDeadlinesEnabled(true);
      const msg =
        data.provider === 'mock'
          ? 'Telegram connected in mock mode (add TELEGRAM_BOT_TOKEN & TELEGRAM_BOT_USERNAME for live delivery).'
          : `Connected to Telegram${data.username ? ` (@${data.username})` : ''}!`;
      setTelegramFeedback(msg);
      onToast(msg);
    } catch {
      setTelegramError('Unable to reach the Telegram server endpoint.');
    } finally {
      setCheckingTelegramLink(false);
    }
  };

  const handleToggleTelegramAlerts = async (enabled: boolean) => {
    setTelegramError(null);
    setTelegramFeedback(null);
    setSavingTelegram(true);
    try {
      await updateUserProfile({ telegramDeadlinesEnabled: enabled });
      setTelegramDeadlinesEnabled(enabled);
      onToast(enabled ? 'Telegram deadline alerts enabled.' : 'Telegram deadline alerts paused.');
    } catch (err) {
      setTelegramError(err instanceof Error ? err.message : 'Unable to update Telegram setting.');
    } finally {
      setSavingTelegram(false);
    }
  };

  const handleDisconnectTelegram = async () => {
    setTelegramError(null);
    setTelegramFeedback(null);
    setSavingTelegram(true);
    try {
      await updateUserProfile({
        telegramChatId: '',
        telegramUsername: '',
        telegramDeadlinesEnabled: false,
      });
      setTelegramChatId('');
      setTelegramUsername('');
      setTelegramDeadlinesEnabled(false);
      onToast('Telegram disconnected.');
    } catch (err) {
      setTelegramError(err instanceof Error ? err.message : 'Unable to disconnect Telegram.');
    } finally {
      setSavingTelegram(false);
    }
  };

  const handleSendTestTelegram = async () => {
    if (!telegramChatId) {
      setTelegramError('Connect your Telegram account first.');
      return;
    }
    setTelegramError(null);
    setTelegramFeedback(null);
    setSendingTestTelegram(true);
    try {
      const res = await fetch('/api/telegram/send-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId: telegramChatId,
          displayName: displayName.trim() || profile?.displayName || user?.displayName || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        provider?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setTelegramError(data.error || 'Unable to send test Telegram alert.');
        return;
      }
      const msg =
        data.provider === 'mock'
          ? 'Test Telegram alert simulated (mock mode — add TELEGRAM_BOT_TOKEN for real push alerts).'
          : 'Test Telegram alert sent! Check your Telegram app.';
      setTelegramFeedback(msg);
      onToast(msg);
    } catch {
      setTelegramError('Unable to reach the Telegram server endpoint.');
    } finally {
      setSendingTestTelegram(false);
    }
  };

  const handleSaveSmsSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSmsError(null);
    setSmsSaved(false);
    setTestSmsFeedback(null);
    const trimmed = phoneNumber.trim();
    if (smsDeadlinesEnabled && !trimmed) {
      setSmsError('Enter your phone number to enable SMS deadline reminders.');
      return;
    }
    setSavingSms(true);
    try {
      await updateUserProfile({
        phoneNumber: trimmed.slice(0, 24),
        smsDeadlinesEnabled,
      });
      setSmsSaved(true);
      onToast('SMS reminder preferences saved.');
    } catch (err) {
      setSmsError(err instanceof Error ? err.message : 'Unable to save SMS preferences.');
    } finally {
      setSavingSms(false);
    }
  };

  const handleSendTestSms = async () => {
    const trimmed = phoneNumber.trim();
    if (!trimmed) {
      setSmsError('Enter a phone number first (e.g. 0911223344 or +251911223344).');
      return;
    }
    setSmsError(null);
    setTestSmsFeedback(null);
    setSendingTestSms(true);
    try {
      const res = await fetch('/api/sms/send-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: trimmed,
          displayName: displayName.trim() || profile?.displayName || user?.displayName || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        provider?: string;
        to?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setSmsError(data.error || 'Unable to send test SMS.');
        return;
      }
      const modeNote =
        data.provider === 'mock'
          ? `Test SMS simulated for ${data.to || trimmed} (mock mode — add AFROMESSAGE_API_TOKEN to send real SMS).`
          : `Test SMS sent via AfroMessage to ${data.to || trimmed}.`;
      setTestSmsFeedback(modeNote);
      onToast(modeNote);
    } catch {
      setSmsError('Unable to reach the SMS server endpoint.');
    } finally {
      setSendingTestSms(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onSyncData();
      onToast('Workspace data refreshed.');
    } finally {
      setSyncing(false);
    }
  };

  const email = user?.email || profile?.email || '';
  const nextMode = activeMode === 'instructor' ? 'student' : 'instructor';

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Manage your profile, active role mode, and account security.
        </p>
      </div>

      {/* Profile Section */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 sm:p-6">
        <div className="flex items-center gap-2.5 mb-5">
          <UserIcon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Profile</h2>
        </div>

        <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
          <div className="flex items-center gap-4">
            <Avatar
              name={displayName || profile?.displayName || 'User'}
              src={photoURL.trim() || user?.photoURL || undefined}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {displayName || profile?.displayName || 'Authenticated User'}
              </p>
              <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{email}</span>
                {user?.emailVerified && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 shrink-0">
                    <CheckCircle2 className="w-3 h-3" />
                    Verified
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label
                htmlFor="settings-display-name"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Display Name
              </label>
              <input
                id="settings-display-name"
                type="text"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  setProfileSaved(false);
                }}
                maxLength={80}
                className={`w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none ${
                  activeMode === 'instructor' ? 'focus:border-sky-500' : 'focus:border-emerald-500'
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="settings-photo-url"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Photo URL <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="settings-photo-url"
                type="url"
                value={photoURL}
                onChange={(e) => {
                  setPhotoURL(e.target.value);
                  setProfileSaved(false);
                }}
                maxLength={500}
                placeholder="https://..."
                className={`w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none ${
                  activeMode === 'instructor' ? 'focus:border-sky-500' : 'focus:border-emerald-500'
                }`}
              />
            </div>
          </div>

          {profileError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{profileError}</p>
          )}
          {profileSaved && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">Profile saved.</p>
          )}

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={savingProfile}
              className={`px-4 py-2 text-xs font-semibold rounded-lg text-slate-950 disabled:opacity-60 transition-colors cursor-pointer ${
                activeMode === 'instructor'
                  ? 'bg-sky-500 hover:bg-sky-400'
                  : 'bg-emerald-500 hover:bg-emerald-400'
              }`}
            >
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </section>

      {/* Role Mode & Data Sync */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Active Role Mode</h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                  activeMode === 'instructor'
                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {activeMode === 'instructor' ? 'Instructor' : 'Student'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {activeMode === 'instructor'
                ? 'Showing only classes and workspaces you teach. Switch roles anytime from your profile menu.'
                : 'Showing only classes and teams you joined as a student. Switch roles anytime from your profile menu.'}
            </p>
          </div>
        </div>

        <div className="border-t border-slate-100 dark:border-[#202023] pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">Sync Workspace Data</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Refresh your classes, enrollments, and profile from the server.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={syncing}
            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeMode === 'instructor' ? 'hover:border-sky-500/50' : 'hover:border-emerald-500/50'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Refresh Data'}
          </button>
        </div>
      </section>

      {/* Instructor-Only Public Bio */}
      {canEditInstructorBio && (
        <section className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 sm:p-6">
          <div className="flex items-center gap-2.5 mb-1">
            <Pencil className="w-4 h-4 text-sky-500" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Instructor Profile
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
            Visible to students enrolled in your classes.
          </p>

          <form onSubmit={(e) => void handleSaveInstructorBio(e)} className="space-y-4">
            <div>
              <label
                htmlFor="settings-teaches"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Courses / Topics Taught
              </label>
              <input
                id="settings-teaches"
                type="text"
                value={teaches}
                onChange={(e) => {
                  setTeaches(e.target.value);
                  setInstructorSaved(false);
                }}
                maxLength={300}
                placeholder="e.g. Software Engineering, Database Systems"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div>
              <label
                htmlFor="settings-bio"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Biography
              </label>
              <textarea
                id="settings-bio"
                value={bio}
                onChange={(e) => {
                  setBio(e.target.value);
                  setInstructorSaved(false);
                }}
                rows={3}
                maxLength={1000}
                placeholder="Share a brief introduction with your students..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-y"
              />
            </div>

            <div>
              <label
                htmlFor="settings-advice"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Student Guidance &amp; Advice
              </label>
              <textarea
                id="settings-advice"
                value={studentAdvice}
                onChange={(e) => {
                  setStudentAdvice(e.target.value);
                  setInstructorSaved(false);
                }}
                rows={3}
                maxLength={2000}
                placeholder="Tips for teamwork, deadlines, and deliverable quality..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 resize-y"
              />
            </div>

            {instructorError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{instructorError}</p>
            )}
            {instructorSaved && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">Instructor profile saved.</p>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={savingInstructor}
                className="px-4 py-2 text-xs font-semibold rounded-full bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {savingInstructor ? 'Saving...' : 'Save Instructor Profile'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Telegram Bot Deadline Alerts (Free, Unlimited, No License) */}
      <section id="telegram-alerts" className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2.5">
              <Send className={`w-4 h-4 ${activeMode === 'instructor' ? 'text-sky-500' : 'text-emerald-500'}`} />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Telegram Deadline Alerts
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                Free · Instant
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Get instant push notifications on Telegram before class and task deadlines — no phone verification needed.
            </p>
          </div>
          {telegramChatId && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                activeMode === 'instructor'
                  ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {telegramUsername ? `@${telegramUsername}` : 'Connected'}
            </span>
          )}
        </div>

        {!telegramChatId ? (
          <div className="rounded-xl border border-slate-100 dark:border-[#202023] bg-slate-50/70 dark:bg-[#0a0a0b] p-4 space-y-3">
            <ol className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal list-inside">
              <li>
                Open the GROUPWARE bot in Telegram
                {telegramBotUsername ? (
                  <>
                    {' '}(<span className="font-mono">@{telegramBotUsername}</span>)
                  </>
                ) : null}{' '}
                and tap <strong>Start</strong>.
              </li>
              <li>Come back here and click <strong>Verify Connection</strong>.</li>
            </ol>
            <div className="flex flex-wrap items-center gap-2">
              {telegramBotUsername && user?.uid ? (
                <a
                  href={`https://t.me/${telegramBotUsername}?start=${encodeURIComponent(user.uid)}`}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-slate-950 transition-colors ${
                    activeMode === 'instructor'
                      ? 'bg-sky-500 hover:bg-sky-400'
                      : 'bg-emerald-500 hover:bg-emerald-400'
                  }`}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Connect Telegram
                </a>
              ) : null}
              <button
                type="button"
                onClick={() => void handleVerifyTelegramLink()}
                disabled={checkingTelegramLink}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] disabled:opacity-60 transition-colors cursor-pointer ${
                  activeMode === 'instructor' ? 'hover:border-sky-500/50' : 'hover:border-emerald-500/50'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {checkingTelegramLink ? 'Checking...' : 'Verify Connection'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-100 dark:border-[#202023] bg-slate-50/70 dark:bg-[#0a0a0b] p-4">
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={telegramDeadlinesEnabled}
                disabled={savingTelegram}
                onChange={(e) => void handleToggleTelegramAlerts(e.target.checked)}
                className={`w-4 h-4 rounded cursor-pointer ${
                  activeMode === 'instructor' ? 'accent-sky-500' : 'accent-emerald-500'
                }`}
              />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Send deadline reminders to Telegram
              </span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSendTestTelegram()}
                disabled={sendingTestTelegram}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg text-slate-950 disabled:opacity-60 transition-colors cursor-pointer ${
                  activeMode === 'instructor'
                    ? 'bg-sky-500 hover:bg-sky-400'
                    : 'bg-emerald-500 hover:bg-emerald-400'
                }`}
              >
                <Send className="w-3.5 h-3.5" />
                {sendingTestTelegram ? 'Sending...' : 'Send Test Alert'}
              </button>
              <button
                type="button"
                onClick={() => void handleDisconnectTelegram()}
                disabled={savingTelegram}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] disabled:opacity-60 transition-colors cursor-pointer ${
                  activeMode === 'instructor' ? 'hover:border-sky-500/50' : 'hover:border-emerald-500/50'
                }`}
              >
                <Unlink className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </div>
          </div>
        )}

        {telegramError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{telegramError}</p>
        )}
        {telegramFeedback && (
          <p className={`text-xs ${activeMode === 'instructor' ? 'text-sky-600 dark:text-sky-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
            {telegramFeedback}
          </p>
        )}
      </section>

      {/* SMS Deadline Reminders (AfroMessage) */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 sm:p-6">
        <div className="flex items-center gap-2.5 mb-1">
          <MessageSquare className="w-4 h-4 text-emerald-500" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            SMS Deadline Reminders
          </h2>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
          Receive short text reminders before class and task deadlines. Sent via AfroMessage
          (default sender: <span className="font-mono text-slate-700 dark:text-slate-300">AfroMessage</span> on trial accounts).
        </p>

        <form onSubmit={(e) => void handleSaveSmsSettings(e)} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4 items-end">
            <div>
              <label
                htmlFor="settings-phone"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Mobile Number
              </label>
              <input
                id="settings-phone"
                type="tel"
                value={phoneNumber}
                onChange={(e) => {
                  setPhoneNumber(e.target.value);
                  setSmsSaved(false);
                  setSmsError(null);
                  setTestSmsFeedback(null);
                }}
                maxLength={24}
                placeholder="0911223344 or +251911223344"
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <label className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50/70 dark:bg-[#0a0a0b] cursor-pointer">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Enable SMS deadline alerts
              </span>
              <input
                type="checkbox"
                checked={smsDeadlinesEnabled}
                onChange={(e) => {
                  setSmsDeadlinesEnabled(e.target.checked);
                  setSmsSaved(false);
                }}
                className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
              />
            </label>
          </div>

          <div className="rounded-xl border border-slate-100 dark:border-[#202023] bg-slate-50/70 dark:bg-[#0a0a0b] p-3 text-xs text-slate-600 dark:text-slate-400">
            <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400 mb-1">
              Preview · From: AfroMessage · 1 SMS segment (&le;160 chars)
            </p>
            <p className="font-mono text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
              GROUPWARE Reminder: &quot;Milestone 1&quot; for Internet programming is due 2026-12-31. Open your workspace to submit.
            </p>
          </div>

          {smsError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{smsError}</p>
          )}
          {smsSaved && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400">SMS preferences saved.</p>
          )}
          {testSmsFeedback && (
            <p className={`text-xs ${activeMode === 'instructor' ? 'text-sky-600 dark:text-sky-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
              {testSmsFeedback}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleSendTestSms()}
              disabled={sendingTestSms || !phoneNumber.trim()}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] disabled:opacity-60 transition-colors cursor-pointer ${
                activeMode === 'instructor' ? 'hover:border-sky-500/50' : 'hover:border-emerald-500/50'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              {sendingTestSms ? 'Sending...' : 'Send Test SMS'}
            </button>
            <button
              type="submit"
              disabled={savingSms}
              className={`px-4 py-2 text-xs font-semibold rounded-lg text-slate-950 disabled:opacity-60 transition-colors cursor-pointer ${
                activeMode === 'instructor'
                  ? 'bg-sky-500 hover:bg-sky-400'
                  : 'bg-emerald-500 hover:bg-emerald-400'
              }`}
            >
              {savingSms ? 'Saving...' : 'Save SMS Settings'}
            </button>
          </div>
        </form>
      </section>

      {/* Account & Security */}
      <section className="rounded-2xl border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Account &amp; Security</h2>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">Reset Password</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              We&apos;ll send a secure reset link to {email || 'your email'}.
            </p>
            {resetError && (
              <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">{resetError}</p>
            )}
            {resetSent && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1">
                Password reset email sent.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleSendPasswordReset()}
            disabled={sendingReset || !email}
            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-white dark:bg-[#141416] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1c1c1f] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeMode === 'instructor' ? 'hover:border-sky-500/50' : 'hover:border-emerald-500/50'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            {sendingReset ? 'Sending...' : 'Send Reset Email'}
          </button>
        </div>

        <div className="border-t border-slate-100 dark:border-[#202023] pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">Sign Out</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              End your current session on this device.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logOut()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </section>
    </div>
  );
}
