import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { AiStore } from './store';
import { aiConfig } from './config';
it('durably retains quota and spend after restart, and refuses simultaneous API owners', () => {
  const directory = mkdtempSync(join(tmpdir(), 'chess-ai-'));
  const path = join(directory, 'usage.sqlite');
  const day = '2026-11-23';
  const config = {
    ...aiConfig({}),
    dailyMicros: 10000,
    monthlyMicros: 10000,
    sessionLimit: 10,
  };
  try {
    const store = new AiStore(path);
    store.reserve('one', 'session', day, 6000, config);
    expect(() => new AiStore(path)).toThrow('one API process');
    store.close();
    const restored = new AiStore(path);
    try {
      expect(restored.remaining('session', day, config)).toBe(9);
      expect(restored.globalAvailable(day, config, 6000)).toBe(false);
      expect(() =>
        restored.reserve('two', 'second', day, 6000, config),
      ).toThrow('budget');
    } finally {
      restored.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
