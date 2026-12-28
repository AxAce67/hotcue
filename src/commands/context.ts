import type {
  ButtonInteraction,
  ChatInputCommandInteraction,
  Client,
  ContainerBuilder,
  GuildTextBasedChannel,
  Message,
  ModalSubmitInteraction
} from "discord.js";
import { MusicBotError } from "../errors.js";
import { replyPrivately, toMessage } from "../ui/reply.js";

const NOTICE_LIFETIME_MS = 8000;

export interface CommandContext {
  source: "slash" | "prefix" | "button";
  client: Client;
  guildId: string;
  userId: string;
  shardId: number;
  channel: GuildTextBasedChannel;
  voiceChannelId: string | null;
  /** A notice removes itself after a few seconds when it is not a private message. */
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
    respond: (card) => replyPrivately(interaction, card)
  };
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
    respond: async (card, { notice = false } = {}) => {
      const sent = await message.channel.send(toMessage(card));
      if (notice) {
        deleteLater(sent);
      }
      return sent;
    }
  };
}

export function deleteLater(message: Message): void {
  setTimeout(() => void message.delete().catch(() => undefined), NOTICE_LIFETIME_MS);
}
