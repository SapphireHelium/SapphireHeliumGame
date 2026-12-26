/**
 * games/coca/coca.js — Cờ Cá Ngựa Tiêu Chuẩn (2–4 người, 1 hoặc 2 xúc xắc)
 * Quân ngựa Chibi SVG + Âm thanh đi từng ô / đá quân / về đích (Web Audio API)
 */
import {
  db,
  ref,
  set,
  update,
  onValue,
  runTransaction,
  serverNow,
  SLOT_META,
  escapeHtml,
} from "../../js/firebase-config.js";
import { audio } from "../../js/audio.js";

// Đường đua 56 ô chuẩn trên lưới 15x15 (tọa độ [row, col] 1-indexed)
const TRACK_56 = [
  // Cạnh trên-trái đi vào từ cửa Xanh (slot 1) -> hướng phải
  [7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6],
  // Rẽ lên cạnh trái trên
  [6, 7], [5, 7], [4, 7], [3, 7], [2, 7], [1, 7],
  [1, 8], [1, 9],
  // Xuống cạnh phải trên (cửa Đỏ - slot 2 tại index 14)
  [2, 9], [3, 9], [4, 9], [5, 9], [6, 9],
  [7, 10], [7, 11], [7, 12], [7, 13], [7, 14], [7, 15],
  [8, 15], [9, 15], [9, 14],
  // Vào trong -> xuống cạnh dưới phải (cửa Vàng - slot 3 tại index 28)
  [9, 13], [9, 12], [9, 11], [9, 10],
  [10, 9], [11, 9], [12, 9], [13, 9], [14, 9], [15, 9],
  [15, 8], [15, 7],
  // Lên cạnh trái dưới (cửa Xanh lá - slot 4 tại index 42)
  [14, 7], [13, 7], [12, 7], [11, 7], [10, 7],
  [9, 6], [9, 5], [9, 4], [9, 3], [9, 2], [9, 1],
  [8, 1],
  // Chốt lại 56 ô (đảm bảo đúng 56 bước tròn)
  [7, 1], [7, 2], [7, 3], [7, 4],
];

// Chuẩn hóa chính xác 52-56 ô không trùng tọa độ cho 4 hướng đối xứng
const RING = [
  // Slot 1 start (0): [7,2] -> đi phải -> lên -> phải -> xuống -> phải -> xuống -> trái -> xuống -> trái -> lên -> trái -> lên
  [7, 2], [7, 3], [7, 4], [7, 5], [7, 6], [7, 7],
  [6, 7], [5, 7], [4, 7], [3, 7], [2, 7], [1, 7],
  [1, 8],
  [1, 9], [2, 9], [3, 9], [4, 9], [5, 9], [6, 9],
  [7, 9], [7, 10], [7, 11], [7, 12], [7, 13], [7, 14],
  [7, 15], [8, 15],
  [9, 15], [9, 14], [9, 13], [9, 12], [9, 11], [9, 10],
  [9, 9], [10, 9], [11, 9], [12, 9], [13, 9], [14, 9],
  [15, 9], [15, 8],
  [15, 7], [14, 7], [13, 7], [12, 7], [11, 7], [10, 7],
  [9, 7], [9, 6], [9, 5], [9, 4], [9, 3], [9, 2],
  [9, 1], [8, 1], [7, 1],
];

const RING_LEN = RING.length; // 56 ô chuẩn

const START_INDEX = {
  1: 0,   // Xanh dương [7,2]
  2: 14,  // Đỏ [2,9]
  3: 28,  // Vàng [9,14]
  4: 42,  // Xanh lá [14,7]
};

// Cột đích 1..6 cho từng màu
const HOME_COLS = {
  1: [[8, 2], [8, 3], [8, 4], [8, 5], [8, 6], [8, 7]],
  2: [[2, 8], [3, 8], [4, 8], [5, 8], [6, 8], [7, 8]],
  3: [[8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9]],
  4: [[14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8]],
};

const HORSE_COLORS = {
  1: { body: "#3b82f6", dark: "#1d4ed8", mane: "#fde047", cheek: "#93c5fd" },
  2: { body: "#ef4444", dark: "#b91c1c", mane: "#fef08a", cheek: "#fca5a5" },
  3: { body: "#facc15", dark: "#ca8a04", mane: "#fb923c", cheek: "#fef08a" },
  4: { body: "#22c55e", dark: "#15803d", mane: "#fde047", cheek: "#86efac" },
};

