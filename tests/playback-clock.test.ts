import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PlaybackClock } from "../src/audio/playback-clock.js";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("runs while the track plays and stands still while it is paused", () => {
  const clock = new PlaybackClock();
  expect(clock.now()).toBe(0);
  clock.start(30_000);
  vi.advanceTimersByTime(2000);
  expect(clock.now()).toBe(32_000);
  clock.setPaused(true);
  vi.advanceTimersByTime(5000);
  expect(clock.now()).toBe(32_000);
  clock.seek(10_000);
  vi.advanceTimersByTime(5000);
  expect(clock.now()).toBe(10_000);
  clock.setPaused(false);
  vi.advanceTimersByTime(1000);
  expect(clock.now()).toBe(11_000);
});

it("follows a track that plays faster, also when Lavalink reports the played time", () => {
  const clock = new PlaybackClock();
  clock.start(0);
  vi.advanceTimersByTime(10_000);
  clock.setSpeed(1.2);
  vi.advanceTimersByTime(10_000);
  expect(clock.now()).toBe(22_000);
  clock.onReport(20_000);
  expect(clock.now()).toBe(22_000);
  clock.seek(50_000);
  clock.onReport(55_000);
  expect(clock.now()).toBe(56_000);
});

it("ignores reports after the track ended", () => {
  const clock = new PlaybackClock();
  clock.start(5000);
  clock.stop();
  clock.onReport(9000);
  expect(clock.now()).toBe(0);
});
