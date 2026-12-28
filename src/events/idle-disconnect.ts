import type { Client } from "discord.js";
import type pino from "pino";
import { getMessages } from "../i18n/messages.js";
import type { MusicService } from "../queue/music-service.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import type { ControlPanelService } from "../ui/control-panel-service.js";
import { sendStatus } from "./send-status.js";

const IDLE_TIMEOUT_MS = 3 * 60_000;
const FINISHED_TIMEOUT_MS = 10 * 60_000;

/** Leaves a voice channel when nobody else is in it, or when nothing has been playing, for a while. */
export function registerIdleDisconnect(
  client: Client,
  music: MusicService,
  panel: ControlPanelService,
  settings: SettingsRepository,
  logger: pino.Logger
): void {
  const idleTimers = new Map<string, NodeJS.Timeout>();
  const finishedTimers = new Map<string, NodeJS.Timeout>();

  const isAlone = (guildId: string): boolean => {
    const channel = client.guilds.cache.get(guildId)?.members.me?.voice.channel;
    return Boolean(channel) && countHumanMembers(channel!.members.values()) === 0;
  };

  const leave = async (guildId: string, reason: "autoLeftIdle" | "autoLeftFinished") => {
    logger.info({ guildId, reason }, "Leaving the voice channel");
    const { textChannelId } = await music.disconnectKeepingQueue(guildId);
    await panel.refresh(guildId);
    await sendStatus(client, textChannelId, getMessages(settings.getLanguage(guildId))[reason], logger);
  };

  const schedule = (timers: Map<string, NodeJS.Timeout>, guildId: string, delay: number, action: () => Promise<void>) => {
    clearTimeout(timers.get(guildId));
    const timer = setTimeout(() => {
      timers.delete(guildId);
      action().catch((error) => logger.warn({ err: error, guildId }, "Automatic disconnect failed"));
    }, delay);
    timers.set(guildId, timer);
  };

  music.on("queueEnded", (guildId) => {
    schedule(finishedTimers, guildId, FINISHED_TIMEOUT_MS, async () => {
      if (music.getConnectedGuildIds().includes(guildId) && !music.getQueue(guildId).currentTrack) {
        await leave(guildId, "autoLeftFinished");
      }
    });
  });

  client.on("voiceStateUpdate", (before, after) => {
    if (before.channelId === after.channelId) {
      return;
    }

    const guildId = after.guild.id;
    if (!isAlone(guildId)) {
      clearTimeout(idleTimers.get(guildId));
      idleTimers.delete(guildId);
    } else if (!idleTimers.has(guildId)) {
      schedule(idleTimers, guildId, IDLE_TIMEOUT_MS, async () => {
        if (isAlone(guildId)) {
          await leave(guildId, "autoLeftIdle");
        }
      });
    }
  });
}

export function countHumanMembers(members: Iterable<{ user: { bot: boolean } }>): number {
  return [...members].filter((member) => !member.user.bot).length;
}
