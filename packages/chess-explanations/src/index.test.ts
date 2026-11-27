import { expect, it } from 'vitest';
import { explainMove } from './index';
const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
it('keeps checked and mated PV horizons safe without attempting an illegal turn switch', () => {
  const checked = explainMove('3r3k/8/8/8/8/8/3Q4/1KR5 w - - 0 1', 'd2d4', [
    'd8d4',
    'c1c8',
  ]);
  expect(
    checked.insights.some((item) =>
      ['HANGING_PIECE', 'MATERIAL_LOSS', 'MATERIAL_GAIN'].includes(
        item.evidence.concept,
      ),
    ),
  ).toBe(false);
  const mate = explainMove(
    'rnbqkbnr/pppppppp/8/8/8/5P2/PPPPP1PP/RNBQKBNR b KQkq - 0 1',
    'e7e5',
    ['g2g4', 'd8h4'],
  );
  expect(mate.insights[0]?.evidence.concept).toBe('CHECKMATE');
});
it('suppresses material conclusions at a PV horizon with a legal recapture', () => {
  const result = explainMove(
    start,
    'e2e4',
    [
      'e7e5',
      'g1f3',
      'b8c6',
      'f1c4',
      'g8f6',
      'd1e2',
      'f8c5',
      'e1g1',
      'e8g8',
      'c4f7',
      'g8h8',
    ],
    undefined,
    'intermediate',
  );
  expect(
    result.insights.some((item) => item.evidence.concept === 'MATERIAL_GAIN'),
  ).toBe(false);
});
it('does not mistake a capture with equal recapture for a material gain', () => {
  const result = explainMove(
    'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
    'e4d5',
    ['d8d5', 'b1c3'],
    undefined,
    'intermediate',
  );
  expect(
    result.insights.some((item) => item.evidence.concept === 'MATERIAL_GAIN'),
  ).toBe(false);
});
it('verifies an undefended queen capture along a legal continuation', () => {
  const result = explainMove('3r3k/8/8/8/3Q4/8/P7/K7 w - - 0 1', 'a2a3', [
    'd8d4',
    'a3a4',
  ]);
  expect(result.insights[0]?.evidence.concept).toBe('HANGING_PIECE');
  expect(result.insights[0]?.text).toContain('9 fewer');
});
it('illustrates a knight fork only with a replayed capture and net gain', () => {
  const result = explainMove('8/3q3k/8/3N4/8/8/P7/K7 w - - 0 1', 'd5f6', [
    'h7h8',
    'f6d7',
  ]);
  expect(result.insights[0]?.evidence.concept).toBe('FORK');
});
it('explains development descriptively without a model or engine', () => {
  const explanation = explainMove(start, 'g1f3');
  expect(
    explanation.insights.some((i) => i.evidence.concept === 'DEVELOPMENT'),
  ).toBe(true);
  expect(explanation.verdict).toBe('unknown');
});
it('prioritizes direct mate and suppresses softer observations', () => {
  const fen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
  expect(() => explainMove(fen, 'e2e4')).toThrow();
  const mate = explainMove(
    'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',
    'd8h4',
  );
  expect(mate.insights[0]?.evidence.concept).toBe('CHECKMATE');
});
it('rejects illegal references and accounts for recapture in a trade', () => {
  const fen = 'r3k2r/ppp2ppp/2n5/3qp3/8/2N5/PPP2PPP/R2QK2R w KQkq - 0 10';
  expect(() => explainMove(start, 'e2e4', ['e7e9'])).toThrow();
  const capture = explainMove(fen, 'c3d5', ['c6d4', 'd5c7']);
  expect(capture.insights.every((i) => !i.text.includes('forced win'))).toBe(
    true,
  );
});
it('does not turn an attack into winning a piece and uses a neutral fallback', () => {
  const attack = explainMove(start, 'g1f3', [], undefined, 'intermediate');
  expect(attack.insights.every((i) => !i.text.includes('wins a piece'))).toBe(
    true,
  );
  expect(
    explainMove('7k/8/8/8/8/8/P7/K7 w - - 0 1', 'a1b1').insights[0]?.evidence
      .concept,
  ).toBe('GENERAL_EVALUATION');
});
