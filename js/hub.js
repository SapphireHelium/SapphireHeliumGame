import {
  db,
  ref,
  set,
  get,
  update,
  remove,
  onValue,
  onDisconnect,
  runTransaction,
  serverNow,
  SLOT_META,
  slotKey,
  generateRoomCode,
  escapeHtml,
  normalizeSlots,
} from "./firebase-config.js";
import { audio } from "./audio.js";
import { mountCaro, forfeitPlayerInCaro } from "../games/caro/caro.js";
import { mountUno, forfeitPlayerInUno } from "../games/uno/uno.js";
import { mountCoca, forfeitPlayerInCoca } from "../games/coca/coca.js";
import { mountTankWars, forfeitPlayerInTankWars } from "../games/tankwars/tankwars.js";
import { mountFps, forfeitPlayerInFps } from "../games/fps/fps.js";
import { createRoomChat } from "./chat.js";

// Khởi tạo khung chat realtime (chỉ khởi tạo, chưa kết nối phòng)
const roomChat = createRoomChat();

// Danh sách game trên Hub (sau này thêm game mới chỉ cần bổ sung phần tử vào đây)
const GAMES = [
  {
    id: "caro",
    title: "Cờ Caro Online",
    desc: "BO3 · Bàn 3x3 & 15x15 · Chặn / không chặn 2 đầu",
    players: "2 – 4 người chơi",
    playable: true,
    logoSvg: `
      <svg viewBox="0 0 80 80" width="66" height="66" fill="none">
        <rect x="6" y="6" width="68" height="68" rx="14" stroke="#3b82f6" stroke-width="2.5" fill="rgba(37,99,235,0.12)"/>
        <line x1="29" y1="12" x2="29" y2="68" stroke="rgba(148,184,255,0.45)" stroke-width="2"/>
        <line x1="51" y1="12" x2="51" y2="68" stroke="rgba(148,184,255,0.45)" stroke-width="2"/>
        <line x1="12" y1="29" x2="68" y2="29" stroke="rgba(148,184,255,0.45)" stroke-width="2"/>
        <line x1="12" y1="51" x2="68" y2="51" stroke="rgba(148,184,255,0.45)" stroke-width="2"/>
        <path d="M16 16 L24 24 M24 16 L16 24" stroke="#facc15" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M36 36 L44 44 M44 36 L36 44" stroke="#facc15" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M56 56 L64 64 M64 56 L56 64" stroke="#facc15" stroke-width="3.2" stroke-linecap="round"/>
        <circle cx="40" cy="20" r="5" stroke="#60a5fa" stroke-width="3"/>
        <circle cx="20" cy="60" r="5" stroke="#60a5fa" stroke-width="3"/>
      </svg>
    `,
  },
  {
    id: "noitu",
    title: "Nối Từ Đấu Trí",
    desc: "Thử thách phản xạ tiếng Việt theo vòng, tốc độ cao cùng bạn bè",
    players: "Sắp ra mắt",
    playable: false,
    logoSvg: `
      <svg viewBox="0 0 80 80" width="62" height="62" fill="none">
        <rect x="8" y="20" width="30" height="22" rx="7" stroke="#60a5fa" stroke-width="3" fill="rgba(59,130,246,0.14)"/>
        <rect x="42" y="38" width="30" height="22" rx="7" stroke="#facc15" stroke-width="3" fill="rgba(250,204,21,0.12)"/>
        <path d="M38 31 H46 V38" stroke="#e2e8f0" stroke-width="2.5" stroke-linecap="round"/>
        <line x1="15" y1="31" x2="31" y2="31" stroke="#93c5fd" stroke-width="2.5" stroke-linecap="round"/>
        <line x1="49" y1="49" x2="65" y2="49" stroke="#fde047" stroke-width="2.5" stroke-linecap="round"/>
      </svg>
    `,
  },
  {
    id: "cotuong",
    title: "Cờ Tướng Tốc Độ",
    desc: "Đấu cờ tướng cổ điển giao diện sang trọng với đồng hồ bấm giờ",
    players: "Sắp ra mắt",
    playable: false,
    logoSvg: `
      <svg viewBox="0 0 80 80" width="62" height="62" fill="none">
        <circle cx="40" cy="40" r="30" stroke="#ef4444" stroke-width="3.2" fill="rgba(239,68,68,0.12)"/>
        <circle cx="40" cy="40" r="23" stroke="rgba(250,204,21,0.55)" stroke-width="1.6" stroke-dasharray="4 3"/>
        <text x="40" y="49" text-anchor="middle" fill="#facc15" font-size="26" font-weight="700" font-family="serif">帥</text>
      </svg>
    `,
  },
  {
    id: "uno",
    title: "Uno Cổ Điển",
    desc: "108 lá · Chế độ đấu nhanh 2–4 người",
    players: "2 – 4 người chơi",
    playable: true,
    logoSvg: `
      <svg viewBox="0 0 80 80" width="62" height="62" fill="none">
        <rect x="13" y="15" width="32" height="48" rx="8" transform="rotate(-12 29 39)" fill="#ef4444" stroke="#ffffff" stroke-width="2.8"/>
        <ellipse cx="29" cy="39" rx="10" ry="14" transform="rotate(10 29 39)" fill="#ffffff" opacity="0.95"/>
        <rect x="34" y="15" width="32" height="48" rx="8" transform="rotate(12 50 39)" fill="#facc15" stroke="#ffffff" stroke-width="2.8"/>
        <ellipse cx="50" cy="39" rx="10" ry="14" transform="rotate(-12 50 39)" fill="#ffffff"/>
        <text x="50" y="46" text-anchor="middle" fill="#ca8a04" font-size="18" font-weight="900" font-family="system-ui, sans-serif">7</text>
      </svg>
    `,
  },
  {
    id: "coca",
    title: "Cờ Cá Ngựa",
    desc: "1 hoặc 2 xúc xắc · Đá quân · Âm thanh vui nhộn",
    players: "2 – 4 người chơi",
    playable: true,
    logoSvg: `
      <svg viewBox="0 0 80 80" width="64" height="64" fill="none">
        <rect x="8" y="8" width="64" height="64" rx="16" fill="rgba(250,204,21,0.14)" stroke="#facc15" stroke-width="2.5"/>
        <circle cx="28" cy="28" r="10" fill="#3b82f6"/>
        <circle cx="52" cy="28" r="10" fill="#ef4444"/>
        <circle cx="52" cy="52" r="10" fill="#facc15"/>
        <circle cx="28" cy="52" r="10" fill="#22c55e"/>
        <text x="40" y="45" text-anchor="middle" fill="#fff" font-size="16" font-weight="900">★</text>
      </svg>
    `,
  },
  {
    id: "tankwars",
    title: "Tank Wars Ver2.0",
    desc: "Bắn xe tăng đối kháng · 3 bản đồ · 6 kỹ năng hộp bí ẩn",
    players: "2 – 4 người chơi",
    playable: true,
    logoSvg: `
      <svg viewBox="0 0 80 80" width="66" height="66" fill="none">
        <rect x="8" y="8" width="64" height="64" rx="16" fill="rgba(239,68,68,0.14)" stroke="#facc15" stroke-width="2.4"/>
        <rect x="16" y="42" width="48" height="16" rx="8" fill="#1e293b" stroke="#94a3b8" stroke-width="2"/>
        <circle cx="25" cy="50" r="4" fill="#64748b"/>
        <circle cx="40" cy="50" r="4" fill="#64748b"/>
        <circle cx="55" cy="50" r="4" fill="#64748b"/>
        <path d="M22 42 L26 28 H50 L54 42 Z" fill="#ef4444" stroke="#fca5a5" stroke-width="1.8"/>
        <rect x="31" y="21" width="18" height="11" rx="4" fill="#3b82f6" stroke="#93c5fd" stroke-width="1.8"/>
        <rect x="46" y="24" width="22" height="5" rx="2.5" fill="#e2e8f0"/>
        <circle cx="70" cy="26.5" r="4" fill="#fde047"/>
      </svg>
    `,
  },
  {
    id: "fps",
    title: "Dead Zone: Đô Thị Hoang",
    desc: "Bắn súng góc nhìn thứ nhất · 4 chế độ · Rương súng",
    players: "2 – 4 người chơi",
    playable: true,
    logoSvg: `<svg viewBox="0 0 80 80" width="62" height="62" fill="none" stroke="#facc15" stroke-width="4"><circle cx="40" cy="40" r="24"/><path d="M40 8v18M40 54v18M8 40h18M54 40h18"/></svg>`,
  },
];

