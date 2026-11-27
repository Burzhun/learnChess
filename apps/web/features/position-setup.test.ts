import { expect, it } from 'vitest';
import { Chess, DEFAULT_POSITION } from '@chess-coach/chess-core';
import { addMove, createStudy, gameAt } from '@chess-coach/study-tree';
import {
  clearSetupPieces,
  moveSetupPiece,
  placeSetupPiece,
  playableSetupFen,
  setupFen,
  setupFromFen,
  setupSchema,
} from './position-setup';

it('round-trips full FEN metadata and castling/en-passant without losing turn history fields', () => {
  for (const fen of [
    DEFAULT_POSITION,
    'r3k2r/8/8/3pP3/8/8/8/R3K2R w KQkq d6 17 42',
  ]) {
    expect(playableSetupFen(setupFromFen(fen))).toBe(fen);
  }
});
it('removes every non-king piece while keeping both kings and reports the kings-only draw', () => {
  const source = setupFromFen();
  const clear = clearSetupPieces(source);
  expect(Object.keys(clear.pieces)).toEqual(['e8', 'e1']);
  expect(clear.castling).toEqual([]);
  expect(new Chess(playableSetupFen(clear)).isInsufficientMaterial()).toBe(
    true,
  );
  expect(setupFen(source)).toBe(DEFAULT_POSITION);
});
it('protects kings from erasure and replacement and relocates palette kings without duplicates', () => {
  let setup = clearSetupPieces(setupFromFen());
  expect(() => placeSetupPiece(setup, 'e1', null)).toThrow('Kings must stay');
  expect(() => placeSetupPiece(setup, 'e8', { type: 'q', color: 'w' })).toThrow(
    'Kings must stay',
  );
  expect(() => moveSetupPiece(setup, 'e1', 'e8')).toThrow(
    'Kings cannot be replaced',
  );
  setup = placeSetupPiece(setup, 'g1', { type: 'k', color: 'w' });
  setup = placeSetupPiece(setup, 'g8', { type: 'k', color: 'b' });
  expect(setup.pieces.e1).toBeUndefined();
  expect(setup.pieces.e8).toBeUndefined();
  expect(Object.values(setup.pieces)).toHaveLength(2);
  expect(playableSetupFen(setup)).toBe('6k1/8/8/8/8/8/8/6K1 w - - 0 1');
});
it('adds multiple queens and pieces of either color, replaces ordinary pieces and starts a genuine custom game', () => {
  let setup = clearSetupPieces(setupFromFen());
  setup = placeSetupPiece(setup, 'a2', { type: 'q', color: 'w' });
  setup = placeSetupPiece(setup, 'b2', { type: 'q', color: 'w' });
  setup = placeSetupPiece(setup, 'h7', { type: 'r', color: 'b' });
  setup = placeSetupPiece(setup, 'h7', { type: 'n', color: 'b' });
  const fen = playableSetupFen(setup);
  expect(fen).toBe('4k3/7n/8/8/8/8/QQ6/4K3 w - - 0 1');
  const study = addMove(createStudy(fen), 'a2a3');
  expect(study.initialFen).toBe(fen);
  expect(gameAt(study).get('a3')).toMatchObject({ type: 'q', color: 'w' });
});
it('allows free repositioning of either side and resets stale counters, en-passant and lost castling rights', () => {
  const source = setupFromFen('r3k2r/8/8/3pP3/8/8/8/R3K2R w KQkq d6 17 42');
  const moved = moveSetupPiece(source, 'h8', 'h6');
  expect(moved).toMatchObject({
    castling: ['K', 'Q', 'q'],
    enPassant: '-',
    halfmove: 0,
    fullmove: 1,
  });
  const back = moveSetupPiece(moved, 'h6', 'h8');
  expect(back.castling).not.toContain('k');
  expect(playableSetupFen(back)).toBe('r3k2r/8/8/3pP3/8/8/8/R3K2R w KQq - 0 1');
  expect(setupFen(source)).toContain('d6 17 42');
});
it('rejects adjacent kings and a checked non-moving king, but accepts the checked side to move', () => {
  expect(() =>
    playableSetupFen(setupFromFen('8/8/8/8/8/8/4k3/4K3 w - - 0 1')),
  ).toThrow('cannot be in check');
  const setup = setupFromFen('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1');
  expect(() => playableSetupFen(setup)).toThrow('cannot be in check');
  expect(new Chess(playableSetupFen({ ...setup, turn: 'b' })).isCheck()).toBe(
    true,
  );
});
it('rejects edge-rank pawns and inconsistent castling before any engine receives the draft', () => {
  const empty = clearSetupPieces(setupFromFen());
  const pawn = placeSetupPiece(empty, 'a8', { type: 'p', color: 'w' });
  expect(() => playableSetupFen(pawn)).toThrow('pawns');
  expect(() => playableSetupFen({ ...empty, castling: ['K'] })).toThrow(
    'Castling requires',
  );
});
it('keeps checkmate and stalemate positions terminal', () => {
  for (const fen of [
    '7k/6Q1/5K2/8/8/8/8/8 b - - 0 1',
    '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1',
  ])
    expect(new Chess(playableSetupFen(setupFromFen(fen))).isGameOver()).toBe(
      true,
    );
});
it('validates untrusted squares/pieces and missing or duplicate kings', () => {
  const setup = setupFromFen();
  expect(() => moveSetupPiece(setup, 'a9', 'a4')).toThrow();
  expect(() => placeSetupPiece(setup, '__proto__', null)).toThrow();
  expect(() => moveSetupPiece(setup, 'e4', 'e5')).toThrow('Select a piece');
  const pieces = { ...setup.pieces };
  delete pieces.e1;
  expect(setupSchema.safeParse({ ...setup, pieces }).success).toBe(false);
  expect(
    setupSchema.safeParse({
      ...setup,
      pieces: { ...setup.pieces, e4: { type: 'k', color: 'w' } },
    }).success,
  ).toBe(false);
});
it('bounds setups to the shipped Stockfish NNUE capacity while allowing extra individual piece types', () => {
  const setup = setupFromFen();
  expect(() => placeSetupPiece(setup, 'a3', { type: 'q', color: 'w' })).toThrow(
    '32 pieces',
  );
  const replaced = placeSetupPiece(setup, 'a2', { type: 'q', color: 'w' });
  expect(Object.keys(replaced.pieces)).toHaveLength(32);
  expect(playableSetupFen(replaced)).toContain('QPPPPPPP');
  const crowded = {
    ...setup,
    pieces: {
      ...setup.pieces,
      a3: { type: 'q' as const, color: 'w' as const },
    },
  };
  expect(() => playableSetupFen(crowded)).toThrow('32 pieces');
});
