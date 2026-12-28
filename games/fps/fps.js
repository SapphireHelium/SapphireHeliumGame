/**
 * games/fps/fps.js — Dead Zone: Đô Thị Hoang (Bản nâng cấp 120x120, Texture, Radar, Fix Bug)
 */
import { db, ref, push, update, onValue, runTransaction, serverNow, SLOT_META, escapeHtml }
  from "../../js/firebase-config.js";

const MODES = {
  solo: ["Đấu Solo", "2 người: BO5 · 3–4 người: ai đạt 10 mạng trước"],
  team: ["Đấu Đội", "Ô 1+3 đấu Ô 2+4 · 20 điểm hoặc 3 phút"],
  timed: ["Tử Chiến", "3 phút · hồi sinh ngay · khiên 2 giây"],
  survival: ["Sinh Tồn", "1 mạng · vòng độc thu hẹp sau 90 giây"],
};

const GUNS = {
  glock:  { n: "Glock-18", dmg: 18, rate: 250, mag: 15, res: Infinity, pel: 1, spr: 0.012, recoil: 0.018, scope: 1, type: "pistol", color: 0x334155 },
  mp5:    { n: "MP5",      dmg: 14, rate: 82,  mag: 30, res: 120,      pel: 1, spr: 0.030, recoil: 0.013, scope: 1, type: "main",   color: 0x1e293b },
  spas12: { n: "SPAS-12",  dmg: 12, rate: 760, mag: 7,  res: 28,       pel: 8, spr: 0.082, recoil: 0.052, scope: 1, type: "main",   color: 0x475569 },
  ak47:   { n: "AK-47",    dmg: 28, rate: 112, mag: 30, res: 120,      pel: 1, spr: 0.024, recoil: 0.030, scope: 1, type: "main",   color: 0x7c2d12 },
  m4a1:   { n: "M4A1",     dmg: 23, rate: 92,  mag: 30, res: 120,      pel: 1, spr: 0.017, recoil: 0.019, scope: 2, type: "main",   color: 0x1f2937 },
  scarh:  { n: "SCAR-H",   dmg: 32, rate: 132, mag: 25, res: 100,      pel: 1, spr: 0.015, recoil: 0.026, scope: 2, type: "main",   color: 0xb45309 },
  m249:   { n: "M249",     dmg: 24, rate: 100, mag: 75, res: 150,      pel: 1, spr: 0.034, recoil: 0.024, scope: 1, type: "main",   color: 0x3f6212 },
  awm:    { n: "AWM",      dmg: 95, rate: 1320,mag: 5,  res: 20,       pel: 1, spr: 0.001, recoil: 0.072, scope: 8, type: "main",   color: 0x14532d },
};

const ITEMS = {
  grenade: { n: "Lựu đạn", color: "#ef4444" },
  smoke:   { n: "Bom khói", color: "#94a3b8" },
  medkit:  { n: "Cứu thương", color: "#22c55e" },
};

const ICONS = {
  glock: `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M3 8h15l2 2v2h-4l-1 4h-3l1-4H8l-1 5H4l1-5H3V8z"/></svg>`,
  mp5: `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M2 9h16l4 1v2h-4l-1 4h-2l.5-4H11l-1 5H8l1-5H5l-1 3H2V9z"/></svg>`,
  spas12: `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M2 10h19v2h-6l-1 3h-2l1-3H6l-1 4H2v-6z"/></svg>`,
  ak47: `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M2 9h13l2-1 5 2v2h-6l-1 5h-2l1-5H9l-1 4H6l1-4H2V9z"/></svg>`,
  m4a1: `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M2 9h11V7h3v2h6v2h-5l-1 5h-2l1-5H9l-1 4H6l1-4H2V9z"/></svg>`,
  scarh: `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M2 8h13V6h2v2h5v3h-5l-1 5h-2l1-5H9l-1 4H6l1-4H2V8z"/></svg>`,
  m249: `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M2 8h15l5 1v3h-5v5h-5v-5H7l-1 4H4l1-4H2V8z"/></svg>`,
  awm: `<svg viewBox="0 0 24 24"><path fill="currentColor" d="M1 10h9V7h4v3h9v2h-9l-1 4h-2l1-4H6l-1 4H2v-4H1v-2z"/></svg>`,
  grenade: `<svg viewBox="0 0 24 24"><circle cx="12" cy="14" r="6" fill="currentColor"/><path fill="currentColor" d="M10 4h4v3h-4zM14 5h4v2h-4z"/></svg>`,
  smoke: `<svg viewBox="0 0 24 24"><rect x="9" y="5" width="6" height="14" rx="2" fill="currentColor"/><circle cx="12" cy="3" r="1.5" fill="currentColor"/></svg>`,
  medkit: `<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="14" rx="2" fill="currentColor"/><path fill="#fff" d="M11 9h2v3h3v2h-3v3h-2v-3H8v-2h3z"/></svg>`,
};

// Bản đồ mở rộng 120x120
const HALF = 60;
const CORNERS = [[-48, -48], [48, -48], [-48, 48], [48, 48]];
const CHESTS = [
  ...CORNERS.map(([x, z]) => ({ x: x * 0.72, z: z * 0.72, cd: 22, color: 0x9ca3af, guns: ["mp5", "spas12"], items: ["grenade", "medkit"] })),
  ...[[0, -38], [0, 38], [-38, 0], [38, 0]].map(([x, z]) => ({ x, z, cd: 30, color: 0x3b82f6, guns: ["ak47", "m4a1", "scarh"], items: ["grenade", "smoke", "medkit"] })),
  { x: 0, z: 0, cd: 40, color: 0xfacc15, guns: ["awm", "m249", "scarh"], items: ["grenade", "smoke", "medkit"] },
];

// [x, z, rộng, sâu, cao, màu, loại texture: "wall"|"container"|"crate"]
const WALLS = [
  // Tường bao quanh 120x120
  [0, -HALF, 122, 1.8, 7, 0x3f3f46, "wall"], [0, HALF, 122, 1.8, 7, 0x3f3f46, "wall"],
  [-HALF, 0, 1.8, 122, 7, 0x3f3f46, "wall"], [HALF, 0, 1.8, 122, 7, 0x3f3f46, "wall"],
  // Quảng trường trung tâm (4 góc che chắn)
  [-12, -12, 8, 1.6, 3.2, 0x78716c, "wall"], [12, 12, 8, 1.6, 3.2, 0x78716c, "wall"],
  [-12, 12, 1.6, 8, 3.2, 0x78716c, "wall"], [12, -12, 1.6, 8, 3.2, 0x78716c, "wall"],
  // Container & tòa nhà 4 góc
  [-28, -26, 12, 4.2, 4.2, 0xc2410c, "container"], [-34, -14, 4.2, 12, 4.2, 0x1d4ed8, "container"],
  [28, -28, 13, 13, 9, 0x57534e, "wall"],
  [-26, 28, 14, 4.2, 4.2, 0xb45309, "container"],
  [28, 28, 16, 6, 5.5, 0x44403c, "wall"], [34, 14, 4.2, 10, 4.0, 0x0e7490, "container"],
  // Nhà nhỏ khu mở rộng
  [-46, -24, 9, 8, 6.5, 0x64748b, "wall"], [46, -24, 8, 10, 6.5, 0x52525b, "wall"],
  [-46, 24, 10, 8, 6.5, 0x57534e, "wall"], [46, 24, 9, 9, 6.5, 0x475569, "wall"],
  // Vật che chắn trên đường chính
  [0, -22, 9, 2.2, 2.4, 0xa8a29e, "wall"], [0, 22, 9, 2.2, 2.4, 0xa8a29e, "wall"],
  [-22, 0, 2.2, 9, 2.4, 0xa8a29e, "wall"], [22, 0, 2.2, 9, 2.4, 0xa8a29e, "wall"],
  [-46, 0, 4.5, 11, 3.6, 0x52525b, "container"], [46, 0, 4.5, 11, 3.6, 0x52525b, "container"],
  [0, -46, 11, 3.5, 3.6, 0x52525b, "container"], [0, 46, 11, 3.5, 3.6, 0x52525b, "container"],
  // Thùng gỗ rải rác
  [-16, -32, 2.4, 2.4, 2.2, 0x92400e, "crate"], [16, -32, 2.4, 2.4, 2.2, 0x92400e, "crate"],
  [-16, 32, 2.4, 2.4, 2.2, 0x92400e, "crate"], [16, 32, 2.4, 2.4, 2.2, 0x92400e, "crate"],
  [-32, -38, 2.4, 2.4, 2.2, 0x92400e, "crate"], [32, 38, 2.4, 2.4, 2.2, 0x92400e, "crate"],
];

