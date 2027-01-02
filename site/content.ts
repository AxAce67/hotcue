export type Lang = "ja" | "en";
export type Block = string | string[] | { table: string[][] };

export const SITE = "https://hotcue.aki.sh";
export const REPO = "https://github.com/AxAce67/hotcue";
/** View channels, send messages, embed links, read history, connect and speak. */
const PERMISSIONS = "3230720";
export const INVITE = `https://discord.com/oauth2/authorize?client_id=1479714689926692864&scope=bot+applications.commands&permissions=${PERMISSIONS}`;

/** While this is false, the website shows "coming soon" in place of the invite links. */
export const IS_OPEN = false;

const link = (href: string, text: string) => `<a href="${href}">${text}</a>`;
const issues = `${REPO}/issues`;

const ja = {
  title: "HotCue｜Discord で音楽を流す bot",
  description: "曲名を入れて選ぶと、Discord のボイスチャンネルで音楽が流れます。操作はボタンでできます。無料の Discord bot です。",
  h1: "ボイスチャンネルに、<br>好きな曲を。",
  lead: "YouTube のリンクを貼るか、曲名を入れるだけ。あとの操作は、Discord に出るボタンでできます。",
  panelAlt: "Discord に出る HotCue のパネル。流れている曲、次の曲、操作のボタンが並んでいます",
  add: "Discord に追加",
  free: "無料で使えます",
  soon: "準備中",
  soonNote: "公開まで、もう少しお待ちください",
  nav: { ways: "流し方", features: "できること", commands: "コマンド", faq: "質問" },
  ways: {
    title: "リンクでも、曲名でも。",
    link: ["YouTube のリンクを貼る", "<code>/play</code> のあとに、動画のリンクを貼って送るだけです。"],
    linkAlt: "Discord の入力欄に、/play と YouTube のリンクを入れたところ",
    find: ["曲名で探す", "<code>/play</code> のあとに曲名を入れて、並んだ候補から選びます。"],
    findAlt: "Discord の入力欄に /play と曲名を入れて、曲の候補が並んだところ",
    playlist: ["プレイリストごと入れる", "<code>/playlist</code> なら、リンクひとつで100曲までまとめてキューに入ります。"],
    playlistAlt: "Discord の入力欄に、/playlist とプレイリストのリンクを入れたところ"
  },
  queue: {
    title: "順番は、<br>あとから変えられる。",
    text: "パネルの「キュー」を押すと、次に流れる曲が並びます。先に流したい曲を選んだり、いらない曲を消したり、全部を混ぜたりできます。",
    more: "どれもボタンでできるので、コマンドを覚えなくても大丈夫です。",
    alt: "HotCue のキューの画面。次に流れる曲と、シャッフル、履歴のボタンが並んでいます"
  },
  features: {
    title: "ほかにできること",
    items: [
      ["お気に入り", "パネルの ❤️ で保存。1人500曲まで、どのサーバーでも使えます。"],
      ["自動再生", "キューが空になっても、似た曲が続きます。"],
      ["履歴", "最近流れた曲を、もう一度。だれが流したかは残しません。"],
      ["続きから再開", "間違えて止めても、10分以内なら元に戻せます。再起動してもキューは残ります。"],
      ["音の効果", "低音を強く、ナイトコア、ゆっくり。設定から選べます。"],
      ["スリープタイマー", "決めた時間か、今の曲が終わったところで止まります。"],
      ["聞きたい位置へ", "<code>/seek 1:30</code> のように打つと、曲の途中へ飛べます。"],
      ["日本語と英語", "サーバーごとに、表示を切り替えられます。"]
    ]
  },
  commands: {
    title: "コマンド",
    lead: "よく使う操作は、コマンドでもできます。",
    groups: [
      ["流す", [["/play", "曲名か URL で流す"], ["/playnext", "今の曲の次に流す"], ["/playlist", "プレイリストをまとめて追加"], ["/favorites", "お気に入りから流す"], ["/history", "最近流れた曲"]]],
      ["操作する", [["/pause", "一時停止と再開"], ["/skip", "次の曲へ"], ["/previous", "前の曲へ"], ["/seek", "好きな位置へ移動"], ["/stop", "止めてキューを空にする"], ["/leave", "ボイスチャンネルから退出"]]],
      ["キューと設定", [["/queue", "キューを見る、変える"], ["/shuffle", "順番を混ぜる"], ["/like", "今の曲を保存する"], ["/settings", "音量や音の効果など"], ["/help", "使い方を見る"]]]
    ] as [string, [string, string][]][]
  },
  faq: {
    title: "よくある質問",
    items: [
      ["料金はかかりますか？", "かかりません。すべての機能を無料で使えます。"],
      ["再生できない曲があるのはなぜですか？", "YouTube がその動画の再生を許可していないことがあります。同じ曲の別の動画を試してください。"],
      ["だれでも操作できますか？", "HotCue と同じボイスチャンネルにいる人なら、だれでも操作できます。スキップを投票制にすることもできます。"],
      ["ずっと入ったままになりますか？", "だれもいなくなって約3分、曲が終わって約10分、または一時停止のまま約30分たつと、自動で退出します。"],
      ["会話は録音されますか？", "録音も保存もしません。HotCue は音楽を流すだけです。"],
      ["どんな情報を保存しますか？", `サーバーの設定、キュー、最近流れた曲、お気に入りです。くわしくは${link("/privacy/", "プライバシーポリシー")}を見てください。`]
    ]
  },
  end: { title: "あなたのサーバーでも。", text: "追加したら、ボイスチャンネルに入って、リンクを貼るだけです。" },
  footer: {
    about: "Discord のボイスチャンネルで音楽を流す bot です。個人が作っています。",
    page: "ページ", bot: "HotCue", rules: "決まりごと", source: "ソースコード", report: "不具合を報告", terms: "利用規約", privacy: "プライバシーポリシー",
    other: "English", home: "ホーム", top: "トップに戻る",
    credit: "HotCue は、Discord や YouTube とは関係のない非公式の bot です。",
    works: `画像の作品：${link("https://studio.blender.org/films/", "Spring / CHARGE © Blender Foundation")}（CC BY 4.0）、${link("https://incompetech.com/", "Carefree © Kevin MacLeod")}（CC BY 4.0）`
  },
  missing: { title: "ページが<br>見つかりません", lead: "この位置には何もありません。アドレスが変わったか、入力が違うようです。" }
};

