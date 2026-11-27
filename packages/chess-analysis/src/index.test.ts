import { expect, it } from 'vitest';
import { DEFAULT_POSITION, replay, type Chess } from '@chess-coach/chess-core';
import {
  ENGINE_VERSION,
  type EngineAnalysis,
  type EngineScore,
} from '@chess-coach/stockfish-client';
import { compareMove as compare } from './index';
function compareMove(
  parent: EngineAnalysis,
  child: EngineAnalysis,
  game: Chess,
  uci: string,
) {
  return compare(
    { ...parent, fen: game.history({ verbose: true }).at(-1)!.before },
    { ...child, fen: game.fen() },
    game,
    uci,
  );
}
function analysis(score: EngineScore, first = 'd2d4'): EngineAnalysis {
  return {
    fen: DEFAULT_POSITION,
    engineVersion: ENGINE_VERSION,
    depthReached: 10,
    limit: { type: 'time', value: 300, multipv: 1 },
    complete: true,
    lines: [{ rank: 1, depth: 10, score, uciMoves: [first], sanMoves: [] }],
  };
}
it('measures loss from White and Black mover perspectives', () => {
  const white = replay(DEFAULT_POSITION, ['e2e4']).game;
  expect(
    compareMove(
      analysis({ kind: 'cp', whiteCp: 50 }),
      analysis({ kind: 'cp', whiteCp: -180 }),
      white,
      'e2e4',
    ).lossCp,
  ).toBe(230);
  const black = replay(DEFAULT_POSITION, ['e2e4', 'e7e5']).game;
  expect(
    compareMove(
      analysis({ kind: 'cp', whiteCp: -50 }),
      analysis({ kind: 'cp', whiteCp: 180 }),
      black,
      'e7e5',
    ).lossCp,
  ).toBe(230);
});
it('does not classify partial searches and handles mates separately', () => {
  const game = replay(DEFAULT_POSITION, ['e2e4']).game;
  const parent = analysis({ kind: 'cp', whiteCp: 0 });
  const child = analysis({ kind: 'mate', whiteMateIn: -3, winner: 'black' });
  expect(
    compareMove(parent, { ...child, complete: false }, game, 'e2e4').verdict,
  ).toBe('unknown');
  expect(compareMove(parent, child, game, 'e2e4').verdict).toBe('blunder');
  expect(compareMove(parent, child, game, 'e2e4').lossCp).toBeUndefined();
});
it('rejects evaluations belonging to a different study position', () => {
  const game = replay(DEFAULT_POSITION, ['e2e4']).game;
  expect(
    compare(
      analysis({ kind: 'cp', whiteCp: 0 }),
      analysis({ kind: 'cp', whiteCp: -500 }),
      game,
      'e2e4',
    ).verdict,
  ).toBe('unknown');
});
