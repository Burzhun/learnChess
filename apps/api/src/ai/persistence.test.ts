import { expect, it as test } from 'vitest';
import { testDatabase, databaseTests } from '../test-database';
import { aiConfig } from './config';
const it = test.skipIf(!databaseTests);
const day = new Date().toISOString().slice(0, 10);
const config = {
  ...aiConfig({}),
  dailyMicros: 10000,
  monthlyMicros: 10000,
  sessionLimit: 10,
};

it('durably retains quota/spend and live jobs across restart', async () => {
  const database = testDatabase();
  const store = await database.ai();
  await store.reserve('one', 'session', day, 6000, config);
  await store.close();
  const restored = await database.ai();
  expect(await restored.remaining('session', day, config)).toBe(9);
  expect(await restored.globalAvailable(day, config, 6000)).toBe(false);
  await expect(
    restored.reserve('two', 'second', day, 6000, config),
  ).rejects.toThrow('budget');
  expect(
    await restored.db
      .prepare('SELECT COUNT(*) AS total FROM inflight_jobs')
      .get(),
  ).toMatchObject({ total: 1 });
});
it('serializes independent connections so racing reservations cannot exceed the global cap', async () => {
  const database = testDatabase();
  const a = await database.ai(),
    b = await database.ai();
  const results = await Promise.allSettled([
    a.reserve('one', 'first', day, 6000, config),
    b.reserve('two', 'second', day, 6000, config),
  ]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect(
    await a.db.prepare('SELECT calls,reserved FROM provider_usage').get(),
  ).toMatchObject({ calls: 1, reserved: 6000 });
});
it('preserves one-flight locks across instances and releases them without refunding spent quota', async () => {
  const database = testDatabase();
  const a = await database.ai();
  await a.reserve('same', 'first', day, 1000, config);
  const b = await database.ai();
  await expect(b.reserve('same', 'second', day, 1000, config)).rejects.toThrow(
    'busy',
  );
  await expect(b.reserve('other', 'first', day, 1000, config)).rejects.toThrow(
    'busy',
  );
  await a.finish('same', day);
  await b.reserve('same', 'second', day, 1000, config);
  expect(await b.remaining('first', day, config)).toBe(9);
  expect(
    await b.db.prepare('SELECT reserved FROM provider_usage').get(),
  ).toMatchObject({ reserved: 2000 });
});
