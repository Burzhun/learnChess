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
  socketTicketSchema,
  type GameSettings,
  type GameSnapshot,
  type PublicUser,
} from '@chess-coach/contracts';
import { DEFAULT_POSITION, gameStatus, replay } from '@chess-coach/chess-core';
import { CommunityStore } from './store';
import { DatabaseFailure } from '../database';
import {
  csrfFor,
  passwordHash,
  passwordMatches,
  sameSecret,
  sessionHash,
  requireOrigin,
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
  private publish(ids: string[], game?: GameSnapshot): void {
    this.storage.db.afterCommit(() => this.notify(ids, game));
  }
  realtimeAvailable: () => boolean = () => true;
  private requireRealtime(): void {
    if (!this.realtimeAvailable())
      throw new HttpException('Friend games are temporarily unavailable', 503);
  }
  closeConnections: () => void | Promise<void> = () => {};
  async onModuleDestroy(): Promise<void> {
    await this.closeConnections();
    await this.store?.close();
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
  async limit(key: string, max: number, windowMs = 60000): Promise<void> {
    const now = Date.now();
    const bucket = Math.floor(now / windowMs);
    const hashed = createHmac('sha256', this.storage.secret)
      .update(`${key}:${bucket}`)
      .digest('hex');
    const row = await this.storage.db
      .prepare(
        'INSERT INTO community_limits VALUES($1,1,$2) ON CONFLICT(key) DO UPDATE SET count=community_limits.count+1 RETURNING count',
      )
      .get(hashed, (bucket + 1) * windowMs);
    if (Number(row?.count) > max)
      throw new HttpException(
        'Too many requests. Please try again later.',
        429,
      );
    if (Math.random() < 0.02)
      await this.storage.db
        .prepare('DELETE FROM community_limits WHERE expires<$1')
        .run(now);
  }
  async user(id: string): Promise<PublicUser> {
    const row = await this.storage.db
      .prepare('SELECT id,username FROM users WHERE id=$1')
      .get(id);
    if (!row) throw new HttpException('User not found', 404);
    return publicUserSchema.parse(row);
  }
  async identity(
    token: string | undefined,
    csrf?: string,
  ): Promise<AccountIdentity> {
    if (!token) throw new HttpException('Please log in', 401);
    const hash = sessionHash(token);
    const identity = await this.identityByHash(hash);
    if (csrf !== undefined && !sameSecret(csrfFor(token), csrf))
      throw new HttpException('Invalid request token', 403);
    return { ...identity, token };
  }
  async identityByHash(hash: string): Promise<Omit<AccountIdentity, 'token'>> {
    const row = await this.storage.db
      .prepare(
        'SELECT s.user_id,u.username FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=$1 AND s.expires>$2',
      )
      .get(hash, Date.now());
    if (!row)
      throw new HttpException('Session expired. Please log in again.', 401);
    return {
      user: publicUserSchema.parse({ id: row.user_id, username: row.username }),
      hash,
    };
  }
  async socketTicket(hash: string, origin: string) {
    this.requireRealtime();
    requireOrigin(origin);
    await this.limit(`socket-ticket:${hash}`, 30);
    return await this.storage.transaction(async () => {
      const now = Date.now();
      const session = await this.storage.db
        .prepare('SELECT expires FROM sessions WHERE hash=$1 AND expires>$2')
        .get(hash, now);
      if (!session)
        throw new HttpException('Session expired. Please log in again.', 401);
      await this.storage.db
        .prepare('DELETE FROM socket_tickets WHERE expires<=$1')
        .run(now);
      const count = await this.storage.db
        .prepare(
          'SELECT count(*) AS count FROM socket_tickets WHERE session_hash=$1',
        )
        .get(hash);
      if (Number(count?.count) >= 8)
        throw new HttpException(
          'Too many pending socket connections. Try again shortly.',
          429,
        );
      const ticket = randomBytes(32).toString('base64url');
      const expiresAt = Math.min(Number(session.expires), now + 60000);
      await this.storage.db
        .prepare('INSERT INTO socket_tickets VALUES($1,$2,$3,$4)')
        .run(sessionHash(ticket), hash, origin, expiresAt);
      return socketTicketSchema.parse({ ticket, expiresAt });
    });
  }
  async consumeSocketTicket(input: unknown, origin: string) {
    requireOrigin(origin);
    const ticket = this.parse(socketTicketSchema.shape.ticket, input);
    const row = await this.storage.db
      .prepare(
        'DELETE FROM socket_tickets WHERE hash=$1 AND origin=$2 AND expires>$3 RETURNING session_hash',
      )
      .get(sessionHash(ticket), origin, Date.now());
    if (!row)
      throw new HttpException(
        'Socket ticket expired or already used. Reconnect.',
        401,
      );
    return await this.identityByHash(String(row.session_hash));
  }
  async session(token: string | undefined) {
    if (!this.store) throw new HttpException('Accounts unavailable', 503);
    try {
      const identity = await this.identity(token);
      return { user: identity.user, csrf: csrfFor(identity.token) };
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 401)
        return { user: null, csrf: null };
      throw error;
    }
  }
  async authenticate(input: unknown, ip: string, register: boolean) {
    const data = this.parse(credentialsSchema, input);
    await this.limit(`auth-ip:${ip}`, 40);
    await this.limit(
      `auth-name:${data.username.toLowerCase()}`,
      12,
      15 * 60000,
    );
    if (this.hashes >= 4)
      throw new HttpException('Login busy. Try again shortly.', 429);
    this.hashes++;
    try {
      const existing = await this.storage.db
        .prepare('SELECT id,password_hash FROM users WHERE username_key=$1')
        .get(data.username.toLowerCase());
      let user: PublicUser;
      if (register) {
        if (existing) throw new HttpException('Username unavailable', 409);
        const encoded = await passwordHash(data.password);
        const id = randomUUID();
        try {
          await this.storage.db
            .prepare('INSERT INTO users VALUES($1,$2,$3,$4,$5)')
            .run(
              id,
              data.username,
              data.username.toLowerCase(),
              encoded,
              Date.now(),
            );
        } catch (error) {
          if (error instanceof DatabaseFailure && error.code === '23505')
            throw new HttpException('Username unavailable', 409);
          throw error;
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
        user = await this.user(String(existing!.id));
      }
      const token = randomBytes(32).toString('base64url');
      await this.storage.transaction(async () => {
        await this.storage.db
          .prepare('DELETE FROM sessions WHERE expires<$1')
          .run(Date.now());
        const previous = await this.storage.db
          .prepare(
            'SELECT hash FROM sessions WHERE user_id=$1 ORDER BY expires DESC',
          )
          .all(user.id);
        for (const old of previous.slice(4)) {
          await this.storage.db
            .prepare('DELETE FROM sessions WHERE hash=$1')
            .run(String(old.hash));
          this.storage.db.afterCommit(() => this.revoke(String(old.hash)));
        }
        await this.storage.db
          .prepare('INSERT INTO sessions VALUES($1,$2,$3)')
          .run(sessionHash(token), user.id, Date.now() + 7 * 86400000);
      });
      return { token, user, csrf: csrfFor(token) };
    } finally {
      this.hashes--;
    }
  }
  async logout(token: string | undefined): Promise<void> {
    if (!token) return;
    const hash = sessionHash(token);
    await this.storage.db
      .prepare('DELETE FROM sessions WHERE hash=$1')
      .run(hash);
    this.revoke(hash);
  }
  async lobby(userId: string) {
    const relations = await this.storage.db
      .prepare(
        'SELECT * FROM friendships WHERE a=$1 OR b=$2 ORDER BY created DESC LIMIT 200',
      )
      .all(userId, userId);
    const friend = async (row: Record<string, unknown>) => ({
      id: String(row.id),
      user: await this.user(String(row.a === userId ? row.b : row.a)),
    });
    const invitations = await Promise.all(
      (
        await this.storage.db
          .prepare(
            'SELECT * FROM invitations WHERE (sender=$1 OR recipient=$2) AND status=$3 AND expires>$4 ORDER BY expires DESC LIMIT 100',
          )
          .all(userId, userId, 'pending', Date.now())
      ).map(async (row) => ({
        id: row.id,
        from: await this.user(String(row.sender)),
        to: await this.user(String(row.recipient)),
        color: row.color,
        status: row.status,
        expiresAt: Number(row.expires),
        settings: gameSettingsSchema.parse(JSON.parse(String(row.settings))),
      })),
    );
    const games = await Promise.all(
      (
        await this.storage.db
          .prepare(
            "SELECT id FROM games WHERE white_id=$1 OR black_id=$2 ORDER BY CASE WHEN status='active' THEN 0 ELSE 1 END,updated DESC LIMIT 20",
          )
          .all(userId, userId)
      ).map(async (row) => await this.game(userId, String(row.id))),
    );
    return lobbySchema.parse({
      friends: await Promise.all(
        relations.filter((row) => row.status === 'accepted').map(friend),
      ),
      incoming: await Promise.all(
        relations
          .filter((row) => row.status === 'pending' && row.requester !== userId)
          .map(friend),
      ),
      outgoing: await Promise.all(
        relations
          .filter((row) => row.status === 'pending' && row.requester === userId)
          .map(friend),
      ),
      invitations,
      games,
    });
  }
  async requestFriend(userId: string, input: unknown): Promise<void> {
    this.requireRealtime();
    const { username } = this.parse(friendRequestSchema, input);
    await this.limit(`social:${userId}`, 30);
    const target = await this.storage.db
      .prepare('SELECT id FROM users WHERE username_key=$1')
      .get(username.toLowerCase());
    if (!target) throw new HttpException('Player not found', 404);
    const targetId = String(target.id);
    if (targetId === userId)
      throw new HttpException('Choose another player', 400);
    const [a, b] = [userId, targetId].sort();
    await this.storage.transaction(async () => {
      if (
        Number(
          (
            await this.storage.db
              .prepare(
                'SELECT COUNT(*) AS total FROM friendships WHERE a=$1 OR b=$2',
              )
              .get(userId, userId)
          )?.total,
        ) >= 100
      )
        throw new HttpException('Friend limit reached', 429);
      if (
        Number(
          (
            await this.storage.db
              .prepare(
                'SELECT COUNT(*) AS total FROM friendships WHERE a=$1 OR b=$2',
              )
              .get(targetId, targetId)
          )?.total,
        ) >= 100
      )
        throw new HttpException('Player cannot receive more requests', 429);
      await this.storage.db
        .prepare(
          'INSERT INTO friendships VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',
        )
        .run(randomUUID(), a!, b!, userId, 'pending', Date.now());
    });
    this.publish([userId, targetId]);
  }
  async friendAction(userId: string, input: unknown): Promise<void> {
    this.requireRealtime();
    const data = this.parse(friendActionSchema, input);
    await this.limit(`social:${userId}`, 30);
    return this.storage.transaction(async () => {
      const row = await this.storage.db
        .prepare('SELECT * FROM friendships WHERE id=$1')
        .get(data.id);
      if (!row || (row.a !== userId && row.b !== userId))
        throw new HttpException('Friend request not found', 404);
      if (data.action === 'accept') {
        if (row.requester === userId || row.status !== 'pending')
          throw new HttpException('Only the recipient can accept', 403);
        await this.storage.db
          .prepare('UPDATE friendships SET status=$1 WHERE id=$2')
          .run('accepted', data.id);
      } else {
        if (
          data.action === 'decline' &&
          (row.requester === userId || row.status !== 'pending')
        )
          throw new HttpException('Only the recipient can decline', 403);
        await this.storage.db
          .prepare('DELETE FROM friendships WHERE id=$1')
          .run(data.id);
      }
      this.publish([String(row.a), String(row.b)]);
    });
  }
  async invite(userId: string, input: unknown): Promise<void> {
    this.requireRealtime();
    const data = this.parse(inviteRequestSchema, input);
    await this.limit(`social:${userId}`, 30);
    return this.storage.transaction(async () => {
      const [a, b] = [userId, data.friendId].sort();
      const friend = await this.storage.db
        .prepare('SELECT id FROM friendships WHERE a=$1 AND b=$2 AND status=$3')
        .get(a!, b!, 'accepted');
      if (!friend)
        throw new HttpException('An accepted friendship is required', 403);
      const pending = await this.storage.db
        .prepare(
          'SELECT id FROM invitations WHERE sender=$1 AND recipient=$2 AND status=$3 AND expires>$4',
        )
        .get(userId, data.friendId, 'pending', Date.now());
      if (!pending)
        await this.storage.db
          .prepare(
            'INSERT INTO invitations (id,sender,recipient,color,status,expires,settings) VALUES($1,$2,$3,$4,$5,$6,$7)',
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
      this.publish([userId, data.friendId]);
    });
  }
  async invitationAction(
    userId: string,
    input: unknown,
  ): Promise<GameSnapshot | undefined> {
    this.requireRealtime();
    const data = this.parse(inviteActionSchema, input);
    await this.limit(`social:${userId}`, 30);
    return this.storage.transaction(async () => {
      const row = await this.storage.db
        .prepare('SELECT * FROM invitations WHERE id=$1')
        .get(data.id);
      if (!row || row.recipient !== userId)
        throw new HttpException('Invitation not found', 404);
      if (row.status === 'accepted' && data.action === 'accept')
        return await this.game(userId, data.id);
      if (row.status !== 'pending' || Number(row.expires) < Date.now())
        throw new HttpException('Invitation expired or already answered', 409);
      let game: GameSnapshot | undefined;
      await this.storage.transaction(async () => {
        if (data.action === 'accept') {
          const [a, b] = [String(row.sender), userId].sort();
          if (
            !(await this.storage.db
              .prepare(
                'SELECT id FROM friendships WHERE a=$1 AND b=$2 AND status=$3',
              )
              .get(a!, b!, 'accepted'))
          )
            throw new HttpException('Friendship is no longer active', 403);
          await this.createGame(
            data.id,
            row.color === 'white' ? String(row.sender) : userId,
            row.color === 'white' ? userId : String(row.sender),
            gameSettingsSchema.parse(JSON.parse(String(row.settings))),
          );
          game = await this.game(userId, data.id);
        }
        await this.storage.db
          .prepare('UPDATE invitations SET status=$1 WHERE id=$2')
          .run(data.action === 'accept' ? 'accepted' : 'declined', data.id);
      });
      this.publish([String(row.sender), userId], game);
      return game;
    });
  }
  async game(userId: string, id: string): Promise<GameSnapshot> {
    this.parse(gameJoinSchema, { gameId: id });
    return this.storage.transaction(async () => {
      const gameQuery =
        'SELECT g.*,w.username AS white_username,b.username AS black_username FROM games g JOIN users w ON w.id=g.white_id JOIN users b ON b.id=g.black_id WHERE g.id=$1';
      let row = await this.storage.db.prepare(gameQuery).get(id);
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
        await this.storage.db
          .prepare(
            'UPDATE games SET status=$1,result=$2,reason=$3,revision=revision+1,state_version=state_version+1,clock=$4,deadline=NULL,updated=$5 WHERE id=$6 AND status=$7',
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
        row = (await this.storage.db.prepare(gameQuery).get(id))!;
        expired = true;
      }
      const snapshot = gameSnapshotSchema.parse({
        id,
        white: { id: row.white_id, username: row.white_username },
        black: { id: row.black_id, username: row.black_username },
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
      if (expired)
        this.publish([snapshot.white.id, snapshot.black.id], snapshot);
      return snapshot;
    });
  }
  async expireGames(): Promise<void> {
    const due = await this.storage.db
      .prepare(
        "SELECT id,white_id FROM games WHERE status='active' AND deadline<=$1 ORDER BY deadline LIMIT 100",
      )
      .all(Date.now());
    for (const row of due)
      await this.game(String(row.white_id), String(row.id));
  }
  private async createGame(
    id: string,
    whiteId: string,
    blackId: string,
    settings: GameSettings,
  ): Promise<void> {
    for (const player of [whiteId, blackId])
      if (
        Number(
          (
            await this.storage.db
              .prepare(
                'SELECT COUNT(*) AS total FROM games WHERE (white_id=$1 OR black_id=$2) AND status=$3',
              )
              .get(player, player, 'active')
          )?.total,
        ) >= 10
      )
        throw new HttpException('Active game limit reached', 429);
    const now = Date.now();
    const clock = startClock(settings, now);
    await this.storage.db
      .prepare(
        'INSERT INTO games (id,white_id,black_id,moves,revision,status,result,reason,updated,settings,clock,deadline) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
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
  async rematch(userId: string, input: unknown): Promise<GameSnapshot> {
    this.requireRealtime();
    const data = this.parse(rematchRequestSchema, input);
    await this.limit(`social:${userId}`, 30);
    const current = await this.game(userId, data.gameId);
    if (current.status !== 'finished')
      throw new HttpException(
        'Finish this game before offering a rematch',
        409,
      );
    const result = await this.storage.transaction(async () => {
      const current = await this.game(userId, data.gameId);
      if (current.rematch.gameId) return current;
      if (data.action === 'offer') {
        if (!current.rematch.offeredBy)
          await this.storage.db
            .prepare(
              'UPDATE games SET rematch_by=$1,state_version=state_version+1 WHERE id=$2',
            )
            .run(userId, current.id);
      } else if (data.action === 'decline') {
        await this.storage.db
          .prepare(
            'UPDATE games SET rematch_by=NULL,state_version=state_version+1 WHERE id=$1',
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
          !(await this.storage.db
            .prepare(
              'SELECT id FROM friendships WHERE a=$1 AND b=$2 AND status=$3',
            )
            .get(a!, b!, 'accepted'))
        )
          throw new HttpException('An accepted friendship is required', 403);
        const id = randomUUID();
        await this.createGame(id, current.black.id, current.white.id, {
          ...current.settings,
          helpers: {
            white: current.settings.helpers.black,
            black: current.settings.helpers.white,
          },
        });
        await this.storage.db
          .prepare(
            'UPDATE games SET rematch_game_id=$1,state_version=state_version+1 WHERE id=$2',
          )
          .run(id, current.id);
      }
      return await this.game(userId, current.id);
    });
    this.publish([result.white.id, result.black.id], result);
    return result;
  }
  async command(
    userId: string,
    input: unknown,
    resign = false,
  ): Promise<GameSnapshot> {
    this.requireRealtime();
    const data = resign
      ? this.parse(gameResignSchema, input)
      : this.parse(gameMoveSchema, input);
    await this.limit(`game:${userId}`, 90);
    const payload = resign ? 'resign' : this.parse(gameMoveSchema, input).uci;
    // Settle flag fall under the shared lock. Return rejection values for ended
    // games so a late command commits its timeout before returning an error.
    const result = await this.storage.transaction(async () => {
      const current = await this.game(userId, data.gameId);
      const previous = await this.storage.db
        .prepare(
          'SELECT user_id,payload FROM game_commands WHERE game_id=$1 AND command_id=$2',
        )
        .get(data.gameId, data.commandId);
      const signature = JSON.stringify([data.revision, payload]);
      if (previous) {
        if (previous.user_id !== userId || previous.payload !== signature)
          return new HttpException('Command ID conflict', 409);
        return current;
      }
      if (current.status !== 'active')
        return new HttpException('This game has ended', 409);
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
      await this.storage.db
        .prepare(
          'UPDATE games SET moves=$1,revision=revision+1,state_version=state_version+1,status=$2,result=$3,reason=$4,updated=$5,clock=$6,deadline=$7 WHERE id=$8 AND revision=$9',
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
      await this.storage.db
        .prepare('INSERT INTO game_commands VALUES($1,$2,$3,$4)')
        .run(data.gameId, data.commandId, userId, signature);
      return await this.game(userId, data.gameId);
    });
    if (result instanceof HttpException) throw result;
    this.publish([result.white.id, result.black.id], result);
    return result;
  }
}
