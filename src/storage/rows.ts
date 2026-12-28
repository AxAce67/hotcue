import type { SQLOutputValue } from "node:sqlite";
import type { ResolvedTrack } from "../types/music.js";

export function toTrack(row: Record<string, SQLOutputValue>): ResolvedTrack {
  return {
    trackId: String(row.track_id),
    title: String(row.title),
    author: row.author ? String(row.author) : undefined,
    url: String(row.url),
    durationMs: Number(row.duration_ms),
    artworkUrl: row.artwork_url ? String(row.artwork_url) : undefined
  };
}
