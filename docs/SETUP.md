# Setting up `kobod`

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

Anyone with the reader link can read your issue, so treat it like a password. Pushes never redeploy; deploy by hand from Render.

## Put the kobod app on the Kobo

Optional, and needs the service deployed first. It fetches each issue, clears the last one and tracks what you've read. It runs on [KOReader](https://github.com/koreader/koreader), so that goes on too, next to Kobo's own software. **Tested on a Mac only, not yet on a Clara.**

1. On the Kobo, note the software version: Settings → Device information.
2. Install KOReader and NickelMenu by following [KOReader's Kobo guide](https://github.com/koreader/koreader/wiki/Installation-on-Kobo-devices). Software version 5 needs KOReader's `kobov5` download, version 4 the `kobo` one. NickelMenu lists the versions it was tested with; check yours first.
3. Connect the Kobo by USB. Copy the folder `kobo/kobod.koplugin` into `.adds/koreader/plugins/`. The `.adds` folder is hidden: on a Mac, press Cmd+Shift+. in Finder.
4. Make the folder `.adds/koreader/kobod/` and in it a text file `link.txt` with your secret link on one line: `https://<service>.onrender.com/k/<KOBOD_READER_KEY>`. If you skip this, kobod asks for the link on screen.
5. Make a text file `.adds/nm/kobod` with this line, which adds "kobod" to the Kobo's menu:

   ```
   menu_item:main:kobod:cmd_spawn:quiet:exec /mnt/onboard/.adds/koreader/koreader.sh
   ```

6. Eject, and choose kobod from the menu. The very first time, KOReader shows its own guide: close it once.

**Using it**

- Tap a title to read it. Tap the top of a page to go back to the list; tap the date to look for a new issue.
- Reaching an article's last page moves it to *Read*.
- Highlight something and that issue is kept, under *Kept for your highlights*. Hold it to delete it.
- Tap the bottom of a page for text size and margins. They carry over to the next issue.
- *Close* goes back to Kobo's own software. Swiping down on the list opens KOReader's own screen; its main menu has "kobod" to come back.

To remove it, delete `.adds/nm/kobod` and `.adds/koreader`. That also deletes kept issues.

## Connect Muse or Claude

Enter `KOBOD_AGENT_KEY` through the agent's secure credential prompt, not in chat. Then create a daily task for 06:15 Singapore time:

> Read https://<service>.onrender.com/agent.md and follow its daily run. Read it afresh each time, because it can change. Look for articles I'd like: AI engineering, developer tools and systems. Send at most 10 finds, then pick the best from those and the feeds. Tell me only if something failed or you need me to approve something.

To save something, tell the agent "save this to kobod" with the link.

**Approvals may stop the 06:15 run.** [Meta says](https://muse.ai/blog/security-and-safety-for-ai-agents-our-approach-with-muse) sending out data Muse has read can need your approval, and that approvals can be lasting. It doesn't say what a scheduled run does while waiting. Run the task by hand first, choose the lasting approval for your kobod address if it's offered, then check that the next morning's run went through alone.

If the task stalls, opening the page still builds an issue from your saves and the feeds.

### Switching X on later

Off by default. While it's off, `/agent.md` tells the agent not to browse X, and kobod refuses X finds. X links you send yourself always work.

**Your X account is at risk if you switch it on.** [X's developer guidelines](https://docs.x.com/developer-guidelines) list browser automation as grounds for permanent suspension. The approach with X's blessing is its paid API, see [X bookmarks](HOW_IT_WORKS.md#x-bookmarks).

1. In Render, set `KOBOD_X_BROWSING` to `on` and redeploy.
2. Sign in to X in Muse's own browser, by taking it over or using its secure sign-in prompt. Never paste a password into chat.
3. Run the task by hand once. Muse's prompt stays the same: it picks up the X rules from `/agent.md`.

Meta doesn't say how long a site stays signed in, so expect to repeat step 2. To stop, set it back to `off`.
