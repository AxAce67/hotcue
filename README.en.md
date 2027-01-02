# HotCue

[日本語](README.md)

A Discord bot that plays YouTube tracks in voice channels. Built with TypeScript, discord.js and [Lavalink](https://github.com/lavalink-devs/Lavalink).

The name comes from the hot cues on DJ gear, which jump to a point in a track, and from the queue of tracks.

> [!IMPORTANT]
> YouTube's terms of service do not allow playing the audio on its own without permission. Read them before you run this bot, and use it at your own risk.

## Features

- Search by title, or play from a URL or playlist
- Add a track from the control panel, without any command
- Panel buttons for pause, skip, 10 seconds back and forward, repeat, shuffle, stop, favorites and settings
- The panel shows who did what
- Stopped by mistake? Undo brings the queue back within 10 minutes, where it left off
- Sound effects: more bass, nightcore, slow
- A sleep timer: 15 minutes to 2 hours, or after the current track
- Vote to skip (off at first; more than half of the listeners have to agree, and only people who manage the server can stop the music)
- Links with a time, such as `?t=90`, start there
- Autoplay: similar tracks follow when the queue runs out (off at first)
- A history of what the server played lately (100 tracks, up to 30 days, without who asked for them)
- Suggestions while you type a title
- Favorites for each person, on every server
- View and reorder the queue, and remove tracks
- Tells the owner of the bot in a direct message when something stays broken
- Japanese or English, per server
- The queue survives a restart (up to 500 tracks per server)
- Leaves after 3 minutes when nobody is there, 10 minutes after the music ends, or after 30 minutes on pause

## Commands

All of them work as slash commands and with the `!` prefix.

| Command | What it does |
|---|---|
| `/play <title or URL>` | Play a track or add it to the queue |
| `/playnext <title or URL>` | Play a track right after the current one |
| `/playlist <URL>` | Add a whole playlist |
| `/pause` `/skip` `/stop` | Pause or resume, skip, stop |
| `/previous` | Go back to the previous track |
| `/seek <position>` | Move to a position, such as `1:30` |
| `/volume <0-100>` | Change the volume, remembered per server |
| `/repeat` | Switch between off, this track and the whole queue |
| `/shuffle` | Shuffle |
| `/like` | Save the current track to your favorites, or remove it again |
| `/favorites` | Your favorites, to play one, all, or all shuffled |
| `/history` | Recent tracks. Play them again or save them |
| `/autoplay` | Turn autoplay on or off |
| `/settings` | Volume, repeat, sound effects, sleep timer, autoplay, vote to skip and language |
| `/queue` | View or reorder the queue, remove tracks |
| `/join` `/leave` | Join or leave the voice channel |
| `/lang <ja or en>` | Change the display language |
| `/stats` `/help` | Usage statistics, help |

## Running it

Create a bot in the [Discord Developer Portal](https://discord.com/developers/applications) and turn on the **Message Content Intent**.

```bash
cp .env.example .env   # fill in DISCORD_TOKEN, DISCORD_CLIENT_ID and LAVALINK_PASSWORD
docker compose up -d --build
docker compose exec bot node dist/scripts/register-commands.js   # once, and after changing commands
```

Choose a long `LAVALINK_PASSWORD` of your own. The Lavalink port is not published.

### resolver-service

resolver-service gets the audio from YouTube with yt-dlp. Docker starts it together with the bot. New versions of yt-dlp are installed by themselves once they are a day old. Lavalink, which is faster at it, does the searching.

Without Docker, start it separately and set `RESOLVER_ENABLED=true` in `.env`. See [resolver-service](resolver-service/README.md) for how to run it and its settings. The bot also works without it, but many videos will not play.

## Development

Needs Node.js 24 or later.

```bash
npm install
npm run dev
npm run lint
npm test
```

| Folder | Purpose |
|---|---|
| `src/audio` | Talking to Lavalink and resolver-service |
| `src/queue` | The queue and playback |
| `src/commands` | Commands |
| `src/ui` | Control panel, queue and search results |
| `src/events` | Events from Discord |
| `src/storage` | SQLite |
| `src/i18n` | Japanese and English texts |
