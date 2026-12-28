import type { ResolvedPlaylist, ResolvedTrack } from "../types/music.js";
import { parseUrl } from "../utils/youtube-url.js";
import type { PlaylistPage, TrackSource } from "./audio-backend.js";
import type { ResolverClient } from "./resolver-client.js";

/** Searches with Lavalink, which is faster, and gets the audio from resolver-service, which can open more videos. */
export class ResolverTrackSource implements TrackSource {
  constructor(
    private readonly client: Pick<ResolverClient, "search" | "resolveTrack" | "resolvePlaylist">,
    private readonly lavalink: TrackSource
  ) {}

  async resolve(query: string): Promise<ResolvedTrack[]> {
    if (!parseUrl(query)) {
      const results = await this.lavalink.resolve(query).catch(() => []);
      // Without this, Lavalink would open the videos itself.
      return results.length > 0
        ? results.map((track) => ({ ...track, encodedTrack: undefined }))
        : this.client.search(query);
    }

    const tracks = await this.client.resolveTrack(query);
    return tracks[0]?.playbackIdentifier ? tracks : this.lavalink.resolve(query);
  }

  resolvePlaylist(url: string, page: PlaylistPage): Promise<ResolvedPlaylist> {
    return this.client.resolvePlaylist(url, page);
  }
}
