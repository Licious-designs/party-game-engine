import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, get, update, onValue, onDisconnect, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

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

// Built-in Sample Cartridge with playable Trivia, Zoomed Stills, Music, and Obfuscated Media
const SAMPLE_CARTRIDGE = {
  title: "The Christmas Spectacle 2026",
  defaultMode: "friends",
  playlist: ["trivia", "stills", "music", "obfuscated", "draw", "jeopardy", "scavenger", "connections"],
  rounds: {
    trivia: {
      type: "trivia",
      title: "Christmas Trivia",
      familySafe: true,
      items: [
        { id: "t1", prompt: "In what modern-day country was Saint Nicholas born?", answers: ["Turkey"], aliases: ["Turkiye"], points: 10, familySafe: true },
        { id: "t2", prompt: "How many total gifts are given in 'The Twelve Days of Christmas'?", answers: ["364"], aliases: ["three hundred sixty four", "364 gifts"], points: 20, familySafe: true }
      ]
    },
    stills: {
      type: "trivia",
      title: "Zoomed-In Movie Stills",
      familySafe: true,
      items: [
        {
          id: "s1",
          prompt: "Name this holiday scene!",
          image: "https://images.unsplash.com/photo-1543589077-47d81606c1bf?auto=format&fit=crop&w=1000&q=80",
          zoomLevels: [4, 2, 1],
          pointsByLevel: [30, 20, 10],
          answers: ["Christmas Tree"],
          aliases: ["Tree", "Xmas Tree"],
          familySafe: true
        }
      ]
    },
    music: {
      type: "trivia",
      title: "Name That Tune (Spotify)",
      familySafe: true,
      items: [
        { id: "m1", prompt: "🎧 Listen closely! Name the Christmas song.", hostNote: "Spotify: 'Last Christmas' by Wham! — play first 3 seconds", answers: ["Last Christmas"], aliases: ["Wham Last Christmas"], points: 10, familySafe: true }
      ]
    },
    obfuscated: {
      type: "trivia",
      title: "Obfuscated Media (Spicy)",
      familySafe: false,
      items: [
        { id: "o1", prompt: "Translate this fancy lyric: 'Infant, the exterior atmospheric conditions are frigid.'", answers: ["Baby It's Cold Outside"], aliases: ["Baby Its Cold Outside"], points: 20, familySafe: true }
      ]
    },
    draw: { type: "draw", title: "Draw & Guess", familySafe: true, prompts: ["Santa stuck in a chimney", "Angry Gingerbread Man"] },
    jeopardy: { type: "jeopardy", title: "Christmas Jeopardy", familySafe: true, columns: [{ category: "Movies", clues: [{ value: 100, clue: "Buddy's favorite food group", answer: "Candy" }] }] },
    scavenger: { type: "sprint", title: "12 Days Scavenger Hunt 2.0", familySafe: true, sprints: [{ prompt: "Most questionable giftable item in your house", seconds: 60 }] },
    connections: { type: "connections", title: "Christmas Connections", familySafe: true, groups: [{ name: "Words after Santa", items: ["Claus", "Hat", "Sleigh", "Workshop"], difficulty: 1 }] }
  }
};

