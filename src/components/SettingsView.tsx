import {
  ArrowLeftRight,
  CheckCircle2,
  KeyRound,
  LogOut,
  Mail,
  Pencil,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { Avatar } from './Avatar.tsx';

interface SettingsViewProps {
  activeMode: 'instructor' | 'student';
  isInstructorAccount: boolean;
  onSwitchMode: (mode: 'instructor' | 'student') => Promise<void>;
  onSyncData: () => Promise<void>;
  onToast: (message: string) => void;
}

export function SettingsView({
  activeMode,
  isInstructorAccount,
  onSwitchMode,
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
  }, [profile, user]);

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
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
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
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-[#2a2a2d] bg-slate-50 dark:bg-[#0a0a0b] text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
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
              className="px-4 py-2 text-xs font-semibold rounded-full bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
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
                ? 'Showing only classes and workspaces you teach.'
                : 'Showing only classes and teams you joined as a student.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onSwitchMode(nextMode)}
            className="px-4 py-2 text-xs font-semibold rounded-full border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1c1c1f] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {activeMode === 'instructor' ? 'Switch to Student Mode' : 'Switch to Instructor Mode'}
          </button>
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
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1c1c1f] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full border border-slate-200 dark:border-[#2a2a2d] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1c1c1f] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </section>
    </div>
  );
}
