import { db, ref, push, set, update, remove, onValue, runTransaction, serverNow, SLOT_META, escapeHtml }
  from "../../js/firebase-config.js";

const W = 32, H = 21; // nửa chiều rộng / cao của sân (64 x 42 — rộng & thoáng cho mobile ngang)
const TANK_R = 1.0;
const FIRE_CD = 560;
const SPEED_BASE = 7.8;
const SPEED_LOW = 7.0; // -10% khi máu < 40
const MISSILE_MAX_LIFE = 7.0;
const MISSILE_FALL_WARN = 1.5;

const BARREL_R = 0.72;
const BARREL_BLAST_R = 5.0;
const BARREL_DMG = 40;

const MINE_R = 0.65;
const MINE_ARM_DIST = 2.2;
const MINE_TRIGGER_R = 1.35;
const MINE_DMG = 30;
const MINE_ROOT_MS = 10000;

const SHIELD_MS = 3000;
const BOUNCE_LIFE = 30.0;

const MAPS = {
  1: {
    name: "Sa mạc", icon: "🌵", desc: "Cát be dịu, hẻm đá đỏ và xương rồng xanh",
    ground: 0xc6ad8a, lane: "#b39873", skirt: 0x5d4632, obs: 0x8c5a3c, obsTop: 0xb07d5b,
    deco: 0x2d6a4f, wall: 0x6b4c35, wallCap: 0xd6c2a3, sky: 0x1f1a17, fog: 0x2b231c,
    sun: 0xfff0d6, hemiSky: 0xfff4e2, hemiGround: 0x6e4e31,
    ambientType: "dust", accent: "#f59e0b", dustCol: 0x9c7c54,
    mmGround: "#b89f7c", mmObs: "#73462c", mmTree: "#2d6a4f", mmWall: "#4f3726",
  },
  2: {
    name: "Tuyết", icon: "🌲", desc: "Tuyết xanh dịu mắt, đá bazan và rừng thông",
    ground: 0xb8cde0, lane: "#9eb8d1", skirt: 0x2f4358, obs: 0x3f5266, obsTop: 0xd8e7f4,
    deco: 0x1b4d44, wall: 0x33475c, wallCap: 0xcbdce9, sky: 0x0b1624, fog: 0x152538,
    sun: 0xf0f7ff, hemiSky: 0xdbeafe, hemiGround: 0x455970,
    ambientType: "snow", accent: "#38bdf8", dustCol: 0xe2effa,
    mmGround: "#a8c0d6", mmObs: "#344659", mmTree: "#1b4d44", mmWall: "#233447",
  },
  3: {
    name: "Thị trấn hoang", icon: "🏚️", desc: "Mặt đường xám rõ nét, tường gạch đổ và thùng nổ",
    ground: 0x525a64, lane: "#464e57", skirt: 0x232930, obs: 0x8a796b, obsTop: 0x6c5f55,
    deco: 0x3e463a, wall: 0x39414a, wallCap: 0xd97706, sky: 0x10161f, fog: 0x1b222c,
    sun: 0xffdfc2, hemiSky: 0xdbe4f0, hemiGround: 0x3a2c24,
    ambientType: "ember", accent: "#f97316", dustCol: 0x383d44,
    mmGround: "#4b535c", mmObs: "#8a796b", mmTree: "#2f382e", mmWall: "#252b33",
  },
};

const OBS = {
  1: [
    { x: -9.5, z: -5.5, r: 2.1, type: 0 }, { x: 9.5, z: 5.5, r: 2.1, type: 0 },
    { x: 9.5, z: -5.5, r: 2.1, type: 0 },  { x: -9.5, z: 5.5, r: 2.1, type: 0 },
    { x: -20, z: 0, r: 2.2, type: 0 }, { x: 20, z: 0, r: 2.2, type: 0 },
    { x: 0, z: -12.5, r: 1.9, type: 0 }, { x: 0, z: 12.5, r: 1.9, type: 0 },
    { x: -19, z: -12, r: 1.25, type: 1 }, { x: 19, z: 12, r: 1.25, type: 1 },
    { x: 19, z: -12, r: 1.25, type: 1 },  { x: -19, z: 12, r: 1.25, type: 1 },
  ],
  2: [
    { x: -6.5, z: 0, r: 1.9, type: 0 }, { x: 6.5, z: 0, r: 1.9, type: 0 },
    { x: 0, z: -9.5, r: 2.0, type: 0 }, { x: 0, z: 9.5, r: 2.0, type: 0 },
    { x: -21, z: 0, r: 2.0, type: 0 }, { x: 21, z: 0, r: 2.0, type: 0 },
    { x: -15, z: -8, r: 1.4, type: 1 }, { x: 15, z: 8, r: 1.4, type: 1 },
    { x: 15, z: -8, r: 1.4, type: 1 },  { x: -15, z: 8, r: 1.4, type: 1 },
    { x: -13, z: -15.5, r: 1.25, type: 1 }, { x: 13, z: 15.5, r: 1.25, type: 1 },
    { x: 13, z: -15.5, r: 1.25, type: 1 },  { x: -13, z: 15.5, r: 1.25, type: 1 },
  ],
  3: [
    { x: 0, z: 0, r: 1.6, type: 0 },
    { x: -11, z: -7, shape: "box", hw: 3.4, hh: 1.2, type: 0 },
    { x: 11, z: 7, shape: "box", hw: 3.4, hh: 1.2, type: 0 },
    { x: 11, z: -7, shape: "box", hw: 3.4, hh: 1.2, type: 0 },
    { x: -11, z: 7, shape: "box", hw: 3.4, hh: 1.2, type: 0 },
    { x: -21, z: 0, shape: "box", hw: 1.2, hh: 3.4, type: 0 },
    { x: 21, z: 0, shape: "box", hw: 1.2, hh: 3.4, type: 0 },
    { x: 0, z: -14.5, shape: "box", hw: 3.2, hh: 1.1, type: 0 },
    { x: 0, z: 14.5, shape: "box", hw: 3.2, hh: 1.1, type: 0 },
    { x: -21, z: -12, r: 1.15, type: 1 }, { x: 21, z: 12, r: 1.15, type: 1 },
    { x: 21, z: -12, r: 1.15, type: 1 },  { x: -21, z: 12, r: 1.15, type: 1 },
  ],
};

// Thùng nhiên liệu nổ đặt gần các bức tường gạch (Map 3) và vật cản chiến thuật (Map 1, 2)
const BARRELS = {
  1: [
    { x: -6.4, z: -5.5, r: BARREL_R },
    { x: 6.4, z: 5.5, r: BARREL_R },
    { x: 6.4, z: -5.5, r: BARREL_R },
    { x: -6.4, z: 5.5, r: BARREL_R },
    { x: -16.8, z: 0, r: BARREL_R },
    { x: 16.8, z: 0, r: BARREL_R },
  ],
  2: [
    { x: -3.6, z: 0, r: BARREL_R },
    { x: 3.6, z: 0, r: BARREL_R },
    { x: 0, z: -6.5, r: BARREL_R },
    { x: 0, z: 6.5, r: BARREL_R },
    { x: -18.0, z: 0, r: BARREL_R },
    { x: 18.0, z: 0, r: BARREL_R },
  ],
  3: [
    // Sát 4 bức tường gạch chéo
    { x: -6.7, z: -7, r: BARREL_R },
    { x: 6.7, z: 7, r: BARREL_R },
    { x: 6.7, z: -7, r: BARREL_R },
    { x: -6.7, z: 7, r: BARREL_R },
    // Sát 2 bức tường gạch hai cánh
    { x: -18.8, z: 0, r: BARREL_R },
    { x: 18.8, z: 0, r: BARREL_R },
    // Sát 2 bức tường gạch trên/dưới
    { x: -4.2, z: -14.5, r: BARREL_R },
    { x: 4.2, z: 14.5, r: BARREL_R },
  ],
};

const SPAWNS = { 1: [-27, -16], 2: [27, 16], 3: [27, -16], 4: [-27, 16] };

// Tỉ lệ ra kỹ năng từ thấp đến cao tương ứng sức mạnh mang lại (tổng = 100%, thấp nhất 5%)
const SKILLS = {
  rail:    { name: "Pháo điện từ",    icon: "⚡", rate: 5,  dmg: 100, speed: 110,              color: "#38bdf8" },
  ap:      { name: "Đạn xuyên giáp",  icon: "💥", rate: 7,  dmg: 70,  speed: 31,               color: "#fb923c" },
  missile: { name: "Tên lửa đạn đạo", icon: "🚀", rate: 8,  dmg: 60,  speed: SPEED_BASE * 0.9, color: "#fb7185" },
  stealth: { name: "Tàng hình",       icon: "👻", rate: 10,                                    color: "#22d3ee" },
  shield:  { name: "Lá chắn",         icon: "🛡️", rate: 10, dur: SHIELD_MS,                    color: "#60a5fa" },
  repair:  { name: "Sửa chữa",        icon: "🔧", rate: 12,                                    color: "#4ade80" },
  smg:     { name: "Pháo tiểu liên",  icon: "🔫", rate: 14, dmg: 30,  speed: 38,               color: "#facc15" },
  bounce:  { name: "Đạn nảy",         icon: "🟣", rate: 16, dmg: 30,  speed: 28, life: BOUNCE_LIFE, color: "#c084fc" },
  mine:    { name: "Mìn chống tăng",  icon: "💣", rate: 18, dmg: MINE_DMG, rootDur: MINE_ROOT_MS, color: "#ef4444" },
};
const SHELL = { dmg: 20, speed: 30 };

const shortestAngleDiff = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const angleLerp = (from, to, t) => from + shortestAngleDiff(from, to) * t;
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const slotHex = (k) => SLOT_META[k.slice(1)]?.hex || "#38bdf8";
const isMobileDevice = () =>
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "") ||
  (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches);

function seedRand(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function pointToSegDist(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? clamp(((px - x1) * dx + (pz - z1) * dz) / l2, 0, 1) : 0;
  return Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz));
}

function segHitsBox(x1, z1, x2, z2, bx, bz, hw, hh) {
  const dx = x2 - x1, dz = z2 - z1;
  let tmin = 0, tmax = 1;
  if (Math.abs(dx) < 1e-8) {
    if (x1 < bx - hw || x1 > bx + hw) return false;
  } else {
    let t1 = (bx - hw - x1) / dx, t2 = (bx + hw - x1) / dx;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  if (Math.abs(dz) < 1e-8) {
    if (z1 < bz - hh || z1 > bz + hh) return false;
  } else {
    let t1 = (bz - hh - z1) / dz, t2 = (bz + hh - z1) / dz;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  return true;
}

function pointInObs(px, pz, o, pad = 0) {
  if (o.shape === "box") return Math.abs(px - o.x) <= o.hw + pad && Math.abs(pz - o.z) <= o.hh + pad;
  return Math.hypot(px - o.x, pz - o.z) <= o.r + pad;
}

function segHitsObs(x1, z1, x2, z2, o, pad = 0) {
  if (o.shape === "box") return segHitsBox(x1, z1, x2, z2, o.x, o.z, o.hw + pad, o.hh + pad);
  return pointToSegDist(o.x, o.z, x1, z1, x2, z2) <= o.r + pad;
}

function pushOutOfObs(tx, tz, r, o) {
  if (o.shape === "box") {
    const cx = clamp(tx, o.x - o.hw, o.x + o.hw);
    const cz = clamp(tz, o.z - o.hh, o.z + o.hh);
    const dx = tx - cx, dz = tz - cz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) return null;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      return { x: cx + (dx / d) * r, z: cz + (dz / d) * r };
    }
    const px = o.hw - Math.abs(tx - o.x), pz = o.hh - Math.abs(tz - o.z);
    if (px < pz) return { x: o.x + (tx >= o.x ? o.hw + r : -(o.hw + r)), z: tz };
    return { x: tx, z: o.z + (tz >= o.z ? o.hh + r : -(o.hh + r)) };
  }
  const dx = tx - o.x, dz = tz - o.z, d = Math.hypot(dx, dz), min = o.r + r;
  if (d >= min) return null;
  if (d < 1e-5) return { x: o.x + min, z: o.z };
  return { x: o.x + (dx / d) * min, z: o.z + (dz / d) * min };
}

function rayToArenaEdge(x, z, a) {
  const dx = Math.cos(a), dz = Math.sin(a);
  const tx = dx > 1e-5 ? (W - x) / dx : dx < -1e-5 ? (-W - x) / dx : Infinity;
  const tz = dz > 1e-5 ? (H - z) / dz : dz < -1e-5 ? (-H - z) / dz : Infinity;
  const t = Math.max(0.5, Math.min(tx, tz));
  return { x: x + dx * t, z: z + dz * t, len: t };
}

// Tính khoảng cách tia ngắm từ nòng tới vật cản, thùng nổ hoặc biên sân gần nhất
function raycastSight(x, z, a, mapId, destroyedObs, destroyedBarrels, maxLen = 68) {
  const dx = Math.cos(a), dz = Math.sin(a);
  const tx = dx > 1e-5 ? (W - x) / dx : dx < -1e-5 ? (-W - x) / dx : Infinity;
  const tz = dz > 1e-5 ? (H - z) / dz : dz < -1e-5 ? (-H - z) / dz : Infinity;
  let bestT = Math.max(0.2, Math.min(maxLen, tx, tz));
  const step = 0.35;
  const obsList = OBS[mapId] || [];
  const brList = BARRELS[mapId] || [];
  for (let d = 0.35; d < bestT; d += step) {
    const px = x + dx * d, pz = z + dz * d;
    if (obsList.some((o, i) => !destroyedObs?.[`o${i}`] && pointInObs(px, pz, o, 0.08))) {
      bestT = d; break;
    }
    if (brList.some((br, i) => !destroyedBarrels?.[`b${i}`] && Math.hypot(px - br.x, pz - br.z) <= br.r + 0.08)) {
      bestT = d; break;
    }
  }
  return { x: x + dx * bestT, z: z + dz * bestT, len: bestT };
}

// Phản xạ vector vận tốc khi đạn nảy va vào vật cản hình hộp hoặc tròn
function reflectOnObs(px, pz, dx, dz, o, pad = 0.14) {
  if (o.shape === "box") {
    const hw = o.hw + pad, hh = o.hh + pad;
    const ox = hw - Math.abs(px - o.x);
    const oz = hh - Math.abs(pz - o.z);
    let nx = px, nz = pz, ndx = dx, ndz = dz;
    if (ox < oz) {
      const sign = px >= o.x ? 1 : -1;
      ndx = Math.abs(dx) * sign;
      nx = o.x + sign * (hw + 0.05);
    } else {
      const sign = pz >= o.z ? 1 : -1;
      ndz = Math.abs(dz) * sign;
      nz = o.z + sign * (hh + 0.05);
    }
    return { x: nx, z: nz, dx: ndx, dz: ndz };
  }
  let rx = px - o.x, rz = pz - o.z;
  let dist = Math.hypot(rx, rz);
  if (dist < 1e-5) { rx = -dx; rz = -dz; dist = Math.hypot(rx, rz) || 1; }
  const nx = rx / dist, nz = rz / dist;
  const dot = dx * nx + dz * nz;
  const ndx = dot < 0 ? dx - 2 * dot * nx : dx;
  const ndz = dot < 0 ? dz - 2 * dot * nz : dz;
  const minR = o.r + pad + 0.05;
  return { x: o.x + nx * minR, z: o.z + nz * minR, dx: ndx, dz: ndz };
}

