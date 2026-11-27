import {
  openSync,
  closeSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openDatabase, type DatabaseConnection } from '../database';

export class CommunityStore {
  readonly db: DatabaseConnection;
  readonly secret: string;
  private lease: number | undefined;
  private leasePath: string | undefined;
  constructor(path: string) {
    if (path !== ':memory:') {
      mkdirSync(dirname(path), { recursive: true });
      this.leasePath = `${path}.owner`;
      try {
        this.lease = openSync(this.leasePath, 'wx');
      } catch {
        const owner = Number(readFileSync(this.leasePath, 'utf8'));
        let alive = true;
        if (Number.isInteger(owner) && owner > 0)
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
            'Community storage already owned or owner cannot be verified',
          );
        unlinkSync(this.leasePath);
        this.lease = openSync(this.leasePath, 'wx');
      }
      writeSync(this.lease, String(process.pid));
    }
    try {
      this.db = openDatabase(path);
      this.db
        .exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
        CREATE TABLE IF NOT EXISTS community_meta (key TEXT PRIMARY KEY,value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY,username TEXT NOT NULL,username_key TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,created INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
        CREATE TABLE IF NOT EXISTS community_limits (key TEXT PRIMARY KEY,count INTEGER NOT NULL,expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS friendships (id TEXT PRIMARY KEY,a TEXT NOT NULL,b TEXT NOT NULL,requester TEXT NOT NULL,status TEXT NOT NULL,created INTEGER NOT NULL,UNIQUE(a,b));
        CREATE TABLE IF NOT EXISTS invitations (id TEXT PRIMARY KEY,sender TEXT NOT NULL,recipient TEXT NOT NULL,color TEXT NOT NULL,status TEXT NOT NULL,expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY,white_id TEXT NOT NULL,black_id TEXT NOT NULL,moves TEXT NOT NULL,revision INTEGER NOT NULL,status TEXT NOT NULL,result TEXT NOT NULL,reason TEXT NOT NULL,updated INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS game_commands (game_id TEXT NOT NULL,command_id TEXT NOT NULL,user_id TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(game_id,command_id));
      `);
      // Additive migration: existing games retain their original untimed rules.
      this.transaction(() => {
        const addColumn = (
          table: string,
          column: string,
          definition: string,
        ) => {
          if (
            !this.db
              .prepare(`PRAGMA table_info(${table})`)
              .all()
              .some((row) => row.name === column)
          )
            this.db.exec(
              `ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`,
            );
        };
        const settings = `TEXT NOT NULL DEFAULT '{"timeControl":null,"helpers":{"white":true,"black":true}}'`;
        addColumn('invitations', 'settings', settings);
        addColumn('games', 'settings', settings);
        addColumn('games', 'clock', 'TEXT');
        addColumn('games', 'deadline', 'INTEGER');
        addColumn('games', 'rematch_by', 'TEXT');
        addColumn('games', 'rematch_game_id', 'TEXT');
        addColumn('games', 'state_version', 'INTEGER NOT NULL DEFAULT 0');
        this.db.exec(
          "CREATE INDEX IF NOT EXISTS games_deadline ON games(deadline) WHERE status='active'",
        );
      });
      this.db
        .prepare('INSERT OR IGNORE INTO community_meta VALUES(?,?)')
        .run('ip_secret', randomBytes(32).toString('hex'));
      this.secret = String(
        this.db
          .prepare('SELECT value FROM community_meta WHERE key=?')
          .get('ip_secret')!.value,
      );
      this.db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
      this.db
        .prepare('DELETE FROM community_limits WHERE expires<?')
        .run(Date.now());
    } catch (error) {
      if (this.lease !== undefined) {
        closeSync(this.lease);
        if (this.leasePath) unlinkSync(this.leasePath);
      }
      throw error;
    }
  }
  transaction<T>(action: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = action();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  close(): void {
    this.db.close();
    if (this.lease !== undefined) {
      closeSync(this.lease);
      if (this.leasePath) unlinkSync(this.leasePath);
      this.lease = undefined;
    }
  }
}
