import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_QUEUED } from "../src/queue/music-service.js";
import { getStartTime } from "../src/utils/youtube-url.js";
import { context, createHarness, makeTrack, settle } from "./helpers.js";

const PLAYLIST = "https://www.youtube.com/playlist?list=abc";
const names = (count: number) => Array.from({ length: count }, (_, index) => `p${index}`);

afterEach(() => void vi.useRealTimers());

describe("bringing a queue back", () => {
  it("goes on where it was stopped", async () => {
    const { add, player, service, titles } = createHarness();
    await add("a");
    await add("b");
    await service.setRepeat("guild-1", () => "queue");
    player.position = 42_000;
    await service.stop("guild-1");
    expect(titles()).toEqual([null]);
    expect(service.canUndo("guild-1")).toBe(true);

    await service.undoStop(context);
    expect(titles()).toEqual(["a", "b"]);
    expect(player.startedAt.at(-1)).toBe(42_000);
    expect(service.canUndo("guild-1")).toBe(false);
  });

  it("also works after the bot was sent away, even when it was stopped first", async () => {
    const { add, player, service, titles } = createHarness();
    await add("a");
    await add("b");
    await service.stop("guild-1");
    await service.leave("guild-1");
    await service.undoStop(context);
    expect(player.connected).toBe(true);
    expect(titles()).toEqual(["a", "b"]);
  });

  it("is over when something else plays, or after ten minutes", async () => {
    vi.useFakeTimers();
    const { add, service } = createHarness();
    await add("a");
    await service.stop("guild-1");
    await add("b");
    expect(service.canUndo("guild-1")).toBe(false);

    const expired = vi.fn();
    service.on("undoExpired", expired);
    await service.stop("guild-1");
    vi.advanceTimersByTime(10 * 60_000);
    expect(expired).toHaveBeenCalledWith("guild-1");
    await expect(service.undoStop(context)).rejects.toThrow("NOTHING_TO_UNDO");
  });

  it("does not keep who asked for a track when that person deletes their data", async () => {
    const { add, service } = createHarness();
    await add("a");
    await service.stop("guild-1");
    await service.forgetRequester("user-1");
    await service.undoStop(context);
    expect(service.getQueue("guild-1").currentTrack?.requestedBy).not.toBe("user-1");
  });
});

describe("the size of the queue", () => {
  it("takes what fits and says how much did not", async () => {
    const { service } = createHarness();
    const many = names(MAX_QUEUED + 11).map((name) => makeTrack(name));
    expect(await service.enqueueTracks(context, many, "user-1")).toMatchObject({ trackCount: MAX_QUEUED + 1, leftOut: 10 });
    expect(service.getQueue("guild-1").upcomingTracks).toHaveLength(MAX_QUEUED);
    await expect(service.enqueueTrack(context, makeTrack("z"), "user-1")).rejects.toThrow("QUEUE_FULL");
  });

  it("stops loading a playlist when the queue is full", async () => {
    const { service, source } = createHarness();
    await service.enqueueTracks(context, names(MAX_QUEUED - 59).map((name) => makeTrack(name)), "user-1");
    source.playlist = names(100).map((name) => `q${name}`);
    expect(await service.enqueuePlaylist(context, PLAYLIST, "user-1")).toMatchObject({ trackCount: 60, leftOut: 40 });
    await settle();
    expect(service.getQueue("guild-1").upcomingTracks).toHaveLength(MAX_QUEUED);
    expect(service.getQueue("guild-1").upcomingTracks.at(-1)?.trackId).toBe("qp59");
  });
});

describe("skipping together", () => {
  it("skips one track when two people press at once", async () => {
    const { add, service, titles } = createHarness();
    for (const name of ["a", "b", "c"]) {
      await add(name);
    }
    await Promise.all([service.skip("guild-1"), service.skip("guild-1")]);
    expect(titles()).toEqual(["b", "c"]);
  });

  it("asks for more than half of the listeners when the server wants a vote", async () => {
    const { add, service, settings, titles } = createHarness();
    settings.setVoteSkip("guild-1", true);
    await add("a");
    await add("b");
    const listeners = ["user-1", "user-2", "user-3", "user-4"];
    expect(await service.voteSkip("guild-1", "user-2", listeners)).toEqual({ votes: 1, needed: 3 });
    expect(await service.voteSkip("guild-1", "user-2", listeners)).toEqual({ votes: 1, needed: 3 });
    expect(await service.voteSkip("guild-1", "user-3", listeners)).toEqual({ votes: 2, needed: 3 });
    expect(service.getSkipVote("guild-1")).toEqual({ votes: 2, needed: 3 });
    expect(titles()).toEqual(["a", "b"]);
    expect(await service.voteSkip("guild-1", "user-4", listeners)).toBeNull();
    expect(titles()).toEqual(["b"]);
    expect(service.getSkipVote("guild-1")).toBeNull();
  });

  it("needs no vote from the person who asked for the track, or without the setting", async () => {
    const { add, service, settings, titles } = createHarness();
    await add("a");
    await add("b");
    await add("c");
    expect(await service.voteSkip("guild-1", "user-9", ["user-1", "user-9"])).toBeNull();
    settings.setVoteSkip("guild-1", true);
    expect(await service.voteSkip("guild-1", "user-1", ["user-1", "user-2", "user-3"])).toBeNull();
    expect(titles()).toEqual(["c"]);
  });
});

