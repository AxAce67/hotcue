import { EventEmitter } from "node:events";
import type pino from "pino";
import type { AudioPlayer } from "../audio/audio-backend.js";
import { MusicBotError } from "../errors.js";
import type { HistoryRepository } from "../storage/history-repository.js";
import type { QueueRepository } from "../storage/queue-repository.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import type { StatsRepository } from "../storage/stats-repository.js";
import { UNNAMED_REQUESTER, type Effect, type GuildQueueState, type QueueTrack, type RepeatMode, type ResolvedTrack } from "../types/music.js";
import { KeyedLock } from "../utils/keyed-lock.js";
import { shuffleInPlace } from "../utils/shuffle.js";
import { getStartTime } from "../utils/youtube-url.js";
import { Autoplay } from "./autoplay.js";
import { PlaybackAttempts } from "./playback-attempts.js";
import { PlayedTracks } from "./played-tracks.js";
import { PlaylistLoads, type PlaylistLoad } from "./playlist-loads.js";
import { RemovedQueues } from "./removed-queues.js";
import { SkipVotes, type SkipVote } from "./skip-votes.js";
import { SleepTimers, type SleepChoice, type SleepTimer } from "./sleep-timers.js";
import type { TrackResolver } from "./track-resolver.js";

/** Upcoming tracks per server. */
export const MAX_QUEUED = 500;
const PREFETCH_COUNT = 3;
const FIRST_PLAYLIST_PAGE = 25;
const NEXT_PLAYLIST_PAGE = 50;
const AUTOPLAY_ATTEMPTS = 3;
/** A track that ends this much too early was cut off. */
const CUT_OFF_MS = 10_000;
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
  /** How many tracks are in the queue now, or will be when the playlist has loaded. */
  trackCount: number;
  /** How many did not fit. */
  leftOut: number;
  startedPlayback: boolean;
}

interface MusicServiceEvents {
  trackAdvanced: [guildId: string];
  queueEnded: [guildId: string];
  trackUnplayable: [guildId: string, track: QueueTrack];
  trackFinished: [guildId: string];
  disconnected: [guildId: string];
  paused: [guildId: string];
  trackDropped: [guildId: string];
  fellAsleep: [guildId: string];
  undoExpired: [guildId: string];
}

export class MusicService extends EventEmitter<MusicServiceEvents> {
  private readonly lock = new KeyedLock();
  private readonly playlistLoads = new PlaylistLoads();
  private readonly attempts = new PlaybackAttempts();
  /** The playback that the player let go of while nobody listened. */
  private readonly dropped = new Map<string, number>();
  private readonly played = new PlayedTracks();
  private readonly skipVotes = new SkipVotes();
  private readonly removed = new RemovedQueues((guildId) => this.emit("undoExpired", guildId));
  private readonly sleepTimers = new SleepTimers((guildId) =>
    this.runInBackground(guildId, "stop at the chosen time", () => this.fallAsleep(guildId))
  );
  private readonly autoplay: Autoplay;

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
    player.on("trackEnd", (guildId, positionMs) => this.onTrackEnd(guildId, positionMs));
    player.on("trackFailed", (guildId, positionMs) => this.onTrackFailed(guildId, positionMs));
    player.on("trackDropped", (guildId) => {
      this.dropped.set(guildId, this.attempts.current(guildId));
      this.emit("trackDropped", guildId);
    });
    player.on("voiceDisconnected", (guildId, positionMs) => this.onVoiceDisconnected(guildId, positionMs));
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
    this.played.replaceAll(forget);
    this.removed.replaceAll(forget);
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
    return this.enqueue(context, [{ ...track, startAtMs: getStartTime(url) }], requestedBy, position);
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

