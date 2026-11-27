import { expect, it } from 'vitest';
import { position } from '@chess-coach/chess-core';
import { positionWeaknesses } from './weaknesses';
it('describes attacks without asserting that a piece is lost', () => {
  const found = positionWeaknesses(
    position('3r3k/8/8/8/3Q4/8/P7/K7 w - - 0 1'),
    'w',
  );
  expect(found[0]?.squares).toContain('d4');
  expect(found[0]?.text).toContain('does not establish');
});
it('prioritizes checkmate and identifies pawn structure without causal claims', () => {
  expect(
    positionWeaknesses(position('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1'), 'b'),
  ).toHaveLength(1);
  const result = positionWeaknesses(
    position('7k/8/8/8/P7/P7/8/K7 w - - 0 1'),
    'w',
  );
  expect(result.some((item) => item.title.includes('Doubled'))).toBe(true);
  expect(result.every((item) => item.confidence === 'heuristic')).toBe(true);
});
