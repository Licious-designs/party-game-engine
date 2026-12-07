// ==========================================================
// DRAW & GUESS ENGINE (With Timer, Lock-In Pills & Phone Preview)
// ==========================================================

let hostGradingIdx = null;
let drawClockInterval = null;

function clearDrawClock() {
  if (drawClockInterval) clearInterval(drawClockInterval);
  drawClockInterval = null;
}

export function renderDrawHost(panel, roomCode, round, roundId, roomData, h) {
  const { db, ref, update, remove, escapeHtml, normalizeAnswer, adjustPlayerScore } = h;
  const state = roomData.state || {};
  const playersObj = roomData.players || {};
  const drawingsObj = roomData.drawings || {};
  const prompts = round.prompts || [
    "Santa stuck in a chimney", "Angry Gingerbread Man", "Rudolph with a cold",
    "Elf on a Shelf", "Snowman melting", "Ugly Christmas Sweater",
    "Reindeer on strike", "Grinch stealing a tree", "Fruitcake", "Krampus",
    "Nutcracker", "Mistletoe"
  ];
  const guesserPts = round.guesserPoints || 10;
  const artistPts = round.pointsPerCorrectGuess || 10;
  const drawSecs = round.drawSeconds || 90;

  // 1. ROUND INTRO
  if (state.phase === "round_intro") {
    hostGradingIdx = null;
    const playerCount = Object.keys(playersObj).length;
    const notEnoughPrompts = prompts.length < playerCount;

    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div>
          <h3 style="color: var(--highlight);">🎨 ${escapeHtml(round.title)}</h3>
          <p class="muted">${prompts.length} unique prompts ready for ${playerCount} player(s). Default draw timer: ${drawSecs}s.</p>
          ${notEnoughPrompts ? `<p class="error-msg" style="margin-top: 8px;">Heads up: You have ${playerCount} players but only ${prompts.length} prompts, so some will repeat.</p>` : ""}
        </div>
        <button id="startDrawingBtn" class="btn btn-success" ${playerCount === 0 ? "disabled" : ""}>Start Drawing Phase ▶</button>
      </div>
    `;
    const btn = document.getElementById("startDrawingBtn");
    if (btn) {
      btn.onclick = async () => {
        const shuffled = [...prompts].sort(() => Math.random() - 0.5);
        const assignments = {};
        const uids = Object.keys(playersObj);
        for (let i = 0; i < uids.length; i++) {
          assignments[uids[i]] = shuffled[i % shuffled.length];
          try { await remove(ref(db, `rooms/${roomCode}/drawings/${roundId}_${uids[i]}`)); } catch (e) {}
        }
        await update(ref(db, `rooms/${roomCode}/state`), {
          phase: "draw_canvas",
          drawAssignments: assignments,
          drawQueue: [],
          currentDrawIndex: 0,
          clockEndsAt: Date.now() + drawSecs * 1000,
          acceptingAnswers: true
        });
      };
    }
    return;
  }

  // 2. DRAWING PHASE
  if (state.phase === "draw_canvas") {
    const assignments = state.drawAssignments || {};
    const uids = Object.keys(assignments);
    const submittedIds = uids
      .map(uid => `${roundId}_${uid}`)
      .filter(id => drawingsObj[id] && drawingsObj[id].imageDataUrl);
    const rem = state.clockEndsAt ? Math.max(0, Math.ceil((state.clockEndsAt - Date.now()) / 1000)) : 0;

    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 14px;">
        <div>
          <span class="tag">🎨 Drawing Phase</span>
          ${state.clockEndsAt ? `<span class="tag" style="margin-left: 6px;">⏱ ~${rem}s left</span>` : ""}
          <h3 style="margin-top: 6px;">Artists at Work (${submittedIds.length} / ${uids.length} submitted)</h3>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button id="addDrawTimeBtn" class="btn btn-ghost btn-sm">+15s</button>
          <button id="startGuessingBtn" class="btn btn-gold" ${submittedIds.length === 0 ? "disabled" : ""}>
            Start Guessing Phase (${submittedIds.length}) ▶
          </button>
        </div>
      </div>
      <div class="player-grid" style="justify-content: flex-start;">
        ${uids.map(uid => {
          const name = (playersObj[uid] && playersObj[uid].name) || "Player";
          const done = !!(drawingsObj[`${roundId}_${uid}`] && drawingsObj[`${roundId}_${uid}`].imageDataUrl);
          return `<div class="player-chip ${done ? "locked-in" : ""}">${done ? "✓" : "✏️"} ${escapeHtml(name)}</div>`;
        }).join("")}
      </div>
    `;

    document.getElementById("addDrawTimeBtn").onclick = () => {
      const base = Math.max(Date.now(), state.clockEndsAt || Date.now());
      update(ref(db, `rooms/${roomCode}/state`), { clockEndsAt: base + 15000 });
    };

    const guessBtn = document.getElementById("startGuessingBtn");
    if (guessBtn) {
      guessBtn.onclick = () => {
        hostGradingIdx = 0;
        update(ref(db, `rooms/${roomCode}/state`), {
          phase: "draw_guess",
          drawQueue: submittedIds,
          currentDrawIndex: 0,
          clockEndsAt: 0,
          acceptingAnswers: true
        });
      };
    }
    return;
  }

  // 3. GUESSING & BACKGROUND SCORING + GRAND REVEAL
  if (state.phase === "draw_guess" || state.phase === "draw_reveal") {
    const queue = state.drawQueue || [];
    const liveIdx = state.currentDrawIndex || 0;
    if (hostGradingIdx === null || hostGradingIdx >= queue.length) hostGradingIdx = liveIdx;

    async function setGuessCorrect(itemId, drawing, guesserUid, isCorrect, statusLabel) {
      const gRef = ref(db, `rooms/${roomCode}/drawings/${itemId}/guesses/${guesserUid}`);
      const prev = (drawing.guesses && drawing.guesses[guesserUid]) || {};
      const wasCorrect = !!prev.correct;
      await update(gRef, { graded: true, correct: isCorrect, gradeStatus: statusLabel });
      if (isCorrect && !wasCorrect) {
        await adjustPlayerScore(roomCode, guesserUid, guesserPts);
        await adjustPlayerScore(roomCode, drawing.artistUid, artistPts);
      } else if (!isCorrect && wasCorrect) {
        await adjustPlayerScore(roomCode, guesserUid, -guesserPts);
        await adjustPlayerScore(roomCode, drawing.artistUid, -artistPts);
      }
    }

    queue.forEach((qid) => {
      const d = drawingsObj[qid];
      if (!d || !d.guesses) return;
      const normPrompt = normalizeAnswer(d.prompt);
      Object.entries(d.guesses).forEach(([uid, g]) => {
        if (!g.graded && normalizeAnswer(g.text) === normPrompt) {
          setGuessCorrect(qid, d, uid, true, "auto");
        }
      });
    });

    const gradingItemId = queue[hostGradingIdx];
    const gradingDrawing = drawingsObj[gradingItemId];
    const guessEntries = gradingDrawing && gradingDrawing.guesses ? Object.entries(gradingDrawing.guesses) : [];
    const isLastLive = liveIdx >= queue.length - 1;

    const tabsHtml = queue.map((qid, i) => {
      const d = drawingsObj[qid];
      const ungradedCount = d && d.guesses ? Object.values(d.guesses).filter(g => !g.graded).length : 0;
      const isSelected = i === hostGradingIdx;
      const isLive = state.phase === "draw_guess" && i === liveIdx;
      return `
        <button class="btn btn-sm ${isSelected ? "btn-gold" : "btn-ghost"} grade-tab-btn" data-idx="${i}">
          #${i + 1}${isLive ? " (LIVE)" : ""}${ungradedCount > 0 ? ` • ${ungradedCount} left` : " ✓"}
        </button>
      `;
    }).join("");

    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; padding-bottom: 12px; border-bottom: 2px solid var(--tile); margin-bottom: 14px;">
        <div>
          <span class="tag">${state.phase === "draw_reveal" ? "📣 Grand Reveal Active" : `📺 On Big Screen: Drawing #${liveIdx + 1} of ${queue.length}`}</span>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          ${state.phase === "draw_guess" && !isLastLive ? `<button id="nextDrawBtn" class="btn btn-gold btn-sm">Next Drawing on Screen →</button>` : ""}
          ${state.phase === "draw_guess" ? `<button id="revealAllBtn" class="btn btn-success btn-sm">📣 Grand Reveal All</button>` : ""}
          <button id="finishDrawBtn" class="btn btn-ghost btn-sm">Finish → Standings</button>
        </div>
      </div>

      <div style="margin-bottom: 14px;">
        <p class="muted" style="margin-bottom: 6px;">Select a drawing to grade in the background:</p>
        <div style="display: flex; gap: 6px; flex-wrap: wrap;">${tabsHtml}</div>
      </div>

      ${gradingDrawing ? `
        <div style="display: flex; gap: 14px; align-items: center; margin-bottom: 12px;">
          <img src="${gradingDrawing.imageDataUrl}" alt="Drawing" style="width: 84px; height: 84px; object-fit: contain; background: #fff; border-radius: 8px; border: 2px solid var(--tile);" />
          <div>
            <h3>#${hostGradingIdx + 1} Prompt: <span style="color: var(--highlight);">${escapeHtml(gradingDrawing.prompt)}</span></h3>
            <p class="muted">Artist: <strong>${escapeHtml(gradingDrawing.artistName)}</strong> (+${artistPts} pts per right guess)</p>
          </div>
        </div>

        ${guessEntries.length === 0 ? `<p class="muted">No guesses submitted for Drawing #${hostGradingIdx + 1} yet.</p>` : guessEntries.map(([uid, g]) => {
          const pName = (playersObj[uid] && playersObj[uid].name) || "Player";
          const cls = g.correct ? "graded-full" : g.graded ? "graded-zero" : "";
          const badge = g.gradeStatus === "auto" ? `<span class="tag tag-success">Auto-Match +${guesserPts}</span>`
            : g.correct ? `<span class="tag tag-success">Correct +${guesserPts}</span>`
            : g.graded ? `<span class="tag">0 pts</span>`
            : `<span class="tag tag-spicy">Needs Review</span>`;
          return `
            <div class="review-row ${cls}">
              <div>
                <strong>${escapeHtml(pName)}</strong> ${badge}
                <div style="font-size: 1.15rem; margin-top: 4px;">"${escapeHtml(g.text)}"</div>
              </div>
              <div style="display: flex; gap: 6px;">
                <button class="btn btn-success btn-sm dg-grade" data-uid="${uid}" data-ok="1">✓ Correct</button>
                <button class="btn btn-ghost btn-sm dg-grade" data-uid="${uid}" data-ok="0">✕ Wrong</button>
              </div>
            </div>
          `;
        }).join("")}
      ` : ""}
    `;

    panel.querySelectorAll(".grade-tab-btn").forEach(btn => {
      btn.onclick = () => {
        hostGradingIdx = Number(btn.dataset.idx);
        renderDrawHost(panel, roomCode, round, roundId, roomData, h);
      };
    });

    const nextBtn = document.getElementById("nextDrawBtn");
    if (nextBtn) nextBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), {
      phase: "draw_guess",
      currentDrawIndex: liveIdx + 1,
      acceptingAnswers: true
    });

    const revBtn = document.getElementById("revealAllBtn");
    if (revBtn) revBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), {
      phase: "draw_reveal",
      acceptingAnswers: false
    });

    const finBtn = document.getElementById("finishDrawBtn");
    if (finBtn) finBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "standings" });

    panel.querySelectorAll(".dg-grade").forEach(btn => {
      btn.onclick = () => setGuessCorrect(gradingItemId, gradingDrawing, btn.dataset.uid, btn.dataset.ok === "1", btn.dataset.ok === "1" ? "full" : "zero");
    });
  }
}

