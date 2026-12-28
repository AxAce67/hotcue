import type { Client, ContainerBuilder } from "discord.js";
import { describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../src/commands/context.js";
import { SettingsRepository } from "../src/storage/settings-repository.js";
import { createEmptyQueueState, type GuildQueueState, type LanguageCode } from "../src/types/music.js";
import { ControlPanelService } from "../src/ui/control-panel-service.js";
import { helpCard, statsCard, trackCard } from "../src/ui/cards.js";
import { buildControlPanel, parsePanelButtonId, toCommand } from "../src/ui/control-panel.js";
import { QueueViewer } from "../src/ui/queue-viewer.js";
import { FavoritesViewer } from "../src/ui/favorites-viewer.js";
import type { ComponentInteraction } from "../src/ui/reply.js";
import { SearchPicker } from "../src/ui/search-picker.js";
import { createHarness, makeTrack, silent } from "./helpers.js";

const STATS = { totalPlayCount: 1, uniqueTrackCount: 1, guildCount: 1, memberCount: 1 };

function describePanel(changes: Partial<GuildQueueState>, language: LanguageCode = "ja", positionMs = 0) {
  const state = { ...createEmptyQueueState("g"), ...changes };
  const json = buildControlPanel({ state, positionMs, volume: 80, hasPrevious: false }, language).toJSON();
  const components = json.components.flatMap((part): object[] => ("components" in part ? part.components : [part]));
  const texts = components.flatMap((part) => ("content" in part ? [String(part.content)] : []));
  const buttons = components.filter((part) => "custom_id" in part) as {
    custom_id: string;
    label?: string;
    disabled?: boolean;
  }[];
  return { text: texts.join("\n"), buttons, json };
}

describe("control panel", () => {
  it("reads its own button ids only", () => {
    const actions = describePanel({}).buttons.map((button) => parsePanelButtonId(button.custom_id));
    expect(actions).toHaveLength(12);
    expect(actions).not.toContain(null);
    expect(parsePanelButtonId("queueview:next:g")).toBeNull();
  });

  it("shows the track, its cover and the position", () => {
    const track = makeTrack("a", { author: "Artist", artworkUrl: "https://x.example/a.jpg" });
    const { text, json } = describePanel({ currentTrack: track }, "ja", 60_000);
    expect(text).toContain("Track a");
    expect(text).toContain("Artist");
    expect(text).toContain("`1:00` ━━━━━━━━●─────── `2:00`");
    expect(JSON.stringify(json)).toContain("https://x.example/a.jpg");
  });

  it("offers to resume a queue that was kept", () => {
    const { buttons } = describePanel({ upcomingTracks: [makeTrack("a")] }, "en");
    expect(buttons[1]).toMatchObject({ label: "Resume", disabled: false });
  });

  it("turns the volume buttons into volume commands", () => {
    expect(toCommand("volumeup", 95)).toEqual({ name: "volume", argument: "100" });
    expect(toCommand("volumedown", 5)).toEqual({ name: "volume", argument: "0" });
    expect(toCommand("skip", 50)).toEqual({ name: "skip", argument: "" });
  });

  it("handles live streams", () => {
    expect(describePanel({ currentTrack: makeTrack("a", { durationMs: 0 }) }).text).toContain("ライブ");
  });
});

it("builds valid cards for long and unusual titles", () => {
  const track = makeTrack("a", { title: "[x](y) *".repeat(40), author: "長い名前".repeat(20) });
  for (const language of ["ja", "en"] as const) {
    const cards = [helpCard(language, "!"), trackCard(language, "x", track), statsCard(language, STATS)];
    const panel = describePanel({ currentTrack: track, upcomingTracks: Array(12).fill(track) }, language).json;
    for (const card of [...cards.map((builder) => builder.toJSON()), panel]) {
      expect(JSON.stringify(card).length).toBeLessThan(4000);
    }
  }
});

describe("control panel message", () => {
  function createPanel() {
    const harness = createHarness();
    const channels = new Map(["text-1", "text-2"].map((id) => [id, createChannel(id)]));
    const client = { channels: { fetch: async (id: string) => channels.get(id) } } as unknown as Client;
    const panel = new ControlPanelService(client, harness.service, new SettingsRepository(harness.database), silent);
    return { ...harness, panel, first: channels.get("text-1")!, second: channels.get("text-2")! };
  }

  function createChannel(id: string) {
    let count = 0;
    const channel = {
      id,
      lastMessageId: null as string | null,
      isSendable: () => true,
      send: vi.fn(async () => {
        channel.lastMessageId = `${id}-${++count}`;
        return { id: channel.lastMessageId };
      }),
      messages: { edit: vi.fn(async () => undefined), delete: vi.fn(async () => undefined) }
    };
    return channel;
  }

  it("edits the panel while it is the newest message, and only when it changed", async () => {
    const { add, panel, service, first } = createPanel();
    await add("a");
    await panel.moveToBottom("guild-1");
    await panel.moveToBottom("guild-1");
    await panel.refresh("guild-1");
    expect(first.messages.edit).not.toHaveBeenCalled();
    await service.togglePause("guild-1");
    await panel.refresh("guild-1");
    expect(first.messages.edit).toHaveBeenCalledTimes(1);
    expect(first.send).toHaveBeenCalledTimes(1);
  });

  it("removes the old panel when a command comes from another channel", async () => {
    const { add, panel, service, first, second } = createPanel();
    await add("a");
    await panel.moveToBottom("guild-1", first as never);
    await panel.moveToBottom("guild-1", second as never);
    expect(first.messages.delete).toHaveBeenCalledWith("text-1-1");
    expect(service.getQueue("guild-1")).toMatchObject({ controlChannelId: "text-2", controlMessageId: "text-2-1" });
  });
});

describe("queue and search messages", () => {
  const noPanel = {
    refresh: async () => undefined,
    moveToBottom: async () => undefined
  } as unknown as ControlPanelService;

  function createInteraction(customId: string, values?: string[], userId = "user-1") {
    const interaction = {
      customId,
      values,
      user: { id: userId },
      message: { id: "message-1", flags: { has: () => true } },
      channelId: "text-1",
      channel: { id: "text-1" },
      guild: { shardId: 0 },
      member: { voice: { channelId: "voice-1" } },
      deferred: false,
      replied: false,
      isButton: () => !values,
      isStringSelectMenu: () => Boolean(values),
      isChatInputCommand: () => false,
      inCachedGuild: () => true,
      deferUpdate: vi.fn(async () => {
        interaction.deferred = true;
      }),
      update: vi.fn(async (_payload: object) => undefined),
      reply: vi.fn(async () => ({})),
      followUp: vi.fn(async () => ({})),
      editReply: vi.fn(async (_payload: object) => ({})),
      deleteReply: vi.fn(async () => undefined)
    };
    return interaction;
  }
  const asInteraction = (value: ReturnType<typeof createInteraction>) => value as unknown as ComponentInteraction;

  function createContext() {
    const respond = vi.fn(async (_card: ContainerBuilder) => ({ id: "message-1" }));
    return { guildId: "guild-1", userId: "user-1", respond } as unknown as CommandContext;
  }

  it("removes the selected track", async () => {
    const { add, database, service, titles } = createHarness();
    for (const name of ["a", "b", "c"]) {
      await add(name);
    }
    const viewer = new QueueViewer(service, noPanel, new SettingsRepository(database));
    await viewer.show(createContext());
    await viewer.handle(asInteraction(createInteraction("queueview:select:guild-1", ["1:c"])));
    await viewer.handle(asInteraction(createInteraction("queueview:remove:guild-1")));
    expect(titles()).toEqual(["a", "b"]);
  });

  it("refuses other users and unknown messages", async () => {
    const { database, service } = createHarness();
    const viewer = new QueueViewer(service, noPanel, new SettingsRepository(database));
    const unknown = createInteraction("queueview:next:guild-1");
    expect(await viewer.handle(asInteraction(unknown))).toBe(true);
    expect(unknown.reply).toHaveBeenCalledOnce();

    await viewer.show(createContext());
    const other = createInteraction("queueview:next:guild-1", undefined, "user-2");
    await viewer.handle(asInteraction(other));
    expect(other.update).not.toHaveBeenCalled();
    expect(await viewer.handle(asInteraction(createInteraction("music:skip:guild-1")))).toBe(false);
  });

  it("closes a private message through the interaction", async () => {
    const { database, service } = createHarness();
    const viewer = new QueueViewer(service, noPanel, new SettingsRepository(database));
    await viewer.show(createContext());
    const close = createInteraction("queueview:close:guild-1");
    await viewer.handle(asInteraction(close));
    expect(close.deferUpdate).toHaveBeenCalledOnce();
    expect(close.deleteReply).toHaveBeenCalledOnce();
  });

  it("plays, removes and pages through favorites", async () => {
    const { favorites, service, settings, titles } = createHarness();
    for (let index = 0; index < 12; index += 1) {
      favorites.add("user-1", makeTrack(`t${index}`));
    }
    const viewer = new FavoritesViewer(service, noPanel, favorites, settings);
    const list = createContext();
    await viewer.show(list);
    const shown = JSON.stringify(vi.mocked(list.respond).mock.calls[0]![0].toJSON());
    expect(shown).toContain("Track t11");
    expect(shown).not.toContain("Track t1\\");

    const press = async (action: string, values?: string[]) => {
      const interaction = createInteraction(`favorites:${action}:guild-1`, values);
      await viewer.handle(asInteraction(interaction));
      return interaction;
    };
    await press("select", [makeTrack("t5").url]);
    await press("play");
    expect(titles()).toEqual(["t5"]);
    await press("select", [makeTrack("t5").url]);
    await press("remove");
    expect(favorites.list("user-1")).toHaveLength(11);
    await press("all");
    expect(titles()).toHaveLength(12);
    expect(titles().slice(0, 3)).toEqual(["t5", "t11", "t10"]);
  });

  it("plays the picked search result", async () => {
    const { database, service, titles } = createHarness();
    const picker = new SearchPicker(service, noPanel, new SettingsRepository(database));
    await picker.show(createContext(), "query", [makeTrack("a"), makeTrack("b")], "end");
    const pick = createInteraction("searchpick:select:guild-1", ["1"]);
    await picker.handle(asInteraction(pick));
    expect(titles()).toEqual(["b"]);
    expect(pick.editReply).toHaveBeenCalledOnce();
  });
});
