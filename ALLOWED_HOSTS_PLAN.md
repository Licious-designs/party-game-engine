# Allowed hosts list: plan (not built yet)

This file explains how to limit **who can build games and host rooms** to a list of Google emails that you control. Nothing here is built yet. When you want it, ask Claude to "build the allowed hosts list from ALLOWED_HOSTS_PLAN.md". Say whether you want Option 2 or Option 3, and answer the questions in section 6.

Players are never affected. They always join with just a name and a room code.

---

## 1. The two options

| | Option 2: Allowed hosts page | Option 3: Page + "Request access" |
|---|---|---|
| How people get on the list | You type their email and click **Add** | They sign in and click **Request access**. You click **Approve** |
| What you see | The list, with **Remove** buttons | The list, plus a "Waiting" section with **Approve** / **Decline** |
| Work to build | Medium | Medium, plus a little more |

Option 3 includes everything in Option 2.

---

## 2. One-time setup (you do this once, after it's built)

1. Make sure you're signed in to the app with your Google account at least once.
2. Open **Firebase console → Realtime Database → Data**.
3. At the top level, add an entry named `admins`. Inside it, add one entry:
   - **Key:** your Google email in lower case, with every `.` changed to `,`. Example: `jane.doe@gmail.com` becomes `jane,doe@gmail,com`.
   - **Value:** `true`
4. Publish the updated `database.rules.json` (Realtime Database → **Rules** → paste the whole file → **Publish**).
5. Open the app. A new **🔑 Allowed hosts** link appears on the Your games page, for admins only.

Why do this by hand: your email isn't written in any file in the GitHub repo, so it never becomes public. The rules only check the `admins` entry in the database, and nobody can write that from the app.

To add a second admin later, repeat step 3 with their email.

---

## 3. Using it day to day

### Option 2: Allowed hosts page
- Open **Your games → 🔑 Allowed hosts**.
- **Add someone:** type their Google email and click **Add**. Tell them to open the site and click **Sign in with Google** with that exact email.
- **Remove someone:** click **Remove** next to their email. They can't create new rooms or save new games after that. See section 6 for what happens to rooms they already set up.
- The list shows each email, when it was added, and who added it.

### Option 3: Request access (on top of Option 2)
- Someone not on the list signs in. Instead of the builder, they see "You're not on the host list yet" and a **Request access** button.
- Their request shows up under **Waiting** on your Allowed hosts page, with their name, email and the time.
- Click **Approve** to add them to the list, or **Decline** to remove the request. They see the result the next time they open the page.
- Optional: a small dot on the 🔑 link when requests are waiting.

---

## 4. What changes for everyone

- **Hosts and builders must sign in with Google, including you.** Today you can create a room without signing in. With a list, the database checks your email before it creates a room or saves a game, so a guest account can't create rooms or save games to the library.
- **Players:** no change.
- **Rooms and games that already exist** keep working. The check happens when something new is created.
- **Copy links:** anyone signed in can open one, but only people on the list can add the game to their library.
- **Edit together:** co-hosts you add by email can edit your shared game even if they aren't on the list (recommended). To host a room with it, though, they need to be on the list.
- **Not-signed-in builder mode:** the "this browser only" mode stays, so someone can try the builder. But they can't host from it until they're on the list.

---

## 5. Technical notes (for building it)

### Database layout
```
admins/{emailKey}: true                                       set by hand in the console only
allowedHosts/{emailKey}: { email, addedAt, addedBy }          written by admins
accessRequests/{emailKey}: { email, name, uid, requestedAt }  Option 3 only
```
`emailKey` is the same format the builder already uses for editors: lower case, `.` → `,` (`emailKey()` in `builder.js`, `MYKEY` in `scripts/make-rules.js`).

### Rules (edit `scripts/make-rules.js`, then run `node scripts/make-rules.js` from the project folder to rebuild `database.rules.json`)
- A helper: `ALLOWED = EMAIL_OK && (root.child('allowedHosts/' + MYKEY).exists() || root.child('admins/' + MYKEY).exists())`.
- `admins`: `.read` only your own entry (`auth != null && MYKEY === $ek`). `.write: false`.
- `allowedHosts`: `.read` for admins, plus your own entry, so the app can tell you whether you're on the list. `.write` for admins only. Validate `email`.
- `accessRequests` (Option 3): create or delete your own entry (`MYKEY === $ek`). Admins can read all entries and delete any.
- `rooms/$code/meta`: add `&& ALLOWED` to the create rule.
- `games/$gameId`: add `&& ALLOWED` to the create branch only (`!data.exists() && …`). Owner and editor edits stay as they are.
- `shareCopies`: no change. Making a link needs access to a game, which already needs the list.
- Strict mode (optional, see section 6): also require `ALLOWED` on the room host-write rule (`HOST`), so removed people lose their existing rooms too.

### App changes
- `app.js`:
  - A small `hostAccess()` check: read `allowedHosts/{me}` and `admins/{me}`, and cache the result for the session.
  - Show a clear "not on the host list" message (with **Request access** in Option 3) when creating a room is refused, instead of a raw permission error.
  - Add the `#/admin` route.
- `builder.js`:
  - Today a permission error makes the builder fall back to "this browser only" mode. With a list, show "You're not on the host list" instead.
  - Hide **▶ Host** for people not on the list.
  - Add the 🔑 link for admins.
- New admin page, either `admin.js` or a section in `builder.js`:
  - The list with Add and Remove.
  - The Waiting section (Option 3).
- Update `HOSTING_GUIDE.md` with sections 2 to 4 above.

### Test checklist
1. Admin (you): can open the Allowed hosts page, add an email and remove it.
2. An account on the list: can sign in, build, save to the library and host a room.
3. An account not on the list:
   - can't create a room, and sees a friendly message
   - can't save a game to the library
   - can still join a room as a player
4. Option 3: request → shows up as waiting → Approve → can host. Also: request → Decline → the request is gone.
5. Remove an account that has a room: check the room behaves the way you chose in section 6.
6. Players join rooms without signing in, as before.
7. Try writing `allowedHosts` and `admins` directly while not an admin. Both should be refused.

---

## 6. Decide these before building

1. **Option 2 or 3?**
2. **When you remove someone, what happens to rooms they already set up?**
   - Keep working (recommended): they can finish a game night they planned, but can't make new rooms.
   - Stop working right away (strict mode).
3. **Should Edit together co-hosts need to be on the list just to edit?** Recommended: no. The game owner chose them.
4. **Should a not-signed-in visitor still see the builder in "this browser only" mode?** Recommended: yes, so people can try it out.
