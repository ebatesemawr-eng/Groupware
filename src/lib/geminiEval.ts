import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export async function evaluateDeliverableWithGemini(input: {
  deliverableTitle: string;
  category: string;
  content: string;
  rationale?: string;
  requirements?: string;
}): Promise<{
  score: number; // 0 to 100
  meetsRequirements: boolean;
  critique: string;
  suggestions: string[];
}> {
  if (!process.env.GEMINI_API_KEY) {
    return {
      score: 85,
      meetsRequirements: true,
      critique: 'Gemini API key not configured. Default evaluation applied.',
      suggestions: ['Configure GEMINI_API_KEY in Settings > Secrets for live AI evaluation.'],
    };
  }

  try {
    const requirementsBlock = input.requirements?.trim()
      ? `\nInstructor Task Requirements:\n${input.requirements.trim()}\n`
      : '';
    const prompt = `You are an expert professor evaluating a student project deliverable.
Deliverable Title: ${input.deliverableTitle}
Category: ${input.category}
${requirementsBlock}
Submitted Content:
${input.content}

Student Rationale / Description:
${input.rationale || 'None provided'}

Evaluate strictly whether this submitted deliverable fulfills the instructor task requirements (if provided), academic rigor, completeness, and formatting standards.
Return JSON strictly in this schema:
{
  "score": number (0 to 100),
  "meetsRequirements": boolean (true if score >= 65 and key requirements are fulfilled),
  "critique": string (concise professional professor critique referencing requirement fulfillment),
  "suggestions": string[] (array of 2-3 specific recommendations)
}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            score: { type: 'number' },
            meetsRequirements: { type: 'boolean' },
            critique: { type: 'string' },
            suggestions: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['score', 'meetsRequirements', 'critique', 'suggestions'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
    return {
      score: typeof parsed.score === 'number' ? parsed.score : 80,
      meetsRequirements: typeof parsed.meetsRequirements === 'boolean' ? parsed.meetsRequirements : true,
      critique: typeof parsed.critique === 'string' ? parsed.critique : 'Deliverable meets basic requirements.',
      suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
    };
  } catch (error) {
    console.error('Gemini evaluation error:', error);
    return {
      score: 75,
      meetsRequirements: true,
      critique: 'AI evaluation service unavailable. Provisional score assigned.',
      suggestions: ['Review manually for grading accuracy.'],
    };
  }
}

export interface RosterMatchItem {
  userId: string;
  matchedRosterName: string;
  matchedRosterEmail: string;
  confidence: 'exact' | 'high' | 'medium';
  reason: string;
}

export async function verifyRosterMatchesWithGemini(input: {
  roster: Array<{ name: string; email: string }>;
  pendingRequests: Array<{ userId: string; displayName: string; email: string }>;
}): Promise<{ matches: RosterMatchItem[]; summary: string }> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (input.roster.length === 0 || input.pendingRequests.length === 0) {
    return {
      matches: [],
      summary: 'No roster entries or pending student requests to verify.',
    };
  }

  const prompt = `You are an automated academic registrar verifying student class join requests against an instructor's official CSV roster.
Compare each pending student join request (displayName, email) against the official roster list (name, email).
Approve ONLY students who clearly belong to the official roster:
- Exact or case-insensitive email match (or minor university subdomain alias with matching full name).
- Strong name + email correspondence (e.g. "Jane Doe" with "jane.doe@..." matching roster "Doe, Jane" / "jane.doe@...").
- Do NOT match unrelated people. When uncertain, exclude them so the instructor can review manually.

Official Class Roster CSV:
${JSON.stringify(input.roster, null, 2)}

Pending Join Requests:
${JSON.stringify(input.pendingRequests, null, 2)}

Return strictly JSON matching the schema.`;

  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          matches: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                userId: { type: 'string' },
                matchedRosterName: { type: 'string' },
                matchedRosterEmail: { type: 'string' },
                confidence: { type: 'string', enum: ['exact', 'high', 'medium'] },
                reason: { type: 'string' },
              },
              required: ['userId', 'matchedRosterName', 'matchedRosterEmail', 'confidence', 'reason'],
            },
          },
          summary: { type: 'string' },
        },
        required: ['matches', 'summary'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
  const validPendingIds = new Set(input.pendingRequests.map((r) => r.userId));
  const rawMatches = Array.isArray(parsed.matches) ? (parsed.matches as unknown[]) : [];
  const matches: RosterMatchItem[] = rawMatches
    .filter(
      (m: unknown): m is RosterMatchItem =>
        Boolean(
          m &&
            typeof m === 'object' &&
            'userId' in m &&
            typeof (m as RosterMatchItem).userId === 'string' &&
            validPendingIds.has((m as RosterMatchItem).userId),
        ),
    )
    .map((m: RosterMatchItem) => ({
      userId: m.userId,
      matchedRosterName: String(m.matchedRosterName || ''),
      matchedRosterEmail: String(m.matchedRosterEmail || ''),
      confidence: m.confidence === 'exact' || m.confidence === 'high' ? m.confidence : 'medium',
      reason: String(m.reason || 'Matched official roster.'),
    }));

  return {
    matches,
    summary:
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim()
        : `Matched ${matches.length} of ${input.pendingRequests.length} pending student request(s).`,
  };
}