const CSS = `
.fps-wrap{position:relative;height:min(82vh,760px);min-height:320px;border-radius:16px;overflow:hidden;background:#0f172a;color:#fff;touch-action:none;user-select:none;font-family:system-ui,sans-serif}
.fps-wrap:fullscreen,.fps-wrap:-webkit-full-screen{height:100dvh;width:100vw;border-radius:0;max-height:none}
.fps-wrap canvas{width:100%!important;height:100%!important;display:block}
.fps-hud{position:absolute;pointer-events:none;background:rgba(15,23,42,.78);backdrop-filter:blur(4px);border:1px solid rgba(148,163,184,.35);border-radius:10px;padding:6px 10px;font-weight:700;font-size:12px;line-height:1.35;white-space:pre;box-shadow:0 4px 12px rgba(0,0,0,.35);z-index:4}
.fps-radar{position:absolute;top:10px;right:10px;width:96px;height:96px;border-radius:12px;background:rgba(2,6,23,.72);border:1.5px solid rgba(250,204,21,.55);pointer-events:none;overflow:hidden;z-index:4}
.fps-cross{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:28px;height:28px;pointer-events:none;transition:transform .06s;z-index:3}
.fps-cross i{position:absolute;background:#fff;box-shadow:0 0 3px #000}
.fps-cross .h{height:2px;width:8px;top:13px}.fps-cross .v{width:2px;height:8px;left:13px}
.fps-cross.hit i{background:#ef4444}
.fps-scope{position:absolute;inset:0;pointer-events:none;display:none;background:radial-gradient(circle,transparent 30%,#000 32%,#000 100%);z-index:3}
.fps-scope::before,.fps-scope::after{content:"";position:absolute;background:#000}
.fps-scope::before{left:0;right:0;top:50%;height:1.5px;transform:translateY(-50%)}
.fps-scope::after{top:0;bottom:0;left:50%;width:1.5px;transform:translateX(-50%)}
.fps-scope.on{display:block}
.fps-scope-tag{position:absolute;top:58%;left:50%;transform:translateX(-50%);font-size:12px;font-weight:800;color:#facc15;text-shadow:0 1px 2px #000}
.fps-damage{position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 90px rgba(239,68,68,0);transition:box-shadow .12s;z-index:2}
.fps-hotbar{position:absolute;bottom:8px;left:50%;transform:translateX(-50%);display:flex;gap:5px;z-index:6;max-width:96%;overflow:auto}
.fps-slot{min-width:62px;background:rgba(15,23,42,.82);border:2px solid #475569;border-radius:10px;padding:4px 5px;display:flex;flex-direction:column;align-items:center;cursor:pointer;color:#e2e8f0;font-size:10px;font-weight:700;transition:border-color .12s,transform .12s}
.fps-slot.on{border-color:#facc15;background:rgba(30,41,59,.94);color:#fff;transform:translateY(-2px)}
.fps-slot.empty{opacity:.45}
.fps-slot svg{width:26px;height:18px}
.fps-pickup{position:absolute;bottom:76px;left:50%;transform:translateX(-50%);display:none;align-items:center;gap:8px;background:rgba(15,23,42,.92);border:2px solid #facc15;border-radius:12px;padding:6px 14px;cursor:pointer;z-index:7;font-weight:700;font-size:12px;box-shadow:0 6px 18px rgba(0,0,0,.45)}
.fps-pickup svg{width:30px;height:22px;color:#facc15}
.fps-pickup.on{display:flex}
.fps-joy{position:absolute;left:22px;bottom:84px;width:108px;height:108px;border-radius:50%;background:rgba(15,23,42,.38);border:2px solid rgba(255,255,255,.28);display:none;touch-action:none;z-index:6}
.fps-joy-knob{position:absolute;left:34px;top:34px;width:40px;height:40px;border-radius:50%;background:rgba(255,255,255,.48);pointer-events:none}
.fps-fire-left{position:absolute;left:26px;top:40%;width:58px;height:58px;border-radius:50%;border:2px solid rgba(254,202,202,.85);background:rgba(220,38,38,.72);color:#fff;font:800 10px inherit;display:none;align-items:center;justify-content:center;flex-direction:column;gap:1px;touch-action:none;z-index:6;box-shadow:0 4px 16px rgba(220,38,38,.38)}
.fps-touch{position:absolute;inset:0;pointer-events:none;display:none;z-index:6}
.fps-tbtn{position:absolute;pointer-events:auto;border-radius:50%;border:2px solid rgba(255,255,255,.42);background:rgba(15,23,42,.56);color:#fff;font:800 11px inherit;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:1px;touch-action:none;backdrop-filter:blur(3px);transition:transform .08s,background .08s}
.fps-tbtn svg{width:22px;height:22px;pointer-events:none}
.fps-tbtn span{pointer-events:none;line-height:1}
.fps-tbtn.fire{right:76px;bottom:106px;width:82px;height:82px;border-color:rgba(254,202,202,.92);background:rgba(220,38,38,.76);box-shadow:0 0 0 4px rgba(239,68,68,.24),0 6px 20px rgba(0,0,0,.45)}
.fps-tbtn.fire svg{width:30px;height:30px}
.fps-tbtn.scope{right:18px;bottom:192px;width:58px;height:58px;border-color:rgba(250,204,21,.75);background:rgba(15,23,42,.66)}
.fps-tbtn.jump{right:14px;bottom:118px;width:54px;height:54px}
.fps-tbtn.reload{right:170px;bottom:92px;width:52px;height:52px}
.fps-tbtn:active,.fps-fire-left:active{transform:scale(.92)}
@media(pointer:coarse){
  .fps-joy,.fps-touch{display:block}
  .fps-fire-left{display:flex}
  .fps-radar{width:82px;height:82px;top:8px;right:8px}
  .fps-hud[data-h="top"]{top:8px!important;left:8px!important;font-size:11px;padding:5px 8px}
  .fps-hud[data-h="hp"]{top:96px!important;right:8px!important;font-size:11px;padding:4px 8px}
  .fps-slot{min-width:54px;padding:3px 4px;font-size:9px}
}
.fps-rotate{position:absolute;inset:0;background:rgba(2,6,23,.94);z-index:30;display:none;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;text-align:center}
.fps-rotate.on{display:flex}
.fps-rotate-icon{width:54px;height:54px;border:3px solid #facc15;border-radius:10px;position:relative;animation:fpsRot 1.8s ease-in-out infinite}
.fps-rotate-icon::after{content:"";position:absolute;bottom:5px;left:50%;transform:translateX(-50%);width:12px;height:3px;border-radius:2px;background:#facc15}
@keyframes fpsRot{0%,15%{transform:rotate(0deg)}45%,75%{transform:rotate(-90deg)}100%{transform:rotate(0deg)}}
.fps-menu{position:absolute;inset:0;background:radial-gradient(circle at top,#1e293be6,#020617f5);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:16px;text-align:center;overflow:auto;z-index:20}
.fps-btn{border:1px solid #64748b;background:#1e293b;color:#fff;border-radius:12px;padding:10px 16px;font:700 14px inherit;cursor:pointer;transition:transform .1s,border-color .15s}
.fps-btn:hover{border-color:#94a3b8;transform:translateY(-1px)}
.fps-btn.on{border-color:#facc15;background:#854d0e}
.fps-heal{position:absolute;top:56%;left:50%;transform:translateX(-50%);background:#14532de6;border:1px solid #22c55e;border-radius:8px;padding:4px 12px;font-size:12px;font-weight:700;display:none;z-index:5}
`;

