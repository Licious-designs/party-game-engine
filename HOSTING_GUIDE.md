# Party Game Engine: Hosting Guide

## 1. Set up a room ahead of time

1. Open the site and choose **Host a game**.
2. Under **Create a room**, type a name (for example "Smith Family Christmas") and press **Create room**.
3. In the host command center, load your game: **Upload cartridge** (the JSON from the Apps Script export) or **Load sample**.
4. Open **⚙ Room settings** to pick a theme, family or friends mode, and hold music.
5. You can close the tab. The room stays in the database until you delete it.

Rooms you create, or open with a host key, are listed under **Your rooms** on that device. Click **Open** to return to one.

> Players can't join early. They only see a room once you share the code, and nothing starts until you launch a round.

## 2. Open the room from a different device

Each room has a **host key**: 8 letters and numbers, like `K7QM-2XPA`. Anyone with the key can run the room, so treat it like a password.

**Option A: host link (easiest)**
1. On the device that created the room, go to **⚙ Room settings → Host access → Copy host link**.
2. Send the link to yourself or your co-host by text or email, then open it on the other device.
3. The device is approved automatically, and the key is removed from the address bar.

**Option B: code + key**
1. On the new device, go to **Host a game → Open a room from another device**.
2. Enter the 4-letter room code and the host key, then press **Open room**.

The room now appears under **Your rooms** on that device too.

**Older rooms** (created before host keys existed) have no key yet. Open the room on the device that created it, then go to **⚙ Room settings → Create host key**.

**Big Screen and players don't need a key.** The TV or shared screen opens `#/screen` and enters the room code, and phones scan the QR code.

## 3. Delete or remove a room

From the room list (**Host a game**):
- **Delete**: permanently erases the room, its players, scores, answers and host key. You type the room code to confirm. This can't be undone.
- **Hide**: only removes the room from this device's list. The room keeps working, and you can reopen it with the host key.

You can also delete a room inside the host center: **⚙ Room settings → Danger zone → Delete room**. Any Big Screen or phone that's open goes back to the start page.

## 4. Running the show

| Key | Action |
| --- | --- |
| **Space** | Press the highlighted next step (lock → reveal → next question) |
| **R** | Reveal |
| **L** | Lock answers |
| **N** | Next question |
| **P** | Pause or resume |
| **S** | Standings |
| **Z** | Zoom out, or make it clearer (zoomed and blurry pictures) |
| **B** | Open or lock buzzers (board games) |
| **C** / **W** | Mark the buzzed player correct or wrong |
| **M** | Play or pause the clip on the Big Screen |

The **shortcuts** box in the right column lists them all. Shortcuts are turned off while you're typing in a box or have a dialog open.

- **Points decided indicator:** every answer shows **⚠ Needs decision** until you grade it. The question header shows "N need a decision" or **✓ All decided**. If answers are still undecided, the Reveal button turns orange and says how many.
- **Score log** (right column): every point change is listed. Use **Undo** to reverse a change, including a grade.
- **Round title cards:** after you launch a round, the Big Screen shows its title card. Use **Replay** to run the animation again or **3-2-1** for a countdown. Click **✏️** on any round to change its icon, title, subtitle, description and rules.

### Draw rounds

When a draw round starts, the host panel lists every player with a secret prompt, dealt at random. Before you press **Start Drawing Phase**:
- Change anyone's prompt with their dropdown. Picking a prompt someone else has swaps the two.
- **🎲 Shuffle all** deals them out again at random.
- **✏️ Type one…** lets you write a prompt for a player. Use it when there are more players than prompts.
- No prompt is used twice, and extra prompts sit out. Drawing can't start until every player has one.

While grading guesses, each one shows **⚠ Needs decision** or **✓ Decided**, and each drawing's tab shows how many are still undecided.

### Other things to know
- A room name you type when you create the room stays when you load a game into it.
- The show clock is saved with the room, so reloading the host page doesn't reset it. Click it to start again from zero.
- Hold music drops to a whisper while a clip or video plays on the Big Screen, and comes back after.

### The finale (podium and awards)

Press **🏆 Podium** (or **Show the podium** after the last round). The host panel then shows **Next reveal ▶** (also **Space**), **◀ Back** and **↺ Start over**. The dots show where you are.

