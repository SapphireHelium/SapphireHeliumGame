/**
 * games/uno/uno.js — Trò chơi Uno trực tuyến (2–4 người, luật truyền thống)
 * Chuẩn ES Module + Firebase Realtime Database Modular SDK
 */
import {
  db,
  ref,
  set,
  onValue,
  runTransaction,
  SLOT_META,
  escapeHtml,
} from "../../js/firebase-config.js";

const STRICT_WILD4_RULE = true;

const COLORS = ["r", "y", "g", "b"];
const COLOR_NAMES = {
  r: "Đỏ",
  y: "Vàng",
  g: "Xanh lá",
  b: "Xanh dương",
};

let sharedAudioCtx = null;

function toArray(val) {
  if (Array.isArray(val)) return val.filter(Boolean);
  if (val && typeof val === "object") return Object.values(val).filter(Boolean);
  return [];
}

function nextIndex(idx, dir, len, step = 1) {
  if (len <= 0) return 0;
  return (((idx + dir * step) % len) + len) % len;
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

function buildPlayersFromSlots(slots) {
  const list = [];
  for (let i = 1; i <= 4; i++) {
    const p = slots && slots[i];
    if (!p || !p.pid) continue;
    list.push({
      id: String(p.pid),
      name: String(p.name || `Người chơi ${i}`),
      slot: i,
      color: (SLOT_META[i] && SLOT_META[i].hex) || "#3b82f6",
    });
  }
  list.sort((a, b) => a.slot - b.slot);
  return list;
}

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
  const currentColor = firstCard.color === "w" ? null : firstCard.color;
  const starterName = playerMap[turnOrder[startIdx]].name;
  let lastAction = `Ván ${roundNum} bắt đầu! Lá mở màn: ${cardLabel(firstCard)}.`;

  if (firstCard.value === "wild") {
    lastAction = `Ván ${roundNum} bắt đầu! Lá mở màn là Đổi màu — ${starterName} chọn màu.`;
  } else if (firstCard.value === "skip") {
    turnIndex = nextIndex(startIdx, 1, turnOrder.length, 1);
    lastAction = `Lá mở màn Cấm lượt! ${starterName} mất lượt đầu, đến lượt ${playerMap[turnOrder[turnIndex]].name}.`;
  } else if (firstCard.value === "rev") {
    direction = -1;
    turnIndex = turnOrder.length === 2
      ? nextIndex(startIdx, 1, 2, 1)
      : nextIndex(startIdx, -1, turnOrder.length, 1);
    lastAction = `Lá mở màn Đổi chiều! Đến lượt ${playerMap[turnOrder[turnIndex]].name}.`;
  } else if (firstCard.value === "+2") {
    const taken = drawFromPiles(deck, discard, 2);
    hands[turnOrder[startIdx]].push(...taken);
    turnIndex = nextIndex(startIdx, 1, turnOrder.length, 1);
    lastAction = `Lá mở màn +2! ${starterName} bốc 2 lá và mất lượt đầu.`;
  }

  return {
    phase: "playing",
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
  return card.color === st.currentColor || card.value === top.value;
}

function playTone(type, muted) {
  if (muted) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!sharedAudioCtx) sharedAudioCtx = new AC();
    if (sharedAudioCtx.state === "suspended") sharedAudioCtx.resume();
    const now = sharedAudioCtx.currentTime;

    if (type === "win") {
      [523, 659, 784, 1046].forEach((freq, i) => {
        const o = sharedAudioCtx.createOscillator();
        const g = sharedAudioCtx.createGain();
        o.type = "triangle";
        o.connect(g);
        g.connect(sharedAudioCtx.destination);
        o.frequency.setValueAtTime(freq, now + i * 0.1);
        g.gain.setValueAtTime(0.14, now + i * 0.1);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.28);
        o.start(now + i * 0.1);
        o.stop(now + i * 0.1 + 0.3);
      });
      return;
    }

    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);

    if (type === "play") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.09);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (type === "draw") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (type === "uno") {
      osc.type = "square";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(880, now + 0.09);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.26);
    }
  } catch {
    // Bỏ qua nếu trình duyệt chặn âm thanh
  }
}

