import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import { z } from 'zod';
import {
  credentialsSchema,
  friendActionSchema,
  friendRequestSchema,
  gameJoinSchema,
  gameMoveSchema,
  gameResignSchema,
  gameSnapshotSchema,
  inviteActionSchema,
  inviteRequestSchema,
  lobbySchema,
  publicUserSchema,
  gameSettingsSchema,
  gameClockSchema,
  rematchRequestSchema,
  type GameSettings,
  type GameSnapshot,
  type PublicUser,
} from '@chess-coach/contracts';
import { DEFAULT_POSITION, gameStatus, replay } from '@chess-coach/chess-core';
import { CommunityStore } from './store';
import {
  csrfFor,
  passwordHash,
  passwordMatches,
  sameSecret,
  sessionHash,
} from './security';
import {
  advanceClock,
  clockDeadline,
  remaining,
  startClock,
  timeoutResult,
} from './clocks';

export interface AccountIdentity {
  user: PublicUser;
  hash: string;
  token: string;
}
export class CommunityService {
  private hashes = 0;
  private notify: (ids: string[], game?: GameSnapshot) => void = () => {};
  private revoke: (hash: string) => void = () => {};
  constructor(readonly store: CommunityStore | null) {}
  setNotifications(
    notify: (ids: string[], game?: GameSnapshot) => void,
    revoke: (hash: string) => void,
  ): void {
    this.notify = notify;
    this.revoke = revoke;
  }
  closeConnections: () => void = () => {};
  onModuleDestroy(): void {
    this.closeConnections();
    this.store?.close();
  }
  private get storage(): CommunityStore {
    if (!this.store)
      throw new HttpException('Accounts and friend games are unavailable', 503);
    return this.store;
  }
  private parse<T>(schema: z.ZodType<T>, input: unknown): T {
    const result = schema.safeParse(input);
    if (!result.success) throw new HttpException('Invalid request', 400);
    return result.data;
  }
  limit(key: string, max: number, windowMs = 60000): void {
    const now = Date.now();
    const bucket = Math.floor(now / windowMs);
    const hashed = createHmac('sha256', this.storage.secret)
      .update(`${key}:${bucket}`)
      .digest('hex');
    const row = this.storage.db
      .prepare(
        'INSERT INTO community_limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count',
      )
      .get(hashed, (bucket + 1) * windowMs);
    if (Number(row?.count) > max)
      throw new HttpException(
        'Too many requests. Please try again later.',
        429,
      );
    if (Math.random() < 0.02)
      this.storage.db
        .prepare('DELETE FROM community_limits WHERE expires<?')
        .run(now);
  }
  user(id: string): PublicUser {
    const row = this.storage.db
      .prepare('SELECT id,username FROM users WHERE id=?')
      .get(id);
    if (!row) throw new HttpException('User not found', 404);
    return publicUserSchema.parse(row);
  }
  identity(token: string | undefined, csrf?: string): AccountIdentity {
    if (!token) throw new HttpException('Please log in', 401);
    const hash = sessionHash(token);
    const row = this.storage.db
      .prepare('SELECT user_id FROM sessions WHERE hash=? AND expires>?')
      .get(hash, Date.now());
    if (!row)
      throw new HttpException('Session expired. Please log in again.', 401);
    if (csrf !== undefined && !sameSecret(csrfFor(token), csrf))
      throw new HttpException('Invalid request token', 403);
    return { user: this.user(String(row.user_id)), hash, token };
  }
  session(token: string | undefined) {
    if (!this.store) throw new HttpException('Accounts unavailable', 503);
    try {
      const identity = this.identity(token);
      return { user: identity.user, csrf: csrfFor(identity.token) };
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 401)
        return { user: null, csrf: null };
      throw error;
    }
  }
  async authenticate(input: unknown, ip: string, register: boolean) {
    const data = this.parse(credentialsSchema, input);
    this.limit(`auth-ip:${ip}`, 40);
    this.limit(`auth-name:${data.username.toLowerCase()}`, 12, 15 * 60000);
    if (this.hashes >= 4)
      throw new HttpException('Login busy. Try again shortly.', 429);
    this.hashes++;
    try {
      const existing = this.storage.db
        .prepare('SELECT id,password_hash FROM users WHERE username_key=?')
        .get(data.username.toLowerCase());
      let user: PublicUser;
      if (register) {
        if (existing) throw new HttpException('Username unavailable', 409);
        const encoded = await passwordHash(data.password);
        const id = randomUUID();
        try {
          this.storage.db
            .prepare('INSERT INTO users VALUES(?,?,?,?,?)')
            .run(
              id,
              data.username,
              data.username.toLowerCase(),
              encoded,
              Date.now(),
            );
        } catch {
          throw new HttpException('Username unavailable', 409);
        }
        user = { id, username: data.username };
      } else {
        if (
          !(await passwordMatches(
            data.password,
            existing ? String(existing.password_hash) : undefined,
          ))
        )
          throw new HttpException('Invalid username or password', 401);
        user = this.user(String(existing!.id));
      }
      const token = randomBytes(32).toString('base64url');
      this.storage.transaction(() => {
        this.storage.db
          .prepare('DELETE FROM sessions WHERE expires<?')
          .run(Date.now());
        const previous = this.storage.db
          .prepare(
            'SELECT hash FROM sessions WHERE user_id=? ORDER BY expires DESC',
          )
          .all(user.id);
        for (const old of previous.slice(4)) {
          this.storage.db
            .prepare('DELETE FROM sessions WHERE hash=?')
            .run(String(old.hash));
          this.revoke(String(old.hash));
        }
        this.storage.db
          .prepare('INSERT INTO sessions VALUES(?,?,?)')
          .run(sessionHash(token), user.id, Date.now() + 7 * 86400000);
      });
      return { token, user, csrf: csrfFor(token) };
    } finally {
      this.hashes--;
    }
  }
  logout(token: string | undefined): void {
    if (!token) return;
    const hash = sessionHash(token);
    this.storage.db.prepare('DELETE FROM sessions WHERE hash=?').run(hash);
    this.revoke(hash);
  }
  lobby(userId: string) {
    const relations = this.storage.db
      .prepare(
        'SELECT * FROM friendships WHERE a=? OR b=? ORDER BY created DESC LIMIT 200',
      )
      .all(userId, userId);
    const friend = (row: Record<string, unknown>) => ({
      id: String(row.id),
      user: this.user(String(row.a === userId ? row.b : row.a)),
    });
    const invitations = this.storage.db
      .prepare(
        'SELECT * FROM invitations WHERE (sender=? OR recipient=?) AND status=? AND expires>? ORDER BY expires DESC LIMIT 100',
      )
      .all(userId, userId, 'pending', Date.now())
      .map((row) => ({
        id: row.id,
        from: this.user(String(row.sender)),
        to: this.user(String(row.recipient)),
        color: row.color,
        status: row.status,
        expiresAt: Number(row.expires),
        settings: gameSettingsSchema.parse(JSON.parse(String(row.settings))),
      }));
    const games = this.storage.db
      .prepare(
        "SELECT id FROM games WHERE white_id=? OR black_id=? ORDER BY CASE WHEN status='active' THEN 0 ELSE 1 END,updated DESC LIMIT 20",
      )
      .all(userId, userId)
      .map((row) => this.game(userId, String(row.id)));
    return lobbySchema.parse({
      friends: relations.filter((row) => row.status === 'accepted').map(friend),
      incoming: relations
        .filter((row) => row.status === 'pending' && row.requester !== userId)
        .map(friend),
      outgoing: relations
        .filter((row) => row.status === 'pending' && row.requester === userId)
        .map(friend),
      invitations,
      games,
    });
  }
  requestFriend(userId: string, input: unknown): void {
    const { username } = this.parse(friendRequestSchema, input);
    this.limit(`social:${userId}`, 30);
    const target = this.storage.db
      .prepare('SELECT id FROM users WHERE username_key=?')
      .get(username.toLowerCase());
    if (!target) throw new HttpException('Player not found', 404);
    const targetId = String(target.id);
    if (targetId === userId)
      throw new HttpException('Choose another player', 400);
    const [a, b] = [userId, targetId].sort();
    this.storage.transaction(() => {
      if (
        Number(
          this.storage.db
            .prepare(
              'SELECT COUNT(*) AS total FROM friendships WHERE a=? OR b=?',
            )
            .get(userId, userId)?.total,
        ) >= 100
      )
        throw new HttpException('Friend limit reached', 429);
      if (
        Number(
          this.storage.db
            .prepare(
              'SELECT COUNT(*) AS total FROM friendships WHERE a=? OR b=?',
            )
            .get(targetId, targetId)?.total,
        ) >= 100
      )
        throw new HttpException('Player cannot receive more requests', 429);
      this.storage.db
        .prepare('INSERT OR IGNORE INTO friendships VALUES(?,?,?,?,?,?)')
        .run(randomUUID(), a!, b!, userId, 'pending', Date.now());
    });
    this.notify([userId, targetId]);
  }
  friendAction(userId: string, input: unknown): void {
    const data = this.parse(friendActionSchema, input);
    this.limit(`social:${userId}`, 30);
    const row = this.storage.db
      .prepare('SELECT * FROM friendships WHERE id=?')
      .get(data.id);
    if (!row || (row.a !== userId && row.b !== userId))
      throw new HttpException('Friend request not found', 404);
    if (data.action === 'accept') {
      if (row.requester === userId || row.status !== 'pending')
        throw new HttpException('Only the recipient can accept', 403);
      this.storage.db
        .prepare('UPDATE friendships SET status=? WHERE id=?')
        .run('accepted', data.id);
    } else {
      if (
        data.action === 'decline' &&
        (row.requester === userId || row.status !== 'pending')
      )
        throw new HttpException('Only the recipient can decline', 403);
      this.storage.db
        .prepare('DELETE FROM friendships WHERE id=?')
        .run(data.id);
    }
    this.notify([String(row.a), String(row.b)]);
  }
  invite(userId: string, input: unknown): void {
    const data = this.parse(inviteRequestSchema, input);
    this.limit(`social:${userId}`, 30);
    const [a, b] = [userId, data.friendId].sort();
    const friend = this.storage.db
      .prepare('SELECT id FROM friendships WHERE a=? AND b=? AND status=?')
      .get(a!, b!, 'accepted');
    if (!friend)
      throw new HttpException('An accepted friendship is required', 403);
    const pending = this.storage.db
      .prepare(
        'SELECT id FROM invitations WHERE sender=? AND recipient=? AND status=? AND expires>?',
      )
      .get(userId, data.friendId, 'pending', Date.now());
    if (!pending)
      this.storage.db
        .prepare(
          'INSERT INTO invitations (id,sender,recipient,color,status,expires,settings) VALUES(?,?,?,?,?,?,?)',
        )
        .run(
          randomUUID(),
          userId,
          data.friendId,
          data.color,
          'pending',
          Date.now() + 15 * 60000,
          JSON.stringify(data.settings),
        );
    this.notify([userId, data.friendId]);
  }
  invitationAction(userId: string, input: unknown): GameSnapshot | undefined {
    const data = this.parse(inviteActionSchema, input);
    this.limit(`social:${userId}`, 30);
    const row = this.storage.db
      .prepare('SELECT * FROM invitations WHERE id=?')
      .get(data.id);
    if (!row || row.recipient !== userId)
      throw new HttpException('Invitation not found', 404);
    if (row.status === 'accepted' && data.action === 'accept')
      return this.game(userId, data.id);
    if (row.status !== 'pending' || Number(row.expires) < Date.now())
      throw new HttpException('Invitation expired or already answered', 409);
    let game: GameSnapshot | undefined;
    this.storage.transaction(() => {
      if (data.action === 'accept') {
        const [a, b] = [String(row.sender), userId].sort();
        if (
          !this.storage.db
            .prepare(
              'SELECT id FROM friendships WHERE a=? AND b=? AND status=?',
            )
            .get(a!, b!, 'accepted')
        )
          throw new HttpException('Friendship is no longer active', 403);
        this.createGame(
          data.id,
          row.color === 'white' ? String(row.sender) : userId,
          row.color === 'white' ? userId : String(row.sender),
          gameSettingsSchema.parse(JSON.parse(String(row.settings))),
        );
        game = this.game(userId, data.id);
      }
      this.storage.db
        .prepare('UPDATE invitations SET status=? WHERE id=?')
        .run(data.action === 'accept' ? 'accepted' : 'declined', data.id);
    });
    this.notify([String(row.sender), userId], game);
    return game;
  }
  game(userId: string, id: string): GameSnapshot {
    this.parse(gameJoinSchema, { gameId: id });
    let row = this.storage.db.prepare('SELECT * FROM games WHERE id=?').get(id);
    if (!row || (row.white_id !== userId && row.black_id !== userId))
      throw new HttpException('Game not found', 404);
    const moves = z
      .array(z.string())
      .max(1000)
      .parse(JSON.parse(String(row.moves)));
    const game = replay(DEFAULT_POSITION, moves).game;
    const now = Date.now();
    let clock =
      row.clock == null
        ? null
        : gameClockSchema.parse(JSON.parse(String(row.clock)));
    let expired = false;
    if (
      row.status === 'active' &&
      clock?.runningSince !== null &&
      clock &&
      remaining(clock, game.turn() === 'w', now) <= 0
    ) {
      const whiteTurn = game.turn() === 'w';
      const outcome = timeoutResult(game, whiteTurn);
      clock = advanceClock(clock, whiteTurn, now, 0, true, false);
      this.storage.db
        .prepare(
          'UPDATE games SET status=?,result=?,reason=?,revision=revision+1,state_version=state_version+1,clock=?,deadline=NULL,updated=? WHERE id=? AND status=?',
        )
        .run(
          'finished',
          outcome,
          outcome === '1/2-1/2'
            ? 'Draw on time — opponent has insufficient mating material'
            : `${whiteTurn ? 'White' : 'Black'} ran out of time`,
          JSON.stringify(clock),
          now,
          id,
          'active',
        );
      row = this.storage.db.prepare('SELECT * FROM games WHERE id=?').get(id)!;
      expired = true;
    }
    const snapshot = gameSnapshotSchema.parse({
      id,
      white: this.user(String(row.white_id)),
      black: this.user(String(row.black_id)),
      initialFen: DEFAULT_POSITION,
      moves,
      fen: game.fen(),
      revision: Number(row.revision),
      status: row.status,
      result: row.result,
      reason: row.reason,
      settings: gameSettingsSchema.parse(JSON.parse(String(row.settings))),
      clock,
      serverNow: now,
      stateVersion: Number(row.state_version),
      rematch: {
        offeredBy: row.rematch_by ?? null,
        gameId: row.rematch_game_id ?? null,
      },
    });
    if (expired) this.notify([snapshot.white.id, snapshot.black.id], snapshot);
    return snapshot;
  }
  expireGames(): void {
    const due = this.storage.db
      .prepare(
        "SELECT id,white_id FROM games WHERE status='active' AND deadline<=? ORDER BY deadline LIMIT 100",
      )
      .all(Date.now());
    for (const row of due) this.game(String(row.white_id), String(row.id));
  }
  private createGame(
    id: string,
    whiteId: string,
    blackId: string,
    settings: GameSettings,
  ): void {
    for (const player of [whiteId, blackId])
      if (
        Number(
          this.storage.db
            .prepare(
              'SELECT COUNT(*) AS total FROM games WHERE (white_id=? OR black_id=?) AND status=?',
            )
            .get(player, player, 'active')?.total,
        ) >= 10
      )
        throw new HttpException('Active game limit reached', 429);
    const now = Date.now();
    const clock = startClock(settings, now);
    this.storage.db
      .prepare(
        'INSERT INTO games (id,white_id,black_id,moves,revision,status,result,reason,updated,settings,clock,deadline) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .run(
        id,
        whiteId,
        blackId,
        '[]',
        0,
        'active',
        '*',
        'White to move',
        now,
        JSON.stringify(settings),
        clock ? JSON.stringify(clock) : null,
        clockDeadline(clock, true),
      );
  }
  rematch(userId: string, input: unknown): GameSnapshot {
    const data = this.parse(rematchRequestSchema, input);
    this.limit(`social:${userId}`, 30);
    const current = this.game(userId, data.gameId);
    if (current.status !== 'finished')
      throw new HttpException(
        'Finish this game before offering a rematch',
        409,
      );
    const result = this.storage.transaction(() => {
      if (current.rematch.gameId) return current;
      if (data.action === 'offer') {
        if (!current.rematch.offeredBy)
          this.storage.db
            .prepare(
              'UPDATE games SET rematch_by=?,state_version=state_version+1 WHERE id=?',
            )
            .run(userId, current.id);
      } else if (data.action === 'decline') {
        this.storage.db
          .prepare(
            'UPDATE games SET rematch_by=NULL,state_version=state_version+1 WHERE id=?',
          )
          .run(current.id);
      } else {
        if (!current.rematch.offeredBy || current.rematch.offeredBy === userId)
          throw new HttpException(
            'Only the opponent can accept a rematch offer',
            403,
          );
        const [a, b] = [current.white.id, current.black.id].sort();
        if (
          !this.storage.db
            .prepare(
              'SELECT id FROM friendships WHERE a=? AND b=? AND status=?',
            )
            .get(a!, b!, 'accepted')
        )
          throw new HttpException('An accepted friendship is required', 403);
        const id = randomUUID();
        this.createGame(id, current.black.id, current.white.id, {
          ...current.settings,
          helpers: {
            white: current.settings.helpers.black,
            black: current.settings.helpers.white,
          },
        });
        this.storage.db
          .prepare(
            'UPDATE games SET rematch_game_id=?,state_version=state_version+1 WHERE id=?',
          )
          .run(id, current.id);
      }
      return this.game(userId, current.id);
    });
    this.notify([result.white.id, result.black.id], result);
    return result;
  }
  command(userId: string, input: unknown, resign = false): GameSnapshot {
    const data = resign
      ? this.parse(gameResignSchema, input)
      : this.parse(gameMoveSchema, input);
    this.limit(`game:${userId}`, 90);
    const payload = resign ? 'resign' : this.parse(gameMoveSchema, input).uci;
    // Settle flag fall before opening the command transaction: an invalid/late
    // command must not roll back a timeout. No client supplies elapsed time.
    const current = this.game(userId, data.gameId);
    const result = this.storage.transaction(() => {
      const previous = this.storage.db
        .prepare(
          'SELECT user_id,payload FROM game_commands WHERE game_id=? AND command_id=?',
        )
        .get(data.gameId, data.commandId);
      const signature = JSON.stringify([data.revision, payload]);
      if (previous) {
        if (previous.user_id !== userId || previous.payload !== signature)
          throw new HttpException('Command ID conflict', 409);
        return current;
      }
      if (current.status !== 'active')
        throw new HttpException('This game has ended', 409);
      if (current.revision !== data.revision)
        throw new HttpException('Position changed. Resync before moving.', 409);
      const game = replay(current.initialFen, current.moves).game;
      let moves = current.moves;
      let status: GameSnapshot['status'] = 'active';
      let outcome: GameSnapshot['result'] = '*';
      let reason = '';
      if (resign) {
        status = 'finished';
        outcome = current.white.id === userId ? '0-1' : '1-0';
        reason = `${current.white.id === userId ? 'White' : 'Black'} resigned`;
      } else {
        if (
          (game.turn() === 'w' ? current.white.id : current.black.id) !== userId
        )
          throw new HttpException('It is not your turn', 403);
        try {
          moves = [...current.moves, payload];
          replay(current.initialFen, moves);
        } catch {
          throw new HttpException('Illegal move', 400);
        }
        const after = replay(current.initialFen, moves).game;
        reason = gameStatus(after);
        if (after.isGameOver() || moves.length >= 1000) {
          status = 'finished';
          outcome = after.isCheckmate()
            ? after.turn() === 'b'
              ? '1-0'
              : '0-1'
            : '1/2-1/2';
          if (!after.isGameOver()) reason = 'Draw by the 1000-ply game limit';
        }
      }
      const clock = advanceClock(
        current.clock,
        game.turn() === 'w',
        current.serverNow,
        current.settings.timeControl?.incrementSeconds ?? 0,
        status === 'finished',
        !resign,
      );
      this.storage.db
        .prepare(
          'UPDATE games SET moves=?,revision=revision+1,state_version=state_version+1,status=?,result=?,reason=?,updated=?,clock=?,deadline=? WHERE id=? AND revision=?',
        )
        .run(
          JSON.stringify(moves),
          status,
          outcome,
          reason,
          Date.now(),
          clock ? JSON.stringify(clock) : null,
          clockDeadline(clock, moves.length % 2 === 0),
          data.gameId,
          data.revision,
        );
      this.storage.db
        .prepare('INSERT INTO game_commands VALUES(?,?,?,?)')
        .run(data.gameId, data.commandId, userId, signature);
      return this.game(userId, data.gameId);
    });
    this.notify([result.white.id, result.black.id], result);
    return result;
  }
}
