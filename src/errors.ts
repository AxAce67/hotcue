import type { ErrorCode } from "./i18n/error-messages.js";

/** An error with a message for the user. The detail is only written to the log. */
export class MusicBotError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly detail?: string,
    options?: ErrorOptions
  ) {
    super(detail ? `${code}: ${detail}` : code, options);
    this.name = "MusicBotError";
  }
}

export function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
