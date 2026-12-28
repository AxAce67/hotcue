export interface PlaylistLoad {
  /** Where the next batch goes in the upcoming tracks. */
  insertIndex: number;
}

/** Keeps the insert position of playlists that are still loading in step with changes to the queue. */
export class PlaylistLoads {
  private readonly loads = new Map<string, Set<PlaylistLoad>>();

  start(guildId: string, insertIndex: number): PlaylistLoad {
    const load = { insertIndex };
    const active = this.loads.get(guildId) ?? new Set();
    this.loads.set(guildId, active.add(load));
    return load;
  }

  isActive(guildId: string, load: PlaylistLoad): boolean {
    return this.loads.get(guildId)?.has(load) ?? false;
  }

  finish(guildId: string, load: PlaylistLoad): void {
    const active = this.loads.get(guildId);
    active?.delete(load);
    if (active?.size === 0) {
      this.loads.delete(guildId);
    }
  }

  cancelAll(guildId: string): void {
    this.loads.delete(guildId);
  }

  onInserted(guildId: string, load: PlaylistLoad, count: number): void {
    const index = load.insertIndex;
    for (const other of this.loads.get(guildId) ?? []) {
      if (other === load || other.insertIndex > index) {
        other.insertIndex += count;
      }
    }
  }

  onAddedToFront(guildId: string, count: number): void {
    for (const load of this.loads.get(guildId) ?? []) {
      load.insertIndex += count;
    }
  }

  onRemoved(guildId: string, index: number): void {
    for (const load of this.loads.get(guildId) ?? []) {
      if (index < load.insertIndex) {
        load.insertIndex -= 1;
      }
    }
  }

  moveToEnd(guildId: string, length: number): void {
    for (const load of this.loads.get(guildId) ?? []) {
      load.insertIndex = length;
    }
  }
}
