import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged, GoogleAuthProvider, linkWithPopup, signInWithCredential, signOut, updateProfile } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, get, update, remove, onValue, onDisconnect, serverTimestamp, runTransaction, push } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { renderDrawHost, renderDrawScreen, renderDrawPlayer } from "./draw.js";
import {
  renderSprintHost, renderSprintScreen, renderSprintPlayer,
  renderConnectionsHost, renderConnectionsScreen, renderConnectionsPlayer
} from "./rounds_extra.js";
import {
  playSound, setMuted, isMuted, setMusicMuted, isMusicMuted,
  startMusic, stopMusic, setCustomHoldMusic, initAudio, duckMusic
} from "./sound.js";
import { THEME_PRESETS, DEFAULT_FONT_URL } from "./themes.js";
import { syncFx, stopFx } from "./fx.js";
import { clipFor, syncClip, stopClip, setMusicDucker } from "./media.js";
setMusicDucker(duckMusic); // hold music goes quiet while a clip plays
import { renderBuilder, listLibrary, getGame } from "./builder.js";
import { buildFinale, stepAt, stepLabel, finaleScreenHtml, runCountUps, stepSound, finalePhoneHtml, zeroAnswers, MAX_CUSTOM_AWARDS } from "./finale.js";
import { loadCustomAvatars, avatarHtml, avatarPickerHtml, resolveAvatar, avatarHue, pickerOptionIds } from "./avatars.js";

const firebaseConfig = {
  apiKey: "AIzaSyDdO9PTNYrkZOebINDilx16YznZbQU-mhw",
  authDomain: "party-game-engine-5370e.firebaseapp.com",
  databaseURL: "https://party-game-engine-5370e-default-rtdb.firebaseio.com",
  projectId: "party-game-engine-5370e",
  storageBucket: "party-game-engine-5370e.firebasestorage.app",
  messagingSenderId: "405074447199",
  appId: "1:405074447199:web:08769ea31c32f6fa4c04ea"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const appEl = document.getElementById("app");
let currentUser = null;
let activeUnsubscribers = [];
let confettiAnimId = null;
let hostClockInterval = null;
let triviaClockInterval = null;
let jeopardyThinkTimer = null;
let routeSeq = 0; // bumps on every navigation so slow async work can tell it is stale

// Built-in Sample Cartridge with all 8 Christmas rounds + media examples
const SAMPLE_CARTRIDGE = {
  title: "The Christmas Spectacle 2026",
  defaultMode: "friends",
  holdMusicUrl: "",
  playlist: ["trivia", "stills", "music", "obfuscated", "draw", "jeopardy", "scavenger", "connections"],
  rounds: {
    trivia: {
      type: "trivia",
      title: "Christmas Trivia",
      familySafe: true,
      introImage: "https://images.unsplash.com/photo-1512389142860-9c449e58a543?auto=format&fit=crop&w=900&q=80",
      items: [
        { id: "t1", prompt: "In what modern-day country was Saint Nicholas born?", answers: ["Turkey"], aliases: ["Turkiye"], points: 10, seconds: 30, familySafe: true },
        { id: "t2", prompt: "How many total gifts are given in 'The Twelve Days of Christmas'?", answers: ["364"], aliases: ["three hundred sixty four", "364 gifts"], points: 20, seconds: 30, familySafe: true }
      ]
    },
    stills: {
      type: "trivia",
      title: "Zoomed-In Movie Stills",
      familySafe: true,
      items: [
        {
          id: "s1",
          prompt: "Name this holiday icon!",
          image: "https://images.unsplash.com/photo-1543589077-47d81606c1bf?auto=format&fit=crop&w=1000&q=80",
          zoomLevels: [4, 2, 1],
          pointsByLevel: [30, 20, 10],
          answers: ["Christmas Tree"],
          aliases: ["Tree", "Xmas Tree"],
          familySafe: true
        },
        {
          id: "s2",
          prompt: "What festive sight is pictured here?",
          image: "https://images.unsplash.com/photo-1512909006721-3d6018887383?auto=format&fit=crop&w=1000&q=80",
          zoomLevels: [4, 2, 1],
          pointsByLevel: [30, 20, 10],
          answers: ["Presents"],
          aliases: ["Gifts", "Christmas Presents", "Wrapped Gifts"],
          familySafe: true
        }
      ]
    },
    music: {
      type: "trivia",
      title: "Name That Tune (Spotify)",
      familySafe: true,
      items: [
        { id: "m1", prompt: "🎧 Song #1 — Name the Christmas song!", hostNote: "Spotify: 'Last Christmas' by Wham! — play first 3 seconds", answers: ["Last Christmas"], aliases: ["Wham Last Christmas"], points: 10, familySafe: true },
        { id: "m2", prompt: "🎧 Song #2 — Name the Christmas song!", hostNote: "Spotify: 'All I Want for Christmas Is You' by Mariah Carey — 0:00", answers: ["All I Want for Christmas Is You"], aliases: ["All I Want for Christmas"], points: 10, familySafe: true }
      ]
    },
    obfuscated: {
      type: "trivia",
      title: "Obfuscated Media (Spicy)",
      familySafe: false,
      items: [
        { id: "o1", prompt: "Fancy Lyric: 'Infant, the exterior atmospheric conditions are frigid.'", answers: ["Baby It's Cold Outside"], aliases: ["Baby Its Cold Outside"], points: 20, familySafe: true },
        { id: "o2", prompt: "Badly Explained Plot: 'A man accidentally kills a senior citizen, steals his clothes, and is legally forced into his job.'", answers: ["The Santa Clause"], aliases: ["Santa Clause"], points: 20, familySafe: true }
      ]
    },
    draw: {
      type: "draw",
      title: "Draw & Guess",
      familySafe: true,
      drawSeconds: 90,
      prompts: [
        "Santa stuck in a chimney", "Angry Gingerbread Man", "Rudolph with a cold",
        "Elf on a Shelf", "Snowman melting", "Ugly Christmas Sweater",
        "Reindeer on strike", "Grinch stealing a tree", "Fruitcake", "Krampus",
        "Nutcracker", "Mistletoe"
      ]
    },
    jeopardy: {
      type: "jeopardy",
      title: "Christmas Jeopardy",
      familySafe: true,
      columns: [
        {
          category: "Holiday Movies",
          clues: [
            { value: 100, clue: "According to Buddy the Elf, the four main food groups are candy, candy canes, candy corns, and this.", answer: "Syrup" },
            { value: 200, clue: "Kevin McCallister's family accidentally leaves him behind while flying to this European city.", answer: "Paris" },
            { value: 300, clue: "In 'National Lampoon's Christmas Vacation', Clark Griswold receives a membership to this club instead of a cash bonus.", answer: "Jelly of the Month Club" },
            { value: 400, clue: "This 1988 Bruce Willis action movie takes place at Nakatomi Plaza on Christmas Eve.", answer: "Die Hard", dailyDouble: true }
          ]
        },
        {
          category: "Christmas Tunes",
          clues: [
            { value: 100, clue: "In 'Frosty the Snowman', this item of clothing brought Frosty to life.", answer: "Old silk hat" },
            { value: 200, clue: "Mariah Carey's holiday mega-hit was originally released in this decade.", answer: "The 1990s (1994)" },
            { value: 300, clue: "This song was originally written for Thanksgiving before becoming a Christmas classic.", answer: "Jingle Bells" },
            { value: 400, clue: "On the 7th day of Christmas, my true love gave to me seven of these.", answer: "Swans a-swimming" }
          ]
        },
        {
          category: "Food & Drink",
          clues: [
            { value: 100, clue: "This traditional holiday beverage is made with milk, cream, sugar, and whipped eggs.", answer: "Eggnog" },
            { value: 200, clue: "In Japan, it is a wildly popular tradition to eat Christmas dinner from this American fast-food chain.", answer: "KFC" },
            { value: 300, clue: "Traditional Italian-American Christmas Eve dinner featuring seafood is known as the Feast of the Seven ___.", answer: "Fishes" },
            { value: 400, clue: "The first gingerbread houses were inspired by this famous Brothers Grimm fairy tale.", answer: "Hansel and Gretel" }
          ]
        },
        {
          category: "Santa Lore",
          clues: [
            { value: 100, clue: "This reindeer shares a name with the Roman god of love.", answer: "Cupid" },
            { value: 200, clue: "This beverage company helped popularize the modern red-and-white image of Santa in the 1930s.", answer: "Coca-Cola" },
            { value: 300, clue: "In Central European folklore, this horned, furry figure punishes naughty children at Christmas.", answer: "Krampus" },
            { value: 400, clue: "NORAD's Santa Tracker started by accident in 1955 after a misprinted phone number in a newspaper ad for this store.", answer: "Sears" }
          ]
        },
        {
          category: "Traditions",
          clues: [
            { value: 100, clue: "Standing under this parasitic plant traditionally calls for a kiss.", answer: "Mistletoe" },
            { value: 200, clue: "This shiny tree decoration was originally made from real strands of silver in Germany.", answer: "Tinsel" },
            { value: 300, clue: "December 26th is celebrated as this holiday in the UK, Canada, and Australia.", answer: "Boxing Day" },
            { value: 400, clue: "In 'A Christmas Carol', this is the name of Ebenezer Scrooge's deceased business partner.", answer: "Jacob Marley" }
          ]
        }
      ],
      final: {
        category: "Holiday Box Office",
        clue: "Released in 2018, this animated film became the highest-grossing Christmas movie of all time worldwide.",
        answer: "The Grinch"
      }
    },
    scavenger: {
      type: "sprint",
      title: "12 Days Scavenger Hunt 2.0",
      familySafe: true,
      sprints: [
        { prompt: "Bring back the most questionable giftable item in your house!", seconds: 60 },
        { prompt: "Make a holiday hat using only kitchen or bathroom items!", seconds: 60 }
      ],
      votePoints: [30, 20, 10]
    },
    connections: {
      type: "connections",
      title: "Christmas Connections",
      familySafe: true,
      mistakesAllowed: 4,
      groups: [
        { name: "Words After 'Santa'", items: ["Claus", "Hat", "Sleigh", "Workshop"], difficulty: 1 },
        { name: "Reindeer", items: ["Dasher", "Vixen", "Comet", "Cupid"], difficulty: 2 },
        { name: "Christmas Movie Leads", items: ["Buddy", "Kevin", "Clark", "Scrooge"], difficulty: 3 },
        { name: "Things Hung on a Tree", items: ["Tinsel", "Garland", "Star", "Ornament"], difficulty: 4 }
      ]
    }
  }
};

// ---------- Helpers ----------
function clearTimers() {
  if (hostClockInterval) clearInterval(hostClockInterval);
  hostClockInterval = null;
  if (triviaClockInterval) clearInterval(triviaClockInterval);
  triviaClockInterval = null;
  if (jeopardyThinkTimer) clearTimeout(jeopardyThinkTimer);
  jeopardyThinkTimer = null;
}

function clearListeners() {
  activeUnsubscribers.forEach(fn => fn());
  activeUnsubscribers = [];
  stopConfetti();
  stopMusic();
  clearTimers();
  const oldBar = document.getElementById("audioControlsBar");
  if (oldBar) oldBar.remove();
  const oldPause = document.getElementById("pauseOverlay");
  if (oldPause) oldPause.remove();
  ["stageFooter", "countdownOverlay", "pgeToast", "phoneBar"].forEach(id => { const el = document.getElementById(id); if (el) el.remove(); });
  closeModal();
  stopFx();
  stopClip();
}

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function getRoute() {
  const hash = window.location.hash || "#/";
  const [path, queryStr] = hash.split("?");
  return { path, params: new URLSearchParams(queryStr || "") };
}

function getBaseUrl() {
  return `${window.location.origin}${window.location.pathname}`;
}

function escapeHtml(str) {
  return String(str || "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

function normalizeAnswer(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^\w\s]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(the|a|an)\s+/, "");
}

function isExactMatch(submittedText, item) {
  const norm = normalizeAnswer(submittedText);
  if (!norm) return false;
  const accepted = [...(item.answers || []), ...(item.aliases || [])].map(normalizeAnswer);
  return accepted.includes(norm);
}

function getVisibleItems(round, mode) {
  const items = round && Array.isArray(round.items) ? round.items : [];
  if (mode === "family") return items.filter(it => it.familySafe !== false);
  return items;
}

// Board values are used exactly as set on each square (no automatic /10 scaling).
function boardVal(round, v) {
  return Number(v) || 0;
}
function boardTop(round) {
  const vals = ((round && round.columns) || []).flatMap(c =>
    (c.clues || []).filter(cl => cl && !cl.deleted).map(cl => boardVal(round, cl.value))
  );
  return Math.max(0, ...vals);
}

// Picture styles on a trivia question:
//   zoom:   zoomLevels [4, 2, 1]            host zooms out step by step
//   blur:   reveal "blur" + blurLevels [28, 14, 6] (px)   host makes it clearer
//   invert: reveal "invert"                  negative colors until the reveal
// pointsByLevel gives the points at each step (zoom and blur).
function numList(v) {
  if (Array.isArray(v)) return v.map(Number).filter(n => Number.isFinite(n));
  if (typeof v === "string") return v.split(/[,\s]+/).filter(Boolean).map(Number).filter(n => Number.isFinite(n));
  if (v && typeof v === "object") {
    return Object.keys(v).sort((a, b) => Number(a) - Number(b)).map(k => Number(v[k])).filter(n => Number.isFinite(n));
  }
  return [];
}
function picMode(item) {
  if (!item || !(item.image || item.gif)) return "";
  if (item.reveal === "blur" && numList(item.blurLevels).length) return "blur";
  if (item.reveal === "invert") return "invert";
  if (numList(item.zoomLevels).length) return "zoom";
  return "";
}
function picSteps(item) {
  const m = picMode(item);
  return m === "zoom" ? numList(item.zoomLevels).length : m === "blur" ? numList(item.blurLevels).length : 1;
}
function picStyle(item, idx = 0, phone = false) {
  const m = picMode(item);
  const steps = picSteps(item);
  const i = Math.max(0, Math.min(Number(idx) || 0, steps - 1));
  if (m === "zoom") return `transform: scale(${numList(item.zoomLevels)[i] || 1});`;
  if (m === "blur") {
    const px = (numList(item.blurLevels)[i] || 0) * (phone ? 0.5 : 1);
    return px > 0 ? `filter: blur(${px}px); transform: scale(1.06);` : "";
  }
  if (m === "invert") return "filter: invert(1);";
  return "";
}

function getItemPoints(item, zoomIndex = 0) {
  const levels = numList(item && item.pointsByLevel);
  if (levels.length > 0) {
    const i = Math.max(0, Math.min(Number(zoomIndex) || 0, levels.length - 1));
    return levels[i];
  }
  return Number(item && item.points) || 10;
}

function getYouTubeEmbedUrl(url, start, end) {
  if (!url) return null;
  const m = String(url).match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  if (!m) return null;
  const params = new URLSearchParams({ rel: "0", modestbranding: "1" });
  if (start) params.set("start", String(start));
  if (end) params.set("end", String(end));
  return `https://www.youtube.com/embed/${m[1]}?${params.toString()}`;
}

// The YouTube clip that belongs on screen right now (Jeopardy clue or trivia question), or null.
function currentClip(val, state, meta) {
  if (state.phase === "jeopardy_clue" && state.activeClue) {
    return clipFor(state.activeClue, `jc:${state.activeClue.itemId}`);
  }
  if (state.phase === "trivia_question") {
    const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
    const item = round && getVisibleItems(round, meta.mode || "friends")[state.currentItemIndex || 0];
    return item ? clipFor(item, `tq:${state.currentRoundId}:${item.id}`) : null;
  }
  return null;
}

// Host's Play / Pause / Replay row for a YouTube clip. The Big Screen follows state.media.
function clipControlsHtml(clip, cmd) {
  if (!clip) return "";
  const playing = cmd && cmd.key === clip.key && (cmd.action === "play" || cmd.action === "restart");
  const range = clip.start || clip.end ? ` · ${clip.start ? `from ${clip.start}s` : ""}${clip.end ? ` to ${clip.end}s` : ""}` : "";
  return `
    <div class="clip-controls">
      <span class="muted small">${clip.audioOnly ? "🎵 Music clip (picture hidden)" : "🎬 Video clip"}${range}</span>
      <button id="clipToggleBtn" class="btn btn-sm ${playing ? "" : "btn-gold"}" data-action="${playing ? "pause" : "play"}" title="Shortcut: M">${playing ? "⏸ Pause" : "▶ Play on screen"}</button>
      <button id="clipReplayBtn" class="btn btn-ghost btn-sm">⟲ Replay</button>
    </div>`;
}

function wireClipControls(roomCode, clip) {
  if (!clip) return;
  const send = (action) => update(ref(db, `rooms/${roomCode}/state`), { media: { key: clip.key, action, at: Date.now() } });
  const t = document.getElementById("clipToggleBtn");
  if (t) t.onclick = () => send(t.dataset.action);
  const r = document.getElementById("clipReplayBtn");
  if (r) r.onclick = () => send("restart");
}

// opts.clipSlot: YouTube video/audio becomes an empty .media-slot that the
// Big Screen's host-controlled player (media.js) sits on top of.
function renderMediaBlock(obj, opts = {}) {
  if (!obj) return "";
  let html = "";
  const imgUrl = obj.image || obj.introImage || obj.gif;
  let videoUrl = obj.video || obj.introVideo;
  let audioUrl = obj.audio || obj.introAudio;

  if (opts.clipSlot) {
    const clip = clipFor(obj, "x");
    if (clip) {
      html += `<div class="media-embed-box media-slot ${clip.audioOnly ? "audio-slot" : ""}"></div>`;
      if (clip.audioOnly) audioUrl = null; else videoUrl = null;
    }
  }

  if (imgUrl) {
    if (opts.picIdx !== undefined && picMode(obj)) {
      html += `<div class="zoom-frame ${opts.phone ? "phone-zoom" : ""}"><img ${opts.imgId ? `id="${opts.imgId}"` : ""} class="zoom-img" src="${escapeHtml(imgUrl)}" style="${picStyle(obj, opts.picIdx, opts.phone)}" /></div>`;
    } else {
      html += `<div class="media-embed-box" ${opts.phone ? `style="max-height: 200px;"` : ""}><img src="${escapeHtml(imgUrl)}" alt="Media" ${opts.phone ? `style="max-height: 200px;"` : ""} /></div>`;
    }
  }

  if (videoUrl && !opts.phone) {
    const yt = getYouTubeEmbedUrl(videoUrl, obj.videoStart, obj.videoEnd);
    if (yt) {
      html += `<div class="media-embed-box"><iframe src="${yt}" allow="autoplay; encrypted-media" allowfullscreen></iframe></div>`;
    } else {
      html += `<div class="media-embed-box"><video src="${escapeHtml(videoUrl)}" controls playsinline></video></div>`;
    }
  }

  if (audioUrl && !opts.phone) {
    html += `<div class="audio-player-box"><audio src="${escapeHtml(audioUrl)}" controls></audio></div>`;
  }

  return html;
}

function renderLockInPills(playersObj, submittedMap, meta = {}) {
  const entries = Object.entries(playersObj || {});
  if (entries.length === 0) return "";
  return entries.map(([uid, p]) => {
    const done = !!(submittedMap && submittedMap[uid]);
    return `<div class="player-chip ${done ? "locked-in" : ""}">${avatarHtml(p, uid, meta, "xs")}${escapeHtml(p.name)} <span class="lock-mark">${done ? "✓" : "…"}</span></div>`;
  }).join("");
}

function applyThemeCss(cssText) {
  const styleTag = document.getElementById("dynamic-theme");
  if (styleTag.textContent === (cssText || "")) return;
  styleTag.textContent = cssText || "";
  // Switching back to a theme with no custom font restores the default font.
  const match = (cssText || "").match(/--font-url:\s*["']([^"']+)["']/);
  const fontHref = (match && match[1]) || DEFAULT_FONT_URL;
  const fontLink = document.getElementById("theme-font");
  if (fontLink && fontLink.getAttribute("href") !== fontHref) fontLink.href = fontHref;
}

function validateCartridge(data) {
  const errors = [];
  if (!data || typeof data !== "object") return ["File is not a valid JSON object."];
  if (!data.title) errors.push("Missing 'title' field.");
  if (!Array.isArray(data.playlist) || data.playlist.length === 0) errors.push("Missing or empty 'playlist' array.");
  if (!data.rounds || typeof data.rounds !== "object") errors.push("Missing 'rounds' object.");
  if (Array.isArray(data.playlist) && data.rounds) {
    data.playlist.forEach((id) => {
      if (!data.rounds[id]) errors.push(`Playlist references round '${id}', which is missing from 'rounds'.`);
      else if (!data.rounds[id].title || !data.rounds[id].type) errors.push(`Round '${id}' needs both a 'title' and 'type'.`);
    });
  }
  return errors;
}

// Atomic score change. A transaction means two grades landing at the same
// moment can't overwrite each other, and a removed player is never re-created
// as a nameless "ghost" just because points were sent to them.
// Every change is also written to the room's score log (host panel, with Undo).
// log = { reason, kind, roundId, itemId, prevPts, prevStatus, isUndo, force }
async function adjustPlayerScore(roomCode, uid, delta, log = {}) {
  if (!uid || (!delta && !log.force)) return;
  let name = null;
  if (delta) {
    const res = await runTransaction(ref(db, `rooms/${roomCode}/players/${uid}`), (p) => {
      if (p === null) return null; // not cached yet or removed: Firebase retries with the server copy
      p.score = (Number(p.score) || 0) + delta;
      return p;
    });
    if (!res.committed || !res.snapshot.exists()) return;
    name = res.snapshot.val().name;
  } else {
    const n = await get(ref(db, `rooms/${roomCode}/players/${uid}/name`));
    name = n.exists() ? n.val() : null;
  }
  const entry = {
    uid, name: name || "Player", delta: delta || 0,
    reason: log.reason || "Score change", kind: log.kind || "manual",
    roundId: log.roundId, itemId: log.itemId, prevPts: log.prevPts, prevStatus: log.prevStatus,
    isUndo: log.isUndo || null, ts: serverTimestamp()
  };
  Object.keys(entry).forEach(k => (entry[k] === undefined || entry[k] === null) && delete entry[k]);
  try { await push(ref(db, `rooms/${roomCode}/scoreLog`), entry); scoreLogBlocked = false; }
  catch (e) { scoreLogBlocked = true; console.warn("Score log not saved (database rules need rooms/$code/scoreLog):", e); }
}
let scoreLogBlocked = false; // true when the database rules reject scoreLog writes

const GRADE_REASONS = { auto: "Auto-match", full: "Full points", half: "Half points", zero: "Marked wrong" };

// Atomic grading. The points difference is computed inside the transaction,
// so repeated or simultaneous grading of the same answer (auto-match firing on
// every render, two host tabs open, a fast double-click) can never award twice.
// opts.onlyIfUngraded: used by auto-match so it never overrides a host decision.
async function gradeAnswer(roomCode, roundId, itemId, uid, newPoints, statusLabel, opts = {}) {
  const ansRef = ref(db, `rooms/${roomCode}/answers/${roundId}/${itemId}/${uid}`);
  let diff = 0, prevPts = 0, prevStatus = null, changed = false;
  const result = await runTransaction(ansRef, (cur) => {
    if (cur === null) return null;
    if (opts.onlyIfUngraded && (cur.graded || cur.autoBlocked)) return; // abort: already decided
    prevPts = Number(cur.awarded || 0);
    prevStatus = cur.graded ? (cur.gradeStatus || "full") : null;
    diff = newPoints - prevPts;
    changed = prevStatus !== statusLabel || diff !== 0;
    // statusLabel null = undo back to "needs a decision"; autoBlocked stops auto-match re-grading it
    if (statusLabel === null) return { ...cur, graded: false, awarded: 0, gradeStatus: null, autoBlocked: true };
    return { ...cur, graded: true, awarded: newPoints, gradeStatus: statusLabel };
  });
  if (result.committed && result.snapshot.exists() && changed) {
    const label = statusLabel === null ? "Grade undone" : (GRADE_REASONS[statusLabel] || "Graded");
    await adjustPlayerScore(roomCode, uid, diff, {
      kind: "grade", roundId, itemId, prevPts, prevStatus: prevStatus || "none", force: true,
      reason: `${itemId === "final" ? "Final · " : ""}${label}`,
      ...(opts.log || {})
    });
  }
}

// Fire-and-forget guard so a render loop doesn't launch the same write many times.
const inFlight = new Set();
function once(key, fn) {
  if (inFlight.has(key)) return;
  inFlight.add(key);
  Promise.resolve().then(fn).catch(err => console.error(key, err)).finally(() => inFlight.delete(key));
}

// Only touch the DOM when the markup actually changed. Stops phones from
// flickering, losing scroll position, and re-decoding drawing images on every
// unrelated database update (another player joining, answering, etc.).
function diffView(el) {
  return new Proxy(el, {
    get(t, prop) {
      const v = t[prop];
      return typeof v === "function" ? v.bind(t) : v;
    },
    set(t, prop, value) {
      if (prop === "innerHTML") {
        if (t.__pgeHtml === value && t.firstChild === t.__pgeFirst) return true;
        t.innerHTML = value;
        t.__pgeHtml = value;
        t.__pgeFirst = t.firstChild;
        return true;
      }
      t[prop] = value;
      return true;
    }
  });
}

function syncPauseOverlay(isPaused) {
  const existing = document.getElementById("pauseOverlay");
  if (isPaused && !existing) {
    const el = document.createElement("div");
    el.id = "pauseOverlay";
    el.className = "pause-overlay";
    el.innerHTML = `
      <h1 style="font-size: 3.4rem; color: var(--highlight); margin-bottom: 12px;">⏸ Game Paused</h1>
      <p style="font-size: 1.4rem; opacity: 0.9;">Refill your drink — we'll be right back!</p>
    `;
    document.body.appendChild(el);
  } else if (!isPaused && existing) {
    existing.remove();
  }
}

// ---------- Confetti ----------
function startConfetti() {
  if (confettiAnimId) return;
  const canvas = document.createElement("canvas");
  canvas.id = "confetti-canvas";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const rawColors = getComputedStyle(document.documentElement).getPropertyValue("--confetti") || "#C8102E, #F2B93B, #FFF4DC, #2E9E6B";
  const colors = rawColors.split(",").map(c => c.trim()).filter(Boolean);
  const pieces = Array.from({ length: 110 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height - canvas.height,
    w: 8 + Math.random() * 6,
    h: 12 + Math.random() * 8,
    color: colors[Math.floor(Math.random() * colors.length)],
    vy: 2 + Math.random() * 4,
    vx: (Math.random() - 0.5) * 2,
    rot: Math.random() * Math.PI * 2,
    vrot: (Math.random() - 0.5) * 0.15
  }));

  function loop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pieces.forEach(p => {
      p.y += p.vy;
      p.x += p.vx;
      p.rot += p.vrot;
      if (p.y > canvas.height) { p.y = -20; p.x = Math.random() * canvas.width; }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });
    confettiAnimId = requestAnimationFrame(loop);
  }
  loop();
}

