import { testDatabase, databaseTests } from '../test-database';
import { afterEach, expect, it as test, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { Chess } from '@chess-coach/chess-core';
import { gameSettingsSchema, type GameSettings } from '@chess-coach/contracts';
import { CommunityService } from './service';
import { timeoutResult } from './clocks';
const it = test.skipIf(!databaseTests);
const services: CommunityService[] = [];
let now = 1800000000000;
const settings: GameSettings = {
  timeControl: { initialSeconds: 60, incrementSeconds: 2 },
  helpers: { white: false, black: true },
};
async function fixture() {
  now = 1800000000000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  const database = testDatabase();
  const api = new CommunityService(await database.community());
  services.push(api);
  const users = await Promise.all(
    ['White', 'Black', 'Other'].map(async (username) => {
      const id = randomUUID();
      await api
        .store!.db.prepare('INSERT INTO users VALUES($1,$2,$3,$4,$5)')
        .run(id, username, username.toLowerCase(), 'unused-fixture', now);
      return id;
    }),
  );
  const [white, black, other] = users as [string, string, string];
  await api.requestFriend(white, { username: 'Black' });
  await api.friendAction(black, {
    id: (await api.lobby(black)).incoming[0]!.id,
    action: 'accept',
  });
  await api.invite(white, { friendId: black, color: 'white', settings });
  const invitation = (await api.lobby(black)).invitations[0]!;
  const game = (await api.invitationAction(black, {
    id: invitation.id,
    action: 'accept',
  }))!;
  return { api, white, black, other, game, invitation, database };
}
afterEach(async () => {
  for (const api of services.splice(0)) await api.onModuleDestroy();
  vi.restoreAllMocks();
});
it('serializes moves and rematch acceptance from independent PostgreSQL connections', async () => {
  const { api, white, black, game, database } = await fixture();
  const other = new CommunityService(await database.community());
  services.push(other);
  const first = {
    gameId: game.id,
    commandId: randomUUID(),
    revision: 0,
    uci: 'e2e4',
  };
  const competing = { ...first, commandId: randomUUID(), uci: 'd2d4' };
  const results = await Promise.allSettled([
    api.command(white, first),
    other.command(white, competing),
  ]);
  expect(
    results.filter((result) => result.status === 'fulfilled'),
  ).toHaveLength(1);
  const rejected = results.find((result) => result.status === 'rejected');
  expect(rejected).toMatchObject({
    status: 'rejected',
    reason: { status: 409 },
  });
  const current = await api.game(white, game.id);
  expect(current.revision).toBe(1);
  expect(current.moves).toHaveLength(1);
  const accepted = current.moves[0] === 'e2e4' ? first : competing;
  expect((await other.command(white, accepted)).revision).toBe(1);
  await api.command(
    black,
    { gameId: game.id, commandId: randomUUID(), revision: 1 },
    true,
  );
  await api.rematch(white, { gameId: game.id, action: 'offer' });
  const rematches = await Promise.all([
    api.rematch(black, { gameId: game.id, action: 'accept' }),
    other.rematch(black, { gameId: game.id, action: 'accept' }),
  ]);
  expect(rematches[0]!.rematch.gameId).toBe(rematches[1]!.rematch.gameId);
  expect(
    await api.store!.db.prepare('SELECT COUNT(*) AS total FROM games').get(),
  ).toMatchObject({ total: 2 });
});
it('charges server elapsed time, awards increments once, and preserves clocks on invalid/stale/duplicate moves', async () => {
  const { api, white, black, game, invitation } = await fixture();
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
  await expect(api.command(white, { ...first, uci: 'e2e5' })).rejects.toThrow(
    'Illegal move',
  );
  expect((await api.game(white, game.id)).clock).toEqual(game.clock);
  const moved = await api.command(white, first);
  expect(moved.clock).toEqual({
    whiteMs: 57000,
    blackMs: 60000,
    runningSince: now,
  });
  now += 1000;
  expect((await api.command(white, first)).clock).toEqual(moved.clock);
  await expect(
    api.command(black, { ...first, commandId: randomUUID(), uci: 'e7e5' }),
  ).rejects.toThrow('Position changed');
  await expect(
    api.command(black, {
      ...first,
      commandId: randomUUID(),
      revision: 1,
      uci: 'e7e5',
      elapsed: 0,
    }),
  ).rejects.toThrow('Invalid request');
  now += 2000;
  const reply = await api.command(black, {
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
  await expect(
    api.command(white, {
      ...first,
      commandId: randomUUID(),
      revision: 2,
      uci: 'g1f3',
    }),
  ).rejects.toThrow('has ended');
  expect(await api.game(black, game.id)).toMatchObject({
    status: 'finished',
    result: '0-1',
    revision: 3,
    moves: ['e2e4', 'e7e5'],
    clock: { whiteMs: 0, blackMs: 59000, runningSince: null },
  });
});
it('settles idle/offline games once without a client move and handles timeout material', async () => {
  const { api, white, game } = await fixture();
  const updates: unknown[] = [];
  api.setNotifications(
    (_ids, update) => {
      if (update) updates.push(update);
    },
    () => {},
  );
  now += 60000;
  await api.expireGames();
  await api.expireGames();
  expect(updates).toHaveLength(1);
  expect(await api.game(white, game.id)).toMatchObject({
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
it('stops both clocks on resignation and checkmate', async () => {
  const { api, white, black, game } = await fixture();
  now += 1234;
  const resigned = await api.command(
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
  await api.expireGames();
  expect((await api.game(white, game.id)).clock).toEqual(resigned.clock);
  const source = await api.rematch(white, { gameId: game.id, action: 'offer' });
  const next = await api.rematch(black, {
    gameId: source.id,
    action: 'accept',
  });
  let mate = await api.game(white, next.rematch.gameId!);
  for (const uci of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) {
    now += 200;
    mate = await api.command(mate.moves.length % 2 === 0 ? black : white, {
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
it('requires mutual rematch consent, preserves player-specific helpers with swapped colors, and creates only one game', async () => {
  const { api, white, black, other, game } = await fixture();
  await expect(
    api.rematch(white, { gameId: game.id, action: 'offer' }),
  ).rejects.toThrow('Finish this game');
  await api.command(
    black,
    { gameId: game.id, commandId: randomUUID(), revision: 0 },
    true,
  );
  await expect(
    api.rematch(other, { gameId: game.id, action: 'offer' }),
  ).rejects.toThrow('Game not found');
  const offered = await api.rematch(white, {
    gameId: game.id,
    action: 'offer',
  });
  expect(offered.rematch.offeredBy).toBe(white);
  await expect(
    api.rematch(white, { gameId: game.id, action: 'accept' }),
  ).rejects.toThrow('Only the opponent');
  expect(
    (await api.rematch(black, { gameId: game.id, action: 'decline' })).rematch
      .offeredBy,
  ).toBeNull();
  const again = await api.rematch(white, { gameId: game.id, action: 'offer' });
  expect(again.stateVersion).toBeGreaterThan(offered.stateVersion);
  const accepted = await api.rematch(black, {
    gameId: game.id,
    action: 'accept',
  });
  expect(
    (await api.rematch(black, { gameId: game.id, action: 'accept' })).rematch
      .gameId,
  ).toBe(accepted.rematch.gameId);
  const next = await api.game(white, accepted.rematch.gameId!);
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
    (await api.store!.db.prepare('SELECT COUNT(*) AS total FROM games').get())
      ?.total,
  ).toBe(2);
});
it('validates bounded settings and rejects client attempts to replace the agreed rules', async () => {
  const { api, white, black, game } = await fixture();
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
  await expect(
    api.invite(black, {
      friendId: white,
      color: 'white',
      settings: { ...settings, hidden: true },
    }),
  ).rejects.toThrow('Invalid request');
  await expect(
    api.command(white, {
      gameId: game.id,
      commandId: randomUUID(),
      revision: 0,
      uci: 'e2e4',
      settings: { helpers: { white: true, black: true } },
    }),
  ).rejects.toThrow('Invalid request');
});
it('migrates an existing game without losing moves/accounts and preserves an active clock across restart', async () => {
  const database = testDatabase();
  const white = randomUUID(),
    black = randomUUID(),
    id = randomUUID();
  const legacy = await database.raw();
  await legacy.exec(
    'CREATE TABLE users (id TEXT PRIMARY KEY,username TEXT,username_key TEXT UNIQUE,password_hash TEXT,created BIGINT); CREATE TABLE games (id TEXT PRIMARY KEY,white_id TEXT,black_id TEXT,moves TEXT,revision BIGINT,status TEXT,result TEXT,reason TEXT,updated BIGINT)',
  );
  await legacy
    .prepare('INSERT INTO users VALUES($1,$2,$3,$4,$5)')
    .run(white, 'White', 'white', 'fixture', 0);
  await legacy
    .prepare('INSERT INTO users VALUES($1,$2,$3,$4,$5)')
    .run(black, 'Black', 'black', 'fixture', 0);
  await legacy
    .prepare('INSERT INTO games VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)')
    .run(id, white, black, '["e2e4"]', 1, 'active', '*', 'Black to move', 0);
  await legacy.close();
  let api = new CommunityService(await database.community());
  try {
    expect(await api.game(white, id)).toMatchObject({
      moves: ['e2e4'],
      revision: 1,
      clock: null,
      settings: { timeControl: null, helpers: { white: true, black: true } },
    });
    await api.requestFriend(white, { username: 'Black' });
    await api.friendAction(black, {
      id: (await api.lobby(black)).incoming[0]!.id,
      action: 'accept',
    });
    await api.invite(white, { friendId: black, color: 'white', settings });
    const timed = (await api.invitationAction(black, {
      id: (await api.lobby(black)).invitations[0]!.id,
      action: 'accept',
    }))!;
    await api.onModuleDestroy();
    api = new CommunityService(await database.community());
    expect((await api.game(black, timed.id)).clock).toEqual(timed.clock);
    expect((await api.game(white, id)).moves).toEqual(['e2e4']);
  } finally {
    await api.onModuleDestroy();
  }
});
