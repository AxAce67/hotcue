import type { DatabaseSync } from "node:sqlite";
import type { LanguageCode } from "../types/music.js";

const DEFAULT_VOLUME = 100;

export class SettingsRepository {
  constructor(private readonly db: DatabaseSync) {}

  getLanguage(guildId: string): LanguageCode {
    return this.load(guildId)?.language === "en" ? "en" : "ja";
  }

  setLanguage(guildId: string, language: LanguageCode): void {
    this.save(guildId, language, this.getVolume(guildId));
  }

  getVolume(guildId: string): number {
    return Number(this.load(guildId)?.default_volume ?? DEFAULT_VOLUME);
  }

  setVolume(guildId: string, volume: number): void {
    this.save(guildId, this.getLanguage(guildId), volume);
  }

  private load(guildId: string) {
    return this.db.prepare(`SELECT language, default_volume FROM guild_settings WHERE guild_id = ?`).get(guildId);
  }

  private save(guildId: string, language: LanguageCode, volume: number): void {
    this.db
      .prepare(
        `INSERT INTO guild_settings (guild_id, prefix, default_volume, language) VALUES (?, '!', ?, ?)
        ON CONFLICT(guild_id) DO UPDATE SET default_volume = excluded.default_volume, language = excluded.language`
      )
      .run(guildId, volume, language);
  }
}
