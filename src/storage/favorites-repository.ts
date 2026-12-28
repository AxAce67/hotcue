import type { DatabaseSync } from "node:sqlite";
import type { ResolvedTrack } from "../types/music.js";
import { normalizeVideoUrl } from "../utils/youtube-url.js";
import { toTrack } from "./rows.js";

export const MAX_FAVORITES = 500;

/** The saved tracks of each person. They are the same on every server. */
export class FavoritesRepository {
  constructor(private readonly db: DatabaseSync) {}

  /** Newest first. */
  list(userId: string): ResolvedTrack[] {
    return this.db
      .prepare(`SELECT * FROM favorites WHERE user_id = ? ORDER BY added_at DESC, rowid DESC`)
      .all(userId)
      .map(toTrack);
  }

  has(userId: string, url: string): boolean {
    return this.db.prepare(`SELECT 1 FROM favorites WHERE user_id = ? AND url = ?`).get(userId, normalizeVideoUrl(url)) !== undefined;
  }

  /** Returns false when the list is full. */
  add(userId: string, track: ResolvedTrack): boolean {
    if (this.count(userId) >= MAX_FAVORITES) {
      return false;
    }
    this.db
      .prepare(
        `INSERT OR IGNORE INTO favorites (user_id, url, track_id, title, author, duration_ms, artwork_url, added_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        normalizeVideoUrl(track.url),
        track.trackId,
        track.title,
        track.author ?? null,
        track.durationMs,
        track.artworkUrl ?? null,
        Date.now()
      );
    return true;
  }

  count(userId: string): number {
    return Number(this.db.prepare(`SELECT COUNT(*) AS count FROM favorites WHERE user_id = ?`).get(userId)?.count);
  }

  clear(userId: string): void {
    this.db.prepare(`DELETE FROM favorites WHERE user_id = ?`).run(userId);
  }

  remove(userId: string, url: string): void {
    this.db.prepare(`DELETE FROM favorites WHERE user_id = ? AND url = ?`).run(userId, normalizeVideoUrl(url));
  }
}
