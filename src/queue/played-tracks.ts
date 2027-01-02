import type { QueueTrack } from "../types/music.js";

const MAX_TRACKS = 50;

/** The tracks to go back to, newest last. Only kept while the bot runs. */
export class PlayedTracks {
  private readonly tracks = new Map<string, QueueTrack[]>();

  list(guildId: string): QueueTrack[] {
    return this.tracks.get(guildId) ?? [];
  }

  add(guildId: string, track: QueueTrack): void {
    this.tracks.set(guildId, [...this.list(guildId), track].slice(-MAX_TRACKS));
  }

  takeLast(guildId: string): QueueTrack | undefined {
    return this.tracks.get(guildId)?.pop();
  }

  clear(guildId: string): void {
    this.tracks.delete(guildId);
  }

  replaceAll(change: (track: QueueTrack) => QueueTrack): void {
    for (const [guildId, tracks] of this.tracks) {
      this.tracks.set(guildId, tracks.map(change));
    }
  }
}
