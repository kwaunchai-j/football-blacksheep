const walletRepository = require('../../db/repositories/walletRepository');
const asyncHandler = require('../middlewares/asyncHandler');
const { coinReasonLabel } = require('../../shared/coinReasons');
const { ValidationError } = require('../../shared/errors');
const { env } = require('../../config/env');

// กระเป๋าเหรียญของผู้ใช้ที่ล็อกอินอยู่ — ยอดคงเหลือ + สมุดบัญชีย้อนหลัง
// ยอดที่ตอบกลับอ่านจาก users.coin_balance ไม่ใช่บวกเอาเองจาก transactions
// (คนละแหล่งความจริง — walletRepository เป็นตัวรับประกันว่าสองค่านี้ตรงกันเสมอ)
const summary = asyncHandler(async (req, res) => {
  const [balance, transactions] = await Promise.all([
    walletRepository.getBalance(req.user.id),
    walletRepository.listTransactions(req.user.id, 20),
  ]);
  res.json({
    balance,
    transactions: transactions.map(publicTransaction),
  });
}, 'โหลดข้อมูลกระเป๋าเหรียญไม่สำเร็จ');

// ฟิลด์ที่ส่งออกได้ (design.md CH-2) — ไม่มี reference เด็ดขาด · reasonLabel แปลที่นี่ (CH-3)
// ชุดคีย์ตรงตามสัญญา CH-2 เป๊ะ: amount · reason · reasonLabel · balanceAfter · createdAt — ไม่มี id ของแถวสมุดบัญชี
// (id เป็น BIGSERIAL ทั้งระบบ เปิดออกไปบอกปริมาณรายการของทุกคน · cursor ของหน้าถัดไปอยู่ใน nextCursor อยู่แล้ว)
function historyItem(t) {
  return {
    amount: t.amount,
    reason: t.reason,
    reasonLabel: coinReasonLabel(t.reason),
    balanceAfter: t.balance_after,
    createdAt: t.created_at,
  };
}

// GET /api/wallet (สรุป + 20 รายการล่าสุด) เป็นคนละเส้นกับ history — คง id ไว้ตามเดิม (ไม่อยู่ในขอบเขต T-404)
function publicTransaction(t) {
  return { id: String(t.id), ...historyItem(t) };
}

// cursor เป็น base64url ของ "<createdAt ISO>|<id>" — ค่าทึบสำหรับ client ส่งกลับมาเฉย ๆ
function encodeCursor(c) {
  return c ? Buffer.from(`${new Date(c.createdAt).toISOString()}|${c.id}`, 'utf8').toString('base64url') : null;
}
function decodeCursor(raw) {
  if (raw === undefined || raw === '') return null;
  const text = Buffer.from(String(raw), 'base64url').toString('utf8');
  const [createdAt, id] = text.split('|');
  if (!createdAt || !/^\d+$/.test(id || '') || Number.isNaN(Date.parse(createdAt))) {
    throw new ValidationError('cursor ไม่ถูกต้อง');
  }
  return { createdAt, id };
}

// GET /api/wallet/history?limit=&cursor= — ประวัติเหรียญของเจ้าตัว (design.md §3.10)
// ยอดคงเหลือมาจาก users.coin_balance เสมอ client ห้ามบวกจากประวัติเอง (CH-5)
const history = asyncHandler(async (req, res) => {
  const cursor = decodeCursor(req.query.cursor);
  const [balance, page] = await Promise.all([
    walletRepository.getBalance(req.user.id),
    walletRepository.listHistory(req.user.id, { limit: req.query.limit, cursor }),
  ]);
  res.json({
    balance,
    dailyFreeCap: env.coins.dailyFreeCap,
    earnedFreeToday: await walletRepository.earnedFreeToday(req.user.id),
    items: page.items.map(historyItem),
    nextCursor: encodeCursor(page.nextCursor),
  });
}, 'โหลดประวัติเหรียญไม่สำเร็จ');

module.exports = { summary, history };
