/**
 * js/chat.js — Trò chuyện realtime trong phòng qua Firebase Realtime Database
 */
import {
  db,
  ref,
  push,
  set,
  onValue,
  serverNow,
  SLOT_META,
  escapeHtml,
} from "./firebase-config.js";

function formatClock(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function createRoomChat() {
  const fab = document.getElementById("chatFab");
  const badge = document.getElementById("chatUnreadBadge");
  const panel = document.getElementById("chatPanel");
  const closeBtn = document.getElementById("chatCloseBtn");
  const listEl = document.getElementById("chatMessages");
  const form = document.getElementById("chatForm");
  const input = document.getElementById("chatInput");

  let activeRoom = null;
  let myInfo = { pid: "", name: "", slot: null };
  let isOpen = false;
  let unreadCount = 0;
  let lastSeenKey = null;
  let unsub = null;

  function updateBadge() {
    if (!badge) return;
    if (unreadCount > 0 && !isOpen) {
      badge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
  }

  function setOpen(open) {
    isOpen = Boolean(open);
    if (!panel) return;
    panel.classList.toggle("hidden", !isOpen);
    if (isOpen) {
      unreadCount = 0;
      updateBadge();
      if (listEl) listEl.scrollTop = listEl.scrollHeight;
      input?.focus();
    }
  }

  function renderMessages(data) {
    if (!listEl) return;
    if (!data) {
      listEl.innerHTML = `<div class="chat-empty">Chưa có tin nhắn nào. Hãy gửi lời chào nhé!</div>`;
      lastSeenKey = null;
      return;
    }

    const entries = Object.entries(data)
      .sort((a, b) => (a[1]?.ts || 0) - (b[1]?.ts || 0))
      .slice(-60); // Giữ tối đa 60 tin gần nhất trên màn hình

    const newestKey = entries.length ? entries[entries.length - 1][0] : null;
    if (lastSeenKey && newestKey && newestKey !== lastSeenKey && !isOpen) {
      const idx = entries.findIndex(([k]) => k === lastSeenKey);
      const newOnes = idx === -1 ? entries.length : entries.length - 1 - idx;
      const fromOthers = entries
        .slice(entries.length - newOnes)
        .filter(([, m]) => m && m.pid !== myInfo.pid).length;
      if (fromOthers > 0) {
        unreadCount += fromOthers;
        updateBadge();
      }
    }
    lastSeenKey = newestKey;

    listEl.innerHTML = entries
      .map(([, m]) => {
        if (!m || !m.text) return "";
        const isSelf = m.pid && m.pid === myInfo.pid;
        const slotColor = (SLOT_META[m.slot] && SLOT_META[m.slot].hex) || "#94a3b8";
        const nameText = escapeHtml(m.name || `Ô ${m.slot || "?"}`);
        const msgText = escapeHtml(m.text);
        const timeText = formatClock(m.ts);

        return `
          <div class="chat-msg ${isSelf ? "is-self" : ""}">
            <div class="chat-msg-meta">
              <span class="chat-msg-name" style="color:${isSelf ? "#fde047" : slotColor}">${nameText}</span>
              <span class="chat-msg-time">${timeText}</span>
            </div>
            <div class="chat-msg-text">${msgText}</div>
          </div>
        `;
      })
      .join("");

    listEl.scrollTop = listEl.scrollHeight;
  }

  async function sendMessage(text) {
    if (!activeRoom || !text) return;
    const msgRef = push(ref(db, `rooms/${activeRoom}/chat`));
    await set(msgRef, {
      pid: myInfo.pid || "",
      name: myInfo.name || "Người chơi",
      slot: myInfo.slot || null,
      text: text.slice(0, 240),
      ts: serverNow(),
    });
  }

  fab?.addEventListener("click", () => setOpen(!isOpen));
  closeBtn?.addEventListener("click", () => setOpen(false));
  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = (input?.value || "").trim();
    if (!text) return;
    input.value = "";
    try {
      await sendMessage(text);
    } catch (err) {
      console.error("Lỗi gửi tin nhắn:", err);
    }
  });

  return {
    connect(roomCode, info) {
      myInfo = { ...myInfo, ...info };
      if (activeRoom === roomCode) return;

      if (unsub) {
        unsub();
        unsub = null;
      }

      activeRoom = roomCode;
      unreadCount = 0;
      lastSeenKey = null;
      updateBadge();
      fab?.classList.remove("hidden");

      const chatRef = ref(db, `rooms/${roomCode}/chat`);
      unsub = onValue(chatRef, (snap) => {
        renderMessages(snap.val());
      });
    },
    updateSelf(info) {
      myInfo = { ...myInfo, ...info };
    },
    disconnect() {
      if (unsub) {
        unsub();
        unsub = null;
      }
      activeRoom = null;
      unreadCount = 0;
      lastSeenKey = null;
      setOpen(false);
      updateBadge();
      fab?.classList.add("hidden");
      if (listEl) {
        listEl.innerHTML = `<div class="chat-empty">Chưa có tin nhắn nào. Hãy gửi lời chào nhé!</div>`;
      }
    },
  };
}
