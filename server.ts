import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { z } from 'zod';
import { calculateAssessment } from './src/lib/assessmentMath.ts';
import { canonicalAuditPayload } from './src/lib/crypto.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

const MemberInputSchema = z.object({
  uid: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  displayName: z.string().min(1).max(80),
  teamRole: z.enum(['instructor', 'lead', 'member']),
  avatarUrl: z.string().max(500),
  proposalsCreated: z.number().min(0).max(10000),
  proposalsCommitted: z.number().min(0).max(10000),
  proposalsRejected: z.number().min(0).max(10000),
  reviewsCast: z.number().min(0).max(10000),
  weightedImpact: z.number().min(0).max(100000),
  instructorFinalMark: z.number().min(0).max(1000).optional(),
  instructorFeedback: z.string().max(600).optional(),
});

const AssessmentRequestSchema = z.object({
  members: z.array(MemberInputSchema).max(60),
  maxMarks: z.number().min(1).max(1000),
  weights: z.object({
    proposals: z.number().min(0).max(100),
    commits: z.number().min(0).max(100),
    reviews: z.number().min(0).max(100),
    consistency: z.number().min(0).max(100),
  }),
  equityCurve: z.enum(['linear', 'dampened', 'tiered']).default('linear'),
  teamScore: z.number().min(0).max(1000).optional(),
});

const AuditEventSchema = z.object({
  id: z.string().min(1).max(128),
  workspaceId: z.string().min(1).max(128),
  actorId: z.string().min(1).max(128),
  action: z.string().min(1).max(64),
  targetId: z.string().min(1).max(128),
  summary: z.string().min(1).max(300),
  weightPoints: z.number().min(0).max(100),
  prevHash: z.string().regex(/^[a-f0-9]{64}$/),
});

const AuditVerifySchema = z.object({
  logs: z.array(AuditEventSchema.extend({ digest: z.string().regex(/^[a-f0-9]{64}$/) })).max(500),
});

const ExportCsvSchema = z.object({
  workspaceTitle: z.string().min(1).max(100),
  courseCode: z.string().min(1).max(40),
  members: z.array(MemberInputSchema).max(60),
  maxMarks: z.number().min(1).max(1000),
  weights: z.object({
    proposals: z.number().min(0).max(100),
    commits: z.number().min(0).max(100),
    reviews: z.number().min(0).max(100),
    consistency: z.number().min(0).max(100),
  }),
  equityCurve: z.enum(['linear', 'dampened', 'tiered']).default('linear'),
  teamScore: z.number().min(0).max(1000).optional(),
});

function sha256Hex(payload: string): string {
  return crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
}

function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'groupware-api', timestamp: new Date().toISOString() });
});

const CaptchaVerifySchema = z.object({
  token: z.string().min(1).max(2048),
});

app.post('/api/captcha/verify', async (req, res) => {
  const parsed = CaptchaVerifySchema.safeParse(req.body);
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
    const remoteIp = req.ip;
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

    res.json({ ok: true });
  } catch {
    res.status(502).json({ ok: false, error: 'Unable to reach CAPTCHA verification service.' });
  }
});

import { evaluateDeliverableWithGemini, verifyRosterMatchesWithGemini } from './src/lib/geminiEval.ts';
import {
  buildDeadlineSmsMessage,
  buildTestSmsMessage,
  normalizePhoneNumber,
  sendSmsMessage,
} from './src/lib/smsService.ts';
import {
  buildDeadlineTelegramMessage,
  buildTestTelegramMessage,
  buildWelcomeTelegramMessage,
  findTelegramStartLink,
  getTelegramBotUsername,
  resolveTelegramProvider,
  resolveTelegramRoleTag,
  sendTelegramMessage,
  shouldSendTelegramEvent,
} from './src/lib/telegramService.ts';

