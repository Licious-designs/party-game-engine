// ==========================================================
// FINALE: podium + awards show
// The host steps through state.podiumStep. Every screen builds the same step
// list from the room data with buildFinale(), so host, Big Screen and phones
// always agree on what step N is:
//   drum → 3rd → 2nd → 1st → one step per award → wall (all awards)
// Host-made awards live in rooms/{code}/finale:
//   finale/custom/{0..2} = { icon, title, uid }   host's-pick awards
//   finale/boldWrong     = { uid, text }          host picks from the 0-point answers
// ==========================================================

import { avatarHtml } from "./avatars.js";

export const MAX_CUSTOM_AWARDS = 3;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : (many || one + "s")}`;

// Top scorer in a {uid: count} map, ignoring players who left. On a tie the
// player with the lower game score wins, so awards spread beyond the podium.
function topOf(map, playersObj) {
  const sc = (u) => Number(playersObj[u].score) || 0;
  return Object.entries(map).filter(([u]) => playersObj[u]).sort((a, b) => b[1] - a[1] || sc(a[0]) - sc(b[0]))[0] || null;
}

function logEntries(val) {
  return Object.entries(val.scoreLog || {}).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([, e]) => e).filter(e => e && e.uid);
}

// Automatic awards. Each one is skipped when nobody qualifies.
export function computeAwards(val) {
  const playersObj = val.players || {};
  const awards = [];

  const artist = {};
  Object.values(val.drawings || {}).forEach(d => {
    if (!d || !d.artistUid) return;
    const right = Object.values(d.guesses || {}).filter(g => g && g.correct).length;
    if (right > 0) artist[d.artistUid] = (artist[d.artistUid] || 0) + right;
  });
  const a1 = topOf(artist, playersObj);
  if (a1) awards.push({ id: "artist", icon: "🎨", title: "Best Artist", uid: a1[0], detail: `${plural(a1[1], "correct guess", "correct guesses")} on their drawings` });

  const trivia = {};
  Object.values(val.answers || {}).forEach(items => {
    Object.entries(items || {}).forEach(([iid, userMap]) => {
      if (iid === "final") return;
      Object.entries(userMap || {}).forEach(([uid, ans]) => {
        if (ans && (ans.gradeStatus === "auto" || ans.gradeStatus === "full")) trivia[uid] = (trivia[uid] || 0) + 1;
      });
    });
  });
  const t1 = topOf(trivia, playersObj);
  if (t1) awards.push({ id: "trivia", icon: "🧠", title: "Trivia Sharpshooter", uid: t1[0], detail: `${plural(t1[1], "answer")} nailed` });

  const buzz = {};
  Object.values(val.buzzes || {}).forEach(clueBuzzes => {
    const first = Object.entries(clueBuzzes || {}).filter(([, b]) => b && b.serverTime).sort((a, b) => a[1].serverTime - b[1].serverTime)[0];
    if (first) buzz[first[0]] = (buzz[first[0]] || 0) + 1;
  });
  const b1 = topOf(buzz, playersObj);
  if (b1) awards.push({ id: "buzz", icon: "⚡", title: "Fastest Trigger Finger", uid: b1[0], detail: `First to buzz ${plural(b1[1], "time")}` });

  const conn = Object.entries(val.connections || {})
    .filter(([uid, c]) => playersObj[uid] && c && Array.isArray(c.foundGroups) && c.foundGroups.length > 0)
    .sort((a, b) => (b[1].foundGroups.length - a[1].foundGroups.length) || ((a[1].mistakes || 0) - (b[1].mistakes || 0)))[0];
  if (conn) awards.push({ id: "puzzle", icon: "🧩", title: "Puzzle Master", uid: conn[0], detail: `${plural(conn[1].foundGroups.length, "category", "categories")}, ${plural(conn[1].mistakes || 0, "mistake")}` });

  // Biggest Comeback: replay the score log and find who climbed the most
  // places from their lowest rank to where they finished.
  const log = logEntries(val).filter(e => playersObj[e.uid]);
  const uids = Object.keys(playersObj);
  // The first third of the game is ignored: everyone starts at 0, so early ranks mean little.
  if (uids.length >= 3 && log.length >= 6) {
    const settleAt = Math.floor(log.length / 3);
    const score = Object.fromEntries(uids.map(u => [u, 0]));
    const worst = Object.fromEntries(uids.map(u => [u, 1]));
    const rankOf = (u) => 1 + uids.filter(o => score[o] > score[u]).length;
    log.forEach((e, i) => {
      score[e.uid] += Number(e.delta) || 0;
      if (i >= settleAt) uids.forEach(u => { worst[u] = Math.max(worst[u], rankOf(u)); });
    });
    const finalRank = (u) => 1 + uids.filter(o => (Number(playersObj[o].score) || 0) > (Number(playersObj[u].score) || 0)).length;
    const best = uids.map(u => ({ u, from: worst[u], to: finalRank(u) })).map(r => ({ ...r, climb: r.from - r.to })).sort((a, b) => b.climb - a.climb || a.to - b.to)[0];
    if (best && best.climb >= 2) awards.push({ id: "comeback", icon: "📈", title: "Biggest Comeback", uid: best.u, detail: `Climbed from #${best.from} to #${best.to}` });
  }

  // Daily Double High Roller: the biggest winning wager (Daily Double or Final).
  let roller = null;
  log.forEach(e => {
    if (/^Daily Double · correct/.test(e.reason || "") && (Number(e.delta) || 0) > 0 && (!roller || e.delta > roller.amt)) roller = { uid: e.uid, amt: Number(e.delta), where: "a Daily Double" };
  });
  Object.values(val.answers || {}).forEach(items => {
    Object.entries((items && items.final) || {}).forEach(([uid, a]) => {
      const amt = Number(a && a.wager) || 0;
      if (playersObj[uid] && a && a.awarded > 0 && amt > 0 && (!roller || amt > roller.amt)) roller = { uid, amt, where: "Final Jeopardy" };
    });
  });
  if (roller) awards.push({ id: "roller", icon: "🎲", title: "High Roller", uid: roller.uid, detail: `Bet $${roller.amt} on ${roller.where} and won` });

  return awards;
}