// Định danh người chơi theo tab (sessionStorage giúp mở nhiều tab để tự test 2-4 người)
let myPid = sessionStorage.getItem("sahe_pid");
if (!myPid) {
  myPid = "p_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  sessionStorage.setItem("sahe_pid", myPid);
}

let myName = sessionStorage.getItem("sahe_name") || "";
let currentRoomCode = null;
let mySlot = null;
let roomSlots = normalizeSlots(null);
let roomActiveGame = "lobby";
let roomUnsub = null;
let disconnectRef = null;
let mountedGame = null;
let mountedGameId = null;

// Tham chiếu DOM
const el = {
  nameModal: document.getElementById("nameModal"),
  nameForm: document.getElementById("nameForm"),
  playerNameInput: document.getElementById("playerNameInput"),
  nameError: document.getElementById("nameError"),
  playerSelfPill: document.getElementById("playerSelfPill"),
  selfColorDot: document.getElementById("selfColorDot"),
  selfNameDisplay: document.getElementById("selfNameDisplay"),

  btnCreateRoom: document.getElementById("btnCreateRoom"),
  roomCodeBadge: document.getElementById("roomCodeBadge"),
  roomCodeText: document.getElementById("roomCodeText"),
  btnCopyCode: document.getElementById("btnCopyCode"),
  joinRoomForm: document.getElementById("joinRoomForm"),
  joinRoomInput: document.getElementById("joinRoomInput"),
  btnLeaveRoom: document.getElementById("btnLeaveRoom"),

  slotsGrid: document.getElementById("slotsGrid"),
  btnMuteHub: document.getElementById("btnMuteHub"),
  muteIconHub: document.getElementById("muteIconHub"),
  muteTextHub: document.getElementById("muteTextHub"),
  hostBanner: document.getElementById("hostBanner"),

  lobbySection: document.getElementById("lobbySection"),
  gamesGrid: document.getElementById("gamesGrid"),
  gameMount: document.getElementById("gameMount"),
  toastContainer: document.getElementById("toastContainer"),
};