const en: typeof ja = {
  title: "HotCue – Music for your Discord voice channels",
  description: "Enter a title, pick a track, and it plays in your Discord voice channel. Control it with buttons. A free Discord bot.",
  h1: "Play music in your voice channel",
  lead: "Paste a YouTube link or type a title. After that, everything is a button in Discord.",
  panelAlt: "HotCue's panel in Discord, with the current track, the next tracks and buttons",
  add: "Add to Discord",
  free: "Free to use",
  soon: "Coming soon",
  soonNote: "HotCue is not open to everyone yet",
  nav: { ways: "Play", features: "Features", commands: "Commands", faq: "Questions" },
  ways: {
    title: "A link or a title. Both work.",
    link: ["Paste a YouTube link", "Type <code>/play</code>, paste the link of a video and send it."],
    linkAlt: "The message box in Discord with /play and a YouTube link",
    find: ["Search by title", "Type <code>/play</code> and a title, then pick one of the suggestions."],
    findAlt: "The message box in Discord with /play and a title, and a list of suggestions above it",
    playlist: ["Add a whole playlist", "With <code>/playlist</code>, one link adds up to 100 tracks to the queue."],
    playlistAlt: "The message box in Discord with /playlist and the link of a playlist"
  },
  queue: {
    title: "Change the order anytime",
    text: "Press Queue on the panel to see what comes next. Play a track sooner, remove it, or shuffle everything.",
    more: "It all works with buttons, so there are no commands to remember.",
    alt: "The queue in HotCue, with the next tracks and buttons for shuffle and history"
  },
  features: {
    title: "More it can do",
    items: [
      ["Favorites", "Save tracks with ❤️. Up to 500 per person, on every server."],
      ["Autoplay", "Similar tracks follow when the queue runs out."],
      ["History", "Play recent tracks again. Who asked for them is not kept."],
      ["Picks up again", "Stopped by mistake? Undo it within 10 minutes. The queue also survives a restart."],
      ["Sound effects", "More bass, nightcore or slow. Choose one in the settings."],
      ["Sleep timer", "The music stops at the time you choose, or after this track."],
      ["Jump to a position", "Type <code>/seek 1:30</code> to move within the track."],
      ["Two languages", "Each server can choose English or Japanese."]
    ]
  },
  commands: {
    title: "Commands",
    lead: "The most common buttons also work as commands.",
    groups: [
      ["Play", [["/play", "Play a title or URL"], ["/playnext", "Play it after this track"], ["/playlist", "Add a whole playlist"], ["/favorites", "Play from your favorites"], ["/history", "Recent tracks"]]],
      ["Control", [["/pause", "Pause and resume"], ["/skip", "Next track"], ["/previous", "Previous track"], ["/seek", "Jump to a position"], ["/stop", "Stop and empty the queue"], ["/leave", "Leave the voice channel"]]],
      ["Queue and settings", [["/queue", "See and change the queue"], ["/shuffle", "Mix the order"], ["/like", "Save the current track"], ["/settings", "Volume, effects and more"], ["/help", "How to use HotCue"]]]
    ]
  },
  faq: {
    title: "Questions",
    items: [
      ["Does it cost anything?", "No. Every feature is free."],
      ["Why do some tracks not play?", "YouTube may not allow that video to be played. Try another video of the same track."],
      ["Who can control it?", "Anyone who is in the same voice channel as HotCue. A server can also choose to vote before a track is skipped."],
      ["Does it stay in the channel forever?", "No. It leaves about 3 minutes after everyone has gone, about 10 minutes after the music ends, or after about 30 minutes on pause."],
      ["Does it record our conversations?", "No. It neither records nor stores them. HotCue only plays music."],
      ["What does it store?", `Server settings, the queue, recent tracks and favorites. The ${link("/en/privacy/", "Privacy Policy")} has the details.`]
    ]
  },
  end: { title: "Bring it to your server", text: "Once it is added, join a voice channel and paste a link." },
  footer: {
    about: "A bot that plays music in Discord voice channels, made by one person.",
    page: "Page", bot: "HotCue", rules: "Policies", source: "Source code", report: "Report a problem", terms: "Terms of Service", privacy: "Privacy Policy",
    other: "日本語", home: "Home", top: "Back to top",
    credit: "HotCue is an unofficial bot and is not connected with Discord or YouTube.",
    works: `Works in the pictures: ${link("https://studio.blender.org/films/", "Spring / CHARGE © Blender Foundation")} (CC BY 4.0), ${link("https://incompetech.com/", "Carefree © Kevin MacLeod")} (CC BY 4.0)`
  },
  missing: { title: "Page not found", lead: "There is nothing at this position. The address may have changed or been mistyped." }
};

