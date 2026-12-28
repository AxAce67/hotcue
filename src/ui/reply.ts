import {
  MessageFlags,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ContainerBuilder,
  type Message,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction
} from "discord.js";

const NOTICE_LIFETIME_MS = 8000;
export const ERROR_LIFETIME_MS = 20_000;

export type ComponentInteraction = ButtonInteraction | StringSelectMenuInteraction;
type AnyInteraction = ChatInputCommandInteraction | ModalSubmitInteraction | ComponentInteraction;

export function toMessage(card: ContainerBuilder) {
  return { components: [card], flags: MessageFlags.IsComponentsV2 } as const;
}

/** Sends a message that only the user who acted can see. */
export async function replyPrivately(
  interaction: AnyInteraction,
  card: ContainerBuilder
): Promise<Message | null> {
  const startedPrivately = interaction.isChatInputCommand() || interaction.isModalSubmit();
  if (startedPrivately && interaction.deferred && !interaction.replied) {
    return interaction.editReply(toMessage(card));
  }

  const message = { components: [card], flags: [MessageFlags.IsComponentsV2, MessageFlags.Ephemeral] as const };
  if (interaction.deferred || interaction.replied) {
    return interaction.followUp(message);
  }

  const response = await interaction.reply({ ...message, withResponse: true });
  return response.resource?.message ?? null;
}

/** Private messages pile up below the control panel, so those that only confirm something go away again. */
export async function notifyPrivately(
  interaction: AnyInteraction,
  card: ContainerBuilder,
  lifetimeMs = NOTICE_LIFETIME_MS
): Promise<Message | null> {
  const message = await replyPrivately(interaction, card);
  if (message) {
    deleteReplyLater(interaction, message, lifetimeMs);
  }
  return message;
}

export function deleteReplyLater(interaction: AnyInteraction, message: Message, lifetimeMs = NOTICE_LIFETIME_MS): void {
  setTimeout(() => void interaction.deleteReply(message).catch(() => undefined), lifetimeMs).unref();
}

export function deleteLater(message: Message): void {
  setTimeout(() => void message.delete().catch(() => undefined), NOTICE_LIFETIME_MS).unref();
}
