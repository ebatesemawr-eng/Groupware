export const GENESIS_HASH = '0000000000000000000000000000000000000000000000000000000000000000';

export function canonicalAuditPayload(input: {
  id: string;
  workspaceId: string;
  actorId: string;
  action: string;
  targetId: string;
  summary: string;
  weightPoints: number;
  prevHash: string;
}): string {
  return [
    input.id,
    input.workspaceId,
    input.actorId,
    input.action,
    input.targetId,
    input.summary,
    String(input.weightPoints),
    input.prevHash,
  ].join('|');
}

export async function computeAuditDigestClient(input: {
  id: string;
  workspaceId: string;
  actorId: string;
  action: string;
  targetId: string;
  summary: string;
  weightPoints: number;
  prevHash: string;
}): Promise<string> {
  const text = canonicalAuditPayload(input);
  const encoded = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  const bytes = Array.from(new Uint8Array(hashBuffer));
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'id';
  const rand = crypto.getRandomValues(new Uint8Array(6));
  const hex = Array.from(rand).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${cleanPrefix}_${Date.now().toString(36)}_${hex}`;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let body = '';
  for (let i = 0; i < 6; i += 1) {
    body += chars[bytes[i] % chars.length];
  }
  return `GW-${body.slice(0, 3)}-${body.slice(3, 6)}`;
}

export function generateShortCode(prefix: string, length = 5): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let body = '';
  for (let i = 0; i < length; i += 1) {
    body += chars[bytes[i] % chars.length];
  }
  return `${prefix.toUpperCase()}-${body}`;
}

export function generateInviteToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

