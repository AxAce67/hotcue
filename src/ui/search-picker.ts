import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  escapeMarkdown,
  MessageFlags,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder
} from "discord.js";
import { deleteLater, type CommandContext } from "../commands/context.js";
import { MusicBotError } from "../errors.js";
import { getMessages } from "../i18n/messages.js";
import type { MusicService, QueuePosition } from "../queue/music-service.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import type { ResolvedTrack } from "../types/music.js";
import { trackLink, truncate } from "../utils/format.js";
import type { ControlPanelService } from "./control-panel-service.js";
import { addedHeading, COLORS, trackCard, trackDetails } from "./cards.js";
import { toMessage, type ComponentInteraction } from "./reply.js";
import { SessionStore, type Session } from "./sessions.js";

const MAX_RESULTS = 8;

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
    const [prefix, , guildId] = interaction.customId.split(":");
    if (prefix !== "searchpick" || !guildId) {
      return false;
    }

    const text = getMessages(this.settings.getLanguage(guildId));
    const session = await this.sessions.open(interaction, text.searchExpired, text.searchOwnerOnly);
    if (!session) {
      return true;
    }
    if (interaction.isButton()) {
      await this.sessions.close(interaction);
      return true;
    }

    if (!interaction.inCachedGuild() || !interaction.channel) {
      throw new MusicBotError("GUILD_ONLY");
    }
    const track = session.results[Number(interaction.values[0])];
    if (!track) {
      throw new MusicBotError("SEARCH_PICK_INVALID");
    }
    const voiceChannelId = this.music.requireVoiceAccess(guildId, interaction.member.voice.channelId);

    // Finding the stream can take longer than the three seconds that Discord waits.
    await interaction.deferUpdate();
    const target = { guildId, voiceChannelId, textChannelId: interaction.channelId, shardId: interaction.guild.shardId };
    const { startedPlayback } = await this.music.enqueueTrack(target, track, interaction.user.id, session.position);
    this.sessions.delete(interaction.message.id);
    await this.panel.moveToBottom(guildId, interaction.channel);

    const message = await interaction.editReply(
      toMessage(trackCard(this.settings.getLanguage(guildId), addedHeading(text, startedPlayback, session.position), track))
    );
    if (!interaction.message.flags.has(MessageFlags.Ephemeral)) {
      deleteLater(message);
    }
    return true;
  }

  private render({ guildId, query, results }: SearchSession): ContainerBuilder {
    const text = getMessages(this.settings.getLanguage(guildId));
    const lines = results.map(
      (track, index) => `${index + 1}. ${trackLink(track, 60)}\n-# ${trackDetails(track, text)}`
    );
    return new ContainerBuilder()
      .setAccentColor(COLORS.brand)
      .addTextDisplayComponents((display) =>
        display.setContent(`### ${text.searchTitle(escapeMarkdown(truncate(query, 60)))}`)
      )
      .addTextDisplayComponents((display) => display.setContent(lines.join("\n")))
      .addActionRowComponents(
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(`searchpick:select:${guildId}`)
            .setPlaceholder(text.searchPlaceholder)
            .addOptions(
              results.map((track, index) =>
                new StringSelectMenuOptionBuilder()
                  .setLabel(truncate(`${index + 1}. ${track.title}`, 100))
                  .setDescription(truncate(trackDetails(track, text), 100))
                  .setValue(String(index))
              )
            )
        )
      )
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`searchpick:close:${guildId}`)
            .setLabel(text.close)
            .setStyle(ButtonStyle.Secondary)
        )
      );
  }
}
