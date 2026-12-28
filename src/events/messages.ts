import type { Client } from "discord.js";
import type pino from "pino";
import type { CommandHandler } from "../commands/command-handler.js";
import { createPrefixContext } from "../commands/context.js";
import { isCommandName } from "../commands/definitions.js";
import { translateError } from "../i18n/error-messages.js";
import type { SettingsRepository } from "../storage/settings-repository.js";
import { errorCard } from "../ui/cards.js";
import { logCommandError } from "./errors.js";

export function parsePrefixCommand(content: string, prefix: string) {
  if (!content.startsWith(prefix)) {
    return null;
  }
  const [, name = "", argument = ""] = /^(\S*)\s*([\s\S]*)$/.exec(content.slice(prefix.length).trim()) ?? [];
  const command = name.toLowerCase();
  return isCommandName(command) ? { command, argument } : null;
}

export function registerMessages(
  client: Client,
  prefix: string,
  commands: CommandHandler,
  settings: SettingsRepository,
  logger: pino.Logger
): void {
  client.on("messageCreate", async (message) => {
    const parsed = message.inGuild() && !message.author.bot ? parsePrefixCommand(message.content, prefix) : null;
    if (!parsed || !message.inGuild()) {
      return;
    }

    const context = createPrefixContext(message);
    try {
      await commands.run(parsed.command, context, parsed.argument);
    } catch (error) {
      logCommandError(logger, error, message.guildId);
      const text = translateError(settings.getLanguage(message.guildId), error);
      await context.respond(errorCard(text), { notice: true }).catch((replyError) => {
        logger.warn({ err: replyError }, "Failed to report an error to the user");
      });
    }
  });
}
