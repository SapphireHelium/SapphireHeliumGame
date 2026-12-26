/**
 * games/fps/fps.js — Dead Zone: Đô Thị Hoang (Three.js + Firebase Realtime Database)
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
  pistol: { n: "Súng lục", dmg: 18, rate: 350, mag: 12, res: Infinity, pel: 1, spr: 0.01 },
  shotgun: { n: "Shotgun", dmg: 11, rate: 800, mag: 6, res: 24, pel: 8, spr: 0.08 },
  smg: { n: "Tiểu liên", dmg: 12, rate: 90, mag: 30, res: 90, pel: 1, spr: 0.04 },
  ar: { n: "Súng trường", dmg: 22, rate: 140, mag: 30, res: 90, pel: 1, spr: 0.02 },
  sniper: { n: "Bắn tỉa", dmg: 80, rate: 1300, mag: 5, res: 15, pel: 1, spr: 0 },
  lmg: { n: "Súng máy", dmg: 24, rate: 110, mag: 75, res: 150, pel: 1, spr: 0.035 },
};
const CORNERS = [[-24, -24], [24, -24], [-24, 24], [24, 24]];
const CHESTS = [
  ...CORNERS.map(([x, z]) => ({ x: x * 0.8, z: z * 0.8, cd: 25, color: 0x9ca3af, guns: ["shotgun", "smg"], hp: 25, ar: 0 })),
  ...[[0, -20], [0, 20], [-20, 0], [20, 0]].map(([x, z]) => ({ x, z, cd: 35, color: 0x3b82f6, guns: ["ar", "sniper"], hp: 0, ar: 25 })),
  { x: 0, z: 0, cd: 45, color: 0xfacc15, guns: ["lmg", "sniper"], hp: 50, ar: 50 },
];
// Công trình: [x, z, rộng, sâu, cao, màu]
const WALLS = [
  [-14,-18,8,3,3,0xea580c],[-19,-10,3,8,3,0x2563eb],[15,-16,9,9,7,0x78716c],[-15,15,10,3,3.2,0xdc9a1c],
  [14,17,12,4,4,0x57534e],[18,9,3,6,3,0x0e7490],[-7,-6,5,1,2.4,0xa8a29e],[7,6,5,1,2.4,0xa8a29e],
  [-7,7,1,5,2.4,0xa8a29e],[7,-7,1,5,2.4,0xa8a29e],
  [0,-30.5,62,1,5,0x44403c],[0,30.5,62,1,5,0x44403c],[-30.5,0,1,62,5,0x44403c],[30.5,0,1,62,5,0x44403c],
];
const CSS = `.fps-wrap{position:relative;height:min(78vh,700px);min-height:360px;border-radius:18px;overflow:hidden;background:#111827;color:#fff;touch-action:none;user-select:none}
.fps-wrap canvas{width:100%!important;height:100%!important;display:block}
.fps-hud{position:absolute;pointer-events:none;background:#0f172acc;border-radius:10px;padding:6px 12px;font-weight:700;white-space:pre}
.fps-cross{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:22px;pointer-events:none}
.fps-menu{position:absolute;inset:0;background:#020617e6;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:16px;text-align:center;overflow:auto}
.fps-btn{border:1px solid #64748b;background:#1e293b;color:#fff;border-radius:12px;padding:10px 16px;font:700 14px inherit;cursor:pointer}
.fps-btn.on{border-color:#facc15;background:#854d0e}
.fps-touch{position:absolute;right:10px;bottom:64px;display:none;gap:8px;flex-wrap:wrap;justify-content:flex-end;width:200px}
.fps-touch .fps-btn{touch-action:none}
@media(pointer:coarse){.fps-touch{display:flex}}`;

export async function forfeitPlayerInFps(roomCode, slot) {
  await runTransaction(ref(db, `rooms/${roomCode}/fps/players/s${slot}`), (p) => p && { ...p, hp: 0, left: true });
}

export function mountFps(container, ctx) {
  const path = `rooms/${ctx.roomCode}/fps`;
  const myKey = `s${ctx.mySlot}`;
  let state = null, T, renderer, scene, camera, gun, zone, ray, ac, raf, unsub, dead = false;
  let me = null, round = null, menuHtml = "", lastT = 0, lastSend = 0, lastShot = 0, firing = false, near = 0;
  const models = {}, walls = [], chests = [], keys = {}, seen = new Set(), touches = {};
  const move = { x: 0, z: 0 };

  container.innerHTML = `<style>${CSS}</style><div class="fps-wrap">
    <div class="fps-cross">+</div>
    <div class="fps-hud" data-h="top" style="top:10px;left:10px"></div>
    <div class="fps-hud" data-h="hp" style="bottom:10px;left:10px"></div>
    <div class="fps-hud" data-h="ammo" style="bottom:10px;right:10px"></div>
    <div class="fps-touch">${[["fire", "Bắn"], ["jump", "Nhảy"], ["reload", "Nạp"], ["swap", "Đổi súng"]]
      .map(([a, n]) => `<button class="fps-btn" data-t="${a}">${n}</button>`).join("")}</div>
    <div class="fps-menu">Đang tải...</div></div>`;
  const $ = (s) => container.querySelector(s);
  const wrap = $(".fps-wrap"), menu = $(".fps-menu");

  const isHost = () => ctx.getHostSlot() === ctx.mySlot;
  const team = (k) => +k.slice(1) % 2;
  const count = () => Object.keys(state.participants || {}).length;
  const mate = (k) => state.mode === "team" && team(k) === team(myKey);
  const live = () => state?.phase === "playing" && serverNow() >= state.start;
  const alive = () => live() && me && me.hp > 0;
  const bo5 = () => state.mode === "solo" && count() === 2;
  const send = (e) => push(ref(db, `${path}/events`), { ...e, s: myKey, ts: serverNow() });
  const save = (v) => update(ref(db, `${path}/players/${myKey}`), v);

  function tone(f, dur, vol = 0.07, type = "square") {
    if (ctx.isMuted?.()) return;
    ac ||= new AudioContext();
    ac.resume();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f / 4, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(t + dur);
  }

  function box(w, h, d, color, x, y, z, parent = scene) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshLambertMaterial({ color }));
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  function init() {
    renderer = new T.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    wrap.prepend(renderer.domElement);
    scene = new T.Scene();
    scene.background = new T.Color(0xf2b880);
    scene.fog = new T.FogExp2(0xf2b880, 0.012);
    camera = new T.PerspectiveCamera(75, 1, 0.1, 200);
    camera.rotation.order = "YXZ";
    scene.add(camera, new T.HemisphereLight(0xffffff, 0x555555, 2));
    const sun = new T.DirectionalLight(0xffd9a0, 1.5);
    sun.position.set(20, 30, 10);
    scene.add(sun);
    box(62, 1, 62, 0x8b8680, 0, -0.5, 0);
    WALLS.forEach(([x, z, w, d, h, c]) => walls.push(box(w, h, d, c, x, h / 2, z)));
    CHESTS.forEach((c) => chests.push(box(1.1, 0.8, 0.8, c.color, c.x, 0.4, c.z)));
    box(0.08, 6, 0.08, 0xfde047, 0, 3.8, 0, chests[8]); // cột sáng rương VIP
    gun = box(0.15, 0.18, 0.7, 0x1f2937, 0.3, -0.28, -0.6, camera);
    zone = new T.Mesh(new T.CylinderGeometry(1, 1, 12, 48, 1, true),
      new T.MeshBasicMaterial({ color: 0x84cc16, transparent: true, opacity: 0.25, side: T.DoubleSide }));
    scene.add(zone);
    ray = new T.Raycaster();
    renderer.domElement.addEventListener("pointerdown", onDown);
  }

  function model(k) {
    if (models[k]) return models[k];
    const g = new T.Group(), color = SLOT_META[k.slice(1)].hex;
    const parts = [box(0.8, 1, 0.45, color, 0, 1, 0, g), box(0.45, 0.45, 0.45, 0xf1c9a5, 0, 1.75, 0, g)];
    box(0.47, 0.14, 0.47, color, 0, 1.95, 0, g);
    box(0.25, 0.6, 0.3, 0x1f2937, -0.2, 0.3, 0, g);
    box(0.25, 0.6, 0.3, 0x1f2937, 0.2, 0.3, 0, g);
    box(0.12, 0.14, 0.8, 0x111827, 0.3, 1.25, -0.45, g);
    parts.forEach((p, i) => (p.userData = { k, head: i === 1 }));
    scene.add(g);
    return (models[k] = { g, parts });
  }

  // Chọn góc xa đối thủ nhất; đầu ván dùng góc chủ phòng đã xáo trộn
  function spawn(first) {
    let c = state.participants[myKey].corner;
    if (!first) {
      const foes = Object.entries(state.players).filter(([k, p]) => k !== myKey && !mate(k) && p.hp > 0);
      const score = ([x, z]) => Math.min(99, ...foes.map(([, p]) => Math.hypot(p.x - x, p.z - z))) + Math.random() * 5;
      const scores = CORNERS.map(score);
      c = scores.indexOf(Math.max(...scores));
    }
    const [x, z] = CORNERS[c];
    me = { x, y: 0, z, vy: 0, yaw: Math.atan2(x, z), pitch: 0, hp: 100, ar: 0, inv: serverNow() + 2000,
      guns: [null, newGun("pistol")], cur: 1, reload: 0, respawn: 0 };
    save({ x, y: 0, z, yaw: me.yaw, hp: 100 });
  }
  const newGun = (id) => ({ id, ammo: GUNS[id].mag, res: GUNS[id].res });
  const weapon = () => me.guns[me.cur];

  function shoot() {
    if (!alive()) return;
    const w = weapon(), s = GUNS[w.id], now = performance.now();
    if (me.reload || now - lastShot < s.rate) return;
    if (!w.ammo) return reload();
    lastShot = now;
    w.ammo--;
    me.inv = 0;
    gun.position.z = -0.48;
    send({ t: "shot", w: w.id });
    const targets = [...walls], dmg = {};
    Object.entries(models).forEach(([k, m]) => k !== myKey && !mate(k) && state.players[k]?.hp > 0 && targets.push(...m.parts));
    camera.updateMatrixWorld();
    for (let i = 0; i < s.pel; i++) {
      ray.setFromCamera(new T.Vector2((Math.random() - 0.5) * s.spr, (Math.random() - 0.5) * s.spr), camera);
      const u = ray.intersectObjects(targets, false)[0]?.object.userData;
      if (u?.k) dmg[u.k] = (dmg[u.k] || 0) + s.dmg * (u.head ? 2 : 1);
    }
    Object.entries(dmg).forEach(([to, d]) => { send({ t: "hit", to, dmg: d }); tone(1500, 0.08); });
  }

  function reload() {
    if (!alive() || me.reload) return;
    const w = weapon();
    if (w.ammo < GUNS[w.id].mag && w.res > 0) me.reload = performance.now() + 1500;
  }
  const swap = () => { if (me?.guns[1 - me.cur]) { me.cur = 1 - me.cur; me.reload = 0; } };
  const jump = () => { if (alive() && me.y === 0) me.vy = 7; };

  function damage(d, by) {
    if (!alive() || me.inv > serverNow()) return;
    const soak = Math.min(me.ar, d);
    me.ar -= soak;
    me.hp = Math.max(0, me.hp - (d - soak));
    save({ hp: me.hp });
    tone(200, 0.15, 0.1);
    if (me.hp > 0) return;
    runTransaction(ref(db, `${path}/players/${myKey}/d`), (n) => (n || 0) + 1);
    if (by) runTransaction(ref(db, `${path}/players/${by}/k`), (n) => (n || 0) + 1);
    send({ t: "die" });
    if (state.mode !== "survival") me.respawn = performance.now() + (state.mode === "timed" ? 500 : 2000);
  }

  function openChest(i) {
    const c = CHESTS[i], once = state.mode === "survival" && i === 8;
    runTransaction(ref(db, `${path}/chests/c${i}`), (t) =>
      t > serverNow() ? undefined : serverNow() + (once ? 1e9 : c.cd * 1000)
    ).then((r) => {
      if (!r.committed || !alive()) return;
      me.guns[0] = newGun(c.guns[Math.floor(Math.random() * c.guns.length)]);
      me.cur = 0;
      me.reload = 0;
      me.hp = Math.min(100, me.hp + c.hp);
      me.ar = Math.min(50, me.ar + c.ar);
      save({ hp: me.hp });
      tone(900, 0.3, 0.08, "triangle");
    });
  }

  const nearChest = () => CHESTS.findIndex((c, i) => chests[i].visible && Math.hypot(me.x - c.x, me.z - c.z) < 1.8);
  const blocked = (x, z) => WALLS.some(([wx, wz, w, d]) => Math.abs(x - wx) < w / 2 + 0.4 && Math.abs(z - wz) < d / 2 + 0.4);

  function stepSelf(dt, now) {
    if (me.respawn && now > me.respawn && live()) return spawn(false);
    if (!alive()) return;
    const ix = move.x + (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const iz = move.z + (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
    const sp = (keys.ShiftLeft ? 9 : 6) * dt / Math.max(1, Math.hypot(ix, iz));
    const sin = Math.sin(me.yaw), cos = Math.cos(me.yaw);
    const nx = me.x + (ix * cos + iz * sin) * sp, nz = me.z + (iz * cos - ix * sin) * sp;
    if (!blocked(nx, me.z)) me.x = nx;
    if (!blocked(me.x, nz)) me.z = nz;
    me.vy -= 20 * dt;
    me.y = Math.max(0, me.y + me.vy * dt);
    if (!me.y) me.vy = 0;
    if (me.reload && now > me.reload) {
      const w = weapon(), n = Math.min(GUNS[w.id].mag - w.ammo, w.res);
      w.ammo += n;
      w.res -= n;
      me.reload = 0;
    }
    if (firing) shoot();
    // Đứng sát rương 0,8 giây thì tự mở
    const i = nearChest();
    near = i < 0 ? 0 : near + dt;
    if (near > 0.8) { near = 0; openChest(i); }
    if (now - lastSend > 66) {
      lastSend = now;
      const r = (v) => Math.round(v * 100) / 100;
      save({ x: r(me.x), y: r(me.y), z: r(me.z), yaw: r(me.yaw) });
    }
  }

  const radius = () => Math.max(6, 44 - Math.max(0, (serverNow() - state.start) / 1000 - 90) * 0.6);
  let zoneClock = 0;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    renderer.setSize(wrap.clientWidth, wrap.clientHeight, false);
    camera.aspect = wrap.clientWidth / wrap.clientHeight;
    camera.updateProjectionMatrix();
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

    const spectate = me.hp <= 0 && Object.entries(state.players).find(([k, p]) => k !== myKey && p.hp > 0);
    const eye = spectate ? spectate[1] : me;
    camera.position.set(eye.x, eye.y + 1.7, eye.z);
    camera.rotation.set(spectate ? 0 : me.pitch, eye.yaw, 0);
    if (spectate) models[spectate[0]].g.visible = false;
    gun.visible = me.hp > 0;
    gun.position.z += (-0.6 - gun.position.z) * Math.min(1, dt * 12);
    renderer.render(scene, camera);
    hud();
  }

  function hud() {
    const left = Math.max(0, 180 - Math.floor((serverNow() - state.start) / 1000));
    const timed = state.mode === "timed" || state.mode === "team";
    const wait = Math.ceil((state.start - serverNow()) / 1000);
    const scores = Object.entries(state.players)
      .map(([k, p]) => `${state.participants[k]?.name}: ${p.k || 0} hạ / ${p.d || 0} bị hạ`).join("\n");
    const head = wait > 0 ? `Bắt đầu sau ${wait}` : timed
      ? (left ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "HIỆP PHỤ") : MODES[state.mode][0];
    $('[data-h="top"]').textContent = `${head}\n${scores}`;
    $('[data-h="hp"]').textContent = me.hp > 0 ? `❤ ${me.hp}   🛡 ${me.ar}` : "Bạn đã bị hạ";
    const w = weapon();
    $('[data-h="ammo"]').textContent = `${GUNS[w.id].n}  ${me.reload ? "Đang nạp..." : `${w.ammo} / ${w.res === Infinity ? "∞" : w.res}`}`;
  }

  function showMenu() {
    let html = "";
    if (state.phase === "setup") {
      html = `<h2>Dead Zone: Đô Thị Hoang</h2><div>WASD · chuột · R nạp · E mở rương · 1/2 đổi súng · Space nhảy · Shift chạy</div>` +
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
    const corners = [0, 1, 2, 3].sort(() => Math.random() - 0.5), participants = {}, players = {};
    Object.entries(ctx.getSlots()).filter(([, p]) => p).forEach(([i, p], n) => {
      const [x, z] = CORNERS[corners[n]];
      participants[`s${i}`] = { name: p.name, pid: p.pid, corner: corners[n] };
      players[`s${i}`] = { x, y: 0, z, yaw: 0, hp: 100, k: 0, d: 0 };
    });
    const ids = Object.keys(participants);
    if (ids.length < 2) return ctx.showToast("Cần ít nhất 2 người!", "warn");
    if (state.mode === "team" && new Set(ids.map(team)).size < 2) return ctx.showToast("Mỗi đội cần ít nhất 1 người (ô lẻ đấu ô chẵn).", "warn");
    update(ref(db, path), { phase: "playing", participants, players, chests: null, events: null, result: null,
      roundId: Date.now(), start: serverNow() + 3000 });
  }

  function sync() {
    if (dead || !T || !state) return;
    if (state.phase === "playing" && state.participants?.[myKey]?.pid === ctx.myPid && round !== state.roundId) {
      round = state.roundId;
      seen.clear();
      spawn(true);
    }
    showMenu();
    Object.entries(state.events || {}).forEach(([id, e]) => {
      if (seen.has(id)) return;
      seen.add(id);
      if (serverNow() - e.ts > 3000) return;
      if (e.t === "hit" && e.to === myKey) damage(e.dmg, e.s);
      if (e.t === "shot") {
        const p = state.players?.[e.s], far = me && p ? Math.hypot(p.x - me.x, p.z - me.z) : 0;
        tone(e.w === "sniper" ? 300 : e.w === "shotgun" ? 180 : 450, 0.15, 0.09 / (1 + far / 10), "sawtooth");
      }
      // BO5: hết hiệp thì cả hai về góc mới
      if (e.t === "die" && e.s !== myKey && bo5() && alive()) spawn(false);
    });
  }

  const hostTimer = setInterval(() => {
    if (!isHost() || !live()) return;
    const slots = ctx.getSlots(), mode = state.mode;
    const all = Object.entries(state.players || {});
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
      const rank = [...here].sort(([, a], [, b]) => (b.k || 0) - (a.k || 0) || (a.d || 0) - (b.d || 0));
      const [[k1, a], [, b]] = rank;
      const lead = (a.k || 0) > (b.k || 0) || (a.d || 0) < (b.d || 0);
      const done = mode === "timed" ? over && lead : (a.k || 0) >= (bo5() ? 3 : 10);
      if (done) result = `${name(k1)} thắng!`;
    }
    if (result) update(ref(db, path), { phase: "ended", result });
  }, 500);

  function onDown(e) {
    if (e.pointerType === "mouse") {
      if (!document.pointerLockElement) renderer.domElement.requestPointerLock();
      else if (e.button === 0) { firing = true; shoot(); }
    } else {
      const left = e.offsetX < wrap.clientWidth / 2;
      touches[e.pointerId] = { left, x: e.clientX, y: e.clientY };
    }
  }
  function onPointerMove(e) {
    const t = touches[e.pointerId];
    if (!t || !me) return;
    if (t.left) {
      move.x = Math.max(-1, Math.min(1, (e.clientX - t.x) / 50));
      move.z = Math.max(-1, Math.min(1, (e.clientY - t.y) / 50));
    } else {
      look(e.clientX - t.x, e.clientY - t.y, 0.006);
      t.x = e.clientX;
      t.y = e.clientY;
    }
  }
  function onUp(e) {
    if (touches[e.pointerId]?.left) move.x = move.z = 0;
    delete touches[e.pointerId];
    if (e.pointerType === "mouse" || e.target.dataset?.t === "fire") firing = false;
  }
  function look(dx, dy, s) {
    if (!me || me.hp <= 0) return;
    me.yaw -= dx * s;
    me.pitch = Math.max(-1.4, Math.min(1.4, me.pitch - dy * s));
  }
  const onMouse = (e) => document.pointerLockElement && look(e.movementX, e.movementY, 0.0022);
  const onKey = (e) => {
    if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
    keys[e.code] = e.type === "keydown";
    if (e.type !== "keydown" || !me || state?.phase !== "playing") return;
    if (e.code === "Space") { e.preventDefault(); jump(); }
    if (e.code === "KeyR") reload();
    if (e.code === "KeyE" && alive() && nearChest() >= 0) openChest(nearChest());
    if ((e.code === "Digit1" && me.cur !== 0) || (e.code === "Digit2" && me.cur !== 1)) swap();
  };
  const listeners = [["keydown", onKey], ["keyup", onKey], ["mousemove", onMouse], ["pointermove", onPointerMove],
    ["pointerup", onUp], ["pointercancel", onUp]];
  listeners.forEach(([n, f]) => window.addEventListener(n, f));

  wrap.addEventListener("pointerdown", (e) => {
    const a = e.target.dataset?.t;
    if (a === "fire") { firing = true; shoot(); }
    if (a === "jump") jump();
    if (a === "reload") reload();
    if (a === "swap") swap();
  });
  menu.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !isHost()) return;
    if (b.dataset.mode && state.phase === "setup") update(ref(db, path), { mode: b.dataset.mode });
    if (b.dataset.act === "start") start();
    if (b.dataset.act === "again") update(ref(db, path), { phase: "setup" });
    if (b.dataset.act === "lobby") ctx.onBackToLobby();
  });

  import("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js").then((mod) => {
    if (dead) return;
    T = mod;
    init();
    unsub = onValue(ref(db, path), (snap) => { state = snap.val(); sync(); });
    raf = requestAnimationFrame(frame);
  }).catch(() => (menu.textContent = "Không tải được thư viện 3D. Kiểm tra mạng rồi thử lại."));

  return {
    updateRoom() { sync(); },
    destroy() {
      dead = true;
      unsub?.();
      clearInterval(hostTimer);
      cancelAnimationFrame(raf);
      listeners.forEach(([n, f]) => window.removeEventListener(n, f));
      if (document.pointerLockElement) document.exitPointerLock();
      renderer?.dispose();
      renderer?.forceContextLoss();
      ac?.close();
    },
  };
}