function stopConfetti() {
  if (confettiAnimId) cancelAnimationFrame(confettiAnimId);
  confettiAnimId = null;
  const old = document.getElementById("confetti-canvas");
  if (old) old.remove();
}

// ---------- UI HELPERS (modal, toast, copy) ----------
function openModal({ title, body, foot = "" }) {
  closeModal();
  const el = document.createElement("div");
  el.className = "modal-backdrop";
  el.id = "pgeModal";
  el.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="modal-head"><h3>${escapeHtml(title)}</h3><button class="icon-btn" data-close aria-label="Close">✕</button></div>
      <div class="modal-body">${body}</div>
      ${foot ? `<div class="modal-foot">${foot}</div>` : ""}
    </div>`;
  el.addEventListener("click", (e) => { if (e.target === el || e.target.closest("[data-close]")) closeModal(); });
  const esc = (e) => { if (e.key === "Escape") closeModal(); };
  document.addEventListener("keydown", esc);
  el._esc = esc;
  document.body.appendChild(el);
  return el;
}

function closeModal() {
  const el = document.getElementById("pgeModal");
  if (!el) return;
  document.removeEventListener("keydown", el._esc);
  el.remove();
}

function toast(msg) {
  const old = document.getElementById("pgeToast");
  if (old) old.remove();
  const el = document.createElement("div");
  el.id = "pgeToast";
  el.className = "toast";
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2200);
}

async function copyText(text, msg = "Copied!") {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch (e) { window.prompt("Copy this:", text); }
}

// ---------- ROUND TITLE CARDS ----------
const ROUND_TYPES = {
  trivia: { label: "Trivia", icon: "🧠" },
  jeopardy: { label: "Jeopardy", icon: "🎯" },
  draw: { label: "Draw & Guess", icon: "🎨" },
  sprint: { label: "Scavenger Sprint", icon: "🏃" },
  connections: { label: "Connections", icon: "🧩" }
};

const PHASE_LABELS = {
  lobby: "Lobby", round_intro: "Round intro", trivia_question: "Question live", trivia_reveal: "Answer revealed",
  jeopardy_board: "Jeopardy board", jeopardy_clue: "Clue live", jeopardy_final_wager: "Final wagers",
  jeopardy_final_clue: "Final Jeopardy", jeopardy_final_reveal: "Final reveal",
  draw_canvas: "Drawing", draw_guess: "Guessing", draw_reveal: "Drawing reveal",
  sprint_timer: "Sprint running", sprint_vote: "Voting", sprint_reveal: "Sprint results",
  connections_play: "Connections live", connections_reveal: "Connections reveal",
  standings: "Standings", podium: "Podium"
};
const IDLE_PHASES = ["lobby", "standings", "podium"];

function plural(n, word) { return `${n} ${word}${n === 1 ? "" : "s"}`; }

function defaultRules(round, mode) {
  if (round.type === "jeopardy") {
    const cols = round.columns || [];
    const rows = Math.max(0, ...cols.map(c => (c.clues || []).length));
    return [
      { icon: "🔔", text: "Buzz in on your phone", sub: "First buzz gets to answer" },
      { icon: "➖", text: "Wrong answers cost points", sub: "Then the buzzers reopen" },
      { icon: "✨", text: `${cols.length} categories × ${rows}`, sub: round.final ? "Plus a Final Jeopardy wager" : "Watch for hidden Daily Doubles" }
    ];
  }
  if (round.type === "draw") {
    return [
      { icon: "🤫", text: "Draw your secret prompt", sub: `${round.drawSeconds || 90} seconds on your phone` },
      { icon: "🤔", text: "Guess everyone else's", sub: "Type guesses on your phone" },
      { icon: "🏅", text: "Points for both", sub: "Artists score when people guess right" }
    ];
  }
  if (round.type === "sprint") {
    const n = (round.sprints || []).length;
    return [
      { icon: "🏃", text: "Race the clock", sub: plural(n, "challenge") },
      { icon: "🗳️", text: "Vote for the best", sub: "On your phone" },
      { icon: "🏆", text: "Top votes win points", sub: `${(round.votePoints || [30, 20, 10]).join(" / ")} pts` }
    ];
  }
  if (round.type === "connections") {
    return [
      { icon: "🧩", text: "Find 4 groups of 4", sub: "Tap four words, then submit" },
      { icon: "❤️", text: `${round.mistakesAllowed || 4} mistakes allowed`, sub: "Everyone plays at once" },
      { icon: "⚡", text: "Fewest mistakes wins", sub: "Results reveal on the big screen" }
    ];
  }
  const items = getVisibleItems(round, mode);
  const zoomItem = items.find(i => picSteps(i) > 1);
  const secs = (items.find(i => i.seconds) || {}).seconds;
  const rules = [{ icon: "📱", text: "Answer on your phone", sub: "Capitals and punctuation don't matter" }];
  if (zoomItem) {
    const pts = numList(zoomItem.pointsByLevel);
    rules.push({ icon: picMode(zoomItem) === "blur" ? "🌫️" : "🔍", text: pts.length ? `${pts.join(" → ")} pts` : "Answer early for more", sub: picMode(zoomItem) === "blur" ? "Points drop as the picture gets clearer" : "Points drop as it zooms out" });
  } else if (items.length) {
    const pts = [...new Set(items.map(i => getItemPoints(i)))];
    rules.push({ icon: "⭐", text: pts.length === 1 ? `${pts[0]} pts each` : `${Math.min(...pts)}–${Math.max(...pts)} pts`, sub: "Host reviews close answers" });
  }
  if (items.some(i => picMode(i) === "invert")) rules.push({ icon: "🔄", text: "Negative colors", sub: "The real picture shows at the reveal" });
  rules.push(secs
    ? { icon: "⏱️", text: `${secs} seconds each`, sub: `${plural(items.length, "question")} this round` }
    : { icon: "🎙️", text: plural(items.length, "question"), sub: "The host sets the pace" });
  return rules;
}

// Rules can be objects {icon, text, sub} or strings like "📱 Answer on your phone | Spelling is forgiven".
function parseRule(r) {
  if (r && typeof r === "object") return { icon: r.icon || "•", text: r.text || "", sub: r.sub || "" };
  const [main, sub = ""] = String(r || "").split("|").map(x => x.trim());
  const m = main.match(/^(\p{Extended_Pictographic}[️‍\p{Extended_Pictographic}]*)\s*(.*)$/u);
  return m ? { icon: m[1], text: m[2], sub } : { icon: "•", text: main, sub };
}

function getRoundCard(val, roundId) {
  const cart = val.cartridge || {};
  const round = cart.rounds && cart.rounds[roundId];
  if (!round) return null;
  const mode = (val.meta && val.meta.mode) || "friends";
  const skipped = (val.state && val.state.skippedRounds) || {};
  const visible = (val.playlist || []).filter(id => cart.rounds[id] && !skipped[id] && !(mode === "family" && cart.rounds[id].familySafe === false));
  const t = ROUND_TYPES[round.type] || { label: round.type || "Round", icon: "🎲" };
  let rules;
  if (Array.isArray(round.rules) && round.rules.length) rules = round.rules.map(parseRule);
  else if (typeof round.rules === "string" && round.rules.trim()) rules = round.rules.split(/\n|;/).map(s => s.trim()).filter(Boolean).map(parseRule);
  else rules = defaultRules(round, mode);
  const accent = /^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(round.accentColor || "") ? round.accentColor : "";
  return {
    round, roundId,
    index: visible.indexOf(roundId),
    total: visible.length,
    icon: round.icon || t.icon,
    typeLabel: t.label,
    title: round.title || "Next round",
    subtitle: round.subtitle || "",
    description: round.description || "",
    rules: rules.slice(0, 4),
    accent
  };
}

function renderIntroCardHtml(card) {
  const pips = card.total > 1
    ? `<div class="ri-pips anim a1">${Array.from({ length: card.total }, (_, i) => `<span class="pip ${i < card.index ? "done" : i === card.index ? "now" : ""}"></span>`).join("")}</div>`
    : "";
  return `
    <div class="ri play" ${card.accent ? `style="--ri-accent: ${card.accent};"` : ""}>
      ${pips}
      <div class="ri-kicker anim a1">${card.index >= 0 ? `Round ${card.index + 1} of ${card.total}` : "Up next"}</div>
      <div class="ri-medal anim a2">${escapeHtml(card.icon)}</div>
      <h1 class="ri-title display grad-text anim a3"><span class="shine" data-t="${escapeHtml(card.title)}">${escapeHtml(card.title)}</span></h1>
      ${card.subtitle ? `<div class="ri-sub anim a4">${escapeHtml(card.subtitle)}</div>` : ""}
      ${card.description ? `<p class="ri-desc anim a5">${escapeHtml(card.description)}</p>` : ""}
      ${renderMediaBlock(card.round) ? `<div class="ri-media anim a5">${renderMediaBlock(card.round)}</div>` : ""}
      <div class="ri-rules anim a6">
        ${card.rules.map(r => `<div class="ri-rule"><span class="ri-ic">${escapeHtml(r.icon)}</span><div>${escapeHtml(r.text)}${r.sub ? `<small>${escapeHtml(r.sub)}</small>` : ""}</div></div>`).join("")}
      </div>
      <span class="chip ri-type anim a6">${escapeHtml(card.typeLabel)}</span>
    </div>`;
}

function renderUpNextHtml(card) {
  return `
    <div class="card up-next">
      <div class="kicker">${card.index >= 0 ? `Round ${card.index + 1} of ${card.total}` : "Up next"}</div>
      <div class="un-ic">${escapeHtml(card.icon)}</div>
      <h1 class="display grad-text">${escapeHtml(card.title)}</h1>
      ${card.subtitle ? `<p class="muted" style="font-style: italic;">${escapeHtml(card.subtitle)}</p>` : ""}
      ${card.description ? `<p style="font-size: 0.95rem;">${escapeHtml(card.description)}</p>` : ""}
      <div class="un-rules">
        ${card.rules.map(r => `<div class="un-rule"><span>${escapeHtml(r.icon)}</span><div>${escapeHtml(r.text)}${r.sub ? `<small>${escapeHtml(r.sub)}</small>` : ""}</div></div>`).join("")}
      </div>
      <p class="muted">Get ready<span class="dots-anim"><span>.</span><span>.</span><span>.</span></span></p>
    </div>`;
}

// ---------- ROOM ACCESS (set up ahead, open from any device, delete) ----------
const HOST_ROOMS_KEY = "pge_host_rooms";

function getHostRooms() {
  try {
    const list = JSON.parse(localStorage.getItem(HOST_ROOMS_KEY) || "[]");
    const legacy = localStorage.getItem("pge_host_room");
    if (legacy && !list.some(r => r.code === legacy)) list.push({ code: legacy, title: "", key: "" });
    return list;
  } catch (e) { return []; }
}

function saveHostRoom(entry) {
  const prev = getHostRooms().find(r => r.code === entry.code) || {};
  const list = getHostRooms().filter(r => r.code !== entry.code);
  list.unshift({ ...prev, ...Object.fromEntries(Object.entries(entry).filter(([, v]) => v)), savedAt: Date.now() });
  localStorage.setItem(HOST_ROOMS_KEY, JSON.stringify(list.slice(0, 40)));
}

function forgetHostRoom(code) {
  localStorage.setItem(HOST_ROOMS_KEY, JSON.stringify(getHostRooms().filter(r => r.code !== code)));
  if (localStorage.getItem("pge_host_room") === code) localStorage.removeItem("pge_host_room");
}

function generateHostKey() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint32Array(8)), n => chars[n % chars.length]).join("");
}
function normalizeKey(k) { return String(k || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }
function formatKey(k) { return k ? `${k.slice(0, 4)}-${k.slice(4)}` : ""; }
function hostLinkFor(code, key) { return `${getBaseUrl()}#/host?room=${code}&key=${key}`; }

// undefined = this device isn't allowed to read it (strict rules), null = no key yet
async function readRoomSecret(code) {
  try {
    const s = await get(ref(db, `roomSecrets/${code}`));
    return s.exists() ? s.val() : null;
  } catch (e) { return undefined; }
}

async function createHostKey(code) {
  const key = generateHostKey();
  await set(ref(db, `roomSecrets/${code}`), { key, createdAt: serverTimestamp() });
  saveHostRoom({ code, key });
  return key;
}

async function createRoom(title) {
  let code = generateRoomCode();
  for (let tries = 0; tries < 10 && (await get(ref(db, `rooms/${code}/meta`))).exists(); tries++) code = generateRoomCode();
  const cleanTitle = String(title || "").trim().slice(0, 60);
  await set(ref(db, `rooms/${code}/meta`), {
    createdAt: serverTimestamp(),
    hostUid: currentUser.uid,
    cartridgeTitle: cleanTitle || "Party Game Night",
    roomNamed: !!cleanTitle, // a name the host typed survives loading a game
    mode: "friends",
    status: "lobby",
    themePreset: "christmas",
    themeCss: "",
    holdMusicUrl: ""
  });
  await set(ref(db, `rooms/${code}/state`), { currentRoundId: null, phase: "lobby", buzzersOpen: false, paused: false });
  let key = "";
  try { key = await createHostKey(code); }
  catch (e) { console.warn("Host key not saved (database rules need the roomSecrets section):", e); }
  saveHostRoom({ code, title: cleanTitle || "Party Game Night", key });
  localStorage.setItem("pge_host_room", code);
  return code;
}

async function checkHostAccess(code) {
  const metaSnap = await get(ref(db, `rooms/${code}/meta`));
  if (!metaSnap.exists()) return { ok: false, reason: "missing" };
  const meta = metaSnap.val();
  if (meta.hostUid === currentUser.uid) {
    const sec = await readRoomSecret(code);
    return { ok: true, meta, creator: true, key: (sec && sec.key) || "" };
  }
  let claim = null;
  try {
    const c = await get(ref(db, `hostClaims/${code}/${currentUser.uid}`));
    claim = c.exists() ? c.val() : null;
  } catch (e) { /* no access */ }
  if (claim) {
    const sec = await readRoomSecret(code);
    if (sec && sec.key === claim) return { ok: true, meta, creator: false, key: claim };
  }
  return { ok: false, reason: "nokey", meta };
}

async function claimHost(code, enteredKey) {
  const key = normalizeKey(enteredKey);
  const bad = { ok: false, msg: "That host key doesn't match this room. Check it in Room settings on the device that created the room." };
  if (key.length < 6) return { ok: false, msg: "That host key looks too short. It's 8 letters/numbers, like ABCD-2345." };
  const sec = await readRoomSecret(code);
  if (sec === null) return { ok: false, msg: "This room doesn't have a host key yet. Open it on the device that created it, then use Room settings → Create host key." };
  if (sec && sec.key !== key) return bad;
  try { await set(ref(db, `hostClaims/${code}/${currentUser.uid}`), key); }
  catch (e) { return bad; }
  const check = await checkHostAccess(code);
  if (!check.ok) {
    try { await remove(ref(db, `hostClaims/${code}/${currentUser.uid}`)); } catch (e) {}
    return bad;
  }
  saveHostRoom({ code, title: check.meta.cartridgeTitle, key });
  return { ok: true };
}

// Firebase shows a delete locally before the server accepts it. While one is in
// flight, the host view must not treat "room vanished" as done: if the rules
// reject it, the room reappears a moment later.
let pendingDeleteCode = null;

async function deleteRoom(code) {
  pendingDeleteCode = code;
  try {
    try {
      await update(ref(db), { [`rooms/${code}`]: null, [`roomSecrets/${code}`]: null, [`hostClaims/${code}`]: null });
    } catch (e) {
      // Older rule sets may not know about roomSecrets/hostClaims: delete the room itself.
      await remove(ref(db, `rooms/${code}`));
    }
  } catch (e) {
    const err = new Error(/permission/i.test(e.message)
      ? "your Firebase rules don't allow deleting rooms yet. Publish the updated database.rules.json (see HOSTING_GUIDE.md), or delete it under rooms/ in the Firebase console."
      : e.message);
    throw err;
  } finally {
    pendingDeleteCode = null;
  }
  forgetHostRoom(code);
}

// Puts a game into a room. Used by the host panel and by the game library.
async function loadCartridgeIntoRoom(roomCode, data) {
  const errors = validateCartridge(data);
  if (errors.length) { const e = new Error(errors.join(" ")); e.cartridgeErrors = errors; throw e; }
  const named = (await get(ref(db, `rooms/${roomCode}/meta/roomNamed`))).val() === true;
  const updates = {
    cartridge: data,
    playlist: data.playlist,
    "meta/gameTitle": data.title,
    "meta/mode": data.defaultMode || "friends",
    "state/skippedRounds": {},
    "state/usedTiles": {},
    "state/completedRounds": {}
  };
  if (!named) updates["meta/cartridgeTitle"] = data.title;
  if (data.holdMusicUrl) updates["meta/holdMusicUrl"] = data.holdMusicUrl;
  if (data.themePreset && THEME_PRESETS[data.themePreset]) {
    updates["meta/themePreset"] = data.themePreset;
    updates["meta/themeCss"] = THEME_PRESETS[data.themePreset].css;
  }
  await update(ref(db, `rooms/${roomCode}`), updates);
  if (!named) saveHostRoom({ code: roomCode, title: data.title });
}

// ---------- GOOGLE SIGN-IN (hosts and game builders only; players never sign in) ----------
// Signing in upgrades this browser's anonymous account, so its user id (and
// every room it created) stays the same. If the Google account was already
// used on another device, we switch to that account and reopen this device's
// rooms with their saved host keys.
function isGoogleUser(u = currentUser) { return !!(u && u.providerData && u.providerData.some(p => p.providerId === "google.com")); }

async function reclaimSavedRooms() {
  for (const r of getHostRooms()) {
    if (!r.key) continue;
    try { await claimHost(r.code, r.key); } catch (e) { /* room gone or key changed */ }
  }
}

// Linking a guest account to Google keeps the uid but not the Google name and
// photo, so copy them over from the Google profile.
async function fillProfileFromGoogle(user) {
  if (!user || user.isAnonymous || (user.displayName && user.photoURL)) return;
  const g = (user.providerData || []).find(p => p.providerId === "google.com");
  if (!g) return;
  try { await updateProfile(user, { displayName: user.displayName || g.displayName || null, photoURL: user.photoURL || g.photoURL || null }); }
  catch (e) { /* not important */ }
}

async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  try {
    const res = await linkWithPopup(auth.currentUser, provider);
    currentUser = res.user;
    await fillProfileFromGoogle(res.user);
    await res.user.getIdToken(true); // the database rules need the email in the token
  } catch (e) {
    if (e.code === "auth/credential-already-in-use" || e.code === "auth/email-already-in-use") {
      const cred = GoogleAuthProvider.credentialFromError(e);
      if (!cred) throw e;
      const res = await signInWithCredential(auth, cred);
      currentUser = res.user;
      await reclaimSavedRooms();
    } else if (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request") {
      return false;
    } else if (e.code === "auth/operation-not-allowed" || e.code === "auth/unauthorized-domain") {
      throw new Error(e.code === "auth/unauthorized-domain"
        ? "this web address isn't on Firebase's list of authorized domains yet (Firebase console → Authentication → Settings → Authorized domains)."
        : "Google sign-in isn't switched on yet (Firebase console → Authentication → Sign-in method → Google).");
    } else throw e;
  }
  return true;
}

let reclaimAfterSignOut = false;
async function signOutGoogle() {
  reclaimAfterSignOut = true;
  await signOut(auth); // onAuthStateChanged signs in anonymously again
}

// Everything the builder needs from the app, so builder.js stays separate.
function builderCtx() {
  return {
    db, auth, get user() { return currentUser; }, appEl,
    escapeHtml, toast, openModal, closeModal, copyText, plural,
    validateCartridge, getRoundCard, renderIntroCardHtml, ROUND_TYPES, THEME_PRESETS, SAMPLE_CARTRIDGE,
    createRoom, loadCartridgeIntoRoom, isGoogleUser, signInWithGoogle, signOutGoogle,
    get routeSeq() { return routeSeq; }
  };
}

// ---------- HOME VIEW ----------
function renderHome() {
  appEl.className = "container center-stack";
  appEl.innerHTML = `
    <div class="home-hero">
      <div class="kicker">Party Game Engine</div>
      <h1 class="display grad-text">Game night, hosted.</h1>
      <p class="muted">Trivia, Jeopardy, drawing and more. One big screen, played from every phone.</p>
    </div>
    <div class="home-cards">
      <a href="#/play" class="home-card"><span class="ic">📱</span><b>Join a game</b><span>Enter the room code from the big screen.</span></a>
      <a href="#/host" class="home-card"><span class="ic">🎛️</span><b>Host</b><span>Set up rooms, load your rounds, run the show.</span></a>
      <a href="#/build" class="home-card"><span class="ic">🛠️</span><b>Build a game</b><span>Write questions and boards, with a live preview.</span></a>
      <a href="#/screen" class="home-card"><span class="ic">📺</span><b>Big screen</b><span>Put this on the TV or share it on your video call.</span></a>
    </div>
  `;
}

