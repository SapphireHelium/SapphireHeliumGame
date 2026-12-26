/**
 * games/coca/coca.js — Cờ Cá Ngựa Tiêu Chuẩn (2–4 người, 1 hoặc 2 xúc xắc)
 * Phiên bản nâng cấp: Quân ngựa Chibi tráng men bóng + Vương miện về đích + VFX (bật nhảy, bụi, đá quân)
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

// Tự động nhúng CSS hiệu ứng nâng cao cho Cờ Cá Ngựa
function injectCocaVfxStyles() {
  if (document.getElementById("ccn-vfx-styles")) return;
  const style = document.createElement("style");
  style.id = "ccn-vfx-styles";
  style.textContent = `
    .ccn-piece {
      position: relative;
      width: 92%;
      height: 92%;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 4;
      transition: transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1), filter 0.2s ease;
      filter: drop-shadow(0 5px 5px rgba(0, 0, 0, 0.45));
      user-select: none;
    }
    .ccn-piece svg {
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .ccn-piece.is-selectable {
      cursor: pointer;
      animation: ccnFloatSelectable 1.1s ease-in-out infinite;
      filter: drop-shadow(0 0 8px rgba(253, 224, 71, 0.95)) drop-shadow(0 6px 6px rgba(0, 0, 0, 0.45));
      z-index: 8;
    }
    .ccn-piece.is-selectable:hover {
      transform: scale(1.18) translateY(-4px);
    }
    .ccn-piece.is-home-crowned {
      filter: drop-shadow(0 0 10px rgba(250, 204, 21, 0.9)) drop-shadow(0 4px 5px rgba(0, 0, 0, 0.4));
    }
    .ccn-home-aura {
      position: absolute;
      inset: -4px;
      border-radius: 50%;
      background: radial-gradient(circle, rgba(254, 240, 138, 0.55) 0%, rgba(250, 204, 21, 0.18) 55%, transparent 72%);
      animation: ccnAuraPulse 1.8s ease-in-out infinite;
      pointer-events: none;
      z-index: -1;
    }
    .ccn-piece.is-hop-anim {
      animation: ccnBounceHop 0.42s cubic-bezier(0.28, 0.84, 0.42, 1);
      z-index: 15;
    }
    .ccn-piece.is-kick-anim {
      animation: ccnKickLunge 0.5s ease-out;
      z-index: 20;
    }
    .ccn-piece.is-home-anim {
      animation: ccnHomeCelebrate 0.75s cubic-bezier(0.34, 1.56, 0.64, 1);
      z-index: 18;
    }
    .ccn-vfx-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 25;
      overflow: visible;
    }
    .ccn-dust {
      position: absolute;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: radial-gradient(circle, #fef08a 0%, #e2e8f0 70%, transparent 100%);
      left: 50%;
      bottom: 10%;
      animation: ccnDustBurst 0.55s ease-out forwards;
    }
    .ccn-shockwave {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 24px;
      height: 24px;
      margin-left: -12px;
      margin-top: -12px;
      border-radius: 50%;
      border: 3px solid #fde047;
      box-shadow: 0 0 12px #fb7185, inset 0 0 8px #fde047;
      animation: ccnShockwave 0.55s ease-out forwards;
    }
    .ccn-kick-badge {
      position: absolute;
      left: 50%;
      top: -14px;
      transform: translateX(-50%);
      font-size: 0.68rem;
      font-weight: 900;
      color: #fff;
      background: linear-gradient(135deg, #ef4444, #f59e0b);
      padding: 1px 6px;
      border-radius: 99px;
      border: 1px solid #fef08a;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
      white-space: nowrap;
      animation: ccnPopBadge 0.85s ease-out forwards;
    }

    @keyframes ccnFloatSelectable {
      0%, 100% { transform: translateY(0) scale(1); }
      50% { transform: translateY(-5px) scale(1.06); }
    }
    @keyframes ccnAuraPulse {
      0%, 100% { transform: scale(0.92); opacity: 0.65; }
      50% { transform: scale(1.18); opacity: 1; }
    }
    @keyframes ccnBounceHop {
      0% { transform: translateY(0) scale(1, 1); }
      30% { transform: translateY(-16px) scale(0.92, 1.12); }
      60% { transform: translateY(-6px) scale(1.08, 0.92); }
      82% { transform: translateY(-11px) scale(0.97, 1.04); }
      100% { transform: translateY(0) scale(1, 1); }
    }
    @keyframes ccnKickLunge {
      0% { transform: translate(0, 0) scale(1) rotate(0deg); }
      25% { transform: translate(-8px, -12px) scale(1.22) rotate(-14deg); }
      55% { transform: translate(10px, -4px) scale(1.28) rotate(12deg); }
      100% { transform: translate(0, 0) scale(1) rotate(0deg); }
    }
    @keyframes ccnHomeCelebrate {
      0% { transform: scale(0.8) translateY(6px); }
      40% { transform: scale(1.32) translateY(-14px); }
      70% { transform: scale(0.96) translateY(-2px); }
      100% { transform: scale(1) translateY(0); }
    }
    @keyframes ccnDustBurst {
      0% { transform: translate(-50%, 0) scale(0.6); opacity: 0.95; }
      100% { transform: translate(calc(-50% + var(--dx, 0px)), var(--dy, -14px)) scale(1.4); opacity: 0; }
    }
    @keyframes ccnShockwave {
      0% { transform: scale(0.5); opacity: 1; }
      100% { transform: scale(2.8); opacity: 0; }
    }
    @keyframes ccnPopBadge {
      0% { transform: translate(-50%, 6px) scale(0.5); opacity: 0; }
      25% { transform: translate(-50%, -6px) scale(1.15); opacity: 1; }
      100% { transform: translate(-50%, -22px) scale(0.95); opacity: 0; }
    }
  `;
  document.head.appendChild(style);
}

const RING_LEN = 56;

// Đường đua 56 ô chuẩn đối xứng 4 hướng trên lưới 15x15
const REAL_RING = [
  [7, 2], [7, 3], [7, 4], [7, 5], [7, 6], [7, 7],
  [6, 7], [5, 7], [4, 7], [3, 7], [2, 7], [1, 7],
  [1, 8], [1, 9],
  [2, 9], [3, 9], [4, 9], [5, 9], [6, 9], [7, 9],
  [7, 10], [7, 11], [7, 12], [7, 13], [7, 14], [7, 15],
  [8, 15], [9, 15],
  [9, 14], [9, 13], [9, 12], [9, 11], [9, 10], [9, 9],
  [10, 9], [11, 9], [12, 9], [13, 9], [14, 9], [15, 9],
  [15, 8], [15, 7],
  [14, 7], [13, 7], [12, 7], [11, 7], [10, 7], [9, 7],
  [9, 6], [9, 5], [9, 4], [9, 3], [9, 2], [9, 1],
  [8, 1], [7, 1],
];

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

// Bảng màu chất liệu bóng (Sứ tráng men / Nhựa cao cấp / Kim loại ánh kim)
const HORSE_COLORS = {
  1: { body: "#3b82f6", light: "#93c5fd", dark: "#1d4ed8", rim: "#e0f2fe", mane: "#fde047", scarf: "#0ea5e9" },
  2: { body: "#ef4444", light: "#fca5a5", dark: "#991b1b", rim: "#fee2e2", mane: "#fef08a", scarf: "#f97316" },
  3: { body: "#facc15", light: "#fef08a", dark: "#a16207", rim: "#fef9c3", mane: "#fb923c", scarf: "#eab308" },
  4: { body: "#22c55e", light: "#86efac", dark: "#166534", rim: "#dcfce7", mane: "#fde047", scarf: "#10b981" },
};

// Quân ngựa Chibi SVG cao cấp (hiệu ứng bóng tráng men, viền phát sáng, giáp/khăn & vương miện về đích)
function chibiHorseSvg(slot, isCrowned = false) {
  const c = HORSE_COLORS[slot] || HORSE_COLORS[1];
  const uid = `h${slot}${isCrowned ? "c" : ""}`;
  return `
    <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="body-${uid}" cx="35%" cy="28%" r="72%">
          <stop offset="0%" stop-color="${c.light}"/>
          <stop offset="48%" stop-color="${c.body}"/>
          <stop offset="100%" stop-color="${c.dark}"/>
        </radialGradient>
        <linearGradient id="base-${uid}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${c.light}"/>
          <stop offset="50%" stop-color="${c.dark}"/>
          <stop offset="100%" stop-color="#0f172a"/>
        </linearGradient>
        <linearGradient id="gold-${uid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#fef08a"/>
          <stop offset="55%" stop-color="#facc15"/>
          <stop offset="100%" stop-color="#b45309"/>
        </linearGradient>
      </defs>

      <!-- Đổ bóng mềm xuống mặt bàn -->
      <ellipse cx="32" cy="57" rx="19" ry="5.5" fill="rgba(0,0,0,0.34)"/>
      <!-- Đế tròn kim loại / sứ bóng -->
      <ellipse cx="32" cy="54" rx="16.5" ry="5.2" fill="url(#base-${uid})" stroke="${c.rim}" stroke-width="1.8"/>
      <ellipse cx="32" cy="52.6" rx="12.5" ry="2.6" fill="${c.light}" opacity="0.28"/>

      <!-- Bờm sau -->
      <path d="M22 18 C11 20, 9 34, 18 42 C16 32, 20 26, 26 24 Z" fill="${c.mane}" stroke="${c.dark}" stroke-width="1.8" stroke-linejoin="round"/>

      <!-- Thân chibi bóng -->
      <path d="M20 51 C20 38, 24 32, 32 32 C40 32, 44 38, 44 51 Z" fill="url(#body-${uid})" stroke="${c.rim}" stroke-width="2" stroke-linejoin="round"/>
      <!-- Khăn choàng / giáp cổ theo chủ đề -->
      <path d="M21 37 Q32 42 43 37 L42 42 Q32 47 22 42 Z" fill="${c.scarf}" stroke="${c.rim}" stroke-width="1.2"/>
      <circle cx="32" cy="42.5" r="2.8" fill="url(#gold-${uid})" stroke="#78350f" stroke-width="0.9"/>

      <!-- Tai -->
      <path d="M22 18 L18 6 L29 14 Z" fill="url(#body-${uid})" stroke="${c.rim}" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M35 14 L42 6 L40 18 Z" fill="url(#body-${uid})" stroke="${c.rim}" stroke-width="1.8" stroke-linejoin="round"/>

      <!-- Đầu chibi to tròn tráng men -->
      <path d="M18 28 C18 14, 44 12, 48 24 C52 28, 52 36, 44 38 C36 40, 18 38, 18 28 Z" fill="url(#body-${uid})" stroke="${c.rim}" stroke-width="2.2" stroke-linejoin="round"/>
      <!-- Vệt phản chiếu ánh sáng bóng (glossy highlight) -->
      <path d="M23 20 C27 16, 36 15, 41 18 C36 18, 28 19, 24 23 Z" fill="#ffffff" opacity="0.55"/>

      <!-- Mõm -->
      <ellipse cx="45" cy="31" rx="7" ry="6" fill="#fef3c7" stroke="${c.dark}" stroke-width="1.5"/>
      <circle cx="47" cy="30" r="1.4" fill="#78350f"/>

      <!-- Bờm mái -->
      <path d="M22 16 C28 10, 38 12, 40 18 C34 16, 28 18, 24 22 Z" fill="${c.mane}" stroke="${c.dark}" stroke-width="1.4"/>

      <!-- Mắt to long lanh -->
      <circle cx="32" cy="25" r="4.8" fill="#0f172a"/>
      <circle cx="30.5" cy="23.5" r="1.9" fill="#ffffff"/>
      <circle cx="33.8" cy="26.6" r="0.95" fill="#ffffff"/>
      <!-- Má hồng -->
      <ellipse cx="26" cy="31" rx="3.4" ry="2" fill="#fb7185" opacity="0.72"/>

      ${isCrowned ? `
        <!-- Vương miện vàng khi đã vào ô đích an toàn -->
        <g transform="translate(0, -2)">
          <path d="M22 12 L24 4 L30 9 L32 2 L34 9 L40 4 L42 12 Z" fill="url(#gold-${uid})" stroke="#78350f" stroke-width="1.3" stroke-linejoin="round"/>
          <circle cx="24" cy="4" r="1.5" fill="#fef08a"/>
          <circle cx="32" cy="2" r="1.7" fill="#fef08a"/>
          <circle cx="40" cy="4" r="1.5" fill="#fef08a"/>
        </g>
      ` : ""}
    </svg>
  `;
}

// Tạo HTML hạt bụi / sóng xung kích VFX
function renderVfxMarkup(vfxType) {
  if (!vfxType) return "";
  if (vfxType === "kick") {
    return `
      <div class="ccn-vfx-layer">
        <div class="ccn-shockwave"></div>
        <div class="ccn-kick-badge">ĐÁ BAY!</div>
        <span class="ccn-dust" style="--dx:-18px;--dy:-12px;"></span>
        <span class="ccn-dust" style="--dx:18px;--dy:-10px;"></span>
        <span class="ccn-dust" style="--dx:0px;--dy:-20px;"></span>
      </div>
    `;
  }
  if (vfxType === "home") {
    return `
      <div class="ccn-vfx-layer">
        <div class="ccn-shockwave" style="border-color:#fde047;"></div>
        <div class="ccn-kick-badge" style="background:linear-gradient(135deg,#eab308,#f59e0b);">ĐÍCH ★</div>
        <span class="ccn-dust" style="--dx:-16px;--dy:-18px;"></span>
        <span class="ccn-dust" style="--dx:16px;--dy:-18px;"></span>
      </div>
    `;
  }
  return `
    <div class="ccn-vfx-layer">
      <span class="ccn-dust" style="--dx:-12px;--dy:-6px;"></span>
      <span class="ccn-dust" style="--dx:12px;--dy:-6px;"></span>
      <span class="ccn-dust" style="--dx:0px;--dy:-10px;"></span>
    </div>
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

// Trạng thái 1 quân ngựa: { state: "yard" | "track" | "home", pos: number }
function ringPosOf(slot, steps) {
  return (START_INDEX[slot] + steps) % RING_LEN;
}

function isDoubleRoll(dice, mode) {
  return mode === 2 && dice.length === 2 && dice[0] === dice[1];
}

function isExtraTurnRoll(dice, mode) {
  if (mode === 1) return dice[0] === 6;
  return isDoubleRoll(dice, mode) || dice[0] === 6 || dice[1] === 6;
}

function isBlockedOnTrack(st, slot, fromSteps, toSteps) {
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

function canMovePiece(st, slot, pieceIdx, dieVal) {
  const p = st.pieces?.[slot]?.[pieceIdx];
  if (!p) return null;

  const isDouble = isDoubleRoll(st.dice || [], st.diceMode);

  if (p.state === "yard") {
    const canSpawn = st.diceMode === 1
      ? (dieVal === 1 || dieVal === 6)
      : (dieVal === 6 || isDouble);

    if (canSpawn) {
      const startRing = START_INDEX[slot];
      if (isOccupiedBySelf(st, slot, "track", 0)) return null;
      return {
        action: "spawn",
        toState: "track",
        toPos: 0,
        kick: isOccupiedByEnemyOnTrack(st, slot, startRing),
      };
    }
    return null;
  }

  if (p.state === "track") {
    const nextSteps = p.pos + dieVal;
    if (nextSteps < RING_LEN) {
      if (isBlockedOnTrack(st, slot, p.pos, nextSteps)) return null;
      if (isOccupiedBySelf(st, slot, "track", nextSteps)) return null;
      const rIdx = ringPosOf(slot, nextSteps);
      return {
        action: "move",
        toState: "track",
        toPos: nextSteps,
        steps: dieVal,
        kick: isOccupiedByEnemyOnTrack(st, slot, rIdx),
      };
    }
    const homeTarget = nextSteps - RING_LEN + 1;
    if (homeTarget >= 1 && homeTarget <= 6) {
      if (isBlockedOnTrack(st, slot, p.pos, RING_LEN)) return null;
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
  injectCocaVfxStyles();

  const { roomCode, showToast, onBackToLobby } = ctx;
  let slots = ctx.getSlots();
  let hostSlot = ctx.getHostSlot();
  let mySlot = ctx.mySlot;

  const gameRef = ref(db, `rooms/${roomCode}/coca`);
  let st = null;
  let selectedDieIdx = 0;
  let isRolling = false;
  let lastEventId = null;
  let initialSnapLoaded = false;
  let unsub = null;
  let destroyed = false;

  // Trạng thái VFX tạm thời cho quân vừa đi / đá / về đích
  let activeVfx = null; // { slot, pieceIdx, type: "step" | "kick" | "home" }
  let vfxTimer = null;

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
            cur.lastAction = `${nameOf(mySlot)} gieo được ${diceText} — không có nước đi${cur.extraTurn ? ", được gieo lại!" : ", mất lượt!"}`;
            if (!cur.extraTurn) {
              cur.turnIndex = (cur.turnIndex + 1) % cur.turnOrder.length;
            } else {
              cur.extraTurn = false;
            }
          } else {
            cur.lastAction = `${nameOf(mySlot)} gieo được ${diceText}. Hãy chọn quân ngựa để đi!`;
          }
          cur.lastEvent = { id: `${serverNow()}_${Math.random()}`, type: "roll", slot: mySlot };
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
      cur.lastEvent = {
        id: `${serverNow()}_${Math.random()}`,
        type: eventType,
        slot: mySlot,
        pieceIdx,
        steps: checkMv.steps || 1,
      };

      const allHome = cur.pieces[mySlot].every((pc) => pc.state === "home");
      if (allHome) {
        cur.phase = "finished";
        cur.winner = mySlot;
        cur.lastEvent = { id: `${serverNow()}_win`, type: "win", slot: mySlot, pieceIdx };
        cur.lastAction = `🎉 ${nameOf(mySlot)} đã đưa đủ 4 ngựa về đích và CHIẾN THẮNG!`;
        return cur;
      }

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

  function playEventSoundAndVfx(ev) {
    if (!ev || ev.id === lastEventId) return;
    lastEventId = ev.id;
    if (!initialSnapLoaded) return;

    if (ev.type === "kick" || ev.type === "home" || ev.type === "step") {
      if (ev.pieceIdx !== undefined) {
        activeVfx = { slot: Number(ev.slot), pieceIdx: Number(ev.pieceIdx), type: ev.type };
        if (vfxTimer) clearTimeout(vfxTimer);
        vfxTimer = setTimeout(() => {
          activeVfx = null;
          render();
        }, 850);
      }
    }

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

  function renderPieceElement(slot, pieceIdx, canSel, isHome = false) {
    const isVfxTarget = activeVfx && activeVfx.slot === Number(slot) && activeVfx.pieceIdx === Number(pieceIdx);
    const animCls = isVfxTarget
      ? (activeVfx.type === "kick" ? "is-kick-anim" : activeVfx.type === "home" ? "is-home-anim" : "is-hop-anim")
      : "";
    const homeCls = isHome ? "is-home-crowned" : "";

    return `
      <div class="ccn-piece ${canSel ? "is-selectable" : ""} ${homeCls} ${animCls}" data-piece="${canSel ? pieceIdx : ""}">
        ${isHome ? `<div class="ccn-home-aura"></div>` : ""}
        ${chibiHorseSvg(slot, isHome)}
        ${isVfxTarget ? renderVfxMarkup(activeVfx.type) : ""}
      </div>
    `;
  }

  function renderBoard() {
    const activeSlot = st.turnOrder[st.turnIndex];
    const isMyTurn = st.phase === "playing" && Number(activeSlot) === Number(mySlot);

    const selectableMap = new Set();
    if (isMyTurn && st.rolled) {
      const dIdx = st.diceUsed[selectedDieIdx] ? st.diceUsed.findIndex((u) => !u) : selectedDieIdx;
      if (dIdx !== -1 && dIdx < st.dice.length) {
        getMovablePiecesForDie(st, mySlot, st.dice[dIdx]).forEach((m) => selectableMap.add(m.pieceIdx));
      }
    }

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
            ${hasPiece ? renderPieceElement(s, pieceIdx, canSel, false) : ""}
          </div>
        `;
      }
      html += `<div class="ccn-yard ccn-yard-${s}">${slotsHtml}</div>`;
    });

    REAL_RING.forEach(([r, c], rIdx) => {
      let startCls = "";
      if (rIdx === START_INDEX[1]) startCls = "is-start-1";
      else if (rIdx === START_INDEX[2]) startCls = "is-start-2";
      else if (rIdx === START_INDEX[3]) startCls = "is-start-3";
      else if (rIdx === START_INDEX[4]) startCls = "is-start-4";

      const occ = trackMap[rIdx];
      const canSel = occ && Number(occ.slot) === Number(mySlot) && selectableMap.has(occ.idx);
      html += `
        <div class="ccn-cell ${startCls}" style="grid-row:${r};grid-column:${c};">
          ${occ ? renderPieceElement(occ.slot, occ.idx, canSel, false) : ""}
        </div>
      `;
    });

    [1, 2, 3, 4].forEach((s) => {
      HOME_COLS[s].forEach(([r, c], i) => {
        const stepNum = i + 1;
        const occ = homeMap[`${s}_${stepNum}`];
        const canSel = occ && Number(occ.slot) === Number(mySlot) && selectableMap.has(occ.idx);
        html += `
          <div class="ccn-cell is-home-${s}" style="grid-row:${r};grid-column:${c};">
            ${occ ? renderPieceElement(occ.slot, occ.idx, canSel, true) : stepNum}
          </div>
        `;
      });
    });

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
    if (st?.lastEvent) playEventSoundAndVfx(st.lastEvent);
    initialSnapLoaded = true;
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
      if (vfxTimer) clearTimeout(vfxTimer);
      container.removeEventListener("click", onClick);
      if (unsub) unsub();
    },
  };
}
