import {
  openDatabase,
  type DatabaseConnection,
  type DatabaseOptions,
} from '../database';
import { HttpException } from '@nestjs/common';
import {
  aiExplanationSchema,
  type AiExplanation,
} from '@chess-coach/contracts';
import { type AiConfig } from './config';

export class AiStore {
  private constructor(readonly db: DatabaseConnection) {}
  static async open(
    url: string,
    options: DatabaseOptions = {},
  ): Promise<AiStore> {
    const db = await openDatabase(url, options);
    try {
      await db.transaction('ai', async () => {
        await db.exec(`
          CREATE TABLE IF NOT EXISTS explanation_cache (key TEXT PRIMARY KEY, json TEXT NOT NULL, created BIGINT NOT NULL);
          CREATE TABLE IF NOT EXISTS anonymous_quota (session TEXT, day TEXT, count BIGINT NOT NULL, PRIMARY KEY(session,day));
          CREATE TABLE IF NOT EXISTS ip_limits (ip TEXT, minute TEXT, count BIGINT NOT NULL, PRIMARY KEY(ip,minute));
          CREATE TABLE IF NOT EXISTS provider_usage (day TEXT PRIMARY KEY, calls BIGINT NOT NULL, reserved BIGINT NOT NULL, input BIGINT NOT NULL DEFAULT 0, output BIGINT NOT NULL DEFAULT 0, reasoning BIGINT NOT NULL DEFAULT 0, actual BIGINT NOT NULL DEFAULT 0, errors BIGINT NOT NULL DEFAULT 0, cache_hits BIGINT NOT NULL DEFAULT 0, rejections BIGINT NOT NULL DEFAULT 0, latency BIGINT NOT NULL DEFAULT 0);
          CREATE TABLE IF NOT EXISTS inflight_jobs (key TEXT PRIMARY KEY, session TEXT UNIQUE NOT NULL, started BIGINT NOT NULL);
          CREATE TABLE IF NOT EXISTS provider_events (id BIGSERIAL PRIMARY KEY, key TEXT, day TEXT, model TEXT, started BIGINT, latency BIGINT, status TEXT);
        `);
        await db
          .prepare('DELETE FROM inflight_jobs WHERE started < $1')
          .run(Date.now() - 60000);
        await db
          .prepare('DELETE FROM ip_limits WHERE minute < $1')
          .run(new Date(Date.now() - 86400000).toISOString().slice(0, 16));
        await db
          .prepare('DELETE FROM anonymous_quota WHERE day < $1')
          .run(new Date(Date.now() - 31 * 86400000).toISOString().slice(0, 10));
        await db
          .prepare('DELETE FROM explanation_cache WHERE created < $1')
          .run(Date.now() - 30 * 86400000);
      });
      return new AiStore(db);
    } catch (error) {
      await db.close();
      throw error;
    }
  }
  async cache(key: string): Promise<AiExplanation | undefined> {
    const row = await this.db
      .prepare('SELECT json FROM explanation_cache WHERE key=$1 AND created>$2')
      .get(key, Date.now() - 30 * 86400000);
    if (!row) return;
    try {
      return aiExplanationSchema.parse(JSON.parse(String(row.json)));
    } catch {
      await this.db
        .prepare('DELETE FROM explanation_cache WHERE key=$1')
        .run(key);
      return;
    }
  }
  async throttle(ip: string, now = new Date(), max = 30): Promise<void> {
    const row = await this.db
      .prepare(
        'INSERT INTO ip_limits VALUES($1,$2,1) ON CONFLICT(ip,minute) DO UPDATE SET count=ip_limits.count+1 RETURNING count',
      )
      .get(ip, now.toISOString().slice(0, 16));
    if (Number(row?.count) > max) {
      await this.recordRejection(now.toISOString().slice(0, 10));
      throw new HttpException(
        'Too many requests. Local coaching remains available.',
        429,
      );
    }
  }
  async recordRejection(day: string): Promise<void> {
    await this.db
      .prepare(
        'INSERT INTO provider_usage(day,calls,reserved,rejections) VALUES($1,0,0,1) ON CONFLICT(day) DO UPDATE SET rejections=provider_usage.rejections+1',
      )
      .run(day);
  }
  async remaining(
    session: string,
    day: string,
    config: AiConfig,
  ): Promise<number> {
    const row = await this.db
      .prepare('SELECT count FROM anonymous_quota WHERE session=$1 AND day=$2')
      .get(session, day);
    return Math.max(0, config.sessionLimit - Number(row?.count ?? 0));
  }
  async globalAvailable(
    day: string,
    config: AiConfig,
    reservation = 1,
  ): Promise<boolean> {
    const daily = await this.db
      .prepare('SELECT reserved FROM provider_usage WHERE day=$1')
      .get(day);
    const monthly = await this.db
      .prepare(
        'SELECT SUM(reserved) AS total FROM provider_usage WHERE day LIKE $1',
      )
      .get(`${day.slice(0, 7)}%`);
    return (
      Number(daily?.reserved ?? 0) + reservation <= config.dailyMicros &&
      Number(monthly?.total ?? 0) + reservation <= config.monthlyMicros
    );
  }
  async reserve(
    key: string,
    session: string,
    day: string,
    reservation: number,
    config: AiConfig,
  ): Promise<void> {
    try {
      await this.db.transaction('ai', async () => {
        await this.db
          .prepare('DELETE FROM inflight_jobs WHERE started < $1')
          .run(Date.now() - 60000);
        if (!(await this.remaining(session, day, config)))
          throw new HttpException(
            'Daily AI allowance exhausted. Local coaching remains available.',
            429,
          );
        if (!(await this.globalAvailable(day, config, reservation)))
          throw new HttpException(
            'AI budget exhausted. Local coaching remains available.',
            503,
          );
        const jobs = await this.db
          .prepare('SELECT COUNT(*) AS total FROM inflight_jobs')
          .get();
        const duplicate = await this.db
          .prepare('SELECT key FROM inflight_jobs WHERE session=$1 OR key=$2')
          .get(session, key);
        if (Number(jobs?.total) >= config.maxConcurrent || duplicate)
          throw new HttpException('AI busy. Try again later.', 429);
        await this.db
          .prepare('INSERT INTO inflight_jobs VALUES($1,$2,$3)')
          .run(key, session, Date.now());
        await this.db
          .prepare(
            'INSERT INTO provider_events(key,day,model,started,status) VALUES($1,$2,$3,$4,$5)',
          )
          .run(key, day, config.model, Date.now(), 'reserved');
        await this.db
          .prepare(
            'INSERT INTO anonymous_quota VALUES($1,$2,1) ON CONFLICT(session,day) DO UPDATE SET count=anonymous_quota.count+1',
          )
          .run(session, day);
        await this.db
          .prepare(
            'INSERT INTO provider_usage(day,calls,reserved) VALUES($1,1,$2) ON CONFLICT(day) DO UPDATE SET calls=provider_usage.calls+1,reserved=provider_usage.reserved+excluded.reserved',
          )
          .run(day, reservation);
      });
    } catch (error) {
      await this.recordRejection(day);
      throw error;
    }
  }
  async finish(
    key: string,
    day: string,
    result?: {
      explanation: AiExplanation;
      input: number;
      output: number;
      reasoning: number;
      actual: number;
      latency: number;
    },
  ): Promise<void> {
    await this.db.transaction('ai', async () => {
      if (result) {
        await this.db
          .prepare(
            'INSERT INTO explanation_cache VALUES($1,$2,$3) ON CONFLICT(key) DO UPDATE SET json=excluded.json,created=excluded.created',
          )
          .run(key, JSON.stringify(result.explanation), Date.now());
        await this.db
          .prepare(
            'UPDATE provider_usage SET input=input+$1,output=output+$2,reasoning=reasoning+$3,actual=actual+$4,latency=latency+$5 WHERE day=$6',
          )
          .run(
            result.input,
            result.output,
            result.reasoning,
            result.actual,
            result.latency,
            day,
          );
      } else
        await this.db
          .prepare('UPDATE provider_usage SET errors=errors+1 WHERE day=$1')
          .run(day);
      await this.db.prepare('DELETE FROM inflight_jobs WHERE key=$1').run(key);
      await this.db
        .prepare(
          'UPDATE provider_events SET status=$1,latency=$2 WHERE key=$3 AND status=$4',
        )
        .run(result ? 'ok' : 'error', result?.latency ?? 0, key, 'reserved');
    });
  }
  async close(): Promise<void> {
    await this.db.close();
  }
}
