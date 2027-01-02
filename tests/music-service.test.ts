import { afterEach, describe, expect, it, vi } from "vitest";
import { context, createHarness, makeTrack, settle } from "./helpers.js";

const PLAYLIST = "https://www.youtube.com/playlist?list=abc";
const names = (count: number) => Array.from({ length: count }, (_, index) => `p${index}`);

afterEach(() => {
  vi.useRealTimers();
});

describe("adding tracks", () => {
  it("plays the first track at once and queues the second", async () => {
    const { add, player, titles } = createHarness();

    expect((await add("a")).startedPlayback).toBe(true);
    expect((await add("b")).startedPlayback).toBe(false);

    expect(titles()).toEqual(["a", "b"]);
    expect(player.played).toEqual(["a"]);
    expect(player.joins).toHaveLength(1);
  });

  it("looks the same URL up only once", async () => {
    const { add, service, source } = createHarness();
    await add("a");
    await service.stop("guild-1");
    await add("a");
    expect(source.resolved).toHaveLength(1);
  });

  it("counts plays and different tracks", async () => {
    const { add, service, stats } = createHarness();
    await add("a");
    await add("b");
    await service.skip("guild-1");
    await add("a");
    await service.skip("guild-1");
    expect(stats.getStats()).toEqual({ totalPlayCount: 3, uniqueTrackCount: 2 });
  });

  it("retries a track that does not start", async () => {
    const { add, player, titles } = createHarness();
    player.failures.set("a", 1);
    await add("a");
    expect(titles()).toEqual(["a"]);
    expect(player.played).toEqual(["a"]);
  });

  it("reports a track that never starts and leaves the queue empty", async () => {
    const { add, player, titles } = createHarness();
    player.failures.set("a", 9);
    await expect(add("a")).rejects.toThrow("cannot play");
    expect(titles()).toEqual([null]);
  });
});

describe("playlists", () => {
  it("loads long playlists in the background, in order", async () => {
    const { service, source, titles } = createHarness();
    source.playlist = names(100);
    const result = await service.enqueuePlaylist(context, PLAYLIST, "user-1");
    await settle();
    expect(result).toMatchObject({ trackCount: 100, startedPlayback: true });
    expect(titles()).toEqual(names(100));
  });

  it("keeps the order when tracks are added and skipped while it loads", async () => {
    const { add, service, source, titles } = createHarness();
    source.playlist = names(60);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const original = source.resolvePlaylist.bind(source);
    source.resolvePlaylist = async (url, page) => {
      if (page.offset > 0) {
        await gate;
      }
      return original(url, page);
    };

    await service.enqueuePlaylist(context, PLAYLIST, "user-1");
    await add("later");
    await service.skip("guild-1");
    release();
    await settle();

    expect(titles()).toEqual([...names(60).slice(1), "later"]);
  });

  it("stops loading when playback is stopped", async () => {
    const { service, source, titles } = createHarness();
    source.playlist = names(100);
    await service.enqueuePlaylist(context, PLAYLIST, "user-1");
    await service.stop("guild-1");
    await settle();
    expect(titles()).toEqual([null]);
  });

  it("resolves the next tracks ahead of time", async () => {
    const { service, source } = createHarness();
    source.playlist = names(3);
    await service.enqueuePlaylist(context, PLAYLIST, "user-1");
    await settle();
    const before = source.resolved.length;
    await service.skip("guild-1");
    expect(before).toBe(3);
    expect(source.resolved).toHaveLength(3);
  });

  it("skips tracks that cannot be played", async () => {
    const { service, source, player, titles } = createHarness();
    source.playlist = names(3);
    player.failures.set("p0", 2);
    await service.enqueuePlaylist(context, PLAYLIST, "user-1");
    expect(titles()).toEqual(["p1", "p2"]);
  });
});

