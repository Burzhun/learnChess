import { expect, it } from 'vitest';
import { preferencesSchema } from '@chess-coach/contracts';
import {
  STRENGTH_LEVELS,
  strengthSettings,
  coachingSettings,
  opponentSettings,
} from './strengths';
const legacy = {
  orientation: 'white',
  level: 'beginner',
  engineEnabled: true,
  engine: { type: 'time', value: 300, multipv: 3 },
};
it('uses identical skill, time and candidate settings at equal coach/opponent levels', () => {
  for (const level of STRENGTH_LEVELS) {
    const settings = strengthSettings(level.id);
    const preferences = preferencesSchema.parse({
      ...legacy,
      coachingStrength: level.id,
      engine: {
        type: settings.type,
        value: settings.value,
        multipv: settings.multipv,
      },
    });
    expect(opponentSettings(level.id, preferences)).toEqual(
      coachingSettings(preferences),
    );
    expect(settings.skillLevel).toBe(level.skill);
    expect(settings.value).toBe(level.time);
  }
});
it('always uses opponent difficulty for coaching, ignoring a different study preference while retaining advanced settings', () => {
  const preferences = preferencesSchema.parse({
    ...legacy,
    coachingStrength: 'club',
    engine: { type: 'depth', value: 10, multipv: 1 },
  });
  expect(opponentSettings('club', preferences)).toEqual(
    coachingSettings(preferences),
  );
  expect(opponentSettings('expert', preferences)).toEqual(
    coachingSettings(preferences, 'expert'),
  );
  expect(opponentSettings('expert', preferences)).toMatchObject({
    type: 'depth',
    value: 10,
    multipv: 1,
    skillLevel: 20,
  });
  expect(opponentSettings('club', preferences)).not.toEqual(
    opponentSettings('expert', preferences),
  );
});
it('migrates old preferences without losing settings and rejects untrusted theme/strength values', () => {
  expect(preferencesSchema.parse(legacy)).toMatchObject({
    boardTheme: 'sage',
    pageTheme: 'dark',
    showAiPlans: false,
    coachingStrength: 'expert',
    engine: legacy.engine,
  });
  expect(
    preferencesSchema.safeParse({
      ...legacy,
      boardTheme: 'url(javascript:bad)',
    }).success,
  ).toBe(false);
  expect(
    preferencesSchema.parse({ ...legacy, showAiPlans: true }).showAiPlans,
  ).toBe(true);
  expect(
    preferencesSchema.safeParse({ ...legacy, showAiPlans: 'yes' }).success,
  ).toBe(false);
  expect(
    preferencesSchema.safeParse({ ...legacy, pageTheme: 'url(javascript:bad)' })
      .success,
  ).toBe(false);
  expect(
    preferencesSchema.safeParse({ ...legacy, coachingStrength: 'unlimited' })
      .success,
  ).toBe(false);
});
