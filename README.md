# HotCue

[English](README.en.md)

ボイスチャンネルで YouTube の曲を流す Discord bot です。TypeScript、discord.js、[Lavalink](https://github.com/lavalink-devs/Lavalink) で動きます。

名前は、押すと曲の好きな位置へ飛べる DJ 機材の目印「ホットキュー」と、曲の順番待ちの「キュー」から付けました。

> [!IMPORTANT]
> YouTube の利用規約は、許可なく音声だけを取り出して再生することを認めていません。使う前に規約を確認し、自分の責任で使ってください。

## できること

- 曲名での検索と、URL やプレイリストからの再生
- 操作パネルの「曲を追加」から、コマンドを使わずに曲を流せます
- パネルのボタンで、一時停止、スキップ、10秒の早送りと巻き戻し、リピート、シャッフル、停止、お気に入り、設定
- だれが操作したかをパネルに表示
- 間違えて止めても、10分以内なら「元に戻す」で続きから再生
- 音の効果（低音を強く、ナイトコア、ゆっくり）
- スリープタイマー（15分から2時間後、または今の曲が終わったら停止）
- 投票でスキップ（最初はオフ。オンにすると過半数の賛成が必要で、停止と退出は「サーバー管理」の権限がある人だけになります）
- 時間つきのリンク（`?t=90` など）は、その位置から再生
- キューが空になっても似た曲が続く自動再生（最初はオフ）
- サーバーで最近流れた曲の履歴（100 曲、30 日まで。だれが流したかは保存しません）
- 曲名の入力中に候補を表示
- 人ごとのお気に入り（どのサーバーでも使えます）
- キューの表示、順番の変更、曲の削除
- 不調が続くと、bot の持ち主に DM で知らせます
- 日本語と英語の切り替え（サーバーごと）
- 再起動しても残るキュー（1つのサーバーにつき500曲まで）
- だれもいなくなって 3 分、曲が終わって 10 分、または一時停止のまま 30 分たつと自動で退出

## コマンド

スラッシュコマンドと `!` のどちらでも使えます。

| コマンド | 内容 |
|---|---|
| `/play <曲名または URL>` | 再生、またはキューに追加 |
| `/playnext <曲名または URL>` | 今の曲の次に流す |
| `/playlist <URL>` | プレイリストをまとめて追加 |
| `/pause` `/skip` `/stop` | 一時停止と再開、スキップ、停止 |
| `/previous` | 前の曲に戻る |
| `/seek <位置>` | 再生位置を変更（例 `1:30`） |
| `/volume <0〜100>` | 音量を変更（サーバーごとに記憶） |
| `/repeat` | オフ、この曲、キュー全体の順に切り替え |
| `/shuffle` | シャッフル |
| `/like` | 今の曲をお気に入りに保存（もう一度で外す） |
| `/favorites` | お気に入りの一覧。まとめて、またはシャッフルして再生 |
| `/history` | 最近流れた曲。もう一度流す、お気に入りに入れる |
| `/autoplay` | 自動再生のオンとオフ |
| `/settings` | 音量、リピート、音の効果、スリープタイマー、自動再生、投票でスキップ、表示言語 |
| `/queue` | キューの表示、順番の変更、削除 |
| `/join` `/leave` | ボイスチャンネルに参加、退出 |
| `/lang <ja または en>` | 表示言語を変更 |
| `/stats` `/help` | 利用状況、使い方 |

## 動かし方

[Discord Developer Portal](https://discord.com/developers/applications) で bot を作り、**Message Content Intent** をオンにします。

```bash
cp .env.example .env   # DISCORD_TOKEN、DISCORD_CLIENT_ID、LAVALINK_PASSWORD を書く
docker compose up -d --build
docker compose exec bot node dist/scripts/register-commands.js   # 最初の 1 回と、コマンドを変えたとき
```

`LAVALINK_PASSWORD` は自分で決めた長い文字列にしてください。Lavalink のポートは外に公開しません。

### resolver-service

YouTube の音は、yt-dlp を使う resolver-service が取ってきます。Docker で動かすときは自動で一緒に起動します。yt-dlp の新しい版は、公開から1日たつと自動で入ります。検索は速い Lavalink が受け持ちます。

Docker を使わないときは別に起動し、`.env` で `RESOLVER_ENABLED=true` にしてください。起動の仕方と設定は [resolver-service](resolver-service/README.md) にあります。オフでも動きますが、再生できない動画が多くなります。

## 開発

Node.js 24 以上が必要です。

```bash
npm install
npm run dev
npm run lint
npm test
```

| 場所 | 役割 |
|---|---|
| `src/audio` | Lavalink と resolver-service との通信 |
| `src/queue` | キューと再生の流れ |
| `src/commands` | コマンド |
| `src/ui` | 操作パネル、キュー、検索結果 |
| `src/events` | Discord からのイベント |
| `src/storage` | SQLite への保存 |
| `src/i18n` | 日本語と英語の文章 |
