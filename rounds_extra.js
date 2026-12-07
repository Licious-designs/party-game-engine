// ==========================================================
// SCAVENGER HUNT (SPRINT) + CHRISTMAS CONNECTIONS
// ==========================================================

const CONN_COLORS = {
  1: { bg: "#F2B93B", text: "#0E3B2B", label: "Easy" },
  2: { bg: "#2E9E6B", text: "#FFF4DC", label: "Medium" },
  3: { bg: "#3B82F6", text: "#FFFFFF", label: "Tricky" },
  4: { bg: "#9333EA", text: "#FFFFFF", label: "Devious" }
};

let screenTimerInterval = null;

function clearScreenTimer() {
  if (screenTimerInterval) clearInterval(screenTimerInterval);
  screenTimerInterval = null;
}

// ==========================================================
// PART A: SCAVENGER HUNT (PHYSICAL / VOTING SPRINT)
// ==========================================================

export function renderSprintHost(panel, roomCode, round, roundId, roomData, h) {
  const { db, ref, update, escapeHtml, adjustPlayerScore } = h;
  const state = roomData.state || {};
  const playersObj = roomData.players || {};
  const sprints = round.sprints || [{ prompt: "Bring back the most questionable giftable item in your house", seconds: 60 }];
  const votePoints = round.votePoints || [30, 20, 10];

  if (state.phase === "round_intro") {
    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div>
          <h3 style="color: var(--highlight);">🏃 ${escapeHtml(round.title)}</h3>
          <p class="muted">${sprints.length} lightning sprint(s) ready. Points by vote rank: ${votePoints.join(" / ")}.</p>
        </div>
        <button id="startSprintBtn" class="btn btn-success">Start Sprint 1 ▶</button>
      </div>
    `;
    document.getElementById("startSprintBtn").onclick = () => {
      const secs = sprints[0].seconds || 60;
      update(ref(db, `rooms/${roomCode}/state`), {
        phase: "sprint_timer",
        currentSprintIndex: 0,
        clockEndsAt: Date.now() + secs * 1000,
        sprintKey: `${roundId}_s0_${Date.now()}`,
        sprintResults: null
      });
    };
    return;
  }

  const idx = state.currentSprintIndex || 0;
  const sprint = sprints[idx] || sprints[0];
  const voteKey = state.sprintKey || `${roundId}_s${idx}`;
  const votesObj = (roomData.votes && roomData.votes[voteKey]) || {};
  const voteEntries = Object.entries(votesObj);
  const isLast = idx >= sprints.length - 1;

  if (state.phase === "sprint_timer") {
    const remaining = Math.max(0, Math.ceil(((state.clockEndsAt || 0) - Date.now()) / 1000));
    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px;">
        <div>
          <span class="tag">🏃 Sprint ${idx + 1} of ${sprints.length}</span>
          <h3 style="margin-top: 8px;">${escapeHtml(sprint.prompt)}</h3>
          <p class="muted" style="margin-top: 4px;">Timer: ~${remaining}s remaining (players are hunting!)</p>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button id="addSprintTimeBtn" class="btn btn-ghost btn-sm">+15s</button>
          <button id="openVotingBtn" class="btn btn-gold">🗳️ Open Phone Voting ▶</button>
        </div>
      </div>
    `;
    document.getElementById("addSprintTimeBtn").onclick = () => {
      const base = Math.max(Date.now(), state.clockEndsAt || Date.now());
      update(ref(db, `rooms/${roomCode}/state`), { clockEndsAt: base + 15000 });
    };
    document.getElementById("openVotingBtn").onclick = () => {
      update(ref(db, `rooms/${roomCode}/state`), { phase: "sprint_vote", clockEndsAt: 0 });
    };
    return;
  }

  if (state.phase === "sprint_vote") {
    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px;">
        <div>
          <span class="tag">🗳️ Voting Open — Sprint ${idx + 1} of ${sprints.length}</span>
          <h3 style="margin-top: 8px;">${escapeHtml(sprint.prompt)}</h3>
          <p class="muted" style="margin-top: 4px;">Votes received: <strong>${voteEntries.length} / ${Object.keys(playersObj).length}</strong></p>
        </div>
        <button id="tallyVotesBtn" class="btn btn-success">📣 Tally Votes & Award Points</button>
      </div>
    `;

    document.getElementById("tallyVotesBtn").onclick = async () => {
      const counts = {};
      Object.values(votesObj).forEach(v => {
        if (v && v.votedForUid) counts[v.votedForUid] = (counts[v.votedForUid] || 0) + 1;
      });

      const ranked = Object.entries(counts)
        .map(([uid, count]) => ({
          uid,
          name: (playersObj[uid] && playersObj[uid].name) || "Player",
          votes: count,
          awarded: 0
        }))
        .sort((a, b) => b.votes - a.votes);

      let rankIdx = 0;
      for (let i = 0; i < ranked.length; i++) {
        if (i > 0 && ranked[i].votes < ranked[i - 1].votes) rankIdx = i;
        const pts = votePoints[rankIdx] || 0;
        ranked[i].awarded = pts;
        if (pts > 0) await adjustPlayerScore(roomCode, ranked[i].uid, pts);
      }

      await update(ref(db, `rooms/${roomCode}/state`), {
        phase: "sprint_reveal",
        sprintResults: ranked
      });
    };
    return;
  }

  if (state.phase === "sprint_reveal") {
    const results = state.sprintResults || [];
    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 12px;">
        <div>
          <span class="tag tag-success">📣 Sprint ${idx + 1} Results</span>
          <h3 style="margin-top: 6px;">${escapeHtml(sprint.prompt)}</h3>
        </div>
        <div style="display: flex; gap: 8px;">
          ${!isLast ? `<button id="nextSprintBtn" class="btn btn-gold btn-sm">Start Sprint ${idx + 2} →</button>` : `<button id="finishSprintBtn" class="btn btn-gold btn-sm">Finish → Standings</button>`}
        </div>
      </div>
      ${results.length === 0 ? `<p class="muted">No votes were cast this sprint.</p>` : results.map((r, i) => `
        <div class="player-score-row">
          <strong>#${i + 1} ${escapeHtml(r.name)} (${r.votes} vote${r.votes === 1 ? "" : "s"})</strong>
          <span class="tag tag-success">+${r.awarded} pts</span>
        </div>
      `).join("")}
    `;

    const nextBtn = document.getElementById("nextSprintBtn");
    if (nextBtn) nextBtn.onclick = () => {
      const nextIdx = idx + 1;
      const secs = sprints[nextIdx].seconds || 60;
      update(ref(db, `rooms/${roomCode}/state`), {
        phase: "sprint_timer",
        currentSprintIndex: nextIdx,
        clockEndsAt: Date.now() + secs * 1000,
        sprintKey: `${roundId}_s${nextIdx}_${Date.now()}`,
        sprintResults: null
      });
    };

    const finBtn = document.getElementById("finishSprintBtn");
    if (finBtn) finBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "standings" });
  }
}

