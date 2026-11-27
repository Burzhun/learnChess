import { replay } from '@chess-coach/chess-core';
import { useEffect, useRef, useState } from 'react';
import { useEvaluations } from './evaluations';
import {
  cacheKey,
  StockfishClient,
  type EngineAnalysis,
  type SearchSettings,
} from '@chess-coach/stockfish-client';
import { pathTo, type Study } from '@chess-coach/study-tree';
import { cacheAnalysis, cachedAnalysis } from './engine-cache';

export function useEngine(
  study: Study,
  enabled: boolean,
  settings: SearchSettings,
  retry: number,
) {
  const moves = pathTo(study).flatMap((node) =>
    node.moveUci ? [node.moveUci] : [],
  );
  const key = cacheKey(study.initialFen, moves, settings);
  const fen = study.nodes[study.selectedNodeId]!.fen;
  const [state, setState] = useState<{
    key: string;
    result?: EngineAnalysis;
    parentResult?: EngineAnalysis;
    error?: string;
    depth?: number;
    cached?: boolean;
  }>({ key: '' });
  const client = useRef<StockfishClient | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    client.current ??= new StockfishClient();
    const engine = client.current;
    const [, initial, history, options] = JSON.parse(key) as [
      string,
      string,
      string[],
      SearchSettings,
    ];
    void (async () => {
      setState({ key });
      let parentResult: EngineAnalysis | undefined;
      if (history.length) {
        const parentMoves = history.slice(0, -1);
        const parentFen = replay(initial, parentMoves).game.fen();
        const parentKey = cacheKey(initial, parentMoves, options);
        parentResult =
          (await cachedAnalysis(parentKey, parentFen)) ?? undefined;
        if (abort.signal.aborted) return;
        if (!parentResult) {
          try {
            parentResult = await engine.analyze(
              initial,
              parentMoves,
              options,
              abort.signal,
            );
            if (abort.signal.aborted) return;
            await cacheAnalysis(parentKey, parentResult);
          } catch {
            if (abort.signal.aborted) return;
          }
        }
      }
      const cached = await cachedAnalysis(key, fen);
      if (abort.signal.aborted) return;
      if (cached) {
        useEvaluations.getState().put(study.selectedNodeId, cached);
        setState({ key, result: cached, parentResult, cached: true });
        return;
      }
      try {
        if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined')
          throw new Error(
            'Browser engine unsupported. You can still study and play legal moves.',
          );
        const result = await engine.analyze(
          initial,
          history,
          options,
          abort.signal,
          (depth) => {
            if (!abort.signal.aborted) setState({ key, depth, parentResult });
          },
        );
        if (abort.signal.aborted) return;
        setState({ key, result, parentResult });
        useEvaluations.getState().put(study.selectedNodeId, result);
        await cacheAnalysis(key, result);
      } catch (error) {
        if (!abort.signal.aborted)
          setState({
            key,
            error:
              error instanceof Error ? error.message : 'Engine unavailable',
          });
      }
    })();
    return () => {
      abort.abort();
      engine.cancel();
    };
  }, [key, enabled, retry, fen, study.selectedNodeId]);
  const current = state.key === key ? state : null;
  return {
    ...current,
    result: enabled ? current?.result : undefined,
    status: !enabled
      ? 'off'
      : current?.error
        ? 'error'
        : current?.result
          ? 'ready'
          : 'loading',
  };
}
