import {
  gameStatus,
  playUci,
  replay,
  type Square,
} from '@chess-coach/chess-core';
import { pathTo, type Study } from '@chess-coach/study-tree';
import {
  analysisSchema,
  type EngineAnalysis,
} from '@chess-coach/stockfish-client';

export interface ContinuationFrame {
  fen: string;
  label: string;
  description: string;
  uci: string | null;
  from?: Square;
  to?: Square;
}
export interface Continuation {
  frames: ContinuationFrame[];
  partial: boolean;
  terminal: boolean;
}
const pieces = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

// Rebuild every displayed position from the study's complete history, never PV SAN/FEN.
export function buildContinuation(
  study: Study,
  input: EngineAnalysis,
): Continuation | null {
  try {
    const analysis = analysisSchema.parse(input);
    const history = pathTo(study).flatMap((node) =>
      node.moveUci ? [node.moveUci] : [],
    );
    const selected = history.at(-1);
    if (!selected) return null;
    const after = replay(study.initialFen, history).game;
    if (
      after.fen() !== analysis.fen ||
      after.fen() !== study.nodes[study.selectedNodeId]?.fen
    )
      return null;
    const line = analysis.bestMoveUci
      ? analysis.lines.find((line) => line.uciMoves[0] === analysis.bestMoveUci)
      : analysis.lines.find((line) => line.rank === 1);
    const continuation =
      line?.uciMoves ?? (analysis.bestMoveUci ? [analysis.bestMoveUci] : []);
    // Validate the whole supplied PV, including moves beyond the six-reply display cap.
    replay(study.initialFen, [...history, ...continuation]);
    if (!after.isGameOver() && !continuation.length) return null;
    const game = replay(study.initialFen, history.slice(0, -1)).game;
    const frames: ContinuationFrame[] = [
      {
        fen: game.fen(),
        uci: null,
        label: 'Before selected move',
        description: gameStatus(game),
      },
    ];
    for (const [index, uci] of [
      selected,
      ...continuation.slice(0, 6),
    ].entries()) {
      const number = game.fen().split(' ')[5];
      const mover = game.turn() === 'w' ? 'White' : 'Black';
      const move = playUci(game, uci);
      const action = game.isCheckmate()
        ? `${mover} gives checkmate.`
        : move.captured
          ? `${mover} captures a ${pieces[move.captured]}.`
          : move.san.startsWith('O-O')
            ? `${mover} castles.`
            : move.promotion
              ? `${mover} promotes to a ${pieces[move.promotion]}.`
              : `${mover} moves the ${pieces[move.piece]} from ${move.from} to ${move.to}.`;
      frames.push({
        fen: game.fen(),
        uci,
        from: move.from,
        to: move.to,
        label: `${number}${move.color === 'w' ? '.' : '...'} ${move.san}${index === 0 ? ' (selected move)' : ''}`,
        description: `${action} ${gameStatus(game)}.`,
      });
    }
    return {
      frames,
      partial: !analysis.complete,
      terminal: after.isGameOver(),
    };
  } catch {
    return null;
  }
}
