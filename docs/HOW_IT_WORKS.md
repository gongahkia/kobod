# How `kobod` works

## How it behaves

- **Collect:** `config.json` lists the feeds. `rss` reads a feed; `index` + `match` reads links off a blog page that has no feed.
- **Choose:** your saves first (oldest first), then the agent's picks from feeds and its own finds, then the newest posts, at most `maxPerFeed` per source and `maxArticles` in all.
- **Dedupe:** by cleaned-up URL, then by the article's text. Nothing goes out twice, except a save from an issue you never downloaded, which comes back.
- **Clear:** the server only ever holds one issue. A day with nothing new still gets a short issue. With the browser alone, the copy already on your Kobo isn't removed: long-press it and choose Remove. The kobod app removes it for you. See [Clearing the Kobo itself](#clearing-the-kobo-itself).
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
| The page in the Kobo's browser | `css` and `page` in `server.js` |
| The kobod app's list | `kobo/kobod.koplugin/kobod/home.lua` |
| The app's text size and margins | `LOOK` in `kobo/kobod.koplugin/kobod/store.lua` |
| What agents are told | `agent/guide.md`, plus `agent/x-on.md` or `agent/x-off.md` |

## Clearing the Kobo itself

Downloading through the browser can't delete yesterday's file. The [kobod app](SETUP.md#put-the-kobod-app-on-the-kobo) can. It's a KOReader plugin with its own screen:

- **Fetch:** it asks `/k/<key>/issue.json` what today's issue is, downloads it to a side file, and swaps it in only if the size and SHA-256 match. Then it tells the server, so saves in it count as delivered. If today's issue is already there, Wi-Fi stays off.
- **Clear:** it deletes only issues it downloaded itself, and never one with highlights.
- **Read:** an article counts as read when you reach its last page by reading on. This stays on the Kobo.
- **Your link:** it's sent only over HTTPS with a checked certificate, or to a computer on your own network.

To test it on a Mac, download KOReader's Mac build, then:

```sh
KOREADER=/path/to/KOReader.app npm run kobo
```

It plays three days of issues at the Clara's screen size and saves screenshots in `out/kobo`. Add `-- --live` for real articles.

## X bookmarks

Not read automatically. X's API can list them ($0.001 each when this was written) if you make a developer app. That would be one more source in `lib/sources.js`.
