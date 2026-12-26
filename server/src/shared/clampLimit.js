// ค่า `limit` จาก query string → จำนวนเต็มในช่วง 1…max (review.md #109 · security.md #65)
// รับเฉพาะสตริง/ตัวเลข: `?limit[toString]=1` (express/qs ให้ object) และ `?limit=1&limit=2` (array) → ใช้ค่าตั้งต้น
// เพราะ Number(object) โยน TypeError → 500 + stack ใน log · เศษทศนิยมปัดทิ้ง (`1.5` → 1 · ไม่ปล่อยไปเป็น LIMIT 2.5 ที่ Postgres ปฏิเสธ)
// NaN / 0 / Infinity → ค่าตั้งต้น · ติดลบ → 1 · เกิน max → max (พฤติกรรมช่วงเดิมไม่เปลี่ยน)
function clampLimit(value, { def, max }) {
  if (typeof value !== 'string' && typeof value !== 'number') return def;
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n) || n === 0) return def;
  return Math.min(Math.max(n, 1), max);
}

module.exports = { clampLimit };
