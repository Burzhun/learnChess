import { expect, it } from 'vitest';
import { DEFAULT_POSITION } from '@chess-coach/chess-core';
import {
  cacheKey,
  parseInfo,
  StockfishClient,
  type EngineWorker,
} from './index';
it('sets bounded skill and uses the legal bestmove rather than the strongest PV', async () => {
  const commands: string[] = [];
  const worker: EngineWorker = {
    postMessage: (message) => commands.push(message),
    terminate: () => {},
    onmessage: null,
    onerror: null,
  };
  const client = new StockfishClient(() => worker);
  const result = client.analyze(DEFAULT_POSITION, [], {
    type: 'time',
    value: 100,
    multipv: 1,
    skillLevel: 0,
  });
  const send = (data: string) =>
    worker.onmessage?.(new MessageEvent('message', { data }));
  send('uciok');
  send('readyok');
  send('info depth 8 score cp 20 pv e2e4 e7e5');
  send('bestmove b1a3');
  expect(commands).toContain('setoption name Skill Level value 0');
  expect((await result).bestMoveUci).toBe('b1a3');
  expect((await result).lines[0]?.uciMoves[0]).toBe('e2e4');
});
it('arbitrates workers across analysis and opponent clients and rejects illegal bestmoves', async () => {
  const workers: EngineWorker[] = [];
  let terminated = 0;
  const factory = () => {
    const worker: EngineWorker = {
      postMessage: () => {},
      terminate: () => {
        terminated++;
      },
      onmessage: null,
      onerror: null,
    };
    workers.push(worker);
    return worker;
  };
  const first = new StockfishClient(factory).analyze(DEFAULT_POSITION, [], {
    type: 'time',
    value: 100,
    multipv: 1,
  });
  const rejected = expect(first).rejects.toThrow('cancelled');
  const second = new StockfishClient(factory).analyze(DEFAULT_POSITION, [], {
    type: 'time',
    value: 100,
    multipv: 1,
    skillLevel: 8,
  });
  await rejected;
  expect(terminated).toBeGreaterThan(0);
  const failed = expect(second).rejects.toThrow('illegal best move');
  for (const data of ['readyok', 'bestmove e2e5'])
    workers[1]!.onmessage?.(new MessageEvent('message', { data }));
  await failed;
});
it('normalizes Black UCI scores to White and rejects illegal or malformed PVs', () => {
  const black = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  expect(
    parseInfo('info depth 10 multipv 1 score cp 50 pv e7e5', black)?.score,
  ).toEqual({ kind: 'cp', whiteCp: -50 });
  expect(parseInfo('info depth 10 score mate 3 pv e7e5', black)?.score).toEqual(
    { kind: 'mate', whiteMateIn: -3, winner: 'black' },
  );
  expect(
    parseInfo('info depth 10 score cp 50 pv e2e5', DEFAULT_POSITION),
  ).toBeNull();
  expect(
    parseInfo('info depth 10 score cp 50 lowerbound pv e2e4', DEFAULT_POSITION),
  ).toBeNull();
  expect(parseInfo('info depth no score cp xx', DEFAULT_POSITION)).toBeNull();
});
it('separates histories and settings in cache keys', () => {
  const settings = { type: 'time', value: 300, multipv: 3 } as const;
  expect(cacheKey(DEFAULT_POSITION, [], settings)).not.toBe(
    cacheKey(DEFAULT_POSITION, ['g1f3', 'g8f6', 'f3g1', 'f6g8'], settings),
  );
});
it('cancels previous searches and cannot accept late messages', async () => {
  const workers: EngineWorker[] = [];
  const client = new StockfishClient(() => {
    const worker: EngineWorker = {
      postMessage: () => {},
      terminate: () => {},
      onmessage: null,
      onerror: null,
    };
    workers.push(worker);
    return worker;
  });
  const first = client.analyze(DEFAULT_POSITION, [], {
    type: 'time',
    value: 10,
    multipv: 1,
  });
  const rejected = expect(first).rejects.toThrow('cancelled');
  const second = client.analyze(DEFAULT_POSITION, [], {
    type: 'time',
    value: 10,
    multipv: 1,
  });
  workers[0]?.onmessage?.(
    new MessageEvent('message', { data: 'bestmove e2e4' }),
  );
  workers[1]?.onmessage?.(new MessageEvent('message', { data: 'readyok' }));
  workers[1]?.onmessage?.(
    new MessageEvent('message', {
      data: 'info depth 4 score cp 10 pv e2e4 e7e5',
    }),
  );
  workers[1]?.onmessage?.(
    new MessageEvent('message', { data: 'bestmove e2e4' }),
  );
  await rejected;
  expect((await second).lines[0]?.uciMoves).toEqual(['e2e4', 'e7e5']);
});
