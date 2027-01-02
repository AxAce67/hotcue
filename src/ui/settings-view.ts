import {
  ActionRowBuilder,
  ButtonStyle,
  ContainerBuilder,
  PermissionFlagsBits,
  SectionBuilder,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  type ButtonBuilder
} from "discord.js";
import type pino from "pino";
import type { CommandContext } from "../commands/context.js";
import { MusicBotError } from "../errors.js";
import { getMessages, type Messages } from "../i18n/messages.js";
import type { MusicService } from "../queue/music-service.js";
import { SLEEP_CHOICES } from "../queue/sleep-timers.js";
import type { FavoritesRepository } from "../storage/favorites-repository.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import { EFFECT_NAMES } from "../types/music.js";
import { makeButton } from "./buttons.js";
import { COLORS, textCard } from "./cards.js";
import type { ControlPanelService } from "./control-panel-service.js";
import { deleteReplyLater, replyPrivately, toMessage, type ComponentInteraction } from "./reply.js";

const VOLUME_STEP = 10;
const REPEAT_MODES = ["off", "track", "queue"] as const;
/** These work without being in the voice channel. */
const SERVER_ACTIONS = new Set(["server", "language", "voteskip"]);

type Tab = "playback" | "server";

/** Settings belong to the server, so the message needs no session and never expires. */
export class SettingsView {
  constructor(
    private readonly music: MusicService,
    private readonly panel: ControlPanelService,
    private readonly settings: SettingsRepository,
    private readonly favorites: FavoritesRepository,
    private readonly logger: pino.Logger
  ) {}

  async show(context: CommandContext): Promise<void> {
    await context.respond(this.render(context.guildId, "playback"));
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
    if (action === "data") {
      await replyPrivately(interaction, this.renderErase(guildId, interaction.user.id));
      return true;
    }
    if (action === "erase") {
      await this.erase(interaction, guildId);
      return true;
    }
    const tab: Tab = SERVER_ACTIONS.has(action ?? "") ? "server" : "playback";
    if (action === "voteskip" && !interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
      throw new MusicBotError("MANAGE_GUILD_REQUIRED");
    }
    if (tab === "playback" && action !== "playback") {
      this.music.requireVoiceAccess(guildId, interaction.member.voice.channelId);
    }

    await interaction.deferUpdate();
    const value = interaction.isStringSelectMenu() ? interaction.values[0] : undefined;
    await this.change(guildId, `<@${interaction.user.id}>`, action, value);
    await interaction.editReply(toMessage(this.render(guildId, tab)));
    await this.panel.refresh(guildId);
    return true;
  }

  private async change(guildId: string, user: string, action?: string, value?: string): Promise<void> {
    const text = getMessages(this.settings.getLanguage(guildId));
    const note = (what: string) => this.panel.noteAction(guildId, what);

    if (action === "quieter" || action === "louder") {
      const wanted = this.settings.getVolume(guildId) + (action === "louder" ? VOLUME_STEP : -VOLUME_STEP);
      note(text.did.volume(user, await this.music.setVolume(guildId, wanted)));
    } else if (action === "repeat") {
      const mode = REPEAT_MODES.find((known) => known === value) ?? "off";
      await this.music.setRepeat(guildId, () => mode);
      note(text.did.repeat[mode](user));
    } else if (action === "effect") {
      const effect = EFFECT_NAMES.find((known) => known === value) ?? "off";
      await this.music.setEffect(guildId, effect);
      note(text.did.effect(user, text.settingsEffects[effect]));
    } else if (action === "sleep") {
      const choice = SLEEP_CHOICES.find((known) => known === value) ?? "off";
      this.music.setSleepTimer(guildId, choice);
      note(choice === "off" ? text.did.sleepCleared(user) : text.did.sleepSet(user));
    } else if (action === "autoplay") {
      const enabled = !this.settings.hasAutoplay(guildId);
      this.music.setAutoplay(guildId, enabled);
      note(text.did.autoplay(user, enabled));
    } else if (action === "language") {
      this.settings.setLanguage(guildId, this.settings.getLanguage(guildId) === "ja" ? "en" : "ja");
    } else if (action === "voteskip") {
      this.settings.setVoteSkip(guildId, !this.settings.hasVoteSkip(guildId));
    }
  }

  /** The message is private, so whoever presses the button is the person whose data goes. */
  private async erase(interaction: ComponentInteraction, guildId: string): Promise<void> {
    await interaction.deferUpdate();
    this.favorites.clear(interaction.user.id);
    const changed = await this.music.forgetRequester(interaction.user.id);
    const text = getMessages(this.settings.getLanguage(guildId));
    deleteReplyLater(interaction, await interaction.editReply(toMessage(textCard(text.dataErased))));
    for (const id of changed) {
      this.panel.refresh(id).catch((error) => this.logger.warn({ err: error, guildId: id }, "Failed to refresh the panel"));
    }
  }

