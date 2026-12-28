import type { EventEmitter } from "node:events";
import type { ResolvedPlaylist, ResolvedTrack } from "../types/music.js";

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

export type PlayableTrack = Pick<ResolvedTrack, "encodedTrack" | "playbackIdentifier">;

export interface AudioPlayerEvents {
  /** The track played to its end. Not sent when the bot stopped or replaced it. */
  trackEnd: [guildId: string];
  trackFailed: [guildId: string];
  voiceDisconnected: [guildId: string];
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
  seek(guildId: string, positionMs: number): Promise<void>;
  stop(guildId: string): Promise<void>;
  getPosition(guildId: string): number;
}
