// เก็บ "ห้องที่นั่งอยู่" ไว้กลับเข้าหลังเน็ตหลุด/ปิดแอป (MA-6 · B-1301) — ย้ายจาก saveSession/loadSession/clearSession ของ client/src/socket.js
// rejoinToken เป็นความลับที่ server ออกให้ตอนเข้าห้อง (pid อย่างเดียวไม่พอ เพราะ pid ของทุกคนถูก broadcast ไปกับ playerList) ต้องส่งกลับตอน rejoinRoom
// เก็บใน AsyncStorage เหมือน token ของ guest: อายุเท่าห้อง · server ตรวจ token ทุกครั้ง ค่าที่ค้างแล้วหมดอายุแค่ได้ `rejoinFailed`
import { ROOM_SESSION_KEY, type KeyValueStore } from '../auth/storage';

export type SavedRoom = {
  code: string;
  nickname: string;
  rejoinToken: string;
  /** จำนวนรอบใบ้ที่หัวห้องตั้ง (จาก server ตอนเข้าห้อง) — `rejoined` ช่วงใบ้/โหวตส่งจำนวนที่ถูกเพิ่มแล้ว ใช้แทนไม่ได้ · ของที่เก็บไว้ก่อนหน้านี้ไม่มี */
  clueRounds?: number;
};

export type RoomSessionStore = {
  save(room: SavedRoom): Promise<void>;
  /** ค่าที่เก็บไว้ผิดรูป/ขาดฟิลด์ = ถือว่าไม่มี */
  load(): Promise<SavedRoom | null>;
  clear(): Promise<void>;
};

export function createRoomSessionStore(local: KeyValueStore): RoomSessionStore {
  return {
    async save(room) {
      try {
        await local.setItem(ROOM_SESSION_KEY, JSON.stringify(room));
      } catch {
        // เขียนไม่ได้ = กลับเข้าห้องอัตโนมัติไม่ได้ แต่เกมที่กำลังเล่นอยู่ไม่ควรพัง
      }
    },
    async load() {
      try {
        const raw = await local.getItem(ROOM_SESSION_KEY);
        if (!raw) return null;
        const { code, nickname, rejoinToken, clueRounds } = JSON.parse(raw) as Partial<SavedRoom>;
        if (typeof code !== 'string' || !code || typeof nickname !== 'string' || !nickname || typeof rejoinToken !== 'string' || !rejoinToken) return null;
        return typeof clueRounds === 'number' && clueRounds > 0 ? { code, nickname, rejoinToken, clueRounds } : { code, nickname, rejoinToken };
      } catch {
        return null;
      }
    },
    async clear() {
      try {
        await local.removeItem(ROOM_SESSION_KEY);
      } catch {
        // ลบไม่ได้ = ค่าเก่าค้าง → ครั้งหน้า rejoinFailed แล้วล้างเอง
      }
    },
  };
}