// Quân ngựa Chibi SVG đáng yêu
function chibiHorseSvg(slot) {
  const c = HORSE_COLORS[slot] || HORSE_COLORS[1];
  return `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <!-- Đế tròn -->
      <ellipse cx="32" cy="56" rx="18" ry="6" fill="rgba(0,0,0,0.28)"/>
      <ellipse cx="32" cy="54" rx="16" ry="5" fill="${c.dark}" stroke="#ffffff" stroke-width="2"/>
      <!-- Bờm sau -->
      <path d="M22 18 C12 20, 10 34, 18 42 C16 32, 20 26, 26 24 Z" fill="${c.mane}" stroke="${c.dark}" stroke-width="2" stroke-linejoin="round"/>
      <!-- Thân nhỏ chibi -->
      <path d="M20 52 C20 38, 24 32, 32 32 C40 32, 44 38, 44 52 Z" fill="${c.body}" stroke="#ffffff" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Tai -->
      <path d="M22 18 L18 6 L29 14 Z" fill="${c.body}" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>
      <path d="M35 14 L42 6 L40 18 Z" fill="${c.body}" stroke="#ffffff" stroke-width="2" stroke-linejoin="round"/>
      <!-- Đầu chibi to tròn -->
      <path d="M18 28 C18 14, 44 12, 48 24 C52 28, 52 36, 44 38 C36 40, 18 38, 18 28 Z" fill="${c.body}" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round"/>
      <!-- Mõm -->
      <ellipse cx="45" cy="31" rx="7" ry="6" fill="#fef3c7" stroke="${c.dark}" stroke-width="1.6"/>
      <circle cx="47" cy="30" r="1.4" fill="#78350f"/>
      <!-- Bờm mái -->
      <path d="M22 16 C28 10, 38 12, 40 18 C34 16, 28 18, 24 22 Z" fill="${c.mane}" stroke="${c.dark}" stroke-width="1.5"/>
      <!-- Mắt to long lanh -->
      <circle cx="32" cy="25" r="4.8" fill="#0f172a"/>
      <circle cx="30.5" cy="23.5" r="1.8" fill="#ffffff"/>
      <circle cx="33.8" cy="26.5" r="0.9" fill="#ffffff"/>
      <!-- Má hồng -->
      <ellipse cx="26" cy="31" rx="3.4" ry="2" fill="#fb7185" opacity="0.72"/>
    </svg>
  `;
}

// Âm thanh chuyên biệt cho Cờ Cá Ngựa
function sfxStep() {
  audio.playTone(320 + Math.random() * 110, 0.055, "triangle", 0.08, 190);
}

function sfxDice() {
  [520, 410, 620, 360].forEach((f, i) => {
    setTimeout(() => audio.playTone(f, 0.05, "square", 0.035), i * 55);
  });
}

function sfxKick() {
  audio.playTone(180, 0.16, "sawtooth", 0.12, 70);
  setTimeout(() => audio.playTone(620, 0.14, "triangle", 0.1, 220), 60);
}

function sfxHome() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    setTimeout(() => audio.playTone(f, 0.18, "triangle", 0.095), i * 75);
  });
}

function sfxWin() {
  [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
    setTimeout(() => audio.playTone(f, 0.28, "triangle", 0.1), i * 95);
  });
}

// Vẽ mặt xúc xắc 1..6
const DIE_PATTERNS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function renderDieHtml(val, extraCls = "", dieIdx = 0) {
  const dots = DIE_PATTERNS[val] || [];
  let cells = "";
  for (let i = 0; i < 9; i++) {
    cells += dots.includes(i) ? `<span class="ccn-pip"></span>` : `<span></span>`;
  }
  return `<div class="ccn-die ${extraCls}" data-val="${val}" data-die-idx="${dieIdx}">${cells}</div>`;
}

// Trạng thái 1 quân ngựa:
// { state: "yard" | "track" | "home", pos: number }
// - track: pos là số bước đã đi từ cửa xuất phát (0 .. 55)
// - home: pos là bậc đích (1 .. 6)
function ringPosOf(slot, steps) {
  return (START_INDEX[slot] + steps) % RING_LEN;
}

