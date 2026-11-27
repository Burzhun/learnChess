import { expect, it } from 'vitest';
import { DEFAULT_POSITION } from '@chess-coach/chess-core';
import {
  cacheKey,
  ENGINE_VERSION,
  type EngineAnalysis,
} from '@chess-coach/stockfish-client';
import { cacheAnalysis, cachedAnalysis } from './engine-cache';
const settings = {
  type: 'time',
  value: 350,
  multipv: 3,
  skillLevel: 8,
} as const;
const result: EngineAnalysis = {
  fen: DEFAULT_POSITION,
  engineVersion: ENGINE_VERSION,
  limit: settings,
  depthReached: 10,
  complete: true,
  bestMoveUci: 'd2d4',
  lines: [
    {
      rank: 1,
      depth: 10,
      score: { kind: 'cp', whiteCp: 20 },
      uciMoves: ['e2e4'],
      sanMoves: ['e4'],
    },
  ],
};
it('shares the actual skill-level choice in memory when IndexedDB is unavailable', async () => {
  const key = cacheKey(DEFAULT_POSITION, [], settings);
  await cacheAnalysis(key, result);
  expect((await cachedAnalysis(key, DEFAULT_POSITION))?.bestMoveUci).toBe(
    'd2d4',
  );
});
it('rejects wrong settings, wrong history and illegal cached bestmoves', async () => {
  const other = { ...settings, skillLevel: 16 };
  const key = cacheKey(DEFAULT_POSITION, [], other);
  await cacheAnalysis(key, result);
  expect(await cachedAnalysis(key, DEFAULT_POSITION)).toBeNull();
  const invalid = {
    ...result,
    limit: { ...settings, value: 375 },
    bestMoveUci: 'e2e5',
  };
  const invalidKey = cacheKey(DEFAULT_POSITION, [], invalid.limit);
  await cacheAnalysis(invalidKey, invalid);
  expect(await cachedAnalysis(invalidKey, DEFAULT_POSITION)).toBeNull();
  const historyKey = cacheKey(
    DEFAULT_POSITION,
    ['g1f3', 'g8f6', 'f3g1', 'f6g8'],
    settings,
  );
  await cacheAnalysis(historyKey, result);
  expect(await cachedAnalysis(historyKey, DEFAULT_POSITION)).toBeNull();
});
