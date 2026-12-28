export function formatDuration(durationMs: number): string {
  const totalSeconds = Math.floor(durationMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");

  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

/** Reads "90", "1:30" or "1:02:03". */
export function parsePosition(value: string): number | null {
  if (!/^\d{1,6}$|^(\d{1,2}:)?\d{1,2}:\d{2}$/.test(value)) {
    return null;
  }
  return value.split(":").reduce((total, part) => total * 60 + Number(part), 0) * 1000;
}

export function truncate(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : `${value.slice(0, maxLength - 1)}…`;
}

export function trackLink(track: { title: string; url: string }, maxLength = 100): string {
  return `[${escapeLabel(truncate(track.title, maxLength))}](${track.url})`;
}

/** The title as plain text, for lists where many links would be too loud. */
export function trackTitle(track: { title: string }, maxLength: number): string {
  return escapeLabel(truncate(track.title, maxLength));
}

/** Parentheses stay as they are: Discord shows a backslash before them inside a link. */
function escapeLabel(value: string): string {
  return value.replace(/[\\[\]*_`~|]/g, "\\$&");
}
