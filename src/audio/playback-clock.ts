/**
 * Follows the position within a track between the reports of Lavalink.
 * Lavalink counts played time. With an effect that changes the speed, the position moves faster or slower than that.
 */
export class PlaybackClock {
  private anchor = { reported: 0, position: 0 };
  private position = 0;
  private updatedAt: number | null = null;
  private speed = 1;
  private paused = false;

  start(position: number): void {
    this.paused = false;
    this.seek(position);
  }

  /** The sound began, which can be seconds after the request to play. */
  onStarted(): void {
    this.set(this.anchor.position);
  }

  seek(position: number): void {
    this.anchor = { reported: position, position };
    this.set(position);
  }

  stop(): void {
    this.updatedAt = null;
  }

  onReport(reported: number): void {
    if (this.updatedAt !== null) {
      this.set(this.anchor.position + (reported - this.anchor.reported) * this.speed);
    }
  }

  setPaused(paused: boolean): void {
    this.set(this.now());
    this.paused = paused;
  }

  setSpeed(speed: number): void {
    if (this.updatedAt !== null) {
      const position = this.now();
      const reported = this.anchor.reported + (position - this.anchor.position) / this.speed;
      this.anchor = { reported, position };
      this.set(position);
    }
    this.speed = speed;
  }

  now(): number {
    if (this.updatedAt === null) {
      return 0;
    }
    return Math.round(this.paused ? this.position : this.position + (Date.now() - this.updatedAt) * this.speed);
  }

  private set(position: number): void {
    this.position = position;
    this.updatedAt = Date.now();
  }
}
