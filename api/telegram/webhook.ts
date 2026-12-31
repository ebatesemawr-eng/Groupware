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

interface LinkedUserRecord {
  uid: string;
  displayName: string;
  alertsEnabled: boolean;
  activeRoleMode: string;
}

interface UpcomingDeadline {
  courseName: string;
  title: string;
  dueDate: string;
  sortMs: number;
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

type FirestoreFields = Record<
  string,
  { stringValue?: string; booleanValue?: boolean; integerValue?: string } | undefined
>;

async function consumeLinkTokenAndLinkUser(
  sa: ServiceAccount,
  accessToken: string,
  linkToken: string,
  chatId: string,
  username: string,
): Promise<{ ok: boolean; displayName?: string; reason?: 'expired' | 'invalid' | 'error' }> {
  const baseUrl = getFirestoreBaseUrl(sa.project_id);
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  const tokenUrl = `${baseUrl}/telegramLinkTokens/${encodeURIComponent(linkToken)}`;
  const tokenRes = await fetch(tokenUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!tokenRes.ok) {
    return { ok: false, reason: tokenRes.status === 404 ? 'invalid' : 'error' };
  }

  const tokenDoc = (await tokenRes.json()) as { fields?: FirestoreFields };
  const uid = readString(tokenDoc.fields, 'uid');
  const expiresAtRaw = tokenDoc.fields?.expiresAtMs?.integerValue;
  const expiresAtMs = expiresAtRaw ? Number(expiresAtRaw) : 0;

  // Delete token immediately so it is strictly one-time use
  await fetch(tokenUrl, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  }).catch(() => {});

  if (!uid) {
    return { ok: false, reason: 'invalid' };
  }
  if (expiresAtMs && Date.now() > expiresAtMs) {
    return { ok: false, reason: 'expired' };
  }

  const userUrl =
    `${baseUrl}/users/${encodeURIComponent(uid)}` +
    `?updateMask.fieldPaths=telegramChatId&updateMask.fieldPaths=telegramUsername&updateMask.fieldPaths=telegramDeadlinesEnabled`;
  const patchRes = await fetch(userUrl, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({
      fields: {
        telegramChatId: { stringValue: chatId.slice(0, 64) },
        telegramUsername: { stringValue: username.slice(0, 64) },
        telegramDeadlinesEnabled: { booleanValue: true },
      },
    }),
  });

  if (!patchRes.ok) {
    return { ok: false, reason: 'error' };
  }
  const userDoc = (await patchRes.json()) as { fields?: FirestoreFields };
  return {
    ok: true,
    displayName: readString(userDoc.fields, 'displayName') || undefined,
  };
}

function readString(fields: FirestoreFields | undefined, key: string): string {
  return fields?.[key]?.stringValue?.trim() || '';
}

function readBool(fields: FirestoreFields | undefined, key: string, fallback = false): boolean {
  const val = fields?.[key]?.booleanValue;
  return typeof val === 'boolean' ? val : fallback;
}

function parseDueMs(dateStr: string): number | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
  }
  const ms = Date.parse(trimmed);
  return Number.isNaN(ms) ? null : ms;
}

