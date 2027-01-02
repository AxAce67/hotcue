import { EventEmitter } from "node:events";
import { PermissionFlagsBits, type Client, type VoiceState } from "discord.js";
import type pino from "pino";
import { Connectors, LoadType, Shoukaku, type Player, type Track } from "shoukaku";
import type { AppConfig } from "../config/env.js";
import { MusicBotError, toMessage } from "../errors.js";
import type { Effect, ResolvedPlaylist, ResolvedTrack } from "../types/music.js";
import { normalizeVideoUrl, parseUrl } from "../utils/youtube-url.js";
import type { AudioPlayer, AudioPlayerEvents, JoinRequest, PlayableTrack, TrackSource } from "./audio-backend.js";
import { EFFECTS } from "./effects.js";
import { PlaybackClock } from "./playback-clock.js";

/** Discord moved or removed the bot. The voice state update tells which one it was. */
const VOICE_CHANNEL_CHANGED = 4014;

export class LavalinkBackend extends EventEmitter<AudioPlayerEvents> implements AudioPlayer, TrackSource {
  private readonly shoukaku: Shoukaku;
  private readonly clocks = new Map<string, PlaybackClock>();
  private readonly leaving = new Set<string>();

  constructor(
    private readonly client: Client,
    config: AppConfig,
    private readonly logger: pino.Logger,
    reconnectInterval = 5
  ) {
    super();
    this.shoukaku = new Shoukaku(
      new Connectors.DiscordJS(client),
      [{ name: "main", url: `${config.LAVALINK_HOST}:${config.LAVALINK_PORT}`, auth: config.LAVALINK_PASSWORD }],
      { resume: true, resumeByLibrary: true, reconnectInterval, reconnectTries: 1 }
    );
    this.shoukaku.on("ready", (name) => logger.info({ node: name }, "Connected to Lavalink"));
    this.shoukaku.on("error", (name, error) =>
      logger.warn({ node: name, reason: toMessage(error) }, "Lavalink connection problem")
    );
    client.once("clientReady", () => this.keepNodesConnected());
    client.on("voiceStateUpdate", (before, after) => this.onVoiceStateUpdate(before, after));
  }

  /**
   * Shoukaku 4.3 treats a connection that worked on a second try as failed, and drops the node for good.
   * So it gets one try at a time, and the same node, which the players belong to, is started again here.
   */
  private keepNodesConnected(): void {
    for (const [name, node] of this.shoukaku.nodes) {
      node.on("disconnect", () => {
        setImmediate(() => {
          this.shoukaku.nodes.set(name, node);
          node.connect().catch((error) => this.shoukaku.emit("error", name, error));
        });
      });
    }
  }

  isReady(): boolean {
    return this.shoukaku.getIdealNode() !== undefined;
  }

  hasConnection(guildId: string): boolean {
    return this.shoukaku.players.has(guildId);
  }

  getConnectedGuildIds(): string[] {
    return [...this.shoukaku.players.keys()];
  }

  async join(request: JoinRequest): Promise<void> {
    if (this.hasConnection(request.guildId)) {
      return;
    }

    try {
      const player = await this.shoukaku.joinVoiceChannel({
        guildId: request.guildId,
        channelId: request.voiceChannelId,
        shardId: request.shardId,
        deaf: true
      });
      this.listen(player);
      this.logger.info({ guildId: request.guildId, voiceChannelId: request.voiceChannelId }, "Joined voice channel");
    } catch (error) {
      // Without this, the half-open connection blocks the next attempt.
      await this.leave(request.guildId).catch(() => undefined);
      throw new MusicBotError(
        isConnectionError(error) ? "LAVALINK_UNAVAILABLE" : "VOICE_CONNECT_FAILED",
        toMessage(error),
        { cause: error }
      );
    }
    await this.serverDeafen(request.guildId);
  }

  async leave(guildId: string): Promise<void> {
    this.leaving.add(guildId);
    try {
      await this.shoukaku.leaveVoiceChannel(guildId);
    } finally {
      this.leaving.delete(guildId);
      this.clocks.delete(guildId);
    }
  }

  async resolve(query: string): Promise<ResolvedTrack[]> {
    const tracks = await this.load(parseUrl(query) ? normalizeVideoUrl(query) : `ytsearch:${query}`);
    return tracks.map(mapTrack);
  }

  async resolvePlaylist(url: string): Promise<ResolvedPlaylist> {
    const tracks = await this.load(url);
    return { tracks: tracks.map(mapTrack), totalCount: tracks.length };
  }

  async play(guildId: string, track: PlayableTrack): Promise<void> {
    if (!track.encodedTrack && !track.playbackIdentifier) {
      throw new MusicBotError("TRACK_RESOLVE_FAILED", "nothing to play");
    }

    const player = this.getPlayer(guildId);
    const startAtMs = track.startAtMs ?? 0;
    try {
      this.clocks.get(guildId)?.start(startAtMs);
      await player.playTrack({
        track: track.encodedTrack ? { encoded: track.encodedTrack } : { identifier: track.playbackIdentifier },
        position: startAtMs,
        paused: false
      });
    } catch (error) {
      throw new MusicBotError("TRACK_RESOLVE_FAILED", toMessage(error), { cause: error });
    }
  }

  async setPaused(guildId: string, paused: boolean): Promise<void> {
    await this.getPlayer(guildId).setPaused(paused);
    this.clocks.get(guildId)?.setPaused(paused);
  }