    return this.enqueue(context, page.tracks, requestedBy, position, {
      totalCount: page.totalCount,
      onQueued: (load) => {
        if (page.nextOffset !== undefined) {
          void this.loadPlaylistRest(context.guildId, load, url, requestedBy, page.nextOffset);
        }
        return page.nextOffset !== undefined;
      }
    });
  }

  async skip(guildId: string): Promise<void> {
    // When two people press at the same moment, only one track goes.
    const playbackId = this.attempts.current(guildId);
    await this.lock.run(guildId, async () => {
      const state = this.getQueue(guildId);
      if (state.currentTrack && this.attempts.current(guildId) !== playbackId) {
        return;
      }
      if (!state.currentTrack) {
        throw new MusicBotError("QUEUE_EMPTY");
      }
      if (state.repeatMode === "track") {
        state.repeatMode = "off";
      }
      await this.advance(state);
    });
  }

  /** Skips, or adds a vote where the server wants that. Returns the vote while it is not decided. */
  async voteSkip(guildId: string, userId: string, listenerIds: string[]): Promise<SkipVote | null> {
    const { currentTrack } = this.getQueue(guildId);
    if (currentTrack && this.settings.hasVoteSkip(guildId) && currentTrack.requestedBy !== userId) {
      const vote = this.skipVotes.add(guildId, this.attempts.current(guildId), userId, listenerIds);
      if (vote.votes < vote.needed) {
        return vote;
      }
    }
    await this.skip(guildId);
    return null;
  }

  getSkipVote(guildId: string): SkipVote | null {
    return this.settings.hasVoteSkip(guildId) ? this.skipVotes.get(guildId, this.attempts.current(guildId)) : null;
  }

  /** Goes back one track. The current one plays again after it. */
  async previous(context: JoinContext): Promise<void> {
    const { guildId } = context;
    await this.lock.run(guildId, async () => {
      const track = this.played.takeLast(guildId);
      if (!track) {
        throw new MusicBotError("NO_PREVIOUS_TRACK");
      }

      const state = await this.connect(context);
      this.attempts.cancelRecovery(guildId);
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

  /** Moves forwards or backwards and returns the new position. */
  async seekBy(guildId: string, offsetMs: number): Promise<number> {
    return this.lock.run(guildId, async () => {
      const { currentTrack } = this.getQueue(guildId);
      if (!currentTrack) {
        throw new MusicBotError("QUEUE_EMPTY");
      }
      if (currentTrack.durationMs <= 0) {
        throw new MusicBotError("SEEK_LIVE");
      }
      const latest = Math.max(0, currentTrack.durationMs - 1000);
      const position = Math.min(latest, Math.max(0, this.player.getPosition(guildId) + offsetMs));
      await this.player.seek(guildId, position);
      return position;
    });
  }

  async setEffect(guildId: string, effect: Effect): Promise<void> {
    await this.lock.run(guildId, async () => {
      this.settings.setEffect(guildId, effect);
      if (!this.player.hasConnection(guildId)) {
        return;
      }
      const { currentTrack } = this.getQueue(guildId);
      const position = this.player.getPosition(guildId);
      await this.player.setEffect(guildId, effect);
      if (currentTrack && currentTrack.durationMs > 0) {
        // Otherwise the sound that is already buffered plays without the effect first.
        await this.player.seek(guildId, position);
      }
    });
  }

  getSleepTimer(guildId: string): SleepTimer | null {
    return this.sleepTimers.get(guildId);
  }

  setSleepTimer(guildId: string, choice: SleepChoice): void {
    if (choice !== "off" && !this.player.hasConnection(guildId)) {
      throw new MusicBotError("QUEUE_EMPTY");
    }
    this.sleepTimers.set(guildId, choice);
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
    return this.played.list(guildId).length > 0;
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
      if (state.isPaused) {
        this.emit("paused", guildId);
      }
      return state;
    });
  }

  /** Goes on with a track that the player let go of, now that somebody listens again. */
  playDropped(guildId: string): void {
    if (!this.dropped.has(guildId)) {
      return;
    }
    this.runInBackground(guildId, "go on for a returning listener", async () => {
      const playbackId = this.dropped.get(guildId);
      this.dropped.delete(guildId);
      const state = this.getQueue(guildId);
      const track = state.currentTrack;
      if (!track || playbackId !== this.attempts.current(guildId) || !this.player.hasConnection(guildId)) {
        return;
      }
      const position = this.player.getPosition(guildId);
      const wasPaused = state.isPaused;
      if (!(await this.playOn(state, track, position))) {
        this.onTrackFailed(guildId, position);
      } else if (wasPaused) {
        await this.player.setPaused(guildId, true);
        this.queues.save({ ...state, isPaused: true });
      }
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
      const state = this.getQueue(guildId);
      this.keepForUndo(state);
      this.resetPlayback(guildId);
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
      this.keepForUndo(this.getQueue(guildId));
      this.resetPlayback(guildId);
      await this.player.leave(guildId);
      this.queues.delete(guildId);
      this.played.clear(guildId);
    });
  }

  canUndo(guildId: string): boolean {
    return this.removed.get(guildId) !== undefined;
  }

  /** Brings back the queue that was stopped last, at the position where it stopped. */
  async undoStop(context: JoinContext): Promise<void> {
    const { guildId } = context;
    await this.lock.run(guildId, async () => {
      const removed = this.removed.get(guildId);
      if (!removed) {
        throw new MusicBotError("NOTHING_TO_UNDO");
      }
      const state = await this.connect(context);
      this.removed.discard(guildId);
      state.upcomingTracks = [...removed.tracks, ...state.upcomingTracks].slice(0, MAX_QUEUED + 1);
      state.repeatMode = removed.repeatMode;
      state.currentTrack = this.takeNext(state);
      if (!(await this.startCurrent(state, true))) {
        await this.finishQueue(state);
      }
    });
  }

  /** Leaves the voice channel. The queue stays, starting with the track that was playing. */
  async disconnectKeepingQueue(guildId: string): Promise<GuildQueueState> {
    return this.lock.run(guildId, () => this.disconnect(guildId));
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
    { totalCount = resolved.length, onQueued }: { totalCount?: number; onQueued?: (load: PlaylistLoad) => boolean } = {}
  ): Promise<EnqueueResult> {
    const { guildId } = context;
    return this.lock.run(guildId, async () => {
      const state = await this.connect(context);
      const startedPlayback = !state.currentTrack;
      const room = MAX_QUEUED - state.upcomingTracks.length + (startedPlayback ? 1 : 0);
      if (room <= 0) {
        throw new MusicBotError("QUEUE_FULL");
      }
      const [first, ...rest] = resolved.slice(0, room).map((track) => this.tracks.toQueueTrack(track, requestedBy));
      if (!first) {
        throw new MusicBotError("TRACK_NOT_FOUND");
      }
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
      const trackCount = Math.min(totalCount, room);
      return { track: first, trackCount, leftOut: totalCount - trackCount, startedPlayback };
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
      let full = false;
      while (offset !== undefined && !full && this.playlistLoads.isActive(guildId, load)) {
        const page = await this.tracks.playlistPage(url, offset, NEXT_PLAYLIST_PAGE);
        await this.lock.run(guildId, async () => {
          if (!this.playlistLoads.isActive(guildId, load)) {
            return;
          }
          const state = this.getQueue(guildId);
          const room = Math.max(0, MAX_QUEUED - state.upcomingTracks.length);
          const tracks = page.tracks.slice(0, room).map((track) => this.tracks.toQueueTrack(track, requestedBy));
          full = tracks.length < page.tracks.length;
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
      const effect = this.settings.getEffect(guildId);
      if (effect !== "off") {
        await this.player.setEffect(guildId, effect);
      }
    }
    return { ...this.getQueue(guildId), voiceChannelId, textChannelId };
  }

  private async advance(state: GuildQueueState, { failed = false } = {}): Promise<void> {
    const { guildId } = state;
    this.attempts.cancelRecovery(guildId);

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
      this.played.add(guildId, state.currentTrack);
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
      state.currentTrack = await this.autoplay.next(guildId, last, this.played.list(guildId));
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
      this.autoplay.prepare(guildId, currentTrack, this.played.list(guildId));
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
        this.attempts.begin(guildId);
        const startsLater = (playable.startAtMs ?? 0) < playable.durationMs;
        await this.player.play(guildId, startsLater ? playable : { ...playable, startAtMs: undefined });
        state.currentTrack = { ...playable, startAtMs: undefined };
        state.isPaused = false;
        this.queues.save(state);
        this.removed.discard(guildId);
        this.recordPlay(guildId, playable);
        this.prefetch(state);
        if (playable.requestedBy) {
          // What people choose decides what is similar.
          this.autoplay.clear(guildId);
        }
        this.prepareAutoplay(state);
        this.logger.info({ guildId, trackTitle: playable.title, startAtMs: playable.startAtMs }, "Playing track");
        return true;
      } catch (error) {
        if (this.attempts.mayRetry(guildId, track.trackId, track.startAtMs)) {
          state.currentTrack = this.tracks.refresh(track);
          continue;
        }
        this.attempts.forgetRetry(guildId);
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

  private onTrackEnd(guildId: string, positionMs: number): void {
    const playbackId = this.attempts.current(guildId);
    this.runInBackground(guildId, "advance the queue", async () => {
      const state = this.getQueue(guildId);
      const track = state.currentTrack;
      if (track && this.attempts.current(guildId) === playbackId) {
        if (positionMs < track.durationMs - CUT_OFF_MS && this.attempts.mayRetry(guildId, track.trackId, positionMs)) {
          this.logger.warn({ guildId, trackTitle: track.title, positionMs }, "Track was cut off, playing it on");
          if (await this.playOn(state, track, positionMs)) {
            return;
          }
        }
        this.attempts.forgetRetry(guildId);
        this.emit("trackFinished", guildId);
        if (this.sleepTimers.get(guildId)?.choice === "track") {
          await this.sleepAfterTrack(state, track);
        } else {
          await this.advance(state);
        }
      }
    });
  }

  /** Starts a broken track again where it stopped. */
  private async playOn(state: GuildQueueState, track: QueueTrack, positionMs: number): Promise<boolean> {
    state.currentTrack = { ...this.tracks.refresh(track), startAtMs: positionMs };
    try {
      return await this.startCurrent(state, false);
    } catch (error) {
      this.logger.warn({ err: error, guildId: state.guildId, trackTitle: track.title }, "Retry of a track did not work");
      return false;
    }
  }

  /** The track is over, so the queue goes on with the next one later. */
  private async sleepAfterTrack(state: GuildQueueState, finished: QueueTrack): Promise<void> {
    this.played.add(state.guildId, finished);
    if (state.repeatMode === "track") {
      state.upcomingTracks.unshift(finished);
    } else if (state.repeatMode === "queue") {
      state.upcomingTracks.push(finished);
    }
    this.queues.save({ ...state, currentTrack: null });
    await this.fallAsleep(state.guildId);
  }

  private async fallAsleep(guildId: string): Promise<void> {
    await this.disconnect(guildId);
    this.emit("fellAsleep", guildId);
  }

  private async disconnect(guildId: string): Promise<GuildQueueState> {
    const position = this.player.getPosition(guildId);
    if (this.player.hasConnection(guildId)) {
      await this.player.leave(guildId).catch((error) => {
        this.logger.warn({ err: error, guildId }, "Failed to leave the voice channel");
      });
    }
    return this.shelveQueue(guildId, position);
  }

  private keepForUndo({ guildId, currentTrack, upcomingTracks, repeatMode }: GuildQueueState): void {
    const current = currentTrack ? [{ ...currentTrack, startAtMs: this.player.getPosition(guildId) }] : [];
    this.removed.keep(guildId, { tracks: [...current, ...upcomingTracks], repeatMode });
  }

  private onTrackFailed(guildId: string, positionMs: number): void {
    const playbackId = this.attempts.current(guildId);
    this.attempts.recoverLater(guildId, () => {
      this.runInBackground(guildId, "recover from a failed track", async () => {
        const state = this.getQueue(guildId);
        const track = state.currentTrack;
        if (!track || this.attempts.current(guildId) !== playbackId) {
          return;
        }

        if (this.attempts.mayRetry(guildId, track.trackId, positionMs) && (await this.playOn(state, track, positionMs))) {
          return;
        }
        this.attempts.forgetRetry(guildId);
        this.emit("trackUnplayable", guildId, track);
        if (state.repeatMode === "track") {
          state.repeatMode = "off";
        }
        await this.advance(state, { failed: true });
      });
    });
  }

  private onVoiceDisconnected(guildId: string, positionMs: number): void {
    this.runInBackground(guildId, "keep the queue after a disconnect", async () => {
      if (!this.player.hasConnection(guildId)) {
        this.shelveQueue(guildId, positionMs);
        this.emit("disconnected", guildId);
      }
    });
  }

  private shelveQueue(guildId: string, positionMs = 0): GuildQueueState {
    this.resetPlayback(guildId);
    const state = this.getQueue(guildId);
    if (state.currentTrack) {
      state.upcomingTracks.unshift({ ...state.currentTrack, startAtMs: positionMs });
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
    this.skipVotes.clear(guildId);
    this.sleepTimers.clear(guildId);
    this.attempts.reset(guildId);
  }

  private async stopPlayer(guildId: string): Promise<void> {
    this.attempts.begin(guildId);
    await this.player.stop(guildId);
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

  private runInBackground(guildId: string, purpose: string, action: () => Promise<void>): void {
    void this.lock.run(guildId, action).catch((error) => {
      this.logger.error({ err: error, guildId }, `Failed to ${purpose}`);
    });
  }
}
