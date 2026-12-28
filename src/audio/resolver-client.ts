import { z } from "zod";
import { MusicBotError, toMessage } from "../errors.js";
import type { ErrorCode } from "../i18n/error-messages.js";
import type { ResolvedPlaylist, ResolvedTrack } from "../types/music.js";
import type { PlaylistPage } from "./audio-backend.js";

const trackSchema = z
  .object({
    trackId: z.string(),
    title: z.string(),
    author: z.string().nullish(),
    url: z.string(),
    playbackUrl: z.string().nullish(),
    durationMs: z.number(),
    artworkUrl: z.string().nullish()
  })
  .transform(
    ({ playbackUrl, artworkUrl, author, ...track }): ResolvedTrack => ({
      ...track,
      author: author ?? undefined,
      artworkUrl: artworkUrl ?? undefined,
      playbackIdentifier: playbackUrl ?? undefined
    })
  );

const tracksSchema = z.object({ tracks: z.array(trackSchema) });
const playlistSchema = tracksSchema.extend({
  totalCount: z.number().nonnegative(),
  nextOffset: z.number().nullish().transform((offset) => offset ?? undefined)
});
const errorSchema = z.object({ error: z.object({ code: z.string() }) });

const ERROR_CODES: Record<string, ErrorCode> = {
  TRACK_NOT_FOUND: "TRACK_NOT_FOUND",
  PLAYLIST_NOT_FOUND: "PLAYLIST_NOT_FOUND",
  TIMEOUT: "RESOLVER_UNAVAILABLE",
  BAD_REQUEST: "TRACK_RESOLVE_FAILED"
};

/** Talks to resolver-service. */
export class ResolverClient {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs: number
  ) {}

  async isHealthy(): Promise<boolean> {
    const response = await fetch(new URL("/health", this.baseUrl), { signal: AbortSignal.timeout(5000) });
    return response.ok;
  }

  async search(query: string, limit = 10): Promise<ResolvedTrack[]> {
    return (await this.post("/v1/search", { query, limit }, tracksSchema)).tracks;
  }

  async resolveTrack(url: string): Promise<ResolvedTrack[]> {
    return (await this.post("/v1/resolve", { url }, tracksSchema)).tracks;
  }

  async resolvePlaylist(url: string, page: PlaylistPage): Promise<ResolvedPlaylist> {
    return this.post("/v1/resolve-playlist", { url, ...page }, playlistSchema);
  }

  private async post<T>(pathname: string, body: object, schema: z.ZodType<T>): Promise<T> {
    let response: Response;
    let payload: unknown;
    try {
      response = await fetch(new URL(pathname, this.baseUrl), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs)
      });
      payload = await response.json().catch((error) => {
        if (error instanceof SyntaxError) {
          return null;
        }
        throw error;
      });
    } catch (error) {
      throw new MusicBotError("RESOLVER_UNAVAILABLE", toMessage(error), { cause: error });
    }

    if (!response.ok) {
      const code = errorSchema.safeParse(payload).data?.error.code ?? "";
      throw new MusicBotError(ERROR_CODES[code] ?? "RESOLVER_UPSTREAM_FAILED", `HTTP ${response.status} ${code}`);
    }

    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      throw new MusicBotError("RESOLVER_BAD_RESPONSE", z.prettifyError(parsed.error));
    }
    return parsed.data;
  }
}
