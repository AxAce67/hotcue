import type { LanguageCode } from "../types/music.js";

export function isLanguageCode(value: string): value is LanguageCode {
  return value === "ja" || value === "en";
}

const ja = {
  languageName: "日本語",
  languageSet: (name: string) => `表示言語を${name}に変更しました`,
  errorFallback: "うまくいきませんでした。少し待ってから、もう一度試してください",

  vcJoined: "ボイスチャンネルに参加しました",
  leftVoice: "ボイスチャンネルから退出しました",
  autoLeftIdle: "だれもいなくなったので、ボイスチャンネルから退出しました。キューは残っています",
  autoLeftFinished: "しばらく曲がなかったので、ボイスチャンネルから退出しました",
  restartedQueueKept: "bot が再起動しました。「再開」を押すと、続きから再生できます",

  trackUnplayable: (title: string) =>
    `**${title}** を再生できませんでした\nYouTube が再生を許可していない可能性があります。別の動画で試してください`,
  problem: {
    lavalink: "**HotCue の再生サーバー（Lavalink）に数分間つながりません**\n曲を流せない状態です。Lavalink の記録を確認してください",
    resolver: "**HotCue の曲の取得サービス（resolver）が数分間応答しません**\n曲を流せない状態です。resolver の記録を確認してください",
    playback: "**違う曲が3曲続けて再生できませんでした**\nYouTube 側の変更か、アクセスの制限が考えられます。resolver の記録を確認してください"
  },
  problemSolved: {
    lavalink: "再生サーバー（Lavalink）につながりました",
    resolver: "曲の取得サービス（resolver）が動き出しました",
    playback: "曲がまた再生できるようになりました"
  },
  trackSkipped: "スキップしました",
  previousTrack: "前の曲に戻りました",
  paused: "一時停止しました",
  resumed: "再開しました",
  stopped: "再生を止めて、キューを空にしました",
  shuffled: "キューをシャッフルしました",
  shuffleInsufficient: "シャッフルできる曲が足りません",
  seeked: (position: string) => `${position} に移動しました`,
  volumeSet: (volume: number) => `音量を ${volume}% にしました`,
  repeatSet: { off: "リピートをオフにしました", track: "この曲をリピートします", queue: "キュー全体をリピートします" },

  playStarted: "再生を始めました",
  queued: "キューに追加しました",
  queuedNext: "次に流します",
  playlistAdded: (count: number) => `プレイリストの${count}曲を追加しました`,
  playlistMixNote: "ミックスリストの曲順や内容は、YouTube の画面と違うことがあります",

  panelIdleTitle: "再生していません",
  panelIdleHint: "ボイスチャンネルに入って `/play 曲名` と入力すると、曲が流れます",
  panelKeptTitle: "停止中",
  panelKeptHint: "ボイスチャンネルに入って「再開」を押すと、続きから再生します",
  panelPlaying: "再生中",
  panelPaused: "一時停止中",
  panelUpNext: "次の曲",
  panelMore: (count: number) => `ほか${count}曲`,
  panelRequestedBy: (user: string) => `${user} さんのリクエスト`,
  panelVolume: (volume: number) => `音量 ${volume}%`,
  panelRepeat: { off: "", track: "この曲をリピート", queue: "キューをリピート" },
  buttonQueue: "キュー",
  buttonFavorites: "お気に入り",
  buttonResume: "再開",
  buttonLeave: "退出",
  live: "ライブ",

  queueTitle: "キュー",
  queueEmpty: "次に流す曲はありません",
  queueSummary: (count: number, duration: string) => `${count}曲 ・ 合計 ${duration}`,
  queuePage: (page: number, total: number) => `${page} / ${total} ページ`,
  queuePrev: "前のページ",
  queueNext: "次のページ",
  queuePlayNext: "次に流す",
  queueRemove: "削除",
  queueSelectPlaceholder: "曲を選んで、次に流すか削除する",
  queueExpired: "このキュー表示は期限が切れました。`/queue` で開き直してください",
  queueOwnerOnly: "このキュー表示は、開いた人だけが操作できます",
  queueRemoved: "キューから削除しました",
  close: "閉じる",

  favoritesTitle: "お気に入り",
  favoritesEmpty: "まだ曲がありません。曲が流れているときに、パネルの ❤️ を押すと保存できます",
  favoritesSelectPlaceholder: "曲を選んで、流すか外す",
  favoritesPlay: "流す",
  favoritesRemove: "外す",
  favoritesPlayAll: "すべて流す",
  favoritesPlayShuffled: "シャッフルして流す",
  favoritesQueued: (count: number) => `お気に入りの${count}曲をキューに追加しました`,
  favoritesExpired: "このお気に入り表示は期限が切れました。`/favorites` で開き直してください",
  favoritesOwnerOnly: "このお気に入り表示は、開いた人だけが操作できます",
  favoriteAdded: "お気に入りに入れました",
  favoriteRemoved: "お気に入りから外しました",

  searchTitle: (query: string) => `「${query}」の検索結果`,
  searchPlaceholder: "流す曲を選ぶ",
  searchExpired: "この検索結果は期限が切れました。もう一度検索してください",
  searchOwnerOnly: "この検索結果は、検索した人だけが操作できます",

  statsTitle: "利用状況",
  statsServers: "サーバー",
  statsUsers: "メンバー",
  statsTotalPlays: "再生回数",
  statsUniqueTracks: "流した曲の種類",

  helpTitle: "HotCue の使い方",
  helpIntro: "ボイスチャンネルに入って `/play 曲名` と入力し、出てきた候補から曲を選びます。候補は入力中にも出ます。",
  helpSections: [
    ["曲を流す", "`/play` 曲名か URL で再生\n`/playnext` 今の曲の次に流す\n`/playlist` プレイリストをまとめて追加"],
    ["操作する", "`/pause` 一時停止と再開\n`/skip` `/previous` 次の曲、前の曲\n`/seek` 好きな位置へ移動\n`/volume` 音量\n`/repeat` リピートの切り替え\n`/stop` 止めてキューを空にする"],
    ["キュー", "`/queue` 一覧、順番の変更、削除\n`/shuffle` シャッフル"],
    ["お気に入り", "`/like` 今の曲を保存、もう一度で外す\n`/favorites` 一覧からまとめて再生"],
    ["そのほか", "`/join` `/leave` 参加と退出\n`/lang` 表示言語\n`/stats` 利用状況"]
  ],
  helpPrefix: (prefix: string) => `\`${prefix}play\` のように、\`/\` の代わりに \`${prefix}\` でも使えます`
};

