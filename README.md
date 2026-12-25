[![Node 20.12+](https://img.shields.io/badge/node-20.12%2B-339933?logo=node.js&logoColor=white)](package.json)
[![EPUB 3](https://img.shields.io/badge/EPUB-3-85B916)](lib/epub.js)
[![Runs on Render](https://img.shields.io/badge/runs_on-Render-000000?logo=render&logoColor=white)](render.yaml)

# `kobod`

<div align="center">
  <img src="./docs/page.png" width="45%" alt="kobod on a Kobo: the date, a Download button, and articles grouped as Saved by you, Found for you and Read">
  <p><strong>One quiet issue a day for your Kobo, made from what you saved and what your agent found.</strong></p>
</div>

## Rationale

[Nicolas Bustamante](https://x.com/nicbstme/status/2135869046872793419) has an AI agent turn good engineering posts into an EPUB and send it to his Kindle every morning. It's a lovely idea: the reading still happens, just not on the device built to distract you from it.

`kobod` is that idea for a [Kobo Clara BW](https://www.kobo.com), with a few opinions of its own:

- **What you saved comes first.** Blogs and an agent's finds fill the space that's left.
- **It clears itself.** Tomorrow's issue replaces today's, so there's never a backlog to feel bad about.
- **The agent is optional.** [Muse](https://muse.ai) or [Claude](https://claude.ai) can pick the articles. If neither turns up, opening the page makes the issue anyway.

`kobod` is experimental. It hasn't been tried on a real Clara, on Render or with Muse yet, and yesterday's file has to be deleted from the Kobo by hand. The gaps are written down rather than hidden: see [how it works](docs/HOW_IT_WORKS.md).

## What it does

| Feature | What you get |
| --- | --- |
| 📰 **One issue a day** | A single EPUB with the full text, charts, tables and code, up to ten articles long. |
| 🔖 **Three groups** | *Saved by you*, *Found for you* and *Read*. Articles move to *Read* by themselves the day after you download them. |
| 🖤 **Made for e-ink** | Black, white and grey throughout, set in EB Garamond. Article text uses the font you picked on your Kobo. |
| 🧹 **Nothing twice** | Repeats are caught by address and by text. The exception is a save from an issue you never downloaded, which comes back. |
| 🤖 **Agent-ready** | Muse, Claude or anything that speaks HTTP reads [one page of instructions](agent/guide.md) and gets to work. |
| 🧭 **Honest about gaps** | Anything that couldn't be fetched is listed at the end of the issue. |
| 🔒 **Private by default** | The page sits behind a secret link and the API behind a key. |
| 🐦 **X, when you're ready** | An agent can look through X for you. It's built in and [switched off](docs/SETUP.md#switching-x-on-later), because it can get your account banned. |

## `kobod` in action

<div align="center">
  <img src="./docs/contents.png" width="45%" alt="An issue's contents page">
  <img src="./docs/article.png" width="45%" alt="An article: its title, the organisation and reading time, then the text">
</div>

These are rendered in Chrome at the Clara's screen size. The Kobo may differ a little.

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
3. Each morning, open the bookmark and tap **Download**.

### With an agent

Give Muse or Claude the key and a daily task: [connect an agent](docs/SETUP.md#connect-muse-or-claude). After that, "save this to kobod" is enough to put a link in the next issue.

### Everyday changes

| To change | Edit |
| --- | --- |
| Which blogs it reads | `feeds` in [`config.json`](config.json) |
| How long an issue is | `maxArticles` and `maxPerFeed` |
| When a new day starts | `dayStart` and `timezone` |

## For the curious

- **How it works:** [choosing, clearing and failing](docs/HOW_IT_WORKS.md), and what each file is for.
- **How it's set up:** the [setup guide](docs/SETUP.md) for Render, Turso, agents and X.
- **For agents:** [AGENTS.md](AGENTS.md) to work on the code, [agent/guide.md](agent/guide.md) to fill the daily issue.

## Reference

`kobod` exists because of three posts:

- [Nicolas Bustamante's](https://x.com/nicbstme/status/2135869046872793419) morning journal on a Kindle, which is the whole idea.
- [Sajid Khan's](https://x.com/msfbeast007/status/2136099530697568512) PaperOS, a calmer home screen for a jailbroken Kindle.
- [Lim H.'s](https://x.com/lh________hl/status/2136038494728225024) desk dashboard, which showed how good plain type looks on e-ink.

Any rough edges in `kobod` are entirely its own.

It also stands on [Readability](https://github.com/mozilla/readability), [linkedom](https://github.com/WebReflection/linkedom), [sharp](https://sharp.pixelplumbing.com), [opentype.js](https://github.com/opentypejs/opentype.js), [libSQL](https://github.com/tursodatabase/libsql) and [EB Garamond](https://github.com/octaviopardo/EBGaramond12).
