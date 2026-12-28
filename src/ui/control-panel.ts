import { ActionRowBuilder, ButtonStyle, ContainerBuilder, type ButtonBuilder } from "discord.js";
import type { CommandName } from "../commands/definitions.js";
import { getMessages, type Messages } from "../i18n/messages.js";
import { UNNAMED_REQUESTER, type GuildQueueState, type LanguageCode, type QueueTrack } from "../types/music.js";
import { formatDuration, trackLink, trackTitle, truncate } from "../utils/format.js";
import { addTrackButton } from "./add-track.js";
import { makeButton, type ButtonOptions } from "./buttons.js";
import { addTrackSection, COLORS, formatLength } from "./cards.js";

const UP_NEXT_COUNT = 3;
const BAR_LENGTH = 16;

const PANEL_ACTIONS = [
  "previous",
  "pause",
  "skip",
  "stop",
  "like",
  "queue",
  "favorites",
  "history",
  "settings",
  "help",
  "leave"
] as const satisfies CommandName[];
export type PanelAction = (typeof PANEL_ACTIONS)[number];

export interface PanelView {
  state: GuildQueueState;
  positionMs: number;
  volume: number;
  hasPrevious: boolean;
  isConnected: boolean;
  autoplay: boolean;
  /** Why the music stopped, if the bot did it by itself. */
  note?: string;
}

export function parsePanelButtonId(customId: string): PanelAction | null {
  const [prefix, action] = customId.split(":");
  return prefix === "music" ? (PANEL_ACTIONS.find((known) => known === action) ?? null) : null;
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
    const lines = [`### ${title}`, ...(view.note ? [view.note] : []), kept ? text.panelKeptHint : text.panelIdleHint];
    card.addTextDisplayComponents((display) => display.setContent(lines.join("\n")));
  }

  if (state.upcomingTracks.length > 0) {
    card.addTextDisplayComponents((display) => display.setContent(formatUpNext(state, text)));
  }
  return card.addActionRowComponents(...buildButtons(view, text));
}

function addPlayingTrack(card: ContainerBuilder, view: PanelView, track: QueueTrack, text: Messages): void {
  const { state, positionMs, volume, autoplay } = view;
  const status = state.isPaused ? text.panelPaused : text.panelPlaying;
  const heading = [`-# ${status}`, `### ${trackLink(track, 80)}`];
  if (track.author) {
    heading.push(track.author);
  }
  if (track.requestedBy !== UNNAMED_REQUESTER) {
    heading.push(`-# ${track.requestedBy ? text.panelRequestedBy(`<@${track.requestedBy}>`) : text.panelAutoplayed}`);
  }
  addTrackSection(card, heading.join("\n"), track.artworkUrl);

  const mode = text.panelRepeat[state.repeatMode] || (autoplay ? text.panelAutoplay : "");
  const footer = [text.panelVolume(volume), mode].filter(Boolean).join(" ・ ");
  card.addTextDisplayComponents((display) =>
    display.setContent(`${formatProgress(positionMs, track.durationMs, text)}\n-# ${footer}`)
  );
}

function buildButtons(view: PanelView, text: Messages): ActionRowBuilder<ButtonBuilder>[] {
  const { state, hasPrevious, isConnected } = view;
  const waiting = state.upcomingTracks.length;
  const row = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);
  const button = (action: PanelAction, options: ButtonOptions) =>
    makeButton(`music:${action}:${state.guildId}`, options);

  const queue = button("queue", { label: text.buttonQueue(waiting) });
  const favorites = button("favorites", { label: text.buttonFavorites });
  if (state.currentTrack) {
    return [
      row(
        button("previous", { emoji: "⏮️", enabled: hasPrevious }),
        button("pause", { emoji: state.isPaused ? "▶️" : "⏸️", style: ButtonStyle.Primary }),
        button("skip", { emoji: "⏭️" }),
        button("stop", { emoji: "⏹️" }),
        button("like", { emoji: "❤️" })
      ),
      row(addTrackButton(text), queue, favorites, button("settings", { label: text.buttonSettings }))
    ];
  }

  const leave = isConnected ? [button("leave", { label: text.buttonLeave })] : [];
  if (waiting > 0) {
    const resume = button("pause", { emoji: "▶️", label: text.buttonResume, style: ButtonStyle.Primary });
    return [row(resume, addTrackButton(text), queue, favorites, ...leave)];
  }
  const history = button("history", { label: text.buttonHistory });
  return [row(addTrackButton(text, ButtonStyle.Primary), favorites, history, ...leave)];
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
