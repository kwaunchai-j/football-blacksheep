// รูปวันที่ลบถาวร "3 ม.ค. 2570 · 21:30 น." และจำนวนวัน/ชั่วโมงที่เหลือ (UX-64 · UX-65)
// จัดรูปเอง ไม่พึ่ง Intl — ปฏิทินพุทธของ Intl บน Hermes/เบราว์เซอร์ต่างกันไป
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** ระยะรอลบ (ST-12) — ใช้แสดงวันที่ในกล่องยืนยันก่อนส่งคำขอเท่านั้น · หลังส่งแล้วใช้ค่าจาก server เสมอ */
export const DELETION_WAIT_DAYS = 7;

export const estimatedDueAt = (now: number = Date.now()) => new Date(now + DELETION_WAIT_DAYS * DAY_MS).toISOString();

export function formatDueAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear() + 543} · ${two(d.getHours())}:${two(d.getMinutes())} น.`;
}

/** ปัดขึ้น: เหลือ 6 วันกับ 1 ชั่วโมง = 7 วัน · ไม่ถึง 1 วันนับเป็นชั่วโมง (อย่างน้อย 1) */
export function timeLeft(iso: string, now: number = Date.now()): { value: number; unit: 'วัน' | 'ชั่วโมง' } {
  const ms = Math.max(new Date(iso).getTime() - now, 0);
  return ms >= DAY_MS ? { value: Math.ceil(ms / DAY_MS), unit: 'วัน' } : { value: Math.max(Math.ceil(ms / HOUR_MS), 1), unit: 'ชั่วโมง' };
}
