import Database from 'better-sqlite3';

// Match the row shape used by the existing storage code without assuming columns.
export type DatabaseConnection = Omit<Database.Database, 'prepare'> & {
  prepare(sql: string): Database.Statement<unknown[], Record<string, unknown>>;
};

export function openDatabase(
  path: string,
  options?: Database.Options,
): DatabaseConnection {
  return new Database(path, options) as DatabaseConnection;
}
