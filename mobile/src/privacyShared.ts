// ส่วนร่วมของการเปิดหน้านโยบาย (แอป: privacy.ts · เว็บ: privacy.web.ts)
// แยกไฟล์ เพราะบนเว็บ `./privacy` ชี้ไปที่ privacy.web.ts เอง — ไฟล์ .web จะดึงของจากไฟล์ฐานไม่ได้
export const PRIVACY_PATH = '/privacy';
export const PRIVACY_FAILED_MESSAGE = 'เปิดหน้านโยบายไม่ได้ กรุณาเช็กอินเทอร์เน็ตแล้วลองใหม่';
export const PRIVACY_NOT_READY_MESSAGE = 'หน้านโยบายยังไม่พร้อมให้เปิดตอนนี้';
/** ยาวพอให้ server แผนฟรีที่หลับอยู่ตื่นทัน */
export const PRIVACY_CHECK_TIMEOUT_MS = 60_000;

/**
 * null = เปิดได้ · นอกนั้น = ข้อความที่ต้องบอกผู้ใช้: server ตอบแต่ไม่ใช่ 200 (เช่น 503 ยังไม่ได้ตั้งค่า) = หน้ายังไม่พร้อม
 * · ติดต่อไม่ได้/หมดเวลา = ให้เช็กอินเทอร์เน็ต (review.md #152)
 */
export async function privacyPageProblem(url: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PRIVACY_CHECK_TIMEOUT_MS);
  try {
    return (await fetchImpl(url, { signal: controller.signal })).ok ? null : PRIVACY_NOT_READY_MESSAGE;
  } catch {
    return PRIVACY_FAILED_MESSAGE;
  } finally {
    clearTimeout(timer);
  }
}