app.post('/api/telegram/webhook', async (req, res) => {
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!webhookSecret && process.env.NODE_ENV === 'production') {
    res.status(503).json({ ok: false, error: 'Telegram webhook secret is not configured.' });
    return;
  }
  if (webhookSecret) {
    const incomingSecret = req.headers['x-telegram-bot-api-secret-token'];
    if (incomingSecret !== webhookSecret) {
      res.status(401).json({ ok: false });
      return;
    }
  }

  const message = req.body?.message as
    | {
        text?: string;
        chat?: { id?: number | string; first_name?: string };
      }
    | undefined;

  const chatId = message?.chat?.id !== undefined ? String(message.chat.id) : '';
  const rawText = (message?.text || '').trim();
  if (!chatId || !rawText) {
    res.json({ ok: true });
    return;
  }

  const [cmdPart, ...args] = rawText.split(/\s+/);
  const command = cmdPart.toLowerCase().split('@')[0];
  const appUrl = (process.env.APP_URL || '').trim();
  const validUrl = /^https?:\/\//i.test(appUrl) ? appUrl : undefined;
  const firstName = message?.chat?.first_name;

  if (command === '/start') {
    const linkCode = args[0]?.trim();
    const text = linkCode
      ? `${buildWelcomeTelegramMessage(firstName)}\n\nWe received your link request! Go back to GROUPWARE -> Settings -> Verify Connection to finish linking.`
      : buildWelcomeTelegramMessage(firstName);
    await sendTelegramMessage({
      chatId,
      text,
      buttonLabel: 'Open GROUPWARE',
      buttonUrl: validUrl,
    });
  } else if (command === '/help') {
    await sendTelegramMessage({
      chatId,
      text: [
        'GROUPWARE Alerts — Help',
        '',
        'You will be notified for:',
        '- Upcoming class and task deadlines',
        '- New tasks posted by your instructor',
        '- Join request approvals / rejections',
        '- Published final marks',
        '',
        'Commands: /start, /status, /deadlines, /settings, /help',
      ].join('\n'),
      buttonLabel: 'Open GROUPWARE',
      buttonUrl: validUrl,
    });
  } else if (command === '/status') {
    await sendTelegramMessage({
      chatId,
      text: 'GROUPWARE Alerts bot is active and ready. Open Settings in GROUPWARE to verify, pause, or disconnect your account anytime.',
      buttonLabel: 'Check Settings',
      buttonUrl: validUrl,
    });
  } else if (command === '/deadlines') {
    await sendTelegramMessage({
      chatId,
      text: 'Open your GROUPWARE workspace to view all upcoming class and task deadlines with live countdowns.',
      buttonLabel: 'View Deadlines',
      buttonUrl: validUrl,
    });
  } else if (command === '/settings') {
    await sendTelegramMessage({
      chatId,
      text: 'Manage your Telegram alerts, SMS fallback, and profile inside GROUPWARE Settings.',
      buttonLabel: 'Open Settings',
      buttonUrl: validUrl,
    });
  }

  res.json({ ok: true });
});

app.get('/api/telegram/status', (_req, res) => {
  const provider = resolveTelegramProvider();
  const botUsername = getTelegramBotUsername();
  res.json({
    ok: true,
    provider,
    configured: provider === 'telegram' && Boolean(botUsername),
    botUsername: botUsername || null,
  });
});

const TelegramCheckLinkSchema = z.object({
  linkCode: z.string().min(4).max(80).regex(/^[a-zA-Z0-9_-]+$/),
});

app.post('/api/telegram/check-link', async (req, res) => {
  const parsed = TelegramCheckLinkSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, linked: false, error: 'Invalid Telegram link code.' });
    return;
  }
  const result = await findTelegramStartLink(parsed.data.linkCode);
  res.status(result.ok ? 200 : 502).json(result);
});

const TelegramTestRequestSchema = z.object({
  chatId: z.string().min(1).max(64),
  displayName: z.string().max(80).optional(),
});

const TelegramEventRequestSchema = z.object({
  chatId: z.string().min(1).max(64),
  type: z.string().min(1).max(64).optional(),
  targetMode: z.enum(['student', 'instructor']).optional(),
  title: z.string().min(1).max(120),
  message: z.string().min(1).max(400),
  actorName: z.string().max(80).optional(),
  appUrl: z.string().max(300).optional(),
});

