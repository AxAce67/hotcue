const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]);

/** Only http(s) counts as a URL, so that a title such as "Re: song" is still searched for. */
export function parseUrl(value: string): URL | null {
  return /^https?:\/\//i.test(value.trim()) ? URL.parse(value.trim()) : null;
}

export function isYoutubeUrl(value: string): boolean {
  const url = parseUrl(value);
  return url !== null && YOUTUBE_HOSTS.has(url.hostname);
}

export function getVideoId(value: string): string | null {
  const url = parseUrl(value);
  if (!url || !YOUTUBE_HOSTS.has(url.hostname)) {
    return null;
  }

  const [first, second] = url.pathname.split("/").filter(Boolean);
  if (url.hostname === "youtu.be") {
    return first ?? null;
  }
  if (first === "watch") {
    return url.searchParams.get("v");
  }
  return first === "shorts" || first === "live" || first === "embed" ? (second ?? null) : null;
}

/** Reads where a shared link starts: "90", "90s" or "1h2m3s". */
export function getStartTime(value: string): number | undefined {
  const params = parseUrl(value)?.searchParams;
  const [, hours, minutes, seconds] = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(params?.get("t") ?? params?.get("start") ?? "") ?? [];
  const total = Number(hours ?? 0) * 3600 + Number(minutes ?? 0) * 60 + Number(seconds ?? 0);
  return total > 0 ? total * 1000 : undefined;
}

/** Drops playlist and tracking parameters from a link to one video. */
export function normalizeVideoUrl(value: string): string {
  const videoId = getVideoId(value);
  return videoId ? `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}` : value;
}

export function isPlaylistUrl(value: string): boolean {
  return isYoutubeUrl(value) && Boolean(parseUrl(value)?.searchParams.get("list"));
}

export function isMixUrl(value: string): boolean {
  const params = parseUrl(value)?.searchParams;
  return Boolean(params?.get("list")?.startsWith("RD")) || params?.get("start_radio") === "1";
}
