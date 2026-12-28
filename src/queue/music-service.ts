import { EventEmitter } from "node:events";
import type pino from "pino";
import type { AudioPlayer } from "../audio/audio-backend.js";
import { MusicBotError } from "../errors.js";
import type { HistoryRepository } from "../storage/history-repository.js";
import type { QueueRepository } from "../storage/queue-repository.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import type { StatsRepository } from "../storage/stats-repository.js";
import { UNNAMED_REQUESTER, type GuildQueueState, type QueueTrack, type RepeatMode, type ResolvedTrack } from "../types/music.js";
import { KeyedLock } from "../utils/keyed-lock.js";
import { Autoplay } from "./autoplay.js";
import { PlaylistLoads, type PlaylistLoad } from "./playlist-loads.js";
import type { TrackResolver } from "./track-resolver.js";
import { shuffleInPlace } from "../utils/shuffle.js";

const PREFETCH_COUNT = 3;
const FIRST_PLAYLIST_PAGE = 25;
const NEXT_PLAYLIST_PAGE = 50;
const FAILURE_RETRY_DELAY_MS = 1500;
const MAX_HISTORY = 50;
const AUTOPLAY_ATTEMPTS = 3;
const NEXT_REPEAT_MODE = { off: "track", track: "queue", queue: "off" } as const;

export interface JoinContext {
  guildId: string;
  voiceChannelId: string;
  textChannelId: string;
  shardId: number;
}

export type QueuePosition = "next" | "end";

export interface EnqueueResult {
  track: QueueTrack;
  trackCount: number;
  startedPlayback: boolean;
}

interface MusicServiceEvents {
  trackAdvanced: [guildId: string];
  queueEnded: [guildId: string];
  trackUnplayable: [guildId: string, track: QueueTrack];
  trackFinished: [guildId: string];
  disconnected: [guildId: string];
}

export class MusicService extends EventEmitter<MusicServiceEvents> {
  private readonly lock = new KeyedLock();
  private readonly playlistLoads = new PlaylistLoads();
  private readonly failureTimers = new Map<string, NodeJS.Timeout>();
  private readonly retriedTracks = new Map<string, string>();
  private readonly autoplay: Autoplay;
  /** Played tracks, newest last. Only kept while the bot runs. */
  private readonly history = new Map<string, QueueTrack[]>();
  /** Changes with every start and stop, so that late events of an older track can be told apart. */
  private readonly playbackIds = new Map<string, number>();

  constructor(
    private readonly queues: QueueRepository,
    private readonly stats: StatsRepository,
    private readonly settings: SettingsRepository,
    private readonly playHistory: HistoryRepository,
    private readonly player: AudioPlayer,
    private readonly tracks: TrackResolver,
    private readonly logger: pino.Logger
  ) {
    super();
    this.autoplay = new Autoplay(tracks, logger);
    player.on("trackEnd", (guildId) => this.onTrackEnd(guildId));
    player.on("trackFailed", (guildId) => this.onTrackFailed(guildId));
    player.on("voiceDisconnected", (guildId) => this.onVoiceDisconnected(guildId));
    player.on("voiceMoved", (guildId, voiceChannelId) => {
      this.runInBackground(guildId, "follow the voice channel", async () => {
        this.queues.save({ ...this.queues.load(guildId), voiceChannelId });
      });
    });
  }

  getQueue(guildId: string): GuildQueueState {
    return this.queues.load(guildId);
  }

  getPlaybackPosition(guildId: string): number {
    return this.player.getPosition(guildId);
  }

  getConnectedGuildIds(): string[] {
    return this.player.getConnectedGuildIds();
  }

  listGuildIds(): string[] {
    return this.queues.listGuildIds();
  }

  /** Keeps the tracks that somebody asked for, but not who it was. Returns the servers where this changed something. */
  async forgetRequester(userId: string): Promise<string[]> {
    const forget = (track: QueueTrack) => (track.requestedBy === userId ? { ...track, requestedBy: UNNAMED_REQUESTER } : track);
    for (const [guildId, played] of this.history) {
      this.history.set(guildId, played.map(forget));
    }
    const changed = this.queues.listGuildIdsWithRequester(userId);
    await Promise.all(
      changed.map((guildId) =>
        this.lock.run(guildId, async () => {
          const state = this.getQueue(guildId);
          this.queues.save({
            ...state,
            currentTrack: state.currentTrack && forget(state.currentTrack),
            upcomingTracks: state.upcomingTracks.map(forget)
          });
        })
      )
    );
    return changed;
  }

