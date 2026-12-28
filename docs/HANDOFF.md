# Handoff prompt

Written 29 December 2026. Paste everything below the line into a new Claude Code session opened in this repo.

---

Continue my project kobod: one reading issue a day for my Kobo Clara BW, made from my saved links, an agent's finds and engineering blog feeds. Each issue replaces the last.

Read `AGENTS.md`, `docs/SETUP.md` and `docs/HOW_IT_WORKS.md` first. Then check `git log` and `git status`, because this handoff may be out of date. Tell me briefly where things stand and ask what I want to do next.

**Built, on `main`**

- The service: feeds, saves, finds, EPUB, the web page and the agent API.
- The Kobo app in `kobo/kobod.koplugin`: our own screen on KOReader's engine. It fetches today's issue, clears the last one, keeps any issue with highlights, and moves finished articles to a faded *Read* group.
- On 28 December 2026, all 25 tests passed (`npm test`), and so did all 19 checks of the app in KOReader's Mac build (`npm run kobo`).

**Not done or not tested**

- Not deployed. Render with Turso has never been run.
- The Kobo app has never run on a real Clara. Wi-Fi, sleep, battery, speed and the NickelMenu item are unknown, and so is my Kobo's software version.
- The app was tested on a KOReader development build (v2026.07.2-455). For the stable release (v2026.07.1), only the main functions were compared with its source.
- Muse has never been connected. Whether its scheduled run can send finds without my approval is unknown.

**Next steps, in order**

1. Deploy to Render with a separate Turso database: `docs/SETUP.md`, "Deploy". I create the accounts and enter the secrets myself.
2. Open the page on the Clara and download an issue.
3. Note the Kobo's software version, then install the app: "Put the kobod app on the Kobo".
4. Connect Muse and do one run while I watch: "Connect Muse or Claude".
5. Update the "Not yet tried" line in `AGENTS.md` as each one works.

**What I decided, and why**

- I don't want to read in KOReader itself. It stays underneath, and I see kobod's screen.
- *Read* is only in the Kobo app, because the web page can't tell what I've read.
- X browsing through Muse is the plan, but it's off for now (`KOBOD_X_BROWSING`). It could get my X account banned. No paid X API.
- The look is approved: plain, monochrome, no summaries, counts, Download button or decoration. The full list is under "Design" in `AGENTS.md`.
- KOWise (https://github.com/nimarb/kowise) was inspiration only. No code was taken from it.

**Good to know**

- `npm run kobo` needs KOReader's Mac build. The last copy was in a temporary folder, so you may need to download it again from KOReader's GitHub releases and pass its path as `KOREADER=`.
- GitHub rejected this Mac's SSH key, so the remote uses HTTPS. If a push fails, use my `gh` login: `git -c credential.helper= -c credential.helper='!gh auth git-credential' push origin main`
- There is no CI. Pushing doesn't deploy.
- `.env` holds local keys and is ignored by git. Never print or commit it.