function showToast(msg, type = "info") {
  const node = document.createElement("div");
  node.className = `toast ${type}`;
  node.textContent = msg;
  el.toastContainer.appendChild(node);
  setTimeout(() => node.remove(), 3400);
}

function getHostSlot() {
  for (let i = 1; i <= 4; i++) {
    if (roomSlots[i]) return i;
  }
  return null;
}

function syncMuteUI() {
  const muted = audio.isMuted();
  el.btnMuteHub.classList.toggle("muted", muted);
  el.muteIconHub.textContent = muted ? "🔇" : "🔊";
  el.muteTextHub.textContent = muted ? "Âm thanh: Tắt" : "Âm thanh: Bật";
}

function renderSelfPill() {
  if (!myName) {
    el.playerSelfPill.classList.add("hidden");
    return;
  }
  el.playerSelfPill.classList.remove("hidden");
  el.selfNameDisplay.textContent = myName;
  const color = mySlot ? SLOT_META[mySlot].hex : "#60a5fa";
  el.selfColorDot.style.background = color;
  el.selfColorDot.style.color = color;
}

function renderRoomControls() {
  if (currentRoomCode) {
    el.roomCodeBadge.classList.remove("hidden");
    el.roomCodeText.textContent = currentRoomCode;
    el.btnLeaveRoom.classList.remove("hidden");
    el.btnCreateRoom.textContent = "Đang ở phòng";
    el.btnCreateRoom.disabled = true;
    el.joinRoomInput.disabled = true;
    el.joinRoomForm.querySelector("button").disabled = true;
  } else {
    el.roomCodeBadge.classList.add("hidden");
    el.btnLeaveRoom.classList.add("hidden");
    el.btnCreateRoom.textContent = "Tạo phòng";
    el.btnCreateRoom.disabled = false;
    el.joinRoomInput.disabled = false;
    el.joinRoomForm.querySelector("button").disabled = false;
  }
}