// Answers that scored nothing: the host picks "Boldest Wrong Answer" from these.
export function zeroAnswers(val) {
  const playersObj = val.players || {};
  const out = [];
  Object.entries(val.answers || {}).forEach(([rid, items]) => {
    Object.entries(items || {}).forEach(([iid, userMap]) => {
      Object.entries(userMap || {}).forEach(([uid, a]) => {
        if (playersObj[uid] && a && a.graded && !(a.awarded > 0) && String(a.text || "").trim()) out.push({ uid, text: String(a.text).trim(), rid, iid });
      });
    });
  });
  return out;
}

export function hostAwards(val) {
  const playersObj = val.players || {};
  const f = val.finale || {};
  const out = [];
  const bw = f.boldWrong;
  if (bw && bw.uid && playersObj[bw.uid] && bw.text) out.push({ id: "bold", icon: "🙈", title: "Boldest Wrong Answer", uid: bw.uid, detail: `"${bw.text}"`, host: true });
  const custom = Array.isArray(f.custom) ? f.custom : Object.values(f.custom || {});
  custom.slice(0, MAX_CUSTOM_AWARDS).forEach((c, i) => {
    if (c && c.title && c.uid && playersObj[c.uid]) out.push({ id: `custom${i}`, icon: c.icon || "⭐", title: c.title, uid: c.uid, detail: "", host: true });
  });
  return out;
}

