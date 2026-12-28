import {
  ActionRowBuilder,
  ButtonStyle,
  ContainerBuilder,
  escapeMarkdown,
  SectionBuilder,
  type ButtonBuilder
} from "discord.js";
import type { CommandContext } from "../commands/context.js";
import { MusicBotError } from "../errors.js";
import { getMessages } from "../i18n/messages.js";
import type { MusicService, QueuePosition } from "../queue/music-service.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import type { ResolvedTrack } from "../types/music.js";
import { trackTitle, truncate } from "../utils/format.js";
import type { ControlPanelService } from "./control-panel-service.js";
import { makeButton } from "./buttons.js";
import { addedHeading, COLORS, trackCard, trackDetails } from "./cards.js";
import { deleteReplyLater, toMessage, type ComponentInteraction } from "./reply.js";
import { SessionStore, type Session } from "./sessions.js";

const MAX_RESULTS = 6;

interface SearchSession extends Session {
  query: string;
  position: QueuePosition;
  results: ResolvedTrack[];
}

export class SearchPicker {
  private readonly sessions = new SessionStore<SearchSession>();

  constructor(
    private readonly music: MusicService,
    private readonly panel: ControlPanelService,
    private readonly settings: SettingsRepository
  ) {}

  async show(
    context: CommandContext,
    query: string,
    results: ResolvedTrack[],
    position: QueuePosition
  ): Promise<void> {
    const session: SearchSession = {
      guildId: context.guildId,
      ownerId: context.userId,
      query,
      position,
      results: results.slice(0, MAX_RESULTS)
    };
    this.music.prepare(context.guildId, session.results[0]!);
    const message = await context.respond(this.render(session));
    if (message) {
      this.sessions.add(message.id, session);
    }
  }

  /** Returns false when the interaction belongs to something else. */
  async handle(interaction: ComponentInteraction): Promise<boolean> {
    const [prefix, action, guildId] = interaction.customId.split(":");
    if (prefix !== "searchpick" || !guildId) {
      return false;
    }

    const text = getMessages(this.settings.getLanguage(guildId));
    const session = await this.sessions.open(interaction, text.searchExpired, text.searchOwnerOnly);
    if (!session) {
      return true;
    }
    if (action === "close") {
      await this.sessions.close(interaction);
      return true;
    }

    if (!interaction.inCachedGuild() || !interaction.channel) {
      throw new MusicBotError("GUILD_ONLY");
    }
    const track = session.results[Number(action)];
    if (!track) {
      throw new MusicBotError("SEARCH_PICK_INVALID");
    }
    const voiceChannelId = this.music.requireVoiceAccess(guildId, interaction.member.voice.channelId);
    const language = this.settings.getLanguage(guildId);

    // Finding the stream can take a few seconds.
    await interaction.update(toMessage(trackCard(language, text.searchLoading, track)));
    const target = { guildId, voiceChannelId, textChannelId: interaction.channelId, shardId: interaction.guild.shardId };
    let startedPlayback: boolean;
    try {
      ({ startedPlayback } = await this.music.enqueueTrack(target, track, interaction.user.id, session.position));
    } catch (error) {
      await interaction.editReply(toMessage(this.render(session)));
      throw error;
    }
    this.sessions.delete(interaction.message.id);
    await this.panel.moveToBottom(guildId, interaction.channel);

    if (startedPlayback) {
      // The panel already shows the track.
      await interaction.deleteReply();
      return true;
    }
    const heading = addedHeading(text, startedPlayback, session.position);
    deleteReplyLater(interaction, await interaction.editReply(toMessage(trackCard(language, heading, track))));
    return true;
  }

  private render({ guildId, query, results }: SearchSession): ContainerBuilder {
    const text = getMessages(this.settings.getLanguage(guildId));
    const card = new ContainerBuilder()
      .setAccentColor(COLORS.brand)
      .addTextDisplayComponents((display) =>
        display.setContent(`### ${text.searchTitle(escapeMarkdown(truncate(query, 60)))}`)
      );
    results.forEach((track, index) => {
      card.addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents((display) =>
            display.setContent(`**${trackTitle(track, 70)}**\n-# ${trackDetails(track, text)}`)
          )
          .setButtonAccessory(
            makeButton(`searchpick:${index}:${guildId}`, {
              label: text.favoritesPlay,
              style: index === 0 ? ButtonStyle.Primary : ButtonStyle.Secondary
            })
          )
      );
    });
    return card.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(makeButton(`searchpick:close:${guildId}`, { label: text.close }))
    );
  }
}
