const walletRepository = require('../../db/repositories/walletRepository');
const asyncHandler = require('../middlewares/asyncHandler');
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
    roomCost: env.coins.roomCost, // client ใช้บอกผู้ใช้ว่าสร้างห้องหนึ่งครั้งเสียกี่เหรียญ
    transactions: transactions.map((t) => ({
      id: String(t.id),
      amount: t.amount,
      balanceAfter: t.balance_after,
      reason: t.reason,
      createdAt: t.created_at,
    })),
  });
}, 'โหลดข้อมูลกระเป๋าเหรียญไม่สำเร็จ');

module.exports = { summary };
