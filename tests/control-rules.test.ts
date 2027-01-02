import { EventEmitter } from "node:events";
import type { Client } from "discord.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommandHandler } from "../src/commands/command-handler.js";
import type { CommandContext } from "../src/commands/context.js";
import { registerIdleDisconnect } from "../src/events/idle-disconnect.js";
import type { ControlPanelService } from "../src/ui/control-panel-service.js";
import { createHarness, settle, silent } from "./helpers.js";

afterEach(() => void vi.useRealTimers());

const noPanel = () => ({
  refresh: vi.fn(async () => undefined),
  moveToBottom: vi.fn(async () => undefined),
  remove: vi.fn(async () => undefined),
  showNote: vi.fn(async () => undefined),
  noteAction: vi.fn()
});

describe("a server that votes", () => {
  async function createServer() {
    const harness = createHarness();
    const { add, favorites, service, settings, stats } = harness;
    await add("a");
    settings.setVoteSkip("guild-1", true);
    const unused = {} as never;
    const handler = new CommandHandler(
      service,
      noPanel() as unknown as ControlPanelService,
      ...([unused, unused, unused, unused, unused] as const),
      favorites,
      settings,
      stats,
      { recall: () => undefined } as never,
      "!"
    );
    const person = (userId: string, changes: Partial<CommandContext> = {}) =>
      ({
        source: "button",
        guildId: "guild-1",
        userId,
        shardId: 0,
        channel: { id: "text-1" },
        voiceChannelId: "voice-1",
        listenerIds: ["user-1", "user-2"],
        canManage: false,
        respond: async () => null,
        ...changes
      }) as unknown as CommandContext;
    return { ...harness, handler, person };
  }

  it("does not let one person end the music in another way", async () => {
    const { handler, person, titles } = await createServer();
    for (const action of ["stop", "leave", "forward"] as const) {
      await expect(handler.run(action, person("user-2"))).rejects.toThrow("VOTE_REQUIRED");
    }
    await expect(handler.run("seek", person("user-2"), "1:50")).rejects.toThrow("VOTE_REQUIRED");
    await handler.run("rewind", person("user-2"));
    expect(titles()).toEqual(["a"]);
  });

  it("lets the person who asked for the track move within it, but not stop everything", async () => {
    const { handler, person, player } = await createServer();
    await handler.run("forward", person("user-1"));
    expect(player.seeks).toEqual([10_000]);
    await expect(handler.run("stop", person("user-1"))).rejects.toThrow("VOTE_REQUIRED");
  });

  it("does not stand in the way of people who manage the server or listen alone", async () => {
    const first = await createServer();
    await first.handler.run("stop", first.person("user-2", { canManage: true }));
    expect(first.titles()).toEqual([null]);
    const second = await createServer();
    await second.handler.run("stop", second.person("user-2", { listenerIds: ["user-2"] }));
    expect(second.titles()).toEqual([null]);
  });
});

describe("music that stays paused", () => {
  async function createPaused() {
    vi.useFakeTimers();
    const harness = createHarness();
    const panel = noPanel();
    const client = Object.assign(new EventEmitter(), { guilds: { cache: new Map() } });
    registerIdleDisconnect(
      client as unknown as Client,
      harness.service,
      panel as unknown as ControlPanelService,
      harness.settings,
      silent
    );
    await harness.add("a");
    harness.player.position = 50_000;
    await harness.service.togglePause("guild-1");
    return { ...harness, panel };
  }

  it("is put away after 30 minutes and keeps its position", async () => {
    const { panel, player, service, titles } = await createPaused();
    await vi.advanceTimersByTimeAsync(29 * 60_000);
    expect(player.connected).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(player.connected).toBe(false);
    expect(titles()).toEqual([null, "a"]);
    expect(service.getQueue("guild-1").upcomingTracks[0]?.startAtMs).toBe(50_000);
    expect(panel.showNote).toHaveBeenCalledOnce();
  });

  it("stays when somebody goes on listening", async () => {
    const { player, service } = await createPaused();
    await service.togglePause("guild-1");
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(player.connected).toBe(true);
  });
});

describe("music that nobody hears", () => {
  const people = (...bots: boolean[]) => new Map(bots.map((bot, index) => [String(index), { user: { bot } }]));

  async function createDropped({ paused = false } = {}) {
    const harness = createHarness();
    const channel = { members: people(true) };
    const guild = { id: "guild-1", members: { me: { voice: { channel } } } };
    const client = Object.assign(new EventEmitter(), { guilds: { cache: new Map([["guild-1", guild]]) } });
    registerIdleDisconnect(
      client as unknown as Client,
      harness.service,
      noPanel() as unknown as ControlPanelService,
      harness.settings,
      silent
    );
    await harness.add("a");
    if (paused) {
      await harness.service.togglePause("guild-1");
    }
    harness.player.position = 50_000;
    harness.player.emit("trackDropped", "guild-1");
    await settle();
    const comeBack = async () => {
      channel.members = people(true, false);
      client.emit("voiceStateUpdate", { channelId: null }, { channelId: "voice-1", guild });
      await settle();
    };
    return { ...harness, comeBack };
  }

  it("goes on at the same position when somebody comes back", async () => {
    const { comeBack, player } = await createDropped();
    expect(player.startedAt).toEqual([0]);
    await comeBack();
    expect(player.startedAt).toEqual([0, 50_000]);
    await comeBack();
    expect(player.startedAt).toHaveLength(2);
  });

  it("stays paused when it was paused", async () => {
    const { comeBack, service } = await createDropped({ paused: true });
    await comeBack();
    expect(service.getQueue("guild-1").isPaused).toBe(true);
  });

  it("keeps the position when the bot leaves", async () => {
    const { comeBack, player, service } = await createDropped();
    await service.disconnectKeepingQueue("guild-1");
    expect(service.getQueue("guild-1").upcomingTracks[0]?.startAtMs).toBe(50_000);
    await comeBack();
    expect(player.startedAt).toHaveLength(1);
  });
});
