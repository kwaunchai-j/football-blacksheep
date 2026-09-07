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

// สมาชิก: ดูโฆษณาจบแล้วได้เหรียญเข้ากระเป๋า
export const requestAdTicket = () => post('/ads/rewarded/ticket');
export const claimAdReward = (ticket) => post('/ads/rewarded/claim', { ticket });

// guest: ดูโฆษณาจบแล้วได้สิทธิ์สร้างห้อง 1 ครั้ง (ไม่มีกระเป๋าเหรียญให้เติม)
export const requestGuestRoomTicket = (pid) => post('/ads/guest-room/ticket', { pid });
export const claimGuestRoomPass = (pid, ticket) => post('/ads/guest-room/claim', { pid, ticket });

// ข้อความอธิบายรายการในสมุดบัญชีเหรียญ — key ตรงกับ CHECK ของ coin_transactions.reason
export const COIN_REASON_LABELS = {
  signup_bonus: 'โบนัสสมัครสมาชิก',
  topup: 'เติมเงิน',
  ad_reward: 'ดูโฆษณา',
  room_create: 'สร้างห้อง',
  refund: 'คืนค่าสร้างห้อง',
  admin_adjust: 'แอดมินปรับยอด',
};
