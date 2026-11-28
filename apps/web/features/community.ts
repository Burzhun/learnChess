'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  sessionSchema,
  gameSnapshotSchema,
  type CommunitySession,
  type GameSnapshot,
} from '@chess-coach/contracts';
import { replay } from '@chess-coach/chess-core';
export class CommunityRequestError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}
export async function communityRequest(
  path: string,
  body?: unknown,
  csrf?: string | null,
): Promise<unknown> {
  const response = await fetch(`/api/community/${path}`, {
    signal: AbortSignal.timeout(10000),
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers:
      body === undefined
        ? {}
        : {
            'Content-Type': 'application/json',
            ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
          },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }).catch(() => {
    throw new CommunityRequestError(
      'Accounts and friend games are unavailable or timed out. Local play still works.',
    );
  });
  const raw = await response.text().catch(() => {
    throw new CommunityRequestError(
      'Accounts and friend games are unavailable or timed out. Local play still works.',
    );
  });
  if (raw.length > 1024 * 1024) throw new Error('Server response is too large');
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new CommunityRequestError(
      'Accounts and friend games are unavailable. Local play still works.',
      response.status,
    );
  }
  if (!response.ok)
    throw new CommunityRequestError(
      typeof data === 'object' &&
        data &&
        'message' in data &&
        typeof data.message === 'string'
        ? data.message
        : 'Request failed. Please try again.',
      response.status,
    );
  return data;
}
export function useCommunitySession() {
  const [session, setSession] = useState<CommunitySession>({
    user: null,
    csrf: null,
  });
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      setSession(sessionSchema.parse(await communityRequest('session')));
      setError('');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Accounts unavailable');
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    let active = true;
    void communityRequest('session')
      .then((data) => {
        if (active) {
          setSession(sessionSchema.parse(data));
          setError('');
        }
      })
      .catch((error) => {
        if (active)
          setError(
            error instanceof Error ? error.message : 'Accounts unavailable',
          );
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);
  return { session, setSession, loaded, error, setError, reload };
}
export function validatedGame(input: unknown): GameSnapshot {
  const game = gameSnapshotSchema.parse(input);
  const played = replay(game.initialFen, game.moves).game;
  if (
    played.fen() !== game.fen ||
    game.revision < game.moves.length ||
    game.revision > game.moves.length + 1 ||
    (game.status === 'active' &&
      (game.result !== '*' || played.isGameOver())) ||
    (game.status === 'finished' && game.result === '*') ||
    !!game.settings.timeControl !== !!game.clock ||
    (game.clock &&
      ((game.status === 'active') !== (game.clock.runningSince !== null) ||
        (game.clock.runningSince !== null &&
          game.clock.runningSince > game.serverNow))) ||
    (game.rematch.offeredBy !== null &&
      ![game.white.id, game.black.id].includes(game.rematch.offeredBy)) ||
    (game.status === 'active' &&
      (game.rematch.offeredBy || game.rematch.gameId))
  )
    throw new Error('Invalid game snapshot. Reconnect before moving.');
  return game;
}
