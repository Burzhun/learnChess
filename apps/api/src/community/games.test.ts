import { afterEach, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Chess } from '@chess-coach/chess-core';
import { gameSettingsSchema, type GameSettings } from '@chess-coach/contracts';
import { CommunityStore } from './store';
import { CommunityService } from './service';
import { timeoutResult } from './clocks';
import { openDatabase } from '../database';

const services: CommunityService[] = [];
let now = 1800000000000;
const settings: GameSettings = {
  timeControl: { initialSeconds: 60, incrementSeconds: 2 },
  helpers: { white: false, black: true },
};
function fixture() {
  now = 1800000000000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  const api = new CommunityService(new CommunityStore(':memory:'));
  services.push(api);
  const users = ['White', 'Black', 'Other'].map((username) => {
    const id = randomUUID();
    api
      .store!.db.prepare('INSERT INTO users VALUES(?,?,?,?,?)')
      .run(id, username, username.toLowerCase(), 'unused-fixture', now);
    return id;
  });
  const [white, black, other] = users as [string, string, string];
  api.requestFriend(white, { username: 'Black' });
  api.friendAction(black, {
    id: api.lobby(black).incoming[0]!.id,
    action: 'accept',
  });
  api.invite(white, { friendId: black, color: 'white', settings });
  const invitation = api.lobby(black).invitations[0]!;
  const game = api.invitationAction(black, {
    id: invitation.id,
    action: 'accept',
  })!;
  return { api, white, black, other, game, invitation };
}
afterEach(() => {
  for (const api of services.splice(0)) api.onModuleDestroy();
  vi.restoreAllMocks();
});

it('charges server elapsed time, awards increments once, and preserves clocks on invalid/stale/duplicate moves', () => {
  const { api, white, black, game, invitation } = fixture();
  expect(invitation.settings).toEqual(settings);
  expect(game.settings).toEqual(settings);
  expect(game.clock).toEqual({
    whiteMs: 60000,
    blackMs: 60000,
    runningSince: now,
  });
  const first = {
    gameId: game.id,
    commandId: randomUUID(),
    revision: 0,
    uci: 'e2e4',
  };
  now += 5000;
  expect(() => api.command(white, { ...first, uci: 'e2e5' })).toThrow(
    'Illegal move',
  );
  expect(api.game(white, game.id).clock).toEqual(game.clock);
  const moved = api.command(white, first);
  expect(moved.clock).toEqual({
    whiteMs: 57000,
    blackMs: 60000,
    runningSince: now,
  });
  now += 1000;
  expect(api.command(white, first).clock).toEqual(moved.clock);
  expect(() =>
    api.command(black, { ...first, commandId: randomUUID(), uci: 'e7e5' }),
  ).toThrow('Position changed');
  expect(() =>
    api.command(black, {
      ...first,
      commandId: randomUUID(),
      revision: 1,
      uci: 'e7e5',
      elapsed: 0,
    }),
  ).toThrow('Invalid request');
  now += 2000;
  const reply = api.command(black, {
    ...first,
    commandId: randomUUID(),
    revision: 1,
    uci: 'e7e5',
  });
  expect(reply.clock).toEqual({
    whiteMs: 57000,
    blackMs: 59000,
    runningSince: now,
  });
  now += 57000;
  expect(() =>
    api.command(white, {
      ...first,
      commandId: randomUUID(),
      revision: 2,
      uci: 'g1f3',
    }),
  ).toThrow('has ended');
  expect(api.game(black, game.id)).toMatchObject({
    status: 'finished',
    result: '0-1',
    revision: 3,
    moves: ['e2e4', 'e7e5'],
    clock: { whiteMs: 0, blackMs: 59000, runningSince: null },
  });
});

it('settles idle/offline games once without a client move and handles timeout material', () => {
  const { api, white, game } = fixture();
  const updates: unknown[] = [];
  api.setNotifications(
    (_ids, update) => {
      if (update) updates.push(update);
    },
    () => {},
  );
  now += 60000;
  api.expireGames();
  api.expireGames();
  expect(updates).toHaveLength(1);
  expect(api.game(white, game.id)).toMatchObject({
    status: 'finished',
    result: '0-1',
    revision: 1,
    stateVersion: 1,
  });
  expect(timeoutResult(new Chess('7k/8/8/8/8/8/q7/7K b - - 0 1'), false)).toBe(
    '1/2-1/2',
  );
  expect(timeoutResult(new Chess('7k/8/8/8/8/8/Q7/7K w - - 0 1'), false)).toBe(
    '1-0',
  );
});

it('stops both clocks on resignation and checkmate', () => {
  const { api, white, black, game } = fixture();
  now += 1234;
  const resigned = api.command(
    black,
    { gameId: game.id, commandId: randomUUID(), revision: 0 },
    true,
  );
  expect(resigned.clock).toEqual({
    whiteMs: 58766,
    blackMs: 60000,
    runningSince: null,
  });
  now += 100000;
  api.expireGames();
  expect(api.game(white, game.id).clock).toEqual(resigned.clock);
  const source = api.rematch(white, { gameId: game.id, action: 'offer' });
  const next = api.rematch(black, { gameId: source.id, action: 'accept' });
  let mate = api.game(white, next.rematch.gameId!);
  for (const uci of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) {
    now += 200;
    mate = api.command(mate.moves.length % 2 === 0 ? black : white, {
      gameId: mate.id,
      commandId: randomUUID(),
      revision: mate.revision,
      uci,
    });
  }
  expect(mate).toMatchObject({
    status: 'finished',
    result: '0-1',
    clock: { runningSince: null },
  });
  expect(mate.reason.toLowerCase()).toContain('checkmate');
});

