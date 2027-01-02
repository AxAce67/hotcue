import { MusicBotError } from "../errors.js";
import type { LanguageCode } from "../types/music.js";
import { getMessages } from "./messages.js";

const errorMessages = {
  GUILD_ONLY: {
    ja: "このコマンドはサーバー内でのみ使えます\nサーバーのテキストチャンネルで使えます",
    en: "This command can only be used in a server\nRun it in a server text channel"
  },
  TEXT_CHANNEL_REQUIRED: {
    ja: "この場所では使えません\n通常のテキストチャンネルで使えます",
    en: "Run this in a text channel\nIt is not available in DMs"
  },
  RESUME_VOICE_REQUIRED: {
    ja: "まず、ボイスチャンネルに入ってください\nそのあと「再開」を押すと、続きから流れます",
    en: "Join a voice channel first\nThen press Resume to continue"
  },
  VOICE_REQUIRED: {
    ja: "まず、ボイスチャンネルに入ってください\n入ってから、もう一度試してください",
    en: "Join a voice channel first\nThen try again"
  },
  VOICE_MISMATCH: {
    ja: "bot は別のボイスチャンネルにいます\n同じチャンネルに入ると操作できます",
    en: "Join the same voice channel as the bot before using this\nThen try again"
  },
  TRACK_NOT_FOUND: {
    ja: "該当する曲が見つかりませんでした\n曲名を変えるかURLを見直すと再生できる場合があります",
    en: "No matching track was found\nTry a different query or a valid URL"
  },
  UNSUPPORTED_URL: {
    ja: "YouTube 以外のURLには対応していません\nYouTube のURLか曲名で再生できます",
    en: "Only YouTube URLs are supported\nEnter a YouTube URL or search by title"
  },
  TRACK_RESOLVE_FAILED: {
    ja: "この曲を読み込めませんでした\n少し待ってもう一度試すか、別の動画を選んでください",
    en: "This track could not be loaded\nTry again in a moment or choose another video"
  },
  PLAYLIST_NOT_FOUND: {
    ja: "プレイリストを取得できませんでした\n公開されたYouTubeプレイリストURLで試すと解決する場合があります",
    en: "Could not load the playlist\nTry a public YouTube playlist URL"
  },
  LAVALINK_UNAVAILABLE: {
    ja: "音声サーバーにまだ接続できていません\n少し待つと使えるようになる場合があります",
    en: "The audio server is unavailable\nPlease try again in a moment"
  },
  RESOLVER_UNAVAILABLE: {
    ja: "曲情報の取得サービスに接続できませんでした\n少し待ってからもう一度試すと解決する場合があります",
    en: "The resolver service is unavailable\nPlease try again in a moment"
  },
  RESOLVER_BAD_RESPONSE: {
    ja: "曲情報の取得サービスから正しい応答を受け取れませんでした\n少し待ってからもう一度試すと解決する場合があります",
    en: "The resolver service returned an invalid response\nPlease try again in a moment"
  },
  RESOLVER_UPSTREAM_FAILED: {
    ja: "この動画は取得できませんでした\n別のURLか曲名検索で試すと再生できる場合があります",
    en: "This video could not be resolved\nTry a different URL or search by title"
  },
  VOICE_CONNECT_FAILED: {
    ja: "VCへの接続に失敗しました\n権限や接続先チャンネルを見直すと解決する場合があります",
    en: "Failed to connect to the voice channel\nCheck permissions and the target channel"
  },
  NO_PREVIOUS_TRACK: {
    ja: "前の曲がありません",
    en: "There is no previous track"
  },
  SEEK_INVALID: {
    ja: "時間の書き方が正しくありません\n`1:30` や `90` のように入力してください",
    en: "That is not a valid time\nEnter it like `1:30` or `90`"
  },
  SEEK_TOO_FAR: {
    ja: "曲の長さを超えています",
    en: "That is past the end of the track"
  },
  SEEK_LIVE: {
    ja: "ライブ配信では再生位置を変えられません",
    en: "The position of a live stream cannot be changed"
  },
  VOLUME_INVALID: {
    ja: "音量は 0 から 100 の数字で入力してください",
    en: "Enter a volume from 0 to 100"
  },
  QUEUE_EMPTY: {
    ja: "再生中の曲がありません\n`/play 曲名` で再生できます",
    en: "Nothing is playing right now\nStart a track with `/play title`"
  },
  QUEUE_FULL: {
    ja: "キューがいっぱいです（500曲まで）\n曲が進むか、キューから曲を削除すると追加できます",
    en: "The queue is full (up to 500 tracks)\nYou can add more once tracks have played or been removed"
  },
  NOTHING_TO_UNDO: {
    ja: "元に戻せるキューがありません\n戻せるのは、止めてから10分以内です",
    en: "There is no queue to bring back\nThis works for 10 minutes after stopping"
  },
  VOTE_REQUIRED: {
    ja: "このサーバーでは、曲を終わらせるのに投票が必要です\n⏭️ を押すと、スキップに賛成できます",
    en: "This server votes before a track ends\nPress ⏭️ to vote for skipping it"
  },
  MANAGE_GUILD_REQUIRED: {
    ja: "この設定を変えられるのは、「サーバー管理」の権限がある人だけです",
    en: "Only people with the Manage Server permission can change this"
  },
  PLAYER_NOT_FOUND: {
    ja: "再生プレイヤーが見つかりません\nもう一度再生を始めると解決する場合があります",
    en: "The playback session could not be found\nStart playback again"
  },
  QUEUE_INDEX_INVALID: {
    ja: "削除する曲が見つかりません\nキューを開き直すと選び直せます",
    en: "That track could not be found\nReopen the queue and select it again"
  },
  FAVORITES_FULL: {
    ja: "お気に入りは500曲までです\n`/favorites` で使わない曲を外すと、また追加できます",
    en: "You can save up to 500 tracks\nRemove some in `/favorites` to add more"
  },
  SEARCH_PICK_INVALID: {
    ja: "選択した候補が見つかりません\n検索し直すともう一度選べます",
    en: "That result could not be found\nSearch again and choose it again"
  },
  PLAYLIST_URL_REQUIRED: {
    ja: "プレイリストURLがまだ入力されていません\n!playlist YouTubeプレイリストURL で読み込めます",
    en: "Enter !playlist <YouTube playlist URL>"
  },
  QUERY_REQUIRED: {
    ja: "曲名またはURLがまだ入力されていません\n!play 曲名 または !play URL で再生できます",
    en: "Enter !play <song> or !play <url>"
  },
  INVALID_LANGUAGE: {
    ja: "言語指定が正しくありません\n!lang ja または !lang en で切り替えできます",
    en: "Enter !lang ja or !lang en"
  }
} satisfies Record<string, Record<LanguageCode, string>>;

export type ErrorCode = keyof typeof errorMessages;

export function translateError(language: LanguageCode, error: unknown): string {
  return error instanceof MusicBotError ? errorMessages[error.code][language] : getMessages(language).errorFallback;
}
