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

// Built-in Sample Cartridge for Milestone 2 & 3 testing
const SAMPLE_CARTRIDGE = {
  title: "The Christmas Spectacle 2026",
  defaultMode: "friends",
  playlist: ["trivia", "stills", "music", "obfuscated", "draw", "jeopardy", "scavenger", "connections"],
  rounds: {
    trivia: { type: "trivia", title: "Christmas Trivia", familySafe: true, items: [{ id: "t1", prompt: "Which reindeer has a red nose?", answers: ["Rudolph"], points: 10 }] },
    stills: { type: "trivia", title: "Zoomed-In Movie Stills", familySafe: true, items: [{ id: "s1", prompt: "Name this holiday movie!", answers: ["Home Alone"], points: 20 }] },
    music: { type: "trivia", title: "Name That Tune (Spotify)", familySafe: true, items: [{ id: "m1", hostNote: "Play Last Christmas", answers: ["Last Christmas"], points: 10 }] },
    obfuscated: { type: "trivia", title: "Obfuscated Media (Spicy)", familySafe: false, items: [{ id: "o1", prompt: "Rap Remix Mashup #1", answers: ["Rockin Around the Christmas Tree"], points: 20 }] },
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

function applyThemeCss(cssText) {
  const styleTag = document.getElementById("dynamic-theme");
  styleTag.textContent = cssText || "";
  if (cssText) {
    const match = cssText.match(/--font-url:\s*["']([^"']+)["']/);
    if (match && match[1]) document.getElementById("theme-font").href = match[1];
  }
}

// ---------- Cartridge Validator ----------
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

// ---------- Central Scoring ----------
async function adjustPlayerScore(roomCode, uid, delta) {
  const scoreRef = ref(db, `rooms/${roomCode}/players/${uid}/score`);
  const snap = await get(scoreRef);
  const current = snap.exists() ? Number(snap.val()) : 0;
  await set(scoreRef, current + delta);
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

    <div class="host-grid">
      <!-- Left Column: Cartridge & Playlist -->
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

      <!-- Right Column: Players & Theme -->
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

  // Room state cache for host UI
  let roomData = { meta: {}, state: {}, cartridge: null, playlist: [], skipped: {} };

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
      try {
        saveCartridge(JSON.parse(ev.target.result));
      } catch (err) {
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

  function renderPlaylist() {
    const container = document.getElementById("playlistContainer");
    const { cartridge, playlist, meta, state } = roomData;
    if (!cartridge || !playlist || playlist.length === 0) {
      container.innerHTML = `<p class="muted">No cartridge loaded yet. Click "Load Sample Xmas" or upload a cartridge.json file.</p>`;
      return;
    }

    const mode = meta.mode || "friends";
    const skipped = (state && state.skippedRounds) || {};

    container.innerHTML = playlist.map((roundId, idx) => {
      const r = cartridge.rounds[roundId];
      if (!r) return "";
      const isFamilyHidden = mode === "family" && r.familySafe === false;
      const isSkipped = !!skipped[roundId] || isFamilyHidden;
      const isActive = state.phase === "round_intro" && state.currentRoundId === roundId;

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
      btn.onclick = () => {
        const id = btn.dataset.id;
        set(ref(db, `rooms/${roomCode}/state/skippedRounds/${id}`), !skipped[id]);
      };
    });

    container.querySelectorAll(".launch-round").forEach(btn => {
      btn.onclick = () => {
        update(ref(db, `rooms/${roomCode}/state`), {
          phase: "round_intro",
          currentRoundId: btn.dataset.id
        });
      };
    });
  }

  // Subscribe to whole room for Host
  const unsubRoom = onValue(ref(db, `rooms/${roomCode}`), (snap) => {
    const val = snap.val() || {};
    roomData.meta = val.meta || {};
    roomData.state = val.state || {};
    roomData.cartridge = val.cartridge || null;
    roomData.playlist = val.playlist || [];

    if (roomData.meta.themeCss !== undefined) applyThemeCss(roomData.meta.themeCss);
    document.getElementById("hostTitle").textContent = roomData.meta.cartridgeTitle || `Room ${roomCode}`;

    const mode = roomData.meta.mode || "friends";
    document.getElementById("modeFriendsBtn").classList.toggle("active", mode === "friends");
    document.getElementById("modeFamilyBtn").classList.toggle("active", mode === "family");

    renderPlaylist();

    // Render players with +/- score controls
    const playersObj = val.players || {};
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
    const players = Object.values(val.players || {}).sort((a, b) => (b.score || 0) - (a.score || 0));

    if (meta.themeCss !== undefined) applyThemeCss(meta.themeCss);
    if (state.phase !== "podium") stopConfetti();

    appEl.className = "container center-stack";

    // 1. LOBBY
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

    // 2. ROUND TITLE CARD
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

    // 3. ANIMATED STANDINGS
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

    // 4. WINNER PODIUM + CONFETTI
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

  appEl.className = "container center-stack";
  appEl.innerHTML = `
    <div style="max-width: 420px; width: 100%;" class="card">
      <p class="muted">Room ${code}</p>
      <h1 style="color: var(--highlight); margin: 8px 0;">${escapeHtml(name)}</h1>
      <p id="playerStatus" class="muted" style="margin-bottom: 20px;">Watch the Big Screen — waiting for the host...</p>
      <div class="code-badge" style="font-size: 1.8rem; letter-spacing: 0.05em;">
        Score: <span id="myScore">${currentScore}</span>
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

  const unsubMeta = onValue(ref(db, `rooms/${code}/meta`), (snap) => {
    const meta = snap.val();
    if (meta && meta.themeCss !== undefined) applyThemeCss(meta.themeCss);
  });

  const unsubMe = onValue(playerRef, (snap) => {
    if (snap.exists()) document.getElementById("myScore").textContent = snap.val().score || 0;
  });

  const unsubState = onValue(ref(db, `rooms/${code}/state`), (snap) => {
    const st = snap.val() || {};
    const statusEl = document.getElementById("playerStatus");
    if (st.phase === "standings") statusEl.textContent = "📊 Check the Big Screen for live standings!";
    else if (st.phase === "podium") statusEl.textContent = "🏆 Game over! Check the Final Podium!";
    else if (st.phase === "round_intro") statusEl.textContent = "🎬 Get ready for the next round!";
    else statusEl.textContent = "Watch the Big Screen — waiting for the host...";
  });

  activeUnsubscribers.push(unsubMeta, unsubMe, unsubState);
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
