/**
 * games/uno/uno.js — Trò chơi Uno trực tuyến (2–4 người, luật truyền thống)
 * Tương thích Firebase Realtime Database Compat SDK (firebase.database()).
 * Nếu js/firebase-config.js của bạn dùng Modular SDK v9+, xem chú thích ở hàm resolveDb().
 */
(function () {
  "use strict";

  // Đổi thành false nếu nhóm bạn muốn cho phép đánh Đổi màu +4 bất kỳ lúc nào
  const STRICT_WILD4_RULE = true;

  const COLORS = ["r", "y", "g", "b"];
  const COLOR_NAMES = {
    r: "Đỏ",
    y: "Vàng",
    g: "Xanh lá",
    b: "Xanh dương",
  };
  const DEFAULT_SEAT_COLORS = ["#ef4444", "#3b82f6", "#22c55e", "#facc15"];

  let stateUnsub = null;
  let unoRef = null;
  let containerEl = null;
  let config = null;
  let currentState = null;
  let toastTimer = null;
  let pendingWildCardId = null;
  let audioCtx = null;
  let localMuted = false;

  /* ---------- Tiện ích chung ---------- */
  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toArray(val) {
    if (Array.isArray(val)) return val.filter(Boolean);
    if (val && typeof val === "object") return Object.values(val).filter(Boolean);
    return [];
  }

  function nextIndex(idx, dir, len, step = 1) {
    return (idx + dir * step + len * 10) % len;
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function cardPoints(card) {
    if (!card) return 0;
    if (card.value === "wild" || card.value === "+4") return 50;
    if (card.value === "skip" || card.value === "rev" || card.value === "+2") return 20;
    const n = Number(card.value);
    return Number.isNaN(n) ? 0 : n;
  }

  function cardLabel(card) {
    if (!card) return "";
    if (card.value === "wild") return "Đổi màu";
    if (card.value === "+4") return "Đổi màu +4";
    const cName = COLOR_NAMES[card.color] || "";
    if (card.value === "skip") return `${cName} Cấm lượt`;
    if (card.value === "rev") return `${cName} Đổi chiều`;
    if (card.value === "+2") return `${cName} +2`;
    return `${cName} ${card.value}`;
  }

  function normalizePlayers(raw) {
    const list = [];
    if (Array.isArray(raw)) {
      raw.forEach((p, idx) => {
        if (!p) return;
        list.push({
          id: String(p.id ?? p.slot ?? idx + 1),
          name: String(p.name || `Người chơi ${idx + 1}`),
          slot: Number(p.slot ?? idx + 1),
          color: p.color || DEFAULT_SEAT_COLORS[idx % 4],
        });
      });
    } else if (raw && typeof raw === "object") {
      Object.entries(raw).forEach(([key, p], idx) => {
        if (!p) return;
        list.push({
          id: String(p.id ?? key),
          name: String(p.name || `Người chơi ${idx + 1}`),
          slot: Number(p.slot ?? key.replace(/\D/g, "")) || idx + 1,
          color: p.color || DEFAULT_SEAT_COLORS[idx % 4],
        });
      });
    }
    list.sort((a, b) => a.slot - b.slot);
    return list;
  }

  function resolveDb(passedDb) {
    if (passedDb) return passedDb;
    if (window.db) return window.db;
    if (typeof firebase !== "undefined" && firebase.database) return firebase.database();
    throw new Error("Không tìm thấy Firebase Realtime Database instance (db).");
  }

  /* ---------- Âm thanh nhẹ (Web Audio API dự phòng) ---------- */
  function isMuted() {
    if (config && typeof config.isMuted === "function") return Boolean(config.isMuted());
    return localMuted;
  }

  function playSfx(type) {
    if (isMuted()) return;
    if (config && typeof config.playSound === "function") {
      try { config.playSound(type); return; } catch (_) { /* dùng âm mặc định */ }
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (type === "play") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.09);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.start(now); osc.stop(now + 0.11);
      } else if (type === "draw") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now); osc.stop(now + 0.1);
      } else if (type === "uno") {
        osc.type = "square";
        osc.frequency.setValueAtTime(660, now);
        osc.frequency.setValueAtTime(880, now + 0.09);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.start(now); osc.stop(now + 0.26);
      } else if (type === "win") {
        [523, 659, 784, 1046].forEach((freq, i) => {
          const o = audioCtx.createOscillator();
          const g = audioCtx.createGain();
          o.type = "triangle";
          o.connect(g); g.connect(audioCtx.destination);
          o.frequency.setValueAtTime(freq, now + i * 0.1);
          g.gain.setValueAtTime(0.14, now + i * 0.1);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.28);
          o.start(now + i * 0.1); o.stop(now + i * 0.1 + 0.3);
        });
      }
    } catch (_) {
      /* Bỏ qua nếu trình duyệt chặn autoplay */
    }
  }

  /* ---------- Tạo bộ bài & khởi tạo ván ---------- */
  function buildDeck() {
    const deck = [];
    let seq = 1;
    COLORS.forEach((color) => {
      deck.push({ id: `c_${seq++}`, color, value: "0" });
      for (let n = 1; n <= 9; n++) {
        deck.push({ id: `c_${seq++}`, color, value: String(n) });
        deck.push({ id: `c_${seq++}`, color, value: String(n) });
      }
      ["skip", "rev", "+2"].forEach((val) => {
        deck.push({ id: `c_${seq++}`, color, value: val });
        deck.push({ id: `c_${seq++}`, color, value: val });
      });
    });
    for (let i = 0; i < 4; i++) {
      deck.push({ id: `c_${seq++}`, color: "w", value: "wild" });
      deck.push({ id: `c_${seq++}`, color: "w", value: "+4" });
    }
    return shuffle(deck);
  }

  function drawFromPiles(deck, discard, count) {
    const drawn = [];
    for (let i = 0; i < count; i++) {
      if (deck.length === 0) {
        if (discard.length <= 1) break;
        const top = discard[discard.length - 1];
        const recycled = shuffle(discard.slice(0, -1));
        deck.push(...recycled);
        discard.length = 0;
        discard.push(top);
      }
      const c = deck.pop();
      if (c) drawn.push(c);
    }
    return drawn;
  }

  function createInitialState(playersList, roundNum, prevScores) {
    let deck = buildDeck();
    const turnOrder = playersList.map((p) => p.id);
    const playerMap = {};
    const hands = {};
    const unoCalled = {};
    const scores = {};

    playersList.forEach((p) => {
      playerMap[p.id] = p;
      hands[p.id] = deck.splice(-7, 7);
      unoCalled[p.id] = false;
      scores[p.id] = prevScores && prevScores[p.id] ? Number(prevScores[p.id]) : 0;
    });

    // Rút lá mở màn (nếu là Đổi màu +4 thì nhét lại xào bài theo luật truyền thống)
    let firstCard = deck.pop();
    while (firstCard && firstCard.value === "+4") {
      deck.push(firstCard);
      deck = shuffle(deck);
      firstCard = deck.pop();
    }

    const discard = [firstCard];
    const startIdx = ((roundNum - 1) % turnOrder.length + turnOrder.length) % turnOrder.length;
    let turnIndex = startIdx;
    let direction = 1;
    let currentColor = firstCard.color === "w" ? null : firstCard.color;
    const starterName = playerMap[turnOrder[startIdx]].name;
    let lastAction = `Ván ${roundNum} bắt đầu! Lá mở màn: ${cardLabel(firstCard)}.`;

    if (firstCard.value === "wild") {
      lastAction = `Ván ${roundNum} bắt đầu! Lá mở màn là Đổi màu — ${starterName} chọn màu.`;
    } else if (firstCard.value === "skip") {
      turnIndex = nextIndex(startIdx, 1, turnOrder.length, 1);
      lastAction = `Lá mở màn Cấm lượt! ${starterName} mất lượt đầu, đến lượt ${playerMap[turnOrder[turnIndex]].name}.`;
    } else if (firstCard.value === "rev") {
      direction = -1;
      if (turnOrder.length === 2) {
        turnIndex = nextIndex(startIdx, 1, 2, 1);
      } else {
        turnIndex = nextIndex(startIdx, -1, turnOrder.length, 1);
      }
      lastAction = `Lá mở màn Đổi chiều! Đến lượt ${playerMap[turnOrder[turnIndex]].name}.`;
    } else if (firstCard.value === "+2") {
      const taken = drawFromPiles(deck, discard, 2);
      hands[turnOrder[startIdx]].push(...taken);
      turnIndex = nextIndex(startIdx, 1, turnOrder.length, 1);
      lastAction = `Lá mở màn +2! ${starterName} bốc 2 lá và mất lượt đầu.`;
    }

    return {
      status: "playing",
      round: roundNum,
      deck,
      discard,
      currentColor,
      direction,
      turnOrder,
      turnIndex,
      players: playerMap,
      hands,
      scores,
      unoCalled,
      hasDrawn: false,
      drawnCardId: null,
      pendingWinner: null,
      lastAction,
      updatedAt: Date.now(),
    };
  }

  /* ---------- Kiểm tra luật đánh ---------- */
  function getTopCard(st) {
    const disc = toArray(st && st.discard);
    return disc.length ? disc[disc.length - 1] : null;
  }

  function isPlayable(card, st, hand) {
    if (!st || st.status !== "playing" || !st.currentColor) return false;
    const top = getTopCard(st);
    if (!top) return false;
    if (card.value === "wild") return true;
    if (card.value === "+4") {
      if (!STRICT_WILD4_RULE) return true;
      return !hand.some((c) => c.color === st.currentColor);
    }
    if (card.color === st.currentColor) return true;
    if (card.value === top.value) return true;
    return false;
  }

  function showToast(msg) {
    if (!containerEl) return;
    let el = containerEl.querySelector(".uno-toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "uno-toast";
      containerEl.appendChild(el);
    }
    el.textContent = msg;
    el.classList.remove("uno-hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (el) el.classList.add("uno-hidden");
    }, 2400);
  }

  /* ---------- Biểu tượng SVG cho lá đặc biệt ---------- */
  function symbolMarkup(value, small = false) {
    const cls = small ? "uno-corner-svg" : "uno-card-svg";
    if (value === "skip") {
      return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><line x1="6" y1="18" x2="18" y2="6"/></svg>`;
    }
    if (value === "rev") {
      return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3l4 4-4 4"/><path d="M3 11V9a2 2 0 0 1 2-2h16"/><path d="M7 21l-4-4 4-4"/><path d="M21 13v2a2 2 0 0 1-2 2H3"/></svg>`;
    }
    if (value === "wild") return small ? "★" : "ĐM";
    return escapeHtml(value);
  }

  function renderCardHtml(card, opts = {}) {
    const sizeCls = opts.large ? "uno-card-lg" : "";
    const extraCls = opts.className || "";
    const attrs = opts.dataId ? `data-card-id="${escapeHtml(opts.dataId)}"` : "";
    const tab = opts.clickable ? 'tabindex="0" role="button"' : "";
    const title = `title="${escapeHtml(cardLabel(card))}"`;
    return `
      <div class="uno-card color-${escapeHtml(card.color)} ${sizeCls} ${extraCls}" ${attrs} ${tab} ${title}>
        <div class="uno-card-inner">
          <span class="uno-corner uno-corner-tl">${symbolMarkup(card.value, true)}</span>
          <div class="uno-card-oval">
            <span class="uno-card-center">${symbolMarkup(card.value, false)}</span>
          </div>
          <span class="uno-corner uno-corner-br">${symbolMarkup(card.value, true)}</span>
        </div>
      </div>
    `;
  }

  /* ---------- Hành động ghi lên Firebase ---------- */
  function chooseStartColor(color) {
    if (!unoRef) return;
    const myId = config.myId;
    unoRef.transaction((st) => {
      if (!st || st.status !== "playing") return undefined;
      const order = toArray(st.turnOrder);
      if (order[st.turnIndex] !== myId || st.currentColor) return undefined;
      const pName = st.players[myId]?.name || "Người chơi";
      st.currentColor = color;
      st.lastAction = `${pName} chọn màu bắt đầu là ${COLOR_NAMES[color]}.`;
      st.updatedAt = Date.now();
      return st;
    });
    playSfx("play");
  }

  function commitPlayCard(cardId, chosenColor) {
    if (!unoRef) return;
    const myId = config.myId;

    unoRef.transaction((st) => {
      if (!st || st.status !== "playing" || !st.currentColor) return undefined;
      const order = toArray(st.turnOrder);
      if (order[st.turnIndex] !== myId) return undefined;

      const myHand = toArray(st.hands && st.hands[myId]);
      const cardIdx = myHand.findIndex((c) => c.id === cardId);
      if (cardIdx === -1) return undefined;

      if (st.hasDrawn && st.drawnCardId && st.drawnCardId !== cardId) return undefined;

      const card = myHand[cardIdx];
      if (!isPlayable(card, st, myHand)) return undefined;

      const deck = toArray(st.deck);
      const discard = toArray(st.discard);
      const newHand = myHand.slice();
      newHand.splice(cardIdx, 1);
      discard.push(card);

      if (!st.hands) st.hands = {};
      st.hands[myId] = newHand;
      if (!st.unoCalled) st.unoCalled = {};
      if (!st.scores) st.scores = {};

      let dir = st.direction || 1;
      let nextIdx = st.turnIndex;
      let nextColor = card.color === "w" ? chosenColor : card.color;
      if (!nextColor || !COLORS.includes(nextColor)) nextColor = st.currentColor;

      const myName = st.players[myId]?.name || "Bạn";
      let msg = `${myName} đánh ${cardLabel(card)}.`;

      // Reset cờ hô UNO nếu trước khi đánh có >= 3 lá
      if (myHand.length >= 3) {
        st.unoCalled[myId] = false;
      }

      if (card.value === "wild") {
        msg = `${myName} đánh Đổi màu → ${COLOR_NAMES[nextColor]}.`;
        nextIdx = nextIndex(st.turnIndex, dir, order.length, 1);
      } else if (card.value === "+4") {
        const victimIdx = nextIndex(st.turnIndex, dir, order.length, 1);
        const victimId = order[victimIdx];
        const victimHand = toArray(st.hands[victimId]);
        const drawn = drawFromPiles(deck, discard, 4);
        st.hands[victimId] = victimHand.concat(drawn);
        st.unoCalled[victimId] = false;
        nextIdx = nextIndex(st.turnIndex, dir, order.length, 2);
        msg = `${myName} đánh Đổi màu +4 → ${COLOR_NAMES[nextColor]}! ${st.players[victimId]?.name || "Đối thủ"} bốc 4 lá và mất lượt.`;
      } else if (card.value === "+2") {
        const victimIdx = nextIndex(st.turnIndex, dir, order.length, 1);
        const victimId = order[victimIdx];
        const victimHand = toArray(st.hands[victimId]);
        const drawn = drawFromPiles(deck, discard, 2);
        st.hands[victimId] = victimHand.concat(drawn);
        st.unoCalled[victimId] = false;
        nextIdx = nextIndex(st.turnIndex, dir, order.length, 2);
        msg = `${myName} đánh +2! ${st.players[victimId]?.name || "Đối thủ"} bốc 2 lá và mất lượt.`;
      } else if (card.value === "skip") {
        const victimIdx = nextIndex(st.turnIndex, dir, order.length, 1);
        const victimId = order[victimIdx];
        nextIdx = nextIndex(st.turnIndex, dir, order.length, 2);
        msg = `${myName} Cấm lượt ${st.players[victimId]?.name || "đối thủ"}!`;
      } else if (card.value === "rev") {
        dir = -dir;
        if (order.length === 2) {
          nextIdx = nextIndex(st.turnIndex, dir, order.length, 2);
          msg = `${myName} đánh Đổi chiều (2 người: được đi tiếp)!`;
        } else {
          nextIdx = nextIndex(st.turnIndex, dir, order.length, 1);
          msg = `${myName} Đổi chiều vòng đánh!`;
        }
      } else {
        nextIdx = nextIndex(st.turnIndex, dir, order.length, 1);
      }

      st.deck = deck;
      st.discard = discard;
      st.currentColor = nextColor;
      st.direction = dir;
      st.turnIndex = nextIdx;
      st.hasDrawn = false;
      st.drawnCardId = null;

      // Kiểm tra thắng ván
      if (newHand.length === 0) {
        let gained = 0;
        const breakdown = {};
        order.forEach((pid) => {
          if (pid === myId) {
            breakdown[pid] = 0;
            return;
          }
          const pts = toArray(st.hands[pid]).reduce((sum, c) => sum + cardPoints(c), 0);
          breakdown[pid] = pts;
          gained += pts;
        });
        st.scores[myId] = (Number(st.scores[myId]) || 0) + gained;
        st.status = "finished";
        st.pendingWinner = {
          id: myId,
          name: myName,
          pointsGained: gained,
          breakdown,
        };
        st.lastAction = `${myName} đã hết bài và chiến thắng ván ${st.round || 1} (+${gained} điểm)!`;
      } else {
        st.lastAction = msg;
      }

      st.updatedAt = Date.now();
      return st;
    }, (err, committed) => {
      if (err) showToast("Lỗi đồng bộ khi đánh bài. Thử lại nhé!");
      else if (committed) playSfx("play");
    });
  }

  function handleDrawCard() {
    if (!unoRef) return;
    const myId = config.myId;
    let feedback = "";

    unoRef.transaction((st) => {
      if (!st || st.status !== "playing" || !st.currentColor) return undefined;
      const order = toArray(st.turnOrder);
      if (order[st.turnIndex] !== myId || st.hasDrawn) return undefined;

      const deck = toArray(st.deck);
      const discard = toArray(st.discard);
      const drawnArr = drawFromPiles(deck, discard, 1);
      if (!drawnArr.length) return undefined;

      const card = drawnArr[0];
      const myHand = toArray(st.hands && st.hands[myId]).concat(card);
      if (!st.hands) st.hands = {};
      if (!st.unoCalled) st.unoCalled = {};
      st.hands[myId] = myHand;
      st.deck = deck;
      st.discard = discard;
      st.unoCalled[myId] = false;

      const myName = st.players[myId]?.name || "Bạn";
      if (isPlayable(card, st, myHand)) {
        st.hasDrawn = true;
        st.drawnCardId = card.id;
        st.lastAction = `${myName} bốc 1 lá bài (đang cân nhắc đánh hoặc bỏ qua).`;
        feedback = `Bạn bốc trúng ${cardLabel(card)} — có thể đánh ngay hoặc Bỏ qua.`;
      } else {
        st.hasDrawn = false;
        st.drawnCardId = null;
        st.turnIndex = nextIndex(st.turnIndex, st.direction || 1, order.length, 1);
        st.lastAction = `${myName} bốc 1 lá bài và mất lượt.`;
        feedback = `Bạn bốc trúng ${cardLabel(card)} (chưa đánh được).`;
      }
      st.updatedAt = Date.now();
      return st;
    }, (err, committed) => {
      if (!err && committed) {
        playSfx("draw");
        if (feedback) showToast(feedback);
      }
    });
  }

  function handlePassTurn() {
    if (!unoRef) return;
    const myId = config.myId;
    unoRef.transaction((st) => {
      if (!st || st.status !== "playing") return undefined;
      const order = toArray(st.turnOrder);
      if (order[st.turnIndex] !== myId || !st.hasDrawn) return undefined;
      st.hasDrawn = false;
      st.drawnCardId = null;
      st.turnIndex = nextIndex(st.turnIndex, st.direction || 1, order.length, 1);
      st.lastAction = `${st.players[myId]?.name || "Bạn"} giữ lại lá vừa bốc và bỏ qua lượt.`;
      st.updatedAt = Date.now();
      return st;
    });
  }

  function handleCallUno() {
    if (!unoRef) return;
    const myId = config.myId;
    unoRef.transaction((st) => {
      if (!st || st.status !== "playing") return undefined;
      const myHand = toArray(st.hands && st.hands[myId]);
      if (myHand.length > 2) return undefined;
      if (!st.unoCalled) st.unoCalled = {};
      if (st.unoCalled[myId]) return undefined;
      st.unoCalled[myId] = true;
      st.lastAction = `${st.players[myId]?.name || "Bạn"} hô UNO!`;
      st.updatedAt = Date.now();
      return st;
    }, (err, committed) => {
      if (!err && committed) {
        playSfx("uno");
        showToast("UNO!");
      }
    });
  }

  function handleCatchUno(targetId) {
    if (!unoRef || targetId === config.myId) return;
    const myId = config.myId;
    unoRef.transaction((st) => {
      if (!st || st.status !== "playing") return undefined;
      const tHand = toArray(st.hands && st.hands[targetId]);
      const alreadyCalled = Boolean(st.unoCalled && st.unoCalled[targetId]);
      if (tHand.length !== 1 || alreadyCalled) return undefined;

      const deck = toArray(st.deck);
      const discard = toArray(st.discard);
      const penalty = drawFromPiles(deck, discard, 2);
      st.hands[targetId] = tHand.concat(penalty);
      st.deck = deck;
      st.discard = discard;
      if (!st.unoCalled) st.unoCalled = {};
      st.unoCalled[targetId] = false;
      const catcher = st.players[myId]?.name || "Đối thủ";
      const target = st.players[targetId]?.name || "Người chơi";
      st.lastAction = `${catcher} bắt lỗi ${target} quên hô UNO! Phạt +2 lá!`;
      st.updatedAt = Date.now();
      return st;
    }, (err, committed) => {
      if (!err && committed) playSfx("uno");
    });
  }

  function handleNextRound() {
    if (!unoRef || !config.isHost || !currentState) return;
    const playersList = normalizePlayers(currentState.players);
    const nextState = createInitialState(
      playersList,
      (Number(currentState.round) || 1) + 1,
      currentState.scores || {}
    );
    unoRef.set(nextState);
  }

  /* ---------- Vẽ giao diện ---------- */
  function renderColorPickerModal(titleText, subtitleText, onCancel) {
    const cancelBtn = onCancel
      ? `<button class="uno-btn" data-action="cancel-wild">Hủy</button>`
      : "";
    return `
      <div class="uno-modal-backdrop">
        <div class="uno-modal">
          <h3>${escapeHtml(titleText)}</h3>
          <p>${escapeHtml(subtitleText)}</p>
          <div class="uno-color-grid">
            <button class="uno-color-pick pick-r" data-pick-color="r">Đỏ</button>
            <button class="uno-color-pick pick-y" data-pick-color="y">Vàng</button>
            <button class="uno-color-pick pick-g" data-pick-color="g">Xanh lá</button>
            <button class="uno-color-pick pick-b" data-pick-color="b">Xanh dương</button>
          </div>
          <div class="uno-modal-actions">${cancelBtn}</div>
        </div>
      </div>
    `;
  }

  function renderFinishedModal(st) {
    const order = toArray(st.turnOrder);
    const winner = st.pendingWinner || { id: "", name: "Người chiến thắng", pointsGained: 0, breakdown: {} };
    const rows = order
      .map((pid) => {
        const p = st.players[pid] || { name: pid, color: "#94a3b8" };
        const isWin = pid === winner.id;
        const leftCount = toArray(st.hands && st.hands[pid]).length;
        const total = Number(st.scores && st.scores[pid]) || 0;
        const ptsText = isWin ? `+${winner.pointsGained} điểm` : `Còn ${leftCount} lá (${winner.breakdown?.[pid] ?? 0}đ)`;
        return `
          <div class="uno-result-row ${isWin ? "is-winner" : ""}">
            <div style="display:flex;align-items:center;gap:8px;font-weight:700;">
              <span class="uno-seat-dot" style="background:${escapeHtml(p.color)}"></span>
              <span>${isWin ? "🏆 " : ""}${escapeHtml(p.name)}</span>
            </div>
            <div style="text-align:right;">
              <div style="font-weight:800;">${ptsText}</div>
              <div style="font-size:0.76rem;color:#94a3b8;">Tổng: ${total} điểm</div>
            </div>
          </div>
        `;
      })
      .join("");

    const replayBtn = config.isHost
      ? `<button class="uno-btn uno-btn-primary" data-action="next-round">Ván tiếp theo</button>`
      : `<span style="color:#94a3b8;font-size:0.86rem;align-self:center;">Chờ chủ phòng bắt đầu ván mới...</span>`;

    return `
      <div class="uno-modal-backdrop">
        <div class="uno-modal">
          <h3>🎉 ${escapeHtml(winner.name)} thắng ván ${st.round || 1}!</h3>
          <p>Nhận <strong>+${winner.pointsGained}</strong> điểm từ bài còn lại trên tay đối thủ.</p>
          <div class="uno-result-list">${rows}</div>
          <div class="uno-modal-actions">
            ${replayBtn}
            <button class="uno-btn" data-action="exit">Về sảnh chờ</button>
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    if (!containerEl) return;
    const st = currentState;
    if (!st) {
      containerEl.innerHTML = `
        <div class="uno-root">
          <div class="uno-table">
            <div class="uno-log">Đang chia bài Uno...</div>
          </div>
        </div>`;
      return;
    }

    const order = toArray(st.turnOrder);
    const myId = config.myId;
    const myPos = order.indexOf(myId);
    const activeId = order[st.turnIndex];
    const isMyTurn = st.status === "playing" && activeId === myId;
    const myHand = toArray(st.hands && st.hands[myId]);
    const topCard = getTopCard(st);
    const deckCount = toArray(st.deck).length;
    const myScore = Number(st.scores && st.scores[myId]) || 0;
    const myUnoCalled = Boolean(st.unoCalled && st.unoCalled[myId]);
    const awaitingStartColor = st.status === "playing" && !st.currentColor;

    // Xoay thứ tự đối thủ theo chiều ngồi bắt đầu từ bên trái mình
    const opponentIds = [];
    if (myPos !== -1) {
      for (let i = 1; i < order.length; i++) {
        opponentIds.push(order[(myPos + i) % order.length]);
      }
    } else {
      order.forEach((id) => {
        if (id !== myId) opponentIds.push(id);
      });
    }

    const opponentsHtml = opponentIds
      .map((pid) => {
        const p = st.players[pid] || { name: pid, color: "#94a3b8" };
        const pHandCount = toArray(st.hands && st.hands[pid]).length;
        const pScore = Number(st.scores && st.scores[pid]) || 0;
        const pUno = Boolean(st.unoCalled && st.unoCalled[pid]);
        const canCatch = st.status === "playing" && pHandCount === 1 && !pUno;
        const miniCount = Math.min(pHandCount, 7);
        const minis = Array.from({ length: miniCount })
          .map(() => `<span class="uno-mini-back"></span>`)
          .join("");

        return `
          <div class="uno-player-box ${activeId === pid && st.status === "playing" ? "is-turn" : ""}">
            <div class="uno-player-head">
              <div class="uno-player-info">
                <span class="uno-seat-dot" style="background:${escapeHtml(p.color)}"></span>
                <span class="uno-player-name">${escapeHtml(p.name)}</span>
              </div>
              <span class="uno-card-count">${pHandCount} lá</span>
            </div>
            <div class="uno-player-meta">
              <div class="uno-mini-backs">${minis}</div>
              ${canCatch
                ? `<button class="uno-btn-catch" data-catch-id="${escapeHtml(pid)}">Bắt lỗi +2</button>`
                : pHandCount === 1 && pUno
                  ? `<span class="uno-tag-uno">UNO!</span>`
                  : `<span class="uno-score-pill">${pScore} điểm</span>`}
            </div>
          </div>
        `;
      })
      .join("");

    const canDraw = isMyTurn && !awaitingStartColor && !st.hasDrawn;
    const canPass = isMyTurn && !awaitingStartColor && Boolean(st.hasDrawn);
    const canCallUno = st.status === "playing" && myHand.length <= 2 && myHand.length > 0 && !myUnoCalled;

    const handCardsHtml = myHand
      .map((card) => {
        const mustPlayDrawn = st.hasDrawn && st.drawnCardId && st.drawnCardId !== card.id;
        const playable = isMyTurn && !awaitingStartColor && !mustPlayDrawn && isPlayable(card, st, myHand);
        const blockedWild4 =
          isMyTurn && !awaitingStartColor && !mustPlayDrawn && card.value === "+4" && !playable;

        const classes = [];
        if (st.hasDrawn && st.drawnCardId === card.id && playable) classes.push("is-drawn-highlight");
        if (playable) classes.push("is-playable");
        else if (isMyTurn) classes.push("is-dim");

        return renderCardHtml(card, {
          dataId: card.id,
          clickable: playable || blockedWild4,
          className: classes.join(" "),
        });
      })
      .join("");

    let turnHint = "Chờ đối thủ...";
    if (st.status === "finished") {
      turnHint = "Ván đấu đã kết thúc";
    } else if (awaitingStartColor) {
      turnHint = isMyTurn ? "Chọn màu bắt đầu cho lá Đổi màu!" : `Chờ ${st.players[activeId]?.name || ""} chọn màu...`;
    } else if (isMyTurn) {
      turnHint = st.hasDrawn
        ? "Đánh lá vừa bốc (viền xanh) hoặc bấm Bỏ qua"
        : "Đến lượt bạn! Chọn bài hợp lệ hoặc bốc bài";
    } else {
      turnHint = `Lượt của ${st.players[activeId]?.name || "đối thủ"}`;
    }

    let modalHtml = "";
    if (st.status === "finished") {
      modalHtml = renderFinishedModal(st);
    } else if (awaitingStartColor && isMyTurn) {
      modalHtml = renderColorPickerModal(
        "Lá mở màn là Đổi màu",
        "Hãy chọn màu bắt đầu cho ván đấu.",
        false
      );
    } else if (pendingWildCardId && isMyTurn) {
      modalHtml = renderColorPickerModal(
        "Chọn màu mới",
        "Chọn 1 màu để chuyển sang cho lượt tiếp theo.",
        true
      );
    }

    const dirText = (st.direction || 1) === 1 ? "↻ Chiều kim đồng hồ" : "↺ Ngược chiều kim";
    const curColorLabel = st.currentColor ? COLOR_NAMES[st.currentColor] : "Chưa chọn";

    containerEl.innerHTML = `
      <div class="uno-root">
        <div class="uno-topbar">
          <div class="uno-topbar-left">
            <span class="uno-title">UNO</span>
            <span class="uno-badge">Phòng: ${escapeHtml(config.roomCode)}</span>
            <span class="uno-badge">Ván ${st.round || 1}</span>
          </div>
          <div class="uno-topbar-actions">
            ${config.isHost ? `<button class="uno-btn" data-action="next-round">Chia lại</button>` : ""}
            <button class="uno-btn uno-btn-danger" data-action="exit">Về sảnh</button>
          </div>
        </div>

        <div class="uno-opponents">${opponentsHtml}</div>

        <div class="uno-table">
          <div class="uno-status-row">
            <span class="uno-color-indicator">
              ${st.currentColor ? `<span class="uno-color-dot c-${escapeHtml(st.currentColor)}"></span>` : ""}
              Màu hiện tại: ${escapeHtml(curColorLabel)}
            </span>
            <span class="uno-dir-pill">${dirText}</span>
          </div>

          <div class="uno-piles">
            <div class="uno-pile-wrap">
              <div class="uno-card uno-card-lg uno-card-back ${canDraw ? "can-draw" : "is-disabled"}"
                   data-action="draw" role="button" tabindex="0" title="Bốc 1 lá bài">
                <div class="uno-card-inner">
                  <div class="uno-card-oval"><span class="uno-back-logo">UNO</span></div>
                </div>
              </div>
              <span class="uno-pile-label">Bốc bài (${deckCount})</span>
            </div>

            <div class="uno-pile-wrap">
              <div class="uno-discard-slot">
                ${topCard ? renderCardHtml(topCard, { large: true }) : ""}
              </div>
              <span class="uno-pile-label">Lá trên cùng</span>
            </div>
          </div>

          <div class="uno-log">${escapeHtml(st.lastAction || "")}</div>
        </div>

        <div class="uno-my-area ${isMyTurn ? "is-turn" : ""}">
          <div class="uno-my-controls">
            <div class="uno-my-meta">
              <span class="uno-badge">${myHand.length} lá • ${myScore} điểm</span>
              ${myHand.length === 1 && myUnoCalled ? `<span class="uno-tag-uno">ĐÃ HÔ UNO!</span>` : ""}
              <span class="uno-turn-hint ${isMyTurn ? "" : "waiting"}">${escapeHtml(turnHint)}</span>
            </div>
            <div class="uno-action-btns">
              ${canCallUno
                ? `<button class="uno-btn uno-btn-uno ${myHand.length === 1 ? "is-urgent" : ""}" data-action="uno">HÔ UNO!</button>`
                : ""}
              ${canDraw ? `<button class="uno-btn uno-btn-primary" data-action="draw">Bốc bài</button>` : ""}
              ${canPass ? `<button class="uno-btn" data-action="pass">Bỏ qua lượt</button>` : ""}
            </div>
          </div>

          <div class="uno-hand ${myHand.length >= 10 ? "many-cards" : ""}">
            ${handCardsHtml || `<span style="color:#94a3b8;font-weight:600;padding-bottom:46px;">Bạn đã hết bài!</span>`}
          </div>
        </div>

        ${modalHtml}
      </div>
    `;
  }

  /* ---------- Lắng nghe sự kiện click ---------- */
  function bindEvents() {
    containerEl.onclick = (e) => {
      const target = e.target;

      // Chọn màu cho Wild / lá mở màn
      const pickBtn = target.closest("[data-pick-color]");
      if (pickBtn) {
        const color = pickBtn.getAttribute("data-pick-color");
        if (currentState && !currentState.currentColor) {
          chooseStartColor(color);
        } else if (pendingWildCardId) {
          const cid = pendingWildCardId;
          pendingWildCardId = null;
          commitPlayCard(cid, color);
          render();
        }
        return;
      }

      // Bắt lỗi quên hô UNO
      const catchBtn = target.closest("[data-catch-id]");
      if (catchBtn) {
        handleCatchUno(catchBtn.getAttribute("data-catch-id"));
        return;
      }

      // Các nút hành động
      const actionEl = target.closest("[data-action]");
      if (actionEl) {
        const act = actionEl.getAttribute("data-action");
        if (act === "draw") handleDrawCard();
        else if (act === "pass") handlePassTurn();
        else if (act === "uno") handleCallUno();
        else if (act === "next-round") handleNextRound();
        else if (act === "cancel-wild") {
          pendingWildCardId = null;
          render();
        } else if (act === "exit") {
          const onExit = config && config.onExit;
          destroy();
          if (typeof onExit === "function") onExit();
        }
        return;
      }

      // Đánh lá bài trên tay
      const cardEl = target.closest(".uno-hand .uno-card[data-card-id]");
      if (cardEl && currentState && currentState.status === "playing") {
        const order = toArray(currentState.turnOrder);
        if (order[currentState.turnIndex] !== config.myId) return;

        const cid = cardEl.getAttribute("data-card-id");
        const myHand = toArray(currentState.hands && currentState.hands[config.myId]);
        const card = myHand.find((c) => c.id === cid);
        if (!card) return;

        if (currentState.hasDrawn && currentState.drawnCardId && currentState.drawnCardId !== cid) {
          showToast("Bạn chỉ được đánh lá vừa bốc hoặc bấm Bỏ qua lượt!");
          cardEl.classList.add("is-shake");
          return;
        }

        if (!isPlayable(card, currentState, myHand)) {
          if (card.value === "+4" && STRICT_WILD4_RULE) {
            showToast(`Luật truyền thống: bạn còn lá màu ${COLOR_NAMES[currentState.currentColor]} nên chưa thể đánh +4!`);
          }
          cardEl.classList.add("is-shake");
          return;
        }

        if (card.value === "wild" || card.value === "+4") {
          if (myHand.length === 1) {
            // Lá cuối cùng thì thắng ngay, không cần hỏi màu
            commitPlayCard(cid, currentState.currentColor);
          } else {
            pendingWildCardId = cid;
            render();
          }
        } else {
          commitPlayCard(cid, null);
        }
      }
    };
  }

  /* ---------- API kết nối với hub.js ---------- */
  function start(options) {
    destroy();
    config = Object.assign(
      {
        containerId: "uno-game-container",
        roomCode: "",
        myId: "",
        players: [],
        isHost: false,
        db: null,
        isMuted: null,
        playSound: null,
        onExit: null,
      },
      options || {}
    );

    const playersList = normalizePlayers(config.players);
    if (playersList.length < 2 || playersList.length > 4) {
      alert("Trò chơi Uno cần tối thiểu 2 người và tối đa 4 người.");
      if (typeof config.onExit === "function") config.onExit();
      return;
    }

    containerEl = document.getElementById(config.containerId);
    if (!containerEl) {
      throw new Error(`Không tìm thấy phần tử #${config.containerId} trong index.html.`);
    }
    containerEl.classList.remove("hidden");
    bindEvents();

    const db = resolveDb(config.db);
    unoRef = db.ref(`rooms/${config.roomCode}/uno`);

    let lastStatus = null;
    stateUnsub = unoRef.on("value", (snap) => {
      const val = snap.val();
      if (!val) {
        if (config.isHost) {
          unoRef.set(createInitialState(playersList, 1, {}));
        }
        currentState = null;
        render();
        return;
      }
      if (lastStatus === "playing" && val.status === "finished") {
        playSfx("win");
      }
      lastStatus = val.status;
      currentState = val;
      if (val.turnOrder && toArray(val.turnOrder)[val.turnIndex] !== config.myId) {
        pendingWildCardId = null;
      }
      render();
    });

    render();
  }

  function destroy() {
    if (unoRef && stateUnsub) {
      unoRef.off("value", stateUnsub);
    }
    stateUnsub = null;
    unoRef = null;
    currentState = null;
    pendingWildCardId = null;
    clearTimeout(toastTimer);
    if (containerEl) {
      containerEl.onclick = null;
      containerEl.innerHTML = "";
      containerEl.classList.add("hidden");
    }
    containerEl = null;
  }

  window.UnoGame = { start, destroy };
})();