  async setVolume(guildId: string, volume: number): Promise<void> {
    await this.getPlayer(guildId).setGlobalVolume(volume);
  }

  async setEffect(guildId: string, effect: Effect): Promise<void> {
    const { filters, speed } = EFFECTS[effect];
    await this.getPlayer(guildId).setFilters(filters);
    this.clocks.get(guildId)?.setSpeed(speed);
  }

  async seek(guildId: string, positionMs: number): Promise<void> {
    await this.getPlayer(guildId).seekTo(positionMs);
    this.clocks.get(guildId)?.seek(positionMs);
  }

  async stop(guildId: string): Promise<void> {
    await this.getPlayer(guildId).stopTrack();
  }

  getPosition(guildId: string): number {
    return this.clocks.get(guildId)?.now() ?? 0;
  }

  private async load(identifier: string): Promise<Track[]> {
    const node = this.shoukaku.getIdealNode();
    if (!node) {
      throw new MusicBotError("LAVALINK_UNAVAILABLE", "no connected node");
    }

    let response;
    try {
      response = await node.rest.resolve(identifier);
    } catch (error) {
      throw new MusicBotError(
        isConnectionError(error) ? "LAVALINK_UNAVAILABLE" : "TRACK_RESOLVE_FAILED",
        toMessage(error),
        { cause: error }
      );
    }

    switch (response?.loadType) {
      case LoadType.TRACK:
        return [response.data];
      case LoadType.SEARCH:
        return response.data;
      case LoadType.PLAYLIST:
        return response.data.tracks;
      case LoadType.EMPTY:
        return [];
      default:
        throw new MusicBotError("TRACK_RESOLVE_FAILED", response?.data.message ?? "empty response");
    }
  }

  private getPlayer(guildId: string): Player {
    const player = this.shoukaku.players.get(guildId);
    if (!player) {
      throw new MusicBotError("PLAYER_NOT_FOUND");
    }
    return player;
  }

  /** Shows everyone that the bot does not listen. Needs a permission, so it may not work everywhere. */
  private async serverDeafen(guildId: string): Promise<void> {
    const me = this.client.guilds.cache.get(guildId)?.members.me;
    if (me?.permissions.has(PermissionFlagsBits.DeafenMembers) && !me.voice.serverDeaf) {
      await me.voice.setDeaf(true).catch((error) => {
        this.logger.debug({ err: error, guildId }, "Could not server-deafen the bot");
      });
    }
  }

  private listen(player: Player): void {
    const { guildId } = player;
    const clock = new PlaybackClock();
    this.clocks.set(guildId, clock);
    player.on("start", () => clock.onStarted());
    player.on("update", ({ state }) => clock.onReport(state.position));
    player.on("end", ({ reason }) => {
      const position = clock.now();
      this.logger.debug({ guildId, reason, position }, "Track ended");
      if (reason === "cleanup") {
        clock.setPaused(true);
        this.emit("trackDropped", guildId);
        return;
      }
      clock.stop();
      if (reason === "finished") {
        this.emit("trackEnd", guildId, position);
      } else if (reason === "loadFailed") {
        this.emit("trackFailed", guildId, position);
      }
    });
    player.on("exception", ({ exception }) => {
      this.logger.warn({ guildId, exception }, "Track exception");
      this.emit("trackFailed", guildId, clock.now());
    });
    player.on("stuck", ({ thresholdMs }) => {
      this.logger.warn({ guildId, thresholdMs }, "Track stuck");
      this.emit("trackFailed", guildId, clock.now());
    });
    player.on("closed", ({ code, reason }) => {
      this.logger.warn({ guildId, code, reason }, "Voice connection closed");
      if (code !== VOICE_CHANNEL_CHANGED) {
        this.dropConnection(guildId);
      }
    });
  }

  private onVoiceStateUpdate(before: VoiceState, after: VoiceState): void {
    const guildId = after.guild.id;
    if (after.id !== this.client.user?.id || before.channelId === after.channelId || !this.hasConnection(guildId)) {
      return;
    }

    if (!after.channelId) {
      this.dropConnection(guildId);
    } else if (before.channelId) {
      this.emit("voiceMoved", guildId, after.channelId);
    }
  }

  private dropConnection(guildId: string): void {
    if (this.leaving.has(guildId)) {
      return;
    }
    const position = this.getPosition(guildId);
    void this.leave(guildId)
      .catch((error) => this.logger.warn({ err: error, guildId }, "Failed to clean up the voice connection"))
      .finally(() => this.emit("voiceDisconnected", guildId, position));
  }
}

function mapTrack({ encoded, info }: Track): ResolvedTrack {
  return {
    trackId: info.identifier,
    title: info.title,
    author: info.author || undefined,
    url: info.uri ?? `https://www.youtube.com/watch?v=${info.identifier}`,
    durationMs: info.isStream ? 0 : info.length,
    artworkUrl: info.artworkUrl,
    encodedTrack: encoded
  };
}

function isConnectionError(error: unknown): boolean {
  const cause = error instanceof Error && error.cause ? toMessage(error.cause) : "";
  return /Can't find any nodes|ECONNREFUSED|ENOTFOUND|Websocket closed before|socket hang up|fetch failed/.test(
    `${toMessage(error)} ${cause}`
  );
}