function renderSlots() {
  const hostSlot = getHostSlot();
  let html = "";

  for (let i = 1; i <= 4; i++) {
    const p = roomSlots[i];
    const meta = SLOT_META[i];
    const isSelf = p && p.pid === myPid;
    const isHost = p && i === hostSlot;

    html += `
      <div class="slot-card ${p ? "occupied" : "empty"} ${isSelf ? "is-self" : ""}" data-slot="${i}" style="--slot-color:${meta.hex}">
        <div class="slot-num">${i}</div>
        <div class="slot-info">
          <div class="slot-name-row">
            <span class="slot-name">${p ? escapeHtml(p.name) : "Đang trống..."}</span>
            ${isSelf ? `<span class="self-tag">Bạn</span>` : ""}
            ${isHost ? `<span class="host-crown">Chủ phòng</span>` : ""}
          </div>
          <div class="slot-meta">
            <span class="color-tag">${meta.label}</span>
            <span>·</span>
            <span>${p ? (isHost ? "Quyền chọn game" : "Đang sẵn sàng ở sảnh") : "Chờ người vào"}</span>
          </div>
        </div>
      </div>
    `;
  }
  el.slotsGrid.innerHTML = html;

  if (!currentRoomCode) {
    el.hostBanner.innerHTML = "Chưa vào phòng — Hãy <strong>Tạo phòng</strong> hoặc <strong>Nhập mã phòng</strong> để chơi chung.";
  } else if (hostSlot && mySlot === hostSlot) {
    el.hostBanner.innerHTML = `Bạn ở <strong>Ô ${mySlot} (${SLOT_META[mySlot].label})</strong> — Hiện bạn là <strong>chủ phòng</strong>!`;
  } else if (hostSlot && roomSlots[hostSlot]) {
    el.hostBanner.innerHTML = `Chờ <strong>${escapeHtml(roomSlots[hostSlot].name)} (Ô ${hostSlot})</strong> chọn trò chơi...`;
  }
}

function renderGames() {
  el.gamesGrid.innerHTML = GAMES.map((g) => `
    <article class="game-card ${g.playable ? "playable" : "coming-soon"}" data-game-id="${g.id}">
      <span class="game-badge ${g.playable ? "live" : "soon"}">${g.playable ? "Online" : "Sắp ra mắt"}</span>
      <div class="game-logo-wrap">${g.logoSvg}</div>
      <h3 class="game-title">${escapeHtml(g.title)}</h3>
      <p class="game-desc">${escapeHtml(g.desc)}</p>
      <span class="game-players-tag">${escapeHtml(g.players)}</span>
    </article>
  `).join("");

  el.gamesGrid.querySelectorAll(".game-card").forEach((card) => {
    card.addEventListener("click", () => {
      audio.unlock();
      const id = card.dataset.gameId;
      const game = GAMES.find((x) => x.id === id);
      if (!game) return;
      if (!game.playable) {
        showToast("Trò chơi này sẽ được cập nhật sớm!", "info");
        return;
      }
      selectGame(id);
    });
  });
}

