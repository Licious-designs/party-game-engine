// ==========================================================
// HOST-CONTROLLED YOUTUBE CLIPS (Big Screen)
// A clue or question can carry:
//   video: "<YouTube link>"   picture + sound
//   audio: "<YouTube link>"   sound only; the picture is covered by a music visual
//   videoStart / videoEnd     seconds or "m:ss" (used for both)
// Nothing plays until the host presses Play. The host writes
// state.media = { key, action: "play" | "pause" | "restart", at } and the Big
// Screen applies it. The player lives in its own layer above the page and
// follows the page's .media-slot, so re-rendering the clue (buzz-ins, locks)
// never reloads or restarts the clip.
// ==========================================================

export function youTubeId(url) {
  const m = String(url || "").match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

function toSeconds(v) {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v === "number") return v >= 0 ? v : undefined;
  const s = String(v).trim();
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const parts = s.split(":").map(Number);
  if (parts.some(n => !Number.isFinite(n))) return undefined;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

// The YouTube clip on a clue/question, or null. Video wins if both are set.
export function clipFor(obj, key) {
  if (!obj) return null;
  const vid = youTubeId(obj.video);
  const aud = vid ? null : youTubeId(obj.audio);
  const id = vid || aud;
  if (!id) return null;
  const start = toSeconds(obj.videoStart);
  const end = toSeconds(obj.videoEnd);
  return { key, videoId: id, start, end: end && end > (start || 0) ? end : undefined, audioOnly: !vid };
}

let apiPromise = null;
function loadApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (!apiPromise) {
    apiPromise = new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(); };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    });
  }
  return apiPromise;
}

let layer = null, player = null, cur = null, ready = false, pending = null, ended = false;
let lastCmdAt = 0, posTimer = null, lastBuzz = null;

const VISUAL = `<div class="music-visual"><div class="mv-bars">${"<i></i>".repeat(9)}</div><div class="mv-note">🎵</div><div class="mv-label">Listen…</div></div>`;

function position() {
  if (!layer) return;
  const slot = document.querySelector(".media-slot");
  if (!slot) { layer.style.visibility = "hidden"; return; }
  const r = slot.getBoundingClientRect();
  Object.assign(layer.style, { visibility: "visible", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
}

// Any audio/video element on the page (uploaded clips) also ducks the music.
// Sound effects and hold music are never added to the page, so they don't count.
let ducker = null;
export function setMusicDucker(fn) {
  ducker = fn;
  const on = (e) => { if (e.target && /^(AUDIO|VIDEO)$/.test(e.target.tagName)) ducker && ducker(true); };
  const off = (e) => { if (e.target && /^(AUDIO|VIDEO)$/.test(e.target.tagName)) ducker && ducker(false); };
  document.addEventListener("play", on, true);
  document.addEventListener("pause", off, true);
  document.addEventListener("ended", off, true);
}

export function stopClip() {
  if (ducker) ducker(false);
  if (posTimer) { clearInterval(posTimer); posTimer = null; }
  window.removeEventListener("resize", position);
  try { if (player && player.destroy) player.destroy(); } catch (e) {}
  if (layer) layer.remove();
  const hint = document.getElementById("soundHint");
  if (hint) hint.remove();
  layer = player = cur = pending = null;
  ready = ended = false;
  lastBuzz = null;
}

function setPlaying(on) {
  if (layer) layer.classList.toggle("playing", !!on);
}

function apply(action) {
  if (!ready || !player) { pending = action; return; }
  try {
    if (action === "pause") player.pauseVideo();
    else if (action === "restart" || (action === "play" && ended)) {
      ended = false;
      player.loadVideoById({ videoId: cur.videoId, startSeconds: cur.start || 0, endSeconds: cur.end });
    } else if (action === "play") player.playVideo();
  } catch (e) { console.warn("clip", e); }
}

// Browsers block sound until someone has clicked the page once.
function syncSoundHint(needed) {
  let hint = document.getElementById("soundHint");
  const active = navigator.userActivation ? navigator.userActivation.hasBeenActive : true;
  if (!needed || active) { if (hint) hint.remove(); return; }
  if (!hint) {
    hint = document.createElement("div");
    hint.id = "soundHint";
    hint.className = "sound-hint";
    hint.textContent = "🔊 Click anywhere on this screen once so clips can play with sound";
    document.body.appendChild(hint);
    document.addEventListener("pointerdown", () => { const h = document.getElementById("soundHint"); if (h) h.remove(); }, { once: true });
  }
}

// Call after every Big Screen render.
// clip: from clipFor() or null. cmd: state.media. opts: { preview, buzzed }
export function syncClip(clip, cmd, opts = {}) {
  if (opts.preview) {
    // Host's mini preview: never load a player (no double audio), just show what's there.
    document.querySelectorAll(".media-slot:empty").forEach(slot => {
      slot.innerHTML = clip && !clip.audioOnly
        ? `<img src="https://i.ytimg.com/vi/${clip.videoId}/hqdefault.jpg" alt="" style="width: 100%; height: 100%; object-fit: cover;" />`
        : VISUAL;
    });
    return;
  }
  if (!clip) { if (cur) stopClip(); return; }

  if (!cur || cur.key !== clip.key) {
    stopClip();
    cur = clip;
    layer = document.createElement("div");
    layer.id = "clipLayer";
    layer.className = `clip-layer ${clip.audioOnly ? "audio-only" : ""}`;
    layer.innerHTML = `<div id="clipPlayer"></div>${clip.audioOnly ? VISUAL : ""}`;
    document.body.appendChild(layer);
    window.addEventListener("resize", position);
    posTimer = setInterval(position, 300);
    const key = clip.key;
    loadApi().then(() => {
      if (!cur || cur.key !== key) return;
      player = new window.YT.Player("clipPlayer", {
        width: "100%", height: "100%", videoId: clip.videoId,
        playerVars: { start: clip.start ? Math.floor(clip.start) : undefined, end: clip.end ? Math.ceil(clip.end) : undefined, controls: 0, rel: 0, modestbranding: 1, playsinline: 1, disablekb: 1, iv_load_policy: 3, fs: 0 },
        events: {
          onReady: () => { ready = true; if (pending) { const p = pending; pending = null; apply(p); } },
          onStateChange: (e) => {
            setPlaying(e.data === 1);
            if (ducker) ducker(e.data === 1 || e.data === 3); // playing or buffering
            if (e.data === 0) ended = true;
          },
          onError: (e) => {
            console.warn("YouTube error", e.data);
            if (layer) layer.insertAdjacentHTML("beforeend", `<div class="clip-error">This clip can't play here (YouTube error ${e.data}). It may not allow embedding.</div>`);
          }
        }
      });
    });
  }
  position();
  syncSoundHint(true);

  // Someone buzzed in: stop the clip so the room can hear the answer.
  if (opts.buzzed && !lastBuzz) apply("pause");
  lastBuzz = opts.buzzed || null;

  if (cmd && cmd.key === clip.key && Number(cmd.at) > lastCmdAt) {
    lastCmdAt = Number(cmd.at);
    apply(cmd.action);
  }
}