const STYLE_ID = "tw-v3-styles";
const STYLES = `
.tw-shell, .tw-shell * { box-sizing: border-box; }
.tw-shell { position: relative; width: 100%; height: 100%; font-family: system-ui, -apple-system, sans-serif; color: #f8fafc; user-select: none; }
.tw-arena-wrap { position: relative; width: 100%; height: 100%; min-height: 320px; overflow: hidden; background: #0b1120; border-radius: 14px; }
.tw-arena-wrap:fullscreen { border-radius: 0; width: 100vw; height: 100vh; }
.tw-canvas-host, .tw-canvas-host canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; cursor: crosshair; }
.tw-damage-flash { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(circle, transparent 42%, rgba(239,68,68,.55) 100%); opacity: 0; transition: opacity .14s ease-out; z-index: 4; }
.tw-damage-flash.active { opacity: 1; }
.tw-bars-layer, .tw-floats-layer { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 5; }
.tw-overhead-bar { position: absolute; transform: translate(-50%, -100%); display: flex; flex-direction: column; align-items: center; gap: 2px; will-change: left, top; }
.tw-overhead-name { font-size: 11px; font-weight: 800; color: #fff; text-shadow: 0 1px 3px #000, 0 0 6px rgba(0,0,0,.95); white-space: nowrap; display: flex; align-items: center; gap: 4px; }
.tw-overhead-dot { width: 7px; height: 7px; border-radius: 50%; border: 1px solid rgba(255,255,255,.85); box-shadow: 0 1px 2px #000; }
.tw-overhead-track { position: relative; width: 60px; height: 6px; border-radius: 99px; background: rgba(15,23,42,.9); border: 1px solid rgba(255,255,255,.32); overflow: hidden; box-shadow: 0 2px 6px rgba(0,0,0,.55); }
.tw-overhead-trail { position: absolute; left: 0; top: 0; bottom: 0; background: #fef08a; transition: width .42s ease-out; }
.tw-overhead-fill { position: relative; height: 100%; background: linear-gradient(90deg, #16a34a, #4ade80); transition: width .1s linear; }
.tw-overhead-fill.mid { background: linear-gradient(90deg, #d97706, #facc15); }
.tw-overhead-fill.low { background: linear-gradient(90deg, #dc2626, #f87171); }
.tw-float-num { position: absolute; transform: translate(-50%, -50%); font-weight: 900; font-size: 15px; letter-spacing: .3px; text-shadow: 0 2px 4px #000, 0 0 8px rgba(0,0,0,.9); animation: tw-float-up .85s cubic-bezier(.16,.84,.44,1) forwards; white-space: nowrap; }
@keyframes tw-float-up { 0% { opacity: 0; transform: translate(-50%, -10%) scale(.72); } 18% { opacity: 1; transform: translate(-50%, -55%) scale(1.18); } 100% { opacity: 0; transform: translate(-50%, -190%) scale(.9); } }

.tw-hud-top { position: absolute; top: 12px; left: 12px; right: 12px; display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; pointer-events: none; z-index: 6; }
.tw-self-hud { min-width: 178px; max-width: 254px; padding: 8px 12px; border-radius: 12px; background: rgba(15,23,42,.78); backdrop-filter: blur(8px); border: 1px solid rgba(255,255,255,.16); box-shadow: 0 6px 20px rgba(0,0,0,.38); }
.tw-self-hud-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 5px; }
.tw-self-name { font-size: 13px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tw-self-hp-num { font-size: 13px; font-weight: 800; font-variant-numeric: tabular-nums; color: #f1f5f9; }
.tw-self-hp-track { position: relative; height: 9px; border-radius: 99px; background: rgba(30,41,59,.95); overflow: hidden; border: 1px solid rgba(255,255,255,.15); }
.tw-self-hp-trail { position: absolute; left: 0; top: 0; bottom: 0; background: #fef08a; transition: width .46s ease-out; }
.tw-self-hp-fill { position: relative; height: 100%; border-radius: 99px; background: linear-gradient(90deg, #16a34a, #4ade80); transition: width .1s linear; }
.tw-self-hp-fill.mid { background: linear-gradient(90deg, #d97706, #facc15); }
.tw-self-hp-fill.low { background: linear-gradient(90deg, #b91c1c, #f87171); animation: tw-pulse-low .95s ease-in-out infinite; }
@keyframes tw-pulse-low { 0%,100% { filter: brightness(1); } 50% { filter: brightness(1.32); } }
.tw-status-badges { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
.tw-badge-warn, .tw-badge-stealth, .tw-badge-lock, .tw-badge-shield, .tw-badge-root { font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 99px; }
.tw-badge-warn { background: rgba(239,68,68,.26); border: 1px solid rgba(248,113,113,.55); color: #fecaca; }
.tw-badge-stealth { background: rgba(34,211,238,.22); border: 1px solid rgba(103,232,249,.65); color: #cffafe; }
.tw-badge-shield { background: rgba(96,165,250,.28); border: 1px solid rgba(147,197,253,.85); color: #dbeafe; }
.tw-badge-root { background: rgba(239,68,68,.38); border: 1px solid rgba(252,165,165,.9); color: #fee2e2; animation: tw-pulse-low .55s ease-in-out infinite; }
.tw-badge-lock { background: rgba(244,63,94,.3); border: 1px solid rgba(251,113,133,.85); color: #ffe4e6; animation: tw-pulse-low .45s ease-in-out infinite; }
.tw-stealth-bar { margin-top: 4px; height: 4px; border-radius: 99px; background: rgba(15,23,42,.85); overflow: hidden; }
.tw-stealth-bar > div { height: 100%; background: linear-gradient(90deg, #06b6d4, #67e8f9); transition: width .07s linear; }
.tw-shield-bar { margin-top: 4px; height: 4px; border-radius: 99px; background: rgba(15,23,42,.85); overflow: hidden; }
.tw-shield-bar > div { height: 100%; background: linear-gradient(90deg, #2563eb, #93c5fd); transition: width .07s linear; }

.tw-hud-right { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.tw-top-right-row { display: flex; align-items: center; gap: 6px; }
.tw-alive-box { padding: 6px 12px; border-radius: 99px; background: rgba(15,23,42,.78); backdrop-filter: blur(8px); border: 1px solid rgba(255,255,255,.16); font-size: 12px; font-weight: 700; color: #f1f5f9; white-space: nowrap; }
.tw-cam-btn { pointer-events: auto; padding: 6px 10px; border-radius: 99px; background: rgba(15,23,42,.78); backdrop-filter: blur(8px); border: 1px solid rgba(255,255,255,.2); color: #e2e8f0; font-size: 11px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; transition: background .14s, border-color .14s; white-space: nowrap; }
.tw-cam-btn:hover { background: rgba(30,41,59,.92); border-color: rgba(250,204,21,.6); color: #fef08a; }
.tw-minimap-wrap { border-radius: 10px; overflow: hidden; border: 1.5px solid rgba(255,255,255,.24); background: rgba(15,23,42,.75); box-shadow: 0 6px 18px rgba(0,0,0,.45); }
.tw-minimap { display: block; width: 148px; height: 100px; }
.tw-mini-roster { display: flex; flex-direction: column; gap: 3px; min-width: 148px; }
.tw-mini-pill { display: flex; align-items: center; gap: 6px; padding: 3px 8px; border-radius: 8px; background: rgba(15,23,42,.68); border: 1px solid rgba(255,255,255,.12); font-size: 11px; }
.tw-mini-pill.dead { opacity: .42; text-decoration: line-through; }
.tw-mini-pill .tw-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.tw-mini-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 92px; }
.tw-mini-hp { font-weight: 800; font-variant-numeric: tabular-nums; font-size: 10px; color: #cbd5e1; }

.tw-banner-stack { position: absolute; top: 64px; left: 50%; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 6px; pointer-events: none; z-index: 7; width: min(88%, 420px); }
.tw-banner { padding: 7px 14px; border-radius: 99px; font-size: 12.5px; font-weight: 800; color: #fff; background: rgba(15,23,42,.86); backdrop-filter: blur(6px); border: 1px solid rgba(255,255,255,.22); box-shadow: 0 8px 24px rgba(0,0,0,.45); animation: tw-banner-in .26s cubic-bezier(.16,1,.3,1); text-align: center; }
.tw-banner.alert { border-color: rgba(251,146,60,.7); background: rgba(67,20,7,.88); color: #ffedd5; }
.tw-banner.personal { border-color: rgba(74,222,128,.7); background: rgba(20,83,45,.9); color: #dcfce7; }
.tw-banner.danger { border-color: rgba(244,63,94,.8); background: rgba(136,19,55,.9); color: #ffe4e6; }
.tw-banner.go { font-size: 18px; letter-spacing: 1.2px; border-color: rgba(250,204,21,.85); background: rgba(113,63,18,.92); color: #fef08a; }
@keyframes tw-banner-in { from { opacity: 0; transform: translateY(-10px) scale(.94); } to { opacity: 1; transform: translateY(0) scale(1); } }

/* Floating Joystick & Mobile Action Layout */
.tw-controls-layer { position: absolute; inset: 0; pointer-events: none; z-index: 6; }
.tw-joy-zone { position: absolute; left: 0; bottom: 0; width: 46%; height: 68%; pointer-events: auto; touch-action: none; z-index: 1; }
.tw-joystick { position: absolute; left: 32px; bottom: 32px; width: 112px; height: 112px; border-radius: 50%; background: rgba(15,23,42,.38); border: 2px solid rgba(255,255,255,.28); backdrop-filter: blur(4px); pointer-events: none; display: flex; align-items: center; justify-content: center; opacity: .34; transition: opacity .15s ease; }
.tw-joystick.active { opacity: 1; background: rgba(15,23,42,.56); border-color: rgba(255,255,255,.52); }
.tw-joy-knob { width: 48px; height: 48px; border-radius: 50%; background: radial-gradient(circle at 30% 30%, rgba(255,255,255,.92), rgba(148,163,184,.68)); border: 2px solid rgba(255,255,255,.82); box-shadow: 0 4px 14px rgba(0,0,0,.48); will-change: transform; }

.tw-action-btns { position: absolute; right: 24px; bottom: 24px; width: 186px; height: 162px; pointer-events: none; z-index: 2; }
.tw-action-btn { position: absolute; pointer-events: auto; border: 2.5px solid rgba(255,255,255,.32); border-radius: 50%; background: rgba(15,23,42,.74); backdrop-filter: blur(6px); color: #f8fafc; font-weight: 800; display: flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer; touch-action: none; transition: transform .08s ease, box-shadow .16s ease, border-color .16s ease; overflow: hidden; }
.tw-action-btn:active { transform: scale(.91); }
.tw-btn-fire { right: 0; bottom: 0; width: 102px; height: 102px; font-size: 13px; background: radial-gradient(circle at 35% 30%, rgba(239,68,68,.66), rgba(127,29,29,.88)); border-color: rgba(252,165,165,.7); box-shadow: 0 8px 24px rgba(220,38,38,.44); }
.tw-btn-fire .tw-cd-svg { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); pointer-events: none; }
.tw-btn-fire .tw-cd-svg circle { fill: none; stroke: rgba(255,255,255,.92); stroke-width: 4; stroke-dasharray: 238.76; stroke-dashoffset: 238.76; stroke-linecap: round; }
.tw-btn-skill { left: 2px; bottom: 68px; width: 76px; height: 76px; font-size: 10.5px; opacity: .82; }
.tw-btn-skill.ready { opacity: 1; border-color: #fde047; background: radial-gradient(circle at 35% 30%, rgba(245,158,11,.72), rgba(120,53,15,.9)); box-shadow: 0 0 22px rgba(250,204,21,.6); animation: tw-skill-glow 1.3s ease-in-out infinite; }
@keyframes tw-skill-glow { 0%,100% { box-shadow: 0 0 14px rgba(250,204,21,.45); } 50% { box-shadow: 0 0 26px rgba(250,204,21,.88); } }
.tw-act-icon { font-size: 26px; line-height: 1.05; }
.tw-btn-skill .tw-act-icon { font-size: 22px; }
.tw-act-label { font-size: 9.5px; max-width: 64px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tw-hotkey { position: absolute; top: 6px; right: 10px; font-size: 9px; opacity: .75; font-weight: 800; }

.tw-rotate-hint { position: absolute; inset: 0; z-index: 15; display: none; flex-direction: column; align-items: center; justify-content: center; gap: 12px; background: rgba(2,6,23,.86); backdrop-filter: blur(8px); text-align: center; padding: 24px; }
.tw-rotate-hint.visible { display: flex; }
.tw-rotate-icon { font-size: 52px; animation: tw-rotate-anim 2s ease-in-out infinite; }
@keyframes tw-rotate-anim { 0%,20% { transform: rotate(0deg); } 50%,70% { transform: rotate(-90deg); } 100% { transform: rotate(0deg); } }
.tw-rotate-title { font-size: 18px; font-weight: 900; color: #fef08a; }
.tw-rotate-sub { font-size: 13px; color: #cbd5e1; max-width: 280px; }
.tw-rotate-actions { display: flex; gap: 8px; margin-top: 6px; }

.tw-overlay { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(2,6,23,.48); backdrop-filter: blur(4px); z-index: 10; }
.tw-overlay.tw-hidden { display: none; }
.tw-countdown-num { font-size: clamp(72px, 16vw, 132px); font-weight: 900; color: #fef08a; text-shadow: 0 0 40px rgba(250,204,21,.75), 0 6px 20px rgba(0,0,0,.8); animation: tw-cd-pop .6s cubic-bezier(.16,1,.3,1); }
@keyframes tw-cd-pop { from { opacity: 0; transform: scale(1.6); } to { opacity: 1; transform: scale(1); } }
.tw-result-card { background: linear-gradient(160deg, rgba(30,41,59,.96), rgba(15,23,42,.96)); border: 1px solid rgba(250,204,21,.42); border-radius: 20px; padding: 26px 28px; text-align: center; box-shadow: 0 20px 60px rgba(0,0,0,.62); width: min(92%, 440px); }
.tw-result-trophy { font-size: 52px; filter: drop-shadow(0 6px 14px rgba(250,204,21,.5)); }
.tw-result-title { font-size: 22px; font-weight: 900; margin: 6px 0 14px; color: #fef9c3; }
.tw-stats-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; margin-bottom: 18px; }
.tw-stat-cell { background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.1); border-radius: 10px; padding: 8px 3px; }
.tw-stat-val { font-size: 15px; font-weight: 900; color: #38bdf8; }
.tw-stat-lbl { font-size: 9.5px; color: #94a3b8; margin-top: 2px; }
.tw-result-actions { display: flex; gap: 10px; justify-content: center; align-items: center; }

.tw-setup { max-width: 800px; margin: 0 auto; padding: 22px 18px; display: flex; flex-direction: column; gap: 18px; }
.tw-setup-head { text-align: center; }
.tw-setup-head h2 { margin: 0 0 8px; font-size: clamp(24px, 4vw, 32px); font-weight: 900; background: linear-gradient(90deg, #fde047, #fb923c, #38bdf8); -webkit-background-clip: text; color: transparent; }
.tw-setup-head p { margin: 0; font-size: 13px; color: #cbd5e1; }
.tw-ctrl-pills { display: flex; flex-wrap: wrap; justify-content: center; gap: 7px; margin-top: 10px; }
.tw-ctrl-pill { font-size: 11px; padding: 4px 10px; border-radius: 99px; background: rgba(30,41,59,.82); border: 1px solid rgba(255,255,255,.13); color: #e2e8f0; }
.tw-ctrl-pill kbd { font-family: inherit; font-weight: 800; color: #fde047; }
.tw-maps-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(215px, 1fr)); gap: 12px; }
.tw-map-card { position: relative; text-align: left; padding: 0; border-radius: 16px; border: 2px solid rgba(255,255,255,.1); background: rgba(15,23,42,.82); color: #f8fafc; overflow: hidden; cursor: pointer; transition: transform .15s ease, border-color .15s ease, box-shadow .15s ease; }
.tw-map-card:hover { transform: translateY(-2px); border-color: rgba(255,255,255,.34); }
.tw-map-card.selected { border-color: #fde047; box-shadow: 0 0 24px rgba(250,204,21,.32); }
.tw-map-preview { height: 96px; display: flex; align-items: center; justify-content: center; position: relative; overflow: hidden; }
.tw-map-preview.map-1 { background: radial-gradient(circle at 30% 35%, #d6be9b 0%, #c6ad8a 52%, #7d5336 100%); }
.tw-map-preview.map-2 { background: radial-gradient(circle at 35% 30%, #cfe0ee 0%, #a5bfd6 55%, #34475b 100%); }
.tw-map-preview.map-3 { background: radial-gradient(circle at 35% 35%, #66707c 0%, #4b535e 58%, #2a3038 100%); }
.tw-map-preview::after { content: ""; position: absolute; inset: 0; background-image: linear-gradient(rgba(255,255,255,.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.08) 1px, transparent 1px); background-size: 20px 20px; pointer-events: none; }
.tw-map-preview-icon { position: relative; z-index: 1; font-size: 42px; filter: drop-shadow(0 6px 12px rgba(0,0,0,.45)); }
.tw-map-body { padding: 12px 14px; }
.tw-map-name { font-size: 15px; font-weight: 800; margin-bottom: 3px; }
.tw-map-desc { font-size: 12px; color: #94a3b8; }
.tw-map-check { position: absolute; top: 8px; right: 8px; z-index: 2; font-size: 10px; font-weight: 800; padding: 3px 8px; border-radius: 99px; background: #fde047; color: #0f172a; opacity: 0; transform: scale(.8); transition: .15s ease; }
.tw-map-card.selected .tw-map-check { opacity: 1; transform: scale(1); }
.tw-roster { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.tw-roster-pill { display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px; border-radius: 99px; background: rgba(30,41,59,.85); border: 1px solid rgba(255,255,255,.14); font-size: 13px; font-weight: 700; }
.tw-roster-pill .tw-dot { width: 10px; height: 10px; border-radius: 50%; }
.tw-setup-footer { display: flex; justify-content: center; align-items: center; gap: 10px; flex-wrap: wrap; }
.tw-btn { border: 0; border-radius: 12px; padding: 10px 18px; font-size: 14px; font-weight: 800; cursor: pointer; transition: transform .1s ease, filter .12s ease; }
.tw-btn:hover { filter: brightness(1.08); }
.tw-btn:active { transform: scale(.96); }
.tw-btn-primary { background: linear-gradient(135deg, #f59e0b, #ea580c); color: #fff; box-shadow: 0 6px 18px rgba(234,88,12,.38); }
.tw-btn-lg { padding: 12px 26px; font-size: 15px; }
.tw-btn-ghost { background: rgba(255,255,255,.1); color: #e2e8f0; border: 1px solid rgba(255,255,255,.18); }
.tw-waiting-text { font-size: 13px; color: #cbd5e1; font-weight: 600; }
.tw-loading-box { padding: 48px 20px; text-align: center; color: #cbd5e1; font-weight: 700; }

@media (max-width: 640px) {
  .tw-joystick { width: 96px; height: 96px; left: 20px; bottom: 20px; }
  .tw-joy-knob { width: 42px; height: 42px; }
  .tw-action-btns { right: 16px; bottom: 16px; width: 166px; height: 146px; }
  .tw-btn-fire { width: 92px; height: 92px; font-size: 12px; }
  .tw-btn-skill { left: 0; bottom: 62px; width: 68px; height: 68px; }
  .tw-mini-roster { display: none; }
  .tw-minimap { width: 108px; height: 74px; }
  .tw-cam-label { display: none; }
  .tw-self-hud { min-width: 142px; padding: 6px 10px; }
  .tw-stats-grid { grid-template-columns: repeat(3, 1fr); }
}

@media (max-height: 500px) and (orientation: landscape) {
  .tw-hud-top { top: 6px; left: 8px; right: 8px; }
  .tw-self-hud { min-width: 136px; max-width: 180px; padding: 5px 8px; }
  .tw-self-name, .tw-self-hp-num { font-size: 11px; }
  .tw-self-hp-track { height: 7px; }
  .tw-alive-box, .tw-cam-btn { padding: 4px 8px; font-size: 10px; }
  .tw-minimap-wrap { display: none; }
  .tw-mini-roster { display: none; }
  .tw-banner-stack { top: 44px; }
  .tw-banner { padding: 4px 10px; font-size: 11px; }
  .tw-joy-zone { width: 44%; height: 78%; }
  .tw-joystick { width: 92px; height: 92px; left: 22px; bottom: 18px; }
  .tw-joy-knob { width: 40px; height: 40px; }
  .tw-action-btns { right: 16px; bottom: 14px; width: 166px; height: 144px; }
  .tw-btn-fire { width: 92px; height: 92px; font-size: 11.5px; }
  .tw-btn-skill { left: 2px; bottom: 60px; width: 66px; height: 66px; }
  .tw-act-icon { font-size: 22px; }
  .tw-btn-skill .tw-act-icon { font-size: 19px; }
  .tw-result-card { padding: 14px 18px; }
  .tw-result-trophy { font-size: 34px; }
  .tw-result-title { font-size: 17px; margin: 4px 0 8px; }
  .tw-stats-grid { margin-bottom: 10px; }
}
`;

function injectStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const s = document.createElement("style");
  s.id = STYLE_ID;
  s.textContent = STYLES;
  document.head.appendChild(s);
}

function makeGroundTexture(T, mapId) {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d"), rng = seedRand(mapId * 9137);

  if (mapId === 1) {
    g.fillStyle = "#c6ad8a"; g.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += 32) {
      g.strokeStyle = y % 64 === 0 ? "rgba(155,118,74,.14)" : "rgba(238,220,188,.14)";
      g.lineWidth = 8;
      g.beginPath();
      for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.025 + y * 0.03) * 4);
      g.stroke();
    }
    for (let i = 0; i < 1200; i++) {
      g.fillStyle = rng() > 0.5 ? "rgba(110,76,42,.1)" : "rgba(255,244,220,.12)";
      g.fillRect(rng() * 512, rng() * 512, 2 + rng() * 2, 2);
    }
  } else if (mapId === 2) {
    g.fillStyle = "#b8cde0"; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 28; i++) {
      const x = rng() * 512, y = rng() * 512, r = 36 + rng() * 72;
      const grad = g.createRadialGradient(x, y, 4, x, y, r);
      grad.addColorStop(0, rng() > 0.45 ? "rgba(218,234,248,.32)" : "rgba(130,162,196,.24)");
      grad.addColorStop(1, "rgba(184,205,224,0)");
      g.fillStyle = grad;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 650; i++) {
      g.fillStyle = rng() > 0.4 ? "rgba(255,255,255,.32)" : "rgba(95,128,162,.16)";
      g.fillRect(rng() * 512, rng() * 512, 2, 2);
    }
  } else {
    g.fillStyle = "#525a64"; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = rng() > 0.5 ? "rgba(58,65,74,.22)" : "rgba(105,116,128,.16)";
      g.fillRect(rng() * 512, rng() * 512, 24 + rng() * 52, 24 + rng() * 52);
    }
    g.strokeStyle = "rgba(32,36,42,.38)"; g.lineWidth = 1.6;
    for (let i = 0; i < 16; i++) {
      let x = rng() * 512, y = rng() * 512;
      g.beginPath(); g.moveTo(x, y);
      for (let j = 0; j < 4; j++) { x += (rng() - 0.5) * 44; y += (rng() - 0.5) * 44; g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < 1100; i++) {
      g.fillStyle = rng() > 0.96 ? "rgba(249,115,22,.16)" : "rgba(30,34,40,.18)";
      g.fillRect(rng() * 512, rng() * 512, 2, 2);
    }
  }

  g.strokeStyle = mapId === 3 ? "rgba(255,255,255,.045)" : "rgba(20,30,40,.05)";
  g.lineWidth = 1;
  for (let i = 0; i <= 512; i += 128) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
  }

  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(8, 5.25);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function makeCrateTexture(T) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, "#38bdf8"); grad.addColorStop(1, "#0284c7");
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "#082f49"; g.lineWidth = 28; g.strokeRect(14, 14, 228, 228);
  g.strokeStyle = "#fde047"; g.lineWidth = 8; g.strokeRect(32, 32, 192, 192);
  g.font = "900 132px system-ui, sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = "#082f49"; g.fillText("?", 133, 139);
  g.fillStyle = "#fef08a"; g.fillText("?", 128, 133);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function makeTrackTexture(T) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#18202c"; g.fillRect(0, 0, 256, 64);
  for (let x = 0; x < 256; x += 24) {
    g.fillStyle = "#3e4c5e"; g.fillRect(x + 2, 4, 14, 56);
    g.fillStyle = "#0b1120"; g.fillRect(x + 16, 4, 6, 56);
  }
  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function makeScorchTexture(T) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, "rgba(12,12,12,.82)");
  grad.addColorStop(0.55, "rgba(24,24,27,.42)");
  grad.addColorStop(1, "rgba(24,24,27,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(c);
}

