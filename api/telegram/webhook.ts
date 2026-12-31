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

function parseBody(body: unknown): Record<string, unknown> {
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ ok: false });
    return;
  }

  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (webhookSecret) {
    const raw = req.headers?.['x-telegram-bot-api-secret-token'];
    const headerVal = Array.isArray(raw) ? raw[0] : raw;
    if (headerVal !== webhookSecret) {
      res.status(401).json({ ok: false });
      return;
    }
  }

  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    res.status(200).json({ ok: true });
    return;
  }

  const body = parseBody(req.body);
  const message = body.message as
    | { text?: string; chat?: { id?: number | string; first_name?: string } }
    | undefined;
  const chatId = message?.chat?.id !== undefined ? String(message.chat.id) : '';
  const rawText = (message?.text || '').trim();
  if (!chatId || !rawText) {
    res.status(200).json({ ok: true });
    return;
  }

  const [cmdPart, ...args] = rawText.split(/\s+/);
  const command = cmdPart.toLowerCase().split('@')[0];
  const appUrl = (process.env.APP_URL || '').trim();
  const validUrl = /^https?:\/\//i.test(appUrl) ? appUrl : undefined;
  const firstName = message?.chat?.first_name;

  let text = '';
  let buttonLabel = 'Open GROUPWARE';

  if (command === '/start') {
    const greeting = firstName?.trim() ? `Hi ${firstName.trim()}!` : 'Welcome to GROUPWARE Alerts!';
    const base = [
      greeting,
      '',
      'This bot sends you instant updates for:',
      '- Upcoming class and task deadlines',
      '- New assignments posted by your instructor',
      '- Join request approvals and final marks',
      '',
      'Finish connecting inside GROUPWARE -> Settings -> Verify Connection.',
    ].join('\n');
    text = args[0]?.trim()
      ? `${base}\n\nWe received your link request! Go back to GROUPWARE and tap Verify Connection.`
      : base;
  } else if (command === '/help') {
    text = [
      'GROUPWARE Alerts — Help',
      '',
      'You will be notified for:',
      '- Upcoming class and task deadlines',
      '- New tasks posted by your instructor',
      '- Join request approvals / rejections',
      '- Published final marks',
      '',
      'Commands: /start, /status, /deadlines, /settings, /help',
    ].join('\n');
  } else if (command === '/status') {
    text = 'GROUPWARE Alerts bot is active and ready. Open Settings in GROUPWARE to verify, pause, or disconnect anytime.';
    buttonLabel = 'Check Settings';
  } else if (command === '/deadlines') {
    text = 'Open your GROUPWARE workspace to view all upcoming class and task deadlines with live countdowns.';
    buttonLabel = 'View Deadlines';
  } else if (command === '/settings') {
    text = 'Manage your Telegram alerts, SMS fallback, and profile inside GROUPWARE Settings.';
    buttonLabel = 'Open Settings';
  } else {
    res.status(200).json({ ok: true });
    return;
  }

  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  };
  if (validUrl) {
    payload.reply_markup = {
      inline_keyboard: [[{ text: buttonLabel, url: validUrl }]],
    };
  }

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {});

  res.status(200).json({ ok: true });
}
