# How `kobod` works

## How it behaves

- **Collect:** `config.json` lists the feeds. `rss` reads a feed; `index` + `match` reads links off a blog page that has no feed.
- **Choose:** your saves first (oldest first), then the agent's picks from feeds and its own finds, then the newest posts, at most `maxPerFeed` per source and `maxArticles` in all.
- **Dedupe:** by cleaned-up URL, then by the article's text. Nothing goes out twice, except a save from an issue you never downloaded, which comes back.
- **Clear:** the server only ever holds one issue. A day with nothing new still gets a short issue. **The copy already on your Kobo isn't removed**: long-press it and choose Remove. See [Clearing the Kobo itself](#clearing-the-kobo-itself).
- **Read:** the Kobo can't say what you opened, so an article moves to Read once you downloaded its issue and a newer one replaced it. The page shows the last ten.
- **Schedule:** there's no timer to keep alive. The agent's daily task builds the issue; if it never ran, opening the page on the Kobo builds it, which takes a minute or two. A new day starts at 05:00 Singapore time (`dayStart`, `timezone`).
- **Failures:** a broken link or feed is listed on the issue's last page and doesn't stop the rest. A link is tried in three builds, then dropped. If every feed is down, the last good issue stays.

## Changing things

| To change | Edit |
| --- | --- |
| Blogs, size, day start | `config.json` |
| What gets picked, and in what order | `candidates` and `build` in `lib/issue.js` |
| How pages are read, what HTML is kept | `lib/extract.js` |
| How the issue looks | `lib/epub.js` |
| The cover | `lib/cover.js` |
| The page on the Kobo | `css` and `page` in `server.js` |
| What agents are told | `agent/guide.md`, plus `agent/x-on.md` or `agent/x-off.md` |

## Clearing the Kobo itself

Downloading through the browser can't delete yesterday's file. Every issue uses the same file name, `kobod.epub`, but whether the Kobo then overwrites or keeps both is untested.

Two ways to make clearing automatic, neither built:

- **Instapaper**, built into Kobo's own software. Articles would arrive in My Articles, and archiving them on the server should clear them. You'd lose the single issue format, and need an Instapaper API app.
- **[KoboCloud](https://github.com/fsantini/KoboCloud)**, an add-on that deletes files removed from a cloud folder. It depends on your Clara's model and firmware.

## X bookmarks

Not read automatically. X's API can list them ($0.001 each when this was written) if you make a developer app. That would be one more source in `lib/sources.js`.
