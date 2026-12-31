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

const CaptchaVerifySchema = z.object({
  token: z.string().min(1).max(2048),
});

function parseBody(body: unknown): unknown {
  if (typeof body !== 'string') return body;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

function getClientIp(headers?: Record<string, string | string[] | undefined>): string | undefined {
  const raw = headers?.['x-forwarded-for'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return undefined;
  const first = value.split(',')[0]?.trim();
  return first || undefined;
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }

  const parsed = CaptchaVerifySchema.safeParse(parseBody(req.body));
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Missing or invalid CAPTCHA token.' });
    return;
  }

  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    res.status(503).json({
      ok: false,
      error: 'CAPTCHA is not configured on the server (missing TURNSTILE_SECRET_KEY).',
    });
    return;
  }

  try {
    const body = new URLSearchParams({
      secret,
      response: parsed.data.token,
    });
    const remoteIp = getClientIp(req.headers);
    if (remoteIp) {
      body.set('remoteip', remoteIp);
    }

    const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!verifyRes.ok) {
      res.status(502).json({ ok: false, error: 'CAPTCHA verification service returned an error.' });
      return;
    }

    const data = (await verifyRes.json()) as { success?: boolean; 'error-codes'?: string[] };
    if (!data.success) {
      res.status(403).json({
        ok: false,
        error: 'CAPTCHA verification failed. Please complete the challenge again.',
      });
      return;
    }

    res.status(200).json({ ok: true });
  } catch {
    res.status(502).json({ ok: false, error: 'Unable to reach CAPTCHA verification service.' });
  }
}
