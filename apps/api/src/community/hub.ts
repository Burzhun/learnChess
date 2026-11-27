import { Server, type Socket } from 'socket.io';
import type { Server as HttpServer } from 'node:http';
import { HttpException } from '@nestjs/common';
import { gameJoinSchema, type GameAck } from '@chess-coach/contracts';
import { CommunityService } from './service';
import { cookieToken, requireOrigin } from './security';
import { RedisSocketTransport, type RedisSettings } from './redis';
export class CommunityHub {
  readonly io: Server;
  private timer: ReturnType<typeof setInterval>;
  private clockTimer: ReturnType<typeof setInterval>;
  private checkingClocks = false;
  private redis: RedisSocketTransport | null = null;
  private invalidRedis = false;
  private closing: Promise<void> | undefined;
  private readonly authentication = new WeakMap<
    Socket,
    { token: string; csrf: string }
  >();
  constructor(
    server: HttpServer,
    private readonly service: CommunityService,
    options: { redis?: RedisSettings } = {},
  ) {
    this.io = new Server(server, {
      serveClient: false,
      addTrailingSlash: false,
      maxHttpBufferSize: 16384,
      transports: ['websocket'],
      allowRequest: async (req, done) => {
        try {
          this.requireAvailable();
          requireOrigin(req.headers.origin);
          await service.limit(
            `socket:${req.socket.remoteAddress ?? 'unknown'}`,
            60,
          );
          done(null, true);
        } catch {
          done('Connection unavailable', false);
        }
      },
    });
    this.io.use(async (socket, next) => {
      try {
        this.requireAvailable();
        const csrf: unknown = socket.handshake.auth.csrf;
        if (typeof csrf !== 'string' || !/^[a-f0-9]{64}$/.test(csrf))
          throw new Error();
        const id = await service.identity(
          cookieToken(socket.handshake.headers.cookie),
          csrf,
        );
        this.authentication.set(socket, { token: id.token, csrf });
        socket.data.hash = id.hash;
        socket.data.userId = id.user.id;
        next();
      } catch (error) {
        const retryable =
          error instanceof HttpException && error.getStatus() >= 500;
        const failure: Error & { data?: { retryable: boolean } } = new Error(
          retryable
            ? 'Online connection is temporarily unavailable.'
            : 'Log in again or check that friend games are available.',
        );
        failure.data = { retryable };
        next(failure);
      }
    });
    this.io.on('connection', (socket) => {
      void socket.join([
        `user:${socket.data.userId}`,
        `session:${socket.data.hash}`,
      ]);
      const handle = (event: string, resign = false) =>
        socket.on(event, async (input: unknown, ack: unknown) => {
          if (typeof ack !== 'function') return;
          let response: GameAck;
          try {
            this.requireAvailable();
            const id = await this.identity(socket);
            await service.limit(`socket-event:${id}`, 120);
            const game =
              event === 'game:join'
                ? await service.game(id, gameJoinSchema.parse(input).gameId)
                : await service.command(id, input, resign);
            void socket.join(`game:${game.id}`);
            response = { ok: true, game };
          } catch (error) {
            response = this.failure(error);
          }
          ack(response);
        });
      handle('game:join');
      handle('game:move');
      handle('game:resign', true);
    });
    service.setNotifications(
      (ids, game) => {
        if (!this.available) return;
        for (const id of ids) this.io.to(`user:${id}`).emit('lobby:changed');
        if (game) this.io.to(`game:${game.id}`).emit('game:state', game);
      },
      (hash) => {
        this.io.in(`session:${hash}`).disconnectSockets(true);
      },
    );
    this.timer = setInterval(async () => {
      for (const socket of this.io.sockets.sockets.values())
        try {
          await this.identity(socket);
        } catch {
          socket.disconnect(true);
        }
    }, 30000);
    this.timer.unref();
    this.clockTimer = setInterval(async () => {
      if (this.checkingClocks || !this.available) return;
      this.checkingClocks = true;
      try {
        await service.expireGames();
      } catch {
        /* Storage failures remain recoverable through reconnect. */
      } finally {
        this.checkingClocks = false;
      }
    }, 250);
    this.clockTimer.unref();
    if (options.redis) {
      try {
        this.redis = new RedisSocketTransport(this.io, options.redis);
      } catch {
        this.invalidRedis = true;
      }
    }
    service.realtimeAvailable = () => this.available;
  }
  get available(): boolean {
    return (
      !this.closing && !this.invalidRedis && (!this.redis || this.redis.ready)
    );
  }
  async initialize(): Promise<void> {
    await this.redis?.start();
  }
  private requireAvailable(): void {
    if (!this.available)
      throw new HttpException('Friend games are temporarily unavailable', 503);
  }
  private async identity(socket: Socket): Promise<string> {
    const authentication = this.authentication.get(socket);
    if (!authentication) throw new HttpException('Please log in', 401);
    return (
      await this.service.identity(authentication.token, authentication.csrf)
    ).user.id;
  }
  private failure(error: unknown): GameAck {
    const status = error instanceof HttpException ? error.getStatus() : 400;
    const code =
      status === 401
        ? 'UNAUTHENTICATED'
        : status === 403 || status === 404
          ? 'FORBIDDEN'
          : status === 409
            ? 'CONFLICT'
            : status === 429
              ? 'LIMIT'
              : status >= 500
                ? 'UNAVAILABLE'
                : 'INVALID';
    return {
      ok: false,
      code,
      message:
        status >= 500
          ? 'Friend games are unavailable'
          : error instanceof HttpException
            ? error.message
            : 'Invalid request',
    };
  }
  close(): Promise<void> {
    return (this.closing ??= this.shutdown());
  }
  private async shutdown(): Promise<void> {
    clearInterval(this.timer);
    clearInterval(this.clockTimer);
    await new Promise<void>((resolve) => {
      this.io.close(() => resolve());
    });
    this.redis?.close();
  }
}
