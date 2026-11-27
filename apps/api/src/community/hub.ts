import { Server, type Socket } from 'socket.io';
import type { Server as HttpServer } from 'node:http';
import { HttpException } from '@nestjs/common';
import { gameJoinSchema, type GameAck } from '@chess-coach/contracts';
import { CommunityService } from './service';
import { cookieToken, requireOrigin } from './security';

export class CommunityHub {
  readonly io: Server;
  private timer: ReturnType<typeof setInterval>;
  private clockTimer: ReturnType<typeof setInterval>;
  constructor(
    server: HttpServer,
    private readonly service: CommunityService,
  ) {
    this.io = new Server(server, {
      serveClient: false,
      addTrailingSlash: false,
      maxHttpBufferSize: 16384,
      transports: ['websocket'],
      allowRequest: (req, done) => {
        try {
          requireOrigin(req.headers.origin);
          service.limit(`socket:${req.socket.remoteAddress ?? 'unknown'}`, 60);
          done(null, true);
        } catch {
          done('Connection unavailable', false);
        }
      },
    });
    this.io.use((socket, next) => {
      try {
        const csrf: unknown = socket.handshake.auth.csrf;
        if (typeof csrf !== 'string' || !/^[a-f0-9]{64}$/.test(csrf))
          throw new Error();
        const id = service.identity(
          cookieToken(socket.handshake.headers.cookie),
          csrf,
        );
        socket.data.token = id.token;
        socket.data.hash = id.hash;
        socket.data.userId = id.user.id;
        socket.data.csrf = csrf;
        next();
      } catch {
        next(
          new Error('Log in again or check that friend games are available.'),
        );
      }
    });
    this.io.on('connection', (socket) => {
      void socket.join(`user:${socket.data.userId}`);
      const handle = (event: string, resign = false) =>
        socket.on(event, (input: unknown, ack: unknown) => {
          if (typeof ack !== 'function') return;
          let response: GameAck;
          try {
            const id = this.identity(socket);
            service.limit(`socket-event:${id}`, 120);
            const game =
              event === 'game:join'
                ? service.game(id, gameJoinSchema.parse(input).gameId)
                : service.command(id, input, resign);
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
        for (const id of ids) this.io.to(`user:${id}`).emit('lobby:changed');
        if (game) this.io.to(`game:${game.id}`).emit('game:state', game);
      },
      (hash) => {
        for (const socket of this.io.sockets.sockets.values())
          if (socket.data.hash === hash) socket.disconnect(true);
      },
    );
    this.timer = setInterval(() => {
      for (const socket of this.io.sockets.sockets.values())
        try {
          this.identity(socket);
        } catch {
          socket.disconnect(true);
        }
    }, 30000);
    this.timer.unref();
    this.clockTimer = setInterval(() => {
      try {
        service.expireGames();
      } catch {
        /* Storage failures remain recoverable through reconnect. */
      }
    }, 250);
    this.clockTimer.unref();
  }
  private identity(socket: Socket): string {
    return this.service.identity(socket.data.token, socket.data.csrf).user.id;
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
  close(): void {
    clearInterval(this.timer);
    clearInterval(this.clockTimer);
    this.io.close();
  }
}