function symbolMarkup(value, small = false) {
  const cls = small ? "uno-corner-svg" : "uno-card-svg";
  if (value === "skip") {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><line x1="6" y1="18" x2="18" y2="6"/></svg>`;
  }
  if (value === "rev") {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3l4 4-4 4"/><path d="M3 11V9a2 2 0 0 1 2-2h16"/><path d="M7 21l-4-4 4-4"/><path d="M21 13v2a2 2 0 0 1-2 2H3"/></svg>`;
  }
  if (value === "wild") return "★";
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

export async function forfeitPlayerInUno(roomCode, slot) {
  if (!roomCode || !slot) return;
  const unoRef = ref(db, `rooms/${roomCode}/uno`);

  await runTransaction(unoRef, (st) => {
    if (!st || st.status !== "playing") return undefined;

    const order = toArray(st.turnOrder);
    const players = st.players || {};
    const leavingId = order.find((pid) => Number(players[pid]?.slot) === Number(slot));
    if (!leavingId) return undefined;

    const leavingIdx = order.indexOf(leavingId);
    const leavingName = players[leavingId]?.name || `Ô ${slot}`;
    const newOrder = order.filter((pid) => pid !== leavingId);

    if (newOrder.length === 0) return null;

    const deck = toArray(st.deck);
    const leavingHand = st.hands ? toArray(st.hands[leavingId]) : [];
    if (leavingHand.length > 0) {
      st.deck = shuffle(deck.concat(leavingHand));
    }
    if (st.hands) delete st.hands[leavingId];
    if (st.unoCalled) delete st.unoCalled[leavingId];

    st.turnOrder = newOrder;

    if (newOrder.length === 1) {
      const winnerId = newOrder[0];
      const winnerName = players[winnerId]?.name || "Người chơi còn lại";
      st.status = "finished";
      st.turnIndex = 0;
      st.hasDrawn = false;
      st.drawnCardId = null;
      st.pendingWinner = {
        id: winnerId,
        name: winnerName,
        pointsGained: 0,
        breakdown: {},
        byForfeit: true,
      };
      st.lastAction = `${leavingName} đã rời phòng — ${winnerName} chiến thắng!`;
      st.updatedAt = Date.now();
      return st;
    }

    let nextTurn = Number(st.turnIndex) || 0;
    if (leavingIdx < nextTurn) {
      nextTurn -= 1;
    } else if (leavingIdx === nextTurn) {
      st.hasDrawn = false;
      st.drawnCardId = null;
      if ((st.direction || 1) === -1) {
        nextTurn = (leavingIdx - 1 + newOrder.length) % newOrder.length;
      }
    }
    if (nextTurn >= newOrder.length) nextTurn = 0;

    st.turnIndex = nextTurn;
    st.lastAction = `${leavingName} đã rời phòng. Đến lượt ${players[newOrder[nextTurn]]?.name || "người tiếp theo"}.`;
    st.updatedAt = Date.now();
    return st;
  });
}

export function mountUno(container, ctx) {
  const {
    roomCode,
    myPid,
    getSlots,
    getHostSlot,
    isMuted,
    showToast,
    onBackToLobby,
  } = ctx;

  const unoRef = ref(db, `rooms/${roomCode}/uno`);
  let currentSlots = getSlots ? getSlots() : {};
  let currentHostSlot = getHostSlot ? getHostSlot() : null;
  let currentMySlot = ctx.mySlot;
  let currentState = null;
  let pendingWildCardId = null;
  let lastStatus = null;
  let initInFlight = false;
  let destroyed = false;

  function checkIsHost() {
    const hs = getHostSlot ? getHostSlot() : currentHostSlot;
    return hs != null && Number(currentMySlot) === Number(hs);
  }

  function getLivePlayers() {
    const slots = getSlots ? getSlots() : currentSlots;
    return buildPlayersFromSlots(slots);
  }

  function notify(msg, type = "info") {
    if (typeof showToast === "function") showToast(msg, type);
  }

  function sfx(type) {
    const muted = typeof isMuted === "function" ? Boolean(isMuted()) : false;
    playTone(type, muted);
  }

  async function ensureInitialized() {
    if (initInFlight || destroyed || !checkIsHost()) return;
    const playersList = getLivePlayers();
    if (playersList.length < 2) return;

    initInFlight = true;
    try {
      await runTransaction(unoRef, (cur) => {
        if (cur && cur.phase !== "init" && cur.turnOrder && cur.players) return undefined;
        return createInitialState(playersList, 1, {});
      });
    } catch (err) {
      console.error("Lỗi khởi tạo Uno:", err);
      notify("Không thể chia bài Uno. Kiểm tra kết nối Firebase!", "error");
    } finally {
      initInFlight = false;
    }
  }

  async function chooseStartColor(color) {
    try {
      const res = await runTransaction(unoRef, (st) => {
        if (!st || st.status !== "playing") return undefined;
        const order = toArray(st.turnOrder);
        if (order[st.turnIndex] !== myPid || st.currentColor) return undefined;
        const pName = st.players?.[myPid]?.name || "Người chơi";
        st.currentColor = color;
        st.lastAction = `${pName} chọn màu bắt đầu là ${COLOR_NAMES[color]}.`;
        st.updatedAt = Date.now();
        return st;
      });
      if (res && res.committed) sfx("play");
    } catch (err) {
      console.error(err);
      notify("Lỗi đồng bộ khi chọn màu.", "error");
    }
  }

  async function commitPlayCard(cardId, chosenColor) {
    try {
      const res = await runTransaction(unoRef, (st) => {
        if (!st || st.status !== "playing" || !st.currentColor || !st.players) return undefined;
        const order = toArray(st.turnOrder);
        if (order[st.turnIndex] !== myPid) return undefined;

        const myHand = toArray(st.hands && st.hands[myPid]);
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
        if (!st.unoCalled) st.unoCalled = {};
        if (!st.scores) st.scores = {};
        st.hands[myPid] = newHand;

        let dir = st.direction || 1;
        let nextIdx = st.turnIndex;
        let nextColor = card.color === "w" ? chosenColor : card.color;
        if (!nextColor || !COLORS.includes(nextColor)) nextColor = st.currentColor;

        const playerName = st.players[myPid]?.name || "Bạn";
        let msg = `${playerName} đánh ${cardLabel(card)}.`;

        if (myHand.length >= 3) st.unoCalled[myPid] = false;

        if (card.value === "wild") {
          msg = `${playerName} đánh Đổi màu → ${COLOR_NAMES[nextColor]}.`;
          nextIdx = nextIndex(st.turnIndex, dir, order.length, 1);
        } else if (card.value === "+4") {
          const victimIdx = nextIndex(st.turnIndex, dir, order.length, 1);
          const victimId = order[victimIdx];
          const victimHand = toArray(st.hands[victimId]);
          st.hands[victimId] = victimHand.concat(drawFromPiles(deck, discard, 4));
          st.unoCalled[victimId] = false;
          nextIdx = nextIndex(st.turnIndex, dir, order.length, 2);
          msg = `${playerName} đánh Đổi màu +4 → ${COLOR_NAMES[nextColor]}! ${st.players[victimId]?.name || "Đối thủ"} bốc 4 lá và mất lượt.`;
        } else if (card.value === "+2") {
          const victimIdx = nextIndex(st.turnIndex, dir, order.length, 1);
          const victimId = order[victimIdx];
          const victimHand = toArray(st.hands[victimId]);
          st.hands[victimId] = victimHand.concat(drawFromPiles(deck, discard, 2));
          st.unoCalled[victimId] = false;
          nextIdx = nextIndex(st.turnIndex, dir, order.length, 2);
          msg = `${playerName} đánh +2! ${st.players[victimId]?.name || "Đối thủ"} bốc 2 lá và mất lượt.`;
        } else if (card.value === "skip") {
          const victimIdx = nextIndex(st.turnIndex, dir, order.length, 1);
          const victimId = order[victimIdx];
          nextIdx = nextIndex(st.turnIndex, dir, order.length, 2);
          msg = `${playerName} Cấm lượt ${st.players[victimId]?.name || "đối thủ"}!`;
        } else if (card.value === "rev") {
          dir = -dir;
          if (order.length === 2) {
            nextIdx = nextIndex(st.turnIndex, dir, order.length, 2);
            msg = `${playerName} đánh Đổi chiều (2 người: được đi tiếp)!`;
          } else {
            nextIdx = nextIndex(st.turnIndex, dir, order.length, 1);
            msg = `${playerName} Đổi chiều vòng đánh!`;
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

        if (newHand.length === 0) {
          let gained = 0;
          const breakdown = {};
          order.forEach((pid) => {
            if (pid === myPid) {
              breakdown[pid] = 0;
              return;
            }
            const pts = toArray(st.hands[pid]).reduce((sum, c) => sum + cardPoints(c), 0);
            breakdown[pid] = pts;
            gained += pts;
          });
          st.scores[myPid] = (Number(st.scores[myPid]) || 0) + gained;
          st.status = "finished";
          st.pendingWinner = {
            id: myPid,
            name: playerName,
            pointsGained: gained,
            breakdown,
          };
          st.lastAction = `${playerName} đã hết bài và thắng ván ${st.round || 1} (+${gained} điểm)!`;
        } else {
          st.lastAction = msg;
        }

        st.updatedAt = Date.now();
        return st;
      });
      if (res && res.committed) sfx("play");
    } catch (err) {
      console.error(err);
      notify("Lỗi đồng bộ khi đánh bài. Thử lại nhé!", "error");
    }
  }

  async function handleDrawCard() {
    let feedback = "";
    try {
      const res = await runTransaction(unoRef, (st) => {
        feedback = "";
        if (!st || st.status !== "playing" || !st.currentColor || !st.players) return undefined;
        const order = toArray(st.turnOrder);
        if (order[st.turnIndex] !== myPid || st.hasDrawn) return undefined;

        const deck = toArray(st.deck);
        const discard = toArray(st.discard);
        const drawnArr = drawFromPiles(deck, discard, 1);
        if (!drawnArr.length) return undefined;

        const card = drawnArr[0];
        const myHand = toArray(st.hands && st.hands[myPid]).concat(card);
        if (!st.hands) st.hands = {};
        if (!st.unoCalled) st.unoCalled = {};
        st.hands[myPid] = myHand;
        st.deck = deck;
        st.discard = discard;
        st.unoCalled[myPid] = false;

        const playerName = st.players[myPid]?.name || "Bạn";
        if (isPlayable(card, st, myHand)) {
          st.hasDrawn = true;
          st.drawnCardId = card.id;
          st.lastAction = `${playerName} bốc 1 lá bài (đang chọn đánh hoặc bỏ qua).`;
          feedback = `Bạn bốc trúng ${cardLabel(card)} — có thể đánh ngay hoặc Bỏ qua.`;
        } else {
          st.hasDrawn = false;
          st.drawnCardId = null;
          st.turnIndex = nextIndex(st.turnIndex, st.direction || 1, order.length, 1);
          st.lastAction = `${playerName} bốc 1 lá bài và mất lượt.`;
          feedback = `Bạn bốc trúng ${cardLabel(card)} (chưa đánh được).`;
        }
        st.updatedAt = Date.now();
        return st;
      });
      if (res && res.committed) {
        sfx("draw");
        if (feedback) notify(feedback, "info");
      }
    } catch (err) {
      console.error(err);
      notify("Lỗi khi bốc bài.", "error");
    }
  }

  async function handlePassTurn() {
    try {
      await runTransaction(unoRef, (st) => {
        if (!st || st.status !== "playing" || !st.players) return undefined;
        const order = toArray(st.turnOrder);
        if (order[st.turnIndex] !== myPid || !st.hasDrawn) return undefined;
        st.hasDrawn = false;
        st.drawnCardId = null;
        st.turnIndex = nextIndex(st.turnIndex, st.direction || 1, order.length, 1);
        st.lastAction = `${st.players[myPid]?.name || "Bạn"} giữ lại lá vừa bốc và bỏ qua lượt.`;
        st.updatedAt = Date.now();
        return st;
      });
    } catch (err) {
      console.error(err);
    }
  }

  async function handleCallUno() {
    try {
      const res = await runTransaction(unoRef, (st) => {
        if (!st || st.status !== "playing" || !st.players) return undefined;
        const myHand = toArray(st.hands && st.hands[myPid]);
        if (myHand.length > 2 || myHand.length === 0) return undefined;
        if (!st.unoCalled) st.unoCalled = {};
        if (st.unoCalled[myPid]) return undefined;
        st.unoCalled[myPid] = true;
        st.lastAction = `${st.players[myPid]?.name || "Bạn"} hô UNO!`;
        st.updatedAt = Date.now();
        return st;
      });
      if (res && res.committed) {
        sfx("uno");
        notify("UNO!", "warn");
      }
    } catch (err) {
      console.error(err);
    }
  }

  async function handleCatchUno(targetId) {
    if (!targetId || targetId === myPid) return;
    try {
      const res = await runTransaction(unoRef, (st) => {
        if (!st || st.status !== "playing" || !st.players) return undefined;
        const tHand = toArray(st.hands && st.hands[targetId]);
        const alreadyCalled = Boolean(st.unoCalled && st.unoCalled[targetId]);
        if (tHand.length !== 1 || alreadyCalled) return undefined;

        const deck = toArray(st.deck);
        const discard = toArray(st.discard);
        st.hands[targetId] = tHand.concat(drawFromPiles(deck, discard, 2));
        st.deck = deck;
        st.discard = discard;
        if (!st.unoCalled) st.unoCalled = {};
        st.unoCalled[targetId] = false;
        const catcher = st.players[myPid]?.name || "Đối thủ";
        const target = st.players[targetId]?.name || "Người chơi";
        st.lastAction = `${catcher} bắt lỗi ${target} quên hô UNO! Phạt +2 lá!`;
        st.updatedAt = Date.now();
        return st;
      });
      if (res && res.committed) sfx("uno");
    } catch (err) {
      console.error(err);
    }
  }

  async function handleNextRound() {
    if (!checkIsHost()) {
      notify("Chỉ chủ phòng mới có thể chia lại / bắt đầu ván mới.", "warn");
      return;
    }
    const playersList = getLivePlayers();
    if (playersList.length < 2) {
      notify("Cần ít nhất 2 người chơi trong phòng để bắt đầu ván mới!", "warn");
      return;
    }
    const nextRoundNum = (Number(currentState?.round) || 0) + 1;
    const prevScores = currentState?.scores || {};
    try {
      await set(unoRef, createInitialState(playersList, nextRoundNum, prevScores));
    } catch (err) {
      console.error(err);
      notify("Không thể bắt đầu ván mới.", "error");
    }
  }

  function renderColorPickerModal(titleText, subtitleText, canCancel) {
    const cancelBtn = canCancel
      ? `<button class="uno-btn" data-action="cancel-wild" type="button">Hủy</button>`
      : "";
    return `
      <div class="uno-modal-backdrop">
        <div class="uno-modal">
          <h3>${escapeHtml(titleText)}</h3>
          <p>${escapeHtml(subtitleText)}</p>
          <div class="uno-color-grid">
            <button class="uno-color-pick pick-r" data-pick-color="r" type="button">Đỏ</button>
            <button class="uno-color-pick pick-y" data-pick-color="y" type="button">Vàng</button>
            <button class="uno-color-pick pick-g" data-pick-color="g" type="button">Xanh lá</button>
            <button class="uno-color-pick pick-b" data-pick-color="b" type="button">Xanh dương</button>
          </div>
          <div class="uno-modal-actions">${cancelBtn}</div>
        </div>
      </div>
    `;
  }

  function renderFinishedModal(st) {
    const order = toArray(st.turnOrder);
    const winner = st.pendingWinner || { id: "", name: "Người chiến thắng", pointsGained: 0, breakdown: {} };
    const isHost = checkIsHost();
    const canReplay = getLivePlayers().length >= 2;

    const rows = order
      .map((pid) => {
        const p = st.players?.[pid] || { name: pid, color: "#94a3b8" };
        const isWin = pid === winner.id;
        const leftCount = toArray(st.hands && st.hands[pid]).length;
        const total = Number(st.scores && st.scores[pid]) || 0;
        const ptsText = isWin
          ? (winner.byForfeit ? "Thắng (đối thủ rời)" : `+${winner.pointsGained} điểm`)
          : `Còn ${leftCount} lá (${winner.breakdown?.[pid] ?? 0}đ)`;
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

    const replayBtn = isHost
      ? `<button class="uno-btn uno-btn-primary" data-action="next-round" type="button" ${canReplay ? "" : "disabled"}>Ván tiếp theo</button>`
      : `<span style="color:#94a3b8;font-size:0.86rem;align-self:center;">Chờ chủ phòng bắt đầu ván mới...</span>`;

    const subText = winner.byForfeit
      ? "Các người chơi khác đã rời khỏi phòng."
      : `Nhận <strong>+${winner.pointsGained}</strong> điểm từ bài còn lại trên tay đối thủ.`;

    return `
      <div class="uno-modal-backdrop">
        <div class="uno-modal">
          <h3>🎉 ${escapeHtml(winner.name)} thắng ván ${st.round || 1}!</h3>
          <p>${subText}</p>
          <div class="uno-result-list">${rows}</div>
          <div class="uno-modal-actions">
            ${replayBtn}
            <button class="uno-btn" data-action="exit" type="button">Về sảnh chờ</button>
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    if (destroyed || !container) return;
    const prevHandScroll = container.querySelector(".uno-hand")?.scrollLeft || 0;
    const isHost = checkIsHost();
    const st = currentState;

    if (!st || st.phase === "init" || !st.turnOrder || !st.players) {
      const waitMsg = getLivePlayers().length < 2
        ? "Đang chờ đủ 2 người chơi trong phòng để chia bài Uno..."
        : "Đang chia bài Uno...";
      container.innerHTML = `
        <div class="uno-root">
          <div class="uno-topbar">
            <div class="uno-topbar-left">
              <span class="uno-title">UNO</span>
              <span class="uno-badge">Phòng: ${escapeHtml(roomCode)}</span>
            </div>
            <div class="uno-topbar-actions">
              <button class="uno-btn uno-btn-danger" data-action="exit" type="button">Về sảnh</button>
            </div>
          </div>
          <div class="uno-table">
            <div class="uno-log">${escapeHtml(waitMsg)}</div>
          </div>
        </div>`;
      return;
    }

    const order = toArray(st.turnOrder);
    const myPos = order.indexOf(myPid);
    const isSpectator = myPos === -1;
    const activeId = order[st.turnIndex];
    const isMyTurn = !isSpectator && st.status === "playing" && activeId === myPid;
    const myHand = isSpectator ? [] : toArray(st.hands && st.hands[myPid]);
    const topCard = getTopCard(st);
    const deckCount = toArray(st.deck).length;
    const myScore = Number(st.scores && st.scores[myPid]) || 0;
    const myUnoCalled = Boolean(st.unoCalled && st.unoCalled[myPid]);
    const awaitingStartColor = st.status === "playing" && !st.currentColor;

    const opponentIds = [];
    if (!isSpectator) {
      for (let i = 1; i < order.length; i++) {
        opponentIds.push(order[(myPos + i) % order.length]);
      }
    } else {
      order.forEach((id) => opponentIds.push(id));
    }

    const opponentsHtml = opponentIds
      .map((pid) => {
        const p = st.players[pid] || { name: pid, color: "#94a3b8" };
        const pHandCount = toArray(st.hands && st.hands[pid]).length;
        const pScore = Number(st.scores && st.scores[pid]) || 0;
        const pUno = Boolean(st.unoCalled && st.unoCalled[pid]);
        const canCatch = !isSpectator && st.status === "playing" && pHandCount === 1 && !pUno;
        const minis = Array.from({ length: Math.min(pHandCount, 7) })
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
                ? `<button class="uno-btn-catch" data-catch-id="${escapeHtml(pid)}" type="button">Bắt lỗi +2</button>`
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
    const canCallUno = !isSpectator && st.status === "playing" && myHand.length <= 2 && myHand.length > 0 && !myUnoCalled;

    const handCardsHtml = myHand
      .map((card) => {
        const mustPlayDrawn = st.hasDrawn && st.drawnCardId && st.drawnCardId !== card.id;
        const playable = isMyTurn && !awaitingStartColor && !mustPlayDrawn && isPlayable(card, st, myHand);
        const blockedWild4 = isMyTurn && !awaitingStartColor && !mustPlayDrawn && card.value === "+4" && !playable;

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
    if (isSpectator) {
      turnHint = "Bạn đang theo dõi ván hiện tại (sẽ tham gia từ ván sau).";
    } else if (st.status === "finished") {
      turnHint = "Ván đấu đã kết thúc.";
    } else if (awaitingStartColor) {
      turnHint = isMyTurn
        ? "Lá mở màn là Đổi màu — hãy chọn màu bắt đầu!"
        : `Chờ ${st.players[activeId]?.name || "đối thủ"} chọn màu bắt đầu...`;
    } else if (isMyTurn) {
      turnHint = st.hasDrawn
        ? "Bạn vừa bốc được lá hợp lệ — đánh ngay hoặc bấm Bỏ qua."
        : "Đến lượt của bạn! Hãy đánh 1 lá hoặc bốc bài.";
    } else {
      turnHint = `Đang đến lượt ${st.players[activeId]?.name || "đối thủ"}...`;
    }

    const activeColorLabel = st.currentColor ? COLOR_NAMES[st.currentColor] : "Chưa chọn";
    const dirLabel = (st.direction || 1) === 1 ? "⟳ Thuận chiều" : "⟲ Ngược chiều";

    let modalHtml = "";
    if (st.status === "finished") {
      modalHtml = renderFinishedModal(st);
    } else if (awaitingStartColor && isMyTurn) {
      modalHtml = renderColorPickerModal("Chọn màu bắt đầu", "Lá mở màn là lá Đổi màu.", false);
    } else if (pendingWildCardId && isMyTurn) {
      modalHtml = renderColorPickerModal("Chọn màu muốn đổi", "Chọn 1 trong 4 màu để tiếp tục vòng đánh.", true);
    }

    container.innerHTML = `
      <div class="uno-root">
        <div class="uno-topbar">
          <div class="uno-topbar-left">
            <span class="uno-title">UNO</span>
            <span class="uno-badge">Ván ${st.round || 1}</span>
            <span class="uno-badge">Phòng: ${escapeHtml(roomCode)}</span>
            <span class="uno-badge">Điểm của bạn: ${myScore}</span>
          </div>
          <div class="uno-topbar-actions">
            ${isHost ? `<button class="uno-btn uno-btn-danger" data-action="exit" type="button">Về sảnh</button>` : ""}
          </div>
        </div>

        <div class="uno-opponents">${opponentsHtml}</div>

        <div class="uno-table">
          <div class="uno-status-row">
            <div class="uno-color-indicator">
              <span class="uno-color-dot c-${escapeHtml(st.currentColor || "w")}"></span>
              <span>Màu hiện tại: ${escapeHtml(activeColorLabel)}</span>
            </div>
            <div class="uno-dir-pill">${dirLabel}</div>
          </div>

          <div class="uno-piles">
            <div class="uno-pile-wrap">
              <div class="uno-card uno-card-lg uno-deck-card ${canDraw ? "" : "is-disabled"}" data-action="draw" role="button" tabindex="0">
                <div class="uno-card-inner">
                  <div class="uno-card-oval"><span class="uno-deck-text">UNO</span></div>
                </div>
              </div>
              <span class="uno-pile-label">Chồng rút (${deckCount} lá)</span>
            </div>

            <div class="uno-pile-wrap">
              <div class="uno-discard-slot">
                ${topCard ? renderCardHtml(topCard, { large: true }) : ""}
              </div>
              <span class="uno-pile-label">${topCard ? escapeHtml(cardLabel(topCard)) : "Bài đánh"}</span>
            </div>
          </div>

          <div class="uno-log">${escapeHtml(st.lastAction || "")}</div>
        </div>

        <div class="uno-hand-area">
          <div class="uno-hand-bar">
            <span class="uno-turn-hint ${isMyTurn ? "is-my-turn" : ""}">${escapeHtml(turnHint)}</span>
            <div class="uno-hand-actions">
              ${canDraw ? `<button class="uno-btn uno-btn-primary" data-action="draw" type="button">Bốc 1 lá</button>` : ""}
              ${canPass ? `<button class="uno-btn" data-action="pass" type="button">Bỏ qua</button>` : ""}
              ${canCallUno ? `<button class="uno-btn uno-btn-uno is-urgent" data-action="uno" type="button">HÔ UNO!</button>` : ""}
            </div>
          </div>
          <div class="uno-hand">${handCardsHtml || `<span style="color:#94a3b8;font-size:0.9rem;">Không có bài trên tay.</span>`}</div>
        </div>

        ${modalHtml}
      </div>
    `;

    const handEl = container.querySelector(".uno-hand");
    if (handEl) handEl.scrollLeft = prevHandScroll;
  }

  function onClick(e) {
    const actionBtn = e.target.closest("[data-action]");
    if (actionBtn) {
      const action = actionBtn.dataset.action;
      if (action === "exit" && typeof onBackToLobby === "function") {
        onBackToLobby();
      } else if (action === "draw") {
        handleDrawCard();
      } else if (action === "pass") {
        handlePassTurn();
      } else if (action === "uno") {
        handleCallUno();
      } else if (action === "cancel-wild") {
        pendingWildCardId = null;
        render();
      } else if (action === "next-round") {
        handleNextRound();
      }
      return;
    }

    const pickColorBtn = e.target.closest("[data-pick-color]");
    if (pickColorBtn) {
      const color = pickColorBtn.dataset.pickColor;
      if (currentState && currentState.status === "playing" && !currentState.currentColor) {
        chooseStartColor(color);
      } else if (pendingWildCardId) {
        const cid = pendingWildCardId;
        pendingWildCardId = null;
        commitPlayCard(cid, color);
      }
      return;
    }

    const catchBtn = e.target.closest("[data-catch-id]");
    if (catchBtn) {
      handleCatchUno(catchBtn.dataset.catchId);
      return;
    }

    const cardEl = e.target.closest("[data-card-id]");
    if (cardEl && currentState && currentState.status === "playing") {
      const cardId = cardEl.dataset.cardId;
      const order = toArray(currentState.turnOrder);
      if (order[currentState.turnIndex] !== myPid) return;
      if (!currentState.currentColor) return;

      const myHand = toArray(currentState.hands && currentState.hands[myPid]);
      const card = myHand.find((c) => c.id === cardId);
      if (!card) return;

      if (currentState.hasDrawn && currentState.drawnCardId && currentState.drawnCardId !== cardId) {
        notify("Bạn chỉ được đánh lá vừa bốc hoặc bấm Bỏ qua!", "warn");
        return;
      }

      if (!isPlayable(card, currentState, myHand)) {
        if (card.value === "+4" && STRICT_WILD4_RULE) {
          notify("Bạn đang có lá cùng màu nên chưa được đánh Đổi màu +4!", "warn");
        }
        return;
      }

      if (card.color === "w") {
        pendingWildCardId = card.id;
        render();
      } else {
        commitPlayCard(card.id, card.color);
      }
    }
  }

  container.addEventListener("click", onClick);

  const unsub = onValue(unoRef, (snap) => {
    if (destroyed) return;
    currentState = snap.val();
    if (!currentState || currentState.phase === "init") {
      ensureInitialized();
    }
    if (currentState?.status === "finished" && lastStatus !== "finished") {
      sfx("win");
    }
    lastStatus = currentState?.status || null;
    render();
  });

  render();

  return {
    updateRoom(next) {
      currentSlots = next.slots;
      currentHostSlot = next.hostSlot;
      currentMySlot = next.mySlot;
      if (!currentState || currentState.phase === "init") {
        ensureInitialized();
      }
      render();
    },
    destroy() {
      destroyed = true;
      container.removeEventListener("click", onClick);
      if (typeof unsub === "function") unsub();
    },
  };
}
