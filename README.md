[![Node 20.12+](https://img.shields.io/badge/node-20.12%2B-339933?logo=node.js&logoColor=white)](package.json)
[![EPUB 3](https://img.shields.io/badge/EPUB-3-85B916)](lib/epub.js)
[![Runs on Render](https://img.shields.io/badge/runs_on-Render-000000?logo=render&logoColor=white)](render.yaml)

# `kobod`

<div align="center">
  <img src="./docs/page.png" width="25%" alt="kobod on a Kobo: the date, then articles grouped as Saved by you and Found for you">
</div>

## What it does

| Feature | What you get |
| --- | --- |
| 📰 **One issue a day** | A single EPUB with the full text, charts, tables and code, up to ten articles long. |
| 🔖 **Two groups** | *Saved by you* and *Found for you*, each with its reading time. |
| 🖤 **Made for e-ink** | Black, white and grey throughout, set in EB Garamond. Article text uses the font you picked on your Kobo. |
| 🧹 **Nothing twice** | Repeats are caught by address and by text. The exception is a save from an issue you never downloaded, which comes back. |
| 🤖 **Agent-ready** | Muse, Claude or anything that speaks HTTP reads [one page of instructions](agent/guide.md) and gets to work. |
| 🧭 **Honest about gaps** | Anything that couldn't be fetched is listed at the end of the issue. |
| 🔒 **Private by default** | The page sits behind a secret link and the API behind a key. |
| 🐦 **X, when you're ready** | An agent can look through X for you. It's built in and [switched off](docs/SETUP.md#switching-x-on-later), because it can get your account banned. |

## Using `kobod`

### On your computer

```sh
npm install
npm test
npm run sample -- https://www.paulgraham.com/greatwork.html
```

The last one builds a real issue from today's posts plus any links you add, and saves it as `out/sample.epub`. Copy it to your Kobo to see how it reads.

To run the whole service, copy `.env.example` to `.env`, fill in the two keys, then:

```sh
npm start     # open http://localhost:3100/k/<KOBOD_READER_KEY>
```

### On your Kobo

1. Put it on Render with a free Turso database: [setup guide](docs/SETUP.md#deploy).
2. Open your secret link in the Kobo's web browser and bookmark it.
3. Each morning, open the bookmark and tap any title. The whole issue downloads.

Or install the [kobod app](docs/SETUP.md#put-the-kobod-app-on-the-kobo), which fetches each issue, clears the last one and remembers what you've read. It runs on KOReader and hasn't been tried on a real Kobo yet.

<div align="center">
  <img src="./docs/kobo-app.png" width="25%" alt="The kobod app: the date, Saved by you, Found for you, and a faded Read group">
</div>

### With an agent

Give Muse or Claude the key and a daily task: [connect an agent](docs/SETUP.md#connect-muse-or-claude). After that, "save this to kobod" is enough to put a link in the next issue.

### Everyday changes

| To change | Edit |
| --- | --- |
| Which blogs it reads | `feeds` in [`config.json`](config.json) |
| How long an issue is | `maxArticles` and `maxPerFeed` |
| When a new day starts | `dayStart` and `timezone` |