  private renderErase(guildId: string, userId: string): ContainerBuilder {
    const text = getMessages(this.settings.getLanguage(guildId));
    return textCard(`## ${text.dataTitle}\n${text.dataConfirm(this.favorites.count(userId))}`, COLORS.danger).addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        makeButton(`settings:erase:${guildId}`, { label: text.dataEraseNow, style: ButtonStyle.Danger }),
        makeButton(`settings:close:${guildId}`, { label: text.dataKeep })
      )
    );
  }

  private render(guildId: string, tab: Tab): ContainerBuilder {
    const text = getMessages(this.settings.getLanguage(guildId));
    const tabs = (["playback", "server"] as const).map((name) =>
      makeButton(`settings:${name}:${guildId}`, {
        label: text.settingsTabs[name],
        style: name === tab ? ButtonStyle.Primary : ButtonStyle.Secondary
      })
    );
    const card = new ContainerBuilder()
      .setAccentColor(COLORS.brand)
      .addTextDisplayComponents(describe(`## ${text.settingsTitle}\n-# ${text.settingsHint}`))
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          ...tabs,
          makeButton(`settings:close:${guildId}`, { label: text.close })
        )
      );
    if (tab === "playback") {
      this.addPlayback(card, guildId, text);
    } else {
      this.addServer(card, guildId, text);
    }
    return card;
  }

  private addPlayback(card: ContainerBuilder, guildId: string, text: Messages): void {
    const volume = this.settings.getVolume(guildId);
    const id = (action: string) => `settings:${action}:${guildId}`;
    card
      .addTextDisplayComponents(describe(`**${text.settingsVolume}**  ${volume}%`))
      .addActionRowComponents(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          makeButton(id("quieter"), { emoji: "🔉", label: text.settingsQuieter, enabled: volume > 0 }),
          makeButton(id("louder"), { emoji: "🔊", label: text.settingsLouder, enabled: volume < 100 })
        )
      )
      .addTextDisplayComponents(describe(`**${text.settingsRepeat}**`))
      .addActionRowComponents(
        menu(id("repeat"), REPEAT_MODES, text.settingsRepeatModes, this.music.getQueue(guildId).repeatMode)
      )
      .addTextDisplayComponents(describe(`**${text.settingsEffect}**`))
      .addActionRowComponents(menu(id("effect"), EFFECT_NAMES, text.settingsEffects, this.settings.getEffect(guildId)))
      .addTextDisplayComponents(describe(`**${text.settingsSleep}**`))
      .addActionRowComponents(
        menu(id("sleep"), SLEEP_CHOICES, text.settingsSleepChoices, this.music.getSleepTimer(guildId)?.choice ?? "off")
      )
      .addSectionComponents(
        toggle(id("autoplay"), text.settingsAutoplay, text.settingsAutoplayHint, this.settings.hasAutoplay(guildId), text)
      );
  }

  private addServer(card: ContainerBuilder, guildId: string, text: Messages): void {
    const id = (action: string) => `settings:${action}:${guildId}`;
    card
      .addSectionComponents(
        toggle(id("voteskip"), text.settingsVoteSkip, text.settingsVoteSkipHint, this.settings.hasVoteSkip(guildId), text)
      )
      .addSectionComponents(
        section(text.settingsLanguage, text.languageName, makeButton(id("language"), { label: text.otherLanguage }))
      )
      .addSectionComponents(section(text.dataTitle, text.dataHint, makeButton(id("data"), { label: text.dataErase })));
  }
}

function describe(content: string): TextDisplayBuilder {
  return new TextDisplayBuilder().setContent(content);
}

function section(title: string, hint: string, button: ButtonBuilder): SectionBuilder {
  return new SectionBuilder().addTextDisplayComponents(describe(`**${title}**\n${hint}`)).setButtonAccessory(button);
}

function toggle(customId: string, title: string, hint: string, isOn: boolean, text: Messages): SectionBuilder {
  const style = isOn ? ButtonStyle.Success : ButtonStyle.Secondary;
  return section(title, hint, makeButton(customId, { label: isOn ? text.on : text.off, style }));
}

function menu<T extends string>(
  customId: string,
  values: readonly T[],
  labels: Record<T, string>,
  selected: T
): ActionRowBuilder<StringSelectMenuBuilder> {
  const options = values.map((value) => ({ label: labels[value], value, default: value === selected }));
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder().setCustomId(customId).addOptions(options)
  );
}
