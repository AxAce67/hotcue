import type pino from "pino";

const CHECK_INTERVAL_MS = 60_000;
const FAILED_CHECKS_BEFORE_ALERT = 3;
const FAILED_TRACKS_BEFORE_ALERT = 3;

export type HealthTopic = "lavalink" | "resolver" | "playback";
export type HealthChecks = Partial<Record<HealthTopic, () => boolean | Promise<boolean>>>;

/** Tells the owner of the bot once when something stops working, and once when it works again. */
export class HealthMonitor {
  private readonly failedChecks = new Map<HealthTopic, number>();
  private readonly down = new Set<HealthTopic>();
  private readonly failedTracks = new Set<string>();
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly checks: HealthChecks,
    private readonly notify: (topic: HealthTopic, isDown: boolean) => Promise<void>,
    private readonly logger: pino.Logger
  ) {}

  start(): void {
    this.timer ??= setInterval(() => void this.check(), CHECK_INTERVAL_MS);
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  async check(): Promise<void> {
    await Promise.all(
      (Object.keys(this.checks) as HealthTopic[]).map(async (topic) => {
        const isHealthy = await Promise.resolve(this.checks[topic]!()).catch(() => false);
        const failures = isHealthy ? 0 : (this.failedChecks.get(topic) ?? 0) + 1;
        this.failedChecks.set(topic, failures);
        if (isHealthy || failures >= FAILED_CHECKS_BEFORE_ALERT) {
          await this.report(topic, !isHealthy);
        }
      })
    );
  }

  /** One blocked video is normal. Several different ones in a row are not. */
  async trackFailed(url: string): Promise<void> {
    this.failedTracks.add(url);
    if (this.failedTracks.size >= FAILED_TRACKS_BEFORE_ALERT) {
      await this.report("playback", true);
    }
  }

  async trackFinished(): Promise<void> {
    this.failedTracks.clear();
    await this.report("playback", false);
  }

  private async report(topic: HealthTopic, isDown: boolean): Promise<void> {
    if (this.down.has(topic) === isDown) {
      return;
    }
    if (isDown) {
      this.down.add(topic);
    } else {
      this.down.delete(topic);
    }
    this.logger.warn({ topic, isDown }, "Health changed");
    await this.notify(topic, isDown).catch((error) => {
      this.logger.warn({ err: error, topic }, "Could not tell the owner about a problem");
    });
  }
}
