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
    | { text?: string; chat?: { id?: number | string; first_name?: string; username?: string } }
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
  const username = message?.chat?.username || '';

  let text = '';
  let buttonLabel = 'Open GROUPWARE';
  let buttonUrl = validUrl;

  if (command === '/start') {
    const linkCode = args[0]?.trim();
    const greeting = firstName?.trim() ? `Hi ${firstName.trim()}!` : 'Welcome to GROUPWARE Alerts!';
    if (linkCode && validUrl) {
      const returnUrl = new URL(validUrl);
      returnUrl.searchParams.set('tg_chat_id', chatId);
      if (username) returnUrl.searchParams.set('tg_user', username);
      returnUrl.searchParams.set('tg_uid', linkCode);
      buttonUrl = returnUrl.toString();
      buttonLabel = 'Return to GROUPWARE (Complete Link)';
      text = [
        greeting,
        '',
        'You are connected to GROUPWARE Alerts!',
        'Tap the button below to save your link automatically — no extra verification step needed.',
      ].join('\n');
    } else {
      text = [
        greeting,
        '',
        'This bot sends you instant updates for:',
        '- Upcoming class and task deadlines',
        '- New assignments posted by your instructor',
        '- Join request approvals and final marks',
        '',
        'Open GROUPWARE from the button below to link your account in one tap.',
      ].join('\n');
    }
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
  if (buttonUrl) {
    payload.reply_markup = {
      inline_keyboard: [[{ text: buttonLabel, url: buttonUrl }]],
    };
  }

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {});

  res.status(200).json({ ok: true });
}
