import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, get, update, onValue, onDisconnect, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

// Your Firebase configuration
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

// ---------- Helpers ----------
function clearListeners() {
  activeUnsubscribers.forEach(fn => fn());
  activeUnsubscribers = [];
}

function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // Skips O and I
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function getRoute() {
  const hash = window.location.hash || "#/";
  const [path, queryStr] = hash.split("?");
  const params = new URLSearchParams(queryStr || "");
  return { path, params };
}

function applyThemeCss(cssText) {
  const styleTag = document.getElementById("dynamic-theme");
  styleTag.textContent = cssText || "";
  if (cssText) {
    const match = cssText.match(/--font-url:\s*["']([^"']+)["']/);
    if (match && match[1]) {
      document.getElementById("theme-font").href = match[1];
    }
  }
}

function getBaseUrl() {
  return `${window.location.origin}${window.location.pathname}`;
}

// ---------- Views ----------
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
        cartridgeTitle: "The Christmas Spectacle 2026",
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
        <h2 style="color: var(--highlight);">🎛️ Host Panel</h2>
        <span class="muted">Room Code: <strong style="color: var(--text);">${roomCode}</strong></span>
      </div>
      <div style="display: flex; gap: 10px; flex-wrap: wrap;">
        <a href="${screenUrl}" target="_blank" class="btn btn-gold">📺 Open Big Screen</a>
        <button id="copyJoinBtn" class="btn btn-ghost">🔗 Copy Player Link</button>
      </div>
    </div>

    <div class="host-grid">
      <div class="card">
        <h3 style="margin-bottom: 12px;">🎨 Theme (.css)</h3>
        <p class="muted" style="margin-bottom: 14px;">Import a custom theme file to restyle the Big Screen and all player phones live.</p>
        <input type="file" id="themeFileInput" accept=".css" style="margin-bottom: 12px;" />
        <div style="display: flex; gap: 10px;">
          <button id="resetThemeBtn" class="btn btn-ghost" style="padding: 8px 14px; font-size: 0.9rem;">Reset to Default</button>
        </div>
        <p id="themeStatus" class="muted" style="margin-top: 10px;"></p>
      </div>

      <div class="card">
        <h3 style="margin-bottom: 12px;">👥 Joined Players (<span id="playerCount">0</span>)</h3>
        <div id="hostPlayerList" class="player-grid" style="justify-content: flex-start;">
          <span class="muted">Waiting for players to join...</span>
        </div>
      </div>
    </div>
  `;

  document.getElementById("copyJoinBtn").onclick = () => {
    navigator.clipboard.writeText(playUrl);
    document.getElementById("copyJoinBtn").textContent = "✅ Link Copied!";
    setTimeout(() => {
      document.getElementById("copyJoinBtn").textContent = "🔗 Copy Player Link";
    }, 2000);
  };

  document.getElementById("themeFileInput").onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const cssText = ev.target.result;
      await update(ref(db, `rooms/${roomCode}/meta`), { themeCss: cssText });
      document.getElementById("themeStatus").textContent = `Applied: ${file.name}`;
    };
    reader.readAsText(file);
  };

  document.getElementById("resetThemeBtn").onclick = async () => {
    await update(ref(db, `rooms/${roomCode}/meta`), { themeCss: "" });
    document.getElementById("themeStatus").textContent = "Reset to default Christmas theme.";
  };

  // Live listeners
  const unsubMeta = onValue(ref(db, `rooms/${roomCode}/meta`), (snap) => {
    const meta = snap.val();
    if (meta && meta.themeCss !== undefined) applyThemeCss(meta.themeCss);
  });

  const unsubPlayers = onValue(ref(db, `rooms/${roomCode}/players`), (snap) => {
    const players = snap.val() || {};
    const list = Object.values(players);
    document.getElementById("playerCount").textContent = list.length;
    const listEl = document.getElementById("hostPlayerList");
    if (list.length === 0) {
      listEl.innerHTML = `<span class="muted">Waiting for players to join...</span>`;
      return;
    }
    listEl.innerHTML = list.map(p => `
      <div class="player-chip">
        <span class="dot" style="opacity: ${p.connected ? 1 : 0.3}"></span>
        ${escapeHtml(p.name)} <span style="color: var(--highlight);">(${p.score || 0})</span>
      </div>
    `).join("");
  });

  activeUnsubscribers.push(unsubMeta, unsubPlayers);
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

  appEl.className = "container center-stack";
  appEl.innerHTML = `
    <h1 id="screenTitle" style="font-size: 3rem; color: var(--highlight);">The Christmas Spectacle 2026</h1>
    <div style="display: flex; gap: 32px; align-items: center; justify-content: center; flex-wrap: wrap; margin: 16px 0;">
      <div class="qr-box">
        <img src="${qrUrl}" alt="Join QR Code" width="220" height="220" style="display: block;" />
      </div>
      <div style="text-align: left;">
        <p class="muted" style="font-size: 1.2rem; margin-bottom: 6px;">Scan to join or enter code:</p>
        <div class="code-badge">${roomCode}</div>
      </div>
    </div>
    <div class="card" style="max-width: 820px;">
      <h3 style="margin-bottom: 8px; color: var(--highlight);">Players in Lobby (<span id="screenPlayerCount">0</span>)</h3>
      <div id="screenPlayerList" class="player-grid">
        <span class="muted">Waiting for players to scan in...</span>
      </div>
    </div>
  `;

  const unsubMeta = onValue(ref(db, `rooms/${roomCode}/meta`), (snap) => {
    const meta = snap.val();
    if (!meta) return;
    if (meta.cartridgeTitle) document.getElementById("screenTitle").textContent = meta.cartridgeTitle;
    if (meta.themeCss !== undefined) applyThemeCss(meta.themeCss);
  });

  const unsubPlayers = onValue(ref(db, `rooms/${roomCode}/players`), (snap) => {
    const players = snap.val() || {};
    const list = Object.values(players);
    document.getElementById("screenPlayerCount").textContent = list.length;
    const listEl = document.getElementById("screenPlayerList");
    if (list.length === 0) {
      listEl.innerHTML = `<span class="muted">Waiting for players to scan in...</span>`;
      return;
    }
    listEl.innerHTML = list.map(p => `
      <div class="player-chip" style="font-size: 1.3rem; padding: 12px 22px;">
        <span class="dot" style="opacity: ${p.connected ? 1 : 0.3}"></span>
        ${escapeHtml(p.name)}
      </div>
    `).join("");
  });

  activeUnsubscribers.push(unsubMeta, unsubPlayers);
}

// ---------- PLAYER VIEW ----------
function renderPlay(prefillRoom) {
  const savedRoom = prefillRoom || localStorage.getItem("pge_player_room") || "";
  const savedName = localStorage.getItem("pge_player_name") || "";

  // Auto-reconnect if already joined this room before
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
      errEl.textContent = `Room "${code}" was not found. Double-check the code on the Big Screen.`;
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

  await set(playerRef, {
    name,
    score: currentScore,
    joinedAt: serverTimestamp(),
    connected: true
  });
  onDisconnect(ref(db, `rooms/${code}/players/${currentUser.uid}/connected`)).set(false);

  appEl.className = "container center-stack";
  appEl.innerHTML = `
    <div style="max-width: 420px; width: 100%;" class="card">
      <p class="muted">Room ${code}</p>
      <h1 style="color: var(--highlight); margin: 8px 0;">You're in, ${escapeHtml(name)}!</h1>
      <p id="playerStatus" class="muted" style="margin-bottom: 20px;">Watch the Big Screen — waiting for the host to start...</p>
      <div class="code-badge" style="font-size: 1.8rem; letter-spacing: 0.05em;">
        Score: <span id="myScore">${currentScore}</span>
      </div>
      <div style="margin-top: 24px;">
        <button id="leaveBtn" class="btn btn-ghost" style="padding: 8px 16px; font-size: 0.85rem;">Switch Name / Room</button>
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
    if (snap.exists()) {
      document.getElementById("myScore").textContent = snap.val().score || 0;
    }
  });

  activeUnsubscribers.push(unsubMeta, unsubMe);
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, m => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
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