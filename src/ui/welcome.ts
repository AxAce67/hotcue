import { ActionRowBuilder, ButtonStyle, ContainerBuilder, type ButtonBuilder } from "discord.js";
import { getMessages } from "../i18n/messages.js";
import type { LanguageCode } from "../types/music.js";
import { addTrackButton } from "./add-track.js";
import { makeButton } from "./buttons.js";
import { COLORS } from "./cards.js";
import { toMessage, type ComponentInteraction } from "./reply.js";

/** The first message on a new server. */
export function welcomeCard(language: LanguageCode): ContainerBuilder {
  const text = getMessages(language);
  const steps = text.welcomeSteps.map((step, index) => `${index + 1}. ${step}`);
  return new ContainerBuilder()
    .setAccentColor(COLORS.brand)
    .addTextDisplayComponents((display) =>
      display.setContent([`## ${text.welcomeTitle}`, text.welcomeIntro, "", ...steps, "", `-# ${text.welcomeNote}`].join("\n"))
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        addTrackButton(text, ButtonStyle.Primary),
        makeButton("music:help", { label: text.buttonHelp }),
        makeButton(`welcome:${language === "ja" ? "en" : "ja"}`, { label: text.otherLanguage })
      )
    );
}

/** Shows the message in the other language, without changing the settings of the server. */
export const welcomeView = {
  async handle(interaction: ComponentInteraction): Promise<boolean> {
    const [prefix, language] = interaction.customId.split(":");
    if (prefix !== "welcome") {
      return false;
    }
    await interaction.update(toMessage(welcomeCard(language === "en" ? "en" : "ja")));
    return true;
  }
};
