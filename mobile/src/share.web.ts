import type { ShareOutcome } from './share';

// เว็บ: ใช้แผ่นแชร์ของเบราว์เซอร์ถ้ามี (มือถือ) · ไม่มี (คอมส่วนใหญ่) = คัดลอกลงคลิปบอร์ดแล้วให้จอบอกผู้ใช้
export async function shareText(message: string): Promise<ShareOutcome> {
  const nav = (globalThis as { navigator?: Navigator }).navigator;
  if (typeof nav?.share === 'function') {
    try {
      await nav.share({ text: message });
      return 'shared';
    } catch (err) {
      if ((err as { name?: string } | null)?.name === 'AbortError') return 'failed'; // ผู้ใช้ปิดแผ่นแชร์เอง
    }
  }
  try {
    await nav!.clipboard.writeText(message);
    return 'copied';
  } catch {
    return 'failed';
  }
}
