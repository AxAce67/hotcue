import type pino from "pino";
import type { QueueTrack, ResolvedTrack } from "../types/music.js";
import { getVideoId } from "../utils/youtube-url.js";
import type { TrackResolver } from "./track-resolver.js";

const MIX_SIZE = 24;
const MAX_WAIT_MS = 10_000;
/** Leaves out hour-long compilations, which often follow in a mix. */
const MAX_DURATION_MS = 15 * 60_000;

/** Finds tracks that are like the last one, for when the queue runs out. */
export class Autoplay {
  private readonly mixes = new Map<string, Promise<ResolvedTrack[]>>();

  constructor(
    private readonly tracks: TrackResolver,
    private readonly logger: pino.Logger
  ) {}

  /** Looks for the next track while the last one still plays, so that there is no gap. */
  prepare(guildId: string, last: ResolvedTrack, played: ResolvedTrack[]): void {
    void this.candidates(guildId, last, played).then(([next]) => {
      if (next) {
        this.tracks.prefetch([this.tracks.toQueueTrack(next, "")]);
      }
    });
  }

  async next(guildId: string, last: ResolvedTrack, played: ResolvedTrack[]): Promise<QueueTrack | null> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<ResolvedTrack[]>((resolve) => {
      timer = setTimeout(resolve, MAX_WAIT_MS, []);
    });
    const found = await Promise.race([this.candidates(guildId, last, played), timeout]);
    clearTimeout(timer);
    const next = found.shift();
    return next ? this.tracks.toQueueTrack(next, "") : null;
  }

  clear(guildId: string): void {
    this.mixes.delete(guildId);
  }

  private async candidates(guildId: string, last: ResolvedTrack, played: ResolvedTrack[]): Promise<ResolvedTrack[]> {
    const known = await this.mixes.get(guildId);
    if (known?.length) {
      return known;
    }
    const mix = this.load(last, played);
    this.mixes.set(guildId, mix);
    return mix;
  }

  private async load(last: ResolvedTrack, played: ResolvedTrack[]): Promise<ResolvedTrack[]> {
    const id = getVideoId(last.url);
    if (!id) {
      return [];
    }
    const seen = new Set([last, ...played].map((track) => track.trackId));
    try {
      // The mix starts with the track itself.
      const { tracks } = await this.tracks.playlistPage(`https://www.youtube.com/watch?v=${id}&list=RD${id}`, 1, MIX_SIZE);
      return tracks.filter(
        ({ trackId, durationMs }) => !seen.has(trackId) && durationMs > 0 && durationMs <= MAX_DURATION_MS
      );
    } catch (error) {
      this.logger.warn({ err: error, trackUrl: last.url }, "Could not find similar tracks");
      return [];
    }
  }
}
