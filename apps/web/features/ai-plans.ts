import { playUci, type Color, type Square } from '@chess-coach/chess-core';
import { gameAt, type Study } from '@chess-coach/study-tree';
import {
  ENGINE_VERSION,
  type EngineAnalysis,
} from '@chess-coach/stockfish-client';

export type AiPlan = {
  playerUci: string;
  playerSan: string;
  aiUci: string;
  aiSan: string;
  from: Square;
  to: Square;
};

// The human moves next after an AI turn. Each arrow is the AI's first reply
// in a legally replayed candidate line, conditional on that human move.
export function potentialAiReplies(
  study: Study,
  analysis: EngineAnalysis | undefined,
  aiColor: Color,
): AiPlan[] {
  const selected = study.nodes[study.selectedNodeId];
  if (
    !analysis ||
    !selected?.moveUci ||
    selected.origin !== 'engine' ||
    analysis.engineVersion !== ENGINE_VERSION
  )
    return [];
  const current = gameAt(study);
  if (
    current.isGameOver() ||
    current.turn() === aiColor ||
    analysis.fen !== current.fen()
  )
    return [];
  const plans: AiPlan[] = [];
  const seen = new Set<string>();
  for (const line of [...analysis.lines]
    .slice(0, 5)
    .sort((a, b) => a.rank - b.rank)) {
    if (line.uciMoves.length < 2 || line.uciMoves.length > 100) continue;
    try {
      const replayed = gameAt(study);
      const player = playUci(replayed, line.uciMoves[0]!);
      const ai = playUci(replayed, line.uciMoves[1]!);
      // Validate the entire bounded PV, not only its visible two-ply prefix.
      for (const uci of line.uciMoves.slice(2)) playUci(replayed, uci);
      const geometry = ai.from + ai.to;
      const piece = current.get(ai.from);
      if (
        ai.color !== aiColor ||
        piece?.color !== aiColor ||
        piece.type !== ai.piece ||
        seen.has(geometry)
      )
        continue;
      seen.add(geometry);
      plans.push({
        playerUci: line.uciMoves[0]!,
        playerSan: player.san,
        aiUci: line.uciMoves[1]!,
        aiSan: ai.san,
        from: ai.from,
        to: ai.to,
      });
      if (plans.length === 3) break;
    } catch {
      // An invalid/terminal line supports no displayed plan; try another PV.
    }
  }
  return plans;
}

export const AI_PLAN_COLORS = ['#2563eb', '#c06b0a', '#9333ea'] as const;
