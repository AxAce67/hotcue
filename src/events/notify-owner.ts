import { Team, type Client, type ContainerBuilder } from "discord.js";
import { toMessage } from "../ui/reply.js";

export async function notifyOwner(client: Client<true>, card: ContainerBuilder): Promise<void> {
  const { owner } = await client.application.fetch();
  const userId = owner instanceof Team ? owner.ownerId : owner?.id;
  if (userId) {
    await client.users.send(userId, toMessage(card));
  }
}
