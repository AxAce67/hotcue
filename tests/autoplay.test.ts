import { describe, expect, it } from "vitest";
import { createHarness, makeTrack, settle } from "./helpers.js";

describe("autoplay", () => {
  it("continues with similar tracks, without repeating what was played", async () => {
    const { add, player, service, source, titles } = createHarness();
    source.playlist = ["a", "a", "b", "c"];
    await add("a");
    service.setAutoplay("guild-1", true);
    player.emit("trackEnd", "guild-1", 120_000);
    await settle();
    expect(titles()).toEqual(["b"]);
    expect(service.getQueue("guild-1").currentTrack?.requestedBy).toBe("");
    player.emit("trackEnd", "guild-1", 120_000);
    await settle();
    expect(titles()).toEqual(["c"]);
    player.emit("trackEnd", "guild-1", 120_000);
    await settle();
    expect(titles()).toEqual([null]);
  });

  it("lets requested tracks go first and stops when told to", async () => {
    const { add, player, service, source, titles } = createHarness();
    source.playlist = ["a", "b", "c"];
    await add("a");
    service.setAutoplay("guild-1", true);
    await add("x");
    player.emit("trackEnd", "guild-1", 120_000);
    await settle();
    expect(titles()).toEqual(["x"]);
    service.setAutoplay("guild-1", false);
    player.emit("trackEnd", "guild-1", 120_000);
    await settle();
    expect(titles()).toEqual([null]);
  });

  it("tries the next similar track when one cannot be played", async () => {
    const { add, player, service, source, titles } = createHarness();
    source.playlist = ["a", "b", "c"];
    player.failures.set("b", 2);
    await add("a");
    service.setAutoplay("guild-1", true);
    await service.skip("guild-1");
    expect(titles()).toEqual(["c"]);
  });

  it("ends the queue when nothing similar is found", async () => {
    const { add, service, titles } = createHarness();
    await add("a");
    service.setAutoplay("guild-1", true);
    await service.skip("guild-1");
    expect(titles()).toEqual([null]);
  });
});

it("keeps the newest played tracks of each server", () => {
  const { history } = createHarness();
  for (let index = 0; index < 105; index += 1) {
    history.add("g", makeTrack(`t${index}`));
  }
  history.add("g", makeTrack("t50"));
  history.add("other", makeTrack("x"));
  const list = history.list("g");
  expect(list).toHaveLength(100);
  expect(list[0]!.trackId).toBe("t50");
  history.clear("g");
  expect(history.list("g")).toEqual([]);
  expect(history.list("other")).toHaveLength(1);
});

it("takes the language of a new server from its first user only", () => {
  const { settings } = createHarness();
  settings.suggestLanguage("g", "en-US");
  settings.suggestLanguage("g", "ja");
  expect(settings.getLanguage("g")).toBe("en");
  settings.setVolume("g", 40);
  expect([settings.getLanguage("g"), settings.getVolume("g"), settings.hasAutoplay("g")]).toEqual(["en", 40, false]);
});
