import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, get, update, remove, onValue, onDisconnect, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { renderDrawHost, renderDrawScreen, renderDrawPlayer } from "./draw.js";
import {
  renderSprintHost, renderSprintScreen, renderSprintPlayer,
  renderConnectionsHost, renderConnectionsScreen, renderConnectionsPlayer
} from "./rounds_extra.js";
import {
  playSound, setMuted, isMuted, setMusicMuted, isMusicMuted,
  startMusic, stopMusic, setCustomHoldMusic, initAudio
} from "./sound.js";
import { THEME_PRESETS } from "./themes.js";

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

function getItemPoints(item, zoomIndex = 0) {
  if (Array.isArray(item.pointsByLevel) && item.pointsByLevel.length > 0) {
    return item.pointsByLevel[Math.min(zoomIndex, item.pointsByLevel.length - 1)];
  }
  return item.points || 10;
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

function renderMediaBlock(obj, opts = {}) {
  if (!obj) return "";
  let html = "";
  const imgUrl = obj.image || obj.introImage || obj.gif;
  const videoUrl = obj.video || obj.introVideo;
  const audioUrl = obj.audio || obj.introAudio;

  if (imgUrl) {
    if (opts.zoomScale !== undefined && Array.isArray(obj.zoomLevels)) {
      html += `<div class="zoom-frame ${opts.phone ? "phone-zoom" : ""}"><img ${opts.imgId ? `id="${opts.imgId}"` : ""} class="zoom-img" src="${escapeHtml(imgUrl)}" style="transform: scale(${opts.zoomScale});" /></div>`;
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

function renderLockInPills(playersObj, submittedMap) {
  const entries = Object.entries(playersObj || {});
  if (entries.length === 0) return "";
  return entries.map(([uid, p]) => {
    const done = !!(submittedMap && submittedMap[uid]);
    return `<div class="player-chip ${done ? "locked-in" : ""}">${done ? "✓" : "⏳"} ${escapeHtml(p.name)}</div>`;
  }).join("");
}

function applyThemeCss(cssText) {
  const styleTag = document.getElementById("dynamic-theme");
  if (styleTag.textContent === (cssText || "")) return;
  styleTag.textContent = cssText || "";
  if (cssText) {
    const match = cssText.match(/--font-url:\s*["']([^"']+)["']/);
    if (match && match[1]) document.getElementById("theme-font").href = match[1];
  }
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

async function adjustPlayerScore(roomCode, uid, delta) {
  if (!delta) return;
  const scoreRef = ref(db, `rooms/${roomCode}/players/${uid}/score`);
  const snap = await get(scoreRef);
  const current = snap.exists() ? Number(snap.val()) : 0;
  await set(scoreRef, current + delta);
}

async function gradeAnswer(roomCode, roundId, itemId, uid, newPoints, statusLabel) {
  const ansRef = ref(db, `rooms/${roomCode}/answers/${roundId}/${itemId}/${uid}`);
  const snap = await get(ansRef);
  if (!snap.exists()) return;
  const prevAwarded = Number(snap.val().awarded || 0);
  const diff = newPoints - prevAwarded;
  await update(ansRef, { graded: true, awarded: newPoints, gradeStatus: statusLabel });
  if (diff !== 0) await adjustPlayerScore(roomCode, uid, diff);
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

// ---------- Superlatives Calculator ----------
function computeSuperlatives(val) {
  const playersObj = val.players || {};
  const awards = [];

  const artistScore = {};
  Object.values(val.drawings || {}).forEach(d => {
    if (!d || !d.artistUid) return;
    const right = Object.values(d.guesses || {}).filter(g => g.correct).length;
    if (right > 0) artistScore[d.artistUid] = (artistScore[d.artistUid] || 0) + right;
  });
  const topArtist = Object.entries(artistScore).sort((a, b) => b[1] - a[1])[0];
  if (topArtist && playersObj[topArtist[0]]) {
    awards.push({ icon: "🎨", title: "Best Artist", winner: playersObj[topArtist[0]].name, detail: `${topArtist[1]} correct guess${topArtist[1] === 1 ? "" : "es"}` });
  }

  const triviaWins = {};
  Object.entries(val.answers || {}).forEach(([rid, items]) => {
    Object.entries(items || {}).forEach(([iid, userMap]) => {
      if (iid === "final") return;
      Object.entries(userMap || {}).forEach(([uid, ans]) => {
        if (ans && (ans.gradeStatus === "auto" || ans.gradeStatus === "full")) {
          triviaWins[uid] = (triviaWins[uid] || 0) + 1;
        }
      });
    });
  });
  const topTrivia = Object.entries(triviaWins).sort((a, b) => b[1] - a[1])[0];
  if (topTrivia && playersObj[topTrivia[0]]) {
    awards.push({ icon: "🧠", title: "Trivia Sharpshooter", winner: playersObj[topTrivia[0]].name, detail: `${topTrivia[1]} nailed answer${topTrivia[1] === 1 ? "" : "s"}` });
  }

  const buzzWins = {};
  Object.values(val.buzzes || {}).forEach(clueBuzzes => {
    const earliest = Object.entries(clueBuzzes || {})
      .filter(([, b]) => b && b.serverTime)
      .sort((a, b) => a[1].serverTime - b[1].serverTime)[0];
    if (earliest) buzzWins[earliest[0]] = (buzzWins[earliest[0]] || 0) + 1;
  });
  const topBuzzer = Object.entries(buzzWins).sort((a, b) => b[1] - a[1])[0];
  if (topBuzzer && playersObj[topBuzzer[0]]) {
    awards.push({ icon: "⚡", title: "Fastest Trigger Finger", winner: playersObj[topBuzzer[0]].name, detail: `${topBuzzer[1]} first buzz${topBuzzer[1] === 1 ? "" : "es"}` });
  }

  const connBest = Object.entries(val.connections || {})
    .filter(([uid, c]) => playersObj[uid] && c && Array.isArray(c.foundGroups) && c.foundGroups.length > 0)
    .sort((a, b) => (b[1].foundGroups.length - a[1].foundGroups.length) || ((a[1].mistakes || 0) - (b[1].mistakes || 0)))[0];
  if (connBest) {
    awards.push({ icon: "🧩", title: "Puzzle Master", winner: playersObj[connBest[0]].name, detail: `${connBest[1].foundGroups.length} categories (${connBest[1].mistakes || 0} mistakes)` });
  }

  return awards;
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

// ---------- HOME VIEW ----------
function renderHome() {
  appEl.className = "container center-stack";
  appEl.innerHTML = `
    <div style="max-width: 480px; width: 100%;" class="card">
      <h1 style="font-size: 2.2rem; color: var(--highlight); margin-bottom: 8px;">Party Game Engine</h1>
      <p class="muted" style="margin-bottom: 24px;">Choose your view to get started</p>
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <a href="#/play" class="btn btn-gold">📱 Join as Player</a>
        <a href="#/host" class="btn">🎛️ Host Command Center</a>
        <a href="#/screen" class="btn btn-ghost">📺 Big Screen Display</a>
      </div>
    </div>
  `;
}

// ---------- HOST VIEW ----------
function renderHost(roomCode) {
  if (!roomCode) {
    const savedRoom = localStorage.getItem("pge_host_room");
    appEl.className = "container center-stack";
    appEl.innerHTML = `
      <div style="max-width: 520px; width: 100%;" class="card">
        <h1 style="color: var(--highlight); margin-bottom: 8px;">Host Command Center</h1>
        <p class="muted" style="margin-bottom: 24px;">Start a fresh room or resume your last one.</p>
        <div style="display: flex; flex-direction: column; gap: 14px;">
          <button id="createRoomBtn" class="btn btn-success">✨ Create New Room</button>
          ${savedRoom ? `<a href="#/host?room=${savedRoom}" class="btn btn-ghost">Resume Room ${savedRoom}</a>` : ""}
          <a href="#/" class="muted" style="margin-top: 8px;">← Back</a>
        </div>
      </div>
    `;

    document.getElementById("createRoomBtn").onclick = async () => {
      const btn = document.getElementById("createRoomBtn");
      btn.disabled = true;
      btn.textContent = "Creating room...";
      const code = generateRoomCode();
      await set(ref(db, `rooms/${code}/meta`), {
        createdAt: serverTimestamp(),
        hostUid: currentUser.uid,
        cartridgeTitle: "Party Game Engine",
        mode: "friends",
        status: "lobby",
        themePreset: "christmas",
        themeCss: "",
        holdMusicUrl: ""
      });
      await set(ref(db, `rooms/${code}/state`), {
        currentRoundId: null,
        phase: "lobby",
        buzzersOpen: false,
        paused: false
      });
      localStorage.setItem("pge_host_room", code);
      window.location.hash = `#/host?room=${code}`;
    };
    return;
  }

  appEl.className = "container";
  const screenUrl = `${getBaseUrl()}#/screen?room=${roomCode}`;
  const playUrl = `${getBaseUrl()}#/play?room=${roomCode}`;
  const presetOpts = Object.entries(THEME_PRESETS)
    .map(([k, v]) => `<option value="${k}">${v.name}</option>`).join("");

  appEl.innerHTML = `
    <div class="status-bar">
      <div>
        <h2 style="color: var(--highlight);">🎛️ Host Panel — <span id="hostTitle">Room ${roomCode}</span></h2>
        <span class="muted">Code: <strong style="color: var(--text);">${roomCode}</strong></span>
      </div>
      <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center;">
        <span id="hostClock" class="host-clock-pill" title="Click to reset clock" style="cursor: pointer;">⏱ 00:00</span>
        <div class="mode-toggle">
          <button id="modeFriendsBtn" class="active">😈 Friends</button>
          <button id="modeFamilyBtn">👼 Family</button>
        </div>
        <a href="${screenUrl}" target="_blank" class="btn btn-gold btn-sm">📺 Big Screen</a>
        <button id="copyJoinBtn" class="btn btn-ghost btn-sm">🔗 Copy Link</button>
      </div>
    </div>

    <div class="card" style="margin-top: 16px; display: flex; gap: 10px; flex-wrap: wrap; align-items: center; justify-content: space-between;">
      <strong>Big Screen View:</strong>
      <div style="display: flex; gap: 10px; flex-wrap: wrap;">
        <button id="pauseGameBtn" class="btn btn-ghost btn-sm">⏸ Pause Game</button>
        <button id="showLobbyBtn" class="btn btn-ghost btn-sm">🏠 Lobby</button>
        <button id="showStandingsBtn" class="btn btn-gold btn-sm">📊 Show Standings</button>
        <button id="showPodiumBtn" class="btn btn-success btn-sm">🏆 Show Podium</button>
      </div>
    </div>

    <div id="activeRoundPanel" class="card" style="margin-top: 16px; display: none; border: 2px solid var(--highlight);"></div>

    <div class="host-grid">
      <div class="card">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 14px;">
          <h3>📼 Round Playlist</h3>
          <div style="display: flex; gap: 8px;">
            <button id="loadSampleBtn" class="btn btn-success btn-sm">Load Sample Xmas</button>
            <label class="btn btn-ghost btn-sm" style="cursor: pointer;">
              Upload .json <input type="file" id="cartridgeInput" accept=".json" style="display: none;" />
            </label>
          </div>
        </div>
        <div id="cartridgeError" class="error-msg" style="display: none; margin-bottom: 12px;"></div>
        <div id="playlistContainer">
          <p class="muted">No cartridge loaded yet. Click "Load Sample Xmas" or upload a cartridge.json file.</p>
        </div>
      </div>

      <div style="display: flex; flex-direction: column; gap: 20px;">
        <div class="card">
          <h3 style="margin-bottom: 12px;">👥 Players & Scores (<span id="playerCount">0</span>)</h3>
          <div id="hostPlayerList">
            <p class="muted">Waiting for players to join...</p>
          </div>
        </div>

        <div class="card">
          <h3 style="margin-bottom: 10px;">🎨 Theme & Hold Music</h3>
          <label class="muted">Built-In Theme Preset</label>
          <select id="themePresetSelect" style="margin: 6px 0 12px;">${presetOpts}</select>
          <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 12px;">
            <label class="btn btn-ghost btn-sm" style="cursor: pointer;">
              Custom .css <input type="file" id="themeFileInput" accept=".css" style="display: none;" />
            </label>
            <span id="themeStatus" class="muted"></span>
          </div>
          <label class="muted">Custom Hold / Wait Music URL (.mp3, optional)</label>
          <div style="display: flex; gap: 8px; margin-top: 6px;">
            <input type="url" id="holdMusicInput" placeholder="https://.../hold-music.mp3" style="font-size: 0.9rem; padding: 8px 10px;" />
            <button id="saveHoldMusicBtn" class="btn btn-gold btn-sm">Save</button>
          </div>
          <p class="muted" style="font-size: 0.8rem; margin-top: 6px;">Tip: You can also pick a local .mp3 right on the Big Screen, or drop files into your GitHub <code>/sounds/</code> folder!</p>
        </div>
      </div>
    </div>
  `;

  let clockStart = Date.now();
  const clockEl = document.getElementById("hostClock");
  clockEl.onclick = () => { clockStart = Date.now(); };
  hostClockInterval = setInterval(() => {
    const secs = Math.floor((Date.now() - clockStart) / 1000);
    const m = String(Math.floor(secs / 60)).padStart(2, "0");
    const s = String(secs % 60).padStart(2, "0");
    if (clockEl) clockEl.textContent = `⏱ ${m}:${s}`;
  }, 1000);

  let roomData = {};

  async function saveCartridge(data) {
    const errors = validateCartridge(data);
    const errEl = document.getElementById("cartridgeError");
    if (errors.length > 0) {
      errEl.innerHTML = `<strong>Cartridge Errors:</strong><br/>• ${errors.join("<br/>• ")}`;
      errEl.style.display = "block";
      return;
    }
    errEl.style.display = "none";
    const updates = {
      cartridge: data,
      playlist: data.playlist,
      "meta/cartridgeTitle": data.title,
      "meta/mode": data.defaultMode || "friends",
      "state/skippedRounds": {},
      "state/usedTiles": {}
    };
    if (data.holdMusicUrl) updates["meta/holdMusicUrl"] = data.holdMusicUrl;
    if (data.themePreset && THEME_PRESETS[data.themePreset]) {
      updates["meta/themePreset"] = data.themePreset;
      updates["meta/themeCss"] = THEME_PRESETS[data.themePreset].css;
    }
    await update(ref(db, `rooms/${roomCode}`), updates);
  }

  document.getElementById("loadSampleBtn").onclick = () => saveCartridge(SAMPLE_CARTRIDGE);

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
  document.getElementById("showStandingsBtn").onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "standings" });
  document.getElementById("showPodiumBtn").onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "podium" });

  document.getElementById("copyJoinBtn").onclick = () => {
    navigator.clipboard.writeText(playUrl);
    document.getElementById("copyJoinBtn").textContent = "✅ Copied!";
    setTimeout(() => (document.getElementById("copyJoinBtn").textContent = "🔗 Copy Link"), 2000);
  };

  document.getElementById("themePresetSelect").onchange = async (e) => {
    const key = e.target.value;
    const preset = THEME_PRESETS[key];
    if (!preset) return;
    await update(ref(db, `rooms/${roomCode}/meta`), { themePreset: key, themeCss: preset.css });
    document.getElementById("themeStatus").textContent = `Theme: ${preset.name}`;
  };

  document.getElementById("themeFileInput").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      await update(ref(db, `rooms/${roomCode}/meta`), { themePreset: "custom", themeCss: ev.target.result });
      document.getElementById("themeStatus").textContent = `Applied: ${file.name}`;
    };
    reader.readAsText(file);
  };

  document.getElementById("saveHoldMusicBtn").onclick = async () => {
    const url = document.getElementById("holdMusicInput").value.trim();
    await update(ref(db, `rooms/${roomCode}/meta`), { holdMusicUrl: url });
    document.getElementById("saveHoldMusicBtn").textContent = "Saved ✓";
    setTimeout(() => (document.getElementById("saveHoldMusicBtn").textContent = "Save"), 1800);
  };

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
          if (!clue) {
            cellsHtml += `<div class="jeopardy-tile used">—</div>`;
          } else {
            cellsHtml += `<button class="jeopardy-tile ${isUsed ? "used" : ""}" data-col="${c}" data-row="${r}" data-tid="${tid}">$${clue.value}${clue.dailyDouble && !isUsed ? " ★" : ""}</button>`;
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
          try { await remove(ref(db, `rooms/${roomCode}/buzzes/${tid}`)); } catch (e) {}
          await update(ref(db, `rooms/${roomCode}/state`), {
            phase: "jeopardy_clue",
            activeClue: {
              colIdx: c,
              rowIdx: r,
              itemId: tid,
              category: cols[c].category,
              value: clue.value,
              clue: clue.clue,
              answer: clue.answer,
              image: clue.image || "",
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
            clueRevealed: !clue.dailyDouble
          });
        };
      });

      const resetBtn = document.getElementById("resetBoardBtn");
      if (resetBtn) resetBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { usedTiles: {}, lastJeopardyWinnerName: null });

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
          update(ref(db, `rooms/${roomCode}/state`), {
            buzzWinnerUid: winnerUid,
            buzzWonAt: Date.now(),
            buzzersOpen: false,
            lastSfx: { type: "buzz", ts: Date.now() }
          });
          return;
        }
      }

      const activePlayerUid = ac.dailyDouble ? state.dailyDoublePlayerUid : state.buzzWinnerUid;
      const activePlayerName = activePlayerUid && playersObj[activePlayerUid] ? playersObj[activePlayerUid].name : null;
      const activePts = ac.dailyDouble ? (Number(state.dailyDoubleWager) || ac.value) : ac.value;

      if (ac.dailyDouble && !state.clueRevealed) {
        const playerOpts = Object.entries(playersObj).map(([uid, p]) => `<option value="${uid}">${escapeHtml(p.name)} (${p.score || 0} pts)</option>`).join("");
        panel.innerHTML = `
          <h3 style="color: var(--highlight);">🌟 DAILY DOUBLE — ${escapeHtml(ac.category)} ($${ac.value})</h3>
          <p class="muted" style="margin: 8px 0 14px;">Select the player who picked this tile and enter their wager before revealing the clue.</p>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; max-width: 520px;">
            <div>
              <label class="muted">Player</label>
              <select id="ddPlayerSelect" style="margin-top: 4px;">${playerOpts}</select>
            </div>
            <div>
              <label class="muted">Wager</label>
              <input type="number" id="ddWagerInput" value="${ac.value}" min="0" step="50" style="margin-top: 4px;" />
            </div>
          </div>
          <div style="display: flex; gap: 10px; margin-top: 16px;">
            <button id="revealDDClueBtn" class="btn btn-gold">Reveal Clue ▶</button>
            <button id="backToBoardBtn" class="btn btn-ghost">← Cancel</button>
          </div>
        `;
        document.getElementById("revealDDClueBtn").onclick = () => {
          const pUid = document.getElementById("ddPlayerSelect").value;
          const wager = Math.max(0, Number(document.getElementById("ddWagerInput").value) || 0);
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

      const unlockBtn = document.getElementById("unlockBuzzBtn");
      if (unlockBtn) unlockBtn.onclick = async () => {
        try { await remove(ref(db, `rooms/${roomCode}/buzzes/${ac.itemId}`)); } catch (e) {}
        await update(ref(db, `rooms/${roomCode}/state`), { buzzersOpen: true, buzzWinnerUid: null, buzzWonAt: null });
      };

      const lockBtn = document.getElementById("lockBuzzBtn");
      if (lockBtn) lockBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { buzzersOpen: false });

      const correctBtn = document.getElementById("jCorrectBtn");
      if (correctBtn) correctBtn.onclick = async () => {
        await adjustPlayerScore(roomCode, activePlayerUid, activePts);
        await update(ref(db, `rooms/${roomCode}/state`), {
          phase: "jeopardy_board",
          buzzersOpen: false,
          buzzWinnerUid: null,
          buzzWonAt: null,
          lastJeopardyWinnerName: activePlayerName,
          lastSfx: { type: "correct", ts: Date.now() },
          [`usedTiles/${ac.itemId}`]: true
        });
      };

      const wrongBtn = document.getElementById("jWrongBtn");
      if (wrongBtn) wrongBtn.onclick = async () => {
        await adjustPlayerScore(roomCode, activePlayerUid, -activePts);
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
            <div class="review-row ${statusClass}">
              <div>
                <strong>${escapeHtml(pName)}</strong> <span class="tag">Wager: $${wager}</span>
                ${entry.graded ? `<span class="tag ${entry.awarded > 0 ? "tag-success" : "tag-spicy"}" style="margin-left: 6px;">${entry.awarded >= 0 ? `+$${entry.awarded}` : `-$${Math.abs(entry.awarded)}`}</span>` : ""}
                <div style="margin-top: 4px;">${entry.text ? `"${escapeHtml(entry.text)}"` : `<span class="muted">(No answer yet)</span>`}</div>
              </div>
              ${state.phase !== "jeopardy_final_wager" ? `
                <div style="display: flex; gap: 6px;">
                  <button class="btn btn-success btn-sm fj-grade-btn" data-uid="${uid}" data-pts="${wager}" data-status="full">✓ Correct (+$${wager})</button>
                  <button class="btn btn-sm fj-grade-btn" data-uid="${uid}" data-pts="${-wager}" data-status="zero">✕ Wrong (-$${wager})</button>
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
    const panel = document.getElementById("activeRoundPanel");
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
            <button id="openJeopardyBtn" class="btn btn-success">Open Jeopardy Board ▶</button>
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
          <button id="startFirstQBtn" class="btn btn-success" ${items.length === 0 ? "disabled" : ""}>Start Question 1 ▶</button>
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

    const zoomIdx = state.zoomIndex || 0;
    const maxZoomIdx = Array.isArray(item.zoomLevels) ? item.zoomLevels.length - 1 : 0;
    const currentPts = getItemPoints(item, zoomIdx);
    const playersObj = roomData.players || {};
    const itemAnswers = (roomData.answers && roomData.answers[roundId] && roomData.answers[roundId][item.id]) || {};
    const answerEntries = Object.entries(itemAnswers);

    answerEntries.forEach(([uid, ans]) => {
      if (!ans.graded && isExactMatch(ans.text, item)) {
        const ptsForSubmission = getItemPoints(item, ans.zoomLevel || 0);
        gradeAnswer(roomCode, roundId, item.id, uid, ptsForSubmission, "auto");
      }
    });

    const isLast = idx >= items.length - 1;
    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin-bottom: 12px;">
        <div>
          <span class="tag">${escapeHtml(round.title)} • Q${idx + 1} of ${items.length}</span>
          <span class="tag" style="margin-left: 6px;">${currentPts} pts</span>
          <h3 style="margin-top: 8px;">${escapeHtml(item.prompt || "Look at the Big Screen")}</h3>
          <p class="muted" style="margin-top: 4px;"><strong>Expected Answer:</strong> ${escapeHtml((item.answers || []).join(" / "))}</p>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          ${state.acceptingAnswers ? `<button id="addTriviaTimeBtn" class="btn btn-ghost btn-sm">${state.clockEndsAt ? "+15s" : "⏱ +30s Timer"}</button>` : ""}
          ${maxZoomIdx > 0 && zoomIdx < maxZoomIdx ? `<button id="zoomOutBtn" class="btn btn-gold btn-sm">🔍 Zoom Out (${getItemPoints(item, zoomIdx + 1)} pts)</button>` : ""}
          ${state.acceptingAnswers ? `<button id="lockAnswersBtn" class="btn btn-sm">🔒 Lock Answers</button>` : `<span class="tag tag-spicy">Locked</span>`}
          ${state.phase !== "trivia_reveal" ? `<button id="revealAnswerBtn" class="btn btn-success btn-sm">📣 Reveal on Screen</button>` : ""}
          ${!isLast ? `<button id="nextQBtn" class="btn btn-gold btn-sm">Next Question →</button>` : `<button id="finishRoundBtn" class="btn btn-gold btn-sm">Finish → Standings</button>`}
        </div>
      </div>

      ${item.hostNote ? `<div class="host-note-box"><strong>🎧 Host Cue (Private):</strong> ${escapeHtml(item.hostNote)}</div>` : ""}

      <div style="margin-top: 14px;">
        <h4 style="margin-bottom: 10px; color: var(--highlight);">Incoming Answers (${answerEntries.length} / ${Object.keys(playersObj).length})</h4>
        ${answerEntries.length === 0 ? `<p class="muted">Waiting for players to submit on their phones...</p>` : answerEntries.map(([uid, ans]) => {
          const pName = (playersObj[uid] && playersObj[uid].name) || "Player";
          const maxPts = getItemPoints(item, ans.zoomLevel || 0);
          const halfPts = Math.round(maxPts / 2);
          const statusClass = ans.gradeStatus === "auto" || ans.gradeStatus === "full" ? "graded-full" : ans.gradeStatus === "half" ? "graded-half" : ans.gradeStatus === "zero" ? "graded-zero" : "";
          const badge = ans.gradeStatus === "auto" ? `<span class="tag tag-success">Auto-Match +${ans.awarded}</span>`
            : ans.graded ? `<span class="tag">${ans.awarded > 0 ? `+${ans.awarded} pts` : "0 pts"}</span>`
            : `<span class="tag tag-spicy">Needs Review</span>`;

          return `
            <div class="review-row ${statusClass}">
              <div>
                <strong>${escapeHtml(pName)}</strong> ${badge}
                <div style="font-size: 1.15rem; margin-top: 4px;">"${escapeHtml(ans.text)}"</div>
              </div>
              <div style="display: flex; gap: 6px;">
                <button class="btn btn-success btn-sm grade-btn" data-uid="${uid}" data-pts="${maxPts}" data-status="full">✓ Full (${maxPts})</button>
                <button class="btn btn-gold btn-sm grade-btn" data-uid="${uid}" data-pts="${halfPts}" data-status="half">½ Half (${halfPts})</button>
                <button class="btn btn-ghost btn-sm grade-btn" data-uid="${uid}" data-pts="0" data-status="zero">✕ Zero</button>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;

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

  function renderPlaylist() {
    const container = document.getElementById("playlistContainer");
    const { cartridge, playlist, meta, state } = roomData;
    if (!cartridge || !playlist || playlist.length === 0) {
      container.innerHTML = `<p class="muted">No cartridge loaded yet. Click "Load Sample Xmas" or upload a cartridge.json file.</p>`;
      return;
    }

    const mode = (meta && meta.mode) || "friends";
    const skipped = (state && state.skippedRounds) || {};

    container.innerHTML = playlist.map((roundId, idx) => {
      const r = cartridge.rounds[roundId];
      if (!r) return "";
      const isFamilyHidden = mode === "family" && r.familySafe === false;
      const isSkipped = !!skipped[roundId] || isFamilyHidden;
      const isActive = state && state.currentRoundId === roundId && state.phase !== "lobby";

      return `
        <div class="playlist-item ${isActive ? "active" : ""} ${isSkipped ? "skipped" : ""}">
          <div>
            <strong>${idx + 1}. ${escapeHtml(r.title)}</strong>
            <div style="display: flex; gap: 6px; margin-top: 4px;">
              <span class="tag">${escapeHtml(r.type)}</span>
              ${r.familySafe === false ? `<span class="tag tag-spicy">Friends Only</span>` : ""}
            </div>
          </div>
          <div style="display: flex; gap: 5px; align-items: center; flex-wrap: wrap;">
            <button class="btn btn-ghost btn-sm rename-round" data-id="${roundId}" title="Edit Round Title">✏️</button>
            <button class="btn btn-ghost btn-sm move-up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
            <button class="btn btn-ghost btn-sm move-down" data-idx="${idx}" ${idx === playlist.length - 1 ? "disabled" : ""}>↓</button>
            ${!isFamilyHidden ? `<button class="btn btn-ghost btn-sm toggle-skip" data-id="${roundId}">${skipped[roundId] ? "Restore" : "Skip"}</button>` : ""}
            <button class="btn btn-gold btn-sm launch-round" data-id="${roundId}" ${isSkipped ? "disabled" : ""}>▶</button>
          </div>
        </div>
      `;
    }).join("");

    container.querySelectorAll(".rename-round").forEach(btn => {
      btn.onclick = () => {
        const rid = btn.dataset.id;
        const current = cartridge.rounds[rid].title || "";
        const nextTitle = prompt("Edit round title:", current);
        if (nextTitle && nextTitle.trim()) {
          set(ref(db, `rooms/${roomCode}/cartridge/rounds/${rid}/title`), nextTitle.trim());
        }
      };
    });

    container.querySelectorAll(".move-up").forEach(btn => {
      btn.onclick = () => {
        const i = Number(btn.dataset.idx);
        const next = [...playlist];
        [next[i - 1], next[i]] = [next[i], next[i - 1]];
        set(ref(db, `rooms/${roomCode}/playlist`), next);
      };
    });

    container.querySelectorAll(".move-down").forEach(btn => {
      btn.onclick = () => {
        const i = Number(btn.dataset.idx);
        const next = [...playlist];
        [next[i + 1], next[i]] = [next[i], next[i + 1]];
        set(ref(db, `rooms/${roomCode}/playlist`), next);
      };
    });

    container.querySelectorAll(".toggle-skip").forEach(btn => {
      btn.onclick = () => set(ref(db, `rooms/${roomCode}/state/skippedRounds/${btn.dataset.id}`), !skipped[btn.dataset.id]);
    });

    container.querySelectorAll(".launch-round").forEach(btn => {
      btn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "round_intro", currentRoundId: btn.dataset.id, clockEndsAt: 0 });
    });
  }

  const unsubRoom = onValue(ref(db, `rooms/${roomCode}`), (snap) => {
    roomData = snap.val() || {};
    const meta = roomData.meta || {};
    const state = roomData.state || {};
    if (meta.themeCss !== undefined) applyThemeCss(meta.themeCss);
    document.getElementById("hostTitle").textContent = meta.cartridgeTitle || `Room ${roomCode}`;

    const presetEl = document.getElementById("themePresetSelect");
    if (presetEl && meta.themePreset && THEME_PRESETS[meta.themePreset]) presetEl.value = meta.themePreset;

    const holdEl = document.getElementById("holdMusicInput");
    if (holdEl && document.activeElement !== holdEl && meta.holdMusicUrl !== undefined) {
      holdEl.value = meta.holdMusicUrl || "";
    }

    const mode = meta.mode || "friends";
    document.getElementById("modeFriendsBtn").classList.toggle("active", mode === "friends");
    document.getElementById("modeFamilyBtn").classList.toggle("active", mode === "family");

    const pauseBtn = document.getElementById("pauseGameBtn");
    if (pauseBtn) {
      pauseBtn.textContent = state.paused ? "▶ Resume Game" : "⏸ Pause Game";
      pauseBtn.className = state.paused ? "btn btn-sm" : "btn btn-ghost btn-sm";
    }

    renderActiveRoundHost();
    renderPlaylist();

    const playersObj = roomData.players || {};
    const entries = Object.entries(playersObj).sort((a, b) => (b[1].score || 0) - (a[1].score || 0));
    document.getElementById("playerCount").textContent = entries.length;
    const listEl = document.getElementById("hostPlayerList");

    if (entries.length === 0) {
      listEl.innerHTML = `<p class="muted">Waiting for players to join...</p>`;
    } else {
      listEl.innerHTML = entries.map(([uid, p]) => `
        <div class="player-score-row">
          <div>
            <strong>${escapeHtml(p.name)}</strong>
            <span style="color: var(--highlight); font-weight: 800; margin-left: 8px;">${p.score || 0} pts</span>
          </div>
          <div style="display: flex; gap: 5px; align-items: center;">
            <button class="btn btn-ghost btn-sm score-btn" data-uid="${uid}" data-delta="-10">-10</button>
            <button class="btn btn-success btn-sm score-btn" data-uid="${uid}" data-delta="10">+10</button>
            <button class="btn btn-gold btn-sm score-btn" data-uid="${uid}" data-delta="50">+50</button>
            <button class="btn btn-sm kick-btn" data-uid="${uid}" data-name="${escapeHtml(p.name)}" title="Remove duplicate / ghost player">✕</button>
          </div>
        </div>
      `).join("");

      listEl.querySelectorAll(".score-btn").forEach(btn => {
        btn.onclick = () => adjustPlayerScore(roomCode, btn.dataset.uid, Number(btn.dataset.delta));
      });
      listEl.querySelectorAll(".kick-btn").forEach(btn => {
        btn.onclick = () => {
          if (confirm(`Remove "${btn.dataset.name}" from this room?`)) {
            remove(ref(db, `rooms/${roomCode}/players/${btn.dataset.uid}`));
          }
        };
      });
    }
  });

  activeUnsubscribers.push(unsubRoom);
}

