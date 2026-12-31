export type TelegramProvider = 'telegram' | 'mock';

export const TELEGRAM_NOTIFY_EVENT_TYPES = new Set([
  'deadline_reminder',
  'task_assigned',
  'class_approved',
  'class_rejected',
  'join_request',
  'grade_published',
  'final_submitted',
]);

export function shouldSendTelegramEvent(type: string): boolean {
  return TELEGRAM_NOTIFY_EVENT_TYPES.has(type.trim());
}

export function resolveTelegramRoleTag(input: {
  targetMode?: 'student' | 'instructor';
  type?: string;
}): '[Instructor]' | '[Student]' {
  if (input.targetMode === 'instructor') return '[Instructor]';
  if (input.targetMode === 'student') return '[Student]';
  const t = (input.type || '').trim();
  return t === 'join_request' || t === 'final_submitted' ? '[Instructor]' : '[Student]';
}

export interface TelegramSendResult {
  ok: boolean;
  provider: TelegramProvider;
  chatId: string;
  messageId?: number | string;
  preview?: string;
  error?: string;
}

export interface TelegramLinkMatch {
  ok: boolean;
  provider: TelegramProvider;
  linked: boolean;
  chatId?: string;
  username?: string;
  firstName?: string;
  error?: string;
}

export function resolveTelegramProvider(): TelegramProvider {
  const configured = (process.env.TELEGRAM_PROVIDER || '').trim().toLowerCase();
  const hasToken = Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
  if (configured === 'mock') return 'mock';
  if (configured === 'telegram' && hasToken) return 'telegram';
  return hasToken ? 'telegram' : 'mock';
}

export function getTelegramBotUsername(): string {
  return (process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');
}

export function buildDeadlineTelegramMessage(input: {
  courseName: string;
  taskTitle: string;
  dueDate: string;
  appUrl?: string;
  targetMode?: 'student' | 'instructor';
}): string {
  const roleTag = resolveTelegramRoleTag({ targetMode: input.targetMode, type: 'deadline_reminder' });
  const lines = [
    `${roleTag} GROUPWARE Deadline Reminder`,
    ``,
    `Course: ${input.courseName.trim()}`,
    `Task: ${input.taskTitle.trim()}`,
    `Due: ${input.dueDate.trim()}`,
  ];
  const url = input.appUrl?.trim();
  if (url && /^https?:\/\//i.test(url)) {
    lines.push(``, `Open workspace: ${url}`);
  } else {
    lines.push(``, `Open your GROUPWARE workspace to submit.`);
  }
  return lines.join('\n');
}

export function buildTestTelegramMessage(displayName?: string): string {
  const who = displayName?.trim() ? `Hi ${displayName.trim()}, ` : '';
  return `${who}Telegram deadline alerts are active on your GROUPWARE account.`;
}

export function buildWelcomeTelegramMessage(displayName?: string): string {
  const who = displayName?.trim() ? `Hi ${displayName.trim()}!` : 'Welcome to GROUPWARE Alerts!';
  return [
    who,
    '',
    'This bot sends you instant updates for:',
    '- Upcoming class and task deadlines',
    '- New assignments posted by your instructor',
    '- Join request approvals and final marks',
    '',
    'Finish connecting inside GROUPWARE -> Settings -> Verify Connection.',
  ].join('\n');
}

export async function sendTelegramMessage(input: {
  chatId: string;
  text: string;
  buttonLabel?: string;
  buttonUrl?: string;
}): Promise<TelegramSendResult> {
  const chatId = input.chatId.trim();
  const text = input.text.trim();
  if (!chatId) {
    return { ok: false, provider: resolveTelegramProvider(), chatId, error: 'Missing Telegram chat ID.' };
  }
  if (!text) {
    return { ok: false, provider: resolveTelegramProvider(), chatId, error: 'Message text cannot be empty.' };
  }

  const provider = resolveTelegramProvider();
  if (provider === 'mock') {
    const mockId = `tg_mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    console.info(`[Telegram mock] Chat: ${chatId} | Message: ${text.replace(/\n/g, ' | ')}`);
    return {
      ok: true,
      provider: 'mock',
      chatId,
      messageId: mockId,
      preview: text,
    };
  }

  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    return {
      ok: false,
      provider: 'telegram',
      chatId,
      error: 'Telegram bot is not configured (missing TELEGRAM_BOT_TOKEN).',
    };
  }

  try {
    const body: Record<string, unknown> = {
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
    };
    const btnUrl = input.buttonUrl?.trim();
    if (btnUrl && /^https?:\/\//i.test(btnUrl)) {
      body.reply_markup = {
        inline_keyboard: [[{ text: input.buttonLabel?.trim() || 'Open GROUPWARE', url: btnUrl }]],
      };
    }

    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      description?: string;
      result?: { message_id?: number };
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        provider: 'telegram',
        chatId,
        error: data.description || `Telegram API returned HTTP ${res.status}.`,
      };
    }
    return {
      ok: true,
      provider: 'telegram',
      chatId,
      messageId: data.result?.message_id,
      preview: text,
    };
  } catch (err) {
    return {
      ok: false,
      provider: 'telegram',
      chatId,
      error: err instanceof Error ? err.message : 'Unable to reach Telegram API.',
    };
  }
}

/**
 * Checks recent bot updates for `/start <linkCode>` so students can link
 * their Telegram account with one tap + "Check Connection" — no webhook needed for local dev.
 */
export async function findTelegramStartLink(linkCode: string): Promise<TelegramLinkMatch> {
  const code = linkCode.trim();
  if (!code) {
    return { ok: false, provider: resolveTelegramProvider(), linked: false, error: 'Missing link code.' };
  }

  const provider = resolveTelegramProvider();
  if (provider === 'mock') {
    return {
      ok: true,
      provider: 'mock',
      linked: true,
      chatId: `mock_${code.slice(0, 12)}`,
      username: 'demo_student',
      firstName: 'Demo',
    };
  }

  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    return {
      ok: false,
      provider: 'telegram',
      linked: false,
      error: 'Telegram bot is not configured (missing TELEGRAM_BOT_TOKEN).',
    };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=100`);
    const data = (await res.json()) as {
      ok?: boolean;
      description?: string;
      result?: Array<{
        message?: {
          text?: string;
          chat?: { id?: number; username?: string; first_name?: string };
        };
      }>;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        provider: 'telegram',
        linked: false,
        error: data.description || `Telegram API returned HTTP ${res.status}.`,
      };
    }

    const expected = `/start ${code}`;
    const updates = data.result || [];
    for (let i = updates.length - 1; i >= 0; i -= 1) {
      const msg = updates[i].message;
      const text = (msg?.text || '').trim();
      const chatId = msg?.chat?.id;
      if (chatId !== undefined && text === expected) {
        return {
          ok: true,
          provider: 'telegram',
          linked: true,
          chatId: String(chatId),
          username: msg?.chat?.username,
          firstName: msg?.chat?.first_name,
        };
      }
    }

    return { ok: true, provider: 'telegram', linked: false };
  } catch (err) {
    return {
      ok: false,
      provider: 'telegram',
      linked: false,
      error: err instanceof Error ? err.message : 'Unable to reach Telegram API.',
    };
  }
}