export function buildFinale(val) {
  const playersObj = val.players || {};
  const ranked = Object.entries(playersObj).map(([uid, p]) => ({ ...p, uid, score: Number(p.score) || 0 })).sort((a, b) => b.score - a.score);
  ranked.forEach(p => { p.rank = 1 + ranked.filter(o => o.score > p.score).length; });
  const podium = ranked.slice(0, 3);
  const awards = [...computeAwards(val), ...hostAwards(val)];
  const steps = [];
  if (ranked.length) {
    steps.push("drum");
    if (podium[2]) steps.push("p3");
    if (podium[1]) steps.push("p2");
    steps.push("p1");
    awards.forEach((_, i) => steps.push(`a${i}`));
  }
  steps.push("wall");
  return { ranked, podium, awards, steps };
}

export function stepAt(fin, state) {
  const i = Math.max(0, Math.min(Number(state.podiumStep) || 0, fin.steps.length - 1));
  return { index: i, step: fin.steps[i] };
}

export function stepLabel(fin, step) {
  if (step === "drum") return "Drumroll";
  if (step === "p3") return "3rd place";
  if (step === "p2") return "2nd place";
  if (step === "p1") return "1st place";
  if (step === "wall") return "Awards wall";
  const a = fin.awards[Number(step.slice(1))];
  return a ? `Award: ${a.title}` : step;
}