app.post('/api/telegram/send-event', async (req, res) => {
  const parsed = TelegramEventRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid Telegram event payload.' });
    return;
  }
  if (parsed.data.type && !shouldSendTelegramEvent(parsed.data.type)) {
    res.json({ ok: true, skipped: true, reason: 'Event type is in-app only.' });
    return;
  }
  const roleTag = resolveTelegramRoleTag({
    targetMode: parsed.data.targetMode,
    type: parsed.data.type,
  });
  const lines = [
    `${roleTag} GROUPWARE: ${parsed.data.title.trim()}`,
    '',
    parsed.data.message.trim(),
  ];
  if (parsed.data.actorName?.trim()) {
    lines.push('', `By: ${parsed.data.actorName.trim()}`);
  }
  const url = (parsed.data.appUrl || process.env.APP_URL || '').trim();
  const result = await sendTelegramMessage({
    chatId: parsed.data.chatId,
    text: lines.join('\n'),
    buttonLabel: 'Open GROUPWARE',
    buttonUrl: /^https?:\/\//i.test(url) ? url : undefined,
  });
  res.status(result.ok ? 200 : 502).json(result);
});

app.post('/api/telegram/send-test', async (req, res) => {
  const parsed = TelegramTestRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Connect your Telegram account first.' });
    return;
  }
  const text = buildTestTelegramMessage(parsed.data.displayName);
  const appUrl = (process.env.APP_URL || '').trim();
  const result = await sendTelegramMessage({
    chatId: parsed.data.chatId,
    text,
    buttonLabel: 'Open GROUPWARE',
    buttonUrl: /^https?:\/\//i.test(appUrl) ? appUrl : undefined,
  });
  res.status(result.ok ? 200 : 502).json(result);
});

const TelegramDeadlineItemSchema = z.object({
  chatId: z.string().min(1).max(64),
  courseName: z.string().min(1).max(120),
  taskTitle: z.string().min(1).max(140),
  dueDate: z.string().min(1).max(40),
  targetMode: z.enum(['student', 'instructor']).optional(),
  appUrl: z.string().max(300).optional(),
  dedupeKey: z.string().min(1).max(160).optional(),
});

const TelegramBatchRequestSchema = z.object({
  reminders: z.array(TelegramDeadlineItemSchema).min(1).max(100),
});

app.post('/api/telegram/send-deadline-reminders', async (req, res) => {
  const cronSecret = process.env.TELEGRAM_CRON_SECRET?.trim() || process.env.SMS_CRON_SECRET?.trim();
  if (!cronSecret && process.env.NODE_ENV === 'production') {
    res.status(503).json({ ok: false, error: 'Telegram reminder secret is not configured.' });
    return;
  }
  if (cronSecret) {
    const authHeader = req.headers.authorization || '';
    if (authHeader !== `Bearer ${cronSecret}`) {
      res.status(401).json({ ok: false, error: 'Unauthorized Telegram reminder request.' });
      return;
    }
  }

  const parsed = TelegramBatchRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid Telegram reminder payload.', details: parsed.error.flatten() });
    return;
  }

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
    const text = buildDeadlineTelegramMessage({
      courseName: item.courseName,
      taskTitle: item.taskTitle,
      dueDate: item.dueDate,
      targetMode: item.targetMode,
      appUrl: targetUrl,
    });
    const sendRes = await sendTelegramMessage({
      chatId: item.chatId,
      text,
      buttonLabel: 'Open Workspace',
      buttonUrl: /^https?:\/\//i.test(targetUrl) ? targetUrl : undefined,
    });
    if (sendRes.ok) sent += 1;
    else failed += 1;
    results.push(sendRes);
  }

  res.json({ ok: failed === 0, sent, failed, skipped, results });
});

const SmsTestRequestSchema = z.object({
  phoneNumber: z.string().min(7).max(24),
  displayName: z.string().max(80).optional(),
});

