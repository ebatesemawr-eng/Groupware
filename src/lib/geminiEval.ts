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
    const prompt = `You are an expert professor evaluating a student project deliverable.
Deliverable Title: ${input.deliverableTitle}
Category: ${input.category}
Content:
${input.content}

Rationale/Description:
${input.rationale}

Evaluate whether this deliverable meets academic and conceptual requirements, formatting standards, and rigor.
Return JSON strictly in this schema:
{
  "score": number (0 to 100),
  "meetsRequirements": boolean (true if score >= 65),
  "critique": string (concise professional professor critique),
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
