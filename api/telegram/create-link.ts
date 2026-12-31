import crypto from 'node:crypto';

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

interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id: string;
}

const DEFAULT_DB_ID = 'ai-studio-e992f90e-100c-4af9-9a52-44eb572c1d2c';
const DEFAULT_FIREBASE_API_KEY = 'AIzaSyAijh5pwmLu9QOJxhszynSJVBzqoVZQdrY';
const LINK_TTL_MS = 10 * 60 * 1000;

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function loadServiceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_KEY?.trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    if (!parsed.client_email || !parsed.private_key || !parsed.project_id) return null;
    return {
      client_email: parsed.client_email,
      private_key: parsed.private_key.replace(/\\n/g, '\n'),
      project_id: parsed.project_id,
    };
  } catch {
    return null;
  }
}

async function getGoogleAccessToken(sa: ServiceAccount): Promise<string | null> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = base64UrlEncode(signer.sign(sa.private_key));

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }).toString(),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string };
  return data.access_token || null;
}

async function verifyFirebaseIdToken(idToken: string): Promise<string | null> {
  const apiKey = (process.env.FIREBASE_API_KEY || DEFAULT_FIREBASE_API_KEY).trim();
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    },
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { users?: Array<{ localId?: string }> };
  return data.users?.[0]?.localId || null;
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }

  const rawAuth = req.headers?.authorization;
  const authHeader = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    res.status(401).json({ ok: false, error: 'Sign in required.' });
    return;
  }

  const uid = await verifyFirebaseIdToken(idToken);
  if (!uid) {
    res.status(401).json({ ok: false, error: 'Invalid or expired session.' });
    return;
  }

  const sa = loadServiceAccount();
  if (!sa) {
    res.status(503).json({
      ok: false,
      error: 'Server is missing FIREBASE_SERVICE_ACCOUNT_KEY.',
    });
    return;
  }

  const accessToken = await getGoogleAccessToken(sa);
  if (!accessToken) {
    res.status(502).json({ ok: false, error: 'Unable to authenticate with Firestore.' });
    return;
  }

  const token = crypto.randomBytes(16).toString('hex');
  const expiresAtMs = Date.now() + LINK_TTL_MS;
  const dbId = (process.env.FIREBASE_DATABASE_ID || DEFAULT_DB_ID).trim();
  const docUrl = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/${encodeURIComponent(dbId)}/documents/telegramLinkTokens/${token}`;

  const writeRes = await fetch(docUrl, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fields: {
        uid: { stringValue: uid },
        expiresAtMs: { integerValue: String(expiresAtMs) },
        createdAtMs: { integerValue: String(Date.now()) },
      },
    }),
  });

  if (!writeRes.ok) {
    res.status(502).json({ ok: false, error: 'Unable to create Telegram link token.' });
    return;
  }

  const botUsername = (process.env.TELEGRAM_BOT_USERNAME || 'Groupware_bot')
    .trim()
    .replace(/^@/, '');

  res.status(200).json({
    ok: true,
    token,
    botUsername,
    deepLink: `https://t.me/${botUsername}?start=${token}`,
    expiresAtMs,
  });
}
