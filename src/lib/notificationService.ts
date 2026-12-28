import {
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { generateSafeId } from './crypto.ts';
import { db } from './firebase.ts';
import type { UserNotification, UserNotificationType } from './types.ts';

function cleanStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export async function sendUserNotification(input: {
  userId: string;
  targetMode: 'student' | 'instructor';
  type: UserNotificationType;
  title: string;
  message: string;
  actorName: string;
  classId?: string;
  workspaceId?: string;
  proposalId?: string;
}): Promise<void> {
  if (!input.userId) return;
  const id = generateSafeId('unotif');
  const payload: Record<string, unknown> = {
    id,
    userId: input.userId,
    targetMode: input.targetMode,
    type: input.type,
    title: cleanStr(input.title, 120) || 'Notification',
    message: cleanStr(input.message, 280) || 'Activity update',
    actorName: cleanStr(input.actorName, 80) || 'GROUPWARE',
    read: false,
    createdAt: serverTimestamp(),
  };
  if (input.classId) payload.classId = cleanStr(input.classId, 128);
  if (input.workspaceId) payload.workspaceId = cleanStr(input.workspaceId, 128);
  if (input.proposalId) payload.proposalId = cleanStr(input.proposalId, 128);

  try {
    await setDoc(doc(db, 'users', input.userId, 'notifications', id), payload);
  } catch {
    // Non-blocking notification failure should not break primary workflow
  }
}

export async function markSingleNotificationRead(userId: string, notificationId: string): Promise<void> {
  if (!userId || !notificationId) return;
  try {
    await updateDoc(doc(db, 'users', userId, 'notifications', notificationId), {
      read: true,
    });
  } catch {
    // Best-effort read state update
  }
}

export async function markAllUserNotificationsRead(
  userId: string,
  notifications: UserNotification[],
): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  if (!userId || unread.length === 0) return;

  try {
    for (let i = 0; i < unread.length; i += 200) {
      const batch = writeBatch(db);
      for (const n of unread.slice(i, i + 200)) {
        batch.update(doc(db, 'users', userId, 'notifications', n.id), { read: true });
      }
      await batch.commit();
    }
  } catch {
    // Best-effort read state update
  }
}

export interface DeadlineCountdown {
  label: string;
  shortLabel: string;
  daysLeft: number;
  hoursLeft: number;
  isUrgent: boolean;
  isExpired: boolean;
  targetMs: number;
}

export function parseDeadlineEndMs(dateStr: string): number | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
}

export function formatDeadlineCountdown(
  dateStr: string,
  nowMs: number = Date.now(),
): DeadlineCountdown | null {
  const targetMs = parseDeadlineEndMs(dateStr);
  if (targetMs === null) return null;

  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return {
      label: 'Deadline passed',
      shortLabel: 'Closed',
      daysLeft: 0,
      hoursLeft: 0,
      isUrgent: false,
      isExpired: true,
      targetMs,
    };
  }

  const totalMinutes = Math.floor(diffMs / 60000);
  const daysLeft = Math.floor(totalMinutes / (60 * 24));
  const hoursLeft = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minsLeft = totalMinutes % 60;

  let shortLabel = '';
  let label = '';
  if (daysLeft >= 1) {
    shortLabel = `${daysLeft}d ${hoursLeft}h left`;
    label = `${daysLeft}d ${hoursLeft}h ${minsLeft}m left`;
  } else if (hoursLeft >= 1) {
    shortLabel = `${hoursLeft}h ${minsLeft}m left`;
    label = `${hoursLeft}h ${minsLeft}m left`;
  } else {
    shortLabel = `${Math.max(1, minsLeft)}m left`;
    label = `${Math.max(1, minsLeft)}m left`;
  }

  return {
    label,
    shortLabel,
    daysLeft,
    hoursLeft,
    isUrgent: diffMs <= 72 * 60 * 60 * 1000, // Within 3 days
    isExpired: false,
    targetMs,
  };
}
