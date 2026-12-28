/**
 * games/fps/fps.js — Dead Zone: Đô Thị Hoang
 * Bản nâng cấp: Di chuyển mượt (gia tốc/giảm tốc), mặc định đi bộ + nút Chạy,
 * thêm bãi cỏ xanh, sửa lỗi dịch chuyển vị trí khi hạ đối thủ & tối ưu đồng bộ góc quay.
 */
import { db, ref, push, update, onValue, runTransaction, serverNow, SLOT_META, escapeHtml }
  from "../../js/firebase-config.js";

const THREE_CDNS = [
  "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js",
  "https://unpkg.com/three@0.160.0/build/three.module.js",
  "https://esm.sh/three@0.160.0",
];

const MODES = {
  solo: ["Đấu Solo", "2 người: BO5 · 3–4 người: 10 mạng"],
  team: ["Đấu Đội", "Ô 1+3 đấu Ô 2+4 · 20 điểm / 3 phút"],
  timed: ["Tử Chiến", "3 phút · hồi sinh nhanh · khiên 2s"],
  survival: ["Sinh Tồn", "1 mạng · vòng độc thu sau 90s"],
};

const GUNS = {
  glock:  { n: "Glock-18", dmg: 18, rate: 245, mag: 15, res: Infinity, pel: 1, spr: 0.011, recoil: 0.017, scope: 1, type: "pistol", color: 0x3f4752 },
  mp5:    { n: "MP5",      dmg: 14, rate: 80,  mag: 30, res: 120,      pel: 1, spr: 0.026, recoil: 0.012, scope: 1, type: "main",   color: 0x2c333d },
  spas12: { n: "SPAS-12",  dmg: 13, rate: 740, mag: 7,  res: 28,       pel: 8, spr: 0.075, recoil: 0.050, scope: 1, type: "main",   color: 0x4b5563 },
  ak47:   { n: "AK-47",    dmg: 28, rate: 110, mag: 30, res: 120,      pel: 1, spr: 0.022, recoil: 0.028, scope: 1, type: "main",   color: 0x6b3a1e },
  m4a1:   { n: "M4A1",     dmg: 23, rate: 90,  mag: 30, res: 120,      pel: 1, spr: 0.015, recoil: 0.018, scope: 2, type: "main",   color: 0x30363d },
  scarh:  { n: "SCAR-H",   dmg: 32, rate: 130, mag: 25, res: 100,      pel: 1, spr: 0.013, recoil: 0.024, scope: 2, type: "main",   color: 0x9c6e37 },
  m249:   { n: "M249",     dmg: 24, rate: 98,  mag: 75, res: 150,      pel: 1, spr: 0.031, recoil: 0.022, scope: 1, type: "main",   color: 0x4a5d32 },
  awm:    { n: "AWM",      dmg: 96, rate: 1280,mag: 5,  res: 20,       pel: 1, spr: 0.001, recoil: 0.068, scope: 8, type: "main",   color: 0x354f3a },
};

const ITEMS = {
  grenade: { n: "Lựu đạn", color: "#ef4444", hex: 0xef4444 },
  smoke:   { n: "Bom khói", color: "#94a3b8", hex: 0x94a3b8 },
  medkit:  { n: "Cứu thương", color: "#22c55e", hex: 0x22c55e },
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
  ...[[-38, -38], [38, -38], [-38, 38], [38, 38]].map(([x, z]) => ({
    x, z, cd: 22, color: 0x9aa3ad, accent: 0x38bdf8, guns: ["mp5", "spas12"], items: ["grenade", "medkit"],
  })),
  ...[[0, -38], [0, 38], [-38, 0], [38, 0]].map(([x, z]) => ({
    x, z, cd: 30, color: 0x3b82f6, accent: 0x22d3ee, guns: ["ak47", "m4a1", "scarh"], items: ["grenade", "smoke", "medkit"],
  })),
  { x: 0, z: 0, cd: 40, color: 0xf59e0b, accent: 0xfde047, guns: ["awm", "m249", "scarh"], items: ["grenade", "smoke", "medkit"] },
];

// [x, z, rộng, sâu, cao, màu, loại: "wall"|"container"|"crate"|"car"]
const WALLS = [
  // Tường bao quanh 120x120
  [0, -HALF, 122, 1.8, 7.2, 0x56595c, "wall"], [0, HALF, 122, 1.8, 7.2, 0x56595c, "wall"],
  [-HALF, 0, 1.8, 122, 7.2, 0x56595c, "wall"], [HALF, 0, 1.8, 122, 7.2, 0x56595c, "wall"],
  // Quảng trường trung tâm (4 góc che chắn)
  [-12, -12, 8, 1.6, 3.2, 0x7d766d, "wall"], [12, 12, 8, 1.6, 3.2, 0x7d766d, "wall"],
  [-12, 12, 1.6, 8, 3.2, 0x7d766d, "wall"], [12, -12, 1.6, 8, 3.2, 0x7d766d, "wall"],
  // Xe bỏ hoang che chắn chéo
  [-18, -16, 2.6, 5.2, 1.5, 0x8f2c24, "car"], [18, 16, 2.6, 5.2, 1.5, 0x3b4856, "car"],
  // Container & tòa nhà 4 góc
  [-28, -26, 12, 4.2, 4.2, 0xa84820, "container"], [-34, -14, 4.2, 12, 4.2, 0x2c527a, "container"],
  [28, -28, 13, 13, 9, 0x6b6761, "wall"],
  [-26, 28, 14, 4.2, 4.2, 0x996528, "container"],
  [28, 28, 16, 6, 5.5, 0x5b5752, "wall"], [34, 14, 4.2, 10, 4.0, 0x24626e, "container"],
  // Nhà nhỏ khu mở rộng
  [-46, -24, 9, 8, 6.5, 0x6a7178, "wall"], [46, -24, 8, 10, 6.5, 0x5f6266, "wall"],
  [-46, 24, 10, 8, 6.5, 0x635f59, "wall"], [46, 24, 9, 9, 6.5, 0x545d66, "wall"],
  // Vật che chắn trên đường chính
  [0, -22, 9, 2.2, 2.4, 0x8f887d, "wall"], [0, 22, 9, 2.2, 2.4, 0x8f887d, "wall"],
  [-22, 0, 2.2, 9, 2.4, 0x8f887d, "wall"], [22, 0, 2.2, 9, 2.4, 0x8f887d, "wall"],
  [-46, 0, 4.5, 11, 3.6, 0x5a6066, "container"], [46, 0, 4.5, 11, 3.6, 0x5a6066, "container"],
  [0, -46, 11, 3.5, 3.6, 0x5a6066, "container"], [0, 46, 11, 3.5, 3.6, 0x5a6066, "container"],
  // Thùng gỗ rải rác
  [-16, -32, 2.4, 2.4, 2.2, 0x8c5a2b, "crate"], [16, -32, 2.4, 2.4, 2.2, 0x8c5a2b, "crate"],
  [-16, 32, 2.4, 2.4, 2.2, 0x8c5a2b, "crate"], [16, 32, 2.4, 2.4, 2.2, 0x8c5a2b, "crate"],
  [-32, -38, 2.4, 2.4, 2.2, 0x8c5a2b, "crate"], [32, 38, 2.4, 2.4, 2.2, 0x8c5a2b, "crate"],
];

const CSS = `
.fps-wrap{position:relative;height:min(82dvh,760px);height:min(82vh,760px);min-height:280px;border-radius:14px;overflow:hidden;background:#1a1c1e;color:#fff;touch-action:none;user-select:none;-webkit-user-select:none;font-family:system-ui,-apple-system,sans-serif}
@supports(height:100dvh){.fps-wrap{height:min(82dvh,760px)}}
.fps-wrap:fullscreen,.fps-wrap:-webkit-full-screen{height:100dvh!important;width:100vw!important;border-radius:0;max-height:none}
.fps-wrap canvas.fps-gl{position:absolute;inset:0;width:100%!important;height:100%!important;display:block;z-index:0}

.fps-hud-top{position:absolute;top:10px;left:10px;background:rgba(15,18,22,.72);backdrop-filter:blur(6px);border:1px solid rgba(245,158,11,.28);border-radius:10px;padding:6px 10px;font-size:12px;line-height:1.35;pointer-events:none;box-shadow:0 4px 14px rgba(0,0,0,.4);z-index:5;min-width:128px;max-width:44vw}
.fps-head-row{display:flex;align-items:center;justify-content:space-between;gap:10px;font-weight:800;color:#fbbf24;font-size:12px;margin-bottom:3px;border-bottom:1px solid rgba(148,163,184,.2);padding-bottom:2px;letter-spacing:.3px}
.fps-scores{display:flex;flex-direction:column;gap:2px}
.fps-sc-row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:700;font-size:11px;color:#e2e8f0}
.fps-sc-name{display:flex;align-items:center;gap:5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:110px}
.fps-dot{width:7px;height:7px;border-radius:50%;flex:none;box-shadow:0 0 4px currentColor}
.fps-sc-kd{font-variant-numeric:tabular-nums;color:#cbd5e1}
.fps-sc-row.me .fps-sc-name{color:#fde047}

.fps-feed{position:absolute;top:10px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:3px;pointer-events:none;z-index:5;max-width:42vw}
.fps-feed-item{background:rgba(15,18,22,.8);border:1px solid rgba(248,113,113,.45);border-radius:999px;padding:2px 10px;font-size:11px;font-weight:700;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;box-shadow:0 2px 8px rgba(0,0,0,.35)}
.fps-feed-item.info{border-color:rgba(245,158,11,.55);color:#fef08a}

.fps-radar{position:absolute;top:10px;right:10px;width:96px;height:96px;border-radius:12px;background:rgba(12,15,19,.82);border:1.5px solid rgba(245,158,11,.52);pointer-events:none;box-shadow:0 4px 16px rgba(0,0,0,.48);z-index:5}
.fps-fs-btn{position:absolute;top:10px;right:114px;width:30px;height:30px;border-radius:8px;border:1px solid rgba(148,163,184,.38);background:rgba(15,18,22,.7);color:#e2e8f0;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:6;padding:0;backdrop-filter:blur(4px)}
.fps-fs-btn:hover{border-color:#f59e0b;color:#fbbf24}

/* Tâm ngắm tối giản, sắc nét, phản hồi giãn khi bắn */
.fps-cross{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:18px;height:18px;pointer-events:none;transition:transform .045s ease-out;z-index:4}
.fps-cross i{position:absolute;background:rgba(255,255,255,.94);box-shadow:0 0 2px rgba(0,0,0,.95),0 0 4px rgba(0,0,0,.55);border-radius:1px}
.fps-cross .h{height:1.5px;width:4.5px;top:8.25px}
.fps-cross .v{width:1.5px;height:4.5px;left:8.25px}
.fps-cross .dot{width:2px;height:2px;left:8px;top:8px;border-radius:50%;background:#fde047}
.fps-cross.hit i{background:#ff4d4d}
.fps-cross.ads{opacity:.88}

.fps-hitmark{position:absolute;left:50%;top:50%;width:14px;height:14px;transform:translate(-50%,-50%) rotate(45deg);pointer-events:none;opacity:0;z-index:4;transition:opacity .06s}
.fps-hitmark.on{opacity:1}
.fps-hitmark::before,.fps-hitmark::after{content:"";position:absolute;background:#ff4d4d;box-shadow:0 0 3px #000}
.fps-hitmark::before{left:0;right:0;top:6px;height:2px}
.fps-hitmark::after{top:0;bottom:0;left:6px;width:2px}

.fps-scope{position:absolute;inset:0;pointer-events:none;display:none;z-index:3}
.fps-scope.on{display:block}
.fps-scope.x2{background:radial-gradient(circle,transparent 42%,rgba(10,12,15,.92) 44.5%,#000 100%)}
.fps-scope.x8{background:radial-gradient(circle,transparent 33%,rgba(10,12,15,.97) 35%,#000 100%)}
.fps-scope::before,.fps-scope::after{content:"";position:absolute;background:rgba(0,0,0,.88)}
.fps-scope::before{left:0;right:0;top:50%;height:1px;transform:translateY(-50%)}
.fps-scope::after{top:0;bottom:0;left:50%;width:1px;transform:translateX(-50%)}
.fps-scope-dot{position:absolute;left:50%;top:50%;width:4px;height:4px;border-radius:50%;background:#ef4444;transform:translate(-50%,-50%);box-shadow:0 0 5px #ef4444}
.fps-scope-tag{position:absolute;top:56%;left:50%;transform:translateX(-50%);font-size:11px;font-weight:800;color:#fbbf24;text-shadow:0 1px 3px #000;letter-spacing:.6px}

.fps-damage{position:absolute;inset:0;pointer-events:none;z-index:2;box-shadow:none}
.fps-vignette{position:absolute;inset:0;pointer-events:none;z-index:1;background:radial-gradient(circle at center,transparent 62%,rgba(15,12,10,.32) 100%)}
.fps-shield{position:absolute;top:58%;left:50%;transform:translateX(-50%);background:rgba(14,116,144,.82);border:1px solid #22d3ee;border-radius:999px;padding:2px 10px;font-size:11px;font-weight:700;display:none;z-index:5;pointer-events:none;box-shadow:0 0 12px rgba(34,211,238,.35)}
.fps-prog{position:absolute;top:55%;left:50%;transform:translateX(-50%);display:none;flex-direction:column;align-items:center;gap:3px;z-index:5;pointer-events:none;min-width:110px}
.fps-prog.on{display:flex}
.fps-prog-txt{font-size:11px;font-weight:800;text-shadow:0 1px 3px #000;color:#f8fafc}
.fps-prog-bar{width:110px;height:5px;border-radius:999px;background:rgba(12,15,19,.85);border:1px solid rgba(255,255,255,.32);overflow:hidden}
.fps-prog-fill{height:100%;width:0%;background:#f59e0b;transition:none}
.fps-respawn{position:absolute;top:38%;left:50%;transform:translateX(-50%);background:rgba(15,18,22,.85);border:1px solid rgba(248,113,113,.6);border-radius:12px;padding:8px 16px;font-size:13px;font-weight:800;text-align:center;display:none;z-index:6;pointer-events:none}
.fps-respawn.on{display:block}

.fps-bottom{position:absolute;bottom:8px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:5px;z-index:6;max-width:96%;pointer-events:none}
.fps-vitals{display:flex;align-items:center;gap:8px;background:rgba(15,18,22,.78);backdrop-filter:blur(5px);border:1px solid rgba(245,158,11,.25);border-radius:999px;padding:3px 10px;font-size:11px;font-weight:800;box-shadow:0 2px 10px rgba(0,0,0,.35)}
.fps-bar-wrap{display:flex;align-items:center;gap:4px}
.fps-bar{width:76px;height:6px;border-radius:999px;background:rgba(30,35,42,.95);overflow:hidden}
.fps-bar i{display:block;height:100%;width:100%;transition:width .12s,background .15s}
.fps-bar.ar i{background:#22d3ee}
.fps-bar.ar{width:44px}
.fps-hotbar{display:flex;gap:5px;pointer-events:auto;max-width:100%;overflow-x:auto;scrollbar-width:none;padding:2px}
.fps-hotbar::-webkit-scrollbar{display:none}
.fps-slot{min-width:60px;background:rgba(18,22,27,.84);border:1.5px solid #4b5563;border-radius:10px;padding:4px 5px;display:flex;flex-direction:column;align-items:center;cursor:pointer;color:#e2e8f0;font-size:10px;font-weight:700;line-height:1.15;transition:border-color .12s,transform .12s,background .12s;flex:none}
.fps-slot.on{border-color:#f59e0b;background:rgba(42,36,26,.92);color:#fff;transform:translateY(-2px);box-shadow:0 4px 12px rgba(245,158,11,.2)}
.fps-slot.empty{opacity:.4}
.fps-slot svg{width:24px;height:17px}
.fps-slot small{font-size:9px;color:#cbd5e1;font-variant-numeric:tabular-nums}

.fps-pickup{position:absolute;bottom:112px;left:50%;transform:translateX(-50%);display:none;align-items:center;gap:7px;background:rgba(18,22,27,.92);border:1.5px solid #f59e0b;border-radius:999px;padding:5px 14px;cursor:pointer;z-index:7;font-weight:800;font-size:12px;box-shadow:0 6px 18px rgba(0,0,0,.5);white-space:nowrap}
.fps-pickup svg{width:24px;height:18px;color:#fbbf24}
.fps-pickup.on{display:flex}

.fps-joy{position:absolute;left:18px;bottom:76px;width:98px;height:98px;border-radius:50%;background:rgba(15,18,22,.4);border:2px solid rgba(255,255,255,.26);display:none;touch-action:none;z-index:6}
.fps-joy-knob{position:absolute;left:31px;top:31px;width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,.48);pointer-events:none;box-shadow:0 2px 8px rgba(0,0,0,.35)}
.fps-touch{position:absolute;inset:0;pointer-events:none;display:none;z-index:6}
.fps-tbtn{position:absolute;pointer-events:auto;border-radius:50%;border:2px solid rgba(255,255,255,.38);background:rgba(15,18,22,.6);color:#fff;font:800 10px inherit;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:1px;touch-action:none;backdrop-filter:blur(3px);transition:transform .08s,background .12s,border-color .12s}
.fps-tbtn svg{width:20px;height:20px;pointer-events:none}
.fps-tbtn span{pointer-events:none;line-height:1}
.fps-tbtn.sprint{left:36px;bottom:188px;width:54px;height:54px;border-color:rgba(148,163,184,.72);background:rgba(15,18,22,.66)}
.fps-tbtn.sprint.on{border-color:#22c55e;background:rgba(22,101,52,.88);box-shadow:0 0 12px rgba(34,197,94,.4)}
.fps-tbtn.fire{right:68px;bottom:86px;width:72px;height:72px;border-color:rgba(253,186,116,.92);background:rgba(217,70,22,.82);box-shadow:0 0 0 4px rgba(245,158,11,.25),0 6px 20px rgba(0,0,0,.5)}
.fps-tbtn.fire svg{width:28px;height:28px}
.fps-tbtn.scope{right:18px;bottom:150px;width:50px;height:50px;border-color:rgba(245,158,11,.8);background:rgba(18,22,27,.72)}
.fps-tbtn.scope.on{background:rgba(146,64,14,.88);border-color:#fde047}
.fps-tbtn.jump{right:12px;bottom:88px;width:48px;height:48px}
.fps-tbtn.reload{right:148px;bottom:78px;width:48px;height:48px}
.fps-tbtn:active{transform:scale(.92)}

@media(pointer:coarse){
  .fps-joy,.fps-touch{display:block}
  .fps-radar{width:78px;height:78px;top:8px;right:8px}
  .fps-fs-btn{top:8px;right:92px;width:28px;height:28px}
  .fps-hud-top{top:8px;left:8px;padding:4px 8px;min-width:110px}
  .fps-head-row{font-size:11px}
  .fps-sc-row{font-size:10px}
  .fps-bottom{bottom:5px;gap:3px}
  .fps-vitals{padding:2px 8px;font-size:10px;gap:6px}
  .fps-bar{width:54px;height:6px}
  .fps-bar.ar{width:34px}
  .fps-slot{min-width:50px;padding:3px 4px;font-size:9px}
  .fps-slot svg{width:20px;height:14px}
  .fps-pickup{bottom:108px;font-size:11px;padding:4px 12px}
}
@media(max-height:420px){
  .fps-radar{width:70px;height:70px}
  .fps-joy{width:88px;height:88px;bottom:68px;left:14px}
  .fps-joy-knob{width:32px;height:32px;left:28px;top:28px}
  .fps-tbtn.sprint{left:32px;bottom:168px;width:48px;height:48px}
  .fps-tbtn.fire{right:62px;bottom:76px;width:66px;height:66px}
  .fps-tbtn.scope{right:14px;bottom:136px;width:46px;height:46px}
  .fps-tbtn.jump{right:10px;bottom:78px;width:44px;height:44px}
  .fps-tbtn.reload{right:136px;bottom:70px;width:44px;height:44px}
  .fps-pickup{bottom:102px}
}

.fps-rotate{position:absolute;inset:0;background:rgba(10,12,15,.95);z-index:30;display:none;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;text-align:center}
.fps-rotate.on{display:flex}
.fps-rotate-icon{width:48px;height:48px;border:3px solid #f59e0b;border-radius:10px;position:relative;animation:fpsRot 1.8s ease-in-out infinite}
.fps-rotate-icon::after{content:"";position:absolute;bottom:5px;left:50%;transform:translateX(-50%);width:12px;height:3px;border-radius:2px;background:#f59e0b}
@keyframes fpsRot{0%,15%{transform:rotate(0deg)}45%,75%{transform:rotate(-90deg)}100%{transform:rotate(0deg)}}

.fps-menu{position:absolute;inset:0;background:radial-gradient(circle at top,rgba(56,48,40,.88),rgba(10,12,15,.95));display:flex;overflow-y:auto;padding:12px;z-index:20}
.fps-menu-card{margin:auto;width:min(520px,100%);display:flex;flex-direction:column;align-items:center;gap:9px;text-align:center;background:rgba(20,23,28,.75);border:1px solid rgba(245,158,11,.28);border-radius:16px;padding:14px 16px;box-shadow:0 12px 32px rgba(0,0,0,.5)}
.fps-menu-card h2{margin:0;font-size:20px;color:#fbbf24;letter-spacing:.4px}
.fps-hint{font-size:11px;color:#cbd5e1;line-height:1.4}
.fps-mode-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;width:100%}
.fps-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:4px}
.fps-btn{border:1px solid #64748b;background:#1f242c;color:#fff;border-radius:11px;padding:8px 13px;font:700 13px inherit;cursor:pointer;transition:transform .1s,border-color .15s,background .15s}
.fps-btn small{font-weight:500;font-size:10px;color:#cbd5e1;display:block;margin-top:2px}
.fps-btn:hover{border-color:#f59e0b;transform:translateY(-1px)}
.fps-btn.on{border-color:#f59e0b;background:#92400e}
.fps-btn.on small{color:#fef3c7}
.fps-btn.ghost{background:transparent;border-color:rgba(148,163,184,.45);color:#cbd5e1;font-size:12px}
.fps-err{color:#fca5a5;font-size:13px;line-height:1.5}
`;

