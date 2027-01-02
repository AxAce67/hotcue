import { ActionRowBuilder, ButtonStyle, ContainerBuilder, type ButtonBuilder } from "discord.js";
import type { CommandContext } from "../commands/context.js";
import { MusicBotError } from "../errors.js";
import { getMessages, type Messages } from "../i18n/messages.js";
import type { MusicService } from "../queue/music-service.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import type { ResolvedTrack } from "../types/music.js";
import { formatDuration } from "../utils/format.js";
import { shuffleInPlace } from "../utils/shuffle.js";
import { makeButton } from "./buttons.js";
import { addedHeading, COLORS, textCard, trackCard } from "./cards.js";
import type { ControlPanelService } from "./control-panel-service.js";
import { deleteReplyLater, notifyPrivately, toMessage, type ComponentInteraction } from "./reply.js";
import { SessionStore, type Session } from "./sessions.js";
import { paginate, trackLines, trackMenu } from "./track-menu.js";

interface TrackListSession extends Session {
  page: number;
  selectedUrl: string | null;
}

/** A list of tracks that one can page through and play from, such as the favorites. */
export interface TrackList {
  id: string;
  canPlayAll: boolean;
  text(messages: Messages): Messages["favorites"];
  load(session: Session): ResolvedTrack[];
  /** What else can be done with the selected track. */
  action(session: Session, track: ResolvedTrack, text: Messages): { label: string; style: ButtonStyle };
  act(session: Session, track: ResolvedTrack): void;
}

export class TrackListViewer {
  private readonly sessions = new SessionStore<TrackListSession>();

  constructor(
    private readonly music: MusicService,
    private readonly panel: ControlPanelService,
    private readonly settings: SettingsRepository,
    private readonly list: TrackList
  ) {}

  async show(context: CommandContext): Promise<void> {
    const session: TrackListSession = { guildId: context.guildId, ownerId: context.userId, page: 0, selectedUrl: null };
    const message = await context.respond(this.render(session));
    if (message) {
      this.sessions.add(message.id, session);
    }
  }

  /** Returns false when the interaction belongs to something else. */
  async handle(interaction: ComponentInteraction): Promise<boolean> {
    const [prefix, action, guildId] = interaction.customId.split(":");
    if (prefix !== this.list.id || !guildId) {
      return false;
    }

    const text = this.list.text(getMessages(this.settings.getLanguage(guildId)));
    const session = await this.sessions.open(interaction, text.expired, text.ownerOnly);
    if (!session) {
      return true;
    }

    if (interaction.isStringSelectMenu()) {
      session.selectedUrl = interaction.values[0]!;
    } else if (action === "close") {
      await this.sessions.close(interaction);
      return true;
    } else if (action === "play" || action === "all" || action === "shuffle") {
      await this.play(interaction, session, action);
      return true;
    } else if (action === "act") {
      const track = this.list.load(session).find(({ url }) => url === session.selectedUrl);
      if (track) {
        this.list.act(session, track);
      }
    } else {
      session.page += action === "next" ? 1 : action === "prev" ? -1 : 0;
      session.selectedUrl = null;
    }

    await interaction.update(toMessage(this.render(session)));
    return true;
  }