const SmsDeadlineItemSchema = z.object({
  phoneNumber: z.string().min(7).max(24),
  courseName: z.string().min(1).max(120),
  taskTitle: z.string().min(1).max(140),
  dueDate: z.string().min(1).max(40),
  dedupeKey: z.string().min(1).max(160).optional(),
});

const SmsBatchRequestSchema = z.object({
  reminders: z.array(SmsDeadlineItemSchema).min(1).max(100),
});

app.post('/api/sms/send-test', async (req, res) => {
  const parsed = SmsTestRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Enter a valid phone number (e.g. 0911223344 or +251911223344).' });
    return;
  }

  const normalized = normalizePhoneNumber(parsed.data.phoneNumber);
  if (!normalized) {
    res.status(400).json({ ok: false, error: 'Invalid phone number format. Use 09XXXXXXXX, 07XXXXXXXX, or +251XXXXXXXXX.' });
    return;
  }

  const message = buildTestSmsMessage(parsed.data.displayName);
  const result = await sendSmsMessage({ to: normalized, message });
  res.status(result.ok ? 200 : 502).json(result);
});

app.post('/api/sms/send-deadline-reminders', async (req, res) => {
  const cronSecret = process.env.SMS_CRON_SECRET?.trim();
  if (!cronSecret && process.env.NODE_ENV === 'production') {
    res.status(503).json({ ok: false, error: 'SMS reminder secret is not configured.' });
    return;
  }
  if (cronSecret) {
    const authHeader = req.headers.authorization || '';
    if (authHeader !== `Bearer ${cronSecret}`) {
      res.status(401).json({ ok: false, error: 'Unauthorized SMS reminder request.' });
      return;
    }
  }

  const parsed = SmsBatchRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid deadline reminder payload.', details: parsed.error.flatten() });
    return;
  }

  const seen = new Set<string>();
  const results = [];
  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const item of parsed.data.reminders) {
    const normalized = normalizePhoneNumber(item.phoneNumber);
    if (!normalized) {
      failed += 1;
      results.push({ ok: false, to: item.phoneNumber, error: 'Invalid phone number.' });
      continue;
    }
    const key = item.dedupeKey || `${normalized}|${item.courseName}|${item.taskTitle}|${item.dueDate}`;
    if (seen.has(key)) {
      skipped += 1;
      continue;
    }
    seen.add(key);

    const message = buildDeadlineSmsMessage({
      courseName: item.courseName,
      taskTitle: item.taskTitle,
      dueDate: item.dueDate,
    });
    const sendRes = await sendSmsMessage({ to: normalized, message });
    if (sendRes.ok) sent += 1;
    else failed += 1;
    results.push(sendRes);
  }

  res.json({ ok: failed === 0, sent, failed, skipped, results });
});

const AiEvalRequestSchema = z.object({
  deliverableTitle: z.string().min(1).max(140),
  category: z.string().min(1).max(60),
  content: z.string().min(1).max(4000),
  rationale: z.string().max(1000).optional(),
  requirements: z.string().max(1500).optional(),
  evaluationTarget: z.literal('master_deliverable'),
});

const AiRosterVerifySchema = z.object({
  roster: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        email: z.string().min(3).max(160),
      }),
    )
    .min(1)
    .max(250),
  pendingRequests: z
    .array(
      z.object({
        userId: z.string().min(1).max(128),
        displayName: z.string().min(1).max(120),
        email: z.string().min(3).max(160),
      }),
    )
    .min(1)
    .max(150),
});

app.post('/api/ai/evaluate', async (req, res) => {
  const parsed = AiEvalRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid AI evaluation payload', details: parsed.error.flatten() });
    return;
  }
  try {
    const result = await evaluateDeliverableWithGemini(parsed.data);
    res.json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'AI compliance check failed.';
    res.status(502).json({ error: msg });
  }
});

app.post('/api/ai/verify-roster', async (req, res) => {
  const parsed = AiRosterVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid roster verification payload', details: parsed.error.flatten() });
    return;
  }
  try {
    const result = await verifyRosterMatchesWithGemini(parsed.data);
    res.json(result);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'AI roster verification failed.';
    res.status(502).json({ error: msg });
  }
});

