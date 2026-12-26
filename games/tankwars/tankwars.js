/**
 * games/tankwars/tankwars.js — Tank Wars 3D (Three.js + Firebase Realtime Database)
 * Mỗi máy tự quản lý xe của mình (vị trí, máu). Chủ phòng thả hộp và xét thắng thua.
 */
import { db, ref, push, set, update, remove, onValue, runTransaction, serverNow, SLOT_META, escapeHtml }
  from "../../js/firebase-config.js";

const W = 20, H = 14; // nửa chiều rộng / cao của sân
const MAPS = {
  1: { name: "Sa mạc", icon: "🌵", desc: "Cát vàng, đá lớn và xương rồng", ground: 0xd9a852, obs: 0x8b6b45, deco: 0x3f7d3a },
  2: { name: "Tuyết", icon: "🌲", desc: "Tuyết trắng, đá phủ tuyết và cây thông", ground: 0xe8f0fa, obs: 0x8fa3b8, deco: 0x1f5c46 },
  3: { name: "Thị trấn hoang", icon: "🏚️", desc: "Tường đổ nát và thân cây gãy", ground: 0x44403c, obs: 0x78716c, deco: 0x5b3a22 },
};
// Vật cản: [x, z, bán kính, loại (0 = đá/tường, 1 = cây)]
const OBS = {
  1: [[-9,-5,2,0],[9,5,2,0],[0,0,2.4,0],[-8,7,1,1],[8,-7,1,1],[0,-9,1.3,0],[0,9,1.3,0]],
  2: [[-7,0,1.8,0],[7,0,1.8,0],[0,-6,1.2,1],[0,6,1.2,1],[-12,7,1.2,1],[12,-7,1.2,1],[0,0,1,1]],
  3: [[-8,-4,1.8,0],[-5,-4,1.8,0],[8,4,1.8,0],[5,4,1.8,0],[-3,6,1,1],[3,-6,1,1],[0,0,1.4,0]],
};
const SPAWNS = { 1: [-16,-10], 2: [16,10], 3: [16,-10], 4: [-16,10] };
const SKILLS = {
  stealth: { name: "Tàng hình", icon: "👻", rate: 15 },
  missile: { name: "Tên lửa đạn đạo", icon: "🚀", rate: 15 },
  rail: { name: "Pháo điện từ", icon: "⚡", rate: 10, dmg: 100, speed: 70 },
  smg: { name: "Pháo tiểu liên", icon: "🔫", rate: 20, dmg: 30, speed: 34 },
  ap: { name: "Đạn xuyên giáp", icon: "💥", rate: 20, dmg: 70, speed: 26 },
  repair: { name: "Sửa chữa", icon: "🔧", rate: 20 },
};
const SHELL = { dmg: 20, speed: 24 };

export async function forfeitPlayerInTankWars(roomCode, slot) {
  await runTransaction(ref(db, `rooms/${roomCode}/tankwars/tanks/s${slot}`), (t) => t && { ...t, hp: 0 });
}

