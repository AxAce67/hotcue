import { ButtonStyle } from "discord.js";
import { MusicBotError } from "../errors.js";
import { MAX_FAVORITES, type FavoritesRepository } from "../storage/favorites-repository.js";
import type { HistoryRepository } from "../storage/history-repository.js";
import type { ResolvedTrack } from "../types/music.js";
import type { TrackList } from "./track-list-viewer.js";

/** Returns whether the track is a favorite now. */
export function toggleFavorite(favorites: FavoritesRepository, userId: string, track: ResolvedTrack): boolean {
  if (favorites.has(userId, track.url)) {
    favorites.remove(userId, track.url);
    return false;
  }
  if (!favorites.add(userId, track)) {
    throw new MusicBotError("FAVORITES_FULL", String(MAX_FAVORITES));
  }
  return true;
}

export function favoritesList(favorites: FavoritesRepository): TrackList {
  return {
    id: "favorites",
    canPlayAll: true,
    text: (messages) => messages.favorites,
    load: ({ ownerId }) => favorites.list(ownerId),
    action: (_session, _track, text) => ({ label: text.favoritesRemove, style: ButtonStyle.Danger }),
    act: ({ ownerId }, track) => favorites.remove(ownerId, track.url)
  };
}

export function historyList(history: HistoryRepository, favorites: FavoritesRepository): TrackList {
  return {
    id: "history",
    canPlayAll: false,
    text: (messages) => messages.history,
    load: ({ guildId }) => history.list(guildId),
    action: ({ ownerId }, track, text) =>
      favorites.has(ownerId, track.url)
        ? { label: text.historyUnlike, style: ButtonStyle.Secondary }
        : { label: text.historyLike, style: ButtonStyle.Secondary },
    act: ({ ownerId }, track) => {
      toggleFavorite(favorites, ownerId, track);
    }
  };
}
