// ==========================================================
// GAME BUILDER (#/build)
// Library of games saved in Firebase, plus an editor with a live preview.
//   games/{id}/meta        { ownerUid, ownerName, title, cover, createdAt, updatedAt, updatedBy }
//   games/{id}/cartridge   the same cartridge format the Sheets export makes
//   games/{id}/editors     { "<email key>": { email, addedAt } }   co-editors ("Edit together")
//   games/{id}/presence    { uid: { name, photo, rid, where, at } } who has it open
//   shareCopies/{code}     a snapshot for a "Send a copy" link, readable until expiresAt (7 days)
//   userGames/{uid}/{id}   index of the games you own
//   sharedWith/{emailKey}/{id}  index of games shared with you
// If the database rules for the library aren't published yet, games are kept
// in this browser (localStorage) so the builder still works.
// Everything it needs from app.js arrives in `ctx` (see builderCtx in app.js).
// ==========================================================

import { ref, get, set, update, remove, push, onValue, onDisconnect, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const LOCAL_KEY = "pge_local_games";
const ROUND_ICONS = { trivia: "🧠", jeopardy: "🎯", draw: "🎨", sprint: "🏃", connections: "🧩" };
const CONN = { 1: ["#F2B93B", "#0E3B2B", "Easy"], 2: ["#2E9E6B", "#FFF4DC", "Medium"], 3: ["#3B82F6", "#FFFFFF", "Tricky"], 4: ["#9333EA", "#FFFFFF", "Devious"] };

export const emailKey = (email) => String(email || "").toLowerCase().split(".").join(",");
const uid8 = () => Math.random().toString(36).slice(2, 8);
const ytId = (u) => { const m = String(u || "").match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/); return m ? m[1] : null; };
const isMediaFile = (u, kind) => kind === "video" ? /\.(mp4|webm|mov)(\?|#|$)/i.test(u) : /\.(mp3|m4a|ogg|wav|aac)(\?|#|$)/i.test(u);
const clone = (o) => JSON.parse(JSON.stringify(o ?? null));

// ---------- storage ----------
function localGames() { try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || "{}"); } catch (e) { return {}; } }
function saveLocalGames(all) { localStorage.setItem(LOCAL_KEY, JSON.stringify(all)); }
const isPermErr = (e) => /permission|denied/i.test(String(e && (e.code || e.message)));

let cloudOk = null; // null = unknown, true/false after the first library read

