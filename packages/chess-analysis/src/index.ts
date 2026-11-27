import { toUci, type Chess } from '@chess-coach/chess-core';
export { detectEvidence, RULES_VERSION, type Evidence } from './evidence';
export { positionWeaknesses, type PositionWeakness } from './weaknesses';
import {
  type EngineAnalysis,
  type EngineScore,
} from '@chess-coach/stockfish-client';
export type Verdict =
  'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'unknown';
export interface Comparison {
  verdict: Verdict;
  summary: string;
  lossCp?: number;
  bestAlternativeUci?: string;
  opponentReplyUci?: string;
  confidence: 'medium' | 'low';
}
export function compareMove(
  parent: EngineAnalysis | undefined,
  child: EngineAnalysis | undefined,
  game: Chess,
  uci: string,
): Comparison {
  const played = game.history({ verbose: true }).at(-1);
  if (
    !played ||
    toUci(played) !== uci ||
    (parent && parent.fen !== played.before) ||
    (child && child.fen !== played.after)
  )
    return {
      verdict: 'unknown',
      summary: 'The comparison does not match the selected study path.',
      confidence: 'low',
    };
  if (game.isCheckmate())
    return { verdict: 'best', summary: 'Checkmate.', confidence: 'medium' };
  if (game.isDraw())
    return {
      verdict: 'unknown',
      summary: 'This path reaches a drawn game.',
      confidence: 'medium',
    };
  const before = parent?.lines[0];
  const after = child?.lines[0];
  if (
    !parent ||
    !child ||
    !before ||
    !after ||
    !parent.complete ||
    !child.complete ||
    parent.depthReached < 6 ||
    child.depthReached < 6 ||
    parent.engineVersion !== child.engineVersion ||
    JSON.stringify(parent.limit) !== JSON.stringify(child.limit)
  )
    return {
      verdict: 'unknown',
      summary:
        'Await a completed comparison. Short or partial searches cannot establish move quality.',
      confidence: 'low',
    };
  const mover = game.turn() === 'b' ? 1 : -1;
  const best = before.uciMoves[0];
  const common = {
    ...(best && best !== uci ? { bestAlternativeUci: best } : {}),
    ...(after.uciMoves[0] ? { opponentReplyUci: after.uciMoves[0] } : {}),
    confidence: 'medium' as const,
  };
  const a = before.score;
  const b = after.score;
  if (a.kind === 'mate' || b.kind === 'mate') {
    const winner = mover === 1 ? 'white' : 'black';
    if (
      b.kind === 'mate' &&
      b.winner !== winner &&
      (a.kind !== 'mate' || a.winner === winner)
    )
      return {
        ...common,
        verdict: 'blunder',
        summary:
          'The completed search finds a mating continuation for the opponent. This is an engine assessment.',
      };
    if (
      a.kind === 'mate' &&
      a.winner === winner &&
      (b.kind !== 'mate' || b.winner !== winner)
    )
      return {
        ...common,
        verdict: 'mistake',
        summary: 'The search no longer finds the earlier mating continuation.',
      };
    return {
      ...common,
      verdict: 'unknown',
      summary:
        'Mate assessment: compare the legal mating lines; mate distances are not centipawn losses.',
    };
  }
  const lossCp = Math.max(0, mover * (a.whiteCp - b.whiteCp));
  const verdict: Verdict =
    best === uci && lossCp <= 20
      ? 'best'
      : lossCp <= 50
        ? 'good'
        : lossCp <= 100
          ? 'inaccuracy'
          : lossCp <= 200
            ? 'mistake'
            : 'blunder';
  return {
    ...common,
    lossCp,
    verdict,
    summary: `${verdict[0]!.toUpperCase()}${verdict.slice(1)} (heuristic): ${(lossCp / 100).toFixed(2)} pawns below the parent assessment from the mover's perspective.`,
  };
}
export function moverValue(
  score: EngineScore,
  whiteMoved: boolean,
): number | null {
  return score.kind === 'cp' ? score.whiteCp * (whiteMoved ? 1 : -1) : null;
}
