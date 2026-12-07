// ==========================================================
// MILESTONE 8: BUILT-IN WEB AUDIO GAME SHOW SFX (Zero MP3s)
// ==========================================================

let audioCtx = null;
let muted = false;

export function initAudio() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
}

export function setMuted(val) {
  muted = !!val;
}

export function isMuted() {
  return muted;
}

function tone(freq, duration, type = "sine", delay = 0, gainVal = 0.18) {
  if (muted) return;
  initAudio();
  if (!audioCtx) return;

  const now = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playSound(name) {
  if (muted) return;
  try {
    if (name === "buzz") {
      tone(880, 0.12, "triangle", 0, 0.25);
      tone(1174, 0.25, "triangle", 0.09, 0.25);
    } else if (name === "correct") {
      tone(523.25, 0.12, "sine", 0, 0.2);
      tone(659.25, 0.12, "sine", 0.1, 0.2);
      tone(783.99, 0.28, "sine", 0.2, 0.22);
    } else if (name === "wrong") {
      tone(220, 0.22, "sawtooth", 0, 0.16);
      tone(165, 0.4, "sawtooth", 0.18, 0.16);
    } else if (name === "start") {
      tone(440, 0.1, "triangle", 0, 0.16);
      tone(659.25, 0.22, "triangle", 0.1, 0.18);
    } else if (name === "reveal") {
      tone(587.33, 0.1, "sine", 0, 0.16);
      tone(880, 0.25, "sine", 0.1, 0.18);
    } else if (name === "fanfare") {
      tone(523.25, 0.14, "triangle", 0, 0.22);
      tone(659.25, 0.14, "triangle", 0.14, 0.22);
      tone(783.99, 0.14, "triangle", 0.28, 0.22);
      tone(1046.5, 0.55, "triangle", 0.42, 0.26);
    }
  } catch (e) {
    // Ignore autoplay blocks until user clicks
  }
}
