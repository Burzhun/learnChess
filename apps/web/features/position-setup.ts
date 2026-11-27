import { z } from 'zod';
import {
  Chess,
  DEFAULT_POSITION,
  type Color,
  type Square,
} from '@chess-coach/chess-core';

const squareSchema = z.string().regex(/^[a-h][1-8]$/);
const pieceSchema = z
  .object({
    color: z.enum(['w', 'b']),
    type: z.enum(['p', 'n', 'b', 'r', 'q', 'k']),
  })
  .strict();
const castleSchema = z.enum(['K', 'Q', 'k', 'q']);
export const setupSchema = z
  .object({
    pieces: z.record(squareSchema, pieceSchema),
    turn: z.enum(['w', 'b']),
    castling: z.array(castleSchema).max(4),
    enPassant: z.string().regex(/^(?:-|[a-h][36])$/),
    halfmove: z.number().int().min(0).max(100000),
    fullmove: z.number().int().min(1).max(100000),
  })
  .strict()
  .superRefine((setup, context) => {
    for (const color of ['w', 'b'] as const) {
      if (
        Object.values(setup.pieces).filter(
          (piece) => piece.type === 'k' && piece.color === color,
        ).length !== 1
      )
        context.addIssue({
          code: 'custom',
          message: 'Keep exactly one king of each color on the board.',
        });
    }
  });
export type PositionSetup = z.infer<typeof setupSchema>;
export type SetupPiece = z.infer<typeof pieceSchema>;
export type CastlingRight = z.infer<typeof castleSchema>;
export const SETUP_SQUARES = Array.from(
  { length: 64 },
  (_, index) =>
    `${'abcdefgh'[index % 8]}${8 - Math.floor(index / 8)}` as Square,
);
const castleSquares = {
  K: ['e1', 'h1', 'w'],
  Q: ['e1', 'a1', 'w'],
  k: ['e8', 'h8', 'b'],
  q: ['e8', 'a8', 'b'],
} as const;

export function canCastleInSetup(
  setup: PositionSetup,
  right: CastlingRight,
): boolean {
  const [king, rook, color] = castleSquares[right];
  return (
    setup.pieces[king]?.type === 'k' &&
    setup.pieces[king]?.color === color &&
    setup.pieces[rook]?.type === 'r' &&
    setup.pieces[rook]?.color === color
  );
}
export function setupFromFen(fen = DEFAULT_POSITION): PositionSetup {
  const game = new Chess(fen);
  const [, turn, castling, enPassant, halfmove, fullmove] = game
    .fen({ forceEnpassantSquare: true })
    .split(' ');
  return setupSchema.parse({
    pieces: Object.fromEntries(
      game
        .board()
        .flat()
        .flatMap((piece) =>
          piece
            ? [[piece.square, { type: piece.type, color: piece.color }]]
            : [],
        ),
    ),
    turn,
    castling: castling === '-' ? [] : castling!.split(''),
    enPassant,
    halfmove: Number(halfmove),
    fullmove: Number(fullmove),
  });
}
function edited(
  setup: PositionSetup,
  pieces: PositionSetup['pieces'],
): PositionSetup {
  const next = { ...setup, pieces, enPassant: '-', halfmove: 0, fullmove: 1 };
  return {
    ...next,
    castling: setup.castling.filter((right) => canCastleInSetup(next, right)),
  };
}
export function placeSetupPiece(
  input: PositionSetup,
  square: string,
  piece: SetupPiece | null,
): PositionSetup {
  const setup = setupSchema.parse(input);
  squareSchema.parse(square);
  if (piece) pieceSchema.parse(piece);
  const target = setup.pieces[square];
  if (
    target?.type === 'k' &&
    !(piece?.type === 'k' && piece.color === target.color)
  )
    throw new Error(
      'Kings must stay on the board. Move the king to another square instead.',
    );
  const pieces = { ...setup.pieces };
  if (piece?.type === 'k') {
    for (const [from, existing] of Object.entries(pieces))
      if (existing.type === 'k' && existing.color === piece.color)
        delete pieces[from];
  }
  if (piece) pieces[square] = { ...piece };
  else delete pieces[square];
  // The distributed Stockfish NNUE feature list has capacity for 32 pieces.
  if (Object.keys(pieces).length > 32)
    throw new Error(
      'Stockfish supports up to 32 pieces. Remove a piece before adding another.',
    );
  return edited(setup, pieces);
}
export function moveSetupPiece(
  input: PositionSetup,
  from: string,
  to: string,
): PositionSetup {
  const setup = setupSchema.parse(input);
  squareSchema.parse(from);
  squareSchema.parse(to);
  if (from === to) return setup;
  const piece = setup.pieces[from];
  if (!piece) throw new Error('Select a piece to move first.');
  if (setup.pieces[to]?.type === 'k')
    throw new Error('Kings cannot be replaced. Move that king first.');
  const pieces = { ...setup.pieces, [to]: piece };
  delete pieces[from];
  return edited(setup, pieces);
}
export function clearSetupPieces(input: PositionSetup): PositionSetup {
  const setup = setupSchema.parse(input);
  return edited(
    setup,
    Object.fromEntries(
      Object.entries(setup.pieces).filter(([, piece]) => piece.type === 'k'),
    ),
  );
}
export function setupFen(input: PositionSetup): string {
  const setup = setupSchema.parse(input);
  const rows = Array.from({ length: 8 }, (_, rank) => {
    let row = '',
      empty = 0;
    for (const square of SETUP_SQUARES.slice(rank * 8, rank * 8 + 8)) {
      const piece = setup.pieces[square];
      if (!piece) {
        empty++;
        continue;
      }
      if (empty) row += empty;
      empty = 0;
      row += piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
    }
    return row + (empty || '');
  });
  return `${rows.join('/')} ${setup.turn} ${(['K', 'Q', 'k', 'q'] as const).filter((right) => setup.castling.includes(right)).join('') || '-'} ${setup.enPassant} ${setup.halfmove} ${setup.fullmove}`;
}
export function playableSetupFen(input: PositionSetup): string {
  const setup = setupSchema.parse(input);
  if (Object.keys(setup.pieces).length > 32)
    throw new Error('Stockfish supports up to 32 pieces.');
  const game = new Chess(setupFen(setup));
  const nonMover: Color = game.turn() === 'w' ? 'b' : 'w';
  const king = game
    .board()
    .flat()
    .find((piece) => piece?.type === 'k' && piece.color === nonMover)!;
  if (game.isAttacked(king.square, game.turn()))
    throw new Error(
      'The side that just moved cannot be in check. Move the attacking piece or change the side to move.',
    );
  for (const right of setup.castling)
    if (!canCastleInSetup(setup, right))
      throw new Error(
        'Castling requires the king and rook on their starting squares.',
      );
  return game.fen({ forceEnpassantSquare: true });
}
