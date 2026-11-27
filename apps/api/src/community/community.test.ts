import 'reflect-metadata';
import { afterEach, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { json } from 'express';
import { io, type Socket } from 'socket.io-client';
import { CommunityStore } from './store';
import { CommunityService } from './service';
import { CommunityController, COMMUNITY_SERVICE } from './controller';
import { CommunityHub } from './hub';
import { csrfFor, sessionHash } from './security';
import type { GameAck, GameSettings } from '@chess-coach/contracts';

const services: CommunityService[] = [];
afterEach(() => {
  for (const service of services.splice(0)) service.onModuleDestroy();
  vi.restoreAllMocks();
});
function service(path = ':memory:') {
  const result = new CommunityService(new CommunityStore(path));
  services.push(result);
  return result;
}
const credentials = (username: string) => ({
  username,
  password: 'a long test password',
});
async function players(api: CommunityService) {
  return Promise.all(
    ['Alice', 'Bobby', 'Carol'].map((name) =>
      api.authenticate(credentials(name), name, true),
    ),
  );
}
function startGame(
  api: CommunityService,
  a: string,
  b: string,
  settings?: GameSettings,
) {
  api.requestFriend(a, { username: api.user(b).username });
  const request = api.lobby(b).incoming[0]!;
  expect(() =>
    api.friendAction(a, { id: request.id, action: 'accept' }),
  ).toThrow();
  api.friendAction(b, { id: request.id, action: 'accept' });
  api.invite(a, {
    friendId: b,
    color: 'white',
    ...(settings ? { settings } : {}),
  });
  return api.invitationAction(b, {
    id: api.lobby(b).invitations[0]!.id,
    action: 'accept',
  })!;
}

it('hashes credentials/sessions, validates login and CSRF, revokes and expires sessions', async () => {
  const api = service();
  const account = await api.authenticate(credentials('Alice'), 'one', true);
  const row = api.store!.db.prepare('SELECT password_hash FROM users').get()!;
  expect(row.password_hash).toMatch(/^scrypt-v1\$/);
  expect(row.password_hash).not.toContain(credentials('Alice').password);
  expect(api.store!.db.prepare('SELECT hash FROM sessions').get()?.hash).toBe(
    sessionHash(account.token),
  );
  await expect(
    api.authenticate(credentials('alice'), 'two', true),
  ).rejects.toThrow('Username unavailable');
  await expect(
    api.authenticate(
      { ...credentials('Alice'), password: 'incorrect password' },
      'two',
      false,
    ),
  ).rejects.toThrow('Invalid username or password');
  await expect(
    api.authenticate(credentials('Unknown'), 'three', false),
  ).rejects.toThrow('Invalid username or password');
  const login = await api.authenticate(credentials('ALICE'), 'four', false);
  expect(api.identity(login.token, csrfFor(login.token)).user.username).toBe(
    'Alice',
  );
  expect(() => api.identity(login.token, '0'.repeat(64))).toThrow(
    'Invalid request token',
  );
  api.logout(login.token);
  expect(() => api.identity(login.token)).toThrow('Session expired');
  api.store!.db.prepare('UPDATE sessions SET expires=0').run();
  expect(api.session(account.token).user).toBeNull();
});
it('requires accepted friends, authorizes games, rejects illegal/stale moves and deduplicates commands', async () => {
  const api = service();
  const [a, b, c] = await players(api);
  const white = a!.user.id,
    black = b!.user.id;
  expect(() => api.invite(white, { friendId: black, color: 'white' })).toThrow(
    'accepted friendship',
  );
  const game = startGame(api, white, black);
  expect(() => api.game(c!.user.id, game.id)).toThrow('Game not found');
  const first = {
    gameId: game.id,
    commandId: randomUUID(),
    revision: 0,
    uci: 'e2e4',
  };
  expect(() => api.command(black, first)).toThrow('not your turn');
  expect(() => api.command(white, { ...first, uci: 'e2e5' })).toThrow(
    'Illegal move',
  );
  expect(() => api.command(white, { ...first, evaluation: 100 })).toThrow(
    'Invalid request',
  );
  const moved = api.command(white, first);
  expect(moved.moves).toEqual(['e2e4']);
  expect(api.command(white, first).revision).toBe(1);
  expect(() => api.command(white, { ...first, uci: 'd2d4' })).toThrow(
    'Command ID conflict',
  );
  expect(() =>
    api.command(black, { ...first, commandId: randomUUID(), uci: 'e7e5' }),
  ).toThrow('Position changed');
  const reply = api.command(black, {
    gameId: game.id,
    commandId: randomUUID(),
    revision: 1,
    uci: 'e7e5',
  });
  expect(reply.moves).toEqual(['e2e4', 'e7e5']);
  const ended = api.command(
    white,
    { gameId: game.id, commandId: randomUUID(), revision: 2 },
    true,
  );
  expect(ended).toMatchObject({
    status: 'finished',
    result: '0-1',
    revision: 3,
  });
  expect(ended.moves).toHaveLength(2);
  expect(() =>
    api.command(white, { ...first, commandId: randomUUID(), revision: 3 }),
  ).toThrow('has ended');
});
it('replays the complete history for repetition and persists games, sessions and limits across restart', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'chess-community-'));
  const path = join(directory, 'accounts.sqlite');
  let api = service(path);
  try {
    const [a, b] = await players(api);
    const game = startGame(api, a!.user.id, b!.user.id);
    const moves = [
      'g1f3',
      'g8f6',
      'f3g1',
      'f6g8',
      'g1f3',
      'g8f6',
      'f3g1',
      'f6g8',
    ];
    let current = game;
    for (const [revision, uci] of moves.entries())
      current = api.command(revision % 2 ? b!.user.id : a!.user.id, {
        gameId: game.id,
        commandId: randomUUID(),
        revision,
        uci,
      });
    expect(current).toMatchObject({ status: 'finished', result: '1/2-1/2' });
    expect(current.reason.toLowerCase()).toContain('repetition');
    api.limit('durable', 1, 3600000);
    api.onModuleDestroy();
    services.splice(services.indexOf(api), 1);
    api = service(path);
    expect(api.identity(a!.token).user.id).toBe(a!.user.id);
    expect(api.game(b!.user.id, game.id).moves).toEqual(moves);
    expect(() => api.limit('durable', 1, 3600000)).toThrow('Too many requests');
    expect(() => new CommunityStore(path)).toThrow('already owned');
  } finally {
    api.onModuleDestroy();
    services.splice(services.indexOf(api), 1);
    if (
      resolve(directory).startsWith(resolve(tmpdir()) + '\\chess-community-') ||
      resolve(directory).startsWith(resolve(tmpdir()) + '/chess-community-')
    )
      rmSync(directory, { recursive: true, force: true });
  }
});
it('enforces HTTP Origin/CSRF and authenticates Socket.IO, synchronizes moves, restores state and disconnects logout', async () => {
  const api = service();
  @Module({
    controllers: [CommunityController],
    providers: [{ provide: COMMUNITY_SERVICE, useValue: api }],
  })
  class TestModule {}
  const app = await NestFactory.create(TestModule, {
    logger: false,
    bodyParser: false,
  });
  app.use(json({ limit: '8kb', strict: true }));
  const hub = new CommunityHub(app.getHttpServer(), api);
  api.closeConnections = () => hub.close();
  const sockets: Socket[] = [];
  await app.listen(0, '127.0.0.1');
  const url = await app.getUrl();
  const origin = 'http://127.0.0.1:3000';
  const post = (
    path: string,
    body: unknown,
    cookie?: string,
    csrf?: string,
    allowed = origin,
  ) =>
    fetch(`${url}/api/community/${path}`, {
      method: 'POST',
      headers: {
        Origin: allowed,
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
        ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
      },
      body: JSON.stringify(body),
    });
  const connect = (token?: string, csrf?: string) =>
    new Promise<Socket>((resolve, reject) => {
      const socket = io(url, {
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
        extraHeaders: {
          Origin: origin,
          ...(token ? { Cookie: `cc_account=${token}` } : {}),
        },
        auth: { csrf },
      });
      sockets.push(socket);
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  const emit = (socket: Socket, event: string, payload: unknown) =>
    new Promise<GameAck>((resolve, reject) =>
      socket
        .timeout(3000)
        .emit(event, payload, (error: Error | null, ack: GameAck) =>
          error ? reject(error) : resolve(ack),
        ),
    );
  try {
    expect(
      (
        await post(
          'register',
          credentials('Blocked'),
          undefined,
          undefined,
          'https://evil.invalid',
        )
      ).status,
    ).toBe(403);
    const response = await post('register', credentials('Alice'));
    expect(response.status).toBe(201);
    const cookie = response.headers.get('set-cookie')!;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    const a = (await response.json()) as { csrf: string; user: { id: string } };
    const token = cookie.match(/cc_account=([^;]+)/)![1]!;
    const b = await api.authenticate(credentials('Bobby'), 'b', true);
    const game = startGame(api, a.user.id, b.user.id, {
      timeControl: { initialSeconds: 60, incrementSeconds: 0 },
      helpers: { white: true, black: false },
    });
    expect(
      (await post('friends/request', { username: 'Bobby' }, cookie)).status,
    ).toBe(403);
    await expect(connect()).rejects.toThrow();
    await expect(connect(token, 'wrong')).rejects.toThrow();
    const white = await connect(token, a.csrf);
    const black = await connect(b.token, b.csrf);
    expect((await emit(white, 'game:join', { gameId: game.id })).ok).toBe(true);
    await emit(black, 'game:join', { gameId: game.id });
    const update = new Promise<unknown>((resolve) =>
      black.once('game:state', resolve),
    );
    expect(
      await emit(white, 'game:move', {
        gameId: game.id,
        commandId: randomUUID(),
        revision: 0,
        uci: 'e2e4',
      }),
    ).toMatchObject({ ok: true, game: { revision: 1 } });
    expect(await update).toMatchObject({ moves: ['e2e4'], revision: 1 });
    black.disconnect();
    const reconnected = await connect(b.token, b.csrf);
    expect(
      await emit(reconnected, 'game:join', { gameId: game.id }),
    ).toMatchObject({ ok: true, game: { moves: ['e2e4'] } });
    // Real Socket.IO/timer delivery: advance only the server's wall-clock source,
    // not browser timers, and require an unsolicited authoritative flag-fall update.
    const flagUpdate = new Promise<unknown>((resolve) =>
      white.once('game:state', resolve),
    );
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61000);
    expect(await flagUpdate).toMatchObject({
      status: 'finished',
      result: '1-0',
      revision: 2,
      clock: { blackMs: 0, runningSince: null },
    });
    clock.mockRestore();
    const disconnected = new Promise<void>((resolve) =>
      white.once('disconnect', () => resolve()),
    );
    expect((await post('logout', {}, cookie, a.csrf)).status).toBe(201);
    await disconnected;
    expect(api.session(token).user).toBeNull();
  } finally {
    for (const socket of sockets) socket.disconnect();
    await app.close();
    services.splice(services.indexOf(api), 1);
  }
}, 20000);
