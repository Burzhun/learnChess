import type { GameClock, GameSettings } from '@chess-coach/contracts';
import type { Chess } from '@chess-coach/chess-core';

export function startClock(
  settings: GameSettings,
  now: number,
): GameClock | null {
  if (!settings.timeControl) return null;
  return {
    whiteMs: settings.timeControl.initialSeconds * 1000,
    blackMs: settings.timeControl.initialSeconds * 1000,
    runningSince: now,
  };
}
export function remaining(
  clock: GameClock,
  whiteTurn: boolean,
  now: number,
): number {
  return Math.max(
    0,
    (whiteTurn ? clock.whiteMs : clock.blackMs) -
      (clock.runningSince === null ? 0 : Math.max(0, now - clock.runningSince)),
  );
}
export function advanceClock(
  clock: GameClock | null,
  whiteTurn: boolean,
  now: number,
  incrementSeconds: number,
  finished: boolean,
  moved: boolean,
): GameClock | null {
  if (!clock) return null;
  const value =
    remaining(clock, whiteTurn, now) + (moved ? incrementSeconds * 1000 : 0);
  return {
    ...clock,
    [whiteTurn ? 'whiteMs' : 'blackMs']: value,
    runningSince: finished ? null : now,
  };
}
export function clockDeadline(
  clock: GameClock | null,
  whiteTurn: boolean,
): number | null {
  return clock?.runningSince == null
    ? null
    : clock.runningSince + (whiteTurn ? clock.whiteMs : clock.blackMs);
}
export function timeoutResult(
  game: Chess,
  whiteFlagged: boolean,
): '1-0' | '0-1' | '1/2-1/2' {
  const winner = whiteFlagged ? 'b' : 'w';
  const material = game
    .board()
    .flat()
    .some((piece) => piece?.color === winner && piece.type !== 'k');
  if (!material || game.isInsufficientMaterial()) return '1/2-1/2';
  return whiteFlagged ? '0-1' : '1-0';
}