export async function forfeitPlayerInFps(roomCode, slot) {
  await runTransaction(ref(db, `rooms/${roomCode}/fps/players/s${slot}`), (p) => p && { ...p, hp: 0, left: true });
}

export function mountFps(container, ctx) {
  const path = `rooms/${ctx.roomCode}/fps`;
  const myKey = `s${ctx.mySlot}`;
  const isMobile = matchMedia("(pointer:coarse)").matches;
  let state = null, T, renderer, scene, camera, gunGroup, gunBody, scopeMesh, muzzleFlash, zone, ray, ac, raf, unsub, dead = false;
  let me = null, round = null, menuHtml = "", hotbarHtml = "", lastW = 0, lastH = 0;
  let lastT = 0, lastSend = 0, lastShot = 0, firing = false, nearC = 0;
  let recoilPitch = 0, recoilKick = 0, hitTimer = 0, dmgFlash = 0, muzzleTimer = 0, walkBob = 0, scoped = false, activeDrop = null;
  let joyId = null, joyCx = 0, joyCy = 0, lookId = null, lookX = 0, lookY = 0, fireId = null;
  const models = {}, walls = [], chests = [], drops = {}, fxList = [], tracers = [], keys = {}, seen = new Set();
  const move = { x: 0, z: 0 };

  container.innerHTML = `<style>${CSS}</style><div class="fps-wrap">
    <div class="fps-damage"></div>
    <div class="fps-scope"><div class="fps-scope-tag"></div></div>
    <div class="fps-cross">
      <i class="h" style="left:0"></i><i class="h" style="right:0"></i>
      <i class="v" style="top:0"></i><i class="v" style="bottom:0"></i>
    </div>
    <div class="fps-heal">Đang băng bó...</div>
    <div class="fps-hud" data-h="top" style="top:10px;left:10px"></div>
    <div class="fps-hud" data-h="hp" style="top:114px;right:10px"></div>
    <canvas class="fps-radar" width="96" height="96"></canvas>
    <div class="fps-pickup" data-act="pickup"></div>
    <div class="fps-hotbar"></div>
    <div class="fps-joy"><div class="fps-joy-knob"></div></div>
    <button class="fps-fire-left" type="button" data-t="fire" aria-label="Bắn phụ">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/></svg>
      <span>BẮN</span>
    </button>
    <div class="fps-touch">
      <button class="fps-tbtn scope" type="button" data-t="scope" aria-label="Ngắm">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>
        <span>Ngắm</span>
      </button>
      <button class="fps-tbtn fire" type="button" data-t="fire" aria-label="Bắn">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>
        <span>BẮN</span>
      </button>
      <button class="fps-tbtn jump" type="button" data-t="jump" aria-label="Nhảy">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 19V6M6 12l6-6 6 6"/></svg>
        <span>Nhảy</span>
      </button>
      <button class="fps-tbtn reload" type="button" data-t="reload" aria-label="Nạp đạn">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>
        <span>Nạp</span>
      </button>
    </div>
    <div class="fps-rotate">
      <div class="fps-rotate-icon"></div>
      <div style="font-weight:800;font-size:16px">Xoay ngang điện thoại để chơi</div>
      <div style="font-size:13px;color:#cbd5e1">Dead Zone hiển thị và điều khiển tốt nhất ở màn hình ngang.</div>
      <button class="fps-btn on" type="button" data-act="rotate">Xoay ngang & Toàn màn hình</button>
    </div>
    <div class="fps-menu">Đang tải...</div>
  </div>`;

  const $ = (s) => container.querySelector(s);
  const wrap = $(".fps-wrap"), menu = $(".fps-menu"), cross = $(".fps-cross");
  const scopeEl = $(".fps-scope"), scopeTag = $(".fps-scope-tag"), dmgEl = $(".fps-damage");
  const hotbarEl = $(".fps-hotbar"), pickupEl = $(".fps-pickup"), healEl = $(".fps-heal");
  const joyEl = $(".fps-joy"), joyKnob = $(".fps-joy-knob"), rotateEl = $(".fps-rotate");
  const radarCtx = $(".fps-radar").getContext("2d");

  const isHost = () => ctx.getHostSlot() === ctx.mySlot;
  const team = (k) => +k.slice(1) % 2;
  const count = () => Object.keys(state.participants || {}).length;
  const mate = (k) => state.mode === "team" && team(k) === team(myKey);
  const live = () => state?.phase === "playing" && serverNow() >= state.start;
  const alive = () => live() && me && me.hp > 0;
  const bo5 = () => state.mode === "solo" && count() === 2;
  const send = (e) => push(ref(db, `${path}/events`), { ...e, s: myKey, ts: serverNow() });
  const save = (v) => update(ref(db, `${path}/players/${myKey}`), v);

  function updateRotatePrompt() {
    if (!isMobile || !rotateEl) return;
    const isPortrait = window.innerHeight > window.innerWidth;
    rotateEl.classList.toggle("on", isPortrait);
  }

  async function lockLandscape() {
    if (!isMobile) return;
    try {
      const reqFs = wrap.requestFullscreen || wrap.webkitRequestFullscreen || wrap.msRequestFullscreen;
      if (!document.fullscreenElement && !document.webkitFullscreenElement && reqFs) {
        await reqFs.call(wrap);
      }
    } catch {}
    try {
      if (screen.orientation?.lock) {
        await screen.orientation.lock("landscape");
      }
    } catch {}
    updateRotatePrompt();
  }

  function tone(f, dur, vol = 0.07, type = "square") {
    if (ctx.isMuted?.()) return;
    ac ||= new AudioContext();
    ac.resume();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, f / 4), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(t + dur);
  }

  // Tạo texture thủ tục bằng Canvas (nhẹ, không cần file ngoài)
  function makeTex(kind) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    if (kind === "ground") {
      g.fillStyle = "#6e6962"; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 650; i++) {
        g.fillStyle = i % 2 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.08)";
        g.fillRect(Math.random() * 128, Math.random() * 128, 3, 3);
      }
    } else if (kind === "wall") {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, 128, 128);
      g.strokeStyle = "rgba(0,0,0,0.16)"; g.lineWidth = 2;
      for (let y = 0; y < 128; y += 32) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke();
        const off = (y / 32) % 2 ? 32 : 0;
        for (let x = off; x < 128; x += 64) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); }
      }
    } else if (kind === "container") {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, 128, 128);
      for (let x = 0; x < 128; x += 12) {
        g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(x, 0, 4, 128);
        g.fillStyle = "rgba(255,255,255,0.10)"; g.fillRect(x + 4, 0, 3, 128);
      }
    } else {
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, 128, 128);
      g.strokeStyle = "rgba(0,0,0,0.28)"; g.lineWidth = 8; g.strokeRect(4, 4, 120, 120);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(128, 128); g.moveTo(128, 0); g.lineTo(0, 128); g.stroke();
    }
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }

  function box(w, h, d, color, x, y, z, parent = scene, tex = null) {
    const mat = tex ? new T.MeshLambertMaterial({ color, map: tex }) : new T.MeshLambertMaterial({ color });
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  function init() {
    renderer = new T.WebGLRenderer({ antialias: !isMobile, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.2 : 1.5));
    wrap.prepend(renderer.domElement);
    scene = new T.Scene();
    scene.background = new T.Color(0xdba87e);
    scene.fog = new T.FogExp2(0xdba87e, 0.0075);
    camera = new T.PerspectiveCamera(75, 1, 0.1, 260);
    camera.rotation.order = "YXZ";
    scene.add(camera, new T.HemisphereLight(0xfff7ed, 0x57534e, 1.85));
    const sun = new T.DirectionalLight(0xffdfb0, 1.35);
    sun.position.set(38, 56, 26);
    scene.add(sun);

    const gTex = makeTex("ground"); gTex.repeat.set(14, 14);
    const wTex = makeTex("wall"), cTex = makeTex("container"), crTex = makeTex("crate");

    // Mặt đất 120x120 + đường phố chính + vạch kẻ đường
    box(122, 1, 122, 0xffffff, 0, -0.5, 0, scene, gTex);
    box(120, 0.06, 10, 0x3f3f46, 0, 0.01, 0);
    box(10, 0.06, 120, 0, 0.01, 0);
    for (let i = -52; i <= 52; i += 8) {
      if (Math.abs(i) < 6) continue;
      box(3.5, 0.07, 0.35, 0xe5e7eb, i, 0.02, 0);
      box(0.35, 0.07, 3.5, 0xe5e7eb, 0, 0.02, i);
    }

    // Cột đèn đường trang trí (không cản đường nhiều)
    [[-6, -24], [6, -24], [-6, 24], [6, 24], [-24, -6], [24, -6], [-24, 6], [24, 6]].forEach(([x, z]) => {
      box(0.25, 6, 0.25, 0x1e293b, x, 3, z);
      box(0.8, 0.22, 0.8, 0xfef08a, x, 6, z);
    });

    WALLS.forEach(([x, z, w, d, h, c, kind]) => {
      const tex = kind === "container" ? cTex : kind === "crate" ? crTex : wTex;
      walls.push(box(w, h, d, c, x, h / 2, z, scene, tex));
    });

    CHESTS.forEach((c, i) => {
      const g = new T.Group();
      box(1.4, 0.9, 1.0, c.color, 0, 0.45, 0, g, crTex);
      box(1.46, 0.14, 1.06, 0x1e293b, 0, 0.92, 0, g);
      if (i === CHESTS.length - 1) box(0.14, 12, 0.14, 0xfde047, 0, 6.2, 0, g);
      g.position.set(c.x, 0, c.z);
      scene.add(g);
      chests.push(g);
    });

    // Mô hình súng trên tay + chớp nòng
    gunGroup = new T.Group();
    gunBody = box(0.13, 0.16, 0.65, 0x334155, 0, 0, 0, gunGroup);
    scopeMesh = box(0.08, 0.08, 0.28, 0x0f172a, 0, 0.12, -0.05, gunGroup);
    muzzleFlash = new T.Mesh(
      new T.OctahedronGeometry(0.12, 0),
      new T.MeshBasicMaterial({ color: 0xfde047 })
    );
    muzzleFlash.position.set(0, 0.02, -0.58);
    muzzleFlash.visible = false;
    gunGroup.add(muzzleFlash);
    scopeMesh.visible = false;
    gunGroup.position.set(0.28, -0.26, -0.55);
    camera.add(gunGroup);

    zone = new T.Mesh(
      new T.CylinderGeometry(1, 1, 16, 48, 1, true),
      new T.MeshBasicMaterial({ color: 0x84cc16, transparent: true, opacity: 0.24, side: T.DoubleSide })
    );
    scene.add(zone);
    ray = new T.Raycaster();
    renderer.domElement.addEventListener("pointerdown", onCanvasDown);
    updateRotatePrompt();
  }

  function updateGunModel() {
    if (!me || !gunBody) return;
    const w = me.guns[me.cur];
    if (!w) { gunGroup.visible = false; return; }
    const s = GUNS[w.id];
    gunGroup.visible = me.hp > 0 && !scoped;
    gunBody.material.color.setHex(s.color);
    const zScale = w.id === "awm" ? 1.55 : s.type === "pistol" ? 0.65 : 1.15;
    gunBody.scale.set(1, s.type === "pistol" ? 0.85 : 1, zScale);
    muzzleFlash.position.z = -0.36 * zScale - 0.1;
    scopeMesh.visible = s.scope > 1;
  }

  // Mô hình nhân vật nâng cấp: áo giáp, mũ bảo hộ, kính chiến thuật, chân tay, súng
  function model(k) {
    if (models[k]) return models[k];
    const g = new T.Group(), color = SLOT_META[k.slice(1)].hex;
    const torso = box(0.76, 0.92, 0.42, color, 0, 1.04, 0, g);
    box(0.82, 0.56, 0.48, 0x1e293b, 0, 1.06, 0, g); // Áo giáp chiến thuật
    const head = box(0.46, 0.46, 0.46, 0xf1c9a5, 0, 1.78, 0, g);
    box(0.52, 0.22, 0.52, color, 0, 1.98, 0, g); // Mũ bảo hộ
    box(0.42, 0.11, 0.08, 0x0f172a, 0, 1.80, -0.23, g); // Kính chiến thuật
    const legL = box(0.24, 0.62, 0.28, 0x1f2937, -0.19, 0.31, 0, g);
    const legR = box(0.24, 0.62, 0.28, 0x1f2937, 0.19, 0.31, 0, g);
    box(0.18, 0.54, 0.18, color, -0.46, 1.16, 0, g); // Tay trái
    box(0.18, 0.54, 0.18, color, 0.46, 1.16, -0.12, g); // Tay phải
    box(0.12, 0.14, 0.92, 0x111827, 0.34, 1.24, -0.48, g); // Súng
    const parts = [torso, head];
    parts.forEach((p, i) => (p.userData = { k, head: i === 1 }));
    scene.add(g);
    return (models[k] = { g, parts, legL, legR });
  }

  const newGun = (id) => ({ id, ammo: GUNS[id].mag, res: GUNS[id].res });

  function spawn(first) {
    let c = state.participants[myKey].corner;
    if (!first) {
      const foes = Object.entries(state.players || {}).filter(([k, p]) => k !== myKey && !mate(k) && p.hp > 0);
      const score = ([x, z]) => Math.min(120, ...foes.map(([, p]) => Math.hypot(p.x - x, p.z - z))) + Math.random() * 6;
      c = CORNERS.map(score).indexOf(Math.max(...CORNERS.map(score)));
    }
    const [x, z] = CORNERS[c];
    me = {
      x, y: 0, z, vy: 0, yaw: Math.atan2(-x, -z), pitch: 0, hp: 100, ar: 0, inv: serverNow() + 2000,
      guns: [null, null, newGun("glock")],
      items: { grenade: 2, smoke: 2, medkit: 1 },
      cur: 2, reload: 0, healEnd: 0, respawn: 0,
    };
    scoped = false;
    setScope(false);
    updateGunModel();
    save({ x, y: 0, z, yaw: me.yaw, hp: 100 });
  }

  function setScope(on) {
    const w = me?.guns[me.cur];
    const z = w ? GUNS[w.id].scope : 1;
    scoped = on && z > 1 && me?.hp > 0;
    camera.fov = scoped ? (z === 8 ? 14 : 40) : 75;
    camera.updateProjectionMatrix();
    scopeEl.classList.toggle("on", scoped);
    scopeTag.textContent = scoped ? `x${z}` : "";
    cross.style.display = scoped ? "none" : "block";
    if (gunGroup) gunGroup.visible = !scoped && me?.hp > 0;
  }

  function selectSlot(i) {
    if (!alive()) return;
    if (i < 3) {
      if (!me.guns[i]) return;
      me.cur = i; me.reload = 0; me.healEnd = 0;
      healEl.style.display = "none";
      setScope(false);
      updateGunModel();
    } else if (i === 3) throwUtility("grenade");
    else if (i === 4) throwUtility("smoke");
    else if (i === 5) useMedkit();
  }

  function spawnTracer(from, to) {
    const geo = new T.BufferGeometry().setFromPoints([from, to]);
    const mat = new T.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.9 });
    const line = new T.Line(geo, mat);
    scene.add(line);
    tracers.push({ line, life: 0.08 });
  }

  function shoot() {
    if (!alive() || me.healEnd) return;
    const w = me.guns[me.cur];
    if (!w) return;
    const s = GUNS[w.id], now = performance.now();
    if (me.reload || now - lastShot < s.rate) return;
    if (!w.ammo) return reload();
    lastShot = now;
    w.ammo--;
    me.inv = 0;
    recoilPitch += s.recoil * (scoped ? 0.55 : 1);
    recoilKick = 0.14;
    muzzleTimer = 0.05;
    send({ t: "shot", w: w.id });

    const targets = [...walls], dmg = {};
    Object.entries(models).forEach(([k, m]) => k !== myKey && !mate(k) && state.players[k]?.hp > 0 && targets.push(...m.parts));
    camera.updateMatrixWorld();
    const spr = scoped ? s.spr * 0.25 : s.spr;
    const startPt = camera.position.clone().add(new T.Vector3(0.2, -0.18, -0.5).applyQuaternion(camera.quaternion));
    for (let i = 0; i < s.pel; i++) {
      ray.setFromCamera(new T.Vector2((Math.random() - 0.5) * spr, (Math.random() - 0.5) * spr), camera);
      const hit = ray.intersectObjects(targets, false)[0];
      const endPt = hit ? hit.point : ray.ray.at(80, new T.Vector3());
      if (i === 0 || s.pel <= 2) spawnTracer(startPt, endPt);
      const u = hit?.object.userData;
      if (u?.k) dmg[u.k] = (dmg[u.k] || 0) + s.dmg * (u.head ? 2 : 1);
    }
    if (Object.keys(dmg).length) {
      hitTimer = 0.15;
      Object.entries(dmg).forEach(([to, d]) => { send({ t: "hit", to, dmg: d }); tone(1600, 0.07, 0.08); });
    }
    tone(w.id === "awm" ? 240 : w.id === "spas12" ? 160 : 420, 0.1, 0.06, "sawtooth");
  }

  function reload() {
    if (!alive() || me.reload) return;
    const w = me.guns[me.cur];
    if (w && w.ammo < GUNS[w.id].mag && w.res > 0) {
      setScope(false);
      me.reload = performance.now() + 1400;
    }
  }
  const jump = () => { if (alive() && me.y === 0) me.vy = 7.6; };

  function throwUtility(kind) {
    if (!alive() || me.items[kind] <= 0) return;
    me.items[kind]--;
    const dir = new T.Vector3(0, 0, -1).applyEuler(camera.rotation);
    const tx = Math.max(-HALF + 2, Math.min(HALF - 2, me.x + dir.x * 18));
    const tz = Math.max(-HALF + 2, Math.min(HALF - 2, me.z + dir.z * 18));
    send({ t: kind, x: Math.round(tx * 10) / 10, z: Math.round(tz * 10) / 10 });
    tone(kind === "grenade" ? 300 : 500, 0.15, 0.08, "triangle");
  }

  function useMedkit() {
    if (!alive() || me.items.medkit <= 0 || me.hp >= 100 || me.healEnd) return;
    setScope(false);
    me.healEnd = performance.now() + 2500;
    healEl.style.display = "block";
  }

  function spawnFx(type, x, z) {
    const geo = type === "grenade" ? new T.SphereGeometry(5.5, 14, 10) : new T.SphereGeometry(6.2, 14, 10);
    const mat = new T.MeshBasicMaterial({
      color: type === "grenade" ? 0xf97316 : 0xcbd5e1,
      transparent: true, opacity: type === "grenade" ? 0.65 : 0.76, depthWrite: false,
    });
    const m = new T.Mesh(geo, mat);
    m.position.set(x, type === "grenade" ? 1.5 : 2.8, z);
    scene.add(m);
    fxList.push({ m, life: type === "grenade" ? 0.65 : 8, max: type === "grenade" ? 0.65 : 8 });
  }

  function damage(d, by) {
    if (!alive() || me.inv > serverNow()) return;
    const soak = Math.min(me.ar, d);
    me.ar -= soak;
    me.hp = Math.max(0, me.hp - (d - soak));
    dmgFlash = 0.25;
    save({ hp: me.hp });
    tone(190, 0.14, 0.09);
    if (me.hp > 0) return;
    setScope(false);
    healEl.style.display = "none";
    runTransaction(ref(db, `${path}/players/${myKey}/d`), (n) => (n || 0) + 1);
    if (by) runTransaction(ref(db, `${path}/players/${by}/k`), (n) => (n || 0) + 1);
    send({ t: "die" });
    if (state.mode !== "survival") me.respawn = performance.now() + (state.mode === "timed" ? 500 : 2000);
  }

  function openChest(i) {
    const c = CHESTS[i], once = state.mode === "survival" && i === CHESTS.length - 1;
    runTransaction(ref(db, `${path}/chests/c${i}`), (t) =>
      t > serverNow() ? undefined : serverNow() + (once ? 1e9 : c.cd * 1000)
    ).then((r) => {
      if (!r.committed || !alive()) return;
      const gId = c.guns[Math.floor(Math.random() * c.guns.length)];
      const itId = c.items[Math.floor(Math.random() * c.items.length)];
      push(ref(db, `${path}/drops`), { kind: "gun", id: gId, x: c.x + (Math.random() - 0.5) * 2, z: c.z + 1.8 });
      push(ref(db, `${path}/drops`), { kind: "item", id: itId, x: c.x + (Math.random() - 0.5) * 2, z: c.z - 1.8 });
      me.ar = Math.min(50, me.ar + 20);
      tone(900, 0.25, 0.08, "triangle");
    });
  }

  function pickupDrop() {
    if (!alive() || !activeDrop) return;
    const { key, d } = activeDrop;
    runTransaction(ref(db, `${path}/drops/${key}`), (cur) => (cur ? null : undefined)).then((r) => {
      if (!r.committed || !me) return;
      if (d.kind === "item") {
        me.items[d.id] = (me.items[d.id] || 0) + 1;
      } else {
        const emptyIdx = me.guns[0] === null ? 0 : me.guns[1] === null ? 1 : -1;
        if (emptyIdx >= 0) {
          me.guns[emptyIdx] = newGun(d.id);
          me.cur = emptyIdx;
        } else {
          const targetIdx = me.cur < 2 ? me.cur : 0;
          const old = me.guns[targetIdx];
          if (old) push(ref(db, `${path}/drops`), { kind: "gun", id: old.id, x: me.x, z: me.z });
          me.guns[targetIdx] = newGun(d.id);
          me.cur = targetIdx;
        }
        me.reload = 0;
        setScope(false);
        updateGunModel();
      }
      tone(1100, 0.1, 0.07, "triangle");
    });
  }

  const nearChest = () => CHESTS.findIndex((c, i) => chests[i].visible && Math.hypot(me.x - c.x, me.z - c.z) < 2.2);
  const blocked = (x, z) => WALLS.some(([wx, wz, w, d]) => Math.abs(x - wx) < w / 2 + 0.45 && Math.abs(z - wz) < d / 2 + 0.45);

  function stepSelf(dt, now) {
    if (me.respawn && now > me.respawn && live()) return spawn(false);
    if (!alive()) return;
    if (me.healEnd && now >= me.healEnd) {
      me.healEnd = 0; healEl.style.display = "none";
      me.items.medkit--; me.hp = Math.min(100, me.hp + 60);
      save({ hp: me.hp }); tone(750, 0.25, 0.08, "sine");
    }
    const ix = move.x + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const iz = move.z + (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
    const moving = Math.hypot(ix, iz) > 0.08;
    const speedBase = me.healEnd ? 3 : keys.ShiftLeft ? 9.8 : 6.6;
    const sp = speedBase * dt / Math.max(1, Math.hypot(ix, iz));
    const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
    const nx = me.x + (ix * cos + iz * sin) * sp, nz = me.z + (iz * cos - ix * sin) * sp;
    if (!blocked(nx, me.z)) me.x = nx;
    if (!blocked(me.x, nz)) me.z = nz;
    if (moving && me.y === 0) walkBob += dt * (keys.ShiftLeft ? 13 : 9);

    me.vy -= 21 * dt;
    me.y = Math.max(0, me.y + me.vy * dt);
    if (!me.y) me.vy = 0;

    if (me.reload && now > me.reload) {
      const w = me.guns[me.cur], n = Math.min(GUNS[w.id].mag - w.ammo, w.res);
      w.ammo += n; w.res -= n; me.reload = 0;
    }
    recoilPitch *= Math.pow(0.001, dt);
    recoilKick *= Math.pow(0.0005, dt);
    if (muzzleTimer > 0) { muzzleTimer -= dt; muzzleFlash.visible = !scoped; } else muzzleFlash.visible = false;
    if (firing) shoot();

    const ci = nearChest();
    nearC = ci < 0 ? 0 : nearC + dt;
    if (nearC > 0.6) { nearC = 0; openChest(ci); }

    let best = null, bestD = 2.5;
    Object.entries(state.drops || {}).forEach(([k, d]) => {
      const dist = Math.hypot(me.x - d.x, me.z - d.z);
      if (dist < bestD) { bestD = dist; best = { key: k, d }; }
    });
    activeDrop = best;
    if (best) {
      const name = best.d.kind === "gun" ? GUNS[best.d.id].n : ITEMS[best.d.id].n;
      pickupEl.innerHTML = `${ICONS[best.d.id] || ""}<span>Nhặt ${name}</span>`;
      pickupEl.classList.add("on");
    } else pickupEl.classList.remove("on");

    if (now - lastSend > 66) {
      lastSend = now;
      const r = (v) => Math.round(v * 100) / 100;
      save({ x: r(me.x), y: r(me.y), z: r(me.z), yaw: r(me.yaw) });
    }
  }

  const radius = () => Math.max(8, 84 - Math.max(0, (serverNow() - state.start) / 1000 - 90) * 0.85);
  let zoneClock = 0;

  function drawRadar() {
    if (!me || !state) return;
    const g = radarCtx, S = 96, C = S / 2, sc = S / (HALF * 2.15);
    g.clearRect(0, 0, S, S);
    g.fillStyle = "rgba(15,23,42,0.75)";
    g.fillRect(0, 0, S, S);

    // Đường phố chính
    g.fillStyle = "rgba(148,163,184,0.28)";
    g.fillRect(0, C - 4, S, 8);
    g.fillRect(C - 4, 0, 8, S);

    // Vòng độc (Survival)
    if (state.mode === "survival") {
      g.strokeStyle = "#84cc16";
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(C, C, radius() * sc, 0, Math.PI * 2);
      g.stroke();
    }

    // Rương còn mở được
    CHESTS.forEach((c, i) => {
      if (!chests[i]?.visible) return;
      g.fillStyle = i === CHESTS.length - 1 ? "#facc15" : "#38bdf8";
      g.fillRect(C + c.x * sc - 2, C + c.z * sc - 2, 4, 4);
    });

    // Đồng đội (Đấu đội)
    Object.entries(state.players || {}).forEach(([k, p]) => {
      if (k === myKey || p.hp <= 0 || !mate(k)) return;
      g.fillStyle = "#22c55e";
      g.beginPath(); g.arc(C + p.x * sc, C + p.z * sc, 3, 0, Math.PI * 2); g.fill();
    });

    // Bản thân + hướng nhìn
    const px = C + me.x * sc, py = C + me.z * sc;
    g.strokeStyle = "#facc15"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(px, py);
    g.lineTo(px - Math.sin(me.yaw) * 10, py - Math.cos(me.yaw) * 10);
    g.stroke();
    g.fillStyle = "#fff";
    g.beginPath(); g.arc(px, py, 3, 0, Math.PI * 2); g.fill();
  }

  function syncDrops() {
    const cur = state.drops || {};
    Object.keys(drops).forEach((k) => { if (!cur[k]) { scene.remove(drops[k]); delete drops[k]; } });
    Object.entries(cur).forEach(([k, d]) => {
      if (drops[k]) return;
      const col = d.kind === "gun" ? GUNS[d.id].color : 0x22c55e;
      const m = box(0.7, 0.28, 0.36, col, d.x, 0.4, d.z);
      drops[k] = m;
    });
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (w > 0 && h > 0 && (w !== lastW || h !== lastH)) {
      lastW = w;
      lastH = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    if (!state?.players || !me) return renderer.render(scene, camera);
    stepSelf(dt, now);

    zone.visible = state.mode === "survival";
    zone.scale.set(radius(), 1, radius());
    zoneClock += dt;
    if (zone.visible && zoneClock > 1) {
      zoneClock = 0;
      if (Math.hypot(me.x, me.z) > radius()) { me.inv = 0; damage(8); }
    }

    Object.entries(state.players).forEach(([k, p]) => {
      const m = model(k);
      m.g.visible = k !== myKey && p.hp > 0;
      m.g.position.lerp(new T.Vector3(p.x, p.y, p.z), Math.min(1, dt * 15));
      m.g.rotation.y = p.yaw;
    });
    chests.forEach((m, i) => (m.visible = !(state.chests?.[`c${i}`] > serverNow())));
    Object.values(drops).forEach((m) => (m.rotation.y += dt * 1.8));
    for (let i = fxList.length - 1; i >= 0; i--) {
      const fx = fxList[i]; fx.life -= dt;
      fx.m.material.opacity = Math.max(0, (fx.life / fx.max) * 0.72);
      if (fx.life <= 0) { scene.remove(fx.m); fxList.splice(i, 1); }
    }
    for (let i = tracers.length - 1; i >= 0; i--) {
      const tr = tracers[i]; tr.life -= dt;
      if (tr.life <= 0) { scene.remove(tr.line); tr.line.geometry.dispose(); tracers.splice(i, 1); }
    }

    const spectate = me.hp <= 0 && Object.entries(state.players).find(([k, p]) => k !== myKey && p.hp > 0);
    const eye = spectate ? spectate[1] : me;
    const bobY = spectate ? 0 : Math.sin(walkBob) * 0.04;
    camera.position.set(eye.x, eye.y + 1.7 + bobY, eye.z);
    camera.rotation.set(spectate ? 0 : Math.min(1.4, Math.max(-1.4, me.pitch + recoilPitch)), eye.yaw, 0);
    if (spectate) models[spectate[0]].g.visible = false;
    gunGroup.position.set(0.28, -0.26 + Math.abs(bobY) * 0.6, -0.55 + recoilKick);

    if (hitTimer > 0) { hitTimer -= dt; cross.classList.add("hit"); } else cross.classList.remove("hit");
    const sprScale = 1 + recoilKick * 8;
    cross.style.transform = `translate(-50%,-50%) scale(${sprScale.toFixed(2)})`;
    if (dmgFlash > 0) { dmgFlash -= dt; dmgEl.style.boxShadow = `inset 0 0 90px rgba(239,68,68,${(dmgFlash * 2.2).toFixed(2)})`; }
    else dmgEl.style.boxShadow = "none";

    renderer.render(scene, camera);
    drawRadar();
    hud();
  }

  function hud() {
    const left = Math.max(0, 180 - Math.floor((serverNow() - state.start) / 1000));
    const wait = Math.ceil((state.start - serverNow()) / 1000);
    const scores = Object.entries(state.players)
      .map(([k, p]) => `${state.participants[k]?.name}: ${p.k || 0}/${p.d || 0}`).join("\n");
    const head = wait > 0 ? `Bắt đầu sau ${wait}` : (state.mode === "timed" || state.mode === "team")
      ? (left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "HIỆP PHỤ") : MODES[state.mode][0];
    $('[data-h="top"]').textContent = `${head}\n${scores}`;
    $('[data-h="hp"]').textContent = me.hp > 0 ? `❤ ${me.hp}  🛡 ${me.ar}` : "BỊ HẠ";

    const slots = [0, 1, 2].map((i) => {
      const g = me.guns[i];
      const label = g ? `${GUNS[g.id].n}` : i < 2 ? "Súng chính" : "Súng lục";
      const sub = g ? (me.reload && me.cur === i ? "Nạp..." : `${g.ammo}/${g.res === Infinity ? "∞" : g.res}`) : "Trống";
      return `<div class="fps-slot ${me.cur === i ? "on" : ""} ${!g ? "empty" : ""}" data-slot="${i}">
        ${g ? ICONS[g.id] : ""}<span>${label}</span><small>${sub}</small></div>`;
    });
    [["grenade", 3], ["smoke", 4], ["medkit", 5]].forEach(([id, i]) => {
      const qty = me.items[id] || 0;
      slots.push(`<div class="fps-slot ${qty === 0 ? "empty" : ""}" data-slot="${i}" style="color:${ITEMS[id].color}">
        ${ICONS[id]}<span>${ITEMS[id].n}</span><small>x${qty}</small></div>`);
    });
    const nextHotbar = slots.join("");
    if (nextHotbar !== hotbarHtml) {
      hotbarHtml = nextHotbar;
      hotbarEl.innerHTML = nextHotbar;
    }
  }

  function showMenu() {
    let html = "";
    if (state.phase === "setup") {
      html = `<h2>Dead Zone: Đô Thị Hoang</h2><div>PC: WASD · Chuột trái bắn · Chuột phải ngắm · 1–6 trang bị · E mở/nhặt</div>` +
        Object.entries(MODES).map(([id, [n, d]]) =>
          `<button class="fps-btn ${state.mode === id ? "on" : ""}" data-mode="${id}">${n}<br><small>${d}</small></button>`).join("") +
        (isHost() ? `<button class="fps-btn on" data-act="start">BẮT ĐẦU</button><button class="fps-btn" data-act="lobby">Về sảnh</button>` : `<div>Chờ chủ phòng...</div>`);
    } else if (state.phase === "ended") {
      html = `<h2>🏆 ${escapeHtml(state.result)}</h2>` +
        (isHost() ? `<button class="fps-btn on" data-act="again">Chơi lại</button><button class="fps-btn" data-act="lobby">Về sảnh</button>` : `<div>Chờ chủ phòng...</div>`);
    }
    if (html !== menuHtml) { menuHtml = html; menu.innerHTML = html; }
    menu.style.display = html ? "flex" : "none";
    if (html && document.pointerLockElement) document.exitPointerLock();
  }

  function start() {
    lockLandscape();
    const corners = [0, 1, 2, 3].sort(() => Math.random() - 0.5), participants = {}, players = {};
    Object.entries(ctx.getSlots()).filter(([, p]) => p).forEach(([i, p], n) => {
      const [x, z] = CORNERS[corners[n]];
      participants[`s${i}`] = { name: p.name, pid: p.pid, corner: corners[n] };
      players[`s${i}`] = { x, y: 0, z, yaw: 0, hp: 100, k: 0, d: 0 };
    });
    const ids = Object.keys(participants);
    if (ids.length < 2) return ctx.showToast("Cần ít nhất 2 người!", "warn");
    if (state.mode === "team" && new Set(ids.map(team)).size < 2) return ctx.showToast("Mỗi đội cần ít nhất 1 người.", "warn");
    update(ref(db, path), { phase: "playing", participants, players, chests: null, drops: null, events: null, result: null,
      roundId: Date.now(), start: serverNow() + 3000 });
  }

  function sync() {
    if (dead || !T || !state) return;
    if (state.phase === "playing" && state.participants?.[myKey]?.pid === ctx.myPid && round !== state.roundId) {
      round = state.roundId; seen.clear(); spawn(true); lockLandscape();
    }
    showMenu();
    syncDrops();
    Object.entries(state.events || {}).forEach(([id, e]) => {
      if (seen.has(id)) return;
      seen.add(id);
      if (serverNow() - e.ts > 3500) return;
      if (e.t === "hit" && e.to === myKey) damage(e.dmg, e.s);
      if (e.t === "grenade") {
        spawnFx("grenade", e.x, e.z);
        tone(120, 0.35, 0.14, "sawtooth");
        if (me && Math.hypot(me.x - e.x, me.z - e.z) < 5.5) damage(Math.round(75 * (1 - Math.hypot(me.x - e.x, me.z - e.z) / 5.5)), e.s);
      }
      if (e.t === "smoke") spawnFx("smoke", e.x, e.z);
      if (e.t === "die" && e.s !== myKey && bo5() && alive()) spawn(false);
    });
  }

  const hostTimer = setInterval(() => {
    if (!isHost() || !live()) return;
    const slots = ctx.getSlots(), mode = state.mode, all = Object.entries(state.players || {});
    const here = all.filter(([k, p]) => !p.left && slots[k.slice(1)]?.pid === state.participants[k]?.pid);
    const over = serverNow() - state.start >= 180000;
    const name = (k) => state.participants[k].name;
    let result = null;
    if (here.length < 2) result = here[0] ? `${name(here[0][0])} thắng!` : "Trận đấu kết thúc";
    else if (mode === "survival") {
      const up = here.filter(([, p]) => p.hp > 0);
      if (up.length < 2) result = up[0] ? `${name(up[0][0])} sống sót cuối cùng!` : "Hòa!";
    } else if (mode === "team") {
      if (new Set(here.map(([k]) => team(k))).size < 2) result = `Đội ${team(here[0][0]) ? 1 : 2} thắng!`;
      const sum = [0, 0];
      all.forEach(([k, p]) => (sum[team(k)] += p.k || 0));
      if (!result && sum[0] !== sum[1] && (over || Math.max(...sum) >= 20)) result = `Đội ${sum[1] > sum[0] ? 1 : 2} thắng ${Math.max(...sum)}–${Math.min(...sum)}`;
    } else {
      const [[k1, a], [, b]] = [...here].sort(([, x], [, y]) => (y.k || 0) - (x.k || 0) || (x.d || 0) - (y.d || 0));
      const lead = (a.k || 0) > (b.k || 0) || (a.d || 0) < (b.d || 0);
      if (mode === "timed" ? over && lead : (a.k || 0) >= (bo5() ? 3 : 10)) result = `${name(k1)} thắng!`;
    }
    if (result) update(ref(db, path), { phase: "ended", result });
  }, 500);

  function onCanvasDown(e) {
    if (e.pointerType === "mouse") {
      if (!document.pointerLockElement) renderer.domElement.requestPointerLock();
      else if (e.button === 0) { firing = true; shoot(); }
      else if (e.button === 2) setScope(!scoped);
    } else if (e.offsetX > wrap.clientWidth * 0.35 && lookId === null) {
      lookId = e.pointerId; lookX = e.clientX; lookY = e.clientY;
    }
  }
  joyEl.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    if (joyId !== null) return;
    const r = joyEl.getBoundingClientRect();
    joyId = e.pointerId; joyCx = r.left + r.width / 2; joyCy = r.top + r.height / 2;
  });
  function onPointerMove(e) {
    if (e.pointerId === joyId) {
      const dx = Math.max(-36, Math.min(36, e.clientX - joyCx)), dy = Math.max(-36, Math.min(36, e.clientY - joyCy));
      move.x = dx / 36; move.z = dy / 36;
      joyKnob.style.transform = `translate(${dx}px,${dy}px)`;
    } else if (e.pointerId === lookId && me) {
      const s = scoped ? 0.0022 : 0.0055;
      me.yaw -= (e.clientX - lookX) * s;
      me.pitch = Math.max(-1.35, Math.min(1.35, me.pitch - (e.clientY - lookY) * s));
      lookX = e.clientX; lookY = e.clientY;
    }
  }
  function onUp(e) {
    if (e.pointerId === joyId) { joyId = null; move.x = move.z = 0; joyKnob.style.transform = ""; }
    if (e.pointerId === lookId) lookId = null;
    if (e.pointerId === fireId) { fireId = null; firing = false; }
    if (e.pointerType === "mouse" && e.button === 0) firing = false;
  }
  const onMouse = (e) => {
    if (!document.pointerLockElement || !me) return;
    const s = scoped ? 0.0009 : 0.0022;
    me.yaw -= e.movementX * s;
    me.pitch = Math.max(-1.35, Math.min(1.35, me.pitch - e.movementY * s));
  };
  const onCtx = (e) => e.preventDefault();
  const onKey = (e) => {
    if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
    keys[e.code] = e.type === "keydown";
    if (e.type !== "keydown" || !me || state?.phase !== "playing") return;
    if (e.code === "Space") { e.preventDefault(); jump(); }
    if (e.code === "KeyR") reload();
    if (e.code === "KeyE" && alive()) { if (activeDrop) pickupDrop(); else if (nearChest() >= 0) openChest(nearChest()); }
    if (e.code.startsWith("Digit")) { const n = +e.code[5] - 1; if (n >= 0 && n <= 5) selectSlot(n); }
  };

  hotbarEl.addEventListener("pointerdown", (e) => {
    const sl = e.target.closest("[data-slot]");
    if (sl) { e.stopPropagation(); selectSlot(+sl.dataset.slot); }
  });
  pickupEl.addEventListener("pointerdown", (e) => { e.stopPropagation(); pickupDrop(); });
  rotateEl.addEventListener("click", (e) => {
    const btn = e.target.closest('[data-act="rotate"]');
    if (btn) lockLandscape();
  });
  wrap.addEventListener("pointerdown", (e) => {
    const btn = e.target.closest("[data-t]");
    if (!btn) return;
    const a = btn.dataset.t;
    e.stopPropagation();
    if (a === "fire") { fireId = e.pointerId; firing = true; shoot(); }
    if (a === "jump") jump();
    if (a === "reload") reload();
    if (a === "scope") setScope(!scoped);
  });
  menu.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !isHost()) return;
    if (b.dataset.mode && state.phase === "setup") update(ref(db, path), { mode: b.dataset.mode });
    if (b.dataset.act === "start") start();
    if (b.dataset.act === "again") update(ref(db, path), { phase: "setup" });
    if (b.dataset.act === "lobby") ctx.onBackToLobby();
  });

  const listeners = [["keydown", onKey], ["keyup", onKey], ["mousemove", onMouse], ["pointermove", onPointerMove],
    ["pointerup", onUp], ["pointercancel", onUp], ["contextmenu", onCtx],
    ["resize", updateRotatePrompt], ["orientationchange", updateRotatePrompt]];
  listeners.forEach(([n, f]) => window.addEventListener(n, f));

  import("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js").then((mod) => {
    if (dead) return;
    T = mod; init();
    unsub = onValue(ref(db, path), (snap) => { state = snap.val(); sync(); });
    raf = requestAnimationFrame(frame);
  }).catch(() => (menu.textContent = "Không tải được thư viện 3D. Kiểm tra mạng rồi thử lại."));

  return {
    updateRoom() { sync(); },
    destroy() {
      dead = true; unsub?.(); clearInterval(hostTimer); cancelAnimationFrame(raf);
      listeners.forEach(([n, f]) => window.removeEventListener(n, f));
      if (document.pointerLockElement) document.exitPointerLock();
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      renderer?.dispose(); renderer?.forceContextLoss(); ac?.close();
    },
  };
}
