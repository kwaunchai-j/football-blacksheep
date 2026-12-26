const reportRepository = require('../../db/repositories/reportRepository');
const sessionRevocation = require('../../auth/sessionRevocation');
const userRepository = require('../../db/repositories/userRepository');
const logger = require('../../shared/logger');
const asyncHandler = require('../middlewares/asyncHandler');
const { NotFoundError } = require('../../shared/errors');
const { asTrimmedString } = require('../validators/common');
const { parseReportId, parseActive } = require('../validators/reportValidator');

// หน้าให้คนดูรายงาน (design.md MD-8) — ทุก endpoint อยู่หลัง requireAdmin (x-admin-key) เพราะเห็นข้อความดิบของผู้เล่น (MD-3)
// การปิด/เปิดบัญชีเป็นการตัดสินของคน ไม่ใช่ของระบบ (MD-6/MD-7) — endpoint นี้แค่ทำให้กดได้จากหน้าเดียวกับที่เห็นรายงาน

const list = asyncHandler(async (req, res) => {
  const status = req.query.status === 'all' ? 'all' : 'pending';
  res.json({ reports: await reportRepository.list({ status, limit: req.query.limit }) });
}, 'โหลดรายงานไม่สำเร็จ');

const review = asyncHandler(async (req, res) => {
  const note = asTrimmedString(req.body?.note).slice(0, 500);
  const updated = await reportRepository.markReviewed(parseReportId(req.params.id), note);
  if (!updated) throw new NotFoundError('ไม่พบรายงานนี้');
  res.json(updated);
}, 'บันทึกผลตรวจไม่สำเร็จ');

// ปิดบัญชี = is_active=false + เตะ token ทุกใบ + ตัด socket ที่เชื่อมอยู่ทันที (MD-7 แก้ 2026-11-26 · MA-16 · security.md #32)
// ทำผ่านฟังก์ชันเดียวใน auth/sessionRevocation.js — ห้ามเขียนคำสั่ง SQL แก้ is_active / token_version ที่นี่
// มีผลครบทั้งระบบเพราะตารางคะแนนและการแจกกรอบคัด is_active=false ออกอยู่แล้ว (MD-7 · RK-5)
// ปิด/เปิดที่ "บัญชีปัจจุบัน" ของ :id ตามสายการรวม (MD-14 · GA-14): :id เป็น guest ที่ถูกรวมแล้ว → ทำที่สมาชิกที่รวมเข้าไป — ไม่แตะ is_active ของแถว guest นั้นเลย
// (เปิดกลับ = ปลุกบัญชีที่รวมไปแล้ว) · คำตอบ id = บัญชีที่ถูกเปลี่ยนจริง · requestedId = ค่าที่ส่งมา
const setActive = asyncHandler(async (req, res) => {
  const requestedId = parseReportId(req.params.id);
  const active = parseActive(req.body);
  const account = await userRepository.findCurrentAccount(requestedId);
  if (!account) throw new NotFoundError('ไม่พบบัญชีนี้');
  if (account.chainTooDeep) logger.error(`merge chain depth > 1: บัญชี ${requestedId} ถูกรวมเข้า ${account.id} ซึ่งถูกรวมต่ออีกชั้น — ใช้ชั้นแรก`);
  const user = await sessionRevocation.setAccountActive(account.id, active);
  if (!user) throw new NotFoundError('ไม่พบบัญชีนี้');
  res.json({ id: Number(user.id), publicName: user.public_name, isActive: user.is_active, requestedId });
}, 'เปลี่ยนสถานะบัญชีไม่สำเร็จ');

module.exports = { list, review, setActive };
