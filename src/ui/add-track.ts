import { ButtonStyle, LabelBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, type ButtonBuilder } from "discord.js";
import type { Messages } from "../i18n/messages.js";
import { makeButton } from "./buttons.js";

const MODAL_ID = "addtrack";
const INPUT_ID = "query";

export function isAddTrackId(customId: string): boolean {
  return customId === MODAL_ID;
}

/** Opens a field for a title or URL, so that nobody has to know a command. */
export function addTrackButton(text: Messages, style = ButtonStyle.Secondary): ButtonBuilder {
  return makeButton(MODAL_ID, { label: text.buttonAdd, style });
}

export function addTrackModal(text: Messages): ModalBuilder {
  return new ModalBuilder()
    .setCustomId(MODAL_ID)
    .setTitle(text.addTitle)
    .addLabelComponents(
      new LabelBuilder()
        .setLabel(text.addLabel)
        .setDescription(text.addDescription)
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId(INPUT_ID)
            .setStyle(TextInputStyle.Short)
            .setPlaceholder(text.addPlaceholder)
            .setMaxLength(300)
            .setRequired(true)
        )
    );
}

export function readAddTrackModal(fields: { getTextInputValue(id: string): string }): string {
  return fields.getTextInputValue(INPUT_ID);
}