// ---------- BIG SCREEN VIEW ----------
function renderScreen(roomCode) {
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

  const playUrl = `${getBaseUrl()}#/play?room=${roomCode}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(playUrl)}`;
  let lastRenderKey = "";
  let lastPhaseSeen = "";
  let lastSfxTs = 0;
  let lastBuzzWonAt = 0;
  let lastMetaHoldUrl = "";

  const unsubRoom = onValue(ref(db, `rooms/${roomCode}`), (snap) => {
    const val = snap.val() || {};
    const meta = val.meta || {};
    const state = val.state || { phase: "lobby" };
    const playersObj = val.players || {};
    const players = Object.values(playersObj).sort((a, b) => (b.score || 0) - (a.score || 0));

    if (meta.themeCss !== undefined) applyThemeCss(meta.themeCss);
    if (meta.holdMusicUrl !== undefined && meta.holdMusicUrl !== lastMetaHoldUrl) {
      lastMetaHoldUrl = meta.holdMusicUrl;
      if (meta.holdMusicUrl) setCustomHoldMusic(meta.holdMusicUrl);
    }

    if (state.phase !== "podium") stopConfetti();
    syncPauseOverlay(!!state.paused);

    // Sound Effects
    if (state.lastSfx && state.lastSfx.ts && state.lastSfx.ts > lastSfxTs) {
      if (lastSfxTs !== 0) playSound(state.lastSfx.type);
      lastSfxTs = state.lastSfx.ts;
    }
    if (lastPhaseSeen && state.phase !== lastPhaseSeen) {
      if (state.phase === "podium") playSound("fanfare");
      else if (state.phase === "round_intro") playSound("start");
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

    appEl.className = "container center-stack";

    // 1. LOBBY
    if (state.phase === "lobby") {
      const lobbyHtml = players.length === 0
        ? `<span class="muted">Waiting for players to scan in...</span>`
        : players.map(p => `
            <div class="player-chip" style="font-size: 1.3rem; padding: 12px 22px;">
              <span class="dot" style="opacity: ${p.connected ? 1 : 0.3}"></span>${escapeHtml(p.name)}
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
        <h1 style="font-size: 3rem; color: var(--highlight);">${escapeHtml(meta.cartridgeTitle || "Party Game Engine")}</h1>
        <div style="display: flex; gap: 32px; align-items: center; justify-content: center; flex-wrap: wrap; margin: 16px 0;">
          <div class="qr-box"><img src="${qrUrl}" alt="Join QR Code" width="220" height="220" style="display: block;" /></div>
          <div style="text-align: left;">
            <p class="muted" style="font-size: 1.2rem; margin-bottom: 6px;">Scan to join or enter code:</p>
            <div class="code-badge">${roomCode}</div>
          </div>
        </div>
        <div class="card" style="max-width: 820px;">
          <h3 style="margin-bottom: 8px; color: var(--highlight);">Players in Lobby (<span id="screenLobbyCount">${players.length}</span>)</h3>
          <div id="screenLobbyPlayers" class="player-grid">${lobbyHtml}</div>
        </div>
      `;
      return;
    }

    // 2. ROUND TITLE CARD (Now supports round intro images/GIFs/videos/audio!)
    if (state.phase === "round_intro") {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      const key = `intro|${state.currentRoundId}|${round ? round.title : ""}`;
      if (key === lastRenderKey) return;
      lastRenderKey = key;

      const roundIdx = (val.playlist || []).indexOf(state.currentRoundId) + 1;
      appEl.innerHTML = `
        <div class="round-banner">
          <p style="color: var(--highlight); font-weight: 800; font-size: 1.3rem; text-transform: uppercase; letter-spacing: 0.12em;">
            Up Next — Round ${roundIdx || ""}
          </p>
          <h1 style="font-size: 3.4rem; margin: 14px 0;">${escapeHtml(round ? round.title : "Next Round")}</h1>
          ${renderMediaBlock(round)}
          <span class="tag" style="font-size: 1rem; padding: 6px 14px; margin-top: 8px; display: inline-block;">${escapeHtml(round ? round.type : "")}</span>
        </div>
      `;
      return;
    }

    // 3. TRIVIA QUESTION & REVEAL
    if (state.phase === "trivia_question" || state.phase === "trivia_reveal") {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      const items = getVisibleItems(round, meta.mode || "friends");
      const idx = state.currentItemIndex || 0;
      const item = items[idx];
      if (!item) return;

      const zoomIdx = state.zoomIndex || 0;
      const zoomScale = Array.isArray(item.zoomLevels) ? item.zoomLevels[Math.min(zoomIdx, item.zoomLevels.length - 1)] : 1;
      const pts = getItemPoints(item, zoomIdx);
      const itemAnswers = (val.answers && val.answers[state.currentRoundId] && val.answers[state.currentRoundId][item.id]) || {};

      if (state.phase === "trivia_question") {
        const pillsHtml = renderLockInPills(playersObj, itemAnswers);
        const key = `tq|${state.currentRoundId}|${item.id}|${state.acceptingAnswers}|${state.clockEndsAt || 0}`;
        if (key === lastRenderKey) {
          const imgEl = document.getElementById("screenZoomImg");
          if (imgEl) imgEl.style.transform = `scale(${zoomScale})`;
          const ptsEl = document.getElementById("screenPtsTag");
          if (ptsEl) ptsEl.textContent = `Worth ${pts} pts`;
          const pillsEl = document.getElementById("screenTriviaPills");
          if (pillsEl) pillsEl.innerHTML = pillsHtml;
          return;
        }
        lastRenderKey = key;
        if (triviaClockInterval) { clearInterval(triviaClockInterval); triviaClockInterval = null; }

        appEl.innerHTML = `
          <div class="round-banner" style="max-width: 940px; padding: 34px;">
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 14px;">
              <span class="tag" style="font-size: 0.95rem;">${escapeHtml(round.title)} • Q${idx + 1}/${items.length}</span>
              <div style="display: flex; gap: 10px; align-items: center;">
                ${state.clockEndsAt ? `<span id="triviaBigClock" class="inline-timer-pill">--</span>` : ""}
                <span id="screenPtsTag" class="tag" style="font-size: 0.95rem; background: var(--highlight); color: var(--text-on-light);">Worth ${pts} pts</span>
              </div>
            </div>
            <h1 style="font-size: 2.4rem; margin-bottom: 12px;">${escapeHtml(item.prompt || "")}</h1>
            ${renderMediaBlock(item, { zoomScale, imgId: "screenZoomImg" })}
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
        <span class="tag" style="font-size: 1rem; padding: 6px 14px;">Correct Answer</span>
        <h1 style="font-size: 3.2rem; color: var(--highlight); margin: 8px 0;">${escapeHtml((item.answers || [])[0] || "")}</h1>
        ${item.image ? `<div class="zoom-frame" style="height: 220px; max-width: 420px;"><img class="zoom-img" src="${escapeHtml(item.image)}" style="transform: scale(1);" /></div>` : ""}
        <div class="reveal-grid">
          ${answerList.length === 0 ? `<p class="muted">No answers submitted.</p>` : answerList.map(([uid, ans]) => {
            const name = (playersObj[uid] && playersObj[uid].name) || "Player";
            const cls = ans.awarded >= getItemPoints(item, ans.zoomLevel || 0) && ans.awarded > 0 ? "correct" : ans.awarded > 0 ? "partial" : "";
            return `
              <div class="reveal-card ${cls}">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                  <strong>${escapeHtml(name)}</strong>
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
      const key = `jb|${state.currentRoundId}|${state.lastJeopardyWinnerName || ""}|${JSON.stringify(usedTiles)}`;
      if (key === lastRenderKey) return;
      lastRenderKey = key;

      const cols = round.columns || [];
      const maxRows = Math.max(...cols.map(c => (c.clues || []).length), 0);
      let cellsHtml = cols.map(c => `<div class="jeopardy-cat">${escapeHtml(c.category)}</div>`).join("");
      for (let r = 0; r < maxRows; r++) {
        for (let c = 0; c < cols.length; c++) {
          const clue = cols[c].clues && cols[c].clues[r];
          const tid = `${state.currentRoundId}_${c}_${r}`;
          const isUsed = !!usedTiles[tid];
          cellsHtml += `<div class="jeopardy-tile ${isUsed || !clue ? "used" : ""}">${clue && !isUsed ? `$${clue.value}` : ""}</div>`;
        }
      }

      appEl.innerHTML = `
        <div style="display: flex; align-items: center; justify-content: center; gap: 18px; flex-wrap: wrap;">
          <h1 style="font-size: 2.6rem; color: var(--highlight);">${escapeHtml(round.title)}</h1>
          ${state.lastJeopardyWinnerName ? `<span class="picks-next-pill">👉 Next Pick: ${escapeHtml(state.lastJeopardyWinnerName)}</span>` : ""}
        </div>
        <div class="jeopardy-board screen-mode" style="grid-template-columns: repeat(${cols.length}, minmax(0, 1fr));">
          ${cellsHtml}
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

      appEl.innerHTML = `
        <div class="round-banner" style="max-width: 960px;">
          <span class="tag" style="font-size: 1.1rem; padding: 6px 14px;">${escapeHtml(ac.category)} — $${pts}${ac.dailyDouble ? " (DAILY DOUBLE)" : ""}</span>
          <h1 style="font-size: 2.6rem; margin: 20px 0; line-height: 1.25;">${escapeHtml(ac.clue)}</h1>
          ${renderMediaBlock(ac)}
          ${winnerName ? `
            <div class="buzzer-banner">🔔 ${escapeHtml(winnerName)} ${ac.dailyDouble ? "has the floor!" : "buzzed in!"}</div>
          ` : state.buzzersOpen ? `
            <div class="buzzer-banner" style="background: var(--success); color: var(--text);">🟢 BUZZERS OPEN!</div>
          ` : `
            <p class="muted" style="font-size: 1.2rem; margin-top: 12px;">🔒 Listen to the host — buzzers locked...</p>
          `}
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
        const pillsHtml = renderLockInPills(playersObj, wagerMap);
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
        const pillsHtml = renderLockInPills(playersObj, ansMap);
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
                  <strong>${escapeHtml(name)}</strong>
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
      const key = `st|${players.map(p => `${p.name}:${p.score}`).join(",")}`;
      if (key === lastRenderKey) return;
      lastRenderKey = key;

      appEl.innerHTML = `
        <h1 style="font-size: 3rem; color: var(--highlight); margin-bottom: 10px;">📊 Live Standings</h1>
        <div class="standings-list">
          ${players.length === 0 ? `<p class="muted">No players yet.</p>` : players.map((p, i) => `
            <div class="standing-row ${i === 0 ? "rank-1" : ""}" style="animation-delay: ${i * 0.08}s;">
              <span>#${i + 1} &nbsp; ${escapeHtml(p.name)}</span>
              <span style="color: var(--highlight);">${p.score || 0} pts</span>
            </div>
          `).join("")}
        </div>
      `;
      return;
    }

    // 8. PODIUM + SUPERLATIVES
    if (state.phase === "podium") {
      const awards = computeSuperlatives(val);
      const key = `pod|${players.slice(0, 3).map(p => `${p.name}:${p.score}`).join(",")}|${awards.length}`;
      if (key === lastRenderKey) return;
      lastRenderKey = key;

      const p1 = players[0] || { name: "—", score: 0 };
      const p2 = players[1] || { name: "—", score: 0 };
      const p3 = players[2] || { name: "—", score: 0 };
      appEl.innerHTML = `
        <h1 style="font-size: 3.4rem; color: var(--highlight);">🏆 Final Podium 🏆</h1>
        <div class="podium-stage">
          <div class="podium-col podium-2" style="animation-delay: 0.2s;">
            <div class="podium-name">${escapeHtml(p2.name)}</div>
            <div class="podium-score">${p2.score || 0} pts</div>
            <div class="podium-block">2</div>
          </div>
          <div class="podium-col podium-1" style="animation-delay: 0.4s;">
            <div class="podium-name">👑 ${escapeHtml(p1.name)}</div>
            <div class="podium-score">${p1.score || 0} pts</div>
            <div class="podium-block">1</div>
          </div>
          <div class="podium-col podium-3" style="animation-delay: 0.1s;">
            <div class="podium-name">${escapeHtml(p3.name)}</div>
            <div class="podium-score">${p3.score || 0} pts</div>
            <div class="podium-block">3</div>
          </div>
        </div>
        ${awards.length > 0 ? `
          <div class="superlatives-grid">
            ${awards.map((a, i) => `
              <div class="superlative-card" style="animation-delay: ${0.5 + i * 0.12}s;">
                <div style="font-size: 1.8rem;">${a.icon}</div>
                <div style="font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.08em; color: var(--highlight); font-weight: 800; margin-top: 4px;">${escapeHtml(a.title)}</div>
                <div style="font-size: 1.35rem; font-weight: 800; margin-top: 4px;">${escapeHtml(a.winner)}</div>
                <div class="muted" style="font-size: 0.85rem; margin-top: 2px;">${escapeHtml(a.detail)}</div>
              </div>
            `).join("")}
          </div>
        ` : ""}
      `;
      startConfetti();
    }
  });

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

  appEl.className = "container center-stack";
  appEl.innerHTML = `
    <div style="max-width: 420px; width: 100%;" class="card">
      <h1 style="color: var(--highlight); margin-bottom: 16px;">Join Game</h1>
      <div id="joinError" class="error-msg" style="display: none; margin-bottom: 14px;"></div>
      <div style="display: flex; flex-direction: column; gap: 14px; text-align: left;">
        <div>
          <label class="muted">Room Code</label>
          <input type="text" id="roomInput" value="${escapeHtml(savedRoom)}" placeholder="ABCD" maxlength="4" style="text-transform: uppercase; margin-top: 4px;" />
        </div>
        <div>
          <label class="muted">Your Name</label>
          <input type="text" id="nameInput" value="${escapeHtml(savedName)}" placeholder="Enter your name" maxlength="20" style="margin-top: 4px;" />
        </div>
        <button id="joinBtn" class="btn btn-gold" style="margin-top: 8px;">Join Lobby</button>
      </div>
    </div>
  `;

  document.getElementById("joinBtn").onclick = async () => {
    const code = document.getElementById("roomInput").value.trim().toUpperCase();
    const name = document.getElementById("nameInput").value.trim();
    const errEl = document.getElementById("joinError");

    if (code.length !== 4 || !name) {
      errEl.textContent = "Please enter a 4-letter Room Code and your name.";
      errEl.style.display = "block";
      return;
    }

    const metaSnap = await get(ref(db, `rooms/${code}/meta`));
    if (!metaSnap.exists()) {
      errEl.textContent = `Room "${code}" was not found.`;
      errEl.style.display = "block";
      return;
    }
    joinRoom(code, name);
  };
}

async function joinRoom(code, name) {
  localStorage.setItem("pge_player_room", code);
  localStorage.setItem("pge_player_name", name);

  const playerRef = ref(db, `rooms/${code}/players/${currentUser.uid}`);
  const existing = await get(playerRef);
  const currentScore = existing.exists() ? (existing.val().score || 0) : 0;

  await set(playerRef, { name, score: currentScore, joinedAt: serverTimestamp(), connected: true });
  onDisconnect(ref(db, `rooms/${code}/players/${currentUser.uid}/connected`)).set(false);

  let earlyLockoutUntil = 0;

  const unsubRoom = onValue(ref(db, `rooms/${code}`), (snap) => {
    const val = snap.val() || {};
    const meta = val.meta || {};
    const state = val.state || { phase: "lobby" };
    const me = (val.players && val.players[currentUser.uid]) || { name, score: currentScore };

    if (meta.themeCss !== undefined) applyThemeCss(meta.themeCss);
    syncPauseOverlay(!!state.paused);

    appEl.className = "container center-stack";

    // 1. JEOPARDY BUZZER (Now shows the clue & image right on the player's phone!)
    if (state.phase === "jeopardy_clue") {
      const ac = state.activeClue || {};
      const lockedOut = (state.lockedOutUids && state.lockedOutUids[currentUser.uid]) || false;
      const iWonBuzz = state.buzzWinnerUid === currentUser.uid;
      const someoneElseWon = state.buzzWinnerUid && !iWonBuzz;
      const isDD = !!ac.dailyDouble;
      const isMyDD = isDD && state.dailyDoublePlayerUid === currentUser.uid;
      const showClueOnPhone = !isDD || state.clueRevealed;

      appEl.innerHTML = `
        <div style="max-width: 440px; width: 100%;" class="card center-stack">
          <span class="tag">${escapeHtml(ac.category || "Jeopardy")} • $${ac.value || ""}</span>
          ${showClueOnPhone ? `<p style="font-size: 1.05rem; font-weight: 700; line-height: 1.35; margin: 4px 0;">${escapeHtml(ac.clue || "")}</p>` : ""}
          ${showClueOnPhone && ac.image ? renderMediaBlock(ac, { phone: true }) : ""}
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
      const maxWager = Math.max(100, me.score || 0);
      if (document.getElementById("fjWagerInput") && (!existingFinal || existingFinal.wager === undefined)) return;

      appEl.innerHTML = `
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

      appEl.innerHTML = `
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
      renderDrawPlayer(appEl, code, round, state.currentRoundId, val, currentUser, me, { db, ref, set, serverTimestamp, escapeHtml });
      return;
    }

    // 3.6 SCAVENGER HUNT (SPRINT)
    if (["sprint_timer", "sprint_vote"].includes(state.phase)) {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      if (!round) return;
      renderSprintPlayer(appEl, code, round, state.currentRoundId, val, currentUser, me, { db, ref, set, serverTimestamp, escapeHtml });
      return;
    }

    // 3.7 CHRISTMAS CONNECTIONS
    if (state.phase === "connections_play") {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      if (!round) return;
      renderConnectionsPlayer(appEl, code, round, state.currentRoundId, val, currentUser, me, { db, ref, set, serverTimestamp, escapeHtml });
      return;
    }

    // 4. TRIVIA QUESTION INPUT (Now shows zoomed-in movie stills & images live on phone!)
    if (state.phase === "trivia_question") {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      const items = getVisibleItems(round, meta.mode || "friends");
      const item = items[state.currentItemIndex || 0];
      if (!item) return;

      const myAns = val.answers && val.answers[state.currentRoundId] && val.answers[state.currentRoundId][item.id] && val.answers[state.currentRoundId][item.id][currentUser.uid];
      const zoomIdx = state.zoomIndex || 0;
      const zoomScale = Array.isArray(item.zoomLevels) ? item.zoomLevels[Math.min(zoomIdx, item.zoomLevels.length - 1)] : 1;
      const pts = getItemPoints(item, zoomIdx);

      const existingInput = document.getElementById("triviaAnswerInput");
      if (existingInput && !myAns && state.acceptingAnswers && existingInput.dataset.itemId === item.id) {
        const badge = document.getElementById("playerPtsBadge");
        if (badge) badge.textContent = `Worth ${pts} pts`;
        const pImg = document.getElementById("phoneZoomImg");
        if (pImg) pImg.style.transform = `scale(${zoomScale})`;
        return;
      }

      appEl.innerHTML = `
        <div style="max-width: 440px; width: 100%;" class="card">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <span class="tag">${escapeHtml(round.title)}</span>
            <span id="playerPtsBadge" class="tag" style="background: var(--highlight); color: var(--text-on-light);">Worth ${pts} pts</span>
          </div>
          <h2 style="font-size: 1.25rem; margin-bottom: 10px;">${escapeHtml(item.prompt || "Look at the Big Screen!")}</h2>
          ${renderMediaBlock(item, { zoomScale, imgId: "phoneZoomImg", phone: true })}
          ${myAns ? `
            <div style="background: var(--bg); padding: 14px; border-radius: var(--radius); border: 2px solid var(--success); margin-top: 10px;">
              <p class="muted">Answer locked in:</p>
              <h3 style="color: var(--highlight); margin-top: 4px;">"${escapeHtml(myAns.text)}"</h3>
            </div>
          ` : !state.acceptingAnswers ? `
            <p class="muted" style="margin-top: 10px;">🔒 Time's up! Answers are locked.</p>
          ` : `
            <input type="text" id="triviaAnswerInput" data-item-id="${item.id}" placeholder="Type your answer..." autocomplete="off" style="margin: 10px 0 12px;" />
            <button id="submitTriviaBtn" class="btn btn-gold" style="width: 100%;">Submit Answer</button>
          `}
          <p class="muted" style="margin-top: 14px;">Score: <strong style="color: var(--highlight);">${me.score || 0}</strong></p>
        </div>
      `;

      const submitBtn = document.getElementById("submitTriviaBtn");
      if (submitBtn) {
        submitBtn.onclick = async () => {
          const text = document.getElementById("triviaAnswerInput").value.trim();
          if (!text) return;
          submitBtn.disabled = true;
          await set(ref(db, `rooms/${code}/answers/${state.currentRoundId}/${item.id}/${currentUser.uid}`), {
            text,
            submittedAt: serverTimestamp(),
            zoomLevel: state.zoomIndex || 0,
            graded: false,
            awarded: 0
          });
        };
      }
      return;
    }

    // 5. DEFAULT / WAITING VIEW
    let statusMsg = "Watch the Big Screen — waiting for the host...";
    if (state.phase === "standings") statusMsg = "📊 Check the Big Screen for live standings!";
    else if (state.phase === "podium") statusMsg = "🏆 Game over! Check the Final Podium!";
    else if (state.phase === "round_intro") statusMsg = "🎬 Get ready for the next round!";
    else if (["trivia_reveal", "jeopardy_final_reveal", "draw_reveal", "sprint_reveal", "connections_reveal"].includes(state.phase)) {
      statusMsg = "📣 Check the Big Screen for the reveal!";
    } else if (state.phase === "jeopardy_board") {
      statusMsg = "🎯 Watch the Jeopardy board on the Big Screen!";
    }

    appEl.innerHTML = `
      <div style="max-width: 420px; width: 100%;" class="card">
        <p class="muted">Room ${code}</p>
        <h1 style="color: var(--highlight); margin: 8px 0;">${escapeHtml(me.name)}</h1>
        <p class="muted" style="margin-bottom: 20px;">${statusMsg}</p>
        <div class="code-badge" style="font-size: 1.8rem; letter-spacing: 0.05em;">
          Score: ${me.score || 0}
        </div>
        <div style="margin-top: 24px;">
          <button id="leaveBtn" class="btn btn-ghost btn-sm">Switch Name / Room</button>
        </div>
      </div>
    `;

    document.getElementById("leaveBtn").onclick = () => {
      localStorage.removeItem("pge_player_room");
      window.location.hash = "#/play";
    };
  });

  activeUnsubscribers.push(unsubRoom);
}

// ---------- Router & Auth Boot ----------
function router() {
  if (!currentUser) return;
  clearListeners();
  const { path, params } = getRoute();
  const room = (params.get("room") || "").toUpperCase();

  if (path === "#/host") renderHost(room);
  else if (path === "#/screen") renderScreen(room);
  else if (path === "#/play") renderPlay(room);
  else renderHome();
}

window.addEventListener("hashchange", router);

onAuthStateChanged(auth, (user) => {
  if (user) {
    currentUser = user;
    router();
  } else {
    signInAnonymously(auth).catch((err) => {
      appEl.innerHTML = `<div class="card error-msg">Firebase Auth Error: ${err.message}</div>`;
    });
  }
});
