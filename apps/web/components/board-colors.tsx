'use client';
import { useId } from 'react';
import type { Preferences } from '@chess-coach/contracts';
import { BOARD_THEMES } from '../features/board-themes';
import { usePreferences } from '../features/preferences';
export function BoardColors() {
  const id = useId();
  const { preferences, update } = usePreferences();
  return (
    <div className="controls board-colors">
      <label htmlFor={id}>Board colors</label>
      <select
        id={id}
        value={preferences.boardTheme}
        onChange={(event) =>
          update({
            boardTheme: event.target.value as Preferences['boardTheme'],
          })
        }
      >
        {Object.entries(BOARD_THEMES).map(([key, theme]) => (
          <option key={key} value={key}>
            {theme.name}
          </option>
        ))}
      </select>
      <span
        className="theme-swatch"
        aria-hidden="true"
        style={{
          background: `linear-gradient(90deg,${BOARD_THEMES[preferences.boardTheme].light} 50%,${BOARD_THEMES[preferences.boardTheme].dark} 50%)`,
        }}
      />
    </div>
  );
}
