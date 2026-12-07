// ==========================================================
// MILESTONE 6: DRAW & GUESS ENGINE
// ==========================================================

export function renderDrawHost(panel, roomCode, round, roundId, roomData, h) {
  const { db, ref, set, update, remove, escapeHtml, normalizeAnswer, adjustPlayerScore } = h;
  const state = roomData.state || {};
  const playersObj = roomData.players || {};
  const drawingsObj = roomData.drawings || {};
  const prompts = round.prompts || ["Snowman", "Santa stuck in a chimney", "Gingerbread House"];
  const guesserPts = round.guesserPoints || 10;
  const artistPts = round.pointsPerCorrectGuess || 10;

  // 1. ROUND INTRO -> START DRAWING
  if (state.phase === "round_intro") {
    const playerCount = Object.keys(playersObj).length;
    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
        <div>
          <h3 style="color: var(--highlight);">🎨 ${escapeHtml(round.title)}</h3>
          <p class="muted">${prompts.length} prompts ready for ${playerCount} player(s). Everyone draws at the same time!</p>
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
          acceptingAnswers: true
        });
      };
    }
    return;
  }

  // 2. DRAWING PHASE (WAITING FOR ARTISTS)
  if (state.phase === "draw_canvas") {
    const assignments = state.drawAssignments || {};
    const uids = Object.keys(assignments);
    const submittedIds = uids
      .map(uid => `${roundId}_${uid}`)
      .filter(id => drawingsObj[id] && drawingsObj[id].imageDataUrl);

    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 14px;">
        <div>
          <span class="tag">🎨 Drawing Phase</span>
          <h3 style="margin-top: 6px;">Artists at Work (${submittedIds.length} / ${uids.length} submitted)</h3>
        </div>
        <button id="startGuessingBtn" class="btn btn-gold" ${submittedIds.length === 0 ? "disabled" : ""}>
          Start Guessing Phase (${submittedIds.length}) ▶
        </button>
      </div>
      <div class="player-grid" style="justify-content: flex-start;">
        ${uids.map(uid => {
          const name = (playersObj[uid] && playersObj[uid].name) || "Player";
          const done = !!(drawingsObj[`${roundId}_${uid}`] && drawingsObj[`${roundId}_${uid}`].imageDataUrl);
          return `<div class="player-chip" style="border: 2px solid ${done ? "var(--success)" : "var(--tile)"};">${done ? "✅" : "✏️"} ${escapeHtml(name)}</div>`;
        }).join("")}
      </div>
    `;

    const guessBtn = document.getElementById("startGuessingBtn");
    if (guessBtn) {
      guessBtn.onclick = () => {
        update(ref(db, `rooms/${roomCode}/state`), {
          phase: "draw_guess",
          drawQueue: submittedIds,
          currentDrawIndex: 0,
          acceptingAnswers: true
        });
      };
    }
    return;
  }

  // 3. GUESSING & REVEAL PHASE
  if (state.phase === "draw_guess" || state.phase === "draw_reveal") {
    const queue = state.drawQueue || [];
    const idx = state.currentDrawIndex || 0;
    const itemId = queue[idx];
    const drawing = drawingsObj[itemId];
    if (!drawing) return;

    const guessesObj = drawing.guesses || {};
    const guessEntries = Object.entries(guessesObj);
    const normPrompt = normalizeAnswer(drawing.prompt);

    async function setGuessCorrect(guesserUid, isCorrect, statusLabel) {
      const gRef = ref(db, `rooms/${roomCode}/drawings/${itemId}/guesses/${guesserUid}`);
      const prev = guessesObj[guesserUid] || {};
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

    // Auto-grade exact matches
    guessEntries.forEach(([uid, g]) => {
      if (!g.graded && normalizeAnswer(g.text) === normPrompt) {
        setGuessCorrect(uid, true, "auto");
      }
    });

    const isLast = idx >= queue.length - 1;
    panel.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px; margin-bottom: 12px;">
        <div style="display: flex; gap: 14px; align-items: center;">
          <img src="${drawing.imageDataUrl}" alt="Drawing" style="width: 90px; height: 90px; object-fit: contain; background: #fff; border-radius: 8px; border: 2px solid var(--tile);" />
          <div>
            <span class="tag">Drawing ${idx + 1} of ${queue.length}</span>
            <h3 style="margin-top: 6px;">Secret Prompt: <span style="color: var(--highlight);">${escapeHtml(drawing.prompt)}</span></h3>
            <p class="muted">Artist: <strong>${escapeHtml(drawing.artistName)}</strong> (+${artistPts} pts per right guess)</p>
          </div>
        </div>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          ${state.phase === "draw_guess" ? `<button id="revealDrawBtn" class="btn btn-success btn-sm">📣 Reveal Answer</button>` : ""}
          ${!isLast ? `<button id="nextDrawBtn" class="btn btn-gold btn-sm">Next Drawing →</button>` : `<button id="finishDrawBtn" class="btn btn-gold btn-sm">Finish → Standings</button>`}
        </div>
      </div>

      <h4 style="color: var(--highlight); margin-bottom: 8px;">Guesses (${guessEntries.length})</h4>
      ${guessEntries.length === 0 ? `<p class="muted">Waiting for players to guess on their phones...</p>` : guessEntries.map(([uid, g]) => {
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
    `;

    const revBtn = document.getElementById("revealDrawBtn");
    if (revBtn) revBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "draw_reveal", acceptingAnswers: false });

    const nextBtn = document.getElementById("nextDrawBtn");
    if (nextBtn) nextBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), {
      phase: "draw_guess",
      currentDrawIndex: idx + 1,
      acceptingAnswers: true
    });

    const finBtn = document.getElementById("finishDrawBtn");
    if (finBtn) finBtn.onclick = () => update(ref(db, `rooms/${roomCode}/state`), { phase: "standings" });

    panel.querySelectorAll(".dg-grade").forEach(btn => {
      btn.onclick = () => setGuessCorrect(btn.dataset.uid, btn.dataset.ok === "1", btn.dataset.ok === "1" ? "full" : "zero");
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
    const doneCount = uids.filter(uid => drawingsObj[`${roundId}_${uid}`] && drawingsObj[`${roundId}_${uid}`].imageDataUrl).length;
    const key = `dc|${roundId}`;
    if (key === lastKeyObj.val) {
      const el = document.getElementById("screenDrawCount");
      if (el) el.textContent = `${doneCount} / ${uids.length}`;
      return;
    }
    lastKeyObj.val = key;

    appEl.innerHTML = `
      <div class="round-banner">
        <p style="color: var(--highlight); font-size: 1.4rem; font-weight: 800; letter-spacing: 0.1em;">🎨 ${escapeHtml(round.title)}</p>
        <h1 style="font-size: 3.2rem; margin: 16px 0;">Check Your Phone & Draw!</h1>
        <p class="muted" style="font-size: 1.4rem;">Drawings submitted: <strong id="screenDrawCount" style="color: var(--highlight);">${doneCount} / ${uids.length}</strong></p>
      </div>
    `;
    return;
  }

  if (state.phase === "draw_guess" || state.phase === "draw_reveal") {
    const queue = state.drawQueue || [];
    const idx = state.currentDrawIndex || 0;
    const itemId = queue[idx];
    const drawing = drawingsObj[itemId];
    if (!drawing) return;

    const guessesObj = drawing.guesses || {};
    const guessEntries = Object.entries(guessesObj);
    const totalGuessers = Math.max(0, Object.keys(playersObj).length - 1);

    if (state.phase === "draw_guess") {
      const key = `dg|${itemId}`;
      if (key === lastKeyObj.val) {
        const el = document.getElementById("screenGuessCount");
        if (el) el.textContent = `${guessEntries.length} / ${totalGuessers}`;
        return;
      }
      lastKeyObj.val = key;

      appEl.innerHTML = `
        <span class="tag" style="font-size: 1rem; padding: 6px 14px;">🎨 Drawing ${idx + 1} of ${queue.length} — What is this?</span>
        <div class="drawing-display-box">
          <img src="${drawing.imageDataUrl}" alt="Player Drawing" />
        </div>
        <p class="muted" style="font-size: 1.3rem;">Type your guess on your phone — <strong id="screenGuessCount">${guessEntries.length} / ${totalGuessers}</strong> guessed</p>
      `;
      return;
    }

    // REVEAL
    const key = `dr|${itemId}|${JSON.stringify(guessesObj)}`;
    if (key === lastKeyObj.val) return;
    lastKeyObj.val = key;

    const rightCount = guessEntries.filter(([, g]) => g.correct).length;
    const artistBonus = rightCount * (round.pointsPerCorrectGuess || 10);

    appEl.innerHTML = `
      <span class="tag" style="font-size: 1rem; padding: 6px 14px;">Artist: ${escapeHtml(drawing.artistName)} (+${artistBonus} pts)</span>
      <h1 style="font-size: 3rem; color: var(--highlight); margin: 6px 0;">${escapeHtml(drawing.prompt)}</h1>
      <div class="drawing-display-box" style="max-width: 340px; height: 260px;">
        <img src="${drawing.imageDataUrl}" alt="Player Drawing" />
      </div>
      <div class="reveal-grid">
        ${guessEntries.length === 0 ? `<p class="muted">No guesses submitted.</p>` : guessEntries.map(([uid, g]) => {
          const name = (playersObj[uid] && playersObj[uid].name) || "Player";
          return `
            <div class="reveal-card ${g.correct ? "correct" : ""}">
              <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                <strong>${escapeHtml(name)}</strong>
                <span class="tag ${g.correct ? "tag-success" : ""}">${g.correct ? `+${round.guesserPoints || 10}` : "0"}</span>
              </div>
              <div style="font-size: 1.15rem;">"${escapeHtml(g.text)}"</div>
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

    // Do not reset canvas if player is actively drawing
    const existingCanvas = document.getElementById("drawCanvas");
    if (existingCanvas && existingCanvas.dataset.itemId === itemId) return;

    appEl.innerHTML = `
      <div style="max-width: 440px; width: 100%;" class="card">
        <span class="tag">🎨 Secret Prompt</span>
        <h2 style="color: var(--highlight); margin: 8px 0 12px;">${escapeHtml(myPrompt || "Draw something festive!")}</h2>
        <canvas id="drawCanvas" data-item-id="${itemId}" width="500" height="500" class="draw-canvas"></canvas>
        <div class="draw-toolbar">
          <div style="display: flex; gap: 8px;">
            ${["#111111", "#C8102E", "#14523C", "#2563EB", "#F2B93B", "#8B4513"].map((c, i) => `
              <button class="color-swatch ${i === 0 ? "active" : ""}" data-color="${c}" style="background: ${c};"></button>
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

  // 2. GUESSING PHASE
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
          <p class="muted">Everyone else is guessing your masterpiece right now. You earn points for every correct guess!</p>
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
        <h2 style="margin: 12px 0;">What is on the Big Screen?</h2>
        ${myGuess ? `
          <div style="background: var(--bg); padding: 16px; border-radius: var(--radius); border: 2px solid var(--success);">
            <p class="muted">Guess locked in:</p>
            <h3 style="color: var(--highlight); margin-top: 6px;">"${escapeHtml(myGuess.text)}"</h3>
          </div>
        ` : `
          <input type="text" id="drawGuessInput" data-item-id="${itemId}" placeholder="Type your guess..." autocomplete="off" style="margin-bottom: 14px;" />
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
