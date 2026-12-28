export class ExpiringCache<V> {
  private readonly entries = new Map<string, { value: V; expiresAt: number }>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries: number
  ) {}

  get(key: string): V | undefined {
    const entry = this.entries.get(key);
    if (entry && entry.expiresAt <= Date.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry?.value;
  }

  set(key: string, value: V): void {
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: Date.now() + this.ttlMs });
    if (this.entries.size > this.maxEntries) {
      this.entries.delete(this.entries.keys().next().value!);
    }
  }

  delete(key: string): void {
    this.entries.delete(key);
  }
}

/** Caches loaded values and shares a load that is already running. */
export class CachedLoader<V> {
  private readonly cache: ExpiringCache<V>;
  private readonly running = new Map<string, Promise<V>>();

  constructor(ttlMs: number, maxEntries: number) {
    this.cache = new ExpiringCache(ttlMs, maxEntries);
  }

  load(key: string, loader: () => Promise<V>): Promise<V> {
    const cached = this.cache.get(key);
    if (cached !== undefined) {
      return Promise.resolve(cached);
    }

    const running = this.running.get(key);
    if (running) {
      return running;
    }

    const promise = loader()
      .then((value) => {
        if (this.running.get(key) === promise) {
          this.cache.set(key, value);
        }
        return value;
      })
      .finally(() => {
        if (this.running.get(key) === promise) {
          this.running.delete(key);
        }
      });
    this.running.set(key, promise);
    return promise;
  }

  set(key: string, value: V): void {
    this.cache.set(key, value);
  }

  delete(key: string): void {
    this.cache.delete(key);
    this.running.delete(key);
  }
}
