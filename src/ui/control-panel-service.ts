import {
  DiscordAPIError,
  RESTJSONErrorCodes,
  type Client,
  type GuildTextBasedChannel,
  type SendableChannels
} from "discord.js";
import type pino from "pino";
import type { MusicService } from "../queue/music-service.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import { KeyedLock } from "../utils/keyed-lock.js";
import { buildControlPanel } from "./control-panel.js";
import { toMessage } from "./reply.js";

/** Keeps one control panel message per server. Trouble with the panel never stops the music. */
export class ControlPanelService {
  private readonly lock = new KeyedLock();
  private readonly lastContent = new Map<string, string>();
  private readonly notes = new Map<string, string>();
  private refreshTimer: NodeJS.Timeout | undefined;

  constructor(
    private readonly client: Client,
    private readonly music: MusicService,
    private readonly settings: SettingsRepository,
    private readonly logger: pino.Logger
  ) {}

  async refresh(guildId: string): Promise<void> {
    await this.run(guildId, () => this.update(guildId));
  }

  /** Shows a sentence in the panel until the bot joins a voice channel again. */
  async showNote(guildId: string, note: string): Promise<void> {
    this.notes.set(guildId, note);
    await this.moveToBottom(guildId);
  }

  /** Sends the panel again so that it is the newest message, unless it already is. */
  async moveToBottom(guildId: string, target?: GuildTextBasedChannel): Promise<void> {
    await this.run(guildId, async () => {
      const state = this.music.getQueue(guildId);
      const channel = target ?? (await this.fetchChannel(state.textChannelId));
      if (!channel?.isSendable()) {
        return;
      }

      if (state.controlMessageId && channel.lastMessageId === state.controlMessageId) {
        await this.update(guildId);
        return;
      }

      await this.deleteMessage(guildId);
      await this.send(guildId, channel);
    });
  }

  async remove(guildId: string): Promise<void> {
    await this.run(guildId, () => this.deleteMessage(guildId));
  }

  startAutoRefresh(intervalMs: number): void {
    this.refreshTimer ??= setInterval(() => {
      for (const guildId of this.music.getConnectedGuildIds()) {
        const state = this.music.getQueue(guildId);
        if (state.controlMessageId && state.currentTrack && !state.isPaused) {
          void this.refresh(guildId);
        }
      }
    }, intervalMs);
  }

  stopAutoRefresh(): void {
    clearInterval(this.refreshTimer);
    this.refreshTimer = undefined;
  }

  private async update(guildId: string): Promise<void> {
    const state = this.music.getQueue(guildId);
    const channel = await this.fetchChannel(state.controlChannelId ?? state.textChannelId);
    if (!channel) {
      return;
    }
    if (!state.controlMessageId || !("messages" in channel)) {
      await this.send(guildId, channel);
      return;
    }

    const panel = this.render(guildId);
    const content = JSON.stringify(panel);
    if (this.lastContent.get(guildId) === content) {
      return;
    }

    try {
      await channel.messages.edit(state.controlMessageId, panel);
      this.lastContent.set(guildId, content);
    } catch (error) {
      if (!isUnknownMessage(error) && !isOldFormat(error)) {
        throw error;
      }
      await this.send(guildId, channel);
    }
  }

  private async send(guildId: string, channel: SendableChannels): Promise<void> {
    const message = await channel.send(this.render(guildId));
    await this.music.setControlMessage(guildId, channel.id, message.id);
    this.lastContent.set(guildId, JSON.stringify(this.render(guildId)));
  }

  private async deleteMessage(guildId: string): Promise<void> {
    const { controlChannelId, controlMessageId } = this.music.getQueue(guildId);
    this.lastContent.delete(guildId);
    if (!controlMessageId) {
      return;
    }

    try {
      const channel = await this.fetchChannel(controlChannelId);
      if (channel && "messages" in channel) {
        await channel.messages.delete(controlMessageId);
      }
    } catch (error) {
      if (!isUnknownMessage(error)) {
        this.logger.warn({ err: error, guildId }, "Failed to delete the control panel");
      }
    }
    await this.music.setControlMessage(guildId, null, null);
  }

  private render(guildId: string) {
    const isConnected = this.music.getConnectedGuildIds().includes(guildId);
    if (isConnected) {
      this.notes.delete(guildId);
    }
    const view = {
      state: this.music.getQueue(guildId),
      positionMs: this.music.getPlaybackPosition(guildId),
      volume: this.settings.getVolume(guildId),
      hasPrevious: this.music.hasPrevious(guildId),
      isConnected,
      autoplay: this.settings.hasAutoplay(guildId),
      note: this.notes.get(guildId)
    };
    return toMessage(buildControlPanel(view, this.settings.getLanguage(guildId)));
  }

  private async fetchChannel(channelId: string | null): Promise<SendableChannels | null> {
    const channel = channelId ? await this.client.channels.fetch(channelId) : null;
    return channel?.isSendable() ? channel : null;
  }

  private async run(guildId: string, action: () => Promise<void>): Promise<void> {
    await this.lock.run(guildId, action).catch((error) => {
      this.logger.warn({ err: error, guildId }, "Failed to update the control panel");
    });
  }
}

/** Panels from before the redesign cannot be turned into the new kind of message. */
function isOldFormat(error: unknown): boolean {
  return error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.InvalidFormBodyOrContentType;
}

function isUnknownMessage(error: unknown): boolean {
  return error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownMessage;
}
