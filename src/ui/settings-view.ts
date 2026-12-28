import {
  ActionRowBuilder,
  ButtonStyle,
  ContainerBuilder,
  SectionBuilder,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  type ButtonBuilder
} from "discord.js";
import type { CommandContext } from "../commands/context.js";
import { MusicBotError } from "../errors.js";
import { getMessages } from "../i18n/messages.js";
import type { MusicService } from "../queue/music-service.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import type { RepeatMode } from "../types/music.js";
import { makeButton } from "./buttons.js";
import { COLORS } from "./cards.js";
import type { ControlPanelService } from "./control-panel-service.js";
import { toMessage, type ComponentInteraction } from "./reply.js";

const VOLUME_STEP = 10;
const REPEAT_MODES: RepeatMode[] = ["off", "track", "queue"];

/** Settings belong to the server, so the message needs no session and never expires. */
export class SettingsView {
  constructor(
    private readonly music: MusicService,
    private readonly panel: ControlPanelService,
    private readonly settings: SettingsRepository
  ) {}

  async show(context: CommandContext): Promise<void> {
    await context.respond(this.render(context.guildId));
  }

  /** Returns false when the interaction belongs to something else. */
  async handle(interaction: ComponentInteraction): Promise<boolean> {
    const [prefix, action] = interaction.customId.split(":");
    if (prefix !== "settings") {
      return false;
    }
    if (!interaction.inCachedGuild()) {
      throw new MusicBotError("GUILD_ONLY");
    }
    const { guildId } = interaction;
    if (action === "close") {
      await interaction.deferUpdate();
      await interaction.deleteReply();
      return true;
    }
    if (action !== "language") {
      this.music.requireVoiceAccess(guildId, interaction.member.voice.channelId);
    }

    await interaction.deferUpdate();
    if (interaction.isStringSelectMenu()) {
      const mode = REPEAT_MODES.find((known) => known === interaction.values[0]) ?? "off";
      await this.music.setRepeat(guildId, () => mode);
    } else if (action === "quieter" || action === "louder") {
      const volume = this.settings.getVolume(guildId) + (action === "louder" ? VOLUME_STEP : -VOLUME_STEP);
      await this.music.setVolume(guildId, Math.min(100, Math.max(0, volume)));
    } else if (action === "autoplay") {
      this.music.setAutoplay(guildId, !this.settings.hasAutoplay(guildId));
    } else if (action === "language") {
      this.settings.setLanguage(guildId, this.settings.getLanguage(guildId) === "ja" ? "en" : "ja");
    }
    await interaction.editReply(toMessage(this.render(guildId)));
    await this.panel.refresh(guildId);
    return true;
  }

  private render(guildId: string): ContainerBuilder {
    const text = getMessages(this.settings.getLanguage(guildId));
    const volume = this.settings.getVolume(guildId);
    const autoplay = this.settings.hasAutoplay(guildId);
    const { repeatMode } = this.music.getQueue(guildId);
    const id = (action: string) => `settings:${action}:${guildId}`;
    const describe = (content: string) => new TextDisplayBuilder().setContent(content);

    const repeatMenu = new StringSelectMenuBuilder().setCustomId(id("repeat")).addOptions(
      REPEAT_MODES.map((mode) => ({
        label: text.settingsRepeatModes[mode],
        value: mode,
        default: mode === repeatMode
      }))
    );

    return new ContainerBuilder()
      .setAccentColor(COLORS.brand)
      .addTextDisplayComponents(describe(`## ${text.settingsTitle}\n-# ${text.settingsHint}`))
      .addTextDisplayComponents(describe(`**${text.settingsVolume}**  ${volume}%`))
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          makeButton(id("quieter"), { emoji: "🔉", label: text.settingsQuieter, enabled: volume > 0 }),
          makeButton(id("louder"), { emoji: "🔊", label: text.settingsLouder, enabled: volume < 100 })
        )
      )
      .addTextDisplayComponents(describe(`**${text.settingsRepeat}**`))
      .addActionRowComponents(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(repeatMenu))
      .addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(describe(`**${text.settingsAutoplay}**\n${text.settingsAutoplayHint}`))
          .setButtonAccessory(
            makeButton(id("autoplay"), {
              label: autoplay ? text.on : text.off,
              style: autoplay ? ButtonStyle.Success : ButtonStyle.Secondary
            })
          )
      )
      .addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(describe(`**${text.settingsLanguage}**\n${text.languageName}`))
          .setButtonAccessory(makeButton(id("language"), { label: text.otherLanguage }))
      )
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(makeButton(id("close"), { label: text.close }))
      );
  }
}
