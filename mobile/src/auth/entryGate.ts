// ตัดสินว่าตอนนี้ผู้ใช้ควรอยู่ "ชั้นไหน" ของแอป (T-2001 · T-2002 · PN-7) — ฟังก์ชันล้วน ไว้ให้ app/_layout.tsx เลือกกลุ่ม route
//   booting  = ยังอ่าน session/คำตอบเรื่องอายุไม่เสร็จ / มี token แต่ยังไม่รู้ว่าเป็นใคร (รอ /me)
//   age      = ยังไม่ตอบ หรือตอบว่าอายุไม่ถึง 13 (F-18 ST-19) — มาก่อนทุกอย่าง รวมคนที่ล็อกอินค้างไว้
//   deletion-pending = บัญชีกำลังรอลบ (DL-3) — อยู่ได้แค่หน้านั้น แม้จะมี/ไม่มี token
//   login    = ไม่มี token
//   error    = มี token แต่โหลดข้อมูลผู้ใช้ไม่ได้ (เครือข่าย/5xx) — ไม่ล้าง session ให้ผู้ใช้กดลองใหม่
//   set-name = สมาชิกที่ยังไม่เคยตั้งชื่อสาธารณะ — ข้ามไม่ได้ (PN-7)
//   app      = เข้าแอปได้
import type { AgeState } from './ageStore';
import type { PendingDeletion } from './deletionStore';
import type { SessionState } from './session';
import type { UserState } from './userStore';

export type EntryGate = 'booting' | 'age' | 'deletion-pending' | 'login' | 'error' | 'set-name' | 'app';

export function entryGate({
  sessionLoaded,
  age,
  deletion,
  session,
  user,
}: {
  sessionLoaded: boolean;
  age: AgeState;
  deletion: PendingDeletion | null;
  session: SessionState;
  user: UserState;
}): EntryGate {
  if (!sessionLoaded || age === 'checking') return 'booting';
  if (age !== 'adult') return 'age';
  if (deletion) return 'deletion-pending';
  if (!session) return 'login';
  if (user.user) return user.user.kind === 'member' && user.user.needsName ? 'set-name' : 'app';
  return user.status === 'error' ? 'error' : 'booting';
}
