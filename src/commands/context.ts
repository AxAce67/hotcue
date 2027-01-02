import { PermissionFlagsBits } from "discord.js";
import type {
  ButtonInteraction,
  ChatInputCommandInteraction,
  Client,
  ContainerBuilder,
  GuildTextBasedChannel,
  Message,
  ModalSubmitInteraction,
  VoiceBasedChannel
} from "discord.js";
import { MusicBotError } from "../errors.js";
import { deleteLater, notifyPrivately, replyPrivately, toMessage } from "../ui/reply.js";

export interface CommandContext {
  source: "slash" | "prefix" | "button";
  client: Client;
  guildId: string;
  userId: string;
  shardId: number;
  channel: GuildTextBasedChannel;
  voiceChannelId: string | null;
  /** The people in the same voice channel, without bots. */
  listenerIds: string[];
  /** Whether this person manages the server. */
  canManage: boolean;
  /** A notice removes itself after a few seconds. */
  respond(card: ContainerBuilder, options?: { notice?: boolean }): Promise<Message | null>;
}

export function createInteractionContext(
  interaction: ChatInputCommandInteraction | ButtonInteraction | ModalSubmitInteraction
): CommandContext {
  if (!interaction.inCachedGuild()) {
    throw new MusicBotError("GUILD_ONLY");
  }
  if (!interaction.channel) {
    throw new MusicBotError("TEXT_CHANNEL_REQUIRED");
  }

  return {
    source: interaction.isButton() ? "button" : "slash",
    client: interaction.client,
    guildId: interaction.guildId,
    userId: interaction.user.id,
    shardId: interaction.guild.shardId,
    channel: interaction.channel,
    voiceChannelId: interaction.member.voice.channelId,
    listenerIds: getListenerIds(interaction.member.voice.channel),
    canManage: interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild),
    respond: (card, { notice = false } = {}) => (notice ? notifyPrivately : replyPrivately)(interaction, card)
  };
}

function getListenerIds(channel: VoiceBasedChannel | null | undefined): string[] {
  return channel ? [...channel.members.values()].filter(({ user }) => !user.bot).map(({ id }) => id) : [];
}

export function createPrefixContext(message: Message<true>): CommandContext {
  return {
    source: "prefix",
    client: message.client,
    guildId: message.guildId,
    userId: message.author.id,
    shardId: message.guild.shardId,
    channel: message.channel,
    voiceChannelId: message.member?.voice.channelId ?? null,
    listenerIds: getListenerIds(message.member?.voice.channel),
    canManage: message.member?.permissions.has(PermissionFlagsBits.ManageGuild) ?? false,
    respond: async (card, { notice = false } = {}) => {
      const sent = await message.channel.send(toMessage(card));
      if (notice) {
        deleteLater(sent);
      }
      return sent;
    }
  };
}
