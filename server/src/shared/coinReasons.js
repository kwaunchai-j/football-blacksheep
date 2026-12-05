// ข้อความไทยของ coin_transactions.reason — แปลที่ฝั่ง server เท่านั้น (design.md CH-3)
// ถ้าให้ client แปลเอง ค่าใหม่ที่เพิ่มทีหลังจะโผล่เป็นรหัสอังกฤษบนหน้าจอผู้ใช้จนกว่าจะ deploy client รอบใหม่
//
// key ต้องตรงกับ CHECK ของ coin_transactions.reason (0002_mobile_app.sql ขั้น 5 — ค่าชุดล่าสุด)
// เพิ่มค่าใหม่ใน CHECK เมื่อไร ต้องเพิ่มที่นี่พร้อมกัน — เทสต์ tests/coin-faucet.test.js ตรวจว่าสองชุดตรงกัน
const COIN_REASON_LABELS = {
  signup_bonus: 'โบนัสสมัครสมาชิก',
  topup: 'เติมเงิน',
  ad_reward: 'ดูโฆษณา',
  // เลิกเขียนใหม่ตั้งแต่ 2026-11-25 (CF-10) แต่แถวเก่ายังอยู่ในประวัติ — ต้องคงไว้ให้ตรงกับ CHECK
  game_reward: 'เล่นเกมจบ (กติกาเก่า)',
  match_entry: 'ค่าเข้าคิวสุ่มหาผู้เล่น',
  // 4 ค่าที่เพิ่มใน 0002_mobile_app (design.md §2.9 ช) — ท่อเขียนจริงอยู่ในเฟส 14 (merge) และเฟส 18 (IAP)
  iap_purchase: 'ซื้อเหรียญผ่านสโตร์',
  iap_refund: 'คืนเงินการซื้อเหรียญผ่านสโตร์',
  merge_in: 'รวมบัญชี guest เข้ามา',
  merge_out: 'ย้ายเหรียญไปบัญชีสมาชิก',
  frame_purchase: 'ซื้อกรอบโปรไฟล์',
  item_purchase: 'ซื้อของในเกม',
  admin_adjust: 'แอดมินปรับยอด',
  // สองค่านี้เลิกเขียนใหม่ตั้งแต่ 2026-09-12 (สร้างห้องฟรี) แต่แถวเก่าในประวัติยังต้องอ่านออก
  room_create: 'สร้างห้อง (กติกาเก่า)',
  refund: 'คืนค่าสร้างห้อง (กติกาเก่า)',
};

// ท่อเหรียญ "ฟรี" ที่นับรวมในเพดานต่อวัน (design.md CF-4 · CF-11) — เพิ่มค่าใหม่ที่นี่เมื่อมีท่อฟรีใหม่
// เหลือท่อเดียวคือ rewarded · `game_reward` ถูกตัดท่อแล้ว (CF-10) จึงไม่นับ — แถวเก่าที่มีอยู่ไม่ถูกนับเข้าเพดานของวันนี้
// signup_bonus (เกิดครั้งเดียว) · topup / iap_purchase (การซื้อ) · merge_in ไม่ใช่ท่อฟรี จึงไม่นับ (CF-12)
const FREE_COIN_REASONS = ['ad_reward'];

function coinReasonLabel(reason) {
  return COIN_REASON_LABELS[reason] || reason;
}

module.exports = { COIN_REASON_LABELS, FREE_COIN_REASONS, coinReasonLabel };
