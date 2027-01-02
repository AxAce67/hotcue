import type { EventEmitter } from "node:events";
import type { Effect, ResolvedPlaylist, ResolvedTrack } from "../types/music.js";

export interface PlaylistPage {
  offset: number;
  limit: number;
}

/** Turns a search text or a YouTube URL into tracks. */
export interface TrackSource {
  resolve(query: string): Promise<ResolvedTrack[]>;
  resolvePlaylist(url: string, page: PlaylistPage): Promise<ResolvedPlaylist>;
}

export interface JoinRequest {
  guildId: string;
  voiceChannelId: string;
  shardId: number;
}

export type PlayableTrack = Pick<ResolvedTrack, "encodedTrack" | "playbackIdentifier" | "startAtMs">;

export interface AudioPlayerEvents {
  /** The track played to its end. Not sent when the bot stopped or replaced it. */
  trackEnd: [guildId: string, positionMs: number];
  trackFailed: [guildId: string, positionMs: number];
  /** Nobody was there to hear the track for about a minute, so the player let go of it. */
  trackDropped: [guildId: string];
  voiceDisconnected: [guildId: string, positionMs: number];
  voiceMoved: [guildId: string, voiceChannelId: string];
}

export interface AudioPlayer extends EventEmitter<AudioPlayerEvents> {
  hasConnection(guildId: string): boolean;
  getConnectedGuildIds(): string[];
  join(request: JoinRequest): Promise<void>;
  leave(guildId: string): Promise<void>;
  play(guildId: string, track: PlayableTrack): Promise<void>;
  setPaused(guildId: string, paused: boolean): Promise<void>;
  setVolume(guildId: string, volume: number): Promise<void>;
  setEffect(guildId: string, effect: Effect): Promise<void>;
  seek(guildId: string, positionMs: number): Promise<void>;
  stop(guildId: string): Promise<void>;
  getPosition(guildId: string): number;
}