function getFirestoreBaseUrl(projectId: string): string {
  const dbId = (
    process.env.FIREBASE_DATABASE_ID || 'ai-studio-e992f90e-100c-4af9-9a52-44eb572c1d2c'
  ).trim();
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${encodeURIComponent(dbId)}/documents`;
}

async function lookupLinkedUser(
  sa: ServiceAccount,
  accessToken: string,
  chatId: string,
): Promise<LinkedUserRecord | null> {
  const baseUrl = getFirestoreBaseUrl(sa.project_id);
  const res = await fetch(`${baseUrl}:runQuery`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'users' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'telegramChatId' },
            op: 'EQUAL',
            value: { stringValue: chatId },
          },
        },
        limit: 1,
      },
    }),
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<{ document?: { fields?: FirestoreFields } }>;
  const doc = rows.find((r) => r.document)?.document;
  if (!doc?.fields) return null;
  const uid = readString(doc.fields, 'uid');
  if (!uid) return null;
  return {
    uid,
    displayName: readString(doc.fields, 'displayName') || 'Student',
    alertsEnabled: readBool(doc.fields, 'telegramDeadlinesEnabled', true),
    activeRoleMode: readString(doc.fields, 'activeRoleMode') || 'student',
  };
}

async function fetchUpcomingDeadlines(
  sa: ServiceAccount,
  accessToken: string,
  uid: string,
): Promise<UpcomingDeadline[]> {
  const baseUrl = getFirestoreBaseUrl(sa.project_id);
  const headers = { Authorization: `Bearer ${accessToken}` };
  const enrollRes = await fetch(`${baseUrl}/users/${encodeURIComponent(uid)}/classEnrollments?pageSize=20`, {
    headers,
  });
  if (!enrollRes.ok) return [];
  const enrollData = (await enrollRes.json()) as {
    documents?: Array<{ fields?: FirestoreFields }>;
  };

  const nowMs = Date.now();
  const deadlines: UpcomingDeadline[] = [];

  for (const doc of enrollData.documents || []) {
    const classId = readString(doc.fields, 'classId');
    if (!classId) continue;

    const [clsRes, tasksRes] = await Promise.all([
      fetch(`${baseUrl}/classes/${encodeURIComponent(classId)}`, { headers }),
      fetch(`${baseUrl}/classes/${encodeURIComponent(classId)}/tasks?pageSize=25`, { headers }),
    ]);

    let courseName = readString(doc.fields, 'className') || 'Class';
    if (clsRes.ok) {
      const clsDoc = (await clsRes.json()) as { fields?: FirestoreFields };
      courseName = readString(clsDoc.fields, 'className') || courseName;
      const formationDeadline = readString(clsDoc.fields, 'formationDeadline');
      const ms = parseDueMs(formationDeadline);
      if (ms !== null && ms >= nowMs) {
        deadlines.push({
          courseName,
          title: 'Team formation deadline',
          dueDate: formationDeadline,
          sortMs: ms,
        });
      }
    }

    if (tasksRes.ok) {
      const tasksData = (await tasksRes.json()) as {
        documents?: Array<{ fields?: FirestoreFields }>;
      };
      for (const task of tasksData.documents || []) {
        const title = readString(task.fields, 'title') || 'Task';
        const dueDate = readString(task.fields, 'dueDate');
        const ms = parseDueMs(dueDate);
        if (ms !== null && ms >= nowMs) {
          deadlines.push({ courseName, title, dueDate, sortMs: ms });
        }
      }
    }
  }

  deadlines.sort((a, b) => a.sortMs - b.sortMs);
  return deadlines.slice(0, 10);
}

function buildAppUrl(base: string | undefined, view?: string): string | undefined {
  if (!base) return undefined;
  try {
    const u = new URL(base);
    if (view) u.searchParams.set('view', view);
    return u.toString();
  } catch {
    return base;
  }
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ ok: false });
    return;
  }

  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!webhookSecret && process.env.NODE_ENV === 'production') {
    res.status(503).json({ ok: false, error: 'Telegram webhook secret is not configured.' });
    return;
  }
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
  const settingsUrl = buildAppUrl(validUrl, 'settings');
  const firstName = message?.chat?.first_name;
  const username = message?.chat?.username || '';

  // Optional live Firestore lookup when FIREBASE_SERVICE_ACCOUNT_KEY is configured
  const sa = loadServiceAccount();
  let accessToken: string | null = null;
  let linkedUser: LinkedUserRecord | null = null;
  if (sa && (command === '/start' || command === '/status' || command === '/deadlines')) {
    try {
      accessToken = await getGoogleAccessToken(sa);
      if (accessToken) {
        linkedUser = await lookupLinkedUser(sa, accessToken, chatId);
      }
    } catch {
      linkedUser = null;
    }
  }

  let text = '';
  let buttonLabel = 'Open GROUPWARE';
  let buttonUrl = validUrl;

  if (command === '/start') {
    const linkCode = args[0]?.trim();
    const greeting = firstName?.trim() ? `Hi ${firstName.trim()}!` : 'Welcome to GROUPWARE Alerts!';
    if (linkCode && sa && accessToken) {
      const linked = await consumeLinkTokenAndLinkUser(sa, accessToken, linkCode, chatId, username);
      if (linked.ok) {
        buttonUrl = undefined;
        text = [
          `Connected! Welcome${linked.displayName ? `, ${linked.displayName}` : ''}!`,
          '',
          'Your Telegram is now linked to GROUPWARE.',
          'You will automatically receive:',
          '- Upcoming class and task deadlines',
          '- New tasks posted by your instructor',
          '- Join request approvals and final marks',
          '',
          'You can close Telegram and go back to GROUPWARE — it updates automatically.',
        ].join('\n');
      } else if (linked.reason === 'expired') {
        text = [
          'This link has expired (links stay valid for 10 minutes).',
          '',
          'Open GROUPWARE -> Profile Menu -> Telegram Alerts to start a fresh link.',
        ].join('\n');
      } else {
        text = [
          'This link is invalid or was already used.',
          '',
          'Open GROUPWARE -> Profile Menu -> Telegram Alerts to connect.',
        ].join('\n');
      }
    } else if (linkedUser) {
      buttonUrl = settingsUrl;
      buttonLabel = 'Open Settings';
      text = [
        `Welcome back, ${linkedUser.displayName}!`,
        '',
        `Status: Connected (${linkedUser.alertsEnabled ? 'Alerts ON' : 'Alerts Paused'})`,
        'Use /deadlines to check upcoming dates or /status anytime.',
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
    buttonUrl = settingsUrl;
    buttonLabel = 'Open Settings';
    if (linkedUser) {
      text = [
        'GROUPWARE Alerts Status',
        '',
        `Account: ${linkedUser.displayName}`,
        `Connection: Connected`,
        `Alerts: ${linkedUser.alertsEnabled ? 'ON' : 'Paused'}`,
        `Current mode: ${linkedUser.activeRoleMode === 'instructor' ? 'Instructor' : 'Student'}`,
      ].join('\n');
    } else if (sa) {
      text = [
        'Not linked to a GROUPWARE account yet.',
        '',
        'Open GROUPWARE -> Profile Menu -> Telegram Alerts to connect in one tap.',
      ].join('\n');
      buttonUrl = validUrl;
      buttonLabel = 'Open GROUPWARE';
    } else {
      text = 'GROUPWARE Alerts bot is active. Add FIREBASE_SERVICE_ACCOUNT_KEY in Vercel to show live account status here.';
    }
  } else if (command === '/deadlines') {
    if (linkedUser && sa && accessToken) {
      const items = await fetchUpcomingDeadlines(sa, accessToken, linkedUser.uid).catch(() => []);
      if (items.length === 0) {
        text = 'No upcoming deadlines found in your enrolled classes right now.';
      } else {
        const list = items.map((d) => `- ${d.dueDate} · ${d.courseName}: ${d.title}`);
        text = [`Upcoming Deadlines (${items.length})`, '', ...list].join('\n');
      }
      buttonLabel = 'Open Workspace';
    } else if (sa && !linkedUser) {
      text = 'Link your GROUPWARE account first to view your upcoming deadlines here.';
      buttonLabel = 'Open GROUPWARE';
    } else {
      text = 'Open your GROUPWARE workspace to view upcoming class and task deadlines.';
      buttonLabel = 'View Deadlines';
    }
  } else if (command === '/settings') {
    buttonUrl = settingsUrl;
    buttonLabel = 'Open Settings';
    text = 'Manage your Telegram alerts, SMS fallback, and profile inside GROUPWARE Settings.';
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