export async function listLibrary(ctx) {
  const { db, user } = ctx;
  const out = [];
  try {
    const own = await get(ref(db, `userGames/${user.uid}`));
    cloudOk = true;
    const ids = Object.keys(own.val() || {}).map(id => ({ id, role: "owner" }));
    if (user.email && ctx.isGoogleUser()) {
      try {
        const sh = await get(ref(db, `sharedWith/${emailKey(user.email)}`));
        Object.keys(sh.val() || {}).forEach(id => { if (!ids.some(x => x.id === id)) ids.push({ id, role: "editor" }); });
      } catch (e) { /* email not verified yet */ }
    }
    const metas = await Promise.all(ids.map(async x => {
      try { const m = await get(ref(db, `games/${x.id}/meta`)); return m.exists() ? { ...x, ...m.val() } : null; }
      catch (e) { return null; }
    }));
    metas.filter(Boolean).forEach(m => out.push({ ...m, where: "cloud" }));
  } catch (e) {
    if (!isPermErr(e)) throw e;
    cloudOk = false;
  }
  Object.entries(localGames()).forEach(([id, g]) => out.push({ id, ...g.meta, role: "owner", where: "local" }));
  return out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function getGame(ctx, id) {
  const local = localGames()[id];
  if (local) return { id, where: "local", ...clone(local) };
  const s = await get(ref(ctx.db, `games/${id}`));
  return s.exists() ? { id, where: "cloud", ...s.val() } : null;
}

async function createGame(ctx, cartridge, { cover } = {}) {
  const { db, user } = ctx;
  const cart = normalizeCartridge(cartridge);
  const meta = { ownerUid: user.uid, ownerName: user.displayName || "", title: cart.title, cover: cover || cart.cover || "🎲", createdAt: Date.now(), updatedAt: Date.now() };
  if (cloudOk !== false) {
    const id = push(ref(db, "games")).key;
    try {
      await set(ref(db, `games/${id}`), { meta: { ...meta, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, cartridge: cart });
      await set(ref(db, `userGames/${user.uid}/${id}`), { addedAt: serverTimestamp() });
      cloudOk = true;
      return id;
    } catch (e) { if (!isPermErr(e)) throw e; cloudOk = false; }
  }
  const id = "local_" + Date.now().toString(36) + uid8();
  const all = localGames(); all[id] = { meta, cartridge: cart }; saveLocalGames(all);
  return id;
}

async function deleteGame(ctx, g) {
  if (g.where === "local") { const all = localGames(); delete all[g.id]; saveLocalGames(all); return; }
  const full = await get(ref(ctx.db, `games/${g.id}/editors`));
  const upd = { [`games/${g.id}`]: null, [`userGames/${ctx.user.uid}/${g.id}`]: null };
  Object.keys(full.val() || {}).forEach(ek => { upd[`sharedWith/${ek}/${g.id}`] = null; });
  await update(ref(ctx.db), upd);
}

// ---------- cartridge helpers ----------
// Firebase drops empty arrays and may turn arrays into objects, so tidy up on load.
const arr = (v) => Array.isArray(v) ? v.filter(x => x !== null && x !== undefined) : (v && typeof v === "object" ? Object.values(v) : []);

export function normalizeCartridge(c) {
  const cart = clone(c) || {};
  cart.title = cart.title || "Untitled game";
  cart.rounds = cart.rounds && typeof cart.rounds === "object" ? cart.rounds : {};
  cart.playlist = arr(cart.playlist).filter(id => cart.rounds[id]);
  Object.keys(cart.rounds).forEach(id => { if (!cart.playlist.includes(id)) cart.playlist.push(id); });
  const seen = new Set();
  Object.values(cart.rounds).forEach(r => {
    if (Array.isArray(r.rules) || (r.rules && typeof r.rules === "object")) r.rules = arr(r.rules);
    if (r.type === "trivia") {
      r.items = arr(r.items).map(it => {
        it.answers = arr(it.answers); it.aliases = arr(it.aliases);
        const numArr = (v) => (typeof v === "string" ? v.split(/[,\s]+/).filter(Boolean) : arr(v)).map(Number).filter(n => Number.isFinite(n));
        if (it.zoomLevels) it.zoomLevels = numArr(it.zoomLevels);
        if (it.pointsByLevel) it.pointsByLevel = numArr(it.pointsByLevel);
        if (it.blurLevels) it.blurLevels = numArr(it.blurLevels);
        if (!it.id || seen.has(it.id)) it.id = "q" + uid8();
        seen.add(it.id);
        return it;
      });
    }
    if (r.type === "jeopardy") {
      r.columns = arr(r.columns).map(col => ({ ...col, category: col.category || "", clues: arr(col.clues) }));
    }
    if (r.type === "draw") r.prompts = arr(r.prompts);
    if (r.type === "sprint") r.sprints = arr(r.sprints);
    if (r.type === "connections") r.groups = arr(r.groups).map(g => ({ ...g, items: arr(g.items) }));
  });
  return cart;
}

function cleanForSave(cart) {
  return JSON.parse(JSON.stringify(cart, (k, v) => (k.startsWith("_") ? undefined : v)));
}

function blankRound(type) {
  const base = { type, title: "", icon: ROUND_ICONS[type], familySafe: true };
  if (type === "trivia") return { ...base, items: [blankItem()] };
  if (type === "jeopardy") return { ...base, columns: Array.from({ length: 5 }, () => ({ category: "", clues: [100, 200, 300, 400, 500].map(v => ({ value: v, clue: "", answer: "" })) })), final: { category: "", clue: "", answer: "" } };
  if (type === "draw") return { ...base, drawSeconds: 90, prompts: ["Snowman", "Reindeer", "Gingerbread house"] };
  if (type === "sprint") return { ...base, sprints: [{ prompt: "Bring back something red!", seconds: 60 }], votePoints: [30, 20, 10] };
  return { ...base, mistakesAllowed: 4, groups: [1, 2, 3, 4].map(d => ({ name: "", items: ["", "", "", ""], difficulty: d })) };
}
function blankItem() { return { id: "q" + uid8(), prompt: "", answers: [], aliases: [], points: 10, seconds: 30, familySafe: true }; }

// Problems a host would hit on game night. warn = allowed, but worth a look.
export function roundIssues(r) {
  const out = [];
  const add = (msg, jump = {}, warn = false) => out.push({ msg, jump, warn });
  if (!String(r.title || "").trim()) add("Round has no title");
  const mediaBad = (o) => ["video", "audio"].some(k => o[k] && !ytId(o[k]) && !isMediaFile(o[k], k));
  if (r.type === "trivia") {
    if (!r.items.length) add("No questions yet");
    r.items.forEach((q, i) => {
      if (!String(q.prompt || "").trim() && !q.image && !q.gif && !q.video && !q.audio) add(`Q${i + 1}: no question text or picture`, { item: i });
      if (!q.answers.length) add(`Q${i + 1}: no answer`, { item: i });
      if (mediaBad(q)) add(`Q${i + 1}: clip link isn't YouTube or a media file`, { item: i });
      if (q.zoomLevels && !q.image && !q.gif) add(`Q${i + 1}: zoom needs a picture`, { item: i });
      if ((q.reveal === "blur" || q.reveal === "invert") && !q.image && !q.gif) add(`Q${i + 1}: ${q.reveal === "blur" ? "blurry" : "inverted"} style needs a picture`, { item: i });
      const steps = q.reveal === "blur" ? (q.blurLevels || []).length : (q.zoomLevels || []).length;
      if (steps > 1 && (q.pointsByLevel || []).length !== steps) add(`Q${i + 1}: needs one points value per step`, { item: i });
    });
  }
  if (r.type === "jeopardy") {
    if (!r.columns.length) add("The board has no categories");
    r.columns.forEach((c, ci) => {
      const firstActive = c.clues.findIndex(cl => cl && !cl.deleted);
      if (!String(c.category || "").trim()) add(`Column ${ci + 1}: no category`, firstActive >= 0 ? { cell: [ci, firstActive] } : { view: "board" });
      c.clues.forEach((cl, ri) => {
        if (!cl || cl.deleted) return;
        if (!String(cl.clue || "").trim() || !String(cl.answer || "").trim()) add(`${c.category || "Column " + (ci + 1)} $${cl.value}: ${!String(cl.clue || "").trim() ? "no clue" : "no answer"}`, { cell: [ci, ri] });
        if (mediaBad(cl)) add(`${c.category || "Column " + (ci + 1)} $${cl.value}: clip link isn't YouTube or a media file`, { cell: [ci, ri] });
      });
    });
    if (r.final && !String(r.final.clue || "").trim()) add("Final Jeopardy has no clue", { cell: "final" }, true);
  }
  const C = { view: "content" };
  if (r.type === "draw" && r.prompts.filter(Boolean).length < 3) add("Add at least 3 things to draw", C, true);
  if (r.type === "sprint") {
    if (!r.sprints.length) add("No sprints yet", C);
    r.sprints.forEach((sp, i) => { if (!String(sp.prompt || "").trim()) add(`Sprint ${i + 1}: nothing to find`, { view: "content", item: i }); });
  }
  if (r.type === "connections") {
    if (r.groups.length !== 4) add(`Needs 4 groups (has ${r.groups.length})`, C);
    const ds = r.groups.map((g, i) => Number(g.difficulty) || i + 1);
    if (new Set(ds).size < ds.length) add("Two groups share a color, so players can't tell them apart when solved", C, true);
    const seen = {};
    r.groups.forEach((g, i) => {
      if (!String(g.name || "").trim()) add(`Group ${i + 1}: no name`, C);
      const n = g.items.filter(w => String(w).trim()).length; if (n !== 4) add(`Group ${i + 1}: ${n} of 4 words`, C);
      g.items.forEach(w => { const k = String(w || "").trim().toLowerCase(); if (!k) return; if (seen[k] !== undefined && seen[k] !== i) add(`“${String(w).trim()}” is in two groups`, C); seen[k] = i; });
    });
  }
  return out;
}

// ==========================================================
// ROUTE
// ==========================================================
export function renderBuilder(ctx, params) {
  const id = params && params.get("game");
  const copy = params && params.get("copy");
  if (copy) renderCopyLanding(ctx, copy);
  else if (id) renderEditor(ctx, id); else renderLibrary(ctx);
}

// Someone opened a "Send a copy" link.
async function renderCopyLanding(ctx, code) {
  const { appEl, db, escapeHtml: esc } = ctx;
  appEl.className = "container";
  appEl.innerHTML = `<div class="boot-loader"><div class="boot-spinner"></div><p class="muted">Opening the link…</p></div>`;
  const token = ctx.routeSeq;
  let c = null;
  try { const snap = await get(ref(db, `shareCopies/${code}`)); c = snap.exists() ? snap.val() : null; }
  catch (e) { if (!isPermErr(e)) { appEl.innerHTML = `<p class="error-msg" style="display: block;">Couldn't open the link: ${esc(e.message)}</p>`; return; } }
  if (token !== ctx.routeSeq) return;
  if (!c || !c.cartridge || (c.expiresAt || 0) < Date.now()) {
    appEl.innerHTML = `<div class="card" style="max-width: 480px; margin: 10vh auto; text-align: center;"><div style="font-size: 2.4rem;">⌛</div><h2>This link has expired or was turned off</h2><p class="muted">Copy links work for 7 days, and the sender can turn them off sooner. Ask them for a new one.</p><a class="btn btn-gold" href="#/build" style="margin-top: 12px;">Go to your games</a></div>`;
    return;
  }
  const cart = normalizeCartridge(c.cartridge);
  const counts = {};
  cart.playlist.forEach(id => { const t = cart.rounds[id].type; counts[t] = (counts[t] || 0) + 1; });
  const what = Object.entries(counts).map(([t, n]) => `${n} ${((ctx.ROUND_TYPES[t] || {}).label || t)}`).join(" · ");
  const already = sessionStorage.getItem(`pge_copied_${code}`);
  appEl.innerHTML = `
    <div class="card" style="max-width: 520px; margin: 8vh auto; text-align: center;">
      <div class="kicker">A game was shared with you</div>
      <div style="font-size: 3rem; margin-top: 8px;">${esc(c.cover || "🎲")}</div>
      <h2 class="display" style="font-size: 1.8rem;">${esc(c.title || cart.title)}</h2>
      <p class="muted">${c.fromName ? `From ${esc(c.fromName)} · ` : ""}${ctx.plural(cart.playlist.length, "round")}${what ? ` (${esc(what)})` : ""}</p>
      <p class="small" style="margin-top: 12px;">Adding it makes <b>your own copy</b>. Change it however you like: the sender's game isn't affected.</p>
      <div class="row" style="justify-content: center; margin-top: 14px;">
        <button class="btn btn-gold" id="cpAdd">${already ? "Add another copy" : "＋ Add to my games"}</button>
        <a class="btn btn-ghost" href="#/build">Not now</a>
      </div>
      ${ctx.isGoogleUser() ? "" : `<p class="hint" style="margin-top: 12px;">Tip: sign in with Google on the Your games page so your games follow you to other computers.</p>`}
    </div>`;
  document.getElementById("cpAdd").onclick = async (e) => {
    e.currentTarget.disabled = true;
    try {
      const id = await createGame(ctx, { ...cart, title: cart.title }, { cover: c.cover });
      sessionStorage.setItem(`pge_copied_${code}`, "1");
      ctx.toast("Added to your games");
      window.location.hash = `#/build?game=${encodeURIComponent(id)}`;
    } catch (err) { e.currentTarget.disabled = false; ctx.toast(`Couldn't add it: ${err.message}`); }
  };
}

function signInCard(ctx) {
  const u = ctx.user, esc = ctx.escapeHtml;
  if (ctx.isGoogleUser()) {
    return `<div class="card bld-signin"><span class="bld-av">${u.photoURL ? `<img src="${esc(u.photoURL)}" alt="" referrerpolicy="no-referrer" />` : esc((u.displayName || u.email || "?")[0])}</span>
      <div><b>${esc(u.displayName || "Signed in")}</b><div class="muted small">${esc(u.email || "")} · your library follows you to any computer</div></div>
      <button class="btn btn-ghost btn-sm" id="bldSignOut" style="margin-left: auto;">Sign out</button></div>`;
  }
  return `<div class="card bld-signin warn"><span class="bld-av">?</span>
    <div><b>Not signed in</b><div class="muted small">Your games are tied to this browser. Sign in with a <b>personal</b> Google account so they follow you to other computers and you can share them. Players never sign in.</div></div>
    <button class="btn btn-gold btn-sm" id="bldSignIn" style="margin-left: auto;">Sign in with Google</button></div>`;
}

function wireSignIn(ctx, after) {
  const si = document.getElementById("bldSignIn");
  if (si) si.onclick = async () => {
    si.disabled = true; si.textContent = "Opening Google…";
    try { if (await ctx.signInWithGoogle()) { ctx.toast("Signed in. Your rooms and games are still here."); } }
    catch (e) { ctx.toast(`Couldn't sign in: ${e.message}`); }
    after();
  };
  const so = document.getElementById("bldSignOut");
  if (so) so.onclick = async () => {
    if (!confirm("Sign out of Google on this browser? Rooms you saved here stay open to you with their host keys.")) return;
    await ctx.signOutGoogle();
  };
}

// ==========================================================
// LIBRARY
// ==========================================================
function renderLibrary(ctx) {
  const { appEl, escapeHtml: esc } = ctx;
  appEl.className = "container wide";
  appEl.innerHTML = `
    <div class="bld-lib">
      <div class="home-hero" style="margin: 2vh 0 0; text-align: left;">
        <div class="kicker">Game builder</div>
        <h1 class="display grad-text" style="font-size: 2.6rem;">Your games</h1>
        <p class="muted">Write rounds here with a live preview, then host them in any room. <a href="#/host">Your rooms →</a></p>
      </div>
      ${signInCard(ctx)}
      <div id="bldCloudNote"></div>
      <div class="row between" style="margin-top: 6px;">
        <div class="muted small" id="bldCount"></div>
        <div class="row">
          <label class="btn btn-ghost btn-sm" style="cursor: pointer;">⬆ Import from Sheets (.json)<input type="file" id="bldImport" accept=".json" hidden /></label>
          <button class="btn btn-ghost btn-sm" id="bldFromSample">Start from the sample</button>
          <button class="btn btn-gold btn-sm" id="bldNew">＋ New game</button>
        </div>
      </div>
      <div class="bld-grid" id="bldGrid"><p class="muted">Loading…</p></div>
    </div>`;
  wireSignIn(ctx, () => renderLibrary(ctx));

  const open = (id) => { window.location.hash = `#/build?game=${encodeURIComponent(id)}`; };
  document.getElementById("bldNew").onclick = async () => {
    const t = prompt("Name your game", "Game night");
    if (t === null) return;
    open(await createGame(ctx, { title: t.trim() || "Game night", playlist: [], rounds: {} }));
  };
  document.getElementById("bldFromSample").onclick = async () => {
    open(await createGame(ctx, { ...clone(ctx.SAMPLE_CARTRIDGE), title: `${ctx.SAMPLE_CARTRIDGE.title} (my copy)` }, { cover: "🎄" }));
  };
  document.getElementById("bldImport").onchange = (e) => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        const errs = ctx.validateCartridge(data);
        if (errs.length) { ctx.toast(`That file has problems: ${errs[0]}`); return; }
        open(await createGame(ctx, data));
      } catch (err) { ctx.toast(`Not a valid .json file: ${err.message}`); }
    };
    reader.readAsText(file);
  };

  listLibrary(ctx).then(games => {
    const note = document.getElementById("bldCloudNote");
    if (cloudOk === false) note.innerHTML = `<div class="error-msg" style="display: block;">The database rules for the game library aren't published yet, so games are saved <b>in this browser only</b>. Publish <code>database.rules.json</code> (see HOSTING_GUIDE.md), then use <b>☁ Move to library</b> on each game.</div>`;
    document.getElementById("bldCount").textContent = ctx.plural(games.length, "game");
    const grid = document.getElementById("bldGrid");
    grid.innerHTML = games.map(g => `
      <div class="bld-card" data-id="${esc(g.id)}">
        <div class="row between"><span class="bld-cover">${esc(g.cover || "🎲")}</span>
          ${g.where === "local" ? `<span class="pill warn">This browser only</span>` : g.role === "editor" ? `<span class="pill">Shared with you</span>` : ""}</div>
        <h3>${esc(g.title || "Untitled game")}</h3>
        <div class="muted small">${g.updatedAt ? `Edited ${new Date(g.updatedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}</div>
        <div class="bld-acts">
          <button class="btn btn-gold btn-sm" data-act="host">▶ Host</button>
          <button class="btn btn-sm" data-act="edit">✏️ Edit</button>
          <button class="btn btn-ghost btn-sm" data-act="dup">⧉ Duplicate</button>
          <button class="btn btn-ghost btn-sm" data-act="json" title="Download as .json">⬇</button>
          ${g.where === "local" && cloudOk ? `<button class="btn btn-ghost btn-sm" data-act="move">☁ Move to library</button>` : ""}
          ${g.role === "owner" ? `<button class="btn btn-ghost btn-sm" data-act="del" title="Delete">🗑️</button>` : ""}
        </div>
      </div>`).join("") + `<div class="bld-card bld-new" id="bldNewCard"><div><div style="font-size: 2rem;">＋</div><b>New game</b></div></div>`;
    document.getElementById("bldNewCard").onclick = () => document.getElementById("bldNew").click();
    grid.querySelectorAll(".bld-card[data-id]").forEach(card => {
      const g = games.find(x => x.id === card.dataset.id);
      card.querySelectorAll("[data-act]").forEach(b => b.onclick = async (ev) => {
        ev.stopPropagation();
        const act = b.dataset.act;
        if (act === "edit") return open(g.id);
        const full = await getGame(ctx, g.id);
        if (!full) { ctx.toast("That game couldn't be opened."); return; }
        if (act === "host") return hostGame(ctx, full.cartridge, b);
        if (act === "dup") { await createGame(ctx, { ...full.cartridge, title: `${full.cartridge.title} (copy)` }, { cover: g.cover }); ctx.toast("Copy made"); return renderLibrary(ctx); }
        if (act === "json") return downloadJson(full.cartridge);
        if (act === "move") {
          const newId = await createGame(ctx, full.cartridge, { cover: g.cover });
          if (!String(newId).startsWith("local_")) { const all = localGames(); delete all[g.id]; saveLocalGames(all); ctx.toast("Moved to your library"); }
          return renderLibrary(ctx);
        }
        if (act === "del") {
          if (!confirm(`Delete “${g.title}”? This can't be undone. Rooms that already loaded it keep their copy.`)) return;
          try { await deleteGame(ctx, g); ctx.toast("Game deleted"); } catch (e) { ctx.toast(`Couldn't delete: ${e.message}`); }
          return renderLibrary(ctx);
        }
      });
      card.onclick = () => open(g.id);
    });
  }).catch(e => { document.getElementById("bldGrid").innerHTML = `<p class="error-msg" style="display: block;">Couldn't load your games: ${esc(e.message)}</p>`; });
}

