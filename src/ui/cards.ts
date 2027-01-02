import {
  ActionRowBuilder,
  ButtonStyle,
  ContainerBuilder,
  SectionBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
  type ButtonBuilder
} from "discord.js";
import { getMessages, type Messages } from "../i18n/messages.js";
import type { EnqueueResult, QueuePosition } from "../queue/music-service.js";
import type { PlayStats } from "../storage/stats-repository.js";
import type { LanguageCode, ResolvedTrack } from "../types/music.js";
import { formatDuration, trackLink } from "../utils/format.js";
import { addTrackButton } from "./add-track.js";

export const COLORS = {
  brand: 0xe8743b,
  paused: 0x8a8f98,
  danger: 0xc9403a
} as const;

export function textCard(content: string, color: number = COLORS.brand): ContainerBuilder {
  return new ContainerBuilder().setAccentColor(color).addTextDisplayComponents((text) => text.setContent(content));
}

export function errorCard(message: string): ContainerBuilder {
  return textCard(message, COLORS.danger);
}

export function formatLength(durationMs: number, text: Messages): string {
  return durationMs > 0 ? formatDuration(durationMs) : text.live;
}

/** "Artist ・ 3:45" */
export function trackDetails(track: ResolvedTrack, text: Messages): string {
  return [track.author, formatLength(track.durationMs, text)].filter(Boolean).join(" ・ ");
}

/** Shows text next to the cover of a track. A section needs a picture, so without one it is plain text. */
export function addTrackSection(card: ContainerBuilder, content: string, artworkUrl?: string): ContainerBuilder {
  const text = new TextDisplayBuilder().setContent(content);
  return artworkUrl
    ? card.addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(text)
          .setThumbnailAccessory(new ThumbnailBuilder().setURL(artworkUrl))
      )
    : card.addTextDisplayComponents(text);
}

export function addedHeading(text: Messages, startedPlayback: boolean, position: QueuePosition): string {
  return startedPlayback ? text.playStarted : position === "next" ? text.queuedNext : text.queued;
}

export function trackCard(language: LanguageCode, heading: string, track: ResolvedTrack): ContainerBuilder {
  const details = trackDetails(track, getMessages(language));
  return addTrackSection(
    new ContainerBuilder().setAccentColor(COLORS.brand),
    `${heading}\n**${trackLink(track)}**\n-# ${details}`,
    track.artworkUrl
  );
}

export function playlistCard(
  language: LanguageCode,
  { trackCount, leftOut }: Pick<EnqueueResult, "trackCount" | "leftOut">,
  isMix: boolean
): ContainerBuilder {
  const text = getMessages(language);
  const notes = [...(leftOut > 0 ? [text.queueLeftOut(leftOut)] : []), ...(isMix ? [text.playlistMixNote] : [])];
  return textCard([text.playlistAdded(trackCount), ...notes.map((note) => `-# ${note}`)].join("\n"));
}

export function helpCard(language: LanguageCode, prefix: string): ContainerBuilder {
  const text = getMessages(language);
  const sections = text.helpSections.map(([title, body]) => `**${title}**\n${body}`);
  const content = [`## ${text.helpTitle}`, text.helpIntro, ...sections, `-# ${text.helpPrefix(prefix)}`].join("\n\n");
  return textCard(content).addActionRowComponents(
    new ActionRowBuilder<ButtonBuilder>().addComponents(addTrackButton(text, ButtonStyle.Primary))
  );
}

export function statsCard(
  language: LanguageCode,
  stats: PlayStats & { guildCount: number; memberCount: number }
): ContainerBuilder {
  const text = getMessages(language);
  const rows: [string, number][] = [
    [text.statsServers, stats.guildCount],
    [text.statsUsers, stats.memberCount],
    [text.statsTotalPlays, stats.totalPlayCount],
    [text.statsUniqueTracks, stats.uniqueTrackCount]
  ];
  const lines = rows.map(([name, value]) => `${name}  **${value.toLocaleString("en-US")}**`);
  return textCard([`## ${text.statsTitle}`, ...lines].join("\n"));
}