describe("the sleep timer", () => {
  it("leaves after the chosen time and keeps the queue and the position", async () => {
    vi.useFakeTimers();
    const { add, player, service, titles } = createHarness();
    const asleep = vi.fn();
    service.on("fellAsleep", asleep);
    await add("a");
    await add("b");
    service.setSleepTimer("guild-1", "30");
    player.position = 70_000;
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(asleep).toHaveBeenCalledOnce();
    expect(player.connected).toBe(false);
    expect(titles()).toEqual([null, "a", "b"]);

    await service.resumeFromQueue(context);
    expect(player.startedAt.at(-1)).toBe(70_000);
    expect(service.getSleepTimer("guild-1")).toBeNull();
  });

  it("can wait for the end of the track", async () => {
    const { add, player, service, titles } = createHarness();
    await add("a");
    await add("b");
    service.setSleepTimer("guild-1", "track");
    player.emit("trackEnd", "guild-1", 120_000);
    await settle();
    expect(player.connected).toBe(false);
    expect(titles()).toEqual([null, "b"]);
  });

  it("ends when somebody stops the music or turns it off", async () => {
    vi.useFakeTimers();
    const { add, player, service } = createHarness();
    await add("a");
    service.setSleepTimer("guild-1", "15");
    await service.stop("guild-1");
    await add("b");
    service.setSleepTimer("guild-1", "15");
    service.setSleepTimer("guild-1", "off");
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(player.connected).toBe(true);
  });
});

describe("position and effects", () => {
  it("moves in steps and stays within the track", async () => {
    const { add, player, service } = createHarness();
    await add("a");
    player.position = 4000;
    expect(await service.seekBy("guild-1", -10_000)).toBe(0);
    expect(await service.seekBy("guild-1", 10_000)).toBe(10_000);
    player.position = 115_000;
    expect(await service.seekBy("guild-1", 10_000)).toBe(119_000);
  });

  it("applies an effect at once, and again when the bot comes back", async () => {
    const { add, player, service } = createHarness();
    await add("a");
    player.position = 9000;
    await service.setEffect("guild-1", "nightcore");
    expect(player.seeks).toEqual([9000]);
    await service.leave("guild-1");
    await add("b");
    expect(player.effects).toEqual(["nightcore", "nightcore"]);
  });

  it("tries a broken track again from where it broke", async () => {
    vi.useFakeTimers();
    const { add, player } = createHarness();
    await add("a");
    player.emit("trackFailed", "guild-1", 65_000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(player.startedAt).toEqual([0, 65_000]);
  });

  it("plays a track on when it was cut off, but only once at the same place", async () => {
    const { add, player, titles } = createHarness();
    await add("a");
    await add("b");
    player.emit("trackEnd", "guild-1", 60_000);
    await settle();
    expect(titles()).toEqual(["a", "b"]);
    expect(player.startedAt).toEqual([0, 60_000]);
    player.emit("trackEnd", "guild-1", 61_000);
    await settle();
    expect(titles()).toEqual(["b"]);
  });

  it("gives a track another chance after it played on for a while", async () => {
    const { add, player, titles } = createHarness();
    await add("a");
    player.emit("trackEnd", "guild-1", 20_000);
    await settle();
    player.emit("trackEnd", "guild-1", 70_000);
    await settle();
    expect(titles()).toEqual(["a"]);
    expect(player.startedAt).toEqual([0, 20_000, 70_000]);
  });

  it("starts at the time in a link", async () => {
    const { player, service } = createHarness();
    await service.enqueueUrl(context, "https://www.youtube.com/watch?t=1m5s&v=a", "user-1");
    expect(player.startedAt).toEqual([65_000]);
    expect(service.getQueue("guild-1").currentTrack?.startAtMs).toBeUndefined();
  });

  it.each([
    ["https://youtu.be/a?t=90", 90_000],
    ["https://youtu.be/a?t=1h2m3s", 3_723_000],
    ["https://www.youtube.com/watch?v=a&start=5", 5000],
    ["https://youtu.be/a", undefined],
    ["https://youtu.be/a?t=abc", undefined]
  ])("reads the time in %s", (url, expected) => {
    expect(getStartTime(url)).toBe(expected);
  });
});
