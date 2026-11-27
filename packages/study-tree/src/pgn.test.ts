import { expect, it } from 'vitest';
import {
  addLine,
  createStudy,
  exportPgn,
  gameAt,
  importPgn,
  importStudyJson,
  selectNode,
} from './index';
it('round-trips nested variations and custom FEN with Black move numbers', () => {
  const pgn = '1. e4 (1. d4 d5 (1... Nf6 2. c4)) e5 2. Nf3 (2. Bc4 Nf6) Nc6 *';
  const study = importPgn(pgn);
  const restored = importPgn(exportPgn(study));
  expect(
    Object.values(restored.nodes)
      .map((n) => n.fen)
      .sort(),
  ).toEqual(
    Object.values(study.nodes)
      .map((n) => n.fen)
      .sort(),
  );
  const custom = importPgn(
    '[SetUp "1"]\n[FEN "r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 18"]\n18... O-O *',
  );
  expect(gameAt(custom).fen()).toContain(' 1 19');
  expect(importPgn(exportPgn(custom)).nodes).toBeDefined();
});
it('rejects partial, malformed and unclosed imports without modifying the source', () => {
  const study = addLine(createStudy(), ['e2e4', 'e7e5']);
  const snapshot = JSON.stringify(study);
  for (const pgn of [
    '1. e4 e5 2. nonsense',
    '1. e4 (1. d4',
    '1. e4 ()',
    '1. e4 * 2. Nf3',
    '1. e4 {bad',
  ])
    expect(() => importPgn(pgn)).toThrow();
  expect(JSON.stringify(study)).toBe(snapshot);
  expect(() => importStudyJson('{"schemaVersion":1}')).toThrow();
});
it('exports sibling branches without deleting the selected variation', () => {
  let study = addLine(createStudy(), ['e2e4', 'e7e5']);
  study = addLine(selectNode(study, study.rootNodeId), ['d2d4', 'd7d5']);
  const restored = importPgn(exportPgn(study));
  expect(restored.nodes[restored.rootNodeId]?.childIds).toHaveLength(2);
});
