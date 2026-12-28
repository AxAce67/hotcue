import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder } from "discord.js";
import type { CommandName } from "../commands/definitions.js";
import { getMessages, type Messages } from "../i18n/messages.js";
import type { GuildQueueState, LanguageCode, QueueTrack } from "../types/music.js";
import { formatDuration, trackLink, trackTitle, truncate } from "../utils/format.js";
import { addTrackSection, COLORS, formatLength } from "./cards.js";

const UP_NEXT_COUNT = 3;
const BAR_LENGTH = 16;
export const VOLUME_STEP = 10;

const PANEL_ACTIONS = [
  "previous",
  "pause",
  "skip",
  "stop",
  "repeat",
  "volumedown",
  "volumeup",
  "shuffle",
  "like",
  "queue",
  "favorites",
  "leave"
] as const;
export type PanelAction = (typeof PANEL_ACTIONS)[number];

export interface PanelView {
  state: GuildQueueState;
  positionMs: number;
  volume: number;
  hasPrevious: boolean;
}

export function parsePanelButtonId(customId: string): PanelAction | null {
  const [prefix, action] = customId.split(":");
  return prefix === "music" ? (PANEL_ACTIONS.find((known) => known === action) ?? null) : null;
}

/** The volume buttons are steps of the volume command. */
export function toCommand(action: PanelAction, volume: number): { name: CommandName; argument: string } {
  if (action === "volumedown" || action === "volumeup") {
    const next = volume + (action === "volumeup" ? VOLUME_STEP : -VOLUME_STEP);
    return { name: "volume", argument: String(Math.min(100, Math.max(0, next))) };
  }
  return { name: action, argument: "" };
}

export function buildControlPanel(view: PanelView, language: LanguageCode): ContainerBuilder {
  const text = getMessages(language);
  const { state } = view;
  const card = new ContainerBuilder().setAccentColor(state.currentTrack && !state.isPaused ? COLORS.brand : COLORS.paused);

  if (state.currentTrack) {
    addPlayingTrack(card, view, state.currentTrack, text);
  } else {
    const kept = state.upcomingTracks.length > 0;
    const title = kept ? text.panelKeptTitle : text.panelIdleTitle;
    card.addTextDisplayComponents((display) =>
      display.setContent(`### ${title}\n${kept ? text.panelKeptHint : text.panelIdleHint}`)
    );
  }

  if (state.upcomingTracks.length > 0) {
    card.addTextDisplayComponents((display) => display.setContent(formatUpNext(state, text)));
  }
  return card.addActionRowComponents(...buildButtons(view, text));
}

function addPlayingTrack(card: ContainerBuilder, view: PanelView, track: QueueTrack, text: Messages): void {
  const { state, positionMs, volume } = view;
  const status = state.isPaused ? text.panelPaused : text.panelPlaying;
  const heading = [`-# ${status}`, `### ${trackLink(track, 80)}`];
  if (track.author) {
    heading.push(track.author);
  }
  heading.push(`-# ${text.panelRequestedBy(`<@${track.requestedBy}>`)}`);
  addTrackSection(card, heading.join("\n"), track.artworkUrl);

  const footer = [text.panelVolume(volume), text.panelRepeat[state.repeatMode]].filter(Boolean).join(" ・ ");
  card.addTextDisplayComponents((display) =>
    display.setContent(`${formatProgress(positionMs, track.durationMs, text)}\n-# ${footer}`)
  );
}

function buildButtons({ state, volume, hasPrevious }: PanelView, text: Messages): ActionRowBuilder<ButtonBuilder>[] {
  const hasTrack = state.currentTrack !== null;
  const kept = !hasTrack && state.upcomingTracks.length > 0;
  const button = (action: PanelAction, emoji: string | null, label: string | null, enabled = true) => {
    const builder = new ButtonBuilder()
      .setCustomId(`music:${action}:${state.guildId}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!enabled);
    if (emoji) {
      builder.setEmoji(emoji);
    }
    return label ? builder.setLabel(label) : builder;
  };

  const pause = kept
    ? button("pause", "▶️", text.buttonResume)
    : button("pause", state.isPaused ? "▶️" : "⏸️", null, hasTrack);
  const repeat = button("repeat", state.repeatMode === "track" ? "🔂" : "🔁", null);

  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      button("previous", "⏮️", null, hasPrevious),
      pause.setStyle(ButtonStyle.Primary),
      button("skip", "⏭️", null, hasTrack),
      button("stop", "⏹️", null, hasTrack),
      state.repeatMode === "off" ? repeat : repeat.setStyle(ButtonStyle.Success)
    ),
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      button("volumedown", "🔉", null, volume > 0),
      button("volumeup", "🔊", null, volume < 100),
      button("shuffle", "🔀", null, state.upcomingTracks.length > 1),
      button("like", "❤️", null, hasTrack)
    ),
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      button("queue", null, text.buttonQueue),
      button("favorites", null, text.buttonFavorites),
      button("leave", null, text.buttonLeave)
    )
  ];
}

function formatUpNext(state: GuildQueueState, text: Messages): string {
  const lines = state.upcomingTracks
    .slice(0, UP_NEXT_COUNT)
    .map((track, index) => `${index + 1}. ${trackTitle(track, 45)}  \`${formatLength(track.durationMs, text)}\``);
  const hidden = state.upcomingTracks.length - lines.length;
  return [`**${text.panelUpNext}**`, ...lines, ...(hidden > 0 ? [`-# ${text.panelMore(hidden)}`] : [])].join("\n");
}

export function formatProgress(positionMs: number, durationMs: number, text: Messages): string {
  if (durationMs <= 0) {
    return `**${text.live}**  ${formatDuration(positionMs)}`;
  }
  const position = Math.min(Math.max(positionMs, 0), durationMs);
  const knob = Math.min(BAR_LENGTH - 1, Math.floor((position / durationMs) * BAR_LENGTH));
  const bar = `${"━".repeat(knob)}●${"─".repeat(BAR_LENGTH - 1 - knob)}`;
  return truncate(`\`${formatDuration(position)}\` ${bar} \`${formatDuration(durationMs)}\``, 200);
}