  /** Only people in the bot's voice channel may control it. */
  requireVoiceAccess(guildId: string, voiceChannelId: string | null): string {
    if (!voiceChannelId) {
      throw new MusicBotError("VOICE_REQUIRED");
    }
    if (this.player.hasConnection(guildId) && this.getQueue(guildId).voiceChannelId !== voiceChannelId) {
      throw new MusicBotError("VOICE_MISMATCH");
    }
    return voiceChannelId;
  }

  /** Loads a track that is likely to be the next one to start. */
  prepare(guildId: string, track: ResolvedTrack): void {
    if (!this.getQueue(guildId).currentTrack) {
      this.tracks.prefetch([this.tracks.toQueueTrack(track, "")]);
    }
  }

  search(query: string): Promise<ResolvedTrack[]> {
    return this.tracks.query(query);
  }

  async join(context: JoinContext): Promise<void> {
    await this.lock.run(context.guildId, async () => {
      this.queues.save(await this.connect(context));
    });
  }

  async enqueueUrl(
    context: JoinContext,
    url: string,
    requestedBy: string,
    position: QueuePosition = "end"
  ): Promise<EnqueueResult> {
    const [[track]] = await Promise.all([this.tracks.query(url), this.join(context)]);
    if (!track) {
      throw new MusicBotError("TRACK_NOT_FOUND", url);
    }
    return this.enqueue(context, [track], requestedBy, position);
  }

  async enqueueTrack(
    context: JoinContext,
    track: ResolvedTrack,
    requestedBy: string,
    position: QueuePosition = "end"
  ): Promise<EnqueueResult> {
    this.prepare(context.guildId, track);
    return this.enqueue(context, [track], requestedBy, position);
  }

  async enqueueTracks(context: JoinContext, tracks: ResolvedTrack[], requestedBy: string): Promise<EnqueueResult> {
    if (tracks[0]) {
      this.prepare(context.guildId, tracks[0]);
    }
    return this.enqueue(context, tracks, requestedBy, "end");
  }

  async enqueuePlaylist(
    context: JoinContext,
    url: string,
    requestedBy: string,
    position: QueuePosition = "end"
  ): Promise<EnqueueResult> {
    const [page] = await Promise.all([this.tracks.playlistPage(url, 0, FIRST_PLAYLIST_PAGE), this.join(context)]);
    if (page.tracks.length === 0) {
      throw new MusicBotError("PLAYLIST_NOT_FOUND", url);
    }

    const result = await this.enqueue(context, page.tracks, requestedBy, position, (load) => {
      if (page.nextOffset !== undefined) {
        void this.loadPlaylistRest(context.guildId, load, url, requestedBy, page.nextOffset);
      }
      return page.nextOffset !== undefined;
    });
    return { ...result, trackCount: page.totalCount };
  }

  async skip(guildId: string): Promise<void> {
    await this.lock.run(guildId, async () => {
      const state = this.getQueue(guildId);
      if (!state.currentTrack) {
        throw new MusicBotError("QUEUE_EMPTY");
      }
      if (state.repeatMode === "track") {
        state.repeatMode = "off";
      }
      await this.advance(state);
    });
  }

  /** Goes back one track. The current one plays again after it. */
  async previous(context: JoinContext): Promise<void> {
    const { guildId } = context;
    await this.lock.run(guildId, async () => {
      const track = this.history.get(guildId)?.pop();
      if (!track) {
        throw new MusicBotError("NO_PREVIOUS_TRACK");
      }

      const state = await this.connect(context);
      this.clearFailureTimer(guildId);
      if (state.repeatMode === "track") {
        state.repeatMode = "off";
      }
      // With the whole queue on repeat, the track is already waiting at the end.
      if (state.repeatMode === "queue" && state.upcomingTracks.at(-1)?.trackId === track.trackId) {
        this.playlistLoads.onRemoved(guildId, state.upcomingTracks.length - 1);
        state.upcomingTracks.pop();
      }
      if (state.currentTrack) {
        state.upcomingTracks.unshift(state.currentTrack);
        this.playlistLoads.onAddedToFront(guildId, 1);
      }
      state.currentTrack = track;
      if (!(await this.startCurrent(state, true))) {
        await this.finishQueue(state);
      }
    });
  }

