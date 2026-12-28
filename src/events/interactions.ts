import { MessageFlags, type Client, type Interaction } from "discord.js";
import type pino from "pino";
import type { CommandHandler } from "../commands/command-handler.js";
import { createInteractionContext } from "../commands/context.js";
import { getOptionName, isCommandName } from "../commands/definitions.js";
import { translateError } from "../i18n/error-messages.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import { parsePanelButtonId, toCommand } from "../ui/control-panel.js";
import { errorCard } from "../ui/cards.js";
import { replyPrivately, type ComponentInteraction } from "../ui/reply.js";
import type { Suggestions } from "../ui/suggestions.js";
import { logCommandError } from "./errors.js";

export function registerInteractions(
  client: Client,
  commands: CommandHandler,
  views: { handle(interaction: ComponentInteraction): Promise<boolean> }[],
  suggestions: Suggestions,
  settings: SettingsRepository,
  logger: pino.Logger
): void {
  const handle = async (interaction: Interaction) => {
    if (interaction.isAutocomplete()) {
      const language = settings.getLanguage(interaction.guildId ?? "");
      await interaction.respond(await suggestions.find(interaction.user.id, interaction.options.getFocused(), language));
    } else if (interaction.isChatInputCommand() && isCommandName(interaction.commandName)) {
      // Looking up a track can take longer than the three seconds that Discord waits.
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const option = getOptionName(interaction.commandName);
      const argument = option ? interaction.options.getString(option, true) : "";
      await commands.run(interaction.commandName, createInteractionContext(interaction), argument);
    } else if (interaction.isButton() || interaction.isStringSelectMenu()) {
      for (const view of views) {
        if (await view.handle(interaction)) {
          return;
        }
      }
      const action = interaction.isButton() ? parsePanelButtonId(interaction.customId) : null;
      if (action && interaction.isButton()) {
        await interaction.deferUpdate();
        const { name, argument } = toCommand(action, settings.getVolume(interaction.guildId ?? ""));
        await commands.run(name, createInteractionContext(interaction), argument);
      }
    }
  };

  client.on("interactionCreate", async (interaction) => {
    try {
      await handle(interaction);
    } catch (error) {
      if (interaction.isAutocomplete()) {
        // Answers to outdated keystrokes are often refused, and nobody misses them.
        logger.debug({ err: error }, "Suggestions were not delivered");
        return;
      }
      logCommandError(logger, error, interaction.guildId);
      if (interaction.isChatInputCommand() || interaction.isButton() || interaction.isStringSelectMenu()) {
        const language = interaction.guildId ? settings.getLanguage(interaction.guildId) : "ja";
        await replyPrivately(interaction, errorCard(translateError(language, error))).catch(
          (replyError) => logger.warn({ err: replyError }, "Failed to report an error to the user")
        );
      }
    }
  });
}
