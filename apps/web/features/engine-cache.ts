import { openDB } from 'idb';
import {
  analysisSchema,
  type EngineAnalysis,
} from '@chess-coach/stockfish-client';
import { replay } from '@chess-coach/chess-core';
const memory = new Map<string, { at: number; value: EngineAnalysis }>();
function validatedCache(
  key: string,
  fen: string,
  input: unknown,
): EngineAnalysis | null {
  try {
    const result = analysisSchema.parse(input);
    const [version, initial, moves, settings] = JSON.parse(key) as [
      string,
      string,
      string[],
      unknown,
    ];
    if (
      result.engineVersion !== version ||
      result.fen !== fen ||
      replay(initial, moves).game.fen() !== fen ||
      JSON.stringify(result.limit) !== JSON.stringify(settings) ||
      result.lines.some(
        (line) =>
          replay(fen, line.uciMoves).san.join(' ') !== line.sanMoves.join(' '),
      )
    )
      return null;
    if (result.bestMoveUci) replay(fen, [result.bestMoveUci]);
    return result;
  } catch {
    return null;
  }
}

let connection: ReturnType<typeof openDB> | undefined;
export const localDB = () =>
  (connection ??= openDB('chess-coach', 2, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('engineAnalyses'))
        db.createObjectStore('engineAnalyses', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('studies'))
        db.createObjectStore('studies', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('preferences'))
        db.createObjectStore('preferences');
      if (!db.objectStoreNames.contains('localExplanations'))
        db.createObjectStore('localExplanations');
    },
    blocking(_current, _blocked, event) {
      const db = event.target as IDBDatabase;
      db.close();
      connection = undefined;
    },
  }).catch((error) => {
    connection = undefined;
    throw error;
  }));
export async function cachedAnalysis(
  key: string,
  fen: string,
): Promise<EngineAnalysis | null> {
  const saved = memory.get(key);
  if (saved && Date.now() - saved.at <= 7 * 86400000)
    return validatedCache(key, fen, saved.value);
  try {
    const db = await localDB();
    const item: unknown = await db.get('engineAnalyses', key);
    if (
      !item ||
      typeof item !== 'object' ||
      !('at' in item) ||
      typeof item.at !== 'number' ||
      Date.now() - item.at > 7 * 86400000 ||
      !('value' in item)
    )
      return null;
    const result = validatedCache(key, fen, item.value);
    if (!result) return null;
    memory.set(key, { at: item.at, value: result });
    while (memory.size > 100) memory.delete(memory.keys().next().value!);
    return result;
  } catch {
    return null;
  }
}
export async function cacheAnalysis(
  key: string,
  value: EngineAnalysis,
): Promise<void> {
  const validated = validatedCache(key, value.fen, value);
  if (!validated) return;
  memory.set(key, { at: Date.now(), value: validated });
  while (memory.size > 100) memory.delete(memory.keys().next().value!);
  try {
    const db = await localDB();
    const tx = db.transaction('engineAnalyses', 'readwrite');
    await tx.store.put({ key, value, at: Date.now() });
    const all = (await tx.store.getAll()) as { key: string; at: number }[];
    all.sort((a, b) => b.at - a.at);
    for (const item of all.slice(100)) await tx.store.delete(item.key);
    await tx.done;
  } catch {
    /* Cache is optional; browsing remains usable in private/storage-limited mode. */
  }
}