  async seek(guildId: string, positionMs: number): Promise<void> {
    await this.lock.run(guildId, async () => {
      const { currentTrack } = this.getQueue(guildId);
      if (!currentTrack) {
        throw new MusicBotError("QUEUE_EMPTY");
      }
      if (positionMs >= currentTrack.durationMs) {
        throw new MusicBotError(currentTrack.durationMs > 0 ? "SEEK_TOO_FAR" : "SEEK_LIVE");
      }
      await this.player.seek(guildId, positionMs);
    });
  }

  getVolume(guildId: string): number {
    return this.settings.getVolume(guildId);
  }

  async setVolume(guildId: string, volume: number): Promise<number> {
    return this.lock.run(guildId, async () => {
      const value = Math.min(100, Math.max(0, Math.round(volume)));
      if (this.player.hasConnection(guildId)) {
        await this.player.setVolume(guildId, value);
      }
      this.settings.setVolume(guildId, value);
      return value;
    });
  }

  hasPrevious(guildId: string): boolean {
    return (this.history.get(guildId)?.length ?? 0) > 0;
  }

  async togglePause(guildId: string): Promise<GuildQueueState> {
    return this.lock.run(guildId, async () => {
      const state = this.getQueue(guildId);
      if (!state.currentTrack) {
        throw new MusicBotError("QUEUE_EMPTY");
      }
      await this.player.setPaused(guildId, !state.isPaused);
      state.isPaused = !state.isPaused;
      this.queues.save(state);
      return state;
    });
  }

  async resumeFromQueue(context: JoinContext): Promise<void> {
    await this.lock.run(context.guildId, async () => {
      if (this.player.hasConnection(context.guildId) && this.getQueue(context.guildId).currentTrack) {
        return;
      }

      const state = await this.connect(context);
      state.currentTrack = this.takeNext(state);
      if (!state.currentTrack || !(await this.startCurrent(state, true))) {
        throw new MusicBotError("QUEUE_EMPTY");
      }
    });
  }

  async stop(guildId: string): Promise<void> {
    await this.lock.run(guildId, async () => {
      this.resetPlayback(guildId);
      const state = this.getQueue(guildId);
      if (state.currentTrack) {
        await this.stopPlayer(guildId);
      }
      this.queues.save({ ...state, currentTrack: null, upcomingTracks: [], isPaused: false });
      this.emit("queueEnded", guildId);
    });
  }

  /** Leaves the voice channel and forgets the queue. */
  async leave(guildId: string): Promise<void> {
    await this.lock.run(guildId, async () => {
      this.resetPlayback(guildId);
      await this.player.leave(guildId);
      this.queues.delete(guildId);
      this.history.delete(guildId);
    });
  }

  /** Leaves the voice channel. The queue stays, starting with the track that was playing. */
  async disconnectKeepingQueue(guildId: string): Promise<GuildQueueState> {
    return this.lock.run(guildId, async () => {
      if (this.player.hasConnection(guildId)) {
        await this.player.leave(guildId).catch((error) => {
          this.logger.warn({ err: error, guildId }, "Failed to leave the voice channel");
        });
      }
      return this.shelveQueue(guildId);
    });
  }

  /** The track id guards against removing another track when the queue has moved on. */
  async removeUpcoming(guildId: string, index: number, trackId: string): Promise<QueueTrack> {
    return this.lock.run(guildId, async () => {
      const state = this.getQueue(guildId);
      const track = state.upcomingTracks[index];
      if (track?.trackId !== trackId) {
        throw new MusicBotError("QUEUE_INDEX_INVALID");
      }
      state.upcomingTracks.splice(index, 1);
      this.playlistLoads.onRemoved(guildId, index);
      this.queues.save(state);
      return track;
    });
  }

  async moveToFront(guildId: string, index: number, trackId: string): Promise<QueueTrack> {
    return this.lock.run(guildId, async () => {
      const state = this.getQueue(guildId);
      const track = state.upcomingTracks[index];
      if (track?.trackId !== trackId) {
        throw new MusicBotError("QUEUE_INDEX_INVALID");
      }
      state.upcomingTracks.splice(index, 1);
      this.playlistLoads.onRemoved(guildId, index);
      state.upcomingTracks.unshift(track);
      this.playlistLoads.onAddedToFront(guildId, 1);
      this.queues.save(state);
      this.prefetch(state);
      return track;
    });
  }

