'use client';
import { useEffect, useId } from 'react';
import type { Preferences } from '@chess-coach/contracts';
import { usePreferences } from '../features/preferences';
import { Button } from './ui/button';
export function PageTheme() {
  const id = useId();
  const { preferences, update } = usePreferences();
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      document.documentElement.dataset.theme =
        preferences.pageTheme === 'system'
          ? query.matches
            ? 'light'
            : 'dark'
          : preferences.pageTheme;
    };
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, [preferences.pageTheme]);
  return (
    <div className="controls page-theme">
      <Button
        className="theme-toggle"
        icon={preferences.pageTheme === 'dark' ? 'sun' : 'moon'}
        aria-label="Toggle dark mode"
        title="Toggle dark mode"
        onClick={() =>
          update({
            pageTheme:
              document.documentElement.dataset.theme === 'dark'
                ? 'light'
                : 'dark',
          })
        }
      />
      <label htmlFor={id}>Page theme</label>
      <select
        id={id}
        value={preferences.pageTheme}
        onChange={(event) =>
          update({ pageTheme: event.target.value as Preferences['pageTheme'] })
        }
      >
        <option value="dark">Dark</option>
        <option value="light">Light</option>
        <option value="system">System</option>
      </select>
    </div>
  );
}