export type Messages = typeof ja;

const en: Messages = {
  languageName: "English",
  languageSet: (name) => `The display language is now ${name}`,
  errorFallback: "Something went wrong. Please try again in a moment",

  vcJoined: "Joined the voice channel",
  leftVoice: "Left the voice channel",
  autoLeftIdle: "Left the voice channel because nobody was there. The queue is still saved",
  autoLeftFinished: "Left the voice channel because nothing was playing for a while",
  restartedQueueKept: "The bot restarted. Press Resume to continue where you left off",

  trackUnplayable: (title) =>
    `Could not play **${title}**\nYouTube may not allow it to be played here. Please try another video`,
  problem: {
    lavalink: "**HotCue has not reached Lavalink for a few minutes**\nNo music can play. Please look at the Lavalink log",
    resolver: "**The resolver of HotCue has not answered for a few minutes**\nNo music can play. Please look at the resolver log",
    playback: "**Three different tracks in a row could not be played**\nYouTube may have changed something or limited access. Please look at the resolver log"
  },
  problemSolved: {
    lavalink: "HotCue is connected to Lavalink again",
    resolver: "The resolver is working again",
    playback: "Tracks play again"
  },
  trackSkipped: "Skipped",
  previousTrack: "Went back one track",
  paused: "Paused",
  resumed: "Resumed",
  stopped: "Stopped playback and cleared the queue",
  shuffled: "Shuffled the queue",
  shuffleInsufficient: "There are not enough tracks to shuffle",
  seeked: (position) => `Moved to ${position}`,
  volumeSet: (volume) => `Volume set to ${volume}%`,
  repeatSet: { off: "Repeat is off", track: "Repeating this track", queue: "Repeating the whole queue" },

  playStarted: "Now playing",
  queued: "Added to the queue",
  queuedNext: "Playing next",
  playlistAdded: (count) => `Added ${count === 1 ? "1 track" : `${count} tracks`} from the playlist`,
  playlistMixNote: "The order and contents of a mix can differ from what YouTube shows you",

  panelIdleTitle: "Nothing is playing",
  panelIdleHint: "Join a voice channel and enter `/play title` to start",
  panelKeptTitle: "Stopped",
  panelKeptHint: "Join a voice channel and press Resume to continue",
  panelPlaying: "Now playing",
  panelPaused: "Paused",
  panelUpNext: "Up next",
  panelMore: (count) => `and ${count} more`,
  panelRequestedBy: (user) => `Requested by ${user}`,
  panelVolume: (volume) => `Volume ${volume}%`,
  panelRepeat: { off: "", track: "Repeating this track", queue: "Repeating the queue" },
  buttonQueue: "Queue",
  buttonFavorites: "Favorites",
  buttonResume: "Resume",
  buttonLeave: "Leave",
  live: "Live",

  queueTitle: "Queue",
  queueEmpty: "No upcoming tracks",
  queueSummary: (count, duration) => `${count === 1 ? "1 track" : `${count} tracks`} ・ ${duration} in total`,
  queuePage: (page, total) => `Page ${page} of ${total}`,
  queuePrev: "Previous page",
  queueNext: "Next page",
  queuePlayNext: "Play next",
  queueRemove: "Remove",
  queueSelectPlaceholder: "Choose a track to play next or remove",
  queueExpired: "This queue view has expired. Open it again with `/queue`",
  queueOwnerOnly: "Only the person who opened this queue view can use it",
  queueRemoved: "Removed from the queue",
  close: "Close",

  favoritesTitle: "Favorites",
  favoritesEmpty: "Nothing saved yet. Press ❤️ on the panel while a track is playing to save it",
  favoritesSelectPlaceholder: "Choose a track to play or remove",
  favoritesPlay: "Play",
  favoritesRemove: "Remove",
  favoritesPlayAll: "Play all",
  favoritesPlayShuffled: "Play shuffled",
  favoritesQueued: (count) => `Added ${count === 1 ? "1 track" : `${count} tracks`} from your favorites`,
  favoritesExpired: "This view has expired. Open it again with `/favorites`",
  favoritesOwnerOnly: "Only the person who opened these favorites can use them",
  favoriteAdded: "Added to your favorites",
  favoriteRemoved: "Removed from your favorites",

  searchTitle: (query) => `Results for "${query}"`,
  searchPlaceholder: "Choose a track to play",
  searchExpired: "These results have expired. Please search again",
  searchOwnerOnly: "Only the person who searched can use these results",

  statsTitle: "Statistics",
  statsServers: "Servers",
  statsUsers: "Members",
  statsTotalPlays: "Plays",
  statsUniqueTracks: "Different tracks",

  helpTitle: "How to use HotCue",
  helpIntro: "Join a voice channel, enter `/play title` and choose a track. Suggestions appear while you type.",
  helpSections: [
    ["Play", "`/play` a title or URL\n`/playnext` play it after the current track\n`/playlist` add a whole playlist"],
    ["Control", "`/pause` pause or resume\n`/skip` `/previous` next or previous track\n`/seek` move to a position\n`/volume` change the volume\n`/repeat` change the repeat mode\n`/stop` stop and clear the queue"],
    ["Queue", "`/queue` view, reorder or remove\n`/shuffle` shuffle"],
    ["Favorites", "`/like` save or unsave the current track\n`/favorites` view and play them"],
    ["More", "`/join` `/leave` join or leave\n`/lang` display language\n`/stats` statistics"]
  ],
  helpPrefix: (prefix) => `You can also use \`${prefix}\` instead of \`/\`, as in \`${prefix}play\``
};

const messages: Record<LanguageCode, Messages> = { ja, en };

export function getMessages(language: LanguageCode): Messages {
  return messages[language];
}