// ---------- Big Screen ----------
export function finaleScreenHtml(fin, idx, meta) {
  const step = fin.steps[idx];
  const shown = new Set(fin.steps.slice(0, idx + 1));
  const name = (p) => esc(p.name || "Player");

  if (step === "wall") {
    const top = fin.podium.map((p, i) => `<div class="wall-top r${i + 1}">${avatarHtml(p, p.uid, meta, i === 0 ? "lg" : "md", i === 0 ? "ring-gold" : "")}<b>${["🥇", "🥈", "🥉"][i]} ${name(p)}</b><small>${p.score} pts</small></div>`).join("");
    return `
      <div class="finale wall">
        <div class="kicker">Thanks for playing</div>
        <h1 class="display grad-text">Tonight's winners</h1>
        <div class="wall-podium">${top}</div>
        ${fin.awards.length ? `<div class="wall-grid">${fin.awards.map((a, i) => {
          const p = fin.ranked.find(r => r.uid === a.uid) || {};
          return `<div class="wall-award" style="animation-delay: ${0.15 + i * 0.08}s;"><div class="ai">${a.icon}</div><div class="at">${esc(a.title)}</div><div class="who">${avatarHtml(p, a.uid, meta, "sm")}${name(p)}</div>${a.detail ? `<small>${esc(a.detail)}</small>` : ""}</div>`;
        }).join("")}</div>` : ""}
      </div>`;
  }

  if (step && step[0] === "a") {
    const i = Number(step.slice(1));
    const a = fin.awards[i];
    const p = fin.ranked.find(r => r.uid === a.uid) || {};
    const prev = fin.awards.slice(0, i);
    return `
      <div class="finale award-step">
        <div class="kicker">Award ${i + 1} of ${fin.awards.length}</div>
        <div class="award-card">
          <div class="ai">${a.icon}</div>
          <div class="at">${esc(a.title)}</div>
          <div class="aw">${avatarHtml(p, a.uid, meta, "xl", "ring-gold")}<b class="display">${name(p)}</b></div>
          ${a.detail ? `<div class="ad">${esc(a.detail)}</div>` : ""}
          ${a.host ? `<span class="chip gold host-pick">⭐ Host's pick</span>` : ""}
        </div>
        ${prev.length ? `<div class="award-shelf">${prev.map(x => { const q = fin.ranked.find(r => r.uid === x.uid) || {}; return `<span>${x.icon} ${avatarHtml(q, x.uid, meta, "xs")} ${name(q)}</span>`; }).join("")}</div>` : ""}
      </div>`;
  }

  // Podium steps: columns stay veiled until their step.
  const col = (place, key, size) => {
    const p = fin.podium[place - 1];
    if (!p) return "";
    const open = shown.has(key);
    const fresh = step === key;
    return `
      <div class="podium-col podium-${place} ${open ? "open" : "veiled"} ${fresh ? "spotlight" : ""}">
        ${open ? `
          ${place === 1 ? `<div class="crown">👑</div>` : ""}
          ${avatarHtml(p, p.uid, meta, size, place === 1 ? "ring-gold" : "")}
          <div class="podium-name">${name(p)}</div>
          <div class="podium-score"><span ${fresh ? `data-count="${p.score}"` : ""}>${fresh ? 0 : p.score}</span> pts</div>` : `
          <div class="podium-mystery">?</div>`}
        <div class="podium-block">${open ? p.rank : place}</div>
      </div>`;
  };
  return `
    <div class="finale podium-step">
      <h1 class="display grad-text finale-title">${step === "drum" ? "And the winners are…" : "🏆 Final Podium 🏆"}</h1>
      <div class="podium-stage ${step === "drum" ? "drumming" : ""}">
        ${col(2, "p2", "xl")}${col(1, "p1", "xxl")}${col(3, "p3", "xl")}
      </div>
    </div>`;
}

// Animate [data-count] numbers from 0 up to their value.
export function runCountUps(root = document) {
  root.querySelectorAll("[data-count]").forEach(el => {
    const target = Number(el.dataset.count) || 0;
    el.removeAttribute("data-count");
    const t0 = performance.now(), dur = 1400;
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / dur);
      el.textContent = Math.round(target * (1 - Math.pow(1 - k, 3)));
      if (k < 1 && el.isConnected) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

export function stepSound(step) {
  if (step === "drum") return "drumroll";
  if (step === "p3" || step === "p2") return "reveal";
  if (step === "p1" || step === "wall") return "fanfare";
  return "envelope";
}

// ---------- Phone: personal end card ----------
export function finalePhoneHtml(val, fin, uid, meta) {
  const me = fin.ranked.find(r => r.uid === uid);
  if (!me) return `<div class="ph-card" style="text-align: center;"><b>Game over!</b><p class="muted small">Thanks for playing.</p></div>`;
  const mine = fin.awards.filter(a => a.uid === uid);
  const rounds = (val.cartridge && val.cartridge.rounds) || {};
  const best = logEntries(val).filter(e => e.uid === uid && (Number(e.delta) || 0) > 0 && !e.isUndo).sort((a, b) => b.delta - a.delta)[0];
  const medal = ["🥇", "🥈", "🥉"][me.rank - 1] || "🎉";
  const line = me.rank === 1 ? (fin.ranked.filter(r => r.rank === 1).length > 1 ? "Tied for the win!" : "You won the game!") : `You finished #${me.rank} of ${fin.ranked.length}`;
  return `
    <div class="ph-card end-card ${me.rank <= 3 ? `top r${me.rank}` : ""}">
      <div class="medal">${medal}</div>
      ${avatarHtml(me, uid, meta, "xl", me.rank === 1 ? "ring-gold" : "")}
      <h2 class="display">${esc(me.name || "Player")}</h2>
      <p><b>${line}</b></p>
      <div class="end-stats">
        <div><b>#${me.rank}</b><small>Final rank</small></div>
        <div><b>${me.score}</b><small>Points</small></div>
        <div><b>${mine.length}</b><small>${mine.length === 1 ? "Award" : "Awards"}</small></div>
      </div>
    </div>
    ${mine.length ? `<div class="ph-card"><p class="muted small" style="margin-bottom: 8px;">Your awards</p>${mine.map(a => `<div class="end-award"><span class="ai">${a.icon}</span><div><b>${esc(a.title)}</b>${a.detail ? `<small>${esc(a.detail)}</small>` : ""}</div></div>`).join("")}</div>` : ""}
    ${best ? `<div class="ph-card"><p class="muted small">Your best moment</p><b>+${best.delta}</b> ${rounds[best.roundId] ? `in ${esc(rounds[best.roundId].title)}` : ""} <span class="muted small">(${esc(best.reason || "")})</span></div>` : ""}`;
}
