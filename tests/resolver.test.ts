import { afterEach, describe, expect, it, vi } from "vitest";
import { ResolverClient } from "../src/audio/resolver-client.js";
import { ResolverTrackSource } from "../src/audio/resolver-track-source.js";
import { FakeSource } from "./helpers.js";

const remoteTrack = {
  trackId: "youtube:a",
  title: "A",
  url: "https://www.youtube.com/watch?v=a",
  durationMs: 1000,
  playbackUrl: null,
  artworkUrl: null
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ResolverClient", () => {
  const client = new ResolverClient("http://127.0.0.1:8080", 1000);
  const respond = (body: unknown, status = 200) => {
    const request = vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", request);
    return request;
  };

  it("maps tracks", async () => {
    respond({ tracks: [{ ...remoteTrack, playbackUrl: "http://stream" }] });
    expect(await client.search("a")).toEqual([
      expect.objectContaining({ trackId: "youtube:a", playbackIdentifier: "http://stream", artworkUrl: undefined })
    ]);
  });

  it("asks for one page of a playlist", async () => {
    const request = respond({ tracks: [remoteTrack], totalCount: 60, nextOffset: 50 });
    expect(await client.resolvePlaylist("https://list", { offset: 25, limit: 25 })).toMatchObject({
      totalCount: 60,
      nextOffset: 50
    });
    expect(request).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ body: JSON.stringify({ url: "https://list", offset: 25, limit: 25 }) })
    );
  });

  it.each([
    [{ error: { code: "TRACK_NOT_FOUND" } }, 404, "TRACK_NOT_FOUND"],
    [{ error: { code: "TIMEOUT" } }, 504, "RESOLVER_UNAVAILABLE"],
    ["<html>", 502, "RESOLVER_UPSTREAM_FAILED"],
    [{ tracks: "no" }, 200, "RESOLVER_BAD_RESPONSE"]
  ])("turns %j into an error for the user", async (body, status, code) => {
    respond(body, status);
    await expect(client.search("a")).rejects.toMatchObject({ code });
  });

  it("reports a service that cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("fetch failed"))));
    await expect(client.search("a")).rejects.toMatchObject({ code: "RESOLVER_UNAVAILABLE" });
  });
});

describe("ResolverTrackSource", () => {
  const create = (track: { playbackIdentifier?: string }) => {
    const lavalink = new FakeSource();
    const tracks = [{ trackId: "a", title: "A", url: remoteTrack.url, durationMs: 1000, ...track }];
    const client = {
      search: vi.fn(async () => tracks),
      resolveTrack: vi.fn(async () => tracks),
      resolvePlaylist: vi.fn(async () => ({ tracks, totalCount: 1 }))
    };
    return { lavalink, client, source: new ResolverTrackSource(client, lavalink) };
  };

  it("searches with Lavalink and leaves the audio to the resolver", async () => {
    const { source, client, lavalink } = create({});
    const [track] = await source.resolve("Re: song");
    expect(lavalink.resolved).toEqual(["Re: song"]);
    expect(track).toMatchObject({ title: expect.any(String), encodedTrack: undefined });
    expect(client.search).not.toHaveBeenCalled();
    expect(client.resolveTrack).not.toHaveBeenCalled();
  });

  it("searches with the resolver when Lavalink cannot", async () => {
    const { source, client, lavalink } = create({});
    vi.spyOn(lavalink, "resolve").mockRejectedValue(new Error("down"));
    expect(await source.resolve("song")).toHaveLength(1);
    expect(client.search).toHaveBeenCalledOnce();
  });

  it("uses the stream of the resolver", async () => {
    const { source, lavalink } = create({ playbackIdentifier: "http://stream" });
    expect((await source.resolve(remoteTrack.url))[0]?.playbackIdentifier).toBe("http://stream");
    expect(lavalink.resolved).toEqual([]);
  });

  it("falls back to Lavalink when there is no stream", async () => {
    const { source } = create({});
    expect((await source.resolve(remoteTrack.url))[0]?.encodedTrack).toBe("encoded-a");
  });
});
