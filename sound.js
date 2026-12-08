// ==========================================================
// UPGRADED GAME SHOW SFX + WAIT/HOLD MUSIC ENGINE
// Supports custom MP3s in /sounds/ folder OR uploaded locally,
// with synthesized Web Audio fallbacks for everything!
// ==========================================================

let audioCtx = null;
let muted = false;
let musicMuted = false;
let currentMusicType = null;
let musicLoopTimer = null;
let musicAudioEl = null;
let customHoldMusicUrl = ""; // Set via Big Screen file picker or cartridge/host URL

// Cache of /sounds/*.mp3 availability so we don't spam 404s
const mp3Cache = {};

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
  if (muted) stopMusic();
}

export function isMuted() {
  return muted;
}

export function setMusicMuted(val) {
  musicMuted = !!val;
  if (musicMuted) stopMusic();
}

export function isMusicMuted() {
  return musicMuted;
}

export function setCustomHoldMusic(url) {
  customHoldMusicUrl = url || "";
  if (currentMusicType && !muted && !musicMuted) {
    const t = currentMusicType;
    stopMusic();
    startMusic(t);
  }
}

function tryPlayMp3(path, loop = false, volume = 0.7) {
  return new Promise((resolve) => {
    if (mp3Cache[path] === false) { resolve(null); return; }
    const audio = new Audio(path);
    audio.loop = loop;
    audio.volume = volume;
    audio.oncanplaythrough = () => {
      mp3Cache[path] = true;
      audio.play().then(() => resolve(audio)).catch(() => resolve(null));
    };
    audio.onerror = () => {
      mp3Cache[path] = false;
      resolve(null);
    };
    audio.load();
  });
}

function tone(freq, duration, type = "sine", delay = 0, gainVal = 0.18, slideTo = null) {
  if (muted) return;
  initAudio();
  if (!audioCtx) return;

  const now = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.03);
}

// ---------- SOUND EFFECTS ----------
export async function playSound(name) {
  if (muted) return;
  initAudio();

  // Check if user dropped a custom MP3 in /sounds/{name}.mp3
  const mp3 = await tryPlayMp3(`./sounds/${name}.mp3`, false, 0.85);
  if (mp3) return;

  try {
    if (name === "buzz") {
      // Punchy classic TV game show buzzer ring-in
      tone(587.33, 0.08, "sawtooth", 0, 0.22);
      tone(880, 0.14, "square", 0.04, 0.20);
      tone(1174.66, 0.30, "triangle", 0.08, 0.28);
    } else if (name === "correct") {
      // Bright cash-register / quiz chime
      tone(523.25, 0.10, "triangle", 0, 0.22);
      tone(659.25, 0.10, "triangle", 0.08, 0.22);
      tone(783.99, 0.12, "triangle", 0.16, 0.24);
      tone(1046.5, 0.35, "sine", 0.24, 0.26);
    } else if (name === "wrong") {
      // Brassy game-show fail buzz / horn
      tone(155, 0.25, "sawtooth", 0, 0.22, 138);
      tone(146, 0.45, "sawtooth", 0.20, 0.22, 110);
      tone(73, 0.45, "square", 0.20, 0.12, 55);
    } else if (name === "start") {
      tone(440, 0.10, "triangle", 0, 0.16);
      tone(554.37, 0.10, "triangle", 0.09, 0.18);
      tone(659.25, 0.24, "triangle", 0.18, 0.20);
    } else if (name === "reveal") {
      tone(587.33, 0.10, "sine", 0, 0.18);
      tone(880, 0.26, "triangle", 0.09, 0.22);
    } else if (name === "fanfare") {
      tone(523.25, 0.14, "triangle", 0, 0.24);
      tone(659.25, 0.14, "triangle", 0.14, 0.24);
      tone(783.99, 0.14, "triangle", 0.28, 0.24);
      tone(1046.5, 0.55, "triangle", 0.42, 0.28);
      tone(523.25, 0.55, "sine", 0.42, 0.16);
    } else if (name === "drumroll") {
      // Snare roll that builds, then a cymbal-ish hit
      for (let i = 0; i < 28; i++) tone(180 + (i % 2) * 20, 0.05, "square", i * 0.065, 0.05 + i * 0.004);
      tone(1200, 0.6, "sawtooth", 1.85, 0.12, 400);
      tone(98, 0.5, "triangle", 1.85, 0.3);
    } else if (name === "envelope") {
      tone(392, 0.12, "triangle", 0, 0.2);
      tone(523.25, 0.12, "triangle", 0.1, 0.2);
      tone(783.99, 0.4, "sine", 0.2, 0.24);
    } else if (name === "tick") {
      tone(900, 0.04, "square", 0, 0.10);
    }
  } catch (e) {}
}

