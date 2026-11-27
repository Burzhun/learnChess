'use client';
import { useEffect, useState } from 'react';
import type { GameSnapshot } from '@chess-coach/contracts';
import { Icon } from './ui/icon';

export function formatClock(ms: number): string {
  const tenths = Math.ceil(Math.max(0, ms) / 100);
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  return ms > 0 && ms < 10000
    ? `0:${Math.floor(tenths / 10)
        .toString()
        .padStart(2, '0')}.${tenths % 10}`
    : `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`;
}
export function PlayerClock({
  game,
  color,
  yours,
}: {
  game: GameSnapshot;
  color: 'white' | 'black';
  yours: boolean;
}) {
  const [tick, setTick] = useState({ game, elapsed: 0 });
  useEffect(() => {
    const received = performance.now();
    if (!game.clock || game.status !== 'active') return;
    const timer = setInterval(
      () => setTick({ game, elapsed: performance.now() - received }),
      100,
    );
    return () => clearInterval(timer);
  }, [game]);
  const active =
    game.status === 'active' &&
    (game.moves.length % 2 === 0 ? 'white' : 'black') === color;
  const clock = game.clock;
  const elapsed = tick.game === game ? tick.elapsed : 0;
  const ms = clock
    ? Math.max(
        0,
        clock[color === 'white' ? 'whiteMs' : 'blackMs'] -
          (active && clock.runningSince !== null
            ? Math.max(0, game.serverNow - clock.runningSince) + elapsed
            : 0),
      )
    : null;
  return (
    <div
      className={`player-clock${active ? ' clock-active' : ''}${ms !== null && ms < 20000 ? ' clock-low' : ''}`}
    >
      <div className="clock-player">
        <strong>
          {game[color].username}
          {yours ? ' (you)' : ''}
        </strong>
        <span>
          {color === 'white' ? 'White' : 'Black'} · Helpers{' '}
          {game.settings.helpers[color] ? 'on' : 'off'}
          {active ? ' · To move' : ''}
        </span>
      </div>
      <div
        className="clock-time"
        role="timer"
        aria-label={`${color === 'white' ? 'White' : 'Black'} clock`}
        aria-live="off"
        data-testid={`${color}-clock`}
        data-remaining-ms={ms === null ? undefined : Math.round(ms)}
      >
        <Icon name="clock" />
        {ms === null ? '∞' : formatClock(ms)}
      </div>
    </div>
  );
}
