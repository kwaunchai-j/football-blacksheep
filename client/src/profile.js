// เรียก REST API ฝั่งรูปโปรไฟล์/กรอบ — คู่ขนานกับ auth.js กับ wallet.js (คนละ base path เท่านั้น)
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

const put = (path, body) => api(path, { method: 'PUT', body: JSON.stringify(body || {}) });

// แคตตาล็อกสาธารณะ — ต้องโหลดได้แม้ยังไม่ล็อกอิน เพราะ guest ก็ต้องเห็นกรอบของคนอื่นในห้อง
export const fetchFrameCatalog = () => api('/frames');

// ตัวเลือกทั้งหมดของผู้ใช้ที่ล็อกอินอยู่ (preset + กรอบพร้อมธง owned)
export const fetchProfileOptions = () => api('/profile/options');

export const setAvatar = (kind, ref) => put('/profile/avatar', { kind, ref });
// ชื่อที่คนอื่นเห็นบนตารางคะแนน — ชนกับคนอื่นได้ 409 พร้อมข้อความไทยจาก server
export const setPublicName = (name) => put('/profile/name', { name });
export const updatePublicName = setPublicName;
export const setFrame = (code) => put('/profile/frame', { code });
export const purchaseFrame = (code) => api(`/profile/frames/${code}/purchase`, { method: 'POST' });
