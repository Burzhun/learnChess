import { openDatabase, type DatabaseConnection } from '../database';
import {
  mkdirSync,
  openSync,
  closeSync,
  readFileSync,
  writeSync,
  unlinkSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { HttpException } from '@nestjs/common';
import {
  aiExplanationSchema,
  type AiExplanation,
} from '@chess-coach/contracts';
import { type AiConfig } from './config';

export class AiStore {
  readonly db: DatabaseConnection;
  private lock: number | undefined;
  private lockPath: string | undefined;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    if (path !== ':memory:') {
      this.lockPath = `${path}.owner`;
      try {
        this.lock = openSync(this.lockPath, 'wx');
      } catch {
        const owner = Number(readFileSync(this.lockPath, 'utf8'));
        if (!Number.isInteger(owner) || owner <= 0)
          throw new Error('AI storage owner cannot be verified');
        let alive = true;
        try {
          process.kill(owner, 0);
        } catch (error) {
          if (
            error &&
            typeof error === 'object' &&
            'code' in error &&
            error.code === 'ESRCH'
          )
            alive = false;
        }
        if (alive)
          throw new Error(
            'This SQLite deployment supports one API process only',
          );
        unlinkSync(this.lockPath);
        this.lock = openSync(this.lockPath, 'wx');
      }
      writeSync(this.lock, String(process.pid));
    }
    this.db = openDatabase(path);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
    this.db
      .exec(`CREATE TABLE IF NOT EXISTS explanation_cache (key TEXT PRIMARY KEY, json TEXT NOT NULL, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS anonymous_quota (session TEXT, day TEXT, count INTEGER NOT NULL, PRIMARY KEY(session,day));
      CREATE TABLE IF NOT EXISTS ip_limits (ip TEXT, minute TEXT, count INTEGER NOT NULL, PRIMARY KEY(ip,minute));
      CREATE TABLE IF NOT EXISTS provider_usage (day TEXT PRIMARY KEY, calls INTEGER NOT NULL, reserved INTEGER NOT NULL, input INTEGER NOT NULL DEFAULT 0, output INTEGER NOT NULL DEFAULT 0, reasoning INTEGER NOT NULL DEFAULT 0, actual INTEGER NOT NULL DEFAULT 0, errors INTEGER NOT NULL DEFAULT 0, cache_hits INTEGER NOT NULL DEFAULT 0, rejections INTEGER NOT NULL DEFAULT 0, latency INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS inflight_jobs (key TEXT PRIMARY KEY, session TEXT UNIQUE NOT NULL, started INTEGER NOT NULL);`);
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS provider_events (id INTEGER PRIMARY KEY, key TEXT, day TEXT, model TEXT, started INTEGER, latency INTEGER, status TEXT);',
    );
    // Old job locks are safe to remove on restart; spend reservations remain charged.
    this.db.prepare('DELETE FROM inflight_jobs').run();
    this.db
      .prepare('DELETE FROM ip_limits WHERE minute < ?')
      .run(new Date(Date.now() - 86400000).toISOString().slice(0, 16));
    this.db
      .prepare('DELETE FROM anonymous_quota WHERE day < ?')
      .run(new Date(Date.now() - 31 * 86400000).toISOString().slice(0, 10));
    this.db
      .prepare('DELETE FROM explanation_cache WHERE created < ?')
      .run(Date.now() - 30 * 86400000);
  }
  cache(key: string): AiExplanation | undefined {
    const row = this.db
      .prepare(
        'SELECT json FROM explanation_cache WHERE key = ? AND created > ?',
      )
      .get(key, Date.now() - 30 * 86400000);
    if (!row) return;
    try {
      return aiExplanationSchema.parse(JSON.parse(String(row.json)));
    } catch {
      this.db.prepare('DELETE FROM explanation_cache WHERE key = ?').run(key);
      return;
    }
  }
  throttle(ip: string, now = new Date(), max = 30): void {
    const minute = now.toISOString().slice(0, 16);
    const row = this.db
      .prepare(
        'INSERT INTO ip_limits(ip,minute,count) VALUES(?,?,1) ON CONFLICT(ip,minute) DO UPDATE SET count=count+1 RETURNING count',
      )
      .get(ip, minute);
    if (Number(row?.count) > max) {
      this.recordRejection(now.toISOString().slice(0, 10));
      throw new HttpException(
        'Too many requests. Local coaching remains available.',
        429,
      );
    }
  }
  recordRejection(day: string): void {
    this.db
      .prepare(
        'INSERT INTO provider_usage(day,calls,reserved,rejections) VALUES(?,0,0,1) ON CONFLICT(day) DO UPDATE SET rejections=rejections+1',
      )
      .run(day);
  }
  remaining(session: string, day: string, config: AiConfig): number {
    return Math.max(
      0,
      config.sessionLimit -
        Number(
          this.db
            .prepare(
              'SELECT count FROM anonymous_quota WHERE session=? AND day=?',
            )
            .get(session, day)?.count ?? 0,
        ),
    );
  }
  globalAvailable(day: string, config: AiConfig, reservation = 1): boolean {
    const daily = Number(
      this.db
        .prepare('SELECT reserved FROM provider_usage WHERE day=?')
        .get(day)?.reserved ?? 0,
    );
    const monthly = Number(
      this.db
        .prepare(
          'SELECT SUM(reserved) AS total FROM provider_usage WHERE day LIKE ?',
        )
        .get(`${day.slice(0, 7)}%`)?.total ?? 0,
    );
    return (
      daily + reservation <= config.dailyMicros &&
      monthly + reservation <= config.monthlyMicros
    );
  }
  reserve(
    key: string,
    session: string,
    day: string,
    reservation: number,
    config: AiConfig,
  ): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (!this.remaining(session, day, config))
        throw new HttpException(
          'Daily AI allowance exhausted. Local coaching remains available.',
          429,
        );
      if (!this.globalAvailable(day, config, reservation))
        throw new HttpException(
          'AI budget exhausted. Local coaching remains available.',
          503,
        );
      if (
        Number(
          this.db.prepare('SELECT COUNT(*) AS total FROM inflight_jobs').get()
            ?.total,
        ) >= config.maxConcurrent ||
        this.db
          .prepare('SELECT key FROM inflight_jobs WHERE session=?')
          .get(session)
      )
        throw new HttpException('AI busy. Try again later.', 429);
      this.db
        .prepare('INSERT INTO inflight_jobs VALUES(?,?,?)')
        .run(key, session, Date.now());
      this.db
        .prepare(
          'INSERT INTO provider_events(key,day,model,started,status) VALUES(?,?,?,?,?)',
        )
        .run(key, day, config.model, Date.now(), 'reserved');
      this.db
        .prepare(
          'INSERT INTO anonymous_quota VALUES(?,?,1) ON CONFLICT(session,day) DO UPDATE SET count=count+1',
        )
        .run(session, day);
      this.db
        .prepare(
          'INSERT INTO provider_usage(day,calls,reserved) VALUES(?,1,?) ON CONFLICT(day) DO UPDATE SET calls=calls+1,reserved=reserved+excluded.reserved',
        )
        .run(day, reservation);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      this.recordRejection(day);
      throw error;
    }
  }
  finish(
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
  ): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (result) {
        this.db
          .prepare('INSERT OR REPLACE INTO explanation_cache VALUES(?,?,?)')
          .run(key, JSON.stringify(result.explanation), Date.now());
        this.db
          .prepare(
            'UPDATE provider_usage SET input=input+?, output=output+?, reasoning=reasoning+?, actual=actual+?, latency=latency+? WHERE day=?',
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
        this.db
          .prepare('UPDATE provider_usage SET errors=errors+1 WHERE day=?')
          .run(day);
      this.db.prepare('DELETE FROM inflight_jobs WHERE key=?').run(key);
      this.db
        .prepare(
          'UPDATE provider_events SET status=?,latency=? WHERE key=? AND status=?',
        )
        .run(result ? 'ok' : 'error', result?.latency ?? 0, key, 'reserved');
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  close(): void {
    this.db.close();
    if (this.lock !== undefined) {
      closeSync(this.lock);
      if (this.lockPath) unlinkSync(this.lockPath);
      this.lock = undefined;
    }
  }
}
