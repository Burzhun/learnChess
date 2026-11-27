import { z } from 'zod';
import { position, replay } from '@chess-coach/chess-core';
export const ENGINE_VERSION = 'stockfish.js-19.0.1-lite-single';
export const scoreSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('cp'),
    whiteCp: z.number().int().min(-100000).max(100000),
  }),
  z.object({
    kind: z.literal('mate'),
    whiteMateIn: z.number().int().min(-1000).max(1000),
    winner: z.enum(['white', 'black']),
  }),
]);
export type EngineScore = z.infer<typeof scoreSchema>;
export const lineSchema = z.object({
  rank: z.number().int().min(1).max(5),
  depth: z.number().int().min(0).max(128),
  score: scoreSchema,
  uciMoves: z.array(z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/)).max(100),
  sanMoves: z.array(z.string().max(20)).max(100),
});
export type EngineLine = z.infer<typeof lineSchema>;
export const settingsSchema = z
  .object({
    type: z.enum(['time', 'depth']),
    value: z.number().int().min(1).max(2000),
    multipv: z.number().int().min(1).max(5),
    skillLevel: z.number().int().min(0).max(20).optional(),
  })
  .refine((s) => s.type !== 'depth' || s.value <= 20);
export type SearchSettings = z.infer<typeof settingsSchema>;
export const analysisSchema = z.object({
  fen: z.string().max(200),
  engineVersion: z.literal(ENGINE_VERSION),
  depthReached: z.number().int().min(0).max(128),
  limit: settingsSchema,
  lines: z.array(lineSchema).max(5),
  complete: z.boolean(),
  bestMoveUci: z
    .string()
    .regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/)
    .optional(),
});
export type EngineAnalysis = z.infer<typeof analysisSchema>;

export function parseInfo(text: string, fen: string): EngineLine | null {
  if (
    text.length > 10000 ||
    !text.startsWith('info ') ||
    /\b(?:lowerbound|upperbound)\b/.test(text)
  )
    return null;
  const depth = /\bdepth (\d+)\b/.exec(text)?.[1];
  const score = /\bscore (cp|mate) (-?\d+)\b/.exec(text);
  const pv = /\bpv (.+)$/.exec(text)?.[1];
  if (!depth || !score || !pv) return null;
  const rank = Number(/\bmultipv (\d+)\b/.exec(text)?.[1] ?? 1);
  const game = position(fen);
  const side = game.turn() === 'w' ? 1 : -1;
  const value = Number(score[2]);
  const normalized: EngineScore =
    score[1] === 'cp'
      ? { kind: 'cp', whiteCp: value * side }
      : {
          kind: 'mate',
          whiteMateIn: value * side,
          winner: (value > 0 ? side : -side) > 0 ? 'white' : 'black',
        };
  const uciMoves = pv.trim().split(/\s+/).slice(0, 100);
  try {
    return lineSchema.parse({
      rank,
      depth: Number(depth),
      score: normalized,
      uciMoves,
      sanMoves: replay(fen, uciMoves).san,
    });
  } catch {
    return null;
  }
}
export function formatScore(score: EngineScore): string {
  return score.kind === 'cp'
    ? `${score.whiteCp >= 0 ? '+' : ''}${(score.whiteCp / 100).toFixed(1)}`
    : `${score.winner === 'black' ? '-' : ''}M${Math.abs(score.whiteMateIn)}`;
}
export function cacheKey(
  initialFen: string,
  moves: readonly string[],
  settings: SearchSettings,
): string {
  return JSON.stringify([
    ENGINE_VERSION,
    position(initialFen).fen(),
    moves,
    settings,
  ]);
}

export interface EngineWorker {
  postMessage: (message: string) => void;
  terminate: () => void;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}
