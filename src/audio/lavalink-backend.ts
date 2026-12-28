import { EventEmitter } from "node:events";
import { PermissionFlagsBits, type Client, type VoiceState } from "discord.js";
import type pino from "pino";
import { Connectors, LoadType, Shoukaku, type Player, type Track } from "shoukaku";
import type { AppConfig } from "../config/env.js";
import { MusicBotError, toMessage } from "../errors.js";
import type { ResolvedPlaylist, ResolvedTrack } from "../types/music.js";
import { normalizeVideoUrl, parseUrl } from "../utils/youtube-url.js";
import type { AudioPlayer, AudioPlayerEvents, JoinRequest, PlayableTrack, TrackSource } from "./audio-backend.js";

/** Discord moved or removed the bot. The voice state update tells which one it was. */
const VOICE_CHANNEL_CHANGED = 4014;

export class LavalinkBackend extends EventEmitter<AudioPlayerEvents> implements AudioPlayer, TrackSource {
  private readonly shoukaku: Shoukaku;
  private readonly positions = new Map<string, { position: number; updatedAt: number }>();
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
      this.positions.delete(guildId);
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
    try {
      await player.playTrack({
        track: track.encodedTrack ? { encoded: track.encodedTrack } : { identifier: track.playbackIdentifier },
        paused: false
      });
    } catch (error) {
      throw new MusicBotError("TRACK_RESOLVE_FAILED", toMessage(error), { cause: error });
    }
  }

  async setPaused(guildId: string, paused: boolean): Promise<void> {
    const player = this.getPlayer(guildId);
    const position = this.getPosition(guildId);
    await player.setPaused(paused);
    this.positions.set(guildId, { position, updatedAt: Date.now() });
  }

  async setVolume(guildId: string, volume: number): Promise<void> {
    await this.getPlayer(guildId).setGlobalVolume(volume);
  }

  async seek(guildId: string, positionMs: number): Promise<void> {
    await this.getPlayer(guildId).seekTo(positionMs);
    this.positions.set(guildId, { position: positionMs, updatedAt: Date.now() });
  }

  async stop(guildId: string): Promise<void> {
    await this.getPlayer(guildId).stopTrack();
  }

  getPosition(guildId: string): number {
    const player = this.shoukaku.players.get(guildId);
    const last = this.positions.get(guildId);
    if (!player || !last) {
      return 0;
    }
    return player.paused ? last.position : last.position + Date.now() - last.updatedAt;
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
    player.on("start", () => {
      this.positions.set(guildId, { position: 0, updatedAt: Date.now() });
    });
    player.on("update", ({ state }) => {
      this.positions.set(guildId, { position: state.position, updatedAt: Date.now() });
    });
    player.on("end", ({ reason }) => {
      this.positions.delete(guildId);
      if (reason === "finished") {
        this.emit("trackEnd", guildId);
      } else if (reason === "loadFailed") {
        this.emit("trackFailed", guildId);
      }
    });
    player.on("exception", ({ exception }) => {
      this.logger.warn({ guildId, exception }, "Track exception");
      this.emit("trackFailed", guildId);
    });
    player.on("stuck", ({ thresholdMs }) => {
      this.logger.warn({ guildId, thresholdMs }, "Track stuck");
      this.emit("trackFailed", guildId);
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
    void this.leave(guildId)
      .catch((error) => this.logger.warn({ err: error, guildId }, "Failed to clean up the voice connection"))
      .finally(() => this.emit("voiceDisconnected", guildId));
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
