import type { QueueTrack, RepeatMode } from "../types/music.js";

const KEPT_MS = 10 * 60_000;

interface RemovedQueue {
  tracks: QueueTrack[];
  repeatMode: RepeatMode;
}

/** Keeps a queue for a while after somebody stopped it, in case that was a mistake. */
export class RemovedQueues {
  private readonly queues = new Map<string, RemovedQueue & { timer: NodeJS.Timeout }>();

  constructor(private readonly onExpired: (guildId: string) => void) {}

  keep(guildId: string, queue: RemovedQueue): void {
    if (queue.tracks.length === 0) {
      return;
    }
    this.discard(guildId);
    const timer = setTimeout(() => {
      this.queues.delete(guildId);
      this.onExpired(guildId);
    }, KEPT_MS);
    this.queues.set(guildId, { ...queue, timer: timer.unref() });
  }

  get(guildId: string): RemovedQueue | undefined {
    return this.queues.get(guildId);
  }

  discard(guildId: string): void {
    clearTimeout(this.queues.get(guildId)?.timer);
    this.queues.delete(guildId);
  }

  replaceAll(change: (track: QueueTrack) => QueueTrack): void {
    for (const queue of this.queues.values()) {
      queue.tracks = queue.tracks.map(change);
    }
  }
}