export function renderSprintScreen(appEl, round, roundId, val, lastKeyObj, h) {
  const { escapeHtml } = h;
  const state = val.state || {};
  const sprints = round.sprints || [];
  const idx = state.currentSprintIndex || 0;
  const sprint = sprints[idx] || { prompt: "Scavenger Hunt!" };
  const voteKey = state.sprintKey || `${roundId}_s${idx}`;
  const votesObj = (val.votes && val.votes[voteKey]) || {};
  const playersObj = val.players || {};

  if (state.phase === "sprint_timer") {
    const key = `stimer|${voteKey}|${state.clockEndsAt}`;
    if (key === lastKeyObj.val) return;
    lastKeyObj.val = key;
    clearScreenTimer();

    appEl.innerHTML = `
      <div class="round-banner" style="max-width: 900px;">
        <span class="tag" style="font-size: 1.05rem; padding: 6px 14px;">🏃 Sprint ${idx + 1} of ${sprints.length}</span>
        <h1 style="font-size: 2.9rem; margin: 20px 0;">${escapeHtml(sprint.prompt)}</h1>
        <div id="bigCountdown" class="countdown-clock">--</div>
        <p class="muted" style="font-size: 1.25rem; margin-top: 12px;">Grab your item and hold it up when time's up!</p>
      </div>
    `;

    const updateClock = () => {
      const el = document.getElementById("bigCountdown");
      if (!el) { clearScreenTimer(); return; }
      const rem = Math.max(0, Math.ceil(((state.clockEndsAt || 0) - Date.now()) / 1000));
      el.textContent = rem > 0 ? `${rem}s` : "TIME'S UP!";
      el.style.color = rem <= 10 ? "var(--accent)" : "var(--highlight)";
    };
    updateClock();
    screenTimerInterval = setInterval(updateClock, 250);
    return;
  }

  clearScreenTimer();

  if (state.phase === "sprint_vote") {
    const pillsHtml = Object.entries(playersObj).map(([uid, p]) => {
      const done = !!votesObj[uid];
      return `<div class="player-chip ${done ? "locked-in" : ""}">${done ? "✓" : "⏳"} ${escapeHtml(p.name)}</div>`;
    }).join("");

    const key = `svote|${voteKey}`;
    if (key === lastKeyObj.val) {
      const el = document.getElementById("screenVotePills");
      if (el) el.innerHTML = pillsHtml;
      return;
    }
    lastKeyObj.val = key;

    appEl.innerHTML = `
      <div class="round-banner">
        <span class="tag" style="font-size: 1.05rem; padding: 6px 14px;">🗳️ Time to Vote!</span>
        <h1 style="font-size: 2.8rem; margin: 18px 0;">${escapeHtml(sprint.prompt)}</h1>
        <p class="muted" style="font-size: 1.25rem;">Vote for the best entry on your phone:</p>
        <div id="screenVotePills" class="player-grid">${pillsHtml}</div>
      </div>
    `;
    return;
  }

  if (state.phase === "sprint_reveal") {
    const results = state.sprintResults || [];
    const key = `srev|${voteKey}|${JSON.stringify(results)}`;
    if (key === lastKeyObj.val) return;
    lastKeyObj.val = key;

    appEl.innerHTML = `
      <span class="tag tag-success" style="font-size: 1rem; padding: 6px 14px;">🏆 Sprint ${idx + 1} Winners</span>
      <h1 style="font-size: 2.6rem; color: var(--highlight); margin: 10px 0 18px;">${escapeHtml(sprint.prompt)}</h1>
      <div class="standings-list">
        ${results.length === 0 ? `<p class="muted">No votes recorded.</p>` : results.map((r, i) => `
          <div class="standing-row ${i === 0 ? "rank-1" : ""}" style="animation-delay: ${i * 0.08}s;">
            <span>#${i + 1} &nbsp; ${escapeHtml(r.name)} <span class="muted">(${r.votes} vote${r.votes === 1 ? "" : "s"})</span></span>
            <span style="color: var(--highlight);">+${r.awarded} pts</span>
          </div>
        `).join("")}
      </div>
    `;
  }
}

