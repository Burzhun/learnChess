'use client';
import { useEffect, useState } from 'react';
import { preferencesSchema } from '@chess-coach/contracts';
import { localDB } from '../features/engine-cache';
import { usePreferences } from '../features/preferences';
export function PreferenceSync() {
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    let ready = false;
    let pending = false;
    const initial = usePreferences.getState().preferences;
    const save = () => {
      void localDB()
        .then((db) =>
          db.put(
            'preferences',
            usePreferences.getState().preferences,
            'settings',
          ),
        )
        .catch(() => {
          if (active)
            setMessage(
              'Settings could not be saved. They remain available for this session.',
            );
        });
    };
    const unsubscribe = usePreferences.subscribe((next, previous) => {
      if (next.preferences === previous.preferences) return;
      if (ready) save();
      else pending = true;
    });
    void localDB()
      .then(async (db) => {
        const stored: unknown = await db.get('preferences', 'settings');
        if (!active) return;
        const parsed = preferencesSchema.safeParse(stored);
        if (parsed.success && usePreferences.getState().preferences === initial)
          usePreferences.getState().update(parsed.data);
      })
      .catch(() => {
        if (active)
          setMessage(
            'Saved settings could not be restored. Current settings remain usable.',
          );
      })
      .finally(() => {
        ready = true;
        if (active && pending) save();
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  return message ? (
    <p className="subtle settings-feedback" role="status">
      {message}
    </p>
  ) : null;
}
