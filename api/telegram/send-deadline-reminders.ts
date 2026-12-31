import { z } from 'zod';

interface VercelLikeRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface VercelLikeResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => VercelLikeResponse;
  json: (payload: unknown) => void;
}

const DeadlineItemSchema = z.object({
  chatId: z.string().min(1).max(64),
  courseName: z.string().min(1).max(120),
  taskTitle: z.string().min(1).max(140),
  dueDate: z.string().min(1).max(40),
  targetMode: z.enum(['student', 'instructor']).optional(),
  appUrl: z.string().max(300).optional(),
  dedupeKey: z.string().min(1).max(160).optional(),
});

const BatchSchema = z.object({
  reminders: z.array(DeadlineItemSchema).min(1).max(100),
});

function parseBody(body: unknown): unknown {
  if (typeof body !== 'string') return body;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }

  const cronSecret = process.env.TELEGRAM_CRON_SECRET?.trim() || process.env.SMS_CRON_SECRET?.trim();
  if (!cronSecret && process.env.NODE_ENV === 'production') {
    res.status(503).json({ ok: false, error: 'Telegram reminder secret is not configured.' });
    return;
  }
  if (cronSecret) {
    const rawAuth = req.headers?.authorization;
    const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth || '';
    if (authHeader !== `Bearer ${cronSecret}`) {
      res.status(401).json({ ok: false, error: 'Unauthorized Telegram reminder request.' });
      return;
    }
  }

  const parsed = BatchSchema.safeParse(parseBody(req.body));
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid Telegram reminder payload.' });
    return;
  }

  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const configuredMode = (process.env.TELEGRAM_PROVIDER || '').trim().toLowerCase();
  const isMock = configuredMode === 'mock' || !token;

  const seen = new Set<string>();
  const results = [];
  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const item of parsed.data.reminders) {
    const key = item.dedupeKey || `${item.chatId}|${item.courseName}|${item.taskTitle}|${item.dueDate}`;
    if (seen.has(key)) {
      skipped += 1;
      continue;
    }
    seen.add(key);

    const targetUrl = (item.appUrl || process.env.APP_URL || '').trim();
    const roleTag = item.targetMode === 'instructor' ? '[Instructor]' : '[Student]';
    const text = [
      `${roleTag} GROUPWARE Deadline Reminder`,
      '',
      `Course: ${item.courseName.trim()}`,
      `Task: ${item.taskTitle.trim()}`,
      `Due: ${item.dueDate.trim()}`,
      '',
      'Open your GROUPWARE workspace to submit.',
    ].join('\n');

    if (isMock) {
      sent += 1;
      results.push({ ok: true, provider: 'mock', chatId: item.chatId, messageId: `tg_mock_${Date.now()}`, preview: text });
      continue;
    }

    try {
      const payload: Record<string, unknown> = {
        chat_id: item.chatId.trim(),
        text,
        disable_web_page_preview: true,
      };
      if (/^https?:\/\//i.test(targetUrl)) {
        payload.reply_markup = {
          inline_keyboard: [[{ text: 'Open Workspace', url: targetUrl }]],
        };
      }
      const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await tgRes.json()) as {
        ok?: boolean;
        description?: string;
        result?: { message_id?: number };
      };
      if (!tgRes.ok || !data.ok) {
        failed += 1;
        results.push({ ok: false, provider: 'telegram', chatId: item.chatId, error: data.description || `HTTP ${tgRes.status}` });
      } else {
        sent += 1;
        results.push({ ok: true, provider: 'telegram', chatId: item.chatId, messageId: data.result?.message_id });
      }
    } catch (err) {
      failed += 1;
      results.push({ ok: false, provider: 'telegram', chatId: item.chatId, error: err instanceof Error ? err.message : 'Network error' });
    }
  }

  res.status(200).json({ ok: failed === 0, sent, failed, skipped, results });
}
