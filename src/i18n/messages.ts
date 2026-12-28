import type { LanguageCode } from "../types/music.js";

export function isLanguageCode(value: string): value is LanguageCode {
  return value === "ja" || value === "en";
}

const ja = {
  languageName: "日本語",
  otherLanguage: "Switch to English",
  on: "オン",
  off: "オフ",
  languageSet: (name: string) => `表示言語を${name}に変更しました`,
  errorFallback: "うまくいきませんでした。少し待ってから、もう一度試してください",

  vcJoined: "ボイスチャンネルに参加しました",
  leftVoice: "ボイスチャンネルから退出しました",
  autoLeftIdle: "だれもいなくなったので、ボイスチャンネルから退出しました",
  autoLeftFinished: "しばらく曲がなかったので、ボイスチャンネルから退出しました",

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
  panelIdleHint: "ボイスチャンネルに入って「曲を追加」を押すと、曲が流れます",
  panelKeptTitle: "停止中",
  panelKeptHint: "ボイスチャンネルに入って「再開」を押すと、続きから再生します",
  panelPlaying: "再生中",
  panelPaused: "一時停止中",
  panelUpNext: "次の曲",
  panelMore: (count: number) => `ほか${count}曲`,
  panelRequestedBy: (user: string) => `${user} さんのリクエスト`,
  panelAutoplayed: "自動再生で選んだ曲",
  panelAutoplay: "自動再生オン",
  panelVolume: (volume: number) => `音量 ${volume}%`,
  panelRepeat: { off: "", track: "この曲をリピート", queue: "キューをリピート" },
  buttonAdd: "曲を追加",
  buttonQueue: (count: number) => (count > 0 ? `キュー ${count}` : "キュー"),
  buttonHistory: "履歴",
  buttonSettings: "設定",
  buttonHelp: "使い方",
  buttonFavorites: "お気に入り",
  buttonResume: "再開",
  buttonLeave: "退出",
  live: "ライブ",

  addTitle: "曲を追加",
  addLabel: "曲名または YouTube の URL",
  addDescription: "曲名を入れると、候補から選べます",
  addPlaceholder: "例: 曲名 アーティスト名",

  settingsTitle: "設定",
  settingsHint: "このサーバー全体の設定です",
  settingsVolume: "音量",
  settingsQuieter: "小さく",
  settingsLouder: "大きく",
  settingsRepeat: "リピート",
  settingsRepeatModes: { off: "しない", track: "この曲をくり返す", queue: "キュー全体をくり返す" },
  settingsAutoplay: "自動再生",
  settingsAutoplayHint: "キューが空になったら、似た曲を続けて流します",
  settingsLanguage: "表示言語",
  dataTitle: "あなたのデータ",
  dataHint: "HotCue が保存している、あなたの情報を消せます",
  dataErase: "消す…",
  dataConfirm: (count: number) =>
    `お気に入り ${count}曲と、キューの曲に付いたあなたの ID を、すべてのサーバーの分まとめて消します。元には戻せません。キューの曲は残ります`,
  dataEraseNow: "すべて消す",
  dataKeep: "やめる",
  dataErased: "あなたのデータを消しました",
  autoplaySet: { on: "自動再生をオンにしました。キューが空になったら、似た曲が続きます", off: "自動再生をオフにしました" },

  welcomeTitle: "HotCue を追加しました",
  welcomeIntro: "ボイスチャンネルに入って「曲を追加」を押すと、音楽が流れます",

  queueTitle: "キュー",
  queueShuffle: "シャッフル",
  queueEmpty: "次に流す曲はありません",
  queueAutoplay: "このあとは、似た曲が自動で続きます",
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

  favorites: {
    title: "お気に入り",
    empty: "まだ曲がありません。曲が流れているときに、パネルの ❤️ を押すと保存できます",
    placeholder: "曲を選んで、流すか外す",
    expired: "このお気に入り表示は期限が切れました。`/favorites` で開き直してください",
    ownerOnly: "このお気に入り表示は、開いた人だけが操作できます"
  },
  history: {
    title: "履歴",
    empty: "まだ曲がありません。流れた曲がここに並びます",
    placeholder: "曲を選んで、もう一度流すか保存する",
    expired: "この履歴は期限が切れました。`/history` で開き直してください",
    ownerOnly: "この履歴は、開いた人だけが操作できます"
  },
  historyLike: "お気に入りに入れる",
  historyUnlike: "お気に入りから外す",
  favoritesPlay: "流す",
  favoritesRemove: "外す",
  favoritesPlayAll: "すべて流す",
  favoritesPlayShuffled: "シャッフルして流す",
  favoritesQueued: (count: number) => `お気に入りの${count}曲をキューに追加しました`,
  favoriteAdded: "お気に入りに入れました",
  favoriteRemoved: "お気に入りから外しました",

  searchTitle: (query: string) => `「${query}」の検索結果`,
  searchLoading: "読み込んでいます…",
  searchExpired: "この検索結果は期限が切れました。もう一度検索してください",
  searchOwnerOnly: "この検索結果は、検索した人だけが操作できます",

  statsTitle: "利用状況",
  statsServers: "サーバー",
  statsUsers: "メンバー",
  statsTotalPlays: "再生回数",
  statsUniqueTracks: "流した曲の種類",

  helpTitle: "HotCue の使い方",
  helpIntro: "ボイスチャンネルに入って、下の「曲を追加」を押します。曲名を入れて、出てきた候補から選ぶと流れます。\n流れている間は、操作パネルのボタンで操作できます。",
  helpSections: [
    ["曲を流す", "`/play` 曲名か URL で流す\n`/playnext` 今の曲の次に流す\n`/playlist` プレイリストをまとめて追加\n`/favorites` `/history` お気に入りと、最近流れた曲"],
    ["操作する", "`/pause` `/skip` `/previous` `/stop` パネルのボタンと同じ\n`/seek` 好きな位置へ移動\n`/queue` `/shuffle` 順番の変更、削除、シャッフル\n`/like` 今の曲を保存、もう一度で外す"],
    ["設定する", "`/settings` 音量、リピート、自動再生、表示言語\n`/leave` ボイスチャンネルから退出"]
  ],
  helpPrefix: (prefix: string) => `\`${prefix}play\` のように、\`/\` の代わりに \`${prefix}\` でも使えます`
};

