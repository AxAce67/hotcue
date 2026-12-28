import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder } from "discord.js";
import type { CommandContext } from "../commands/context.js";
import { MusicBotError } from "../errors.js";
import { getMessages } from "../i18n/messages.js";
import type { MusicService } from "../queue/music-service.js";
import type { FavoritesRepository } from "../storage/favorites-repository.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import type { ResolvedTrack } from "../types/music.js";
import { formatDuration } from "../utils/format.js";
import { shuffleInPlace } from "../utils/shuffle.js";
import { addedHeading, COLORS, textCard, trackCard } from "./cards.js";
import type { ControlPanelService } from "./control-panel-service.js";
import { replyPrivately, toMessage, type ComponentInteraction } from "./reply.js";
import { SessionStore, type Session } from "./sessions.js";
import { paginate, trackLines, trackMenu } from "./track-menu.js";

interface FavoritesSession extends Session {
  page: number;
  selectedUrl: string | null;
}

export class FavoritesViewer {
  private readonly sessions = new SessionStore<FavoritesSession>();

  constructor(
    private readonly music: MusicService,
    private readonly panel: ControlPanelService,
    private readonly favorites: FavoritesRepository,
    private readonly settings: SettingsRepository
  ) {}

  async show(context: CommandContext): Promise<void> {
    const session: FavoritesSession = { guildId: context.guildId, ownerId: context.userId, page: 0, selectedUrl: null };
    const message = await context.respond(this.render(session));
    if (message) {
      this.sessions.add(message.id, session);
    }
  }

  /** Returns false when the interaction belongs to something else. */
  async handle(interaction: ComponentInteraction): Promise<boolean> {
    const [prefix, action, guildId] = interaction.customId.split(":");
    if (prefix !== "favorites" || !guildId) {
      return false;
    }

    const text = getMessages(this.settings.getLanguage(guildId));
    const session = await this.sessions.open(interaction, text.favoritesExpired, text.favoritesOwnerOnly);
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
    } else if (action === "remove" && session.selectedUrl) {
      this.favorites.remove(session.ownerId, session.selectedUrl);
      session.selectedUrl = null;
    } else {
      session.page += action === "next" ? 1 : action === "prev" ? -1 : 0;
      session.selectedUrl = null;
    }

    await interaction.update(toMessage(this.render(session)));
    return true;
  }

  private async play(
    interaction: ComponentInteraction,
    session: FavoritesSession,
    action: "play" | "all" | "shuffle"
  ): Promise<void> {
    if (!interaction.inCachedGuild() || !interaction.channel) {
      throw new MusicBotError("GUILD_ONLY");
    }
    const { guildId } = session;
    const saved = this.favorites.list(session.ownerId);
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
    const { track, startedPlayback } = await this.music.enqueueTracks(target, tracks, session.ownerId);
    session.selectedUrl = null;
    await interaction.editReply(toMessage(this.render(session)));
    await this.panel.moveToBottom(guildId, interaction.channel);

    const language = this.settings.getLanguage(guildId);
    const text = getMessages(language);
    const card =
      action === "play"
        ? trackCard(language, addedHeading(text, startedPlayback, "end"), track)
        : textCard(text.favoritesQueued(tracks.length));
    await replyPrivately(interaction, card);
  }

  private render(session: FavoritesSession): ContainerBuilder {
    const { guildId, ownerId, selectedUrl } = session;
    const text = getMessages(this.settings.getLanguage(guildId));
    const tracks = this.favorites.list(ownerId);
    const page = paginate(tracks, session.page);
    session.page = page.page;
    const selectedIndex = selectedUrl ? tracks.findIndex((track) => track.url === selectedUrl) : -1;

    const card = new ContainerBuilder().setAccentColor(COLORS.brand);
    if (tracks.length === 0) {
      card.addTextDisplayComponents((display) =>
        display.setContent(`## ${text.favoritesTitle}\n${text.favoritesEmpty}`)
      );
    } else {
      card.addTextDisplayComponents((display) =>
        display.setContent(
          `## ${text.favoritesTitle}\n${trackLines(page, selectedIndex, text)}\n-# ${this.summary(tracks, page, text)}`
        )
      );
      card.addActionRowComponents(
        trackMenu<ResolvedTrack>(
          {
            customId: `favorites:select:${guildId}`,
            placeholder: text.favoritesSelectPlaceholder,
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
      new ButtonBuilder()
        .setCustomId(`favorites:${action}:${guildId}`)
        .setLabel(label)
        .setStyle(style)
        .setDisabled(!enabled);
    const buttons = [button("close", text.close)];
    if (selectedIndex >= 0) {
      buttons.unshift(
        button("play", text.favoritesPlay, ButtonStyle.Primary),
        button("remove", text.favoritesRemove, ButtonStyle.Danger)
      );
    } else if (tracks.length > 0) {
      if (page.pageCount > 1) {
        buttons.unshift(
          button("prev", text.queuePrev, ButtonStyle.Secondary, page.page > 0),
          button("next", text.queueNext, ButtonStyle.Secondary, page.page < page.pageCount - 1)
        );
      }
      buttons.unshift(
        button("all", text.favoritesPlayAll, ButtonStyle.Primary),
        button("shuffle", text.favoritesPlayShuffled, ButtonStyle.Secondary, tracks.length > 1)
      );
    }
    return card.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons));
  }

  private summary(tracks: ResolvedTrack[], page: { page: number; pageCount: number }, text: ReturnType<typeof getMessages>) {
    const totalMs = tracks.reduce((sum, track) => sum + track.durationMs, 0);
    const parts = [text.queueSummary(tracks.length, formatDuration(totalMs))];
    if (page.pageCount > 1) {
      parts.push(text.queuePage(page.page + 1, page.pageCount));
    }
    return parts.join(" ・ ");
  }
}
