import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { loadEnvFile } from 'node:process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
try {
  loadEnvFile('.env');
} catch {
  /* CI supplies environment variables. */
}
const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
if (!databaseUrl)
  throw new Error(
    'E2E requires DATABASE_URL or TEST_DATABASE_URL; tests use isolated prefixed tables.',
  );
const prefix = `chess_e2e_${randomUUID().replaceAll('-', '').slice(0, 16)}_`;
const schema = process.env.DATABASE_SCHEMA ?? 'public';
if (!/^[a-z][a-z0-9_]{0,62}$/.test(schema))
  throw new Error('Invalid database schema');
const require = createRequire(import.meta.url);
const replicas = process.argv.includes('--replicas=2') ? 2 : 1;
if (replicas === 2 && !process.env.REDIS_URL)
  throw new Error('Cluster checks require REDIS_URL');
const children = Array.from({ length: replicas }, (_, index) =>
  spawn(
    process.execPath,
    process.argv.includes('--production')
      ? ['dist/main.js']
      : [require.resolve('tsx/cli'), 'src/main.ts'],
    {
      cwd: fileURLToPath(new URL('../apps/api/', import.meta.url)),
      stdio: 'inherit',
      windowsHide: true,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(3001 + index),
        API_HOST: '127.0.0.1',
        AI_ENABLED: 'false',
        DATABASE_URL: databaseUrl,
        DATABASE_SCHEMA: schema,
        DATABASE_TABLE_PREFIX: prefix,
        REDIS_CHANNEL_PREFIX: `chess-e2e:${prefix}`,
        WEB_ORIGINS:
          'http://127.0.0.1:3000,http://127.0.0.1:3100,http://127.0.0.1:3200',
      },
    },
  ),
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    for (const child of children) child.kill('SIGTERM');
  });
let remaining = children.length;
for (const child of children) {
  child.on('error', () => {
    console.error('Test API could not start.');
    process.exitCode = 1;
  });
  child.on('exit', async (code) => {
    process.exitCode = code ?? 1;
    for (const peer of children)
      if (peer !== child && peer.exitCode === null) peer.kill('SIGTERM');
    remaining--;
    if (remaining) return;
    const tables = [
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
    if (!/^chess_e2e_[a-f0-9]{16}_$/.test(prefix))
      throw new Error('Invalid E2E table prefix');
    const url = new URL(databaseUrl);
    for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert'])
      url.searchParams.delete(key);
    const db = new pg.Client({
      connectionString: url.toString(),
      ssl:
        process.env.DATABASE_SSL === 'disable'
          ? false
          : { rejectUnauthorized: true },
      connectionTimeoutMillis: 8000,
    });
    try {
      await db.connect();
      await db.query(
        `DROP TABLE IF EXISTS ${tables.map((table) => `"${schema}"."${prefix}${table}"`).join(',')}`,
      );
    } catch {
      console.error(
        "E2E table cleanup failed; only this run's prefixed tables may remain.",
      );
      process.exitCode = 1;
    } finally {
      await db.end();
    }
  });
}
