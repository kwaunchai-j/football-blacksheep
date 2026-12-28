const accountDeletion = require('../../account/accountDeletion');
const appleRevoke = require('../../auth/appleRevoke');
const repository = require('../../db/repositories/accountDeletionRepository');
const asyncHandler = require('../middlewares/asyncHandler');
const { NotFoundError, ConflictError } = require('../../shared/errors');
const { parseId, parseAdminNote } = require('../validators/accountValidator');

// หน้าแอดมิน "คำขอลบ" (design.md WD-4 · DL-6 ข้อ 4) — ทุกเส้นอยู่หลัง requireAdmin

const overview = asyncHandler(async (req, res) => {
  const [requests, accounts, counts] = await Promise.all([
    repository.listPendingRequests(),
    repository.listPendingAccounts(),
    repository.dueCounts(),
  ]);
  res.json({ requests, accounts, due: counts.due, blocked: counts.blocked, appleRevokeFailed: appleRevoke.failureCount() });
}, 'โหลดคำขอลบไม่สำเร็จ');

// ?dryRun=1 = นับอย่างเดียว
const run = asyncHandler(async (req, res) => {
  if (req.query.dryRun === '1') {
    const counts = await repository.dueCounts();
    return res.json({ dryRun: true, ...counts });
  }
  const result = await accountDeletion.purgeDueAccounts();
  return res.json({ dryRun: false, ...result, ...(await repository.dueCounts()) });
}, 'ลบบัญชีที่ครบกำหนดไม่สำเร็จ');

async function pendingRequest(rawId) {
  const request = await repository.findRequest(parseId(rawId));
  if (!request) throw new NotFoundError('ไม่พบคำขอนี้');
  if (request.status !== 'pending' || request.user_id === null) throw new ConflictError('คำขอนี้ถูกดำเนินการไปแล้ว');
  return request;
}

// UQ-47: แอดมินกดลบ = ลบทันที ไม่มีช่วงรอ
const deleteRequest = asyncHandler(async (req, res) => {
  const request = await pendingRequest(req.params.id);
  // ด่านจริงอยู่ใต้ล็อกใน purgeAccount: ผู้ใช้ยกเลิก/อีกแท็บปฏิเสธคั่นกลางต้องไม่ถูกลบ
  const { status } = await accountDeletion.purgeAccount(request.user_id, { requestId: request.id });
  if (status === 'request_closed') throw new ConflictError('คำขอนี้ถูกดำเนินการไปแล้ว');
  if (status === 'blocked') throw new ConflictError('บัญชีนี้มีประวัติซื้อ ยังลบไม่ได้');
  res.json({ id: Number(request.id), status: 'completed' });
}, 'ลบบัญชีไม่สำเร็จ');

const rejectRequest = asyncHandler(async (req, res) => {
  const note = parseAdminNote(req.body);
  const request = await pendingRequest(req.params.id);
  if (!(await repository.rejectRequest(request.id, note))) throw new ConflictError('คำขอนี้ถูกดำเนินการไปแล้ว');
  res.json({ id: Number(request.id), status: 'rejected' });
}, 'ปฏิเสธคำขอไม่สำเร็จ');

module.exports = { overview, run, deleteRequest, rejectRequest };