function isSpawnRoll(dice, mode) {
  if (mode === 1) return dice[0] === 1 || dice[0] === 6;
  return dice[0] === dice[1] || dice.includes(6);
}

function isExtraTurnRoll(dice, mode) {
  if (mode === 1) return dice[0] === 6;
  return dice[0] === dice[1] || dice[0] === 6 || dice[1] === 6;
}

function isBlockedOnTrack(st, slot, fromSteps, toSteps) {
  // Kiểm tra có quân nào cản trên đường từ (fromSteps + 1) đến (toSteps - 1) không
  const order = st.turnOrder || [];
  for (let step = fromSteps + 1; step < toSteps; step++) {
    const rIdx = ringPosOf(slot, step);
    for (const s of order) {
      const pcs = st.pieces?.[s] || [];
      for (const p of pcs) {
        if (p.state === "track" && ringPosOf(s, p.pos) === rIdx) {
          return true;
        }
      }
    }
  }
  return false;
}

function isOccupiedBySelf(st, slot, stateType, targetPos) {
  const pcs = st.pieces?.[slot] || [];
  return pcs.some((p) => p.state === stateType && p.pos === targetPos);
}

function isOccupiedByEnemyOnTrack(st, slot, targetRingIdx) {
  const order = st.turnOrder || [];
  for (const s of order) {
    if (Number(s) === Number(slot)) continue;
    const pcs = st.pieces?.[s] || [];
    for (let i = 0; i < pcs.length; i++) {
      const p = pcs[i];
      if (p.state === "track" && ringPosOf(s, p.pos) === targetRingIdx) {
        return { slot: s, pieceIdx: i };
      }
    }
  }
  return null;
}

// Tính nước đi hợp lệ cho 1 quân với 1 giá trị xúc xắc
function canMovePiece(st, slot, pieceIdx, dieVal) {
  const p = st.pieces?.[slot]?.[pieceIdx];
  if (!p) return null;

  if (p.state === "yard") {
    // Xuất chuồng khi xúc xắc là 6 (hoặc 1 nếu chế độ 1 xúc xắc)
    if (st.diceMode === 1 ? (dieVal === 1 || dieVal === 6) : dieVal === 6) {
      const startRing = START_INDEX[slot];
      if (isOccupiedBySelf(st, slot, "track", 0)) return null;
      return { action: "spawn", toState: "track", toPos: 0, kick: isOccupiedByEnemyOnTrack(st, slot, startRing) };
    }
    return null;
  }

  if (p.state === "track") {
    const nextSteps = p.pos + dieVal;
    if (nextSteps < RING_LEN) {
      if (isBlockedOnTrack(st, slot, p.pos, nextSteps)) return null;
      if (isOccupiedBySelf(st, slot, "track", nextSteps)) return null;
      const rIdx = ringPosOf(slot, nextSteps);
      return { action: "move", toState: "track", toPos: nextSteps, steps: dieVal, kick: isOccupiedByEnemyOnTrack(st, slot, rIdx) };
    }
    // Vào cột đích
    const homeTarget = nextSteps - RING_LEN + 1; // 1..6
    if (homeTarget >= 1 && homeTarget <= 6) {
      if (isBlockedOnTrack(st, slot, p.pos, RING_LEN)) return null;
      // Kiểm tra có quân mình chặn trong cột đích không
      const myPcs = st.pieces?.[slot] || [];
      for (const mp of myPcs) {
        if (mp.state === "home" && mp.pos <= homeTarget) return null;
      }
      return { action: "home", toState: "home", toPos: homeTarget, steps: dieVal };
    }
    return null;
  }

  if (p.state === "home") {
    const nextHome = p.pos + dieVal;
    if (nextHome > 6) return null;
    const myPcs = st.pieces?.[slot] || [];
    for (const mp of myPcs) {
      if (mp.state === "home" && mp.pos > p.pos && mp.pos <= nextHome) return null;
    }
    return { action: "home_step", toState: "home", toPos: nextHome, steps: dieVal };
  }

  return null;
}

function getMovablePiecesForDie(st, slot, dieVal) {
  const res = [];
  for (let i = 0; i < 4; i++) {
    const mv = canMovePiece(st, slot, i, dieVal);
    if (mv) res.push({ pieceIdx: i, move: mv });
  }
  return res;
}

