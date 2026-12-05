import { useSyncExternalStore } from 'react';

import type { SessionState, SessionStore } from './session';

// อ่าน session ปัจจุบันเป็น React state — null = ไม่มี token (ไปหน้า login) · มี token = { token, kind }
// ล้างเองเมื่อ API ตอบ 401 หรือ socket ถูกปฏิเสธ/ตัดเพราะ token ใช้ไม่ได้ (MA-16) → จอแค่ดู `null` แล้วพากลับ login
export function useSession(session: SessionStore): SessionState {
  return useSyncExternalStore(session.subscribe, session.get, session.get);
}