async function selectGame(gameId) {
  audio.playClick();
  if (!currentRoomCode) {
    showToast("Hãy tạo phòng hoặc nhập mã phòng trước khi chọn game!", "warn");
    el.btnCreateRoom.classList.remove("pulse-hint");
    void el.btnCreateRoom.offsetWidth;
    el.btnCreateRoom.classList.add("pulse-hint");
    return;
  }
  const hostSlot = getHostSlot();
  if (mySlot !== hostSlot) {
    const hostName = roomSlots[hostSlot]?.name || "chủ phòng";
    showToast(`Chỉ người chơi có số thứ tự thấp nhất (Ô ${hostSlot} - ${hostName}) mới được chọn game!`, "warn");
    return;
  }

  try {
    const roomRef = ref(db, `rooms/${currentRoomCode}`);
    const updates = { activeGame: gameId };
    if (gameId === "caro") {
      updates["caro"] = {
        phase: "setup",
        settings: {
          boardSize: 15,
          rule: "block2",
          timeLimit: 5,
        },
        ready: null,
        format: null,
        participants: null,
        playerNames: null,
        matches: null,
        rankings: null,
        tournamentId: null,
      };
    } else if (gameId === "uno") {
      const playerCount = [1, 2, 3, 4].filter((i) => !!roomSlots[i]).length;
      if (playerCount < 2 || playerCount > 4) {
        showToast("Uno cần tối thiểu 2 người trong phòng!", "warn");
        return;
      }
      updates["uno"] = {
        phase: "init",
        startedAt: serverNow(),
      };
    } else if (gameId === "coca") {
      const playerCount = [1, 2, 3, 4].filter((i) => !!roomSlots[i]).length;
      if (playerCount < 2 || playerCount > 4) {
        showToast("Cờ Cá Ngựa cần tối thiểu 2 người và tối đa 4 người!", "warn");
        return;
      }
      updates["coca"] = { phase: "setup", diceMode: 1 };
    } else if (gameId === "tankwars") {
      const playerCount = [1, 2, 3, 4].filter((i) => !!roomSlots[i]).length;
      if (playerCount < 2 || playerCount > 4) {
        showToast("Tank Wars cần tối thiểu 2 người và tối đa 4 người!", "warn");
        return;
      }
      updates["tankwars"] = {
        phase: "setup",
        mapId: 1,
        roundId: 0,
        countdownStart: null,
        winnerSlot: null,
        participants: null,
        tanks: null,
        crates: null,
        destroyedObs: null,
        events: null,
      };
    } else if (gameId === "fps") {
      if ([1, 2, 3, 4].filter((i) => !!roomSlots[i]).length < 2) {
        showToast("Dead Zone cần tối thiểu 2 người!", "warn");
        return;
      }
      updates["fps"] = { phase: "setup", mode: "solo" };
    }
    await update(roomRef, updates);
  } catch (err) {
    console.error(err);
    showToast("Không thể mở game. Kiểm tra kết nối Firebase Rules!", "error");
  }
}

function unmountActiveGame() {
  if (mountedGame && typeof mountedGame.destroy === "function") {
    mountedGame.destroy();
  }
  mountedGame = null;
  mountedGameId = null;
  el.gameMount.innerHTML = "";
  el.gameMount.classList.add("hidden");
  el.lobbySection.classList.remove("hidden");
  audio.setScene("lobby");
}