// ---------- Helpers ----------
function clearListeners() {
  activeUnsubscribers.forEach(fn => fn());
  activeUnsubscribers = [];
  stopConfetti();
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
  return String(str).replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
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

function applyThemeCss(cssText) {
  const styleTag = document.getElementById("dynamic-theme");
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

// ---------- Confetti ----------
function startConfetti() {
  stopConfetti();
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
        themeCss: ""
      });
      await set(ref(db, `rooms/${code}/state`), {
        currentRoundId: null,
        phase: "lobby",
        buzzersOpen: false
      });
      localStorage.setItem("pge_host_room", code);
      window.location.hash = `#/host?room=${code}`;
    };
    return;
  }

  appEl.className = "container";
  const screenUrl = `${getBaseUrl()}#/screen?room=${roomCode}`;
  const playUrl = `${getBaseUrl()}#/play?room=${roomCode}`;

  appEl.innerHTML = `
    <div class="status-bar">
      <div>
        <h2 style="color: var(--highlight);">🎛️ Host Panel — <span id="hostTitle">Room ${roomCode}</span></h2>
        <span class="muted">Code: <strong style="color: var(--text);">${roomCode}</strong></span>
      </div>
      <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center;">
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
        <button id="showLobbyBtn" class="btn btn-ghost btn-sm">🏠 Lobby</button>
        <button id="showStandingsBtn" class="btn btn-gold btn-sm">📊 Show Standings</button>
        <button id="showPodiumBtn" class="btn btn-success btn-sm">🏆 Show Podium</button>
      </div>
    </div>

    <!-- Active Round Control Panel (appears when a round is launched) -->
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
          <h3 style="margin-bottom: 8px;">🎨 Theme (.css)</h3>
          <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center;">
            <input type="file" id="themeFileInput" accept=".css" style="max-width: 220px;" />
            <button id="resetThemeBtn" class="btn btn-ghost btn-sm">Reset</button>
          </div>
          <p id="themeStatus" class="muted" style="margin-top: 8px;"></p>
        </div>
      </div>
    </div>
  `;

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
    await update(ref(db, `rooms/${roomCode}`), {
      cartridge: data,
      playlist: data.playlist,
      "meta/cartridgeTitle": data.title,
      "meta/mode": data.defaultMode || "friends",
      "state/skippedRounds": {}
    });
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

  document.getElementById("showLobbyBtn").onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "lobby", currentRoundId: null });
  document.getElementById("showStandingsBtn").onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "standings" });
  document.getElementById("showPodiumBtn").onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "podium" });

  document.getElementById("copyJoinBtn").onclick = () => {
    navigator.clipboard.writeText(playUrl);
    document.getElementById("copyJoinBtn").textContent = "✅ Copied!";
    setTimeout(() => (document.getElementById("copyJoinBtn").textContent = "🔗 Copy Link"), 2000);
  };

  document.getElementById("themeFileInput").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      await update(ref(db, `rooms/${roomCode}/meta`), { themeCss: ev.target.result });
      document.getElementById("themeStatus").textContent = `Applied: ${file.name}`;
    };
    reader.readAsText(file);
  };

  document.getElementById("resetThemeBtn").onclick = async () => {
    await update(ref(db, `rooms/${roomCode}/meta`), { themeCss: "" });
    document.getElementById("themeStatus").textContent = "Reset to default Christmas theme.";
  };

  function renderActiveRoundHost() {
    const panel = document.getElementById("activeRoundPanel");
    const state = roomData.state || {};
    const cartridge = roomData.cartridge;
    const roundId = state.currentRoundId;
    if (!cartridge || !roundId || !cartridge.rounds[roundId] || !["round_intro", "trivia_question", "trivia_reveal"].includes(state.phase)) {
      panel.style.display = "none";
      return;
    }

    const round = cartridge.rounds[roundId];
    const mode = (roomData.meta && roomData.meta.mode) || "friends";
    panel.style.display = "block";

    if (round.type !== "trivia") {
      panel.innerHTML = `
        <h3 style="color: var(--highlight);">Active Round: ${escapeHtml(round.title)} (${escapeHtml(round.type)})</h3>
        <p class="muted" style="margin-top: 8px;">Round title card is live on the Big Screen. Engine for "${escapeHtml(round.type)}" is coming in the next milestone!</p>
      `;
      return;
    }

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
          update(ref(db, `rooms/${roomCode}/state`), {
            phase: "trivia_question",
            currentItemIndex: 0,
            currentItemId: items[0].id,
            zoomIndex: 0,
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

    // Auto-grade any exact matches that haven't been graded yet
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

    const zoomBtn = document.getElementById("zoomOutBtn");
    if (zoomBtn) zoomBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { zoomIndex: zoomIdx + 1 });

    const lockBtn = document.getElementById("lockAnswersBtn");
    if (lockBtn) lockBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { acceptingAnswers: false });

    const revealBtn = document.getElementById("revealAnswerBtn");
    if (revealBtn) revealBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "trivia_reveal", acceptingAnswers: false, zoomIndex: maxZoomIdx });

    const nextQBtn = document.getElementById("nextQBtn");
    if (nextQBtn) nextQBtn.onclick = () => {
      const nextItem = items[idx + 1];
      update(ref(db, `rooms/${roomCode}/state`), {
        phase: "trivia_question",
        currentItemIndex: idx + 1,
        currentItemId: nextItem.id,
        zoomIndex: 0,
        acceptingAnswers: true
      });
    };

    const finishBtn = document.getElementById("finishRoundBtn");
    if (finishBtn) finishBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "standings" });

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
          <div style="display: flex; gap: 6px; align-items: center;">
            <button class="btn btn-ghost btn-sm move-up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
            <button class="btn btn-ghost btn-sm move-down" data-idx="${idx}" ${idx === playlist.length - 1 ? "disabled" : ""}>↓</button>
            ${!isFamilyHidden ? `<button class="btn btn-ghost btn-sm toggle-skip" data-id="${roundId}">${skipped[roundId] ? "Restore" : "Skip"}</button>` : ""}
            <button class="btn btn-gold btn-sm launch-round" data-id="${roundId}" ${isSkipped ? "disabled" : ""}>▶</button>
          </div>
        </div>
      `;
    }).join("");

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
      btn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "round_intro", currentRoundId: btn.dataset.id });
    });
  }

  const unsubRoom = onValue(ref(db, `rooms/${roomCode}`), (snap) => {
    roomData = snap.val() || {};
    const meta = roomData.meta || {};
    if (meta.themeCss !== undefined) applyThemeCss(meta.themeCss);
    document.getElementById("hostTitle").textContent = meta.cartridgeTitle || `Room ${roomCode}`;

    const mode = meta.mode || "friends";
    document.getElementById("modeFriendsBtn").classList.toggle("active", mode === "friends");
    document.getElementById("modeFamilyBtn").classList.toggle("active", mode === "family");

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
          <div style="display: flex; gap: 6px;">
            <button class="btn btn-ghost btn-sm score-btn" data-uid="${uid}" data-delta="-10">-10</button>
            <button class="btn btn-success btn-sm score-btn" data-uid="${uid}" data-delta="10">+10</button>
            <button class="btn btn-gold btn-sm score-btn" data-uid="${uid}" data-delta="50">+50</button>
          </div>
        </div>
      `).join("");

      listEl.querySelectorAll(".score-btn").forEach(btn => {
        btn.onclick = () => adjustPlayerScore(roomCode, btn.dataset.uid, Number(btn.dataset.delta));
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

  const playUrl = `${getBaseUrl()}#/play?room=${roomCode}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(playUrl)}`;

  const unsubRoom = onValue(ref(db, `rooms/${roomCode}`), (snap) => {
    const val = snap.val() || {};
    const meta = val.meta || {};
    const state = val.state || { phase: "lobby" };
    const playersObj = val.players || {};
    const players = Object.values(playersObj).sort((a, b) => (b.score || 0) - (a.score || 0));

    if (meta.themeCss !== undefined) applyThemeCss(meta.themeCss);
    if (state.phase !== "podium") stopConfetti();

    appEl.className = "container center-stack";

    if (state.phase === "lobby") {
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
          <h3 style="margin-bottom: 8px; color: var(--highlight);">Players in Lobby (${players.length})</h3>
          <div class="player-grid">
            ${players.length === 0 ? `<span class="muted">Waiting for players to scan in...</span>` : players.map(p => `
              <div class="player-chip" style="font-size: 1.3rem; padding: 12px 22px;">
                <span class="dot" style="opacity: ${p.connected ? 1 : 0.3}"></span>${escapeHtml(p.name)}
              </div>
            `).join("")}
          </div>
        </div>
      `;
      return;
    }

    if (state.phase === "round_intro") {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      const roundIdx = (val.playlist || []).indexOf(state.currentRoundId) + 1;
      appEl.innerHTML = `
        <div class="round-banner">
          <p style="color: var(--highlight); font-weight: 800; font-size: 1.3rem; text-transform: uppercase; letter-spacing: 0.12em;">
            Up Next — Round ${roundIdx || ""}
          </p>
          <h1 style="font-size: 3.6rem; margin: 16px 0;">${escapeHtml(round ? round.title : "Next Round")}</h1>
          <span class="tag" style="font-size: 1rem; padding: 6px 14px;">${escapeHtml(round ? round.type : "")}</span>
        </div>
      `;
      return;
    }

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
      const answeredCount = Object.keys(itemAnswers).length;

      if (state.phase === "trivia_question") {
        appEl.innerHTML = `
          <div class="round-banner" style="max-width: 920px; padding: 36px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
              <span class="tag" style="font-size: 0.95rem;">${escapeHtml(round.title)} • Q${idx + 1}/${items.length}</span>
              <span class="tag" style="font-size: 0.95rem; background: var(--highlight); color: var(--text-on-light);">Worth ${pts} pts</span>
            </div>
            <h1 style="font-size: 2.5rem; margin-bottom: 12px;">${escapeHtml(item.prompt || "")}</h1>
            ${item.image ? `<div class="zoom-frame"><img class="zoom-img" src="${escapeHtml(item.image)}" style="transform: scale(${zoomScale});" /></div>` : ""}
            <p class="muted" style="font-size: 1.2rem; margin-top: 18px;">
              ${state.acceptingAnswers ? `📱 Submit on your phone — <strong>${answeredCount} / ${players.length}</strong> answered` : `🔒 Answers Locked! Grading...`}
            </p>
          </div>
        `;
        return;
      }

      // TRIVIA REVEAL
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

    if (state.phase === "standings") {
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

    if (state.phase === "podium") {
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

  const unsubRoom = onValue(ref(db, `rooms/${code}`), (snap) => {
    const val = snap.val() || {};
    const meta = val.meta || {};
    const state = val.state || { phase: "lobby" };
    const me = (val.players && val.players[currentUser.uid]) || { name, score: currentScore };

    if (meta.themeCss !== undefined) applyThemeCss(meta.themeCss);

    appEl.className = "container center-stack";

    // Active Trivia Question input
    if (state.phase === "trivia_question") {
      const round = val.cartridge && val.cartridge.rounds && val.cartridge.rounds[state.currentRoundId];
      const items = getVisibleItems(round, meta.mode || "friends");
      const item = items[state.currentItemIndex || 0];
      if (!item) return;

      const myAns = val.answers && val.answers[state.currentRoundId] && val.answers[state.currentRoundId][item.id] && val.answers[state.currentRoundId][item.id][currentUser.uid];
      const pts = getItemPoints(item, state.zoomIndex || 0);

      // Avoid wiping the player's typing if they are mid-sentence
      const existingInput = document.getElementById("triviaAnswerInput");
      if (existingInput && !myAns && state.acceptingAnswers && existingInput.dataset.itemId === item.id) {
        document.getElementById("playerPtsBadge").textContent = `Worth ${pts} pts`;
        return;
      }

      appEl.innerHTML = `
        <div style="max-width: 440px; width: 100%;" class="card">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <span class="tag">${escapeHtml(round.title)}</span>
            <span id="playerPtsBadge" class="tag" style="background: var(--highlight); color: var(--text-on-light);">Worth ${pts} pts</span>
          </div>
          <h2 style="margin-bottom: 16px;">${escapeHtml(item.prompt || "Look at the Big Screen!")}</h2>
          ${myAns ? `
            <div style="background: var(--bg); padding: 16px; border-radius: var(--radius); border: 2px solid var(--success);">
              <p class="muted">Answer locked in:</p>
              <h3 style="color: var(--highlight); margin-top: 6px;">"${escapeHtml(myAns.text)}"</h3>
            </div>
          ` : !state.acceptingAnswers ? `
            <p class="muted">🔒 Time's up! Answers are locked.</p>
          ` : `
            <input type="text" id="triviaAnswerInput" data-item-id="${item.id}" placeholder="Type your answer..." autocomplete="off" style="margin-bottom: 14px;" />
            <button id="submitTriviaBtn" class="btn btn-gold" style="width: 100%;">Submit Answer</button>
          `}
          <p class="muted" style="margin-top: 18px;">Score: <strong style="color: var(--highlight);">${me.score || 0}</strong></p>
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

    // Default / Waiting / Standings / Podium view
    let statusMsg = "Watch the Big Screen — waiting for the host...";
    if (state.phase === "standings") statusMsg = "📊 Check the Big Screen for live standings!";
    else if (state.phase === "podium") statusMsg = "🏆 Game over! Check the Final Podium!";
    else if (state.phase === "round_intro") statusMsg = "🎬 Get ready for the next round!";
    else if (state.phase === "trivia_reveal") statusMsg = "📣 Check the Big Screen for the answer reveal!";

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
