import { afterEach, describe, expect, it, vi } from "vitest";
import { slashCommandDefinitions } from "../src/commands/definitions.js";
import { parseConfig } from "../src/config/env.js";
import { countHumanMembers } from "../src/events/idle-disconnect.js";
import { parsePrefixCommand } from "../src/events/messages.js";
import { CachedLoader, ExpiringCache } from "../src/utils/expiring-cache.js";
import { formatDuration, parsePosition, trackLink } from "../src/utils/format.js";
import { KeyedLock } from "../src/utils/keyed-lock.js";
import { shuffleInPlace } from "../src/utils/shuffle.js";
import {
  getVideoId,
  isMixUrl,
  isPlaylistUrl,
  isYoutubeUrl,
  normalizeVideoUrl,
  parseUrl
} from "../src/utils/youtube-url.js";
import { settle } from "./helpers.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("YouTube URLs", () => {
  it.each(["Re: song", "NieR:Automata", "youtube.com", "javascript:alert(1)"])("treats %s as search text", (text) => {
    expect(parseUrl(text)).toBeNull();
  });

  it.each(["http://127.0.0.1/", "https://youtube.com.evil.example/watch?v=a", "https://example.com/?u=youtube.com"])(
    "does not take %s for YouTube",
    (url) => {
      expect(isYoutubeUrl(url)).toBe(false);
      expect(isPlaylistUrl(`${url}&list=a`)).toBe(false);
    }
  );

  it.each([
    "https://youtu.be/abc?t=5",
    "https://www.youtube.com/watch?v=abc&list=RDabc",
    "https://m.youtube.com/shorts/abc",
    "https://www.youtube.com/live/abc",
    "https://music.youtube.com/watch?v=abc"
  ])("finds the video in %s", (url) => {
    expect(normalizeVideoUrl(url)).toBe("https://www.youtube.com/watch?v=abc");
  });

  it("tells playlists and mixes apart", () => {
    expect(getVideoId("https://www.youtube.com/playlist?list=PL1")).toBeNull();
    expect(isPlaylistUrl("https://www.youtube.com/playlist?list=PL1")).toBe(true);
    expect(isMixUrl("https://www.youtube.com/playlist?list=PL1")).toBe(false);
    expect(isMixUrl("https://www.youtube.com/watch?v=a&list=RDa")).toBe(true);
  });
});

describe("prefix commands", () => {
  it("splits the name and the rest", () => {
    expect(parsePrefixCommand("!Play  hello  world", "!")).toEqual({ command: "play", argument: "hello  world" });
  });

  it("ignores other messages", () => {
    expect(parsePrefixCommand("hello", "!")).toBeNull();
    expect(parsePrefixCommand("!!!", "!")).toBeNull();
    expect(parsePrefixCommand("!constructor", "!")).toBeNull();
  });
});

it("formats durations and links", () => {
  expect(formatDuration(75_000)).toBe("1:15");
  expect(formatDuration(3_725_000)).toBe("1:02:05");
  expect(trackLink({ title: "a [b] *c*", url: "https://x.example" })).toBe("[a \\[b\\] \\*c\\*](https://x.example)");
});

it.each([["90", 90_000], ["1:30", 90_000], ["1:02:03", 3_723_000], ["1:2", null], ["abc", null], ["-5", null], ["", null]])(
  "reads the position %j",
  (text, expected) => {
    expect(parsePosition(text)).toBe(expected);
  }
);

it("runs actions with one key in order and goes on after a failure", async () => {
  const lock = new KeyedLock();
  const order: number[] = [];
  const first = lock.run("a", async () => {
    await settle();
    order.push(1);
    throw new Error("failed");
  });
  const second = lock.run("a", async () => order.push(2));
  await expect(first).rejects.toThrow("failed");
  await second;
  expect(order).toEqual([1, 2]);
});

it("expires and limits cached values", () => {
  vi.useFakeTimers();
  const cache = new ExpiringCache<number>(1000, 2);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("c", 3);
  expect([cache.get("a"), cache.get("b"), cache.get("c")]).toEqual([undefined, 2, 3]);
  vi.advanceTimersByTime(1000);
  expect(cache.get("c")).toBeUndefined();
});

it("shares a running load and does not cache failures", async () => {
  const loader = new CachedLoader<number>(1000, 10);
  const load = vi.fn(async () => 1);
  await Promise.all([loader.load("a", load), loader.load("a", load)]);
  expect(load).toHaveBeenCalledOnce();

  await expect(loader.load("b", () => Promise.reject(new Error("no")))).rejects.toThrow("no");
  expect(await loader.load("b", async () => 2)).toBe(2);
});

it("ignores bots when counting listeners", () => {
  expect(countHumanMembers([{ user: { bot: true } }, { user: { bot: false } }])).toBe(1);
});

it("describes every command in both languages", () => {
  expect(slashCommandDefinitions).toHaveLength(22);
  for (const command of slashCommandDefinitions) {
    expect(command.description).toBeTruthy();
    expect(command.description_localizations?.["en-US"]).toBeTruthy();
  }
});

describe("settings", () => {
  const required = { DISCORD_TOKEN: "token", DISCORD_CLIENT_ID: "id", LAVALINK_PASSWORD: "secret" };

  it("fills in defaults, also for empty values", () => {
    expect(parseConfig({ ...required, RESOLVER_ENABLED: "", LAVALINK_PORT: " " })).toMatchObject({
      RESOLVER_ENABLED: false,
      LAVALINK_PORT: 2333
    });
  });

  it("names what is missing", () => {
    expect(() => parseConfig({ ...required, LAVALINK_PASSWORD: "" })).toThrow("LAVALINK_PASSWORD");
  });
});

it("always changes the order when it shuffles", () => {
  for (let round = 0; round < 50; round += 1) {
    expect(shuffleInPlace([1, 2])).toEqual([2, 1]);
  }
  expect(shuffleInPlace([1])).toEqual([1]);
  expect(shuffleInPlace(["a", "a"])).toEqual(["a", "a"]);
});
