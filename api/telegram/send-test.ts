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

const SendTestSchema = z.object({
  chatId: z.string().min(1).max(64),
  displayName: z.string().max(80).optional(),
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

  const parsed = SendTestSchema.safeParse(parseBody(req.body));
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Connect your Telegram account first.' });
    return;
  }

  const who = parsed.data.displayName?.trim() ? `Hi ${parsed.data.displayName.trim()}, ` : '';
  const text = `${who}Telegram deadline alerts are active on your GROUPWARE account.`;
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const configuredMode = (process.env.TELEGRAM_PROVIDER || '').trim().toLowerCase();

  if (configuredMode === 'mock' || !token) {
    res.status(200).json({
      ok: true,
      provider: 'mock',
      chatId: parsed.data.chatId,
      messageId: `tg_mock_${Date.now()}`,
      preview: text,
    });
    return;
  }

  try {
    const appUrl = (process.env.APP_URL || '').trim();
    const payload: Record<string, unknown> = {
      chat_id: parsed.data.chatId.trim(),
      text,
      disable_web_page_preview: true,
    };
    if (/^https?:\/\//i.test(appUrl)) {
      payload.reply_markup = {
        inline_keyboard: [[{ text: 'Open GROUPWARE', url: appUrl }]],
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
      res.status(502).json({
        ok: false,
        provider: 'telegram',
        chatId: parsed.data.chatId,
        error: data.description || `Telegram API returned HTTP ${tgRes.status}.`,
      });
      return;
    }
    res.status(200).json({
      ok: true,
      provider: 'telegram',
      chatId: parsed.data.chatId,
      messageId: data.result?.message_id,
      preview: text,
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      provider: 'telegram',
      chatId: parsed.data.chatId,
      error: err instanceof Error ? err.message : 'Unable to reach Telegram API.',
    });
  }
}
