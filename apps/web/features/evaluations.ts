import { create } from 'zustand';
import type { EngineAnalysis } from '@chess-coach/stockfish-client';
export const useEvaluations = create<{
  values: Record<string, EngineAnalysis>;
  put: (id: string, value: EngineAnalysis) => void;
}>((set, get) => ({
  values: {},
  put: (id, value) => {
    const entries = Object.entries({ ...get().values, [id]: value });
    set({ values: Object.fromEntries(entries.slice(-2000)) });
  },
}));
