import {
  applyActionCode,
  browserSessionPersistence,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  inMemoryPersistence,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { auth, db, GLOBAL_ADMIN_EMAIL, googleProvider } from '../lib/firebase.ts';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors.ts';
import type { UserProfile } from '../lib/types.ts';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  isGlobalAdmin: boolean;
  isInstructorAccount: boolean;
  activeMode: 'student' | 'instructor';
  setUserRoleMode: (mode: 'student' | 'instructor', options?: { markSelected?: boolean; elevateRole?: boolean }) => Promise<void>;
  authError: string | null;
  clearAuthError: () => void;
  updateUserProfile: (fields: {
    displayName?: string;
    photoURL?: string;
    bio?: string;
    teaches?: string;
    studentAdvice?: string;
    phoneNumber?: string;
    smsDeadlinesEnabled?: boolean;
    telegramChatId?: string;
    telegramUsername?: string;
    telegramDeadlinesEnabled?: boolean;
  }) => Promise<void>;
  refreshProfile: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signUpWithEmail: (input: {
    fullName: string;
    email: string;
    password: string;
    intendedRole?: 'student' | 'instructor';
  }) => Promise<boolean>;
  signInWithEmail: (input: { email: string; password: string }) => Promise<boolean>;
  resetPassword: (email: string) => Promise<void>;
  verifyPasswordReset: (code: string) => Promise<string>;
  confirmNewPassword: (code: string, newPassword: string) => Promise<void>;
  applyEmailVerification: (code: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshUserSession: () => Promise<boolean>;
  logOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isDbTimeoutError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  return msg.includes('DB_TIMEOUT') || (code === 'auth/internal-error' && /timeout|db/i.test(msg));
}

function isFirestoreOfflineError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  return (
    code === 'unavailable' ||
    /client is offline|could not reach cloud firestore|failed to get document because the client is offline/i.test(msg)
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveSavedRoleMode(uid: string, fallbackRole?: 'student' | 'instructor'): 'student' | 'instructor' {
  try {
    const savedMode = localStorage.getItem(`gw_active_mode_${uid}`);
    if (savedMode === 'instructor' || savedMode === 'student') return savedMode;
    const intended = localStorage.getItem(`gw_intended_role_${uid}`);
    if (intended === 'instructor') return 'instructor';
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return fallbackRole === 'instructor' ? 'instructor' : 'student';
}

function buildFallbackProfile(nextUser: User): UserProfile {
  return {
    uid: nextUser.uid,
    displayName: (nextUser.displayName || nextUser.email?.split('@')[0] || 'Student').slice(0, 80),
    email: (nextUser.email || '').slice(0, 160),
    photoURL: nextUser.photoURL || undefined,
    globalRole: 'student',
  };
}

function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  if (isDbTimeoutError(error)) {
    return 'Browser storage timed out while saving your sign-in session. Refresh the page and try again, or clear site data for this site.';
  }
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled yet. Enable it in Firebase Console → Authentication → Sign-in method → Email/Password, or use Google below.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Log In instead.';
    case 'auth/invalid-email':
      return 'Enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Try again or reset your password.';
    case 'auth/expired-action-code':
      return 'This verification or password reset link has expired. Please request a new one.';
    case 'auth/invalid-action-code':
      return 'This verification or password reset link is invalid or has already been used. Please request a new one.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing.';
    default: {
      const msg = error instanceof Error ? error.message : 'Authentication failed. Please try again.';
      return msg.replace(/^Firebase:\s*/i, '');
    }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeMode, setActiveMode] = useState<'student' | 'instructor'>('student');
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [, setAuthRevision] = useState(0);

  const applyOfflineFallback = (nextUser: User) => {
    setProfile(buildFallbackProfile(nextUser));
    setActiveMode(resolveSavedRoleMode(nextUser.uid));
    setAuthError('Unable to reach Cloud Firestore right now. Check your network connection and click Retry.');
  };

  const syncUserProfile = async (nextUser: User) => {
    if (!nextUser.emailVerified) {
      // Firestore rules require verified email before writing profile docs
      setProfile(buildFallbackProfile(nextUser));
      return;
    }

    const userPath = `users/${nextUser.uid}`;
    const ref = doc(db, 'users', nextUser.uid);

    let snap;
    try {
      snap = await getDoc(ref);
    } catch (firstErr) {
      if (isFirestoreOfflineError(firstErr)) {
        await sleep(1200);
        try {
          snap = await getDoc(ref);
        } catch (retryErr) {
          if (isFirestoreOfflineError(retryErr)) {
            applyOfflineFallback(nextUser);
            return;
          }
          handleFirestoreError(retryErr, OperationType.GET, userPath);
        }
      } else {
        handleFirestoreError(firstErr, OperationType.GET, userPath);
      }
    }

    setAuthError(null);

    if (!snap.exists()) {
      const newProfile: Record<string, unknown> = {
        uid: nextUser.uid,
        displayName: (nextUser.displayName || nextUser.email?.split('@')[0] || 'Student').slice(0, 80),
        email: (nextUser.email || '').slice(0, 160),
        globalRole: 'student',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (nextUser.photoURL) {
        newProfile.photoURL = nextUser.photoURL.slice(0, 500);
      }
      try {
        await setDoc(ref, newProfile);
      } catch (error) {
        if (isFirestoreOfflineError(error)) {
          applyOfflineFallback(nextUser);
          return;
        }
        handleFirestoreError(error, OperationType.CREATE, userPath);
      }
      const resolvedMode = resolveSavedRoleMode(nextUser.uid);
      setActiveMode(resolvedMode);
      setProfile({
        uid: nextUser.uid,
        displayName: String(newProfile.displayName),
        email: String(newProfile.email),
        photoURL: nextUser.photoURL || undefined,
        globalRole: 'student',
      });
    } else {
      const data = snap.data() as UserProfile;
      setProfile(data);
      const savedMode = localStorage.getItem(`gw_active_mode_${nextUser.uid}`);
      const resolvedMode: 'student' | 'instructor' =
        data.activeRoleMode === 'instructor' || data.activeRoleMode === 'student'
          ? data.activeRoleMode
          : savedMode === 'instructor' || savedMode === 'student'
            ? savedMode
            : data.globalRole === 'instructor'
              ? 'instructor'
              : 'student';
      setActiveMode(resolvedMode);
      localStorage.setItem(`gw_active_mode_${nextUser.uid}`, resolvedMode);
      const cleanName = (nextUser.displayName || data.displayName || 'Student').slice(0, 80);
      const cleanPhoto = nextUser.photoURL?.slice(0, 500) || '';
      // Only auto-seed photoURL from auth provider when the user has never explicitly set or cleared it
      const shouldSeedPhoto = data.photoURL === undefined && Boolean(cleanPhoto);
      if (cleanName !== data.displayName || shouldSeedPhoto) {
        try {
          await updateDoc(ref, {
            displayName: cleanName,
            ...(shouldSeedPhoto ? { photoURL: cleanPhoto } : {}),
            updatedAt: serverTimestamp(),
          });
          if (shouldSeedPhoto) {
            setProfile((prev) => (prev ? { ...prev, displayName: cleanName, photoURL: cleanPhoto } : prev));
          }
        } catch (error) {
          if (!isFirestoreOfflineError(error)) {
            handleFirestoreError(error, OperationType.UPDATE, userPath);
          }
        }
      }
    }
  };

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      setAuthError(null);
      setFatalError(null);
      if (!nextUser) {
        setProfile(null);
        setActiveMode('student');
        setAuthReady(true);
        return;
      }

      try {
        await syncUserProfile(nextUser);
      } catch (error) {
        if (!active) return;
        if (isFirestoreOfflineError(error)) {
          applyOfflineFallback(nextUser);
        } else {
          setFatalError(error instanceof Error ? error : new Error(String(error)));
        }
      } finally {
        if (active) setAuthReady(true);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      const current = auth.currentUser;
      if (current?.emailVerified) {
        void syncUserProfile(current).catch(() => undefined);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  // Keep profile synced live so Telegram linking flips to Connected automatically
  useEffect(() => {
    if (!user || !user.emailVerified) return;
    const unsub = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      () => {
        // Non-blocking live sync fallback
      },
    );
    return () => unsub();
  }, [user?.uid, user?.emailVerified]);

  const clearAuthError = () => setAuthError(null);

  const retryWithFallbackPersistence = async <T,>(action: () => Promise<T>): Promise<T> => {
    try {
      return await action();
    } catch (error) {
      if (!isDbTimeoutError(error)) throw error;
      try {
        await setPersistence(auth, browserSessionPersistence);
        return await action();
      } catch (sessionError) {
        if (!isDbTimeoutError(sessionError)) throw sessionError;
        await setPersistence(auth, inMemoryPersistence);
        return await action();
      }
    }
  };

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await retryWithFallbackPersistence(() => signInWithPopup(auth, googleProvider));
    } catch (error) {
      setAuthError(formatFirebaseAuthError(error));
    }
  };

  const signUpWithEmail = async (input: {
    fullName: string;
    email: string;
    password: string;
    intendedRole?: 'student' | 'instructor';
  }): Promise<boolean> => {
    setAuthError(null);
    try {
      const cred = await retryWithFallbackPersistence(() =>
        createUserWithEmailAndPassword(auth, input.email.trim(), input.password),
      );
      const cleanName = input.fullName.trim().slice(0, 80);
      await updateProfile(cred.user, { displayName: cleanName });
      if (input.intendedRole) {
        localStorage.setItem(`gw_intended_role_${cred.user.uid}`, input.intendedRole);
      }
      setUser(cred.user);
      setAuthRevision((r) => r + 1);
      setProfile({
        uid: cred.user.uid,
        displayName: cleanName,
        email: (cred.user.email || input.email).trim().slice(0, 160),
        globalRole: 'student',
      });
      try {
        await sendEmailVerification(cred.user, {
          url: window.location.origin,
          handleCodeInApp: false,
        });
      } catch (sendErr) {
        setAuthError(
          `Account created, but sending the verification email failed (${formatFirebaseAuthError(sendErr)}). Click Resend Verification Email below.`,
        );
      }
      return true;
    } catch (error) {
      setAuthError(formatFirebaseAuthError(error));
      return false;
    }
  };

  const signInWithEmail = async (input: { email: string; password: string }): Promise<boolean> => {
    setAuthError(null);
    try {
      await retryWithFallbackPersistence(() =>
        signInWithEmailAndPassword(auth, input.email.trim(), input.password),
      );
      return true;
    } catch (error) {
      setAuthError(formatFirebaseAuthError(error));
      return false;
    }
  };

  const resetPassword = async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim(), {
        url: window.location.origin,
        handleCodeInApp: false,
      });
    } catch (error) {
      const friendly = formatFirebaseAuthError(error);
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const verifyPasswordReset = async (code: string): Promise<string> => {
    setAuthError(null);
    try {
      return await verifyPasswordResetCode(auth, code);
    } catch (error) {
      const friendly = formatFirebaseAuthError(error);
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const confirmNewPassword = async (code: string, newPassword: string) => {
    setAuthError(null);
    try {
      await confirmPasswordReset(auth, code, newPassword);
    } catch (error) {
      const friendly = formatFirebaseAuthError(error);
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const applyEmailVerification = async (code: string) => {
    setAuthError(null);
    try {
      await applyActionCode(auth, code);
      if (auth.currentUser) {
        await auth.currentUser.reload();
        if (auth.currentUser.emailVerified) {
          await auth.currentUser.getIdToken(true);
          await syncUserProfile(auth.currentUser);
        }
        setUser(auth.currentUser);
        setAuthRevision((r) => r + 1);
      }
    } catch (error) {
      const friendly = formatFirebaseAuthError(error);
      setAuthError(friendly);
      throw new Error(friendly);
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) return;
    setAuthError(null);
    await sendEmailVerification(auth.currentUser, {
      url: window.location.origin,
      handleCodeInApp: false,
    });
  };

  const refreshUserSession = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    if (refreshed?.emailVerified) {
      await refreshed.getIdToken(true);
      await syncUserProfile(refreshed);
      setUser(refreshed);
      setAuthRevision((r) => r + 1);
      return true;
    }
    setUser(refreshed);
    setAuthRevision((r) => r + 1);
    return false;
  };

  const logOut = async () => {
    setAuthError(null);
    await signOut(auth);
  };

  const isGlobalAdmin = Boolean(
    user?.emailVerified && user.email?.toLowerCase() === GLOBAL_ADMIN_EMAIL.toLowerCase(),
  );

  const isInstructorAccount = Boolean(isGlobalAdmin || profile?.globalRole === 'instructor');

  const setUserRoleMode = async (
    mode: 'student' | 'instructor',
    options?: { markSelected?: boolean; elevateRole?: boolean },
  ) => {
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.emailVerified) return;

    const markSelected = options?.markSelected ?? true;
    const shouldElevate = options?.elevateRole ?? mode === 'instructor';

    setActiveMode(mode);
    localStorage.setItem(`gw_active_mode_${activeUser.uid}`, mode);
    if (markSelected) {
      localStorage.setItem(`gw_role_chosen_${activeUser.uid}`, 'true');
    }

    const nextGlobalRole =
      shouldElevate && mode === 'instructor'
        ? 'instructor'
        : profile?.globalRole === 'instructor'
          ? 'instructor'
          : 'student';

    setProfile((prev) =>
      prev
        ? {
            ...prev,
            globalRole: nextGlobalRole,
            activeRoleMode: mode,
            roleSelected: markSelected ? true : prev.roleSelected,
          }
        : prev,
    );

    const userPath = `users/${activeUser.uid}`;
    try {
      const payload: Record<string, unknown> = {
        activeRoleMode: mode,
        ...(markSelected ? { roleSelected: true } : {}),
        ...(shouldElevate && mode === 'instructor' && profile?.globalRole !== 'instructor'
          ? { globalRole: 'instructor' }
          : {}),
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, userPath), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  };

  const updateUserProfile = async (fields: {
    displayName?: string;
    photoURL?: string;
    bio?: string;
    teaches?: string;
    studentAdvice?: string;
    phoneNumber?: string;
    smsDeadlinesEnabled?: boolean;
    telegramChatId?: string;
    telegramUsername?: string;
    telegramDeadlinesEnabled?: boolean;
  }) => {
    const activeUser = auth.currentUser;
    if (!activeUser || !activeUser.emailVerified) return;

    const isInstructor = Boolean(isGlobalAdmin || profile?.globalRole === 'instructor');
    const editingBioFields =
      fields.bio !== undefined ||
      fields.teaches !== undefined ||
      fields.studentAdvice !== undefined;
    if (editingBioFields && !isInstructor) {
      throw new Error('Only instructors can edit bio, courses taught, and student guidance.');
    }

    const authUpdates: { displayName?: string; photoURL?: string } = {};
    if (fields.displayName !== undefined && fields.displayName.trim()) {
      authUpdates.displayName = fields.displayName.trim().slice(0, 80);
    }
    if (fields.photoURL !== undefined) {
      authUpdates.photoURL = fields.photoURL.trim().slice(0, 500);
    }
    if (Object.keys(authUpdates).length > 0) {
      await updateProfile(activeUser, authUpdates).catch(() => {});
    }

    const userPath = `users/${activeUser.uid}`;
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (fields.displayName !== undefined) payload.displayName = fields.displayName.trim().slice(0, 80);
    if (fields.photoURL !== undefined) payload.photoURL = fields.photoURL.trim().slice(0, 500);
    if (fields.phoneNumber !== undefined) payload.phoneNumber = fields.phoneNumber.trim().slice(0, 24);
    if (fields.smsDeadlinesEnabled !== undefined) payload.smsDeadlinesEnabled = Boolean(fields.smsDeadlinesEnabled);
    if (fields.telegramChatId !== undefined) payload.telegramChatId = fields.telegramChatId.trim().slice(0, 64);
    if (fields.telegramUsername !== undefined) payload.telegramUsername = fields.telegramUsername.trim().slice(0, 64);
    if (fields.telegramDeadlinesEnabled !== undefined) payload.telegramDeadlinesEnabled = Boolean(fields.telegramDeadlinesEnabled);
    if (isInstructor) {
      if (fields.bio !== undefined) payload.bio = fields.bio.trim().slice(0, 1000);
      if (fields.teaches !== undefined) payload.teaches = fields.teaches.trim().slice(0, 300);
      if (fields.studentAdvice !== undefined) payload.studentAdvice = fields.studentAdvice.trim().slice(0, 2000);
    }

    try {
      await updateDoc(doc(db, userPath), payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }

    if (isInstructor) {
      const teacherRef = doc(db, 'teacherProfiles', activeUser.uid);
      const teacherPayload: Record<string, unknown> = {
        uid: activeUser.uid,
        displayName: (fields.displayName ?? profile?.displayName ?? activeUser.displayName ?? 'Instructor').trim().slice(0, 80),
        updatedAt: serverTimestamp(),
      };
      const effectivePhoto = fields.photoURL !== undefined ? fields.photoURL : (profile?.photoURL ?? activeUser.photoURL);
      if (effectivePhoto !== undefined && effectivePhoto !== null) {
        teacherPayload.photoURL = effectivePhoto.trim().slice(0, 500);
      }
      const effectiveTeaches = fields.teaches ?? profile?.teaches;
      if (effectiveTeaches !== undefined) teacherPayload.teaches = effectiveTeaches.trim().slice(0, 300);
      const effectiveBio = fields.bio ?? profile?.bio;
      if (effectiveBio !== undefined) teacherPayload.bio = effectiveBio.trim().slice(0, 1000);
      const effectiveAdvice = fields.studentAdvice ?? profile?.studentAdvice;
      if (effectiveAdvice !== undefined) teacherPayload.studentAdvice = effectiveAdvice.trim().slice(0, 2000);

      try {
        await setDoc(teacherRef, teacherPayload, { merge: true });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `teacherProfiles/${activeUser.uid}`);
      }
    }

    const appliedFields = isInstructor
      ? fields
      : {
          ...(fields.displayName !== undefined ? { displayName: fields.displayName } : {}),
          ...(fields.photoURL !== undefined ? { photoURL: fields.photoURL } : {}),
          ...(fields.phoneNumber !== undefined ? { phoneNumber: fields.phoneNumber } : {}),
          ...(fields.smsDeadlinesEnabled !== undefined ? { smsDeadlinesEnabled: fields.smsDeadlinesEnabled } : {}),
          ...(fields.telegramChatId !== undefined ? { telegramChatId: fields.telegramChatId } : {}),
          ...(fields.telegramUsername !== undefined ? { telegramUsername: fields.telegramUsername } : {}),
          ...(fields.telegramDeadlinesEnabled !== undefined ? { telegramDeadlinesEnabled: fields.telegramDeadlinesEnabled } : {}),
        };
    setProfile((prev) => (prev ? { ...prev, ...appliedFields } : prev));
  };

  const refreshProfile = async () => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) return;
    await syncUserProfile(auth.currentUser);
  };

  if (fatalError) {
    throw fatalError;
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        isGlobalAdmin,
        isInstructorAccount,
        activeMode,
        setUserRoleMode,
        authError,
        clearAuthError,
        updateUserProfile,
        refreshProfile,
        signInWithGoogle,
        signUpWithEmail,
        signInWithEmail,
        resetPassword,
        verifyPasswordReset,
        confirmNewPassword,
        applyEmailVerification,
        resendVerificationEmail,
        refreshUserSession,
        logOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
