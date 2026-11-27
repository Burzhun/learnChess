import { useEffect, useState } from 'react';
import { validateStudy, type Study } from '@chess-coach/study-tree';
import { localDB } from './engine-cache';
import { useStudy } from './study';

export async function saveStudy(study: Study): Promise<void> {
  const db = await localDB();
  const tx = db.transaction(['studies', 'preferences'], 'readwrite');
  await tx.objectStore('studies').put(study);
  await tx.objectStore('preferences').put(study.id, 'last-study');
  await tx.done;
}
export function usePersistence() {
  const [state, setState] = useState({ loaded: false, message: '' });
  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    let queue: Promise<void> = Promise.resolve();
    const persist = (study: Study) => {
      queue = queue
        .then(() => saveStudy(study))
        .catch(() => {
          if (active)
            setState({
              loaded: true,
              message:
                'Local storage is unavailable or full. Export a backup to keep this study.',
            });
        });
    };
    void (async () => {
      let message = 'Saved on this device.';
      try {
        const db = await localDB();
        const last: unknown = await db.get('preferences', 'last-study');
        const stored: unknown =
          typeof last === 'string' ? await db.get('studies', last) : undefined;
        if (stored && active)
          useStudy.getState().replace(validateStudy(stored));
      } catch {
        message =
          'Stored data could not be restored. The current study is usable; export a backup before leaving.';
      }
      if (!active) return;
      setState({ loaded: true, message });
      unsubscribe = useStudy.subscribe((next, previous) => {
        if (next.study.id !== previous.study.id) persist(previous.study);
        persist(next.study);
      });
    })();
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  return state;
}
