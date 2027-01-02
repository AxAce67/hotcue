import { setTimeout as wait } from "node:timers/promises";
import type { ApplicationCommandOptionChoiceData } from "discord.js";
import type { TrackSource } from "../audio/audio-backend.js";
import { getMessages, type Messages } from "../i18n/messages.js";
import type { FavoritesRepository } from "../storage/favorites-repository.js";
import type { LanguageCode, ResolvedTrack } from "../types/music.js";
import { CachedLoader, ExpiringCache } from "../utils/expiring-cache.js";
import { truncate } from "../utils/format.js";
import { getStartTime, isYoutubeUrl, normalizeVideoUrl, parseUrl } from "../utils/youtube-url.js";
import { formatLength } from "./cards.js";

const MAX_CHOICES = 10;
const MAX_SAVED_CHOICES = 3;
const MAX_LABEL_LENGTH = 100;
const MAX_VALUE_LENGTH = 100;

/** Tracks to choose from while someone is still typing a command. */
export class Suggestions {
  private readonly searches = new CachedLoader<ResolvedTrack[]>(5 * 60_000, 500);
  private readonly offered = new ExpiringCache<ResolvedTrack>(15 * 60_000, 2000);
  private readonly newest = new Map<string, object>();

  constructor(
    /** Lavalink itself: the slower search of the resolver would only get in the way here. */
    private readonly source: Pick<TrackSource, "resolve">,
    private readonly favorites: FavoritesRepository,
    /** Waiting until the typing stops keeps the number of searches low. */
    private readonly typingPauseMs = 350,
    /** Discord drops answers after three seconds. */
    private readonly timeoutMs = 2000
  ) {}

  async find(userId: string, input: string, language: LanguageCode): Promise<ApplicationCommandOptionChoiceData<string>[]> {
    const query = input.trim();
    const text = getMessages(language);
    if (parseUrl(query)) {
      const value = shortenLink(query);
      return isYoutubeUrl(query) && value.length <= MAX_VALUE_LENGTH ? [{ name: text.suggestLink, value }] : [];
    }

    const saved = this.findSaved(userId, query);
    if (query.length < 2 || !(await this.isStillNewest(userId))) {
      return this.offer(saved, text);
    }

    const search = this.searches.load(query.toLowerCase(), () => this.source.resolve(query)).catch(() => []);
    const results = await Promise.race([search, wait(this.timeoutMs, [], { ref: false })]);
    return this.offer([...saved, ...results], text);
  }

  /** The details of a track that was offered, so that nobody has to wait for them again. */
  recall(url: string): ResolvedTrack | undefined {
    return this.offered.get(url);
  }

  private offer(tracks: ResolvedTrack[], text: Messages): ApplicationCommandOptionChoiceData<string>[] {
    const byUrl = new Map(tracks.map((track) => [normalizeVideoUrl(track.url), track]));
    return [...byUrl]
      .filter(([url]) => url.length <= MAX_VALUE_LENGTH)
      .slice(0, MAX_CHOICES)
      .map(([value, track]) => {
        // Without this, Lavalink would open the video itself.
        this.offered.set(value, { ...track, encodedTrack: undefined });
        return { name: label(track, text), value };
      });
  }

  private findSaved(userId: string, query: string): ResolvedTrack[] {
    const words = query.toLowerCase();
    return this.favorites
      .list(userId)
      .filter((track) => `${track.title} ${track.author ?? ""}`.toLowerCase().includes(words))
      .slice(0, query ? MAX_SAVED_CHOICES : MAX_CHOICES);
  }

  private async isStillNewest(userId: string): Promise<boolean> {
    const request = {};
    this.newest.set(userId, request);
    await wait(this.typingPauseMs);
    const isNewest = this.newest.get(userId) === request;
    if (isNewest) {
      this.newest.delete(userId);
    }
    return isNewest;
  }
}

/** Discord accepts choices of up to 100 characters, and shared links can be longer. */
function shortenLink(url: string): string {
  if (url.length <= MAX_VALUE_LENGTH) {
    return url;
  }
  const startAtMs = getStartTime(url);
  return normalizeVideoUrl(url) + (startAtMs ? `&t=${startAtMs / 1000}` : "");
}

function label(track: ResolvedTrack, text: Messages): string {
  const details = [track.author && truncate(track.author, 30), formatLength(track.durationMs, text)];
  const suffix = ` ・ ${details.filter(Boolean).join(" ・ ")}`;
  return truncate(track.title, MAX_LABEL_LENGTH - suffix.length) + suffix;
}
