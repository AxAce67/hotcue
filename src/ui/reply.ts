import {
  MessageFlags,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ContainerBuilder,
  type Message,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction
} from "discord.js";

export type ComponentInteraction = ButtonInteraction | StringSelectMenuInteraction;

export function toMessage(card: ContainerBuilder) {
  return { components: [card], flags: MessageFlags.IsComponentsV2 } as const;
}

/** Sends a message that only the user who acted can see. */
export async function replyPrivately(
  interaction: ChatInputCommandInteraction | ModalSubmitInteraction | ComponentInteraction,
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