// ---------- WAIT / HOLD BACKGROUND MUSIC ----------
// While a clip or media file plays on the Big Screen, the hold music drops to a whisper.
let ducked = false;
const MUSIC_VOL = 0.45, DUCKED_VOL = 0.06;
export function duckMusic(on) {
  ducked = !!on;
  if (musicAudioEl) { try { musicAudioEl.volume = ducked ? DUCKED_VOL : MUSIC_VOL; } catch (e) {} }
}

export function stopMusic() {
  currentMusicType = null;
  if (musicLoopTimer) {
    clearInterval(musicLoopTimer);
    musicLoopTimer = null;
  }
  if (musicAudioEl) {
    try { musicAudioEl.pause(); musicAudioEl.currentTime = 0; } catch (e) {}
    musicAudioEl = null;
  }
}

export async function startMusic(type) {
  if (muted || musicMuted || !type) return;
  if (currentMusicType === type) return;
  stopMusic();
  currentMusicType = type;
  initAudio();

  // 1. If it's a general hold/draw/connections/trivia screen and a custom hold URL is set, play it
  if (customHoldMusicUrl && type !== "jeopardy" && type !== "sprint") {
    const audio = new Audio(customHoldMusicUrl);
    audio.loop = true;
    audio.volume = ducked ? DUCKED_VOL : MUSIC_VOL;
    try {
      await audio.play();
      if (currentMusicType !== type) { audio.pause(); return; }
      musicAudioEl = audio;
      return;
    } catch (e) {}
  }

  // 2. Check for theme-specific MP3 in /sounds/music-{type}.mp3
  const mp3 = await tryPlayMp3(`./sounds/music-${type}.mp3`, true, 0.45);
  if (mp3) {
    if (currentMusicType !== type) { mp3.pause(); return; }
    mp3.volume = ducked ? DUCKED_VOL : MUSIC_VOL;
    musicAudioEl = mp3;
    return;
  }

  // 3. Fallback: Synthesized background music tailored to the round!
  if (currentMusicType !== type) return;

  if (type === "jeopardy") {
    // Playful classic quiz-show "think" melody
    const melody = [
      392, 523.25, 392, 261.63,
      392, 523.25, 392, 0,
      392, 523.25, 392, 523.25,
      659.25, 0, 587.33, 523.25,
      493.88, 440, 392, 0
    ];
    let step = 0;
    const playStep = () => {
      if (currentMusicType !== "jeopardy" || muted || musicMuted || ducked) return;
      const note = melody[step % melody.length];
      if (note > 0) tone(note, 0.24, "triangle", 0, 0.11);
      step++;
    };
    playStep();
    musicLoopTimer = setInterval(playStep, 360);
  } else if (type === "sprint") {
    // Energetic, slightly anxious countdown beat
    const bass = [220, 220, 261.63, 293.66, 220, 220, 329.63, 293.66];
    let step = 0;
    const playStep = () => {
      if (currentMusicType !== "sprint" || muted || musicMuted || ducked) return;
      const f = bass[step % bass.length];
      tone(f, 0.11, "sawtooth", 0, 0.08);
      if (step % 2 === 0) tone(880, 0.04, "square", 0, 0.05);
      else tone(1174, 0.03, "triangle", 0, 0.04);
      step++;
    };
    playStep();
    musicLoopTimer = setInterval(playStep, 190);
  } else {
    // Chill, upbeat elevator/drawing/puzzle groove ("draw", "connections", "hold")
    const chords = [
      [261.63, 329.63, 392.00],
      [220.00, 261.63, 329.63],
      [174.61, 220.00, 261.63],
      [196.00, 246.94, 293.66]
    ];
    let step = 0;
    const playStep = () => {
      if (currentMusicType !== type || muted || musicMuted || ducked) return;
      const ch = chords[Math.floor(step / 4) % chords.length];
      const note = ch[step % 3];
      tone(note * 1.5, 0.28, "sine", 0, 0.07);
      if (step % 4 === 0) tone(ch[0] * 0.5, 0.5, "triangle", 0, 0.06);
      step++;
    };
    playStep();
    musicLoopTimer = setInterval(playStep, 420);
  }
}
