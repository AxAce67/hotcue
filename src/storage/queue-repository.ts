import type { DatabaseSync, StatementSync } from "node:sqlite";
import { createEmptyQueueState, type GuildQueueState, type QueueTrack } from "../types/music.js";
import { transaction } from "./database.js";

export class QueueRepository {
  private readonly selectState: StatementSync;
  private readonly selectTracks: StatementSync;
  private readonly upsertState: StatementSync;
  private readonly insertTrack: StatementSync;
  private readonly deleteState: StatementSync;
  private readonly deleteTracks: StatementSync;

  constructor(private readonly db: DatabaseSync) {
    this.selectState = db.prepare(`SELECT * FROM guild_queue_state WHERE guild_id = ?`);
    this.selectTracks = db.prepare(`SELECT * FROM guild_queue_tracks WHERE guild_id = ? ORDER BY position`);
    this.upsertState = db.prepare(`
      INSERT INTO guild_queue_state (
        guild_id, text_channel_id, voice_channel_id, control_channel_id, control_message_id,
        is_playing, is_paused, is_stopped, repeat_mode, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(guild_id) DO UPDATE SET
        text_channel_id = excluded.text_channel_id,
        voice_channel_id = excluded.voice_channel_id,
        control_channel_id = excluded.control_channel_id,
        control_message_id = excluded.control_message_id,
        is_playing = excluded.is_playing,
        is_paused = excluded.is_paused,
        is_stopped = excluded.is_stopped,
        repeat_mode = excluded.repeat_mode,
        updated_at = excluded.updated_at
    `);
    this.insertTrack = db.prepare(`
      INSERT INTO guild_queue_tracks (
        guild_id, position, is_current, track_id, title, url, duration_ms, artwork_url, requested_by, source, encoded_track, author, start_at_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'youtube', ?, ?, ?)
    `);
    this.deleteState = db.prepare(`DELETE FROM guild_queue_state WHERE guild_id = ?`);
    this.deleteTracks = db.prepare(`DELETE FROM guild_queue_tracks WHERE guild_id = ?`);
  }

  load(guildId: string): GuildQueueState {
    const row = this.selectState.get(guildId);
    if (!row) {
      return createEmptyQueueState(guildId);
    }

    const tracks = this.selectTracks.all(guildId);
    const current = tracks.find((track) => track.is_current === 1);
    return {
      guildId,
      textChannelId: toText(row.text_channel_id),
      voiceChannelId: toText(row.voice_channel_id),
      // Before this column existed, the panel was always in the text channel.
      controlChannelId: toText(row.control_channel_id) ?? toText(row.text_channel_id),
      controlMessageId: toText(row.control_message_id),
      currentTrack: current ? mapTrack(current) : null,
      upcomingTracks: tracks.filter((track) => track.is_current === 0).map(mapTrack),
      isPaused: row.is_paused === 1,
      repeatMode: row.repeat_mode === "track" || row.repeat_mode === "queue" ? row.repeat_mode : "off",
      updatedAt: Number(row.updated_at)
    };
  }

  save(state: GuildQueueState): void {
    state.updatedAt = Date.now();
    transaction(this.db, () => {
      this.upsertState.run(
        state.guildId,
        state.textChannelId,
        state.voiceChannelId,
        state.controlChannelId,
        state.controlMessageId,
        state.currentTrack && !state.isPaused ? 1 : 0,
        state.isPaused ? 1 : 0,
        state.currentTrack ? 0 : 1,
        state.repeatMode,
        state.updatedAt
      );
      this.deleteTracks.run(state.guildId);
      if (state.currentTrack) {
        this.writeTrack(state.guildId, 0, true, state.currentTrack);
      }
      state.upcomingTracks.forEach((track, index) => this.writeTrack(state.guildId, index, false, track));
    });
  }

  delete(guildId: string): void {
    transaction(this.db, () => {
      this.deleteTracks.run(guildId);
      this.deleteState.run(guildId);
    });
  }

  listGuildIds(): string[] {
    return this.db.prepare(`SELECT guild_id FROM guild_queue_state`).all().map((row) => String(row.guild_id));
  }

  listGuildIdsWithRequester(userId: string): string[] {
    return this.db
      .prepare(`SELECT DISTINCT guild_id FROM guild_queue_tracks WHERE requested_by = ?`)
      .all(userId)
      .map((row) => String(row.guild_id));
  }

  private writeTrack(guildId: string, position: number, isCurrent: boolean, track: QueueTrack): void {
    this.insertTrack.run(
      guildId,
      position,
      isCurrent ? 1 : 0,
      track.trackId,
      track.title,
      track.url,
      track.durationMs,
      track.artworkUrl ?? null,
      track.requestedBy,
      track.encodedTrack ?? "",
      track.author ?? null,
      Math.round(track.startAtMs ?? 0)
    );
  }
}

function mapTrack(row: Record<string, unknown>): QueueTrack {
  return {
    trackId: String(row.track_id),
    title: String(row.title),
    author: toText(row.author) ?? undefined,
    url: String(row.url),
    durationMs: Number(row.duration_ms),
    artworkUrl: toText(row.artwork_url) ?? undefined,
    requestedBy: String(row.requested_by),
    encodedTrack: toText(row.encoded_track) ?? undefined,
    startAtMs: Number(row.start_at_ms) || undefined
  };
}

function toText(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}
