// เว็บ: หน้าเว็บถูกส่งจาก server ตัวเดียวกับ API (server/src/web/webApp.js) จึงเรียกที่ origin ของหน้าเสมอ
// server ไม่มี CORS (design.md MA-10) — ค่า apiBaseUrl ที่ฝังตอน build ใช้บนเว็บไม่ได้ และห้ามให้ token ถูกส่งข้าม origin
// ไม่มี window (ตอน export ฝั่ง Node) = ใช้ค่าที่ฝังไว้
export const resolveApiBaseUrl = (configured: string): string =>
  typeof window !== 'undefined' && window.location?.origin ? window.location.origin : configured;
