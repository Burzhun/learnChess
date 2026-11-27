import { z } from 'zod';
export const strengthLevelSchema = z.enum([
  'beginner',
  'club',
  'strong',
  'expert',
]);
export type StrengthLevel = z.infer<typeof strengthLevelSchema>;
export const boardThemeSchema = z.enum([
  'sage',
  'brown',
  'blue',
  'green',
  'purple',
  'gray',
]);
export const preferencesSchema = z
  .object({
    orientation: z.enum(['white', 'black']),
    level: z.enum(['beginner', 'intermediate']),
    coachingStrength: strengthLevelSchema.default('expert'),
    boardTheme: boardThemeSchema.default('sage'),
    pageTheme: z.enum(['dark', 'light', 'system']).default('dark'),
    showAiPlans: z.boolean().default(false),
    engineEnabled: z.boolean(),
    engine: z
      .object({
        type: z.enum(['time', 'depth']),
        value: z.number().int().min(1).max(2000),
        multipv: z.union([z.literal(1), z.literal(3), z.literal(5)]),
      })
      .refine((s) => s.type !== 'depth' || s.value <= 20),
  })
  .strict();
export type Preferences = z.infer<typeof preferencesSchema>;
