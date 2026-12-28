import { ChannelType, MessageFlags, PermissionFlagsBits, type Client, type Guild, type GuildTextBasedChannel } from "discord.js";
import type pino from "pino";
import type { HistoryRepository } from "../storage/history-repository.js";
import { toLanguage } from "../storage/settings-repository.js";
import { toMessage } from "../ui/reply.js";
import { welcomeCard } from "../ui/welcome.js";

export function registerWelcome(client: Client, history: HistoryRepository, logger: pino.Logger): void {
  client.on("guildCreate", async (guild) => {
    try {
      const { components } = toMessage(welcomeCard(toLanguage(guild.preferredLocale)));
      // Everybody can see the message, so it must not ring their phones.
      const flags = [MessageFlags.IsComponentsV2, MessageFlags.SuppressNotifications] as const;
      await findChannel(guild)?.send({ components, flags });
    } catch (error) {
      logger.warn({ err: error, guildId: guild.id }, "Could not send the welcome message");
    }
  });
  client.on("guildDelete", (guild) => history.clear(guild.id));
}

/** The channel for system messages, or else the first one where everybody can read and the bot can write. */
export function findChannel(guild: Guild): GuildTextBasedChannel | null {
  const canSend = (channel: GuildTextBasedChannel) =>
    Boolean(
      guild.members.me && channel.permissionsFor(guild.members.me).has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])
    );
  if (guild.systemChannel && canSend(guild.systemChannel)) {
    return guild.systemChannel;
  }
  const open = [...guild.channels.cache.values()]
    .filter((channel) => channel.type === ChannelType.GuildText)
    .filter((channel) => channel.permissionsFor(guild.roles.everyone).has(PermissionFlagsBits.ViewChannel))
    .filter(canSend);
  return open.sort((a, b) => a.rawPosition - b.rawPosition)[0] ?? null;
}