// ---------- BIG SCREEN ----------
export function renderDrawScreen(appEl, round, roundId, val, lastKeyObj, h) {
  const { escapeHtml } = h;
  const state = val.state || {};
  const playersObj = val.players || {};
  const drawingsObj = val.drawings || {};

  if (state.phase === "draw_canvas") {
    const assignments = state.drawAssignments || {};
    const uids = Object.keys(assignments);
    const pillsHtml = uids.map(uid => {
      const name = (playersObj[uid] && playersObj[uid].name) || "Player";
      const done = !!(drawingsObj[`${roundId}_${uid}`] && drawingsObj[`${roundId}_${uid}`].imageDataUrl);
      return `<div class="player-chip ${done ? "locked-in" : ""}">${done ? "✓" : "✏️"} ${escapeHtml(name)}</div>`;
    }).join("");

    const key = `dc|${roundId}|${state.clockEndsAt || 0}`;
    if (key === lastKeyObj.val) {
      const el = document.getElementById("screenDrawPills");
      if (el) el.innerHTML = pillsHtml;
      return;
    }
    lastKeyObj.val = key;
    clearDrawClock();

    appEl.innerHTML = `
      <div class="round-banner">
        <p style="color: var(--highlight); font-size: 1.4rem; font-weight: 800; letter-spacing: 0.1em;">🎨 ${escapeHtml(round.title)}</p>
        <h1 style="font-size: 3.1rem; margin: 14px 0;">Check Your Phone & Draw!</h1>
        ${state.clockEndsAt ? `<div id="drawBigClock" class="inline-timer-pill" style="font-size: 1.8rem; padding: 8px 24px; margin-bottom: 14px;">--</div>` : ""}
        <div id="screenDrawPills" class="player-grid">${pillsHtml}</div>
      </div>
    `;

    if (state.clockEndsAt) {
      const tick = () => {
        const el = document.getElementById("drawBigClock");
        if (!el) { clearDrawClock(); return; }
        const rem = Math.max(0, Math.ceil((state.clockEndsAt - Date.now()) / 1000));
        el.textContent = rem > 0 ? `⏱ ${rem}s` : "⏱ TIME'S UP!";
        el.style.borderColor = rem <= 10 ? "var(--accent)" : "var(--highlight)";
      };
      tick();
      drawClockInterval = setInterval(tick, 300);
    }
    return;
  }

  clearDrawClock();

  if (state.phase === "draw_guess") {
    const queue = state.drawQueue || [];
    const idx = state.currentDrawIndex || 0;
    const itemId = queue[idx];
    const drawing = drawingsObj[itemId];
    if (!drawing) return;

    const guessesObj = drawing.guesses || {};
    const guessers = Object.entries(playersObj).filter(([uid]) => uid !== drawing.artistUid);
    const pillsHtml = guessers.map(([uid, p]) => {
      const done = !!guessesObj[uid];
      return `<div class="player-chip ${done ? "locked-in" : ""}">${done ? "✓" : "⏳"} ${escapeHtml(p.name)}</div>`;
    }).join("");

    const key = `dg|${itemId}`;
    if (key === lastKeyObj.val) {
      const el = document.getElementById("screenGuessPills");
      if (el) el.innerHTML = pillsHtml;
      return;
    }
    lastKeyObj.val = key;

    appEl.innerHTML = `
      <span class="tag" style="font-size: 1rem; padding: 6px 14px;">🎨 Drawing ${idx + 1} of ${queue.length} — What is this?</span>
      <div class="drawing-display-box">
        <img src="${drawing.imageDataUrl}" alt="Player Drawing" />
      </div>
      <div id="screenGuessPills" class="player-grid">${pillsHtml}</div>
    `;
    return;
  }

  // GRAND REVEAL GALLERY
  if (state.phase === "draw_reveal") {
    const queue = state.drawQueue || [];
    const key = `dr_all|${queue.join(",")}|${queue.map(id => Object.values((drawingsObj[id] && drawingsObj[id].guesses) || {}).filter(g => g.correct).length).join(",")}`;
    if (key === lastKeyObj.val) return;
    lastKeyObj.val = key;

    const artistPts = round.pointsPerCorrectGuess || 10;
    appEl.innerHTML = `
      <h1 style="font-size: 3rem; color: var(--highlight); margin-bottom: 6px;">🎨 Grand Gallery Reveal!</h1>
      <p class="muted" style="font-size: 1.2rem; margin-bottom: 16px;">Here is what everyone was *trying* to draw...</p>
      <div class="reveal-grid" style="max-width: 1100px; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));">
        ${queue.map((id, i) => {
          const d = drawingsObj[id];
          if (!d) return "";
          const rightCount = Object.values(d.guesses || {}).filter(g => g.correct).length;
          return `
            <div class="reveal-card" style="text-align: center; padding: 14px;">
              <img src="${d.imageDataUrl}" alt="Drawing ${i + 1}" style="width: 100%; height: 210px; object-fit: contain; background: #fff; border-radius: 8px; margin-bottom: 10px;" />
              <h3 style="color: var(--highlight); font-size: 1.3rem;">${escapeHtml(d.prompt)}</h3>
              <p class="muted" style="margin-top: 4px;">Artist: <strong>${escapeHtml(d.artistName)}</strong></p>
              <span class="tag tag-success" style="margin-top: 8px; display: inline-block;">${rightCount} guessed right (+${rightCount * artistPts} pts)</span>
            </div>
          `;
        }).join("")}
      </div>
    `;
  }
}

