import { MusicBotError } from "../errors.js";
import { getMessages, isLanguageCode, type Messages } from "../i18n/messages.js";
import type { JoinContext, MusicService, QueuePosition } from "../queue/music-service.js";
import type { FavoritesRepository } from "../storage/favorites-repository.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import type { StatsRepository } from "../storage/stats-repository.js";
import type { ControlPanelService } from "../ui/control-panel-service.js";
import { addedHeading, helpCard, playlistCard, statsCard, textCard, trackCard } from "../ui/cards.js";
import type { QueueViewer } from "../ui/queue-viewer.js";
import type { SearchPicker } from "../ui/search-picker.js";
import type { SettingsView } from "../ui/settings-view.js";
import type { Suggestions } from "../ui/suggestions.js";
import type { TrackListViewer } from "../ui/track-list-viewer.js";
import { toggleFavorite } from "../ui/track-lists.js";
import { formatDuration, parsePosition } from "../utils/format.js";
import { getVideoId, isMixUrl, isPlaylistUrl, isYoutubeUrl, parseUrl } from "../utils/youtube-url.js";
import type { CommandContext } from "./context.js";
import type { CommandName, PanelOnlyAction } from "./definitions.js";

type Command = (context: CommandContext, argument: string) => Promise<void>;
type Did = Messages["did"];

const SEEK_STEP_MS = 10_000;

export class CommandHandler {
  private readonly commands: Record<CommandName | PanelOnlyAction, Command> = {
    help: (context) => this.help(context),
    stats: (context) => this.showStats(context),
    join: (context) => this.join(context),
    play: (context, query) => this.play(context, query, "end"),
    playnext: (context, query) => this.play(context, query, "next"),
    playlist: (context, url) => this.playlist(context, url, "end"),
    pause: (context) => this.pause(context),
    previous: (context) => this.previous(context),
    seek: (context, position) => this.seek(context, position),
    volume: (context, percent) => this.volume(context, percent),
    repeat: (context) => this.repeat(context),
    shuffle: (context) => this.shuffle(context),
    lang: (context, language) => this.setLanguage(context, language),
    skip: (context) => this.skip(context),
    stop: (context) => this.stop(context),
    queue: (context) => this.queueViewer.show(context),
    like: (context) => this.like(context),
    favorites: (context) => this.favoritesViewer.show(context),
    history: (context) => this.historyViewer.show(context),
    autoplay: (context) => this.autoplay(context),
    settings: (context) => this.settingsView.show(context),
    leave: (context) => this.leave(context),
    rewind: (context) => this.seekBy(context, -SEEK_STEP_MS),
    forward: (context) => this.seekBy(context, SEEK_STEP_MS),
    undo: (context) => this.undo(context)
  };

  constructor(
    private readonly music: MusicService,
    private readonly panel: ControlPanelService,
    private readonly queueViewer: QueueViewer,
    private readonly searchPicker: SearchPicker,
    private readonly favoritesViewer: TrackListViewer,
    private readonly historyViewer: TrackListViewer,
    private readonly settingsView: SettingsView,
    private readonly favorites: FavoritesRepository,
    private readonly settings: SettingsRepository,
    private readonly stats: StatsRepository,
    private readonly suggestions: Pick<Suggestions, "recall">,
    private readonly prefix: string
  ) {}

  async run(name: CommandName | PanelOnlyAction, context: CommandContext, argument = ""): Promise<void> {
    await this.commands[name](context, argument.trim());
  }

  private async help(context: CommandContext): Promise<void> {
    await context.respond(helpCard(this.settings.getLanguage(context.guildId), this.prefix));
  }

  private async showStats(context: CommandContext): Promise<void> {
    const guilds = context.client.guilds.cache;
    const view = {
      ...this.stats.getStats(),
      guildCount: guilds.size,
      memberCount: guilds.reduce((sum, guild) => sum + guild.memberCount, 0)
    };
    await context.respond(statsCard(this.settings.getLanguage(context.guildId), view));
  }

  private async join(context: CommandContext): Promise<void> {
    await this.music.join(this.requireVoice(context));
    await this.notify(context, this.text(context).vcJoined);
  }