function mountSelectedGame(gameId) {
  if (mountedGameId === gameId) return;
  unmountActiveGame();

  // Tắt nhạc nền chờ ngay khi vào game
  audio.setScene("game");
  el.lobbySection.classList.add("hidden");
  el.gameMount.classList.remove("hidden");

  const commonBackToLobby = async () => {
    if (!currentRoomCode) return;
    const hostSlot = getHostSlot();
    if (mySlot !== hostSlot) {
      showToast("Chỉ chủ phòng mới có thể đưa cả phòng về sảnh.", "warn");
      return;
    }
    await update(ref(db, `rooms/${currentRoomCode}`), { activeGame: "lobby" });
  };

  if (gameId === "caro") {
    mountedGameId = "caro";
    mountedGame = mountCaro(el.gameMount, {
      roomCode: currentRoomCode,
      mySlot,
      myPid,
      myName,
      getSlots: () => ({ ...roomSlots }),
      getHostSlot: () => getHostSlot(),
      showToast,
      onBackToLobby: commonBackToLobby,
    });
  } else if (gameId === "uno") {
    mountedGameId = "uno";
    mountedGame = mountUno(el.gameMount, {
      roomCode: currentRoomCode,
      mySlot,
      myPid,
      myName,
      getSlots: () => ({ ...roomSlots }),
      getHostSlot: () => getHostSlot(),
      isMuted: () => audio.isMuted(),
      showToast,
      onBackToLobby: commonBackToLobby,
    });
  } else if (gameId === "coca") {
    mountedGameId = "coca";
    mountedGame = mountCoca(el.gameMount, {
      roomCode: currentRoomCode,
      mySlot,
      myPid,
      myName,
      getSlots: () => ({ ...roomSlots }),
      getHostSlot: () => getHostSlot(),
      showToast,
      onBackToLobby: commonBackToLobby,
    });
  } else if (gameId === "tankwars") {
    mountedGameId = "tankwars";
    mountedGame = mountTankWars(el.gameMount, {
      roomCode: currentRoomCode,
      mySlot,
      myPid,
      myName,
      getSlots: () => ({ ...roomSlots }),
      getHostSlot: () => getHostSlot(),
      isMuted: () => audio.isMuted(),
      toggleMute: () => {
        audio.unlock();
        audio.toggleMute();
        syncMuteUI();
      },
      showToast,
      onBackToLobby: commonBackToLobby,
    });
  } else if (gameId === "fps") {
    mountedGameId = "fps";
    mountedGame = mountFps(el.gameMount, {
      roomCode: currentRoomCode,
      mySlot,
      myPid,
      myName,
      getSlots: () => ({ ...roomSlots }),
      getHostSlot: () => getHostSlot(),
      isMuted: () => audio.isMuted(),
      showToast,
      onBackToLobby: commonBackToLobby,
    });
  }
}

function attachRoomListener(code) {
  if (roomUnsub) {
    roomUnsub();
    roomUnsub = null;
  }

  const roomRef = ref(db, `rooms/${code}`);
  roomUnsub = onValue(roomRef, (snap) => {
    const data = snap.val();
    if (!data) {
      cleanupLocalRoomState();
      showToast("Phòng đã đóng.", "info");
      return;
    }

    roomSlots = normalizeSlots(data.slots);
    let foundSlot = null;
    for (let i = 1; i <= 4; i++) {
      if (roomSlots[i] && roomSlots[i].pid === myPid) {
        foundSlot = i;
        break;
      }
    }

    if (!foundSlot) {
      cleanupLocalRoomState();
      showToast("Bạn đã rời khỏi phòng.", "info");
      return;
    }

    mySlot = foundSlot;
    roomActiveGame = data.activeGame || "lobby";

    roomChat.updateSelf({ pid: myPid, name: myName, slot: mySlot });
    renderSelfPill();
    renderRoomControls();
    renderSlots();

    if (roomActiveGame === "lobby") {
      if (mountedGameId) unmountActiveGame();
    } else {
      mountSelectedGame(roomActiveGame);
      if (mountedGame && typeof mountedGame.updateRoom === "function") {
        mountedGame.updateRoom({ slots: { ...roomSlots }, hostSlot: getHostSlot(), mySlot });
      }
    }
  });
}