// ---------- HOST VIEW ----------
function renderHost(roomCode, params) {
  if (!roomCode) { renderHostRooms(); return; }
  appEl.className = "container center-stack";
  appEl.innerHTML = `<div class="boot-loader"><div class="boot-spinner"></div><p class="muted">Opening room ${escapeHtml(roomCode)}…</p></div>`;
  const token = routeSeq;
  (async () => {
    const keyParam = params ? params.get("key") : null;
    let access = await checkHostAccess(roomCode);
    let error = "";
    if (!access.ok && access.reason === "nokey" && keyParam) {
      const r = await claimHost(roomCode, keyParam);
      if (r.ok) access = await checkHostAccess(roomCode);
      else error = r.msg;
    }
    if (token !== routeSeq) return; // navigated away meanwhile
    if (keyParam) history.replaceState(null, "", `#/host?room=${roomCode}`); // keep the key out of the address bar
    if (access.ok) {
      saveHostRoom({ code: roomCode, title: access.meta.cartridgeTitle, key: access.key });
      localStorage.setItem("pge_host_room", roomCode);
      renderHostCenter(roomCode, access);
    } else {
      renderHostGate(roomCode, access, error);
    }
  })();
}

function renderHostRooms() {
  appEl.className = "container";
  appEl.innerHTML = `
    <div class="panel-narrow stack" style="gap: 20px;">
      <div class="home-hero" style="margin: 2vh 0 0; text-align: left;">
        <div class="kicker">Host</div>
        <h1 class="display grad-text" style="font-size: 2.6rem;">Your rooms</h1>
        <p class="muted">Set rooms up ahead of time. Each one keeps its rounds, theme and music until you delete it. Write games in the <a href="#/build">📚 game builder</a>.</p>
      </div>

      <div class="card stack">
        <div class="section-title"><h3>✨ New room</h3></div>
        <div class="row">
          <input type="text" id="newRoomTitle" maxlength="60" placeholder="Room name, e.g. Office Holiday Party" style="flex: 1; min-width: 220px;" />
          <button id="createRoomBtn" class="btn btn-gold">Create room</button>
        </div>
      </div>

      <div class="card stack">
        <div class="section-title"><h3>🗂️ Rooms on this device</h3><span class="muted small">Saved in this browser</span></div>
        <div id="roomsList" class="rooms-list"><p class="muted">Loading…</p></div>
      </div>

      <div class="card stack">
        <div class="section-title"><h3>🔑 Open a room from another device</h3></div>
        <p class="muted small">Created the room on a different computer? Enter its room code and host key. Both are in <b>⚙️ Room → Host access</b> on that device, which can also copy a one-click host link.</p>
        <div class="row">
          <input type="text" id="openCode" maxlength="4" placeholder="CODE" style="width: 120px; text-transform: uppercase; letter-spacing: 0.15em;" />
          <input type="text" id="openKey" maxlength="12" placeholder="HOST KEY (ABCD-2345)" style="flex: 1; min-width: 180px; text-transform: uppercase; letter-spacing: 0.1em;" />
          <button id="openRoomBtn" class="btn btn-ghost">Open room</button>
        </div>
        <div id="openErr" class="error-msg" style="display: none;"></div>
      </div>
      <a href="#/" class="muted">← Back</a>
    </div>
  `;

  document.getElementById("createRoomBtn").onclick = async () => {
    const btn = document.getElementById("createRoomBtn");
    btn.disabled = true;
    btn.textContent = "Creating…";
    try {
      const code = await createRoom(document.getElementById("newRoomTitle").value);
      window.location.hash = `#/host?room=${code}`;
    } catch (e) {
      btn.disabled = false;
      btn.textContent = "Create room";
      toast(`Couldn't create the room: ${e.message}`);
    }
  };
  document.getElementById("newRoomTitle").onkeydown = (e) => {
    if (e.key === "Enter") document.getElementById("createRoomBtn").click();
  };

  document.getElementById("openRoomBtn").onclick = () => {
    const code = document.getElementById("openCode").value.trim().toUpperCase();
    const key = normalizeKey(document.getElementById("openKey").value);
    const err = document.getElementById("openErr");
    if (code.length !== 4 || key.length < 6) {
      err.textContent = "Enter the 4-letter room code and the 8-character host key.";
      err.style.display = "block";
      return;
    }
    window.location.hash = `#/host?room=${code}&key=${key}`;
  };

  const listEl = document.getElementById("roomsList");
  const rooms = getHostRooms();
  if (rooms.length === 0) {
    listEl.innerHTML = `<div class="empty-state">No rooms yet. Create one above, or open one from another device.</div>`;
    return;
  }

  Promise.all(rooms.map(async r => {
    try {
      const [m, p] = await Promise.all([get(ref(db, `rooms/${r.code}/meta`)), get(ref(db, `rooms/${r.code}/players`))]);
      return { ...r, meta: m.exists() ? m.val() : null, players: p.exists() ? Object.keys(p.val()).length : 0 };
    } catch (e) { return { ...r, meta: null, error: true }; }
  })).then(list => {
    listEl.innerHTML = list.map(r => {
      const created = r.meta && r.meta.createdAt ? new Date(r.meta.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";
      if (!r.meta) {
        return `
          <div class="room-row">
            <span class="room-code">${escapeHtml(r.code)}</span>
            <div class="room-meta"><b>${escapeHtml(r.title || "Room")}</b><small>No longer exists</small></div>
            <button class="btn btn-ghost btn-sm forget-room" data-code="${escapeHtml(r.code)}">Remove from list</button>
          </div>`;
      }
      return `
        <div class="room-row">
          <span class="room-code">${escapeHtml(r.code)}</span>
          <div class="room-meta"><b>${escapeHtml(r.meta.cartridgeTitle || r.title || "Room")}</b><small>${created ? `Created ${created} · ` : ""}${plural(r.players, "player")}</small></div>
          <a href="#/host?room=${escapeHtml(r.code)}" class="btn btn-gold btn-sm">Open</a>
          ${r.key ? `<button class="btn btn-ghost btn-sm copy-host-link" data-code="${escapeHtml(r.code)}" data-key="${escapeHtml(r.key)}" title="Link that opens this room as host on another device">🔗 Host link</button>` : ""}
          <button class="btn btn-ghost btn-sm delete-room" data-code="${escapeHtml(r.code)}" data-title="${escapeHtml(r.meta.cartridgeTitle || "")}" title="Delete this room permanently">🗑️</button>
          <button class="btn btn-ghost btn-sm forget-room" data-code="${escapeHtml(r.code)}" title="Hide from this device only. The room keeps working and can be reopened with its host key.">Hide</button>
        </div>`;
    }).join("");

    listEl.querySelectorAll(".forget-room").forEach(b => b.onclick = () => { forgetHostRoom(b.dataset.code); renderHostRooms(); });
    listEl.querySelectorAll(".copy-host-link").forEach(b => b.onclick = () => copyText(hostLinkFor(b.dataset.code, b.dataset.key), "Host link copied. Keep it private!"));
    listEl.querySelectorAll(".delete-room").forEach(b => b.onclick = () => openDeleteRoomModal(b.dataset.code, b.dataset.title, () => renderHostRooms()));
  });
}

function openDeleteRoomModal(code, title, onDone) {
  const el = openModal({
    title: "Delete room?",
    body: `
      <p>This permanently deletes room <b>${escapeHtml(code)}</b>${title ? ` (${escapeHtml(title)})` : ""}: its players, scores, answers, drawings and settings. It can't be undone.</p>
      <div class="field"><label>Type the room code to confirm</label><input type="text" id="delConfirm" maxlength="4" placeholder="${escapeHtml(code)}" style="text-transform: uppercase;" /></div>
      <div id="delErr" class="error-msg" style="display: none;"></div>`,
    foot: `<button class="btn btn-ghost" data-close>Cancel</button><button id="delGo" class="btn btn-danger" disabled>Delete room</button>`
  });
  const input = el.querySelector("#delConfirm");
  const go = el.querySelector("#delGo");
  input.oninput = () => { go.disabled = input.value.trim().toUpperCase() !== code; };
  input.focus();
  go.onclick = async () => {
    go.disabled = true;
    go.textContent = "Deleting…";
    try {
      await deleteRoom(code);
      closeModal();
      toast(`Room ${code} deleted`);
      if (onDone) onDone();
    } catch (e) {
      const err = el.querySelector("#delErr");
      err.textContent = `Couldn't delete: ${e.message}`;
      err.style.display = "block";
      go.textContent = "Delete room";
      go.disabled = false;
    }
  };
}

function renderHostGate(roomCode, access, error) {
  appEl.className = "container center-stack";
  if (access.reason === "missing") {
    appEl.innerHTML = `
      <div class="card panel-narrow stack">
        <h2>Room ${escapeHtml(roomCode)} not found</h2>
        <p class="muted">It may have been deleted, or the code is mistyped.</p>
        <div class="row"><button id="forgetBtn" class="btn btn-ghost">Remove from my list</button><a href="#/host" class="btn btn-gold">All rooms</a></div>
      </div>`;
    document.getElementById("forgetBtn").onclick = () => { forgetHostRoom(roomCode); window.location.hash = "#/host"; };
    return;
  }
  appEl.innerHTML = `
    <div class="card panel-narrow stack">
      <div class="kicker">Host access</div>
      <h2>${escapeHtml((access.meta && access.meta.cartridgeTitle) || `Room ${roomCode}`)}</h2>
      <p class="muted">This room was set up on another device. Enter its host key to control it from here.</p>
      ${error ? `<div class="error-msg">${escapeHtml(error)}</div>` : ""}
      <div class="row">
        <input type="text" id="gateKey" maxlength="12" placeholder="HOST KEY (ABCD-2345)" style="flex: 1; min-width: 200px; text-transform: uppercase; letter-spacing: 0.1em;" />
        <button id="gateBtn" class="btn btn-gold">Unlock</button>
      </div>
      <div class="muted small">
        <b>Where's the key?</b> On the device that created the room: Host → open the room → <b>⚙️ Room</b> → <b>Host access</b>.
      </div>
      <a href="#/host" class="muted">← All rooms</a>
    </div>`;
  const go = async () => {
    const btn = document.getElementById("gateBtn");
    btn.disabled = true;
    btn.textContent = "Checking…";
    const r = await claimHost(roomCode, document.getElementById("gateKey").value);
    if (r.ok) { router(); return; }
    renderHostGate(roomCode, access, r.msg);
  };
  document.getElementById("gateBtn").onclick = go;
  document.getElementById("gateKey").onkeydown = (e) => { if (e.key === "Enter") go(); };
}

function renderHostCenter(roomCode, access) {
  appEl.className = "container wide";
  let hostKey = access.key || "";
  const isCreator = !!access.creator;
  const screenUrl = `${getBaseUrl()}#/screen?room=${roomCode}`;
  const playUrl = `${getBaseUrl()}#/play?room=${roomCode}`;

  appEl.innerHTML = `
    <div class="hc">
      <header class="hc-top">
        <div class="hc-title"><b id="hostTitle">Room ${roomCode}</b><span>Host Command Center</span></div>
        <span class="room-code-chip" title="Room code players enter">${roomCode}</span>
        <span id="livePill" class="live-pill idle">Lobby</span>
        <div class="spacer"></div>
        <span id="hostClock" class="host-clock-pill" title="Show clock (click to reset)">⏱ 00:00</span>
        <div class="mode-toggle" title="Family mode hides rounds and questions marked not family-safe">
          <button id="modeFamilyBtn">👼 Family</button>
          <button id="modeFriendsBtn" class="active">😈 Friends</button>
        </div>
        <div class="group">
          <button id="pauseGameBtn" class="btn btn-ghost btn-sm">⏸ Pause</button>
          <button id="showLobbyBtn" class="btn btn-ghost btn-sm">🏠 Lobby</button>
          <button id="showStandingsBtn" class="btn btn-ghost btn-sm">📊 Standings</button>
          <button id="showPodiumBtn" class="btn btn-ghost btn-sm">🏆 Podium</button>
        </div>
        <div class="group">
          <button id="copyJoinBtn" class="btn btn-ghost btn-sm">🔗 Player link</button>
          <a href="${screenUrl}" target="_blank" class="btn btn-gold btn-sm">📺 Big Screen</a>
          <button id="roomSettingsBtn" class="btn btn-ghost btn-sm">⚙️ Room</button>
          <a href="#/host" class="btn btn-ghost btn-sm" title="All rooms">☰</a>
        </div>
      </header>

      <div class="hc-body">
        <aside class="hc-col hc-left">
          <div class="hc-h">Run of show <span id="rosCount"></span></div>
          <div class="cart-actions">
            <label class="btn btn-ghost btn-sm" style="cursor: pointer;">⬆ Upload .json <input type="file" id="cartridgeInput" accept=".json" hidden /></label>
            <button id="loadLibraryBtn" class="btn btn-ghost btn-sm">📚 From library</button>
            <button id="loadSampleBtn" class="btn btn-ghost btn-sm">Load sample</button>
          </div>
          <div id="cartridgeError" class="error-msg" style="display: none; margin-bottom: 12px;"></div>
          <div id="playlistContainer"><p class="muted small">No game loaded yet. Upload your cartridge .json (from the Sheets export) or load the sample.</p></div>
        </aside>

        <main class="hc-col hc-center">
          <div id="introStrip" class="card" style="display: none; padding: 12px 16px;"></div>
          <div id="activeRoundPanel" class="card" style="display: none;"></div>
          <div id="idlePanel" class="card idle-card"></div>
          <div id="finalePanel" class="card" style="display: none;"></div>
        </main>

        <aside class="hc-col hc-right">
          <div class="hc-sec">
            <div class="hc-h">On the big screen <button id="togglePreviewBtn" class="btn btn-ghost btn-sm">Hide</button></div>
            <div class="preview-box" id="previewBox"></div>
          </div>
          <div class="hc-sec">
            <div class="hc-h">Scoreboard <span id="playerCount">0 players</span></div>
            <div id="hostPlayerList" class="sb"><p class="muted small">Waiting for players to join…</p></div>
          </div>
          <div class="hc-sec">
            <div class="hc-h">Score log</div>
            <div id="scoreLog" class="log"><p class="muted small">Every score change shows up here.</p></div>
          </div>
          <div class="hc-sec">
            <div class="hc-h">Keyboard shortcuts</div>
            <div class="shortcuts">
              <kbd>Space</kbd><span>Main action (the highlighted button)</span>
              <kbd>L</kbd><span>Lock answers</span>
              <kbd>R</kbd><span>Reveal answer</span>
              <kbd>N</kbd><span>Next question</span>
              <kbd>Z</kbd><span>Zoom out</span>
              <kbd>B</kbd><span>Open / lock buzzers</span>
              <span><kbd>C</kbd> <kbd>W</kbd></span><span>Correct / wrong (Jeopardy)</span>
              <kbd>P</kbd><span>Pause / resume</span>
              <kbd>S</kbd><span>Show standings</span>
              <kbd>M</kbd><span>Play / pause the clip on screen</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  `;

  // The show clock lives in the room, so reloading the host page (or opening it
  // on another device) doesn't reset it. Click it to start again from zero.
  let clockStart = Date.now();
  const clockRef = ref(db, `rooms/${roomCode}/meta/showClockStart`);
  get(clockRef).then(sn => {
    if (typeof sn.val() === "number") clockStart = sn.val();
    else set(clockRef, clockStart).catch(() => {});
  }).catch(() => {});
  const clockEl = document.getElementById("hostClock");
  clockEl.onclick = () => { clockStart = Date.now(); set(clockRef, clockStart).catch(() => {}); };
  hostClockInterval = setInterval(() => {
    const secs = Math.floor((Date.now() - clockStart) / 1000);
    const h = Math.floor(secs / 3600);
    const m = String(Math.floor((secs % 3600) / 60)).padStart(2, "0");
    const s = String(secs % 60).padStart(2, "0");
    clockEl.textContent = `⏱ ${h ? `${h}:` : ""}${m}:${s}`;
  }, 1000);

  let roomData = {};

  async function saveCartridge(data) {
    const errEl = document.getElementById("cartridgeError");
    try {
      await loadCartridgeIntoRoom(roomCode, data);
    } catch (e) {
      const errors = e.cartridgeErrors || [e.message];
      errEl.innerHTML = `<strong>Cartridge errors:</strong><br/>• ${errors.map(escapeHtml).join("<br/>• ")}`;
      errEl.style.display = "block";
      return;
    }
    errEl.style.display = "none";
    toast(`Loaded “${data.title}”`);
  }

  document.getElementById("loadLibraryBtn").onclick = async () => {
    const el = openModal({ title: "Load a game from your library", body: `<div id="libPick"><p class="muted">Loading…</p></div>` });
    const box = el.querySelector("#libPick");
    try {
      const games = await listLibrary(builderCtx());
      if (!games.length) { box.innerHTML = `<p class="muted">Your library is empty. <a href="#/build">Open the game builder</a> to make one.</p>`; return; }
      box.innerHTML = `<div class="rooms-list">${games.map(g => `
        <div class="room-row"><span class="room-code" style="font-size: 1.4rem;">${escapeHtml(g.cover || "🎲")}</span>
          <div class="room-meta"><b>${escapeHtml(g.title)}</b><small>${g.role === "editor" ? "Shared with you · " : ""}${g.updatedAt ? new Date(g.updatedAt).toLocaleDateString() : ""}</small></div>
          <button class="btn btn-gold btn-sm" data-g="${escapeHtml(g.id)}">Load</button></div>`).join("")}</div>`;
      box.querySelectorAll("[data-g]").forEach(b => b.onclick = async () => {
        if (roomData.cartridge && !confirm("Replace the loaded game? Scores are kept.")) return;
        const game = await getGame(builderCtx(), b.dataset.g);
        closeModal();
        if (game && game.cartridge) saveCartridge(game.cartridge); else toast("Couldn't open that game.");
      });
    } catch (e) { box.innerHTML = `<p class="error-msg">Couldn't read your library: ${escapeHtml(e.message)}</p>`; }
  };

  document.getElementById("loadSampleBtn").onclick = () => {
    if (roomData.cartridge && !confirm("Replace the loaded game with the sample? Scores are kept.")) return;
    saveCartridge(SAMPLE_CARTRIDGE);
  };

  document.getElementById("cartridgeInput").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try { saveCartridge(JSON.parse(ev.target.result)); }
      catch (err) {
        const errEl = document.getElementById("cartridgeError");
        errEl.textContent = `Invalid JSON file: ${err.message}`;
        errEl.style.display = "block";
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  };

  document.getElementById("modeFriendsBtn").onclick = () => update(ref(db, `rooms/${roomCode}/meta`), { mode: "friends" });
  document.getElementById("modeFamilyBtn").onclick = () => update(ref(db, `rooms/${roomCode}/meta`), { mode: "family" });
  document.getElementById("pauseGameBtn").onclick = () => {
    const isPaused = !!(roomData.state && roomData.state.paused);
    update(ref(db, `rooms/${roomCode}/state`), { paused: !isPaused });
  };
  document.getElementById("showLobbyBtn").onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "lobby", currentRoundId: null });
  document.getElementById("showStandingsBtn").onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "standings", clockEndsAt: 0 });
  document.getElementById("showPodiumBtn").onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "podium", podiumStep: 0, clockEndsAt: 0 });
  document.getElementById("copyJoinBtn").onclick = () => copyText(playUrl, "Player link copied");

  // ---- Big screen preview (muted mini copy of the screen) ----
  let previewOn = localStorage.getItem("pge_preview") !== "off";
  function mountPreview() {
    const box = document.getElementById("previewBox");
    document.getElementById("togglePreviewBtn").textContent = previewOn ? "Hide" : "Show";
    if (!previewOn) { box.innerHTML = `<div class="preview-off">Preview hidden</div>`; return; }
    box.innerHTML = `<iframe src="${screenUrl}&preview=1" title="Big screen preview" tabindex="-1"></iframe>`;
    const fit = () => {
      const f = box.querySelector("iframe");
      if (f) f.style.transform = `scale(${box.clientWidth / 1280})`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    activeUnsubscribers.push(() => ro.disconnect());
  }
  document.getElementById("togglePreviewBtn").onclick = () => {
    previewOn = !previewOn;
    localStorage.setItem("pge_preview", previewOn ? "on" : "off");
    mountPreview();
  };
  mountPreview();

  // ---- Keyboard shortcuts ----
  const KEYMAP = {
    l: ["lockAnswersBtn"], r: ["revealAnswerBtn"], n: ["nextQBtn", "finishRoundBtn"], z: ["zoomOutBtn"],
    b: ["unlockBuzzBtn", "lockBuzzBtn"], c: ["jCorrectBtn"], w: ["jWrongBtn"], p: ["pauseGameBtn"], s: ["showStandingsBtn"],
    m: ["clipToggleBtn"]
  };
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const tag = (e.target.tagName || "").toLowerCase();
    if (["input", "textarea", "select"].includes(tag) || e.target.isContentEditable) return;
    if (document.getElementById("pgeModal")) return;
    let target = null;
    if (e.code === "Space") {
      target = document.querySelector("#activeRoundPanel [data-primary]:not(:disabled), #idlePanel [data-primary]:not(:disabled)");
    } else {
      const ids = KEYMAP[e.key.toLowerCase()];
      if (ids) target = ids.map(id => document.getElementById(id)).find(b => b && !b.disabled);
    }
    if (!target) return;
    e.preventDefault();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    target.click();
  };
  window.addEventListener("keydown", onKey);
  activeUnsubscribers.push(() => window.removeEventListener("keydown", onKey));

  // ---- Room settings (theme, music, host access, delete) ----
  function openRoomSettings() {
    const meta = roomData.meta || {};
    const presetOpts = Object.entries(THEME_PRESETS)
      .map(([k, v]) => `<option value="${k}" ${meta.themePreset === k ? "selected" : ""}>${v.name}</option>`).join("");
    const el = openModal({
      title: `Room ${roomCode} settings`,
      body: `
        <div class="modal-section">
          <h4>🎨 Theme</h4>
          <div class="field"><label>Built-in theme</label><select id="themePresetSelect">${presetOpts}${meta.themePreset === "custom" ? `<option value="custom" selected>Custom .css</option>` : ""}</select></div>
          <div class="row"><label class="btn btn-ghost btn-sm" style="cursor: pointer;">Upload custom .css <input type="file" id="themeFileInput" accept=".css" hidden /></label><span id="themeStatus" class="muted small"></span></div>
        </div>
        <div class="modal-section">
          <h4>🎵 Hold / wait music</h4>
          <div class="field"><label>Music URL (.mp3, optional)</label>
            <div class="row"><input type="url" id="holdMusicInput" placeholder="https://…/hold-music.mp3" value="${escapeHtml(meta.holdMusicUrl || "")}" style="flex: 1;" /><button id="saveHoldMusicBtn" class="btn btn-gold btn-sm">Save</button></div>
            <span class="hint">You can also pick a local .mp3 on the Big Screen, or drop files into your GitHub <code>/sounds/</code> folder.</span></div>
        </div>
        <div class="modal-section">
          <h4>⭐ Host's pick awards (revealed in the finale)</h4>
          ${customAwardsHtml("set")}
        </div>
        <div class="modal-section">
          <h4>🔑 Host access (control this room from another device)</h4>
          <div id="hostKeyArea"></div>
        </div>
        <div class="modal-section">
          <h4>📺 Links</h4>
          <div class="row"><button id="copyScreenLink" class="btn btn-ghost btn-sm">Copy Big Screen link</button><button id="copyPlayerLink" class="btn btn-ghost btn-sm">Copy player link</button></div>
        </div>
        <div class="modal-section danger">
          <h4>⚠️ Delete room</h4>
          <p class="muted small">Permanently removes this room, its players, scores and settings.</p>
          <div><button id="deleteRoomBtn" class="btn btn-danger btn-sm">Delete room ${roomCode}…</button></div>
        </div>`
    });

    function drawKeyArea() {
      const area = el.querySelector("#hostKeyArea");
      if (hostKey) {
        area.innerHTML = `
          <div class="row"><span class="key-box">${formatKey(hostKey)}</span>
            <button id="copyHostLink" class="btn btn-gold btn-sm">🔗 Copy host link</button>
            <button id="copyHostKey" class="btn btn-ghost btn-sm">Copy key</button></div>
          <ol class="steps-list">
            <li><b>Easiest:</b> copy the host link and open it on the other device (email or message it to yourself).</li>
            <li><b>Or</b> on the other device go to <b>Host → Open a room from another device</b> and enter code <b>${roomCode}</b> + this key.</li>
            <li>Both devices can host at the same time. Treat the key like a password: anyone with it can run (and delete) this room.</li>
          </ol>`;
        area.querySelector("#copyHostLink").onclick = () => copyText(hostLinkFor(roomCode, hostKey), "Host link copied. Keep it private!");
        area.querySelector("#copyHostKey").onclick = () => copyText(formatKey(hostKey), "Host key copied");
      } else if (isCreator) {
        area.innerHTML = `
          <p class="muted small">This room doesn't have a host key yet (it was made before host keys existed).</p>
          <div><button id="makeKeyBtn" class="btn btn-gold btn-sm">Create host key</button></div>
          <div id="keyErr" class="error-msg" style="display: none;"></div>`;
        area.querySelector("#makeKeyBtn").onclick = async () => {
          try { hostKey = await createHostKey(roomCode); drawKeyArea(); }
          catch (e) {
            const err = area.querySelector("#keyErr");
            err.innerHTML = `Couldn't save a host key: your Firebase database rules don't allow <code>roomSecrets</code> yet. Add the <code>roomSecrets</code> and <code>hostClaims</code> sections from <code>database.rules.json</code>.`;
            err.style.display = "block";
          }
        };
      } else {
        area.innerHTML = `<p class="muted small">You're hosting with a host key on this device.</p>`;
      }
    }
    drawKeyArea();

    el.querySelector("#themePresetSelect").onchange = async (e) => {
      const preset = THEME_PRESETS[e.target.value];
      if (!preset) return;
      await update(ref(db, `rooms/${roomCode}/meta`), { themePreset: e.target.value, themeCss: preset.css });
      el.querySelector("#themeStatus").textContent = `Applied: ${preset.name}`;
    };
    el.querySelector("#themeFileInput").onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (ev) => {
        await update(ref(db, `rooms/${roomCode}/meta`), { themePreset: "custom", themeCss: ev.target.result });
        el.querySelector("#themeStatus").textContent = `Applied: ${file.name}`;
      };
      reader.readAsText(file);
    };
    wireCustomAwards(el, "set");
    el.querySelector("#saveHoldMusicBtn").onclick = async () => {
      await update(ref(db, `rooms/${roomCode}/meta`), { holdMusicUrl: el.querySelector("#holdMusicInput").value.trim() });
      toast("Hold music saved");
    };
    el.querySelector("#copyScreenLink").onclick = () => copyText(screenUrl, "Big Screen link copied");
    el.querySelector("#copyPlayerLink").onclick = () => copyText(playUrl, "Player link copied");
    el.querySelector("#deleteRoomBtn").onclick = () =>
      openDeleteRoomModal(roomCode, meta.cartridgeTitle, () => { window.location.hash = "#/host"; });
  }
  document.getElementById("roomSettingsBtn").onclick = openRoomSettings;

  // ---- Round card editor ----
  function openRoundEditor(rid) {
    const r = (roomData.cartridge && roomData.cartridge.rounds && roomData.cartridge.rounds[rid]) || {};
    const autoRules = defaultRules(r, (roomData.meta && roomData.meta.mode) || "friends")
      .map(x => `${x.icon} ${x.text}${x.sub ? ` | ${x.sub}` : ""}`).join("\n");
    const currentRules = Array.isArray(r.rules) ? r.rules.map(x => typeof x === "string" ? x : `${x.icon || ""} ${x.text || ""}${x.sub ? ` | ${x.sub}` : ""}`.trim()).join("\n") : (r.rules || "");
    const el = openModal({
      title: "Edit round card",
      body: `
        <div class="row" style="align-items: flex-start;">
          <div class="field" style="width: 90px;"><label>Icon</label><input type="text" id="reIcon" maxlength="4" value="${escapeHtml(r.icon || "")}" placeholder="${escapeHtml((ROUND_TYPES[r.type] || {}).icon || "🎲")}" style="text-align: center; font-size: 1.4rem;" /></div>
          <div class="field" style="flex: 1;"><label>Title</label><input type="text" id="reTitle" maxlength="80" value="${escapeHtml(r.title || "")}" /></div>
        </div>
        <div class="field"><label>Subtitle (optional)</label><input type="text" id="reSub" maxlength="100" value="${escapeHtml(r.subtitle || "")}" placeholder="e.g. Enhance… enhance… ENHANCE." /></div>
        <div class="field"><label>Description (optional)</label><textarea id="reDesc" maxlength="400" placeholder="One or two sentences that explain the round.">${escapeHtml(r.description || "")}</textarea></div>
        <div class="field"><label>Rules (optional, up to 4, one per line)</label>
          <textarea id="reRules" rows="4" placeholder="${escapeHtml(autoRules)}">${escapeHtml(currentRules)}</textarea>
          <span class="hint">Format: <code>emoji Rule text | small print</code>. Leave empty to use the automatic rules shown in grey.</span></div>
        <p class="muted small">Edits apply to this room's copy of the game. To keep them for next time, add the same text to your Google Sheet.</p>`,
      foot: `<button class="btn btn-ghost" data-close>Cancel</button><button id="reSave" class="btn btn-gold">Save card</button>`
    });
    el.querySelector("#reSave").onclick = async () => {
      const title = el.querySelector("#reTitle").value.trim();
      if (!title) { el.querySelector("#reTitle").focus(); return; }
      const rules = el.querySelector("#reRules").value.split("\n").map(s => s.trim()).filter(Boolean).slice(0, 4);
      await update(ref(db, `rooms/${roomCode}/cartridge/rounds/${rid}`), {
        title,
        icon: el.querySelector("#reIcon").value.trim() || null,
        subtitle: el.querySelector("#reSub").value.trim() || null,
        description: el.querySelector("#reDesc").value.trim() || null,
        rules: rules.length ? rules : null
      });
      closeModal();
      toast("Round card saved");
    };
  }

  // ---------- HOST: JEOPARDY RENDERER ----------
  function renderJeopardyHost(panel, round, roundId, state) {
    const cols = round.columns || [];
    const maxRows = Math.max(...cols.map(c => (c.clues || []).length), 0);
    const usedTiles = state.usedTiles || {};
    const playersObj = roomData.players || {};

    if (state.phase === "jeopardy_board") {
      let cellsHtml = cols.map(c => `<div class="jeopardy-cat">${escapeHtml(c.category)}</div>`).join("");
      for (let r = 0; r < maxRows; r++) {
        for (let c = 0; c < cols.length; c++) {
          const clue = cols[c].clues && cols[c].clues[r];
          const tid = `${roundId}_${c}_${r}`;
          const isUsed = !!usedTiles[tid];
          if (!clue || clue.deleted) {
            cellsHtml += `<div class="jeopardy-tile used">—</div>`;
          } else {
            cellsHtml += `<button class="jeopardy-tile ${isUsed ? "used" : ""}" data-col="${c}" data-row="${r}" data-tid="${tid}">$${boardVal(round, clue.value)}${clue.dailyDouble && !isUsed ? " ★" : ""}</button>`;
          }
        }
      }

      panel.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
          <div>
            <h3 style="color: var(--highlight);">🎯 ${escapeHtml(round.title)} (${cols.length} × ${maxRows})</h3>
            <p class="muted">${state.lastJeopardyWinnerName ? `👉 Next Pick: <strong style="color: var(--highlight);">${escapeHtml(state.lastJeopardyWinnerName)}</strong> • ` : ""}Click any tile to open. (★ = Daily Double)</p>
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            ${round.final ? `<button id="startFinalJBtn" class="btn btn-gold btn-sm">🌟 Start Final Jeopardy</button>` : ""}
            <button id="resetBoardBtn" class="btn btn-ghost btn-sm">↺ Reset Board</button>
          </div>
        </div>
        <div class="jeopardy-board" style="grid-template-columns: repeat(${cols.length}, minmax(0, 1fr));">
          ${cellsHtml}
        </div>
      `;

      panel.querySelectorAll(".jeopardy-tile:not(.used)").forEach(tile => {
        tile.onclick = async () => {
          const c = Number(tile.dataset.col);
          const r = Number(tile.dataset.row);
          const tid = tile.dataset.tid;
          const clue = cols[c].clues[r];
          if (!clue || clue.deleted) return;
          try { await remove(ref(db, `rooms/${roomCode}/buzzes/${tid}`)); } catch (e) {}
          await update(ref(db, `rooms/${roomCode}/state`), {
            phase: "jeopardy_clue",
            activeClue: {
              colIdx: c,
              rowIdx: r,
              itemId: tid,
              category: cols[c].category,
              value: boardVal(round, clue.value),
              clue: clue.clue,
              answer: clue.answer,
              image: clue.image || "",
              gif: clue.gif || "",
              answerImage: clue.answerImage || "",
              video: clue.video || "",
              videoStart: clue.videoStart || "",
              videoEnd: clue.videoEnd || "",
              audio: clue.audio || "",
              dailyDouble: !!clue.dailyDouble
            },
            buzzersOpen: false,
            buzzWinnerUid: null,
            buzzWonAt: null,
            lockedOutUids: {},
            dailyDoublePlayerUid: null,
            dailyDoubleWager: null,
            clueRevealed: !clue.dailyDouble,
            media: null
          });
        };
      });

      const resetBtn = document.getElementById("resetBoardBtn");
      if (resetBtn) resetBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { usedTiles: {}, lastJeopardyWinnerName: null, lastJeopardyWinnerUid: null });

      const finalBtn = document.getElementById("startFinalJBtn");
      if (finalBtn) finalBtn.onclick = async () => {
        try { await remove(ref(db, `rooms/${roomCode}/answers/${roundId}/final`)); } catch (e) {}
        await update(ref(db, `rooms/${roomCode}/state`), { phase: "jeopardy_final_wager", acceptingAnswers: true });
      };
      return;
    }

    if (state.phase === "jeopardy_clue") {
      const ac = state.activeClue;
      if (!ac) return;
      const lockedOut = state.lockedOutUids || {};
      const buzzesForClue = (roomData.buzzes && roomData.buzzes[ac.itemId]) || {};

      if (state.buzzersOpen && !state.buzzWinnerUid && !ac.dailyDouble) {
        const validBuzzes = Object.entries(buzzesForClue)
          .filter(([uid, b]) => !lockedOut[uid] && b && b.serverTime)
          .sort((a, b) => a[1].serverTime - b[1].serverTime);
        if (validBuzzes.length > 0) {
          const winnerUid = validBuzzes[0][0];
          // Transaction: only one winner is ever recorded, even if two host tabs
          // (or a laggy re-render) try to decide at the same time.
          once(`buzz|${ac.itemId}|${winnerUid}`, () =>
            runTransaction(ref(db, `rooms/${roomCode}/state`), (s) => {
              if (s === null) return null;
              if (s.buzzWinnerUid || !s.buzzersOpen || !s.activeClue || s.activeClue.itemId !== ac.itemId) return;
              s.buzzWinnerUid = winnerUid;
              s.buzzWonAt = Date.now();
              s.buzzersOpen = false;
              s.lastSfx = { type: "buzz", ts: Date.now() };
              // The Big Screen pauses the clip on a buzz; keep the host's button in step.
              if (s.media) s.media = { ...s.media, action: "pause", at: Date.now() };
              return s;
            }));
          return;
        }
      }

      const activePlayerUid = ac.dailyDouble ? state.dailyDoublePlayerUid : state.buzzWinnerUid;
      const activePlayerName = activePlayerUid && playersObj[activePlayerUid] ? playersObj[activePlayerUid].name : null;
      const activePts = ac.dailyDouble ? (Number(state.dailyDoubleWager) || ac.value) : ac.value;
      const acClip = clipFor(ac, `jc:${ac.itemId}`);

      if (ac.dailyDouble && !state.clueRevealed) {
        const playerOpts = Object.entries(playersObj).map(([uid, p]) => `<option value="${uid}">${escapeHtml(p.name)} (${p.score || 0} pts)</option>`).join("");
        panel.innerHTML = `
          <h3 style="color: var(--highlight);">🌟 DAILY DOUBLE — ${escapeHtml(ac.category)} ($${ac.value})</h3>
          <p class="muted" style="margin: 8px 0 14px;">Select the player who picked this tile and enter their wager before revealing the clue. Max wager is their score or the top board value, whichever is higher.</p>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; max-width: 520px;">
            <div>
              <label class="muted">Player</label>
              <select id="ddPlayerSelect" style="margin-top: 4px;">${playerOpts}</select>
            </div>
            <div>
              <label class="muted">Wager</label>
              <input type="number" id="ddWagerInput" value="${ac.value}" min="0" step="1" style="margin-top: 4px;" />
            </div>
          </div>
          <div style="display: flex; gap: 10px; margin-top: 16px;">
            <button id="revealDDClueBtn" class="btn btn-gold">Reveal Clue ▶</button>
            <button id="backToBoardBtn" class="btn btn-ghost">← Cancel</button>
          </div>
        `;
        document.getElementById("revealDDClueBtn").onclick = () => {
          const pUid = document.getElementById("ddPlayerSelect").value;
          const boardMax = boardTop(round);
          const cap = Math.max(Number((playersObj[pUid] && playersObj[pUid].score) || 0), boardMax);
          const wager = Math.min(cap, Math.max(0, Number(document.getElementById("ddWagerInput").value) || 0));
          update(ref(db, `rooms/${roomCode}/state`), {
            dailyDoublePlayerUid: pUid,
            dailyDoubleWager: wager,
            clueRevealed: true
          });
        };
        document.getElementById("backToBoardBtn").onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "jeopardy_board" });
        return;
      }

      panel.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px;">
          <div>
            <span class="tag">${escapeHtml(ac.category)} • $${activePts}${ac.dailyDouble ? " (DAILY DOUBLE)" : ""}</span>
            <h2 style="margin-top: 10px;">${escapeHtml(ac.clue)}</h2>
            <div class="host-note-box"><strong>✅ Correct Answer (Host Only):</strong> ${escapeHtml(ac.answer)}</div>
          </div>
        </div>
        ${clipControlsHtml(acClip, state.media)}

        ${activePlayerName ? `
          <div class="buzzer-banner" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-top: 12px;">
            <span>🔔 ${escapeHtml(activePlayerName)} ${ac.dailyDouble ? "is answering!" : "buzzed in!"}</span>
            <div style="display: flex; gap: 10px;">
              <button id="jCorrectBtn" class="btn btn-success">✓ Correct (+$${activePts})</button>
              <button id="jWrongBtn" class="btn">✕ Wrong (-$${activePts})</button>
            </div>
          </div>
        ` : `
          <div style="display: flex; gap: 10px; flex-wrap: wrap; margin-top: 14px;">
            ${!state.buzzersOpen ? `<button id="unlockBuzzBtn" class="btn btn-success">🔓 Unlock Buzzers</button>` : `<button id="lockBuzzBtn" class="btn btn-gold">🔒 Lock Buzzers (LIVE)</button>`}
            <button id="jNoWinnerBtn" class="btn btn-ghost">Nobody Got It → Back to Board</button>
          </div>
        `}
      `;

      wireClipControls(roomCode, acClip);

      const unlockBtn = document.getElementById("unlockBuzzBtn");
      if (unlockBtn) unlockBtn.onclick = async () => {
        try { await remove(ref(db, `rooms/${roomCode}/buzzes/${ac.itemId}`)); } catch (e) {}
        await update(ref(db, `rooms/${roomCode}/state`), { buzzersOpen: true, buzzWinnerUid: null, buzzWonAt: null });
      };

      const lockBtn = document.getElementById("lockBuzzBtn");
      if (lockBtn) lockBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { buzzersOpen: false });

      const correctBtn = document.getElementById("jCorrectBtn");
      const wrongBtn = document.getElementById("jWrongBtn");
      if (correctBtn) correctBtn.onclick = async () => {
        correctBtn.disabled = true; if (wrongBtn) wrongBtn.disabled = true;
        await adjustPlayerScore(roomCode, activePlayerUid, activePts, { reason: `${ac.dailyDouble ? "Daily Double" : "Board"} · correct`, kind: "jeopardy", roundId });
        await update(ref(db, `rooms/${roomCode}/state`), {
          phase: "jeopardy_board",
          buzzersOpen: false,
          buzzWinnerUid: null,
          buzzWonAt: null,
          lastJeopardyWinnerName: activePlayerName,
          lastJeopardyWinnerUid: activePlayerUid,
          lastSfx: { type: "correct", ts: Date.now() },
          [`usedTiles/${ac.itemId}`]: true
        });
      };

      if (wrongBtn) wrongBtn.onclick = async () => {
        wrongBtn.disabled = true; if (correctBtn) correctBtn.disabled = true;
        await adjustPlayerScore(roomCode, activePlayerUid, -activePts, { reason: `${ac.dailyDouble ? "Daily Double" : "Board"} · wrong`, kind: "jeopardy", roundId });
        if (ac.dailyDouble) {
          await update(ref(db, `rooms/${roomCode}/state`), {
            phase: "jeopardy_board",
            lastSfx: { type: "wrong", ts: Date.now() },
            [`usedTiles/${ac.itemId}`]: true
          });
        } else {
          try { await remove(ref(db, `rooms/${roomCode}/buzzes/${ac.itemId}/${activePlayerUid}`)); } catch (e) {}
          await update(ref(db, `rooms/${roomCode}/state`), {
            buzzWinnerUid: null,
            buzzWonAt: null,
            buzzersOpen: true,
            lastSfx: { type: "wrong", ts: Date.now() },
            [`lockedOutUids/${activePlayerUid}`]: true
          });
        }
      };

      const noWinnerBtn = document.getElementById("jNoWinnerBtn");
      if (noWinnerBtn) noWinnerBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), {
        phase: "jeopardy_board",
        buzzersOpen: false,
        buzzWinnerUid: null,
        buzzWonAt: null,
        lastSfx: { type: "wrong", ts: Date.now() },
        [`usedTiles/${ac.itemId}`]: true
      });
      return;
    }

    if (["jeopardy_final_wager", "jeopardy_final_clue", "jeopardy_final_reveal"].includes(state.phase)) {
      const fin = round.final || { category: "Final Jeopardy", clue: "", answer: "" };
      const finalEntries = (roomData.answers && roomData.answers[roundId] && roomData.answers[roundId].final) || {};
      const entriesList = Object.entries(finalEntries);

      panel.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 12px;">
          <div>
            <span class="tag">🌟 Final Jeopardy — ${escapeHtml(fin.category)}</span>
            <h3 style="margin-top: 8px;">${state.phase === "jeopardy_final_wager" ? "Players are entering their wagers..." : escapeHtml(fin.clue)}</h3>
            <p class="muted" style="margin-top: 4px;"><strong>Answer:</strong> ${escapeHtml(fin.answer)}</p>
          </div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            ${state.phase === "jeopardy_final_wager" ? `<button id="fjShowClueBtn" class="btn btn-gold btn-sm">Reveal Clue ▶</button>` : ""}
            ${state.phase === "jeopardy_final_clue" ? `<button id="fjRevealBtn" class="btn btn-success btn-sm">📣 Lock & Reveal</button>` : ""}
            <button id="fjDoneBtn" class="btn btn-ghost btn-sm">Finish → Standings</button>
          </div>
        </div>

        <h4 style="color: var(--highlight); margin-bottom: 8px;">Final Wagers & Answers (${entriesList.length} / ${Object.keys(playersObj).length})</h4>
        ${entriesList.length === 0 ? `<p class="muted">Waiting for players...</p>` : entriesList.map(([uid, entry]) => {
          const pName = (playersObj[uid] && playersObj[uid].name) || "Player";
          const wager = Number(entry.wager || 0);
          const statusClass = entry.gradeStatus === "full" ? "graded-full" : entry.gradeStatus === "zero" ? "graded-zero" : "";
          return `
            <div class="review-row ${statusClass} ${entry.graded ? "is-decided" : "is-pending"}">
              <div>
                <strong class="who">${avatarHtml(playersObj[uid], uid, roomData.meta || {}, "xs")}${escapeHtml(pName)}</strong> <span class="tag">Wager: $${wager}</span>
                ${entry.graded
                  ? `<span class="decided-stamp ${entry.awarded > 0 ? "ok" : "zero"}" style="margin-left: 6px;">✓ Decided ${entry.awarded >= 0 ? `+$${entry.awarded}` : `-$${Math.abs(entry.awarded)}`}</span>`
                  : state.phase !== "jeopardy_final_wager" && entry.text ? `<span class="decided-stamp pending" style="margin-left: 6px;">⚠ Needs decision</span>` : ""}
                <div style="margin-top: 4px;">${entry.text ? `"${escapeHtml(entry.text)}"` : `<span class="muted">(No answer yet)</span>`}</div>
              </div>
              ${state.phase !== "jeopardy_final_wager" ? `
                <div style="display: flex; gap: 6px;">
                  <button class="btn btn-success btn-sm fj-grade-btn ${entry.gradeStatus === "full" ? "is-selected" : ""}" data-uid="${uid}" data-pts="${wager}" data-status="full">✓ Correct (+$${wager})</button>
                  <button class="btn btn-sm fj-grade-btn ${entry.gradeStatus === "zero" ? "is-selected" : ""}" data-uid="${uid}" data-pts="${-wager}" data-status="zero">✕ Wrong (-$${wager})</button>
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      `;

      const showClueBtn = document.getElementById("fjShowClueBtn");
      if (showClueBtn) showClueBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "jeopardy_final_clue", acceptingAnswers: true });

      const revBtn = document.getElementById("fjRevealBtn");
      if (revBtn) revBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "jeopardy_final_reveal", acceptingAnswers: false });

      const doneBtn = document.getElementById("fjDoneBtn");
      if (doneBtn) doneBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "standings" });

      panel.querySelectorAll(".fj-grade-btn").forEach(btn => {
        btn.onclick = () => gradeAnswer(roomCode, roundId, "final", btn.dataset.uid, Number(btn.dataset.pts), btn.dataset.status);
      });
    }
  }

  // ---------- HOST: ACTIVE ROUND DISPATCHER ----------
  function renderActiveRoundHost() {
    const panel = diffView(document.getElementById("activeRoundPanel"));
    const state = roomData.state || {};
    const cartridge = roomData.cartridge;
    const roundId = state.currentRoundId;
    const activePhases = [
      "round_intro", "trivia_question", "trivia_reveal",
      "jeopardy_board", "jeopardy_clue", "jeopardy_final_wager", "jeopardy_final_clue", "jeopardy_final_reveal",
      "draw_canvas", "draw_guess", "draw_reveal",
      "sprint_timer", "sprint_vote", "sprint_reveal",
      "connections_play", "connections_reveal"
    ];
    if (!cartridge || !roundId || !cartridge.rounds[roundId] || !activePhases.includes(state.phase)) {
      panel.style.display = "none";
      return;
    }

    const round = cartridge.rounds[roundId];
    const mode = (roomData.meta && roomData.meta.mode) || "friends";
    panel.style.display = "block";

    if (round.type === "jeopardy") {
      if (state.phase === "round_intro") {
        panel.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
            <div>
              <h3 style="color: var(--highlight);">🎯 ${escapeHtml(round.title)}</h3>
              <p class="muted">${(round.columns || []).length} categories ready.</p>
            </div>
            <button id="openJeopardyBtn" class="btn btn-success" data-primary>Open Jeopardy Board ▶</button>
          </div>
        `;
        document.getElementById("openJeopardyBtn").onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "jeopardy_board" });
        return;
      }
      renderJeopardyHost(panel, round, roundId, state);
      return;
    }

    if (round.type === "draw") {
      renderDrawHost(panel, roomCode, round, roundId, roomData, { db, ref, set, update, remove, escapeHtml, normalizeAnswer, adjustPlayerScore });
      return;
    }

    if (round.type === "sprint") {
      renderSprintHost(panel, roomCode, round, roundId, roomData, { db, ref, update, escapeHtml, adjustPlayerScore });
      return;
    }

    if (round.type === "connections") {
      renderConnectionsHost(panel, roomCode, round, roundId, roomData, { db, ref, update, escapeHtml, adjustPlayerScore });
      return;
    }

    // TRIVIA / MEDIA ENGINE
    const items = getVisibleItems(round, mode);
    if (state.phase === "round_intro") {
      panel.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
          <div>
            <h3 style="color: var(--highlight);">🎬 ${escapeHtml(round.title)}</h3>
            <p class="muted">${items.length} question(s) ready in ${mode} mode.</p>
          </div>
          <button id="startFirstQBtn" class="btn btn-success" data-primary ${items.length === 0 ? "disabled" : ""}>Start Question 1 ▶</button>
        </div>
      `;
      if (items.length > 0) {
        document.getElementById("startFirstQBtn").onclick = () => {
          const secs = items[0].seconds || 0;
          update(ref(db, `rooms/${roomCode}/state`), {
            phase: "trivia_question",
            currentItemIndex: 0,
            currentItemId: items[0].id,
            zoomIndex: 0,
            clockEndsAt: secs > 0 ? Date.now() + secs * 1000 : 0,
            acceptingAnswers: true
          });
        };
      }
      return;
    }

    const idx = state.currentItemIndex || 0;
    const item = items[idx];
    if (!item) return;

    const zoomIdx = Number(state.zoomIndex) || 0;
    const maxZoomIdx = picSteps(item) - 1;
    const currentPts = getItemPoints(item, zoomIdx);
    const playersObj = roomData.players || {};
    const itemAnswers = (roomData.answers && roomData.answers[roundId] && roomData.answers[roundId][item.id]) || {};
    const answerEntries = Object.entries(itemAnswers);

    answerEntries.forEach(([uid, ans]) => {
      if (!ans.graded && !ans.autoBlocked && isExactMatch(ans.text, item)) {
        const ptsForSubmission = getItemPoints(item, ans.zoomLevel || 0);
        once(`auto|${roundId}|${item.id}|${uid}`, () =>
          gradeAnswer(roomCode, roundId, item.id, uid, ptsForSubmission, "auto", { onlyIfUngraded: true }));
      }
    });

    const isLast = idx >= items.length - 1;
    const revealed = state.phase === "trivia_reveal";
    const itemClip = clipFor(item, `tq:${state.currentRoundId}:${item.id}`);
    const locked = !state.acceptingAnswers;
    const pendingCount = answerEntries.filter(([, a]) => !a.graded).length;
    // Exactly one "next logical step" button gets data-primary (Space bar presses it).
    const step = revealed ? 3 : locked ? 2 : 1;
    const flowStep = (n, label) => `<div class="flow-step ${step > n ? "done" : step === n ? "now" : ""}"><b>${step > n ? "✓" : n}</b>${label}</div>`;
    panel.innerHTML = `
      <div class="flow"><div class="flow-steps">${flowStep(1, "Question live")}<span class="flow-sep"></span>${flowStep(2, "Answers locked")}<span class="flow-sep"></span>${flowStep(3, "Revealed")}</div>
        ${pendingCount ? `<span class="decided-stamp pending">${pendingCount} undecided</span>` : answerEntries.length ? `<span class="decided-stamp ok">✓ All decided</span>` : ""}</div>
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin: 12px 0;">
        <div style="flex: 1; min-width: 240px;">
          <span class="chip">${escapeHtml(round.title)} · Q${idx + 1} of ${items.length}</span>
          <span class="chip gold" style="margin-left: 6px;">${currentPts} pts</span>
          <h3 style="margin-top: 8px;">${escapeHtml(item.prompt || "Look at the Big Screen")}</h3>
          <div class="answer-key-box"><b>Answer key:</b> ${escapeHtml((item.answers || []).join(" / ")) || "<em>none set</em>"}</div>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
          ${state.acceptingAnswers ? `<button id="addTriviaTimeBtn" class="btn btn-ghost btn-sm">${state.clockEndsAt ? "+15s" : "⏱ +30s Timer"}</button>` : ""}
          ${maxZoomIdx > 0 && zoomIdx < maxZoomIdx && !revealed ? `<button id="zoomOutBtn" class="btn btn-gold btn-sm">${picMode(item) === "blur" ? "🔎 Make Clearer" : "🔍 Zoom Out"} (${getItemPoints(item, zoomIdx + 1)} pts)</button>` : ""}
          ${!locked ? `<button id="lockAnswersBtn" class="btn btn-sm" data-primary>🔒 Lock Answers</button>` : ""}
          ${!revealed ? `<button id="revealAnswerBtn" class="btn btn-sm ${pendingCount ? "btn-outline-warn" : "btn-success"}" ${locked ? "data-primary" : ""} ${pendingCount ? `title="Some answers still need a decision"` : ""}>📣 Reveal${pendingCount ? ` (${pendingCount} undecided)` : " on Screen"}</button>` : ""}
          ${!isLast ? `<button id="nextQBtn" class="btn btn-gold btn-sm" ${revealed ? "data-primary" : ""}>Next Question →</button>` : `<button id="finishRoundBtn" class="btn btn-gold btn-sm" ${revealed ? "data-primary" : ""}>Finish → Standings</button>`}
        </div>
      </div>

      ${revealed ? "" : clipControlsHtml(itemClip, state.media)}
      ${item.hostNote ? `<div class="host-note-box"><strong>🎧 Host Cue (Private):</strong> ${escapeHtml(item.hostNote)}</div>` : ""}

      <div style="margin-top: 14px;">
        <h4 style="margin-bottom: 10px; color: var(--highlight);">Incoming Answers (${answerEntries.length} / ${Object.keys(playersObj).length})
          ${answerEntries.length ? (() => {
            const pending = answerEntries.filter(([, a]) => !a.graded).length;
            return pending
              ? `<span class="decided-stamp pending" style="margin-left: 8px;">${pending} need${pending === 1 ? "s" : ""} a decision</span>`
              : `<span class="decided-stamp ok" style="margin-left: 8px;">✓ All decided</span>`;
          })() : ""}
        </h4>
        ${answerEntries.length === 0 ? `<p class="muted">Waiting for players to submit on their phones...</p>` : answerEntries.map(([uid, ans]) => {
          const pName = (playersObj[uid] && playersObj[uid].name) || "Player";
          const ansStep = Number(ans.zoomLevel) || 0;
          const maxPts = getItemPoints(item, ansStep);
          const halfPts = Math.round(maxPts / 2);
          const stepBadge = picSteps(item) > 1 ? `<span class="chip" style="margin-left: 6px; font-size: 0.72rem;">Step ${ansStep + 1} · ${maxPts} pts</span>` : "";
          const statusClass = ans.gradeStatus === "auto" || ans.gradeStatus === "full" ? "graded-full" : ans.gradeStatus === "half" ? "graded-half" : ans.gradeStatus === "zero" ? "graded-zero" : "";
          const badge = ans.gradeStatus === "auto" ? `<span class="decided-stamp ok">✓ Auto-matched +${ans.awarded}</span>`
            : ans.graded ? `<span class="decided-stamp ${ans.awarded > 0 ? "ok" : "zero"}">${ans.awarded > 0 ? `✓ Decided +${ans.awarded}` : "✕ Decided 0"}</span>`
            : `<span class="decided-stamp pending">⚠ Needs decision</span>`;
          const sel = (s) => (ans.gradeStatus === s || (s === "full" && ans.gradeStatus === "auto")) ? "is-selected" : "";

          return `
            <div class="review-row ${statusClass} ${ans.graded ? "is-decided" : "is-pending"}">
              <div>
                <strong class="who">${avatarHtml(playersObj[uid], uid, roomData.meta || {}, "xs")}${escapeHtml(pName)}</strong>${stepBadge} ${badge}
                <div style="font-size: 1.15rem; margin-top: 4px;">"${escapeHtml(ans.text)}"</div>
              </div>
              <div style="display: flex; gap: 6px;">
                <button class="btn btn-success btn-sm grade-btn ${sel("full")}" data-uid="${uid}" data-pts="${maxPts}" data-status="full">✓ Full (${maxPts})</button>
                <button class="btn btn-gold btn-sm grade-btn ${sel("half")}" data-uid="${uid}" data-pts="${halfPts}" data-status="half">½ Half (${halfPts})</button>
                <button class="btn btn-ghost btn-sm grade-btn ${sel("zero")}" data-uid="${uid}" data-pts="0" data-status="zero">✕ Zero</button>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;

    if (!revealed) wireClipControls(roomCode, itemClip);

    const addTimeBtn = document.getElementById("addTriviaTimeBtn");
    if (addTimeBtn) addTimeBtn.onclick = () => {
      const addMs = state.clockEndsAt ? 15000 : 30000;
      const base = Math.max(Date.now(), state.clockEndsAt || Date.now());
      update(ref(db, `rooms/${roomCode}/state`), { clockEndsAt: base + addMs });
    };

    const zoomBtn = document.getElementById("zoomOutBtn");
    if (zoomBtn) zoomBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { zoomIndex: zoomIdx + 1 });

    const lockBtn = document.getElementById("lockAnswersBtn");
    if (lockBtn) lockBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { acceptingAnswers: false, clockEndsAt: 0 });

    const revealBtn = document.getElementById("revealAnswerBtn");
    if (revealBtn) revealBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "trivia_reveal", acceptingAnswers: false, clockEndsAt: 0, zoomIndex: maxZoomIdx });

    const nextQBtn = document.getElementById("nextQBtn");
    if (nextQBtn) nextQBtn.onclick = () => {
      const nextItem = items[idx + 1];
      const secs = nextItem.seconds || 0;
      update(ref(db, `rooms/${roomCode}/state`), {
        phase: "trivia_question",
        currentItemIndex: idx + 1,
        currentItemId: nextItem.id,
        zoomIndex: 0,
        clockEndsAt: secs > 0 ? Date.now() + secs * 1000 : 0,
        acceptingAnswers: true
      });
    };

    const finishBtn = document.getElementById("finishRoundBtn");
    if (finishBtn) finishBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "standings", clockEndsAt: 0 });

    panel.querySelectorAll(".grade-btn").forEach(btn => {
      btn.onclick = () => gradeAnswer(roomCode, roundId, item.id, btn.dataset.uid, Number(btn.dataset.pts), btn.dataset.status);
    });
  }

  // ---------- HOST: RUN OF SHOW ----------
  function roundSummary(r, mode) {
    if (r.type === "jeopardy") {
      const cols = r.columns || [];
      const rows = Math.max(0, ...cols.map(c => (c.clues || []).length));
      return `${cols.length} × ${rows}${r.final ? " + Final" : ""}`;
    }
    if (r.type === "draw") return `${r.drawSeconds || 90}s drawings`;
    if (r.type === "sprint") return plural((r.sprints || []).length, "sprint");
    if (r.type === "connections") return plural((r.groups || []).length, "group");
    return plural(getVisibleItems(r, mode).length, "question");
  }

  function roundAllowed(id) {
    const { cartridge, meta = {}, state = {} } = roomData;
    const r = cartridge && cartridge.rounds && cartridge.rounds[id];
    if (!r) return false;
    if ((state.skippedRounds || {})[id]) return false;
    return !((meta.mode || "friends") === "family" && r.familySafe === false);
  }

  function getNextRoundId() {
    const { cartridge, playlist = [], state = {} } = roomData;
    if (!cartridge) return null;
    const done = state.completedRounds || {};
    const cur = playlist.indexOf(state.currentRoundId);
    const pick = id => roundAllowed(id) && !done[id] && id !== state.currentRoundId;
    return playlist.slice(cur + 1).find(pick) || playlist.find(pick) || null;
  }

  function isRoundLive(rid) {
    const s = roomData.state || {};
    return s.currentRoundId === rid && !IDLE_PHASES.includes(s.phase);
  }

  function liveProgress(rid) {
    const s = roomData.state || {};
    const r = roomData.cartridge.rounds[rid];
    if (s.phase === "round_intro") return "Live · intro on screen";
    if (r.type === "trivia") {
      const items = getVisibleItems(r, (roomData.meta && roomData.meta.mode) || "friends");
      return `Live · Q${(s.currentItemIndex || 0) + 1} of ${items.length}`;
    }
    return `Live · ${PHASE_LABELS[s.phase] || s.phase}`;
  }

  function launchRound(rid) {
    const s = roomData.state || {};
    const upd = { phase: "round_intro", currentRoundId: rid, clockEndsAt: 0, introCountdownAt: null, introPlayedAt: Date.now() };
    // Leaving a round that actually got played marks it done.
    if (s.currentRoundId && s.currentRoundId !== rid && s.phase !== "round_intro" && s.phase !== "lobby") {
      upd[`completedRounds/${s.currentRoundId}`] = true;
    }
    update(ref(db, `rooms/${roomCode}/state`), upd);
  }

  function renderPlaylist() {
    const container = diffView(document.getElementById("playlistContainer"));
    const { cartridge, playlist, meta, state = {} } = roomData;
    const countEl = document.getElementById("rosCount");
    if (!cartridge || !playlist || playlist.length === 0) {
      countEl.textContent = "";
      container.innerHTML = `<p class="muted small">No game loaded yet. Upload your cartridge .json (from the Sheets export) or load the sample.</p>`;
      return;
    }
    const mode = (meta && meta.mode) || "friends";
    const skipped = state.skippedRounds || {};
    const done = state.completedRounds || {};
    const nextId = getNextRoundId();
    countEl.textContent = `${playlist.filter(id => done[id]).length} / ${playlist.length} done`;

    container.innerHTML = `<div class="ros">${playlist.map((rid, idx) => {
      const r = cartridge.rounds[rid];
      if (!r) return "";
      const familyHidden = mode === "family" && r.familySafe === false;
      const isSkip = !!skipped[rid] || familyHidden;
      const live = isRoundLive(rid);
      const isDone = !!done[rid] && !live;
      const isNext = rid === nextId && !live;
      const cls = live ? "now" : isSkip ? "skip" : isDone ? "done" : isNext ? "next" : "";
      const t = ROUND_TYPES[r.type] || { label: r.type, icon: "🎲" };
      const sub = live ? liveProgress(rid)
        : familyHidden ? "Hidden in Family mode"
        : skipped[rid] ? "Skipped"
        : isDone ? "Done ✓"
        : isNext ? `Up next · ${roundSummary(r, mode)}`
        : `${t.label} · ${roundSummary(r, mode)}`;
      return `
        <div class="ros-item ${cls}">
          <span class="ros-ic">${isDone ? "✓" : escapeHtml(r.icon || t.icon)}</span>
          <div class="ros-main">
            <div class="ros-name">${idx + 1}. ${escapeHtml(r.title)}</div>
            <div class="ros-sub">${escapeHtml(sub)}${r.familySafe === false && !familyHidden ? ` <span class="tag tag-spicy" style="font-size: 0.6rem; padding: 1px 6px;">Friends</span>` : ""}</div>
          </div>
          <div class="ros-actions">
            <button class="icon-btn ros-move move-up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""} title="Move up">↑</button>
            <button class="icon-btn ros-move move-down" data-idx="${idx}" ${idx === playlist.length - 1 ? "disabled" : ""} title="Move down">↓</button>
            <button class="icon-btn ros-tool edit-round" data-id="${rid}" title="Edit round card">✏️</button>
            ${!familyHidden ? `<button class="icon-btn ros-tool toggle-skip" data-id="${rid}" title="${skipped[rid] ? "Restore round" : "Skip round"}">${skipped[rid] ? "↺" : "⏭"}</button>` : ""}
            <button class="icon-btn launch-round ${isNext ? "ros-play" : ""}" data-id="${rid}" ${isSkip ? "disabled" : ""} title="${live ? "Restart this round's intro" : "Launch round"}">▶</button>
          </div>
        </div>`;
    }).join("")}</div>`;

    container.querySelectorAll(".edit-round").forEach(btn => btn.onclick = () => openRoundEditor(btn.dataset.id));
    container.querySelectorAll(".move-up").forEach(btn => btn.onclick = () => {
      const i = Number(btn.dataset.idx);
      const next = [...playlist];
      [next[i - 1], next[i]] = [next[i], next[i - 1]];
      set(ref(db, `rooms/${roomCode}/playlist`), next);
    });
    container.querySelectorAll(".move-down").forEach(btn => btn.onclick = () => {
      const i = Number(btn.dataset.idx);
      const next = [...playlist];
      [next[i + 1], next[i]] = [next[i], next[i + 1]];
      set(ref(db, `rooms/${roomCode}/playlist`), next);
    });
    container.querySelectorAll(".toggle-skip").forEach(btn => btn.onclick = () =>
      set(ref(db, `rooms/${roomCode}/state/skippedRounds/${btn.dataset.id}`), !skipped[btn.dataset.id]));
    container.querySelectorAll(".launch-round").forEach(btn => btn.onclick = () => {
      const rid = btn.dataset.id;
      const s = roomData.state || {};
      if (isRoundLive(s.currentRoundId) && s.currentRoundId !== rid && s.phase !== "round_intro" &&
          !confirm(`"${cartridge.rounds[s.currentRoundId].title}" is still in progress. Leave it and launch "${cartridge.rounds[rid].title}"?`)) return;
      launchRound(rid);
    });
  }

  // ---------- HOST: IDLE PANEL (between rounds) ----------
  function renderIdle() {
    const idle = diffView(document.getElementById("idlePanel"));
    const { cartridge, meta = {}, state = {}, players = {} } = roomData;
    const all = Object.values(players);
    const online = all.filter(p => p.connected !== false).length;
    const phase = state.phase || "lobby";
    const screenSays = { lobby: "Lobby & join code", standings: "Live standings", podium: "Final podium" }[phase] || PHASE_LABELS[phase] || phase;
    const total = (roomData.playlist || []).length;
    const doneCount = Object.keys(state.completedRounds || {}).length;
    const nextId = getNextRoundId();
    const next = nextId && cartridge.rounds[nextId];
    let headline;
    let action;
    if (phase === "podium") {
      // Finale: step through the podium and awards.
      const fin = buildFinale(roomData);
      const { index, step } = stepAt(fin, state);
      const last = index >= fin.steps.length - 1;
      const nextLabel = last ? "" : stepLabel(fin, fin.steps[index + 1]);
      headline = `Finale · ${stepLabel(fin, step)}`;
      action = `
        <p class="muted">Step ${index + 1} of ${fin.steps.length}. ${last ? "Phones now show each player's own end card." : `Next: <b>${escapeHtml(nextLabel)}</b>`}</p>
        <div class="finale-dots">${fin.steps.map((st, i) => `<span class="${i < index ? "done" : i === index ? "now" : ""}" title="${escapeHtml(stepLabel(fin, st))}"></span>`).join("")}</div>
        <div class="row" style="margin-top: 14px;">
          <button class="btn btn-ghost" id="finaleBackBtn" ${index === 0 ? "disabled" : ""}>◀ Back</button>
          ${last ? `<span class="chip gold">🎉 Awards wall is up</span>` : `<button class="btn btn-gold btn-lg" id="finaleNextBtn" data-primary>Next reveal ▶ <kbd>Space</kbd></button>`}
          <button class="btn btn-ghost btn-sm" id="finaleRestartBtn">↺ Start over</button>
        </div>`;
    } else if (!cartridge) {
      headline = "Load a game to get started";
      action = `<p class="muted">Use <b>⬆ Upload .json</b> in the run of show (your Google Sheets export), or <b>Load sample</b> to try things out.</p>`;
    } else if (next) {
      const card = getRoundCard(roomData, nextId);
      headline = `Up next: ${next.title}`;
      action = `
        <p class="muted">${escapeHtml(card.typeLabel)} · ${escapeHtml(roundSummary(next, meta.mode || "friends"))}${card.description ? ` · ${escapeHtml(card.description)}` : ""}</p>
        <div class="row" style="margin-top: 14px;">
          <button class="btn btn-gold btn-lg" id="launchNextBtn" data-primary>▶ Launch round <kbd>Space</kbd></button>
          ${phase !== "standings" && doneCount > 0 ? `<button class="btn btn-ghost" id="idleStandingsBtn">📊 Show standings first</button>` : ""}
        </div>`;
    } else {
      headline = "All rounds done 🎉";
      action = `<div class="row" style="margin-top: 14px;">${phase !== "podium" ? `<button class="btn btn-gold btn-lg" id="idlePodiumBtn" data-primary>🏆 Show the podium <kbd>Space</kbd></button>` : `<span class="chip gold">The podium is on screen</span>`}</div>`;
    }
    idle.innerHTML = `
      <div class="kicker">Big screen: ${escapeHtml(screenSays)}</div>
      <h2 class="display">${escapeHtml(headline)}</h2>
      ${action}
      <div class="idle-grid">
        <div class="idle-stat"><b>${online}<span class="muted" style="font-size: 1rem;"> / ${all.length}</span></b><small>Players online</small></div>
        <div class="idle-stat"><b>${doneCount} / ${total}</b><small>Rounds done</small></div>
        <div class="idle-stat"><b>${meta.mode === "family" ? "👼 Family" : "😈 Friends"}</b><small>Mode</small></div>
        <div class="idle-stat"><b>${roomCode}</b><small>Join code</small></div>
      </div>
      <p class="muted small" style="margin-top: 14px;">Players join at <b>${escapeHtml(getBaseUrl().replace(/^https?:\/\//, ""))}</b> → Join a game → code <b>${roomCode}</b>, or scan the QR code in the big-screen lobby.</p>`;
    const l = document.getElementById("launchNextBtn");
    if (l) l.onclick = () => launchRound(nextId);
    const st = document.getElementById("idleStandingsBtn");
    if (st) st.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "standings" });
    const pd = document.getElementById("idlePodiumBtn");
    if (pd) pd.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "podium", podiumStep: 0 });
    const stepTo = (fn) => runTransaction(ref(db, `rooms/${roomCode}/state/podiumStep`), (n) => {
      const max = buildFinale(roomData).steps.length - 1;
      return Math.max(0, Math.min(max, fn(Number(n) || 0)));
    });
    const fb = document.getElementById("finaleBackBtn");
    if (fb) fb.onclick = () => stepTo(n => n - 1);
    const fnx = document.getElementById("finaleNextBtn");
    if (fnx) fnx.onclick = () => stepTo(n => n + 1);
    const fr = document.getElementById("finaleRestartBtn");
    if (fr) fr.onclick = () => stepTo(() => 0);
  }

  // ---------- HOST: FINALE AWARDS (host's picks + boldest wrong answer) ----------
  function customAwardsHtml(prefix) {
    const players = roomData.players || {};
    const f = roomData.finale || {};
    const custom = Array.isArray(f.custom) ? f.custom : Object.values(f.custom || {});
    const opts = (sel) => `<option value="">Pick later…</option>` + Object.entries(players)
      .sort((a, b) => String(a[1].name || "").localeCompare(String(b[1].name || "")))
      .map(([u, p]) => `<option value="${u}" ${u === sel ? "selected" : ""}>${escapeHtml(p.name || "Player")}</option>`).join("");
    let rows = "";
    for (let i = 0; i < MAX_CUSTOM_AWARDS; i++) {
      const c = custom[i] || {};
      rows += `
        <div class="award-row" data-i="${i}">
          <input type="text" class="aw-icon" id="${prefix}Icon${i}" value="${escapeHtml(c.icon || "")}" placeholder="⭐" maxlength="4" aria-label="Emoji" />
          <input type="text" class="aw-title" id="${prefix}Title${i}" value="${escapeHtml(c.title || "")}" placeholder="Award name, e.g. Best Sweater" maxlength="40" />
          <select class="aw-who" id="${prefix}Who${i}">${opts(c.uid)}</select>
        </div>`;
    }
    return `<div class="award-rows">${rows}</div><p class="hint">Awards with a name and a winner are revealed last, after the automatic ones. Players who haven't joined yet can be picked once they're in.</p>`;
  }

  function wireCustomAwards(root, prefix) {
    for (let i = 0; i < MAX_CUSTOM_AWARDS; i++) {
      const save = () => {
        const icon = root.querySelector(`#${prefix}Icon${i}`).value.trim();
        const title = root.querySelector(`#${prefix}Title${i}`).value.trim();
        const uid = root.querySelector(`#${prefix}Who${i}`).value;
        const val = icon || title || uid ? { icon: icon || "⭐", title, uid: uid || "" } : null;
        set(ref(db, `rooms/${roomCode}/finale/custom/${i}`), val).catch(() => toast("Couldn't save the award."));
      };
      ["Icon", "Title", "Who"].forEach(k => { root.querySelector(`#${prefix}${k}${i}`).onchange = save; });
    }
  }

  let finaleKey = "";
  function renderFinalePanel(roundPanelShown) {
    const el = document.getElementById("finalePanel");
    const state = roomData.state || {};
    const show = !roundPanelShown && state.phase === "podium";
    el.style.display = show ? "block" : "none";
    if (!show) { finaleKey = ""; return; }
    // Don't redraw while the host is typing in it.
    if (el.contains(document.activeElement) && ["INPUT", "SELECT"].includes(document.activeElement.tagName)) return;
    const zeros = zeroAnswers(roomData);
    const bw = (roomData.finale || {}).boldWrong || {};
    const names = Object.entries(roomData.players || {}).map(([u, p]) => u + p.name).join();
    const key = JSON.stringify([roomData.finale || null, zeros, names]);
    if (key === finaleKey) return;
    finaleKey = key;
    const players = roomData.players || {};
    el.innerHTML = `
      <h3>🏅 Awards</h3>
      <div class="modal-section">
        <h4>🙈 Boldest Wrong Answer</h4>
        ${zeros.length ? `
          <p class="hint">Tap the funniest answer that scored 0. It's revealed with the other awards.</p>
          <div class="bold-list">
            <button class="bold-opt ${!bw.uid ? "on" : ""}" data-k="">No award</button>
            ${zeros.map((z, i) => `<button class="bold-opt ${bw.uid === z.uid && bw.text === z.text ? "on" : ""}" data-k="${i}">${avatarHtml(players[z.uid], z.uid, roomData.meta || {}, "xs")} <b>${escapeHtml(players[z.uid].name || "Player")}:</b> "${escapeHtml(z.text)}"</button>`).join("")}
          </div>` : `<p class="muted small">No answers scored 0, so there's nothing to pick.</p>`}
      </div>
      <div class="modal-section">
        <h4>⭐ Host's pick awards</h4>
        ${customAwardsHtml("fin")}
      </div>`;
    el.querySelectorAll(".bold-opt").forEach(b => b.onclick = () => {
      const z = b.dataset.k === "" ? null : zeros[Number(b.dataset.k)];
      set(ref(db, `rooms/${roomCode}/finale/boldWrong`), z ? { uid: z.uid, text: z.text } : null).catch(() => toast("Couldn't save that pick."));
    });
    wireCustomAwards(el, "fin");
  }

  // ---------- HOST: ROUND INTRO CONTROLS ----------
  function renderIntroStrip() {
    const strip = diffView(document.getElementById("introStrip"));
    const s = roomData.state || {};
    if (s.phase !== "round_intro" || !s.currentRoundId) { strip.style.display = "none"; return; }
    strip.style.display = "block";
    strip.innerHTML = `
      <div class="row between">
        <div><span class="chip gold">🎬 Round card on screen</span> <span class="muted small">Phones show the title, description and rules too.</span></div>
        <div class="row">
          <button class="btn btn-ghost btn-sm" id="replayIntroBtn">↻ Replay animation</button>
          <button class="btn btn-ghost btn-sm" id="countdownBtn">3-2-1 countdown</button>
          <button class="btn btn-ghost btn-sm" id="editIntroBtn">✏️ Edit card</button>
        </div>
      </div>`;
    document.getElementById("replayIntroBtn").onclick = () => update(ref(db, `rooms/${roomCode}/state`), { introPlayedAt: Date.now() });
    document.getElementById("countdownBtn").onclick = () => update(ref(db, `rooms/${roomCode}/state`), { introCountdownAt: Date.now() + 3200 });
    document.getElementById("editIntroBtn").onclick = () => openRoundEditor(s.currentRoundId);
  }

  // ---------- HOST: SCOREBOARD (with "points decided" markers) ----------
  function getPendingMap() {
    const s = roomData.state || {};
    const rid = s.currentRoundId;
    const round = rid && roomData.cartridge && roomData.cartridge.rounds && roomData.cartridge.rounds[rid];
    if (!round) return null;
    const mode = (roomData.meta && roomData.meta.mode) || "friends";
    const isFinal = ["jeopardy_final_clue", "jeopardy_final_reveal"].includes(s.phase);
    let entries;
    if (["trivia_question", "trivia_reveal"].includes(s.phase)) {
      const item = getVisibleItems(round, mode)[s.currentItemIndex || 0];
      if (!item) return null;
      entries = (roomData.answers && roomData.answers[rid] && roomData.answers[rid][item.id]) || {};
    } else if (isFinal) {
      entries = (roomData.answers && roomData.answers[rid] && roomData.answers[rid].final) || {};
    } else return null;
    const map = {};
    Object.keys(roomData.players || {}).forEach(uid => {
      const a = entries[uid];
      if (!a || (isFinal && !a.text)) map[uid] = { st: "none" };
      else if (!a.graded) map[uid] = { st: "pending" };
      else map[uid] = { st: a.awarded > 0 ? "ok" : a.awarded < 0 ? "bad" : "zero", pts: a.awarded };
    });
    return map;
  }

  function renderScoreboard() {
    const listEl = diffView(document.getElementById("hostPlayerList"));
    const entries = Object.entries(roomData.players || {}).sort((a, b) => (b[1].score || 0) - (a[1].score || 0));
    document.getElementById("playerCount").textContent = plural(entries.length, "player");
    if (entries.length === 0) {
      listEl.innerHTML = `<p class="muted small">Waiting for players to join… Share code <b>${roomCode}</b>.</p>`;
      return;
    }
    const pend = getPendingMap();
    listEl.innerHTML = entries.map(([uid, p], i) => {
      let badge = "";
      if (pend && pend[uid]) {
        const x = pend[uid];
        badge = x.st === "pending" ? `<small class="warn">● pending</small>`
          : x.st === "none" ? `<small class="dim">no answer</small>`
          : x.st === "ok" ? `<small class="ok">+${x.pts} ✓</small>`
          : x.st === "bad" ? `<small class="bad">${x.pts} ✕</small>`
          : `<small class="bad">0 ✕</small>`;
      }
      const name = escapeHtml(p.name || "Player");
      return `
        <div class="sb-row" tabindex="0">
          <span class="rk">${entries.filter(([, o]) => (o.score || 0) > (p.score || 0)).length + 1}</span>
          <span class="nm" title="${p.connected === false ? "Disconnected" : "Connected"}">${avatarHtml(p, uid, roomData.meta || {}, "sm", p.connected === false ? "is-away" : "")}${name}</span>
          <span class="sc">${p.score || 0}${badge}</span>
          <div class="sb-tools">
            <button class="btn btn-ghost btn-sm score-btn" data-uid="${uid}" data-delta="-10">−10</button>
            <button class="btn btn-ghost btn-sm score-btn" data-uid="${uid}" data-delta="10">+10</button>
            <button class="btn btn-ghost btn-sm score-btn" data-uid="${uid}" data-delta="50">+50</button>
            <button class="btn btn-ghost btn-sm custom-score-btn" data-uid="${uid}" data-name="${name}" title="Custom amount">±</button>
            <button class="btn btn-ghost btn-sm kick-btn" data-uid="${uid}" data-name="${name}" title="Remove player">✕</button>
          </div>
        </div>`;
    }).join("");

    listEl.querySelectorAll(".score-btn").forEach(btn => btn.onclick = () =>
      adjustPlayerScore(roomCode, btn.dataset.uid, Number(btn.dataset.delta), { reason: "Manual adjust" }));
    listEl.querySelectorAll(".custom-score-btn").forEach(btn => btn.onclick = () => {
      const v = parseInt(prompt(`Points for ${btn.dataset.name} (use a minus sign to subtract):`, "25"), 10);
      if (Number.isFinite(v) && v !== 0) adjustPlayerScore(roomCode, btn.dataset.uid, v, { reason: "Manual adjust" });
    });
    listEl.querySelectorAll(".kick-btn").forEach(btn => btn.onclick = () => {
      if (confirm(`Remove "${btn.dataset.name}" from this room? Their score is deleted.`)) {
        remove(ref(db, `rooms/${roomCode}/players/${btn.dataset.uid}`));
      }
    });
  }

  // ---------- HOST: SCORE LOG + UNDO ----------
  function renderScoreLog() {
    const el = diffView(document.getElementById("scoreLog"));
    const log = Object.entries(roomData.scoreLog || {}).sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0)).slice(0, 30);
    if (log.length === 0) {
      el.innerHTML = scoreLogBlocked
        ? `<p class="small" style="color: var(--warn);">⚠ Score changes aren't being logged: your Firebase rules don't allow <code>scoreLog</code> yet. Publish the updated database.rules.json to turn on the log and Undo.</p>`
        : `<p class="muted small">Every score change shows up here.</p>`;
      return;
    }
    const undoId = (log.find(([, e]) => !e.undone && !e.isUndo) || [])[0];
    el.innerHTML = log.map(([id, e]) => {
      const d = Number(e.delta || 0);
      const time = e.ts ? new Date(e.ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
      return `
        <div class="log-row ${e.undone ? "undone" : ""}">
          <span class="t"><b>${escapeHtml(e.name || "Player")}</b> · ${escapeHtml(e.reason || "Score change")}</span>
          <span class="d ${d > 0 ? "pos" : d < 0 ? "neg" : ""}">${d > 0 ? "+" : ""}${d}</span>
          <span class="muted small">${time}</span>
          ${id === undoId ? `<button data-undo="${id}" title="Undo the most recent score change">Undo</button>` : ""}
        </div>`;
    }).join("");
    const b = el.querySelector("[data-undo]");
    if (b) b.onclick = () => { b.disabled = true; undoLogEntry(b.dataset.undo); };
  }

  async function undoLogEntry(id) {
    const e = roomData.scoreLog && roomData.scoreLog[id];
    if (!e || e.undone) return;
    await update(ref(db, `rooms/${roomCode}/scoreLog/${id}`), { undone: true });
    if (e.kind === "grade" && e.roundId && e.itemId) {
      await gradeAnswer(roomCode, e.roundId, e.itemId, e.uid, Number(e.prevPts || 0), (e.prevStatus && e.prevStatus !== "none") ? e.prevStatus : null, { log: { reason: "Undo", isUndo: true } });
    } else {
      await adjustPlayerScore(roomCode, e.uid, -Number(e.delta || 0), { reason: "Undo", isUndo: true });
    }
  }

  // ---------- HOST: LIVE LISTENER ----------
  const unsubRoom = onValue(ref(db, `rooms/${roomCode}`), (snap) => {
    if (!snap.exists()) {
      if (pendingDeleteCode === roomCode) return; // our own delete, not confirmed yet
      if (roomData.meta) {
        forgetHostRoom(roomCode);
        toast("This room was deleted");
        window.location.hash = "#/host";
      }
      return;
    }
    roomData = snap.val() || {};
    const meta = roomData.meta || {};
    const state = roomData.state || {};
    if (meta.themeCss !== undefined) applyThemeCss(meta.themeCss);
    document.getElementById("hostTitle").textContent = meta.cartridgeTitle || `Room ${roomCode}`;
    document.title = `Host · ${meta.cartridgeTitle || roomCode}`;

    const mode = meta.mode || "friends";
    document.getElementById("modeFriendsBtn").classList.toggle("active", mode === "friends");
    document.getElementById("modeFamilyBtn").classList.toggle("active", mode === "family");

    const pauseBtn = document.getElementById("pauseGameBtn");
    pauseBtn.textContent = state.paused ? "▶ Resume" : "⏸ Pause";
    pauseBtn.className = state.paused ? "btn btn-gold btn-sm" : "btn btn-ghost btn-sm";

    const phase = state.phase || "lobby";
    const pill = document.getElementById("livePill");
    pill.textContent = state.paused ? "Paused" : (PHASE_LABELS[phase] || phase);
    pill.className = `live-pill ${IDLE_PHASES.includes(phase) && !state.paused ? "idle" : ""}`;

    // A round counts as done once the host moves on to standings/podium after it.
    if (["standings", "podium"].includes(phase) && state.currentRoundId && !(state.completedRounds || {})[state.currentRoundId]) {
      const rid = state.currentRoundId;
      once(`done|${rid}`, () => update(ref(db, `rooms/${roomCode}/state/completedRounds`), { [rid]: true }));
    }

    renderIntroStrip();
    renderActiveRoundHost();
    const panelShown = document.getElementById("activeRoundPanel").style.display !== "none";
    document.getElementById("idlePanel").style.display = panelShown ? "none" : "block";
    if (!panelShown) renderIdle();
    renderFinalePanel(panelShown);
    renderPlaylist();
    renderScoreboard();
    renderScoreLog();
  });

  activeUnsubscribers.push(unsubRoom);
}

// ---------- BIG SCREEN VIEW ----------
function renderScreen(roomCode, params) {
  // preview=1 is the small live preview inside the host panel: silent, no effects, no controls.
  const preview = !!(params && params.get("preview") === "1");
  if (preview) document.body.classList.add("is-preview");
  if (!roomCode) {
    appEl.className = "container center-stack";
    appEl.innerHTML = `
      <div style="max-width: 440px; width: 100%;" class="card">
        <h2 style="color: var(--highlight); margin-bottom: 12px;">📺 Connect Big Screen</h2>
        <p class="muted" style="margin-bottom: 16px;">Enter the 4-letter Room Code from the Host Panel.</p>
        <input type="text" id="screenCodeInput" placeholder="ROOM CODE" maxlength="4" style="text-transform: uppercase; text-align: center; margin-bottom: 14px;" />
        <button id="connectScreenBtn" class="btn btn-gold" style="width: 100%;">Connect Display</button>
      </div>
    `;
    document.getElementById("connectScreenBtn").onclick = () => {
      const code = document.getElementById("screenCodeInput").value.trim().toUpperCase();
      if (code.length === 4) window.location.hash = `#/screen?room=${code}`;
    };
    return;
  }

  const playUrl = `${getBaseUrl()}#/play?room=${roomCode}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=${encodeURIComponent(playUrl)}`;

  // Join reminder along the bottom of every screen except the lobby (which shows it big).
  const footer = document.createElement("div");
  footer.id = "stageFooter";
  footer.className = "stage-footer";
  footer.innerHTML = `<span>Join at <b>${escapeHtml(playUrl.replace(/^https?:\/\//, ""))}</b></span><span class="code">${escapeHtml(roomCode)}</span>`;
  footer.style.display = "none";
  document.body.appendChild(footer);

  if (!preview) {
  // Floating Audio Bar on Big Screen (SFX toggle, Music toggle, Local Hold MP3 picker)
  const audioBar = document.createElement("div");
  audioBar.id = "audioControlsBar";
  audioBar.className = "audio-controls-bar";
  audioBar.innerHTML = `
    <button id="sfxToggleBtn" class="sound-toggle-btn">${isMuted() ? "🔇 SFX Off" : "🔊 SFX On"}</button>
    <button id="musicToggleBtn" class="sound-toggle-btn">${isMusicMuted() ? "🎵 Music Off" : "🎵 Music On"}</button>
    <label class="sound-toggle-btn" title="Load a local .mp3 from your computer as background hold music">
      📁 Hold MP3 <input type="file" id="localHoldMp3Input" accept="audio/*" style="display: none;" />
    </label>
  `;
  document.body.appendChild(audioBar);

  document.getElementById("sfxToggleBtn").onclick = () => {
    initAudio();
    setMuted(!isMuted());
    document.getElementById("sfxToggleBtn").textContent = isMuted() ? "🔇 SFX Off" : "🔊 SFX On";
    if (!isMuted()) playSound("start");
  };

  document.getElementById("musicToggleBtn").onclick = () => {
    initAudio();
    setMusicMuted(!isMusicMuted());
    document.getElementById("musicToggleBtn").textContent = isMusicMuted() ? "🎵 Music Off" : "🎵 Music On";
  };

  document.getElementById("localHoldMp3Input").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    initAudio();
    const blobUrl = URL.createObjectURL(file);
    setCustomHoldMusic(blobUrl);
    playSound("start");
  };

  // Browsers block sound (hold music, YouTube clips) until someone clicks this
  // page once. Ask for that click right away, before the game starts.
  const activated = navigator.userActivation ? navigator.userActivation.hasBeenActive : false;
  if (!activated) {
    const gate = document.createElement("div");
    gate.id = "soundGate";
    gate.style.cssText = "position: fixed; inset: 0; z-index: 9999; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; background: rgba(0,0,0,.82); color: #fff; cursor: pointer; text-align: center; font-family: var(--font-body);";
    gate.innerHTML = `<div style="font-size: 4rem;">🔊</div><div style="font-size: 2.2rem; font-weight: 800;">Click anywhere to start the show</div><div style="font-size: 1.1rem; opacity: .8;">This turns on sound for music and clips on this screen.</div>`;
    gate.addEventListener("pointerdown", () => { initAudio(); gate.remove(); const h = document.getElementById("soundHint"); if (h) h.remove(); }, { once: true });
    document.body.appendChild(gate);
  }
  } // end !preview

  // 3-2-1 overlay, started by the host's "Countdown" button (state.introCountdownAt).
  let countdownTimer = null;
  let countdownFor = 0;
  function syncCountdown(at) {
    const live = at && at > Date.now();
    if (!live) {
      if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
      const old = document.getElementById("countdownOverlay");
      if (old) old.remove();
      countdownFor = 0;
      return;
    }
    if (countdownFor === at) return;
    countdownFor = at;
    if (countdownTimer) clearInterval(countdownTimer);
    let el = document.getElementById("countdownOverlay");
    if (!el) {
      el = document.createElement("div");
      el.id = "countdownOverlay";
      el.className = "countdown-overlay";
      document.body.appendChild(el);
    }
    let shown = null;
    const tick = () => {
      const node = document.getElementById("countdownOverlay");
      const rem = Math.ceil((at - Date.now()) / 1000);
      if (!node || rem <= 0) {
        clearInterval(countdownTimer); countdownTimer = null; countdownFor = 0;
        if (node) node.remove();
        return;
      }
      const label = rem > 3 ? "3" : String(rem);
      if (label !== shown) {
        shown = label;
        node.innerHTML = `<div class="num display grad-text">${label}</div>`;
        if (!preview) playSound("tick");
      }
    };
    tick();
    countdownTimer = setInterval(tick, 100);
  }

  const mediaGlyph = (c) => c.video ? "🎬" : c.audio ? "🎵" : (c.image || c.gif) ? "📷" : "";
  let lastRenderKey = "";
  let lastPhaseSeen = "";
  let lastSfxTs = 0;
  let lastBuzzWonAt = 0;
  let lastMetaHoldUrl = "";
  let lastPodiumStep = "";
  let firstSnap = true;

  const handleSnap = (snap) => {
    const val = snap.val() || {};
    const meta = val.meta || {};
    const state = val.state || { phase: "lobby" };
    const playersObj = val.players || {};
    const players = Object.entries(playersObj).map(([uid, p]) => ({ ...p, uid })).sort((a, b) => (b.score || 0) - (a.score || 0));
    const av = (p, size, cls) => avatarHtml(p, p.uid, meta, size, cls);
    const wasFirstSnap = firstSnap;
    firstSnap = false;

    // YouTube clip for the current clue/question. Synced after this render so the
    // player can sit on top of the new .media-slot.
    const clip = currentClip(val, state, meta);
    queueMicrotask(() => syncClip(clip, state.media, { preview, buzzed: state.phase === "jeopardy_clue" ? state.buzzWinnerUid || null : null }));
    const avKey = players.map(p => p.uid + ":" + resolveAvatar(p, p.uid, meta)).join(",");

    if (!snap.exists()) {
      appEl.className = "container center-stack";
      appEl.innerHTML = `<div class="card" style="max-width: 460px; text-align: center;"><h2>Room ${escapeHtml(roomCode)} isn't open</h2><p class="muted" style="margin-top: 8px;">It may have been deleted, or the code is wrong.</p><a class="btn" href="#/screen" style="margin-top: 14px;">Enter another code</a></div>`;
      lastRenderKey = "";
      return;
    }

    applyThemeCss(meta.themeCss || "");
    if (!preview) syncFx();
    footer.style.display = state.phase === "lobby" ? "none" : "";
    syncCountdown(state.phase === "round_intro" ? state.introCountdownAt : 0);

    if (state.phase !== "podium") stopConfetti();
    syncPauseOverlay(!!state.paused);

    if (!preview) {
    if (meta.holdMusicUrl !== undefined && meta.holdMusicUrl !== lastMetaHoldUrl) {
      lastMetaHoldUrl = meta.holdMusicUrl;
      if (meta.holdMusicUrl) setCustomHoldMusic(meta.holdMusicUrl);
    }

    // Sound Effects
    if (state.lastSfx && state.lastSfx.ts && state.lastSfx.ts > lastSfxTs) {
      if (lastSfxTs !== 0) playSound(state.lastSfx.type);
      lastSfxTs = state.lastSfx.ts;
    }
    if (lastPhaseSeen && state.phase !== lastPhaseSeen) {
      if (state.phase === "round_intro") playSound("start");
      else if (["trivia_reveal", "draw_reveal", "sprint_reveal", "connections_reveal", "jeopardy_final_reveal"].includes(state.phase)) {
        playSound("reveal");
      }
    }
    lastPhaseSeen = state.phase;

    // Wait / Hold Background Music Coordinator
    if (state.paused) {
      stopMusic();
      if (jeopardyThinkTimer) { clearTimeout(jeopardyThinkTimer); jeopardyThinkTimer = null; }
    } else if (state.phase === "draw_canvas") {
      startMusic("draw");
    } else if (state.phase === "sprint_timer") {
      startMusic("sprint");
    } else if (state.phase === "connections_play") {
      startMusic("connections");
    } else if (state.phase === "jeopardy_final_clue") {
      startMusic("jeopardy");
    } else if (state.phase === "jeopardy_clue" && state.buzzWinnerUid && state.buzzWonAt) {
      // 3 seconds after a buzzer press in Jeopardy, start playing the classic think theme!
      if (state.buzzWonAt !== lastBuzzWonAt) {
        lastBuzzWonAt = state.buzzWonAt;
        if (jeopardyThinkTimer) clearTimeout(jeopardyThinkTimer);
        stopMusic();
        jeopardyThinkTimer = setTimeout(() => {
          startMusic("jeopardy");
        }, 3000);
      }
    } else {
      lastBuzzWonAt = 0;
      if (jeopardyThinkTimer) { clearTimeout(jeopardyThinkTimer); jeopardyThinkTimer = null; }
      stopMusic();
    }
    } // end !preview

    appEl.className = "container center-stack";

    // 1. LOBBY
    if (state.phase === "lobby") {
      const lobbyHtml = players.length === 0
        ? `<span class="muted">Waiting for players to scan in<span class="dots-anim"><span>.</span><span>.</span><span>.</span></span></span>`
        : players.map(p => `
            <div class="player-chip">
              ${av(p, "md", p.connected === false ? "is-away" : "")}${escapeHtml(p.name)}
            </div>
          `).join("");

      const key = `lobby|${meta.cartridgeTitle}`;
      if (key === lastRenderKey) {
        const countEl = document.getElementById("screenLobbyCount");
        const listEl = document.getElementById("screenLobbyPlayers");
        if (countEl) countEl.textContent = players.length;
        if (listEl) listEl.innerHTML = lobbyHtml;
        return;
      }
      lastRenderKey = key;

      appEl.innerHTML = `
        <div class="lobby">
          <div class="kicker">${meta.mode === "family" ? "Family game night" : "Tonight's game"}</div>
          <h1 class="lobby-title display grad-text">${escapeHtml(meta.cartridgeTitle || meta.title || "Party Game Engine")}</h1>
          <div class="lobby-join">
            <div class="qr-box"><img src="${qrUrl}" alt="Join QR Code" width="240" height="240" style="display: block;" /></div>
            <div class="how">
              <p>📱 Scan with your phone camera</p>
              <p>or go to the link and enter code</p>
              <div class="code-badge">${roomCode}</div>
              <div class="url">${escapeHtml(playUrl.replace(/^https?:\/\//, ""))}</div>
            </div>
          </div>
          <div class="lobby-players">
            <h3><span id="screenLobbyCount">${players.length}</span> in the room</h3>
            <div id="screenLobbyPlayers" class="player-grid">${lobbyHtml}</div>
          </div>
        </div>
      `;
      return;
    }

    // 2. ROUND TITLE CARD — icon, title, subtitle, description, rules, optional media.
    // Host "Replay" bumps introPlayedAt, which re-runs the entrance animation.
    if (state.phase === "round_intro") {
      const card = getRoundCard(val, state.currentRoundId);
      const key = `intro|${state.currentRoundId}|${state.introPlayedAt || 0}|${card ? JSON.stringify([card.title, card.subtitle, card.description, card.rules, card.icon, card.accent, card.index, card.total]) : ""}`;
      if (key === lastRenderKey) return;
      lastRenderKey = key;
      appEl.innerHTML = card ? renderIntroCardHtml(card) : `<div class="round-banner"><h1>Next round</h1></div>`;
      return;
    }

    // 3. TRIVIA QUESTION & REVEAL
    if (state.phase === "trivia_question" || state.phase === "trivia_reveal") {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      const items = getVisibleItems(round, meta.mode || "friends");
      const idx = state.currentItemIndex || 0;
      const item = items[idx];
      if (!item) return;

      const zoomIdx = Number(state.zoomIndex) || 0;
      const pts = getItemPoints(item, zoomIdx);
      const itemAnswers = (val.answers && val.answers[state.currentRoundId] && val.answers[state.currentRoundId][item.id]) || {};

      if (state.phase === "trivia_question") {
        const pillsHtml = renderLockInPills(playersObj, itemAnswers, meta);
        const key = `tq|${state.currentRoundId}|${item.id}|${state.acceptingAnswers}|${state.clockEndsAt || 0}`;
        if (key === lastRenderKey) {
          const imgEl = document.getElementById("screenZoomImg");
          if (imgEl) imgEl.setAttribute("style", picStyle(item, zoomIdx));
          const ptsEl = document.getElementById("screenPtsTag");
          if (ptsEl) ptsEl.textContent = `Worth ${pts} pts`;
          const pillsEl = document.getElementById("screenTriviaPills");
          if (pillsEl) pillsEl.innerHTML = pillsHtml;
          return;
        }
        lastRenderKey = key;
        if (triviaClockInterval) { clearInterval(triviaClockInterval); triviaClockInterval = null; }

        appEl.innerHTML = `
          <div class="round-banner" style="max-width: 1100px;">
            <div class="q-head">
              <span class="chip">${escapeHtml(round.title)} · Question ${idx + 1} of ${items.length}</span>
              <div style="display: flex; gap: 10px; align-items: center;">
                ${state.clockEndsAt ? `<span id="triviaBigClock" class="inline-timer-pill">--</span>` : ""}
                <span id="screenPtsTag" class="chip gold">Worth ${pts} pts</span>
              </div>
            </div>
            <h1 class="q-prompt display">${escapeHtml(item.prompt || "")}</h1>
            ${renderMediaBlock(item, { picIdx: zoomIdx, imgId: "screenZoomImg", clipSlot: true })}
            <div style="margin-top: 16px;">
              ${state.acceptingAnswers ? `<div id="screenTriviaPills" class="player-grid">${pillsHtml}</div>` : `<p class="muted" style="font-size: 1.25rem;">🔒 Answers Locked! Grading...</p>`}
            </div>
          </div>
        `;

        if (state.clockEndsAt) {
          const tick = () => {
            const el = document.getElementById("triviaBigClock");
            if (!el) { clearInterval(triviaClockInterval); triviaClockInterval = null; return; }
            const rem = Math.max(0, Math.ceil((state.clockEndsAt - Date.now()) / 1000));
            el.textContent = rem > 0 ? `⏱ ${rem}s` : "⏱ TIME'S UP!";
            el.style.borderColor = rem <= 5 ? "var(--accent)" : "var(--highlight)";
          };
          tick();
          triviaClockInterval = setInterval(tick, 300);
        }
        return;
      }

      if (triviaClockInterval) { clearInterval(triviaClockInterval); triviaClockInterval = null; }
      const key = `tr|${state.currentRoundId}|${item.id}|${JSON.stringify(itemAnswers)}`;
      if (key === lastRenderKey) return;
      lastRenderKey = key;

      const answerList = Object.entries(itemAnswers);
      appEl.innerHTML = `
        <div class="kicker">The answer is</div>
        <h1 class="reveal-hero display grad-text">${escapeHtml((item.answers || [])[0] || "")}</h1>
        ${item.prompt ? `<p class="muted" style="font-size: clamp(1rem, 1.4vw, 1.4rem); max-width: 900px;">${escapeHtml(item.prompt)}</p>` : ""}
        ${(item.image || item.gif) ? `<div class="zoom-frame" style="height: 220px; max-width: 420px;"><img class="zoom-img" src="${escapeHtml(item.image || item.gif)}" style="transform: scale(1); filter: none;" /></div>` : ""}
        <div class="reveal-grid">
          ${answerList.length === 0 ? `<p class="muted">No answers submitted.</p>` : answerList.map(([uid, ans]) => {
            const name = (playersObj[uid] && playersObj[uid].name) || "Player";
            const pAv = avatarHtml(playersObj[uid], uid, meta, "sm");
            const cls = ans.awarded >= getItemPoints(item, ans.zoomLevel || 0) && ans.awarded > 0 ? "correct" : ans.awarded > 0 ? "partial" : "";
            return `
              <div class="reveal-card ${cls}">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                  <strong class="who">${pAv}${escapeHtml(name)}</strong>
                  <span class="tag ${ans.awarded > 0 ? "tag-success" : ""}">${ans.awarded > 0 ? `+${ans.awarded}` : "0"}</span>
                </div>
                <div style="font-size: 1.15rem;">"${escapeHtml(ans.text)}"</div>
              </div>
            `;
          }).join("")}
        </div>
      `;
      return;
    }

    // 4. JEOPARDY BOARD (With "Who Picks Next" badge!)
    if (state.phase === "jeopardy_board") {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      if (!round) return;
      const usedTiles = state.usedTiles || {};
      const key = `jb|${state.currentRoundId}|${state.lastJeopardyWinnerName || ""}|${state.lastJeopardyWinnerUid || ""}|${avKey}|${JSON.stringify(usedTiles)}`;
      const pickUid = state.lastJeopardyWinnerUid;
      const pickAv = pickUid && playersObj[pickUid] ? avatarHtml(playersObj[pickUid], pickUid, meta, "sm") : "👉";
      if (key === lastRenderKey) return;
      lastRenderKey = key;

      const cols = round.columns || [];
      const maxRows = Math.max(...cols.map(c => (c.clues || []).length), 0);
      let cellsHtml = cols.map(c => `<div class="jeopardy-cat">${escapeHtml(c.category)}</div>`).join("");
      const glyphsUsed = new Set();
      for (let r = 0; r < maxRows; r++) {
        for (let c = 0; c < cols.length; c++) {
          const clue = cols[c].clues && cols[c].clues[r];
          const hasClue = !!(clue && !clue.deleted);
          const tid = `${state.currentRoundId}_${c}_${r}`;
          const isUsed = !!usedTiles[tid];
          const glyph = hasClue && !isUsed ? mediaGlyph(clue) : "";
          if (glyph) glyphsUsed.add(glyph);
          cellsHtml += `<div class="jeopardy-tile ${isUsed || !hasClue ? "used" : ""}">${hasClue && !isUsed ? `$${boardVal(round, clue.value)}` : ""}${glyph ? `<span class="tile-media">${glyph}</span>` : ""}</div>`;
        }
      }
      const legendNames = { "📷": "picture", "🎬": "video", "🎵": "music" };

      appEl.innerHTML = `
        <div class="board-screen">
          <div class="board-head">
            <h1 class="display grad-text">${escapeHtml(round.title)}</h1>
            ${state.lastJeopardyWinnerName ? `<span class="picks-next-pill">${pickAv} Next pick: ${escapeHtml(state.lastJeopardyWinnerName)}</span>` : ""}
          </div>
          <div class="jeopardy-board screen-mode" style="grid-template-columns: repeat(${cols.length}, minmax(0, 1fr));">
            ${cellsHtml}
          </div>
          ${glyphsUsed.size ? `<div class="board-legend">${[...glyphsUsed].map(g => `<span>${g} ${legendNames[g]} clue</span>`).join("")}</div>` : ""}
        </div>
      `;
      return;
    }

    // 5. JEOPARDY ACTIVE CLUE (Now supports media on clues!)
    if (state.phase === "jeopardy_clue") {
      const ac = state.activeClue;
      if (!ac) return;
      const key = `jc|${ac.itemId}|${state.buzzersOpen}|${state.buzzWinnerUid}|${state.clueRevealed}|${state.dailyDoublePlayerUid}|${state.dailyDoubleWager}`;
      if (key === lastRenderKey) return;
      lastRenderKey = key;

      if (ac.dailyDouble && !state.clueRevealed) {
        appEl.innerHTML = `
          <div class="round-banner">
            <p style="color: var(--highlight); font-size: 1.6rem; font-weight: 800; letter-spacing: 0.14em;">✨ DAILY DOUBLE ✨</p>
            <h1 style="font-size: 3.4rem; margin: 16px 0;">${escapeHtml(ac.category)}</h1>
            <p class="muted" style="font-size: 1.3rem;">Waiting for wager...</p>
          </div>
        `;
        return;
      }

      const winnerUid = ac.dailyDouble ? state.dailyDoublePlayerUid : state.buzzWinnerUid;
      const winnerName = winnerUid && playersObj[winnerUid] ? playersObj[winnerUid].name : null;
      const pts = ac.dailyDouble ? (Number(state.dailyDoubleWager) || ac.value) : ac.value;

      const media = renderMediaBlock(ac, { clipSlot: true });
      appEl.innerHTML = `
        <div class="clue-layout ${media ? "" : "no-media"}">
          <div>
          <span class="chip gold">${escapeHtml(ac.category)} · $${pts}${ac.dailyDouble ? " · Daily Double" : ""}</span>
          <h1 class="clue-text">${escapeHtml(ac.clue)}</h1>
          ${winnerName ? `
            <div class="buzzer-banner">${avatarHtml(playersObj[winnerUid], winnerUid, meta, "md")} ${escapeHtml(winnerName)} ${ac.dailyDouble ? "has the floor!" : "buzzed in!"}</div>
          ` : state.buzzersOpen ? `
            <div class="buzzer-banner" style="background: var(--success); color: var(--text);">🟢 BUZZERS OPEN!</div>
          ` : `
            <p class="muted" style="font-size: 1.2rem; margin-top: 12px;">🔒 Listen to the host — buzzers locked...</p>
          `}
          </div>
          ${media ? `<div>${media}</div>` : ""}
        </div>
      `;
      return;
    }

    // 6. FINAL JEOPARDY (With Lock-In Pills!)
    if (["jeopardy_final_wager", "jeopardy_final_clue", "jeopardy_final_reveal"].includes(state.phase)) {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      const fin = (round && round.final) || { category: "Final Jeopardy", clue: "", answer: "" };
      const finalEntries = (val.answers && val.answers[state.currentRoundId] && val.answers[state.currentRoundId].final) || {};

      if (state.phase === "jeopardy_final_wager") {
        const wagerMap = {};
        Object.entries(finalEntries).forEach(([u, e]) => { if (e && e.wager !== undefined) wagerMap[u] = true; });
        const pillsHtml = renderLockInPills(playersObj, wagerMap, meta);
        const key = `jfw|${state.currentRoundId}`;
        if (key === lastRenderKey) {
          const el = document.getElementById("fjWagerPills");
          if (el) el.innerHTML = pillsHtml;
          return;
        }
        lastRenderKey = key;
        appEl.innerHTML = `
          <div class="round-banner">
            <p style="color: var(--highlight); font-size: 1.4rem; font-weight: 800; letter-spacing: 0.12em;">🌟 FINAL JEOPARDY CATEGORY</p>
            <h1 style="font-size: 3.6rem; margin: 20px 0;">${escapeHtml(fin.category)}</h1>
            <p class="muted" style="font-size: 1.2rem;">Lock in your wager on your phone:</p>
            <div id="fjWagerPills" class="player-grid">${pillsHtml}</div>
          </div>
        `;
        return;
      }

      if (state.phase === "jeopardy_final_clue") {
        const ansMap = {};
        Object.entries(finalEntries).forEach(([u, e]) => { if (e && e.text) ansMap[u] = true; });
        const pillsHtml = renderLockInPills(playersObj, ansMap, meta);
        const key = `jfc|${state.currentRoundId}`;
        if (key === lastRenderKey) {
          const el = document.getElementById("fjAnsPills");
          if (el) el.innerHTML = pillsHtml;
          return;
        }
        lastRenderKey = key;
        appEl.innerHTML = `
          <div class="round-banner" style="max-width: 960px;">
            <span class="tag" style="font-size: 1.1rem; padding: 6px 14px;">🌟 Final Jeopardy — ${escapeHtml(fin.category)}</span>
            <h1 style="font-size: 2.8rem; margin: 22px 0;">${escapeHtml(fin.clue)}</h1>
            <div id="fjAnsPills" class="player-grid">${pillsHtml}</div>
          </div>
        `;
        return;
      }

      const key = `jfr|${state.currentRoundId}|${JSON.stringify(finalEntries)}`;
      if (key === lastRenderKey) return;
      lastRenderKey = key;

      appEl.innerHTML = `
        <span class="tag" style="font-size: 1rem; padding: 6px 14px;">🌟 Final Jeopardy Answer</span>
        <h1 style="font-size: 3.2rem; color: var(--highlight); margin: 10px 0;">${escapeHtml(fin.answer)}</h1>
        <div class="reveal-grid">
          ${Object.entries(finalEntries).map(([uid, e]) => {
            const name = (playersObj[uid] && playersObj[uid].name) || "Player";
            return `
              <div class="reveal-card ${e.awarded > 0 ? "correct" : ""}">
                <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                  <strong class="who">${avatarHtml(playersObj[uid], uid, meta, "sm")}${escapeHtml(name)}</strong>
                  <span class="tag ${e.awarded > 0 ? "tag-success" : "tag-spicy"}">Wager: $${e.wager || 0}</span>
                </div>
                <div style="font-size: 1.15rem;">"${escapeHtml(e.text || "—")}"</div>
              </div>
            `;
          }).join("")}
        </div>
      `;
      return;
    }

    // 6.5 DRAW & GUESS
    if (["draw_canvas", "draw_guess", "draw_reveal"].includes(state.phase)) {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      if (!round) return;
      const keyBox = { val: lastRenderKey };
      renderDrawScreen(appEl, round, state.currentRoundId, val, keyBox, { escapeHtml });
      lastRenderKey = keyBox.val;
      return;
    }

    // 6.6 SCAVENGER HUNT (SPRINT)
    if (["sprint_timer", "sprint_vote", "sprint_reveal"].includes(state.phase)) {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      if (!round) return;
      const keyBox = { val: lastRenderKey };
      renderSprintScreen(appEl, round, state.currentRoundId, val, keyBox, { escapeHtml });
      lastRenderKey = keyBox.val;
      return;
    }

    // 6.7 CHRISTMAS CONNECTIONS
    if (["connections_play", "connections_reveal"].includes(state.phase)) {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      if (!round) return;
      const keyBox = { val: lastRenderKey };
      renderConnectionsScreen(appEl, round, state.currentRoundId, val, keyBox, { escapeHtml });
      lastRenderKey = keyBox.val;
      return;
    }

    // 7. STANDINGS
    if (state.phase === "standings") {
      const key = `st|${players.map(p => `${p.name}:${p.score}`).join(",")}|${avKey}`;
      if (key === lastRenderKey) return;
      lastRenderKey = key;

      appEl.innerHTML = `
        <div class="kicker">So far</div>
        <h1 class="display grad-text" style="font-size: clamp(2.4rem, 4.6vw, 4.6rem); margin-bottom: 2vh;">Standings</h1>
        <div class="standings-list">
          ${players.length === 0 ? `<p class="muted">No players yet.</p>` : players.map((p, i) => {
            const rk = players.filter(o => (o.score || 0) > (p.score || 0)).length + 1; // ties share a rank
            return `
            <div class="standing-row ${rk <= 3 ? `rank-${rk}` : ""}" style="animation-delay: ${i * 0.08}s;">
              <span class="who"><span class="rank-badge">${rk}</span>${av(p, "md")}${escapeHtml(p.name)}</span>
              <span class="pts">${p.score || 0} pts</span>
            </div>`;
          }).join("")}
        </div>
      `;
      return;
    }

    // 8. FINALE: podium reveal, then awards one at a time, then the awards wall.
    if (state.phase === "podium") {
      const fin = buildFinale(val);
      const { index, step } = stepAt(fin, state);
      const key = `pod|${index}|${step}|${JSON.stringify(fin.podium.map(p => [p.uid, p.name, p.score]))}|${JSON.stringify(fin.awards)}|${avKey}`;
      if (key === lastRenderKey) return;
      const stepChanged = lastPodiumStep !== `${index}|${step}`;
      lastRenderKey = key;
      lastPodiumStep = `${index}|${step}`;
      appEl.innerHTML = finaleScreenHtml(fin, index, meta);
      runCountUps(appEl);
      // Confetti for the winner and the closing wall; awards stay readable.
      if (step === "p1" || step === "wall") startConfetti(); else stopConfetti();
      if (stepChanged && !wasFirstSnap && !preview) playSound(stepSound(step));
      return;
    }
  };

  if (params && params.get("builder") === "1") {
    // Game builder preview: render whatever room snapshot the builder sends.
    const onMsg = (e) => {
      if (e.origin !== location.origin || !e.data || !e.data.pgePreview) return;
      lastRenderKey = "";
      const v = e.data.val;
      handleSnap({ val: () => v, exists: () => true });
    };
    window.addEventListener("message", onMsg);
    activeUnsubscribers.push(() => window.removeEventListener("message", onMsg));
    if (window.parent !== window) window.parent.postMessage({ pgePreviewReady: true }, location.origin);
    return;
  }
  const unsubRoom = onValue(ref(db, `rooms/${roomCode}`), handleSnap);
  activeUnsubscribers.push(unsubRoom);
}

