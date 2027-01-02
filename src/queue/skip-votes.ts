export interface SkipVote {
  votes: number;
  needed: number;
}

/** Counts who wants to skip the current track. Votes end with the playback that they were cast for. */
export class SkipVotes {
  private readonly polls = new Map<string, { playbackId: number; voters: Set<string>; result: SkipVote }>();

  /** More than half of the listeners have to agree. People who left no longer count. */
  add(guildId: string, playbackId: number, userId: string, listenerIds: string[]): SkipVote {
    const known = this.polls.get(guildId);
    const voters = known?.playbackId === playbackId ? known.voters : new Set<string>();
    voters.add(userId);
    const listeners = new Set([...listenerIds, userId]);
    const result = {
      votes: [...voters].filter((id) => listeners.has(id)).length,
      needed: Math.floor(listeners.size / 2) + 1
    };
    this.polls.set(guildId, { playbackId, voters, result });
    return result;
  }

  get(guildId: string, playbackId: number): SkipVote | null {
    const poll = this.polls.get(guildId);
    return poll?.playbackId === playbackId ? poll.result : null;
  }

  clear(guildId: string): void {
    this.polls.delete(guildId);
  }
}
