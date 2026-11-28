import {
  HttpException,
  Inject,
  Logger,
  Optional,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import {
  Ack,
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { gameJoinSchema, type GameAck } from '@chess-coach/contracts';
import { COMMUNITY_SERVICE } from './controller';
import { CommunityService } from './service';
import { cookieToken, requireOrigin } from './security';
import { RedisSocketTransport, type RedisSettings } from './redis';

export const COMMUNITY_GATEWAY_OPTIONS = Symbol('COMMUNITY_GATEWAY_OPTIONS');
export interface CommunityGatewayOptions {
  redis?: RedisSettings;
}

@WebSocketGateway({
  serveClient: false,
  addTrailingSlash: false,
  maxHttpBufferSize: 16384,
  transports: ['websocket'],
  allowRequest: (req, done) => {
    try {
      requireOrigin(req.headers.origin);
      done(null, true);
    } catch {
      done('Connection unavailable', false);
    }
  },
})
export class CommunityGateway
  implements
    OnGatewayInit<Server>,
    OnGatewayConnection<Socket>,
    OnGatewayDisconnect<Socket>,
    OnApplicationBootstrap,
    OnModuleDestroy
{
  @WebSocketServer() io!: Server;
  private readonly logger = new Logger(CommunityGateway.name);
  private timer?: ReturnType<typeof setInterval>;
  private clockTimer?: ReturnType<typeof setInterval>;
  private checkingClocks = false;
  private redis: RedisSocketTransport | null = null;
  private invalidRedis = false;
  private initialized = false;
  private closing: Promise<void> | undefined;
  private readonly authentication = new WeakMap<Socket, { hash: string }>();

  constructor(
    @Inject(COMMUNITY_SERVICE) private readonly service: CommunityService,
    @Optional()
    @Inject(COMMUNITY_GATEWAY_OPTIONS)
    private readonly options: CommunityGatewayOptions = {},
  ) {}

  afterInit(server: Server): void {
    this.io = server;
    this.io.use(async (socket, next) => {
      try {
        this.requireAvailable();
        await this.service.limit(
          `socket:${socket.handshake.address || 'unknown'}`,
          60,
        );
        let id: { hash: string; user: { id: string } };
        if ('ticket' in socket.handshake.auth) {
          id = await this.service.consumeSocketTicket(
            socket.handshake.auth.ticket,
            socket.handshake.headers.origin ?? '',
          );
        } else {
          const csrf: unknown = socket.handshake.auth.csrf;
          if (typeof csrf !== 'string' || !/^[a-f0-9]{64}$/.test(csrf))
            throw new Error();
          id = await this.service.identity(
            cookieToken(socket.handshake.headers.cookie),
            csrf,
          );
        }
        this.authentication.set(socket, { hash: id.hash });
        // Adapter socket inspection includes handshake metadata. Keep neither
        // consumed tickets nor legacy account cookies/CSRF values there.
        socket.handshake.auth = {};
        delete socket.handshake.headers.cookie;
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
    this.service.setNotifications(
      (ids, game) => {
        if (!this.available) return;
        for (const id of ids) this.io.to(`user:${id}`).emit('lobby:changed');
        if (game) this.io.to(`game:${game.id}`).emit('game:state', game);
      },
      (hash) => {
        this.io.in(`session:${hash}`).disconnectSockets(true);
      },
    );
    this.service.realtimeAvailable = () => this.available;
    this.service.closeConnections = () => this.close();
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
        await this.service.expireGames();
      } catch {
        /* Storage failures remain recoverable through reconnect. */
      } finally {
        this.checkingClocks = false;
      }
    }, 250);
    this.clockTimer.unref();
    if (this.options.redis) {
      try {
        this.redis = new RedisSocketTransport(this.io, this.options.redis);
      } catch {
        this.invalidRedis = true;
      }
    }
    this.logger.log('Friend-game gateway initialized');
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.redis?.start();
    this.initialized = true;
  }

  handleConnection(socket: Socket): void {
    void socket.join([
      `user:${socket.data.userId}`,
      `session:${socket.data.hash}`,
    ]);
  }

  handleDisconnect(socket: Socket): void {
    this.authentication.delete(socket);
  }

  @SubscribeMessage('game:join')
  async joinGame(
    @ConnectedSocket() socket: Socket,
    @MessageBody() input: unknown,
    @Ack() ack: unknown,
  ): Promise<void> {
    await this.respond(socket, input, ack, 'join');
  }

  @SubscribeMessage('game:move')
  async makeMove(
    @ConnectedSocket() socket: Socket,
    @MessageBody() input: unknown,
    @Ack() ack: unknown,
  ): Promise<void> {
    await this.respond(socket, input, ack, 'move');
  }

  @SubscribeMessage('game:resign')
  async resignGame(
    @ConnectedSocket() socket: Socket,
    @MessageBody() input: unknown,
    @Ack() ack: unknown,
  ): Promise<void> {
    await this.respond(socket, input, ack, 'resign');
  }

  get available(): boolean {
    return (
      this.initialized &&
      !this.closing &&
      !this.invalidRedis &&
      (!this.redis || this.redis.ready)
    );
  }

  private async respond(
    socket: Socket,
    input: unknown,
    ack: unknown,
    operation: 'join' | 'move' | 'resign',
  ): Promise<void> {
    if (typeof ack !== 'function') return;
    let response: GameAck;
    try {
      this.requireAvailable();
      const id = await this.identity(socket);
      await this.service.limit(`socket-event:${id}`, 120);
      const game =
        operation === 'join'
          ? await this.service.game(id, gameJoinSchema.parse(input).gameId)
          : await this.service.command(id, input, operation === 'resign');
      await socket.join(`game:${game.id}`);
      response = { ok: true, game };
    } catch (error) {
      response = this.failure(error);
    }
    ack(response);
  }

  private requireAvailable(): void {
    if (!this.available)
      throw new HttpException('Friend games are temporarily unavailable', 503);
  }

  private async identity(socket: Socket): Promise<string> {
    const authentication = this.authentication.get(socket);
    if (!authentication) throw new HttpException('Please log in', 401);
    return (await this.service.identityByHash(authentication.hash)).user.id;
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

  onModuleDestroy(): Promise<void> {
    return this.close();
  }

  close(): Promise<void> {
    return (this.closing ??= this.shutdown());
  }

  private async shutdown(): Promise<void> {
    clearInterval(this.timer);
    clearInterval(this.clockTimer);
    if (this.io)
      await new Promise<void>((resolve) => {
        this.io.close(() => resolve());
      });
    this.redis?.close();
  }
}
