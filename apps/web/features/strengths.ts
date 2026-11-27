import type { Preferences, StrengthLevel } from '@chess-coach/contracts';
import type { SearchSettings } from '@chess-coach/stockfish-client';
export const STRENGTH_LEVELS = [
  { id: 'beginner', name: 'Beginner', skill: 0, time: 250 },
  { id: 'club', name: 'Club', skill: 8, time: 400 },
  { id: 'strong', name: 'Strong', skill: 16, time: 800 },
  { id: 'expert', name: 'Expert', skill: 20, time: 1200 },
] as const;
export function strengthSettings(
  level: StrengthLevel,
  override?: Preferences['engine'],
): SearchSettings {
  const preset = STRENGTH_LEVELS.find((item) => item.id === level)!;
  return {
    type: override?.type ?? 'time',
    value: override?.value ?? preset.time,
    multipv: override?.multipv ?? 5,
    skillLevel: preset.skill,
  };
}
export const coachingSettings = (
  preferences: Preferences,
  level: StrengthLevel = preferences.coachingStrength,
) => strengthSettings(level, preferences.engine);
export const opponentSettings = (
  level: StrengthLevel,
  preferences: Preferences,
) => coachingSettings(preferences, level);
