import { SlashCommandBuilder, type RESTPostAPIChatInputApplicationCommandsJSONBody } from "discord.js";

interface CommandText {
  ja: string;
  en: string;
}

const descriptions = {
  help: { ja: "使い方と主なコマンドを表示します。", en: "Show how to use the bot." },
  stats: { ja: "bot の利用状況を表示します。", en: "Show usage statistics." },
  join: { ja: "ボイスチャンネルに参加します。", en: "Join your voice channel." },
  play: { ja: "曲を再生またはキュー追加します。", en: "Play a track or add it to the queue." },
  playnext: { ja: "今の曲の次に流します。", en: "Play a track right after the current one." },
  playlist: {
    ja: "YouTubeプレイリストを再生またはキュー追加します。",
    en: "Play a YouTube playlist or add it to the queue."
  },
  pause: { ja: "再生/一時停止を切り替えます。", en: "Pause or resume playback." },
  previous: { ja: "前の曲に戻ります。", en: "Go back to the previous track." },
  seek: { ja: "再生する位置を変えます。", en: "Move to a position in the track." },
  volume: { ja: "音量を変えます。", en: "Change the volume." },
  repeat: {
    ja: "リピートを切り替えます（オフ、この曲、キュー全体）。",
    en: "Change the repeat mode: off, this track, whole queue."
  },
  shuffle: { ja: "未再生キューをシャッフルします。", en: "Shuffle the upcoming tracks." },
  lang: { ja: "表示言語を切り替えます。", en: "Change the display language." },
  skip: { ja: "現在の曲をスキップします。", en: "Skip the current track." },
  stop: { ja: "再生を停止し、キューを消去します。", en: "Stop playback and clear the queue." },
  queue: { ja: "現在のキューを表示します。", en: "Show the queue." },
  like: { ja: "今の曲をお気に入りに入れます。もう一度使うと外します。", en: "Save or unsave the current track." },
  favorites: { ja: "お気に入りの曲を表示します。", en: "Show your saved tracks." },
  history: { ja: "最近流れた曲を表示します。", en: "Show the tracks that played lately." },
  autoplay: {
    ja: "自動再生を切り替えます。オンにすると、キューが空になっても似た曲が続きます。",
    en: "Turn autoplay on or off. Similar tracks follow when the queue runs out."
  },
  settings: { ja: "音量やリピートなどの設定を開きます。", en: "Open the settings, such as volume and repeat." },
  leave: { ja: "VCから退出します。", en: "Leave the voice channel." }
} satisfies Record<string, CommandText>;

export type CommandName = keyof typeof descriptions;

/** Only the panel has these. */
export type PanelOnlyAction = "rewind" | "forward" | "undo";

export function isCommandName(value: string): value is CommandName {
  return Object.hasOwn(descriptions, value);
}

interface CommandOption {
  name: string;
  /** Shown instead of the name in Japanese. */
  nameJa: string;
  text: CommandText;
  choices?: { name: string; value: string }[];
  /** Offers tracks while the user is typing. */
  autocomplete?: boolean;
}

const options: Partial<Record<CommandName, CommandOption>> = {
  play: { name: "query", nameJa: "曲名", text: { ja: "曲名または URL", en: "Title or URL" }, autocomplete: true },
  playnext: { name: "query", nameJa: "曲名", text: { ja: "曲名または URL", en: "Title or URL" }, autocomplete: true },
  seek: { name: "position", nameJa: "位置", text: { ja: "位置（例 1:30）", en: "Position, for example 1:30" } },
  volume: { name: "percent", nameJa: "音量", text: { ja: "0 から 100", en: "0 to 100" } },
  playlist: { name: "query", nameJa: "url", text: { ja: "YouTubeプレイリストURL", en: "YouTube playlist URL" } },
  lang: {
    name: "language",
    nameJa: "言語",
    text: { ja: "表示言語", en: "Display language" },
    choices: [
      { name: "日本語", value: "ja" },
      { name: "English", value: "en" }
    ]
  }
};

/** Each command takes at most one value. */
export function getOptionName(name: CommandName): string | null {
  return options[name]?.name ?? null;
}

export const slashCommandDefinitions: RESTPostAPIChatInputApplicationCommandsJSONBody[] = (
  Object.keys(descriptions) as CommandName[]
).map((name) => {
  const { ja, en } = descriptions[name];
  const command = new SlashCommandBuilder()
    .setName(name)
    .setDescription(ja)
    .setDescriptionLocalizations({ "en-US": en, "en-GB": en });

  const option = options[name];
  if (option) {
    command.addStringOption((builder) =>
      builder
        .setName(option.name)
        .setNameLocalizations({ ja: option.nameJa })
        .setDescription(option.text.ja)
        .setDescriptionLocalizations({ "en-US": option.text.en, "en-GB": option.text.en })
        .setRequired(true)
        .addChoices(...(option.choices ?? []))
        .setAutocomplete(option.autocomplete ?? false)
    );
  }
  return command.toJSON();
});
