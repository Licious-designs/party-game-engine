# Ideas build plan (not built yet)

This file lists the improvement ideas that aren't built yet, with enough detail to build each one later. When you want one, ask Claude to "build **<idea name>** from IDEAS_BUILD_PLAN.md" and answer the questions in that idea's **Decide first** list.

Already built, so not listed here: blurry, inverted and normal picture styles (Phase 5c follow-up), and the allowed-hosts list plan (see ALLOWED_HOSTS_PLAN.md).

Players never need to sign in for any of these. Everything stays on the **free Firebase plan** unless an idea says otherwise.

**Sizes:** Small = an afternoon, one or two files. Medium = a day, a few files plus testing. Large = several sessions, new round type or new screens.

---

## Suggested order

| # | Idea | Size | Why this spot |
|---|---|---|---|
| 1 | Test with pretend players | Small | Makes testing every other idea faster |
| 2 | Late joiners | Small | Common game-night problem |
| 3 | Auto-cleanup of old rooms | Small | Keeps the free database small |
| 4 | Big-text mode + colorblind patterns | Small | Easy accessibility win |
| 5 | Closest number wins | Medium | New round type, simple scoring |
| 6 | Put it in order | Medium | New round type |
| 7 | "Who's most likely to…" vote | Medium | Reuses vote code |
| 8 | Confidence bets | Medium | Adds strategy to trivia |
| 9 | After-game keepsakes | Medium | Nice ending |
| 10 | Host from your phone | Medium | Useful when the laptop is on the TV |
| 11 | Bluff round | Large | Two-stage round |
| 12 | Teams mode | Large | Touches scoring everywhere |
| 13 | Drop a pin (map) | Large | Needs map images and new phone input |
| 14 | Firebase App Check | Medium | Security hardening |
| — | AI question writing | — | Held off, see the last section |

Build each one in its own session, test it, upload, then move to the next.

---

## How every new round type plugs in

Most ideas below are new round types. They all follow the same path, so read this once.

1. **Cartridge data:** a round is `{ type: "<newType>", title, items: [...] }` in the game JSON. Add the new fields to `normalizeCartridge` in `builder.js` so old games still load.
2. **Builder:** add a `draw<Type>Form` editor (copy the shape of `drawSprintForm`), a phone sketch for the live preview, and checks in `roundIssues` (for example "needs at least 2 items").
3. **Round card:** add a rules line to the round intro card in `app.js` (where the blur and invert rules were added).
4. **Host screen:** controls for the round (start, lock answers, reveal, next) and a grading list with the same **decided / undecided** stamps the trivia and draw rounds use.
5. **Big screen:** question, timer, then the reveal.
6. **Phone:** the answer input, then a "Locked in" state, then the result.
7. **Scoring:** write points to `rooms/{code}/players/{uid}/score` the same way the trivia round does, so the podium and awards keep working.
8. **Rules:** players can write only their own answer: `rooms/{code}/answers/{roundKey}/{uid}` with `auth.uid === $uid`. Add any new paths to `scripts/make-rules.js`, then run `node scripts/make-rules.js` and publish `database.rules.json`.
9. **Guide:** add the round to section 7 of `HOSTING_GUIDE.md` and its fields to the cartridge table.
10. **Apps Script export:** if you still build games in Google Sheets, add a column layout for the round so the export writes the new fields.

---

## 1. Test with pretend players (Small)

**What it does:** a host-only button that adds 3 to 8 fake players to the room, so you can test a game alone without four phones.

**What you see:**
- In Room settings, under a "Testing" heading: **➕ Add pretend players** (pick how many) and **🗑️ Remove pretend players**.
- Pretend players have names like "Test Tina", a random avatar, and a small 🤖 tag on the host screen.
- When a question is open, a **🤖 Answer for them** button fills in random answers (a random choice for multiple choice, a random word for typed answers, a scribble for draw rounds, a random vote for votes).

**Data:** `rooms/{code}/players/bot_<n>: { name, avatar, color, bot: true, score }`. Answers go to the normal answer paths under the bot's key.

