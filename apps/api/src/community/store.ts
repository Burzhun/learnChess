import { randomBytes } from 'node:crypto';
import {
  openDatabase,
  type DatabaseConnection,
  type DatabaseOptions,
} from '../database';
export class CommunityStore {
  private constructor(
    readonly db: DatabaseConnection,
    readonly secret: string,
  ) {}
  static async open(
    url: string,
    options: DatabaseOptions = {},
  ): Promise<CommunityStore> {
    const db = await openDatabase(url, options);
    try {
      await db.transaction('community', async () => {
        await db.exec(`CREATE TABLE IF NOT EXISTS community_meta (key TEXT PRIMARY KEY,value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY,username TEXT NOT NULL,username_key TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,created BIGINT NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires BIGINT NOT NULL);
        CREATE TABLE IF NOT EXISTS socket_tickets (hash TEXT PRIMARY KEY,session_hash TEXT NOT NULL REFERENCES sessions(hash) ON DELETE CASCADE,origin TEXT NOT NULL,expires BIGINT NOT NULL);
        CREATE INDEX IF NOT EXISTS socket_tickets_session ON socket_tickets(session_hash);
        CREATE INDEX IF NOT EXISTS socket_tickets_expiry ON socket_tickets(expires);
        CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
        CREATE TABLE IF NOT EXISTS community_limits (key TEXT PRIMARY KEY,count BIGINT NOT NULL,expires BIGINT NOT NULL);
        CREATE TABLE IF NOT EXISTS friendships (id TEXT PRIMARY KEY,a TEXT NOT NULL,b TEXT NOT NULL,requester TEXT NOT NULL,status TEXT NOT NULL,created BIGINT NOT NULL,UNIQUE(a,b));
        CREATE TABLE IF NOT EXISTS invitations (id TEXT PRIMARY KEY,sender TEXT NOT NULL,recipient TEXT NOT NULL,color TEXT NOT NULL,status TEXT NOT NULL,expires BIGINT NOT NULL);
        CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY,white_id TEXT NOT NULL,black_id TEXT NOT NULL,moves TEXT NOT NULL,revision BIGINT NOT NULL,status TEXT NOT NULL,result TEXT NOT NULL,reason TEXT NOT NULL,updated BIGINT NOT NULL);
        CREATE TABLE IF NOT EXISTS game_commands (game_id TEXT NOT NULL,command_id TEXT NOT NULL,user_id TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(game_id,command_id));
      `);
        const settings = `TEXT NOT NULL DEFAULT '{"timeControl":null,"helpers":{"white":true,"black":true}}'`;
        for (const table of ['invitations', 'games'])
          await db.exec(
            `ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS settings ${settings}`,
          );
        await db.exec(`ALTER TABLE games ADD COLUMN IF NOT EXISTS clock TEXT;
          ALTER TABLE games ADD COLUMN IF NOT EXISTS deadline BIGINT;
          ALTER TABLE games ADD COLUMN IF NOT EXISTS rematch_by TEXT;
          ALTER TABLE games ADD COLUMN IF NOT EXISTS rematch_game_id TEXT;
          ALTER TABLE games ADD COLUMN IF NOT EXISTS state_version BIGINT NOT NULL DEFAULT 0;
          CREATE INDEX IF NOT EXISTS games_deadline ON games(deadline) WHERE status='active';`);
        await db
          .prepare(
            'INSERT INTO community_meta VALUES($1,$2) ON CONFLICT(key) DO NOTHING',
          )
          .run('ip_secret', randomBytes(32).toString('hex'));
      });
      const row = await db
        .prepare('SELECT value FROM community_meta WHERE key=$1')
        .get('ip_secret');
      await db.prepare('DELETE FROM sessions WHERE expires<$1').run(Date.now());
      await db
        .prepare('DELETE FROM community_limits WHERE expires<$1')
        .run(Date.now());
      return new CommunityStore(db, String(row!.value));
    } catch (error) {
      await db.close();
      throw error;
    }
  }
  transaction<T>(action: () => Promise<T>): Promise<T> {
    return this.db.transaction('community', action);
  }
  async close(): Promise<void> {
    await this.db.close();
  }
}