export function mountTankWars(container, ctx) {
  const path = `rooms/${ctx.roomCode}/tankwars`;
  let mySlot = ctx.mySlot, state = null, dead = false, view = "", round = null;
  let T, renderer, scene, camera, raf, arena = null, lastT = 0, lastSend = 0, lastShot = 0, ac = null;
  const tanks = {}, meshes = {}, obsMeshes = [], crateMeshes = {}, keys = {}, joy = { x: 0, y: 0 };
  let bullets = [], effects = [], seen = new Set(), me = null, skill = null, claiming = false;

  const isHost = () => ctx.getHostSlot() === mySlot;
  const $ = (s) => container.querySelector(s);
  const me_ = () => `s${mySlot}`;
  const playing = () => state?.phase === "playing" && serverNow() >= state.countdownStart;
  const nameOf = (k) => state?.participants?.[k]?.name || "Người chơi";

  // ---------- Âm thanh ----------
  function tone(f, dur = 0.12, type = "square", vol = 0.08, end = f, delay = 0) {
    if (ctx.isMuted()) return;
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    ac.resume();
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(end, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + dur);
  }
  const SFX = {
    shell: () => tone(160, 0.2, "sawtooth", 0.12, 40),
    rail: () => { tone(200, 0.2, "sine", 0.1, 1600); tone(1800, 0.3, "sawtooth", 0.1, 90, 0.2); },
    smg: () => [0, 0.11, 0.22].forEach((d) => tone(380, 0.07, "square", 0.08, 90, d)),
    ap: () => tone(90, 0.5, "sawtooth", 0.18, 30),
    missile: () => { [0, 0.12, 0.24].forEach((d) => tone(1200, 0.07, "square", 0.05, 1200, d)); tone(200, 0.8, "sawtooth", 0.08, 900, 0.36); },
    stealth: () => tone(900, 0.6, "sine", 0.08, 120),
    repair: () => tone(300, 0.4, "triangle", 0.1, 900),
    pickup: () => [660, 880, 1320].forEach((f, i) => tone(f, 0.12, "triangle", 0.09, f, i * 0.08)),
    hit: () => tone(700, 0.15, "square", 0.1, 150),
    boom: () => tone(110, 0.9, "sawtooth", 0.2, 25),
  };

  function banner(text, cls = "") {
    const stack = $(".tw-banner-stack");
    if (!stack) return;
    const n = document.createElement("div");
    n.className = `tw-banner ${cls}`;
    n.textContent = text;
    stack.appendChild(n);
    setTimeout(() => n.remove(), 2600);
  }

  // ---------- Cảnh 3D ----------
  function mesh(geo, color, x = 0, y = 0, z = 0, parent = scene) {
    const m = new T.Mesh(geo, new T.MeshStandardMaterial({ color, roughness: 0.7 }));
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function buildTank(k) {
    const g = new T.Group(), color = SLOT_META[k.slice(1)].hex;
    mesh(new T.BoxGeometry(2, 0.6, 1.5), color, 0, 0.55, 0, g);
    [-0.8, 0.8].forEach((z) => mesh(new T.BoxGeometry(2.3, 0.55, 0.35), 0x1e293b, 0, 0.3, z, g));
    mesh(new T.CylinderGeometry(0.55, 0.6, 0.45, 16), color, -0.1, 1.05, 0, g);
    mesh(new T.BoxGeometry(1.5, 0.2, 0.2), 0x334155, 0.95, 1.08, 0, g);
    scene.add(g);
    const bar = document.createElement("div");
    bar.className = "tw-overhead-bar";
    bar.innerHTML = `<div class="tw-overhead-name">${escapeHtml(nameOf(k))}</div><div class="tw-overhead-track"><div class="tw-overhead-fill"></div></div>`;
    $(".tw-bars-layer").appendChild(bar);
    return (meshes[k] = { g, bar });
  }

  function buildArena() {
    teardownArena();
    container.innerHTML = `<div class="tw-shell"><div class="tw-arena-wrap">
      <div class="tw-canvas-host"></div><div class="tw-damage-flash"></div><div class="tw-bars-layer"></div>
      <div class="tw-hud-top"><div class="tw-self-hud"></div><div class="tw-alive-box"></div></div>
      <div class="tw-banner-stack"></div>
      <div class="tw-controls-layer"><div class="tw-joystick"><div class="tw-joy-knob"></div></div>
        <div class="tw-action-btns">
          <button class="tw-action-btn tw-btn-skill" type="button"><span class="tw-act-icon">🔒</span><span class="tw-act-label">Kỹ năng</span></button>
          <button class="tw-action-btn tw-btn-fire" type="button"><span class="tw-act-icon">🎯</span>BẮN</button>
        </div></div>
      <div class="tw-overlay tw-hidden"></div></div></div>`;
    arena = $(".tw-arena-wrap");
    const map = MAPS[state.mapId], host = $(".tw-canvas-host");
    renderer = new T.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    host.appendChild(renderer.domElement);
    scene = new T.Scene();
    scene.background = new T.Color(0x0b1120);
    camera = new T.PerspectiveCamera(40, 1, 1, 300);
    camera.up.set(0, 0, -1);
    scene.add(new T.HemisphereLight(0xffffff, 0x444444, 1.6));
    const sun = new T.DirectionalLight(0xffffff, 1.8);
    sun.position.set(10, 30, 12);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 20, bottom: -20 });
    scene.add(sun);
    mesh(new T.BoxGeometry(W * 2, 1, H * 2), map.ground, 0, -0.5, 0);
    OBS[state.mapId].forEach(([x, z, r, type], i) => {
      obsMeshes[i] = type
        ? mesh(new T.ConeGeometry(r, 3, 8), map.deco, x, 1.5, z)
        : mesh(new T.DodecahedronGeometry(r), map.obs, x, r * 0.4, z);
    });

    const stick = $(".tw-joystick"), knob = $(".tw-joy-knob");
    const move = (e) => {
      if (!stick.hasPointerCapture(e.pointerId)) return;
      const b = stick.getBoundingClientRect(), R = b.width / 2;
      let x = (e.clientX - b.left - R) / R, y = (e.clientY - b.top - R) / R;
      const len = Math.max(1, Math.hypot(x, y));
      joy.x = x / len; joy.y = y / len;
      knob.style.transform = `translate(${joy.x * R * 0.6}px, ${joy.y * R * 0.6}px)`;
    };
    const stop = () => { joy.x = joy.y = 0; knob.style.transform = ""; };
    stick.onpointerdown = (e) => { stick.setPointerCapture(e.pointerId); move(e); };
    stick.onpointermove = move;
    stick.onpointerup = stick.onpointercancel = stop;
    $(".tw-btn-fire").onpointerdown = fire;
    $(".tw-btn-skill").onpointerdown = useSkill;
    renderer.domElement.onpointerdown = (e) => { if (e.pointerType === "mouse" && e.button === 0) fire(); };
  }

  function teardownArena() {
    renderer?.dispose();
    renderer?.forceContextLoss();
    renderer = arena = null;
    Object.keys(meshes).forEach((k) => delete meshes[k]);
    Object.keys(crateMeshes).forEach((k) => delete crateMeshes[k]);
    bullets = []; effects = []; obsMeshes.length = 0;
  }

  // ---------- Chiến đấu ----------
  const send = (ev) => push(ref(db, `${path}/events`), { ...ev, s: me_(), ts: serverNow() });
  const alive = () => playing() && me && me.hp > 0;

  function fire() {
    if (!alive() || Date.now() - lastShot < 600) return;
    lastShot = Date.now();
    send({ kind: "shell", x: me.x, z: me.z, a: me.a });
  }

  function useSkill() {
    if (!alive()) return;
    if (!skill) return tone(120, 0.05);
    const k = skill;
    skill = null;
    if (k === "repair") {
      me.hp = Math.min(100, me.hp + 50);
      update(ref(db, `${path}/tanks/${me_()}`), { hp: me.hp });
    }
    if (k === "stealth") update(ref(db, `${path}/tanks/${me_()}`), { inv: serverNow() + 3000 });
    send({ kind: k, x: me.x, z: me.z, a: me.a });
  }

  function addBullet(owner, spec, kind, x, z, a, target = null, delay = 0) {
    const size = kind === "ap" || target ? 0.4 : 0.22;
    const m = mesh(new T.SphereGeometry(size, 10, 8), kind === "rail" ? 0x67e8f9 : 0xfde047, x, 1.05, z);
    if (kind === "rail") m.scale.x = 7;
    m.rotation.y = -a;
    bullets.push({ owner, kind, target, m, a, delay, life: 3, ...spec });
  }

  function handleEvent(e) {
    const { s, kind, x, z, a } = e;
    SFX[kind]?.();
    if (kind !== "shell" && kind !== "repair") banner(`${nameOf(s)} đã kích hoạt ${SKILLS[kind].name}!`, "alert");
    if (kind === "smg") [0, 0.11, 0.22].forEach((d) => addBullet(s, SKILLS.smg, kind, x, z, a, null, d));
    else if (kind === "missile") {
      Object.entries(tanks).forEach(([k, t]) => {
        if (k !== s && t.hp > 0 && !(t.inv > e.ts)) addBullet(s, { dmg: 60, speed: 15 }, kind, x, z, a, k);
      });
    } else if (kind === "shell" || kind === "rail" || kind === "ap") addBullet(s, SKILLS[kind] || SHELL, kind, x, z, a);
  }

  function boom(x, z, size = 1, color = 0xfb923c) {
    const m = mesh(new T.SphereGeometry(0.4, 10, 8), color, x, 1, z);
    m.material.transparent = true;
    effects.push({ m, t: 0, size });
  }

  function hurt(dmg) {
    const before = me.hp;
    me.hp = Math.max(0, me.hp - dmg);
    update(ref(db, `${path}/tanks/${me_()}`), { hp: me.hp });
    const flash = $(".tw-damage-flash");
    flash.classList.add("active");
    setTimeout(() => flash.classList.remove("active"), 180);
    if (before >= 40 && me.hp < 40 && me.hp > 0) tone(1000, 0.25);
  }

  function stepBullets(dt) {
    bullets = bullets.filter((b) => {
      if (b.delay > 0) { b.delay -= dt; return true; }
      const p = b.m.position, goal = b.target && tanks[b.target];
      if (goal) b.a = Math.atan2(goal.z - p.z, goal.x - p.x);
      let gone = false;
      for (let i = 0; i < 4 && !gone; i++) { // chia bước nhỏ để đạn nhanh không xuyên mục tiêu
        p.x += Math.cos(b.a) * b.speed * dt / 4;
        p.z += Math.sin(b.a) * b.speed * dt / 4;
        if (!b.target && b.kind !== "rail") {
          const n = OBS[state.mapId].findIndex(([x, z, r], j) => !state.destroyedObs?.[`o${j}`] && Math.hypot(p.x - x, p.z - z) < r);
          if (n >= 0) {
            gone = true;
            if (b.kind === "ap" && b.owner === me_()) set(ref(db, `${path}/destroyedObs/o${n}`), true);
          }
        }
        const hit = Object.entries(tanks).find(([k, t]) => k !== b.owner && t.hp > 0 &&
          (!b.target || b.target === k) && Math.hypot(p.x - t.x, p.z - t.z) < 1.2);
        if (hit) {
          gone = true;
          SFX.hit();
          if (hit[0] === me_() && me) hurt(b.dmg);
        }
      }
      b.life -= dt;
      gone ||= b.life <= 0 || Math.abs(p.x) > W || Math.abs(p.z) > H;
      if (gone) { boom(p.x, p.z, 0.8); scene.remove(b.m); }
      return !gone;
    });
  }

  function moveSelf(dt) {
    if (!alive()) return;
    let x = joy.x + (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    let z = joy.y + (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    const len = Math.hypot(x, z);
    if (len > 0.15) {
      me.a = Math.atan2(z, x);
      const sp = (me.hp < 40 ? 6.3 : 7) * dt / Math.max(1, len);
      me.x = Math.max(-W + 1, Math.min(W - 1, me.x + x * sp));
      me.z = Math.max(-H + 1, Math.min(H - 1, me.z + z * sp));
      OBS[state.mapId].forEach(([ox, oz, r], i) => {
        const d = Math.hypot(me.x - ox, me.z - oz), min = r + 0.9;
        if (!state.destroyedObs?.[`o${i}`] && d < min && d > 0) {
          me.x = ox + (me.x - ox) / d * min;
          me.z = oz + (me.z - oz) / d * min;
        }
      });
      if (Date.now() - lastSend > 80) {
        lastSend = Date.now();
        update(ref(db, `${path}/tanks/${me_()}`), { x: me.x, z: me.z, a: me.a });
      }
    }
    // Nhặt hộp (chỉ khi chưa giữ kỹ năng)
    if (skill || claiming) return;
    const found = Object.entries(state.crates || {}).find(([, c]) => !c.by && Math.hypot(me.x - c.x, me.z - c.z) < 1.5);
    if (!found) return;
    claiming = true;
    const r = ref(db, `${path}/crates/${found[0]}`), who = me_();
    runTransaction(r, (c) => (c === null ? null : c.by ? undefined : { ...c, by: who })).then((res) => {
      if (!res.committed || res.snapshot.val()?.by !== who) return;
      let roll = Math.random() * 100;
      skill = Object.keys(SKILLS).find((k) => (roll -= SKILLS[k].rate) < 0);
      banner(`Đã nhận: ${SKILLS[skill].name}!`, "personal");
      SFX.pickup();
      return remove(r);
    }).finally(() => (claiming = false));
  }

  // ---------- Vòng lặp ----------
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    if (!renderer) return;
    moveSelf(dt);
    stepBullets(dt);
    const w = arena.clientWidth, h = arena.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const tan = Math.tan(T.MathUtils.degToRad(20));
    camera.position.set(0, Math.max(H / tan, W / (tan * camera.aspect)) * 1.08, 0.01);
    camera.lookAt(0, 0, 0);
    obsMeshes.forEach((m, i) => (m.visible = !state.destroyedObs?.[`o${i}`]));

    Object.entries(tanks).forEach(([k, t]) => {
      const v = meshes[k] || buildTank(k), mine = k === me_(), lerp = mine ? 1 : Math.min(1, dt * 14);
      v.g.position.x += (t.x - v.g.position.x) * lerp;
      v.g.position.z += (t.z - v.g.position.z) * lerp;
      v.g.rotation.y = -t.a;
      const hidden = t.inv > serverNow();
      v.g.visible = t.hp > 0 && (!hidden || mine);
      v.bar.style.display = t.hp > 0 && !hidden ? "" : "none";
      const p = v.g.position.clone().setY(1.5).project(camera);
      v.bar.style.left = `${(p.x + 1) * w / 2}px`;
      v.bar.style.top = `${(1 - p.y) * h / 2 - 14}px`;
      v.bar.querySelector(".tw-overhead-fill").style.width = `${t.hp}%`;
      if (t.hp > 0 && t.hp < 40 && !hidden && Math.random() < dt * 5) boom(t.x, t.z, 0.6, 0x1f2937);
    });

    effects = effects.filter((f) => {
      f.t += dt * 3;
      f.m.scale.setScalar(1 + f.t * 2 * f.size);
      f.m.material.opacity = 1 - f.t;
      if (f.t >= 1) scene.remove(f.m);
      return f.t < 1;
    });
    updateHud();
    renderer.render(scene, camera);
  }

  function updateHud() {
    const t = tanks[me_()], hp = t?.hp ?? 0;
    const cls = hp < 40 ? "low" : hp < 70 ? "mid" : "";
    $(".tw-self-hud").innerHTML = `<div class="tw-self-hud-row"><span class="tw-self-name">${escapeHtml(ctx.myName)}</span><span class="tw-self-hp-num">${hp} HP</span></div>
      <div class="tw-self-hp-track"><div class="tw-self-hp-fill ${cls}" style="width:${hp}%"></div></div>`;
    $(".tw-alive-box").textContent = `Còn sống: ${Object.values(tanks).filter((x) => x.hp > 0).length}`;
    const btn = $(".tw-btn-skill");
    btn.classList.toggle("ready", !!skill);
    btn.children[0].textContent = skill ? SKILLS[skill].icon : "🔒";
    btn.children[1].textContent = skill ? SKILLS[skill].name : "Kỹ năng";
    $(".tw-fire-cd")?.remove();

    const over = $(".tw-overlay"), wait = Math.ceil((state.countdownStart - serverNow()) / 1000);
    let html = "";
    if (state.phase === "ended") {
      const win = state.winnerSlot;
      html = `<div class="tw-result-card"><div class="tw-result-trophy">🏆</div>
        <div class="tw-result-title">${win ? `${escapeHtml(nameOf(`s${win}`))} chiến thắng!` : "Hòa!"}</div>
        <div class="tw-result-actions">${isHost()
          ? `<button class="tw-btn tw-btn-primary" data-act="again">Chơi lại</button><button class="tw-btn tw-btn-ghost" data-act="lobby">Về sảnh</button>`
          : `<span class="tw-waiting-text">Chờ chủ phòng...</span>`}</div></div>`;
    } else if (wait > 0) html = `<div class="tw-countdown-num">${wait}</div>`;
    if (over.dataset.html !== html) {
      over.dataset.html = html;
      over.innerHTML = html;
      over.classList.toggle("tw-hidden", !html);
      if (wait > 0 && state.phase === "playing") tone(880, 0.15);
    }
  }

  // ---------- Thiết lập & đồng bộ ----------
  function renderSetup() {
    const sig = `${state.mapId}|${isHost()}|${JSON.stringify(ctx.getSlots())}`;
    if (view === sig) return;
    view = sig;
    teardownArena();
    container.innerHTML = `<div class="tw-shell"><div class="tw-setup">
      <div class="tw-setup-head"><h2>Tank Wars 3D</h2><p>WASD / mũi tên để chạy · Space / chuột trái để bắn · E / Shift dùng kỹ năng</p></div>
      <div class="tw-maps-grid">${Object.entries(MAPS).map(([id, m]) => `
        <button class="tw-map-card ${+id === state.mapId ? "selected" : ""}" data-map="${id}" type="button">
          <div class="tw-map-preview map-${id}"><span class="tw-map-preview-icon">${m.icon}</span></div>
          <div class="tw-map-body"><div class="tw-map-name">${m.name}</div><div class="tw-map-desc">${m.desc}</div></div>
          <span class="tw-map-check">Đã chọn</span></button>`).join("")}</div>
      <div class="tw-roster">${Object.entries(ctx.getSlots()).filter(([, p]) => p).map(([i, p]) =>
        `<span class="tw-roster-pill"><span class="tw-dot" style="background:${SLOT_META[i].hex}"></span>${escapeHtml(p.name)}</span>`).join("")}</div>
      <div class="tw-setup-footer">${isHost()
        ? `<button class="tw-btn tw-btn-primary tw-btn-lg" data-act="start">Bắt đầu trận đấu</button><button class="tw-btn tw-btn-ghost" data-act="lobby">Về sảnh</button>`
        : `<span class="tw-waiting-text">Chờ chủ phòng chọn bản đồ...</span>`}</div></div></div>`;
  }

  function startMatch() {
    const participants = {}, list = {};
    Object.entries(ctx.getSlots()).forEach(([i, p]) => {
      if (!p) return;
      const [x, z] = SPAWNS[i];
      participants[`s${i}`] = { name: p.name, pid: p.pid };
      list[`s${i}`] = { x, z, a: x < 0 ? 0 : Math.PI, hp: 100 };
    });
    if (Object.keys(list).length < 2) return ctx.showToast("Cần ít nhất 2 người chơi!", "warn");
    update(ref(db, path), { phase: "playing", roundId: Date.now(), countdownStart: serverNow() + 3500,
      participants, tanks: list, crates: null, events: null, destroyedObs: null, winnerSlot: null });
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
      round = state.roundId;
      seen = new Set();
      me = skill = null;
      buildArena();
    }
    Object.entries(state.tanks || {}).forEach(([k, t]) => {
      const before = tanks[k];
      if (before?.hp > 0 && t.hp <= 0) { boom(t.x, t.z, 3); SFX.boom(); banner(`${nameOf(k)} đã bị tiêu diệt!`, "alert"); }
    });
    Object.keys(tanks).forEach((k) => delete tanks[k]);
    Object.entries(state.tanks || {}).forEach(([k, t]) => (tanks[k] = { ...t }));
    if (state.participants?.[me_()]?.pid === ctx.myPid && tanks[me_()]) {
      me = me ? Object.assign(me, { hp: Math.min(me.hp, tanks[me_()].hp), inv: tanks[me_()].inv }) : { ...tanks[me_()] };
      tanks[me_()] = me;
    }
    const crates = state.crates || {};
    Object.entries(crates).forEach(([k, c]) => {
      if (!crateMeshes[k]) { crateMeshes[k] = mesh(new T.BoxGeometry(1.1, 1.1, 1.1), 0xf59e0b, c.x, 0.6, c.z); tone(1400, 0.2, "sine", 0.05); }
    });
    Object.keys(crateMeshes).forEach((k) => {
      if (!crates[k]) { scene.remove(crateMeshes[k]); delete crateMeshes[k]; }
    });
    Object.entries(state.events || {}).forEach(([k, e]) => {
      if (seen.has(k)) return;
      seen.add(k);
      if (serverNow() - e.ts < 3000) handleEvent(e);
    });
  }

  // Chủ phòng: xét thắng thua và thả hộp
  let crateClock = 0;
  const hostTimer = setInterval(() => {
    if (!isHost() || !playing()) return;
    const slots = ctx.getSlots();
    const living = Object.entries(state.participants || {}).filter(([k, p]) =>
      slots[k.slice(1)]?.pid === p.pid && state.tanks?.[k]?.hp > 0);
    if (living.length <= 1) {
      update(ref(db, path), { phase: "ended", winnerSlot: living[0] ? +living[0][0].slice(1) : null });
      return;
    }
    if (++crateClock < 14 || Object.keys(state.crates || {}).length >= 3) return;
    const x = Math.random() * 34 - 17, z = Math.random() * 22 - 11;
    if (OBS[state.mapId].some(([ox, oz, r]) => Math.hypot(x - ox, z - oz) < r + 1.2)) return;
    crateClock = 0;
    push(ref(db, `${path}/crates`), { x, z });
  }, 500);

  const onKeyDown = (e) => {
    if (!arena || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
    keys[e.code] = true;
    if (e.repeat) return;
    if (e.code === "Space") fire();
    if (e.code === "KeyE" || e.code.startsWith("Shift")) useSkill();
  };
  const onKeyUp = (e) => (keys[e.code] = false);
  const onBlur = () => Object.keys(keys).forEach((k) => (keys[k] = false));
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  container.addEventListener("click", onClick);
  container.innerHTML = `<div class="tw-loading-box">Đang tải Tank Wars...</div>`;

  const unsub = onValue(ref(db, path), (snap) => { state = snap.val(); sync(); });
  import("https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js").then((mod) => {
    if (dead) return;
    T = mod;
    sync();
    raf = requestAnimationFrame(frame);
  }).catch(() => (container.innerHTML = `<div class="tw-loading-box">Không tải được thư viện 3D. Kiểm tra mạng rồi thử lại.</div>`));

  return {
    updateRoom(info) {
      mySlot = info.mySlot;
      if (state?.phase === "setup") sync();
    },
    destroy() {
      dead = true;
      unsub();
      clearInterval(hostTimer);
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      container.removeEventListener("click", onClick);
      teardownArena();
      ac?.close();
    },
  };
}