  /** Off, then the current track, then the whole queue. */
  async cycleRepeat(guildId: string): Promise<GuildQueueState> {
    return this.setRepeat(guildId, (current) => NEXT_REPEAT_MODE[current]);
  }

  async setRepeat(guildId: string, choose: (current: RepeatMode) => RepeatMode): Promise<GuildQueueState> {
    return this.lock.run(guildId, async () => {
      const state = this.getQueue(guildId);
      state.repeatMode = choose(state.repeatMode);
      this.queues.save(state);
      this.prepareAutoplay(state);
      return state;
    });
  }

  /** When the queue runs out, similar tracks follow. */
  setAutoplay(guildId: string, enabled: boolean): void {
    this.settings.setAutoplay(guildId, enabled);
    this.autoplay.clear(guildId);
    this.prepareAutoplay(this.getQueue(guildId));
  }

  async shuffle(guildId: string): Promise<GuildQueueState> {
    return this.lock.run(guildId, async () => {
      const state = this.getQueue(guildId);
      if (state.upcomingTracks.length > 1) {
        shuffleInPlace(state.upcomingTracks);
        this.playlistLoads.moveToEnd(guildId, state.upcomingTracks.length);
        this.queues.save(state);
        this.prefetch(state);
      }
      return state;
    });
  }

  async setControlMessage(guildId: string, channelId: string | null, messageId: string | null): Promise<void> {
    await this.lock.run(guildId, async () => {
      this.queues.save({ ...this.getQueue(guildId), controlChannelId: channelId, controlMessageId: messageId });
    });
  }

  private async enqueue(
    context: JoinContext,
    resolved: ResolvedTrack[],
    requestedBy: string,
    position: QueuePosition,
    onQueued?: (load: PlaylistLoad) => boolean
  ): Promise<EnqueueResult> {
    const { guildId } = context;
    return this.lock.run(guildId, async () => {
      const state = await this.connect(context);
      const [first, ...rest] = resolved.map((track) => this.tracks.toQueueTrack(track, requestedBy));
      if (!first) {
        throw new MusicBotError("TRACK_NOT_FOUND");
      }

      const startedPlayback = !state.currentTrack;
      if (startedPlayback) {
        state.currentTrack = first;
      }
      const waiting = startedPlayback ? rest : [first, ...rest];
      // Tracks left from an earlier session play after the new ones.
      const toFront = startedPlayback || position === "next";
      if (toFront) {
        state.upcomingTracks.unshift(...waiting);
        this.playlistLoads.onAddedToFront(guildId, waiting.length);
      } else {
        state.upcomingTracks.push(...waiting);
      }

      const load = this.playlistLoads.start(guildId, toFront ? waiting.length : state.upcomingTracks.length);
      try {
        if (!startedPlayback) {
          this.queues.save(state);
          this.prefetch(state);
        } else if (!(await this.startCurrent(state, rest.length > 0))) {
          throw new MusicBotError("PLAYLIST_NOT_FOUND", "no playable track");
        }
      } catch (error) {
        this.playlistLoads.finish(guildId, load);
        throw error;
      }

      if (!onQueued?.(load)) {
        this.playlistLoads.finish(guildId, load);
      }
      return { track: first, trackCount: resolved.length, startedPlayback };
    });
  }

  private async loadPlaylistRest(
    guildId: string,
    load: PlaylistLoad,
    url: string,
    requestedBy: string,
    firstOffset: number
  ): Promise<void> {
    try {
      let offset: number | undefined = firstOffset;
      while (offset !== undefined && this.playlistLoads.isActive(guildId, load)) {
        const page = await this.tracks.playlistPage(url, offset, NEXT_PLAYLIST_PAGE);
        await this.lock.run(guildId, async () => {
          if (!this.playlistLoads.isActive(guildId, load)) {
            return;
          }
          const state = this.getQueue(guildId);
          const tracks = page.tracks.map((track) => this.tracks.toQueueTrack(track, requestedBy));
          state.upcomingTracks.splice(load.insertIndex, 0, ...tracks);
          this.playlistLoads.onInserted(guildId, load, tracks.length);
          this.queues.save(state);
          this.prefetch(state);
        });
        offset = page.nextOffset;
      }
    } catch (error) {
      this.logger.warn({ err: error, guildId, url }, "Could not load the rest of a playlist");
    } finally {
      this.playlistLoads.finish(guildId, load);
    }
  }

