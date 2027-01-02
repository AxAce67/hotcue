export type RepeatMode = "off" | "track" | "queue";
export const EFFECT_NAMES = ["off", "bass", "nightcore", "slow"] as const;
export type Effect = (typeof EFFECT_NAMES)[number];
export type LanguageCode = "ja" | "en";

export interface ResolvedTrack {
  trackId: string;
  title: string;
  author?: string;
  url: string;
  /** 0 for a live stream. */
  durationMs: number;
  artworkUrl?: string;
  encodedTrack?: string;
  /** A short-lived stream URL from the resolver. It is never written to the database. */
  playbackIdentifier?: string;
  /** Where to start, if not at the beginning. */
  startAtMs?: number;
}

/** Stands in for people who had their data deleted. */
export const UNNAMED_REQUESTER = "unnamed";

export interface QueueTrack extends ResolvedTrack {
  /** A user id, or empty for tracks from autoplay. */
  requestedBy: string;
}

export interface ResolvedPlaylist {
  tracks: ResolvedTrack[];
  totalCount: number;
  nextOffset?: number;
}

export interface GuildQueueState {
  guildId: string;
  textChannelId: string | null;
  voiceChannelId: string | null;
  controlChannelId: string | null;
  controlMessageId: string | null;
  currentTrack: QueueTrack | null;
  upcomingTracks: QueueTrack[];
  isPaused: boolean;
  repeatMode: RepeatMode;
  updatedAt: number;
}

export function createEmptyQueueState(guildId: string): GuildQueueState {
  return {
    guildId,
    textChannelId: null,
    voiceChannelId: null,
    controlChannelId: null,
    controlMessageId: null,
    currentTrack: null,
    upcomingTracks: [],
    isPaused: false,
    repeatMode: "off",
    updatedAt: Date.now()
  };
}
