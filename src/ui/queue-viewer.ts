import {
  ActionRowBuilder,
  ButtonStyle,
  ContainerBuilder,
  type ButtonBuilder
} from "discord.js";
import type { CommandContext } from "../commands/context.js";
import { getMessages } from "../i18n/messages.js";
import type { MusicService } from "../queue/music-service.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import { formatDuration, trackLink, trackTitle } from "../utils/format.js";
import { makeButton } from "./buttons.js";
import { COLORS, trackCard } from "./cards.js";
import type { ControlPanelService } from "./control-panel-service.js";
import { notifyPrivately, toMessage, type ComponentInteraction } from "./reply.js";
import { SessionStore, type Session } from "./sessions.js";
import { paginate, trackLines, trackMenu } from "./track-menu.js";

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
    } else if (action === "shuffle" || ((action === "remove" || action === "top") && session.selected)) {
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
    action: "remove" | "top" | "shuffle"
  ): Promise<void> {
    const { guildId } = session;
    const { selected } = session;
    session.selected = null;
    if (!interaction.inCachedGuild()) {
      return;
    }
    this.music.requireVoiceAccess(guildId, interaction.member.voice.channelId);

    const { did } = getMessages(this.settings.getLanguage(guildId));
    const user = `<@${interaction.user.id}>`;

    await interaction.deferUpdate();
    try {
      if (!selected) {
        await this.music.shuffle(guildId);
        this.panel.noteAction(guildId, did.shuffled(user));
        session.page = 0;
      } else if (action === "remove") {
        const removed = await this.music.removeUpcoming(guildId, selected.index, selected.trackId);
        this.panel.noteAction(guildId, did.removed(user, trackTitle(removed, 40)));
        const language = this.settings.getLanguage(guildId);
        await notifyPrivately(interaction, trackCard(language, getMessages(language).queueRemoved, removed));
      } else {
        const moved = await this.music.moveToFront(guildId, selected.index, selected.trackId);
        this.panel.noteAction(guildId, did.movedUp(user, trackTitle(moved, 40)));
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
    const page = paginate(upcomingTracks, session.page);
    const { pageCount, items: tracks } = page;
    session.page = page.page;
    const totalMs = upcomingTracks.reduce((sum, track) => sum + track.durationMs, 0);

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
          tracks.length > 0 ? `${trackLines(page, selected?.index, text)}\n-# ${summary.join(" ・ ")}` : this.settings.hasAutoplay(guildId) && currentTrack
              ? text.queueAutoplay
              : text.queueEmpty
        )
      );

    if (tracks.length > 0) {
      card.addActionRowComponents(
        trackMenu(
          {
            customId: `queueview:select:${guildId}`,
            placeholder: text.queueSelectPlaceholder,
            tracks,
            firstIndex: page.firstIndex,
            selectedIndex: selected?.index,
            value: (track, index) => `${index}:${track.trackId}`
          },
          text
        )
      );
    }

    const button = (action: string, label: string, style = ButtonStyle.Secondary, enabled = true) =>
      makeButton(`queueview:${action}:${guildId}`, { label, style, enabled });
    const buttons = [button("close", text.close)];
    if (selected) {
      buttons.unshift(
        button("top", text.queuePlayNext, ButtonStyle.Primary),
        button("remove", text.queueRemove, ButtonStyle.Danger)
      );
    } else {
      buttons.unshift(
        button("shuffle", text.queueShuffle, ButtonStyle.Secondary, upcomingTracks.length > 1),
        makeButton(`music:history:${guildId}`, { label: text.buttonHistory })
      );
      if (pageCount > 1) {
        buttons.unshift(
          button("prev", text.queuePrev, ButtonStyle.Secondary, session.page > 0),
          button("next", text.queueNext, ButtonStyle.Secondary, session.page < pageCount - 1)
        );
      }
    }
    return card.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons));
  }
}
