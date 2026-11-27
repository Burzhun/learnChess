import { z } from 'zod';
export * from './community';
export {
  preferencesSchema,
  strengthLevelSchema,
  boardThemeSchema,
  type StrengthLevel,
  type Preferences,
} from './preferences';
export {
  aiRequestSchema,
  aiExplanationSchema,
  aiResponseSchema,
  type AiRequest,
  type AiExplanation,
} from './ai';

export const healthSchema = z
  .object({ status: z.literal('ok'), service: z.literal('chess-coach-api') })
  .strict();
export type Health = z.infer<typeof healthSchema>;
