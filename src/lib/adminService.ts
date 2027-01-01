import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from './firebase.ts';
import type { ClassRecord, GlobalRole, TeacherProfile, UserProfile, Workspace } from './types.ts';

export interface TeacherInviteCode {
  code: string;
  role: 'instructor';
  label: string;
  maxUses: number;
  usedCount: number;
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
}

export interface AdminSystemStatus {
  apiOk: boolean;
  service: string;
  checkedAt: string;
  telegramMode: string;
  telegramConfigured: boolean;
  telegramBotUsername: string | null;
}

export interface AdminDashboardSnapshot {
  users: UserProfile[];
  classes: ClassRecord[];
  workspaces: Workspace[];
  inviteCodes: TeacherInviteCode[];
  teacherProfiles: TeacherProfile[];
  errors: Record<string, string>;
  permissionDenied: boolean;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateTeacherInviteCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `TCH-${suffix}`;
}

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

function isPermissionDeniedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code || '';
  const message = (error as { message?: string }).message || '';
  return code === 'permission-denied' || /insufficient permissions/i.test(message);
}

function extractErrorMessage(error: unknown): string {
  if (isPermissionDeniedError(error)) {
    return 'Permission denied by Firestore security rules.';
  }
  return error instanceof Error ? error.message : 'Unable to load records.';
}

export async function fetchAdminDashboardData(): Promise<AdminDashboardSnapshot> {
  const errors: Record<string, string> = {};
  let permissionDenied = false;

  const safeFetch = async <T,>(key: string, loader: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await loader();
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        permissionDenied = true;
      }
      errors[key] = extractErrorMessage(error);
      return [];
    }
  };

  const [users, classes, workspaces, inviteCodes, teacherProfiles] = await Promise.all([
    safeFetch<UserProfile>('users', async () => {
      const snap = await getDocs(query(collection(db, 'users'), limit(200)));
      return snap.docs.map((d) => ({ ...(d.data() as UserProfile), uid: d.id }));
    }),
    safeFetch<ClassRecord>('classes', async () => {
      const snap = await getDocs(query(collection(db, 'classes'), limit(200)));
      return snap.docs.map((d) => ({ ...(d.data() as ClassRecord), id: d.id }));
    }),
    safeFetch<Workspace>('workspaces', async () => {
      const snap = await getDocs(query(collection(db, 'workspaces'), limit(200)));
      return snap.docs.map((d) => ({ ...(d.data() as Workspace), id: d.id }));
    }),
    safeFetch<TeacherInviteCode>('inviteCodes', async () => {
      const snap = await getDocs(query(collection(db, 'teacherInviteCodes'), limit(100)));
      return snap.docs.map((d) => ({ ...(d.data() as TeacherInviteCode), code: d.id }));
    }),
    safeFetch<TeacherProfile>('teacherProfiles', async () => {
      const snap = await getDocs(query(collection(db, 'teacherProfiles'), limit(200)));
      return snap.docs.map((d) => ({ ...(d.data() as TeacherProfile), uid: d.id }));
    }),
  ]);

  return {
    users,
    classes,
    workspaces,
    inviteCodes,
    teacherProfiles,
    errors,
    permissionDenied,
  };
}

export async function adminUpdateUserRole(uid: string, nextRole: GlobalRole): Promise<void> {
  await updateDoc(doc(db, 'users', uid), {
    globalRole: nextRole,
    updatedAt: serverTimestamp(),
  });
}

export async function adminCreateTeacherInviteCode(input: {
  code?: string;
  label: string;
  maxUses: number;
  createdBy: string;
}): Promise<TeacherInviteCode> {
  const cleanCode = normalizeInviteCode(input.code || generateTeacherInviteCode());
  if (!/^[A-Z0-9-]{3,32}$/.test(cleanCode)) {
    throw new Error('Invite code must be 3–32 uppercase letters, numbers, or hyphens.');
  }
  const cleanLabel = input.label.trim().slice(0, 120) || 'Instructor Invite';
  const safeMaxUses = Math.max(0, Math.min(1000, Math.floor(Number(input.maxUses) || 0)));

  const payload = {
    code: cleanCode,
    role: 'instructor' as const,
    label: cleanLabel,
    maxUses: safeMaxUses,
    usedCount: 0,
    isActive: true,
    createdBy: input.createdBy,
    createdAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'teacherInviteCodes', cleanCode), payload);
  return {
    ...payload,
    createdAt: new Date().toISOString(),
  };
}

export async function adminToggleTeacherInviteCode(code: string, isActive: boolean): Promise<void> {
  await updateDoc(doc(db, 'teacherInviteCodes', code), {
    isActive: Boolean(isActive),
  });
}

export async function adminDeleteTeacherInviteCode(code: string): Promise<void> {
  await deleteDoc(doc(db, 'teacherInviteCodes', code));
}

export async function adminDeleteClass(classId: string): Promise<void> {
  await deleteDoc(doc(db, 'classes', classId));
}

export async function adminDeleteTeacherProfile(uid: string): Promise<void> {
  await deleteDoc(doc(db, 'teacherProfiles', uid));
}

export async function fetchAdminSystemStatus(): Promise<AdminSystemStatus> {
  let apiOk = false;
  let service = 'groupware-api';
  let checkedAt = new Date().toISOString();
  let telegramMode = 'unknown';
  let telegramConfigured = false;
  let telegramBotUsername: string | null = null;

  try {
    const res = await fetch('/api/health');
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; service?: string; timestamp?: string };
      apiOk = Boolean(data.ok);
      service = data.service || service;
      checkedAt = data.timestamp || checkedAt;
    }
  } catch {
    apiOk = false;
  }

  try {
    const res = await fetch('/api/telegram/status');
    if (res.ok) {
      const data = (await res.json()) as {
        provider?: string;
        configured?: boolean;
        botUsername?: string | null;
      };
      telegramMode = data.provider || (data.configured ? 'telegram' : 'mock');
      telegramConfigured = Boolean(data.configured);
      telegramBotUsername = data.botUsername || null;
    }
  } catch {
    telegramMode = 'unavailable';
  }

  return {
    apiOk,
    service,
    checkedAt,
    telegramMode,
    telegramConfigured,
    telegramBotUsername,
  };
}

export function formatFirestoreDate(value: unknown): string {
  if (!value) return '—';
  if (typeof value === 'string') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleDateString();
  }
  if (typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    try {
      return (value as { toDate: () => Date }).toDate().toLocaleDateString();
    } catch {
      return '—';
    }
  }
  if (typeof value === 'object' && 'seconds' in value && typeof (value as { seconds: number }).seconds === 'number') {
    return new Date((value as { seconds: number }).seconds * 1000).toLocaleDateString();
  }
  return '—';
}
