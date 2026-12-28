import { MessageFlags } from "discord.js";
import { ExpiringCache } from "../utils/expiring-cache.js";
import { textCard } from "./cards.js";
import { deleteReplyLater, notifyPrivately, toMessage, type ComponentInteraction } from "./reply.js";

/** Discord lets a bot change a private message for 15 minutes. */
const SESSION_TTL_MS = 15 * 60_000;
const MAX_SESSIONS = 1000;

export interface Session {
  guildId: string;
  ownerId: string;
}

/** Remembers the state behind a message with buttons, and who may use them. */
export class SessionStore<T extends Session> {
  private readonly sessions = new ExpiringCache<T>(SESSION_TTL_MS, MAX_SESSIONS);

  add(messageId: string, session: T): void {
    this.sessions.set(messageId, session);
  }

  async open(interaction: ComponentInteraction, expiredText: string, ownerOnlyText: string): Promise<T | null> {
    const session = this.sessions.get(interaction.message.id);
    if (session?.ownerId === interaction.user.id) {
      return session;
    }
    if (!session && interaction.message.flags.has(MessageFlags.Ephemeral)) {
      // Nobody else sees the old view, so it can go away.
      await interaction.update(toMessage(textCard(expiredText)));
      deleteReplyLater(interaction, interaction.message);
      return null;
    }
    await notifyPrivately(interaction, textCard(session ? ownerOnlyText : expiredText));
    return null;
  }

  async close(interaction: ComponentInteraction): Promise<void> {
    this.sessions.delete(interaction.message.id);
    if (!interaction.deferred) {
      await interaction.deferUpdate();
    }
    await interaction.deleteReply();
  }

  delete(messageId: string): void {
    this.sessions.delete(messageId);
  }
}