// ---------- PLAYER VIEW ----------
function renderPlay(prefillRoom) {
  const savedRoom = prefillRoom || localStorage.getItem("pge_player_room") || "";
  const savedName = localStorage.getItem("pge_player_name") || "";

  if (prefillRoom && savedName && prefillRoom === localStorage.getItem("pge_player_room")) {
    joinRoom(prefillRoom, savedName);
    return;
  }

  let pickedAvatar = localStorage.getItem("pge_player_avatar") || "";
  let roomMeta = {};
  let metaFor = "";
  const hue = avatarHue(currentUser.uid);

  appEl.className = "container center-stack";
  appEl.innerHTML = `
    <div class="card join-card stack">
      <div>
        <div class="kicker">Join the party</div>
        <h1 class="display grad-text" id="joinTitle">Join game</h1>
      </div>
      <div id="joinError" class="error-msg" style="display: none;"></div>
      <div class="field"><label>Room code</label>
        <input type="text" id="roomInput" class="code-input" value="${escapeHtml(savedRoom)}" placeholder="ABCD" maxlength="4" autocomplete="off" autocapitalize="characters" /></div>
      <div class="field"><label>Your name</label>
        <input type="text" id="nameInput" value="${escapeHtml(savedName)}" placeholder="Enter your name" maxlength="20" autocomplete="nickname" /></div>
      <div class="field"><label>Pick your avatar</label><div id="avatarPicker"></div></div>
      <button id="joinBtn" class="btn btn-gold btn-lg" style="width: 100%;">Join game →</button>
    </div>
  `;

  const roomInput = document.getElementById("roomInput");
  const drawPicker = () => {
    const picker = document.getElementById("avatarPicker");
    if (!picker) return;
    // A remembered friends-only pick isn't offered in a Family room.
    if (!pickerOptionIds(roomMeta).includes(pickedAvatar)) pickedAvatar = resolveAvatar({}, currentUser.uid, roomMeta);
    picker.innerHTML = avatarPickerHtml(roomMeta, pickedAvatar, hue);
    picker.querySelectorAll("[data-av]").forEach(b => b.onclick = () => { pickedAvatar = b.dataset.av; drawPicker(); });
  };
  // Once a full code is typed, show that room's theme avatars and title.
  const loadRoomMeta = async () => {
    const code = roomInput.value.trim().toUpperCase();
    if (code.length !== 4 || code === metaFor) return;
    metaFor = code;
    try {
      const snap = await get(ref(db, `rooms/${code}/meta`));
      if (metaFor !== code) return;
      roomMeta = snap.exists() ? snap.val() : {};
      if (snap.exists()) {
        applyThemeCss(roomMeta.themeCss || "");
        document.getElementById("joinTitle").textContent = roomMeta.cartridgeTitle || "Join game";
      }
    } catch (e) { roomMeta = {}; }
    drawPicker();
  };
  roomInput.oninput = loadRoomMeta;
  drawPicker();
  loadRoomMeta();

  const submit = async () => {
    const code = roomInput.value.trim().toUpperCase();
    const name = document.getElementById("nameInput").value.trim();
    const errEl = document.getElementById("joinError");

    if (code.length !== 4 || !name) {
      errEl.textContent = "Please enter the 4-letter room code and your name.";
      errEl.style.display = "block";
      return;
    }

    const metaSnap = await get(ref(db, `rooms/${code}/meta`));
    if (!metaSnap.exists()) {
      errEl.textContent = `Room "${code}" was not found. Check the code on the big screen.`;
      errEl.style.display = "block";
      return;
    }
    localStorage.setItem("pge_player_avatar", pickedAvatar);
    joinRoom(code, name, pickedAvatar);
  };
  document.getElementById("joinBtn").onclick = submit;
  document.getElementById("nameInput").onkeydown = (e) => { if (e.key === "Enter") submit(); };
}

