// เปิดหน้านโยบายความเป็นส่วนตัวของ server (`/privacy` · design.md PP-1 · UX-62) — เว็บใช้ privacy.web.ts
// ถามก่อนเปิด: server ตอบ 503 เมื่อยังไม่ได้ตั้งชื่อผู้พัฒนา/อีเมล และออฟไลน์เปิดไม่ได้ — จอบอกผู้ใช้แทนที่จะพาไปหน้าพัง
// เปิดในแอป (เบราว์เซอร์ซ้อนของระบบ · UX-62) — ปิดแล้วกลับมาจอเดิม
import * as WebBrowser from 'expo-web-browser';

import { PRIVACY_FAILED_MESSAGE, PRIVACY_PATH, privacyPageProblem } from './privacyShared';

export { PRIVACY_FAILED_MESSAGE, PRIVACY_NOT_READY_MESSAGE, PRIVACY_PATH } from './privacyShared';

// กดซ้ำระหว่างรอ/ระหว่างเปิดอยู่ = ครั้งเดิม (iOS โยน error ถ้าสั่งเปิดซ้อน)
let opening: Promise<string | null> | null = null;

/** คืน null = เปิดแล้ว · นอกนั้น = ข้อความบอกผู้ใช้ */
export function openPrivacyPolicy(apiBaseUrl: string): Promise<string | null> {
  opening ??= open(`${apiBaseUrl.replace(/\/+$/, '')}${PRIVACY_PATH}`).finally(() => {
    opening = null;
  });
  return opening;
}

async function open(url: string): Promise<string | null> {
  const problem = await privacyPageProblem(url);
  if (problem) return problem;
  try {
    await WebBrowser.openBrowserAsync(url);
    return null;
  } catch {
    return PRIVACY_FAILED_MESSAGE;
  }
}
