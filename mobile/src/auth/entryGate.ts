// ตัดสินว่าตอนนี้ผู้ใช้ควรอยู่ "ชั้นไหน" ของแอป (T-2001 · T-2002 · PN-7) — ฟังก์ชันล้วน ไว้ให้ app/_layout.tsx เลือกกลุ่ม route
//   booting  = ยังอ่าน session ไม่เสร็จ / มี token แต่ยังไม่รู้ว่าเป็นใคร (รอ /me)
//   login    = ไม่มี token
//   error    = มี token แต่โหลดข้อมูลผู้ใช้ไม่ได้ (เครือข่าย/5xx) — ไม่ล้าง session ให้ผู้ใช้กดลองใหม่
//   set-name = สมาชิกที่ยังไม่เคยตั้งชื่อสาธารณะ — ข้ามไม่ได้ (PN-7)
//   app      = เข้าแอปได้
import type { SessionState } from './session';
import type { UserState } from './userStore';

export type EntryGate = 'booting' | 'login' | 'error' | 'set-name' | 'app';

export function entryGate({ sessionLoaded, session, user }: { sessionLoaded: boolean; session: SessionState; user: UserState }): EntryGate {
  if (!sessionLoaded) return 'booting';
  if (!session) return 'login';
  if (user.user) return user.user.kind === 'member' && user.user.needsName ? 'set-name' : 'app';
  return user.status === 'error' ? 'error' : 'booting';
}
