import { afterEach, expect, it as test } from 'vitest';
import { randomUUID } from 'node:crypto';
import { loadEnvFile } from 'node:process';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { io, type Socket } from 'socket.io-client';
import { Redis } from 'ioredis';
import { RedisSocketTransport, redisClientOptions } from './redis';
try {
  loadEnvFile('.env');
} catch {
  /* CI provides its own service. */
}
const it = test.skipIf(!process.env.REDIS_URL);
const cleanup: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});
async function node(prefix: string) {
  const http = createServer();
  const server = new Server(http, {
    transports: ['websocket'],
    serveClient: false,
  });
  const settings = { url: process.env.REDIS_URL!, prefix };
  const pub = new Redis(redisClientOptions(settings)),
    sub = pub.duplicate();
  const transport = new RedisSocketTransport(server, settings, {
    publisher: pub,
    subscriber: sub,
  });
  cleanup.push(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    transport.close();
  });
  server.use((_socket, next) =>
    transport.ready ? next() : next(new Error('Realtime unavailable')),
  );
  server.on('connection', (socket) => {
    void socket.join(['game:fixture', 'session:fixture']);
  });
  await transport.start();
  expect(transport.ready).toBe(true);
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  const address = http.address();
  if (!address || typeof address === 'string')
    throw new Error('Missing test port');
  return {
    server,
    transport,
    pub,
    sub,
    url: `http://127.0.0.1:${address.port}`,
  };
}
async function connect(url: string) {
  const socket = io(url, {
    transports: ['websocket'],
    reconnectionDelay: 100,
    reconnectionDelayMax: 200,
    autoConnect: false,
  });
  cleanup.push(async () => {
    socket.disconnect();
  });
  const ready = new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
  socket.connect();
  await ready;
  return socket;
}
function event<T>(socket: Socket, name: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const listener = (value: T) => {
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      socket.off(name, listener);
      reject(new Error(`Missing ${name}`));
    }, 5000);
    socket.once(name, listener);
  });
}
it('delivers game/lobby events and session revocation across nodes while isolating app prefixes', async () => {
  const prefix = `chess-test:${randomUUID()}`;
  const a = await node(prefix),
    b = await node(prefix),
    c = await node(`${prefix}:other`);
  const sa = await connect(a.url),
    sb = await connect(b.url),
    sc = await connect(c.url);
  const received = event<{ revision: number }>(sb, 'fixture:game');
  let escaped = false;
  sc.on('fixture:game', () => {
    escaped = true;
  });
  a.server.to('game:fixture').emit('fixture:game', { revision: 1 });
  expect(await received).toEqual({ revision: 1 });
  const lobby = event<string>(sa, 'fixture:lobby');
  b.server.to('game:fixture').emit('fixture:lobby', 'refresh');
  expect(await lobby).toBe('refresh');
  const revoked = event(sb, 'disconnect');
  a.server.in('session:fixture').disconnectSockets(true);
  await revoked;
  expect(sb.connected).toBe(false);
  expect(sc.connected).toBe(true);
  expect(escaped).toBe(false);
}, 30000);
it('pauses clients during a subscriber outage and reconnects for a fresh authoritative join', async () => {
  const prefix = `chess-test:${randomUUID()}`;
  const a = await node(prefix),
    b = await node(prefix);
  const client = await connect(b.url);
  const disconnected = event(client, 'disconnect');
  b.sub.disconnect();
  await disconnected;
  expect(b.transport.ready).toBe(false);
  await b.sub.connect();
  await expect.poll(() => b.transport.ready, { timeout: 8000 }).toBe(true);
  if (!client.connected) {
    const reconnected = event(client, 'connect');
    client.connect();
    await reconnected;
  }
  expect(client.connected).toBe(true);
  expect(b.transport.ready).toBe(true);
  const update = event<number>(client, 'fixture:resynced');
  a.server.to('game:fixture').emit('fixture:resynced', 2);
  expect(await update).toBe(2);
}, 30000);