  private async play(context: CommandContext, query: string, position: QueuePosition): Promise<void> {
    if (!query) {
      throw new MusicBotError("QUERY_REQUIRED");
    }
    const target = this.requireVoice(context);

    if (!parseUrl(query)) {
      const results = await this.music.search(query);
      if (results.length === 0) {
        throw new MusicBotError("TRACK_NOT_FOUND", query);
      }
      await this.searchPicker.show(context, query, results, position);
      return;
    }

    if (!isYoutubeUrl(query)) {
      throw new MusicBotError("UNSUPPORTED_URL");
    }
    if (isPlaylistUrl(query) && !getVideoId(query)) {
      await this.playlist(context, query, position);
      return;
    }

    const known = this.suggestions.recall(query);
    const { track, startedPlayback } = known
      ? await this.music.enqueueTrack(target, known, context.userId, position)
      : await this.music.enqueueUrl(target, query, context.userId, position);
    await this.panel.moveToBottom(context.guildId, context.channel);
    const language = this.settings.getLanguage(context.guildId);
    const heading = addedHeading(getMessages(language), startedPlayback, position);
    await context.respond(trackCard(language, heading, track), { notice: true });
  }

  private async playlist(context: CommandContext, url: string, position: QueuePosition): Promise<void> {
    if (!isPlaylistUrl(url)) {
      throw new MusicBotError("PLAYLIST_URL_REQUIRED");
    }

    const target = this.requireVoice(context);
    const result = await this.music.enqueuePlaylist(target, url, context.userId, position);
    await this.panel.moveToBottom(context.guildId, context.channel);
    const language = this.settings.getLanguage(context.guildId);
    await context.respond(playlistCard(language, result, isMixUrl(url)), { notice: true });
  }

  private async pause(context: CommandContext): Promise<void> {
    const text = this.text(context);
    const queue = this.music.getQueue(context.guildId);

    if (!queue.currentTrack && queue.upcomingTracks.length > 0) {
      if (!context.voiceChannelId) {
        throw new MusicBotError("RESUME_VOICE_REQUIRED");
      }
      await this.music.resumeFromQueue(this.requireVoice(context));
      await this.updatePanel(context, text.resumed, (did, user) => did.resumed(user));
      return;
    }

    this.requireVoice(context);
    const state = await this.music.togglePause(context.guildId);
    await this.updatePanel(context, state.isPaused ? text.paused : text.resumed, (did, user) =>
      state.isPaused ? did.paused(user) : did.resumed(user)
    );
  }

  private async skip(context: CommandContext): Promise<void> {
    this.requireVoice(context);
    const { guildId, userId, listenerIds } = context;
    const vote = await this.music.voteSkip(guildId, userId, listenerIds);
    if (vote) {
      const { votes, needed } = vote;
      await this.updatePanel(context, this.text(context).skipVoted(votes, needed), (did, user) => did.voted(user, votes, needed));
      return;
    }
    await this.updatePanel(context, this.text(context).trackSkipped, (did, user) => did.skipped(user));
  }

  private async previous(context: CommandContext): Promise<void> {
    await this.music.previous(this.requireVoice(context));
    await this.updatePanel(context, this.text(context).previousTrack, (did, user) => did.wentBack(user));
  }

  private async seek(context: CommandContext, input: string): Promise<void> {
    const position = parsePosition(input);
    if (position === null) {
      throw new MusicBotError("SEEK_INVALID");
    }
    this.requireVoice(context);
    if (position > this.music.getPlaybackPosition(context.guildId)) {
      this.requireNoVote(context, { requesterMay: true });
    }
    await this.music.seek(context.guildId, position);
    await this.showSeeked(context, position);
  }

  private async seekBy(context: CommandContext, offsetMs: number): Promise<void> {
    this.requireVoice(context);
    if (offsetMs > 0) {
      this.requireNoVote(context, { requesterMay: true });
    }
    await this.showSeeked(context, await this.music.seekBy(context.guildId, offsetMs));
  }

  private async showSeeked(context: CommandContext, positionMs: number): Promise<void> {
    const position = formatDuration(positionMs);
    await this.updatePanel(context, this.text(context).seeked(position), (did, user) => did.seeked(user, position));
  }

  private async volume(context: CommandContext, input: string): Promise<void> {
    if (!/^\d{1,3}%?$/.test(input) || Number.parseInt(input, 10) > 100) {
      throw new MusicBotError("VOLUME_INVALID");
    }
    this.requireVoice(context);
    const volume = await this.music.setVolume(context.guildId, Number.parseInt(input, 10));
    await this.updatePanel(context, this.text(context).volumeSet(volume), (did, user) => did.volume(user, volume));
  }

  private async repeat(context: CommandContext): Promise<void> {
    this.requireVoice(context);
    const { repeatMode } = await this.music.cycleRepeat(context.guildId);
    await this.updatePanel(context, this.text(context).repeatSet[repeatMode], (did, user) => did.repeat[repeatMode](user));
  }