describe("moving through the queue", () => {
  it("plays on after a track ends", async () => {
    const { add, player, titles } = createHarness();
    await add("a");
    await add("b");
    player.emit("trackEnd", "guild-1", 120_000);
    await settle();
    expect(titles()).toEqual(["b"]);
  });

  it("still advances after the queue ran empty once", async () => {
    const { add, player, titles } = createHarness();
    await add("a");
    player.emit("trackEnd", "guild-1", 120_000);
    await settle();
    expect(titles()).toEqual([null]);

    await add("b");
    await add("c");
    player.emit("trackEnd", "guild-1", 120_000);
    await settle();
    expect(titles()).toEqual(["c"]);
  });

  it("does not skip twice when a track ends during a skip", async () => {
    const { add, player, service, titles } = createHarness();
    await add("a");
    await add("b");
    await add("c");
    const skipping = service.skip("guild-1");
    player.emit("trackEnd", "guild-1", 120_000);
    await skipping;
    await settle();
    expect(titles()).toEqual(["b", "c"]);
  });

  it("repeats a track, and a skip turns repeat off", async () => {
    const { add, player, service, titles } = createHarness();
    await add("a");
    await add("b");
    await service.cycleRepeat("guild-1");
    player.emit("trackEnd", "guild-1", 120_000);
    await settle();
    expect(player.played).toEqual(["a", "a"]);

    await service.skip("guild-1");
    expect(titles()).toEqual(["b"]);
    expect(service.getQueue("guild-1").repeatMode).toBe("off");
  });

  it("retries a track that fails while playing, then moves on", async () => {
    vi.useFakeTimers();
    const { add, player, service, titles } = createHarness();
    const unplayable = vi.fn();
    service.on("trackUnplayable", (_guildId, track) => unplayable(track.title));
    await add("a");
    await add("b");

    player.emit("trackFailed", "guild-1", 0);
    await vi.advanceTimersByTimeAsync(1600);
    expect(player.played).toEqual(["a", "a"]);
    expect(unplayable).not.toHaveBeenCalled();

    player.emit("trackFailed", "guild-1", 0);
    await vi.advanceTimersByTimeAsync(1600);
    expect(titles()).toEqual(["b"]);
    expect(unplayable).toHaveBeenCalledExactlyOnceWith("Track a");
  });

  it("reports the end of the queue", async () => {
    const { add, player, service } = createHarness();
    const ended = vi.fn();
    service.on("queueEnded", ended);
    await add("a");
    player.emit("trackEnd", "guild-1", 120_000);
    await settle();
    expect(ended).toHaveBeenCalledOnce();
  });
});

describe("going back and repeating the queue", () => {
  it("goes back to the track before and then plays on", async () => {
    const { add, service, titles } = createHarness();
    for (const name of ["a", "b", "c"]) {
      await add(name);
    }
    expect(service.hasPrevious("guild-1")).toBe(false);
    await service.skip("guild-1");
    await service.previous(context);
    expect(titles()).toEqual(["a", "b", "c"]);
    await expect(service.previous(context)).rejects.toThrow("NO_PREVIOUS_TRACK");
  });

  it("goes back after the queue has ended", async () => {
    const { add, service, titles } = createHarness();
    await add("a");
    await service.skip("guild-1");
    await service.previous(context);
    expect(titles()).toEqual(["a"]);
  });

  it("repeats the whole queue without doubling tracks", async () => {
    const { add, service, titles } = createHarness();
    await add("a");
    await add("b");
    await service.cycleRepeat("guild-1");
    await service.cycleRepeat("guild-1");
    await service.skip("guild-1");
    expect(titles()).toEqual(["b", "a"]);
    await service.previous(context);
    expect(titles()).toEqual(["a", "b"]);
    expect((await service.cycleRepeat("guild-1")).repeatMode).toBe("off");
  });

  it("drops a broken track from a repeating queue", async () => {
    vi.useFakeTimers();
    const { add, player, service, titles } = createHarness();
    await add("a");
    await add("b");
    await service.cycleRepeat("guild-1");
    await service.cycleRepeat("guild-1");
    for (let attempt = 0; attempt < 2; attempt += 1) {
      player.emit("trackFailed", "guild-1", 0);
      await vi.advanceTimersByTimeAsync(1600);
    }
    expect(titles()).toEqual(["b"]);
  });
});

