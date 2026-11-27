import { openDatabase } from './database';
import { aiConfig } from './ai/config';
const db = openDatabase(aiConfig().database, {
  readonly: true,
  fileMustExist: true,
});
const usage = db
  .prepare('SELECT * FROM provider_usage ORDER BY day DESC LIMIT 31')
  .all();
const times = db
  .prepare(
    "SELECT latency FROM provider_events WHERE status='ok' ORDER BY latency",
  )
  .all()
  .map((row) => Number(row.latency));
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
db.close();
