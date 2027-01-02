import { expect, it, vi } from "vitest";
import { Suggestions } from "../src/ui/suggestions.js";
import type { ResolvedTrack } from "../src/types/music.js";
import { createHarness, makeTrack } from "./helpers.js";

function create(resolve: (query: string) => Promise<ResolvedTrack[]>) {
  const { favorites } = createHarness();
  const search = vi.fn(resolve);
  return { favorites, search, suggestions: new Suggestions({ resolve: search }, favorites, 10, 50) };
}

it("offers matching favorites first and lists each video once", async () => {
  const { favorites, suggestions } = create(async () => [makeTrack("b"), makeTrack("a", { author: "Artist" })]);
  favorites.add("user-1", makeTrack("a", { author: "Artist" }));
  favorites.add("user-1", makeTrack("z", { title: "Something else" }));
  expect(await suggestions.find("user-1", " track ", "en")).toEqual([
    { name: "Track a ・ Artist ・ 2:00", value: makeTrack("a").url },
    { name: "Track b ・ 2:00", value: makeTrack("b").url }
  ]);
});

it("searches only once the typing stops", async () => {
  const { search, suggestions } = create(async () => [makeTrack("a")]);
  await Promise.all(["so", "son", "song"].map((text) => suggestions.find("user-1", text, "ja")));
  expect(search.mock.calls).toEqual([["song"]]);
});

it("does not search for nothing or for a URL", async () => {
  const { favorites, search, suggestions } = create(async () => []);
  favorites.add("user-1", makeTrack("a"));
  expect(await suggestions.find("user-1", "", "ja")).toHaveLength(1);
  expect(await suggestions.find("user-1", "https://example.com/a", "ja")).toEqual([]);
  expect(await suggestions.find("user-1", "https://youtu.be/a?t=5", "ja")).toEqual([
    { name: "▶ このリンクを流す", value: "https://youtu.be/a?t=5" }
  ]);
  expect(search).not.toHaveBeenCalled();
});

it("shortens a long link, but keeps where it starts", async () => {
  const { suggestions } = create(async () => []);
  const url = `https://www.youtube.com/watch?v=abc&t=1m5s&list=${"x".repeat(100)}`;
  expect(await suggestions.find("user-1", url, "en")).toEqual([
    { name: "▶ Play this link", value: "https://www.youtube.com/watch?v=abc&t=65" }
  ]);
});

it("answers in time when the search is slow or fails", async () => {
  const slow = create(() => new Promise(() => undefined));
  expect(await slow.suggestions.find("user-1", "song", "ja")).toEqual([]);
  const broken = create(async () => Promise.reject(new Error("down")));
  expect(await broken.suggestions.find("user-1", "song", "ja")).toEqual([]);
});

it("keeps labels within the limit of Discord", async () => {
  const { suggestions } = create(async () => [makeTrack("a", { title: "長".repeat(200), author: "名".repeat(80) })]);
  const [choice] = await suggestions.find("user-1", "song", "ja");
  expect(choice!.name.length).toBeLessThanOrEqual(100);
  expect(choice!.name).toMatch(/2:00$/);
});

it("remembers what it offered, without the version that only Lavalink can open", async () => {
  const { suggestions } = create(async () => [makeTrack("a", { encodedTrack: "encoded" })]);
  await suggestions.find("user-1", "song", "ja");
  expect(suggestions.recall(makeTrack("a").url)).toMatchObject({ title: "Track a", encodedTrack: undefined });
  expect(suggestions.recall(makeTrack("b").url)).toBeUndefined();
});
