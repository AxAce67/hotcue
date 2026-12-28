import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder
} from "discord.js";
import type { CommandContext } from "../commands/context.js";
import { getMessages } from "../i18n/messages.js";
import type { MusicService } from "../queue/music-service.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import { formatDuration, trackLink, trackTitle, truncate } from "../utils/format.js";
import { COLORS, formatLength, trackCard, trackDetails } from "./cards.js";
import type { ControlPanelService } from "./control-panel-service.js";
import { replyPrivately, toMessage, type ComponentInteraction } from "./reply.js";
import { SessionStore, type Session } from "./sessions.js";

const PAGE_SIZE = 10;

interface QueueSession extends Session {
  page: number;
  selected: { index: number; trackId: string } | null;
}

export class QueueViewer {
  private readonly sessions = new SessionStore<QueueSession>();

  constructor(
    private readonly music: MusicService,
    private readonly panel: ControlPanelService,
    private readonly settings: SettingsRepository
  ) {}

  async show(context: CommandContext): Promise<void> {
    const session: QueueSession = { guildId: context.guildId, ownerId: context.userId, page: 0, selected: null };
    const message = await context.respond(this.render(session));
    if (message) {
      this.sessions.add(message.id, session);
    }
  }

  /** Returns false when the interaction belongs to something else. */
  async handle(interaction: ComponentInteraction): Promise<boolean> {
    const [prefix, action, guildId] = interaction.customId.split(":");
    if (prefix !== "queueview" || !guildId) {
      return false;
    }

    const text = getMessages(this.settings.getLanguage(guildId));
    const session = await this.sessions.open(interaction, text.queueExpired, text.queueOwnerOnly);
    if (!session) {
      return true;
    }

    if (interaction.isStringSelectMenu()) {
      const [index, ...trackId] = interaction.values[0]!.split(":");
      session.selected = { index: Number(index), trackId: trackId.join(":") };
    } else if (action === "close") {
      await this.sessions.close(interaction);
      return true;
    } else if ((action === "remove" || action === "top") && session.selected) {
      await this.changeQueue(interaction, session, action);
      return true;
    } else {
      session.page += action === "next" ? 1 : action === "prev" ? -1 : 0;
      session.selected = null;
    }

    await interaction.update(toMessage(this.render(session)));
    return true;
  }

  private async changeQueue(
    interaction: ComponentInteraction,
    session: QueueSession,
    action: "remove" | "top"
  ): Promise<void> {
    const { guildId } = session;
    const { index, trackId } = session.selected!;
    session.selected = null;
    if (!interaction.inCachedGuild()) {
      return;
    }
    this.music.requireVoiceAccess(guildId, interaction.member.voice.channelId);

    await interaction.deferUpdate();
    try {
      if (action === "remove") {
        const removed = await this.music.removeUpcoming(guildId, index, trackId);
        const language = this.settings.getLanguage(guildId);
        await replyPrivately(interaction, trackCard(language, getMessages(language).queueRemoved, removed));
      } else {
        await this.music.moveToFront(guildId, index, trackId);
        session.page = 0;
      }
    } finally {
      await interaction.editReply(toMessage(this.render(session)));
    }
    await this.panel.refresh(guildId);
  }

  private render(session: QueueSession): ContainerBuilder {
    const { guildId, selected } = session;
    const text = getMessages(this.settings.getLanguage(guildId));
    const { currentTrack, upcomingTracks } = this.music.getQueue(guildId);
    const pageCount = Math.max(1, Math.ceil(upcomingTracks.length / PAGE_SIZE));
    session.page = Math.min(Math.max(session.page, 0), pageCount - 1);
    const firstIndex = session.page * PAGE_SIZE;
    const tracks = upcomingTracks.slice(firstIndex, firstIndex + PAGE_SIZE);
    const totalMs = upcomingTracks.reduce((sum, track) => sum + track.durationMs, 0);

    const lines = tracks.map((track, offset) => {
      const index = firstIndex + offset;
      const line = `${index + 1}. ${trackTitle(track, 50)}  \`${formatLength(track.durationMs, text)}\``;
      return selected?.index === index ? `**${line}**` : line;
    });
    const heading = [`## ${text.queueTitle}`];
    if (currentTrack) {
      heading.push(`${text.panelPlaying}  **${trackLink(currentTrack, 60)}**`);
    }
    const summary = [text.queueSummary(upcomingTracks.length, formatDuration(totalMs))];
    if (pageCount > 1) {
      summary.push(text.queuePage(session.page + 1, pageCount));
    }

    const card = new ContainerBuilder()
      .setAccentColor(COLORS.brand)
      .addTextDisplayComponents((display) => display.setContent(heading.join("\n")))
      .addTextDisplayComponents((display) =>
        display.setContent(
          tracks.length > 0 ? `${lines.join("\n")}\n-# ${summary.join(" ・ ")}` : text.queueEmpty
        )
      );

    if (tracks.length > 0) {
      card.addActionRowComponents(
        new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(`queueview:select:${guildId}`)
            .setPlaceholder(text.queueSelectPlaceholder)
            .addOptions(
              tracks.map((track, offset) =>
                new StringSelectMenuOptionBuilder()
                  .setLabel(truncate(`${firstIndex + offset + 1}. ${track.title}`, 100))
                  .setDescription(truncate(trackDetails(track, text), 100))
                  .setValue(`${firstIndex + offset}:${track.trackId}`)
                  .setDefault(selected?.index === firstIndex + offset)
              )
            )
        )
      );
    }

    const button = (action: string, label: string, style = ButtonStyle.Secondary, enabled = true) =>
      new ButtonBuilder()
        .setCustomId(`queueview:${action}:${guildId}`)
        .setLabel(label)
        .setStyle(style)
        .setDisabled(!enabled);
    const buttons = [button("close", text.close)];
    if (selected) {
      buttons.unshift(
        button("top", text.queuePlayNext, ButtonStyle.Primary),
        button("remove", text.queueRemove, ButtonStyle.Danger)
      );
    } else if (pageCount > 1) {
      buttons.unshift(
        button("prev", text.queuePrev, ButtonStyle.Secondary, session.page > 0),
        button("next", text.queueNext, ButtonStyle.Secondary, session.page < pageCount - 1)
      );
    }
    return card.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons));
  }
}
