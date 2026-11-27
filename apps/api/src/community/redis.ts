import { createHash, randomUUID } from 'node:crypto';
import { Redis, type RedisOptions } from 'ioredis';
import { createAdapter } from '@socket.io/redis-adapter';
import type { Server } from 'socket.io';

export interface RedisSettings {
  url: string;
  prefix: string;
}
export function redisSettings(
  env: NodeJS.ProcessEnv = process.env,
): RedisSettings | undefined {
  if (!env.REDIS_URL) return;
  let database = 'unconfigured';
  try {
    const url = new URL(env.DATABASE_URL ?? '');
    database = `${url.hostname}:${url.port || '5432'}${url.pathname}`;
  } catch {
    /* Account storage reports its own unavailable state. */
  }
  const scope = createHash('sha256')
    .update(
      JSON.stringify([
        database,
        env.DATABASE_SCHEMA ?? 'public',
        env.DATABASE_TABLE_PREFIX ?? '',
      ]),
    )
    .digest('hex')
    .slice(0, 16);
  return {
    url: env.REDIS_URL,
    prefix: env.REDIS_CHANNEL_PREFIX || `chess-coach:${scope}`,
  };
}
export function redisClientOptions(settings: RedisSettings): RedisOptions {
  try {
    const url = new URL(settings.url);
    const secure = url.protocol === 'rediss:';
    if (
      (!secure && url.protocol !== 'redis:') ||
      !url.hostname ||
      url.search ||
      url.hash ||
      !/^[a-zA-Z0-9:_-]{1,100}$/.test(settings.prefix)
    )
      throw new Error();
    if (!secure && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      throw new Error();
    const port = Number(url.port || '6379');
    const db = Number(url.pathname.slice(1) || '0');
    if (
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535 ||
      !Number.isInteger(db) ||
      db < 0 ||
      db > 1024
    )
      throw new Error();
    return {
      host: url.hostname.replace(/^\[|\]$/g, ''),
      port,
      db,
      username: decodeURIComponent(url.username) || undefined,
      password: decodeURIComponent(url.password) || undefined,
      tls: secure
        ? { servername: url.hostname, rejectUnauthorized: true }
        : undefined,
      lazyConnect: true,
      connectTimeout: 5000,
      commandTimeout: 3000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      autoResubscribe: true,
      autoResendUnfulfilledCommands: false,
      enableReadyCheck: false,
      disableClientInfo: true,
      maintNotifications: 'disabled',
      retryStrategy: (attempt) =>
        Math.min(250 * 2 ** Math.min(attempt, 5), 5000),
    };
  } catch {
    throw new Error('Invalid realtime configuration');
  }
}

// Adapter 8.3 does not await publish/subscribe promises. Attach rejection handlers
// without changing their results, so outages cannot create unhandled rejections.
function guarded(client: Redis, failed: () => void): Redis {
  const commands = new Set([
    'publish',
    'subscribe',
    'psubscribe',
    'unsubscribe',
    'punsubscribe',
  ]);
  return new Proxy(client, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== 'function') return value;
      if (commands.has(String(key)))
        return (...args: unknown[]) => {
          const result: unknown = Reflect.apply(value, target, args);
          if (result instanceof Promise) void result.catch(failed);
          return result;
        };
      return value.bind(target);
    },
  });
}

export class RedisSocketTransport {
  private readonly pub: Redis;
  private readonly sub: Redis;
  private healthy = false;
  private installed = false;
  private closing = false;
  private checking = false;
  private generation = 0;
  private timer?: ReturnType<typeof setInterval>;
  private initiallyReady?: () => void;
  private readonly probeChannel: string;
  constructor(
    private readonly io: Server,
    private readonly settings: RedisSettings,
    clients?: { publisher: Redis; subscriber: Redis },
  ) {
    const options = redisClientOptions(settings);
    this.pub = clients?.publisher ?? new Redis(options);
    this.sub = clients?.subscriber ?? this.pub.duplicate();
    this.probeChannel = `${settings.prefix}:probe:${randomUUID()}`;
    for (const client of [this.pub, this.sub]) {
      client.on('error', () => this.unavailable());
      client.on('close', () => this.unavailable());
      client.on('reconnecting', () => this.unavailable());
      client.on('ready', () => {
        void this.check();
      });
    }
  }
  get ready(): boolean {
    return (
      !this.closing &&
      this.healthy &&
      this.pub.status === 'ready' &&
      this.sub.status === 'ready'
    );
  }
  private unavailable(): void {
    this.healthy = false;
    this.generation++;
    if (this.closing) return;
    // A transport close makes clients reconnect and fetch authoritative PG state.
    // A server-side Socket.IO disconnect would disable automatic reconnection.
    for (const socket of this.io.sockets.sockets.values()) socket.conn.close();
  }
  async start(): Promise<void> {
    const ready = new Promise<void>((resolve) => {
      this.initiallyReady = resolve;
    });
    void this.pub.connect().catch(() => this.unavailable());
    void this.sub.connect().catch(() => this.unavailable());
    this.timer = setInterval(() => {
      void this.check();
    }, 5000);
    this.timer.unref();
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        ready,
        new Promise<void>((resolve) => {
          deadline = setTimeout(resolve, 6000);
        }),
      ]);
    } finally {
      if (deadline) clearTimeout(deadline);
      this.initiallyReady = undefined;
    }
  }
  private async check(): Promise<void> {
    if (
      this.closing ||
      this.checking ||
      this.pub.status !== 'ready' ||
      this.sub.status !== 'ready'
    )
      return;
    this.checking = true;
    const generation = this.generation;
    try {
      if (!this.installed) {
        this.io.adapter(
          createAdapter(
            guarded(this.pub, () => this.unavailable()),
            guarded(this.sub, () => this.unavailable()),
            {
              key: this.settings.prefix,
              requestsTimeout: 3000,
              publishOnSpecificResponseChannel: true,
            },
          ),
        );
        this.installed = true;
      }
      // Verify subscription acknowledgements and actual cross-connection delivery.
      await this.sub.psubscribe(`${this.settings.prefix}#/#*`);
      await this.sub.subscribe(
        `${this.settings.prefix}-request#/#`,
        `${this.settings.prefix}-response#/#`,
        this.probeChannel,
      );
      const token = randomUUID();
      let listener: ((channel: string, message: string) => void) | undefined;
      let deadline: ReturnType<typeof setTimeout> | undefined;
      try {
        const delivered = new Promise<void>((resolve, reject) => {
          listener = (channel, message) => {
            if (channel === this.probeChannel && message === token) resolve();
          };
          this.sub.on('message', listener);
          deadline = setTimeout(
            () => reject(new Error('Realtime probe timed out')),
            2000,
          );
        });
        // Observe both promises immediately, including when publish fails first.
        await Promise.all([
          delivered,
          this.pub.publish(this.probeChannel, token),
        ]);
      } finally {
        if (listener) this.sub.off('message', listener);
        if (deadline) clearTimeout(deadline);
      }
      if (!this.closing && generation === this.generation) {
        this.healthy = true;
        this.initiallyReady?.();
      }
    } catch {
      this.unavailable();
    } finally {
      this.checking = false;
    }
  }
  close(): void {
    this.closing = true;
    this.healthy = false;
    this.initiallyReady?.();
    if (this.timer) clearInterval(this.timer);
    this.pub.disconnect();
    this.sub.disconnect();
  }
}
