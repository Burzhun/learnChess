import { AsyncLocalStorage } from 'node:async_hooks';
import { HttpException } from '@nestjs/common';
import pg, { type PoolClient } from 'pg';

export const databaseTables = [
  'community_meta',
  'users',
  'sessions',
  'socket_tickets',
  'community_limits',
  'friendships',
  'invitations',
  'games',
  'game_commands',
  'explanation_cache',
  'anonymous_quota',
  'ip_limits',
  'provider_usage',
  'inflight_jobs',
  'provider_events',
];

export interface DatabaseOptions {
  schema?: string;
  tablePrefix?: string;
  ssl?: 'require' | 'disable';
}
export function databaseOptions(
  env: NodeJS.ProcessEnv = process.env,
): DatabaseOptions {
  return {
    schema: env.DATABASE_SCHEMA ?? 'public',
    tablePrefix: env.DATABASE_TABLE_PREFIX ?? '',
    ssl: env.DATABASE_SSL === 'disable' ? 'disable' : 'require',
  };
}
export class DatabaseFailure extends HttpException {
  readonly code: string;
  constructor(error: unknown) {
    super('Database unavailable. Please try again later.', 503);
    this.code =
      error && typeof error === 'object' && 'code' in error
        ? String(error.code)
        : 'DATABASE_ERROR';
  }
}
const rowTypes = {
  getTypeParser(oid: number) {
    if (oid === 20)
      return (value: string) => {
        const number = Number(value);
        if (!Number.isSafeInteger(number))
          throw new Error('Database integer exceeds safe range');
        return number;
      };
    return pg.types.getTypeParser(oid);
  },
};
export class DatabaseConnection {
  private closing: Promise<void> | undefined;
  private readonly pool: pg.Pool;
  private readonly current = new AsyncLocalStorage<{
    client: PoolClient;
    committed: Array<() => void>;
  }>();
  readonly schema: string;
  readonly tablePrefix: string;
  constructor(url: string, options: DatabaseOptions = {}) {
    this.schema = options.schema ?? 'public';
    this.tablePrefix = options.tablePrefix ?? '';
    if (this.tablePrefix && !/^[a-z][a-z0-9_]{0,38}_$/.test(this.tablePrefix))
      throw new Error('Invalid database table prefix');
    if (!/^[a-z][a-z0-9_]{0,62}$/.test(this.schema))
      throw new Error('Invalid database schema');
    try {
      const parsed = new URL(url);
      if (!['postgres:', 'postgresql:'].includes(parsed.protocol))
        throw new Error();
      for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert'])
        parsed.searchParams.delete(key);
      this.pool = new pg.Pool({
        connectionString: parsed.toString(),
        ssl: options.ssl === 'disable' ? false : { rejectUnauthorized: true },
        max: 4,
        connectionTimeoutMillis: 8000,
        idleTimeoutMillis: 10000,
        statement_timeout: 10000,
        lock_timeout: 8000,
        idle_in_transaction_session_timeout: 60000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 10000,
        options: `-c search_path=${this.schema},pg_catalog`,
        types: rowTypes,
      });
      this.pool.on('error', () => {
        /* Requests fail closed; never log credentials or server errors. */
      });
      this.pool.on('connect', (client) => {
        // pg-pool handles idle clients; checked-out clients also need a listener.
        client.on('error', () => {
          /* The active query/transaction reports a sanitized failure. */
        });
      });
    } catch (error) {
      throw new DatabaseFailure(error);
    }
  }
  async initialize(): Promise<void> {
    const existing = await this.prepare(
      'SELECT 1 FROM pg_namespace WHERE nspname=$1',
    ).get(this.schema);
    if (!existing) await this.exec(`CREATE SCHEMA ${this.schema}`);
  }
  private async query(sql: string, values: unknown[] = []) {
    try {
      return await (this.current.getStore()?.client ?? this.pool).query<
        Record<string, unknown>
      >(this.sql(sql), values);
    } catch (error) {
      throw error instanceof DatabaseFailure
        ? error
        : new DatabaseFailure(error);
    }
  }
  private sql(sql: string): string {
    if (!this.tablePrefix) return sql;
    const identifiers = new Set(
      databaseTables.concat([
        'sessions_user',
        'games_deadline',
        'socket_tickets_session',
        'socket_tickets_expiry',
      ]),
    );
    return sql.replace(
      /'(?:''|[^'])*'|"(?:""|[^"])*"|\b[a-z_][a-z0-9_]*\b/g,
      (token) => (identifiers.has(token) ? this.tablePrefix + token : token),
    );
  }
  async exec(sql: string): Promise<void> {
    await this.query(sql);
  }
  prepare(sql: string) {
    return {
      all: async (...values: unknown[]) => (await this.query(sql, values)).rows,
      get: async (...values: unknown[]) =>
        (await this.query(sql, values)).rows[0],
      run: async (...values: unknown[]) => ({
        changes: (await this.query(sql, values)).rowCount ?? 0,
      }),
    };
  }
  async transaction<T>(
    namespace: string,
    action: () => Promise<T>,
  ): Promise<T> {
    if (this.current.getStore()) return action();
    let client: PoolClient;
    try {
      client = await this.pool.connect();
    } catch (error) {
      throw new DatabaseFailure(error);
    }
    try {
      await client.query('BEGIN');
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [`${this.schema}:${this.tablePrefix}:${namespace}`],
      );
      const context = { client, committed: [] as Array<() => void> };
      const result = await this.current.run(context, action);
      await client.query('COMMIT');
      for (const notify of context.committed) notify();
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        /* Keep the original failure. */
      }
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        !(error instanceof DatabaseFailure)
      )
        throw new DatabaseFailure(error);
      throw error;
    } finally {
      client.release();
    }
  }
  async close(): Promise<void> {
    await (this.closing ??= this.pool.end());
  }
  afterCommit(action: () => void): void {
    const context = this.current.getStore();
    if (context) context.committed.push(action);
    else action();
  }
}
export async function openDatabase(
  url: string,
  options: DatabaseOptions = {},
): Promise<DatabaseConnection> {
  const db = new DatabaseConnection(url, options);
  try {
    await db.initialize();
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}