  private async connect(context: JoinContext): Promise<GuildQueueState> {
    const { guildId, voiceChannelId, textChannelId, shardId } = context;
    if (!this.player.hasConnection(guildId)) {
      this.shelveQueue(guildId);
      await this.player.join({ guildId, voiceChannelId, shardId });
      await this.player.setVolume(guildId, this.settings.getVolume(guildId));
    }
    return { ...this.getQueue(guildId), voiceChannelId, textChannelId };
  }

  private async advance(state: GuildQueueState, { failed = false } = {}): Promise<void> {
    const { guildId } = state;
    this.clearFailureTimer(guildId);

    if (state.repeatMode === "track" && state.currentTrack) {
      try {
        await this.startCurrent(state, false);
        return;
      } catch (error) {
        this.logger.warn({ err: error, guildId }, "Could not repeat the track, moving on");
        state.repeatMode = "off";
      }
    }

    const last = state.currentTrack;
    if (state.currentTrack && !failed) {
      this.remember(guildId, state.currentTrack);
      if (state.repeatMode === "queue") {
        state.upcomingTracks.push(state.currentTrack);
      }
    }
    state.currentTrack = this.takeNext(state);
    if (state.currentTrack && (await this.startCurrent(state, true))) {
      this.emit("trackAdvanced", guildId);
      return;
    }
    if (last && (await this.playSimilar(state, last))) {
      this.emit("trackAdvanced", guildId);
      return;
    }
    await this.finishQueue(state);
  }

  private async playSimilar(state: GuildQueueState, last: QueueTrack): Promise<boolean> {
    const { guildId } = state;
    for (let attempt = 0; attempt < AUTOPLAY_ATTEMPTS && this.wantsAutoplay(state); attempt += 1) {
      state.currentTrack = await this.autoplay.next(guildId, last, this.history.get(guildId) ?? []);
      if (!state.currentTrack) {
        return false;
      }
      if (await this.startCurrent(state, true)) {
        return true;
      }
    }
    return false;
  }

  private wantsAutoplay({ guildId, repeatMode }: GuildQueueState): boolean {
    return repeatMode === "off" && this.settings.hasAutoplay(guildId);
  }

  private prepareAutoplay(state: GuildQueueState): void {
    const { guildId, currentTrack, upcomingTracks } = state;
    if (currentTrack && upcomingTracks.length === 0 && this.wantsAutoplay(state)) {
      this.autoplay.prepare(guildId, currentTrack, this.history.get(guildId) ?? []);
    }
  }

  private async finishQueue(state: GuildQueueState): Promise<void> {
    const { guildId } = state;
    state.currentTrack = null;
    state.isPaused = false;
    this.queues.save(state);
    await this.stopPlayer(guildId).catch((error) => {
      this.logger.warn({ err: error, guildId }, "Failed to clear the player after the queue ended");
    });
    this.emit("queueEnded", guildId);
  }

  /** Starts the current track, with one retry. Returns false when every remaining track failed. */
  private async startCurrent(state: GuildQueueState, skipOnFailure: boolean): Promise<boolean> {
    const { guildId } = state;
    while (state.currentTrack) {
      const track = state.currentTrack;
      try {
        const playable = await this.tracks.getPlayable(track);
        this.nextPlaybackId(guildId);
        await this.player.play(guildId, playable);
        state.currentTrack = playable;
        state.isPaused = false;
        this.queues.save(state);
        this.recordPlay(guildId, playable);
        this.prefetch(state);
        if (playable.requestedBy) {
          // What people choose decides what is similar.
          this.autoplay.clear(guildId);
        }
        this.prepareAutoplay(state);
        this.logger.info({ guildId, trackTitle: playable.title }, "Playing track");
        return true;
      } catch (error) {
        if (this.markRetried(guildId, track)) {
          state.currentTrack = this.tracks.refresh(track);
          continue;
        }
        this.retriedTracks.delete(guildId);
        if (!skipOnFailure) {
          throw error;
        }
        this.logger.warn({ err: error, guildId, trackTitle: track.title }, "Skipping unplayable track");
        this.emit("trackUnplayable", guildId, track);
        state.currentTrack = this.takeNext(state);
      }
    }
    return false;
  }

