import type pino from "pino";
import { MusicBotError } from "../errors.js";

/** Mistakes such as not being in a voice channel are part of normal use and not worth an error entry. */
export function logCommandError(logger: pino.Logger, error: unknown, guildId: string | null): void {
  if (error instanceof MusicBotError && !error.detail) {
    logger.debug({ code: error.code, guildId }, "Command refused");
  } else {
    logger.error({ err: error, guildId }, "Command failed");
  }
}
