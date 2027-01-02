import { ActivityType, Client, GatewayIntentBits } from "discord.js";
import pino from "pino";
import { LavalinkBackend } from "./audio/lavalink-backend.js";
import { ResolverClient } from "./audio/resolver-client.js";
import { ResolverTrackSource } from "./audio/resolver-track-source.js";
import { CommandHandler } from "./commands/command-handler.js";
import { loadConfig } from "./config/env.js";
import { HealthMonitor } from "./events/health-monitor.js";
import { registerIdleDisconnect } from "./events/idle-disconnect.js";
import { registerInteractions } from "./events/interactions.js";
import { registerMessages } from "./events/messages.js";
import { notifyOwner } from "./events/notify-owner.js";
import { sendStatus } from "./events/send-status.js";
import { registerWelcome } from "./events/welcome.js";
import { getMessages } from "./i18n/messages.js";
import { MusicService } from "./queue/music-service.js";
import { TrackResolver } from "./queue/track-resolver.js";
import { createDatabase } from "./storage/database.js";
import { FavoritesRepository } from "./storage/favorites-repository.js";
import { HistoryRepository } from "./storage/history-repository.js";
import { QueueRepository } from "./storage/queue-repository.js";
import { SettingsRepository } from "./storage/settings-repository.js";
import { StatsRepository } from "./storage/stats-repository.js";
import { COLORS, textCard } from "./ui/cards.js";
import { ControlPanelService } from "./ui/control-panel-service.js";
import { QueueViewer } from "./ui/queue-viewer.js";
import { SearchPicker } from "./ui/search-picker.js";
import { SettingsView } from "./ui/settings-view.js";
import { Suggestions } from "./ui/suggestions.js";
import { TrackListViewer } from "./ui/track-list-viewer.js";
import { favoritesList, historyList } from "./ui/track-lists.js";
import { welcomeView } from "./ui/welcome.js";
import { trackTitle } from "./utils/format.js";
import { acquireSingleInstance } from "./utils/single-instance.js";

const PANEL_REFRESH_MS = 10_000;
const FAILURE_NOTICE_INTERVAL_MS = 30_000;

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = pino({ level: config.LOG_LEVEL });
  const releaseLock = acquireSingleInstance("hotcue");
  process.once("exit", releaseLock);

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.MessageContent
    ],
    // Track titles come from outside and must not ping anyone.
    allowedMentions: { parse: [] }
  });
  client.on("error", (error) => logger.error({ err: error }, "Discord client error"));

  const database = createDatabase(config.DATABASE_URL);
  const queues = new QueueRepository(database);
  const settings = new SettingsRepository(database);
  const stats = new StatsRepository(database);
  const favorites = new FavoritesRepository(database);
  const history = new HistoryRepository(database);

  const lavalink = new LavalinkBackend(client, config, logger);
  const resolver = config.RESOLVER_ENABLED
    ? new ResolverClient(config.RESOLVER_BASE_URL, config.RESOLVER_TIMEOUT_MS)
    : null;
  const source = resolver ? new ResolverTrackSource(resolver, lavalink) : lavalink;
  const music = new MusicService(
    queues,
    stats,
    settings,
    history,
    lavalink,
    new TrackResolver(source, logger),
    logger
  );
  const panel = new ControlPanelService(client, music, settings, logger);
  const queueViewer = new QueueViewer(music, panel, settings);
  const searchPicker = new SearchPicker(music, panel, settings);
  const favoritesViewer = new TrackListViewer(music, panel, settings, favoritesList(favorites));
  const historyViewer = new TrackListViewer(music, panel, settings, historyList(history, favorites));
  const settingsView = new SettingsView(music, panel, settings, favorites, logger);
  const suggestions = new Suggestions(lavalink, favorites);
  const commands = new CommandHandler(
    music,
    panel,
    queueViewer,
    searchPicker,
    favoritesViewer,
    historyViewer,
    settingsView,
    favorites,
    settings,
    stats,
    suggestions,
    config.BOT_PREFIX
  );

  registerInteractions(
    client,
    commands,
    [queueViewer, searchPicker, favoritesViewer, historyViewer, settingsView, welcomeView],
    suggestions,
    settings,
    logger
  );
  registerMessages(client, config.BOT_PREFIX, commands, settings, logger);
  registerWelcome(client, history, logger);
  registerIdleDisconnect(client, music, panel, settings, logger);
  music.on("trackAdvanced", (guildId) => void panel.moveToBottom(guildId));
  music.on("queueEnded", (guildId) => void panel.refresh(guildId));
  // A playlist full of blocked videos must not fill the channel.
  const lastFailureNotice = new Map<string, number>();
  music.on("trackUnplayable", (guildId, track) => {
    if (Date.now() - (lastFailureNotice.get(guildId) ?? 0) < FAILURE_NOTICE_INTERVAL_MS) {
      return;
    }
    lastFailureNotice.set(guildId, Date.now());
    const text = getMessages(settings.getLanguage(guildId)).trackUnplayable(trackTitle(track, 80));
    void sendStatus(client, music.getQueue(guildId).textChannelId, text, logger);
  });
  music.on("disconnected", (guildId) => void panel.refresh(guildId));
  music.on("undoExpired", (guildId) => void panel.refresh(guildId));
  music.on("fellAsleep", (guildId) => {
    void panel.showNote(guildId, getMessages(settings.getLanguage(guildId)).autoLeftSleep);
  });

  const health = new HealthMonitor(
    { lavalink: () => lavalink.isReady(), ...(resolver && { resolver: () => resolver.isHealthy() }) },
    async (topic, isDown) => {
      const text = getMessages("ja");
      const card = isDown ? textCard(text.problem[topic], COLORS.danger) : textCard(text.problemSolved[topic]);
      await notifyOwner(client as Client<true>, card);
    },
    logger
  );
  music.on("trackUnplayable", (_guildId, track) => void health.trackFailed(track.url));
  music.on("trackFinished", () => void health.trackFinished());

  const updatePresence = () => {
    const count = client.guilds.cache.size;
    client.user?.setActivity(`/help | ${count} ${count === 1 ? "server" : "servers"}`, { type: ActivityType.Playing });
  };
  client.on("guildCreate", updatePresence);
  client.on("guildDelete", updatePresence);

  client.once("clientReady", async () => {
    logger.info({ user: client.user?.tag }, "Discord bot is ready");
    updatePresence();
    panel.startAutoRefresh(PANEL_REFRESH_MS);
    health.start();

    for (const guildId of music.listGuildIds()) {
      if (!client.guilds.cache.has(guildId)) {
        continue;
      }
      try {
        const state = await music.disconnectKeepingQueue(guildId);
        // With tracks left, the panel offers to resume.
        await (state.upcomingTracks.length > 0 ? panel.moveToBottom(guildId) : panel.refresh(guildId));
      } catch (error) {
        logger.warn({ err: error, guildId }, "Failed to restore a queue");
      }
    }
  });

  const shutdown = async () => {
    logger.info("Shutting down");
    panel.stopAutoRefresh();
    health.stop();
    await Promise.allSettled(
      music.getConnectedGuildIds().map(async (guildId) => {
        await music.disconnectKeepingQueue(guildId);
        await panel.refresh(guildId);
      })
    );
    await client.destroy();
    database.close();
    process.exit(0);
  };
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());

  await client.login(config.DISCORD_TOKEN);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