// Rank, the player just above, and how far behind them (ties share a rank).
function rankInfo(playersObj, uid) {
  const ranked = Object.entries(playersObj || {}).map(([u, p]) => ({ u, p, s: Number(p.score) || 0 })).sort((a, b) => b.s - a.s);
  const mine = Number((playersObj && playersObj[uid] && playersObj[uid].score) || 0);
  const ahead = ranked.filter(r => r.s > mine);
  const rank = ahead.length + 1;
  const above = ahead[ahead.length - 1] || null;
  const tied = ranked.filter(r => r.s === mine).length > 1;
  return { ranked, rank, above, tied, score: mine, total: ranked.length };
}

function rankCardHtml(info, meta) {
  if (info.total < 2) return "";
  const line = info.rank === 1
    ? (info.tied ? "Tied for the lead!" : "You're in the lead 🎉")
    : `${info.above.s - info.score} behind ${escapeHtml(info.above.p.name || "#" + (info.rank - 1))}`;
  const pct = info.rank === 1 ? 100 : Math.max(4, Math.min(100, Math.round((Math.max(info.score, 0) / Math.max(info.above.s, 1)) * 100)));
  return `
    <div class="ph-card">
      <div class="rank-card">
        <div class="rank-big">#${info.rank}</div>
        <div><b>${info.score} pts</b><div class="muted small">${line}${info.rank > 1 ? ` ${avatarHtml(info.above.p, info.above.u, meta, "xs")}` : ""} · ${info.total} players</div></div>
      </div>
      <div class="gap-bar"><i style="width: ${pct}%;"></i></div>
    </div>`;
}