**Rules:** none. The host can already write anywhere in the room (that's how testing worked in this session).

**App changes:**
- `app.js`: buttons in Room settings, `addBots(n)`, `removeBots()`, `botAnswer(phase)`.
- Host screen and podium: show the 🤖 tag.
- Awards: skip bots for host's-pick awards, or allow them; see decisions.

**Test checklist:**
1. Add 4 bots, start a trivia round, click **Answer for them**, grade, check the scores.
2. Draw round: bots get prompts, a scribble, and guesses.
3. Remove bots mid-game: the podium still works.
4. A real phone joining at the same time still works.

**Decide first:** should bots be hidden from the podium? (Recommended: shown, with 🤖.) Show the buttons in all rooms, or only when a "testing" switch is on? (Recommended: behind a switch.)

---

## 2. Late joiners (Small)

**What it does:** someone who joins after the game started gets in cleanly and isn't stuck on a stale screen.

**What you see:**
- The new player's phone shows "You're in! You'll join on the next question" until the next question opens.
- The host sees a toast: "Sam joined late" and can pick a starting score: **0**, **lowest score**, or **average score**.
- Draw rounds: a late joiner during the drawing phase gets no prompt that round, just guesses.
- Rejoining (same phone, same browser) keeps the old score, as today.

**Data:** `players/{uid}/joinedAt` (already similar) and `players/{uid}/lateFrom: <playlist index>`.

**Rules:** none new.

**App changes:**
- `app.js`: when a player record is created and the room's phase isn't `lobby`, set `lateFrom` and show the host toast with the score buttons.
- Phone: a waiting card for phases that are mid-question.
- `draw.js`: skip players without a prompt when checking "everyone has drawn".

**Test checklist:** join during a trivia question, during draw, during the finale, and rejoin after closing the tab.

**Decide first:** default starting score? (Recommended: 0, host can change it.) Should late joiners be blocked during the finale? (Recommended: yes, they watch only.)

---

## 3. Auto-cleanup of old rooms (Small)

**What it does:** rooms older than a set number of days are deleted, so the free database (1 GB stored, 10 GB/month download) stays small and the host room list stays tidy.

**How, on the free plan:** Firebase Cloud Functions need the paid plan, so cleanup runs in the app. When a host opens **Your rooms**, the app deletes that host's rooms whose `meta/lastActive` is older than the limit. Rooms of hosts who never come back stay until you clean them in the console (see the guide note below).

**What you see:**
- Room list shows "Deletes in N days" on old rooms.
- A setting per room: **📌 Keep this room** (skips cleanup).
- Optional: a one-time "Delete all my finished rooms" button.

**Data:** `rooms/{code}/meta/lastActive` (update on every host action, at most once a minute), `meta/keep: true`.

**Rules:** none new; the host already can delete their own room.

**App changes:** `app.js` room list and a `cleanupOldRooms(days)` call on load. `HOSTING_GUIDE.md`: how to delete old rooms by hand in the console.

**Test checklist:** set a room's `lastActive` back 40 days in the console, open Your rooms, check it's gone; a kept room stays; another host's room is untouched.

**Decide first:** how many days? (Recommended: 30.) Also clear old `shareCopies` that expired? (Recommended: yes, the owner's app deletes their own expired ones.)

---

## 4. Big-text mode and colorblind patterns (Small)

**What it does:**
- **Big text:** a phone setting that makes answer buttons and question text larger, for older relatives and small phones.
- **Colorblind patterns:** Connections groups (and any color-coded answers) get a shape and pattern as well as a color, so people who can't tell red from green can still play.

**What you see:**
- Phone: an **Aa** button in the corner toggles big text. Saved in that phone's browser.
- Room settings: **Colorblind patterns** switch (on by default is fine). Connections tiles then show ●, ▲, ■, ◆ and a stripe, dot, grid or plain fill for each group, on the big screen and phones.

**Data:** big text = `localStorage` only. Patterns = `rooms/{code}/meta/patterns: true`.

**Rules:** add `patterns` to the meta validation if meta is validated by field.

**App changes:** `styles.css` (a `.big-text` class on `body`, pattern backgrounds with CSS gradients for each `CONN` color), the Connections renderer (add the shape symbol), phone header (the Aa button), Room settings switch.

**Test checklist:** check the four Connections colors in a grayscale view (Chrome DevTools → Rendering → Emulate vision deficiencies); big text doesn't break the draw canvas or the long answer lists.

**Decide first:** patterns always on, or a switch? (Recommended: always on; it doesn't hurt anyone.)

---

## 5. Closest number wins (Medium)

**What it does:** a question with a number answer ("How many jelly beans in the jar?"). Nobody needs it exactly; the closest guesses win points.

**What you see:**
- Phone: a number pad with an optional unit ("km", "years").
- Big screen reveal: a number line with every guess as an avatar dot, then the real answer slides in and the closest players light up.
- Scoring options per round: **Closest gets all** (e.g. 30), or **Top 3** (30/20/10). Ties share the place.
- Optional "Not over" rule (like the price-guessing shows): guesses above the answer score nothing.

**Data:** item `{ q, answer: 1200, unit: "beans", image? }`. Round `{ type: "closest", scoring: "top3" | "closest", notOver: false, points: [30,20,10] }`. Answers `answers/{roundKey}/{idx}/{uid}: { n: 950, at }`.

**Rules:** players write only their own; `n` must be a number.

**App changes:** follow "How every new round type plugs in". Grading is automatic; the host can still override a score. The number line is plain HTML/CSS (no chart library).

**Test checklist:** ties, all guesses over with "Not over" on, a decimal answer, a very large answer (one million), nobody answering.

**Decide first:** default scoring (Recommended: top 3)? Allow decimals? (Recommended: yes.)

---

## 6. Put it in order (Medium)

**What it does:** players get 4 to 6 items and drag them into the right order ("Oldest to newest movie", "Smallest to largest planet").

**What you see:**
- Phone: cards you drag up and down (also ▲▼ buttons for people who struggle with dragging). **Lock in** button.
- Big screen reveal: the correct order appears one item at a time, with each item's value shown ("1977", "1985"…).
- Scoring: a point per item in the right spot, plus a bonus for all correct. Or "all or nothing".

**Data:** item `{ q, order: ["A","B","C","D"], labels?: ["1977","1985",…] }`. Each phone gets the items in a shuffled order (shuffle from a seed so every phone shuffles differently but the host can reproduce it). Answers `{ order: [...], at }`.

**Rules:** players write only their own answer; `order` length ≤ 8.

**App changes:** round type plumbing; touch drag uses pointer events (no library); builder editor with a list you type in the correct order.

**Test checklist:** drag on iPhone and Android, the ▲▼ buttons, partial scoring, two items with the same value (the builder should warn about that).

**Decide first:** partial credit or all-or-nothing default? (Recommended: partial plus a bonus.)

---

## 7. "Who's most likely to…" vote (Medium)

**What it does:** a party round with no right answer. "Who's most likely to forget their own birthday?" Everyone votes for a player in the room.

**What you see:**
- Phone: a grid of the other players' avatars and names. Tap one. You can't vote for yourself (setting).
- Big screen: vote counts appear as stacked avatars, then the "winner" gets a crown and a funny title.
- Scoring options: **No points** (just for fun), **Points for voting with the crowd**, or **Points to the winner**.
- Family mode: only uses prompts marked family-safe.

**Data:** item `{ q, familySafe: true }`. Round `{ type: "likely", scoring: "none" | "crowd" | "winner", selfVote: false }`. Answers `{ vote: "<uid>", at }`.

**Rules:** the vote must be an existing player key in the room (`root.child('rooms/'+$code+'/players/'+newData.child('vote').val()).exists()`).

**App changes:** reuse the existing vote screens (votePointsText code in the builder and the vote reveal) where possible; add the "most likely" title to the awards list ("Voted most likely to… 3 times").

**Test checklist:** ties, a player who leaves after being voted for, self-vote off, Family mode hides unsafe prompts, with pretend players.

**Decide first:** default scoring (Recommended: none, it's a fun round)? Show who voted for whom at the end? (Recommended: no, keep it anonymous.)

---

## 8. Confidence bets (Medium)

**What it does:** on trivia questions, players bet how sure they are. Right answers win the bet; wrong answers lose it.

**What you see:**
- Phone: after picking an answer, three buttons: **Low (×1)**, **Medium (×2)**, **High (×3)**. Or a slider of 0 to 100% of the question's points.
- Each bet level can be used only a set number of times per round (for example, High only twice), so it stays a strategy.
- Big screen reveal: each player's bet shows next to their answer.
- Wrong + High loses points (option: "wrong answers lose the bet" or "wrong answers just score 0").

**Data:** round setting `{ bets: { on: true, limits: { high: 2, med: 3 }, loseOnWrong: true } }`. Answers gain `bet: 1|2|3`.

**Rules:** `bet` must be 1, 2 or 3.

**App changes:** trivia phone screen, trivia scoring (multiply on grade), reveal, builder checkbox in the trivia round settings, a rules line on the round card.

**Test checklist:** limits enforced on the phone, negative scores allowed or floored at 0 (decide), host override still works, podium with negative scores.

**Decide first:** can scores go below 0? (Recommended: no, floor at 0.) Fixed levels or a slider? (Recommended: three levels, easier on a phone.)

---

## 9. After-game keepsakes (Medium)

**What it does:** something to keep after game night.

**What you see:**
- **Drawing gallery:** after the finale, a gallery page of every drawing from the night with the prompt and the artist. Open it with a link like `#/gallery/ABCD`. Each drawing has a **Save picture** button.
- **Scores download:** the host clicks **⬇ Download results** to get a CSV file (player, score per round, total, awards) to open in Excel or Google Sheets.
- **Phone card:** the personal end card gets a **Save picture** button (draws the card into a canvas and downloads a PNG).

**Data:** drawings already live in the room. The gallery reads them, so it only works until the room is deleted (see idea 3). Optional: copy the gallery to `galleries/{code}` with a 30-day expiry.

**Rules:** gallery read for anyone with the room code, same as the room today.

**App changes:** `app.js` gallery route and CSV export (build the text in the browser, download with a Blob link, no server). `draw.js` export of stored strokes to a PNG.

**Test checklist:** a gallery with 20 drawings loads on a phone, the CSV opens in Excel with names that have commas, the PNG saves on iPhone (iPhone opens it in a new tab; long-press to save).

**Decide first:** should the gallery outlive room cleanup? (Recommended: no, keep it simple; tell people to save pictures that night.)

---

## 10. Host from your phone (Medium)

**What it does:** the laptop runs the big screen on the TV, and you control the game from your phone while you walk around.

**What you see:**
- Host screen: **📱 Control from phone** shows a QR code.
- Phone remote: big buttons for **Next**, **Reveal**, **Play clip**, **Zoom out / Clearer**, **Lock answers**, plus the current question and answer (only on the remote) and the grading list.
- The laptop host screen keeps working too.

**Security:** the QR code holds the room's host key, which is a standing credential for that room. Anyone who sees the QR can run the game. Options: show the QR only after a click and hide it again in 30 seconds; make the remote key separate from the host key and **expire it when the game ends**; allow **Turn off remote** from the laptop.

**Data:** `rooms/{code}/meta/remoteKey: { hash, expiresAt }` (store a hash, not the key itself) and `hosts/{uid}` for the remote's anonymous account once it's paired.

**Rules:** add the paired remote's uid to the room's host check, only until `expiresAt`.

**App changes:** `app.js` new `#/remote/{code}` route that reuses the host action functions (they already exist for keyboard shortcuts, so the remote can call the same ones), a QR code (a small QR library file in the repo, no CDN key needed), pairing flow.

**Test checklist:** pair, run a full trivia round from the phone, turn off the remote, the expired key is refused, two remotes at once.

**Decide first:** one remote or several? (Recommended: one.) Show the correct answer on the remote? (Recommended: yes, it's in your hand only.)

---

## 11. Bluff round (Large)

**What it does:** a question with an odd real answer ("What is a group of flamingos called?"). Everyone writes a fake answer. Then everyone sees all the fakes mixed with the real one and picks what they think is true.

**What you see:**
1. **Write phase:** phones ask for a believable fake answer. If someone accidentally types the real answer, the phone says "That's the real answer! Try another fake."
2. **Pick phase:** the big screen and phones show all answers shuffled. You can't pick your own.
3. **Reveal:** one answer at a time, showing who wrote it and who fell for it, then the real one last.
- Scoring: points for picking the truth, points for each player you fooled.

**Data:** item `{ q, answer, alsoAccept: [] }`. Answers `bluffs/{roundKey}/{idx}/{uid}: { text }` then `picks/{roundKey}/{idx}/{uid}: { pick: "<uid>" | "truth" }`. The host merges duplicates (two players writing the same fake share credit).

**Rules:** players write only their own bluff and pick. Phones must not read other players' bluffs until the pick phase; easiest is for the host to copy the shuffled list to a public `bluffList` when the pick phase starts, and keep `bluffs` readable only by the host.

**App changes:** round type plumbing with two phases; the host sees a "waiting for N fakes" count; builder editor (question, real answer, accept list).

**Test checklist:** a player types the real answer, two identical fakes, a player who doesn't write a fake, Family mode filter, with pretend players.

**Decide first:** points for fooling (Recommended: 10 each) and for the truth (Recommended: 20)? Let the host delete a rude fake before the pick phase? (Recommended: yes.)

---

## 12. Teams mode (Large)

**What it does:** players are split into teams, and scores add up per team.

**What you see:**
- Room settings: **Teams: off / 2 / 3 / 4**, team names and colors, **Shuffle teams** or drag players between teams. Players can also pick a team on their phone in the lobby.
- Each player still answers on their own phone. Team score = sum (or average, for uneven teams) of its players.
- Big screen shows a team scoreboard between rounds. Podium shows teams, then the team MVP.
- Optional "team huddle" draw rule: only one player per team draws, the rest of the team can't guess their own team's drawing.

**Data:** `rooms/{code}/teams/{teamId}: { name, color }`, `players/{uid}/team: teamId`, `meta/teamScoring: "sum" | "average"`.

**Rules:** a player can set their own `team` only while the phase is `lobby`; the host can set anyone's.

**App changes:** this touches scoring displays everywhere: scoreboard, podium, awards, end card, draw guessing rules. Plan for a full test pass of every round type.

**Test checklist:** every round type with 2 teams, uneven teams with average scoring, a player switches teams mid-game (host only), late joiner picks a team, awards still make sense.

**Decide first:** sum or average by default? (Recommended: average, fair for uneven teams.) Individual awards in team games? (Recommended: yes, plus a team award.)

---

## 13. Drop a pin (map) (Large)

**What it does:** "Where in the world is this?" Players tap a spot on a map; the closer the pin, the more points.

**What you see:**
- Phone: a world map image (or any image, like a floor plan of the office). Pinch to zoom, tap to drop a pin, **Lock in**.
- Big screen reveal: all pins appear, then the real spot, with lines and distances. Closest wins.

**Free-plan way:** use a plain map image in the repo (`media/maps/world.png`, public-domain map) and measure distance in image coordinates (x, y from 0 to 1). No Google Maps API key needed. (Google Maps would need an API key and billing, which is a standing credential, so avoid it.)

**Data:** item `{ q, map: "media/maps/world.png", spot: { x: 0.53, y: 0.31 }, image? }`. Answers `{ x, y, at }`. Scoring: like Closest number wins (top 3) or by distance bands.

**Rules:** `x` and `y` are numbers between 0 and 1.

**App changes:** round type plumbing, a pinch-zoom map component for phones (pointer events), builder editor where you click the map to set the real spot.

**Test checklist:** pins near the map edges, iPhone pinch-zoom vs. page zoom, a custom map image, all pins the same distance.

**Decide first:** which map image? Real distance in km (needs a map in a known projection) or just "closest on the picture"? (Recommended: closest on the picture.)

---

## 14. Firebase App Check (Medium)

**What it does:** makes the database accept requests only from your website, not from scripts that copied your public Firebase config. It doesn't replace the rules; it adds a layer.

**How:** App Check with **reCAPTCHA Enterprise** (has a free monthly allowance) or reCAPTCHA v3. You register your site in the Google Cloud console and get a **site key** (public, fine to put in `app.js`). The secret key stays in Google and never goes in the repo.

**Steps for you (one time):**
1. Firebase console → **App Check** → register the web app with reCAPTCHA Enterprise. Add your site addresses (the GitHub Pages address and `localhost` for testing).
2. Copy the site key into the app (Claude adds the `initializeAppCheck` code to `app.js` and `builder.js`).
3. Turn on **Monitor** mode first for a week and watch the "verified vs. unverified" chart.
4. Then click **Enforce** for Realtime Database.

**Things to know:**
- Local testing needs a **debug token**, which is a secret: keep it in your browser only, never in the repo.
- Very old phones or strict privacy browsers can fail the check. Watch the Monitor chart before enforcing.
- reCAPTCHA shows a small badge in the corner unless hidden with the required notice text.
- Check reCAPTCHA's current free allowance before turning it on.

**Test checklist:** the game works on GitHub Pages with Monitor, then with Enforce; a script using the config without App Check is refused; local testing with the debug token.

**Decide first:** reCAPTCHA Enterprise or v3? (Recommended: Enterprise, it's what Firebase recommends now.)

---

## AI question writing (held off)

**The idea:** type a topic ("90s cartoons") and get a trivia round written for you.

**Why it's held off:**
- It needs a paid AI API key (Claude, or another provider). That key is a **standing credential**: it doesn't expire on its own and doesn't go through your Google sign-in.
- The app is a static website. Any key put in `app.js` or the repo is public, and anyone could run up charges on it. Doing it safely needs a small server (a Firebase Cloud Function, which needs the paid Blaze plan, or another server) that keeps the key secret, plus a spending limit.
- Work-related accounts or keys shouldn't be used for a personal project.

**A free alternative today:** ask Claude in a chat to write the questions as JSON in the cartridge format (`HOSTING_GUIDE.md` has the field table), then save it as a .json file and use **⬆ Import from Sheets (.json)** on the Your games page. No key, no server.

**If you want it later:** decide on a provider, a spending limit and who may use it (hosts on the allowed-hosts list only), and run the security checklist on the provider (SOC 2, data retention, no training on your data) before building.
