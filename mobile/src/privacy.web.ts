// เว็บ: เปิดนโยบายในแท็บใหม่ — ต้องเปิดแท็บ **ทันที** ตอนกด (เปิดหลังรอคำตอบจะโดนตัวบล็อกป๊อปอัป) แล้วค่อยพาไปเมื่อรู้ว่าหน้าเปิดได้
import { PRIVACY_PATH, privacyPageProblem } from './privacyShared';

export { PRIVACY_FAILED_MESSAGE, PRIVACY_NOT_READY_MESSAGE, PRIVACY_PATH } from './privacyShared';

export async function openPrivacyPolicy(apiBaseUrl: string): Promise<string | null> {
  const url = `${apiBaseUrl.replace(/\/+$/, '')}${PRIVACY_PATH}`;
  const tab = window.open('', '_blank');
  const problem = await privacyPageProblem(url);
  if (problem) {
    tab?.close();
    return problem;
  }
  if (tab) {
    tab.opener = null;
    tab.location.href = url;
  } else {
    window.location.assign(url); // เบราว์เซอร์ไม่ให้เปิดแท็บ = พาไปในแท็บเดิม
  }
  return null;
}
