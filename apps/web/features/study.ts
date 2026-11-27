import { create } from 'zustand';
import {
  addMove,
  createStudy,
  selectNode,
  type Study,
} from '@chess-coach/study-tree';

interface StudyState {
  study: Study;
  move: (uci: string) => boolean;
  select: (id: string) => void;
  replace: (study: Study) => void;
}
export const useStudy = create<StudyState>((set, get) => ({
  study: createStudy(),
  move: (uci) => {
    try {
      set({ study: addMove(get().study, uci) });
      return true;
    } catch {
      return false;
    }
  },
  select: (id) => set({ study: selectNode(get().study, id) }),
  replace: (study) => set({ study }),
}));
