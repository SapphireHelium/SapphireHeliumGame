import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-analytics.js";
import {
  getDatabase,
  ref,
  push,
  set,
  get,
  update,
  remove,
  onValue,
  onDisconnect,
  runTransaction,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyD4FRrwzqqUHE0gEsz_EKcxq_IkUam1WbM",
  authDomain: "saheplaygame-sahegame.firebaseapp.com",
  databaseURL: "https://saheplaygame-sahegame-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "saheplaygame-sahegame",
  storageBucket: "saheplaygame-sahegame.firebasestorage.app",
  messagingSenderId: "464231339548",
  appId: "1:464231339548:web:74df05946089e4d469f1d9",
  measurementId: "G-MX8QM7FD9Y",
};

const app = initializeApp(firebaseConfig);
try {
  getAnalytics(app);
} catch {
  // Bỏ qua nếu trình duyệt chặn Analytics
}

export const db = getDatabase(app);

// Đồng bộ độ lệch thời gian với máy chủ Firebase cho đồng hồ đếm ngược
let serverTimeOffset = 0;
onValue(ref(db, ".info/serverTimeOffset"), (snap) => {
  serverTimeOffset = snap.val() || 0;
});

export function serverNow() {
  return Date.now() + serverTimeOffset;
}

// Màu sắc cố định cho ô 1, 2, 3, 4: Xanh, Đỏ, Vàng, Xanh lá
export const SLOT_META = {
  1: { label: "Xanh", hex: "#3b82f6" },
  2: { label: "Đỏ", hex: "#ef4444" },
  3: { label: "Vàng", hex: "#facc15" },
  4: { label: "Xanh lá", hex: "#22c55e" },
};

export function slotKey(n) {
  return `s${n}`;
}

export function getSlotData(obj, n) {
  if (!obj) return null;
  return obj[`s${n}`] ?? null;
}

export function normalizeSlots(rawSlots) {
  const out = { 1: null, 2: null, 3: null, 4: null };
  if (!rawSlots) return out;
  for (let i = 1; i <= 4; i++) {
    out[i] = rawSlots[`s${i}`] || null;
  }
  return out;
}

export function generateRoomCode(len = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < len; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function toArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : Object.values(val);
}

export { ref, push, set, get, update, remove, onValue, onDisconnect, runTransaction };
