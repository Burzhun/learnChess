'use client';
import { useId, useState } from 'react';
import type { GameSettings } from '@chess-coach/contracts';

export const DEFAULT_FRIEND_SETTINGS: GameSettings = {
  timeControl: { initialSeconds: 300, incrementSeconds: 3 },
  helpers: { white: true, black: true },
};
const presets = [
  [60, 0],
  [180, 0],
  [180, 2],
  [300, 0],
  [300, 3],
  [600, 0],
  [600, 5],
  [900, 10],
  [1800, 0],
] as const;
export function timeControlLabel(settings: GameSettings): string {
  return settings.timeControl
    ? `${settings.timeControl.initialSeconds / 60} + ${settings.timeControl.incrementSeconds}`
    : 'Untimed';
}
export function GameRules({ settings }: { settings: GameSettings }) {
  return (
    <p className="game-rules">
      {timeControlLabel(settings)} · White helpers:{' '}
      {settings.helpers.white ? 'on' : 'off'} · Black helpers:{' '}
      {settings.helpers.black ? 'on' : 'off'}
    </p>
  );
}
export function GameSettingsFields({
  settings,
  color,
  onChange,
}: {
  settings: GameSettings;
  color: 'white' | 'black';
  onChange: (settings: GameSettings) => void;
}) {
  const [custom, setCustom] = useState(false);
  const timeControlId = useId();
  const time = settings.timeControl;
  const other = color === 'white' ? 'black' : 'white';
  return (
    <fieldset className="friend-game-settings">
      <legend>New game settings</legend>
      <div className="stack">
        <label htmlFor={timeControlId}>Time control</label>
        <select
          id={timeControlId}
          value={
            custom
              ? 'custom'
              : time
                ? `${time.initialSeconds}:${time.incrementSeconds}`
                : 'untimed'
          }
          onChange={(event) => {
            const value = event.target.value;
            setCustom(value === 'custom');
            if (value === 'custom') {
              if (!time)
                onChange({
                  ...settings,
                  timeControl: { initialSeconds: 300, incrementSeconds: 3 },
                });
              return;
            }
            const [initialSeconds, incrementSeconds] = value
              .split(':')
              .map(Number);
            onChange({
              ...settings,
              timeControl:
                value === 'untimed'
                  ? null
                  : {
                      initialSeconds: initialSeconds!,
                      incrementSeconds: incrementSeconds!,
                    },
            });
          }}
        >
          {presets.map(([seconds, increment]) => (
            <option
              key={`${seconds}:${increment}`}
              value={`${seconds}:${increment}`}
            >
              {seconds / 60} + {increment}
            </option>
          ))}
          <option value="custom">Custom</option>
          <option value="untimed">Untimed</option>
        </select>
      </div>
      {custom && time && (
        <>
          <label>
            Minutes per player: {time.initialSeconds / 60}
            <input
              aria-label="Minutes per player"
              type="range"
              min={1}
              max={180}
              value={time.initialSeconds / 60}
              onChange={(event) =>
                onChange({
                  ...settings,
                  timeControl: {
                    ...time,
                    initialSeconds: Number(event.target.value) * 60,
                  },
                })
              }
            />
          </label>
          <label>
            Increment in seconds: {time.incrementSeconds}
            <input
              aria-label="Increment in seconds"
              type="range"
              min={0}
              max={60}
              value={time.incrementSeconds}
              onChange={(event) =>
                onChange({
                  ...settings,
                  timeControl: {
                    ...time,
                    incrementSeconds: Number(event.target.value),
                  },
                })
              }
            />
          </label>
        </>
      )}
      <label className="check-label">
        <input
          type="checkbox"
          checked={settings.helpers[color]}
          onChange={(event) =>
            onChange({
              ...settings,
              helpers: { ...settings.helpers, [color]: event.target.checked },
            })
          }
        />
        Your AI helpers
      </label>
      <label className="check-label">
        <input
          type="checkbox"
          checked={settings.helpers[other]}
          onChange={(event) =>
            onChange({
              ...settings,
              helpers: { ...settings.helpers, [other]: event.target.checked },
            })
          }
        />
        Friend&apos;s AI helpers
      </label>
      <p className="subtle">
        Helpers include evaluations, coaching, weaknesses and line animation.{' '}
        {time &&
          'The clock starts when your friend accepts. Added seconds are awarded after each legal move.'}
      </p>
    </fieldset>
  );
}
