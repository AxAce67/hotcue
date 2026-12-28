import type { Client } from "discord.js";
import type pino from "pino";
import { textCard } from "../ui/cards.js";
import { toMessage } from "../ui/reply.js";

export async function sendStatus(
  client: Client,
  channelId: string | null,
  message: string,
  logger: pino.Logger
): Promise<void> {
  try {
    const channel = channelId ? await client.channels.fetch(channelId) : null;
    if (channel?.isSendable()) {
      await channel.send(toMessage(textCard(message)));
    }
  } catch (error) {
    logger.warn({ err: error, channelId }, "Failed to send a status message");
  }
}
