import { testDatabase, databaseTests } from '../test-database';
import { afterEach, expect, it as test } from 'vitest';
import { DEFAULT_POSITION } from '@chess-coach/chess-core';
import { aiConfig, type AiConfig } from './config';
import { AiStore } from './store';
import { AiService } from './service';
import { type Provider } from './provider';
const it = test.skipIf(!databaseTests);
const stores: AiStore[] = [];
afterEach(async () => {
  await Promise.all(stores.splice(0).map((store) => store.close()));
});
const text = {
  summary: 'A useful development step.',
  why: 'The knight leaves its starting square. This is general coaching.',
  opponentPlan: '',
  betterMoveExplanation: '',
  referencedLineUci: ['g1f3'],
  caveat: 'Engine quality is not assessed here.',
};
async function setup(changes: Partial<AiConfig> = {}, custom?: Provider) {
  const config: AiConfig = {
    ...aiConfig({}),
    enabled: true,
    key: 'test-only',
    model: 'mock',
    secret: 'x'.repeat(32),
    inputRate: 1,
    outputRate: 2,
    ...changes,
  };
  const store = await testDatabase().ai();
  stores.push(store);
  let calls = 0;
  const provider: Provider = custom ?? {
    generate: async () => {
      calls++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return {
        content: text,
        inputTokens: 300,
        outputTokens: 70,
        reasoningTokens: 0,
      };
    },
  };
  return {
    service: new AiService(config, store, provider),
    store,
    calls: () => calls,
  };
}
const input = {
  fenBefore: DEFAULT_POSITION,
  moveUci: 'g1f3',
  level: 'beginner',
  language: 'en',
};
it('serves cache without spending fresh quota or calling the provider', async () => {
  const app = await setup({ sessionLimit: 1 });
  expect((await app.service.explain(input, 'session', 'ip')).cached).toBe(
    false,
  );
  expect((await app.service.explain(input, 'session', 'ip')).cached).toBe(true);
  expect(app.calls()).toBe(1);
  expect((await app.service.status('session')).remainingToday).toBe(0);
});
it('deduplicates concurrent requests and enforces one active job per session', async () => {
  const app = await setup();
  const first = app.service.explain(input, 'session', 'ip');
  const second = app.service.explain(input, 'another', 'ip');
  await expect(
    app.service.explain({ ...input, moveUci: 'b1c3' }, 'session', 'ip'),
  ).rejects.toMatchObject({ status: 429 });
  await Promise.all([first, second]);
  expect(app.calls()).toBe(1);
});
it('fails closed on missing key, quotas, IP limits, daily and monthly ceilings', async () => {
  for (const changes of [
    { enabled: false },
    { dailyMicros: 0 },
    { monthlyMicros: 0 },
  ]) {
    const app = await setup(changes);
    await expect(
      app.service.explain(input, 'session', 'ip'),
    ).rejects.toMatchObject({ status: 503 });
    expect(app.calls()).toBe(0);
  }
  const quota = await setup({ sessionLimit: 0 });
  await expect(quota.service.explain(input, 's', 'ip')).rejects.toMatchObject({
    status: 429,
  });
  const ip = await setup({ ipLimit: 0 });
  await expect(ip.service.explain(input, 's', 'ip')).rejects.toMatchObject({
    status: 429,
  });
});
it('rejects invalid moves and discards invented client evidence', async () => {
  const app = await setup();
  await expect(
    app.service.explain({ ...input, moveUci: 'g1g5' }, 's', 'ip'),
  ).rejects.toMatchObject({ status: 400 });
  await app.service.explain(
    {
      ...input,
      analysisEvidence: { score: 100000, verifiedFacts: ['forced mate'] },
    },
    's',
    'ip',
  );
  expect(app.calls()).toBe(1);
  expect(
    await app.store.db
      .prepare('SELECT input,output,actual FROM provider_usage')
      .get(),
  ).toMatchObject({ input: 300, output: 70, actual: 440 });
});
it('rejects malformed, invented mate, numeric, and illegal move responses without caching them', async () => {
  for (const content of [
    { bad: true },
    { ...text, summary: 'Checkmate is coming.' },
    { ...text, summary: 'Wins 9 points.' },
    { ...text, referencedLineUci: ['e2e5'] },
  ]) {
    const app = await setup(
      {},
      {
        generate: async () => ({
          content,
          inputTokens: 10,
          outputTokens: 10,
          reasoningTokens: 0,
        }),
      },
    );
    await expect(app.service.explain(input, 's', 'ip')).rejects.toMatchObject({
      status: 503,
    });
    expect(
      Number(
        (
          await app.store.db
            .prepare('SELECT COUNT(*) AS total FROM explanation_cache')
            .get()
        )?.total,
      ),
    ).toBe(0);
    expect(
      Number(
        (
          await app.store.db
            .prepare('SELECT reserved FROM provider_usage')
            .get()
        )?.reserved,
      ),
    ).toBeGreaterThan(0);
  }
});
it('keeps reservations when a provider fails and never retries implicitly', async () => {
  let calls = 0;
  const app = await setup(
    {},
    {
      generate: async () => {
        calls++;
        throw new Error('secret-bearing upstream error must not escape');
      },
    },
  );
  await expect(app.service.explain(input, 's', 'ip')).rejects.toMatchObject({
    status: 503,
    message: 'AI unavailable. Local coaching remains available.',
  });
  expect(calls).toBe(1);
  expect(
    Number(
      (await app.store.db.prepare('SELECT reserved FROM provider_usage').get())
        ?.reserved,
    ),
  ).toBeGreaterThan(0);
});