function downloadJson(cart) {
  const blob = new Blob([JSON.stringify(cleanForSave(cart), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${String(cart.title || "game").replace(/[^\w\- ]+/g, "").trim() || "game"}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

async function hostGame(ctx, cart, btn) {
  const problems = cart.playlist.reduce((n, id) => n + roundIssues(cart.rounds[id]).filter(x => !x.warn).length, 0);
  if (!cart.playlist.length) { ctx.toast("Add a round first."); return; }
  if (problems && !confirm(`This game has ${ctx.plural(problems, "problem")} (see the list in the editor). Host it anyway?`)) return;
  if (btn) { btn.disabled = true; btn.textContent = "Making room…"; }
  try {
    const code = await ctx.createRoom(cart.title);
    await ctx.loadCartridgeIntoRoom(code, cleanForSave(cart));
    window.location.hash = `#/host?room=${code}`;
  } catch (e) {
    if (btn) { btn.disabled = false; btn.textContent = "▶ Host"; }
    ctx.toast(`Couldn't start a room: ${e.message}`);
  }
}

// ==========================================================
// EDITOR
// ==========================================================
function renderEditor(ctx, gameId) {
  const { appEl, db, escapeHtml: esc } = ctx;
  appEl.className = "container wide";
  appEl.innerHTML = `<div class="boot-loader"><div class="boot-spinner"></div><p class="muted">Opening game…</p></div>`;
  const token = ctx.routeSeq;

  let game = null;          // { id, where, meta, cartridge }
  let cart = null;          // working copy
  let sel = { rid: null, item: 0, cell: null, view: "card", pv: "screen", mode: "friends" };
  let saveTimer = null, dirty = false, lastSavedJson = "", pendingRemote = null, unsub = null;
  let previewFrame = null, previewReady = false;

  const round = () => (sel.rid && cart.rounds[sel.rid]) || null;

  getGame(ctx, gameId).then(g => {
    if (token !== ctx.routeSeq) return;
    if (!g) {
      appEl.innerHTML = `<div class="card" style="max-width: 480px; margin: 10vh auto; text-align: center;"><h2>Game not found</h2><p class="muted">It may have been deleted, or it isn't shared with you.</p><a class="btn btn-gold" href="#/build" style="margin-top: 12px;">Back to your games</a></div>`;
      return;
    }
    game = g;
    cart = normalizeCartridge(g.cartridge);
    lastSavedJson = JSON.stringify(cleanForSave(cart));
    sel.rid = cart.playlist[0] || null;
    sel.mode = cart.defaultMode || "friends";
    sel.view = sel.rid ? (cart.rounds[sel.rid].type === "trivia" ? "item" : "card") : "game";
    if (!sel.rid) sel.view = "game";
    drawShell();
    if (g.where === "cloud") {
      unsub = onValue(ref(db, `games/${gameId}/cartridge`), (snap) => {
        if (!snap.exists()) return;
        const json = JSON.stringify(cleanForSave(normalizeCartridge(snap.val())));
        if (json === lastSavedJson) return;
        if (dirty) return; // our own unsaved edits win; last save wins
        pendingRemote = json;
        applyRemote();
      }, () => {
        if (token !== ctx.routeSeq) return;
        setSaveState("bad", "No access");
        ctx.toast("You no longer have access to this game. The owner may have removed you.");
      });
      window.addEventListener("hashchange", () => unsub && unsub(), { once: true });
      startCloudExtras();
    }
  }).catch(e => { appEl.innerHTML = `<p class="error-msg" style="display: block;">Couldn't open the game: ${esc(e.message)}</p>`; });

  function applyRemote() {
    if (!pendingRemote) return;
    const a = document.activeElement;
    if (a && document.getElementById("bldForm") && document.getElementById("bldForm").contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return; // wait until they stop typing
    cart = normalizeCartridge(JSON.parse(pendingRemote));
    lastSavedJson = pendingRemote; pendingRemote = null;
    if (sel.rid && !cart.rounds[sel.rid]) { sel.rid = cart.playlist[0] || null; sel.view = sel.rid ? "card" : "game"; }
    drawAll();
    setSaveState("ok", "✓ Updated by a co-editor");
  }

  // ==========================================================
  // SHARING: "Send a copy" links, "Edit together" by Google email, and who's here
  // ==========================================================
  const isOwner = () => !!(game && game.meta && game.meta.ownerUid === ctx.user.uid);
  const myName = () => ctx.user.displayName || (ctx.user.email ? ctx.user.email.split("@")[0] : "Host");
  let editors = {}, others = [], presTimer = null, lastPresRid = undefined;

  function startCloudExtras() {
    const id = game.id;
    const offs = [];
    offs.push(onValue(ref(db, `games/${id}/meta`), (s) => { if (s.exists()) { game.meta = s.val(); refreshShareModal(); } }, () => {}));
    offs.push(onValue(ref(db, `games/${id}/editors`), (s) => { editors = s.val() || {}; refreshShareModal(); drawWho(); }, () => {}));
    offs.push(onValue(ref(db, `games/${id}/presence`), (s) => {
      const cutoff = Date.now() - 120000;
      others = Object.entries(s.val() || {}).filter(([u, p]) => u !== ctx.user.uid && p && (p.at || 0) > cutoff).map(([u, p]) => ({ uid: u, ...p }));
      drawWho(); drawRounds();
    }, () => {}));
    // Presence: who has this game open, and which round they're on.
    const me = ref(db, `games/${id}/presence/${ctx.user.uid}`);
    onDisconnect(me).remove().catch(() => {});
    notePresence(true);
    presTimer = setInterval(() => notePresence(true), 30000);
    window.addEventListener("hashchange", () => {
      offs.forEach(f => f && f());
      clearInterval(presTimer);
      remove(me).catch(() => {});
      onDisconnect(me).cancel().catch(() => {});
      closeShare();
    }, { once: true });
  }

  function notePresence(force = false) {
    if (!game || game.where !== "cloud") return;
    const rid = sel.view === "game" ? "" : (sel.rid || "");
    if (!force && rid === lastPresRid) return;
    lastPresRid = rid;
    set(ref(db, `games/${game.id}/presence/${ctx.user.uid}`), {
      name: myName(), photo: ctx.user.photoURL || "", rid,
      where: rid && cart.rounds[rid] ? (cart.rounds[rid].title || "Untitled round") : "Game settings",
      at: serverTimestamp()
    }).catch(() => {});
  }

  function avHtml(p) {
    const initial = esc(String(p.name || "?").trim()[0] || "?").toUpperCase();
    return `<span class="bld-av sm" title="${esc(p.name || "Someone")} · ${esc(p.where || "")}">${p.photo ? `<img src="${esc(p.photo)}" alt="" referrerpolicy="no-referrer" />` : initial}</span>`;
  }

  function drawWho() {
    const box = document.getElementById("bldWho");
    if (!box) return;
    const n = Object.keys(editors).length;
    box.innerHTML = others.length
      ? `<span class="bld-who" title="Also editing now">${others.slice(0, 4).map(avHtml).join("")}<span class="muted small">${others.length === 1 ? `${esc(others[0].name || "Someone")} is here` : `${others.length} others here`}</span></span>`
      : (n ? `<span class="muted small">👥 ${ctx.plural(n + 1, "editor")}</span>` : "");
  }
  // Used by drawRounds: little avatars on rounds someone else has open.
  const othersOn = (rid) => others.filter(p => p.rid === rid);

  // ---------- the Share window ----------
  let shareEl = null;
  function closeShare() { if (shareEl && document.body.contains(shareEl)) ctx.closeModal(); shareEl = null; }
  function openShare() {
    if (game.where !== "cloud") {
      ctx.openModal({ title: "Share this game", body: `<p>This game is saved <b>in this browser only</b>, so it can't be shared yet.</p><p class="muted">Go back to your games and use <b>☁ Move to library</b> on it first.</p>`, foot: `<button class="btn btn-gold" data-close>OK</button>` });
      return;
    }
    shareEl = ctx.openModal({ title: "Share this game", body: `<div id="shareBody"></div>` });
    shareEl.querySelector(".modal").style.maxWidth = "600px";
    refreshShareModal();
  }
  function shareUrl(code) { return `${location.origin}${location.pathname}#/build?copy=${code}`; }

  function refreshShareModal() {
    const body = shareEl && document.body.contains(shareEl) && shareEl.querySelector("#shareBody");
    if (!body) return;
    const typing = body.contains(document.activeElement) && document.activeElement.tagName === "INPUT";
    if (typing) return; // don't wipe an email they're typing
    const link = game.meta && game.meta.copyLink;
    const live = link && link.code && link.expiresAt > Date.now();
    const until = live ? new Date(link.expiresAt).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
    const owner = isOwner();
    const google = ctx.isGoogleUser();
    const list = Object.entries(editors).sort((a, b) => String(a[1].email).localeCompare(String(b[1].email)));
    const myKey = ctx.user.email ? emailKey(ctx.user.email) : "";
    body.innerHTML = `
      <div class="bld-share">
        <h4>📨 Send a copy</h4>
        <p class="muted small">They get their own copy of the game as it is now, to change however they like. Your game isn't affected. The link works for 7 days.</p>
        ${live ? `
          <div class="row" style="flex-wrap: nowrap;"><input type="text" readonly value="${esc(shareUrl(link.code))}" id="shLink" /><button class="btn btn-gold btn-sm" id="shCopy">Copy</button></div>
          <p class="muted small" style="margin-top: 6px;">Works until <b>${esc(until)}</b>${link.by ? ` · made by ${esc(link.by)}` : ""}. Copies already made stay theirs after it expires.</p>
          <div class="row" style="margin-top: 6px;"><button class="btn btn-ghost btn-sm" id="shFresh" title="A new link with your latest edits">↻ New link with latest edits</button><button class="btn btn-ghost btn-sm" id="shOff">Turn off link</button></div>`
        : `<button class="btn btn-gold btn-sm" id="shMake">Make a copy link</button>`}
      </div>
      <div class="bld-share">
        <h4>👥 Edit together</h4>
        <p class="muted small">Co-hosts edit this same game with you. They open the Game builder and sign in with Google using the email you add here. Changes show up for everyone within a second or two. If you both change the same thing at the same moment, the last save wins.</p>
        ${owner ? `
          <div class="row" style="flex-wrap: nowrap; margin-top: 6px;"><input type="email" id="shEmail" placeholder="cohost@gmail.com" autocomplete="off" /><button class="btn btn-gold btn-sm" id="shAdd">Add</button></div>
          ${!google ? `<p class="hint" style="margin-top: 6px;">⚠ You aren't signed in. Co-hosts can still edit, but if you clear this browser you lose this game. Sign in on the <a href="#/build">Your games</a> page to keep it safe.</p>` : ""}` : ""}
        <div class="bld-eds">
          <div class="bld-ed-row"><span class="bld-av sm">★</span><span>${owner ? "You" : esc(game.meta.ownerName || "The owner")}</span><span class="pill">Owner</span></div>
          ${list.map(([ek, e]) => `<div class="bld-ed-row"><span class="bld-av sm">${esc(String(e.email || "?")[0].toUpperCase())}</span><span>${esc(e.email)}${ek === myKey ? " (you)" : ""}</span>${owner ? `<button class="btn btn-ghost btn-sm" data-rm="${esc(ek)}">Remove</button>` : `<span class="pill">Editor</span>`}</div>`).join("")}
        </div>
        ${!owner ? `<button class="btn btn-ghost btn-sm" id="shLeave" style="margin-top: 8px;">Leave this game</button>` : ""}
      </div>`;
    const $ = (s) => body.querySelector(s);
    if ($("#shCopy")) $("#shCopy").onclick = () => ctx.copyText(shareUrl(link.code), "Link copied");
    if ($("#shMake")) $("#shMake").onclick = () => makeCopyLink();
    if ($("#shFresh")) $("#shFresh").onclick = () => makeCopyLink();
    if ($("#shOff")) $("#shOff").onclick = () => turnOffLink();
    if ($("#shAdd")) {
      const go = () => addEditor($("#shEmail").value);
      $("#shAdd").onclick = go;
      $("#shEmail").onkeydown = (e) => { if (e.key === "Enter") go(); };
    }
    body.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => removeEditor(b.dataset.rm));
    if ($("#shLeave")) $("#shLeave").onclick = () => leaveGame();
  }

  function newCode() {
    const abc = "abcdefghijkmnpqrstuvwxyz23456789";
    const a = new Uint32Array(12); crypto.getRandomValues(a);
    return Array.from(a, n => abc[n % abc.length]).join("");
  }
  async function makeCopyLink() {
    if (dirty) await save();
    const old = game.meta && game.meta.copyLink;
    const code = newCode();
    const expiresAt = Date.now() + 7 * 24 * 3600 * 1000;
    try {
      await set(ref(db, `shareCopies/${code}`), {
        fromUid: ctx.user.uid, fromName: myName(), gameId: game.id,
        title: String(cart.title || "Untitled game").slice(0, 80), cover: cart.cover || game.meta?.cover || "🎲",
        cartridge: cleanForSave(cart), createdAt: serverTimestamp(), expiresAt
      });
      await set(ref(db, `games/${game.id}/meta/copyLink`), { code, expiresAt, by: myName() });
      if (old && old.code) remove(ref(db, `shareCopies/${old.code}`)).catch(() => {});
      ctx.copyText(shareUrl(code), "Link made and copied");
    } catch (e) { ctx.toast(`Couldn't make a link: ${e.message}`); }
  }
  async function turnOffLink() {
    const link = game.meta && game.meta.copyLink;
    if (!link) return;
    try {
      await remove(ref(db, `shareCopies/${link.code}`));
      await remove(ref(db, `games/${game.id}/meta/copyLink`));
      ctx.toast("Link turned off");
    } catch (e) { ctx.toast(`Couldn't turn it off: ${e.message}`); }
  }
  async function addEditor(raw) {
    const email = String(raw || "").trim().toLowerCase();
    if (!/^[^\s@#$\[\]\/]+@[^\s@#$\[\]\/]+\.[^\s@#$\[\]\/]+$/.test(email)) { ctx.toast("That doesn't look like an email address."); return; }
    if (ctx.user.email && email === ctx.user.email.toLowerCase()) { ctx.toast("That's you. You already own this game."); return; }
    const ek = emailKey(email);
    if (editors[ek]) { ctx.toast("They're already on the list."); return; }
    try {
      await update(ref(db), {
        [`games/${game.id}/editors/${ek}`]: { email, addedAt: serverTimestamp() },
        [`sharedWith/${ek}/${game.id}`]: { title: String(cart.title || "").slice(0, 80), ownerName: myName(), addedAt: serverTimestamp() }
      });
      const inp = shareEl && shareEl.querySelector("#shEmail"); if (inp) { inp.value = ""; inp.blur(); }
      refreshShareModal();
      ctx.toast(`Added ${email}. Tell them to sign in with that Google account.`);
    } catch (e) { ctx.toast(`Couldn't add them: ${e.message}`); }
  }
  async function removeEditor(ek) {
    const e = editors[ek];
    if (!confirm(`Remove ${e ? e.email : "this editor"}? They won't be able to open the game any more.`)) return;
    try { await update(ref(db), { [`games/${game.id}/editors/${ek}`]: null, [`sharedWith/${ek}/${game.id}`]: null }); ctx.toast("Removed"); }
    catch (err) { ctx.toast(`Couldn't remove them: ${err.message}`); }
  }
  async function leaveGame() {
    if (!ctx.user.email) return;
    if (!confirm("Leave this game? It disappears from your games until the owner adds you again.")) return;
    const ek = emailKey(ctx.user.email);
    try {
      if (dirty) await save();
      await update(ref(db), { [`games/${game.id}/editors/${ek}`]: null, [`sharedWith/${ek}/${game.id}`]: null });
      closeShare();
      window.location.hash = "#/build";
    } catch (e) { ctx.toast(`Couldn't leave: ${e.message}`); }
  }

  // ---------- saving ----------
  function setSaveState(kind, text) {
    const el = document.getElementById("bldSave");
    if (el) { el.className = `pill ${kind}`; el.textContent = text; }
  }
  function changed(structural = false) {
    dirty = true;
    setSaveState("warn", "Saving…");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 700);
    if (structural) drawAll(); else { drawRounds(); drawIssues(); sendPreview(); drawTopTitle(); refreshLiveBits(); }
  }
  // Keep the question list and board squares in step while typing, without redrawing the form.
  function refreshLiveBits() {
    const r = round();
    if (!r) return;
    if (r.type === "trivia" && sel.view === "item" && r.items[sel.item]) {
      const t = document.querySelector(`.bld-q[data-q="${sel.item}"] .t`);
      if (t) t.textContent = r.items[sel.item].prompt || "(no question text)";
    }
    if (r.type === "jeopardy" && Array.isArray(sel.cell)) {
      const cl = r.columns[sel.cell[0]] && r.columns[sel.cell[0]].clues[sel.cell[1]];
      const el = document.querySelector(`.bld-jcell[data-cell="${sel.cell.join(",")}"]`);
      if (cl && !cl.deleted && el) {
        el.querySelector(".c").textContent = cl.clue || "Empty square";
        el.querySelector(".v").textContent = `$${cl.value}`;
        el.classList.toggle("empty", !cl.clue || !cl.answer);
      }
    }
  }
  async function save() {
    const data = cleanForSave(cart);
    const json = JSON.stringify(data);
    try {
      if (game.where === "local") {
        const all = localGames();
        all[game.id] = { meta: { ...(all[game.id] || {}).meta, title: cart.title, cover: cart.cover || game.meta?.cover || "🎲", updatedAt: Date.now() }, cartridge: data };
        saveLocalGames(all);
      } else {
        await update(ref(db), {
          [`games/${game.id}/cartridge`]: data,
          [`games/${game.id}/meta/title`]: String(cart.title || "Untitled game").slice(0, 80),
          [`games/${game.id}/meta/cover`]: cart.cover || game.meta?.cover || "🎲",
          [`games/${game.id}/meta/updatedAt`]: serverTimestamp(),
          [`games/${game.id}/meta/updatedBy`]: ctx.user.displayName || ctx.user.email || "Host"
        });
      }
      lastSavedJson = json;
      if (JSON.stringify(cleanForSave(cart)) === json) { dirty = false; setSaveState("ok", "✓ Saved"); }
    } catch (e) {
      setSaveState("bad", "Not saved");
      ctx.toast(`Couldn't save: ${e.message}`);
    }
  }
  window.addEventListener("beforeunload", (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } }, { once: true });

  // ---------- layout ----------
  function drawShell() {
    appEl.innerHTML = `
      <div class="bld-top">
        <a class="btn btn-ghost btn-sm" href="#/build">← Games</a>
        <input type="text" id="bldCover" class="bld-cover-in" maxlength="4" title="Cover emoji" />
        <input type="text" id="bldTitle" class="bld-title" maxlength="80" placeholder="Game name" />
        <span class="pill ok" id="bldSave">✓ Saved</span>
        <span id="bldWho"></span>
        ${game.where === "local" ? `<span class="pill warn" title="Publish the database rules to save to your library">This browser only</span>` : ""}
        <div class="row" style="margin-left: auto;">
          <label class="muted small" for="bldMode">Preview as</label>
          <select id="bldMode" style="width: auto;"><option value="friends">😈 Friends</option><option value="family">👼 Family</option></select>
          <button class="btn btn-ghost btn-sm" id="bldJson">⬇ .json</button>
          <button class="btn btn-sm" id="bldShare">👥 Share</button>
          <button class="btn btn-gold btn-sm" id="bldHost">▶ Host this game</button>
        </div>
      </div>
      <div class="bld-ed">
        <div class="bld-left">
          <div id="bldRounds"></div>
          <div class="bld-add">
            <button class="btn btn-sm" data-add="trivia">＋ 🧠 Trivia</button>
            <button class="btn btn-sm" data-add="jeopardy">＋ 🎯 Board</button>
            <button class="btn btn-ghost btn-sm" data-add="draw">＋ 🎨 Draw</button>
            <button class="btn btn-ghost btn-sm" data-add="sprint">＋ 🏃 Sprint</button>
            <button class="btn btn-ghost btn-sm" data-add="connections" style="grid-column: 1 / -1;">＋ 🧩 Connections</button>
          </div>
          <div id="bldIssues"></div>
        </div>
        <div class="card bld-form" id="bldForm"></div>
        <div class="bld-right">
          <div class="card">
            <div class="row between"><b>Live preview</b><span class="muted small" id="bldPvWhat"></span></div>
            <div class="bld-pvtabs"><button class="btn btn-sm" data-pv="screen">📺 Big Screen</button><button class="btn btn-sm" data-pv="phone">📱 Phone</button></div>
            <div id="bldPv"></div>
            <p class="muted small" id="bldPvNote" style="margin-top: 8px;"></p>
          </div>
        </div>
      </div>`;
    const t = document.getElementById("bldTitle");
    t.oninput = () => { cart.title = t.value; changed(); };
    const c = document.getElementById("bldCover");
    c.oninput = () => { cart.cover = c.value.trim(); changed(); };
    const m = document.getElementById("bldMode");
    m.onchange = () => { sel.mode = m.value; drawAll(); };
    document.getElementById("bldJson").onclick = () => downloadJson(cart);
    document.getElementById("bldShare").onclick = () => openShare();
    document.getElementById("bldHost").onclick = async (e) => { if (dirty) await save(); hostGame(ctx, cart, e.currentTarget); };
    document.querySelectorAll("[data-add]").forEach(b => b.onclick = () => addRound(b.dataset.add));
    document.querySelectorAll("[data-pv]").forEach(b => b.onclick = () => { sel.pv = b.dataset.pv; drawPreview(); });
    // The editor form keeps focus while typing; remote edits wait until you click away.
    document.getElementById("bldForm").addEventListener("focusout", () => setTimeout(applyRemote, 50));
    drawAll();
  }

  function drawTopTitle() {
    const t = document.getElementById("bldTitle"), c = document.getElementById("bldCover");
    if (t && document.activeElement !== t) t.value = cart.title || "";
    if (c && document.activeElement !== c) c.value = cart.cover || game.meta?.cover || "🎲";
    document.title = `Build · ${cart.title || "Game"}`;
  }

  function drawAll() {
    drawTopTitle();
    document.getElementById("bldMode").value = sel.mode;
    drawRounds(); drawIssues(); drawForm(); drawPreview();
    notePresence();
  }

  // ---------- rounds list ----------
  function roundCount(r) {
    if (r.type === "trivia") return ctx.plural(r.items.length, "question");
    if (r.type === "jeopardy") return `${r.columns.length} × ${Math.max(0, ...r.columns.map(c => c.clues.length))}${r.final ? " + Final" : ""}`;
    if (r.type === "draw") return ctx.plural(r.prompts.length, "prompt");
    if (r.type === "sprint") return ctx.plural(r.sprints.length, "sprint");
    return ctx.plural(r.groups.length, "group");
  }
  function drawRounds() {
    const box = document.getElementById("bldRounds");
    const rows = cart.playlist.map((rid, i) => {
      const r = cart.rounds[rid];
      const bad = roundIssues(r).filter(x => !x.warn).length;
      const hidden = sel.mode === "family" && r.familySafe === false;
      return `<div class="bld-rnd ${rid === sel.rid && sel.view !== "game" ? "on" : ""} ${hidden ? "dim" : ""}" draggable="true" data-rid="${esc(rid)}">
        <span class="grip" title="Drag to reorder">⠿</span><span class="ic">${esc(r.icon || ROUND_ICONS[r.type] || "🎲")}</span>
        <div><b>${i + 1}. ${esc(r.title || "Untitled round")}${othersOn(rid).map(p => " " + avHtml(p)).join("")}</b><small>${esc((ctx.ROUND_TYPES[r.type] || {}).label || r.type)} · ${roundCount(r)}${r.familySafe === false ? " · 😈" : ""}${hidden ? " · hidden in Family" : ""}</small></div>
        ${bad ? `<span class="pill bad">${bad}</span>` : `<span class="pill ok">✓</span>`}
      </div>`;
    }).join("");
    box.innerHTML = `<div class="bld-rnd bld-gameset ${sel.view === "game" ? "on" : ""}" data-game="1"><span></span><span class="ic">⚙️</span><div><b>Game settings</b><small>Name, theme, mode, music</small></div><span></span></div>${rows || `<p class="muted small" style="margin: 8px 4px;">No rounds yet. Add one below.</p>`}`;
    box.querySelector("[data-game]").onclick = () => { sel.view = "game"; drawAll(); };
    box.querySelectorAll(".bld-rnd[data-rid]").forEach(el => {
      el.onclick = () => {
        sel.rid = el.dataset.rid; sel.item = 0; sel.cell = null;
        sel.view = cart.rounds[sel.rid].type === "trivia" ? "item" : "card";
        drawAll();
      };
      el.ondragstart = (e) => { el.classList.add("dragging"); e.dataTransfer.setData("text/plain", el.dataset.rid); };
      el.ondragend = () => el.classList.remove("dragging");
      el.ondragover = (e) => e.preventDefault();
      el.ondrop = (e) => {
        e.preventDefault();
        const from = cart.playlist.indexOf(e.dataTransfer.getData("text/plain"));
        const to = cart.playlist.indexOf(el.dataset.rid);
        if (from < 0 || to < 0 || from === to) return;
        const [mv] = cart.playlist.splice(from, 1); cart.playlist.splice(to, 0, mv);
        changed(true);
      };
    });
  }

  function drawIssues() {
    const box = document.getElementById("bldIssues");
    const r = round();
    if (!r || sel.view === "game") {
      const total = cart.playlist.reduce((n, id) => n + roundIssues(cart.rounds[id]).filter(x => !x.warn).length, 0);
      box.innerHTML = `<p class="muted small" style="margin: 10px 4px;">${total ? `⚠ ${ctx.plural(total, "problem")} across the game. Pick a round to see them.` : "✓ No problems found"}</p>`;
      return;
    }
    const iss = roundIssues(r);
    box.innerHTML = iss.length
      ? `<p class="muted small" style="margin: 10px 4px 4px;">Problems in this round</p>${iss.map((x, i) => `<div class="bld-issue ${x.warn ? "warn" : ""}" data-i="${i}">${x.warn ? "⚠" : "✕"} ${esc(x.msg)}</div>`).join("")}`
      : `<p class="muted small" style="margin: 10px 4px;">✓ No problems in this round</p>`;
    box.querySelectorAll(".bld-issue").forEach(el => el.onclick = () => {
      const j = iss[Number(el.dataset.i)].jump;
      if (j.item !== undefined) sel.item = j.item;
      if (j.cell !== undefined) sel.cell = j.cell;
      sel.view = j.view || (j.item !== undefined ? "item" : j.cell !== undefined ? "cell" : "card");
      drawAll();
    });
  }

  function addRound(type) {
    let rid = type;
    while (cart.rounds[rid]) rid = `${type}_${uid8()}`;
    cart.rounds[rid] = blankRound(type);
    cart.playlist.push(rid);
    sel = { ...sel, rid, item: 0, cell: null, view: "card" };
    changed(true);
    setTimeout(() => { const t = document.querySelector('[data-f="title"]'); if (t) t.focus(); }, 30);
  }

  // ---------- form helpers ----------
  const val = (v) => esc(v === undefined || v === null ? "" : v);
  const inp = (label, key, v, opts = {}) => `<label class="bld-l">${label}</label>${opts.area
    ? `<textarea data-f="${key}" rows="${opts.rows || 2}" placeholder="${val(opts.ph)}">${val(v)}</textarea>`
    : `<input type="${opts.type || "text"}" data-f="${key}" value="${val(v)}" placeholder="${val(opts.ph)}" ${opts.max ? `maxlength="${opts.max}"` : ""} />`}${opts.hint ? `<span class="hint">${opts.hint}</span>` : ""}`;
  const tog = (label, key, on) => `<button type="button" class="bld-tog ${on ? "on" : ""}" data-t="${key}"><i></i>${label}</button>`;
  const chips = (label, key, list, ph) => `<label class="bld-l">${label}</label><div class="bld-chips" data-c="${key}">${list.map((w, i) => `<span>${esc(w)}<button type="button" data-x="${i}" title="Remove">✕</button></span>`).join("")}<input type="text" placeholder="${val(ph)}" /></div>`;

  // A form "target" is the object the data-f keys belong to.
  let target = null;
  function bindForm(form, obj, opts = {}) {
    target = obj;
    form.querySelectorAll("[data-f]").forEach(el => {
      el.oninput = () => {
        const k = el.dataset.f;
        let v = el.value;
        if (el.type === "number") v = el.value === "" ? "" : Number(el.value);
        if (k === "rulesText") { const rr = round(); rr.rules = v.split("\n").map(s => s.trim()).filter(Boolean); if (!rr.rules.length) delete rr.rules; }
        else if (k === "pointsByLevelText") obj.pointsByLevel = v.split(/[,\s]+/).filter(Boolean).map(Number).filter(n => Number.isFinite(n) && n >= 0);
        else if (k === "zoomLevelsText") obj.zoomLevels = v.split(/[,\s]+/).filter(Boolean).map(Number).filter(n => Number.isFinite(n) && n > 0);
        else if (k === "blurLevelsText") obj.blurLevels = v.split(/[,\s]+/).filter(Boolean).map(Number).filter(n => Number.isFinite(n) && n >= 0);
        else if (k === "votePointsText") { const p = v.split(/[,\s]+/).map(Number).filter(n => n >= 0 && !isNaN(n) && String(n) !== ""); if (v.trim() && p.length) obj.votePoints = p; else delete obj.votePoints; }
        else if (v === "" && !opts.keepEmpty?.includes(k)) delete obj[k];
        else obj[k] = v;
        if (["video", "audio", "image", "gif"].includes(k)) drawMediaCheck(form, obj);
        changed();
      };
    });
    form.querySelectorAll("[data-t]").forEach(el => el.onclick = () => {
      const k = el.dataset.t;
      if (k === "familySafe") obj.familySafe = obj.familySafe === false; // default is safe
      else obj[k] = !obj[k];
      if (k === "dailyDouble" && !obj[k]) delete obj[k];
      changed(true);
    });
    form.querySelectorAll("[data-c]").forEach(box => {
      const k = box.dataset.c;
      const input = box.querySelector("input");
      const addChip = () => {
        const v = input.value.trim().replace(/,$/, "");
        if (!v) return false;
        obj[k] = [...(obj[k] || []), v];
        input.value = "";
        return true;
      };
      input.onkeydown = (e) => {
        if ((e.key === "Enter" || e.key === ",") && input.value.trim()) {
          e.preventDefault();
          if (addChip()) { changed(true); setTimeout(() => { const again = document.querySelector(`[data-c="${k}"] input`); if (again) again.focus(); }, 0); }
        } else if (e.key === "Backspace" && !input.value && (obj[k] || []).length) {
          obj[k].pop(); changed(true);
          setTimeout(() => { const again = document.querySelector(`[data-c="${k}"] input`); if (again) again.focus(); }, 0);
        }
      };
      input.onblur = () => { if (addChip()) changed(true); }; // never lose a typed answer
      input.onpaste = (e) => {
        const t = (e.clipboardData || window.clipboardData).getData("text") || "";
        if (!/[\r\n]/.test(t.trim())) return;
        e.preventDefault();
        obj[k] = [...(obj[k] || []), ...t.split(/\r?\n/).map(x => x.trim()).filter(Boolean)];
        changed(true);
        setTimeout(() => { const again = document.querySelector(`[data-c="${k}"] input`); if (again) again.focus(); }, 0);
      };
      box.onclick = (e) => { if (e.target === box) input.focus(); };
      box.querySelectorAll("[data-x]").forEach(b => b.onclick = () => { obj[k].splice(Number(b.dataset.x), 1); changed(true); });
    });
    form.querySelectorAll("[data-mk]").forEach(b => b.onclick = () => {
      // Switch the media slot between picture / video / music, keeping the link.
      const url = obj.image || obj.gif || obj.video || obj.audio || "";
      ["image", "gif", "video", "audio"].forEach(x => delete obj[x]);
      obj._kind = b.dataset.mk;
      if (url) obj[b.dataset.mk] = url;
      changed(true);
    });
  }

  function mediaKind(o) { return o.video ? "video" : o.audio ? "audio" : (o.image || o.gif) ? "image" : (o._kind || "image"); }
  function mediaHtml(o) {
    const kind = mediaKind(o);
    const key = kind === "image" ? (o.gif && !o.image ? "gif" : "image") : kind;
    return `
      <label class="bld-l">Picture or clip <span class="muted small">(optional)</span></label>
      <div class="row" style="gap: 4px; margin-bottom: 6px;">
        ${[["image", "📷 Picture / GIF"], ["video", "🎬 YouTube video"], ["audio", "🎵 Music (picture hidden)"]].map(([k, l]) => `<button type="button" class="btn btn-sm ${k === kind ? "btn-gold" : "btn-ghost"}" data-mk="${k}">${l}</button>`).join("")}
      </div>
      <input type="url" data-f="${key}" value="${val(o[key])}" placeholder="${kind === "image" ? "https://…/picture.jpg or a Giphy link" : "https://youtu.be/…"}" />
      ${kind !== "image" ? `<div class="bld-g2"><div>${inp("Start at", "videoStart", o.videoStart, { ph: "0:45" })}</div><div>${inp("Stop at", "videoEnd", o.videoEnd, { ph: "0:55" })}</div></div>` : ""}
      <div class="bld-mc" data-mc></div>`;
  }
  function drawMediaCheck(form, o) {
    const box = form.querySelector("[data-mc]");
    if (!box) return;
    const kind = mediaKind(o);
    const url = kind === "image" ? (o.image || o.gif) : o[kind];
    if (!url) { box.innerHTML = ""; box.style.display = "none"; return; }
    box.style.display = "flex";
    const id = ytId(url);
    if (kind === "image") box.innerHTML = `<img src="${esc(url)}" alt="" onerror="this.outerHTML='<span class=&quot;pill bad&quot;>Picture didn\\'t load. Check the link.</span>'" /><span class="muted small">Shows on the Big Screen <b>and</b> on phones.</span>`;
    else if (id) box.innerHTML = `<img src="https://i.ytimg.com/vi/${id}/mqdefault.jpg" alt="" /><div><span class="pill ok">✓ YouTube clip</span><div class="muted small">${kind === "audio" ? "🎵 Music: a music visual hides the picture." : "🎬 Video: the picture shows."} Waits for the host's Play. Big Screen only.</div></div>`;
    else if (isMediaFile(url, kind)) box.innerHTML = `<span class="pill ok">✓ ${kind === "audio" ? "Audio" : "Video"} file</span><span class="muted small">Plays with its own controls on the Big Screen.</span>`;
    else box.innerHTML = `<span class="pill bad">✕ Not a YouTube link or a media file</span>`;
  }

  // ---------- forms ----------
  function drawForm() {
    const form = document.getElementById("bldForm");
    if (sel.view === "game" || !round()) return drawGameForm(form);
    const r = round();
    const second = {
      trivia: ["item", `Questions (${(r.items || []).length})`], jeopardy: ["board", "Board"],
      draw: ["content", `Things to draw (${(r.prompts || []).filter(Boolean).length})`], sprint: ["content", `Sprints (${(r.sprints || []).length})`],
      connections: ["content", `Groups (${(r.groups || []).length})`]
    }[r.type] || ["content", "Content"];
    const tabs = `<div class="bld-tabs"><button class="btn btn-sm ${sel.view === "card" ? "btn-gold" : "btn-ghost"}" data-view="card">Round card</button><button class="btn btn-sm ${sel.view !== "card" ? "btn-gold" : "btn-ghost"}" data-view="${second[0]}">${second[1]}</button></div>`;
    form.innerHTML = `
      <div class="row between"><h2 class="display" style="font-size: 1.5rem;">${esc(r.icon || "")} ${esc(r.title || "Untitled round")}</h2>
        <div class="row"><button class="btn btn-ghost btn-sm" id="rDup">⧉ Duplicate</button><button class="btn btn-ghost btn-sm" id="rDel">🗑️ Delete round</button></div></div>
      ${tabs}
      <div id="bldSub"></div>`;
    form.querySelectorAll("[data-view]").forEach(b => b.onclick = () => { sel.view = b.dataset.view; sel.cell = null; drawAll(); });
    document.getElementById("rDup").onclick = () => {
      let rid = `${sel.rid}_copy`; while (cart.rounds[rid]) rid = `${sel.rid}_${uid8()}`;
      const copy = clone(r); copy.title = `${r.title || "Round"} (copy)`;
      if (copy.items) copy.items.forEach(it => { it.id = "q" + uid8(); });
      cart.rounds[rid] = copy; cart.playlist.splice(cart.playlist.indexOf(sel.rid) + 1, 0, rid);
      sel.rid = rid; changed(true);
    };
    document.getElementById("rDel").onclick = () => {
      if (!confirm(`Delete the round “${r.title || "Untitled round"}”?`)) return;
      delete cart.rounds[sel.rid]; cart.playlist = cart.playlist.filter(x => x !== sel.rid);
      sel.rid = cart.playlist[0] || null; sel.view = sel.rid ? "card" : "game"; changed(true);
    };
    const sub = document.getElementById("bldSub");
    if (sel.view === "card") drawCardForm(sub, r);
    else if (r.type === "trivia") drawTriviaForm(sub, r);
    else if (r.type === "jeopardy") drawBoardForm(sub, r);
    else if (r.type === "draw") drawDrawForm(sub, r);
    else if (r.type === "sprint") drawSprintForm(sub, r);
    else if (r.type === "connections") drawConnForm(sub, r);
    else drawCardForm(sub, r);
  }

  function drawGameForm(form) {
    const presets = Object.entries(ctx.THEME_PRESETS).map(([k, v]) => `<option value="${k}" ${cart.themePreset === k ? "selected" : ""}>${esc(v.name)}</option>`).join("");
    form.innerHTML = `
      <h2 class="display" style="font-size: 1.5rem;">⚙️ Game settings</h2>
      ${inp("Game name", "title", cart.title, { max: 80 })}
      <div class="bld-g2">
        <div><label class="bld-l">Theme</label><select data-f="themePreset"><option value="">Keep the room's theme</option>${presets}</select></div>
        <div><label class="bld-l">Starts in</label><select data-f="defaultMode"><option value="friends" ${cart.defaultMode !== "family" ? "selected" : ""}>😈 Friends mode</option><option value="family" ${cart.defaultMode === "family" ? "selected" : ""}>👼 Family mode</option></select></div>
      </div>
      ${inp("Hold music (.mp3 link, optional)", "holdMusicUrl", cart.holdMusicUrl, { type: "url", ph: "https://…/hold-music.mp3" })}
      <p class="hint" style="margin-top: 14px;">Family mode hides rounds and questions marked not family-safe. Use “Preview as” at the top to check what each mode shows.</p>`;
    bindForm(form, cart);
    form.querySelectorAll("select[data-f]").forEach(s => s.onchange = s.oninput);
  }

  function drawCardForm(sub, r) {
    const rulesText = Array.isArray(r.rules) ? r.rules.map(x => typeof x === "string" ? x : `${x.icon || ""} ${x.text || ""}${x.sub ? ` | ${x.sub}` : ""}`.trim()).join("\n") : (r.rules || "");
    sub.innerHTML = `
      <div class="bld-g3">
        <div>${inp("Icon", "icon", r.icon, { max: 4 })}</div>
        <div>${inp("Title", "title", r.title, { max: 60, ph: "e.g. Carol Countdown" })}</div>
        <div>${inp("Subtitle", "subtitle", r.subtitle, { max: 60, ph: "optional" })}</div>
      </div>
      ${inp("Description (Big Screen and phones)", "description", r.description, { area: true, ph: "What players do in this round" })}
      ${inp("Rules, one per line", "rulesText", rulesText, { area: true, rows: 3, ph: "⏱ 30 seconds | per question", hint: "Format: emoji, text, then | small print. Leave empty and the game writes sensible rules for you." })}
      <div class="bld-g2"><div>${inp("Accent color", "accentColor", r.accentColor, { ph: "#E0303F", hint: "Ring color on the title card" })}</div><div><label class="bld-l">&nbsp;</label>${tog("Family-safe round", "familySafe", r.familySafe !== false)}</div></div>`;
    bindForm(sub, r, { keepEmpty: ["title"] });
  }

  // ---------- Draw & Guess ----------
  function drawDrawForm(sub, r) {
    const n = r.prompts.filter(Boolean).length;
    if (sel.item >= r.prompts.length) sel.item = 0;
    sub.innerHTML = `
      <div class="bld-g3">
        <div>${inp("Drawing time (seconds)", "drawSeconds", r.drawSeconds, { type: "number", ph: "90" })}</div>
        <div>${inp("Points for a right guess", "guesserPoints", r.guesserPoints, { type: "number", ph: "10" })}</div>
        <div>${inp("Artist points per right guess", "pointsPerCorrectGuess", r.pointsPerCorrectGuess, { type: "number", ph: "10" })}</div>
      </div>
      <div class="bld-sec"><h3>Things to draw (${n})</h3>
        ${chips("", "prompts", r.prompts, "Type something to draw, then press Enter…")}
        <p class="hint" style="margin-top: 6px;">Each player gets one secret prompt, and no prompt is used twice. At the start of the round you can shuffle them or pick who gets which. If there are more players than prompts, you type extras on the night. You can paste a list with one per line. Click a prompt to see it on the phone preview.</p>
      </div>`;
    bindForm(sub, r);
    const spans = [...sub.querySelectorAll('[data-c="prompts"] > span')];
    spans.forEach((sp, i) => {
      sp.classList.toggle("on", i === sel.item);
      sp.onclick = (e) => {
        if (e.target.closest("[data-x]")) return;
        sel.item = i;
        spans.forEach((x, j) => x.classList.toggle("on", j === i));
        if (sel.pv !== "phone") { sel.pv = "phone"; drawPreview(); } else sendPreview();
      };
    });
  }

  // ---------- Scavenger Sprint ----------
  function drawSprintForm(sub, r) {
    if (sel.item >= r.sprints.length) sel.item = Math.max(0, r.sprints.length - 1);
    sub.innerHTML = `
      <div class="bld-g2">
        <div>${inp("Points for 1st, 2nd, 3rd… by votes", "votePointsText", (r.votePoints || [30, 20, 10]).join(", "), { hint: "Players vote for the best find. Separate with commas." })}</div>
      </div>
      <div class="bld-sec"><h3>Sprints (${r.sprints.length})</h3>
        <div class="bld-sp bld-sp-h"><span></span><span>What to find or make</span><span>Seconds</span><span></span></div>
        ${r.sprints.map((sp, i) => `
          <div class="bld-sp ${i === sel.item ? "on" : ""}" data-sp="${i}">
            <span class="n">${i + 1}</span>
            <input type="text" data-k="prompt" value="${val(sp.prompt)}" placeholder="e.g. Bring back something red!" maxlength="140" />
            <input type="number" data-k="seconds" value="${val(sp.seconds)}" placeholder="60" min="5" title="Hunt time in seconds" />
            <span class="row" style="gap: 2px; flex-wrap: nowrap;"><button class="btn btn-ghost btn-sm" data-mv="-1" ${i ? "" : "disabled"} title="Move up">↑</button><button class="btn btn-ghost btn-sm" data-mv="1" ${i < r.sprints.length - 1 ? "" : "disabled"} title="Move down">↓</button><button class="btn btn-ghost btn-sm" data-del title="Delete sprint">🗑️</button></span>
          </div>`).join("")}
        <div class="row" style="margin-top: 8px;"><button class="btn btn-sm" id="spAdd">＋ Sprint</button><span class="hint">Leave seconds empty for 60.</span></div>
      </div>`;
    bindForm(sub, r);
    sub.querySelectorAll("[data-sp]").forEach(row => {
      const i = Number(row.dataset.sp), sp = r.sprints[i];
      const pick = () => {
        if (sel.item === i) return;
        sel.item = i;
        sub.querySelectorAll("[data-sp]").forEach(x => x.classList.toggle("on", x === row));
        sendPreview();
      };
      row.addEventListener("focusin", pick);
      row.addEventListener("click", pick);
      row.querySelectorAll("[data-k]").forEach(el => el.oninput = () => {
        if (el.dataset.k === "seconds") { if (el.value === "") delete sp.seconds; else sp.seconds = Number(el.value); }
        else sp.prompt = el.value;
        changed();
      });
      row.querySelectorAll("[data-mv]").forEach(b => b.onclick = (e) => {
        e.stopPropagation();
        const d = Number(b.dataset.mv);
        const [x] = r.sprints.splice(i, 1); r.sprints.splice(i + d, 0, x);
        sel.item = i + d; changed(true);
      });
      row.querySelector("[data-del]").onclick = (e) => {
        e.stopPropagation();
        if (!confirm(`Delete sprint ${i + 1}?`)) return;
        r.sprints.splice(i, 1); sel.item = Math.max(0, i - 1); changed(true);
      };
    });
    sub.querySelector("#spAdd").onclick = () => {
      r.sprints.push({ prompt: "", seconds: 60 });
      sel.item = r.sprints.length - 1; changed(true);
      setTimeout(() => { const p = document.querySelector(`[data-sp="${sel.item}"] [data-k="prompt"]`); if (p) p.focus(); }, 30);
    };
  }

  // ---------- Connections ----------
  function drawConnForm(sub, r) {
    sub.innerHTML = `
      <div class="bld-g3"><div>${inp("Mistakes allowed", "mistakesAllowed", r.mistakesAllowed, { type: "number", ph: "4" })}</div></div>
      <div class="bld-sec"><h3>Groups (${r.groups.length} of 4)</h3>
        <p class="hint">Four groups of four words. Players see all 16 words mixed up and find the groups. The color says how hard a group is.</p>
        ${r.groups.map((g, i) => {
          const d = Number(g.difficulty) || ((i % 4) + 1), c = CONN[d] || CONN[1];
          return `
          <div class="bld-cg" data-g="${i}">
            <div class="bld-cg-h" style="background: ${c[0]}; color: ${c[1]};">
              <select data-k="difficulty" title="How hard is this group?">${[1, 2, 3, 4].map(x => `<option value="${x}" ${d === x ? "selected" : ""}>${CONN[x][2]}</option>`).join("")}</select>
              <input type="text" data-k="name" value="${val(g.name)}" placeholder="What links them? e.g. Reindeer" maxlength="60" />
              <button class="btn btn-ghost btn-sm" data-del title="Delete group">🗑️</button>
            </div>
            <div class="bld-cg-w">${[0, 1, 2, 3].map(w => `<input type="text" data-w="${w}" value="${val(g.items[w])}" placeholder="Word ${w + 1}" />`).join("")}</div>
          </div>`;
        }).join("")}
        ${r.groups.length < 4 ? `<button class="btn btn-sm" id="cgAdd" style="margin-top: 8px;">＋ Group</button>` : ""}
      </div>`;
    bindForm(sub, r);
    sub.querySelectorAll("[data-g]").forEach(box => {
      const gi = Number(box.dataset.g), g = r.groups[gi];
      box.querySelector('[data-k="name"]').oninput = (e) => { g.name = e.target.value; changed(); };
      box.querySelector('[data-k="difficulty"]').onchange = (e) => { g.difficulty = Number(e.target.value); changed(true); };
      box.querySelectorAll("[data-w]").forEach(el => el.oninput = () => {
        const items = [0, 1, 2, 3].map(w => g.items[w] || "");
        items[Number(el.dataset.w)] = el.value;
        g.items = items; changed();
      });
      box.querySelector("[data-del]").onclick = () => {
        if (!confirm(`Delete the group “${g.name || "untitled"}”?`)) return;
        r.groups.splice(gi, 1); changed(true);
      };
    });
    const add = sub.querySelector("#cgAdd");
    if (add) add.onclick = () => {
      const used = r.groups.map(g => Number(g.difficulty));
      r.groups.push({ name: "", items: ["", "", "", ""], difficulty: [1, 2, 3, 4].find(x => !used.includes(x)) || 1 });
      changed(true);
    };
  }

  function drawTriviaForm(sub, r) {
    if (sel.item >= r.items.length) sel.item = Math.max(0, r.items.length - 1);
    const q = r.items[sel.item];
    const blur = !!(q && q.reveal === "blur");
    const invert = !!(q && q.reveal === "invert");
    const zoom = !blur && !invert && Array.isArray(q && q.zoomLevels) && q.zoomLevels.length > 1;
    const picStyleNow = blur ? "blur" : invert ? "invert" : zoom ? "zoom" : "normal";
    sub.innerHTML = `
      <div class="bld-qlist">${r.items.map((it, i) => {
        const bad = !it.answers.length || (!it.prompt && !it.image && !it.gif && !it.audio && !it.video);
        const media = it.video ? "🎬" : it.audio ? "🎵" : (it.image || it.gif) ? "📷" : "";
        return `<div class="bld-q ${i === sel.item ? "on" : ""}" data-q="${i}"><span class="n">${i + 1}</span><span class="t">${esc(it.prompt || "(no question text)")}</span><span>${media}${it.familySafe === false ? " 😈" : ""}${bad ? ` <span class="pill bad">!</span>` : ""}</span></div>`;
      }).join("")}</div>
      <div class="row" style="margin-top: 6px;">
        <button class="btn btn-sm" id="qAdd">＋ Question</button>
        <button class="btn btn-ghost btn-sm" id="qDup" ${q ? "" : "disabled"}>⧉ Duplicate</button>
        <button class="btn btn-ghost btn-sm" id="qUp" ${sel.item > 0 ? "" : "disabled"}>↑</button>
        <button class="btn btn-ghost btn-sm" id="qDown" ${q && sel.item < r.items.length - 1 ? "" : "disabled"}>↓</button>
        <button class="btn btn-ghost btn-sm" id="qDel" ${q ? "" : "disabled"}>🗑️</button>
      </div>
      ${q ? `<div class="bld-sec" id="qForm"><h3>Question ${sel.item + 1}</h3>
        ${inp("Question", "prompt", q.prompt, { area: true, ph: "Leave empty to show “Look at the big screen!”" })}
        ${chips("Accepted answers <span class=\"muted small\">(press Enter after each)</span>", "answers", q.answers, "Type an answer…")}
        ${chips("Also accept <span class=\"muted small\">(other spellings, nicknames)</span>", "aliases", q.aliases, "e.g. NYC")}
        <p class="hint" style="margin-top: 4px;">Capitals, punctuation and a leading “the / a / an” never matter. Close answers go to you to decide.</p>
        <div class="bld-g3">
          <div>${zoom || blur ? `<label class="bld-l">Points</label><input type="text" disabled value="Set per step below" />` : inp("Points", "points", q.points ?? 10, { type: "number" })}</div>
          <div>${inp("Timer (seconds)", "seconds", q.seconds, { type: "number", ph: "none" })}</div>
          <div><label class="bld-l">&nbsp;</label>${tog("Family-safe", "familySafe", q.familySafe !== false)}</div>
        </div>
        ${mediaHtml(q)}
        <div style="margin-top: 10px;"><label class="bld-l">Picture style</label>
          <select id="picStyleSel">
            <option value="normal" ${picStyleNow === "normal" ? "selected" : ""}>Normal</option>
            <option value="zoom" ${picStyleNow === "zoom" ? "selected" : ""}>🔍 Zoomed in (you zoom out, points drop)</option>
            <option value="blur" ${picStyleNow === "blur" ? "selected" : ""}>🌫️ Blurry (you make it clearer, points drop)</option>
            <option value="invert" ${picStyleNow === "invert" ? "selected" : ""}>🔄 Inverted colors (normal at the reveal)</option>
          </select></div>
        ${blur ? `<div class="bld-g2"><div>${inp("Blur steps", "blurLevelsText", (q.blurLevels || []).join(", "), { hint: "Bigger = blurrier, e.g. 28, 14, 6" })}</div><div>${inp("Points at each step", "pointsByLevelText", (q.pointsByLevel || []).join(", "), { hint: "Same number of values as steps" })}</div></div>` : ""}
        ${zoom ? `<div class="bld-g2"><div>${inp("Zoom steps", "zoomLevelsText", q.zoomLevels.join(", "), { hint: "4 = very close, 1 = full picture" })}</div><div>${inp("Points at each step", "pointsByLevelText", (q.pointsByLevel || []).join(", "), { hint: "Same number of values as steps" })}</div></div>` : ""}
        ${inp("Host note <span class=\"muted small\">(only you see this)</span>", "hostNote", q.hostNote, { ph: "e.g. pause after the chorus" })}
      </div>` : `<p class="muted" style="margin-top: 12px;">No questions yet.</p>`}`;
    sub.querySelectorAll("[data-q]").forEach(el => el.onclick = () => { sel.item = Number(el.dataset.q); drawForm(); drawPreview(); });
    const mv = (d) => { const [x] = r.items.splice(sel.item, 1); r.items.splice(sel.item + d, 0, x); sel.item += d; changed(true); };
    sub.querySelector("#qAdd").onclick = () => { r.items.splice(sel.item + 1, 0, blankItem()); sel.item = r.items.length ? sel.item + 1 : 0; if (r.items.length === 1) sel.item = 0; changed(true); setTimeout(() => { const p = document.querySelector('#qForm [data-f="prompt"]'); if (p) p.focus(); }, 30); };
    if (q) {
      sub.querySelector("#qDup").onclick = () => { const c = clone(q); c.id = "q" + uid8(); r.items.splice(sel.item + 1, 0, c); sel.item++; changed(true); };
      sub.querySelector("#qUp").onclick = () => mv(-1);
      sub.querySelector("#qDown").onclick = () => mv(1);
      sub.querySelector("#qDel").onclick = () => { if (!confirm(`Delete question ${sel.item + 1}?`)) return; r.items.splice(sel.item, 1); sel.item = Math.max(0, sel.item - 1); changed(true); };
      const qf = sub.querySelector("#qForm");
      bindForm(qf, q);
      qf.querySelector("#picStyleSel").onchange = (e) => {
        const v = e.target.value;
        const p = Number(q.points) || 10;
        delete q.zoomLevels; delete q.blurLevels; delete q.reveal; delete q.pointsByLevel;
        if (v === "zoom") { q.zoomLevels = [4, 2, 1]; q.pointsByLevel = [p * 3, p * 2, p]; }
        else if (v === "blur") { q.reveal = "blur"; q.blurLevels = [28, 14, 6]; q.pointsByLevel = [p * 3, p * 2, p]; }
        else if (v === "invert") q.reveal = "invert";
        changed(true);
      };
      drawMediaCheck(qf, q);
    }
  }

  // Computes the auto-incremented value when adding a new row to column `ci`.
  // Examples: [1] -> 2, [10] -> 20, [100] -> 200, [10, 20] -> 30, [100, 200] -> 300.
  function nextRowValForCol(r, ci, rows) {
    const collect = (col) => {
      const pts = [];
      for (let ri = 0; ri < rows; ri++) {
        const cl = col.clues[ri];
        if (cl && !cl.deleted && cl.value !== "" && Number.isFinite(Number(cl.value))) {
          pts.push([ri, Number(cl.value)]);
        }
      }
      return pts;
    };
    let pts = collect(r.columns[ci]);
    if (!pts.length) {
      // Fallback: sample first non-deleted value per row across any column
      for (let ri = 0; ri < rows; ri++) {
        const found = r.columns.map(c => c.clues[ri]).find(cl => cl && !cl.deleted && cl.value !== "" && Number.isFinite(Number(cl.value)));
        if (found) pts.push([ri, Number(found.value)]);
      }
    }
    if (pts.length >= 2) {
      const [r1, v1] = pts[pts.length - 2];
      const [r2, v2] = pts[pts.length - 1];
      const step = (v2 - v1) / (r2 - r1);
      if (step > 0) return Math.round(v2 + step * (rows - r2));
      return Math.round(v2 + (v2 > 0 ? v2 : 100));
    }
    if (pts.length === 1) {
      const [r0, v0] = pts[0];
      const step = v0 > 0 ? v0 : 100;
      return Math.round(v0 + step * (rows - r0));
    }
    return 100;
  }

  // Infers a sensible value when restoring a deleted square at (ci, ri).
  function inferSlotVal(r, ci, ri) {
    const sameRow = r.columns.map(c => c.clues[ri]).find(cl => cl && !cl.deleted && cl.value !== "" && Number.isFinite(Number(cl.value)));
    if (sameRow) return Number(sameRow.value);
    const prev = ri > 0 && r.columns[ci].clues[ri - 1];
    if (prev && !prev.deleted && Number(prev.value) > 0) return Number(prev.value) + Number(prev.value);
    return (ri + 1) * 100;
  }

  function drawBoardForm(sub, r) {
    const cols = r.columns.length;
    const rows = Math.max(0, ...r.columns.map(c => c.clues.length));
    let grid = r.columns.map((c, ci) => `<div class="bld-jcat"><input type="text" data-cat="${ci}" value="${val(c.category)}" placeholder="Category ${ci + 1}" /></div>`).join("");
    for (let ri = 0; ri < rows; ri++) for (let ci = 0; ci < cols; ci++) {
      const cl = r.columns[ci].clues[ri];
      if (!cl || cl.deleted) {
        grid += `<div class="bld-jcell none" data-slot="${ci},${ri}" title="Click to add a square here, or drop a square onto this slot"><span class="add-slot">＋ Add</span></div>`;
        continue;
      }
      const on = Array.isArray(sel.cell) && sel.cell[0] === ci && sel.cell[1] === ri;
      const tags = `${cl.dailyDouble ? "★" : ""}${cl.video ? "🎬" : cl.audio ? "🎵" : (cl.image || cl.gif) ? "📷" : ""}`;
      grid += `<div class="bld-jcell ${on ? "on" : ""} ${!cl.clue || !cl.answer ? "empty" : ""}" draggable="true" data-cell="${ci},${ri}" data-slot="${ci},${ri}"><span class="v">$${esc(cl.value)}</span><span class="c">${esc(cl.clue || "Empty square")}</span>${cl.answer ? `<span class="a">${esc(cl.answer)}</span>` : ""}<span class="tg">${tags}</span></div>`;
    }
    let cellForm = `<p class="hint" style="margin-top: 10px;">Click a square to edit its clue, or drag and drop squares to move or swap them. Click an empty slot to add a square back.</p>`;
    const selClue = Array.isArray(sel.cell) && r.columns[sel.cell[0]] && r.columns[sel.cell[0]].clues[sel.cell[1]];
    if (selClue && !selClue.deleted) {
      const [ci, ri] = sel.cell, cl = selClue;
      cellForm = `<div class="bld-sec" id="cellForm"><h3>${esc(r.columns[ci].category || `Column ${ci + 1}`)} · $${esc(cl.value)}</h3>
        ${inp("Clue (what the host reads out)", "clue", cl.clue, { area: true })}
        <div class="bld-g2"><div>${inp("Correct answer (host only)", "answer", cl.answer)}</div><div>${inp("Value", "value", cl.value, { type: "number" })}</div></div>
        <div class="row" style="margin-top: 10px;">${tog("★ Daily Double", "dailyDouble", !!cl.dailyDouble)}</div>
        ${mediaHtml(cl)}
        <div class="row" style="margin-top: 10px;"><button class="btn btn-ghost btn-sm" id="cPrev">← Previous square</button><button class="btn btn-ghost btn-sm" id="cNext">Next square →</button><button class="btn btn-ghost btn-sm" id="cDel" style="margin-left: auto;">🗑️ Delete square</button></div></div>`;
    } else if (sel.cell === "final") {
      cellForm = r.final ? `<div class="bld-sec" id="cellForm"><h3>🌟 Final Jeopardy</h3>
        ${inp("Category", "category", r.final.category)}
        ${inp("Clue", "clue", r.final.clue, { area: true })}
        ${inp("Answer (host only)", "answer", r.final.answer)}
        <button class="btn btn-ghost btn-sm" id="fRemove" style="margin-top: 10px;">Remove Final Jeopardy</button></div>`
        : `<div class="bld-sec"><p class="muted">This board has no Final Jeopardy.</p><button class="btn btn-sm" id="fAdd">＋ Add Final Jeopardy</button></div>`;
    }
    sub.innerHTML = `
      <div class="row between" style="margin-top: 4px;">
        <div class="row"><button class="btn btn-sm" id="bAddCol">＋ Category</button><button class="btn btn-sm" id="bAddRow">＋ Row</button>
          <button class="btn btn-ghost btn-sm" id="bDelCol" ${cols > 1 ? "" : "disabled"}>− Category</button><button class="btn btn-ghost btn-sm" id="bDelRow" ${rows > 1 ? "" : "disabled"}>− Row</button></div>
        <button class="btn btn-sm ${sel.cell === "final" ? "btn-gold" : ""}" id="bFinal">🌟 Final Jeopardy</button>
      </div>
      <div class="bld-jgrid" style="grid-template-columns: repeat(${cols}, minmax(110px, 1fr));">${grid}</div>
      ${cellForm}`;
    sub.querySelectorAll("[data-cat]").forEach(el => el.oninput = () => { r.columns[Number(el.dataset.cat)].category = el.value; changed(); });

    // Select active square on click
    sub.querySelectorAll("[data-cell]").forEach(el => {
      el.onclick = () => {
        sel.cell = el.dataset.cell.split(",").map(Number);
        drawForm(); drawPreview();
        setTimeout(() => { const c = document.querySelector('#cellForm [data-f="clue"]'); if (c && !c.value) c.focus(); }, 20);
      };
      el.ondragstart = (e) => {
        el.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", el.dataset.cell);
      };
      el.ondragend = () => {
        el.classList.remove("dragging");
        sub.querySelectorAll(".drag-over").forEach(x => x.classList.remove("drag-over"));
      };
    });

    // Click deleted/empty slot to add a square back
    sub.querySelectorAll(".bld-jcell.none[data-slot]").forEach(el => {
      el.onclick = () => {
        const [ci, ri] = el.dataset.slot.split(",").map(Number);
        while (r.columns[ci].clues.length <= ri) r.columns[ci].clues.push({ deleted: true });
        r.columns[ci].clues[ri] = { value: inferSlotVal(r, ci, ri), clue: "", answer: "" };
        sel.cell = [ci, ri];
        changed(true);
        setTimeout(() => { const c = document.querySelector('#cellForm [data-f="clue"]'); if (c) c.focus(); }, 20);
      };
    });

    // Drop target on every slot (active squares swap; deleted slots move the square there)
    sub.querySelectorAll("[data-slot]").forEach(el => {
      el.ondragover = (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; el.classList.add("drag-over"); };
      el.ondragleave = () => el.classList.remove("drag-over");
      el.ondrop = (e) => {
        e.preventDefault();
        el.classList.remove("drag-over");
        const raw = e.dataTransfer.getData("text/plain");
        if (!raw || !raw.includes(",")) return;
        const [fc, fr] = raw.split(",").map(Number);
        const [tc, tr] = el.dataset.slot.split(",").map(Number);
        if (!Number.isFinite(fc) || !Number.isFinite(fr) || !Number.isFinite(tc) || !Number.isFinite(tr)) return;
        if (fc === tc && fr === tr) return;
        if (!r.columns[fc] || !r.columns[tc]) return;
        const need = Math.max(fr, tr) + 1;
        while (r.columns[fc].clues.length < need) r.columns[fc].clues.push({ deleted: true });
        while (r.columns[tc].clues.length < need) r.columns[tc].clues.push({ deleted: true });
        const fromItem = r.columns[fc].clues[fr] || { deleted: true };
        const toItem = r.columns[tc].clues[tr] || { deleted: true };
        r.columns[tc].clues[tr] = fromItem;
        r.columns[fc].clues[fr] = toItem;
        sel.cell = [tc, tr];
        changed(true);
      };
    });

    sub.querySelector("#bAddCol").onclick = () => {
      const vals = [];
      for (let ri = 0; ri < rows; ri++) {
        const found = r.columns.map(c => c.clues[ri]).find(cl => cl && !cl.deleted && cl.value !== "" && Number.isFinite(Number(cl.value)));
        vals.push(found ? Number(found.value) : (ri + 1) * 100);
      }
      r.columns.push({ category: "", clues: (vals.length ? vals : [100, 200, 300, 400, 500]).map(v => ({ value: v, clue: "", answer: "" })) });
      changed(true);
    };
    sub.querySelector("#bAddRow").onclick = () => {
      r.columns.forEach((c, ci) => {
        const v = nextRowValForCol(r, ci, rows);
        while (c.clues.length < rows) c.clues.push({ deleted: true });
        c.clues.push({ value: v, clue: "", answer: "" });
      });
      changed(true);
    };
    sub.querySelector("#bDelCol").onclick = () => { if (!confirm("Remove the last category and its squares?")) return; r.columns.pop(); sel.cell = null; changed(true); };
    sub.querySelector("#bDelRow").onclick = () => { if (!confirm("Remove the bottom row of squares?")) return; r.columns.forEach(c => c.clues.pop()); sel.cell = null; changed(true); };
    sub.querySelector("#bFinal").onclick = () => { sel.cell = "final"; drawForm(); drawPreview(); };
    const cf = sub.querySelector("#cellForm");
    if (cf && selClue && !selClue.deleted) {
      const [ci, ri] = sel.cell, cl = selClue;
      bindForm(cf, cl, { keepEmpty: ["clue", "answer"] });
      drawMediaCheck(cf, cl);
      const order = [];
      for (let c = 0; c < cols; c++) {
        for (let rr = 0; rr < r.columns[c].clues.length; rr++) {
          const item = r.columns[c].clues[rr];
          if (item && !item.deleted) order.push([c, rr]);
        }
      }
      const at = order.findIndex(([c, rr]) => c === ci && rr === ri);
      const go = (d) => { if (!order.length) return; const n = order[(at + d + order.length) % order.length]; sel.cell = n; drawForm(); drawPreview(); };
      cf.querySelector("#cPrev").onclick = () => go(-1);
      cf.querySelector("#cNext").onclick = () => go(1);
      cf.querySelector("#cDel").onclick = () => {
        if ((cl.clue || cl.answer) && !confirm("Delete this square? Squares below it will stay in place.")) return;
        r.columns[ci].clues[ri] = { deleted: true };
        sel.cell = null;
        changed(true);
      };
    } else if (cf && sel.cell === "final") {
      bindForm(cf, r.final, { keepEmpty: ["category", "clue", "answer"] });
      cf.querySelector("#fRemove").onclick = () => { if (!confirm("Remove Final Jeopardy from this board?")) return; delete r.final; changed(true); };
    }
    const fa = sub.querySelector("#fAdd");
    if (fa) fa.onclick = () => { r.final = { category: "", clue: "", answer: "" }; changed(true); };
  }

  // ---------- live preview ----------
  function previewState() {
    const r = round();
    const mode = sel.mode;
    if (!r || sel.view === "game") {
      return { what: "Lobby", state: { phase: "lobby" }, note: "Pick a round to preview it." };
    }
    const rid = sel.rid;
    if (mode === "family" && r.familySafe === false) return { what: "Round card", state: { phase: "round_intro", currentRoundId: rid }, note: "⚠ This round is hidden in Family mode. It's shown here so you can still check it." };
    if (r.type === "trivia" && sel.view === "item" && r.items[sel.item]) {
      const q = r.items[sel.item];
      const visible = mode === "family" ? r.items.filter(i => i.familySafe !== false) : r.items;
      let idx = visible.indexOf(q);
      let note = "Exactly what the Big Screen shows, in the game's theme. Clips show a still here.";
      if (idx < 0) { idx = 0; note = "⚠ This question is hidden in Family mode."; }
      if (!visible.length) return { what: "Round card", state: { phase: "round_intro", currentRoundId: rid }, note };
      return { what: `Question ${sel.item + 1}`, state: { phase: "trivia_question", currentRoundId: rid, currentItemIndex: idx, currentItemId: visible[idx].id, acceptingAnswers: true, zoomIndex: 0, clockEndsAt: 0 }, note };
    }
    if (r.type === "jeopardy" && sel.view !== "card") {
      if (Array.isArray(sel.cell) && r.columns[sel.cell[0]] && r.columns[sel.cell[0]].clues[sel.cell[1]] && !r.columns[sel.cell[0]].clues[sel.cell[1]].deleted) {
        const [c, rr] = sel.cell, cl = r.columns[c].clues[rr];
        return { what: `${r.columns[c].category || "Column " + (c + 1)} $${cl.value}`, state: {
          phase: "jeopardy_clue", currentRoundId: rid, clueRevealed: true, buzzersOpen: false,
          activeClue: { ...cl, colIdx: c, rowIdx: rr, itemId: `${rid}_${c}_${rr}`, category: r.columns[c].category, dailyDouble: false }
        }, note: cl.dailyDouble ? "★ Daily Double: on the night, the screen shows “Daily Double” first, then this clue." : "What the room sees when this square opens." };
      }
      if (sel.cell === "final" && r.final) return { what: "Final Jeopardy", state: { phase: "jeopardy_final_clue", currentRoundId: rid, acceptingAnswers: true }, note: "" };
      return { what: "Board", state: { phase: "jeopardy_board", currentRoundId: rid, usedTiles: {} }, note: "Icons show which squares have a picture or clip." };
    }
    if (sel.view === "content") {
      if (r.type === "sprint" && r.sprints.length) {
        const i = Math.min(sel.item, r.sprints.length - 1), sp = r.sprints[i];
        return { what: `Sprint ${i + 1}`, state: { phase: "sprint_timer", currentRoundId: rid, currentSprintIndex: i, sprintKey: `${rid}_s${i}`, clockEndsAt: Date.now() + (Number(sp.seconds) || 60) * 1000 }, note: "The countdown the room watches while everyone hunts." };
      }
      if (r.type === "connections") return { what: "Answers", state: { phase: "connections_reveal", currentRoundId: rid, connectionsKey: rid }, note: "The answer screen at the end of the round. Players solve the grid on their phones (see 📱 Phone)." };
      if (r.type === "draw") return { what: "Drawing time", state: { phase: "draw_canvas", currentRoundId: rid, drawAssignments: { p1: "a", p2: "b", p3: "c" }, clockEndsAt: Date.now() + (Number(r.drawSeconds) || 90) * 1000 }, note: "Each player draws a secret prompt on their phone. Click a prompt, then see it on 📱 Phone." };
    }
    return { what: "Round card", state: { phase: "round_intro", currentRoundId: rid }, note: "The title card shown when the round starts." };
  }

  function previewVal(state) {
    const preset = cart.themePreset && ctx.THEME_PRESETS[cart.themePreset] ? cart.themePreset : "christmas";
    const data = cleanForSave(cart);
    return {
      meta: { mode: sel.mode, themePreset: preset, themeCss: ctx.THEME_PRESETS[preset].css, cartridgeTitle: cart.title },
      cartridge: data, playlist: data.playlist, state,
      players: { p1: { name: "Sam", score: 120, avatar: "" }, p2: { name: "Priya", score: 90, avatar: "" }, p3: { name: "Marcus", score: 60, avatar: "" } }
    };
  }

  let pvTimer = null;
  function sendPreview() {
    clearTimeout(pvTimer);
    pvTimer = setTimeout(() => {
      const ps = previewState();
      const what = document.getElementById("bldPvWhat"); if (what) what.textContent = ps.what;
      const note = document.getElementById("bldPvNote"); if (note) note.textContent = sel.pv === "screen" ? ps.note : "A sketch of the phone screen. Phones show pictures, never clips.";
      if (sel.pv === "screen") {
        if (previewFrame && previewReady) previewFrame.contentWindow.postMessage({ pgePreview: true, val: previewVal(ps.state) }, location.origin);
      } else drawPhone();
    }, 120);
  }

  function drawPreview() {
    const box = document.getElementById("bldPv");
    document.querySelectorAll("[data-pv]").forEach(b => b.classList.toggle("btn-gold", b.dataset.pv === sel.pv));
    if (sel.pv === "screen") {
      if (!previewFrame || !box.contains(previewFrame)) {
        box.innerHTML = `<div class="bld-stage"><iframe title="Big Screen preview" tabindex="-1"></iframe></div>`;
        previewFrame = box.querySelector("iframe");
        previewReady = false;
        previewFrame.src = `${location.pathname}#/screen?room=PREVIEW&preview=1&builder=1`;
        const fit = () => { const w = box.clientWidth; previewFrame.style.transform = `scale(${w / 1280})`; box.querySelector(".bld-stage").style.height = `${w * 720 / 1280}px`; };
        fit();
        new ResizeObserver(fit).observe(box);
      }
    } else {
      previewFrame = null; previewReady = false;
    }
    sendPreview();
  }

  const onMsg = (e) => {
    if (e.origin !== location.origin || !e.data || !e.data.pgePreviewReady) return;
    if (previewFrame && e.source === previewFrame.contentWindow) { previewReady = true; sendPreview(); }
  };
  window.addEventListener("message", onMsg);
  window.addEventListener("hashchange", () => window.removeEventListener("message", onMsg), { once: true });

  function drawPhone() {
    const box = document.getElementById("bldPv");
    const r = round();
    let body = `<div class="ph-card" style="text-align: center;">🎉<p>Waiting for the host…</p></div>`;
    if (r && sel.view !== "game") {
      if (r.type === "trivia" && sel.view === "item" && r.items[sel.item]) {
        const q = r.items[sel.item];
        const pic = q.image || q.gif;
        body = `<div class="q-chips"><span class="chip">${esc(r.title)} · Q${sel.item + 1} of ${r.items.length}</span><span class="chip gold">Worth ${Array.isArray(q.pointsByLevel) && q.pointsByLevel.length ? q.pointsByLevel[0] : (q.points || 10)}</span></div>
          <h2 class="ph-q">${esc(q.prompt || "Look at the big screen!")}</h2>
          ${pic ? `<div class="bld-ph-img"><img src="${esc(pic)}" alt="" style="${q.reveal === "blur" && (q.blurLevels || []).length ? `filter: blur(${(Number(q.blurLevels[0]) || 0) / 2}px); transform: scale(1.06);` : q.reveal === "invert" ? "filter: invert(1);" : q.zoomLevels ? `transform: scale(${q.zoomLevels[0]});` : ""}" /></div>` : (q.video || q.audio) ? `<p class="muted small">${q.audio ? "🎵" : "🎬"} The clip plays on the big screen.</p>` : ""}
          <div class="bld-ph-in">Type your answer…</div><div class="btn btn-gold" style="width: 100%; text-align: center;">Lock it in 🔒</div>`;
      } else if (r.type === "jeopardy" && Array.isArray(sel.cell) && r.columns[sel.cell[0]] && r.columns[sel.cell[0]].clues[sel.cell[1]] && !r.columns[sel.cell[0]].clues[sel.cell[1]].deleted) {
        const cl = r.columns[sel.cell[0]].clues[sel.cell[1]] || {};
        const pic = cl.image || cl.gif;
        body = `<div class="q-chips"><span class="chip">${esc(r.columns[sel.cell[0]].category)} · $${esc(cl.value)}</span></div><h2 class="ph-q">${esc(cl.clue || "")}</h2>${pic ? `<div class="bld-ph-img"><img src="${esc(pic)}" alt="" /></div>` : ""}<div class="bld-ph-buzz">BUZZ</div>`;
      } else if (sel.view === "content" && r.type === "draw") {
        const p = r.prompts[sel.item] || r.prompts[0] || "Something to draw";
        body = `<div class="q-chips"><span class="chip">🎨 Your secret prompt</span><span class="chip gold">${esc(r.drawSeconds || 90)}s</span></div><h2 class="ph-q">${esc(p)}</h2><div class="bld-ph-canvas"></div><div class="btn btn-gold" style="width: 100%; text-align: center;">Submit drawing</div>`;
      } else if (sel.view === "content" && r.type === "sprint" && r.sprints.length) {
        const i = Math.min(sel.item, r.sprints.length - 1), sp = r.sprints[i];
        body = `<div class="q-chips"><span class="chip">🏃 Sprint ${i + 1} of ${r.sprints.length}</span></div><h2 class="ph-q">${esc(sp.prompt || "")}</h2><div class="ph-card" style="text-align: center;"><div class="display" style="font-size: 2.2rem;">${esc(sp.seconds || 60)}s</div><p class="small muted">Go find it, then hold it up for the camera or the room.</p></div>`;
      } else if (sel.view === "content" && r.type === "connections") {
        const words = r.groups.flatMap(g => g.items.filter(w => String(w).trim()));
        const mixed = words.map((w, i) => [((i * 7 + 3) % 16), w]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
        const hearts = "❤️".repeat(Math.max(0, Math.min(8, Number(r.mistakesAllowed) || 4)));
        body = `<div class="q-chips"><span class="chip">🧩 Find the 4 groups</span></div><div class="bld-ph-conn">${mixed.map(w => `<div>${esc(w)}</div>`).join("")}</div><p class="small" style="text-align: center;">${hearts}</p><div class="btn btn-gold" style="width: 100%; text-align: center;">Submit 4</div>`;
      } else {
        const card = ctx.getRoundCard({ cartridge: cleanForSave(cart), playlist: cart.playlist, meta: { mode: sel.mode }, state: {} }, sel.rid);
        body = card ? `<div class="ph-card"><div class="kicker">Up next</div><div style="font-size: 2rem;">${esc(card.icon)}</div><b class="display" style="font-size: 1.3rem;">${esc(card.title)}</b>${card.description ? `<p class="small">${esc(card.description)}</p>` : ""}${card.rules.map(x => `<div class="small">${esc(x.icon)} ${esc(x.text)}${x.sub ? ` <span class="muted">· ${esc(x.sub)}</span>` : ""}</div>`).join("")}</div>` : "";
      }
    }
    box.innerHTML = `<div class="bld-phone"><div class="stack" style="gap: 10px;">${body}</div></div>`;
  }
}