function makeSoftShadowTexture(T) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 10, 64, 64, 62);
  grad.addColorStop(0, "rgba(8,12,20,.56)");
  grad.addColorStop(0.65, "rgba(8,12,20,.28)");
  grad.addColorStop(1, "rgba(8,12,20,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(c);
}

function makeRingTexture(T, thickness = 10) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  g.strokeStyle = "#ffffff"; g.lineWidth = thickness;
  g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
  return new T.CanvasTexture(c);
}

function makeTargetRingTexture(T) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  g.strokeStyle = "#ffffff";
  g.lineWidth = 10;
  g.beginPath(); g.arc(128, 128, 100, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 5;
  g.setLineDash([16, 12]);
  g.beginPath(); g.arc(128, 128, 74, 0, Math.PI * 2); g.stroke();
  g.setLineDash([]);
  g.lineWidth = 10;
  [[128, 8, 128, 52], [128, 204, 128, 248], [8, 128, 52, 128], [204, 128, 248, 128]].forEach(([x1, y1, x2, y2]) => {
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  });
  return new T.CanvasTexture(c);
}

function makeBrickTexture(T) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d"), rng = seedRand(404);
  g.fillStyle = "#8a796b"; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    const off = (y / 32) % 2 === 0 ? 0 : 32;
    for (let x = -32; x < 256; x += 64) {
      g.fillStyle = rng() > 0.5 ? "#978475" : "#7c6c5f";
      g.fillRect(x + off + 2, y + 2, 60, 28);
      g.strokeStyle = "rgba(38,32,28,.45)"; g.lineWidth = 2;
      g.strokeRect(x + off + 2, y + 2, 60, 28);
    }
  }
  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

export async function forfeitPlayerInTankWars(roomCode, slot) {
  await runTransaction(ref(db, `rooms/${roomCode}/tankwars/tanks/s${slot}`), (t) => t && { ...t, hp: 0 });
}