function buildInitialGameState(activeSlots, diceMode) {
  const pieces = {};
  activeSlots.forEach((s) => {
    pieces[s] = [
      { state: "yard", pos: 0 },
      { state: "yard", pos: 1 },
      { state: "yard", pos: 2 },
      { state: "yard", pos: 3 },
    ];
  });
  return {
    phase: "playing",
    diceMode,
    turnOrder: activeSlots,
    turnIndex: 0,
    dice: diceMode === 2 ? [1, 1] : [1],
    diceUsed: diceMode === 2 ? [false, false] : [false],
    rolled: false,
    extraTurn: false,
    winner: null,
    lastEvent: null,
    lastAction: "Trận đấu bắt đầu! Hãy gieo xúc xắc.",
    pieces,
    updatedAt: serverNow(),
  };
}

export async function forfeitPlayerInCoca(roomCode, leavingSlot) {
  const gameRef = ref(db, `rooms/${roomCode}/coca`);
  await runTransaction(gameRef, (st) => {
    if (!st || st.phase !== "playing") return undefined;
    const order = (st.turnOrder || []).filter((s) => Number(s) !== Number(leavingSlot));
    if (order.length <= 1) {
      st.phase = "finished";
      st.winner = order[0] || null;
      st.lastAction = `Người chơi Ô ${leavingSlot} đã rời phòng. Kết thúc trận!`;
      st.updatedAt = serverNow();
      return st;
    }
    st.turnOrder = order;
    if (st.turnIndex >= order.length) st.turnIndex = 0;
    st.rolled = false;
    st.lastAction = `Người chơi Ô ${leavingSlot} đã rời phòng.`;
    st.updatedAt = serverNow();
    return st;
  });
}

