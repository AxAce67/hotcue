/** "track" stops after the current track, the others after that many minutes. */
export const SLEEP_CHOICES = ["off", "track", "15", "30", "60", "120"] as const;
export type SleepChoice = (typeof SLEEP_CHOICES)[number];

export interface SleepTimer {
  choice: Exclude<SleepChoice, "off">;
  endsAt: number | null;
}

export class SleepTimers {
  private readonly timers = new Map<string, SleepTimer & { timer?: NodeJS.Timeout }>();

  constructor(private readonly onTime: (guildId: string) => void) {}

  get(guildId: string): SleepTimer | null {
    return this.timers.get(guildId) ?? null;
  }

  set(guildId: string, choice: SleepChoice): void {
    this.clear(guildId);
    if (choice === "off") {
      return;
    }
    if (choice === "track") {
      this.timers.set(guildId, { choice, endsAt: null });
      return;
    }
    const delay = Number(choice) * 60_000;
    const timer = setTimeout(() => {
      this.timers.delete(guildId);
      this.onTime(guildId);
    }, delay);
    this.timers.set(guildId, { choice, endsAt: Date.now() + delay, timer: timer.unref() });
  }

  clear(guildId: string): void {
    clearTimeout(this.timers.get(guildId)?.timer);
    this.timers.delete(guildId);
  }
}