  private async play(
    interaction: ComponentInteraction,
    session: TrackListSession,
    action: "play" | "all" | "shuffle"
  ): Promise<void> {
    if (!interaction.inCachedGuild() || !interaction.channel) {
      throw new MusicBotError("GUILD_ONLY");
    }
    const { guildId } = session;
    const saved = this.list.load(session);
    const tracks = action === "play" ? saved.filter((track) => track.url === session.selectedUrl) : saved;
    if (tracks.length === 0) {
      throw new MusicBotError("SEARCH_PICK_INVALID");
    }
    if (action === "shuffle") {
      shuffleInPlace(tracks);
    }
    const voiceChannelId = this.music.requireVoiceAccess(guildId, interaction.member.voice.channelId);

    await interaction.deferUpdate();
    const target = { guildId, voiceChannelId, textChannelId: interaction.channelId, shardId: interaction.guild.shardId };
    const { track, trackCount, leftOut, startedPlayback } = await this.music.enqueueTracks(target, tracks, session.ownerId);
    session.selectedUrl = null;
    const language = this.settings.getLanguage(guildId);
    const text = getMessages(language);
    if (action !== "play") {
      // Nothing is left to choose, so the list makes room for the panel.
      this.sessions.delete(interaction.message.id);
      const lines = [text.favoritesQueued(trackCount), ...(leftOut > 0 ? [`-# ${text.queueLeftOut(leftOut)}`] : [])];
      const notice = toMessage(textCard(lines.join("\n")));
      deleteReplyLater(interaction, await interaction.editReply(notice));
      await this.panel.moveToBottom(guildId, interaction.channel);
      return;
    }
    await interaction.editReply(toMessage(this.render(session)));
    await this.panel.moveToBottom(guildId, interaction.channel);
    await notifyPrivately(interaction, trackCard(language, addedHeading(text, startedPlayback, "end"), track));
  }

  private render(session: TrackListSession): ContainerBuilder {
    const { guildId, selectedUrl } = session;
    const text = getMessages(this.settings.getLanguage(guildId));
    const listText = this.list.text(text);
    const tracks = this.list.load(session);
    const page = paginate(tracks, session.page);
    session.page = page.page;
    const selectedIndex = selectedUrl ? tracks.findIndex((track) => track.url === selectedUrl) : -1;

    const card = new ContainerBuilder().setAccentColor(COLORS.brand);
    if (tracks.length === 0) {
      card.addTextDisplayComponents((display) =>
        display.setContent(`## ${listText.title}\n${listText.empty}`)
      );
    } else {
      card.addTextDisplayComponents((display) =>
        display.setContent(
          `## ${listText.title}\n${trackLines(page, selectedIndex, text)}\n-# ${this.summary(tracks, page, text)}`
        )
      );
      card.addActionRowComponents(
        trackMenu<ResolvedTrack>(
          {
            customId: `${this.list.id}:select:${guildId}`,
            placeholder: listText.placeholder,
            tracks: page.items,
            firstIndex: page.firstIndex,
            selectedIndex,
            value: (track) => track.url
          },
          text
        )
      );
    }

    const button = (action: string, label: string, style = ButtonStyle.Secondary, enabled = true) =>
      makeButton(`${this.list.id}:${action}:${guildId}`, { label, style, enabled });
    const buttons = [button("close", text.close)];
    const selected = tracks[selectedIndex];
    if (selected) {
      const { label, style } = this.list.action(session, selected, text);
      buttons.unshift(
        button("play", text.favoritesPlay, ButtonStyle.Primary),
        button("act", label, style)
      );
    } else if (tracks.length > 0) {
      if (page.pageCount > 1) {
        buttons.unshift(
          button("prev", text.queuePrev, ButtonStyle.Secondary, page.page > 0),
          button("next", text.queueNext, ButtonStyle.Secondary, page.page < page.pageCount - 1)
        );
      }
      if (this.list.canPlayAll) {
        buttons.unshift(
          button("all", text.favoritesPlayAll, ButtonStyle.Primary),
          button("shuffle", text.favoritesPlayShuffled, ButtonStyle.Secondary, tracks.length > 1)
        );
      }
    }
    return card.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons));
  }

  private summary(tracks: ResolvedTrack[], page: { page: number; pageCount: number }, text: Messages) {
    const totalMs = tracks.reduce((sum, track) => sum + track.durationMs, 0);
    const parts = [text.queueSummary(tracks.length, formatDuration(totalMs))];
    if (page.pageCount > 1) {
      parts.push(text.queuePage(page.page + 1, page.pageCount));
    }
    return parts.join(" ・ ");
  }
}