it('requires mutual rematch consent, preserves player-specific helpers with swapped colors, and creates only one game', () => {
  const { api, white, black, other, game } = fixture();
  expect(() =>
    api.rematch(white, { gameId: game.id, action: 'offer' }),
  ).toThrow('Finish this game');
  api.command(
    black,
    { gameId: game.id, commandId: randomUUID(), revision: 0 },
    true,
  );
  expect(() =>
    api.rematch(other, { gameId: game.id, action: 'offer' }),
  ).toThrow('Game not found');
  const offered = api.rematch(white, { gameId: game.id, action: 'offer' });
  expect(offered.rematch.offeredBy).toBe(white);
  expect(() =>
    api.rematch(white, { gameId: game.id, action: 'accept' }),
  ).toThrow('Only the opponent');
  expect(
    api.rematch(black, { gameId: game.id, action: 'decline' }).rematch
      .offeredBy,
  ).toBeNull();
  const again = api.rematch(white, { gameId: game.id, action: 'offer' });
  expect(again.stateVersion).toBeGreaterThan(offered.stateVersion);
  const accepted = api.rematch(black, { gameId: game.id, action: 'accept' });
  expect(
    api.rematch(black, { gameId: game.id, action: 'accept' }).rematch.gameId,
  ).toBe(accepted.rematch.gameId);
  const next = api.game(white, accepted.rematch.gameId!);
  expect(next).toMatchObject({
    white: { id: black },
    black: { id: white },
    moves: [],
    revision: 0,
    clock: { whiteMs: 60000, blackMs: 60000 },
    settings: {
      timeControl: settings.timeControl,
      helpers: { white: true, black: false },
    },
  });
  expect(
    api.store!.db.prepare('SELECT COUNT(*) AS total FROM games').get()?.total,
  ).toBe(2);
});

it('validates bounded settings and rejects client attempts to replace the agreed rules', () => {
  const { api, white, black, game } = fixture();
  for (const invalid of [
    { ...settings, timeControl: { initialSeconds: 0, incrementSeconds: 0 } },
    { ...settings, timeControl: { initialSeconds: 60, incrementSeconds: 61 } },
    { ...settings, helpers: { white: 'false', black: true } },
    {
      ...settings,
      timeControl: { initialSeconds: 10801, incrementSeconds: 0 },
    },
  ])
    expect(gameSettingsSchema.safeParse(invalid).success).toBe(false);
  expect(() =>
    api.invite(black, {
      friendId: white,
      color: 'white',
      settings: { ...settings, hidden: true },
    }),
  ).toThrow('Invalid request');
  expect(() =>
    api.command(white, {
      gameId: game.id,
      commandId: randomUUID(),
      revision: 0,
      uci: 'e2e4',
      settings: { helpers: { white: true, black: true } },
    }),
  ).toThrow('Invalid request');
});

it('migrates an existing game without losing moves/accounts and preserves an active clock across restart', () => {
  const directory = mkdtempSync(join(tmpdir(), 'chess-clock-'));
  const path = join(directory, 'community.sqlite');
  const white = randomUUID(),
    black = randomUUID(),
    id = randomUUID();
  const legacy = openDatabase(path);
  legacy.exec(
    'CREATE TABLE users (id TEXT PRIMARY KEY,username TEXT,username_key TEXT UNIQUE,password_hash TEXT,created INTEGER); CREATE TABLE games (id TEXT PRIMARY KEY,white_id TEXT,black_id TEXT,moves TEXT,revision INTEGER,status TEXT,result TEXT,reason TEXT,updated INTEGER)',
  );
  legacy
    .prepare('INSERT INTO users VALUES(?,?,?,?,?)')
    .run(white, 'White', 'white', 'fixture', 0);
  legacy
    .prepare('INSERT INTO users VALUES(?,?,?,?,?)')
    .run(black, 'Black', 'black', 'fixture', 0);
  legacy
    .prepare('INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?)')
    .run(id, white, black, '["e2e4"]', 1, 'active', '*', 'Black to move', 0);
  legacy.close();
  let api = new CommunityService(new CommunityStore(path));
  try {
    expect(api.game(white, id)).toMatchObject({
      moves: ['e2e4'],
      revision: 1,
      clock: null,
      settings: { timeControl: null, helpers: { white: true, black: true } },
    });
    api.requestFriend(white, { username: 'Black' });
    api.friendAction(black, {
      id: api.lobby(black).incoming[0]!.id,
      action: 'accept',
    });
    api.invite(white, { friendId: black, color: 'white', settings });
    const timed = api.invitationAction(black, {
      id: api.lobby(black).invitations[0]!.id,
      action: 'accept',
    })!;
    api.onModuleDestroy();
    api = new CommunityService(new CommunityStore(path));
    expect(api.game(black, timed.id).clock).toEqual(timed.clock);
    expect(api.game(white, id).moves).toEqual(['e2e4']);
  } finally {
    api.onModuleDestroy();
    const target = resolve(directory);
    if (
      target.startsWith(resolve(tmpdir()) + '\\chess-clock-') ||
      target.startsWith(resolve(tmpdir()) + '/chess-clock-')
    )
      rmSync(target, { recursive: true, force: true });
  }
});
