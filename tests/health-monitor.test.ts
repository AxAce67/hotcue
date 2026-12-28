import { expect, it, vi } from "vitest";
import { HealthMonitor } from "../src/events/health-monitor.js";
import { silent } from "./helpers.js";

it("reports a service once when it stays down and once when it is back", async () => {
  let healthy = false;
  const notify = vi.fn(async () => undefined);
  const monitor = new HealthMonitor({ resolver: async () => healthy || Promise.reject(new Error("down")) }, notify, silent);
  await monitor.check();
  await monitor.check();
  expect(notify).not.toHaveBeenCalled();
  await monitor.check();
  await monitor.check();
  healthy = true;
  await monitor.check();
  await monitor.check();
  expect(notify.mock.calls).toEqual([["resolver", true], ["resolver", false]]);
});

it("reports playback only after several different tracks failed in a row", async () => {
  const notify = vi.fn(async () => undefined);
  const monitor = new HealthMonitor({}, notify, silent);
  for (const url of ["a", "a", "a", "b"]) {
    await monitor.trackFailed(url);
  }
  await monitor.trackFinished();
  await monitor.trackFailed("c");
  await monitor.trackFailed("d");
  expect(notify).not.toHaveBeenCalled();
  await monitor.trackFailed("e");
  await monitor.trackFinished();
  expect(notify.mock.calls).toEqual([["playback", true], ["playback", false]]);
});
