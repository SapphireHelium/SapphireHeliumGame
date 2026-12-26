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

// Màu sắc cố định cho ô 1, 2, 3, 4: Xanh, Đ
