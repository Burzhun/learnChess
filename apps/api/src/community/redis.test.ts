import { expect, it } from 'vitest';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { CommunityService } from './service';
import { CommunityGateway } from './gateway';
import { redisClientOptions, redisSettings } from './redis';

it('keeps transport credentials server-side and requires verified TLS outside localhost', () => {
  const options = redisClientOptions({
    url: 'rediss://default:test-password@cache.example:6380/2',
    prefix: 'test:app',
  });
  expect(options).toMatchObject({
    host: 'cache.example',
    port: 6380,
    db: 2,
    username: 'default',
    password: 'test-password',
    tls: { servername: 'cache.example', rejectUnauthorized: true },
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
  });
  for (const url of [
    'https://cache.example',
    'redis://cache.example',
    'rediss://cache.example/invalid',
    'rediss://cache.example?tls=false',
    'not a url',
  ])
    expect(() => redisClientOptions({ url, prefix: 'valid' })).toThrow(
      'Invalid realtime configuration',
    );
  expect(() =>
    redisClientOptions({
      url: 'rediss://cache.example',
      prefix: 'bad#namespace',
    }),
  ).toThrow('Invalid realtime configuration');
});
it('scopes default channels by database rather than credentials and supports explicit test namespaces', () => {
  const base = {
    REDIS_URL: 'rediss://default:test@cache.example',
    DATABASE_URL: 'postgresql://user:first@db.example/chess',
  };
  expect(redisSettings({})).toBeUndefined();
  expect(redisSettings({ ...base, REDIS_CHANNEL_PREFIX: '' })?.prefix).toBe(
    redisSettings(base)?.prefix,
  );
  expect(
    redisSettings({
      ...base,
      DATABASE_URL: 'postgresql://user:rotated@db.example/chess',
    })?.prefix,
  ).toBe(redisSettings(base)?.prefix);
  expect(
    redisSettings({ ...base, DATABASE_TABLE_PREFIX: 'other_' })?.prefix,
  ).not.toBe(redisSettings(base)?.prefix);
  expect(
    redisSettings({ ...base, REDIS_CHANNEL_PREFIX: 'explicit:test' })?.prefix,
  ).toBe('explicit:test');
});
it('fails configured invalid Redis closed instead of accepting isolated online writes', async () => {
  const service = new CommunityService(null);
  const hub = new CommunityGateway(service, {
    redis: { url: 'invalid', prefix: 'test' },
  });
  hub.afterInit(new Server(createServer(), { serveClient: false }));
  try {
    await hub.onApplicationBootstrap();
    expect(hub.available).toBe(false);
    await expect(
      service.socketTicket('session', 'http://localhost:3000'),
    ).rejects.toMatchObject({ status: 503 });
    await expect(service.requestFriend('player', {})).rejects.toMatchObject({
      status: 503,
    });
    await expect(service.command('player', {})).rejects.toMatchObject({
      status: 503,
    });
  } finally {
    await hub.close();
  }
});
