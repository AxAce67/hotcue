import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, expect, it } from "vitest";
import { createDatabase } from "../src/storage/database.js";
import { QueueRepository } from "../src/storage/queue-repository.js";
import { SettingsRepository } from "../src/storage/settings-repository.js";
import { createEmptyQueueState } from "../src/types/music.js";
import { acquireSingleInstance } from "../src/utils/single-instance.js";
import { makeTrack } from "./helpers.js";

const directories: string[] = [];
const temporaryDirectory = () => {
  const directory = mkdtempSync(path.join(tmpdir(), "hotcue-"));
  directories.push(directory);
  return directory;
};

afterEach(() => {
  directories.splice(0).forEach((directory) => rmSync(directory, { recursive: true }));
});

it("reads back what it saved", () => {
  const queues = new QueueRepository(createDatabase(":memory:"));
  const state = {
    ...createEmptyQueueState("guild-1"),
    textChannelId: "text",
    voiceChannelId: "voice",
    controlChannelId: "panel",
    controlMessageId: "message",
    currentTrack: makeTrack("a", { encodedTrack: "encoded", author: "Artist", artworkUrl: "https://example.com/a.jpg" }),
    upcomingTracks: [makeTrack("b"), makeTrack("c")],
    isPaused: true,
    repeatMode: "track" as const
  };
  queues.save(state);
  expect(queues.load("guild-1")).toEqual(state);
});

it("opens a database from the previous version and keeps its data", () => {
  const filename = path.join(temporaryDirectory(), "old.sqlite");
  const old = new DatabaseSync(filename);
  old.exec(`
    CREATE TABLE guild_settings (guild_id TEXT PRIMARY KEY, prefix TEXT NOT NULL, default_volume INTEGER NOT NULL);
    CREATE TABLE guild_queue_state (
      guild_id TEXT PRIMARY KEY, text_channel_id TEXT, voice_channel_id TEXT, control_message_id TEXT,
      is_playing INTEGER NOT NULL, is_stopped INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    INSERT INTO guild_settings VALUES ('guild-1', '!', 100);
    INSERT INTO guild_queue_state VALUES ('guild-1', 'text', 'voice', 'message', 1, 0, 1);
  `);
  old.close();

  const database = createDatabase(filename);
  const settings = new SettingsRepository(database);
  expect(new QueueRepository(database).load("guild-1")).toMatchObject({
    controlChannelId: "text",
    controlMessageId: "message",
    repeatMode: "off"
  });
  expect(settings.getLanguage("guild-1")).toBe("ja");
  settings.setVolume("guild-1", 30);
  settings.setLanguage("guild-1", "en");
  expect(settings.getLanguage("guild-1")).toBe("en");
  expect(settings.getVolume("guild-1")).toBe(30);
  database.close();
});

it("allows one instance and replaces a stale lock", () => {
  const directory = temporaryDirectory();
  const release = acquireSingleInstance("bot", directory);
  expect(() => acquireSingleInstance("bot", directory)).not.toThrow();
  release();
  acquireSingleInstance("bot", directory)();
});
