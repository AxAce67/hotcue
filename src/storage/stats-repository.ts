import type { DatabaseSync } from "node:sqlite";
import { transaction } from "./database.js";

export interface PlayStats {
  totalPlayCount: number;
  uniqueTrackCount: number;
}

export class StatsRepository {
  constructor(private readonly db: DatabaseSync) {}

  recordPlay(trackId: string): void {
    transaction(this.db, () => {
      this.db.prepare(`UPDATE bot_stats SET total_play_count = total_play_count + 1 WHERE id = 1`).run();
      this.db
        .prepare(`INSERT OR IGNORE INTO played_tracks (track_id, first_played_at) VALUES (?, ?)`)
        .run(trackId, Date.now());
    });
  }

  getStats(): PlayStats {
    const row = this.db
      .prepare(`SELECT total_play_count AS total, (SELECT COUNT(*) FROM played_tracks) AS tracks FROM bot_stats WHERE id = 1`)
      .get();
    return { totalPlayCount: Number(row?.total ?? 0), uniqueTrackCount: Number(row?.tracks ?? 0) };
  }
}