export async function forfeitPlayerInFps(roomCode, slot) {
  await runTransaction(ref(db, `rooms/${roomCode}/fps/players/s${slot}`), (p) => p && { ...p, hp: 0, left: true });
}

async function loadThree() {
  let lastErr;
  for (const url of THREE_CDNS) {
    try {
      return await import(url);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("Không thể tải thư viện 3D.");
}

function lerpAngle(a, b, t) {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
}

export function mountFps(container, ctx) {
  const path = `rooms/${ctx.roomCode}/fps`;
  const myKey = `s${ctx.mySlot}`;
  const isMobile = matchMedia("(pointer:coarse)").matches;

  let state = null, T = null, renderer = null, scene = null, camera = null;
  let gunScene = null, gunCamera = null, gunPivot = null, muzzleFlash = null, muzzleLight = null;
  let zone = null, ray = null, ac = null, noiseBuf = null, raf = 0, unsub = null, ro = null;
  let dustPoints = null, dustPositions = null, dustSpeeds = null;
  let dead = false, dismissedRotate = false, contextLost = false;
  let me = null, round = null, lastW = 0, lastH = 0;
  let menuHtml = "", hotbarHtml = "", topHtml = "", feedHtml = "";
  let lastT = 0, lastSend = 0, lastShot = 0, lastShotEvt = 0, firing = false, nearC = 0;
  let recoilPitch = 0, recoilKick = 0, hitTimer = 0, dmgFlash = 0, muzzleTimer = 0;
  let walkBob = 0, idleTime = 0, scoped = false, ads = false, activeDrop = null;
  let sprinting = false, sprintToggle = false;
  let joyId = null, joyCx = 0, joyCy = 0, lookId = null, lookX = 0, lookY = 0;
  let fireId = null, fireX = 0, fireY = 0, zoneClock = 0;

  const models = {}, gunModels = {}, texCache = {}, matCache = {}, geoCache = {}, drops = {}, keys = {}, seen = new Set();
  const fxList = [], tracers = [], sparks = [], projectiles = [], pings = [], feed = [], lampBulbs = [];
  const move = { x: 0, z: 0 };

  container.innerHTML = `<style>${CSS}</style><div class="fps-wrap">
    <div class="fps-vignette"></div>
    <div class="fps-damage"></div>
    <div class="fps-scope"><div class="fps-scope-dot"></div><div class="fps-scope-tag"></div></div>
    <div class="fps-cross">
      <i class="h" style="left:0"></i><i class="h" style="right:0"></i>
      <i class="v" style="top:0"></i><i class="v" style="bottom:0"></i>
      <i class="dot"></i>
    </div>
    <div class="fps-hitmark"></div>
    <div class="fps-shield">🛡 Khiên bảo vệ</div>
    <div class="fps-prog"><div class="fps-prog-txt"></div><div class="fps-prog-bar"><div class="fps-prog-fill"></div></div></div>
    <div class="fps-respawn"></div>
    <div class="fps-hud-top"></div>
    <div class="fps-feed"></div>
    <button class="fps-fs-btn" type="button" data-act="fs" title="Toàn màn hình" aria-label="Toàn màn hình">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>
    </button>
    <canvas class="fps-radar" width="192" height="192"></canvas>
    <div class="fps-pickup" data-act="pickup"></div>
    <div class="fps-bottom">
      <div class="fps-vitals">
        <div class="fps-bar-wrap"><span style="color:#f87171">❤</span><div class="fps-bar hp"><i class="fps-hp-fill"></i></div><span class="fps-hp-num">100</span></div>
        <div class="fps-bar-wrap"><span style="color:#22d3ee">🛡</span><div class="fps-bar ar"><i class="fps-ar-fill"></i></div><span class="fps-ar-num">0</span></div>
      </div>
      <div class="fps-hotbar"></div>
    </div>
    <div class="fps-joy"><div class="fps-joy-knob"></div></div>
    <div class="fps-touch">
      <button class="fps-tbtn sprint" type="button" data-t="sprint" aria-label="Chạy">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M13 4a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM6 20l4-6 3 2 2 4M9 11l3-2 4 2 2 3"/></svg>
        <span>Chạy</span>
      </button>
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
      <div style="font-size:12px;color:#cbd5e1;max-width:280px">Dead Zone hiển thị và điều khiển tối ưu nhất ở chế độ màn hình ngang.</div>
      <div class="fps-actions">
        <button class="fps-btn on" type="button" data-act="rotate">Xoay ngang & Toàn màn hình</button>
        <button class="fps-btn ghost" type="button" data-act="dismiss-rotate">Tiếp tục</button>
      </div>
    </div>
    <div class="fps-menu"><div class="fps-menu-card">Đang tải bản đồ 3D...</div></div>
  </div>`;

  const $ = (s) => container.querySelector(s);
  const wrap = $(".fps-wrap"), menu = $(".fps-menu"), cross = $(".fps-cross"), hitmarkEl = $(".fps-hitmark");
  const scopeEl = $(".fps-scope"), scopeTag = $(".fps-scope-tag"), dmgEl = $(".fps-damage");
  const shieldEl = $(".fps-shield"), progEl = $(".fps-prog"), progTxt = $(".fps-prog-txt"), progFill = $(".fps-prog-fill");
  const respawnEl = $(".fps-respawn"), topHudEl = $(".fps-hud-top"), feedEl = $(".fps-feed");
  const hpFill = $(".fps-hp-fill"), hpNum = $(".fps-hp-num"), arFill = $(".fps-ar-fill"), arNum = $(".fps-ar-num");
  const hotbarEl = $(".fps-hotbar"), pickupEl = $(".fps-pickup"), joyEl = $(".fps-joy"), joyKnob = $(".fps-joy-knob");
  const rotateEl = $(".fps-rotate"), scopeBtn = $('[data-t="scope"]'), sprintBtn = $('[data-t="sprint"]');
  const radarCtx = $(".fps-radar").getContext("2d");

  const wallMeshes = [], chestGroups = [];

  const isHost = () => ctx.getHostSlot() === ctx.mySlot;
  const team = (k) => +k.slice(1) % 2;
  const count = () => Object.keys(state?.participants || {}).length;
  const mate = (k) => state?.mode === "team" && team(k) === team(myKey);
  const pName = (k) => state?.participants?.[k]?.name || "Người chơi";
  const live = () => state?.phase === "playing" && serverNow() >= (state?.start || 0);
  const alive = () => live() && me && me.hp > 0;
  const bo5 = () => state?.mode === "solo" && count() === 2;
  const send = (e) => push(ref(db, `${path}/events`), { ...e, s: myKey, ts: serverNow() });
  const save = (v) => update(ref(db, `${path}/players/${myKey}`), v);

  function addFeed(text, kind = "kill") {
    feed.push({ text, kind, exp: performance.now() + 3600 });
    if (feed.length > 3) feed.shift();
  }

  function setSprintToggle(on) {
    sprintToggle = !!on;
    sprintBtn?.classList.toggle("on", sprintToggle);
  }

  function updateRotatePrompt() {
    if (!rotateEl) return;
    const isPortrait = isMobile && !dismissedRotate && window.innerHeight > window.innerWidth;
    rotateEl.classList.toggle("on", isPortrait);
  }

  async function toggleFullscreen(forceOn = false) {
    try {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (fsEl && !forceOn) {
        await (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
        return;
      }
      if (!fsEl) {
        const req = wrap.requestFullscreen || wrap.webkitRequestFullscreen || wrap.msRequestFullscreen;
        if (req) await req.call(wrap);
      }
    } catch {}
    if (isMobile) {
      try {
        if (screen.orientation?.lock) await screen.orientation.lock("landscape");
      } catch {}
    }
    updateRotatePrompt();
  }

  // Hệ thống âm thanh tổng hợp nhẹ (Noise + Oscillator)
  function ensureAudio() {
    if (ctx.isMuted?.()) return null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ac) {
        ac = new AC();
        noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.4, ac.sampleRate);
        const data = noiseBuf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      if (ac.state === "suspended") ac.resume().catch(() => {});
      return ac;
    } catch { return null; }
  }

  function tone(f, dur, vol = 0.06, type = "triangle", endF = null) {
    const a = ensureAudio();
    if (!a) return;
    const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(35, endF ?? f / 3.5), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t); o.stop(t + dur);
  }

  function gunSfx(id, dist = 0) {
    const a = ensureAudio();
    if (!a || !noiseBuf) return;
    const atten = Math.max(0.08, 1 - dist / 65);
    const src = a.createBufferSource();
    src.buffer = noiseBuf;
    const flt = a.createBiquadFilter();
    flt.type = "bandpass";
    const g = a.createGain(), t = a.currentTime;
    const cfg = {
      awm:    { freq: 520, q: 0.7, dur: 0.32, vol: 0.16, boom: 110 },
      spas12: { freq: 620, q: 0.6, dur: 0.24, vol: 0.15, boom: 130 },
      ak47:   { freq: 950, q: 0.9, dur: 0.12, vol: 0.09, boom: 190 },
      scarh:  { freq: 820, q: 0.9, dur: 0.13, vol: 0.10, boom: 170 },
      m249:   { freq: 880, q: 0.8, dur: 0.11, vol: 0.09, boom: 180 },
      m4a1:   { freq: 1150, q: 1.0, dur: 0.10, vol: 0.08, boom: 220 },
      mp5:    { freq: 1450, q: 1.1, dur: 0.08, vol: 0.07, boom: 280 },
      glock:  { freq: 1600, q: 1.2, dur: 0.08, vol: 0.07, boom: 310 },
    }[id] || { freq: 1100, q: 1, dur: 0.1, vol: 0.08, boom: 220 };
    flt.frequency.setValueAtTime(cfg.freq, t);
    flt.Q.setValueAtTime(cfg.q, t);
    g.gain.setValueAtTime(cfg.vol * atten, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + cfg.dur);
    src.connect(flt).connect(g).connect(a.destination);
    src.start(t); src.stop(t + cfg.dur);
    tone(cfg.boom, Math.min(0.18, cfg.dur * 0.8), cfg.vol * 0.55 * atten, "triangle", 42);
  }

  function boomSfx(dist = 0) {
    const a = ensureAudio();
    if (!a || !noiseBuf) return;
    const atten = Math.max(0.1, 1 - dist / 70);
    const src = a.createBufferSource();
    src.buffer = noiseBuf;
    const flt = a.createBiquadFilter();
    flt.type = "lowpass";
    const t = a.currentTime;
    flt.frequency.setValueAtTime(420, t);
    flt.frequency.exponentialRampToValueAtTime(60, t + 0.38);
    const g = a.createGain();
    g.gain.setValueAtTime(0.24 * atten, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    src.connect(flt).connect(g).connect(a.destination);
    src.start(t); src.stop(t + 0.4);
    tone(95, 0.35, 0.16 * atten, "sawtooth", 28);
  }

  // ==================== PROCEDURAL TEXTURES & MATERIAL CACHE ====================
  function makeRng(seed) {
    let s = seed >>> 0;
    return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  }

  function getCachedGeo(key, factory) {
    if (!geoCache[key]) geoCache[key] = factory();
    return geoCache[key];
  }

  function getTexPair(kind, ru = 1, rv = 1) {
    const key = `${kind}_${ru}_${rv}`;
    if (texCache[key]) return texCache[key];

    const size = kind === "asphalt" ? 512 : 256;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const g = c.getContext("2d");

    const bc = document.createElement("canvas");
    bc.width = bc.height = size;
    const bg = bc.getContext("2d");
    bg.fillStyle = "#808080";
    bg.fillRect(0, 0, size, size);

    const rnd = makeRng(kind.split("").reduce((a, ch) => a + ch.charCodeAt(0) * 31, 17));

    if (kind === "grass") {
      // Bãi cỏ xanh tự nhiên, có loang mảng sáng tối và vệt đất nhỏ
      g.fillStyle = "#3f6e33";
      g.fillRect(0, 0, size, size);
      for (let i = 0; i < 20; i++) {
        const x = rnd() * size, y = rnd() * size, r = 20 + rnd() * 55;
        const grd = g.createRadialGradient(x, y, 2, x, y, r);
        grd.addColorStop(0, i % 3 === 0 ? "rgba(86,142,58,0.34)" : "rgba(42,78,34,0.30)");
        grd.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grd;
        g.fillRect(0, 0, size, size);
      }
      for (let i = 0; i < 3200; i++) {
        const x = rnd() * size, y = rnd() * size, h = 2 + rnd() * 6;
        const light = rnd() > 0.45;
        g.strokeStyle = light ? "rgba(116,178,76,0.35)" : "rgba(32,62,26,0.38)";
        g.lineWidth = 1 + rnd() * 0.8;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 3, y - h); g.stroke();
        bg.fillStyle = light ? "rgba(215,215,215,0.2)" : "rgba(55,55,55,0.22)";
        bg.fillRect(x, y, 2, 2);
      }
    } else if (kind === "ground") {
      g.fillStyle = "#6c655c";
      g.fillRect(0, 0, size, size);
      for (let i = 0; i < 12; i++) {
        const x = rnd() * size, y = rnd() * size, r = 24 + rnd() * 54;
        const grd = g.createRadialGradient(x, y, 2, x, y, r);
        grd.addColorStop(0, i % 3 === 0 ? "rgba(62,74,56,0.22)" : "rgba(110,92,70,0.26)");
        grd.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grd;
        g.fillRect(0, 0, size, size);
      }
      for (let i = 0; i < 2600; i++) {
        const x = rnd() * size, y = rnd() * size, s = 1 + rnd() * 3;
        const light = rnd() > 0.5;
        g.fillStyle = light ? "rgba(210,198,180,0.08)" : "rgba(35,30,25,0.12)";
        g.fillRect(x, y, s, s);
        bg.fillStyle = light ? "rgba(220,220,220,0.18)" : "rgba(40,40,40,0.2)";
        bg.fillRect(x, y, s, s);
      }
      g.strokeStyle = "rgba(30,28,24,0.34)";
      g.lineWidth = 2;
      bg.strokeStyle = "#222";
      bg.lineWidth = 3;
      for (let i = 0; i < size; i += 64) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, size); g.stroke();
        g.beginPath(); g.moveTo(0, i); g.lineTo(size, i); g.stroke();
        bg.beginPath(); bg.moveTo(i, 0); bg.lineTo(i, size); bg.stroke();
        bg.beginPath(); bg.moveTo(0, i); bg.lineTo(size, i); bg.stroke();
      }
      g.strokeStyle = "rgba(22,20,18,0.45)";
      g.lineWidth = 1.2;
      for (let i = 0; i < 8; i++) {
        let x = rnd() * size, y = rnd() * size;
        g.beginPath(); bg.beginPath();
        g.moveTo(x, y); bg.moveTo(x, y);
        for (let k = 0; k < 5; k++) {
          x += (rnd() - 0.5) * 28; y += (rnd() - 0.5) * 28;
          g.lineTo(x, y); bg.lineTo(x, y);
        }
        g.stroke(); bg.stroke();
      }
    } else if (kind === "asphalt") {
      g.fillStyle = "#323438";
      g.fillRect(0, 0, size, size);
      for (let i = 0; i < 9000; i++) {
        const x = rnd() * size, y = rnd() * size, w = 1 + rnd() * 2.5;
        const v = rnd();
        g.fillStyle = v > 0.65 ? "rgba(145,140,132,0.12)" : v > 0.3 ? "rgba(20,22,25,0.18)" : "rgba(110,95,78,0.09)";
        g.fillRect(x, y, w, w);
        bg.fillStyle = v > 0.5 ? "rgba(215,215,215,0.22)" : "rgba(45,45,45,0.24)";
        bg.fillRect(x, y, w, w);
      }
      for (let i = 0; i < 16; i++) {
        const x = rnd() * size, y = rnd() * size, r = 35 + rnd() * 95;
        const grd = g.createRadialGradient(x, y, 4, x, y, r);
        grd.addColorStop(0, "rgba(120,104,82,0.18)");
        grd.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grd;
        g.fillRect(0, 0, size, size);
      }
      for (let i = 0; i < 12; i++) {
        let x = rnd() * size, y = rnd() * size;
        g.strokeStyle = "rgba(12,13,15,0.68)";
        g.lineWidth = 1.6 + rnd() * 1.4;
        bg.strokeStyle = "#111";
        bg.lineWidth = 2.6;
        g.beginPath(); bg.beginPath();
        g.moveTo(x, y); bg.moveTo(x, y);
        for (let k = 0; k < 7; k++) {
          x += (rnd() - 0.5) * 58; y += (rnd() - 0.5) * 42;
          g.lineTo(x, y); bg.lineTo(x, y);
        }
        g.stroke(); bg.stroke();
      }
    } else if (kind === "wall") {
      g.fillStyle = "#c8c5be";
      g.fillRect(0, 0, size, size);
      g.strokeStyle = "rgba(35,34,30,0.28)";
      g.lineWidth = 2;
      bg.strokeStyle = "#303030";
      bg.lineWidth = 3;
      for (let y = 0; y < size; y += 64) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(size, y); g.stroke();
        bg.beginPath(); bg.moveTo(0, y); bg.lineTo(size, y); bg.stroke();
        const off = (y / 64) % 2 ? 64 : 0;
        for (let x = off; x < size; x += 128) {
          g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 64); g.stroke();
          bg.beginPath(); bg.moveTo(x, y); bg.lineTo(x, y + 64); bg.stroke();
        }
      }
      const px = 42, py = 104;
      g.fillStyle = "#7a4435";
      g.fillRect(px, py, 68, 44);
      bg.fillStyle = "#525252";
      bg.fillRect(px, py, 68, 44);
      g.strokeStyle = "rgba(40,32,26,0.6)";
      g.lineWidth = 2;
      for (let by = py; by < py + 44; by += 11) {
        g.beginPath(); g.moveTo(px, by); g.lineTo(px + 68, by); g.stroke();
        const bo = ((by - py) / 11) % 2 ? 12 : 0;
        for (let bx = px + bo; bx < px + 68; bx += 22) {
          g.beginPath(); g.moveTo(bx, by); g.lineTo(bx, Math.min(py + 44, by + 11)); g.stroke();
        }
      }
      g.strokeStyle = "rgba(40,38,34,0.65)";
      g.lineWidth = 3;
      g.strokeRect(px, py, 68, 44);

      for (let i = 0; i < 28; i++) {
        const x = rnd() * size, h = 45 + rnd() * 145, w = 2 + rnd() * 7;
        const grd = g.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, "rgba(42,46,44,0.34)");
        grd.addColorStop(1, "rgba(42,46,44,0)");
        g.fillStyle = grd;
        g.fillRect(x, 0, w, h);
      }
      const moss = g.createLinearGradient(0, size * 0.62, 0, size);
      moss.addColorStop(0, "rgba(45,62,40,0)");
      moss.addColorStop(0.7, "rgba(45,62,40,0.42)");
      moss.addColorStop(1, "rgba(32,45,28,0.68)");
      g.fillStyle = moss;
      g.fillRect(0, size * 0.62, size, size * 0.38);

      for (let i = 0; i < 1800; i++) {
        const x = rnd() * size, y = rnd() * size, s = 1 + rnd() * 3;
        g.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.09)";
        g.fillRect(x, y, s, s);
        bg.fillStyle = rnd() > 0.5 ? "rgba(210,210,210,0.2)" : "rgba(50,50,50,0.2)";
        bg.fillRect(x, y, s, s);
      }
    } else if (kind === "container") {
      g.fillStyle = "#e2e6ea";
      g.fillRect(0, 0, size, size);
      for (let x = 0; x < size; x += 20) {
        g.fillStyle = "rgba(0,0,0,0.28)";
        g.fillRect(x, 0, 7, size);
        g.fillStyle = "rgba(255,255,255,0.2)";
        g.fillRect(x + 7, 0, 5, size);
        bg.fillStyle = "#2b2b2b";
        bg.fillRect(x, 0, 7, size);
        bg.fillStyle = "#d4d4d4";
        bg.fillRect(x + 7, 0, 9, size);
      }
      g.strokeStyle = "rgba(20,22,25,0.45)";
      g.lineWidth = 14;
      g.strokeRect(7, 7, size - 14, size - 14);
      for (let i = 0; i < 18; i++) {
        const x = rnd() * size, y = i < 10 ? size * (0.72 + rnd() * 0.28) : rnd() * size;
        const r = 14 + rnd() * 34;
        const grd = g.createRadialGradient(x, y, 2, x, y, r);
        grd.addColorStop(0, "rgba(128,62,24,0.62)");
        grd.addColorStop(1, "rgba(128,62,24,0)");
        g.fillStyle = grd;
        g.fillRect(0, 0, size, size);
      }
      g.strokeStyle = "rgba(225,230,235,0.32)";
      g.lineWidth = 1;
      for (let i = 0; i < 30; i++) {
        const x = rnd() * size, y = rnd() * size;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 28, y + (rnd() - 0.5) * 14); g.stroke();
      }
    } else if (kind === "crate") {
      g.fillStyle = "#d4b08a";
      g.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 3) {
        g.fillStyle = rnd() > 0.5 ? "rgba(74,44,18,0.12)" : "rgba(255,232,200,0.08)";
        g.fillRect(0, y, size, 2);
        bg.fillStyle = rnd() > 0.5 ? "rgba(65,65,65,0.18)" : "rgba(195,195,195,0.15)";
        bg.fillRect(0, y, size, 2);
      }
      g.strokeStyle = "rgba(42,24,10,0.52)";
      g.lineWidth = 4;
      bg.strokeStyle = "#242424"; bg.lineWidth = 5;
      for (let y = 42; y < size - 20; y += 42) {
        g.beginPath(); g.moveTo(14, y); g.lineTo(size - 14, y); g.stroke();
        bg.beginPath(); bg.moveTo(14, y); bg.lineTo(size - 14, y); bg.stroke();
      }
      g.strokeStyle = "rgba(62,38,16,0.68)";
      g.lineWidth = 18;
      g.strokeRect(9, 9, size - 18, size - 18);
      g.lineWidth = 10;
      g.beginPath(); g.moveTo(14, 14); g.lineTo(size - 14, size - 14); g.stroke();
      g.beginPath(); g.moveTo(size - 14, 14); g.lineTo(14, size - 14); g.stroke();
      g.fillStyle = "#292524";
      [[20, 20], [size - 20, 20], [20, size - 20], [size - 20, size - 20]].forEach(([nx, ny]) => {
        g.beginPath(); g.arc(nx, ny, 3.5, 0, Math.PI * 2); g.fill();
      });
    } else if (kind === "car") {
      g.fillStyle = "#d1d5db";
      g.fillRect(0, 0, size, size);
      for (let i = 0; i < 16; i++) {
        const x = rnd() * size, y = rnd() * size, r = 18 + rnd() * 44;
        const grd = g.createRadialGradient(x, y, 2, x, y, r);
        grd.addColorStop(0, i % 2 ? "rgba(110,54,28,0.45)" : "rgba(45,42,38,0.28)");
        grd.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = grd;
        g.fillRect(0, 0, size, size);
      }
      for (let i = 0; i < 40; i++) {
        const x = rnd() * size, y = rnd() * size;
        g.strokeStyle = "rgba(255,255,255,0.22)";
        g.lineWidth = 1;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 32, y + (rnd() - 0.5) * 8); g.stroke();
      }
    } else if (kind === "gunMetal") {
      g.fillStyle = "#9aa0a6";
      g.fillRect(0, 0, size, size);
      for (let i = 0; i < 450; i++) {
        const y = rnd() * size, x = rnd() * size, len = 18 + rnd() * 75;
        g.fillStyle = rnd() > 0.5 ? "rgba(255,255,255,0.14)" : "rgba(15,18,22,0.22)";
        g.fillRect(x, y, len, 1.2);
        bg.fillStyle = rnd() > 0.5 ? "rgba(205,205,205,0.25)" : "rgba(65,65,65,0.25)";
        bg.fillRect(x, y, len, 1.2);
      }
    } else if (kind === "gunWood") {
      g.fillStyle = "#8a522b";
      g.fillRect(0, 0, size, size);
      for (let y = 0; y < size; y += 2) {
        g.fillStyle = Math.sin(y * 0.14) > 0 ? "rgba(42,20,8,0.18)" : "rgba(165,108,58,0.12)";
        g.fillRect(0, y, size, 2);
      }
    }

    const map = new T.CanvasTexture(c);
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.repeat.set(ru, rv);
    map.colorSpace = T.SRGBColorSpace;
    const bumpMap = new T.CanvasTexture(bc);
    bumpMap.wrapS = bumpMap.wrapT = T.RepeatWrapping;
    bumpMap.repeat.set(ru, rv);

    const maxAniso = renderer ? Math.min(4, renderer.capabilities.getMaxAnisotropy?.() || 1) : 1;
    map.anisotropy = maxAniso;
    texCache[key] = { map, bumpMap };
    return texCache[key];
  }

  function getStdMat(color, kind = null, ru = 1, rv = 1, extra = {}) {
    const key = `${color}_${kind || "plain"}_${ru}_${rv}_${extra.r ?? ""}_${extra.m ?? ""}_${extra.em ?? ""}`;
    if (matCache[key]) return matCache[key];
    const defaults = {
      grass:     { roughness: 0.96, metalness: 0.0,  bumpScale: 0.05  },
      ground:    { roughness: 0.94, metalness: 0.02, bumpScale: 0.045 },
      asphalt:   { roughness: 0.90, metalness: 0.05, bumpScale: 0.04  },
      wall:      { roughness: 0.89, metalness: 0.04, bumpScale: 0.055 },
      container: { roughness: 0.50, metalness: 0.62, bumpScale: 0.06  },
      crate:     { roughness: 0.88, metalness: 0.04, bumpScale: 0.045 },
      car:       { roughness: 0.48, metalness: 0.58, bumpScale: 0.035 },
      gunMetal:  { roughness: 0.36, metalness: 0.84, bumpScale: 0.018 },
      gunWood:   { roughness: 0.78, metalness: 0.05, bumpScale: 0.02  },
      plain:     { roughness: 0.86, metalness: 0.08, bumpScale: 0 },
    }[kind || "plain"];

    const params = {
      color,
      roughness: extra.r ?? defaults.roughness,
      metalness: extra.m ?? defaults.metalness,
    };
    if (kind) {
      const pair = getTexPair(kind, ru, rv);
      params.map = pair.map;
      params.bumpMap = pair.bumpMap;
      params.bumpScale = defaults.bumpScale;
    }
    if (extra.em !== undefined) {
      params.emissive = new T.Color(extra.em);
      params.emissiveIntensity = extra.ei ?? 0.6;
    }
    const mat = new T.MeshStandardMaterial(params);
    matCache[key] = mat;
    return mat;
  }

  function createSkyDome() {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 256;
    const g = c.getContext("2d");
    const grd = g.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0.0, "#3d4c59");
    grd.addColorStop(0.32, "#636b73");
    grd.addColorStop(0.55, "#8f8272");
    grd.addColorStop(0.72, "#a88f73");
    grd.addColorStop(1.0, "#5c5347");
    g.fillStyle = grd;
    g.fillRect(0, 0, 512, 256);

    const rnd = makeRng(42);
    for (let i = 0; i < 38; i++) {
      const x = rnd() * 512, y = 25 + rnd() * 115, rx = 34 + rnd() * 68, ry = 8 + rnd() * 18;
      const cg = g.createRadialGradient(x, y, 2, x, y, rx);
      cg.addColorStop(0, i % 3 === 0 ? "rgba(218,188,148,0.16)" : "rgba(48,54,60,0.22)");
      cg.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = cg;
      g.save();
      g.translate(x, y);
      g.scale(1, ry / rx);
      g.beginPath();
      g.arc(0, 0, rx, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    const sun = g.createRadialGradient(360, 128, 4, 360, 128, 76);
    sun.addColorStop(0, "rgba(255,232,186,0.85)");
    sun.addColorStop(0.25, "rgba(245,180,104,0.38)");
    sun.addColorStop(1, "rgba(245,180,104,0)");
    g.fillStyle = sun;
    g.fillRect(0, 0, 512, 256);

    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    texCache.sky = { map: tex };
    const sky = new T.Mesh(
      new T.SphereGeometry(210, 24, 14),
      new T.MeshBasicMaterial({ map: tex, side: T.BackSide, fog: false, depthWrite: false })
    );
    scene.add(sky);
  }

  function createDustParticles() {
    const N = isMobile ? 75 : 115;
    const geo = new T.BufferGeometry();
    dustPositions = new Float32Array(N * 3);
    dustSpeeds = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      dustPositions[i * 3]     = (Math.random() - 0.5) * 95;
      dustPositions[i * 3 + 1] = 0.6 + Math.random() * 11;
      dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 95;
      dustSpeeds[i] = 0.35 + Math.random() * 0.75;
    }
    geo.setAttribute("position", new T.BufferAttribute(dustPositions, 3));
    const mat = new T.PointsMaterial({
      color: 0xd9c6a9,
      size: isMobile ? 0.19 : 0.16,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      sizeAttenuation: true,
    });
    dustPoints = new T.Points(geo, mat);
    scene.add(dustPoints);
  }

  function box(w, h, d, color, x, y, z, parent = scene, texKind = null, ru = 1, rv = 1, castShadow = false, receiveShadow = false) {
    const m = new T.Mesh(
      getCachedGeo(`box_${w}_${h}_${d}`, () => new T.BoxGeometry(w, h, d)),
      getStdMat(color, texKind, ru, rv)
    );
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    parent.add(m);
    return m;
  }

  // Thêm các bãi cỏ xanh ở 4 khu góc bản đồ
  function buildGrassPatches() {
    const patches = [
      [-32, -32, 34, 34],
      [32, -32, 34, 34],
      [-32, 32, 34, 34],
      [32, 32, 34, 34],
    ];
    const tuftGeo = getCachedGeo("tuft", () => new T.ConeGeometry(0.26, 0.52, 5));
    const tuftMat = getStdMat(0x4d823b, null, 1, 1, { r: 0.96, m: 0.0 });
    const bushGeo = getCachedGeo("bush", () => new T.DodecahedronGeometry(0.65, 0));
    const bushMat = getStdMat(0x3a6b2d, null, 1, 1, { r: 0.95, m: 0.0 });
    const rnd = makeRng(777);

    patches.forEach(([px, pz, pw, pd]) => {
      box(pw, 0.04, pd, 0xffffff, px, 0.008, pz, scene, "grass", 6, 6, false, true);
      // Bụi cỏ xanh rải rác trên bãi cỏ
      const countTuft = isMobile ? 12 : 20;
      for (let i = 0; i < countTuft; i++) {
        const tx = px + (rnd() - 0.5) * (pw - 4);
        const tz = pz + (rnd() - 0.5) * (pd - 4);
        if (blocked(tx, tz, 0.8)) continue;
        const tf = new T.Mesh(tuftGeo, tuftMat);
        tf.position.set(tx, 0.24, tz);
        tf.scale.set(0.8 + rnd() * 0.7, 0.7 + rnd() * 0.8, 0.8 + rnd() * 0.7);
        tf.rotation.set((rnd() - 0.5) * 0.25, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.25);
        scene.add(tf);
      }
      // 2 bụi cây nhỏ trang trí
      for (let i = 0; i < 2; i++) {
        const bx = px + (rnd() - 0.5) * (pw - 8);
        const bz = pz + (rnd() - 0.5) * (pd - 8);
        if (blocked(bx, bz, 1.4)) continue;
        const bs = new T.Mesh(bushGeo, bushMat);
        bs.position.set(bx, 0.42, bz);
        bs.scale.set(1 + rnd() * 0.45, 0.65 + rnd() * 0.25, 1 + rnd() * 0.45);
        bs.rotation.y = rnd() * 6;
        bs.receiveShadow = true;
        scene.add(bs);
      }
    });
  }

  function buildEnvironmentProps() {
    const rnd = makeRng(2026);
    const rubbleMat = getStdMat(0x6d6a64, "wall", 1, 1, { r: 0.94 });
    const weedMat = getStdMat(0x3f4f32, null, 1, 1, { r: 0.95, m: 0.0 });
    const rustMat = getStdMat(0x5c422c, "car", 1, 1, { r: 0.62, m: 0.55 });
    const hazardMat = getStdMat(0xd99b26, null, 1, 1, { r: 0.58, m: 0.25 });
    const poleMat = getStdMat(0x383d42, "gunMetal", 1, 1, { r: 0.45, m: 0.72 });

    const rubbleGeo = getCachedGeo("rubble", () => new T.DodecahedronGeometry(0.28, 0));
    const barrelGeo = getCachedGeo("barrel", () => new T.CylinderGeometry(0.36, 0.36, 1.05, 10));
    const weedGeo = getCachedGeo("weed", () => new T.ConeGeometry(0.32, 0.58, 5));
    const signPoleGeo = getCachedGeo("spole", () => new T.CylinderGeometry(0.05, 0.06, 2.3, 6));
    const signBoardGeo = getCachedGeo("sboard", () => new T.BoxGeometry(0.75, 0.55, 0.06));
    const wireGeo = getCachedGeo("wire", () => new T.BoxGeometry(10, 0.05, 0.05));

    const propSpots = [
      [-11, -13.2], [11, 13.2], [-13.2, 11], [13.2, -11],
      [-21, -26], [-34.5, -7.2], [21, -22], [21, -34],
      [-19, 28], [20, 25], [34.5, 8.2], [-41, -24],
      [41, -24], [-41, 24], [41, 24], [0, -23.5], [0, 23.5],
      [-23.5, 0], [23.5, 0], [-42, 0], [42, 0], [0, -43.5], [0, 43.5],
    ];
    propSpots.forEach(([sx, sz], idx) => {
      for (let i = 0; i < 3; i++) {
        const rb = new T.Mesh(rubbleGeo, rubbleMat);
        rb.position.set(sx + (rnd() - 0.5) * 1.6, 0.14, sz + (rnd() - 0.5) * 1.6);
        rb.scale.set(0.7 + rnd() * 0.9, 0.45 + rnd() * 0.5, 0.7 + rnd() * 0.8);
        rb.rotation.set(rnd(), rnd(), rnd());
        rb.receiveShadow = true;
        scene.add(rb);
      }
      if (idx % 2 === 0) {
        const wd = new T.Mesh(weedGeo, weedMat);
        wd.position.set(sx + (rnd() - 0.5) * 1.2, 0.25, sz + (rnd() - 0.5) * 1.2);
        wd.rotation.set((rnd() - 0.5) * 0.3, rnd() * 6, (rnd() - 0.5) * 0.3);
        wd.scale.set(0.8 + rnd() * 0.6, 0.7 + rnd() * 0.5, 0.8 + rnd() * 0.6);
        scene.add(wd);
      }
    });

    [[-22.2, -23.4], [-31.8, -8.2], [31.6, 8.2], [20.2, 30.8], [-19.2, 25.4], [-43.6, -5.2], [43.6, 5.2]].forEach(([bx, bz]) => {
      const bar = new T.Mesh(barrelGeo, rustMat);
      bar.position.set(bx, 0.525, bz);
      bar.castShadow = !isMobile;
      bar.receiveShadow = true;
      scene.add(bar);
    });

    [[-7.8, -8.2, 0.4], [7.9, 8.4, -2.8], [-6.6, 30, 1.5], [6.6, -30, -1.5]].forEach(([sx, sz, ry]) => {
      const g = new T.Group();
      const pole = new T.Mesh(signPoleGeo, poleMat);
      pole.position.y = 1.15;
      const board = new T.Mesh(signBoardGeo, hazardMat);
      board.position.y = 2.15;
      board.rotation.z = 0.22;
      g.add(pole, board);
      g.position.set(sx, 0, sz);
      g.rotation.y = ry;
      g.rotation.z = (rnd() - 0.5) * 0.14;
      scene.add(g);
    });

    for (let i = -50; i <= 50; i += 10) {
      [[-HALF, 1], [HALF, 1]].forEach(([wz]) => {
        const w1 = new T.Mesh(wireGeo, poleMat);
        w1.position.set(i, 7.6, wz);
        const w2 = new T.Mesh(wireGeo, poleMat);
        w2.position.set(i, 8.0, wz);
        scene.add(w1, w2);
      });
      [[-HALF, 1], [HALF, 1]].forEach(([wx]) => {
        const w1 = new T.Mesh(wireGeo, poleMat);
        w1.position.set(wx, 7.6, i);
        w1.rotation.y = Math.PI / 2;
        const w2 = new T.Mesh(wireGeo, poleMat);
        w2.position.set(wx, 8.0, i);
        w2.rotation.y = Math.PI / 2;
        scene.add(w1, w2);
      });
    }
  }

  // ==================== VIEWMODEL SÚNG KIM LOẠI XƯỚC ====================
  function gunPart(w, h, d, mat, x, y, z, parent) {
    const m = new T.Mesh(getCachedGeo(`gbox_${w}_${h}_${d}`, () => new T.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  function buildWeaponMesh(id) {
    if (gunModels[id]) return gunModels[id];
    const g = new T.Group();
    const s = GUNS[id];
    const bodyMat = getStdMat(s.color, "gunMetal", 1, 1, { r: 0.36, m: 0.84 });
    const darkMetal = getStdMat(0x232830, "gunMetal", 1, 1, { r: 0.34, m: 0.86 });
    const gripMat = getStdMat(0x1f242b, null, 1, 1, { r: 0.88, m: 0.1 });
    const woodMat = getStdMat(0x8c5228, "gunWood", 1, 1, { r: 0.78, m: 0.05 });
    const railMat = getStdMat(0x4b5563, "gunMetal", 1, 1, { r: 0.32, m: 0.88 });
    const lensMat = getStdMat(0x38bdf8, null, 1, 1, { r: 0.1, m: 0.2, em: 0x0ea5e9, ei: 0.9 });
    const sightMat = getStdMat(0xfacc15, null, 1, 1, { r: 0.3, m: 0.1, em: 0xf59e0b, ei: 0.85 });
    let muzzleZ = -0.46;

    if (id === "glock") {
      gunPart(0.062, 0.078, 0.35, bodyMat, 0, 0.032, -0.05, g);
      gunPart(0.054, 0.048, 0.29, gripMat, 0, -0.02, -0.03, g);
      gunPart(0.048, 0.145, 0.076, gripMat, 0, -0.1, 0.07, g).rotation.x = 0.22;
      gunPart(0.026, 0.026, 0.06, darkMetal, 0, 0.026, -0.24, g);
      gunPart(0.014, 0.014, 0.018, sightMat, 0, 0.078, -0.2, g);
      gunPart(0.034, 0.014, 0.016, darkMetal, 0, 0.076, 0.1, g);
      muzzleZ = -0.27;
    } else if (id === "mp5") {
      gunPart(0.072, 0.10, 0.43, bodyMat, 0, 0.02, -0.06, g);
      gunPart(0.05, 0.014, 0.22, railMat, 0, 0.076, -0.04, g);
      gunPart(0.034, 0.034, 0.19, darkMetal, 0, 0.025, -0.35, g);
      gunPart(0.042, 0.042, 0.06, railMat, 0, 0.025, -0.42, g);
      gunPart(0.045, 0.165, 0.06, darkMetal, 0, -0.095, -0.14, g).rotation.x = -0.18;
      gunPart(0.05, 0.13, 0.072, gripMat, 0, -0.08, 0.1, g).rotation.x = 0.22;
      gunPart(0.042, 0.062, 0.20, gripMat, 0, 0.02, 0.22, g);
      gunPart(0.016, 0.02, 0.018, sightMat, 0, 0.085, -0.23, g);
      muzzleZ = -0.47;
    } else if (id === "spas12") {
      gunPart(0.082, 0.102, 0.45, bodyMat, 0, 0.02, -0.04, g);
      gunPart(0.036, 0.036, 0.37, darkMetal, 0, 0.042, -0.37, g);
      gunPart(0.032, 0.032, 0.33, railMat, 0, 0.0, -0.34, g);
      gunPart(0.072, 0.062, 0.19, gripMat, 0, -0.01, -0.26, g);
      gunPart(0.056, 0.135, 0.08, gripMat, 0, -0.08, 0.12, g).rotation.x = 0.28;
      gunPart(0.06, 0.085, 0.16, darkMetal, 0, 0.01, 0.24, g);
      gunPart(0.016, 0.016, 0.02, sightMat, 0, 0.072, -0.52, g);
      muzzleZ = -0.57;
    } else if (id === "ak47") {
      gunPart(0.076, 0.102, 0.44, darkMetal, 0, 0.02, -0.04, g);
      gunPart(0.066, 0.024, 0.38, railMat, 0, 0.072, -0.03, g);
      gunPart(0.07, 0.082, 0.27, woodMat, 0, 0.01, -0.32, g);
      gunPart(0.03, 0.03, 0.29, darkMetal, 0, 0.02, -0.55, g);
      gunPart(0.024, 0.024, 0.18, railMat, 0, 0.052, -0.45, g);
      gunPart(0.044, 0.044, 0.06, darkMetal, 0, 0.02, -0.69, g);
      gunPart(0.045, 0.20, 0.078, woodMat, 0, -0.105, -0.12, g).rotation.x = -0.26;
      gunPart(0.05, 0.132, 0.072, woodMat, 0, -0.08, 0.13, g).rotation.x = 0.22;
      gunPart(0.056, 0.102, 0.25, woodMat, 0, -0.01, 0.28, g);
      muzzleZ = -0.73;
    } else if (id === "m4a1" || id === "scarh") {
      gunPart(0.078, 0.108, 0.46, bodyMat, 0, 0.02, -0.04, g);
      gunPart(0.054, 0.018, 0.44, railMat, 0, 0.078, -0.12, g);
      gunPart(0.066, 0.08, 0.27, darkMetal, 0, 0.018, -0.34, g);
      gunPart(0.028, 0.028, 0.24, darkMetal, 0, 0.02, -0.55, g);
      gunPart(0.042, 0.042, 0.065, railMat, 0, 0.02, -0.67, g);
      gunPart(0.048, 0.165, 0.076, darkMetal, 0, -0.092, -0.1, g).rotation.x = -0.08;
      gunPart(0.036, 0.085, 0.04, gripMat, 0, -0.06, -0.29, g);
      gunPart(0.05, 0.132, 0.072, gripMat, 0, -0.08, 0.13, g).rotation.x = 0.2;
      gunPart(0.056, 0.096, 0.22, bodyMat, 0, 0.01, 0.28, g);
      gunPart(0.058, 0.058, 0.23, darkMetal, 0, 0.112, -0.02, g);
      gunPart(0.046, 0.046, 0.012, lensMat, 0, 0.112, -0.138, g);
      muzzleZ = -0.71;
    } else if (id === "m249") {
      gunPart(0.112, 0.122, 0.48, bodyMat, 0, 0.02, -0.06, g);
      gunPart(0.062, 0.02, 0.34, railMat, 0, 0.086, -0.05, g);
      gunPart(0.04, 0.04, 0.35, darkMetal, 0, 0.03, -0.45, g);
      gunPart(0.055, 0.055, 0.07, railMat, 0, 0.03, -0.62, g);
      gunPart(0.122, 0.145, 0.135, getStdMat(0x4d5f32, null, 1, 1, { r: 0.76, m: 0.25 }), 0, -0.092, -0.12, g);
      gunPart(0.06, 0.135, 0.082, gripMat, 0, -0.08, 0.14, g).rotation.x = 0.2;
      gunPart(0.072, 0.1, 0.24, gripMat, 0, 0.0, 0.28, g);
      muzzleZ = -0.66;
    } else {
      gunPart(0.084, 0.10, 0.56, bodyMat, 0, 0.01, -0.02, g);
      gunPart(0.032, 0.032, 0.56, darkMetal, 0, 0.036, -0.52, g);
      gunPart(0.052, 0.052, 0.1, railMat, 0, 0.036, -0.81, g);
      gunPart(0.074, 0.074, 0.36, darkMetal, 0, 0.12, -0.06, g);
      gunPart(0.058, 0.058, 0.012, lensMat, 0, 0.12, -0.245, g);
      gunPart(0.052, 0.115, 0.082, gripMat, 0, -0.08, 0.14, g).rotation.x = 0.15;
      gunPart(0.066, 0.092, 0.24, bodyMat, 0, -0.005, 0.34, g);
      muzzleZ = -0.88;
    }

    g.userData.muzzleZ = muzzleZ;
    gunModels[id] = g;
    return g;
  }

  function updateGunModel() {
    if (!gunPivot) return;
    while (gunPivot.children.length > 0) gunPivot.remove(gunPivot.children[0]);
    if (!me || me.hp <= 0) { gunPivot.visible = false; return; }
    const w = me.guns[me.cur];
    if (!w || !GUNS[w.id]) { gunPivot.visible = false; return; }
    const m = buildWeaponMesh(w.id);
    gunPivot.add(m);
    muzzleFlash.position.set(0, 0.028, m.userData.muzzleZ);
    muzzleLight.position.set(0, 0.04, m.userData.muzzleZ - 0.1);
    gunPivot.add(muzzleFlash, muzzleLight);
    gunPivot.visible = !scoped;
  }

  function resizeRenderer() {
    if (!renderer || !wrap) return;
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (w > 0 && h > 0 && (w !== lastW || h !== lastH)) {
      lastW = w; lastH = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      gunCamera.aspect = w / h;
      gunCamera.updateProjectionMatrix();
    }
  }

  function init() {
    try {
      renderer = new T.WebGLRenderer({ antialias: !isMobile, powerPreference: "high-performance" });
    } catch {
      menu.innerHTML = `<div class="fps-menu-card"><h2>Lỗi đồ họa WebGL</h2><div class="fps-err">Trình duyệt hoặc thiết bị chưa bật WebGL để chạy game 3D.</div></div>`;
      return false;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.autoClear = false;
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.domElement.className = "fps-gl";
    renderer.domElement.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      contextLost = true;
      menu.style.display = "flex";
      menu.innerHTML = `<div class="fps-menu-card"><h2>Mất ngữ cảnh 3D</h2><div class="fps-err">Trình duyệt vừa tạm giải phóng bộ nhớ đồ họa. Vui lòng tải lại phòng.</div><button class="fps-btn on" type="button" data-act="reload-page">Tải lại</button></div>`;
    });
    wrap.prepend(renderer.domElement);

    scene = new T.Scene();
    const fogColor = 0x8f8070;
    scene.background = new T.Color(fogColor);
    scene.fog = new T.FogExp2(fogColor, 0.0085);
    camera = new T.PerspectiveCamera(75, 1, 0.1, 280);
    camera.rotation.order = "YXZ";
    scene.add(camera);

    createSkyDome();

    scene.add(new T.HemisphereLight(0x8fa1ad, 0x4a3d33, 1.45));
    const sun = new T.DirectionalLight(0xffcfa0, 1.75);
    sun.position.set(46, 56, 30);
    sun.castShadow = true;
    const sMap = isMobile ? 512 : 1024;
    sun.shadow.mapSize.set(sMap, sMap);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 180;
    sun.shadow.camera.left = -68;
    sun.shadow.camera.right = 68;
    sun.shadow.camera.top = 68;
    sun.shadow.camera.bottom = -68;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    scene.add(sun);

    const rim = new T.DirectionalLight(0x6b8299, 0.45);
    rim.position.set(-40, 28, -32);
    scene.add(rim);

    gunScene = new T.Scene();
    gunCamera = new T.PerspectiveCamera(62, 1, 0.02, 10);
    gunScene.add(new T.HemisphereLight(0xdce6f2, 0x5c4b3b, 1.6));
    const gSun = new T.DirectionalLight(0xffdfbe, 1.8);
    gSun.position.set(2.5, 4, 2.5);
    const gRim = new T.DirectionalLight(0x7dd3fc, 0.65);
    gRim.position.set(-2, 1.5, -2);
    gunScene.add(gSun, gRim);
    gunPivot = new T.Group();
    gunPivot.position.set(0.24, -0.21, -0.44);
    gunScene.add(gunPivot);

    muzzleFlash = new T.Group();
    const mfMat = new T.MeshBasicMaterial({ color: 0xffd257, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    const mfCore = new T.Mesh(new T.OctahedronGeometry(0.085, 0), mfMat);
    const mfP1 = new T.Mesh(new T.PlaneGeometry(0.32, 0.09), mfMat);
    const mfP2 = new T.Mesh(new T.PlaneGeometry(0.09, 0.32), mfMat);
    muzzleFlash.add(mfCore, mfP1, mfP2);
    muzzleFlash.visible = false;
    muzzleLight = new T.PointLight(0xffa733, 0, 4.2);

    // Mặt đất 124x124 & đường nhựa
    box(124, 1, 124, 0xffffff, 0, -0.5, 0, scene, "ground", 16, 16, false, true);
    buildGrassPatches();
    box(120, 0.05, 10.6, 0x8f9296, 0, 0.005, 0, scene, "asphalt", 10, 1, false, true);
    box(10.6, 0.05, 120, 0x8f9296, 0, 0.01, 0, scene, "asphalt", 1, 10, false, true);
    box(11.4, 0.06, 11.4, 0x7e8185, 0, 0.018, 0, scene, "asphalt", 1, 1, false, true);

    const lineMat = getStdMat(0xc8c0ae, null, 1, 1, { r: 0.92, m: 0.0 });
    const dashX = getCachedGeo("dashX", () => new T.BoxGeometry(3.4, 0.07, 0.32));
    const dashZ = getCachedGeo("dashZ", () => new T.BoxGeometry(0.32, 0.07, 3.4));
    for (let i = -52; i <= 52; i += 8) {
      if (Math.abs(i) < 8) continue;
      const dx = new T.Mesh(dashX, lineMat); dx.position.set(i, 0.012, 0); scene.add(dx);
      const dz = new T.Mesh(dashZ, lineMat); dz.position.set(0, 0.017, i); scene.add(dz);
    }
    const cwX = getCachedGeo("cwX", () => new T.BoxGeometry(2.1, 0.072, 0.55));
    const cwZ = getCachedGeo("cwZ", () => new T.BoxGeometry(0.55, 0.072, 2.1));
    for (let i = -4; i <= 4; i += 2) {
      [[-7.2, i], [7.2, i]].forEach(([x, z]) => {
        const m = new T.Mesh(cwX, lineMat); m.position.set(x, 0.018, z); scene.add(m);
      });
      [[i, -7.2], [i, 7.2]].forEach(([x, z]) => {
        const m = new T.Mesh(cwZ, lineMat); m.position.set(x, 0.018, z); scene.add(m);
      });
    }

    const poleMat = getStdMat(0x2d3238, "gunMetal", 1, 1, { r: 0.45, m: 0.72 });
    const poleGeo = getCachedGeo("lampPole", () => new T.BoxGeometry(0.24, 6.2, 0.24));
    const armGeo = getCachedGeo("lampArm", () => new T.BoxGeometry(0.95, 0.16, 0.22));
    const bulbGeo = getCachedGeo("lampBulb", () => new T.BoxGeometry(0.58, 0.14, 0.42));
    [[-6.2, -24], [6.2, -24], [-6.2, 24], [6.2, 24], [-24, -6.2], [24, -6.2], [-24, 6.2], [24, 6.2]].forEach(([x, z], i) => {
      const pole = new T.Mesh(poleGeo, poleMat);
      pole.position.set(x, 3.1, z);
      pole.castShadow = !isMobile;
      scene.add(pole);
      const arm = new T.Mesh(armGeo, poleMat);
      arm.position.set(x + (x < 0 ? 0.35 : -0.35), 6.18, z);
      scene.add(arm);
      const bulbMat = new T.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xf59e0b, emissiveIntensity: 1.4, roughness: 0.3 });
      const bulb = new T.Mesh(bulbGeo, bulbMat);
      bulb.position.set(x + (x < 0 ? 0.6 : -0.6), 6.08, z);
      scene.add(bulb);
      lampBulbs.push({ mat: bulbMat, phase: i * 1.9, flicker: i % 3 === 1 });
      if (!isMobile && (i === 0 || i === 3)) {
        const pl = new T.PointLight(0xffb454, 0.8, 18);
        pl.position.set(x, 5.8, z);
        scene.add(pl);
      }
    });

    WALLS.forEach(([x, z, w, d, h, c, kind]) => {
      if (kind === "car") {
        const g = new T.Group();
        const body = box(w, 0.9, d, c, 0, 0.55, 0, g, "car", 1, 1, true, true);
        const cabin = box(w * 0.84, 0.7, d * 0.5, 0x262f38, 0, 1.32, -0.15, g, "car", 1, 1, true, true);
        box(w * 0.76, 0.42, d * 0.52, 0x16202a, 0, 1.32, -0.15, g, null, 1, 1, false, false);
        const wheelGeo = getCachedGeo("wheel", () => new T.BoxGeometry(0.32, 0.55, 0.82));
        const wheelMat = getStdMat(0x18191b, null, 1, 1, { r: 0.95, m: 0.05 });
        [[-w / 2 + 0.04, -d / 3], [w / 2 - 0.04, -d / 3], [-w / 2 + 0.04, d / 3], [w / 2 - 0.04, d / 3]].forEach(([wx, wz]) => {
          const wh = new T.Mesh(wheelGeo, wheelMat);
          wh.position.set(wx, 0.28, wz);
          g.add(wh);
        });
        g.position.set(x, 0, z);
        scene.add(g);
        wallMeshes.push(body, cabin);
      } else {
        const ru = Math.max(1, Math.round(Math.max(w, d) / (kind === "crate" ? 2.4 : 4.2)));
        const rv = Math.max(1, Math.round(h / (kind === "crate" ? 2.4 : 3.6)));
        wallMeshes.push(box(w, h, d, c, x, h / 2, z, scene, kind, ru, rv, true, true));
      }
    });

    buildEnvironmentProps();
    createDustParticles();

    CHESTS.forEach((c, i) => {
      const g = new T.Group();
      const isGold = i === CHESTS.length - 1;
      box(1.45, 0.9, 1.05, c.color, 0, 0.45, 0, g, "crate", 1, 1, true, true);
      box(1.52, 0.14, 1.12, 0x272c33, 0, 0.93, 0, g, "gunMetal", 1, 1, false, false);
      const strip = new T.Mesh(
        getCachedGeo("cStrip", () => new T.BoxGeometry(1.54, 0.07, 1.14)),
        getStdMat(c.accent, null, 1, 1, { r: 0.25, m: 0.2, em: c.accent, ei: isGold ? 1.5 : 1.0 })
      );
      strip.position.y = 0.68;
      g.add(strip);

      const ring = new T.Mesh(
        getCachedGeo("cRing", () => new T.RingGeometry(0.95, 1.18, 24)),
        new T.MeshBasicMaterial({ color: c.accent, transparent: true, opacity: 0.58, side: T.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06;
      g.add(ring);

      if (isGold) {
        const beam = new T.Mesh(
          new T.CylinderGeometry(0.08, 0.34, 18, 12, 1, true),
          new T.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.32, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending })
        );
        beam.position.y = 9;
        g.add(beam);
        const pl = new T.PointLight(0xf59e0b, 1.1, 12);
        pl.position.y = 1.6;
        g.add(pl);
      }
      g.position.set(c.x, 0, c.z);
      scene.add(g);
      chestGroups.push(g);
    });

    zone = new T.Mesh(
      new T.CylinderGeometry(1, 1, 18, 48, 1, true),
      new T.MeshBasicMaterial({ color: 0x84cc16, transparent: true, opacity: 0.24, side: T.DoubleSide, depthWrite: false })
    );
    scene.add(zone);
    ray = new T.Raycaster();
    renderer.domElement.addEventListener("pointerdown", onCanvasDown);
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(resizeRenderer);
      ro.observe(wrap);
    }
    resizeRenderer();
    updateRotatePrompt();
    return true;
  }

  function makeNameTag(name, hp, isMate) {
    const c = document.createElement("canvas");
    c.width = 192; c.height = 48;
    const g = c.getContext("2d");
    g.clearRect(0, 0, 192, 48);
    g.fillStyle = "rgba(12,15,19,0.78)";
    g.fillRect(16, 2, 160, 42);
    g.font = "bold 18px system-ui, sans-serif";
    g.textAlign = "center";
    g.fillStyle = isMate ? "#4ade80" : "#f8fafc";
    g.fillText((name || "").slice(0, 12), 96, 22);
    g.fillStyle = "#1e293b";
    g.fillRect(28, 30, 136, 8);
    g.fillStyle = hp > 50 ? (isMate ? "#22c55e" : "#ef4444") : hp > 25 ? "#f59e0b" : "#dc2626";
    g.fillRect(28, 30, Math.max(0, Math.min(1, hp / 100)) * 136, 8);
    return c;
  }

  function model(k) {
    if (models[k]) return models[k];
    const g = new T.Group(), color = SLOT_META[k.slice(1)]?.hex || 0x38bdf8;
    const torso = box(0.76, 0.92, 0.42, color, 0, 1.04, 0, g, null, 1, 1, true, false);
    const vest = box(0.84, 0.58, 0.5, 0x20262e, 0, 1.06, 0, g, "gunMetal", 1, 1, true, false);
    const head = box(0.46, 0.46, 0.46, 0xedc6a4, 0, 1.78, 0, g, null, 1, 1, true, false);
    const helmet = box(0.55, 0.24, 0.55, color, 0, 1.98, 0, g, null, 1, 1, true, false);
    const visor = new T.Mesh(
      getCachedGeo("pVisor", () => new T.BoxGeometry(0.44, 0.12, 0.1)),
      getStdMat(0x22d3ee, null, 1, 1, { r: 0.2, m: 0.3, em: mate(k) ? 0x22c55e : 0xf97316, ei: 1.0 })
    );
    visor.position.set(0, 1.8, -0.23);
    g.add(visor);
    const legL = box(0.25, 0.62, 0.29, 0x262c34, -0.19, 0.31, 0, g, null, 1, 1, true, false);
    const legR = box(0.25, 0.62, 0.29, 0x262c34, 0.19, 0.31, 0, g, null, 1, 1, true, false);
    const armL = box(0.19, 0.56, 0.19, color, -0.49, 1.15, 0, g, null, 1, 1, true, false);
    const armR = box(0.19, 0.56, 0.19, color, 0.49, 1.15, -0.14, g, null, 1, 1, true, false);
    box(0.12, 0.14, 0.95, 0x1c2026, 0.34, 1.24, -0.48, g, "gunMetal", 1, 1, false, false);

    const shadowDisc = new T.Mesh(
      getCachedGeo("pShadow", () => new T.CircleGeometry(0.62, 16)),
      new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.04;
    g.add(shadowDisc);

    const muzzle = new T.Mesh(
      getCachedGeo("mOct", () => new T.OctahedronGeometry(0.15, 0)),
      new T.MeshBasicMaterial({ color: 0xffd257, blending: T.AdditiveBlending })
    );
    muzzle.position.set(0.34, 1.26, -1.0);
    muzzle.visible = false;
    g.add(muzzle);

    const tagCanvas = makeNameTag(pName(k), 100, mate(k));
    const tagTex = new T.CanvasTexture(tagCanvas);
    const tagMat = new T.SpriteMaterial({ map: tagTex, transparent: true, depthTest: !mate(k) });
    const tag = new T.Sprite(tagMat);
    tag.scale.set(2.0, 0.5, 1);
    tag.position.set(0, 2.55, 0);
    g.add(tag);

    const bodyParts = [torso, vest, legL, legR, armL, armR];
    const headParts = [head, helmet, visor];
    bodyParts.forEach((p) => (p.userData = { k, head: false }));
    headParts.forEach((p) => (p.userData = { k, head: true }));
    scene.add(g);

    return (models[k] = {
      g, parts: [...bodyParts, ...headParts], legL, legR, armL, armR, muzzle,
      muzzleT: 0, walk: 0, lastX: 0, lastZ: 0, tag, tagTex, tagHp: -1, tagMate: mate(k),
    });
  }

  const newGun = (id) => ({ id, ammo: GUNS[id].mag, res: GUNS[id].res });

  function clearFx() {
    [fxList, tracers, sparks, projectiles].forEach((arr) => {
      while (arr.length) {
        const it = arr.pop();
        const obj = it.m || it.line;
        scene.remove(obj);
        if (!it.sharedGeo) obj.geometry?.dispose();
        obj.material?.dispose();
      }
    });
    pings.length = 0;
  }

  function spawn(first) {
    let c = state.participants?.[myKey]?.corner ?? 0;
    if (!first) {
      const foes = Object.entries(state.players || {}).filter(([k, p]) => k !== myKey && !mate(k) && p.hp > 0);
      const score = ([x, z]) => Math.min(120, ...foes.map(([, p]) => Math.hypot(p.x - x, p.z - z))) + Math.random() * 8;
      c = CORNERS.map(score).indexOf(Math.max(...CORNERS.map(score)));
    }
    const [x, z] = CORNERS[c] || CORNERS[0];
    me = {
      x, y: 0, z, vx: 0, vz: 0, vy: 0, yaw: Math.atan2(-x, -z), pitch: 0, hp: 100, ar: 0,
      inv: serverNow() + 2000,
      guns: [null, null, newGun("glock")],
      items: { grenade: 2, smoke: 2, medkit: 1 },
      cur: 2, reload: 0, reloadDur: 1400, healEnd: 0, healDur: 2500, respawn: 0,
    };
    scoped = false; ads = false; firing = false;
    setSprintToggle(false);
    recoilPitch = 0; recoilKick = 0; dmgFlash = 0;
    setScope(false);
    updateGunModel();
    save({ x, y: 0, z, yaw: me.yaw, hp: 100 });
  }

  function setScope(on) {
    const w = me?.guns[me.cur];
    const z = w && GUNS[w.id] ? GUNS[w.id].scope : 1;
    const canZoom = on && me?.hp > 0 && !me.healEnd && !me.reload;
    if (canZoom) setSprintToggle(false);
    ads = canZoom && z === 1;
    scoped = canZoom && z > 1;
    scopeEl.className = "fps-scope" + (scoped ? ` on x${z}` : "");
    scopeTag.textContent = scoped ? `x${z}` : "";
    cross.style.display = scoped ? "none" : "block";
    cross.classList.toggle("ads", ads);
    scopeBtn?.classList.toggle("on", ads || scoped);
    if (gunPivot) gunPivot.visible = !scoped && me?.hp > 0;
  }

  function selectSlot(i) {
    if (!alive()) return;
    if (i < 3) {
      if (!me.guns[i]) return;
      me.cur = i; me.reload = 0; me.healEnd = 0;
      setScope(false);
      updateGunModel();
      tone(520, 0.05, 0.04, "sine", 700);
    } else if (i === 3) throwUtility("grenade");
    else if (i === 4) throwUtility("smoke");
    else if (i === 5) useMedkit();
  }

  function spawnTracer(from, to, color = 0xffd257) {
    const geo = new T.BufferGeometry().setFromPoints([from, to]);
    const mat = new T.LineBasicMaterial({ color, transparent: true, opacity: 0.92, blending: T.AdditiveBlending });
    const line = new T.Line(geo, mat);
    scene.add(line);
    tracers.push({ line, life: 0.075, max: 0.075, sharedGeo: false });
  }

  function spawnSparks(pos, color = 0xffb703, n = 4, isDust = false) {
    const geo = getCachedGeo(isDust ? "puffGeo" : "sparkGeo", () =>
      isDust ? new T.BoxGeometry(0.18, 0.14, 0.18) : new T.BoxGeometry(0.075, 0.075, 0.075)
    );
    for (let i = 0; i < n; i++) {
      const mat = new T.MeshBasicMaterial({ color, transparent: true, opacity: isDust ? 0.68 : 0.95 });
      const m = new T.Mesh(geo, mat);
      m.position.copy(pos);
      scene.add(m);
      sparks.push({
        m,
        vx: (Math.random() - 0.5) * (isDust ? 3.2 : 7.5),
        vy: (isDust ? 1.2 : 1.8) + Math.random() * (isDust ? 2.4 : 4.5),
        vz: (Math.random() - 0.5) * (isDust ? 3.2 : 7.5),
        life: (isDust ? 0.38 : 0.22) + Math.random() * 0.18,
        max: isDust ? 0.56 : 0.4,
        dust: isDust,
        sharedGeo: true,
      });
    }
  }

  function shoot() {
    if (!alive() || me.healEnd) return;
    const w = me.guns[me.cur];
    if (!w || !GUNS[w.id]) return;
    const s = GUNS[w.id], now = performance.now();
    if (me.reload || now - lastShot < s.rate) return;
    if (!w.ammo) {
      if (w.res > 0) return reload();
      lastShot = now + 180;
      tone(180, 0.04, 0.05, "square", 110);
      return;
    }
    lastShot = now;
    w.ammo--;
    me.inv = 0;
    const zoomMod = scoped ? 0.52 : ads ? 0.72 : 1;
    recoilPitch += s.recoil * zoomMod;
    recoilKick = Math.min(0.24, recoilKick + 0.13);
    muzzleTimer = 0.055;

    if (now - lastShotEvt > 180) {
      lastShotEvt = now;
      send({ t: "shot", w: w.id });
    }

    const targets = [...wallMeshes], dmg = {};
    Object.entries(models).forEach(([k, m]) => {
      if (k !== myKey && !mate(k) && state.players?.[k]?.hp > 0) targets.push(...m.parts);
    });
    camera.updateMatrixWorld();
    const spr = s.spr * (scoped ? 0.22 : ads ? 0.58 : 1);
    const startPt = camera.position.clone().add(
      new T.Vector3(scoped ? 0 : 0.18, -0.15, -0.45).applyQuaternion(camera.quaternion)
    );
    let headshot = false;
    for (let i = 0; i < s.pel; i++) {
      ray.setFromCamera(new T.Vector2((Math.random() - 0.5) * spr, (Math.random() - 0.5) * spr), camera);
      const hit = ray.intersectObjects(targets, false)[0];
      const endPt = hit ? hit.point : ray.ray.at(90, new T.Vector3());
      if (i === 0 || s.pel <= 2) spawnTracer(startPt, endPt);
      if (hit) {
        const u = hit.object.userData;
        if (u?.k) {
          if (u.head) headshot = true;
          dmg[u.k] = (dmg[u.k] || 0) + s.dmg * (u.head ? 2 : 1);
          spawnSparks(hit.point, u.head ? 0xfacc15 : 0xef4444, u.head ? 5 : 3, false);
        } else if (i === 0 || s.pel <= 2) {
          spawnSparks(hit.point, 0xffb703, 3, false);
        }
      } else if ((i === 0 || s.pel <= 2) && ray.ray.direction.y < -0.02) {
        const tGround = -ray.ray.origin.y / ray.ray.direction.y;
        if (tGround > 1 && tGround < 85) {
          const gPt = ray.ray.at(tGround, new T.Vector3());
          spawnSparks(gPt, 0x9c8b78, 3, true);
        }
      }
    }
    if (Object.keys(dmg).length) {
      hitTimer = 0.16;
      Object.entries(dmg).forEach(([to, d]) => send({ t: "hit", to, dmg: d }));
      tone(headshot ? 2100 : 1450, 0.065, 0.075, "triangle", headshot ? 1400 : 900);
    }
    gunSfx(w.id, 0);
  }

  function reload() {
    if (!alive() || me.reload) return;
    const w = me.guns[me.cur];
    if (w && GUNS[w.id] && w.ammo < GUNS[w.id].mag && w.res > 0) {
      setScope(false);
      me.reloadDur = w.id === "m249" ? 2100 : w.id === "awm" ? 1750 : 1350;
      me.reload = performance.now() + me.reloadDur;
      tone(340, 0.08, 0.05, "square", 220);
    }
  }

  const jump = () => { if (alive() && me.y === 0) { me.vy = 7.7; tone(220, 0.06, 0.03, "sine", 340); } };

  function throwUtility(kind) {
    if (!alive() || !me.items[kind]) return;
    me.items[kind]--;
    camera.updateMatrixWorld();
    const dir = new T.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const origin = camera.position.clone();
    ray.set(origin, dir);
    let dist = 19;
    if (dir.y < -0.05) dist = Math.min(dist, (origin.y - 0.3) / -dir.y);
    const hit = ray.intersectObjects(wallMeshes, false)[0];
    if (hit && hit.distance < dist) dist = Math.max(1.2, hit.distance - 0.85);
    const tx = Math.max(-HALF + 2, Math.min(HALF - 2, origin.x + dir.x * dist));
    const tz = Math.max(-HALF + 2, Math.min(HALF - 2, origin.z + dir.z * dist));
    send({ t: kind, sx: Math.round(me.x * 10) / 10, sz: Math.round(me.z * 10) / 10, x: Math.round(tx * 10) / 10, z: Math.round(tz * 10) / 10 });
    tone(kind === "grenade" ? 280 : 480, 0.12, 0.06, "triangle", 190);
  }

  function useMedkit() {
    if (!alive() || !me.items.medkit || me.hp >= 100 || me.healEnd) return;
    setScope(false);
    setSprintToggle(false);
    me.healDur = 2400;
    me.healEnd = performance.now() + me.healDur;
    tone(480, 0.1, 0.04, "sine", 620);
  }

  function launchProjectile(type, sx, sz, tx, tz, by = "") {
    const m = new T.Mesh(
      getCachedGeo(type === "grenade" ? "prGren" : "prSmk", () =>
        type === "grenade" ? new T.SphereGeometry(0.18, 10, 8) : new T.CylinderGeometry(0.11, 0.11, 0.34, 8)
      ),
      new T.MeshBasicMaterial({ color: type === "grenade" ? 0xef4444 : 0x9ca3af })
    );
    m.position.set(sx, 1.5, sz);
    scene.add(m);
    projectiles.push({ m, type, sx, sz, tx, tz, by, t: 0, dur: 0.42, sharedGeo: true });
  }

  function spawnFx(type, x, z) {
    if (type === "grenade") {
      const m = new T.Mesh(
        getCachedGeo("boomSph", () => new T.SphereGeometry(5.2, 16, 12)),
        new T.MeshBasicMaterial({ color: 0xff8c1a, transparent: true, opacity: 0.78, depthWrite: false, blending: T.AdditiveBlending })
      );
      m.position.set(x, 1.4, z);
      scene.add(m);
      fxList.push({ m, life: 0.55, max: 0.55, grow: 1.5, sharedGeo: true });
      spawnSparks(new T.Vector3(x, 1.2, z), 0xffd257, 10, false);
      spawnSparks(new T.Vector3(x, 0.8, z), 0x7c746c, 6, true);
      boomSfx(me ? Math.hypot(me.x - x, me.z - z) : 0);
    } else {
      const smkGeo = getCachedGeo("smkSph", () => new T.SphereGeometry(3.8, 12, 10));
      for (let i = 0; i < 4; i++) {
        const ox = (i === 0 ? 0 : Math.cos(i * 2.1) * 2.2);
        const oz = (i === 0 ? 0 : Math.sin(i * 2.1) * 2.2);
        const m = new T.Mesh(
          smkGeo,
          new T.MeshBasicMaterial({ color: 0x9ea5ad, transparent: true, opacity: 0.8, depthWrite: false })
        );
        m.scale.setScalar(i === 0 ? 1.15 : 0.85);
        m.position.set(x + ox, 2.2 + (i % 2) * 0.8, z + oz);
        scene.add(m);
        fxList.push({ m, life: 8.5, max: 8.5, grow: 0.25, sharedGeo: true });
      }
      tone(280, 0.35, 0.06, "sine", 140);
    }
  }

  function damage(d, by) {
    if (!alive() || me.inv > serverNow()) return;
    const soak = Math.min(me.ar, d);
    me.ar -= soak;
    me.hp = Math.max(0, me.hp - (d - soak));
    dmgFlash = 0.28;
    save({ hp: me.hp });
    tone(190, 0.14, 0.08, "sawtooth", 90);
    if (me.hp > 0) return;
    setScope(false);
    setSprintToggle(false);
    updateGunModel();
    runTransaction(ref(db, `${path}/players/${myKey}/d`), (n) => (n || 0) + 1);
    if (by && by !== myKey && !mate(by)) {
      runTransaction(ref(db, `${path}/players/${by}/k`), (n) => (n || 0) + 1);
    }
    send({ t: "die", by: by || "" });
    if (state.mode !== "survival") {
      me.respawn = performance.now() + (state.mode === "timed" ? 700 : 2000);
    }
  }

  function blocked(x, z, pad = 0.54) {
    return WALLS.some(([wx, wz, w, d]) => Math.abs(x - wx) < w / 2 + pad && Math.abs(z - wz) < d / 2 + pad);
  }

  function openChest(i) {
    const c = CHESTS[i], once = state.mode === "survival" && i === CHESTS.length - 1;
    runTransaction(ref(db, `${path}/chests/c${i}`), (t) =>
      t > serverNow() ? undefined : serverNow() + (once ? 1e9 : c.cd * 1000)
    ).then((r) => {
      if (!r.committed || !alive()) return;
      const gId = c.guns[Math.floor(Math.random() * c.guns.length)];
      const itId = c.items[Math.floor(Math.random() * c.items.length)];
      const gx = blocked(c.x, c.z + 1.8, 0.4) ? c.x : c.x + (Math.random() - 0.5) * 1.4;
      const gz = blocked(c.x, c.z + 1.8, 0.4) ? c.z : c.z + 1.8;
      const ix = blocked(c.x, c.z - 1.8, 0.4) ? c.x : c.x + (Math.random() - 0.5) * 1.4;
      const iz = blocked(c.x, c.z - 1.8, 0.4) ? c.z : c.z - 1.8;
      push(ref(db, `${path}/drops`), { kind: "gun", id: gId, x: gx, z: gz });
      push(ref(db, `${path}/drops`), { kind: "item", id: itId, x: ix, z: iz });
      me.ar = Math.min(50, me.ar + 25);
      addFeed(`Mở rương nhận +25 giáp`, "info");
      tone(880, 0.18, 0.07, "triangle", 1220);
    });
  }

  function pickupDrop() {
    if (!alive() || !activeDrop) return;
    const { key, d } = activeDrop;
    runTransaction(ref(db, `${path}/drops/${key}`), (cur) => (cur ? null : undefined)).then((r) => {
      if (!r.committed || !alive()) return;
      if (d.kind === "item" && ITEMS[d.id]) {
        me.items[d.id] = (me.items[d.id] || 0) + 1;
      } else if (GUNS[d.id]) {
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
      tone(1040, 0.09, 0.06, "triangle", 1320);
    });
  }

  const nearChest = () => CHESTS.findIndex((c, i) => chestGroups[i]?.visible && Math.hypot(me.x - c.x, me.z - c.z) < 2.35);

  function stepSelf(dt, now) {
    if (me.respawn && now > me.respawn && live()) return spawn(false);
    if (!alive()) return;
    if (me.healEnd && now >= me.healEnd) {
      me.healEnd = 0;
      me.items.medkit = Math.max(0, me.items.medkit - 1);
      me.hp = Math.min(100, me.hp + 60);
      save({ hp: me.hp });
      addFeed("+60 Máu", "info");
      tone(720, 0.22, 0.07, "sine", 980);
    }

    const ix = move.x + (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    const iz = move.z + (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    const mag = Math.hypot(ix, iz);
    const moving = mag > 0.08;

    // Mặc định là đi bộ; chỉ chạy khi nhấn nút Chạy hoặc giữ Shift
    sprinting = moving && !me.healEnd && !scoped && !ads && (keys.ShiftLeft || keys.ShiftRight || sprintToggle);
    const speedBase = me.healEnd ? 3.0 : (scoped || ads) ? 4.2 : sprinting ? 9.8 : 6.2;

    const dirX = moving ? ix / Math.max(1, mag) : 0;
    const dirZ = moving ? iz / Math.max(1, mag) : 0;
    const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
    const targetVx = (dirX * cos + dirZ * sin) * speedBase;
    const targetVz = (dirZ * cos - dirX * sin) * speedBase;

    // Gia tốc/giảm tốc mượt mà
    const accel = moving ? 14 : 18;
    const smooth = 1 - Math.exp(-accel * dt);
    me.vx = (me.vx || 0) + (targetVx - (me.vx || 0)) * smooth;
    me.vz = (me.vz || 0) + (targetVz - (me.vz || 0)) * smooth;

    const nx = me.x + me.vx * dt;
    const nz = me.z + me.vz * dt;
    if (!blocked(nx, me.z)) me.x = nx; else me.vx = 0;
    if (!blocked(me.x, nz)) me.z = nz; else me.vz = 0;

    const curSpeed = Math.hypot(me.vx, me.vz);
    if (curSpeed > 0.35 && me.y === 0) walkBob += dt * (sprinting ? 13.0 : 8.5) * Math.min(1, curSpeed / 6.2);

    me.vy -= 21 * dt;
    me.y = Math.max(0, me.y + me.vy * dt);
    if (!me.y) me.vy = 0;

    if (me.reload && now > me.reload) {
      const w = me.guns[me.cur];
      if (w && GUNS[w.id]) {
        const n = Math.min(GUNS[w.id].mag - w.ammo, w.res);
        w.ammo += n; w.res -= n;
        tone(680, 0.07, 0.05, "triangle", 860);
      }
      me.reload = 0;
    }

    recoilPitch *= Math.pow(0.0008, dt);
    recoilKick *= Math.pow(0.0004, dt);
    if (muzzleTimer > 0) {
      muzzleTimer -= dt;
      muzzleFlash.visible = !scoped;
      muzzleFlash.rotation.z += dt * 45;
      muzzleLight.intensity = scoped ? 0 : 2.8;
    } else {
      muzzleFlash.visible = false;
      muzzleLight.intensity = 0;
    }
    if (firing) shoot();

    const ci = nearChest();
    nearC = ci < 0 ? 0 : nearC + dt;
    if (nearC > 0.45) { nearC = 0; openChest(ci); }

    let best = null, bestD = 2.6;
    Object.entries(state.drops || {}).forEach(([k, d]) => {
      const dist = Math.hypot(me.x - d.x, me.z - d.z);
      if (dist < bestD) { bestD = dist; best = { key: k, d }; }
    });
    activeDrop = best;
    if (best) {
      const name = best.d.kind === "gun" ? GUNS[best.d.id]?.n : ITEMS[best.d.id]?.n;
      if (name) {
        pickupEl.innerHTML = `${ICONS[best.d.id] || ""}<span>Nhặt ${name}</span>`;
        pickupEl.classList.add("on");
      }
    } else pickupEl.classList.remove("on");

    if (now - lastSend > 66) {
      lastSend = now;
      const r = (v) => Math.round(v * 100) / 100;
      save({ x: r(me.x), y: r(me.y), z: r(me.z), yaw: r(me.yaw) });
    }
  }

  const radius = () => Math.max(8, 84 - Math.max(0, (serverNow() - (state?.start || 0)) / 1000 - 90) * 0.9);

  function drawRadar() {
    if (!me || !state) return;
    const g = radarCtx, S = 192, C = S / 2, sc = S / (HALF * 2.1);
    g.clearRect(0, 0, S, S);
    g.fillStyle = "rgba(12,15,19,0.88)";
    g.fillRect(0, 0, S, S);

    // 4 bãi cỏ xanh trên radar
    g.fillStyle = "rgba(52,102,42,0.42)";
    [[-32, -32], [32, -32], [-32, 32], [32, 32]].forEach(([px, pz]) => {
      g.fillRect(C + (px - 17) * sc, C + (pz - 17) * sc, 34 * sc, 34 * sc);
    });

    g.fillStyle = "rgba(100,108,118,0.32)";
    g.fillRect(0, C - 8, S, 16);
    g.fillRect(C - 8, 0, 16, S);

    g.fillStyle = "rgba(148,158,168,0.48)";
    WALLS.forEach(([wx, wz, w, d, , , kind]) => {
      if (kind === "crate") return;
      g.fillRect(C + (wx - w / 2) * sc, C + (wz - d / 2) * sc, Math.max(2, w * sc), Math.max(2, d * sc));
    });

    if (state.mode === "survival") {
      g.strokeStyle = "#84cc16"; g.lineWidth = 3;
      g.beginPath(); g.arc(C, C, radius() * sc, 0, Math.PI * 2); g.stroke();
    }

    CHESTS.forEach((c, i) => {
      if (!chestGroups[i]?.visible) return;
      g.fillStyle = i === CHESTS.length - 1 ? "#facc15" : "#22d3ee";
      g.fillRect(C + c.x * sc - 4, C + c.z * sc - 4, 8, 8);
    });

    const now = performance.now();
    for (let i = pings.length - 1; i >= 0; i--) {
      if (now > pings[i].exp) { pings.splice(i, 1); continue; }
      const alpha = (pings[i].exp - now) / 1800;
      g.fillStyle = `rgba(239,68,68,${alpha.toFixed(2)})`;
      g.beginPath(); g.arc(C + pings[i].x * sc, C + pings[i].z * sc, 5 + (1 - alpha) * 5, 0, Math.PI * 2); g.fill();
    }

    Object.entries(state.players || {}).forEach(([k, p]) => {
      if (k === myKey || p.hp <= 0 || !mate(k)) return;
      g.fillStyle = "#22c55e";
      g.beginPath(); g.arc(C + p.x * sc, C + p.z * sc, 5.5, 0, Math.PI * 2); g.fill();
    });

    const px = C + me.x * sc, py = C + me.z * sc;
    const ang = Math.atan2(-Math.cos(me.yaw), -Math.sin(me.yaw));
    g.fillStyle = "rgba(245,158,11,0.26)";
    g.beginPath(); g.moveTo(px, py);
    g.arc(px, py, 24, ang - 0.55, ang + 0.55); g.closePath(); g.fill();
    g.fillStyle = "#fbbf24";
    g.beginPath(); g.arc(px, py, 5.5, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#0a0c0f"; g.lineWidth = 2; g.stroke();
  }

  function syncDrops() {
    const cur = state?.drops || {};
    Object.keys(drops).forEach((k) => {
      if (!cur[k]) {
        scene.remove(drops[k]);
        delete drops[k];
      }
    });
    Object.entries(cur).forEach(([k, d]) => {
      if (drops[k]) return;
      const col = d.kind === "gun" ? (GUNS[d.id]?.color ?? 0x94a3b8) : (ITEMS[d.id]?.hex ?? 0x22c55e);
      const g = new T.Group();
      if (d.kind === "gun") {
        box(0.22, 0.24, 0.92, col, 0, 0.48, 0, g, "gunMetal", 1, 1, false, false);
        box(0.1, 0.22, 0.16, 0x1a1e24, 0, 0.34, 0.12, g, "gunMetal", 1, 1, false, false);
      } else {
        box(0.54, 0.36, 0.54, col, 0, 0.46, 0, g, null, 1, 1, false, false);
        if (d.id === "medkit") box(0.26, 0.06, 0.26, 0xffffff, 0, 0.66, 0, g, null, 1, 1, false, false);
      }
      const ring = new T.Mesh(
        getCachedGeo("dRing", () => new T.RingGeometry(0.45, 0.6, 18)),
        new T.MeshBasicMaterial({ color: d.kind === "gun" ? 0xf59e0b : col, transparent: true, opacity: 0.72, side: T.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08;
      g.add(ring);
      g.position.set(d.x, 0, d.z);
      scene.add(g);
      drops[k] = g;
    });
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (contextLost || !renderer || !scene || !camera) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;
    idleTime += dt;
    resizeRenderer();

    if (dustPoints && dustPositions) {
      for (let i = 0; i < dustSpeeds.length; i++) {
        const idx = i * 3;
        dustPositions[idx] += Math.sin(idleTime * 0.4 + i) * dt * 0.35;
        dustPositions[idx + 1] += dt * dustSpeeds[i] * 0.35;
        if (dustPositions[idx + 1] > 11.5) dustPositions[idx + 1] = 0.5;
      }
      dustPoints.geometry.attributes.position.needsUpdate = true;
    }

    for (let i = 0; i < lampBulbs.length; i++) {
      const lb = lampBulbs[i];
      if (lb.flicker) {
        const f = Math.sin(idleTime * 9.5 + lb.phase) * Math.sin(idleTime * 23.0 + lb.phase);
        lb.mat.emissiveIntensity = f > 0.6 ? 0.35 : 1.45;
      }
    }

    if (!state?.players || !me) {
      renderer.clear();
      renderer.render(scene, camera);
      return;
    }
    stepSelf(dt, now);

    zone.visible = state.mode === "survival";
    zone.scale.set(radius(), 1, radius());
    zoneClock += dt;
    if (zone.visible && zoneClock > 1) {
      zoneClock = 0;
      if (Math.hypot(me.x, me.z) > radius()) {
        me.inv = 0;
        damage(8);
        addFeed("Ngoài vùng an toàn! -8 máu", "kill");
      }
    }

    const activePlayers = state.players || {};
    Object.keys(models).forEach((k) => { if (!activePlayers[k]) models[k].g.visible = false; });

    Object.entries(activePlayers).forEach(([k, p]) => {
      const m = model(k);
      m.g.visible = k !== myKey && p.hp > 0;
      if (!m.g.visible) return;
      const moved = Math.hypot(p.x - m.lastX, p.z - m.lastZ);
      m.lastX = p.x; m.lastZ = p.z;
      if (moved > 0.01) {
        m.walk += dt * 11;
        const swing = Math.sin(m.walk) * 0.45;
        m.legL.rotation.x = swing;
        m.legR.rotation.x = -swing;
        m.armL.rotation.x = -swing * 0.6;
      } else {
        m.legL.rotation.x *= 0.85; m.legR.rotation.x *= 0.85; m.armL.rotation.x *= 0.85;
      }
      const posT = Math.min(1, dt * 14);
      m.g.position.lerp(new T.Vector3(p.x, p.y, p.z), posT);
      m.g.rotation.y = lerpAngle(m.g.rotation.y, p.yaw || 0, Math.min(1, dt * 14));

      if (m.muzzleT > 0) { m.muzzleT -= dt; m.muzzle.visible = true; } else m.muzzle.visible = false;
      const isM = mate(k);
      if (m.tagHp !== p.hp || m.tagMate !== isM) {
        m.tagHp = p.hp; m.tagMate = isM;
        const nextC = makeNameTag(pName(k), p.hp, isM);
        m.tagTex.image = nextC;
        m.tagTex.needsUpdate = true;
        m.tag.material.depthTest = !isM;
      }
    });

    chestGroups.forEach((m, i) => (m.visible = !(state.chests?.[`c${i}`] > serverNow())));
    Object.values(drops).forEach((g) => {
      g.rotation.y += dt * 1.9;
      if (g.children[0]) g.children[0].position.y = 0.48 + Math.sin(now * 0.004) * 0.08;
    });

    for (let i = projectiles.length - 1; i >= 0; i--) {
      const pr = projectiles[i];
      pr.t += dt;
      const u = Math.min(1, pr.t / pr.dur);
      pr.m.position.set(
        pr.sx + (pr.tx - pr.sx) * u,
        1.5 * (1 - u) + Math.sin(u * Math.PI) * 3.8 + 0.3,
        pr.sz + (pr.tz - pr.sz) * u
      );
      pr.m.rotation.x += dt * 9;
      if (u >= 1) {
        scene.remove(pr.m);
        if (!pr.sharedGeo) pr.m.geometry.dispose();
        pr.m.material.dispose();
        projectiles.splice(i, 1);
        spawnFx(pr.type, pr.tx, pr.tz);
        if (pr.type === "grenade" && alive()) {
          const d = Math.hypot(me.x - pr.tx, me.z - pr.tz);
          if (d < 5.5) damage(Math.round(78 * (1 - d / 5.5)), pr.by);
        }
      }
    }

    for (let i = fxList.length - 1; i >= 0; i--) {
      const fx = fxList[i]; fx.life -= dt;
      const ratio = Math.max(0, fx.life / fx.max);
      fx.m.material.opacity = ratio * 0.78;
      if (fx.grow) fx.m.scale.setScalar(1 + (1 - ratio) * fx.grow);
      if (fx.life <= 0) {
        scene.remove(fx.m);
        if (!fx.sharedGeo) fx.m.geometry.dispose();
        fx.m.material.dispose();
        fxList.splice(i, 1);
      }
    }
    for (let i = tracers.length - 1; i >= 0; i--) {
      const tr = tracers[i]; tr.life -= dt;
      tr.line.material.opacity = Math.max(0, tr.life / tr.max);
      if (tr.life <= 0) {
        scene.remove(tr.line); tr.line.geometry.dispose(); tr.line.material.dispose(); tracers.splice(i, 1);
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i]; sp.life -= dt;
      if (sp.dust) {
        sp.vx *= Math.pow(0.25, dt);
        sp.vz *= Math.pow(0.25, dt);
        sp.m.scale.setScalar(1 + (1 - sp.life / sp.max) * 1.4);
      } else {
        sp.vy -= 14 * dt;
      }
      sp.m.position.x += sp.vx * dt; sp.m.position.y += sp.vy * dt; sp.m.position.z += sp.vz * dt;
      sp.m.material.opacity = Math.max(0, sp.life / sp.max) * (sp.dust ? 0.65 : 0.95);
      if (sp.life <= 0) {
        scene.remove(sp.m);
        if (!sp.sharedGeo) sp.m.geometry.dispose();
        sp.m.material.dispose();
        sparks.splice(i, 1);
      }
    }

    const spectate = me.hp <= 0 && Object.entries(activePlayers).find(([k, p]) => k !== myKey && p.hp > 0);
    const eye = spectate ? spectate[1] : me;
    const bobY = spectate ? 0 : Math.sin(walkBob) * 0.036;
    const bobX = spectate ? 0 : Math.cos(walkBob * 0.5) * 0.015;
    camera.position.set(eye.x, eye.y + 1.68 + bobY, eye.z);
    camera.rotation.set(spectate ? 0 : Math.min(1.4, Math.max(-1.4, me.pitch + recoilPitch)), eye.yaw, 0);
    if (spectate && models[spectate[0]]) models[spectate[0]].g.visible = false;

    const wCur = me.guns[me.cur];
    const zCur = wCur && GUNS[wCur.id] ? GUNS[wCur.id].scope : 1;
    const targetFov = scoped ? (zCur === 8 ? 14 : 38) : ads ? 58 : sprinting ? 80 : 75;
    if (Math.abs(camera.fov - targetFov) > 0.15) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 14);
      camera.updateProjectionMatrix();
    }

    const breatheY = Math.sin(idleTime * 2.1) * 0.004;
    const reloadTilt = me.reload ? -0.58 : 0;
    const gx = ads ? 0.12 : 0.24;
    const gy = ads ? -0.16 : -0.21;
    const gz = ads ? -0.36 : -0.44;
    gunPivot.position.x += (gx + bobX * (ads ? 0.4 : 1) - gunPivot.position.x) * Math.min(1, dt * 16);
    gunPivot.position.y += (gy + breatheY + Math.abs(bobY) * 0.45 + (me.reload ? -0.12 : 0) - gunPivot.position.y) * Math.min(1, dt * 16);
    gunPivot.position.z = gz + recoilKick * 0.52;
    gunPivot.rotation.x += (reloadTilt + recoilKick * 0.85 - gunPivot.rotation.x) * Math.min(1, dt * 16);
    gunPivot.rotation.z += ((bobX * -1.4) - gunPivot.rotation.z) * Math.min(1, dt * 12);
    gunPivot.visible = !scoped && !spectate && me.hp > 0;

    if (hitTimer > 0) {
      hitTimer -= dt;
      cross.classList.add("hit");
      hitmarkEl.classList.add("on");
    } else {
      cross.classList.remove("hit");
      hitmarkEl.classList.remove("on");
    }
    const sprScale = ads ? 0.8 + recoilKick * 3.0 : 1 + recoilKick * 4.8;
    cross.style.transform = `translate(-50%,-50%) scale(${sprScale.toFixed(2)})`;

    if (dmgFlash > 0) {
      dmgFlash -= dt;
      dmgEl.style.boxShadow = `inset 0 0 85px rgba(239,68,68,${(dmgFlash * 2.1).toFixed(2)})`;
    } else if (alive() && me.hp <= 30) {
      const pulse = 0.22 + Math.sin(now * 0.008) * 0.1;
      dmgEl.style.boxShadow = `inset 0 0 70px rgba(220,38,38,${pulse.toFixed(2)})`;
    } else dmgEl.style.boxShadow = "none";

    renderer.clear();
    renderer.render(scene, camera);
    if (gunPivot.visible) {
      renderer.clearDepth();
      renderer.render(gunScene, gunCamera);
    }

    drawRadar();
    hud(now, spectate);
  }

  function hud(now, spectate) {
    const left = Math.max(0, 180 - Math.floor((serverNow() - (state.start || 0)) / 1000));
    const wait = Math.ceil(((state.start || 0) - serverNow()) / 1000);
    const head = wait > 0
      ? `Chuẩn bị: ${wait}s`
      : (state.mode === "timed" || state.mode === "team")
        ? (left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "HIỆP PHỤ")
        : MODES[state.mode]?.[0] || "FPS";

    const scoreRows = Object.entries(state.players || {}).map(([k, p]) => {
      const hex = SLOT_META[k.slice(1)]?.color || "#38bdf8";
      return `<div class="fps-sc-row ${k === myKey ? "me" : ""}">
        <span class="fps-sc-name"><i class="fps-dot" style="background:${hex}"></i>${escapeHtml(pName(k))}</span>
        <span class="fps-sc-kd">${p.k || 0}/${p.d || 0}</span>
      </div>`;
    }).join("");
    const nextTop = `<div class="fps-head-row"><span>${escapeHtml(head)}</span><span>${state.mode === "team" ? "Đ1/Đ2" : "K/D"}</span></div><div class="fps-scores">${scoreRows}</div>`;
    if (nextTop !== topHtml) { topHtml = nextTop; topHudEl.innerHTML = nextTop; }

    for (let i = feed.length - 1; i >= 0; i--) if (now > feed[i].exp) feed.splice(i, 1);
    const nextFeed = feed.map((f) => `<div class="fps-feed-item ${f.kind}">${escapeHtml(f.text)}</div>`).join("");
    if (nextFeed !== feedHtml) { feedHtml = nextFeed; feedEl.innerHTML = nextFeed; }

    hpFill.style.width = `${Math.max(0, Math.min(100, me.hp))}%`;
    hpFill.style.background = me.hp > 55 ? "#22c55e" : me.hp > 25 ? "#f59e0b" : "#ef4444";
    hpNum.textContent = me.hp;
    arFill.style.width = `${Math.max(0, Math.min(100, me.ar * 2))}%`;
    arNum.textContent = me.ar;

    shieldEl.style.display = alive() && me.inv > serverNow() ? "block" : "none";

    if (me.healEnd && alive()) {
      progEl.classList.add("on");
      progTxt.textContent = "Đang băng bó...";
      progFill.style.background = "#22c55e";
      progFill.style.width = `${Math.min(100, Math.max(0, (1 - (me.healEnd - now) / me.healDur) * 100)).toFixed(1)}%`;
    } else if (me.reload && alive()) {
      progEl.classList.add("on");
      progTxt.textContent = "Đang nạp đạn...";
      progFill.style.background = "#f59e0b";
      progFill.style.width = `${Math.min(100, Math.max(0, (1 - (me.reload - now) / me.reloadDur) * 100)).toFixed(1)}%`;
    } else if (nearC > 0.05 && alive()) {
      progEl.classList.add("on");
      progTxt.textContent = "Đang mở rương...";
      progFill.style.background = "#22d3ee";
      progFill.style.width = `${Math.min(100, (nearC / 0.45) * 100).toFixed(1)}%`;
    } else progEl.classList.remove("on");

    if (state.phase === "playing" && me.hp <= 0) {
      respawnEl.classList.add("on");
      if (me.respawn) {
        const sec = Math.max(0, ((me.respawn - now) / 1000)).toFixed(1);
        respawnEl.textContent = `Bị hạ · hồi sinh sau ${sec}s`;
      } else {
        respawnEl.textContent = spectate ? `Đang xem: ${pName(spectate[0])}` : "Đã bị loại";
      }
    } else respawnEl.classList.remove("on");

    const slots = [0, 1, 2].map((i) => {
      const g = me.guns[i], info = g ? GUNS[g.id] : null;
      const label = info ? info.n : i < 2 ? "Súng chính" : "Súng lục";
      const sub = info ? (me.reload && me.cur === i ? "Nạp..." : `${g.ammo}/${g.res === Infinity ? "∞" : g.res}`) : "Trống";
      return `<div class="fps-slot ${me.cur === i ? "on" : ""} ${!g ? "empty" : ""}" data-slot="${i}">
        ${info ? ICONS[g.id] : ""}<span>${label}</span><small>${sub}</small></div>`;
    });
    [["grenade", 3], ["smoke", 4], ["medkit", 5]].forEach(([id, i]) => {
      const qty = me.items[id] || 0;
      slots.push(`<div class="fps-slot ${qty === 0 ? "empty" : ""}" data-slot="${i}" style="color:${ITEMS[id].color}">
        ${ICONS[id]}<span>${ITEMS[id].n}</span><small>x${qty}</small></div>`);
    });
    const nextHotbar = slots.join("");
    if (nextHotbar !== hotbarHtml) { hotbarHtml = nextHotbar; hotbarEl.innerHTML = nextHotbar; }
  }

  function showMenu() {
    if (contextLost) return;
    let html = "";
    if (state.phase === "setup") {
      html = `<div class="fps-menu-card">
        <h2>Dead Zone: Đô Thị Hoang</h2>
        <div class="fps-hint">PC: WASD/Mũi tên · Shift chạy · Chuột trái bắn · Chuột phải ngắm · 1–6 trang bị · R nạp · E nhặt</div>
        <div class="fps-mode-grid">` +
        Object.entries(MODES).map(([id, [n, d]]) =>
          `<button class="fps-btn ${state.mode === id ? "on" : ""}" data-mode="${id}">${n}<small>${d}</small></button>`).join("") +
        `</div><div class="fps-actions">` +
        (isHost()
          ? `<button class="fps-btn on" data-act="start">BẮT ĐẦU</button><button class="fps-btn" data-act="lobby">Về sảnh</button>`
          : `<div class="fps-hint">Chờ chủ phòng chọn chế độ và bắt đầu...</div>`) +
        `</div></div>`;
    } else if (state.phase === "ended") {
      html = `<div class="fps-menu-card">
        <h2>🏆 ${escapeHtml(state.result || "Kết thúc trận đấu")}</h2>
        <div class="fps-actions">` +
        (isHost()
          ? `<button class="fps-btn on" data-act="again">Chơi lại</button><button class="fps-btn" data-act="lobby">Về sảnh</button>`
          : `<div class="fps-hint">Chờ chủ phòng...</div>`) +
        `</div></div>`;
    }
    if (html !== menuHtml) { menuHtml = html; menu.innerHTML = html; }
    menu.style.display = html ? "flex" : "none";
    if (html && document.pointerLockElement) document.exitPointerLock?.();
  }

  function start() {
    if (isMobile) toggleFullscreen(true);
    const corners = [0, 1, 2, 3].sort(() => Math.random() - 0.5), participants = {}, players = {};
    Object.entries(ctx.getSlots()).filter(([, p]) => p).forEach(([i, p], n) => {
      const [x, z] = CORNERS[corners[n % 4]];
      participants[`s${i}`] = { name: p.name, pid: p.pid, corner: corners[n % 4] };
      players[`s${i}`] = { x, y: 0, z, yaw: Math.atan2(-x, -z), hp: 100, k: 0, d: 0 };
    });
    const ids = Object.keys(participants);
    if (ids.length < 2) return ctx.showToast("Cần ít nhất 2 người!", "warn");
    if (state.mode === "team" && new Set(ids.map(team)).size < 2) return ctx.showToast("Mỗi đội cần ít nhất 1 người.", "warn");
    update(ref(db, path), {
      phase: "playing", participants, players, chests: null, drops: null, events: null, result: null,
      roundId: Date.now(), start: serverNow() + 3000,
    });
  }

  function sync() {
    if (dead || !T || !state) return;
    if (state.phase === "playing" && state.participants?.[myKey]?.pid === ctx.myPid && round !== state.roundId) {
      round = state.roundId;
      seen.clear();
      clearFx();
      feed.length = 0;
      spawn(true);
      if (isMobile) toggleFullscreen(true);
    }
    showMenu();
    syncDrops();
    Object.entries(state.events || {}).forEach(([id, e]) => {
      if (seen.has(id)) return;
      seen.add(id);
      if (!e || serverNow() - (e.ts || 0) > 3500) return;

      if (e.t === "hit" && e.to === myKey) damage(e.dmg, e.s);
      if (e.t === "shot" && e.s !== myKey) {
        const p = state.players?.[e.s];
        if (p && p.hp > 0) {
          if (models[e.s]) models[e.s].muzzleT = 0.08;
          pings.push({ x: p.x, z: p.z, exp: performance.now() + 1800 });
          if (me) gunSfx(e.w, Math.hypot(me.x - p.x, me.z - p.z));
        }
      }
      if (e.t === "grenade") {
        if (e.sx !== undefined && e.sz !== undefined) {
          launchProjectile("grenade", e.sx, e.sz, e.x, e.z, e.s);
        } else {
          spawnFx("grenade", e.x, e.z);
          if (alive()) {
            const d = Math.hypot(me.x - e.x, me.z - e.z);
            if (d < 5.5) damage(Math.round(78 * (1 - d / 5.5)), e.s);
          }
        }
      }
      if (e.t === "smoke") {
        if (e.sx !== undefined && e.sz !== undefined) launchProjectile("smoke", e.sx, e.sz, e.x, e.z, e.s);
        else spawnFx("smoke", e.x, e.z);
      }
      if (e.t === "die") {
        const victim = pName(e.s);
        const killer = e.by && e.by !== e.s ? pName(e.by) : null;
        addFeed(killer ? `${killer} hạ ${victim}` : `${victim} bị hạ`, "kill");
        if (e.by === myKey && e.s !== myKey) tone(980, 0.14, 0.07, "sine", 1480);
        // Đã sửa lỗi: không tự động gọi spawn(false) khiến người hạ đối thủ bị dịch chuyển vị trí
      }
    });
  }

  const hostTimer = setInterval(() => {
    if (!isHost() || !live()) return;
    const slots = ctx.getSlots(), mode = state.mode, all = Object.entries(state.players || {});
    const here = all.filter(([k, p]) => !p.left && slots[k.slice(1)]?.pid === state.participants?.[k]?.pid);
    const over = serverNow() - (state.start || 0) >= 180000;
    let result = null;

    if (here.length < 2) {
      result = here[0] ? `${pName(here[0][0])} thắng!` : "Trận đấu kết thúc";
    } else if (mode === "survival") {
      const up = here.filter(([, p]) => p.hp > 0);
      if (up.length < 2) result = up[0] ? `${pName(up[0][0])} sống sót cuối cùng!` : "Hòa!";
    } else if (mode === "team") {
      if (new Set(here.map(([k]) => team(k))).size < 2) result = `Đội ${team(here[0][0]) + 1} thắng!`;
      const sum = [0, 0];
      all.forEach(([k, p]) => { sum[team(k)] += p.k || 0; });
      if (!result && sum[0] !== sum[1] && (over || Math.max(...sum) >= 20)) {
        result = `Đội ${sum[0] > sum[1] ? 1 : 2} thắng ${Math.max(...sum)}–${Math.min(...sum)}`;
      }
    } else {
      const [[k1, a], [, b]] = [...here].sort(([, x], [, y]) => (y.k || 0) - (x.k || 0) || (x.d || 0) - (y.d || 0));
      const lead = (a.k || 0) > (b.k || 0) || (a.d || 0) < (b.d || 0);
      if (mode === "timed" ? over && lead : (a.k || 0) >= (bo5() ? 3 : 10)) result = `${pName(k1)} thắng!`;
    }
    if (result) update(ref(db, path), { phase: "ended", result });
  }, 500);

  function onCanvasDown(e) {
    ensureAudio();
    if (e.pointerType === "mouse") {
      if (!document.pointerLockElement) {
        try { renderer.domElement.requestPointerLock?.(); } catch {}
      } else if (e.button === 0) {
        firing = true; shoot();
      } else if (e.button === 2) {
        setScope(!(scoped || ads));
      }
    } else {
      const r = wrap.getBoundingClientRect();
      if (e.clientX - r.left > r.width * 0.28 && lookId === null) {
        lookId = e.pointerId; lookX = e.clientX; lookY = e.clientY;
      }
    }
  }

  joyEl.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    ensureAudio();
    if (joyId !== null) return;
    const r = joyEl.getBoundingClientRect();
    joyId = e.pointerId; joyCx = r.left + r.width / 2; joyCy = r.top + r.height / 2;
  });

  function onPointerMove(e) {
    if (e.pointerId === joyId) {
      const maxR = 32;
      const dx = Math.max(-maxR, Math.min(maxR, e.clientX - joyCx));
      const dy = Math.max(-maxR, Math.min(maxR, e.clientY - joyCy));
      move.x = dx / maxR; move.z = dy / maxR;
      joyKnob.style.transform = `translate(${dx}px,${dy}px)`;
    } else if (e.pointerId === lookId && me) {
      const s = scoped ? 0.0018 : ads ? 0.0036 : 0.0056;
      me.yaw -= (e.clientX - lookX) * s;
      me.pitch = Math.max(-1.35, Math.min(1.35, me.pitch - (e.clientY - lookY) * s));
      lookX = e.clientX; lookY = e.clientY;
    } else if (e.pointerId === fireId && me) {
      const s = scoped ? 0.0018 : ads ? 0.0034 : 0.0052;
      me.yaw -= (e.clientX - fireX) * s;
      me.pitch = Math.max(-1.35, Math.min(1.35, me.pitch - (e.clientY - fireY) * s));
      fireX = e.clientX; fireY = e.clientY;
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
    const s = scoped ? 0.0007 : ads ? 0.0015 : 0.0022;
    me.yaw -= e.movementX * s;
    me.pitch = Math.max(-1.35, Math.min(1.35, me.pitch - e.movementY * s));
  };

  const onBlur = () => {
    Object.keys(keys).forEach((k) => delete keys[k]);
    firing = false; joyId = null; lookId = null; fireId = null;
    move.x = move.z = 0; joyKnob.style.transform = "";
  };

  const onLockChange = () => {
    if (!document.pointerLockElement) firing = false;
  };

  const onCtx = (e) => e.preventDefault();
  const onKey = (e) => {
    if (/INPUT|TEXTAREA/.test(e.target?.tagName || "")) return;
    keys[e.code] = e.type === "keydown";
    if (e.type !== "keydown" || !me || state?.phase !== "playing") return;
    if (e.code === "Space") { e.preventDefault(); jump(); }
    if (e.code === "KeyR") reload();
    if (e.code === "KeyQ") setScope(!(scoped || ads));
    if (e.code === "KeyE" && alive()) {
      if (activeDrop) pickupDrop();
      else if (nearChest() >= 0) openChest(nearChest());
    }
    if (e.code.startsWith("Digit")) {
      const n = +e.code[5] - 1;
      if (n >= 0 && n <= 5) selectSlot(n);
    }
  };

  hotbarEl.addEventListener("pointerdown", (e) => {
    const sl = e.target.closest("[data-slot]");
    if (sl) { e.stopPropagation(); ensureAudio(); selectSlot(+sl.dataset.slot); }
  });
  pickupEl.addEventListener("pointerdown", (e) => { e.stopPropagation(); pickupDrop(); });
  rotateEl.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-act]");
    if (!btn) return;
    if (btn.dataset.act === "rotate") toggleFullscreen(true);
    if (btn.dataset.act === "dismiss-rotate") { dismissedRotate = true; updateRotatePrompt(); }
  });
  wrap.addEventListener("pointerdown", (e) => {
    if (e.target.closest('[data-act="fs"]')) { e.stopPropagation(); toggleFullscreen(); return; }
    const btn = e.target.closest("[data-t]");
    if (!btn) return;
    e.stopPropagation();
    ensureAudio();
    const a = btn.dataset.t;
    if (a === "sprint") setSprintToggle(!sprintToggle);
    if (a === "fire") { fireId = e.pointerId; fireX = e.clientX; fireY = e.clientY; firing = true; shoot(); }
    if (a === "jump") jump();
    if (a === "reload") reload();
    if (a === "scope") setScope(!(scoped || ads));
  });
  menu.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.act === "reload-page") { location.reload(); return; }
    if (b.dataset.act === "retry-three") { boot(); return; }
    if (!isHost()) return;
    if (b.dataset.mode && state?.phase === "setup") update(ref(db, path), { mode: b.dataset.mode });
    if (b.dataset.act === "start") start();
    if (b.dataset.act === "again") update(ref(db, path), { phase: "setup" });
    if (b.dataset.act === "lobby") ctx.onBackToLobby();
  });

  const listeners = [
    ["keydown", onKey], ["keyup", onKey], ["mousemove", onMouse],
    ["pointermove", onPointerMove], ["pointerup", onUp], ["pointercancel", onUp],
    ["blur", onBlur], ["contextmenu", onCtx],
    ["resize", updateRotatePrompt], ["orientationchange", updateRotatePrompt],
  ];
  listeners.forEach(([n, f]) => window.addEventListener(n, f));
  document.addEventListener("pointerlockchange", onLockChange);

  function boot() {
    menu.innerHTML = `<div class="fps-menu-card">Đang tải bản đồ 3D...</div>`;
    loadThree().then((mod) => {
      if (dead) return;
      T = mod;
      if (!init()) return;
      unsub = onValue(ref(db, path), (snap) => { state = snap.val(); sync(); });
      lastT = performance.now();
      raf = requestAnimationFrame(frame);
    }).catch((err) => {
      if (dead) return;
      menu.innerHTML = `<div class="fps-menu-card">
        <h2>Không tải được thư viện 3D</h2>
        <div class="fps-err">${escapeHtml(err?.message || "Kiểm tra kết nối mạng hoặc thử tải lại.")}</div>
        <button class="fps-btn on" type="button" data-act="retry-three">Thử tải lại</button>
      </div>`;
    });
  }
  boot();

  return {
    updateRoom() { sync(); },
    destroy() {
      dead = true;
      unsub?.();
      clearInterval(hostTimer);
      cancelAnimationFrame(raf);
      ro?.disconnect();
      listeners.forEach(([n, f]) => window.removeEventListener(n, f));
      document.removeEventListener("pointerlockchange", onLockChange);
      if (document.pointerLockElement) document.exitPointerLock?.();
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      clearFx();
      Object.values(texCache).forEach((t) => { t.map?.dispose(); t.bumpMap?.dispose(); });
      Object.values(matCache).forEach((m) => m.dispose());
      Object.values(geoCache).forEach((g) => g.dispose());
      scene?.traverse((o) => { if (o.isPoints) { o.geometry?.dispose(); o.material?.dispose(); } });
      renderer?.dispose();
      renderer?.forceContextLoss?.();
      ac?.close?.().catch(() => {});
    },
  };
}
