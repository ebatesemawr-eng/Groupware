interface VercelLikeRequest {
  method?: string;
}

interface VercelLikeResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => VercelLikeResponse;
  json: (payload: unknown) => void;
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }

  const configuredMode = (process.env.TELEGRAM_PROVIDER || '').trim().toLowerCase();
  const hasToken = Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
  const provider =
    configuredMode === 'mock'
      ? 'mock'
      : configuredMode === 'telegram' && hasToken
        ? 'telegram'
        : hasToken
          ? 'telegram'
          : 'mock';
  const botUsername = (process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');

  res.status(200).json({
    ok: true,
    provider,
    configured: provider === 'telegram' && Boolean(botUsername),
    botUsername: botUsername || null,
  });
}