export function mountCoca(container, ctx) {
  const { roomCode, showToast, onBackToLobby } = ctx;
  let slots = ctx.getSlots();
  let hostSlot = ctx.getHostSlot();
  let mySlot = ctx.mySlot;

  const gameRef = ref(db, `rooms/${roomCode}/coca`);
  let st = null;
  let selectedDieIdx = 0;
  let isRolling = false;
  let lastEventId = null;
  let unsub = null;
  let destroyed = false;

  const getPresentSlots = () => [1, 2, 3, 4].filter((i) => !!slots[i]);
  const nameOf = (s) => slots[s]?.name || `Ô ${s}`;
  const isHost = () => Number(mySlot) === Number(hostSlot);

  async function setDiceMode(mode) {
    if (!isHost()) {
      showToast("Chỉ chủ phòng mới đổi được số xúc xắc!", "warn");
      return;
    }
    audio.playClick();
    await update(gameRef, { diceMode: mode });
  }

  async function startGame() {
    if (!isHost()) return;
    const present = getPresentSlots();
    if (present.length < 2 || present.length > 4) {
      showToast("Cờ Cá Ngựa cần tối thiểu 2 người và tối đa 4 người!", "warn");
      return;
    }
    audio.playStart();
    const mode = st?.diceMode === 2 ? 2 : 1;
    await set(gameRef, buildInitialGameState(present, mode));
  }

  async function resetToSetup() {
    if (!isHost()) return;
    audio.playClick();
    await set(gameRef, { phase: "setup", diceMode: st?.diceMode || 1 });
  }

  async function rollDice() {
    if (!st || st.phase !== "playing" || st.rolled || isRolling) return;
    const activeSlot = st.turnOrder[st.turnIndex];
    if (Number(activeSlot) !== Number(mySlot)) return;

    isRolling = true;
    sfxDice();
    render();

    const mode = st.diceMode === 2 ? 2 : 1;
    const dice = mode === 2
      ? [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)]
      : [1 + Math.floor(Math.random() * 6)];

    setTimeout(async () => {
      isRolling = false;
      try {
        await runTransaction(gameRef, (cur) => {
          if (!cur || cur.phase !== "playing" || cur.rolled) return undefined;
          if (Number(cur.turnOrder[cur.turnIndex]) !== Number(mySlot)) return undefined;

          cur.dice = dice;
          cur.diceUsed = dice.map(() => false);
          cur.rolled = true;
          cur.extraTurn = isExtraTurnRoll(dice, mode);

          const hasMove = dice.some((d) => getMovablePiecesForDie(cur, mySlot, d).length > 0);
          const diceText = mode === 2 ? `${dice[0]} và ${dice[1]}` : `${dice[0]}`;

          if (!hasMove) {
            cur.rolled = false;
            cur.lastAction = `${nameOf(mySlot)} gieo được ${diceText} — không có nước đi, mất lượt!`;
            if (!cur.extraTurn) {
              cur.turnIndex = (cur.turnIndex + 1) % cur.turnOrder.length;
            }
          } else {
            cur.lastAction = `${nameOf(mySlot)} gieo được ${diceText}. Hãy chọn quân ngựa để đi!`;
          }
          cur.lastEvent = { id: serverNow(), type: "roll", slot: mySlot };
          cur.updatedAt = serverNow();
          return cur;
        });
      } catch (err) {
        console.error(err);
      }
      render();
    }, 480);
  }

  async function movePiece(pieceIdx) {
    if (!st || st.phase !== "playing" || !st.rolled) return;
    const activeSlot = st.turnOrder[st.turnIndex];
    if (Number(activeSlot) !== Number(mySlot)) return;

    const dice = st.dice || [];
    const used = st.diceUsed || [];
    let dieIdx = selectedDieIdx;
    if (used[dieIdx] || dieIdx >= dice.length) {
      dieIdx = used.findIndex((u) => !u);
    }
    if (dieIdx === -1) return;

    const dieVal = dice[dieIdx];
    const mv = canMovePiece(st, mySlot, pieceIdx, dieVal);
    if (!mv) return;

    await runTransaction(gameRef, (cur) => {
      if (!cur || cur.phase !== "playing" || !cur.rolled) return undefined;
      if (Number(cur.turnOrder[cur.turnIndex]) !== Number(mySlot)) return undefined;
      if (cur.diceUsed[dieIdx]) return undefined;

      const checkMv = canMovePiece(cur, mySlot, pieceIdx, cur.dice[dieIdx]);
      if (!checkMv) return undefined;

      const p = cur.pieces[mySlot][pieceIdx];
      p.state = checkMv.toState;
      p.pos = checkMv.toPos;

      let eventType = "step";
      let msg = `${nameOf(mySlot)} đi ${cur.dice[dieIdx]} ô.`;

      if (checkMv.action === "spawn") {
        msg = `${nameOf(mySlot)} xuất chuồng!`;
      } else if (checkMv.action === "home" || checkMv.action === "home_step") {
        eventType = "home";
        msg = `${nameOf(mySlot)} đưa ngựa vào ô đích số ${checkMv.toPos}!`;
      }

      if (checkMv.kick) {
        const k = checkMv.kick;
        cur.pieces[k.slot][k.pieceIdx] = { state: "yard", pos: k.pieceIdx };
        eventType = "kick";
        msg = `${nameOf(mySlot)} ĐÁ bay quân của ${nameOf(k.slot)} về chuồng!`;
      }

      cur.diceUsed[dieIdx] = true;
      cur.lastEvent = { id: serverNow(), type: eventType, slot: mySlot, steps: checkMv.steps || 1 };

      // Kiểm tra thắng cuộc (4 quân đều ở ô đích 6, 5, 4, 3)
      const allHome = cur.pieces[mySlot].every((pc) => pc.state === "home");
      if (allHome) {
        cur.phase = "finished";
        cur.winner = mySlot;
        cur.lastEvent = { id: serverNow() + 1, type: "win", slot: mySlot };
        cur.lastAction = `🎉 ${nameOf(mySlot)} đã đưa đủ 4 ngựa về đích và CHIẾN THẮNG!`;
        return cur;
      }

      // Kiểm tra còn xúc xắc chưa dùng và đi được không
      const anyLeftUsable = cur.dice.some((d, idx) => !cur.diceUsed[idx] && getMovablePiecesForDie(cur, mySlot, d).length > 0);
      if (!anyLeftUsable) {
        cur.rolled = false;
        if (cur.extraTurn) {
          msg += ` (Được gieo thêm 1 lượt!)`;
          cur.extraTurn = false;
        } else {
          cur.turnIndex = (cur.turnIndex + 1) % cur.turnOrder.length;
        }
      }
      cur.lastAction = msg;
      cur.updatedAt = serverNow();
      return cur;
    });
  }

  function playEventSound(ev) {
    if (!ev || ev.id === lastEventId) return;
    lastEventId = ev.id;
    if (ev.type === "kick") {
      sfxKick();
    } else if (ev.type === "home") {
      sfxHome();
    } else if (ev.type === "win") {
      sfxWin();
    } else if (ev.type === "step") {
      const steps = Math.min(ev.steps || 1, 6);
      for (let i = 0; i < steps; i++) {
        setTimeout(() => sfxStep(), i * 95);
      }
    }
  }

  function renderHeader() {
    const muted = audio.isMuted();
    return `
      <div class="ccn-topbar">
        <div class="ccn-title-group">
          <h2>Cờ Cá Ngựa Chibi</h2>
          <span class="ccn-pill">${st?.diceMode === 2 ? "2 Xúc xắc" : "1 Xúc xắc"}</span>
        </div>
        <div class="ccn-actions">
          <button type="button" class="btn-audio ${muted ? "muted" : ""}" data-act="mute">
            <span>${muted ? "🔇" : "🔊"}</span>
            <span>${muted ? "Âm thanh: Tắt" : "Âm thanh: Bật"}</span>
          </button>
          ${isHost() ? `<button type="button" class="btn btn-outline" data-act="exit">Về sảnh</button>` : ""}
        </div>
      </div>
    `;
  }

  function renderSetup() {
    const mode = st?.diceMode === 2 ? 2 : 1;
    const present = getPresentSlots();
    const canStart = isHost() && present.length >= 2 && present.length <= 4;

    return `
      <div class="ccn-root">
        ${renderHeader()}
        <div class="ccn-setup-grid">
          <div class="ccn-panel">
            <h3>Chọn chế độ xúc xắc</h3>
            <div class="ccn-opt-row">
              <button type="button" class="ccn-opt-btn ${mode === 1 ? "active" : ""}" data-mode="1" ${isHost() ? "" : "disabled"}>
                🎲 1 Xúc Xắc
                <small>Xuất chuồng: 1 hoặc 6 · Cổ điển</small>
              </button>
              <button type="button" class="ccn-opt-btn ${mode === 2 ? "active" : ""}" data-mode="2" ${isHost() ? "" : "disabled"}>
                🎲🎲 2 Xúc Xắc
                <small>Xuất chuồng: ra 6 hoặc đôi · Tốc độ</small>
              </button>
            </div>
            <p style="font-size:0.84rem;color:#94a3b8;line-height:1.5;">
              Luật chuẩn: 2–4 người chơi. Đi đúng ô đối thủ để đá về chuồng, không nhảy qua quân cản. Đưa đủ 4 quân ngựa chibi vào cột đích (1–6) trước tiên để thắng!
            </p>
          </div>

          <div class="ccn-panel">
            <h3>Người chơi trong phòng (${present.length}/4)</h3>
            <div class="ccn-player-list">
              ${present.map((s) => `
                <div class="ccn-player-row">
                  <div class="ccn-player-left">
                    <span class="ccn-dot" style="background:${SLOT_META[s].hex}"></span>
                    <span>Ô ${s} · ${escapeHtml(nameOf(s))}</span>
                  </div>
                  <span style="font-size:0.78rem;color:${SLOT_META[s].hex};font-weight:700;">${SLOT_META[s].label}</span>
                </div>
              `).join("")}
            </div>
            ${isHost()
              ? `<button type="button" class="btn btn-gold btn-lg" data-act="start" ${canStart ? "" : "disabled"}>
                   ${canStart ? `Bắt đầu ván đấu (${present.length} người)` : "Cần ít nhất 2 người chơi"}
                 </button>`
              : `<p style="text-align:center;color:#94a3b8;font-size:0.88rem;">Chờ chủ phòng bấm Bắt đầu...</p>`}
          </div>
        </div>
      </div>
    `;
  }

  function renderBoard() {
    const activeSlot = st.turnOrder[st.turnIndex];
    const isMyTurn = st.phase === "playing" && Number(activeSlot) === Number(mySlot);

    // Xác định quân nào chọn được
    const selectableMap = new Set();
    if (isMyTurn && st.rolled) {
      const dIdx = st.diceUsed[selectedDieIdx] ? st.diceUsed.findIndex((u) => !u) : selectedDieIdx;
      if (dIdx !== -1 && dIdx < st.dice.length) {
        getMovablePiecesForDie(st, mySlot, st.dice[dIdx]).forEach((m) => selectableMap.add(m.pieceIdx));
      }
    }

    // Gom vị trí các quân trên bàn
    const trackMap = {};
    const homeMap = {};
    const yardMap = { 1: [], 2: [], 3: [], 4: [] };

    (st.turnOrder || []).forEach((s) => {
      (st.pieces?.[s] || []).forEach((p, idx) => {
        if (p.state === "yard") {
          yardMap[s].push(idx);
        } else if (p.state === "track") {
          const rIdx = ringPosOf(s, p.pos);
          trackMap[rIdx] = { slot: s, idx };
        } else if (p.state === "home") {
          homeMap[`${s}_${p.pos}`] = { slot: s, idx };
        }
      });
    });

    // Vẽ 4 chuồng góc
    let html = "";
    [1, 2, 3, 4].forEach((s) => {
      const inYard = yardMap[s] || [];
      let slotsHtml = "";
      for (let i = 0; i < 4; i++) {
        const pieceIdx = inYard[i];
        const hasPiece = pieceIdx !== undefined;
        const canSel = hasPiece && Number(s) === Number(mySlot) && selectableMap.has(pieceIdx);
        slotsHtml += `
          <div class="ccn-yard-slot">
            ${hasPiece
              ? `<div class="ccn-piece ${canSel ? "is-selectable" : ""}" data-piece="${canSel ? pieceIdx : ""}">${chibiHorseSvg(s)}</div>`
              : ""}
          </div>
        `;
      }
      html += `<div class="ccn-yard ccn-yard-${s}">${slotsHtml}</div>`;
    });

    // Vẽ 56 ô đường đua
    RING.forEach(([r, c], rIdx) => {
      let startCls = "";
      if (rIdx === START_INDEX[1]) startCls = "is-start-1";
      else if (rIdx === START_INDEX[2]) startCls = "is-start-2";
      else if (rIdx === START_INDEX[3]) startCls = "is-start-3";
      else if (rIdx === START_INDEX[4]) startCls = "is-start-4";

      const occ = trackMap[rIdx];
      const canSel = occ && Number(occ.slot) === Number(mySlot) && selectableMap.has(occ.idx);
      html += `
        <div class="ccn-cell ${startCls}" style="grid-row:${r};grid-column:${c};">
          ${occ
            ? `<div class="ccn-piece ${canSel ? "is-selectable" : ""}" data-piece="${canSel ? occ.idx : ""}">${chibiHorseSvg(occ.slot)}</div>`
            : ""}
        </div>
      `;
    });

    // Vẽ 4 cột đích 1..6
    [1, 2, 3, 4].forEach((s) => {
      HOME_COLS[s].forEach(([r, c], i) => {
        const stepNum = i + 1;
        const occ = homeMap[`${s}_${stepNum}`];
        const canSel = occ && Number(occ.slot) === Number(mySlot) && selectableMap.has(occ.idx);
        html += `
          <div class="ccn-cell is-home-${s}" style="grid-row:${r};grid-column:${c};">
            ${occ
              ? `<div class="ccn-piece ${canSel ? "is-selectable" : ""}" data-piece="${canSel ? occ.idx : ""}">${chibiHorseSvg(occ.slot)}</div>`
              : stepNum}
          </div>
        `;
      });
    });

    // Ô trung tâm đích
    html += `<div class="ccn-cell is-center" style="grid-row:8;grid-column:8;">★</div>`;

    return html;
  }

  function renderPlaying() {
    const activeSlot = st.turnOrder[st.turnIndex];
    const isMyTurn = st.phase === "playing" && Number(activeSlot) === Number(mySlot);

    if (st.rolled && st.diceUsed[selectedDieIdx]) {
      const nextUnused = st.diceUsed.findIndex((u) => !u);
      if (nextUnused !== -1) selectedDieIdx = nextUnused;
    }

    const diceHtml = (st.dice || [1])
      .map((val, idx) => {
        const used = st.diceUsed?.[idx];
        const active = st.rolled && !used && idx === selectedDieIdx;
        return renderDieHtml(val, `${isRolling ? "is-rolling" : ""} ${used ? "is-used" : ""} ${active ? "is-active" : ""}`, idx);
      })
      .join("");

    const winnerModal = st.phase === "finished"
      ? `
        <div class="ccn-modal-backdrop">
          <div class="ccn-modal">
            <h3>🏆 ${escapeHtml(nameOf(st.winner))} Chiến Thắng!</h3>
            <p style="color:#cbd5e1;font-size:0.9rem;">Xuất sắc đưa đủ 4 chú ngựa chibi về chuồng đích.</p>
            <div class="ccn-modal-actions">
              ${isHost() ? `<button type="button" class="btn btn-gold" data-act="rematch">Chơi lại</button>` : ""}
              <button type="button" class="btn btn-outline" data-act="exit">Về sảnh</button>
            </div>
          </div>
        </div>
      `
      : "";

    return `
      <div class="ccn-root">
        ${renderHeader()}
        <div class="ccn-arena">
          <div class="ccn-board-wrap">
            <div class="ccn-board">${renderBoard()}</div>
          </div>

          <div class="ccn-side">
            <div class="ccn-dice-box">
              <div style="font-weight:800;color:${isMyTurn ? "#fde047" : "#cbd5e1"};">
                ${isMyTurn ? "Đến lượt của bạn!" : `Đang chờ ${escapeHtml(nameOf(activeSlot))}...`}
              </div>
              <div class="ccn-dice-row">${diceHtml}</div>
              ${st.diceMode === 2 && isMyTurn && st.rolled
                ? `<div class="ccn-die-choice">
                     ${st.dice.map((d, i) => `
                       <button type="button" class="btn ${selectedDieIdx === i ? "btn-gold" : "btn-outline"}" data-die-pick="${i}" ${st.diceUsed[i] ? "disabled" : ""}>
                         Dùng ${d}
                       </button>
                     `).join("")}
                   </div>`
                : ""}
              <button type="button" class="btn btn-gold btn-lg" data-act="roll" ${isMyTurn && !st.rolled && !isRolling ? "" : "disabled"}>
                ${isRolling ? "Đang gieo..." : "🎲 Gieo Xúc Xắc"}
              </button>
              <div class="ccn-log">${escapeHtml(st.lastAction || "")}</div>
            </div>

            <div class="ccn-panel">
              <h3>Thứ tự lượt chơi</h3>
              <div class="ccn-turn-list">
                ${st.turnOrder.map((s, idx) => {
                  const homeCount = (st.pieces?.[s] || []).filter((p) => p.state === "home").length;
                  return `
                    <div class="ccn-turn-item ${idx === st.turnIndex ? "is-turn" : ""}">
                      <div class="ccn-player-left">
                        <span class="ccn-dot" style="background:${SLOT_META[s].hex}"></span>
                        <span>${escapeHtml(nameOf(s))}</span>
                      </div>
                      <span style="font-weight:800;color:#fde047;">${homeCount}/4 đích</span>
                    </div>
                  `;
                }).join("")}
              </div>
            </div>
          </div>
        </div>
        ${winnerModal}
      </div>
    `;
  }

  function render() {
    if (destroyed) return;
    if (!st || st.phase === "setup") {
      container.innerHTML = renderSetup();
    } else {
      container.innerHTML = renderPlaying();
    }
  }

  function onClick(e) {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "mute") {
      audio.toggleMute();
      render();
      return;
    }
    if (act === "exit") {
      onBackToLobby();
      return;
    }
    if (act === "start") {
      startGame();
      return;
    }
    if (act === "roll") {
      rollDice();
      return;
    }
    if (act === "rematch") {
      resetToSetup();
      return;
    }

    const modeBtn = e.target.closest("[data-mode]");
    if (modeBtn) {
      setDiceMode(Number(modeBtn.dataset.mode));
      return;
    }

    const diePick = e.target.closest("[data-die-pick]");
    if (diePick) {
      selectedDieIdx = Number(diePick.dataset.diePick);
      render();
      return;
    }

    const pieceEl = e.target.closest("[data-piece]");
    if (pieceEl && pieceEl.dataset.piece !== "") {
      movePiece(Number(pieceEl.dataset.piece));
    }
  }

  container.addEventListener("click", onClick);

  unsub = onValue(gameRef, (snap) => {
    if (destroyed) return;
    st = snap.val();
    if (st?.lastEvent) playEventSound(st.lastEvent);
    render();
  });

  render();

  return {
    updateRoom(next) {
      slots = next.slots;
      hostSlot = next.hostSlot;
      mySlot = next.mySlot;
      render();
    },
    destroy() {
      destroyed = true;
      container.removeEventListener("click", onClick);
      if (unsub) unsub();
    },
  };
}