export const content: Record<Lang, typeof ja> = { ja, en };

interface Document {
  title: string;
  updated: string;
  intro: string;
  contents: string;
  sections: [string, Block[]][];
}

export const documents: Record<"terms" | "privacy", Record<Lang, Document>> = {
  terms: {
    ja: {
      title: "利用規約",
      updated: "最終更新 2026年12月29日",
      intro: "Discord bot「HotCue」と、このサイトの利用条件です。HotCue は個人が運営する非公式の bot です。",
      contents: "目次",
      sections: [
        ["適用範囲と同意", [
          "この規約は、Aki（個人。以下「運営者」）が運営する HotCue と、このサイトに適用します。HotCue をサーバーに追加するか、ボタンやコマンドを使った時点で、この規約に同意したものとします。同意できない場合は、利用しないでください。",
          "利用できるのは、Discord の利用規約が定める年齢に達している方です。未成年の方は、保護者の同意を得たうえで利用してください。",
          "公開しているソースコードを使って第三者が運営する bot には、この規約を適用しません。"
        ]],
        ["サービスの内容", [
          "HotCue は、利用者が指定した YouTube の動画の音声を、Discord のボイスチャンネルで流す bot です。料金はかかりません。",
          "Discord や YouTube が運営しているものではなく、公認も受けていません。"
        ]],
        ["曲の権利と利用者の責任", [
          "曲や動画の権利は、それぞれの権利者にあります。HotCue は曲を販売したり、ファイルとして渡したりしません。",
          `流す曲は、利用者が選びます。${link("https://www.youtube.com/t/terms", "YouTube の利用規約")}と、お住まいの国の法律を確認し、自分の責任で使ってください。`,
          "店舗、イベント、配信などで曲を流すには、権利者の許可が別に必要になることがあります。"
        ]],
        ["禁止事項", [
          [
            "ほかの人の著作権やそのほかの権利を侵害すること。",
            "HotCue を使って曲を録音し、配布すること。",
            "大量の操作を繰り返すなど、HotCue に過度な負荷をかけること。",
            "脆弱性を悪用したり、許可なくサーバーに侵入しようとしたりすること。",
            "HotCue や運営者になりすますこと。",
            "法律、Discord の利用規約やコミュニティガイドラインに反すること。"
          ],
          "これらに当たる利用を確認したときは、予告なく、そのサーバーや利用者による利用を停止することがあります。"
        ]],
        ["停止、変更、終了", [
          "次の場合、予告なく HotCue の全部または一部を停止、変更することがあります。",
          [
            "保守を行うとき、または機器の故障や通信の障害が起きたとき。",
            "Discord や YouTube が停止したとき、または仕様や利用条件を変更したとき。",
            "権利者から求めがあったとき。",
            "そのほか、提供を続けることが難しくなったとき。"
          ],
          "提供を終了するときは、できるだけ事前に、このサイトでお知らせします。"
        ]],
        ["保証と責任の範囲", [
          "HotCue は、現状のまま提供します。すべての曲が再生できること、止まらずに動き続けること、特定の目的に合うことは保証しません。",
          "HotCue を使ったこと、または使えなかったことで損害が出た場合、運営者に責任がないときは、賠償をしません。運営者の軽い過失によるときは、賠償の範囲を、その過失から通常生じる直接の損害に限ります。運営者の故意や重い過失によるときは、この制限を適用しません。"
        ]],
        ["個人情報の取り扱い", [`${link("/privacy/", "プライバシーポリシー")}に定めます。`]],
        ["規約の変更", ["サービスの内容や法律が変わったときなどに、この規約を変更することがあります。変更したときは、このページに掲載し、上の日付を更新します。利用者に大きく影響する変更は、適用を始める日と内容を、事前にこのサイトでお知らせします。"]],
        ["準拠法とお問い合わせ", [
          "この規約には、日本の法律を適用します。日本語版と英語版の内容が違うときは、日本語版を優先します。",
          `お問い合わせは、${link(issues, "GitHub の Issues")} へお願いします。Issues は誰でも読めるので、個人情報は書かないでください。`
        ]]
      ]
    },
    en: {
      title: "Terms of Service",
      updated: "Last updated 29 December 2026",
      intro: "The terms for using the Discord bot HotCue and this website. HotCue is an unofficial bot run by an individual.",
      contents: "Contents",
      sections: [
        ["Scope and acceptance", [
          "These terms apply to the HotCue bot run by Aki, an individual (“the operator”), and to this website. By adding HotCue to a server or using its buttons or commands, you agree to them. If you do not agree, please do not use HotCue.",
          "You must be old enough to use Discord under its terms. If you are a minor, get your parent's or guardian's consent first.",
          "Bots that other people run from the published source code are not covered by these terms."
        ]],
        ["The service", [
          "HotCue plays the audio of YouTube videos that its users choose in Discord voice channels. It is free of charge.",
          "It is not run or endorsed by Discord or YouTube."
        ]],
        ["Rights to the music and your responsibility", [
          "Rights to tracks and videos belong to their owners. HotCue does not sell tracks or hand them out as files.",
          `You choose what is played. Check the ${link("https://www.youtube.com/t/terms", "YouTube Terms of Service")} and the law where you live, and use HotCue at your own responsibility.`,
          "Playing music in shops, at events or in streams may need separate permission from the owners."
        ]],
        ["Prohibited uses", [
          [
            "Infringe copyright or other rights.",
            "Record tracks through HotCue and distribute them.",
            "Put excessive load on HotCue, for example by repeating large numbers of actions.",
            "Exploit vulnerabilities or try to access the servers without permission.",
            "Impersonate HotCue or the operator.",
            "Break the law, or Discord's Terms of Service or Community Guidelines."
          ],
          "Servers or users that do any of this may lose access to HotCue without notice."
        ]],
        ["Interruptions, changes and closure", [
          "All or part of HotCue may stop or change without notice in cases such as these.",
          [
            "Maintenance, equipment failure or network trouble.",
            "Discord or YouTube goes down, or changes its technology or terms.",
            "A rights owner asks for it.",
            "It becomes difficult to continue for another reason."
          ],
          "If HotCue is going to close, this website will say so as early as possible."
        ]],
        ["Warranty and liability", [
          "HotCue is provided as is. There is no guarantee that every track can be played, that it runs without interruption, or that it fits a particular purpose.",
          "If you suffer damage from using HotCue, or from being unable to use it, the operator does not pay compensation where the operator is not at fault. Where the damage is caused by the operator's slight negligence, compensation is limited to direct damage that would ordinarily result from it. This limit does not apply to intent or gross negligence on the operator's part."
        ]],
        ["Personal information", [`The ${link("/en/privacy/", "Privacy Policy")} explains how information is handled.`]],
        ["Changes to these terms", ["These terms may change, for example when the service or the law changes. Changes are posted on this page with a new date above. Changes that affect users significantly are announced on this website beforehand, with the date they take effect."]],
        ["Governing law and contact", [
          "These terms are governed by the laws of Japan. If the Japanese and English versions differ, the Japanese one applies.",
          `For questions, use ${link(issues, "GitHub Issues")}. Issues are public, so please leave out personal information.`
        ]]
      ]
    }
  },
  privacy: {
    ja: {
      title: "プライバシーポリシー",
      updated: "最終更新 2027年1月3日",
      intro: "HotCue とこのサイトが扱う情報、使う目的、残す期間の説明です。会話の録音はしません。",
      contents: "目次",
      sections: [
        ["保存する情報", [
          "HotCue は、動かすために必要な次の情報を保存します。",
          { table: [
            ["情報", "内容", "残す期間"],
            ["サーバーの設定", "サーバーの ID、言語、音量、自動再生、音の効果、投票でスキップ", "変更するまで。bot を外しても残ります"],
            ["キュー", "曲名、URL、曲を頼んだ人のユーザー ID、チャンネルとパネルの ID、再生の状態", "曲は、流れ終わるか止めるまで。止めた曲は、元に戻せるように約10分だけ残します。チャンネルとパネルの ID は、退出させるまで"],
            ["履歴", "サーバーの ID、曲名、URL、流れた日時。だれが頼んだかは含みません", "30日、最大100曲。bot を外すと消えます"],
            ["お気に入り", "あなたのユーザー ID、曲名、URL、入れた日時", "あなたが外すか、まとめて消すまで。最大500曲"],
            ["利用の合計", "再生した回数と、流れたことのある動画の ID。人やサーバーとは結び付けません", "期限なし"],
            ["動作の記録", "サーバーとボイスチャンネルの ID、曲名、エラーの内容", "一定の量を超えると、古いものから消えます"]
          ] }
        ]],
        ["保存しない情報", [
          [
            "ボイスチャンネルの会話。HotCue は、会話の音声を録音も保存もしません。",
            "メッセージの内容。<code>!play</code> のような文字のコマンドを見分けるために、届いたメッセージを読みますが、保存はしません。",
            "メールアドレスや本名。"
          ]
        ]],
        ["使う目的", [
          "曲を流すこと、キューやお気に入りを表示すること、不具合を直すことに使います。広告には使いません。情報を売ることもありません。"
        ]],
        ["外部のサービスに送る情報", [
          "曲を探して流すために、入力した曲名や URL を YouTube に送ります。このとき、あなたの名前や ID は送りません。YouTube には、HotCue を動かしているサーバーからの通信として届きます。",
          `Discord が扱う情報には、${link("https://discord.com/privacy", "Discord のプライバシーポリシー")}が適用されます。法律にもとづく求めがあった場合を除き、これ以外の第三者には渡しません。`
        ]],
        ["情報を消す方法", [
          [
            "自分のデータをまとめて：<code>/settings</code> の「あなたのデータ」で「消す」を押すと、お気に入りと、キューの曲に付いたユーザー ID が、すべてのサーバーの分まとめて消えます。",
            "お気に入りを1曲ずつ：一覧から曲を選んで「外す」を押すと、すぐに消えます。",
            "キュー：停止ボタンを押すか、<code>/leave</code> で退出させると消えます。元に戻せるように、曲だけは約10分残ります。",
            "履歴：HotCue をサーバーから外すと消えます。",
            "そのほか：下の連絡先から知らせてください。"
          ]
        ]],
        ["このサイト", [
          "このサイトは、Cookie もアクセス解析も使いません。"
        ]],
        ["変更とお問い合わせ", [
          "内容を変えたときは、このページに掲載し、上の日付を更新します。",
          `お問い合わせは、${link(issues, "GitHub の Issues")} へお願いします。Issues は誰でも読めるので、個人情報は書かず、まず用件だけを知らせてください。`
        ]]
      ]
    },
    en: {
      title: "Privacy Policy",
      updated: "Last updated 3 January 2027",
      intro: "What HotCue and this website handle, what it is for, and how long it is kept. Conversations are not recorded.",
      contents: "Contents",
      sections: [
        ["What is stored", [
          "HotCue stores the following, which it needs in order to work.",
          { table: [
            ["Information", "Contents", "Kept for"],
            ["Server settings", "Server ID, language, volume, autoplay, sound effect, vote to skip", "Until changed. They remain after the bot is removed"],
            ["Queue", "Titles, URLs, the user ID of whoever asked for each track, channel and panel IDs, playback state", "Tracks: until they have played or are stopped. Stopped tracks stay for about 10 minutes, so that you can undo it. Channel and panel IDs: until the bot is told to leave"],
            ["History", "Server ID, titles, URLs and times. It does not include who asked", "30 days, up to 100 tracks. Deleted when the bot is removed"],
            ["Favorites", "Your user ID, titles, URLs and the time you saved them", "Until you remove or delete them. Up to 500 tracks"],
            ["Totals", "Number of plays and the IDs of videos that have been played, not linked to people or servers", "No limit"],
            ["Logs", "Server and voice channel IDs, titles, errors", "Oldest entries are deleted once a size limit is reached"]
          ] }
        ]],
        ["What is not stored", [
          [
            "Conversations. HotCue neither records nor stores the voices in a channel.",
            "Messages. HotCue reads incoming messages to recognise text commands such as <code>!play</code>, but does not store them.",
            "Email addresses or real names."
          ]
        ]],
        ["What it is used for", ["To play music, show queues and favorites, and fix problems. It is not used for advertising and is never sold."]],
        ["What is sent to other services", [
          "To find and play tracks, the titles and URLs that you enter are sent to YouTube, without your name or ID. YouTube sees them as coming from the server that runs HotCue.",
          `Discord handles information under the ${link("https://discord.com/privacy", "Discord Privacy Policy")}. Nothing is passed to anyone else, unless the law requires it.`
        ]],
        ["How to delete it", [
          [
            "All your data: open <code>/settings</code> and press Delete under Your data. This deletes your favorites, and your user ID on tracks in the queue, for every server.",
            "Single favorites: choose a track in the list and press Remove. It is deleted at once.",
            "Queue: the stop button or <code>/leave</code> deletes it. The tracks stay for about 10 minutes, so that you can undo it.",
            "History: remove HotCue from the server.",
            "Anything else: get in touch as described below."
          ]
        ]],
        ["This website", ["This website uses no cookies and no analytics."]],
        ["Changes and contact", [
          "Changes are posted on this page with a new date above.",
          `For questions, use ${link(issues, "GitHub Issues")}. Issues are public, so leave out personal information and just say what it is about at first.`
        ]]
      ]
    }
  }
};