export function mountTankWars(container, ctx) {
  injectStyle();
  const path = `rooms/${ctx.roomCode}/tankwars`;
  let mySlot = ctx.mySlot, state = null, dead = false, view = "", round = null;
  let T, renderer, scene, camera, raf, ro = null, arena = null, lastT = 0, lastSend = 0, lastShot = 0;
  let ac = null, noiseBuf = null, masterGain = null;
  let lastW = 0, lastH = 0, shake = 0, camMode = "follow", mmClock = 0, lockAlertAt = 0;
  let camCurX = 0, camCurZ = 0, camCurDist = 64, camDir = null, camFov = 34;
  let fireHeld = false, aimMode = "move", mouseNDC = { x: 0, y: 0 }, mouseWorld = { x: 0, z: 0 }, hasMouse = false;
  let lastSentX = 999, lastSentZ = 999, lastSentA = 999, lastSentHA = 999;
  let hudSig = "", lastWait = null, flashTimer = 0;
  let repairGuardRev = 0, crateClock = 0, crateCheckWarn = 0, fullSkillTipAt = 0;
  let aimLine = null, reticleMesh = null, laserBeam = null, laserDot = null;
  let ambientPts = null, minimap = null, mmCtx = null;
  let bullets = [], effects = [], debris = [], scorches = [], lasers = [], treads = [];
  let seen = new Set(), deadAnnounced = new Set(), explodedBarrels = new Set(), triggeredMines = new Set();
  let me = null, skill = null, matchEndTs = 0, shared = null, dom = null;
  let raycaster = null, aimPlane = null, hitPt = null, tmpProj = null;
  let lockedOrientation = false, rotateDismissed = false, lastIsLandscape = null;

  const tanks = {}, remoteVel = {}, meshes = {}, obsMeshes = [], barrelMeshes = [], crateMeshes = {}, mineMeshes = {}, keys = {};
  const joy = { x: 0, y: 0, pid: null, cx: 0, cy: 0, r: 52 };
  const stats = { shots: 0, hits: 0, dmg: 0, kills: 0, crates: 0 };
  const MAX_EFFECTS = 88, MAX_DEBRIS = 56, MAX_SCORCHES = 28, MAX_TREADS = 72;

  const isHost = () => ctx.getHostSlot() === mySlot;
  const $ = (s) => container.querySelector(s);
  const me_ = () => `s${mySlot}`;
  const playing = () => state?.phase === "playing" && serverNow() >= state.countdownStart;
  const nameOf = (k) => state?.participants?.[k]?.name || "Người chơi";
  const alive = () => playing() && me && me.hp > 0 && state?.participants?.[me_()]?.pid === ctx.myPid;

  async function tryLockLandscape() {
    if (!isMobileDevice()) return;
    try {
      const target = arena || container;
      if (document.fullscreenEnabled && !document.fullscreenElement && target?.requestFullscreen) {
        await target.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
      }
      if (screen.orientation?.lock) {
        await screen.orientation.lock("landscape");
        lockedOrientation = true;
      }
    } catch (_) {}
    updateRotateHint();
  }

  function releaseOrientationLock() {
    if (lockedOrientation) {
      try { screen.orientation?.unlock?.(); } catch (_) {}
      lockedOrientation = false;
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }

  function updateRotateHint() {
    if (!dom?.rotateHint) return;
    const portrait = window.innerHeight > window.innerWidth;
    const shouldShow = isMobileDevice() && portrait && !rotateDismissed && state?.phase === "playing";
    dom.rotateHint.classList.toggle("visible", shouldShow);
  }

  function getAC() {
    if (ctx.isMuted()) return null;
    if (!ac || ac.state === "closed") {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 6;
      comp.connect(ac.destination);
      masterGain = ac.createGain(); masterGain.gain.value = 0.9;
      masterGain.connect(comp);
      noiseBuf = null;
    }
    if (ac.state === "suspended") ac.resume().catch(() => {});
    return ac;
  }

  function tone(f, dur = 0.12, type = "square", vol = 0.08, end = f, delay = 0) {
    const a = getAC();
    if (!a || !masterGain) return;
    const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(masterGain);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise(dur = 0.25, freq = 600, vol = 0.12, delay = 0) {
    const a = getAC();
    if (!a || !masterGain) return;
    if (!noiseBuf) {
      noiseBuf = a.createBuffer(1, a.sampleRate * 0.6, a.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = a.currentTime + delay, src = a.createBufferSource();
    src.buffer = noiseBuf;
    const f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(90, t + dur);
    const g = a.createGain(); g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(masterGain);
    src.start(t); src.stop(t + dur + 0.02);
  }

  const SFX = {
    shell: () => { tone(185, 0.17, "sawtooth", 0.12, 44); noise(0.16, 950, 0.11); },
    rail: () => { tone(240, 0.18, "sine", 0.1, 1900); tone(1950, 0.36, "sawtooth", 0.11, 80, 0.14); noise(0.32, 2200, 0.12, 0.12); },
    smg: () => { tone(440, 0.055, "square", 0.075, 95); noise(0.055, 1450, 0.065); },
    ap: () => { tone(108, 0.45, "sawtooth", 0.17, 28); noise(0.38, 720, 0.17); },
    bounce: () => { tone(360, 0.12, "triangle", 0.11, 840); noise(0.09, 1300, 0.07); },
    mine: () => { tone(280, 0.09, "sine", 0.08, 190); tone(520, 0.08, "triangle", 0.06, 420, 0.06); },
    shield: () => { tone(520, 0.25, "sine", 0.09, 1080); tone(780, 0.3, "triangle", 0.06, 1320, 0.08); },
    block: () => { tone(1240, 0.12, "sine", 0.09, 640); noise(0.06, 2200, 0.05); },
    missile: () => { [0, 0.1, 0.2].forEach((d) => tone(1280, 0.055, "square", 0.04, 1280, d)); noise(0.62, 1200, 0.1, 0.22); tone(210, 0.58, "sawtooth", 0.07, 820, 0.25); },
    stealth: () => { tone(980, 0.5, "sine", 0.08, 160); tone(640, 0.42, "triangle", 0.05, 120, 0.1); },
    repair: () => [380, 520, 740, 980].forEach((f, i) => tone(f, 0.15, "triangle", 0.08, f * 1.15, i * 0.065)),
    pickup: () => [660, 880, 1320, 1760].forEach((f, i) => tone(f, 0.11, "triangle", 0.08, f, i * 0.055)),
    hit: () => { tone(780, 0.1, "square", 0.08, 160); noise(0.08, 1500, 0.07); },
    ricochet: () => { tone(1100, 0.06, "triangle", 0.04, 420); noise(0.05, 900, 0.04); },
    shatter: () => { noise(0.4, 850, 0.19); tone(95, 0.34, "sawtooth", 0.13, 35); },
    boom: () => { noise(0.82, 620, 0.23); tone(120, 0.74, "sawtooth", 0.19, 24); },
    lock: () => { tone(1480, 0.06, "square", 0.04, 1640); tone(1480, 0.06, "square", 0.04, 1640, 0.1); },
    tick: (go = false) => tone(go ? 1046 : 660, go ? 0.28 : 0.1, "triangle", go ? 0.12 : 0.08, go ? 1318 : 660),
    fanfare: (win) => win
      ? [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.24, "triangle", 0.09, f, i * 0.1))
      : [392, 349, 294].forEach((f, i) => tone(f, 0.26, "triangle", 0.07, f * 0.96, i * 0.13)),
  };

  function banner(text, cls = "") {
    const stack = dom?.bannerStack;
    if (!stack) return;
    while (stack.children.length >= 3) stack.firstElementChild.remove();
    const n = document.createElement("div");
    n.className = `tw-banner ${cls}`;
    n.textContent = text;
    stack.appendChild(n);
    setTimeout(() => n.isConnected && n.remove(), cls === "go" ? 1300 : 2500);
  }

  function spawnFloat(x, z, text, color = "#fef08a", y = 2.1) {
    const layer = dom?.floatsLayer;
    if (!layer || !camera || !arena) return;
    tmpProj.set(x, y, z).project(camera);
    if (tmpProj.z > 1 || Math.abs(tmpProj.x) > 1.06 || Math.abs(tmpProj.y) > 1.06) return;
    const el = document.createElement("div");
    el.className = "tw-float-num";
    el.style.left = `${(tmpProj.x + 1) * lastW / 2}px`;
    el.style.top = `${(1 - tmpProj.y) * lastH / 2}px`;
    el.style.color = color;
    el.textContent = text;
    layer.appendChild(el);
    setTimeout(() => el.isConnected && el.remove(), 860);
  }

  function mkMesh(geo, matOrColor, x = 0, y = 0, z = 0, parent = scene, shadow = true) {
    const mat = typeof matOrColor === "number"
      ? new T.MeshStandardMaterial({ color: matOrColor, roughness: 0.72, metalness: 0.08 })
      : matOrColor;
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow; m.receiveShadow = shadow;
    parent.add(m);
    return m;
  }

  function buildSharedAssets(mapId) {
    return {
      geos: {
        box1: new T.BoxGeometry(1, 1, 1),
        sphSm: new T.SphereGeometry(0.26, 10, 8),
        puff: new T.SphereGeometry(0.38, 8, 6),
        ringFlat: new T.PlaneGeometry(1, 1),
        debrisBox: new T.DodecahedronGeometry(0.3, 0),
        treadMark: new T.PlaneGeometry(0.55, 0.24),
        shieldDome: new T.SphereGeometry(1.72, 16, 12),
      },
      texs: {
        ground: makeGroundTexture(T, mapId),
        crate: makeCrateTexture(T),
        track: makeTrackTexture(T),
        scorch: makeScorchTexture(T),
        shadow: makeSoftShadowTexture(T),
        ring: makeRingTexture(T, 10),
        ringThin: makeRingTexture(T, 6),
        targetRing: makeTargetRingTexture(T),
        brick: mapId === 3 ? makeBrickTexture(T) : null,
      },
    };
  }

  function buildEnvironment(mapId) {
    const map = MAPS[mapId];
    scene.background = new T.Color(map.sky);
    scene.fog = new T.FogExp2(map.fog, 0.0038);
    scene.add(new T.HemisphereLight(map.hemiSky, map.hemiGround, 1.38));

    const sun = new T.DirectionalLight(map.sun, 1.65);
    sun.position.set(14, 56, 14);
    sun.castShadow = true;
    const isSmall = window.innerWidth < 640;
    sun.shadow.mapSize.set(isSmall ? 1024 : 2048, isSmall ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 28, bottom: -28, near: 6, far: 110 });
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const rim = new T.DirectionalLight(mapId === 3 ? 0xfb923c : mapId === 2 ? 0x7dd3fc : 0xfcd34d, 0.42);
    rim.position.set(-22, 18, -20);
    scene.add(rim);

    const groundMat = new T.MeshStandardMaterial({ map: shared.texs.ground, roughness: mapId === 2 ? 0.65 : 0.92, metalness: 0.02 });
    const ground = new T.Mesh(new T.BoxGeometry(W * 2, 1, H * 2), groundMat);
    ground.position.y = -0.5; ground.receiveShadow = true;
    scene.add(ground);

    const skirt = mkMesh(new T.BoxGeometry(200, 1, 180), map.skirt, 0, -0.82, 0, scene, false);
    skirt.receiveShadow = true;

    const laneMat = new T.MeshBasicMaterial({ color: map.lane, transparent: true, opacity: mapId === 3 ? 0.52 : 0.48 });
    const centerRing = mkMesh(shared.geos.ringFlat,
      new T.MeshBasicMaterial({ map: shared.texs.ringThin, color: mapId === 3 ? 0x94a3b8 : mapId === 2 ? 0x64748b : 0x8b6239, transparent: true, opacity: 0.34, depthWrite: false }),
      0, 0.015, 0, scene, false);
    centerRing.rotation.x = -Math.PI / 2; centerRing.scale.setScalar(10.5);

    if (mapId === 3) {
      const dashMat = new T.MeshBasicMaterial({ color: 0xb6bec8, transparent: true, opacity: 0.34 });
      for (let x = -26; x <= 26; x += 6.5) {
        if (Math.abs(x) < 3) continue;
        mkMesh(new T.PlaneGeometry(3.0, 0.36), dashMat, x, 0.02, 0, scene, false).rotation.x = -Math.PI / 2;
      }
      for (let z = -16; z <= 16; z += 6) {
        if (Math.abs(z) < 3) continue;
        mkMesh(new T.PlaneGeometry(0.36, 2.6), dashMat, 0, 0.02, z, scene, false).rotation.x = -Math.PI / 2;
      }
    } else {
      mkMesh(new T.PlaneGeometry(W * 1.9, 3.6), laneMat, 0, 0.012, 0, scene, false).rotation.x = -Math.PI / 2;
      mkMesh(new T.PlaneGeometry(3.6, H * 1.9), laneMat, 0, 0.012, 0, scene, false).rotation.x = -Math.PI / 2;
    }

    Object.entries(SPAWNS).forEach(([slot, [sx, sz]]) => {
      const hex = SLOT_META[slot]?.hex || "#94a3b8";
      const sp = mkMesh(shared.geos.ringFlat,
        new T.MeshBasicMaterial({ map: shared.texs.ringThin, color: hex, transparent: true, opacity: 0.24, depthWrite: false }),
        sx, 0.018, sz, scene, false);
      sp.rotation.x = -Math.PI / 2; sp.scale.setScalar(3.6);
    });

    const wallMat = new T.MeshStandardMaterial({ color: map.wall, roughness: 0.85, metalness: 0.1 });
    const capMat = new T.MeshStandardMaterial({ color: map.wallCap, roughness: 0.58 });
    const wallH = 1.6, wallT = 1.25;
    [[0, -H - wallT / 2, W * 2 + wallT * 2, wallT],
     [0, H + wallT / 2, W * 2 + wallT * 2, wallT],
     [-W - wallT / 2, 0, wallT, H * 2],
     [W + wallT / 2, 0, wallT, H * 2]].forEach(([x, z, sx, sz]) => {
      mkMesh(new T.BoxGeometry(sx, wallH, sz), wallMat, x, wallH / 2 - 0.1, z);
      mkMesh(new T.BoxGeometry(sx + 0.16, 0.28, sz + 0.16), capMat, x, wallH - 0.05, z, scene, false);
    });

    const rng = seedRand(mapId * 557 + 19);
    const decoMat1 = new T.MeshStandardMaterial({
      color: mapId === 1 ? 0xa5845e : mapId === 2 ? 0x89b3d6 : 0x626b75,
      roughness: mapId === 2 ? 0.28 : 0.94, metalness: mapId === 2 ? 0.25 : 0.02,
      transparent: mapId === 2, opacity: mapId === 2 ? 0.55 : 1,
    });
    const decoCount = mapId === 2 ? 16 : 30;
    for (let i = 0; i < decoCount; i++) {
      const dx = (rng() * 2 - 1) * (W - 2.8), dz = (rng() * 2 - 1) * (H - 2.8);
      if (OBS[mapId].some((o) => pointInObs(dx, dz, o, 1.6))) continue;
      if (mapId === 2) {
        const patch = mkMesh(new T.CircleGeometry(1.2 + rng() * 1.5, 7), decoMat1, dx, 0.015, dz, scene, false);
        patch.rotation.x = -Math.PI / 2;
      } else {
        const rock = mkMesh(shared.geos.debrisBox, decoMat1, dx, 0.08, dz, scene, false);
        rock.scale.set(0.55 + rng() * 0.85, 0.28, 0.55 + rng() * 0.85);
        rock.rotation.y = rng() * Math.PI;
      }
    }

    const count = mapId === 2 ? 140 : mapId === 3 ? 105 : 85;
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rng() * 2 - 1) * (W + 4);
      pos[i * 3 + 1] = rng() * 12;
      pos[i * 3 + 2] = (rng() * 2 - 1) * (H + 4);
      if (mapId === 1) { vel[i * 3] = 2.8 + rng() * 1.8; vel[i * 3 + 1] = -0.15; vel[i * 3 + 2] = 0.6 + rng() * 0.7; }
      else if (mapId === 2) { vel[i * 3] = 0.4 + (rng() - 0.5) * 0.7; vel[i * 3 + 1] = -(1.4 + rng() * 1.0); vel[i * 3 + 2] = 0.35; }
      else { vel[i * 3] = (rng() - 0.5) * 0.9; vel[i * 3 + 1] = 1.0 + rng() * 1.4; vel[i * 3 + 2] = (rng() - 0.5) * 0.9; }
    }
    const pGeo = new T.BufferGeometry();
    pGeo.setAttribute("position", new T.BufferAttribute(pos, 3));
    const pMat = new T.PointsMaterial({
      color: mapId === 1 ? 0xffe8b5 : mapId === 2 ? 0xffffff : 0xfb923c,
      size: mapId === 2 ? 0.3 : mapId === 3 ? 0.28 : 0.22,
      transparent: true, opacity: mapId === 3 ? 0.8 : 0.58, depthWrite: false,
    });
    ambientPts = new T.Points(pGeo, pMat);
    ambientPts.userData.vel = vel;
    scene.add(ambientPts);
  }

  function addContactShadow(g, sx, sz) {
    const sh = new T.Mesh(
      shared.geos.ringFlat,
      new T.MeshBasicMaterial({ map: shared.texs.shadow, transparent: true, opacity: 0.62, depthWrite: false })
    );
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.025;
    sh.scale.set(sx, sz, 1);
    g.add(sh);
  }

  function buildObstacle(mapId, o) {
    const g = new T.Group();
    g.position.set(o.x, 0, o.z);
    const map = MAPS[mapId];

    if (o.shape === "box") {
      addContactShadow(g, o.hw * 2.55, o.hh * 2.65);
      const wallMat = new T.MeshStandardMaterial({ map: shared.texs.brick, color: 0xffffff, roughness: 0.9, metalness: 0.04 });
      const darkTrim = new T.MeshStandardMaterial({ color: 0x3b3532, roughness: 0.95 });
      const topMat = new T.MeshStandardMaterial({ color: map.obsTop, roughness: 0.85 });
      mkMesh(new T.BoxGeometry(o.hw * 2, 1.85, o.hh * 2), wallMat, 0, 0.925, 0, g);
      mkMesh(new T.BoxGeometry(o.hw * 2 + 0.14, 0.28, o.hh * 2 + 0.14), darkTrim, 0, 0.14, 0, g, false);
      mkMesh(new T.BoxGeometry(o.hw * 1.9, 0.24, o.hh * 1.9), topMat, 0, 1.9, 0, g, false);
      scene.add(g);
      return g;
    }

    const r = o.r;
    addContactShadow(g, r * 2.55, r * 2.55);
    if (mapId === 1 && o.type === 1) {
      const cMat = new T.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.78 });
      mkMesh(new T.CylinderGeometry(r * 0.42, r * 0.48, 2.9, 9), cMat, 0, 1.45, 0, g);
      mkMesh(new T.SphereGeometry(r * 0.42, 9, 7), cMat, 0, 2.9, 0, g);
    } else if (mapId === 2 && o.type === 1) {
      const pine = new T.MeshStandardMaterial({ color: map.deco, roughness: 0.8 });
      mkMesh(new T.ConeGeometry(r * 1.02, 1.65, 8), pine, 0, 1.35, 0, g);
      mkMesh(new T.ConeGeometry(r * 0.75, 1.3, 8), pine, 0, 2.25, 0, g);
    } else {
      const rock = new T.MeshStandardMaterial({ color: map.obs, roughness: 0.88 });
      mkMesh(new T.CylinderGeometry(r * 0.82, r * 1.0, 1.65, 7), rock, 0, 0.825, 0, g);
    }
    scene.add(g);
    return g;
  }

  function buildBarrel(br) {
    const g = new T.Group();
    g.position.set(br.x, 0, br.z);
    addContactShadow(g, 2.0, 2.0);
    const bodyMat = new T.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4, metalness: 0.35, emissive: 0x7f1d1d, emissiveIntensity: 0.25 });
    const stripeMat = new T.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.2, emissive: 0xca8a04, emissiveIntensity: 0.22 });
    const capMat = new T.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.5, metalness: 0.6 });
    mkMesh(new T.CylinderGeometry(0.62, 0.62, 1.48, 12), bodyMat, 0, 0.74, 0, g);
    mkMesh(new T.CylinderGeometry(0.64, 0.64, 0.24, 12), stripeMat, 0, 0.78, 0, g, false);
    mkMesh(new T.CylinderGeometry(0.65, 0.65, 0.1, 12), capMat, 0, 1.46, 0, g, false);
    mkMesh(new T.CylinderGeometry(0.65, 0.65, 0.1, 12), capMat, 0, 0.08, 0, g, false);
    const warnRing = new T.Mesh(shared.geos.ringFlat,
      new T.MeshBasicMaterial({ map: shared.texs.ringThin, color: 0xf97316, transparent: true, opacity: 0.45, depthWrite: false }));
    warnRing.rotation.x = -Math.PI / 2; warnRing.position.y = 0.04; warnRing.scale.setScalar(2.15);
    g.add(warnRing);
    g.userData = { warnRing };
    scene.add(g);
    return g;
  }

  function buildMineMesh(mData) {
    const g = new T.Group();
    g.position.set(mData.x, 0, mData.z);
    const discMat = new T.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.55 });
    const rimMat = new T.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7, metalness: 0.4 });
    const ledMat = new T.MeshBasicMaterial({ color: mData.armed ? 0xef4444 : 0xf59e0b });
    const ringMat = new T.MeshBasicMaterial({ map: shared.texs.ringThin, color: 0xef4444, transparent: true, opacity: mData.armed ? 0.55 : 0.18, depthWrite: false });
    mkMesh(new T.CylinderGeometry(0.58, 0.66, 0.18, 8), discMat, 0, 0.09, 0, g, false);
    mkMesh(new T.CylinderGeometry(0.42, 0.45, 0.24, 8), rimMat, 0, 0.12, 0, g, false);
    const led = new T.Mesh(new T.SphereGeometry(0.14, 8, 6), ledMat);
    led.position.set(0, 0.26, 0);
    g.add(led);
    const ring = new T.Mesh(shared.geos.ringFlat, ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.scale.setScalar(2.6);
    g.add(ring);
    g.userData = { led, ledMat, ring, ringMat, armed: !!mData.armed, phase: Math.random() * Math.PI * 2 };
    scene.add(g);
    return g;
  }

  function buildTank(k) {
    const g = new T.Group(), mine = k === me_();
    const color = slotHex(k);
    const bodyMat = new T.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.28, transparent: true, opacity: 1 });
    const darkMat = new T.MeshStandardMaterial({ color: 0x111827, roughness: 0.65, metalness: 0.42, transparent: true, opacity: 1 });
    const steelMat = new T.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.62, transparent: true, opacity: 1 });
    const treadTex = shared.texs.track.clone();
    treadTex.needsUpdate = true;
    const treadMat = new T.MeshStandardMaterial({ map: treadTex, roughness: 0.9, metalness: 0.15, transparent: true, opacity: 1 });
    const flashMats = [bodyMat, darkMat, steelMat, treadMat];

    addContactShadow(g, 3.05, 2.75);

    const ringMat = new T.MeshBasicMaterial({
      map: shared.texs.ring, color: mine ? 0xfef08a : color, transparent: true, opacity: mine ? 0.72 : 0.24, depthWrite: false,
    });
    const shadowRing = new T.Mesh(shared.geos.ringFlat, ringMat);
    shadowRing.rotation.x = -Math.PI / 2; shadowRing.position.y = 0.05;
    shadowRing.scale.setScalar(mine ? 3.2 : 2.65);
    g.add(shadowRing);

    const invRing = new T.Mesh(shared.geos.ringFlat,
      new T.MeshBasicMaterial({ map: shared.texs.ring, color: 0x67e8f9, transparent: true, opacity: 0, depthWrite: false }));
    invRing.rotation.x = -Math.PI / 2; invRing.position.y = 0.08; invRing.scale.setScalar(3.65);
    g.add(invRing);

    const lockRing = new T.Mesh(shared.geos.ringFlat,
      new T.MeshBasicMaterial({ map: shared.texs.targetRing, color: 0xff2244, transparent: true, opacity: 0, depthWrite: false }));
    lockRing.rotation.x = -Math.PI / 2; lockRing.position.y = 0.13; lockRing.scale.setScalar(4.15);
    g.add(lockRing);

    // Vòng khóa chân khi trúng mìn chống tăng
    const rootRing = new T.Mesh(shared.geos.ringFlat,
      new T.MeshBasicMaterial({ map: shared.texs.targetRing, color: 0xef4444, transparent: true, opacity: 0, depthWrite: false }));
    rootRing.rotation.x = -Math.PI / 2; rootRing.position.y = 0.11; rootRing.scale.setScalar(3.2);
    g.add(rootRing);

    // Vòm lá chắn bảo vệ 3 giây trước mọi sát thương
    const shieldMesh = new T.Mesh(shared.geos.shieldDome,
      new T.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0, depthWrite: false, wireframe: false }));
    shieldMesh.position.y = 0.72;
    shieldMesh.scale.set(1.15, 0.78, 1.05);
    g.add(shieldMesh);

    const hull = new T.Group();
    mkMesh(new T.BoxGeometry(2.3, 0.56, 1.56), bodyMat, 0, 0.56, 0, hull);
    mkMesh(new T.BoxGeometry(2.44, 0.22, 1.98), darkMat, 0, 0.42, 0, hull, false);
    [-0.86, 0.86].forEach((z) => mkMesh(new T.BoxGeometry(2.48, 0.52, 0.42), treadMat, 0, 0.28, z, hull));
    g.add(hull);

    const turret = new T.Group();
    mkMesh(new T.BoxGeometry(1.18, 0.44, 1.12), bodyMat, -0.06, 1.08, 0, turret);
    const barrel = new T.Group();
    barrel.position.set(0.55, 1.08, 0);
    mkMesh(new T.CylinderGeometry(0.15, 0.17, 1.6, 10), darkMat, 0.72, 0, 0, barrel).rotation.z = Math.PI / 2;
    turret.add(barrel);
    g.add(turret);

    scene.add(g);

    const bar = document.createElement("div");
    bar.className = "tw-overhead-bar";
    bar.innerHTML = `<div class="tw-overhead-name"><span class="tw-overhead-dot" style="background:${color}"></span>${escapeHtml(nameOf(k))}</div>
      <div class="tw-overhead-track"><div class="tw-overhead-trail" style="width:100%"></div><div class="tw-overhead-fill" style="width:100%"></div></div>`;
    dom.barsLayer.appendChild(bar);

    return (meshes[k] = {
      g, hull, turret, barrel, shadowRing, invRing, lockRing, rootRing, shieldMesh, treadTex, flashMats, bar,
      barFill: bar.querySelector(".tw-overhead-fill"),
      barTrail: bar.querySelector(".tw-overhead-trail"),
      hullA: 0, aimA: 0, recoil: 0, flashT: 0, lastX: null, lastZ: null,
      treadAcc: 0, smokeAcc: 0, lastFill: 100,
    });
  }

  function buildCrateMesh(c) {
    const g = new T.Group();
    const box = new T.Mesh(
      new T.BoxGeometry(1.26, 1.26, 1.26),
      new T.MeshStandardMaterial({
        map: shared.texs.crate, roughness: 0.3, metalness: 0.3, emissive: 0x0284c7, emissiveIntensity: 0.25,
      })
    );
    box.castShadow = true; box.receiveShadow = true;
    g.add(box);
    const ring = new T.Mesh(shared.geos.ringFlat,
      new T.MeshBasicMaterial({ map: shared.texs.ring, color: 0xfde047, transparent: true, opacity: 0.82, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.scale.setScalar(2.5);
    g.add(ring);
    const dropShadow = new T.Mesh(shared.geos.ringFlat,
      new T.MeshBasicMaterial({ map: shared.texs.shadow, transparent: true, opacity: 0.65, depthWrite: false }));
    dropShadow.rotation.x = -Math.PI / 2; dropShadow.scale.setScalar(2.2);
    g.add(dropShadow);
    g.position.set(c.x, 0.9, c.z);
    g.userData = { box, ring, dropShadow, spawnedAt: c.spawnedAt || serverNow(), basePhase: Math.random() * Math.PI * 2 };
    scene.add(g);
    return g;
  }

  function updateCamButton() {
    if (!dom?.camBtn) return;
    dom.camBtn.querySelector(".tw-cam-icon").textContent = camMode === "follow" ? "🎥" : "🗺️";
    dom.camBtn.querySelector(".tw-cam-label").textContent = camMode === "follow" ? "Theo xe" : "Toàn cảnh";
  }

  function toggleCamMode() {
    camMode = camMode === "follow" ? "full" : "follow";
    updateCamButton();
    tone(camMode === "follow" ? 720 : 540, 0.06, "triangle", 0.05);
  }

  function buildArena() {
    teardownArena();
    const landscapeNow = window.innerWidth > window.innerHeight;
    camMode = landscapeNow ? "full" : "follow";
    lastIsLandscape = landscapeNow;
    rotateDismissed = false;

    container.innerHTML = `<div class="tw-shell"><div class="tw-arena-wrap">
      <div class="tw-canvas-host"></div><div class="tw-damage-flash"></div>
      <div class="tw-bars-layer"></div><div class="tw-floats-layer"></div>
      <div class="tw-hud-top">
        <div class="tw-self-hud">
          <div class="tw-self-hud-row"><span class="tw-self-name"></span><span class="tw-self-hp-num">100 HP</span></div>
          <div class="tw-self-hp-track"><div class="tw-self-hp-trail" style="width:100%"></div><div class="tw-self-hp-fill" style="width:100%"></div></div>
          <div class="tw-status-badges" style="display:none"></div>
          <div class="tw-stealth-bar" style="display:none"><div></div></div>
          <div class="tw-shield-bar" style="display:none"><div></div></div>
        </div>
        <div class="tw-hud-right">
          <div class="tw-top-right-row">
            <div class="tw-alive-box"></div>
            <button class="tw-cam-btn" type="button" title="Đổi góc nhìn (V)">
              <span class="tw-cam-icon">🗺️</span><span class="tw-cam-label">Toàn cảnh</span>
            </button>
          </div>
          <div class="tw-minimap-wrap"><canvas class="tw-minimap" width="148" height="100"></canvas></div>
          <div class="tw-mini-roster"></div>
        </div>
      </div>
      <div class="tw-banner-stack"></div>
      <div class="tw-controls-layer">
        <div class="tw-joy-zone">
          <div class="tw-joystick"><div class="tw-joy-knob"></div></div>
        </div>
        <div class="tw-action-btns">
          <button class="tw-action-btn tw-btn-skill" type="button">
            <span class="tw-hotkey">E</span>
            <span class="tw-act-icon">🔒</span><span class="tw-act-label">Kỹ năng</span>
          </button>
          <button class="tw-action-btn tw-btn-fire" type="button">
            <svg class="tw-cd-svg" viewBox="0 0 84 84"><circle cx="42" cy="42" r="38"></circle></svg>
            <span class="tw-act-icon">🎯</span><span>BẮN</span>
          </button>
        </div>
      </div>
      <div class="tw-rotate-hint">
        <div class="tw-rotate-icon">📱</div>
        <div class="tw-rotate-title">Xoay ngang điện thoại</div>
        <div class="tw-rotate-sub">Xoay ngang màn hình để thấy toàn bộ chiến trường và điều khiển mượt hơn.</div>
        <div class="tw-rotate-actions">
          <button class="tw-btn tw-btn-primary" data-rotate="lock" type="button">Xoay ngang</button>
          <button class="tw-btn tw-btn-ghost" data-rotate="dismiss" type="button">Chơi dọc</button>
        </div>
      </div>
      <div class="tw-overlay tw-hidden"></div></div></div>`;

    arena = $(".tw-arena-wrap");
    minimap = $(".tw-minimap");
    mmCtx = minimap.getContext("2d");
    dom = {
      flash: $(".tw-damage-flash"), barsLayer: $(".tw-bars-layer"), floatsLayer: $(".tw-floats-layer"),
      selfName: $(".tw-self-name"), selfHpNum: $(".tw-self-hp-num"), selfTrail: $(".tw-self-hp-trail"),
      selfFill: $(".tw-self-hp-fill"), selfBadges: $(".tw-status-badges"), stealthBar: $(".tw-stealth-bar"),
      stealthFill: $(".tw-stealth-bar > div"), shieldBar: $(".tw-shield-bar"), shieldFill: $(".tw-shield-bar > div"),
      aliveBox: $(".tw-alive-box"), miniRoster: $(".tw-mini-roster"),
      camBtn: $(".tw-cam-btn"), bannerStack: $(".tw-banner-stack"), cdCircle: $(".tw-cd-svg circle"),
      btnSkill: $(".tw-btn-skill"), skillIcon: $(".tw-btn-skill .tw-act-icon"),
      skillLabel: $(".tw-btn-skill .tw-act-label"), rotateHint: $(".tw-rotate-hint"), overlay: $(".tw-overlay"),
    };
    dom.selfName.textContent = ctx.myName;
    dom.camBtn.onclick = toggleCamMode;
    updateCamButton();

    dom.rotateHint.onclick = (e) => {
      const btn = e.target.closest("[data-rotate]");
      if (!btn) return;
      if (btn.dataset.rotate === "lock") tryLockLandscape();
      else { rotateDismissed = true; updateRotateHint(); }
    };

    if (isMobileDevice()) {
      tryLockLandscape();
      arena.addEventListener("pointerdown", () => {
        if (!lockedOrientation && window.innerHeight > window.innerWidth && !rotateDismissed) tryLockLandscape();
      }, { once: true });
    }
    updateRotateHint();

    hudSig = ""; lastWait = null; lastW = lastH = 0;

    const host = $(".tw-canvas-host");
    renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio, window.innerWidth < 640 ? 1.5 : 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    host.appendChild(renderer.domElement);

    scene = new T.Scene();
    camera = new T.PerspectiveCamera(camFov, 1, 1, 300);
    camDir = new T.Vector3(0, 0.9982, 0.06).normalize(); // gần thẳng đứng từ trên xuống
    raycaster = new T.Raycaster();
    aimPlane = new T.Plane(new T.Vector3(0, 1, 0), -1.08);
    hitPt = new T.Vector3();
    tmpProj = new T.Vector3();

    shared = buildSharedAssets(state.mapId);
    buildEnvironment(state.mapId);
    OBS[state.mapId].forEach((o, i) => { obsMeshes[i] = buildObstacle(state.mapId, o); });
    (BARRELS[state.mapId] || []).forEach((br, i) => { barrelMeshes[i] = buildBarrel(br); });

    aimLine = new T.Line(
      new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]),
      new T.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.45 })
    );
    aimLine.visible = false;
    scene.add(aimLine);

    reticleMesh = new T.Mesh(shared.geos.ringFlat,
      new T.MeshBasicMaterial({ map: shared.texs.ring, color: 0xfde047, transparent: true, opacity: 0.8, depthWrite: false }));
    reticleMesh.rotation.x = -Math.PI / 2; reticleMesh.position.y = 0.09; reticleMesh.scale.setScalar(1.4);
    reticleMesh.visible = false;
    scene.add(reticleMesh);

    // Tia sáng nhỏ màu đỏ trước nòng giúp người chơi mobile (và phím/joystick) dễ ngắm đường bay của đạn
    const laserGeo = new T.PlaneGeometry(1, 0.13);
    laserBeam = new T.Mesh(laserGeo,
      new T.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.72, depthWrite: false, side: T.DoubleSide }));
    laserBeam.rotation.x = -Math.PI / 2;
    laserBeam.visible = false;
    scene.add(laserBeam);

    laserDot = new T.Mesh(new T.SphereGeometry(0.16, 8, 6),
      new T.MeshBasicMaterial({ color: 0xff4444, transparent: true, opacity: 0.92, depthWrite: false }));
    laserDot.visible = false;
    scene.add(laserDot);

    camCurX = 0; camCurZ = 0;
    camCurDist = computeFullDist(arena.clientWidth || window.innerWidth, arena.clientHeight || window.innerHeight);

    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        if (!arena || !renderer || !camera) return;
        const w = arena.clientWidth, h = arena.clientHeight;
        if (w && h && (w !== lastW || h !== lastH)) {
          lastW = w; lastH = h;
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          const nowLand = w > h;
          if (lastIsLandscape !== null && nowLand !== lastIsLandscape) {
            lastIsLandscape = nowLand;
            if (nowLand) { camMode = "full"; updateCamButton(); }
          }
          updateRotateHint();
        }
      });
      ro.observe(arena);
    }

    // Floating Joystick: chạm bất kỳ đâu trong vùng bên trái dưới để đặt tâm joystick
    const joyZone = $(".tw-joy-zone"), stick = $(".tw-joystick"), knob = $(".tw-joy-knob");
    const moveJoy = (e) => {
      if (joy.pid !== e.pointerId) return;
      const R = joy.r || 48;
      const dx = e.clientX - joy.cx, dy = e.clientY - joy.cy;
      const dist = Math.hypot(dx, dy);
      const scale = dist > R ? R / dist : 1;
      joy.x = (dx * scale) / R;
      joy.y = (dy * scale) / R;
      knob.style.transform = `translate(${dx * scale * 0.6}px, ${dy * scale * 0.6}px)`;
      aimMode = "move";
    };
    const stopJoy = (e) => {
      if (e && joy.pid !== null && e.pointerId !== joy.pid) return;
      joy.pid = null; joy.x = joy.y = 0;
      knob.style.transform = "";
      stick.classList.remove("active");
      stick.style.left = "";
      stick.style.bottom = "";
      stick.style.top = "";
      stick.style.right = "";
    };
    joyZone.onpointerdown = (e) => {
      if (joy.pid !== null) return;
      joy.pid = e.pointerId;
      joyZone.setPointerCapture(e.pointerId);
      const zr = joyZone.getBoundingClientRect();
      const sb = stick.getBoundingClientRect();
      const R = (sb.width || 96) / 2;
      joy.r = R;
      const lx = clamp(e.clientX - zr.left, R, Math.max(R, zr.width - R));
      const ly = clamp(e.clientY - zr.top, R, Math.max(R, zr.height - R));
      joy.cx = zr.left + lx;
      joy.cy = zr.top + ly;
      stick.style.left = `${lx - R}px`;
      stick.style.top = `${ly - R}px`;
      stick.style.bottom = "auto";
      stick.classList.add("active");
      moveJoy(e);
    };
    joyZone.onpointermove = moveJoy;
    joyZone.onpointerup = joyZone.onpointercancel = stopJoy;

    const fireBtn = $(".tw-btn-fire");
    fireBtn.onpointerdown = (e) => { e.preventDefault(); fireHeld = true; fire(); };
    fireBtn.onpointerup = fireBtn.onpointercancel = fireBtn.onpointerleave = () => (fireHeld = false);
    dom.btnSkill.onpointerdown = (e) => { e.preventDefault(); useSkill(); };

    const updateNDC = (e) => {
      if (e.pointerType !== "mouse" || !renderer) return;
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      mouseNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouseNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      hasMouse = true; aimMode = "mouse";
    };
    renderer.domElement.onpointermove = updateNDC;
    renderer.domElement.onpointerdown = (e) => {
      if (e.pointerType === "mouse" && e.button === 0) { updateNDC(e); projectMouseAim(); fireHeld = true; fire(); }
    };
    renderer.domElement.onpointerup = renderer.domElement.onpointercancel = renderer.domElement.onpointerleave = () => (fireHeld = false);
  }

  function teardownArena() {
    ro?.disconnect(); ro = null;
    if (flashTimer) { clearTimeout(flashTimer); flashTimer = 0; }
    if (scene) {
      const geos = new Set(), mats = new Set(), texs = new Set();
      scene.traverse((obj) => {
        if (obj.geometry) geos.add(obj.geometry);
        if (obj.material) {
          const list = Array.isArray(obj.material) ? obj.material : [obj.material];
          list.forEach((m) => { mats.add(m); if (m.map) texs.add(m.map); });
        }
      });
      if (shared) {
        Object.values(shared.geos).forEach((g) => geos.add(g));
        Object.values(shared.texs).forEach((tx) => tx && texs.add(tx));
      }
      geos.forEach((g) => g.dispose?.()); mats.forEach((m) => m.dispose?.()); texs.forEach((tx) => tx.dispose?.());
    }
    renderer?.dispose(); renderer?.forceContextLoss();
    renderer = scene = camera = arena = shared = aimLine = reticleMesh = laserBeam = laserDot = ambientPts = null;
    minimap = mmCtx = dom = raycaster = aimPlane = hitPt = tmpProj = camDir = null;
    Object.keys(meshes).forEach((k) => delete meshes[k]);
    Object.keys(crateMeshes).forEach((k) => delete crateMeshes[k]);
    Object.keys(mineMeshes).forEach((k) => delete mineMeshes[k]);
    Object.keys(remoteVel).forEach((k) => delete remoteVel[k]);
    bullets = []; effects = []; debris = []; scorches = []; lasers = []; treads = [];
    obsMeshes.length = 0; barrelMeshes.length = 0;
    fireHeld = false; hasMouse = false; shake = 0;
  }

  function computeFullDist(w, h) {
    const aspect = w / Math.max(1, h);
    const tanV = Math.tan(camFov * Math.PI / 360);
    const tanH = tanV * aspect;
    const shortLandscape = w > h && h < 500;
    const padX = W + 2.4;
    const padZ = H + (shortLandscape ? 2.2 : w < 640 ? 4.4 : 2.8);
    return clamp(Math.max(padX / tanH, padZ / tanV) * 1.05, 52, 210);
  }

  function updateCamera(dt, w, h) {
    if (!camera || !camDir || !w || !h) return;
    const aspect = w / Math.max(1, h);
    const fullDist = computeFullDist(w, h);
    const useOverview = camMode === "full" || state.phase === "ended" || serverNow() < state.countdownStart || !me || me.hp <= 0;

    let wantDist = fullDist, wantX = 0, wantZ = 0;
    if (!useOverview) {
      wantDist = Math.min(fullDist, w < 640 ? 48 : 56);
      wantX = me.x; wantZ = me.z;
      if (aimMode === "mouse" && hasMouse) {
        wantX += clamp((mouseWorld.x - me.x) * 0.16, -3.5, 3.5);
        wantZ += clamp((mouseWorld.z - me.z) * 0.16, -2.5, 2.5);
      }
      const tanV = Math.tan(camFov * Math.PI / 360);
      const visHH = wantDist * tanV, visHW = visHH * aspect;
      wantX = clamp(wantX, -Math.max(0, W + 2.2 - visHW), Math.max(0, W + 2.2 - visHW));
      wantZ = clamp(wantZ, -Math.max(0, H + 2.4 - visHH), Math.max(0, H + 2.4 - visHH));
    }

    const k = damp(6.5, dt);
    camCurX += (wantX - camCurX) * k;
    camCurZ += (wantZ - camCurZ) * k;
    camCurDist += (wantDist - camCurDist) * damp(5.2, dt);

    let sx = 0, sz = 0;
    if (shake > 0.002) {
      sx = (Math.random() - 0.5) * shake * 0.95;
      sz = (Math.random() - 0.5) * shake * 0.95;
      shake = Math.max(0, shake - dt * 2.2);
    }
    camera.position.set(camCurX + camDir.x * camCurDist + sx, camDir.y * camCurDist, camCurZ + camDir.z * camCurDist + sz);
    camera.lookAt(camCurX + sx * 0.2, 0, camCurZ + sz * 0.2);
    camera.updateMatrixWorld();
  }

  function projectMouseAim() {
    if (!hasMouse || !raycaster || !camera) return;
    raycaster.setFromCamera(mouseNDC, camera);
    if (raycaster.ray.intersectPlane(aimPlane, hitPt)) {
      mouseWorld.x = clamp(hitPt.x, -W, W);
      mouseWorld.z = clamp(hitPt.z, -H, H);
    }
  }

  function addShake(amt) { shake = Math.min(1.2, shake + amt); }

  function puff(x, z, size = 1, color = 0xfb923c, y = 1, dur = 0.36, rise = 1.5) {
    if (!scene || !shared) return;
    if (effects.length >= MAX_EFFECTS) { const old = effects.shift(); scene.remove(old.m); old.m.material.dispose(); }
    const m = new T.Mesh(shared.geos.puff, new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, depthWrite: false }));
    m.position.set(x, y, z); m.scale.setScalar(size * 0.55);
    scene.add(m);
    effects.push({ m, t: 0, dur, size, rise });
  }

  function addTread(x, z, hullA) {
    if (!scene || !shared) return;
    if (treads.length >= MAX_TREADS) { const old = treads.shift(); scene.remove(old.m); old.m.material.dispose(); }
    const col = state.mapId === 2 ? 0x64748b : state.mapId === 1 ? 0x7c5c39 : 0x2a2f36;
    const m = new T.Mesh(shared.geos.treadMark, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, depthWrite: false }));
    m.position.set(x, 0.024, z); m.rotation.order = "YXZ"; m.rotation.y = -hullA; m.rotation.x = -Math.PI / 2;
    scene.add(m);
    treads.push({ m, t: 0, dur: 2.2 });
  }

  function addScorch(x, z, size = 1.5) {
    if (!scene || !shared) return;
    if (scorches.length >= MAX_SCORCHES) { const old = scorches.shift(); scene.remove(old); old.material.dispose(); }
    const m = new T.Mesh(shared.geos.ringFlat, new T.MeshBasicMaterial({ map: shared.texs.scorch, transparent: true, opacity: 0.65, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03 + scorches.length * 0.0002, z); m.scale.setScalar(size);
    scene.add(m);
    scorches.push(m);
  }

  function burstDebris(x, z, color, count = 6, power = 6, y = 0.9) {
    if (!scene || !shared) return;
    for (let i = 0; i < count; i++) {
      if (debris.length >= MAX_DEBRIS) { const old = debris.shift(); scene.remove(old.m); old.m.material.dispose(); }
      const a = Math.random() * Math.PI * 2, sp = power * (0.45 + Math.random() * 0.75);
      const m = new T.Mesh(shared.geos.debrisBox, new T.MeshStandardMaterial({ color, roughness: 0.85, transparent: true, opacity: 1 }));
      m.position.set(x, y + Math.random() * 0.45, z); m.scale.setScalar(0.45 + Math.random() * 0.9);
      scene.add(m);
      debris.push({ m, vx: Math.cos(a) * sp, vy: 4 + Math.random() * 5, vz: Math.sin(a) * sp, rx: (Math.random() - 0.5) * 9, ry: (Math.random() - 0.5) * 9, life: 0.72 + Math.random() * 0.4 });
    }
  }

  function spawnRing(x, z, color, maxScale = 4.5, dur = 0.42, y = 0.14) {
    if (!scene || !shared) return;
    if (effects.length >= MAX_EFFECTS) { const old = effects.shift(); scene.remove(old.m); old.m.material.dispose(); }
    const m = new T.Mesh(shared.geos.ringFlat, new T.MeshBasicMaterial({ map: shared.texs.ring, color, transparent: true, opacity: 0.92, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.scale.setScalar(0.4);
    scene.add(m);
    effects.push({ m, t: 0, dur, size: maxScale, rise: 0, isRing: true });
  }

  function spawnLaser(x1, z1, x2, z2) {
    if (!scene) return;
    const len = Math.hypot(x2 - x1, z2 - z1), a = Math.atan2(z2 - z1, x2 - x1);
    const geo = new T.CylinderGeometry(0.2, 0.2, len, 8); geo.rotateZ(Math.PI / 2);
    const mat = new T.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.98, depthWrite: false });
    const outerGeo = new T.CylinderGeometry(0.56, 0.56, len, 8); outerGeo.rotateZ(Math.PI / 2);
    const outerMat = new T.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.56, depthWrite: false });
    const g = new T.Group();
    g.add(new T.Mesh(geo, mat), new T.Mesh(outerGeo, outerMat));
    g.position.set((x1 + x2) / 2, 1.08, (z1 + z2) / 2); g.rotation.y = -a;
    scene.add(g);
    lasers.push({ g, geos: [geo, outerGeo], mats: [mat, outerMat], t: 0, dur: 0.58 });
  }

  const send = (ev) => push(ref(db, `${path}/events`), { ...ev, s: me_(), ts: serverNow() });

  function pushPose(force = false) {
    if (!me) return;
    const ha = me.ha ?? me.a;
    if (!force && Math.hypot(me.x - lastSentX, me.z - lastSentZ) < 0.025 &&
        Math.abs(shortestAngleDiff(lastSentA, me.a)) < 0.025 &&
        Math.abs(shortestAngleDiff(lastSentHA, ha)) < 0.025) return;
    lastSentX = me.x; lastSentZ = me.z; lastSentA = me.a; lastSentHA = ha;
    lastSend = Date.now();
    update(ref(db, `${path}/tanks/${me_()}`), { x: me.x, z: me.z, a: me.a, ha });
  }

  function triggerBarrelExplosion(idx, attacker = me_()) {
    const key = `b${idx}`;
    if (explodedBarrels.has(key) || state.destroyedBarrels?.[key]) return;
    const br = BARRELS[state.mapId]?.[idx];
    if (!br) return;
    explodedBarrels.add(key);
    set(ref(db, `${path}/destroyedBarrels/${key}`), true);
    send({ kind: "barrel", idx, x: br.x, z: br.z, owner: attacker });
  }

  function fire() {
    if (!alive() || Date.now() - lastShot < FIRE_CD) return;
    lastShot = Date.now(); stats.shots++; pushPose(true);
    send({ kind: "shell", x: me.x, z: me.z, a: me.a });
  }

  function useSkill() {
    if (!alive() || !skill) { if (alive()) tone(130, 0.06, "square", 0.05); return; }
    const k = skill; skill = null;
    if (k === "repair") {
      me.hp = Math.min(100, me.hp + 50); me.hpRev = (me.hpRev || 0) + 1; repairGuardRev = me.hpRev;
      update(ref(db, `${path}/tanks/${me_()}`), { hp: me.hp, hpRev: me.hpRev });
    } else if (k === "stealth") {
      const invUntil = serverNow() + 3000; me.inv = invUntil;
      update(ref(db, `${path}/tanks/${me_()}`), { inv: invUntil });
    } else if (k === "shield") {
      const shieldUntil = serverNow() + SHIELD_MS; me.shield = shieldUntil;
      update(ref(db, `${path}/tanks/${me_()}`), { shield: shieldUntil });
    } else if (k === "mine") {
      // Đặt mìn vĩnh viễn tại vị trí hiện tại; sẽ kích hoạt khi người đặt rời đi
      push(ref(db, `${path}/mines`), {
        x: me.x, z: me.z, owner: me_(), armed: false, triggered: false, placedAt: serverNow(),
      });
    } else pushPose(true);
    send({ kind: k, x: me.x, z: me.z, a: me.a });
  }

  function triggerDeathFX(k, t) {
    if (deadAnnounced.has(k)) return;
    deadAnnounced.add(k);
    puff(t.x, t.z, 3.2, 0xf97316, 1.1, 0.72, 2.2);
    spawnRing(t.x, t.z, 0xef4444, 6.4, 0.56);
    burstDebris(t.x, t.z, slotHex(k), 12, 8.5, 1.0);
    addScorch(t.x, t.z, 3.6); addShake(0.75); SFX.boom();
    const killer = t.lastBy;
    if (killer === me_() && k !== me_()) stats.kills++;
    banner(killer && killer !== k ? `${nameOf(killer)} đã hạ gục ${nameOf(k)}!` : `${nameOf(k)} đã bị tiêu diệt!`, "alert");
  }

  function hurt(dmg, attacker = null, extraPayload = null) {
    if (!me || me.hp <= 0) return false;
    const sNow = serverNow();
    // Lá chắn chặn toàn bộ mọi loại sát thương trong 3 giây
    if (me.shield > sNow) {
      SFX.block();
      spawnRing(me.x, me.z, 0x60a5fa, 3.6, 0.32, 0.2);
      spawnFloat(me.x, me.z, "ĐÃ CHẶN!", "#93c5fd", 2.35);
      return false;
    }
    const before = me.hp;
    me.hp = Math.max(0, me.hp - dmg); me.hpRev = (me.hpRev || 0) + 1;
    const payload = { hp: me.hp, hpRev: me.hpRev, ...(extraPayload || {}) };
    if (attacker) payload.lastBy = attacker;
    if (me.hp <= 0) me.lastBy = attacker || me.lastBy;
    update(ref(db, `${path}/tanks/${me_()}`), payload);
    if (meshes[me_()]) meshes[me_()].flashT = 0.16;
    spawnFloat(me.x, me.z, `-${dmg}`, dmg >= 60 ? "#fb7185" : "#fca5a5");
    addShake(dmg >= 60 ? 0.52 : 0.24);
    if (dom?.flash) {
      dom.flash.classList.add("active");
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => dom?.flash?.classList.remove("active"), 180);
    }
    if (me.hp <= 0) triggerDeathFX(me_(), me);
    else if (before >= 40 && me.hp < 40) { tone(980, 0.22, "sawtooth", 0.09, 520); banner("Cảnh báo! Máu thấp (-10% tốc độ)", "danger"); }
    return true;
  }

  function makeBulletMesh(kind, isMissile) {
    if (isMissile) {
      const m = new T.Group();
      mkMesh(new T.CylinderGeometry(0.2, 0.25, 1.25, 8), 0xf8fafc, 0, 0, 0, m, false).rotation.z = Math.PI / 2;
      mkMesh(new T.ConeGeometry(0.25, 0.52, 8), 0xff2244, 0.78, 0, 0, m, false).rotation.z = -Math.PI / 2;
      mkMesh(new T.BoxGeometry(0.36, 0.62, 0.1), 0x991b1b, -0.45, 0, 0, m, false);
      const flame = mkMesh(new T.ConeGeometry(0.26, 1.25, 8), 0xfb7185, -1.18, 0, 0, m, false);
      flame.rotation.z = Math.PI / 2;

      const warnBulb = new T.Mesh(new T.SphereGeometry(0.38, 10, 8), new T.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0, depthWrite: false }));
      warnBulb.position.set(0.05, 0.32, 0);
      const warnHalo = new T.Mesh(new T.SphereGeometry(0.85, 10, 8), new T.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0, depthWrite: false }));
      warnHalo.position.set(0.05, 0.18, 0);
      const warnLight = new T.PointLight(0xfacc15, 0, 14);
      warnLight.position.set(0, 0.7, 0);

      m.add(warnBulb, warnHalo, warnLight);
      m.userData = { warnBulb, warnHalo, warnLight, flame };
      return m;
    }
    const g = new T.Group();
    const isBounce = kind === "bounce";
    const coreCol = kind === "ap" ? 0xffedd5 : kind === "smg" ? 0xfef08a : isBounce ? 0xf5d0fe : 0xffffff;
    const haloCol = kind === "ap" ? 0xf97316 : kind === "smg" ? 0xeab308 : isBounce ? 0xc084fc : 0x38bdf8;
    const sc = kind === "ap" ? 1.65 : kind === "smg" ? 1.05 : isBounce ? 1.38 : 1.28;
    const halo = new T.Mesh(shared.geos.sphSm, new T.MeshBasicMaterial({ color: haloCol, transparent: true, opacity: 0.9, depthWrite: false }));
    halo.scale.set(sc * 2.5, sc * 1.45, sc * 1.45);
    const core = new T.Mesh(shared.geos.sphSm, new T.MeshBasicMaterial({ color: coreCol, depthWrite: false }));
    core.scale.set(sc * 1.85, sc * 1.0, sc * 1.0);
    const tailGeo = new T.CylinderGeometry(0.08 * sc, 0.24 * sc, 1.8 * sc, 6);
    tailGeo.rotateZ(Math.PI / 2);
    const tail = new T.Mesh(tailGeo, new T.MeshBasicMaterial({ color: haloCol, transparent: true, opacity: 0.65, depthWrite: false }));
    tail.position.set(-1.05 * sc, 0, 0);
    g.add(halo, core, tail);
    g.userData = { tailGeo };
    return g;
  }

  function addBullet(owner, spec, kind, x, z, a, target = null, delay = 0) {
    const mx = x + Math.cos(a) * 1.6, mz = z + Math.sin(a) * 1.6;
    const m = makeBulletMesh(kind, !!target);
    m.position.set(mx, target ? 1.4 : 1.08, mz);
    m.rotation.y = -a;
    m.visible = delay <= 0;
    scene.add(m);
    bullets.push({
      owner, kind, target, wasMissile: !!target, lostLock: false, falling: false, m, a, delay,
      life: target ? MISSILE_MAX_LIFE : (spec.life || 2.5), trailT: 0, sx: x, sz: z, started: delay <= 0, ...spec,
    });
  }

  function handleEvent(e) {
    const { s, kind, x, z, a } = e;
    const sNow = serverNow();
    if (kind !== "smg" && kind !== "barrel" && kind !== "mineBoom") SFX[kind]?.();
    const sv = meshes[s];
    if (sv && kind !== "smg" && kind !== "barrel" && kind !== "mineBoom" && kind !== "mine" && kind !== "shield") {
      sv.recoil = kind === "ap" || kind === "rail" ? 0.5 : 0.34;
    }
    if (kind !== "shell" && kind !== "repair" && kind !== "barrel" && kind !== "mineBoom" && SKILLS[kind]) {
      banner(`${nameOf(s)} kích hoạt ${SKILLS[kind].name}!`, "alert");
    }

    if (kind === "barrel") {
      const owner = e.owner || s;
      explodedBarrels.add(`b${e.idx}`);
      SFX.boom();
      addShake(0.65);
      puff(x, z, 3.0, 0xf97316, 1.05, 0.65, 2.2);
      puff(x, z, 2.2, 0xfde047, 1.35, 0.48, 2.8);
      spawnRing(x, z, 0xef4444, BARREL_BLAST_R * 2.0, 0.52);
      burstDebris(x, z, 0xdc2626, 12, 8.2, 0.9);
      addScorch(x, z, 4.2);
      Object.entries(tanks).forEach(([k, t]) => {
        if (t.hp <= 0) return;
        if (Math.hypot(t.x - x, t.z - z) <= BARREL_BLAST_R) {
          if (k === me_() && me) {
            hurt(BARREL_DMG, owner);
          } else if (!(t.shield > sNow)) {
            if (meshes[k]) meshes[k].flashT = 0.16;
            spawnFloat(t.x, t.z, `-${BARREL_DMG} 💥`, "#fb923c");
            if (owner === me_()) { stats.hits++; stats.dmg += BARREL_DMG; }
          } else {
            spawnFloat(t.x, t.z, "ĐÃ CHẶN!", "#93c5fd");
          }
        }
      });
      // Nổ dây chuyền các thùng nhiên liệu cạnh nhau (chỉ máy kích nổ gửi)
      if (owner === me_()) {
        (BARRELS[state.mapId] || []).forEach((br, j) => {
          if (j !== e.idx && !explodedBarrels.has(`b${j}`) && !state.destroyedBarrels?.[`b${j}`] &&
              Math.hypot(br.x - x, br.z - z) <= BARREL_BLAST_R) {
            setTimeout(() => triggerBarrelExplosion(j, owner), 110);
          }
        });
      }
      return;
    }

    if (kind === "mineBoom") {
      const owner = e.owner || s;
      SFX.boom();
      addShake(0.55);
      puff(x, z, 2.5, 0xef4444, 0.9, 0.58, 2.0);
      spawnRing(x, z, 0xef4444, 5.2, 0.48);
      burstDebris(x, z, 0x334155, 9, 7.0, 0.5);
      addScorch(x, z, 3.0);
      banner(`${nameOf(e.victim || s)} dẫm phải mìn chống tăng!`, "danger");
      if (e.victim === me_() && me && me.hp > 0) {
        const rootUntil = sNow + MINE_ROOT_MS;
        me.rootUntil = rootUntil;
        update(ref(db, `${path}/tanks/${me_()}`), { rootUntil });
        hurt(MINE_DMG, owner);
        spawnFloat(me.x, me.z, "KHÓA CHÂN 10s!", "#fca5a5", 2.55);
      } else if (e.victim && tanks[e.victim] && tanks[e.victim].hp > 0) {
        const vt = tanks[e.victim];
        if (!(vt.shield > sNow)) {
          if (meshes[e.victim]) meshes[e.victim].flashT = 0.16;
          spawnFloat(vt.x, vt.z, `-${MINE_DMG} ⛓`, "#f87171");
          if (owner === me_() && e.victim !== me_()) { stats.hits++; stats.dmg += MINE_DMG; }
        }
      }
      return;
    }

    if (kind === "mine") {
      spawnRing(x, z, 0xf59e0b, 2.8, 0.42, 0.1);
      if (s === me_()) spawnFloat(x, z, "ĐÃ ĐẶT MÌN!", "#fde047", 2.35);
      return;
    }

    if (kind === "shield") {
      spawnRing(x, z, 0x60a5fa, 4.2, 0.5, 0.14);
      if (s === me_()) spawnFloat(x, z, "LÁ CHẮN 3s", "#93c5fd", 2.35);
      return;
    }

    if (kind === "shell" || kind === "ap" || kind === "bounce") {
      const mx = x + Math.cos(a) * 1.9, mz = z + Math.sin(a) * 1.9;
      puff(mx, mz, kind === "ap" ? 1.65 : 1.05, kind === "ap" ? 0xf97316 : kind === "bounce" ? 0xc084fc : 0xfef08a, 1.08, 0.2, 0.4);
      if (s === me_()) addShake(kind === "ap" ? 0.28 : 0.07);
    }

    if (kind === "repair") {
      spawnRing(x, z, 0x4ade80, 4.4, 0.55, 0.12);
      puff(x, z, 1.15, 0x86efac, 1.2, 0.5, 2.6);
      spawnFloat(x, z, "+50 HP", "#4ade80");
    } else if (kind === "stealth") {
      spawnRing(x, z, 0x22d3ee, 4.2, 0.5, 0.12);
      if (s === me_()) spawnFloat(x, z, "TÀNG HÌNH 3s", "#67e8f9");
    } else if (kind === "smg") {
      [0, 0.1, 0.2].forEach((d, idx) => addBullet(s, SKILLS.smg, kind, x, z, a + (idx - 1) * 0.025, null, d));
    } else if (kind === "missile") {
      const slots = ctx.getSlots();
      let firedAny = false;
      Object.entries(tanks).forEach(([k, t]) => {
        const activeSlot = slots[k.slice(1)]?.pid === state?.participants?.[k]?.pid;
        if (k !== s && activeSlot && t.hp > 0 && !(t.inv > e.ts)) { firedAny = true; addBullet(s, SKILLS.missile, kind, x, z, a, k); }
      });
      if (!firedAny && s === me_()) banner("Không có mục tiêu hợp lệ!", "alert");
    } else if (kind === "rail") {
      const mx = x + Math.cos(a) * 1.45, mz = z + Math.sin(a) * 1.45;
      const edge = rayToArenaEdge(mx, mz, a);
      spawnLaser(mx, mz, edge.x, edge.z);
      for (let d = 2; d < edge.len; d += 4.8) puff(mx + Math.cos(a) * d, mz + Math.sin(a) * d, 0.9, 0x67e8f9, 1.08, 0.26, 0.5);
      addShake(0.46);
      // Tia điện từ cũng kích nổ thùng nhiên liệu trên đường đi
      if (s === me_()) {
        (BARRELS[state.mapId] || []).forEach((br, idx) => {
          if (!state.destroyedBarrels?.[`b${idx}`] && pointToSegDist(br.x, br.z, mx, mz, edge.x, edge.z) < br.r + 0.45) {
            triggerBarrelExplosion(idx, s);
          }
        });
      }
      Object.entries(tanks).forEach(([k, t]) => {
        if (k === s || t.hp <= 0) return;
        const dx = t.x - mx, dz = t.z - mz;
        if (dx * Math.cos(a) + dz * Math.sin(a) > -0.2 && pointToSegDist(t.x, t.z, mx, mz, edge.x, edge.z) < 1.38) {
          puff(t.x, t.z, 1.55, 0x22d3ee, 1.1, 0.35, 1.4); SFX.hit();
          if (k === me_() && me) {
            hurt(SKILLS.rail.dmg, s);
          } else if (!(t.shield > sNow)) {
            if (meshes[k]) meshes[k].flashT = 0.2;
            if (s === me_()) { stats.hits++; stats.dmg += SKILLS.rail.dmg; }
            spawnFloat(t.x, t.z, `-${SKILLS.rail.dmg} ⚡`, "#67e8f9");
          } else {
            spawnFloat(t.x, t.z, "ĐÃ CHẶN!", "#93c5fd");
          }
        }
      });
    } else {
      addBullet(s, SKILLS[kind] || SHELL, kind, x, z, a);
    }
  }

  function disposeBulletMesh(b) {
    scene.remove(b.m);
    if (b.m.userData?.tailGeo) b.m.userData.tailGeo.dispose();
    b.m.traverse((o) => {
      if (o.material) o.material.dispose();
      if (b.wasMissile && o.geometry) o.geometry.dispose();
    });
  }

  function stepBullets(dt) {
    const sNow = serverNow();
    const lockedTargets = new Set();
    const brList = BARRELS[state.mapId] || [];

    bullets = bullets.filter((b) => {
      if (b.delay > 0) { b.delay -= dt; if (b.delay > 0) return true; }
      const p = b.m.position;

      if (!b.started || !b.m.visible) {
        b.started = true; b.m.visible = true;
        const st = tanks[b.owner];
        if (st && st.hp > 0 && b.kind === "smg") {
          const sx = st.x, sz = st.z, sa = st.a;
          b.sx = sx; b.sz = sz;
          p.set(sx + Math.cos(sa) * 1.6, 1.08, sz + Math.sin(sa) * 1.6);
          b.a = sa + (Math.random() - 0.5) * 0.04; b.m.rotation.y = -b.a;
          SFX.smg();
          if (meshes[b.owner]) meshes[b.owner].recoil = 0.28;
          puff(p.x, p.z, 0.78, 0xfef08a, 1.08, 0.14, 0.3);
        }
        if (!b.wasMissile) {
          const hitObs = OBS[state.mapId].findIndex((o, j) => !state.destroyedObs?.[`o${j}`] && segHitsObs(b.sx, b.sz, p.x, p.z, o, 0.1));
          if (hitObs >= 0) {
            const o = OBS[state.mapId][hitObs];
            if (b.kind === "bounce") {
              const ref = reflectOnObs(p.x, p.z, Math.cos(b.a), Math.sin(b.a), o, 0.12);
              p.x = ref.x; p.z = ref.z; b.a = Math.atan2(ref.dz, ref.dx); b.m.rotation.y = -b.a;
              SFX.ricochet();
            } else {
              if (b.kind === "ap") {
                SFX.shatter(); addShake(0.3); burstDebris(o.x, o.z, MAPS[state.mapId].obs, 10, 7.2, 1.0);
                addScorch(o.x, o.z, o.shape === "box" ? Math.max(o.hw, o.hh) * 1.4 : o.r * 1.45);
                if (b.owner === me_()) set(ref(db, `${path}/destroyedObs/o${hitObs}`), true);
              } else { SFX.ricochet(); burstDebris(p.x, p.z, MAPS[state.mapId].obs, 3, 3.6, 0.9); }
              puff(p.x, p.z, 1.05, 0xfb923c, 1.05, 0.3, 1.2);
              disposeBulletMesh(b); return false;
            }
          }
          const pbBr = brList.findIndex((br, j) => !state.destroyedBarrels?.[`b${j}`] && pointToSegDist(br.x, br.z, b.sx, b.sz, p.x, p.z) <= br.r + 0.15);
          if (pbBr >= 0) {
            if (b.owner === me_()) triggerBarrelExplosion(pbBr, b.owner);
            disposeBulletMesh(b); return false;
          }
          const pbHit = Object.entries(tanks).find(([k, t]) => k !== b.owner && t.hp > 0 && pointToSegDist(t.x, t.z, b.sx, b.sz, p.x, p.z) < 1.24);
          if (pbHit) {
            const [hk, ht] = pbHit; SFX.hit();
            if (hk === me_() && me) {
              hurt(b.dmg, b.owner);
            } else if (!(ht.shield > sNow)) {
              if (meshes[hk]) meshes[hk].flashT = 0.14;
              if (b.owner === me_()) { stats.hits++; stats.dmg += b.dmg; }
              spawnFloat(ht.x, ht.z, `-${b.dmg}`, b.kind === "ap" ? "#fb923c" : b.kind === "bounce" ? "#d8b4fe" : "#fde047");
            } else {
              spawnFloat(ht.x, ht.z, "ĐÃ CHẶN!", "#93c5fd");
            }
            burstDebris(p.x, p.z, b.kind === "ap" ? 0xf97316 : b.kind === "bounce" ? 0xc084fc : 0xfde047, 5, 5, 1.05);
            puff(p.x, p.z, 1.15, 0xfb923c, 1.08, 0.3, 1.2);
            disposeBulletMesh(b); return false;
          }
        }
      }

      if (b.wasMissile) {
        if (!b.falling && b.life <= MISSILE_FALL_WARN) { b.falling = true; b.lostLock = true; b.target = null; }
        if (!b.falling && !b.lostLock) {
          const goal = tanks[b.target];
          if (goal && goal.hp > 0 && !(goal.inv > sNow)) {
            lockedTargets.add(b.target);
            b.a = angleLerp(b.a, Math.atan2(goal.z - p.z, goal.x - p.x), damp(8.2, dt));
            b.m.rotation.y = -b.a;
          } else { b.lostLock = true; b.target = null; }
        }
        if (b.falling) {
          const fallProg = clamp(1 - b.life / MISSILE_FALL_WARN, 0, 1);
          p.y = Math.max(0.18, 1.4 * (1 - fallProg * 0.88));
          b.m.rotation.z = -fallProg * 0.72;
          const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.032);
          const { warnBulb, warnHalo, warnLight } = b.m.userData;
          if (warnBulb) warnBulb.material.opacity = 0.55 + pulse * 0.45;
          if (warnHalo) { warnHalo.material.opacity = 0.24 + pulse * 0.38; warnHalo.scale.setScalar(0.9 + pulse * 0.55); }
          if (warnLight) warnLight.intensity = 2.0 + pulse * 3.8;
        }
      }

      b.trailT -= dt;
      if (b.trailT <= 0) {
        if (b.wasMissile && b.falling) {
          b.trailT = 0.05;
          puff(p.x, p.z, 0.85, Math.random() < 0.48 ? 0xfacc15 : 0x334155, p.y, 0.48, 1.15);
        } else {
          b.trailT = b.wasMissile ? 0.045 : b.kind === "ap" ? 0.035 : b.kind === "bounce" ? 0.05 : 0.055;
          puff(p.x, p.z, b.wasMissile ? 0.62 : b.kind === "ap" ? 0.58 : 0.34,
            b.wasMissile ? 0xfb7185 : b.kind === "ap" ? 0xfb923c : b.kind === "bounce" ? 0xc084fc : 0x7dd3fc, p.y, 0.28, 0.45);
        }
      }

      let gone = false;
      const steps = 4;
      for (let i = 0; i < steps && !gone; i++) {
        p.x += Math.cos(b.a) * b.speed * dt / steps;
        p.z += Math.sin(b.a) * b.speed * dt / steps;

        // Xử lý va chạm biên sân cho đạn nảy vs đạn thường
        if (b.kind === "bounce") {
          let bounced = false;
          let dx = Math.cos(b.a), dz = Math.sin(b.a);
          if (p.x <= -W + 0.22) { p.x = -W + 0.24; dx = Math.abs(dx); bounced = true; }
          else if (p.x >= W - 0.22) { p.x = W - 0.24; dx = -Math.abs(dx); bounced = true; }
          if (p.z <= -H + 0.22) { p.z = -H + 0.24; dz = Math.abs(dz); bounced = true; }
          else if (p.z >= H - 0.22) { p.z = H - 0.24; dz = -Math.abs(dz); bounced = true; }
          if (bounced) {
            b.a = Math.atan2(dz, dx); b.m.rotation.y = -b.a;
            SFX.ricochet(); puff(p.x, p.z, 0.55, 0xd8b4fe, p.y, 0.2, 0.4);
          }
        }

        // Va chạm thùng nhiên liệu nổ
        const brIdx = brList.findIndex((br, j) => !state.destroyedBarrels?.[`b${j}`] && Math.hypot(p.x - br.x, p.z - br.z) <= br.r + 0.14);
        if (brIdx >= 0) {
          gone = true;
          if (b.owner === me_() || (b.wasMissile && b.falling)) triggerBarrelExplosion(brIdx, b.owner);
          break;
        }

        if (!b.wasMissile) {
          const n = OBS[state.mapId].findIndex((o, j) => !state.destroyedObs?.[`o${j}`] && pointInObs(p.x, p.z, o, 0.12));
          if (n >= 0) {
            const o = OBS[state.mapId][n];
            if (b.kind === "bounce") {
              const ref = reflectOnObs(p.x, p.z, Math.cos(b.a), Math.sin(b.a), o, 0.14);
              p.x = ref.x; p.z = ref.z; b.a = Math.atan2(ref.dz, ref.dx); b.m.rotation.y = -b.a;
              SFX.ricochet(); puff(p.x, p.z, 0.55, 0xd8b4fe, p.y, 0.2, 0.4);
            } else {
              gone = true;
              if (b.kind === "ap") {
                SFX.shatter(); addShake(0.32); burstDebris(o.x, o.z, MAPS[state.mapId].obs, 12, 7.6, 1.0);
                addScorch(o.x, o.z, o.shape === "box" ? Math.max(o.hw, o.hh) * 1.4 : o.r * 1.45);
                if (b.owner === me_()) set(ref(db, `${path}/destroyedObs/o${n}`), true);
              } else { SFX.ricochet(); burstDebris(p.x, p.z, MAPS[state.mapId].obs, 3, 3.8, 0.85); }
            }
          }
        }
        const hit = Object.entries(tanks).find(([k, t]) => {
          if (k === b.owner || t.hp <= 0) return false;
          if (b.wasMissile && (b.lostLock || b.falling || k !== b.target || t.inv > sNow)) return false;
          return Math.hypot(p.x - t.x, p.z - t.z) < 1.26;
        });
        if (hit) {
          gone = true; SFX.hit(); const [hk, ht] = hit;
          if (hk === me_() && me) {
            hurt(b.dmg, b.owner);
          } else if (!(ht.shield > sNow)) {
            if (meshes[hk]) meshes[hk].flashT = 0.14;
            if (b.owner === me_()) { stats.hits++; stats.dmg += b.dmg; }
            spawnFloat(ht.x, ht.z, `-${b.dmg}`, b.kind === "ap" || b.wasMissile ? "#fb923c" : b.kind === "bounce" ? "#d8b4fe" : "#fde047");
          } else {
            spawnFloat(ht.x, ht.z, "ĐÃ CHẶN!", "#93c5fd");
          }
          burstDebris(p.x, p.z, b.kind === "ap" ? 0xf97316 : b.kind === "bounce" ? 0xc084fc : 0xfde047, 5, 5, 1.05);
        }
      }
      b.life -= dt;
      if (b.life <= 0 || (b.kind !== "bounce" && (Math.abs(p.x) > W + 0.5 || Math.abs(p.z) > H + 0.5))) gone = true;
      if (gone) {
        const autoDrop = b.wasMissile && b.falling && b.life <= 0;
        puff(p.x, p.z, autoDrop ? 2.2 : b.kind === "ap" || b.wasMissile ? 1.85 : 0.95,
          autoDrop ? 0xfacc15 : b.wasMissile ? 0xf43f5e : b.kind === "bounce" ? 0xc084fc : 0xfb923c, p.y, autoDrop ? 0.48 : 0.36, 1.6);
        if (b.kind === "ap" || b.wasMissile) {
          spawnRing(p.x, p.z, autoDrop ? 0xfacc15 : b.wasMissile ? 0xfb7185 : 0xfb923c, autoDrop ? 4.4 : 3.8, 0.38);
          addScorch(p.x, p.z, autoDrop ? 2.4 : 2.0);
          if (autoDrop) { SFX.boom(); addShake(0.28); }
        }
        disposeBulletMesh(b);
      }
      return !gone;
    });

    const lockedOnMe = lockedTargets.has(me_());
    if (lockedOnMe && Date.now() - lockAlertAt > 1400) { lockAlertAt = Date.now(); SFX.lock(); }
    return { lockedOnMe, lockedTargets };
  }

  function moveSelf(dt) {
    if (!alive()) return;
    const sNow = serverNow();
    const rooted = me.rootUntil > sNow;
    const x = joy.x + (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const z = joy.y + (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    const len = Math.hypot(x, z);
    if (len > 0.14) {
      const moveA = Math.atan2(z, x);
      if (aimMode === "move") me.a = moveA;
      if (!rooted) {
        me.ha = moveA;
        const sp = (me.hp < 40 ? SPEED_LOW : SPEED_BASE) * dt / Math.max(1, len);
        me.x = clamp(me.x + x * sp, -W + TANK_R + 0.08, W - TANK_R - 0.08);
        me.z = clamp(me.z + z * sp, -H + TANK_R + 0.08, H - TANK_R - 0.08);

        OBS[state.mapId].forEach((o, i) => {
          if (state.destroyedObs?.[`o${i}`]) return;
          const pushed = pushOutOfObs(me.x, me.z, TANK_R, o);
          if (pushed) { me.x = pushed.x; me.z = pushed.z; }
        });

        // Chặn xe đi xuyên qua thùng nhiên liệu chưa nổ
        (BARRELS[state.mapId] || []).forEach((br, i) => {
          if (state.destroyedBarrels?.[`b${i}`]) return;
          const pushed = pushOutOfObs(me.x, me.z, TANK_R, br);
          if (pushed) { me.x = pushed.x; me.z = pushed.z; }
        });

        Object.entries(tanks).forEach(([k, t]) => {
          if (k === me_() || t.hp <= 0 || t.inv > sNow) return;
          const dx = me.x - t.x, dz = me.z - t.z, d = Math.hypot(dx, dz), min = TANK_R * 1.9;
          if (d < min && d > 0.001) {
            const push = (min - d) * 0.55;
            me.x = clamp(me.x + (dx / d) * push, -W + TANK_R + 0.08, W - TANK_R - 0.08);
            me.z = clamp(me.z + (dz / d) * push, -H + TANK_R + 0.08, H - TANK_R - 0.08);
          }
        });
      }
    }

    if (aimMode === "mouse" && hasMouse) { projectMouseAim(); me.a = Math.atan2(mouseWorld.z - me.z, mouseWorld.x - me.x); }
    if (Date.now() - lastSend > 65) pushPose(false);

    // Kiểm tra kích hoạt / dẫm mìn chống tăng
    Object.entries(state.mines || {}).forEach(([mk, mn]) => {
      if (!mn || mn.triggered || triggeredMines.has(mk)) return;
      const dist = Math.hypot(me.x - mn.x, me.z - mn.z);
      if (!mn.armed && mn.owner === me_() && dist > MINE_ARM_DIST) {
        update(ref(db, `${path}/mines/${mk}`), { armed: true });
        return;
      }
      if (mn.armed && dist <= MINE_TRIGGER_R) {
        triggeredMines.add(mk);
        const mr = ref(db, `${path}/mines/${mk}`);
        runTransaction(mr, (cur) => (cur && !cur.triggered ? { ...cur, triggered: true } : undefined)).then((res) => {
          if (!res.committed) return;
          send({ kind: "mineBoom", x: mn.x, z: mn.z, owner: mn.owner, victim: me_() });
          remove(mr);
        });
      }
    });

    const found = Object.entries(state.crates || {}).find(([, c]) => !c.by && Math.hypot(me.x - c.x, me.z - c.z) < 1.65);
    if (!found) return;
    if (skill) {
      if (Date.now() - fullSkillTipAt > 2000) { fullSkillTipAt = Date.now(); spawnFloat(me.x, me.z, "ĐÃ CÓ KỸ NĂNG!", "#fde047", 2.3); }
      return;
    }
    const r = ref(db, `${path}/crates/${found[0]}`), who = me_();
    runTransaction(r, (c) => (c === null ? null : c.by ? undefined : { ...c, by: who, byAt: serverNow() })).then((res) => {
      if (!res.committed || res.snapshot.val()?.by !== who) return;
      let roll = Math.random() * 100;
      skill = Object.keys(SKILLS).find((k) => (roll -= SKILLS[k].rate) < 0) || "mine";
      stats.crates++;
      banner(`Đã nhận: ${SKILLS[skill].icon} ${SKILLS[skill].name}!`, "personal");
      spawnFloat(me.x, me.z, `${SKILLS[skill].icon} ${SKILLS[skill].name}`, SKILLS[skill].color, 2.4);
      SFX.pickup();
      return remove(r);
    });
  }

  function drawMinimap(sNow) {
    if (!mmCtx || !minimap || !state) return;
    const mw = minimap.width, mh = minimap.height, map = MAPS[state.mapId];
    const toX = (x) => ((x + W) / (W * 2)) * mw, toY = (z) => ((z + H) / (H * 2)) * mh;
    const sx = mw / (W * 2), sy = mh / (H * 2);
    mmCtx.fillStyle = map.mmGround; mmCtx.fillRect(0, 0, mw, mh);
    mmCtx.strokeStyle = map.mmWall; mmCtx.lineWidth = 3; mmCtx.strokeRect(1.5, 1.5, mw - 3, mh - 3);
    OBS[state.mapId].forEach((o, i) => {
      if (state.destroyedObs?.[`o${i}`]) return;
      mmCtx.fillStyle = o.type === 1 ? map.mmTree : map.mmObs;
      if (o.shape === "box") mmCtx.fillRect(toX(o.x - o.hw), toY(o.z - o.hh), o.hw * 2 * sx, o.hh * 2 * sy);
      else { mmCtx.beginPath(); mmCtx.arc(toX(o.x), toY(o.z), Math.max(2, o.r * sx), 0, Math.PI * 2); mmCtx.fill(); }
    });
    // Thùng nhiên liệu nổ trên minimap
    (BARRELS[state.mapId] || []).forEach((br, i) => {
      if (state.destroyedBarrels?.[`b${i}`]) return;
      mmCtx.fillStyle = "#ef4444";
      mmCtx.beginPath(); mmCtx.arc(toX(br.x), toY(br.z), 2.3, 0, Math.PI * 2); mmCtx.fill();
    });
    // Mìn chống tăng trên minimap
    Object.values(state.mines || {}).forEach((mn) => {
      if (!mn || mn.triggered) return;
      mmCtx.fillStyle = mn.armed ? "#dc2626" : "#f59e0b";
      mmCtx.fillRect(toX(mn.x) - 1.7, toY(mn.z) - 1.7, 3.4, 3.4);
    });
    const pulse = 0.75 + Math.sin(performance.now() * 0.01) * 0.25;
    Object.values(state.crates || {}).forEach((c) => {
      if (c.by) return;
      mmCtx.fillStyle = `rgba(253,224,71,${pulse})`; mmCtx.fillRect(toX(c.x) - 2.6, toY(c.z) - 2.6, 5.2, 5.2);
    });
    Object.entries(tanks).forEach(([k, t]) => {
      if (t.hp <= 0 || (k !== me_() && t.inv > sNow)) return;
      mmCtx.fillStyle = slotHex(k); mmCtx.beginPath(); mmCtx.arc(toX(t.x), toY(t.z), k === me_() ? 3.8 : 3.1, 0, Math.PI * 2); mmCtx.fill();
    });
    if (camMode === "follow" && camera && lastW && lastH && state.phase === "playing" && sNow >= state.countdownStart) {
      const visHH = camCurDist * Math.tan(camFov * Math.PI / 360), visHW = visHH * (lastW / lastH);
      mmCtx.strokeStyle = "rgba(255,255,255,.6)"; mmCtx.lineWidth = 1;
      mmCtx.strokeRect(toX(camCurX - visHW), toY(camCurZ - visHH), visHW * 2 * sx, visHH * 2 * sy);
    }
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    if (!renderer || !scene || !camera || !arena) return;

    const w = arena.clientWidth, h = arena.clientHeight;
    if (w && h && (w !== lastW || h !== lastH)) {
      lastW = w; lastH = h; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }

    moveSelf(dt);
    if (fireHeld && alive() && Date.now() - lastShot >= FIRE_CD) fire();
    const { lockedOnMe, lockedTargets } = stepBullets(dt);
    updateCamera(dt, lastW, lastH);
    obsMeshes.forEach((m, i) => (m.visible = !state.destroyedObs?.[`o${i}`]));
    barrelMeshes.forEach((m, i) => {
      const intact = !state.destroyedBarrels?.[`b${i}`];
      m.visible = intact;
      if (intact && m.userData?.warnRing) {
        m.userData.warnRing.material.opacity = 0.25 + 0.22 * Math.sin(now * 0.006 + i);
      }
    });

    Object.entries(mineMeshes).forEach(([mk, mg]) => {
      const mn = state.mines?.[mk];
      if (!mn || mn.triggered) { mg.visible = false; return; }
      mg.visible = true;
      const ud = mg.userData;
      const isArmed = !!mn.armed;
      const pulse = 0.5 + 0.5 * Math.sin(now * (isArmed ? 0.016 : 0.006) + ud.phase);
      ud.ledMat.color.setHex(isArmed ? 0xef4444 : 0xf59e0b);
      ud.ringMat.color.setHex(isArmed ? 0xef4444 : 0xf59e0b);
      ud.ringMat.opacity = isArmed ? 0.28 + pulse * 0.45 : 0.14 + pulse * 0.12;
      ud.led.scale.setScalar(isArmed ? 0.9 + pulse * 0.45 : 0.85);
    });

    if (ambientPts) {
      const pos = ambientPts.geometry.attributes.position.array, vel = ambientPts.userData.vel;
      for (let i = 0; i < vel.length; i += 3) {
        pos[i] += vel[i] * dt; pos[i + 1] += vel[i + 1] * dt; pos[i + 2] += vel[i + 2] * dt;
        if (pos[i] > W + 4) pos[i] = -W - 4; if (pos[i] < -W - 4) pos[i] = W + 4;
        if (pos[i + 1] < 0) pos[i + 1] = 12; if (pos[i + 1] > 12) pos[i + 1] = 0.2;
        if (pos[i + 2] > H + 4) pos[i + 2] = -H - 4; if (pos[i + 2] < -H - 4) pos[i + 2] = H + 4;
      }
      ambientPts.geometry.attributes.position.needsUpdate = true;
    }

    const sNow = serverNow();
    Object.values(crateMeshes).forEach((g) => {
      const ud = g.userData, age = (sNow - ud.spawnedAt) / 1000;
      const dropY = age < 0.72 ? Math.max(0.88, 9.5 * Math.pow(1 - age / 0.72, 2) + 0.88) : 0.88 + Math.sin(now * 0.004 + ud.basePhase) * 0.14;
      g.position.y = dropY; ud.box.rotation.y += dt * 1.5;
      ud.ring.position.y = 0.06 - dropY; ud.dropShadow.position.y = 0.035 - dropY;
      ud.ring.scale.setScalar(age < 0.72 ? 1.4 + (1 - age / 0.72) * 1.9 : 2.1 + Math.sin(now * 0.006 + ud.basePhase) * 0.3);
      ud.dropShadow.scale.setScalar(clamp(2.4 - (dropY - 0.88) * 0.1, 1.0, 2.3));
    });

    Object.keys(meshes).forEach((k) => { if (!tanks[k]) { scene.remove(meshes[k].g); meshes[k].bar.remove(); delete meshes[k]; } });

    const dusty = MAPS[state.mapId].dustCol;
    Object.entries(tanks).forEach(([k, t]) => {
      const v = meshes[k] || buildTank(k), mine = k === me_();
      const rv = remoteVel[k];
      let tx = t.x, tz = t.z;
      if (!mine && rv) {
        tx = clamp(t.x + rv.vx * Math.min(0.08, (now - rv.at) / 1000), -W + TANK_R, W - TANK_R);
        tz = clamp(t.z + rv.vz * Math.min(0.08, (now - rv.at) / 1000), -H + TANK_R, H - TANK_R);
      }
      const kPos = mine ? 1 : damp(15, dt);
      v.g.position.x += (tx - v.g.position.x) * kPos; v.g.position.z += (tz - v.g.position.z) * kPos;

      const movedDist = v.lastX !== null ? Math.hypot(v.g.position.x - v.lastX, v.g.position.z - v.lastZ) : 0;
      if (movedDist > 0.002) {
        v.treadTex.offset.x -= movedDist * 0.55; v.treadAcc += movedDist;
        if (v.treadAcc > 0.92 && t.hp > 0 && !(t.inv > sNow)) {
          v.treadAcc = 0;
          const sinH = Math.sin(v.hullA), cosH = Math.cos(v.hullA);
          addTread(v.g.position.x - cosH * 0.65 - sinH * 0.72, v.g.position.z - sinH * 0.65 + cosH * 0.72, v.hullA);
          addTread(v.g.position.x - cosH * 0.65 + sinH * 0.72, v.g.position.z - sinH * 0.65 - cosH * 0.72, v.hullA);
          if (Math.random() < 0.45) puff(v.g.position.x - cosH * 1.15, v.g.position.z - sinH * 1.15, 0.36, dusty, 0.2, 0.32, 0.5);
        }
      }
      v.lastX = v.g.position.x; v.lastZ = v.g.position.z;

      v.hullA = mine ? (t.ha ?? t.a) : angleLerp(v.hullA, t.ha ?? t.a, damp(12, dt));
      v.aimA = mine ? t.a : angleLerp(v.aimA, t.a, damp(16, dt));
      v.hull.rotation.y = -v.hullA; v.turret.rotation.y = -v.aimA;
      if (v.recoil > 0) { v.recoil = Math.max(0, v.recoil - dt * 2.3); v.barrel.position.x = 0.55 - v.recoil; }

      const hidden = t.inv > sNow;
      v.g.visible = t.hp > 0 && (!hidden || mine);
      const targetOp = hidden && mine ? 0.38 : 1;
      v.invRing.material.opacity = hidden && mine ? 0.58 + Math.sin(now * 0.012) * 0.2 : 0;
      if (hidden && mine) v.invRing.rotation.z += dt * 2.2;

      const hasShield = t.shield > sNow && t.hp > 0;
      v.shieldMesh.material.opacity = hasShield ? 0.28 + Math.sin(now * 0.018) * 0.1 : 0;
      if (hasShield) v.shieldMesh.rotation.y += dt * 1.5;

      const isRooted = t.rootUntil > sNow && t.hp > 0;
      v.rootRing.material.opacity = isRooted ? 0.55 + Math.sin(now * 0.02) * 0.25 : 0;
      if (isRooted) v.rootRing.rotation.z += dt * 1.4;

      const showLock = lockedTargets.has(k) && t.hp > 0 && !hidden;
      v.lockRing.material.opacity = showLock ? 0.68 + Math.sin(now * 0.024) * 0.3 : 0;
      if (showLock) { v.lockRing.rotation.z -= dt * 4.0; v.lockRing.scale.setScalar(3.95 + Math.sin(now * 0.022) * 0.38); }

      if (v.flashT > 0) v.flashT = Math.max(0, v.flashT - dt);
      const flashing = v.flashT > 0;
      v.flashMats.forEach((m) => {
        m.opacity = targetOp;
        if (m.emissive) { m.emissive.setHex(flashing ? 0xffffff : 0x000000); m.emissiveIntensity = flashing ? 0.72 : 0; }
      });
      if (mine) v.shadowRing.rotation.z -= dt * 0.65;

      const showBar = t.hp > 0 && !hidden;
      if (showBar && lastW && lastH) {
        tmpProj.set(v.g.position.x, 2.3, v.g.position.z).project(camera);
        const onScreen = tmpProj.z < 1 && Math.abs(tmpProj.x) <= 1.05 && Math.abs(tmpProj.y) <= 1.05;
        v.bar.style.display = onScreen ? "" : "none";
        if (onScreen) {
          v.bar.style.left = `${clamp((tmpProj.x + 1) * lastW / 2, 34, lastW - 34)}px`;
          v.bar.style.top = `${clamp((1 - tmpProj.y) * lastH / 2 - 4, 34, lastH - 10)}px`;
          if (v.lastFill !== t.hp) {
            v.lastFill = t.hp; v.barFill.style.width = `${t.hp}%`; v.barTrail.style.width = `${t.hp}%`;
            v.barFill.className = `tw-overhead-fill ${t.hp < 40 ? "low" : t.hp < 70 ? "mid" : ""}`;
          }
        }
      } else v.bar.style.display = "none";

      if (t.hp > 0 && t.hp < 70 && !hidden) {
        v.smokeAcc += dt * (t.hp < 40 ? 9 : 3.2);
        if (v.smokeAcc >= 1) {
          v.smokeAcc = 0;
          puff(v.g.position.x - Math.cos(v.hullA) * 0.75, v.g.position.z - Math.sin(v.hullA) * 0.75,
            t.hp < 40 ? 0.75 : 0.46, t.hp < 40 ? (Math.random() < 0.35 ? 0xf97316 : 0x1f2937) : 0x64748b, 1.05, 0.5, 2.4);
        }
      }
    });

    // Tia ngắm laser đỏ mảnh trước nòng hỗ trợ bắn trên mobile (và khi điều khiển bằng phím/joystick)
    const showRedLaser = alive() && (isMobileDevice() || aimMode === "move");
    laserBeam.visible = laserDot.visible = showRedLaser;
    if (showRedLaser) {
      const mx = me.x + Math.cos(me.a) * 1.55, mz = me.z + Math.sin(me.a) * 1.55;
      const hit = raycastSight(mx, mz, me.a, state.mapId, state.destroyedObs, state.destroyedBarrels);
      laserBeam.position.set((mx + hit.x) / 2, 1.08, (mz + hit.z) / 2);
      laserBeam.scale.set(Math.max(0.1, hit.len), 1, 1);
      laserBeam.rotation.z = -me.a;
      laserDot.position.set(hit.x, 1.08, hit.z);
    }

    const showAim = aimMode === "mouse" && hasMouse && alive();
    aimLine.visible = reticleMesh.visible = showAim;
    if (showAim) {
      const pts = aimLine.geometry.attributes.position;
      pts.setXYZ(0, me.x + Math.cos(me.a) * 1.7, 0.14, me.z + Math.sin(me.a) * 1.7);
      pts.setXYZ(1, mouseWorld.x, 0.14, mouseWorld.z);
      pts.needsUpdate = true;
      reticleMesh.position.set(mouseWorld.x, 0.09, mouseWorld.z); reticleMesh.rotation.z += dt * 1.8;
    }

    treads = treads.filter((tr) => { tr.t += dt / tr.dur; tr.m.material.opacity = (1 - Math.min(1, tr.t)) * 0.28; if (tr.t >= 1) { scene.remove(tr.m); tr.m.material.dispose(); } return tr.t < 1; });
    effects = effects.filter((f) => {
      f.t += dt / f.dur; const e = Math.min(1, f.t);
      if (f.isRing) { f.m.scale.setScalar(0.5 + e * f.size); f.m.material.opacity = (1 - e) * 0.9; }
      else { f.m.scale.setScalar((0.55 + e * 1.4) * f.size); f.m.position.y += dt * f.rise; f.m.material.opacity = (1 - e) * 0.88; }
      if (f.t >= 1) { scene.remove(f.m); f.m.material.dispose(); }
      return f.t < 1;
    });
    lasers = lasers.filter((l) => {
      l.t += dt / l.dur; const k = 1 - Math.min(1, l.t);
      l.mats[0].opacity = k * 0.98; l.mats[1].opacity = k * 0.5; l.g.scale.set(1, 0.32 + k * 1.25, 0.32 + k * 1.25);
      if (l.t >= 1) { scene.remove(l.g); l.geos.forEach((g) => g.dispose()); l.mats.forEach((m) => m.dispose()); }
      return l.t < 1;
    });
    debris = debris.filter((d) => {
      d.life -= dt; d.vy -= 18 * dt; d.m.position.x += d.vx * dt; d.m.position.y = Math.max(0.14, d.m.position.y + d.vy * dt); d.m.position.z += d.vz * dt;
      if (d.m.position.y <= 0.14 && d.vy < 0) { d.vy *= -0.35; d.vx *= 0.72; d.vz *= 0.72; }
      d.m.rotation.x += d.rx * dt; d.m.rotation.y += d.ry * dt; d.m.material.opacity = Math.min(1, d.life * 2.5);
      if (d.life <= 0) { scene.remove(d.m); d.m.material.dispose(); }
      return d.life > 0;
    });

    mmClock += dt;
    if (mmClock >= 0.033) { mmClock = 0; drawMinimap(sNow); }
    updateHud(lockedOnMe, sNow);
    renderer.render(scene, camera);
  }

  function updateHud(lockedOnMe, sNow) {
    if (!dom) return;
    const t = tanks[me_()], hp = t?.hp ?? 0;
    const invLeft = t?.inv > sNow ? (t.inv - sNow) / 1000 : 0;
    const shieldLeft = t?.shield > sNow ? (t.shield - sNow) / 1000 : 0;
    const rootLeft = t?.rootUntil > sNow ? (t.rootUntil - sNow) / 1000 : 0;
    const cdFrac = clamp(1 - (Date.now() - lastShot) / FIRE_CD, 0, 1);
    dom.cdCircle.style.strokeDashoffset = `${238.76 * (1 - cdFrac)}`;

    const rosterArr = Object.entries(state.participants || {}).map(([k, p]) => {
      const tk = tanks[k], thp = tk?.hp ?? 0, hidden = k !== me_() && tk?.inv > sNow;
      return { k, name: p.name, hp: thp, hidden, hex: slotHex(k) };
    });
    const livingCount = rosterArr.filter((r) => r.hp > 0).length;
    const sig = `${hp}|${Math.ceil(invLeft * 10)}|${Math.ceil(shieldLeft * 10)}|${Math.ceil(rootLeft * 10)}|${lockedOnMe ? 1 : 0}|${skill || ""}|${livingCount}|${rosterArr.map((r) => `${r.hp}${r.hidden ? "h" : ""}`).join(",")}`;

    if (hudSig !== sig) {
      hudSig = sig;
      dom.selfHpNum.textContent = `${hp} HP`;
      dom.selfFill.style.width = `${hp}%`; dom.selfTrail.style.width = `${hp}%`;
      dom.selfFill.className = `tw-self-hp-fill ${hp < 40 ? "low" : hp < 70 ? "mid" : ""}`;
      const badges = [];
      if (hp > 0 && hp < 40) badges.push(`<span class="tw-badge-warn">⚠ -10% tốc độ</span>`);
      if (invLeft > 0) badges.push(`<span class="tw-badge-stealth">👻 ${invLeft.toFixed(1)}s</span>`);
      if (shieldLeft > 0) badges.push(`<span class="tw-badge-shield">🛡️ ${shieldLeft.toFixed(1)}s</span>`);
      if (rootLeft > 0) badges.push(`<span class="tw-badge-root">⛓ ${rootLeft.toFixed(1)}s</span>`);
      if (lockedOnMe && hp > 0) badges.push(`<span class="tw-badge-lock">🚀 BỊ KHÓA!</span>`);
      dom.selfBadges.innerHTML = badges.join(""); dom.selfBadges.style.display = badges.length ? "" : "none";
      dom.stealthBar.style.display = invLeft > 0 ? "" : "none";
      if (invLeft > 0) dom.stealthFill.style.width = `${clamp(invLeft / 3 * 100, 0, 100)}%`;
      dom.shieldBar.style.display = shieldLeft > 0 ? "" : "none";
      if (shieldLeft > 0) dom.shieldFill.style.width = `${clamp(shieldLeft / 3 * 100, 0, 100)}%`;
      dom.aliveBox.textContent = `Còn sống: ${livingCount}/${rosterArr.length}`;
      dom.miniRoster.innerHTML = rosterArr.map((r) =>
        `<div class="tw-mini-pill ${r.hp <= 0 ? "dead" : ""}"><span class="tw-dot" style="background:${r.hex}"></span><span class="tw-mini-name">${escapeHtml(r.name)}</span><span class="tw-mini-hp">${r.hp <= 0 ? "KO" : r.hidden ? "???" : `${r.hp}`}</span></div>`
      ).join("");
      dom.btnSkill.classList.toggle("ready", !!skill);
      dom.skillIcon.textContent = skill ? SKILLS[skill].icon : "🔒";
      dom.skillLabel.textContent = skill ? SKILLS[skill].name : "Kỹ năng";
    }

    const over = dom.overlay, wait = Math.ceil((state.countdownStart - sNow) / 1000);
    let html = "";
    if (state.phase === "ended") {
      if (!matchEndTs) { matchEndTs = sNow; SFX.fanfare(state.winnerSlot === mySlot); }
      const win = state.winnerSlot, dur = Math.max(1, Math.round((matchEndTs - state.countdownStart) / 1000));
      const acc = stats.shots > 0 ? Math.min(100, Math.round(stats.hits / stats.shots * 100)) : 0;
      html = `<div class="tw-result-card"><div class="tw-result-trophy">${win === mySlot ? "🏆" : win ? "🎖️" : "🤝"}</div>
        <div class="tw-result-title">${win ? `${escapeHtml(nameOf(`s${win}`))} chiến thắng!` : "Trận đấu hòa!"}</div>
        <div class="tw-stats-grid">
          <div class="tw-stat-cell"><div class="tw-stat-val">${stats.kills}</div><div class="tw-stat-lbl">Hạ gục</div></div>
          <div class="tw-stat-cell"><div class="tw-stat-val">${stats.dmg}</div><div class="tw-stat-lbl">Sát thương</div></div>
          <div class="tw-stat-cell"><div class="tw-stat-val">${acc}%</div><div class="tw-stat-lbl">Chính xác</div></div>
          <div class="tw-stat-cell"><div class="tw-stat-val">${stats.crates}</div><div class="tw-stat-lbl">Hộp nhặt</div></div>
          <div class="tw-stat-cell"><div class="tw-stat-val">${dur}s</div><div class="tw-stat-lbl">Thời lượng</div></div>
        </div>
        <div class="tw-result-actions">${isHost()
          ? `<button class="tw-btn tw-btn-primary" data-act="again">Chơi lại</button><button class="tw-btn tw-btn-ghost" data-act="lobby">Về sảnh</button>`
          : `<span class="tw-waiting-text">Chờ chủ phòng...</span>`}</div></div>`;
    } else if (wait > 0) {
      html = `<div class="tw-countdown-num">${wait}</div>`;
      if (lastWait !== wait) { lastWait = wait; SFX.tick(false); }
    } else if (lastWait !== null && lastWait > 0) {
      lastWait = 0; SFX.tick(true); banner("CHIẾN ĐẤU!", "go");
    }

    if (over.dataset.html !== html) { over.dataset.html = html; over.innerHTML = html; over.classList.toggle("tw-hidden", !html); }
  }

  function renderSetup() {
    const slots = ctx.getSlots(), sig = `${state.mapId}|${isHost()}|${JSON.stringify(slots)}`;
    if (view === sig) return;
    view = sig; releaseOrientationLock(); teardownArena();
    container.innerHTML = `<div class="tw-shell"><div class="tw-setup">
      <div class="tw-setup-head">
        <h2>⚔️ Tank Wars 3D</h2>
        <p>Góc nhìn từ trên xuống · Chiến trường rộng 64×42 · Thùng nổ & 9 kỹ năng hộp bí ẩn</p>
        <div class="tw-ctrl-pills">
          <span class="tw-ctrl-pill"><kbd>WASD</kbd> / <kbd>↑↓←→</kbd> chạy</span>
          <span class="tw-ctrl-pill"><kbd>Chuột</kbd> ngắm & bắn</span>
          <span class="tw-ctrl-pill"><kbd>Space</kbd> bắn</span>
          <span class="tw-ctrl-pill"><kbd>E</kbd> / <kbd>Shift</kbd> kỹ năng</span>
          <span class="tw-ctrl-pill"><kbd>V</kbd> đổi góc nhìn</span>
        </div>
      </div>
      <div class="tw-maps-grid">${Object.entries(MAPS).map(([id, m]) => `
        <button class="tw-map-card ${+id === state.mapId ? "selected" : ""}" data-map="${id}" type="button">
          <div class="tw-map-preview map-${id}"><span class="tw-map-preview-icon">${m.icon}</span></div>
          <div class="tw-map-body"><div class="tw-map-name">${m.name}</div><div class="tw-map-desc">${m.desc}</div></div>
          <span class="tw-map-check">Đã chọn</span></button>`).join("")}</div>
      <div class="tw-roster">${Object.entries(slots).filter(([i, p]) => p && SLOT_META[i]).map(([i, p]) =>
        `<span class="tw-roster-pill"><span class="tw-dot" style="background:${SLOT_META[i].hex}"></span>${i == ctx.getHostSlot() ? "👑 " : ""}${escapeHtml(p.name)}</span>`).join("")}</div>
      <div class="tw-setup-footer">${isHost()
        ? `<button class="tw-btn tw-btn-primary tw-btn-lg" data-act="start">Bắt đầu trận đấu</button><button class="tw-btn tw-btn-ghost" data-act="lobby">Về sảnh</button>`
        : `<span class="tw-waiting-text">Chờ chủ phòng chọn bản đồ...</span>`}</div></div></div>`;
  }

  function startMatch() {
    const participants = {}, list = {};
    Object.entries(ctx.getSlots()).forEach(([i, p]) => {
      if (!p || !SPAWNS[i]) return;
      const [x, z] = SPAWNS[i];
      participants[`s${i}`] = { name: p.name, pid: p.pid };
      list[`s${i}`] = { x, z, a: x < 0 ? 0 : Math.PI, ha: x < 0 ? 0 : Math.PI, hp: 100, hpRev: 0, shield: 0, rootUntil: 0 };
    });
    if (Object.keys(list).length < 2) return ctx.showToast("Cần ít nhất 2 người chơi!", "warn");
    tryLockLandscape();
    update(ref(db, path), {
      phase: "playing", roundId: Date.now(), countdownStart: serverNow() + 3500,
      participants, tanks: list, crates: null, mines: null, events: null,
      destroyedObs: null, destroyedBarrels: null, winnerSlot: null,
    });
  }

  function onClick(e) {
    const el = e.target.closest("[data-map],[data-act]");
    if (!el || !isHost()) return;
    if (el.dataset.map) update(ref(db, path), { mapId: +el.dataset.map });
    else if (el.dataset.act === "start") startMatch();
    else if (el.dataset.act === "again") update(ref(db, path), { phase: "setup", winnerSlot: null });
    else ctx.onBackToLobby();
  }

  function sync() {
    if (dead || !T || !state) return;
    if (state.phase === "setup") return renderSetup();
    view = "game";
    if (round !== state.roundId || !arena) {
      round = state.roundId; seen = new Set(); deadAnnounced = new Set();
      explodedBarrels = new Set(); triggeredMines = new Set();
      Object.keys(tanks).forEach((k) => delete tanks[k]); Object.keys(remoteVel).forEach((k) => delete remoteVel[k]);
      me = skill = null; crateClock = 0; repairGuardRev = 0; matchEndTs = 0; lastShot = 0;
      lastSentX = lastSentZ = lastSentA = lastSentHA = 999;
      stats.shots = stats.hits = stats.dmg = stats.kills = stats.crates = 0;
      buildArena();
    }

    const nowMs = performance.now();
    Object.entries(state.tanks || {}).forEach(([k, t]) => {
      const prev = tanks[k];
      if (k !== me_()) {
        if (prev) {
          const dtS = Math.max(0.03, (nowMs - (remoteVel[k]?.at || nowMs - 65)) / 1000);
          const jump = Math.hypot(t.x - prev.x, t.z - prev.z);
          remoteVel[k] = jump < 5.5 ? { vx: clamp((t.x - prev.x) / dtS, -11, 11), vz: clamp((t.z - prev.z) / dtS, -11, 11), at: nowMs } : { vx: 0, vz: 0, at: nowMs };
        } else remoteVel[k] = { vx: 0, vz: 0, at: nowMs };
      }
      if (t.hp <= 0 && (prev?.hp > 0 || (k === me_() && me?.hp > 0))) triggerDeathFX(k, t);
      else if (t.hp <= 0) deadAnnounced.add(k);
    });

    Object.keys(tanks).forEach((k) => delete tanks[k]);
    Object.entries(state.tanks || {}).forEach(([k, t]) => (tanks[k] = { ...t }));

    if (state.participants?.[me_()]?.pid === ctx.myPid && tanks[me_()]) {
      const srv = tanks[me_()];
      if (!me) me = { ...srv, hpRev: srv.hpRev || 0 };
      else {
        if (srv.hp === 0) me.hp = 0;
        else if ((srv.hpRev || 0) >= (me.hpRev || 0) && (srv.hpRev || 0) >= repairGuardRev) { me.hp = srv.hp; me.hpRev = srv.hpRev || 0; }
        const sNow = serverNow();
        if (srv.inv > (me.inv || 0)) me.inv = srv.inv;
        else if ((me.inv || 0) <= sNow) me.inv = srv.inv || 0;
        if (srv.shield > (me.shield || 0)) me.shield = srv.shield;
        else if ((me.shield || 0) <= sNow) me.shield = srv.shield || 0;
        if (srv.rootUntil > (me.rootUntil || 0)) me.rootUntil = srv.rootUntil;
        else if ((me.rootUntil || 0) <= sNow) me.rootUntil = srv.rootUntil || 0;
      }
      tanks[me_()] = me;
    }

    // Đồng bộ thùng nổ đã bị phá
    Object.keys(state.destroyedBarrels || {}).forEach((bk) => explodedBarrels.add(bk));

    // Đồng bộ mìn chống tăng
    const mines = state.mines || {};
    Object.entries(mines).forEach(([mk, mn]) => {
      if (!mn || mn.triggered) return;
      if (!mineMeshes[mk]) mineMeshes[mk] = buildMineMesh(mn);
    });
    Object.keys(mineMeshes).forEach((mk) => {
      if (!mines[mk] || mines[mk].triggered) {
        const g = mineMeshes[mk]; scene.remove(g);
        g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        delete mineMeshes[mk];
      }
    });

    const crates = state.crates || {};
    Object.entries(crates).forEach(([k, c]) => { if (!crateMeshes[k]) { crateMeshes[k] = buildCrateMesh(c); tone(1420, 0.18, "sine", 0.045, 980); } });
    Object.keys(crateMeshes).forEach((k) => {
      if (!crates[k]) {
        const g = crateMeshes[k]; scene.remove(g);
        g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        delete crateMeshes[k];
      }
    });

    Object.entries(state.events || {}).forEach(([k, e]) => {
      if (seen.has(k)) return; seen.add(k);
      if (Math.abs(serverNow() - e.ts) < 3500) handleEvent(e);
    });
  }

  const hostTimer = setInterval(() => {
    if (!isHost() || !playing()) return;
    const sNow = serverNow(), slots = ctx.getSlots();
    const living = Object.entries(state.participants || {}).filter(([k, p]) => slots[k.slice(1)]?.pid === p.pid && state.tanks?.[k]?.hp > 0);
    if (living.length <= 1) { update(ref(db, path), { phase: "ended", winnerSlot: living[0] ? +living[0][0].slice(1) : null }); return; }
    Object.entries(state.crates || {}).forEach(([k, c]) => { if (c.by && sNow - (c.byAt || c.spawnedAt || sNow) > 2500) remove(ref(db, `${path}/crates/${k}`)); });
    const existingCrates = Object.values(state.crates || {}).filter((c) => !c.by);
    if (++crateClock < 12 || existingCrates.length >= 4) return;
    const x = Math.random() * (W * 2 - 8) - (W - 4), z = Math.random() * (H * 2 - 8) - (H - 4);
    const bad = OBS[state.mapId].some((o, i) => !state.destroyedObs?.[`o${i}`] && pointInObs(x, z, o, 1.6))
      || (BARRELS[state.mapId] || []).some((br, i) => !state.destroyedBarrels?.[`b${i}`] && Math.hypot(x - br.x, z - br.z) < 2.2)
      || existingCrates.some((c) => Math.hypot(x - c.x, z - c.z) < 4.5)
      || Object.values(state.tanks || {}).some((t) => t.hp > 0 && Math.hypot(x - t.x, z - t.z) < 2.8);
    if (bad && ++crateCheckWarn < 10) return;
    crateClock = 0; crateCheckWarn = 0;
    push(ref(db, `${path}/crates`), { x, z, spawnedAt: sNow });
  }, 500);

  const onKeyDown = (e) => {
    if (!arena || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
    keys[e.code] = true;
    if (e.code === "Space") { fireHeld = true; if (!e.repeat) fire(); }
    if (!e.repeat && (e.code === "KeyE" || e.code.startsWith("Shift"))) useSkill();
    if (!e.repeat && e.code === "KeyV") toggleCamMode();
  };
  const onKeyUp = (e) => { keys[e.code] = false; if (e.code === "Space") fireHeld = false; };
  const onBlur = () => { Object.keys(keys).forEach((k) => (keys[k] = false)); fireHeld = false; };
  const onResize = () => updateRotateHint();

  window.addEventListener("keydown", onKeyDown); window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur); window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", onResize); container.addEventListener("click", onClick);
  container.innerHTML = `<div class="tw-loading-box">Đang tải Tank Wars 3D...</div>`;

  const unsub = onValue(ref(db, path), (snap) => { state = snap.val(); sync(); });
  import("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js").then((mod) => {
    if (dead) return; T = mod; sync(); lastT = performance.now(); raf = requestAnimationFrame(frame);
  }).catch(() => { if (!dead) container.innerHTML = `<div class="tw-loading-box">Không tải được thư viện 3D. Kiểm tra mạng rồi thử lại.</div>`; });

  return {
    updateRoom(info) { mySlot = info.mySlot; if (state?.phase === "setup") sync(); },
    destroy() {
      dead = true; unsub(); clearInterval(hostTimer); cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown); window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur); window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize); container.removeEventListener("click", onClick);
      releaseOrientationLock(); teardownArena(); document.getElementById(STYLE_ID)?.remove(); ac?.close().catch(() => {});
    },
  };
}