export function renderSprintPlayer(appEl, code, round, roundId, val, currentUser, me, h) {
  const { db, ref, set, serverTimestamp, escapeHtml } = h;
  const state = val.state || {};
  const sprints = round.sprints || [];
  const idx = state.currentSprintIndex || 0;
  const sprint = sprints[idx] || { prompt: "Scavenger Hunt!" };
  const voteKey = state.sprintKey || `${roundId}_s${idx}`;
  const playersObj = val.players || {};

  if (state.phase === "sprint_timer") {
    appEl.innerHTML = `
      <div style="max-width: 420px; width: 100%;" class="card">
        <span class="tag">🏃 Sprint ${idx + 1}</span>
        <h2 style="color: var(--highlight); margin: 14px 0;">${escapeHtml(sprint.prompt)}</h2>
        <p class="muted">Go find it! Watch the Big Screen for the timer.</p>
      </div>
    `;
    return;
  }

  if (state.phase === "sprint_vote") {
    const myVote = val.votes && val.votes[voteKey] && val.votes[voteKey][currentUser.uid];
    const others = Object.entries(playersObj).filter(([uid]) => uid !== currentUser.uid);

    appEl.innerHTML = `
      <div style="max-width: 440px; width: 100%;" class="card">
        <span class="tag">🗳️ Cast Your Vote</span>
        <h2 style="margin: 10px 0 14px;">Who had the best item?</h2>
        ${myVote ? `
          <div style="background: var(--bg); padding: 16px; border-radius: var(--radius); border: 2px solid var(--success);">
            <p class="muted">Vote locked in for:</p>
            <h3 style="color: var(--highlight); margin-top: 6px;">${escapeHtml(myVote.votedForName || "Player")}</h3>
          </div>
        ` : others.length === 0 ? `
          <p class="muted">No other players to vote for yet (you can't vote for yourself!). Open a 2nd browser tab to test voting.</p>
        ` : `
          <div style="display: flex; flex-direction: column; gap: 10px;">
            ${others.map(([uid, p]) => `
              <button class="btn btn-ghost vote-choice-btn" data-uid="${uid}" data-name="${escapeHtml(p.name)}" style="width: 100%; justify-content: space-between;">
                <span>${escapeHtml(p.name)}</span>
                <span style="color: var(--highlight);">Vote →</span>
              </button>
            `).join("")}
          </div>
        `}
      </div>
    `;

    appEl.querySelectorAll(".vote-choice-btn").forEach(btn => {
      btn.onclick = async () => {
        btn.disabled = true;
        await set(ref(db, `rooms/${code}/votes/${voteKey}/${currentUser.uid}`), {
          votedForUid: btn.dataset.uid,
          votedForName: btn.dataset.name,
          voterName: me.name,
          votedAt: serverTimestamp()
        });
      };
    });
  }
}

// ==========================================================
// PART B: CHRISTMAS CONNECTIONS (4x4 AUTO-SCORED)
// ==========================================================

export function renderConnectionsHost(panel, roomCode, round, roundId, roomData, h) {
  const { db, ref, update, escapeHtml, adjustPlayerScore } = h;
  const state = roomData.state || {};
  const playersObj = roomData.players || {};
  const groups = round.groups || [];
  const totalGroups = groups.length;
  const mistakesAllowed = round.mistakesAllowed || 4;

  if (state.phase === "round_intro") {
    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div>
          <h3 style="color: var(--highlight);">🧩 ${escapeHtml(round.title)}</h3>
          <p class="muted">${totalGroups} hidden categories (${totalGroups * 4} tiles). Fully auto-scored — enjoy a short host break!</p>
        </div>
        <button id="startConnBtn" class="btn btn-success" ${totalGroups === 0 ? "disabled" : ""}>Start Connections ▶</button>
      </div>
    `;
    const btn = document.getElementById("startConnBtn");
    if (btn) {
      btn.onclick = () => {
        const allItems = [];
        groups.forEach((g, gIdx) => {
          (g.items || []).forEach(word => allItems.push({ word, groupIdx: gIdx }));
        });
        const shuffled = allItems.sort(() => Math.random() - 0.5).map(x => x.word);
        update(ref(db, `rooms/${roomCode}/state`), {
          phase: "connections_play",
          connectionsKey: `${roundId}_${Date.now()}`,
          connectionsBoard: shuffled,
          connectionsScored: false,
          connectionsSummary: null
        });
      };
    }
    return;
  }

  const connKey = state.connectionsKey || roundId;
  const connData = roomData.connections || {};
  const playerEntries = Object.entries(playersObj);
  const finishedCount = playerEntries.filter(([uid]) => {
    const c = connData[uid];
    return c && c.key === connKey && c.finished;
  }).length;

  if (state.phase === "connections_play") {
    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 14px;">
        <div>
          <span class="tag">🧩 Connections Live</span>
          <h3 style="margin-top: 6px;">Players Solving (${finishedCount} / ${playerEntries.length} finished)</h3>
          <p class="muted">Scoring: 15 pts/group + 15 pts solve bonus + 10 pts zero-mistake bonus.</p>
        </div>
        <button id="endConnBtn" class="btn btn-gold">📣 End, Auto-Score & Reveal</button>
      </div>
      <div class="player-grid" style="justify-content: flex-start;">
        ${playerEntries.map(([uid, p]) => {
          const c = connData[uid] && connData[uid].key === connKey ? connData[uid] : { foundGroups: [], mistakes: 0, finished: false, won: false };
          const found = (c.foundGroups || []).length;
          return `
            <div class="player-chip ${c.won ? "locked-in" : ""}">
              ${escapeHtml(p.name)} — ${found}/${totalGroups} ${c.won ? "✅" : c.finished ? "💀" : `(${mistakesAllowed - (c.mistakes || 0)}❤)`}
            </div>
          `;
        }).join("")}
      </div>
    `;

    document.getElementById("endConnBtn").onclick = async () => {
      if (state.connectionsScored) return;
      const summary = [];
      for (const [uid, p] of playerEntries) {
        const c = connData[uid] && connData[uid].key === connKey ? connData[uid] : { foundGroups: [], mistakes: 0, won: false };
        const foundCount = (c.foundGroups || []).length;
        let pts = foundCount * 15;
        if (foundCount === totalGroups && totalGroups > 0) {
          pts += 15;
          if ((c.mistakes || 0) === 0) pts += 10;
        }
        if (pts > 0) await adjustPlayerScore(roomCode, uid, pts);
        summary.push({ uid, name: p.name, foundCount, mistakes: c.mistakes || 0, pts });
      }
      summary.sort((a, b) => b.pts - a.pts);

      await update(ref(db, `rooms/${roomCode}/state`), {
        phase: "connections_reveal",
        connectionsScored: true,
        connectionsSummary: summary
      });
    };
    return;
  }

  if (state.phase === "connections_reveal") {
    const summary = state.connectionsSummary || [];
    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 12px;">
        <h3 style="color: var(--highlight);">🧩 Connections Scored & Revealed!</h3>
        <button id="finishConnBtn" class="btn btn-gold btn-sm">Finish → Standings</button>
      </div>
      ${summary.map(s => `
        <div class="player-score-row">
          <span><strong>${escapeHtml(s.name)}</strong> — ${s.foundCount}/${totalGroups} groups (${s.mistakes} mistakes)</span>
          <span class="tag tag-success">+${s.pts} pts</span>
        </div>
      `).join("")}
    `;
    document.getElementById("finishConnBtn").onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "standings" });
  }
}

export function renderConnectionsScreen(appEl, round, roundId, val, lastKeyObj, h) {
  const { escapeHtml } = h;
  const state = val.state || {};
  const playersObj = val.players || {};
  const connData = val.connections || {};
  const connKey = state.connectionsKey || roundId;
  const groups = round.groups || [];
  const mistakesAllowed = round.mistakesAllowed || 4;

  if (state.phase === "connections_play") {
    const progressList = Object.entries(playersObj).map(([uid, p]) => {
      const c = connData[uid] && connData[uid].key === connKey ? connData[uid] : { foundGroups: [], mistakes: 0, finished: false, won: false };
      return { name: p.name, found: c.foundGroups || [], mistakes: c.mistakes || 0, finished: !!c.finished, won: !!c.won };
    });

    const key = `cp|${connKey}|${JSON.stringify(progressList)}`;
    if (key === lastKeyObj.val) return;
    lastKeyObj.val = key;

    appEl.innerHTML = `
      <h1 style="font-size: 2.8rem; color: var(--highlight);">🧩 ${escapeHtml(round.title)}</h1>
      <p class="muted" style="font-size: 1.25rem; margin-bottom: 18px;">Solve the 4×4 grid on your phone! Live Progress:</p>
      <div class="reveal-grid" style="max-width: 960px;">
        ${progressList.map(p => `
          <div class="reveal-card ${p.won ? "correct" : ""}">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
              <strong style="font-size: 1.25rem;">${escapeHtml(p.name)}</strong>
              <span class="tag ${p.won ? "tag-success" : p.finished ? "tag-spicy" : ""}">${p.won ? "SOLVED!" : p.finished ? "OUT" : `${mistakesAllowed - p.mistakes} ❤ left`}</span>
            </div>
            <div style="display: flex; gap: 8px;">
              ${groups.map((g, gIdx) => {
                const solved = p.found.includes(gIdx);
                const col = CONN_COLORS[g.difficulty || (gIdx + 1)] || CONN_COLORS[1];
                return `<div style="flex: 1; height: 18px; border-radius: 6px; background: ${solved ? col.bg : "var(--bg)"}; border: 2px solid var(--tile);"></div>`;
              }).join("")}
            </div>
          </div>
        `).join("")}
      </div>
    `;
    return;
  }

  if (state.phase === "connections_reveal") {
    const key = `cr|${connKey}`;
    if (key === lastKeyObj.val) return;
    lastKeyObj.val = key;

    appEl.innerHTML = `
      <h1 style="font-size: 2.8rem; color: var(--highlight); margin-bottom: 14px;">🧩 ${escapeHtml(round.title)} — Answers</h1>
      <div style="display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 780px;">
        ${groups.map((g, gIdx) => {
          const col = CONN_COLORS[g.difficulty || (gIdx + 1)] || CONN_COLORS[1];
          return `
            <div class="conn-solved-banner" style="background: ${col.bg}; color: ${col.text}; padding: 18px 22px;">
              <div style="font-size: 1.35rem; font-weight: 800; text-transform: uppercase;">${escapeHtml(g.name)}</div>
              <div style="font-size: 1.15rem; margin-top: 4px; opacity: 0.92;">${(g.items || []).map(escapeHtml).join("  •  ")}</div>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }
}

let connSelected = [];
let connFeedback = "";
let connActiveKey = "";

export function renderConnectionsPlayer(appEl, code, round, roundId, val, currentUser, me, h) {
  const { db, ref, set, serverTimestamp, escapeHtml } = h;
  const state = val.state || {};
  const groups = round.groups || [];
  const mistakesAllowed = round.mistakesAllowed || 4;
  const connKey = state.connectionsKey || roundId;
  const boardWords = state.connectionsBoard || [];

  if (connActiveKey !== connKey) {
    connActiveKey = connKey;
    connSelected = [];
    connFeedback = "";
  }

  const saved = val.connections && val.connections[currentUser.uid] && val.connections[currentUser.uid].key === connKey
    ? val.connections[currentUser.uid]
    : { key: connKey, foundGroups: [], mistakes: 0, finished: false, won: false };

  const foundGroups = saved.foundGroups || [];
  const mistakes = saved.mistakes || 0;
  const solvedWords = new Set();
  foundGroups.forEach(gIdx => {
    const g = groups[gIdx];
    if (g && g.items) g.items.forEach(w => solvedWords.add(w));
  });

  const remainingWords = boardWords.filter(w => !solvedWords.has(w));
  connSelected = connSelected.filter(w => remainingWords.includes(w));

  function drawPhoneUi() {
    if (saved.finished) {
      appEl.innerHTML = `
        <div style="max-width: 440px; width: 100%;" class="card">
          <span class="tag ${saved.won ? "tag-success" : "tag-spicy"}">${saved.won ? "🎉 Puzzle Solved!" : "💀 Out of Mistakes"}</span>
          <h2 style="color: var(--highlight); margin: 12px 0;">${foundGroups.length} / ${groups.length} Categories Found</h2>
          <p class="muted" style="margin-bottom: 14px;">Sit tight while everyone else finishes — answers reveal on the Big Screen!</p>
          <div style="display: flex; flex-direction: column; gap: 8px;">
            ${foundGroups.map(gIdx => {
              const g = groups[gIdx];
              const col = CONN_COLORS[g.difficulty || (gIdx + 1)] || CONN_COLORS[1];
              return `<div class="conn-solved-banner" style="background: ${col.bg}; color: ${col.text};"><strong>${escapeHtml(g.name)}</strong><div style="font-size: 0.85rem;">${g.items.map(escapeHtml).join(", ")}</div></div>`;
            }).join("")}
          </div>
        </div>
      `;
      return;
    }

    const hearts = "❤️".repeat(Math.max(0, mistakesAllowed - mistakes)) + "🖤".repeat(mistakes);

    appEl.innerHTML = `
      <div style="max-width: 480px; width: 100%;" class="card" style="padding: 16px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <span class="tag">🧩 Connections</span>
          <span style="font-size: 0.95rem;">${hearts}</span>
        </div>

        ${connFeedback ? `<div style="background: var(--bg); border: 2px solid var(--highlight); color: var(--highlight); padding: 8px; border-radius: 8px; font-weight: 700; margin-bottom: 10px;">${escapeHtml(connFeedback)}</div>` : ""}

        <div style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px;">
          ${foundGroups.map(gIdx => {
            const g = groups[gIdx];
            const col = CONN_COLORS[g.difficulty || (gIdx + 1)] || CONN_COLORS[1];
            return `
              <div class="conn-solved-banner" style="background: ${col.bg}; color: ${col.text};">
                <div style="font-weight: 800; text-transform: uppercase; font-size: 0.9rem;">${escapeHtml(g.name)}</div>
                <div style="font-size: 0.85rem;">${g.items.map(escapeHtml).join(", ")}</div>
              </div>
            `;
          }).join("")}
        </div>

        <div class="conn-grid">
          ${remainingWords.map(w => `
            <button class="conn-tile ${connSelected.includes(w) ? "selected" : ""}" data-word="${escapeHtml(w)}">${escapeHtml(w)}</button>
          `).join("")}
        </div>

        <div style="display: flex; gap: 10px; margin-top: 14px;">
          <button id="connClearBtn" class="btn btn-ghost btn-sm" style="flex: 1;">Deselect</button>
          <button id="connSubmitBtn" class="btn btn-gold btn-sm" style="flex: 2;" ${connSelected.length !== 4 ? "disabled" : ""}>Submit (${connSelected.length}/4)</button>
        </div>
      </div>
    `;

    appEl.querySelectorAll(".conn-tile").forEach(btn => {
      btn.onclick = () => {
        const w = btn.dataset.word;
        if (connSelected.includes(w)) {
          connSelected = connSelected.filter(x => x !== w);
        } else if (connSelected.length < 4) {
          connSelected.push(w);
        }
        connFeedback = "";
        drawPhoneUi();
      };
    });

    document.getElementById("connClearBtn").onclick = () => {
      connSelected = [];
      connFeedback = "";
      drawPhoneUi();
    };

    const subBtn = document.getElementById("connSubmitBtn");
    if (subBtn) {
      subBtn.onclick = async () => {
        if (connSelected.length !== 4) return;
        subBtn.disabled = true;

        let matchedIdx = -1;
        let oneAway = false;
        groups.forEach((g, gIdx) => {
          if (foundGroups.includes(gIdx)) return;
          const overlap = connSelected.filter(w => (g.items || []).includes(w)).length;
          if (overlap === 4) matchedIdx = gIdx;
          else if (overlap === 3) oneAway = true;
        });

        let nextFound = [...foundGroups];
        let nextMistakes = mistakes;

        if (matchedIdx !== -1) {
          nextFound.push(matchedIdx);
          connSelected = [];
          connFeedback = `✅ Found: ${groups[matchedIdx].name}!`;
        } else {
          nextMistakes += 1;
          connFeedback = oneAway ? "🔥 One away!" : "❌ Not a group — try again!";
        }

        const won = nextFound.length === groups.length;
        const finished = won || nextMistakes >= mistakesAllowed;

        await set(ref(db, `rooms/${code}/connections/${currentUser.uid}`), {
          key: connKey,
          foundGroups: nextFound,
          mistakes: nextMistakes,
          won,
          finished,
          updatedAt: serverTimestamp()
        });
      };
    }
  }

  drawPhoneUi();
}
