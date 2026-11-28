import {
  testDatabase,
  databaseTests,
  type TestDatabase,
} from '../test-database';
import 'reflect-metadata';
import { afterEach, expect, it as test, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { json } from 'express';
import { io, type Socket } from 'socket.io-client';
import { CommunityService } from './service';
import { CommunityController, COMMUNITY_SERVICE } from './controller';
import { CommunityGateway } from './gateway';
import { csrfFor, sessionHash } from './security';
import type { GameAck, GameSettings } from '@chess-coach/contracts';
const it = test.skipIf(!databaseTests);
const services: CommunityService[] = [];
afterEach(async () => {
  for (const service of services.splice(0)) await service.onModuleDestroy();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
async function service(database: TestDatabase = testDatabase()) {
  const result = new CommunityService(await database.community());
  services.push(result);
  return result;
}
const credentials = (username: string) => ({
  username,
  password: 'a long test password',
});
it('uses single-use hashed socket tickets across services, bound to origin, expiry and a revocable session', async () => {
  const database = testDatabase();
  const api = await service(database);
  const other = await service(database);
  const account = await api.authenticate(
    credentials('TicketPlayer'),
    'ticket-test',
    true,
  );
  const hash = sessionHash(account.token);
  const origin = (process.env.WEB_ORIGINS ?? 'http://localhost:3000')
    .split(',')[0]!
    .trim();
  const ticket = await api.socketTicket(hash, origin);
  vi.stubEnv('WEB_ORIGINS', `${origin},https://other-allowed.example`);
  expect(ticket.ticket).not.toBe(account.token);
  const row = await api
    .store!.db.prepare('SELECT hash,session_hash FROM socket_tickets')
    .get();
  expect(row).toEqual({ hash: sessionHash(ticket.ticket), session_hash: hash });
  await expect(
    other.consumeSocketTicket(ticket.ticket, 'https://untrusted.example'),
  ).rejects.toThrow();
  await expect(
    other.consumeSocketTicket(ticket.ticket, 'https://other-allowed.example'),
  ).rejects.toThrow();
  const results = await Promise.allSettled([
    api.consumeSocketTicket(ticket.ticket, origin),
    other.consumeSocketTicket(ticket.ticket, origin),
  ]);
  expect(
    results.filter((result) => result.status === 'fulfilled'),
  ).toHaveLength(1);
  expect(results.filter((result) => result.status === 'rejected')).toHaveLength(
    1,
  );
  const expired = await api.socketTicket(hash, origin);
  const clock = vi.spyOn(Date, 'now').mockReturnValue(expired.expiresAt + 1);
  await expect(
    other.consumeSocketTicket(expired.ticket, origin),
  ).rejects.toThrow();
  clock.mockRestore();
  await api
    .store!.db.prepare('DELETE FROM socket_tickets WHERE hash=$1')
    .run(sessionHash(expired.ticket));
  for (let index = 0; index < 8; index++) await api.socketTicket(hash, origin);
  await expect(api.socketTicket(hash, origin)).rejects.toMatchObject({
    status: 429,
  });
  await api
    .store!.db.prepare('DELETE FROM socket_tickets WHERE session_hash=$1')
    .run(hash);
  const revoked = await api.socketTicket(hash, origin);
  await api.logout(account.token);
  await expect(
    other.consumeSocketTicket(revoked.ticket, origin),
  ).rejects.toThrow();
  expect(
    await api
      .store!.db.prepare('SELECT count(*) AS count FROM socket_tickets')
      .get(),
  ).toEqual({ count: 0 });
});
async function players(api: CommunityService) {
  return Promise.all(
    await Promise.all(
      ['Alice', 'Bobby', 'Carol'].map(
        async (name) => await api.authenticate(credentials(name), name, true),
      ),
    ),
  );
}
async function startGame(
  api: CommunityService,
  a: string,
  b: string,
  settings?: GameSettings,
) {
  await api.requestFriend(a, { username: (await api.user(b)).username });
  const request = (await api.lobby(b)).incoming[0]!;
  await expect(
    api.friendAction(a, { id: request.id, action: 'accept' }),
  ).rejects.toThrow();
  await api.friendAction(b, { id: request.id, action: 'accept' });
  await api.invite(a, {
    friendId: b,
    color: 'white',
    ...(settings ? { settings } : {}),
  });
  return (await api.invitationAction(b, {
    id: (await api.lobby(b)).invitations[0]!.id,
    action: 'accept',
  }))!;
}
it('hashes credentials/sessions, validates login and CSRF, revokes and expires sessions', async () => {
  const api = await service();
  const account = await api.authenticate(credentials('Alice'), 'one', true);
  const row = (await api
    .store!.db.prepare('SELECT password_hash FROM users')
    .get())!;
  expect(row.password_hash).toMatch(/^scrypt-v1\$/);
  expect(row.password_hash).not.toContain(credentials('Alice').password);
  expect(
    (await api.store!.db.prepare('SELECT hash FROM sessions').get())?.hash,
  ).toBe(sessionHash(account.token));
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
  expect(
    (await api.identity(login.token, csrfFor(login.token))).user.username,
  ).toBe('Alice');
  await expect(api.identity(login.token, '0'.repeat(64))).rejects.toThrow(
    'Invalid request token',
  );
  await api.logout(login.token);
  await expect(api.identity(login.token)).rejects.toThrow('Session expired');
  await api.store!.db.prepare('UPDATE sessions SET expires=0').run();
  expect((await api.session(account.token)).user).toBeNull();
});
it('requires accepted friends, authorizes games, rejects illegal/stale moves and deduplicates commands', async () => {
  const api = await service();
  const [a, b, c] = await players(api);
  const white = a!.user.id,
    black = b!.user.id;
  await expect(
    api.invite(white, { friendId: black, color: 'white' }),
  ).rejects.toThrow('accepted friendship');
  const game = await startGame(api, white, black);
  await expect(api.game(c!.user.id, game.id)).rejects.toThrow('Game not found');
  const first = {
    gameId: game.id,
    commandId: randomUUID(),
    revision: 0,
    uci: 'e2e4',
  };
  await expect(api.command(black, first)).rejects.toThrow('not your turn');
  await expect(api.command(white, { ...first, uci: 'e2e5' })).rejects.toThrow(
    'Illegal move',
  );
  await expect(
    api.command(white, { ...first, evaluation: 100 }),
  ).rejects.toThrow('Invalid request');
  const moved = await api.command(white, first);
  expect(moved.moves).toEqual(['e2e4']);
  expect((await api.command(white, first)).revision).toBe(1);
  await expect(api.command(white, { ...first, uci: 'd2d4' })).rejects.toThrow(
    'Command ID conflict',
  );
  await expect(
    api.command(black, { ...first, commandId: randomUUID(), uci: 'e7e5' }),
  ).rejects.toThrow('Position changed');
  const reply = await api.command(black, {
    gameId: game.id,
    commandId: randomUUID(),
    revision: 1,
    uci: 'e7e5',
  });
  expect(reply.moves).toEqual(['e2e4', 'e7e5']);
  const ended = await api.command(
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
  await expect(
    api.command(white, { ...first, commandId: randomUUID(), revision: 3 }),
  ).rejects.toThrow('has ended');
});
it('replays the complete history for repetition and persists games, sessions and limits across restart', async () => {
  const database = testDatabase();
  let api = await service(database);
  try {
    const [a, b] = await players(api);
    const game = await startGame(api, a!.user.id, b!.user.id);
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
      current = await api.command(revision % 2 ? b!.user.id : a!.user.id, {
        gameId: game.id,
        commandId: randomUUID(),
        revision,
        uci,
      });
    expect(current).toMatchObject({ status: 'finished', result: '1/2-1/2' });
    expect(current.reason.toLowerCase()).toContain('repetition');
    await api.limit('durable', 1, 3600000);
    await api.onModuleDestroy();
    services.splice(services.indexOf(api), 1);
    api = await service(database);
    expect((await api.identity(a!.token)).user.id).toBe(a!.user.id);
    expect((await api.game(b!.user.id, game.id)).moves).toEqual(moves);
    await expect(api.limit('durable', 1, 3600000)).rejects.toThrow(
      'Too many requests',
    );
    const second = await service(database);
    expect((await second.identity(a!.token)).user.id).toBe(a!.user.id);
  } finally {
    await api.onModuleDestroy();
    services.splice(services.indexOf(api), 1);
  }
});
it('enforces HTTP Origin/CSRF and authenticates Socket.IO, synchronizes moves, restores state and disconnects logout', async () => {
  const api = await service();
  @Module({
    controllers: [CommunityController],
    providers: [
      CommunityGateway,
      { provide: COMMUNITY_SERVICE, useValue: api },
    ],
  })
  class TestModule {}
  const app = await NestFactory.create(TestModule, new ExpressAdapter(), {
    logger: false,
    bodyParser: false,
  });
  app.use(json({ limit: '8kb', strict: true }));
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
  const connect = (
    token?: string,
    csrf?: string,
    allowed = origin,
    ticket?: string,
  ) =>
    new Promise<Socket>((resolve, reject) => {
      const socket = io(url, {
        transports: ['websocket'],
        forceNew: true,
        reconnection: false,
        extraHeaders: {
          Origin: allowed,
          ...(token ? { Cookie: `cc_account=${token}` } : {}),
        },
        auth: ticket ? { ticket } : { csrf },
      });
      sockets.push(socket);
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', reject);
    });
  const emit = (socket: Socket, event: string, payload: unknown) =>
    new Promise<GameAck>((resolve, reject) =>
      socket
        .timeout(10000)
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
    const a = (await response.json()) as {
      csrf: string;
      user: {
        id: string;
      };
    };
    const token = cookie.match(/cc_account=([^;]+)/)![1]!;
    const b = await api.authenticate(credentials('Bobby'), 'b', true);
    const game = await startGame(api, a.user.id, b.user.id, {
      timeControl: { initialSeconds: 60, incrementSeconds: 0 },
      helpers: { white: true, black: false },
    });
    expect(
      (await post('friends/request', { username: 'Bobby' }, cookie)).status,
    ).toBe(403);
    await expect(connect()).rejects.toThrow();
    await expect(connect(token, 'wrong')).rejects.toThrow();
    await expect(
      connect(token, a.csrf, 'https://untrusted.example'),
    ).rejects.toThrow();
    expect((await post('socket-ticket', {}, cookie)).status).toBe(403);
    const ticketResponse = await post('socket-ticket', {}, cookie, a.csrf);
    expect(ticketResponse.status).toBe(201);
    expect(ticketResponse.headers.get('cache-control')).toBe('no-store');
    const ticket = (await ticketResponse.json()) as { ticket: string };
    const white = await connect(undefined, undefined, origin, ticket.ticket);
    await expect(
      connect(undefined, undefined, origin, ticket.ticket),
    ).rejects.toThrow();
    const black = await connect(b.token, b.csrf);
    const serverSocket = [
      ...app.get(CommunityGateway).io.sockets.sockets.values(),
    ].find((socket) => socket.data.userId === a.user.id)!;
    expect(serverSocket.data).toEqual({
      hash: sessionHash(token),
      userId: a.user.id,
    });
    for (const connected of app
      .get(CommunityGateway)
      .io.sockets.sockets.values()) {
      expect(connected.handshake.auth).toEqual({});
      expect(connected.handshake.headers.cookie).toBeUndefined();
    }
    expect(await emit(white, 'game:join', { gameId: 123 })).toMatchObject({
      ok: false,
      code: 'INVALID',
    });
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
    expect((await api.session(token)).user).toBeNull();
    // A different decorated handler must preserve the existing resignation ACK.
    await api.invite(b.user.id, { friendId: a.user.id, color: 'white' });
    const nextGame = (await api.invitationAction(a.user.id, {
      id: (await api.lobby(a.user.id)).invitations[0]!.id,
      action: 'accept',
    }))!;
    expect(
      await emit(reconnected, 'game:resign', {
        gameId: nextGame.id,
        revision: 0,
        commandId: randomUUID(),
      }),
    ).toMatchObject({
      ok: true,
      game: { status: 'finished', reason: 'White resigned', result: '0-1' },
    });
  } finally {
    for (const socket of sockets) socket.disconnect();
    await app.close();
    services.splice(services.indexOf(api), 1);
  }
}, 90000);
