import { io } from 'socket.io-client';

export const socket = io();

// socket ถอด auth cookie ตอน handshake เท่านั้น (ดู server/src/realtime/index.js)
// หลัง login/logout สำเร็จต้องต่อ socket ใหม่ ไม่งั้น socket.data.user ฝั่ง server จะค้างค่าเดิม
// จนกว่าจะรีเฟรชหน้า — ถ้าอยู่ในห้องอยู่ ตัว onConnect เดิม (rejoin จาก localStorage) จะพากลับเข้าห้องเดิมให้เอง
export function reconnectSocket() {
  socket.disconnect();
  socket.connect();
}

export function getOrCreatePid() {
  let pid = localStorage.getItem('fbs_pid');
  if (!pid) {
    pid = window.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem('fbs_pid', pid);
  }
  return pid;
}

// rejoinToken เป็นความลับที่ server ออกให้ตอนเข้าห้อง ต้องส่งกลับไปตอน rejoin
// (pid อย่างเดียวไม่พอ เพราะ pid ของทุกคนถูก broadcast ไปกับ playerList)
export function saveSession(code, nickname, rejoinToken) {
  localStorage.setItem('fbs_room', JSON.stringify({ code, nickname, rejoinToken }));
}

export function loadSession() {
  const saved = localStorage.getItem('fbs_room');
  if (!saved) return null;
  try {
    const { code, nickname, rejoinToken } = JSON.parse(saved);
    if (!code || !nickname || !rejoinToken) return null;
    return { code, nickname, rejoinToken };
  } catch {
    return null;
  }
}

export function clearSession() {
  localStorage.removeItem('fbs_room');
}

// บัตรผ่านสร้างห้องของ guest (คีย์ fbs_guest_pass) ถูกยกเลิกเมื่อ 2026-09-12 — สร้างห้องฟรีสำหรับทุกคน
// เก็บกวาดค่าที่เบราว์เซอร์ของผู้เล่นเก่าอาจยังค้างอยู่ ไม่ให้เหลือของที่ไม่มีใครอ่านใน localStorage
try {
  localStorage.removeItem('fbs_guest_pass');
} catch {
  // localStorage ใช้ไม่ได้ (private mode ฯลฯ) — ไม่มีอะไรให้ลบอยู่แล้ว
}

