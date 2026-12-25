# kobod

One reading issue a day for a Kobo: your saved links first, then the best of the engineering blogs you follow. Tomorrow's issue replaces today's.

<p><img src="docs/page.png" width="300" alt="The page on the Kobo: the day's number, a Download button and the contents"> <img src="docs/cover.png" width="300" alt="An issue's cover"></p>

```mermaid
flowchart LR
  X[The web, X if switched on] -->|browser| A[Muse / Claude]
  A -->|saves, finds, picks, intro| K[kobod on Render]
  F[Blogs and RSS] --> K
  K <--> T[(Turso)]
  R[Kobo browser] -->|one tap| K
```

Agents: start with [AGENTS.md](AGENTS.md).

## How it behaves

- **Collect:** `config.json` lists the feeds. `rss` reads a feed; `index` + `match` reads links off a blog page that has no feed.
- **Choose:** your saves first (oldest first), then the agent's picks from feeds and its own finds, then the newest posts, at most `maxPerFeed` per source and `maxArticles` in all.
- **Dedupe:** by cleaned-up URL, then by the article's text. Nothing goes out twice, except a save from an issue you never downloaded, which comes back.
- **Clear:** the server only ever holds one issue. A day with nothing new still gets a short issue. **The copy already on your Kobo isn't removed**: long-press it and choose Remove. See [Clearing the Kobo itself](#clearing-the-kobo-itself).
- **Schedule:** there's no timer to keep alive. The agent's daily task builds the issue; if it never ran, opening the page on the Kobo builds it, which takes a minute or two. A new day starts at 05:00 Singapore time (`dayStart`, `timezone`).
- **Failures:** a broken link or feed is listed on the issue's last page and doesn't stop the rest. A link is tried in three builds, then dropped. If every feed is down, the last good issue stays.

## Try it on your Mac

```bash
npm install
```

```bash
npm test
```

Build a real issue from the live feeds, plus any links you add. It lands in `out/sample.epub` and touches nothing else:

```bash
npm run sample -- https://www.paulgraham.com/greatwork.html
```

See it at the Clara's screen size (needs Chrome). Screenshots land in `out/shots`:

```bash
npm run shots
```

Run the whole service. First copy `.env.example` to `.env` and fill in the two keys:

```bash
npm start
```

Then open `http://localhost:3100/k/<KOBOD_READER_KEY>`. A Kobo on the same Wi-Fi can use the Mac's IP address in place of `localhost`.

## Deploy

Same recipe as `eh-two-eh`: Render's free plan, with a **separate** Turso database.

1. Push this repo to GitHub.
2. Create the database, then get its URL and a token:

   ```bash
   turso db create kobod
   ```

   ```bash
   turso db show kobod --url
   ```

   ```bash
   turso db tokens create kobod
   ```

3. In Render: New → Blueprint → this repo. Set `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` and `KOBOD_READER_KEY` (12 or more characters; lowercase letters are easiest to type on a Kobo). Render generates `KOBOD_AGENT_KEY`.
4. On the Kobo: More → Beta Features → Web Browser, open `https://<service>.onrender.com/k/<KOBOD_READER_KEY>` and bookmark it. Menu names vary by firmware.

Anyone with the reader link can read your issue and add links, so treat it like a password. Pushes never redeploy; deploy by hand from Render.

## Connect Muse or Claude

Enter `KOBOD_AGENT_KEY` through the agent's secure credential prompt, not in chat. Then create a daily task for 06:15 Singapore time:

> Read https://<service>.onrender.com/agent.md and follow its daily run. Read it afresh each time, because it can change. Look for articles I'd like: AI engineering, developer tools and systems. Send at most 10 finds, then pick the best from those and the feeds. Write a two-sentence intro. Tell me only if something failed or you need me to approve something.

To save something, tell the agent "save this to kobod" with the link, or paste it into the form on the reader page.

**Approvals may stop the 06:15 run.** [Meta says](https://muse.ai/blog/security-and-safety-for-ai-agents-our-approach-with-muse) sending out data Muse has read can need your approval, and that approvals can be lasting. It doesn't say what a scheduled run does while waiting. Run the task by hand first, choose the lasting approval for your kobod address if it's offered, then check that the next morning's run went through alone.

If the task stalls, opening the page still builds an issue from your saves and the feeds.

### Switching X on later

Off by default. While it's off, `/agent.md` tells the agent not to browse X, and kobod refuses X finds. X links you send yourself always work.

**Your X account is at risk if you switch it on.** [X's developer guidelines](https://docs.x.com/developer-guidelines) list browser automation as grounds for permanent suspension. The approach with X's blessing is its paid API, see [X bookmarks](#x-bookmarks).

1. In Render, set `KOBOD_X_BROWSING` to `on` and redeploy.
2. Sign in to X in Muse's own browser, by taking it over or using its secure sign-in prompt. Never paste a password into chat.
3. Run the task by hand once. Muse's prompt stays the same: it picks up the X rules from `/agent.md`.

Meta doesn't say how long a site stays signed in, so expect to repeat step 2. To stop, set it back to `off`.

## Changing things

| To change | Edit |
| --- | --- |
| Blogs, size, day start | `config.json` |
| What gets picked, and in what order | `candidates` and `build` in `lib/issue.js` |
| How pages are read, what HTML is kept | `lib/extract.js` |
| How the issue looks | `lib/epub.js` |
| The cover and the day's number | `lib/plate.js` |
| The page on the Kobo | `css` and `page` in `server.js` |
| What agents are told | `agent/guide.md`, plus `agent/x-on.md` or `agent/x-off.md` |

### Clearing the Kobo itself

Downloading through the browser can't delete yesterday's file. Every issue uses the same file name, `kobod.epub`, but whether the Kobo then overwrites or keeps both is untested.

Two ways to make clearing automatic, neither built:

- **Instapaper**, built into Kobo's own software. Articles would arrive in My Articles, and archiving them on the server should clear them. You'd lose the single issue format, and need an Instapaper API app.
- **[KoboCloud](https://github.com/fsantini/KoboCloud)**, an add-on that deletes files removed from a cloud folder. It depends on your Clara's model and firmware.

### X bookmarks

Not read automatically. X's API can list them ($0.001 each when this was written) if you make a developer app. That would be one more source in `lib/sources.js`.
