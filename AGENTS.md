# AGENTS.md

kobod makes one reading issue a day for a Kobo Clara BW. The owner's saved links come first, then finds and feed posts. Tomorrow's issue replaces today's.

## Which agent are you?

**You fill the daily issue** (Muse, Claude or another assistant with a schedule). You don't need this repo or its code.

1. Ask the owner for the service address, and have them enter `KOBOD_AGENT_KEY` in your secure credential prompt. Never ask for it in chat.
2. Read `https://<service>/agent.md`. It needs no key, and it's the source of truth: read it again on every run, because it changes with the settings. Its source is [agent/guide.md](agent/guide.md).
3. Check the connection: `GET /api/status` with `Authorization: Bearer <key>` should answer 200. The first call after a quiet spell can take a minute. A 401 means the key is wrong.
4. Do one run while the owner watches, so they can approve network access, then schedule it daily at 06:15 Singapore time.

**You change the code.** Read on.

## Get started

Node 20.12 or newer. No accounts or keys are needed for the first three.

| Command | What it does |
| --- | --- |
| `npm install` | Installs everything |
| `npm test` | All tests, offline, in a few seconds |
| `npm run sample -- <url>` | Builds a real issue from live sites into `out/sample.epub` |
| `npm run shots -- <url> <url>` | Screenshots at 1072 x 1448 into `out/shots`, the first link shown as read; needs Chrome (`CHROME=` sets its path) |
| `npm start` | Runs the service on port 3100; needs `.env`, copied from `.env.example` |

## Map

| File | Job |
| --- | --- |
| `server.js` | HTTP: `/api/*` for agents, `/k/<reader key>` for the Kobo, `/agent.md` |
| `lib/issue.js` | What goes in an issue, publishing and clearing |
| `lib/sources.js` | Feeds, blog index pages, saves and finds, URL clean-up |
| `lib/extract.js` | Web page to safe XHTML and images; X posts |
| `lib/epub.js` | The EPUB and its styling |
| `lib/cover.js` | The cover |
| `lib/net.js` | The only way out to the internet |
| `lib/db.js` | Tables; Turso in production, a file locally |
| `config.json` | Feeds and limits |
| `agent/` | What the daily agent is told |

## Rules that must hold

- **One issue at a time.** Publishing today's and clearing the old one is a single database transaction. If every source fails, the last good issue stays.
- **The owner's saves win.** They go first, and return if the issue was never downloaded. Agent finds use `find`, never `save`.
- **Nothing goes out twice** otherwise, by URL or by text.
- **Read is a guess.** The Kobo reports nothing back, so an article is Read once its issue was downloaded and a newer one replaced it.
- **Nothing fails silently.** Whatever can't be fetched is listed at the end of the issue.
- **Web content is hostile.** Fetch only through `get` in `lib/net.js`, which blocks private addresses. HTML reaches the EPUB only through `toXhtml`, and pages only through `esc`.
- **No background timers.** Render's free plan sleeps, so work starts from a request: the agent's build, or the Kobo opening the page.
- **X browsing stays off** unless the owner sets `KOBOD_X_BROWSING=on`. It risks their X account.
- **Changing the API means changing `agent/guide.md`** in the same commit.

## Design

Plain on purpose. The owner cut these on purpose, so don't bring them back: summaries, article counts, total times, forms and decoration.

- The page is the date on one line, one Download button, then *Saved by you*, *Found for you* and *Read*, each a title and its minutes. Empty groups are left out.
- An article opens with its title, which carries the link, then the organisation and minutes. Nothing else.
- Monochrome everywhere, images and links included: black on white, `#444` for quieter text.
- EB Garamond for headings and the page. Article text uses the font the owner picked on the Kobo.
- One column. No icons, cards or capitals for labels.
- The Kobo browser is old: no JavaScript, flexbox or grid. Lay out with blocks and tables.
- Check looks with `npm run shots`, not by reading CSS. Chrome is a stand-in; the Kobo has the final say.

## Before you finish

Run `npm test`, plus `npm run sample` if you touched extraction or `npm run shots` if you touched looks. Say what you didn't test. Don't commit, push or deploy unless asked; pushing never deploys.

Not yet tried on real hardware or services: the Clara itself, Render with Turso, and Muse. Update this line once they are.