describe("controls", () => {
  it("puts tracks right after the current one", async () => {
    const { add, service, titles } = createHarness();
    for (const name of ["a", "b", "c"]) {
      await add(name);
    }
    await service.enqueueTrack(context, makeTrack("x"), "user-1", "next");
    expect(titles()).toEqual(["a", "x", "b", "c"]);
    await service.moveToFront("guild-1", 2, "c");
    expect(titles()).toEqual(["a", "c", "x", "b"]);
  });

  it("keeps the volume for the next session", async () => {
    const { add, player, service } = createHarness();
    await add("a");
    expect(await service.setVolume("guild-1", 40)).toBe(40);
    await service.leave("guild-1");
    player.volume = 100;
    await add("a");
    expect(player.volume).toBe(40);
  });

  it("seeks only inside the track", async () => {
    const { add, player, service } = createHarness();
    await add("a");
    await service.seek("guild-1", 60_000);
    await expect(service.seek("guild-1", 120_000)).rejects.toThrow("SEEK_TOO_FAR");
    expect(player.seeks).toEqual([60_000]);
  });

  it("pauses and resumes", async () => {
    const { add, service } = createHarness();
    await add("a");
    expect((await service.togglePause("guild-1")).isPaused).toBe(true);
    expect((await service.togglePause("guild-1")).isPaused).toBe(false);
  });

  it("shuffles only the upcoming tracks", async () => {
    const { add, service, titles } = createHarness();
    for (const name of ["a", "b", "c", "d"]) {
      await add(name);
    }
    await service.shuffle("guild-1");
    expect(titles()[0]).toBe("a");
    expect(titles().slice(1).sort()).toEqual(["b", "c", "d"]);
  });

  it("does not remove another track when the queue has moved on", async () => {
    const { add, service, titles } = createHarness();
    for (const name of ["a", "b", "c"]) {
      await add(name);
    }
    await service.skip("guild-1");
    await expect(service.removeUpcoming("guild-1", 0, "b")).rejects.toThrow("QUEUE_INDEX_INVALID");
    await service.removeUpcoming("guild-1", 0, "c");
    expect(titles()).toEqual(["b"]);
  });

  it("only lets people in the same voice channel take control", async () => {
    const { add, service, player } = createHarness();
    expect(() => service.requireVoiceAccess("guild-1", null)).toThrow("VOICE_REQUIRED");
    await add("a");
    expect(() => service.requireVoiceAccess("guild-1", "voice-2")).toThrow("VOICE_MISMATCH");

    player.emit("voiceMoved", "guild-1", "voice-2");
    await settle();
    expect(service.requireVoiceAccess("guild-1", "voice-2")).toBe("voice-2");
  });
});

describe("leaving", () => {
  it("keeps the queue on an idle disconnect and resumes from it", async () => {
    const { add, player, service, titles } = createHarness();
    await add("a");
    await add("b");
    await service.disconnectKeepingQueue("guild-1");
    expect(titles()).toEqual([null, "a", "b"]);
    expect(player.connected).toBe(false);

    await service.resumeFromQueue(context);
    expect(titles()).toEqual(["a", "b"]);
    expect(player.connected).toBe(true);
  });

  it("keeps the queue when someone disconnects the bot", async () => {
    const { add, player, titles } = createHarness();
    await add("a");
    player.connected = false;
    player.emit("voiceDisconnected", "guild-1", 0);
    await settle();
    expect(titles()).toEqual([null, "a"]);
  });

  it("plays again when a track is added right after a disconnect", async () => {
    const { add, player, titles } = createHarness();
    await add("a");
    player.connected = false;
    await add("b");
    expect(player.played).toEqual(["a", "b"]);
    expect(titles()).toEqual(["b", "a"]);
  });

  it("forgets the queue on leave", async () => {
    const { add, service, queues } = createHarness();
    await add("a");
    await service.leave("guild-1");
    expect(queues.listGuildIds()).toEqual([]);
  });
});

it("does not store stream URLs in the queue", async () => {
  const { service, queues, source, player } = createHarness();
  source.resolve = async () => [makeTrack("a", { playbackIdentifier: "http://resolver/stream/1" })];
  await service.enqueueUrl(context, "https://youtu.be/a", "user-1");
  expect(player.played).toEqual(["http://resolver/stream/1"]);
  expect(queues.load("guild-1").currentTrack?.playbackIdentifier).toBeUndefined();
});
