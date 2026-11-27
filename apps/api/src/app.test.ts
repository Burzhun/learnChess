import { expect, it, vi } from 'vitest';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app';

it('serves health without provider credentials', async () => {
  vi.stubEnv('COMMUNITY_DATABASE', ':memory:');
  vi.stubEnv('AI_DATABASE', ':memory:');
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    await app.listen(0, '127.0.0.1');
    const response = await fetch(`${await app.getUrl()}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'ok',
      service: 'chess-coach-api',
    });
    const status = await fetch(`${await app.getUrl()}/api/ai/status`);
    expect(status.status).toBe(200);
    expect(await status.json()).toMatchObject({
      available: false,
      globalAvailable: false,
    });
  } finally {
    await app.close();
    vi.unstubAllEnvs();
  }
});
