import type { Client, ContainerBuilder } from "discord.js";
import { describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../src/commands/context.js";
import { SettingsRepository } from "../src/storage/settings-repository.js";
import { getMessages } from "../src/i18n/messages.js";
import { createEmptyQueueState, type GuildQueueState, type LanguageCode } from "../src/types/music.js";
import { ControlPanelService } from "../src/ui/control-panel-service.js";
import { helpCard, statsCard, trackCard } from "../src/ui/cards.js";
import { addTrackModal } from "../src/ui/add-track.js";
import { buildControlPanel, parsePanelButtonId, type PanelView } from "../src/ui/control-panel.js";
import { QueueViewer } from "../src/ui/queue-viewer.js";
import type { ComponentInteraction } from "../src/ui/reply.js";
import { SearchPicker } from "../src/ui/search-picker.js";
import { SettingsView } from "../src/ui/settings-view.js";
import { TrackListViewer } from "../src/ui/track-list-viewer.js";
import { favoritesList, historyList } from "../src/ui/track-lists.js";
import { welcomeCard } from "../src/ui/welcome.js";
import { createHarness, makeTrack, silent } from "./helpers.js";

const STATS = { totalPlayCount: 1, uniqueTrackCount: 1, guildCount: 1, memberCount: 1 };

function describePanel(changes: Partial<GuildQueueState>, language: LanguageCode = "ja", view: Partial<PanelView> = {}) {
  const state = { ...createEmptyQueueState("g"), ...changes };
  const json = buildControlPanel(
    {
      state,
      positionMs: 0,
      volume: 80,
      hasPrevious: false,
      isConnected: true,
      autoplay: false,
      effect: "off",
      sleep: null,
      skipVote: null,
      canUndo: false,
      ...view
    },
    language
  ).toJSON();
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
    const { buttons } = describePanel({ currentTrack: makeTrack("a") });
    const actions = buttons.map((button) => parsePanelButtonId(button.custom_id));
    expect(actions).toEqual([
      ...["previous", "rewind", "pause", "forward", "skip"],
      ...["repeat", "shuffle", "like", "stop"],
      ...[null, "queue", "favorites", "settings"]
    ]);
    expect(buttons[9]!.custom_id).toBe("addtrack");
    expect(parsePanelButtonId("queueview:next:g")).toBeNull();
  });

  it("shows the track, its cover and the position", () => {
    const track = makeTrack("a", { author: "Artist", artworkUrl: "https://x.example/a.jpg" });
    const { text, json } = describePanel({ currentTrack: track }, "ja", { positionMs: 60_000 });
    expect(text).toContain("Track a");
    expect(text).toContain("Artist");
    expect(text).toContain("`1:00` ━━━━━━━━●─────── `2:00`");
    expect(JSON.stringify(json)).toContain("https://x.example/a.jpg");
  });

  it("offers to resume a queue that was kept", () => {
    const { buttons } = describePanel({ upcomingTracks: [makeTrack("a")] }, "en");
    expect(buttons[0]).toMatchObject({ label: "Resume", disabled: false });
  });

  it("says in the panel why the bot left", () => {
    expect(JSON.stringify(describePanel({}, "en", { isConnected: false, note: "Nobody was there" }))).toContain("Nobody was there");
  });

  it("offers to add a track when nothing plays, and to leave only when connected", () => {
    const labels = (isConnected: boolean) => describePanel({}, "en", { isConnected }).buttons.map(({ label }) => label);
    expect(labels(true)).toEqual(["Add a track", "Favorites", "History", "Leave"]);
    expect(labels(false)).toEqual(["Add a track", "Favorites", "History"]);
  });

  it("does not name a person for tracks from autoplay", () => {
    const { text } = describePanel({ currentTrack: makeTrack("a", { requestedBy: "" }) }, "en", { autoplay: true });
    expect(text).toContain("Picked by autoplay");
    expect(text).toContain("Autoplay on");
    expect(text).not.toContain("<@");
  });

  it("shows who did what, the effect and the sleep timer", () => {
    const { text } = describePanel({ currentTrack: makeTrack("a") }, "ja", {
      lastAction: "<@1> さんがスキップしました",
      effect: "nightcore",
      sleep: { choice: "30", endsAt: 1_800_000_000_000 }
    });
    expect(text).toContain("<@1> さんがスキップしました");
    expect(text).toContain("ナイトコア");
    expect(text).toContain("<t:1800000000:R>に停止");
  });

  it("offers to bring a stopped queue back", () => {
    const { buttons, text } = describePanel({}, "ja", { canUndo: true, lastAction: "<@1> さんが停止しました" });
    expect(buttons.map(({ label }) => label)).toEqual(["元に戻す", "曲を追加", "お気に入り", "履歴", "退出"]);
    expect(text).toContain("<@1> さんが停止しました");
  });

  it("counts votes on the skip button", () => {
    const { buttons } = describePanel({ currentTrack: makeTrack("a") }, "ja", { skipVote: { votes: 1, needed: 3 } });
    expect(buttons[4]).toMatchObject({ custom_id: "music:skip:g", label: "1/3" });
  });

  it("cannot jump within a live stream", () => {
    const { buttons } = describePanel({ currentTrack: makeTrack("a", { durationMs: 0 }) });
    expect(buttons.filter(({ disabled }) => disabled).map(({ custom_id }) => custom_id.split(":")[1])).toEqual([
      ...["previous", "rewind", "forward", "shuffle"]
    ]);
  });

  it("handles live streams", () => {
    expect(describePanel({ currentTrack: makeTrack("a", { durationMs: 0 }) }).text).toContain("ライブ");
  });
});

