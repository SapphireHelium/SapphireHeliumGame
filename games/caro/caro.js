import {
  db,
  ref,
  set,
  get,
  update,
  onValue,
  runTransaction,
  serverNow,
  SLOT_META,
  slotKey,
  escapeHtml,
  toArray,
} from "../../js/firebase-config.js";
import { audio } from "../../js/audio.js";

const TIME_OPTIONS = [
  { val: 1, label: "1'" },
  { val: 3, label: "3'" },
  { val: 5, label: "5'" },
  { val: 10, label: "10'" },
  { val: 0, label: "Không" },
];

function usesTurnTimer(timeLimit) {
  // Áp dụng 120s/lượt cho 3', 5', 10'; KHÔNG áp dụng cho 1' và Không giới hạn
  return timeLimit === 3 || timeLimit === 5 || timeLimit === 10;
}

function formatMs(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function makeEmptyBoard(size) {
  return ".".repeat(size * size);
}

function createMatchObj({ id, label, stage, p1, p2, settings }) {
  const limitMs = settings.timeLimit > 0 ? settings.timeLimit * 60 * 1000 : 0;
  return {
    id,
    label,
    stage,
    p1,
    p2,
    scores: { [slotKey(p1)]: 0, [slotKey(p2)]: 0 },
    gameNo: 1,
    firstSlot: p1,
    xSlot: p1,
    oSlot: p2,
    turn: "X",
    boardSize: settings.boardSize,
    rule: settings.rule,
    timeLimit: settings.timeLimit,
    board: makeEmptyBoard(settings.boardSize),
    moveCount: 0,
    lastMove: -1,
    winLine: "",
    timeLeft: { [slotKey(p1)]: limitMs, [slotKey(p2)]: limitMs },
    turnStartedAt: serverNow(),
    status: "playing", // "playing" | "game_over" | "finished"
    gameResult: null,
    matchWinner: null,
    matchLoser: null,
    gameOverAt: 0,
  };
}

function checkCaroWin(boardStr, size, lastIdx, symbol, rule) {
  const winLen = size === 3 ? 3 : 5;
  const r0 = Math.floor(lastIdx / size);
  const c0 = lastIdx % size;
  const opp = symbol === "X" ? "O" : "X";
  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  const inBounds = (r, c) => r >= 0 && r < size && c >= 0 && c < size;
  const at = (r, c) => boardStr[r * size + c];

  for (const [dr, dc] of dirs) {
    const line = [lastIdx];

    let r = r0 + dr;
    let c = c0 + dc;
    while (inBounds(r, c) && at(r, c) === symbol) {
      line.push(r * size + c);
      r += dr;
      c += dc;
    }
    const blockedFwd = inBounds(r, c) && at(r, c) === opp;

    r = r0 - dr;
    c = c0 - dc;
    while (inBounds(r, c) && at(r, c) === symbol) {
      line.unshift(r * size + c);
      r -= dr;
      c -= dc;
    }
    const blockedBwd = inBounds(r, c) && at(r, c) === opp;

    if (line.length >= winLen) {
      if (size === 15 && rule === "block2" && blockedFwd && blockedBwd) {
        continue; // Chặn 2 đầu không thắng
      }
      return line;
    }
  }
  return null;
}

function computeRoundRobinStandings(participants, matchesObj, playerNames) {
  const stats = {};
  participants.forEach((slot) => {
    stats[slot] = {
      slot,
      name: playerNames?.[slotKey(slot)] || `Ô ${slot}`,
      matchWins: 0,
      gameWins: 0,
      gameLosses: 0,
    };
  });

  Object.values(matchesObj || {}).forEach((m) => {
    const w1 = m.scores?.[slotKey(m.p1)] || 0;
    const w2 = m.scores?.[slotKey(m.p2)] || 0;
    if (stats[m.p1]) {
      stats[m.p1].gameWins += w1;
      stats[m.p1].gameLosses += w2;
    }
    if (stats[m.p2]) {
      stats[m.p2].gameWins += w2;
      stats[m.p2].gameLosses += w1;
    }
    if (m.matchWinner && stats[m.matchWinner]) {
      stats[m.matchWinner].matchWins += 1;
    }
  });

  const sorted = Object.values(stats).sort((a, b) => {
    if (b.matchWins !== a.matchWins) return b.matchWins - a.matchWins;
    const diffA = a.gameWins - a.gameLosses;
    const diffB = b.gameWins - b.gameLosses;
    if (diffB !== diffA) return diffB - diffA;
    if (b.gameWins !== a.gameWins) return b.gameWins - a.gameWins;
    return a.slot - b.slot;
  });

  return sorted.map((s, idx) => ({
    rank: idx + 1,
    slot: s.slot,
    name: s.name,
    matchWins: s.matchWins,
    gameWins: s.gameWins,
    gameLosses: s.gameLosses,
    note: `${s.matchWins} trận thắng · Ván ${s.gameWins}-${s.gameLosses}`,
  }));
}

function advanceTournamentInObj(caro) {
  if (!caro || caro.phase !== "playing" || !caro.matches) return caro;
  const matches = caro.matches;
  const names = caro.playerNames || {};
  const nameOf = (s) => names[slotKey(s)] || `Ô ${s}`;

  if (caro.format === "2p") {
    const m1 = matches.m1;
    if (m1 && m1.status === "finished") {
      caro.phase = "finished";
      caro.rankings = [
        { rank: 1, slot: m1.matchWinner, name: nameOf(m1.matchWinner), note: "Vô địch (BO3)" },
        { rank: 2, slot: m1.matchLoser, name: nameOf(m1.matchLoser), note: "Á quân" },
      ];
    }
  } else if (caro.format === "3p") {
    const rr1 = matches.rr1;
    const rr2 = matches.rr2;
    const rr3 = matches.rr3;
    const ps = toArray(caro.participants);

    if (rr1 && rr1.status === "finished" && !rr2) {
      matches.rr2 = createMatchObj({
        id: "rr2",
        label: "Vòng tròn · Trận 2/3",
        stage: "rr",
        p1: ps[1],
        p2: ps[2],
        settings: caro.settings,
      });
    } else if (rr2 && rr2.status === "finished" && !rr3) {
      matches.rr3 = createMatchObj({
        id: "rr3",
        label: "Vòng tròn · Trận 3/3",
        stage: "rr",
        p1: ps[0],
        p2: ps[2],
        settings: caro.settings,
      });
    } else if (rr3 && rr3.status === "finished") {
      caro.phase = "finished";
      caro.rankings = computeRoundRobinStandings(ps, matches, names);
    }
  } else if (caro.format === "4p") {
    const sf1 = matches.sf1;
    const sf2 = matches.sf2;
    const third = matches.third;
    const finalM = matches.final;

    if (sf1?.status === "finished" && sf2?.status === "finished" && !finalM && !third) {
      matches.third = createMatchObj({
        id: "third",
        label: "Tranh Hạng 3",
        stage: "third",
        p1: sf1.matchLoser,
        p2: sf2.matchLoser,
        settings: caro.settings,
      });
      matches.final = createMatchObj({
        id: "final",
        label: "Trận Chung Kết",
        stage: "final",
        p1: sf1.matchWinner,
        p2: sf2.matchWinner,
        settings: caro.settings,
      });
    } else if (third?.status === "finished" && finalM?.status === "finished") {
      caro.phase = "finished";
      caro.rankings = [
        { rank: 1, slot: finalM.matchWinner, name: nameOf(finalM.matchWinner), note: "Vô địch" },
        { rank: 2, slot: finalM.matchLoser, name: nameOf(finalM.matchLoser), note: "Á quân" },
        { rank: 3, slot: third.matchWinner, name: nameOf(third.matchWinner), note: "Hạng 3" },
        { rank: 4, slot: third.matchLoser, name: nameOf(third.matchLoser), note: "Hạng 4" },
      ];
    }
  }

  return caro;
}

// Dùng khi 1 người bấm "Rời phòng" giữa lúc đang đấu
export async function forfeitPlayerInCaro(roomCode, leavingSlot) {
  const caroRef = ref(db, `rooms/${roomCode}/caro`);
  await runTransaction(caroRef, (caro) => {
    if (!caro || caro.phase !== "playing" || !caro.matches) return;
    let changed = false;

    Object.values(caro.matches).forEach((m) => {
      if ((m.status === "playing" || m.status === "game_over") && (m.p1 === leavingSlot || m.p2 === leavingSlot)) {
        const opp = m.p1 === leavingSlot ? m.p2 : m.p1;
        m.scores = m.scores || {};
        m.scores[slotKey(opp)] = 2;
        m.status = "finished";
        m.matchWinner = opp;
        m.matchLoser = leavingSlot;
        m.gameResult = {
          winnerSlot: opp,
          reason: "opponent_left",
          gameNo: m.gameNo,
        };
        changed = true;
      }
    });

    if (!changed) return;
    return advanceTournamentInObj(caro);
  });
}

export function mountCaro(container, ctx) {
  const { roomCode, showToast, onBackToLobby } = ctx;
  let slots = ctx.getSlots();
  let hostSlot = ctx.getHostSlot();
  let mySlot = ctx.mySlot;

  let caroData = null;
  let viewedMatchId = null;
  let lastRenderKey = "";
  let lastMoveSoundKey = "";
  let lastResultSoundKey = "";
  let lastTickSec = -1;
  let autoStartLock = false;
  let unsub = null;
  let tickTimer = null;

  const caroRef = ref(db, `rooms/${roomCode}/caro`);

  const playerNameOf = (slot) => {
    if (slots[slot]?.name) return slots[slot].name;
    if (caroData?.playerNames?.[slotKey(slot)]) return caroData.playerNames[slotKey(slot)];
    return `Người chơi ${slot}`;
  };

  function getPresentSlots() {
    const arr = [];
    for (let i = 1; i <= 4; i++) {
      if (slots[i]) arr.push(i);
    }
    return arr;
  }

  function getReadySlots() {
    const ready = caroData?.ready || {};
    return getPresentSlots().filter((s) => !!ready[slotKey(s)]);
  }

  function pickDefaultMatchId(matches) {
    if (!matches) return null;
    const list = Object.values(matches);
    if (!list.length) return null;

    // Ưu tiên trận đang diễn ra của chính mình
    const myActive = list.find(
      (m) => (m.p1 === mySlot || m.p2 === mySlot) && m.status !== "finished"
    );
    if (myActive) return myActive.id;

    // Nếu đang xem 1 trận vẫn tồn tại thì giữ nguyên
    if (viewedMatchId && matches[viewedMatchId]) return viewedMatchId;

    // Ưu tiên trận đang diễn ra bất kỳ
    const anyLive = list.find((m) => m.status !== "finished");
    return (anyLive || list[list.length - 1]).id;
  }

  async function updateSetting(patch) {
    if (mySlot !== hostSlot) {
      showToast("Chỉ chủ phòng (số thứ tự thấp nhất) mới chỉnh được cài đặt!", "warn");
      return;
    }
    audio.playClick();
    await update(ref(db, `rooms/${roomCode}/caro/settings`), patch);
  }

  async function toggleReady() {
    if (!mySlot) return;
    audio.unlock();
    const currentlyReady = !!caroData?.ready?.[slotKey(mySlot)];
    if (!currentlyReady) audio.playReady();
    else audio.playClick();
    await set(ref(db, `rooms/${roomCode}/caro/ready/${slotKey(mySlot)}`), !currentlyReady ? true : null);
  }

  async function startTournament(targetSlots) {
    if (autoStartLock) return;
    const ps = [...targetSlots].sort((a, b) => a - b);
    if (ps.length < 2) {
      showToast("Cần ít nhất 2 người chơi sẵn sàng!", "warn");
      return;
    }
    autoStartLock = true;

    try {
      await runTransaction(caroRef, (cur) => {
        if (!cur || cur.phase !== "setup") return;
        const settings = cur.settings || { boardSize: 15, rule: "block2", timeLimit: 5 };
        const names = {};
        ps.forEach((s) => {
          names[slotKey(s)] = playerNameOf(s);
        });

        let format = "2p";
        const matches = {};

        if (ps.length === 2) {
          format = "2p";
          matches.m1 = createMatchObj({
            id: "m1",
            label: "Trận BO3",
            stage: "duel",
            p1: ps[0],
            p2: ps[1],
            settings,
          });
        } else if (ps.length === 3) {
          format = "3p";
          matches.rr1 = createMatchObj({
            id: "rr1",
            label: "Vòng tròn · Trận 1/3",
            stage: "rr",
            p1: ps[0],
            p2: ps[1],
            settings,
          });
        } else {
          format = "4p";
          const sArr = shuffle(ps);
          matches.sf1 = createMatchObj({
            id: "sf1",
            label: "Bán kết 1",
            stage: "sf",
            p1: sArr[0],
            p2: sArr[1],
            settings,
          });
          matches.sf2 = createMatchObj({
            id: "sf2",
            label: "Bán kết 2",
            stage: "sf",
            p1: sArr[2],
            p2: sArr[3],
            settings,
          });
        }

        return {
          ...cur,
          phase: "playing",
          settings,
          format,
          participants: ps,
          playerNames: names,
          matches,
          rankings: null,
          tournamentId: serverNow(),
        };
      });
    } finally {
      setTimeout(() => {
        autoStartLock = false;
      }, 600);
    }
  }

  async function resetToSetup() {
    if (mySlot !== hostSlot) {
      showToast("Chỉ chủ phòng mới có thể mở ván mới.", "warn");
      return;
    }
    audio.playClick();
    await update(caroRef, {
      phase: "setup",
      ready: null,
      format: null,
      participants: null,
      matches: null,
      rankings: null,
      tournamentId: null,
    });
  }

  async function makeMove(matchId, idx) {
    const m = caroData?.matches?.[matchId];
    if (!m || m.status !== "playing") return;
    const activeSlot = m.turn === "X" ? m.xSlot : m.oSlot;
    if (activeSlot !== mySlot) return;
    if (m.board[idx] !== ".") return;

    const now = serverNow();
    await runTransaction(caroRef, (caro) => {
      if (!caro || caro.phase !== "playing" || !caro.matches?.[matchId]) return;
      const cur = caro.matches[matchId];
      if (cur.status !== "playing") return;
      const expectedSlot = cur.turn === "X" ? cur.xSlot : cur.oSlot;
      if (expectedSlot !== mySlot) return;
      if (cur.board[idx] !== ".") return;

      const sym = cur.turn;
      const nextBoard = cur.board.slice(0, idx) + sym + cur.board.slice(idx + 1);
      cur.board = nextBoard;
      cur.moveCount += 1;
      cur.lastMove = idx;

      // Trừ thời gian đã dùng ở lượt này
      if (cur.timeLimit > 0) {
        const elapsed = Math.max(0, now - (cur.turnStartedAt || now));
        const key = slotKey(mySlot);
        const prevLeft = cur.timeLeft?.[key] ?? cur.timeLimit * 60 * 1000;
        cur.timeLeft = cur.timeLeft || {};
        cur.timeLeft[key] = Math.max(0, prevLeft - elapsed);
      }

      const winLine = checkCaroWin(nextBoard, cur.boardSize, idx, sym, cur.rule);
      if (winLine) {
        cur.winLine = winLine.join(",");
        applyGameEnd(cur, mySlot, "win", now);
        return advanceTournamentInObj(caro);
      }

      // Hòa khi kín bàn
      if (cur.moveCount >= cur.boardSize * cur.boardSize) {
        applyGameEnd(cur, null, "draw", now);
        return advanceTournamentInObj(caro);
      }

      cur.turn = sym === "X" ? "O" : "X";
      cur.turnStartedAt = now;
      return caro;
    });
  }

  function applyGameEnd(m, winnerSlot, reason, now) {
    m.scores = m.scores || { [slotKey(m.p1)]: 0, [slotKey(m.p2)]: 0 };
    if (winnerSlot) {
      m.scores[slotKey(winnerSlot)] = (m.scores[slotKey(winnerSlot)] || 0) + 1;
    }
    m.gameResult = { winnerSlot, reason, gameNo: m.gameNo };
    m.gameOverAt = now;

    if (winnerSlot && m.scores[slotKey(winnerSlot)] >= 2) {
      m.status = "finished";
      m.matchWinner = winnerSlot;
      m.matchLoser = winnerSlot === m.p1 ? m.p2 : m.p1;
    } else {
      m.status = "game_over";
    }
  }

  async function advanceNextGame(matchId, expectedGameNo) {
    const now = serverNow();
    await runTransaction(caroRef, (caro) => {
      if (!caro || caro.phase !== "playing" || !caro.matches?.[matchId]) return;
      const cur = caro.matches[matchId];
      if (cur.status !== "game_over" || cur.gameNo !== expectedGameNo) return;

      // Đổi người đánh trước; người đánh trước luôn đi "X"
      const nextFirst = cur.firstSlot === cur.p1 ? cur.p2 : cur.p1;
      const nextOther = nextFirst === cur.p1 ? cur.p2 : cur.p1;
      const limitMs = cur.timeLimit > 0 ? cur.timeLimit * 60 * 1000 : 0;

      cur.gameNo += 1;
      cur.firstSlot = nextFirst;
      cur.xSlot = nextFirst;
      cur.oSlot = nextOther;
      cur.turn = "X";
      cur.board = makeEmptyBoard(cur.boardSize);
      cur.moveCount = 0;
      cur.lastMove = -1;
      cur.winLine = "";
      cur.timeLeft = { [slotKey(cur.p1)]: limitMs, [slotKey(cur.p2)]: limitMs };
      cur.turnStartedAt = now;
      cur.status = "playing";
      cur.gameResult = null;
      cur.gameOverAt = 0;
      return caro;
    });
  }

  async function claimTimeout(matchId, gameNo, moveCount, loserSlot, reason) {
    const now = serverNow();
    await runTransaction(caroRef, (caro) => {
      if (!caro || caro.phase !== "playing" || !caro.matches?.[matchId]) return;
      const cur = caro.matches[matchId];
      if (cur.status !== "playing" || cur.gameNo !== gameNo || cur.moveCount !== moveCount) return;
      const activeSlot = cur.turn === "X" ? cur.xSlot : cur.oSlot;
      if (activeSlot !== loserSlot) return;

      const winnerSlot = loserSlot === cur.p1 ? cur.p2 : cur.p1;
      if (reason === "total_timeout") {
        cur.timeLeft[slotKey(loserSlot)] = 0;
      }
      applyGameEnd(cur, winnerSlot, reason, now);
      return advanceTournamentInObj(caro);
    });
  }

  function renderHeader() {
    const muted = audio.isMuted();
    const isHost = mySlot === hostSlot;
    return `
      <div class="caro-topbar">
        <div class="caro-title-group">
          <h2>Cờ Caro Online</h2>
          <span class="caro-pill">BO3</span>
        </div>
        <div class="caro-topbar-actions">
          <button type="button" class="btn-audio ${muted ? "muted" : ""}" id="caroMuteBtn">
            <span>${muted ? "🔇" : "🔊"}</span>
            <span>${muted ? "Âm thanh: Tắt" : "Âm thanh: Bật"}</span>
          </button>
          ${
            isHost
              ? `<button type="button" class="btn btn-outline" id="caroBackLobbyBtn">Về sảnh chờ</button>`
              : ""
          }
        </div>
      </div>
    `;
  }

  function renderSetup() {
    const settings = caroData?.settings || { boardSize: 15, rule: "block2", timeLimit: 5 };
    const isHost = mySlot === hostSlot;
    const present = getPresentSlots();
    const readySlots = getReadySlots();
    const amReady = !!caroData?.ready?.[slotKey(mySlot)];

    let formatText = "Cần ít nhất 2 người chơi trong phòng để bắt đầu.";
    if (present.length === 2) {
      formatText = "2 người chơi → Thi đấu trực tiếp thể thức BO3.";
    } else if (present.length === 3) {
      formatText = "3 người chơi → Thi đấu vòng tròn tính điểm (mỗi cặp BO3).";
    } else if (present.length === 4) {
      formatText = "4 người chơi → Ghép ngẫu nhiên 2 cặp bán kết → Chung kết & Tranh hạng 3.";
    }

    const turnRuleNote = usesTurnTimer(settings.timeLimit)
      ? "Áp dụng đếm ngược 120 giây mỗi lượt (quá 120s buộc thua ván)."
      : settings.timeLimit === 1
      ? "Chế độ 1 phút: không áp dụng quy định 120 giây/lượt."
      : "Chế độ Không giới hạn: không áp dụng đếm ngược 120 giây/lượt.";

    return `
      ${renderHeader()}
      <div class="caro-setup-grid">
        <div class="caro-panel">
          <h3>Cài đặt trận đấu ${isHost ? "(Bạn là chủ phòng)" : "(Chờ chủ phòng chỉnh)"}</h3>

          <div class="opt-group">
            <span class="opt-label">Kích thước bàn cờ</span>
            <div class="opt-row">
              <button class="opt-btn ${settings.boardSize === 3 ? "active" : ""}" data-opt="boardSize" data-val="3" ${isHost ? "" : "disabled"}>3x3</button>
              <button class="opt-btn ${settings.boardSize === 15 ? "active" : ""}" data-opt="boardSize" data-val="15" ${isHost ? "" : "disabled"}>15x15</button>
            </div>
          </div>

          <div class="opt-group">
            <span class="opt-label">Luật chặn</span>
            <div class="opt-row">
              <button class="opt-btn ${settings.rule === "free" ? "active" : ""}" data-opt="rule" data-val="free" ${isHost ? "" : "disabled"}>Không chặn 2 đầu</button>
              <button class="opt-btn ${settings.rule === "block2" ? "active" : ""}" data-opt="rule" data-val="block2" ${isHost ? "" : "disabled"}>Chặn 2 đầu</button>
            </div>
            <p class="opt-note">Thể thức BO3 · Hết mỗi ván đổi người đánh trước, người đánh trước luôn đi "X".</p>
          </div>

          <div class="opt-group">
            <span class="opt-label">Thời gian mỗi bên / ván (phút)</span>
            <div class="opt-row">
              ${TIME_OPTIONS.map(
                (t) => `<button class="opt-btn ${settings.timeLimit === t.val ? "active" : ""}" data-opt="timeLimit" data-val="${t.val}" ${isHost ? "" : "disabled"}>${t.label}</button>`
              ).join("")}
            </div>
            <p class="opt-note">${turnRuleNote}</p>
          </div>

          <div class="format-preview">${formatText}</div>
        </div>

        <div class="caro-panel">
          <h3>Trạng thái sẵn sàng (${readySlots.length}/${present.length})</h3>
          <div class="ready-list">
            ${present
              .map((s) => {
                const isR = !!caroData?.ready?.[slotKey(s)];
                return `
                  <div class="ready-item">
                    <div class="ready-player">
                      <span class="ready-dot" style="background:${SLOT_META[s].hex}"></span>
                      <span>Ô ${s} · ${escapeHtml(playerNameOf(s))}</span>
                    </div>
                    <span class="ready-state ${isR ? "ok" : "wait"}">${isR ? "Sẵn sàng" : "Chưa sẵn sàng"}</span>
                  </div>
                `;
              })
              .join("")}
          </div>

          <div class="ready-actions">
            ${
              mySlot
                ? `<button id="caroReadyBtn" class="btn ${amReady ? "btn-outline" : "btn-gold"} btn-lg">
                     ${amReady ? "Hủy sẵn sàng" : "Sẵn sàng"}
                   </button>`
                : ""
            }
            ${
              isHost && present.length >= 3 && readySlots.length >= 2 && readySlots.length < present.length
                ? `<button id="caroForceStartBtn" class="btn btn-sapphire btn-lg">
                     Bắt đầu ngay với ${readySlots.length} người sẵn sàng
                   </button>`
                : ""
            }
          </div>
          <p style="margin-top:12px;font-size:0.8rem;color:#94a3b8;text-align:center;">
            Khi đủ người nhấn Sẵn sàng, trận đấu sẽ tự động bắt đầu.
          </p>
        </div>
      </div>
    `;
  }

  function renderSideInfo(matches) {
    const format = caroData?.format;
    const names = caroData?.playerNames || {};
    const nameOf = (s) => names[slotKey(s)] || playerNameOf(s);
    const orderedIds = ["sf1", "sf2", "third", "final", "rr1", "rr2", "rr3", "m1"].filter((id) => matches[id]);

    let bracketHtml = orderedIds
      .map((id) => {
        const m = matches[id];
        const s1 = m.scores?.[slotKey(m.p1)] || 0;
        const s2 = m.scores?.[slotKey(m.p2)] || 0;
        const statusTxt = m.status === "finished" ? "Đã kết thúc" : "Đang đấu";
        return `
          <div class="bracket-item ${viewedMatchId === id ? "active-view" : ""}" data-watch="${id}" style="cursor:pointer;">
            <div class="bracket-label">${escapeHtml(m.label)} · ${statusTxt}</div>
            <div class="bracket-row ${m.matchWinner === m.p1 ? "winner" : ""}">
              <span style="color:${SLOT_META[m.p1].hex}">● ${escapeHtml(nameOf(m.p1))}</span>
              <strong>${s1}</strong>
            </div>
            <div class="bracket-row ${m.matchWinner === m.p2 ? "winner" : ""}">
              <span style="color:${SLOT_META[m.p2].hex}">● ${escapeHtml(nameOf(m.p2))}</span>
              <strong>${s2}</strong>
            </div>
          </div>
        `;
      })
      .join("");

    let standingsHtml = "";
    if (format === "3p") {
      const rows = computeRoundRobinStandings(toArray(caroData.participants), matches, names);
      standingsHtml = `
        <div class="caro-panel">
          <h3>Bảng điểm vòng tròn</h3>
          <table class="rank-table">
            <thead>
              <tr><th>#</th><th>Người chơi</th><th>Trận</th><th>Ván</th></tr>
            </thead>
            <tbody>
              ${rows
                .map(
                  (r) => `
                <tr>
                  <td>${r.rank}</td>
                  <td style="color:${SLOT_META[r.slot].hex};font-weight:700;">${escapeHtml(r.name)}</td>
                  <td>${r.matchWins}</td>
                  <td>${r.gameWins}-${r.gameLosses}</td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    }

    return `
      <div class="caro-side">
        <div class="caro-panel">
          <h3>Lịch & Nhánh đấu</h3>
          <div class="bracket-list">${bracketHtml}</div>
        </div>
        ${standingsHtml}
      </div>
    `;
  }

  function renderPlaying() {
    const matches = caroData?.matches || {};
    viewedMatchId = pickDefaultMatchId(matches);
    const m = matches[viewedMatchId];
    if (!m) return renderSetup();

    const orderedIds = ["sf1", "sf2", "third", "final", "rr1", "rr2", "rr3", "m1"].filter((id) => matches[id]);
    const isPlayerInMatch = mySlot === m.p1 || mySlot === m.p2;
    const activeSlot = m.turn === "X" ? m.xSlot : m.oSlot;
    const canPlay = m.status === "playing" && activeSlot === mySlot;

    const p1Sym = m.xSlot === m.p1 ? "X" : "O";
    const p2Sym = m.xSlot === m.p2 ? "X" : "O";
    const s1 = m.scores?.[slotKey(m.p1)] || 0;
    const s2 = m.scores?.[slotKey(m.p2)] || 0;

    const winSet = new Set(m.winLine ? String(m.winLine).split(",").map(Number) : []);

    let statusText = "";
    let statusClass = "";
    if (m.status === "playing") {
      if (canPlay) {
        statusText = `Đến lượt của bạn (${m.turn}) — Ván ${m.gameNo}`;
      } else {
        statusText = `Đang chờ ${playerNameOf(activeSlot)} (${m.turn}) đánh — Ván ${m.gameNo}`;
      }
    } else if (m.status === "game_over") {
      statusClass = "win";
      const gr = m.gameResult;
      if (gr?.reason === "draw") {
        statusText = `Ván ${m.gameNo} Hòa! Ván tiếp theo đổi người đánh trước (X)...`;
      } else if (gr?.reason === "turn_timeout") {
        statusText = `${playerNameOf(gr.winnerSlot)} thắng ván ${m.gameNo} (Đối thủ hết 120s lượt)!`;
      } else if (gr?.reason === "total_timeout") {
        statusText = `${playerNameOf(gr.winnerSlot)} thắng ván ${m.gameNo} (Đối thủ hết giờ)!`;
      } else {
        statusText = `${playerNameOf(gr?.winnerSlot)} chiến thắng ván ${m.gameNo}!`;
      }
    } else {
      statusClass = "win";
      statusText = `Kết thúc trận: ${playerNameOf(m.matchWinner)} thắng (${s1} - ${s2})!`;
    }

    const oppDisconnected =
      m.status === "playing" &&
      isPlayerInMatch &&
      ((m.p1 === mySlot && !slots[m.p2]) || (m.p2 === mySlot && !slots[m.p1]));

    const showTurnPill = usesTurnTimer(m.timeLimit) && m.status === "playing";
    const ruleLabel = m.rule === "block2" ? "Chặn 2 đầu" : "Không chặn 2 đầu";

    let cellsHtml = "";
    for (let i = 0; i < m.boardSize * m.boardSize; i++) {
      const ch = m.board[i];
      const classes = ["caro-cell"];
      if (ch === ".") classes.push("empty");
      else classes.push(`val-${ch}`);
      if (ch === "." && canPlay) classes.push("can-play");
      if (i === m.lastMove) classes.push("last-move");
      if (winSet.has(i)) classes.push("win-cell");
      cellsHtml += `<div class="${classes.join(" ")}" data-idx="${i}">${ch === "." ? "" : ch}</div>`;
    }

    return `
      ${renderHeader()}
      ${
        orderedIds.length > 1
          ? `<div class="match-tabs">
              ${orderedIds
                .map(
                  (id) => `<button class="match-tab ${id === viewedMatchId ? "active" : ""}" data-tab="${id}">${escapeHtml(matches[id].label)}</button>`
                )
                .join("")}
            </div>`
          : ""
      }

      <div class="caro-arena">
        <div class="board-stage">
          <div class="duel-bar">
            <div class="duel-card ${m.status === "playing" && activeSlot === m.p1 ? "active-turn" : ""}">
              <div class="duel-top">
                <span class="sym-badge ${p1Sym.toLowerCase()}">${p1Sym}</span>
                <span style="color:${SLOT_META[m.p1].hex}">${escapeHtml(playerNameOf(m.p1))}</span>
              </div>
              <div class="duel-bottom">
                <span class="score-pips">
                  <span class="pip ${s1 >= 1 ? "won" : ""}"></span>
                  <span class="pip ${s1 >= 2 ? "won" : ""}"></span>
                </span>
                <span class="clock-total" id="clockP1">${m.timeLimit > 0 ? formatMs(m.timeLeft?.[slotKey(m.p1)] ?? 0) : "∞"}</span>
              </div>
            </div>

            <div class="vs-center">
              <span class="vs-text">${escapeHtml(m.label)}</span>
              ${showTurnPill ? `<span class="turn-timer-pill" id="turnClockPill">120s</span>` : `<span style="font-size:0.72rem;color:#94a3b8;">${m.boardSize}x${m.boardSize} · ${ruleLabel}</span>`}
            </div>

            <div class="duel-card right ${m.status === "playing" && activeSlot === m.p2 ? "active-turn" : ""}">
              <div class="duel-top">
                <span class="sym-badge ${p2Sym.toLowerCase()}">${p2Sym}</span>
                <span style="color:${SLOT_META[m.p2].hex}">${escapeHtml(playerNameOf(m.p2))}</span>
              </div>
              <div class="duel-bottom">
                <span class="clock-total" id="clockP2">${m.timeLimit > 0 ? formatMs(m.timeLeft?.[slotKey(m.p2)] ?? 0) : "∞"}</span>
                <span class="score-pips">
                  <span class="pip ${s2 >= 1 ? "won" : ""}"></span>
                  <span class="pip ${s2 >= 2 ? "won" : ""}"></span>
                </span>
              </div>
            </div>
          </div>

          <div class="status-strip ${statusClass}">${statusText}</div>

          <div class="caro-board size-${m.boardSize}" id="caroBoard">${cellsHtml}</div>

          <div class="board-footer-actions">
            ${
              m.status === "game_over" && isPlayerInMatch
                ? `<button id="btnNextGame" class="btn btn-gold">Ván tiếp theo (đổi bên X)</button>`
                : ""
            }
            ${
              oppDisconnected
                ? `<button id="btnClaimLeaveWin" class="btn btn-danger">Đối thủ đã rời phòng · Nhận thắng</button>`
                : ""
            }
          </div>
        </div>

        ${renderSideInfo(matches)}
      </div>
    `;
  }

  function renderFinished() {
    const rankings = toArray(caroData?.rankings);
    const isHost = mySlot === hostSlot;
    return `
      ${renderHeader()}
      <div class="caro-panel podium-card">
        <h2>Bảng Xếp Hạng Chung Cuộc</h2>
        <p style="color:#94a3b8;font-size:0.9rem;">Cảm ơn mọi người đã tham gia giải đấu Cờ Caro BO3!</p>
        <div class="ranking-list">
          ${rankings
            .map(
              (r) => `
            <div class="ranking-row rank-${r.rank}">
              <div class="ranking-left">
                <span class="rank-badge">${r.rank}</span>
                <span style="color:${SLOT_META[r.slot]?.hex || "#fff"}">${escapeHtml(r.name)}</span>
              </div>
              <span class="rank-note">${escapeHtml(r.note || "")}</span>
            </div>`
            )
            .join("")}
        </div>
        <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">
          ${
            isHost
              ? `<button id="btnCaroRematch" class="btn btn-gold">Chơi lại ván mới</button>
                 <button id="btnCaroExitHub" class="btn btn-outline">Về sảnh chờ</button>`
              : `<span style="color:#94a3b8;font-size:0.86rem;">Chờ chủ phòng mở ván mới hoặc quay về sảnh chờ...</span>`
          }
        </div>
      </div>
    `;
  }

  function bindEvents() {
    container.querySelector("#caroMuteBtn")?.addEventListener("click", () => {
      audio.toggleMute();
    });
    container.querySelector("#caroBackLobbyBtn")?.addEventListener("click", () => {
      audio.playClick();
      onBackToLobby();
    });

    // Setup events
    container.querySelectorAll("[data-opt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const opt = btn.dataset.opt;
        const val = opt === "rule" ? btn.dataset.val : Number(btn.dataset.val);
        updateSetting({ [opt]: val });
      });
    });

    container.querySelector("#caroReadyBtn")?.addEventListener("click", toggleReady);
    container.querySelector("#caroForceStartBtn")?.addEventListener("click", () => {
      audio.playStart();
      startTournament(getReadySlots());
    });

    // Tabs & bracket watcher
    container.querySelectorAll("[data-tab], [data-watch]").forEach((elBtn) => {
      elBtn.addEventListener("click", () => {
        audio.playClick();
        viewedMatchId = elBtn.dataset.tab || elBtn.dataset.watch;
        render(true);
      });
    });

    // Click đánh cờ
    container.querySelectorAll(".caro-cell").forEach((cell) => {
      cell.addEventListener("click", () => {
        const idx = Number(cell.dataset.idx);
        makeMove(viewedMatchId, idx);
      });
    });

    // Ván tiếp theo
    container.querySelector("#btnNextGame")?.addEventListener("click", () => {
      const m = caroData?.matches?.[viewedMatchId];
      if (m) advanceNextGame(m.id, m.gameNo);
    });

    // Nhận thắng nếu đối thủ mất kết nối
    container.querySelector("#btnClaimLeaveWin")?.addEventListener("click", () => {
      const m = caroData?.matches?.[viewedMatchId];
      if (!m) return;
      const opp = m.p1 === mySlot ? m.p2 : m.p1;
      forfeitPlayerInCaro(roomCode, opp);
    });

    // Finished events
    container.querySelector("#btnCaroRematch")?.addEventListener("click", resetToSetup);
    container.querySelector("#btnCaroExitHub")?.addEventListener("click", onBackToLobby);
  }

  function render(force = false) {
    if (!caroData) {
      container.innerHTML = `${renderHeader()}<div class="caro-panel" style="text-align:center;">Đang tải dữ liệu Cờ Caro...</div>`;
      bindEvents();
      return;
    }

    // Tránh vẽ lại toàn bộ DOM nếu dữ liệu hiển thị không thay đổi
    const renderKey = JSON.stringify({
      phase: caroData.phase,
      settings: caroData.settings,
      ready: caroData.ready,
      hostSlot,
      present: getPresentSlots(),
      viewedMatchId,
      matches: caroData.matches
        ? Object.fromEntries(
            Object.entries(caroData.matches).map(([k, v]) => [
              k,
              [v.status, v.board, v.gameNo, v.turn, v.scores, v.winLine, v.matchWinner],
            ])
          )
        : null,
      rankings: caroData.rankings,
      muted: audio.isMuted(),
    });

    if (!force && renderKey === lastRenderKey) return;
    lastRenderKey = renderKey;

    if (caroData.phase === "setup") {
      container.innerHTML = renderSetup();
    } else if (caroData.phase === "playing") {
      container.innerHTML = renderPlaying();
    } else {
      container.innerHTML = renderFinished();
    }

    bindEvents();
    updateClocks();
  }

  function handleAudioAndAutomation() {
    if (!caroData) return;

    // Tự động bắt đầu khi đủ người sẵn sàng (phòng 2 người: 2/2; phòng 3-4 người: đủ tất cả hiện diện)
    if (caroData.phase === "setup" && mySlot === hostSlot) {
      const present = getPresentSlots();
      const ready = getReadySlots();
      if (present.length >= 2 && ready.length === present.length) {
        audio.playStart();
        startTournament(ready);
      }
    }

    // Âm thanh nước đi & kết quả ván của trận đang xem
    if (caroData.phase === "playing" && caroData.matches) {
      const id = pickDefaultMatchId(caroData.matches);
      const m = caroData.matches[id];
      if (!m) return;

      const moveKey = `${caroData.tournamentId}_${m.id}_${m.gameNo}_${m.moveCount}`;
      if (m.moveCount > 0 && moveKey !== lastMoveSoundKey) {
        lastMoveSoundKey = moveKey;
        const sym = m.board[m.lastMove];
        if (sym === "X") audio.playMoveX();
        else if (sym === "O") audio.playMoveO();
      }

      if (m.status === "game_over" || m.status === "finished") {
        const resKey = `${caroData.tournamentId}_${m.id}_${m.gameNo}_${m.status}`;
        if (resKey !== lastResultSoundKey) {
          lastResultSoundKey = resKey;
          if (m.gameResult?.reason === "draw") audio.playDraw();
          else if (m.gameResult?.winnerSlot === mySlot) audio.playWin();
          else if (mySlot === m.p1 || mySlot === m.p2) audio.playLose();
        }
      }
    }
  }

  function updateClocks() {
    if (!caroData || caroData.phase !== "playing" || !caroData.matches) return;
    const now = serverNow();

    // Kiểm tra tự động qua ván tiếp theo sau 3.5 giây và hết giờ cho mọi trận đang chạy
    Object.values(caroData.matches).forEach((m) => {
      if (m.status === "game_over" && (mySlot === m.p1 || mySlot === m.p2 || mySlot === hostSlot)) {
        if (m.gameOverAt && now - m.gameOverAt > 3500) {
          advanceNextGame(m.id, m.gameNo);
        }
      }

      if (m.status !== "playing") return;
      const activeSlot = m.turn === "X" ? m.xSlot : m.oSlot;
      const elapsed = Math.max(0, now - (m.turnStartedAt || now));
      const baseLeft = m.timeLeft?.[slotKey(activeSlot)] ?? (m.timeLimit * 60 * 1000);
      const totalLeft = m.timeLimit > 0 ? Math.max(0, baseLeft - elapsed) : null;
      const turnLeft = usesTurnTimer(m.timeLimit) ? Math.max(0, 120000 - elapsed) : null;

      // Chỉ gửi transaction xử thua từ 1 người liên quan (Firebase transaction đảm bảo không lặp)
      if (mySlot === activeSlot || mySlot === hostSlot) {
        if (totalLeft !== null && totalLeft <= 0) {
          claimTimeout(m.id, m.gameNo, m.moveCount, activeSlot, "total_timeout");
        } else if (turnLeft !== null && turnLeft <= 0) {
          claimTimeout(m.id, m.gameNo, m.moveCount, activeSlot, "turn_timeout");
        }
      }

      // Cập nhật hiển thị đồng hồ cho trận đang xem
      if (m.id === viewedMatchId) {
        const elP1 = container.querySelector("#clockP1");
        const elP2 = container.querySelector("#clockP2");
        const elTurn = container.querySelector("#turnClockPill");

        if (m.timeLimit > 0) {
          const p1Left = activeSlot === m.p1 ? totalLeft : (m.timeLeft?.[slotKey(m.p1)] ?? 0);
          const p2Left = activeSlot === m.p2 ? totalLeft : (m.timeLeft?.[slotKey(m.p2)] ?? 0);
          if (elP1) {
            elP1.textContent = formatMs(p1Left);
            elP1.classList.toggle("danger", p1Left < 15000);
          }
          if (elP2) {
            elP2.textContent = formatMs(p2Left);
            elP2.classList.toggle("danger", p2Left < 15000);
          }
        }
        if (elTurn && turnLeft !== null) {
          const sLeft = Math.ceil(turnLeft / 1000);
          elTurn.textContent = `${sLeft}s`;
          elTurn.classList.toggle("danger", sLeft <= 15);
          if (sLeft <= 10 && sLeft > 0 && sLeft !== lastTickSec && activeSlot === mySlot) {
            lastTickSec = sLeft;
            audio.playTick();
          }
        }
      }
    });
  }

  // Lắng nghe dữ liệu Caro thời gian thực
  unsub = onValue(caroRef, (snap) => {
    caroData = snap.val();
    handleAudioAndAutomation();
    render();
  });

  const onMuteChange = () => render(true);
  window.addEventListener("sahe:mute", onMuteChange);

  tickTimer = setInterval(updateClocks, 250);

  return {
    updateRoom(next) {
      slots = next.slots;
      hostSlot = next.hostSlot;
      mySlot = next.mySlot;
      handleAudioAndAutomation();
      render();
    },
    destroy() {
      if (unsub) unsub();
      if (tickTimer) clearInterval(tickTimer);
      window.removeEventListener("sahe:mute", onMuteChange);
    },
  };
}
