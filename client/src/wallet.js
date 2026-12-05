// เรียก REST API ฝั่งเหรียญ/โฆษณา — คู่ขนานกับ auth.js (คนละ base path เท่านั้น)
async function api(path, options) {
  const res = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    headers: options?.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
  return data;
}

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body || {}) });

export const fetchWallet = () => api('/wallet');
export const fetchAdConfig = () => api('/ads/config');
// ร้านค้า (design.md §3.8) — แคตตาล็อกเปิดสาธารณะ · ซื้อต้องล็อกอิน + Idempotency-Key ต่อ 1 ความตั้งใจซื้อ (IT-3)
export const fetchItems = () => api('/items');
export const purchaseItem = (code, idempotencyKey) =>
  api(`/items/${encodeURIComponent(code)}/purchase`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: '{}',
  });

// ประวัติเหรียญของเจ้าตัว — cursor เป็นค่าทึบจาก server ส่งกลับไปตรง ๆ (design.md CH-4)
export const fetchWalletHistory = (cursor) =>
  api(`/wallet/history?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);

// จะวาดปุ่ม "ดูโฆษณา" ไหม — ต้องผ่านทั้งสวิตช์ (ADS_REWARDED_ENABLED) และมี provider ที่ทำงานได้
// ปิดแล้วต้อง "ไม่วาดปุ่มเลย" ไม่ใช่วาดแล้วกดไม่ได้ (design.md AD-2) · เป็นฟังก์ชันล้วนเพื่อให้เทสต์ใน node ได้
export function rewardedAdsAvailable(config) {
  return Boolean(config && config.enabled === true && config.provider);
}

// สมาชิก: ดูโฆษณาจบแล้วได้เหรียญเข้ากระเป๋า
export const requestAdTicket = () => post('/ads/rewarded/ticket');
export const claimAdReward = (ticket) => post('/ads/rewarded/claim', { ticket });

// ข้อความอธิบายรายการเหรียญมาจาก server เป็น reasonLabel แล้ว (design.md CH-3) — client ไม่มีตารางแปลของตัวเอง
// ไม่งั้นค่าใหม่ที่เพิ่มทีหลังจะโผล่เป็นรหัสอังกฤษจนกว่าจะ deploy client รอบใหม่