1. **Drumroll:** the podium appears with "?" on every spot.
2. **3rd, 2nd, then 1st place:** each one gets a spotlight and its score counts up. 1st gets a crown and confetti. Tied players show the same place number.
3. **Awards, one at a time.** Any award nobody qualifies for is skipped:
   - 🎨 Best Artist: most correct guesses on their drawings
   - 🧠 Trivia Sharpshooter: most answers with full points
   - ⚡ Fastest Trigger Finger: most first buzzes on the board
   - 🧩 Puzzle Master: most Connections categories found
   - 📈 Biggest Comeback: the most places climbed from their lowest rank to where they finished (at least 2 places; the first third of the game doesn't count)
   - 🎲 High Roller: the biggest winning Daily Double or Final Jeopardy bet
   - 🙈 Boldest Wrong Answer: **you pick it** in the Awards box under the host panel, from every answer that scored 0
   - ⭐ Up to 3 **host's pick** awards: an emoji, a name and a winner. Set them up ahead in **⚙️ Room → Host's pick awards**, or in the Awards box during the finale.
4. **Awards wall:** the podium and every award on one screen.

On ties for an award, the player with fewer points wins, so awards spread around the room.

Phones say "watch the big screen" during the reveal. When the awards wall is up, each player sees their own card: final rank, points, any awards they won, and their best moment of the night.

Tip: set up your picks before you reach them. Host's pick awards are revealed last, so adding one after the wall is up puts it on screen right away.

## 5. New cartridge fields (for the Apps Script export)

Every field is optional. If you leave them out, the engine picks a sensible default.

| Field | Example | Shown |
| --- | --- | --- |
| `icon` | `"🎄"` | Big medal on the title card |
| `subtitle` | `"Name that carol"` | Italic line under the title |
| `description` | `"We play 10 seconds of a song…"` | Paragraph on the title card and on phones |
| `rules` | `["⏱ 30 seconds \| per question", "🎯 Exact answers score full points"]` | Up to 4 rule tiles. Each rule is `"emoji text \| small print"`. Can also be one string separated by `;` or line breaks. |
| `accentColor` | `"#E0303F"` | Ring color on the title card |

Example round:

```json
"r2": {
  "type": "trivia",
  "title": "Carol Countdown",
  "icon": "🎶",
  "subtitle": "Name that carol",
  "description": "We play a few seconds of a holiday song. Type the title on your phone.",
  "rules": ["⏱ 20 seconds | per song", "🎯 Exact title = full points", "½ Close = half points"],
  "items": [ ... ]
}
```

In the Google Sheet, add columns named `icon`, `subtitle`, `description`, `rules` and `accentColor` to the round tab. The export script then needs to copy them into each round object. That's a small change to the Apps Script, which we can make together.

### Pictures and clips on questions and board clues

These go on a trivia item or a Jeopardy clue. All optional.

| Field | Example | What happens |
| --- | --- | --- |
| `image` | `"https://…/photo.jpg"` | Picture on the Big Screen and on phones |
| `gif` | `"https://…/funny.gif"` | Same as `image` |
| `video` | `"https://youtu.be/dQw4w9WgXcQ"` | YouTube clip with the picture showing |
| `audio` | `"https://youtu.be/dQw4w9WgXcQ"` | YouTube clip with the picture **hidden** behind a music visual (for "name that tune") |
| `videoStart` / `videoEnd` | `45` or `"1:05"` | Where the clip starts and stops. Works for `video` and `audio` |
| `zoomLevels` + `pointsByLevel` | `[4, 2, 1]` + `[30, 20, 10]` | Zoomed-in picture: starts at 4× zoom, the host zooms out step by step, points drop |
| `reveal: "blur"` + `blurLevels` + `pointsByLevel` | `[28, 14, 6]` + `[30, 20, 10]` | Blurry picture: bigger numbers are blurrier, the host makes it clearer step by step. Sharp at the reveal |
| `reveal: "invert"` | | Picture in negative colors until the answer reveal |

How YouTube clips work:

- Nothing plays until you press **▶ Play on screen** in the host panel (or **M**). **⏸ Pause** and **⟲ Replay** (back to the start time) sit next to it.
- On a board clue, the clip pauses on its own when someone buzzes in, so the room can hear the answer. Press Play to carry on.
- The clip stops when you leave the clue or reveal the question.
- Sound only plays on the Big Screen. Phones show pictures only, and the host's mini preview shows a still.
- Browsers block sound until someone clicks the page. Click the Big Screen once before the game (a yellow reminder appears at the top until you do).
- Some YouTube videos don't allow embedding. Test each link before game night: the Big Screen shows an error on the clip if it can't play.
- YouTube's rules say the player shouldn't be covered. The music visual on `audio` clips does cover it. That's fine for a private party, but don't use it for a public or paid event. For those, use your own `.mp3` file in `audio` instead.
- `audio` and `video` can also be a plain `.mp3`/`.mp4` link. Those show a normal player with its own controls.

Board tiles with media show a small 📷, 🎬 or 🎵 so players know what's coming. In the Google Sheet, add these as columns on the questions or board tab.

## 6. Firebase rules

The new `database.rules.json` adds two sections:
- `roomSecrets`: the host keys. Only the room's hosts can read them.
- `hostClaims`: approved devices. A device can approve itself only by writing the correct key, and the database checks it.

Scores, grades and room deletion are allowed for the creator **or** an approved device. To publish, open **Firebase console → Realtime Database → Rules**, merge these sections into your existing rules, and click **Publish**.

Until the new rules are published, rooms still work from the device that created them, but host keys can't be saved. Room settings shows a message when that happens.

## 7. Game builder

Open **🛠️ Build a game** on the home page (or go to `#/build`). Your games live in a library in Firebase. Sheets `.json` files still work: use **⬆ Import from Sheets** to bring one in.

### Building a game
- **Library:** start a new game, start from the sample, or import a `.json` file. Each card can host, edit, duplicate, download as `.json`, or delete.
- **Editor:** rounds are on the left. Drag them to change the order. **Game settings** holds the theme, default mode and hold music.
- **Trivia rounds:** add, copy, move and delete questions. Type each accepted answer and press Enter. **Also accept** is for other spellings. Pick a picture, a YouTube video, or music with the picture hidden. Under **Picture style**, pick **Normal**, **Zoomed in** (you zoom out step by step), **Blurry** (you make it clearer step by step) or **Inverted colors** (a color negative until the reveal). Zoomed and blurry pictures have points for each step, and phones show the same effect.
- **Board rounds:** type category names in the top row. Click a square to write its clue, answer, value, Daily Double and picture. Use **＋/− Category** and **＋/− Row** to change the size, and **🌟 Final Jeopardy** to add or remove the final.
- **Draw rounds:** set the drawing time and points, then type things to draw (press Enter after each, or paste a list with one per line). Each player gets one secret prompt, so add at least one per player.
- **Sprint rounds:** list what players must find or make, each with its own time limit. Set the points for 1st, 2nd and 3rd place in the vote.
- **Connections rounds:** four groups of four words. Pick each group's color (Easy, Medium, Tricky, Devious) and how many mistakes players get. The problems list catches a word used in two groups.
- **Live preview:** the right side shows what the Big Screen or a phone will show for whatever you have selected. Clips show as a still picture.
- **Problems list:** missing answers, empty squares and clip links that aren't YouTube are listed under the rounds. Click one to jump to it.
- Everything saves on its own a moment after you stop typing. The pill at the top says **✓ Saved**.

### Hosting a game from the library
- In the builder, click **▶ Host this game**. This makes a new room with the game loaded.
- In a room you already set up, click **📚 From library** in the run of show and pick a game.

### One-time setup (do this before using the library)
Until these steps are done, the builder still works, but games are saved **in this browser only**. After setup, use **☁ Move to library** on each game card to move them over.

1. **Turn on Google sign-in:** Firebase console → **Authentication → Sign-in method → Add new provider → Google → Enable**. Pick your support email and save.
2. **Allow your site:** Authentication → **Settings → Authorized domains → Add domain**. Add your GitHub Pages domain (for example `yourname.github.io`). `localhost` is already on the list.
3. **Publish the new rules:** Realtime Database → **Rules**. Paste in the whole `database.rules.json` file from the repo and click **Publish**. It keeps all the room rules and adds `games`, `userGames`, `sharedWith` and `shareCopies`.
4. On the builder page, click **Sign in with Google**.

Notes:
- **Use a personal Google account**, not a work account. The sign-in only shares your name, email and picture with your own Firebase project, and nothing else.
- Only hosts and builders sign in. **Players still join with just a name and a code**, exactly as before.
- Signing in keeps your rooms. Your device stays the same host, so rooms you set up before signing in are still yours.
- If you sign in on a second computer, the rooms you saved on that computer are claimed again with their host keys.

### Sharing a game
Open a game in the builder and click **👥 Share**. A game must be in your library (not "this browser only") to share it.

**📨 Send a copy:** click **Make a copy link** and send the link to anyone.
- When they open it, they can add **their own copy** to their games. Their copy and yours are separate after that.
- The link shares the game as it was when you made it. Use **↻ New link with latest edits** to share a newer version. That also stops the old link.
- Links stop working after **7 days**, or right away if you click **Turn off link**. Copies people already added stay theirs.

**👥 Edit together:** type a co-host's Google email and click **Add**.
- They open the Game builder, click **Sign in with Google** with that same email, and the game shows up under their games as **Shared with you**.
- You both edit the same game. Changes show up for each other within a second or two. If you change the same thing at the same moment, the last save wins.
- Faces at the top of the editor show who else has the game open, and small faces on a round show who is working on it.
- Co-hosts can edit, host, make copy links and duplicate. Only you (the owner) can add or remove editors or delete the game. A co-host can click **Leave this game** in the Share window.
- Sign in yourself before sharing. If you aren't signed in and you clear this browser, you lose the game.

After this update, **publish `database.rules.json` again** (Realtime Database → Rules → paste the whole file → Publish). The new version makes Firebase itself refuse expired copy links, and lets you turn off a link that a co-host made.
