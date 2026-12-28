import type pino from "pino";
import type { TrackSource } from "../audio/audio-backend.js";
import { MusicBotError } from "../errors.js";
import type { QueueTrack, ResolvedTrack } from "../types/music.js";
import { CachedLoader } from "../utils/expiring-cache.js";

const MINUTE = 60_000;
const MAX_CACHED = 500;

/** Looks tracks up and remembers the results for a few minutes. */
export class TrackResolver {
  private readonly queries = new CachedLoader<ResolvedTrack[]>(5 * MINUTE, MAX_CACHED);
  private readonly playable = new CachedLoader<ResolvedTrack>(10 * MINUTE, MAX_CACHED);

  constructor(
    private readonly source: TrackSource,
    private readonly logger: pino.Logger
  ) {}

  query(query: string): Promise<ResolvedTrack[]> {
    return this.queries.load(query, () => this.source.resolve(query));
  }

  playlistPage(url: string, offset: number, limit: number) {
    return this.source.resolvePlaylist(url, { offset, limit });
  }

  /** Stream URLs expire, so they go to the cache and not into the queue. */
  toQueueTrack({ playbackIdentifier, ...track }: ResolvedTrack, requestedBy: string): QueueTrack {
    if (playbackIdentifier) {
      this.playable.set(track.url, { ...track, playbackIdentifier });
    }
    return { ...track, requestedBy };
  }

  async getPlayable(track: QueueTrack): Promise<QueueTrack> {
    if (track.encodedTrack) {
      return track;
    }

    const resolved = await this.playable.load(track.url, () => this.resolveOne(track.url));
    return {
      ...track,
      durationMs: resolved.durationMs || track.durationMs,
      artworkUrl: resolved.artworkUrl ?? track.artworkUrl,
      encodedTrack: resolved.encodedTrack,
      playbackIdentifier: resolved.playbackIdentifier
    };
  }

  prefetch(tracks: QueueTrack[]): void {
    for (const track of tracks) {
      void this.getPlayable(track).catch((error) => {
        this.logger.debug({ err: error, trackUrl: track.url }, "Track prefetch failed");
      });
    }
  }

  /** Forgets what was resolved, so that the next attempt starts fresh. */
  refresh(track: QueueTrack): QueueTrack {
    this.playable.delete(track.url);
    this.queries.delete(track.url);
    return { ...track, encodedTrack: undefined, playbackIdentifier: undefined };
  }

  private async resolveOne(url: string): Promise<ResolvedTrack> {
    const [track] = await this.source.resolve(url);
    if (!track) {
      throw new MusicBotError("TRACK_NOT_FOUND", url);
    }
    return track;
  }
}
