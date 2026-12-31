import { z } from 'zod';

interface VercelLikeRequest {
  method?: string;
  body?: unknown;
}

interface VercelLikeResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => VercelLikeResponse;
  json: (payload: unknown) => void;
}

const CheckLinkSchema = z.object({
  linkCode: z.string().min(4).max(80).regex(/^[a-zA-Z0-9_-]+$/),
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
    res.status(405).json({ ok: false, linked: false, error: 'Method not allowed.' });
    return;
  }

  const parsed = CheckLinkSchema.safeParse(parseBody(req.body));
  if (!parsed.success) {
    res.status(400).json({ ok: false, linked: false, error: 'Invalid Telegram link code.' });
    return;
  }

  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const configuredMode = (process.env.TELEGRAM_PROVIDER || '').trim().toLowerCase();
  if (!token && process.env.NODE_ENV === 'production' && configuredMode !== 'mock') {
    res.status(503).json({
      ok: false,
      provider: 'telegram',
      linked: false,
      error: 'Telegram bot token is not configured.',
    });
    return;
  }
  if (configuredMode === 'mock' || !token) {
    res.status(200).json({
      ok: true,
      provider: 'mock',
      linked: true,
      chatId: `mock_${parsed.data.linkCode.slice(0, 12)}`,
      username: 'demo_student',
      firstName: 'Demo',
    });
    return;
  }

  try {
    const tgRes = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=100`);
    const data = (await tgRes.json()) as {
      ok?: boolean;
      description?: string;
      result?: Array<{
        message?: {
          text?: string;
          chat?: { id?: number; username?: string; first_name?: string };
        };
      }>;
    };

    if (!tgRes.ok || !data.ok) {
      const desc = data.description || `Telegram API returned HTTP ${tgRes.status}.`;
      const isWebhookConflict = /webhook is active/i.test(desc);
      res.status(isWebhookConflict ? 200 : 502).json({
        ok: isWebhookConflict,
        provider: 'telegram',
        linked: false,
        webhookActive: isWebhookConflict,
        error: isWebhookConflict
          ? 'Open the bot in Telegram, press Start, then tap "Return to GROUPWARE (Complete Link)" to finish connecting.'
          : desc,
      });
      return;
    }

    const expected = `/start ${parsed.data.linkCode.trim()}`;
    const updates = data.result || [];
    for (let i = updates.length - 1; i >= 0; i -= 1) {
      const msg = updates[i].message;
      const text = (msg?.text || '').trim();
      const chatId = msg?.chat?.id;
      if (chatId !== undefined && text === expected) {
        res.status(200).json({
          ok: true,
          provider: 'telegram',
          linked: true,
          chatId: String(chatId),
          username: msg?.chat?.username,
          firstName: msg?.chat?.first_name,
        });
        return;
      }
    }

    res.status(200).json({ ok: true, provider: 'telegram', linked: false });
  } catch (err) {
    res.status(502).json({
      ok: false,
      provider: 'telegram',
      linked: false,
      error: err instanceof Error ? err.message : 'Unable to reach Telegram API.',
    });
  }
}
