import type { DatabaseSync } from "node:sqlite";
import type { LanguageCode } from "../types/music.js";

interface GuildSettings {
  language: LanguageCode;
  volume: number;
  autoplay: boolean;
}

const DEFAULTS: GuildSettings = { language: "ja", volume: 100, autoplay: false };

export class SettingsRepository {
  constructor(private readonly db: DatabaseSync) {}

  getLanguage(guildId: string): LanguageCode {
    return this.load(guildId).language;
  }

  setLanguage(guildId: string, language: LanguageCode): void {
    this.save(guildId, { language });
  }

  /** A server without settings speaks the language of the first person who uses the bot there. */
  suggestLanguage(guildId: string, locale: string): void {
    if (!this.find(guildId)) {
      this.save(guildId, { language: toLanguage(locale) });
    }
  }

  getVolume(guildId: string): number {
    return this.load(guildId).volume;
  }

  setVolume(guildId: string, volume: number): void {
    this.save(guildId, { volume });
  }

  hasAutoplay(guildId: string): boolean {
    return this.load(guildId).autoplay;
  }

  setAutoplay(guildId: string, autoplay: boolean): void {
    this.save(guildId, { autoplay });
  }

  private find(guildId: string) {
    return this.db.prepare(`SELECT language, default_volume, autoplay FROM guild_settings WHERE guild_id = ?`).get(guildId);
  }

  private load(guildId: string): GuildSettings {
    const row = this.find(guildId);
    return row
      ? { language: row.language === "en" ? "en" : "ja", volume: Number(row.default_volume), autoplay: row.autoplay === 1 }
      : DEFAULTS;
  }

  private save(guildId: string, changes: Partial<GuildSettings>): void {
    const { language, volume, autoplay } = { ...this.load(guildId), ...changes };
    this.db
      .prepare(
        `INSERT INTO guild_settings (guild_id, prefix, default_volume, language, autoplay) VALUES (?, '!', ?, ?, ?)
        ON CONFLICT(guild_id) DO UPDATE SET
          default_volume = excluded.default_volume, language = excluded.language, autoplay = excluded.autoplay`
      )
      .run(guildId, volume, language, autoplay ? 1 : 0);
  }
}

export function toLanguage(locale: string): LanguageCode {
  return locale.startsWith("ja") ? "ja" : "en";
}