function registerDisconnectHandler(code, slot) {
  if (disconnectRef) {
    disconnectRef.cancel().catch(() => {});
    disconnectRef = null;
  }
  const slotPath = ref(db, `rooms/${code}/slots/${slotKey(slot)}`);
  disconnectRef = onDisconnect(slotPath);
  disconnectRef.remove().catch(() => {});
}

function cleanupLocalRoomState() {
  if (roomUnsub) {
    roomUnsub();
    roomUnsub = null;
  }
  if (disconnectRef) {
    disconnectRef.cancel().catch(() => {});
    disconnectRef = null;
  }
  roomChat.disconnect();
  unmountActiveGame();
  currentRoomCode = null;
  mySlot = null;
  roomSlots = normalizeSlots(null);
  roomActiveGame = "lobby";
  sessionStorage.removeItem("sahe_room");
  renderSelfPill();
  renderRoomControls();
  renderSlots();
}

async function createRoom() {
  if (!myName) return;
  audio.unlock();
  audio.playClick();
  el.btnCreateRoom.disabled = true;

  try {
    let code = "";
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = generateRoomCode(6);
      const snap = await get(ref(db, `rooms/${candidate}`));
      if (!snap.exists()) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      showToast("Không thể tạo mã phòng mới. Vui lòng thử lại!", "error");
      el.btnCreateRoom.disabled = false;
      return;
    }

    const slot = 1;
    const roomData = {
      createdAt: serverNow(),
      activeGame: "lobby",
      slots: {
        [slotKey(slot)]: {
          pid: myPid,
          name: myName,
          joinedAt: serverNow(),
        },
      },
    };

    await set(ref(db, `rooms/${code}`), roomData);

    currentRoomCode = code;
    mySlot = slot;
    sessionStorage.setItem("sahe_room", code);

    registerDisconnectHandler(code, slot);
    roomChat.connect(code, { pid: myPid, name: myName, slot });
    attachRoomListener(code);
    showToast(`Đã tạo phòng ${code}!`, "success");
  } catch (err) {
    console.error(err);
    showToast("Lỗi tạo phòng. Kiểm tra kết nối Firebase!", "error");
    el.btnCreateRoom.disabled = false;
  }
}

async function joinRoom(rawCode) {
  if (!myName) return;
  audio.unlock();
  audio.playClick();

  const code = String(rawCode || "").trim().toUpperCase();
  if (!code) {
    showToast("Vui lòng nhập mã phòng!", "warn");
    return;
  }

  try {
    const roomRef = ref(db, `rooms/${code}`);
    const snap = await get(roomRef);
    if (!snap.exists()) {
      showToast(`Không tìm thấy phòng "${code}"!`, "error");
      return;
    }

    const slotsRef = ref(db, `rooms/${code}/slots`);
    let assignedSlot = null;

    const tx = await runTransaction(slotsRef, (current) => {
      const data = current || {};
      // Nếu đã ở trong phòng này rồi thì giữ nguyên ô
      for (let i = 1; i <= 4; i++) {
        const k = slotKey(i);
        if (data[k] && data[k].pid === myPid) {
          assignedSlot = i;
          return data;
        }
      }
      // Tìm ô trống nhỏ nhất (lấp chỗ trống từ 1 đến 4)
      for (let i = 1; i <= 4; i++) {
        const k = slotKey(i);
        if (!data[k]) {
          data[k] = {
            pid: myPid,
            name: myName,
            joinedAt: serverNow(),
          };
          assignedSlot = i;
          return data;
        }
      }
      return; // Phòng đầy
    });

    if (!tx.committed || !assignedSlot) {
      showToast("Phòng đã đủ 4 người chơi!", "warn");
      return;
    }

    currentRoomCode = code;
    mySlot = assignedSlot;
    sessionStorage.setItem("sahe_room", code);
    el.joinRoomInput.value = "";

    registerDisconnectHandler(code, assignedSlot);
    roomChat.connect(code, { pid: myPid, name: myName, slot: assignedSlot });
    attachRoomListener(code);
    showToast(`Đã vào phòng ${code} (Ô ${assignedSlot})!`, "success");
  } catch (err) {
    console.error(err);
    showToast("Không thể vào phòng. Kiểm tra mã phòng hoặc mạng!", "error");
  }
}

