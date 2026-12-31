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
  const { members, maxMarks, weights, equityCurve } = parsed.data;
  const report = calculateAssessment(members, maxMarks, weights, equityCurve);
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
  const { workspaceTitle, courseCode, members, maxMarks, weights, equityCurve } = parsed.data;
  const report = calculateAssessment(members, maxMarks, weights, equityCurve);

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
