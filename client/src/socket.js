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

// สิทธิ์สร้างห้องของ guest ที่แลกมาจากการดูโฆษณา — เก็บไว้ข้ามการรีเฟรชหน้า
// ไม่งั้นเผลอกด F5 ระหว่างนั้นทีเดียว โฆษณาที่ดูไปทั้งคลิปก็สูญเปล่า
// (ฝั่ง server ผูกบัตรผ่านใบนี้กับ pid ที่อยู่ใน localStorage เดียวกันอยู่แล้ว)
export function saveGuestRoomPass(pass) {
  if (pass) localStorage.setItem('fbs_guest_pass', pass);
  else localStorage.removeItem('fbs_guest_pass');
}

export function loadGuestRoomPass() {
  return localStorage.getItem('fbs_guest_pass');
}

const GUEST_ADJECTIVES = ['ลึกลับ', 'ไม่ระบุตัว', 'จรจัด', 'มาเยือน', 'นิรนาม'];

// guest ไม่พิมพ์ชื่อเอง — ระบบสุ่มให้ (ยังไม่ได้ยืนยันรูปแบบกับ BA เป็นทางการ ใช้ค่านี้ไปพลางก่อน)
export function generateGuestNickname() {
  const adjective = GUEST_ADJECTIVES[Math.floor(Math.random() * GUEST_ADJECTIVES.length)];
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `แขก${adjective}${suffix}`;
}
