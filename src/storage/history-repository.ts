import type { DatabaseSync } from "node:sqlite";
import type { ResolvedTrack } from "../types/music.js";
import { normalizeVideoUrl } from "../utils/youtube-url.js";
import { toTrack } from "./rows.js";

export const MAX_PLAYED_TRACKS = 100;
const LIFETIME_MS = 30 * 24 * 60 * 60_000;

/** What a server played lately. It does not say who asked for a track. */
export class HistoryRepository {
  constructor(private readonly db: DatabaseSync) {}

  /** Newest first. A track that was played twice is listed once. */
  list(guildId: string): ResolvedTrack[] {
    return this.db
      .prepare(`SELECT * FROM play_history WHERE guild_id = ? AND played_at > ? ORDER BY played_at DESC, rowid DESC`)
      .all(guildId, Date.now() - LIFETIME_MS)
      .map(toTrack);
  }

  add(guildId: string, track: ResolvedTrack): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO play_history (guild_id, url, track_id, title, author, duration_ms, artwork_url, played_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        guildId,
        normalizeVideoUrl(track.url),
        track.trackId,
        track.title,
        track.author ?? null,
        track.durationMs,
        track.artworkUrl ?? null,
        Date.now()
      );
    this.db.prepare(`DELETE FROM play_history WHERE played_at <= ?`).run(Date.now() - LIFETIME_MS);
    this.db
      .prepare(
        `DELETE FROM play_history WHERE guild_id = ? AND rowid NOT IN
        (SELECT rowid FROM play_history WHERE guild_id = ? ORDER BY played_at DESC, rowid DESC LIMIT ?)`
      )
      .run(guildId, guildId, MAX_PLAYED_TRACKS);
  }

  clear(guildId: string): void {
    this.db.prepare(`DELETE FROM play_history WHERE guild_id = ?`).run(guildId);
  }
}
