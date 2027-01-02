import { EventEmitter } from "node:events";
import pino from "pino";
import type {
  AudioPlayer,
  AudioPlayerEvents,
  JoinRequest,
  PlayableTrack,
  PlaylistPage,
  TrackSource
} from "../src/audio/audio-backend.js";
import { MusicService } from "../src/queue/music-service.js";
import { TrackResolver } from "../src/queue/track-resolver.js";
import { createDatabase } from "../src/storage/database.js";
import { FavoritesRepository } from "../src/storage/favorites-repository.js";
import { HistoryRepository } from "../src/storage/history-repository.js";
import { QueueRepository } from "../src/storage/queue-repository.js";
import { SettingsRepository } from "../src/storage/settings-repository.js";
import { StatsRepository } from "../src/storage/stats-repository.js";
import type { Effect, QueueTrack, ResolvedPlaylist, ResolvedTrack } from "../src/types/music.js";

export const silent = pino({ enabled: false });
export const context = { guildId: "guild-1", voiceChannelId: "voice-1", textChannelId: "text-1", shardId: 0 };
export const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

export function makeTrack(name: string, extra: Partial<QueueTrack> = {}): QueueTrack {
  return {
    trackId: name,
    title: `Track ${name}`,
    url: `https://www.youtube.com/watch?v=${name}`,
    durationMs: 120_000,
    requestedBy: "user-1",
    ...extra
  };
}

export class FakeSource implements TrackSource {
  readonly resolved: string[] = [];
  playlist: string[] = [];

  async resolve(query: string): Promise<ResolvedTrack[]> {
    this.resolved.push(query);
    const name = query.split("=").at(-1)!;
    return [{ ...makeTrack(name), encodedTrack: `encoded-${name}` }];
  }

  async resolvePlaylist(_url: string, { offset, limit }: PlaylistPage): Promise<ResolvedPlaylist> {
    const end = offset + limit;
    return {
      tracks: this.playlist.slice(offset, end).map((name) => makeTrack(name)),
      totalCount: this.playlist.length,
      nextOffset: end < this.playlist.length ? end : undefined
    };
  }
}

export class FakePlayer extends EventEmitter<AudioPlayerEvents> implements AudioPlayer {
  readonly played: string[] = [];
  readonly joins: JoinRequest[] = [];
  readonly failures = new Map<string, number>();
  connected = false;
  stops = 0;

  hasConnection(): boolean {
    return this.connected;
  }
  getConnectedGuildIds(): string[] {
    return this.connected ? ["guild-1"] : [];
  }
  async join(request: JoinRequest): Promise<void> {
    this.joins.push(request);
    this.connected = true;
  }
  async leave(): Promise<void> {
    this.connected = false;
  }
  async play(_guildId: string, track: PlayableTrack): Promise<void> {
    const name = (track.encodedTrack ?? track.playbackIdentifier ?? "").replace("encoded-", "");
    const failures = this.failures.get(name) ?? 0;
    if (failures > 0) {
      this.failures.set(name, failures - 1);
      throw new Error("cannot play");
    }
    this.played.push(name);
    this.position = track.startAtMs ?? 0;
    this.startedAt.push(this.position);
  }
  volume = 100;
  position = 0;
  readonly seeks: number[] = [];
  readonly startedAt: number[] = [];
  readonly effects: Effect[] = [];

  async setPaused(): Promise<void> {}
  async setVolume(_guildId: string, volume: number): Promise<void> {
    this.volume = volume;
  }
  async seek(_guildId: string, positionMs: number): Promise<void> {
    this.seeks.push(positionMs);
    this.position = positionMs;
  }
  async stop(): Promise<void> {
    this.stops += 1;
  }
  getPosition(): number {
    return this.position;
  }
  async setEffect(_guildId: string, effect: Effect): Promise<void> {
    this.effects.push(effect);
  }
}

export function createHarness() {
  const database = createDatabase(":memory:");
  const queues = new QueueRepository(database);
  const stats = new StatsRepository(database);
  const settings = new SettingsRepository(database);
  const favorites = new FavoritesRepository(database);
  const history = new HistoryRepository(database);
  const player = new FakePlayer();
  const source = new FakeSource();
  const service = new MusicService(queues, stats, settings, history, player, new TrackResolver(source, silent), silent);
  const add = (name: string) => service.enqueueUrl(context, `https://www.youtube.com/watch?v=${name}`, "user-1");
  const titles = () => {
    const { currentTrack, upcomingTracks } = service.getQueue("guild-1");
    return [currentTrack?.trackId ?? null, ...upcomingTracks.map((track) => track.trackId)];
  };
  return { database, queues, stats, settings, favorites, history, player, source, service, add, titles };
}
