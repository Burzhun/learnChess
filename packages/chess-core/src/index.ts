import { Chess, DEFAULT_POSITION, validateFen, type Move } from 'chess.js';
export { Chess, DEFAULT_POSITION, validateFen } from 'chess.js';
export type { Square, Move, Color, PieceSymbol } from 'chess.js';

export function position(fen = DEFAULT_POSITION): Chess {
  if (fen.length > 200) throw new Error('FEN is too long');
  const validation = validateFen(fen);
  if (!validation.ok) throw new Error(validation.error);
  return new Chess(fen);
}

export function playUci(game: Chess, uci: string): Move {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci))
    throw new Error('Invalid UCI move');
  if (game.isGameOver()) throw new Error('This game has ended');
  return game.move({
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    ...(uci[4] ? { promotion: uci[4] } : {}),
  });
}

export function toUci(move: Move): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

export function replay(
  fen: string,
  moves: readonly string[],
): { game: Chess; san: string[] } {
  const game = position(fen);
  if (moves.length > 2000) throw new Error('Line is too long');
  const san = moves.map((uci) => playUci(game, uci).san);
  return { game, san };
}

export function gameStatus(game: Chess): string {
  if (game.isCheckmate())
    return `Checkmate — ${game.turn() === 'w' ? 'Black' : 'White'} wins`;
  if (game.isStalemate()) return 'Draw — stalemate';
  if (game.isThreefoldRepetition()) return 'Draw — threefold repetition';
  if (game.isInsufficientMaterial()) return 'Draw — insufficient material';
  if (game.isDrawByFiftyMoves()) return 'Draw — fifty-move rule';
  return `${game.turn() === 'w' ? 'White' : 'Black'} to move${game.isCheck() ? ' — check' : ''}`;
}

export function importMainlinePgn(pgn: string): {
  initialFen: string;
  moves: string[];
} {
  if (pgn.length > 250000) throw new Error('PGN is too large');
  const game = new Chess();
  game.loadPgn(pgn, { strict: true });
  const moves = game.history({ verbose: true });
  return {
    initialFen: moves[0]?.before ?? game.fen(),
    moves: moves.map(toUci),
  };
}
