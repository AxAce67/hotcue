import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export function createDatabase(databaseUrl: string): DatabaseSync {
  const filename = databaseUrl === ":memory:" ? databaseUrl : path.resolve(databaseUrl);
  if (filename !== ":memory:") {
    mkdirSync(path.dirname(filename), { recursive: true });
  }

  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS guild_settings (
      guild_id TEXT PRIMARY KEY,
      prefix TEXT NOT NULL,
      default_volume INTEGER NOT NULL,
      language TEXT NOT NULL DEFAULT 'ja'
    );

    CREATE TABLE IF NOT EXISTS guild_queue_state (
      guild_id TEXT PRIMARY KEY,
      text_channel_id TEXT,
      voice_channel_id TEXT,
      control_message_id TEXT,
      is_playing INTEGER NOT NULL,
      is_paused INTEGER NOT NULL DEFAULT 0,
      is_stopped INTEGER NOT NULL,
      repeat_mode TEXT NOT NULL DEFAULT 'off',
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guild_queue_tracks (
      guild_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      is_current INTEGER NOT NULL,
      track_id TEXT NOT NULL,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      duration_ms INTEGER NOT NULL,
      artwork_url TEXT,
      requested_by TEXT NOT NULL,
      source TEXT NOT NULL,
      encoded_track TEXT NOT NULL,
      PRIMARY KEY (guild_id, position, is_current)
    );

    CREATE TABLE IF NOT EXISTS bot_stats (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      total_play_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS played_tracks (
      track_id TEXT PRIMARY KEY,
      first_played_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS favorites (
      user_id TEXT NOT NULL,
      url TEXT NOT NULL,
      track_id TEXT NOT NULL,
      title TEXT NOT NULL,
      author TEXT,
      duration_ms INTEGER NOT NULL,
      artwork_url TEXT,
      added_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, url)
    );

    CREATE TABLE IF NOT EXISTS play_history (
      guild_id TEXT NOT NULL,
      url TEXT NOT NULL,
      track_id TEXT NOT NULL,
      title TEXT NOT NULL,
      author TEXT,
      duration_ms INTEGER NOT NULL,
      artwork_url TEXT,
      played_at INTEGER NOT NULL,
      PRIMARY KEY (guild_id, url)
    );

    INSERT OR IGNORE INTO bot_stats (id, total_play_count) VALUES (1, 0);
  `);

  // Columns that databases from older versions may lack.
  addColumn(db, "guild_queue_state", "is_paused", "INTEGER NOT NULL DEFAULT 0");
  addColumn(db, "guild_queue_state", "repeat_mode", "TEXT NOT NULL DEFAULT 'off'");
  addColumn(db, "guild_queue_state", "control_channel_id", "TEXT");
  addColumn(db, "guild_settings", "language", "TEXT NOT NULL DEFAULT 'ja'");
  addColumn(db, "guild_settings", "autoplay", "INTEGER NOT NULL DEFAULT 0");
  addColumn(db, "guild_queue_tracks", "artwork_url", "TEXT");
  addColumn(db, "guild_queue_tracks", "author", "TEXT");
  addColumn(db, "guild_queue_tracks", "start_at_ms", "INTEGER NOT NULL DEFAULT 0");
  addColumn(db, "guild_settings", "effect", "TEXT NOT NULL DEFAULT 'off'");
  addColumn(db, "guild_settings", "vote_skip", "INTEGER NOT NULL DEFAULT 0");

  return db;
}

export function transaction(db: DatabaseSync, action: () => void): void {
  db.exec("BEGIN");
  try {
    action();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function addColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((row) => row.name === column);
  if (!exists) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
