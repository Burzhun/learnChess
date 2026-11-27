import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POSITION,
  gameStatus,
  importMainlinePgn,
  playUci,
  position,
  replay,
} from './index';

describe('chess rules', () => {
  it('round-trips full FEN and rejects invalid FEN', () => {
    expect(position().fen()).toBe(DEFAULT_POSITION);
    expect(() => position('bad')).toThrow();
  });
  it('handles castling and loses castling rights after king moves', () => {
    const game = position('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(playUci(game, 'e1g1').san).toBe('O-O');
    expect(game.get('f1')?.type).toBe('r');
    expect(game.fen().split(' ')[2]).toBe('kq');
  });
  it('captures en passant and expires the opportunity', () => {
    const { game } = replay(DEFAULT_POSITION, ['e2e4', 'a7a6', 'e4e5', 'd7d5']);
    const other = position(game.fen());
    expect(playUci(game, 'e5d6').isEnPassant()).toBe(true);
    expect(game.get('d5')).toBeUndefined();
    playUci(other, 'g1f3');
    playUci(other, 'a6a5');
    expect(() => playUci(other, 'e5d6')).toThrow();
  });
  it('supports knight underpromotion', () => {
    const game = position('7k/P7/8/8/8/8/8/7K w - - 0 1');
    expect(playUci(game, 'a7a8n').promotion).toBe('n');
    expect(game.get('a8')?.type).toBe('n');
  });
  it('detects mate, stalemate and blocks terminal moves', () => {
    const { game } = replay(DEFAULT_POSITION, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    expect(gameStatus(game)).toContain('Checkmate');
    expect(() => playUci(game, 'e1f2')).toThrow('ended');
    expect(position('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').isStalemate()).toBe(true);
  });
  it('keeps repetition history and validates all replayed moves', () => {
    const { game } = replay(DEFAULT_POSITION, [
      'g1f3',
      'g8f6',
      'f3g1',
      'f6g8',
      'g1f3',
      'g8f6',
      'f3g1',
      'f6g8',
    ]);
    expect(game.isThreefoldRepetition()).toBe(true);
    expect(position(game.fen()).isThreefoldRepetition()).toBe(false);
    expect(() => replay(DEFAULT_POSITION, ['e2e5'])).toThrow();
  });
  it('imports complete PGN or fails atomically', () => {
    expect(importMainlinePgn('1. e4 e5 2. Nf3 *').moves).toEqual([
      'e2e4',
      'e7e5',
      'g1f3',
    ]);
    expect(() => importMainlinePgn('1. e4 e5 2. BadMove *')).toThrow();
  });
});
