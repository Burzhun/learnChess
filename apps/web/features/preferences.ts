import { create } from 'zustand';
import { preferencesSchema, type Preferences } from '@chess-coach/contracts';
export const usePreferences = create<{
  preferences: Preferences;
  update: (patch: Partial<Preferences>) => void;
}>((set, get) => ({
  preferences: {
    orientation: 'white',
    level: 'beginner',
    coachingStrength: 'expert',
    boardTheme: 'brown',
    pageTheme: 'dark',
    showAiPlans: false,
    engineEnabled: true,
    engine: { type: 'time', value: 300, multipv: 3 },
  },
  update: (patch) =>
    set({
      preferences: preferencesSchema.parse({ ...get().preferences, ...patch }),
    }),
}));