async function joinRoom(code, name, avatar) {
  localStorage.setItem("pge_player_room", code);
  localStorage.setItem("pge_player_name", name);

  const view = diffView(appEl);
  const playerRef = ref(db, `rooms/${code}/players/${currentUser.uid}`);
  const existing = await get(playerRef);
  const currentScore = existing.exists() ? (existing.val().score || 0) : 0;

  // Rejoining only refreshes name, presence and (if a new one was picked) avatar.
  // The score is never overwritten.
  const pick = avatar ? { avatar } : {};
  if (existing.exists()) {
    await update(playerRef, { name, connected: true, lastSeenAt: serverTimestamp(), ...pick });
  } else {
    await set(playerRef, { name, score: 0, joinedAt: serverTimestamp(), connected: true, ...pick });
  }
  onDisconnect(ref(db, `rooms/${code}/players/${currentUser.uid}/connected`)).set(false);

  let earlyLockoutUntil = 0;
  let pickerOpen = false;
  let lastSnap = null;
  let liveZoomIdx = 0;
  const renderAgain = () => { if (lastSnap) handle(lastSnap); };

  // Fixed bar at the top of every phone screen: avatar, name, score.
  const bar = document.createElement("div");
  bar.id = "phoneBar";
  bar.className = "phone-bar";
  document.body.appendChild(bar);
  const barView = diffView(bar);

  // Phone timer bar: drains toward state.clockEndsAt.
  let clockEnd = 0, clockTotal = 0;
  const clockTimer = setInterval(() => {
    const fill = document.getElementById("phTimerFill");
    if (!fill) return;
    if (!clockEnd) { fill.parentNode.style.display = "none"; return; }
    fill.parentNode.style.display = "";
    const rem = Math.max(0, clockEnd - Date.now());
    fill.style.width = `${clockTotal ? Math.min(100, (rem / clockTotal) * 100) : 0}%`;
    fill.classList.toggle("low", rem < 5000);
  }, 200);
  activeUnsubscribers.push(() => clearInterval(clockTimer));

  const handle = (snap) => {
    lastSnap = snap;
    const val = snap.val() || {};
    const meta = val.meta || {};
    const state = val.state || { phase: "lobby" };
    const me = (val.players && val.players[currentUser.uid]) || { name, score: currentScore };
    const myAv = (size, cls) => avatarHtml(me, currentUser.uid, meta, size, cls);

    applyThemeCss(meta.themeCss || "");
    syncPauseOverlay(!!state.paused);
    if (state.clockEndsAt !== clockEnd) {
      clockEnd = state.clockEndsAt || 0;
      clockTotal = clockEnd ? Math.max(1000, clockEnd - Date.now()) : 0;
    }

    barView.innerHTML = `<span class="ph-me">${myAv("xs")}<b>${escapeHtml(me.name || name)}</b></span><span>${state.phase === "lobby" ? `Room ${escapeHtml(code)}` : `Score <b>${me.score || 0}</b>`}</span>`;

    appEl.className = "container center-stack";

    if (!snap.exists()) {
      view.innerHTML = `<div class="card stack" style="text-align: center;"><h2>This game has ended</h2><p class="muted">The room was closed by the host.</p><a class="btn btn-gold" href="#/play" id="leaveEnded">Join another game</a></div>`;
      document.getElementById("leaveEnded").onclick = () => localStorage.removeItem("pge_player_room");
      return;
    }

    // 0. LOBBY: you're in, pick or change your avatar, see who else is here.
    if (state.phase === "lobby") {
      const others = Object.entries(val.players || {}).filter(([u]) => u !== currentUser.uid);
      const cart = val.cartridge || {};
      const playlist = (val.playlist || []).filter(id => cart.rounds && cart.rounds[id] && !(meta.mode === "family" && cart.rounds[id].familySafe === false));
      const types = [...new Set(playlist.map(id => (ROUND_TYPES[cart.rounds[id].type] || {}).label).filter(Boolean))];
      view.innerHTML = `
        <div class="stack phone-stack">
          <div class="lobby-me">
            ${myAv("xl", "bob ring-gold")}
            <h1 class="display grad-text">You're in, ${escapeHtml(me.name || name)}!</h1>
            <p class="muted">Waiting for the host to start<span class="dots-anim"><span>.</span><span>.</span><span>.</span></span></p>
            <button id="changeAvBtn" class="btn btn-ghost btn-sm">${pickerOpen ? "Done" : "Change avatar"}</button>
          </div>
          ${pickerOpen ? `<div class="ph-card" id="lobbyPicker">${avatarPickerHtml(meta, resolveAvatar(me, currentUser.uid, meta), avatarHue(currentUser.uid))}</div>` : ""}
          <div class="ph-card">
            <p class="muted small" style="margin-bottom: 10px;"><b style="color: var(--text);">${plural(others.length + 1, "player")}</b> in the room</p>
            ${others.length ? `<div class="others">${others.map(([u, p]) => `<div>${avatarHtml(p, u, meta, "md", p.connected === false ? "is-away" : "")}<span>${escapeHtml(p.name || "Player")}</span></div>`).join("")}</div>` : `<p class="muted small">You're the first one here.</p>`}
          </div>
          ${playlist.length ? `<div class="ph-card small"><b>Tonight:</b> ${plural(playlist.length, "round")}${types.length ? ` · ${escapeHtml(types.join(", "))}` : ""}. Keep this screen open; it changes on its own.</div>` : ""}
          <button id="leaveBtn" class="btn btn-ghost btn-sm" style="align-self: center;">Switch name / room</button>
        </div>`;
      document.getElementById("changeAvBtn").onclick = () => { pickerOpen = !pickerOpen; renderAgain(); };
      const lp = document.getElementById("lobbyPicker");
      if (lp) lp.querySelectorAll("[data-av]").forEach(b => b.onclick = async () => {
        localStorage.setItem("pge_player_avatar", b.dataset.av);
        pickerOpen = false;
        await update(playerRef, { avatar: b.dataset.av });
      });
      document.getElementById("leaveBtn").onclick = () => { localStorage.removeItem("pge_player_room"); window.location.hash = "#/play"; };
      return;
    }

    // 1. JEOPARDY BUZZER (Now shows the clue & image right on the player's phone!)
    if (state.phase === "jeopardy_clue") {
      const ac = state.activeClue || {};
      const lockedOut = (state.lockedOutUids && state.lockedOutUids[currentUser.uid]) || false;
      const iWonBuzz = state.buzzWinnerUid === currentUser.uid;
      const someoneElseWon = state.buzzWinnerUid && !iWonBuzz;
      const isDD = !!ac.dailyDouble;
      const isMyDD = isDD && state.dailyDoublePlayerUid === currentUser.uid;
      const showClueOnPhone = !isDD || state.clueRevealed;

      view.innerHTML = `
        <div style="max-width: 440px; width: 100%;" class="card center-stack">
          <span class="tag">${escapeHtml(ac.category || "Jeopardy")} • $${ac.value || ""}</span>
          ${showClueOnPhone ? `<p style="font-size: 1.05rem; font-weight: 700; line-height: 1.35; margin: 4px 0;">${escapeHtml(ac.clue || "")}</p>` : ""}
          ${showClueOnPhone && (ac.image || ac.gif) ? renderMediaBlock(ac, { phone: true }) : ""}
          ${isDD ? `
            <h2 style="color: var(--highlight); margin: 10px 0;">✨ Daily Double ✨</h2>
            <p class="muted">${isMyDD ? "It's your turn! Give your answer aloud!" : "Sit tight — another player has the Daily Double."}</p>
          ` : iWonBuzz ? `
            <div class="buzzer-banner" style="width: 100%; font-size: 1.4rem;">🔔 YOU BUZZED IN!</div>
            <p class="muted">Give your answer aloud now!</p>
          ` : lockedOut ? `
            <button class="buzzer-btn locked" disabled>LOCKED</button>
            <p class="muted">You already tried this clue.</p>
          ` : someoneElseWon ? `
            <button class="buzzer-btn locked" disabled>WAIT</button>
            <p class="muted">Another player buzzed in...</p>
          ` : `
            <button id="giantBuzzerBtn" class="buzzer-btn ${state.buzzersOpen ? "" : "locked"}">
              ${state.buzzersOpen ? "BUZZ!" : "WAIT..."}
            </button>
            <p id="buzzFeedback" class="muted">${state.buzzersOpen ? "TAP NOW!" : "Wait for host to unlock buzzers"}</p>
          `}
          <p class="muted">Score: <strong style="color: var(--highlight);">${me.score || 0}</strong></p>
        </div>
      `;

      const buzzBtn = document.getElementById("giantBuzzerBtn");
      if (buzzBtn) {
        buzzBtn.onclick = async () => {
          const now = Date.now();
          const fb = document.getElementById("buzzFeedback");
          if (now < earlyLockoutUntil) return;

          if (!state.buzzersOpen) {
            earlyLockoutUntil = now + 500;
            fb.textContent = "⛔ Too early! 0.5s penalty...";
            return;
          }

          buzzBtn.disabled = true;
          buzzBtn.textContent = "BUZZED!";
          await set(ref(db, `rooms/${code}/buzzes/${ac.itemId}/${currentUser.uid}`), {
            serverTime: serverTimestamp(),
            name: me.name
          });
        };
      }
      return;
    }

    // 2. FINAL JEOPARDY WAGER
    if (state.phase === "jeopardy_final_wager") {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      const fin = (round && round.final) || { category: "Final Jeopardy" };
      const existingFinal = val.answers && val.answers[state.currentRoundId] && val.answers[state.currentRoundId].final && val.answers[state.currentRoundId].final[currentUser.uid];
      const maxWager = Math.max(boardTop(round) || 100, me.score || 0);
      if (document.getElementById("fjWagerInput") && (!existingFinal || existingFinal.wager === undefined)) return;

      view.innerHTML = `
        <div style="max-width: 420px; width: 100%;" class="card">
          <span class="tag">🌟 Final Jeopardy — ${escapeHtml(fin.category)}</span>
          <h2 style="color: var(--highlight); margin: 10px 0;">Place Your Wager</h2>
          <p class="muted" style="margin-bottom: 14px;">Your Score: <strong>${me.score || 0}</strong> (Max wager: $${maxWager})</p>
          ${existingFinal && existingFinal.wager !== undefined ? `
            <div style="background: var(--bg); padding: 16px; border-radius: var(--radius); border: 2px solid var(--success);">
              <p class="muted">Wager locked in:</p>
              <h2 style="color: var(--highlight); margin-top: 4px;">$${existingFinal.wager}</h2>
            </div>
          ` : `
            <input type="number" id="fjWagerInput" min="0" max="${maxWager}" value="${Math.min(100, maxWager)}" style="margin-bottom: 14px;" />
            <button id="lockWagerBtn" class="btn btn-gold" style="width: 100%;">Lock In Wager</button>
          `}
        </div>
      `;

      const lockBtn = document.getElementById("lockWagerBtn");
      if (lockBtn) lockBtn.onclick = async () => {
        const w = Math.max(0, Math.min(maxWager, Number(document.getElementById("fjWagerInput").value) || 0));
        lockBtn.disabled = true;
        await set(ref(db, `rooms/${code}/answers/${state.currentRoundId}/final/${currentUser.uid}`), {
          wager: w,
          graded: false,
          awarded: 0
        });
      };
      return;
    }

    // 3. FINAL JEOPARDY ANSWER (Now shows the Final Jeopardy clue right on the phone!)
    if (state.phase === "jeopardy_final_clue") {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      const fin = (round && round.final) || { category: "Final Jeopardy", clue: "" };
      const existingFinal = val.answers && val.answers[state.currentRoundId] && val.answers[state.currentRoundId].final && val.answers[state.currentRoundId].final[currentUser.uid];
      if (document.getElementById("fjAnswerInput") && (!existingFinal || !existingFinal.text)) return;

      view.innerHTML = `
        <div style="max-width: 420px; width: 100%;" class="card">
          <span class="tag">🌟 Final Jeopardy • Wager $${existingFinal ? existingFinal.wager : 0}</span>
          <p style="font-size: 1.05rem; font-weight: 700; margin: 12px 0;">${escapeHtml(fin.clue)}</p>
          ${existingFinal && existingFinal.text ? `
            <div style="background: var(--bg); padding: 16px; border-radius: var(--radius); border: 2px solid var(--success);">
              <p class="muted">Final answer locked in:</p>
              <h3 style="color: var(--highlight); margin-top: 6px;">"${escapeHtml(existingFinal.text)}"</h3>
            </div>
          ` : `
            <input type="text" id="fjAnswerInput" placeholder="Type your final answer..." autocomplete="off" style="margin-bottom: 14px;" />
            <button id="submitFjBtn" class="btn btn-gold" style="width: 100%;">Submit Final Answer</button>
          `}
        </div>
      `;

      const submitBtn = document.getElementById("submitFjBtn");
      if (submitBtn) submitBtn.onclick = async () => {
        const text = document.getElementById("fjAnswerInput").value.trim();
        if (!text) return;
        submitBtn.disabled = true;
        await update(ref(db, `rooms/${code}/answers/${state.currentRoundId}/final/${currentUser.uid}`), { text });
      };
      return;
    }

    // 3.5 DRAW & GUESS
    if (["draw_canvas", "draw_guess"].includes(state.phase)) {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      if (!round) return;
      renderDrawPlayer(view, code, round, state.currentRoundId, val, currentUser, me, { db, ref, set, serverTimestamp, escapeHtml });
      return;
    }

    // 3.6 SCAVENGER HUNT (SPRINT)
    if (["sprint_timer", "sprint_vote"].includes(state.phase)) {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      if (!round) return;
      renderSprintPlayer(view, code, round, state.currentRoundId, val, currentUser, me, { db, ref, set, serverTimestamp, escapeHtml });
      return;
    }

    // 3.7 CHRISTMAS CONNECTIONS
    if (state.phase === "connections_play") {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      if (!round) return;
      renderConnectionsPlayer(view, code, round, state.currentRoundId, val, currentUser, me, { db, ref, set, serverTimestamp, escapeHtml });
      return;
    }

    // 4. TRIVIA QUESTION: answer, then "locked & waiting" with your rank.
    if (state.phase === "trivia_question") {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      const items = getVisibleItems(round, meta.mode || "friends");
      const idx = state.currentItemIndex || 0;
      const item = items[idx];
      if (!item) return;

      const itemAnswers = (val.answers && val.answers[state.currentRoundId] && val.answers[state.currentRoundId][item.id]) || {};
      const myAns = itemAnswers[currentUser.uid];
      const zoomIdx = Number(state.zoomIndex) || 0;
      const pts = getItemPoints(item, zoomIdx);
      const nPlayers = Object.keys(val.players || {}).length;
      const nLocked = Object.keys(itemAnswers).length;
      const lockLine = `${nLocked} of ${plural(nPlayers, "player")} locked in`;

      liveZoomIdx = zoomIdx;

      // While typing, only patch the changing bits so the keyboard stays up.
      const existingInput = document.getElementById("triviaAnswerInput");
      if (existingInput && !myAns && state.acceptingAnswers && existingInput.dataset.itemId === String(item.id)) {
        const badge = document.getElementById("playerPtsBadge");
        if (badge) badge.textContent = `Worth ${pts}`;
        existingInput.dataset.zoom = String(zoomIdx); // the answer is worth what's showing now
        const pImg = document.getElementById("phoneZoomImg");
        if (pImg) pImg.setAttribute("style", picStyle(item, zoomIdx, true));
        const lc = document.getElementById("phLockCount");
        if (lc) lc.textContent = lockLine;
        return;
      }

      const head = `
        <div class="q-chips"><span class="chip">${escapeHtml(round.title)} · Q${idx + 1} of ${items.length}</span><span id="playerPtsBadge" class="chip gold">Worth ${pts}</span></div>
        <div class="timer-bar"><i id="phTimerFill"></i></div>`;

      if (myAns || !state.acceptingAnswers) {
        view.innerHTML = `
          <div class="stack phone-stack">
            ${head}
            ${myAns ? `
              <div class="ph-card locked-card">
                <div class="check">✓</div>
                <b>Answer locked in</b>
                <div class="ph-h">"${escapeHtml(myAns.text)}"</div>
                ${picSteps(item) > 1 ? `<p class="muted small">Locked at step ${(myAns.zoomLevel || 0) + 1}: worth up to ${getItemPoints(item, myAns.zoomLevel || 0)}</p>` : ""}
              </div>` : `
              <div class="ph-card locked-card">
                <div class="check off">🔒</div>
                <b>Time's up!</b>
                <p class="muted small">Answers are locked for this question.</p>
              </div>`}
            ${rankCardHtml(rankInfo(val.players, currentUser.uid), meta)}
            <p class="muted small" style="text-align: center;">${myAns ? `${lockLine} · ` : ""}Eyes on the big screen for the reveal 👀</p>
          </div>`;
        return;
      }

      view.innerHTML = `
        <div class="stack phone-stack">
          ${head}
          <h2 class="ph-q">${escapeHtml(item.prompt || "Look at the big screen!")}</h2>
          ${renderMediaBlock(item, { picIdx: zoomIdx, imgId: "phoneZoomImg", phone: true })}
          <input type="text" id="triviaAnswerInput" data-item-id="${item.id}" data-zoom="${zoomIdx}" placeholder="Type your answer…" autocomplete="off" enterkeyhint="send" />
          <button id="submitTriviaBtn" class="btn btn-gold btn-lg" style="width: 100%;">Lock it in 🔒</button>
          <p id="phLockCount" class="muted small" style="text-align: center;">${lockLine}</p>
        </div>
      `;

      const submitBtn = document.getElementById("submitTriviaBtn");
      const input = document.getElementById("triviaAnswerInput");
      const send = async () => {
        const text = input.value.trim();
        if (!text || submitBtn.disabled) return;
        submitBtn.disabled = true;
        submitBtn.textContent = "Locking in…";
        try {
          await set(ref(db, `rooms/${code}/answers/${state.currentRoundId}/${item.id}/${currentUser.uid}`), {
            text,
            submittedAt: serverTimestamp(),
            zoomLevel: liveZoomIdx,
            graded: false,
            awarded: 0
          });
        } catch (e) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Lock it in 🔒";
          toast("Couldn't send your answer. Check your connection and try again.");
        }
      };
      submitBtn.onclick = send;
      input.onkeydown = (e) => { if (e.key === "Enter") send(); };
      return;
    }

    // 4.5 TRIVIA RESULT: how you did on this question + mini leaderboard.
    if (state.phase === "trivia_reveal") {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      const items = getVisibleItems(round, meta.mode || "friends");
      const item = items[state.currentItemIndex || 0];
      if (item) {
        const itemAnswers = (val.answers && val.answers[state.currentRoundId] && val.answers[state.currentRoundId][item.id]) || {};
        const mine = itemAnswers[currentUser.uid];
        const max = mine ? getItemPoints(item, mine.zoomLevel || 0) : 0;
        const answerText = (item.answers || [])[0] || "";
        let burst;
        if (!mine) burst = `<div class="result-burst none"><div class="pts">—</div><b>No answer this time</b></div>`;
        else if (!mine.graded) burst = `<div class="result-burst wait"><div class="pts">…</div><b>The host is deciding</b><p class="muted small">You said "${escapeHtml(mine.text)}"</p></div>`;
        else if (mine.awarded > 0) burst = `<div class="result-burst"><div class="pts">+${mine.awarded}</div><b>${mine.awarded >= max ? "Nailed it!" : "Partial credit!"}</b></div>`;
        else burst = `<div class="result-burst miss"><div class="pts">0</div><b>Not this time</b><p class="muted small">You said "${escapeHtml(mine.text)}"</p></div>`;

        // Movement: compare ranks before and after this question's points.
        const playersObj = val.players || {};
        const before = Object.entries(playersObj).map(([u, p]) => ({ u, s: (Number(p.score) || 0) - Number((itemAnswers[u] && itemAnswers[u].awarded) || 0) }));
        const rankOf = (list, u) => { const me2 = list.find(r => r.u === u); return list.filter(r => r.s > (me2 ? me2.s : 0)).length + 1; };
        const after = Object.entries(playersObj).map(([u, p]) => ({ u, p, s: Number(p.score) || 0 })).sort((a, b) => b.s - a.s);
        const rows = after.slice(0, 3);
        if (!rows.some(r => r.u === currentUser.uid)) { const meRow = after.find(r => r.u === currentUser.uid); if (meRow) rows.push(meRow); }
        const lb = rows.map(r => {
          const now = rankOf(after, r.u), was = rankOf(before, r.u);
          const move = was > now ? `<span class="up">▲${was - now}</span>` : "";
          return `<div class="${r.u === currentUser.uid ? "me" : ""}">${now} ${avatarHtml(r.p, r.u, meta, "xs")} ${escapeHtml(r.p.name || "Player")} ${move}<span class="s">${r.s}</span></div>`;
        }).join("");

        view.innerHTML = `
          <div class="stack phone-stack">
            ${burst}
            <p class="muted" style="text-align: center;">Answer: <b style="color: var(--text);">${escapeHtml(answerText)}</b></p>
            ${after.length > 1 ? `<div class="ph-card"><p class="muted small" style="margin-bottom: 6px;">Leaderboard</p><div class="mini-lb">${lb}</div></div>` : ""}
            <p class="muted small" style="text-align: center;">Next question coming up…</p>
          </div>`;
        return;
      }
    }

    // 4.9 FINALE: no spoilers during the reveal, then your own end card.
    if (state.phase === "podium") {
      const fin = buildFinale(val);
      const { index } = stepAt(fin, state);
      const atWall = index >= fin.steps.length - 1;
      view.innerHTML = atWall ? `
        <div class="stack phone-stack">
          ${finalePhoneHtml(val, fin, currentUser.uid, meta)}
          <p class="muted small" style="text-align: center;">Thanks for playing! 🎉</p>
        </div>` : `
        <div class="stack phone-stack">
          <div class="ph-card" style="text-align: center;">
            ${myAv("lg", "bob")}
            <h2 class="display" style="margin-top: 10px;">🏆 It's the finale!</h2>
            <p>Eyes on the big screen. Your results will appear here when the show's over.</p>
          </div>
        </div>`;
      return;
    }

    // 5. DEFAULT / WAITING VIEW
    let statusMsg = "Watch the big screen. The host will start the next part soon.";
    if (state.phase === "standings") statusMsg = "📊 Standings are on the big screen!";
    else if (state.phase === "podium") statusMsg = "🏆 Game over! Look at the big screen for the winners.";
    else if (["trivia_reveal", "jeopardy_final_reveal", "draw_reveal", "sprint_reveal", "connections_reveal"].includes(state.phase)) {
      statusMsg = "📣 The answers are on the big screen!";
    } else if (state.phase === "jeopardy_board") {
      statusMsg = state.lastJeopardyWinnerUid === currentUser.uid ? "👉 You pick the next square! Tell the host." : "🎯 Watch the board on the big screen.";
    }

    // Round intro: the phone gets its own "up next" card with the round's rules.
    const introCard = state.phase === "round_intro" ? getRoundCard(val, state.currentRoundId) : null;
    const info = rankInfo(val.players, currentUser.uid);

    view.innerHTML = `
      <div class="stack phone-stack">
        ${introCard ? renderUpNextHtml(introCard) : `
          <div class="ph-card" style="text-align: center;">
            ${myAv("lg")}
            <p style="margin-top: 10px;">${statusMsg}</p>
          </div>`}
        ${rankCardHtml(info, meta) || `<div class="ph-card" style="text-align: center;"><b>${info.score} pts</b></div>`}
        <button id="leaveBtn" class="btn btn-ghost btn-sm" style="align-self: center;">Switch name / room</button>
      </div>
    `;

    document.getElementById("leaveBtn").onclick = () => {
      localStorage.removeItem("pge_player_room");
      window.location.hash = "#/play";
    };
  };

  const unsubRoom = onValue(ref(db, `rooms/${code}`), handle);
  activeUnsubscribers.push(unsubRoom);
}

// ---------- Router & Auth Boot ----------
function router() {
  if (!currentUser) return;
  clearListeners();
  routeSeq++;
  const { path, params } = getRoute();
  const room = (params.get("room") || "").toUpperCase();
  const routeName = { "#/host": "host", "#/screen": "screen", "#/play": "play", "#/build": "build" }[path] || "home";
  document.body.className = `route-${routeName}`;
  document.title = "Party Game Engine";

  if (path === "#/host") renderHost(room, params);
  else if (path === "#/screen") renderScreen(room, params);
  else if (path === "#/play") renderPlay(room);
  else if (path === "#/build") renderBuilder(builderCtx(), params);
  else renderHome();
}

window.addEventListener("hashchange", router);

onAuthStateChanged(auth, (user) => {
  if (user) {
    currentUser = user;
    if (reclaimAfterSignOut && user.isAnonymous) { reclaimAfterSignOut = false; reclaimSavedRooms().finally(router); return; }
    Promise.all([loadCustomAvatars(), fillProfileFromGoogle(user)]).finally(router); // custom avatar list is cached after the first load
  } else {
    signInAnonymously(auth).catch((err) => {
      appEl.innerHTML = `<div class="card error-msg">Firebase Auth Error: ${err.message}</div>`;
    });
  }
});