export type Messages = typeof ja;

const en: Messages = {
  languageName: "English",
  otherLanguage: "日本語にする",
  on: "On",
  off: "Off",
  languageSet: (name) => `The display language is now ${name}`,
  errorFallback: "Something went wrong. Please try again in a moment",

  vcJoined: "Joined the voice channel",
  leftVoice: "Left the voice channel",
  autoLeftIdle: "Left the voice channel because nobody was there",
  autoLeftFinished: "Left the voice channel because nothing was playing for a while",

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
  panelIdleHint: "Join a voice channel and press Add a track to start",
  panelKeptTitle: "Stopped",
  panelKeptHint: "Join a voice channel and press Resume to continue",
  panelPlaying: "Now playing",
  panelPaused: "Paused",
  panelUpNext: "Up next",
  panelMore: (count) => `and ${count} more`,
  panelRequestedBy: (user) => `Requested by ${user}`,
  panelAutoplayed: "Picked by autoplay",
  panelAutoplay: "Autoplay on",
  panelVolume: (volume) => `Volume ${volume}%`,
  panelRepeat: { off: "", track: "Repeating this track", queue: "Repeating the queue" },
  buttonAdd: "Add a track",
  buttonQueue: (count) => (count > 0 ? `Queue ${count}` : "Queue"),
  buttonHistory: "History",
  buttonSettings: "Settings",
  buttonHelp: "Help",
  buttonFavorites: "Favorites",
  buttonResume: "Resume",
  buttonLeave: "Leave",
  live: "Live",

  addTitle: "Add a track",
  addLabel: "Title or YouTube URL",
  addDescription: "With a title, you can choose from the results",
  addPlaceholder: "For example: title and artist",

  settingsTitle: "Settings",
  settingsHint: "These apply to the whole server",
  settingsVolume: "Volume",
  settingsQuieter: "Quieter",
  settingsLouder: "Louder",
  settingsRepeat: "Repeat",
  settingsRepeatModes: { off: "Off", track: "This track", queue: "The whole queue" },
  settingsAutoplay: "Autoplay",
  settingsAutoplayHint: "Similar tracks follow when the queue runs out",
  settingsLanguage: "Display language",
  dataTitle: "Your data",
  dataHint: "Delete what HotCue has stored about you",
  dataErase: "Delete…",
  dataConfirm: (count) =>
    `This deletes your favorites (${count}) and your ID on tracks in the queue, for every server. It cannot be undone. The tracks stay in the queue`,
  dataEraseNow: "Delete everything",
  dataKeep: "Cancel",
  dataErased: "Your data has been deleted",
  autoplaySet: { on: "Autoplay is on. Similar tracks follow when the queue runs out", off: "Autoplay is off" },

  welcomeTitle: "HotCue is ready",
  welcomeIntro: "Join a voice channel and press Add a track to play music",

  queueTitle: "Queue",
  queueShuffle: "Shuffle",
  queueEmpty: "No upcoming tracks",
  queueAutoplay: "Similar tracks will follow",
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

  favorites: {
    title: "Favorites",
    empty: "Nothing saved yet. Press ❤️ on the panel while a track is playing to save it",
    placeholder: "Choose a track to play or remove",
    expired: "This view has expired. Open it again with `/favorites`",
    ownerOnly: "Only the person who opened these favorites can use them"
  },
  history: {
    title: "History",
    empty: "Nothing yet. Tracks that play here will show up",
    placeholder: "Choose a track to play again or save",
    expired: "This view has expired. Open it again with `/history`",
    ownerOnly: "Only the person who opened this history can use it"
  },
  historyLike: "Add to favorites",
  historyUnlike: "Remove from favorites",
  favoritesPlay: "Play",
  favoritesRemove: "Remove",
  favoritesPlayAll: "Play all",
  favoritesPlayShuffled: "Play shuffled",
  favoritesQueued: (count) => `Added ${count === 1 ? "1 track" : `${count} tracks`} from your favorites`,
  favoriteAdded: "Added to your favorites",
  favoriteRemoved: "Removed from your favorites",

  searchTitle: (query) => `Results for "${query}"`,
  searchLoading: "Loading…",
  searchExpired: "These results have expired. Please search again",
  searchOwnerOnly: "Only the person who searched can use these results",

  statsTitle: "Statistics",
  statsServers: "Servers",
  statsUsers: "Members",
  statsTotalPlays: "Plays",
  statsUniqueTracks: "Different tracks",

  helpTitle: "How to use HotCue",
  helpIntro: "Join a voice channel and press Add a track below. Enter a title and choose from the results.\nWhile music plays, use the buttons on the panel.",
  helpSections: [
    ["Play", "`/play` a title or URL\n`/playnext` play it after the current track\n`/playlist` add a whole playlist\n`/favorites` `/history` saved tracks and recent ones"],
    ["Control", "`/pause` `/skip` `/previous` `/stop` same as the buttons\n`/seek` move to a position\n`/queue` `/shuffle` reorder, remove or shuffle\n`/like` save or unsave the current track"],
    ["Set up", "`/settings` volume, repeat, autoplay and language\n`/leave` leave the voice channel"]
  ],
  helpPrefix: (prefix) => `You can also use \`${prefix}\` instead of \`/\`, as in \`${prefix}play\``
};

const messages: Record<LanguageCode, Messages> = { ja, en };

export function getMessages(language: LanguageCode): Messages {
  return messages[language];
}