it("builds valid cards for long and unusual titles", () => {
  const track = makeTrack("a", { title: "[x](y) *".repeat(40), author: "長い名前".repeat(20) });
  for (const language of ["ja", "en"] as const) {
    const cards = [helpCard(language, "!"), trackCard(language, "x", track), statsCard(language, STATS), welcomeCard(language)];
    const panel = describePanel({ currentTrack: track, upcomingTracks: Array(12).fill(track) }, language).json;
    for (const card of [...cards.map((builder) => builder.toJSON()), panel]) {
      expect(JSON.stringify(card).length).toBeLessThan(4000);
    }
  }
});

it("builds a valid field for adding a track", () => {
  for (const language of ["ja", "en"] as const) {
    expect(addTrackModal(getMessages(language)).toJSON().components).toHaveLength(1);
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
    moveToBottom: async () => undefined,
    noteAction: () => undefined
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
      isModalSubmit: () => false,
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
    expect(unknown.update).toHaveBeenCalledOnce();
    expect(unknown.reply).not.toHaveBeenCalled();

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
    const viewer = new TrackListViewer(service, noPanel, settings, favoritesList(favorites));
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
    await press("act");
    expect(favorites.list("user-1")).toHaveLength(11);
    await press("all");
    expect(titles()).toHaveLength(12);
    expect(titles().slice(0, 3)).toEqual(["t5", "t11", "t10"]);
  });

  it("lists played tracks and saves one of them", async () => {
    const { add, favorites, history, service, settings } = createHarness();
    await add("a");
    await add("b");
    await service.skip("guild-1");
    const viewer = new TrackListViewer(service, noPanel, settings, historyList(history, favorites));
    const list = createContext();
    await viewer.show(list);
    expect(JSON.stringify(vi.mocked(list.respond).mock.calls[0]![0].toJSON())).toMatch(/Track b.*Track a/s);
    const { url } = makeTrack("a");
    await viewer.handle(asInteraction(createInteraction("history:select:guild-1", [url])));
    await viewer.handle(asInteraction(createInteraction("history:act:guild-1")));
    expect(favorites.has("user-1", url)).toBe(true);
  });

  it("changes the settings of the server", async () => {
    const { add, favorites, service, settings } = createHarness();
    await add("a");
    const view = new SettingsView(service, noPanel, settings, favorites, silent);
    const press = (action: string, values?: string[]) =>
      view.handle(asInteraction({ ...createInteraction(`settings:${action}:guild-1`, values), guildId: "guild-1" } as never));
    await press("volume", ["30"]);
    await press("repeat", ["queue"]);
    await press("autoplay");
    await press("language");
    expect(settings.getVolume("guild-1")).toBe(30);
    expect(service.getQueue("guild-1").repeatMode).toBe("queue");
    expect(settings.hasAutoplay("guild-1")).toBe(true);
    expect(settings.getLanguage("guild-1")).toBe("en");
  });

  it("lets only people who manage the server turn votes on", async () => {
    const { favorites, service, settings } = createHarness();
    const view = new SettingsView(service, noPanel, settings, favorites, silent);
    const press = async (allowed: boolean) => {
      const interaction = {
        ...createInteraction("settings:voteskip:guild-1"),
        guildId: "guild-1",
        member: { voice: { channelId: null } },
        memberPermissions: { has: () => allowed }
      };
      await view.handle(asInteraction(interaction as never));
      return interaction;
    };
    await expect(press(false)).rejects.toThrow("MANAGE_GUILD_REQUIRED");
    expect(settings.hasVoteSkip("guild-1")).toBe(false);
    const { editReply } = await press(true);
    expect(settings.hasVoteSkip("guild-1")).toBe(true);
    expect(JSON.stringify(editReply.mock.calls)).toContain("投票でスキップ");
  });

  it("changes the effect and the sleep timer", async () => {
    const { add, favorites, player, service, settings } = createHarness();
    await add("a");
    const view = new SettingsView(service, noPanel, settings, favorites, silent);
    const choose = (action: string, value: string) =>
      view.handle(asInteraction({ ...createInteraction(`settings:${action}:guild-1`, [value]), guildId: "guild-1" } as never));
    await choose("effect", "bass");
    await choose("sleep", "track");
    expect(player.effects).toEqual(["bass"]);
    expect(service.getSleepTimer("guild-1")?.choice).toBe("track");
  });

  it("deletes the data of the person who confirms, and nobody else's", async () => {
    const { add, database, favorites, service, settings, titles } = createHarness();
    await add("a");
    await add("b");
    const requester = service.getQueue("guild-1").currentTrack!.requestedBy;
    favorites.add(requester, makeTrack("a"));
    favorites.add("someone-else", makeTrack("a"));
    const view = new SettingsView(service, noPanel, settings, favorites, silent);
    const press = async (action: string) => {
      const interaction = createInteraction(`settings:${action}:guild-1`, undefined, requester);
      // Deleting works without being in a voice channel.
      await view.handle(asInteraction({ ...interaction, guildId: "guild-1", member: { voice: { channelId: null } } } as never));
      return interaction;
    };

    const asked = await press("data");
    expect(JSON.stringify(asked.reply.mock.calls)).toContain("お気に入り 1曲");
    expect(favorites.count(requester)).toBe(1);

    await press("erase");
    expect(favorites.count(requester)).toBe(0);
    expect(favorites.count("someone-else")).toBe(1);
    expect(titles()).toEqual(["a", "b"]);
    expect(database.prepare("SELECT COUNT(*) AS count FROM guild_queue_tracks WHERE requested_by = ?").get(requester)?.count).toBe(0);
    expect(describePanel(service.getQueue("guild-1")).text).not.toContain("<@");
  });

  it("plays the picked search result", async () => {
    const { database, service, titles } = createHarness();
    const picker = new SearchPicker(service, noPanel, new SettingsRepository(database));
    await picker.show(createContext(), "query", [makeTrack("a"), makeTrack("b")], "end");
    const pick = createInteraction("searchpick:1:guild-1");
    await picker.handle(asInteraction(pick));
    expect(titles()).toEqual(["b"]);
    expect(pick.update).toHaveBeenCalledOnce();
    expect(pick.deleteReply).toHaveBeenCalledOnce();
  });
});