  private onTrackEnd(guildId: string): void {
    const playbackId = this.playbackIds.get(guildId);
    this.runInBackground(guildId, "advance the queue", async () => {
      const state = this.getQueue(guildId);
      if (state.currentTrack && this.playbackIds.get(guildId) === playbackId) {
        this.retriedTracks.delete(guildId);
        this.emit("trackFinished", guildId);
        await this.advance(state);
      }
    });
  }

  private onTrackFailed(guildId: string): void {
    const playbackId = this.playbackIds.get(guildId);
    this.clearFailureTimer(guildId);
    const timer = setTimeout(() => {
      this.runInBackground(guildId, "recover from a failed track", async () => {
        const state = this.getQueue(guildId);
        const track = state.currentTrack;
        if (!track || this.playbackIds.get(guildId) !== playbackId) {
          return;
        }

        if (this.markRetried(guildId, track)) {
          state.currentTrack = this.tracks.refresh(track);
          try {
            await this.startCurrent(state, false);
            return;
          } catch (error) {
            this.logger.warn({ err: error, guildId, trackTitle: track.title }, "Retry of a failed track did not work");
          }
        }
        this.retriedTracks.delete(guildId);
        this.emit("trackUnplayable", guildId, track);
        if (state.repeatMode === "track") {
          state.repeatMode = "off";
        }
        await this.advance(state, { failed: true });
      });
    }, FAILURE_RETRY_DELAY_MS);
    this.failureTimers.set(guildId, timer);
  }

  private onVoiceDisconnected(guildId: string): void {
    this.runInBackground(guildId, "keep the queue after a disconnect", async () => {
      if (!this.player.hasConnection(guildId)) {
        this.shelveQueue(guildId);
        this.emit("disconnected", guildId);
      }
    });
  }

  private shelveQueue(guildId: string): GuildQueueState {
    this.resetPlayback(guildId);
    const state = this.getQueue(guildId);
    if (state.currentTrack) {
      state.upcomingTracks.unshift(state.currentTrack);
      state.currentTrack = null;
    }
    state.voiceChannelId = null;
    state.isPaused = false;
    this.queues.save(state);
    return state;
  }

  private resetPlayback(guildId: string): void {
    this.playlistLoads.cancelAll(guildId);
    this.autoplay.clear(guildId);
    this.clearFailureTimer(guildId);
    this.retriedTracks.delete(guildId);
    this.nextPlaybackId(guildId);
  }

  private async stopPlayer(guildId: string): Promise<void> {
    this.nextPlaybackId(guildId);
    await this.player.stop(guildId);
  }

  private remember(guildId: string, track: QueueTrack): void {
    const played = this.history.get(guildId) ?? [];
    played.push(track);
    this.history.set(guildId, played.slice(-MAX_HISTORY));
  }

  private takeNext(state: GuildQueueState): QueueTrack | null {
    const next = state.upcomingTracks.shift() ?? null;
    if (next) {
      this.playlistLoads.onRemoved(state.guildId, 0);
    }
    return next;
  }

  private prefetch(state: GuildQueueState): void {
    this.tracks.prefetch(state.upcomingTracks.slice(0, PREFETCH_COUNT));
  }

  private recordPlay(guildId: string, track: QueueTrack): void {
    try {
      this.playHistory.add(guildId, track);
      this.stats.recordPlay(track.trackId);
    } catch (error) {
      this.logger.warn({ err: error }, "Failed to record a play");
    }
  }

  /** Returns true the first time a track fails. */
  private markRetried(guildId: string, track: QueueTrack): boolean {
    if (this.retriedTracks.get(guildId) === track.trackId) {
      return false;
    }
    this.retriedTracks.set(guildId, track.trackId);
    return true;
  }

  private nextPlaybackId(guildId: string): void {
    this.playbackIds.set(guildId, (this.playbackIds.get(guildId) ?? 0) + 1);
  }

  private clearFailureTimer(guildId: string): void {
    clearTimeout(this.failureTimers.get(guildId));
    this.failureTimers.delete(guildId);
  }

  private runInBackground(guildId: string, purpose: string, action: () => Promise<void>): void {
    void this.lock.run(guildId, action).catch((error) => {
      this.logger.error({ err: error, guildId }, `Failed to ${purpose}`);
    });
  }
}