app.post('/api/assessment/calculate', (req, res) => {
  const parsed = AssessmentRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid assessment payload', details: parsed.error.flatten() });
    return;
  }
  const { members, maxMarks, weights, equityCurve, teamScore } = parsed.data;
  const report = calculateAssessment(members, maxMarks, weights, equityCurve, teamScore);
  res.json(report);
});

app.post('/api/audit/digest', (req, res) => {
  const parsed = AuditEventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid audit event payload', details: parsed.error.flatten() });
    return;
  }
  const digest = sha256Hex(canonicalAuditPayload(parsed.data));
  res.json({ digest });
});

app.post('/api/audit/verify', (req, res) => {
  const parsed = AuditVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid audit chain payload', details: parsed.error.flatten() });
    return;
  }
  const { logs } = parsed.data;
  let brokenLogId: string | null = null;
  let reason: string | null = null;
  const digestSet = new Set(logs.map((l) => l.digest));

  for (const log of logs) {
    const expected = sha256Hex(canonicalAuditPayload(log));
    if (expected !== log.digest) {
      brokenLogId = log.id;
      reason = 'Payload digest mismatch detected.';
      break;
    }
    const isGenesis = log.prevHash === '0'.repeat(64);
    if (!isGenesis && !digestSet.has(log.prevHash)) {
      // Allow partial windowed log history if more than 0 logs match genesis
      brokenLogId = log.id;
      reason = 'Broken chain link: previous hash missing from ledger.';
      break;
    }
  }

  res.json({
    valid: brokenLogId === null,
    checkedCount: logs.length,
    brokenLogId,
    reason,
    verifiedAt: new Date().toISOString(),
  });
});

app.post('/api/export/csv', (req, res) => {
  const parsed = ExportCsvSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid export request', details: parsed.error.flatten() });
    return;
  }
  const { workspaceTitle, courseCode, members, maxMarks, weights, equityCurve, teamScore } = parsed.data;
  const report = calculateAssessment(members, maxMarks, weights, equityCurve, teamScore);

  const header = [
    'Rank',
    'Student Name',
    'Role',
    'Submissions Created',
    'Approved Submissions',
    'Rejected Submissions',
    'Reviews Cast',
    'Approval Rate (%)',
    'Contribution Share (%)',
    'Equal Baseline (%)',
    'Standing',
    `Suggested Mark (/ ${report.maxMarks})`,
    `Instructor Final Mark (/ ${report.maxMarks})`,
    'Instructor Feedback',
  ];

  const rows = report.members.map((m) => [
    m.rank,
    m.displayName,
    m.teamRole,
    m.proposalsCreated,
    m.proposalsCommitted,
    m.proposalsRejected,
    m.reviewsCast,
    m.approvalRate,
    m.contributionPercent,
    m.equalBaselinePercent,
    m.standing === 'below_baseline' ? 'Below Baseline' : m.standing === 'leading' ? 'Leading' : 'On Track',
    m.roundedMark,
    m.instructorFinalMark !== undefined ? m.instructorFinalMark : 'Pending Teacher',
    m.instructorFeedback || '',
  ]);

  const lines = [
    [escapeCsvCell(`GROUPWARE Assessment Report`), escapeCsvCell(courseCode), escapeCsvCell(workspaceTitle)].join(','),
    [
      escapeCsvCell(`Equity Curve: ${report.equityCurve}`),
      escapeCsvCell(`Max Marks: ${report.maxMarks}`),
      escapeCsvCell(`Weights (P/C/R/Q): ${report.weights.proposals}/${report.weights.commits}/${report.weights.reviews}/${report.weights.consistency}`),
      escapeCsvCell(`Gini Index: ${report.giniCoefficient}`),
    ].join(','),
    '',
    header.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];

  const safeFilename = `${courseCode.replace(/[^a-zA-Z0-9_-]/g, '_')}_groupware_grades.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
  res.send(lines.join('\r\n'));
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GROUPWARE server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
