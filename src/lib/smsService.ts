export type SmsProvider = 'afromessage' | 'mock';

export interface SmsSendResult {
  ok: boolean;
  provider: SmsProvider;
  to: string;
  messageId?: string;
  preview?: string;
  error?: string;
}

/**
 * Normalizes Ethiopian mobile numbers (09..., 07..., 251..., +251...)
 * and valid international E.164 numbers to canonical E.164 format.
 * Returns null if invalid.
 */
export function normalizePhoneNumber(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-().]/g, '');
  if (!cleaned) return null;

  // Local Ethiopian 10-digit mobile: 09XXXXXXXX or 07XXXXXXXX
  if (/^0[79]\d{8}$/.test(cleaned)) {
    return `+251${cleaned.slice(1)}`;
  }
  // 9-digit Ethiopian mobile without leading 0: 9XXXXXXXX or 7XXXXXXXX
  if (/^[79]\d{8}$/.test(cleaned)) {
    return `+251${cleaned}`;
  }
  // 12-digit Ethiopian mobile without +: 2519XXXXXXXX or 2517XXXXXXXX
  if (/^251[79]\d{8}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  // Already +251...
  if (/^\+251[79]\d{8}$/.test(cleaned)) {
    return cleaned;
  }
  // Generic E.164 fallback
  if (/^\+[1-9]\d{6,14}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

/**
 * Strips non-ASCII characters so SMS stays in GSM-7 (160 chars / segment)
 * instead of falling back to UCS-2 (70 chars / segment).
 */
export function toGsmSafeText(input: string, maxLen = 160): string {
  const ascii = input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (ascii.length <= maxLen) return ascii;
  return `${ascii.slice(0, Math.max(0, maxLen - 3)).trimEnd()}...`;
}

export function buildDeadlineSmsMessage(input: {
  courseName: string;
  taskTitle: string;
  dueDate: string;
}): string {
  const course = toGsmSafeText(input.courseName, 36);
  const task = toGsmSafeText(input.taskTitle, 44);
  const date = toGsmSafeText(input.dueDate, 16);
  const msg = `GROUPWARE Reminder: "${task}" for ${course} is due ${date}. Open your workspace to submit.`;
  return toGsmSafeText(msg, 160);
}

export function buildTestSmsMessage(displayName?: string): string {
  const who = displayName ? toGsmSafeText(displayName, 24) : '';
  const greeting = who ? `Hi ${who}, ` : '';
  return toGsmSafeText(
    `GROUPWARE: ${greeting}SMS deadline reminders are active on your account.`,
    160,
  );
}

export function resolveSmsProvider(): SmsProvider {
  const configured = (process.env.SMS_PROVIDER || '').trim().toLowerCase();
  const hasAfroToken = Boolean(process.env.AFROMESSAGE_API_TOKEN?.trim());
  if (configured === 'afromessage' && hasAfroToken) return 'afromessage';
  if (configured === 'mock') return 'mock';
  return hasAfroToken ? 'afromessage' : 'mock';
}

export async function sendSmsMessage(input: {
  to: string;
  message: string;
}): Promise<SmsSendResult> {
  const normalizedTo = normalizePhoneNumber(input.to);
  if (!normalizedTo) {
    return {
      ok: false,
      provider: resolveSmsProvider(),
      to: input.to,
      error: 'Invalid phone number. Use Ethiopian format (e.g. 0911223344 or +251911223344).',
    };
  }

  const safeMessage = toGsmSafeText(input.message, 160);
  if (!safeMessage) {
    return {
      ok: false,
      provider: resolveSmsProvider(),
      to: normalizedTo,
      error: 'SMS message cannot be empty.',
    };
  }

  const provider = resolveSmsProvider();
  if (provider === 'mock') {
    const mockId = `mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    console.info(`[SMS mock] To: ${normalizedTo} | Message (${safeMessage.length} chars): ${safeMessage}`);
    return {
      ok: true,
      provider: 'mock',
      to: normalizedTo,
      messageId: mockId,
      preview: safeMessage,
    };
  }

  const token = process.env.AFROMESSAGE_API_TOKEN?.trim();
  if (!token) {
    return {
      ok: false,
      provider: 'afromessage',
      to: normalizedTo,
      error: 'AfroMessage is not configured (missing AFROMESSAGE_API_TOKEN).',
    };
  }

  const params = new URLSearchParams({
    to: normalizedTo,
    message: safeMessage,
  });

  // Leave `from` and `sender` empty on trial accounts so AfroMessage defaults to "AfroMessage".
  const identifierId = process.env.AFROMESSAGE_IDENTIFIER_ID?.trim();
  const sender = process.env.AFROMESSAGE_SENDER?.trim();
  if (identifierId) params.set('from', identifierId);
  if (sender) params.set('sender', sender);

  try {
    const response = await fetch(`https://api.afromessage.com/api/send?${params.toString()}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });

    const rawText = await response.text();
    let payload: Record<string, unknown> | null = null;
    try {
      payload = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const apiMsg =
        (payload && typeof payload.message === 'string' && payload.message) ||
        `AfroMessage returned HTTP ${response.status}.`;
      return {
        ok: false,
        provider: 'afromessage',
        to: normalizedTo,
        error: apiMsg,
      };
    }

    const ack = payload && typeof payload.acknowledge === 'string' ? payload.acknowledge : '';
    if (ack && ack.toLowerCase() !== 'success') {
      const errDetail =
        (payload && typeof payload.response === 'object' && payload.response !== null &&
          'errors' in payload.response && String((payload.response as { errors: unknown }).errors)) ||
        'AfroMessage rejected the SMS request.';
      return {
        ok: false,
        provider: 'afromessage',
        to: normalizedTo,
        error: errDetail,
      };
    }

    const msgId =
      (payload && typeof payload.response === 'object' && payload.response !== null &&
        'message_id' in payload.response && String((payload.response as { message_id: unknown }).message_id)) ||
      undefined;

    return {
      ok: true,
      provider: 'afromessage',
      to: normalizedTo,
      messageId: msgId,
      preview: safeMessage,
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'afromessage',
      to: normalizedTo,
      error: err instanceof Error ? err.message : 'Unable to reach AfroMessage API.',
    };
  }
}