  private async shuffle(context: CommandContext): Promise<void> {
    this.requireVoice(context);
    const text = this.text(context);
    const { upcomingTracks } = await this.music.shuffle(context.guildId);
    if (upcomingTracks.length > 1) {
      await this.updatePanel(context, text.shuffled, (did, user) => did.shuffled(user));
    } else {
      await this.updatePanel(context, text.shuffleInsufficient);
    }
  }

  private async autoplay(context: CommandContext): Promise<void> {
    this.requireVoice(context);
    const enabled = !this.settings.hasAutoplay(context.guildId);
    this.music.setAutoplay(context.guildId, enabled);
    await this.updatePanel(context, this.text(context).autoplaySet[enabled ? "on" : "off"], (did, user) =>
      did.autoplay(user, enabled)
    );
  }

  private async stop(context: CommandContext): Promise<void> {
    this.requireVoice(context);
    this.requireNoVote(context);
    await this.music.stop(context.guildId);
    await this.updatePanel(context, this.text(context).stopped, (did, user) => did.stopped(user));
  }

  private async undo(context: CommandContext): Promise<void> {
    await this.music.undoStop(this.requireVoice(context));
    await this.updatePanel(context, this.text(context).undone, (did, user) => did.undid(user));
  }

  /** Everyone has their own list, so this needs no access to the voice channel. */
  private async like(context: CommandContext): Promise<void> {
    const { currentTrack } = this.music.getQueue(context.guildId);
    if (!currentTrack) {
      throw new MusicBotError("QUEUE_EMPTY");
    }

    const language = this.settings.getLanguage(context.guildId);
    const text = getMessages(language);
    const saved = toggleFavorite(this.favorites, context.userId, currentTrack);
    const heading = saved ? text.favoriteAdded : text.favoriteRemoved;
    await context.respond(trackCard(language, heading, currentTrack), { notice: true });
  }

  private async leave(context: CommandContext): Promise<void> {
    this.requireVoice(context);
    this.requireNoVote(context);
    await this.panel.remove(context.guildId);
    await this.music.leave(context.guildId);
    this.noteAction(context, (did, user) => did.left(user));
    await this.panel.moveToBottom(context.guildId, context.channel);
    if (context.source !== "button") {
      await this.notify(context, this.text(context).leftVoice);
    }
  }

  private async setLanguage(context: CommandContext, language: string): Promise<void> {
    if (!isLanguageCode(language)) {
      throw new MusicBotError("INVALID_LANGUAGE");
    }
    this.settings.setLanguage(context.guildId, language);
    await this.panel.refresh(context.guildId);
    const text = getMessages(language);
    await this.notify(context, text.languageSet(text.languageName));
  }

  private noteAction(context: CommandContext, describe: (did: Did, user: string) => string): void {
    this.panel.noteAction(context.guildId, describe(this.text(context).did, `<@${context.userId}>`));
  }

  /** A button press shows its result in the panel itself. A command also gets an answer. */
  private async updatePanel(
    context: CommandContext,
    message: string,
    describe?: (did: Did, user: string) => string
  ): Promise<void> {
    if (describe) {
      this.noteAction(context, describe);
    }
    if (context.source === "button") {
      await this.panel.refresh(context.guildId);
      return;
    }
    await this.panel.moveToBottom(context.guildId, context.channel);
    await this.notify(context, message);
  }

  private async notify(context: CommandContext, message: string): Promise<void> {
    await context.respond(textCard(message), { notice: true });
  }

  /** Where skipping needs a vote, nobody should be able to end a track for the others in another way. */
  private requireNoVote({ guildId, userId, listenerIds, canManage }: CommandContext, { requesterMay = false } = {}): void {
    const { currentTrack } = this.music.getQueue(guildId);
    const isAlone = listenerIds.every((id) => id === userId);
    if (!this.settings.hasVoteSkip(guildId) || !currentTrack || canManage || isAlone) {
      return;
    }
    if (!requesterMay || currentTrack.requestedBy !== userId) {
      throw new MusicBotError("VOTE_REQUIRED");
    }
  }

  requireVoice(context: CommandContext): JoinContext {
    return {
      guildId: context.guildId,
      voiceChannelId: this.music.requireVoiceAccess(context.guildId, context.voiceChannelId),
      textChannelId: context.channel.id,
      shardId: context.shardId
    };
  }

  private text(context: CommandContext): Messages {
    return getMessages(this.settings.getLanguage(context.guildId));
  }
}
