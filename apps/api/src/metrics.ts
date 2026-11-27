import { openDatabase } from './database';
import { aiConfig } from './ai/config';
import { databaseOptions } from './database';
import { loadEnvFile } from 'node:process';
try {
  loadEnvFile('../../.env');
} catch {
  /* Host environment takes precedence. */
}
const db = await openDatabase(aiConfig().database, databaseOptions());
try {
  const usage = await db
    .prepare('SELECT * FROM provider_usage ORDER BY day DESC LIMIT 31')
    .all();
  const times = (
    await db
      .prepare(
        "SELECT latency FROM provider_events WHERE status='ok' ORDER BY latency",
      )
      .all()
  ).map((row) => Number(row.latency));
  console.log(
    JSON.stringify(
      {
        usage,
        p95LatencyMs:
          times[Math.max(0, Math.ceil(times.length * 0.95) - 1)] ?? null,
      },
      null,
      2,
    ),
  );
} finally {
  await db.close();
}
