import { z } from 'zod';
export const uciSchema = z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
export const aiRequestSchema = z
  .object({
    fenBefore: z.string().max(200),
    moveUci: uciSchema,
    level: z.enum(['beginner', 'intermediate']).default('beginner'),
    language: z.literal('en').default('en'),
    analysisEvidence: z.unknown().optional(),
  })
  .strict();
export type AiRequest = z.infer<typeof aiRequestSchema>;
export const aiExplanationSchema = z
  .object({
    summary: z.string().min(1).max(400),
    why: z.string().min(1).max(700),
    opponentPlan: z.string().max(300),
    betterMoveExplanation: z.string().max(300),
    referencedLineUci: z.array(uciSchema).max(1),
    caveat: z.string().max(300),
  })
  .strict();
export type AiExplanation = z.infer<typeof aiExplanationSchema>;
export const aiResponseSchema = z
  .object({
    source: z.literal('llm'),
    cached: z.boolean(),
    explanation: aiExplanationSchema,
  })
  .strict();
