// ==========================================================
// THEMED BACKGROUND EFFECTS (Big Screen only)
// The active theme picks one via the CSS variable --fx:
// snow | sparkle | bulbs | neon | embers | bubbles | none
// Respects the viewer's "reduce motion" setting.
// ==========================================================

let canvas = null;
let animId = null;
let currentKind = null;

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function stopFx() {
  if (animId) cancelAnimationFrame(animId);
  animId = null;
  currentKind = null;
  if (canvas) { canvas.remove(); canvas = null; }
  window.removeEventListener("resize", resize);
}

function resize() {
  if (!canvas) return;
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

// Call after the theme CSS changes; restarts only if the effect type changed.
export function syncFx() {
  const kind = (cssVar("--fx") || "none").replace(/["']/g, "");
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || kind === "none") { stopFx(); return; }
  if (kind === currentKind && canvas) return;
  stopFx();
  currentKind = kind;

  canvas = document.createElement("canvas");
  canvas.id = "fx-canvas";
  document.body.prepend(canvas);
  resize();
  window.addEventListener("resize", resize);
  const ctx = canvas.getContext("2d");

  const gold = cssVar("--highlight") || "#F4C35A";
  const a1 = cssVar("--accent") || "#E0303F";
  const a2 = cssVar("--accent-2") || "#12895C";
  const W = () => canvas.width;
  const H = () => canvas.height;

  const counts = { snow: 110, sparkle: 80, neon: 28, bulbs: 18, embers: 60, bubbles: 30 };
  const parts = Array.from({ length: counts[kind] || 40 }, (_, i) => ({
    x: Math.random() * W(),
    y: Math.random() * H(),
    r: kind === "snow" ? 1 + Math.random() * 3
      : kind === "neon" ? 8 + Math.random() * 18
      : kind === "bulbs" ? 80 + Math.random() * 160
      : kind === "bubbles" ? 6 + Math.random() * 22
      : 1 + Math.random() * 2.2,
    v: kind === "snow" ? 0.3 + Math.random() * 1.1 : 0.15 + Math.random() * 0.45,
    ph: Math.random() * Math.PI * 2,
    sw: Math.random() * 0.7,
    c: [gold, a1, a2][i % 3]
  }));

  const loop = (t) => {
    ctx.clearRect(0, 0, W(), H());
    for (const p of parts) {
      if (kind === "snow") {
        p.y += p.v; p.x += Math.sin(t / 1500 + p.ph) * p.sw;
        if (p.y > H() + 5) { p.y = -5; p.x = Math.random() * W(); }
        ctx.globalAlpha = 0.55; ctx.fillStyle = "#FFFFFF";
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      } else if (kind === "sparkle") {
        p.y -= p.v * 0.5;
        if (p.y < -5) { p.y = H() + 5; p.x = Math.random() * W(); }
        const a = (Math.sin(t / 600 + p.ph) + 1) / 2;
        ctx.globalAlpha = a * 0.8; ctx.fillStyle = gold;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.6 + a), 0, Math.PI * 2); ctx.fill();
      } else if (kind === "neon") {
        p.y -= p.v; p.x += Math.sin(t / 2000 + p.ph) * 0.3;
        if (p.y < -40) { p.y = H() + 40; p.x = Math.random() * W(); }
        ctx.globalAlpha = 0.28; ctx.strokeStyle = p.c === gold ? a2 : p.c; ctx.lineWidth = 1.5;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(t / 3000 + p.ph);
        ctx.strokeRect(-p.r / 2, -p.r / 2, p.r, p.r); ctx.restore();
      } else if (kind === "bulbs") {
        const a = (Math.sin(t / 1400 + p.ph) + 1) / 2;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        g.addColorStop(0, p.c); g.addColorStop(1, "transparent");
        ctx.globalAlpha = 0.07 + a * 0.1; ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      } else if (kind === "embers") {
        p.y -= p.v * 1.4; p.x += Math.sin(t / 900 + p.ph) * 0.6;
        if (p.y < -5) { p.y = H() + 5; p.x = Math.random() * W(); }
        const a = (Math.sin(t / 300 + p.ph) + 1) / 2;
        ctx.globalAlpha = 0.35 + a * 0.5; ctx.fillStyle = a1;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      } else if (kind === "bubbles") {
        p.y -= p.v; p.x += Math.sin(t / 1800 + p.ph) * 0.5;
        if (p.y < -30) { p.y = H() + 30; p.x = Math.random() * W(); }
        ctx.globalAlpha = 0.22; ctx.strokeStyle = p.c; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    animId = requestAnimationFrame(loop);
  };
  animId = requestAnimationFrame(loop);
}