export class StockfishClient {
  private static active: StockfishClient | null = null;
  private worker: EngineWorker | null = null;
  private rejectActive: ((error: Error) => void) | null = null;
  constructor(
    private readonly factory: () => EngineWorker = () =>
      new Worker('/engine/stockfish-19-lite-single.js'),
  ) {}
  cancel(): void {
    this.worker?.terminate();
    this.worker = null;
    this.rejectActive?.(new Error('Analysis cancelled'));
    this.rejectActive = null;
    if (StockfishClient.active === this) StockfishClient.active = null;
  }
  analyze(
    initialFen: string,
    moves: readonly string[],
    options: SearchSettings,
    signal?: AbortSignal,
    onDepth?: (depth: number) => void,
  ): Promise<EngineAnalysis> {
    this.cancel();
    const settings = settingsSchema.parse(options);
    const game = replay(initialFen, moves).game;
    if (signal?.aborted) return Promise.reject(new Error('Analysis cancelled'));
    if (game.isGameOver())
      return Promise.resolve({
        fen: game.fen(),
        engineVersion: ENGINE_VERSION,
        depthReached: 0,
        limit: settings,
        lines: [],
        complete: true,
      });
    StockfishClient.active?.cancel();
    StockfishClient.active = this;
    return new Promise((resolve, reject) => {
      let worker: EngineWorker;
      try {
        worker = this.factory();
      } catch {
        reject(new Error('Engine unsupported or unavailable'));
        return;
      }
      this.worker = worker;
      const batches = new Map<number, Map<number, EngineLine>>();
      let started = false;
      let settled = false;
      let bestMoveUci: string | undefined;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        worker.terminate();
        if (StockfishClient.active === this) StockfishClient.active = null;
        if (this.worker === worker) {
          this.worker = null;
          this.rejectActive = null;
        }
        if (error) {
          reject(error);
          return;
        }
        const expected = Math.min(settings.multipv, game.moves().length);
        const ordered = [...batches.entries()].sort((a, b) => b[0] - a[0]);
        const batch =
          ordered.find(([, lines]) => lines.size === expected) ?? ordered[0];
        const results = [...(batch?.[1].values() ?? [])].sort(
          (a, b) => a.rank - b.rank,
        );
        const depth = results[0]?.depth ?? 0;
        resolve({
          fen: game.fen(),
          engineVersion: ENGINE_VERSION,
          depthReached: depth,
          limit: settings,
          ...(bestMoveUci ? { bestMoveUci } : {}),
          lines: results,
          complete:
            results.length === expected &&
            results.every((line) => line.depth === depth) &&
            (settings.type === 'time' || depth >= settings.value),
        });
      };
      const abort = () => finish(new Error('Analysis cancelled'));
      const timer = setTimeout(
        () => finish(new Error('Engine timed out — retry analysis')),
        settings.type === 'time' ? settings.value + 12000 : 20000,
      );
      this.rejectActive = (error) => finish(error);
      signal?.addEventListener('abort', abort, { once: true });
      worker.onerror = () =>
        finish(new Error('Engine unavailable — retry analysis'));
      worker.onmessage = (event) => {
        if (settled || typeof event.data !== 'string') return;
        for (const text of event.data.split('\n')) {
          if (text.trim() === 'uciok') {
            worker.postMessage('setoption name Hash value 16');
            worker.postMessage(
              `setoption name Skill Level value ${settings.skillLevel ?? 20}`,
            );
            worker.postMessage(
              `setoption name MultiPV value ${settings.multipv}`,
            );
            worker.postMessage('isready');
          } else if (text.trim() === 'readyok' && !started) {
            started = true;
            worker.postMessage(
              `position fen ${position(initialFen).fen()}${moves.length ? ` moves ${moves.join(' ')}` : ''}`,
            );
            worker.postMessage(
              `go ${settings.type === 'time' ? 'movetime' : 'depth'} ${settings.value}`,
            );
          } else if (started && text.startsWith('info ')) {
            const line = parseInfo(text, game.fen());
            if (line) {
              const batch =
                batches.get(line.depth) ?? new Map<number, EngineLine>();
              batch.set(line.rank, line);
              batches.set(line.depth, batch);
              if (batches.size > 4) batches.delete(Math.min(...batches.keys()));
              onDepth?.(line.depth);
            }
          } else if (started && text.startsWith('bestmove ')) {
            const move = text.trim().split(/\s+/)[1];
            try {
              if (!move) throw new Error('Missing move');
              replay(initialFen, [...moves, move]);
              bestMoveUci = move;
              finish();
            } catch {
              finish(new Error('Engine returned an illegal best move'));
            }
          }
        }
      };
      worker.postMessage('uci');
    });
  }
}
