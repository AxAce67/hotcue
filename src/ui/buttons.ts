import { ButtonBuilder, ButtonStyle } from "discord.js";

export interface ButtonOptions {
  emoji?: string;
  label?: string;
  style?: ButtonStyle;
  enabled?: boolean;
}

export function makeButton(
  customId: string,
  { emoji, label, style = ButtonStyle.Secondary, enabled = true }: ButtonOptions
): ButtonBuilder {
  const button = new ButtonBuilder().setCustomId(customId).setStyle(style).setDisabled(!enabled);
  if (emoji) {
    button.setEmoji(emoji);
  }
  return label ? button.setLabel(label) : button;
}