async function leaveRoom() {
  audio.playClick();
  if (!currentRoomCode) return;

  const code = currentRoomCode;
  const slot = mySlot;
  const gameId = roomActiveGame;

  try {
    if (disconnectRef) {
      await disconnectRef.cancel().catch(() => {});
      disconnectRef = null;
    }

    if (gameId === "caro" && slot) {
      await forfeitPlayerInCaro(code, slot).catch(() => {});
    } else if (gameId === "uno" && slot) {
      await forfeitPlayerInUno(code, slot).catch(() => {});
    } else if (gameId === "coca" && slot) {
      await forfeitPlayerInCoca(code, slot).catch(() => {});
    } else if (gameId === "tankwars" && slot) {
      await forfeitPlayerInTankWars(code, slot).catch(() => {});
    }

    if (gameId === "fps" && slot) {
      await forfeitPlayerInFps(code, slot).catch(() => {});
    }

    if (slot) {
      await remove(ref(db, `rooms/${code}/slots/${slotKey(slot)}`)).catch(() => {});
    }

    const remainSnap = await get(ref(db, `rooms/${code}/slots`));
    if (!remainSnap.exists()) {
      await remove(ref(db, `rooms/${code}`)).catch(() => {});
    }
  } finally {
    cleanupLocalRoomState();
    showToast("Bạn đã rời khỏi phòng.", "info");
  }
}

function bindEvents() {
  el.nameForm.addEventListener("submit", (e) => {
    e.preventDefault();
    audio.unlock();
    const val = (el.playerNameInput.value || "").trim();
    if (val.length < 2) {
      el.nameError.textContent = "Tên hiển thị phải có ít nhất 2 ký tự.";
      el.nameError.classList.remove("hidden");
      return;
    }
    el.nameError.classList.add("hidden");
    myName = val.slice(0, 20);
    sessionStorage.setItem("sahe_name", myName);
    el.nameModal.classList.add("hidden");
    renderSelfPill();
    audio.setScene("lobby");
    audio.playClick();
  });

  el.btnCreateRoom.addEventListener("click", createRoom);

  el.joinRoomForm.addEventListener("submit", (e) => {
    e.preventDefault();
    joinRoom(el.joinRoomInput.value);
  });

  el.btnLeaveRoom.addEventListener("click", leaveRoom);

  const copyCode = async () => {
    if (!currentRoomCode) return;
    try {
      await navigator.clipboard.writeText(currentRoomCode);
      showToast(`Đã sao chép mã phòng: ${currentRoomCode}`, "success");
    } catch {
      showToast(`Mã phòng: ${currentRoomCode}`, "info");
    }
  };
  el.roomCodeBadge.addEventListener("click", copyCode);
  el.btnCopyCode.addEventListener("click", (e) => {
    e.stopPropagation();
    copyCode();
  });

  el.btnMuteHub.addEventListener("click", () => {
    audio.unlock();
    audio.toggleMute();
    syncMuteUI();
  });
}

function init() {
  syncMuteUI();
  renderSelfPill();
  renderRoomControls();
  renderSlots();
  renderGames();
  bindEvents();

  if (myName) {
    el.nameModal.classList.add("hidden");
    audio.setScene("lobby");
    const savedRoom = sessionStorage.getItem("sahe_room");
    if (savedRoom) {
      joinRoom(savedRoom);
    }
  } else {
    el.nameModal.classList.remove("hidden");
    el.playerNameInput.focus();
  }
}

init();
