import { ActionRowBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder } from "discord.js";
import type { Messages } from "../i18n/messages.js";
import type { ResolvedTrack } from "../types/music.js";
import { trackTitle, truncate } from "../utils/format.js";
import { formatLength, trackDetails } from "./cards.js";

export const PAGE_SIZE = 10;

export interface Page<T> {
  page: number;
  pageCount: number;
  firstIndex: number;
  items: T[];
}

/** Moves a page number that no longer exists to the nearest one that does. */
export function paginate<T>(items: T[], wanted: number): Page<T> {
  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const page = Math.min(Math.max(wanted, 0), pageCount - 1);
  const firstIndex = page * PAGE_SIZE;
  return { page, pageCount, firstIndex, items: items.slice(firstIndex, firstIndex + PAGE_SIZE) };
}

export function trackLines(
  { items, firstIndex }: Page<ResolvedTrack>,
  selectedIndex: number | undefined,
  text: Messages
): string {
  return items
    .map((track, offset) => {
      const index = firstIndex + offset;
      const line = `${index + 1}. ${trackTitle(track, 50)}  \`${formatLength(track.durationMs, text)}\``;
      return selectedIndex === index ? `**${line}**` : line;
    })
    .join("\n");
}

export interface TrackMenuOptions<T> {
  customId: string;
  placeholder: string;
  tracks: T[];
  firstIndex?: number;
  selectedIndex?: number;
  value: (track: T, index: number) => string;
}

export function trackMenu<T extends ResolvedTrack>(
  { customId, placeholder, tracks, firstIndex = 0, selectedIndex, value }: TrackMenuOptions<T>,
  text: Messages
): ActionRowBuilder<StringSelectMenuBuilder> {
  const options = tracks.map((track, offset) => {
    const index = firstIndex + offset;
    return new StringSelectMenuOptionBuilder()
      .setLabel(truncate(`${index + 1}. ${track.title}`, 100))
      .setDescription(truncate(trackDetails(track, text), 100))
      .setValue(value(track, index))
      .setDefault(selectedIndex === index);
  });
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder().setCustomId(customId).setPlaceholder(placeholder).addOptions(options)
  );
}
