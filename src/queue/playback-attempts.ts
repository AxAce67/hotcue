const RETRY_DELAY_MS = 1500;
/** After this much more of the track, another failure is a new one. */
const PROGRESS_MS = 30_000;

/** Knows which attempt to play something is the current one, and whether a failed track had its second chance. */
export class PlaybackAttempts {
  private readonly ids = new Map<string, number>();
  private readonly retried = new Map<string, { trackId: string; positionMs: number }>();
  private readonly timers = new Map<string, NodeJS.Timeout>();

  /** Changes with every start and stop, so that late events of an older track can be told apart. */
  current(guildId: string): number {
    return this.ids.get(guildId) ?? 0;
  }

  begin(guildId: string): void {
    this.ids.set(guildId, this.current(guildId) + 1);
  }

  /** Returns true the first time a track fails at a position. */
  mayRetry(guildId: string, trackId: string, positionMs = 0): boolean {
    const last = this.retried.get(guildId);
    if (last?.trackId === trackId && positionMs < last.positionMs + PROGRESS_MS) {
      return false;
    }
    this.retried.set(guildId, { trackId, positionMs });
    return true;
  }

  forgetRetry(guildId: string): void {
    this.retried.delete(guildId);
  }

  recoverLater(guildId: string, recover: () => void): void {
    this.cancelRecovery(guildId);
    this.timers.set(guildId, setTimeout(recover, RETRY_DELAY_MS));
  }

  cancelRecovery(guildId: string): void {
    clearTimeout(this.timers.get(guildId));
    this.timers.delete(guildId);
  }

  reset(guildId: string): void {
    this.cancelRecovery(guildId);
    this.forgetRetry(guildId);
    this.begin(guildId);
  }
}
