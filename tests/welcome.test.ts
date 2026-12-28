import { EventEmitter } from "node:events";
import { ChannelType, Collection, MessageFlags, PermissionFlagsBits, PermissionsBitField, type Client, type Guild } from "discord.js";
import { describe, expect, it, vi } from "vitest";
import { findChannel, registerWelcome } from "../src/events/welcome.js";
import { silent } from "./helpers.js";

const READ = PermissionFlagsBits.ViewChannel;
const WRITE = PermissionFlagsBits.SendMessages;

function makeChannel(id: string, rawPosition: number, forBot: bigint[], forEveryone: bigint[]) {
  return {
    id,
    rawPosition,
    type: ChannelType.GuildText,
    permissionsFor: (who: string) => new PermissionsBitField(who === "bot" ? forBot : forEveryone)
  };
}

function choose(channels: ReturnType<typeof makeChannel>[], systemChannel: unknown = null) {
  const cache = new Collection(channels.map((channel) => [channel.id, channel]));
  return findChannel({ systemChannel, members: { me: "bot" }, roles: { everyone: "all" }, channels: { cache } } as unknown as Guild)?.id;
}

describe("channel for the welcome message", () => {
  const general = makeChannel("general", 1, [READ, WRITE], [READ]);
  const staff = makeChannel("staff", 0, [READ, WRITE], []);
  const rules = makeChannel("rules", 0, [READ], [READ]);

  it("prefers the channel for system messages", () => {
    expect(choose([general], makeChannel("system", 5, [READ, WRITE], [READ]))).toBe("system");
  });

  it("skips channels that are private or closed to the bot", () => {
    expect(choose([staff, rules, general], rules)).toBe("general");
  });

  it("stays silent when there is no place to write", () => {
    expect(choose([staff, rules])).toBeUndefined();
  });
});

it("greets a new server once, without a notification", async () => {
  const client = new EventEmitter();
  registerWelcome(client as unknown as Client, { clear: vi.fn() } as never, silent);
  const send = vi.fn();
  const systemChannel = { ...makeChannel("system", 0, [READ, WRITE], [READ]), send };
  client.emit("guildCreate", { systemChannel, preferredLocale: "ja", members: { me: "bot" } });
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  expect(send.mock.calls[0]![0].flags).toContain(MessageFlags.SuppressNotifications);
});