// ---------- PLAYER PHONE ----------
export function renderDrawPlayer(appEl, code, round, roundId, val, currentUser, me, h) {
  const { db, ref, set, serverTimestamp, escapeHtml } = h;
  const state = val.state || {};
  const drawingsObj = val.drawings || {};

  // 1. TOUCH DRAWING CANVAS
  if (state.phase === "draw_canvas") {
    const myPrompt = state.drawAssignments && state.drawAssignments[currentUser.uid];
    const itemId = `${roundId}_${currentUser.uid}`;
    const alreadySubmitted = !!(drawingsObj[itemId] && drawingsObj[itemId].imageDataUrl);

    if (alreadySubmitted) {
      appEl.innerHTML = `
        <div style="max-width: 420px; width: 100%;" class="card">
          <span class="tag tag-success">✅ Submitted!</span>
          <h2 style="color: var(--highlight); margin: 12px 0;">Masterpiece Sent!</h2>
          <p class="muted">Waiting for the other artists to finish...</p>
        </div>
      `;
      return;
    }

    const existingCanvas = document.getElementById("drawCanvas");
    if (existingCanvas && existingCanvas.dataset.itemId === itemId) return;

    const palette = ["#111111", "#FFFFFF", "#C8102E", "#14523C", "#2563EB", "#F2B93B", "#8B4513"];

    appEl.innerHTML = `
      <div style="max-width: 440px; width: 100%;" class="card">
        <span class="tag">🎨 Secret Prompt</span>
        <h2 style="color: var(--highlight); margin: 8px 0 12px;">${escapeHtml(myPrompt || "Draw something festive!")}</h2>
        <canvas id="drawCanvas" data-item-id="${itemId}" width="500" height="500" class="draw-canvas"></canvas>
        <div class="draw-toolbar">
          <div style="display: flex; gap: 7px; flex-wrap: wrap;">
            ${palette.map((c, i) => `
              <button class="color-swatch ${i === 0 ? "active" : ""}" data-color="${c}" style="background: ${c}; ${c === "#FFFFFF" ? "box-shadow: inset 0 0 0 2px #999;" : ""}"></button>
            `).join("")}
          </div>
          <div style="display: flex; gap: 6px;">
            <button id="undoDrawBtn" class="btn btn-ghost btn-sm">↩ Undo</button>
            <button id="clearDrawBtn" class="btn btn-ghost btn-sm">🗑️ Clear</button>
          </div>
        </div>
        <button id="submitDrawBtn" class="btn btn-gold" style="width: 100%; margin-top: 12px;">Submit Drawing 🚀</button>
      </div>
    `;

    const canvas = document.getElementById("drawCanvas");
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#111111";

    let drawing = false;
    const undoStack = [];

    function getPos(e) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) * (canvas.width / rect.width),
        y: (e.clientY - rect.top) * (canvas.height / rect.height)
      };
    }

    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      undoStack.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (undoStack.length > 15) undoStack.shift();
      drawing = true;
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!drawing) return;
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    });

    const stopDraw = () => { drawing = false; };
    canvas.addEventListener("pointerup", stopDraw);
    canvas.addEventListener("pointercancel", stopDraw);

    document.querySelectorAll(".color-swatch").forEach(sw => {
      sw.onclick = () => {
        document.querySelectorAll(".color-swatch").forEach(b => b.classList.remove("active"));
        sw.classList.add("active");
        ctx.strokeStyle = sw.dataset.color;
        ctx.lineWidth = sw.dataset.color === "#FFFFFF" ? 16 : 8;
      };
    });

    document.getElementById("undoDrawBtn").onclick = () => {
      if (undoStack.length > 0) ctx.putImageData(undoStack.pop(), 0, 0);
    };

    document.getElementById("clearDrawBtn").onclick = () => {
      undoStack.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    };

    document.getElementById("submitDrawBtn").onclick = async () => {
      const btn = document.getElementById("submitDrawBtn");
      btn.disabled = true;
      btn.textContent = "Uploading...";
      const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
      await set(ref(db, `rooms/${code}/drawings/${itemId}`), {
        artistUid: currentUser.uid,
        artistName: me.name,
        prompt: myPrompt || "Mystery Drawing",
        imageDataUrl: dataUrl,
        submittedAt: serverTimestamp()
      });
    };
    return;
  }

  // 2. GUESSING PHASE (Now shows drawing right on the player's phone!)
  if (state.phase === "draw_guess") {
    const queue = state.drawQueue || [];
    const itemId = queue[state.currentDrawIndex || 0];
    const drawing = drawingsObj[itemId];
    if (!drawing) return;

    if (drawing.artistUid === currentUser.uid) {
      appEl.innerHTML = `
        <div style="max-width: 420px; width: 100%;" class="card">
          <span class="tag">🎨 Your Drawing</span>
          <h2 style="color: var(--highlight); margin: 12px 0;">Sit Tight!</h2>
          <p class="muted">Everyone else is guessing your masterpiece right now!</p>
          <img src="${drawing.imageDataUrl}" alt="Your Drawing" style="width: 100%; max-height: 220px; object-fit: contain; background: #fff; border-radius: 10px; margin-top: 12px;" />
        </div>
      `;
      return;
    }

    const myGuess = drawing.guesses && drawing.guesses[currentUser.uid];
    const existingInput = document.getElementById("drawGuessInput");
    if (existingInput && !myGuess && existingInput.dataset.itemId === itemId) return;

    appEl.innerHTML = `
      <div style="max-width: 420px; width: 100%;" class="card">
        <span class="tag">🎨 Guess the Drawing</span>
        <img src="${drawing.imageDataUrl}" alt="Drawing" style="width: 100%; max-height: 230px; object-fit: contain; background: #fff; border-radius: 10px; border: 2px solid var(--highlight); margin: 12px 0;" />
        ${myGuess ? `
          <div style="background: var(--bg); padding: 14px; border-radius: var(--radius); border: 2px solid var(--success);">
            <p class="muted">Guess locked in:</p>
            <h3 style="color: var(--highlight); margin-top: 4px;">"${escapeHtml(myGuess.text)}"</h3>
          </div>
        ` : `
          <input type="text" id="drawGuessInput" data-item-id="${itemId}" placeholder="Type your guess..." autocomplete="off" style="margin-bottom: 12px;" />
          <button id="submitGuessBtn" class="btn btn-gold" style="width: 100%;">Submit Guess</button>
        `}
      </div>
    `;

    const btn = document.getElementById("submitGuessBtn");
    if (btn) {
      btn.onclick = async () => {
        const text = document.getElementById("drawGuessInput").value.trim();
        if (!text) return;
        btn.disabled = true;
        await set(ref(db, `rooms/${code}/drawings/${itemId}/guesses/${currentUser.uid}`), {
          text,
          submittedAt: serverTimestamp(),
          graded: false,
          correct: false
        });
      };
    }
  }
}
