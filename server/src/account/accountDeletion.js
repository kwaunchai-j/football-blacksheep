const crypto = require('crypto');
const { pool, withTransaction } = require('../db/pool');
const repository = require('../db/repositories/accountDeletionRepository');
const userRepository = require('../db/repositories/userRepository');
const sessionRevocation = require('../auth/sessionRevocation');
const appleRevoke = require('../auth/appleRevoke');
const { purgeExpiredReportText } = require('../db/reportRetention');
const { signCancelToken, signDeletionToken } = require('../auth/tokens');
const { env } = require('../config/env');
const logger = require('../shared/logger');
const {
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  AccountDeletionPendingError,
  AccountDisabledError,
  AccountDeletedError,
  ACCOUNT_DISABLED_MESSAGE,
  ACCOUNT_DISABLED_CODE,
} = require('../shared/errors');

// กติกาการลบบัญชี (design.md §3.21 DL-1…DL-12) — ทุกทางที่ลบจริงต้องผ่าน purgeAccount ตัวเดียว
// ห้ามเขียนอีเมล ชื่อ token หรือรหัส Apple/Google ลง log (DL-12) · รหัสบัญชีตัวเลขเขียนได้

const DELETED_REPORT_NAME = 'ผู้เล่นที่ลบบัญชีแล้ว';
const SWEEP_LOCK_KEY = 5190318; // advisory lock ของตัวกวาด — ไม่ชน rollover (815342) และ migration (7340216)
const SWEEP_BATCH = 20;
const SWEEP_INTERVAL_MS = 60 * 60 * 1000;
const CANCEL_UNUSABLE = 'ยกเลิกการลบด้วยคำขอนี้ไม่ได้แล้ว กรุณาเข้าสู่ระบบใหม่';
const DELETION_TOKEN_UNUSABLE = 'ขอลบด้วยคำขอนี้ไม่ได้แล้ว กรุณาเข้าสู่ระบบใหม่';

// error ของ "ล็อกอินระหว่างรอลบ" พร้อม cancelToken (DL-3)
function pendingError(user) {
  return new AccountDeletionPendingError(user.deletion_due_at, signCancelToken(user));
}

// error ของ "ล็อกอินบัญชีที่ถูกปิด" (DL-13) — ยังไม่ขอลบ = แนบ deletionToken · ขอไว้แล้ว = แนบวันครบกำหนด (ยกเลิกไม่ได้ จึงไม่มี cancelToken)
// guest ที่ถูกรวมเข้าบัญชีอื่นไม่ได้อะไร: ข้อมูลของคนนั้นลบผ่านบัญชีปลายทาง
function disabledError(user) {
  if (user.merged_into_user_id) return new AccountDisabledError({});
  return new AccountDisabledError(user.deletion_due_at ? { deletionDueAt: user.deletion_due_at } : { deletionToken: signDeletionToken(user) });
}

/**
 * DL-1 — ขอลบจากแอป: เข้าสถานะรอลบ 7 วัน + token ทุกใบตาย + socket หลุด
 * ขอซ้ำ/พร้อมกัน = คืนวันเดิม ไม่เลื่อนกำหนด
 * @param {{ id: string|number, has_apple?: boolean }} user ผู้ที่ requireAuth ยืนยันแล้ว — ลบได้เฉพาะบัญชีของตัวเอง
 */
async function requestDeletion(user, { appleAuthorizationCode } = /** @type {{ appleAuthorizationCode?: string }} */ ({})) {
  if (user.has_apple && !appleAuthorizationCode) requireAppleReauth();
  const deletionDueAt = await markForDeletion(user.id, appleAuthorizationCode, (row) => {
    if (!row) throw new UnauthorizedError('กรุณาเข้าสู่ระบบก่อน');
  });
  // แถวหลังขอลบ (token_version ใหม่) → cancelToken ให้เปลี่ยนใจได้ทันที · บัญชีที่ถูกปิดคั่นกลางยกเลิกไม่ได้ จึงไม่ออกให้
  const fresh = await userRepository.findById(user.id);
  return fresh && fresh.is_active ? { deletionDueAt, cancelToken: signCancelToken(fresh) } : { deletionDueAt };
}

/**
 * DL-13 — ขอลบของบัญชีที่ถูกปิด ด้วย claims ของ deletionToken ที่ตรวจลายเซ็นแล้ว · ใช้ได้ครั้งเดียว (ขอลบเพิ่ม token_version)
 * @param {{ sub?: string, tv?: number }} claims
 */
async function requestDeletionOfDisabled(claims, { appleAuthorizationCode } = /** @type {{ appleAuthorizationCode?: string }} */ ({})) {
  if (!/^[1-9][0-9]{0,17}$/.test(String(claims?.sub))) throw new UnauthorizedError(DELETION_TOKEN_UNUSABLE);
  const deletionDueAt = await markForDeletion(claims.sub, appleAuthorizationCode, (row) => {
    // ตรวจใต้ล็อกแถว: แอดมินเปิดบัญชีคืน/บัญชีถูกรวมหลังออก token → ใช้ไม่ได้
    if (!row || row.is_active || row.merged_into_user_id || row.token_version !== claims.tv) {
      throw new UnauthorizedError(DELETION_TOKEN_UNUSABLE);
    }
    if (row.apple_id && !appleAuthorizationCode) requireAppleReauth();
  });
  return { deletionDueAt };
}

function requireAppleReauth() {
  throw new ValidationError('กรุณายืนยันตัวตนกับ Apple อีกครั้งก่อนลบบัญชี', 'APPLE_REAUTH_REQUIRED');
}

// แกนของการขอลบทั้งสองทาง — assertAllowed ตรวจแถวที่ล็อกแล้ว (โยน error = ไม่เปลี่ยนอะไร) · ขอซ้ำคืนวันเดิม
async function markForDeletion(userId, appleAuthorizationCode, assertAllowed) {
  const outcome = await sessionRevocation.withRevocation(async (tx) => {
    const row = await repository.lockAccount(tx.client, userId);
    assertAllowed(row);
    if (row.deletion_due_at) return { deletionDueAt: row.deletion_due_at, appleId: null };
    const deletionDueAt = await repository.markPending(tx.client, userId, 'app');
    await tx.revoke(userId);
    return { deletionDueAt, appleId: row.apple_id };
  });
  // DL-4: revoke หลัง COMMIT (ไม่ถือล็อกแถวระหว่างรอ Apple) · ไม่สำเร็จ = การลบยังเดินต่อ
  if (outcome.appleId) {
    await appleRevoke.revokeAppleAuthorization({ code: appleAuthorizationCode, appleId: outcome.appleId, clientId: env.apple.bundleId });
  }
  return outcome.deletionDueAt;
}

/**
 * DL-5 — ลบจริง: บัญชี + guest ที่รวมเข้าบัญชีนั้น ในทรานแซกชันเดียว
 * @param {string|number} userId
 * @param {{ requestId?: string|number }} [options] requestId = แอดมินสั่งตามคำขอจากเว็บ (WD-4) ลบทันทีไม่ต้องรอกำหนด
 *   คำขอต้องยังค้างอยู่ใต้ล็อกเดียวกับการลบ — ถูกยกเลิก/ปฏิเสธคั่นกลาง = 'request_closed' ไม่ลบ
 * @returns {Promise<{ status: 'purged'|'gone'|'not_due'|'blocked'|'request_closed' }>}
 */
async function purgeAccount(userId, { requestId } = {}) {
  const outcome = await withTransaction(async (client) => {
    const row = await repository.lockAccount(client, userId);
    if (!row) return { status: /** @type {const} */ ('gone') };
    if (requestId === undefined && !row.deletion_due) return { status: /** @type {const} */ ('not_due') };
    if (requestId !== undefined && !(await repository.lockPendingRequest(client, requestId, userId))) {
      return { status: /** @type {const} */ ('request_closed') };
    }
    const guestIds = await repository.lockMergedGuestIds(client, userId);
    if (await repository.hasPurchases(client, userId)) return { status: /** @type {const} */ ('blocked') };
    const ids = [...guestIds, String(userId)];
    const counts = await repository.countOwnedRows(client, ids);
    Object.assign(counts, await repository.anonymiseReports(client, ids, `deleted:${crypto.randomUUID()}`, DELETED_REPORT_NAME));
    await repository.completeRequests(client, ids);
    // guest ที่ถูกรวมอ้าง users(id) ของบัญชีหลัก จึงลบก่อน
    if (guestIds.length > 0) await repository.deleteUsers(client, guestIds);
    await repository.deleteUsers(client, [String(userId)]);
    counts.users = ids.length;
    return { status: /** @type {const} */ ('purged'), ids, counts };
  });
  if (outcome.status === 'purged') {
    for (const id of outcome.ids) sessionRevocation.disconnectUserSockets(id);
    logger.info(`account_purged ${JSON.stringify(outcome.counts)}`);
  }
  if (outcome.status === 'blocked') logger.error(`account_purge_blocked: บัญชี ${userId} มีประวัติซื้อ ยังไม่ได้ลบ`);
  return { status: outcome.status };
}

/**
 * DL-7 — ยกเลิกการลบด้วย claims ของ cancelToken ที่ตรวจลายเซ็นแล้ว · คืนแถวบัญชีที่กลับมาใช้ได้
 * @param {{ sub?: string, tv?: number }} claims
 */
async function cancelDeletion(claims) {
  if (!/^[1-9][0-9]{0,17}$/.test(String(claims?.sub))) throw new UnauthorizedError(CANCEL_UNUSABLE);
  const row = await userRepository.findById(claims.sub);
  if (!row) throw new AccountDeletedError();
  if (!row.is_active) throw new ForbiddenError(ACCOUNT_DISABLED_MESSAGE, ACCOUNT_DISABLED_CODE);
  // ไม่ได้รอลบ = token ใบนี้ถูกใช้ไปแล้ว — ห้ามให้กลายเป็นทางล็อกอินซ้ำ
  if (row.token_version !== claims.tv || !row.deletion_due_at) throw new UnauthorizedError(CANCEL_UNUSABLE);
  if (!row.deletion_due) {
    const cleared = await withTransaction(async (client) => {
      if (!(await repository.clearPending(client, row.id, row.token_version))) return false;
      await repository.cancelPendingRequests(client, row.id); // คำขอจากเว็บของคนที่เปลี่ยนใจ (WD-4)
      return true;
    });
    if (cleared) return userRepository.findById(row.id);
  }
  const { status } = await purgeAccount(row.id);
  if (status === 'purged' || status === 'gone') throw new AccountDeletedError();
  if (status === 'blocked') throw pendingError(row);
  throw new UnauthorizedError(CANCEL_UNUSABLE); // แข่งกับการยกเลิกอีกคำขอที่สำเร็จไปก่อน
}

/** DL-6 — กวาดบัญชีที่ครบกำหนด ครั้งละไม่เกิน 20 · มีอีกตัวกำลังกวาดอยู่ = ข้าม */
async function purgeDueAccounts({ limit = SWEEP_BATCH } = {}) {
  const client = await pool.connect();
  let locked = false;
  try {
    locked = (await client.query('SELECT pg_try_advisory_lock($1) AS ok', [SWEEP_LOCK_KEY])).rows[0].ok;
    if (!locked) return { skipped: true, purged: 0, failed: 0 };
    let purged = 0;
    let failed = 0;
    for (const id of await repository.dueAccountIds(limit)) {
      try {
        if ((await purgeAccount(id)).status === 'purged') purged += 1;
      } catch (err) {
        failed += 1; // บัญชีหนึ่งล้มไม่หยุดบัญชีอื่น
        logger.error(`ลบบัญชีที่ครบกำหนดไม่สำเร็จ (บัญชี ${id}):`, err.message);
      }
    }
    return { skipped: false, purged, failed };
  } finally {
    if (locked) await client.query('SELECT pg_advisory_unlock($1)', [SWEEP_LOCK_KEY]).catch(() => {});
    client.release();
  }
}

// ตัวเรียกที่ไม่พึ่ง process ตื่นตลอด (DL-6 ข้อ 1–2): ตอนบูตและพ่วงคำขอ HTTP — ไม่เกินชั่วโมงละครั้ง ไม่โยน error
// กวาดสองงาน: บัญชีที่ครบกำหนดลบ และข้อความรายงานที่พ้นกำหนดเก็บ (MD-12) — แยกกัน งานหนึ่งล้มไม่หยุดอีกงาน
let lastSweepAt = 0;
function maybeSweep(now = Date.now()) {
  if (now - lastSweepAt < SWEEP_INTERVAL_MS) return null;
  lastSweepAt = now;
  const accounts = purgeDueAccounts().catch((err) => {
    logger.warn(`กวาดบัญชีครบกำหนดลบไม่สำเร็จ: ${err.message}`);
    return null;
  });
  const reportText = purgeExpiredReportText()
    .then((rows) => {
      if (rows > 0) logger.info(`report_text_purged ${rows}`); // จำนวนแถวเท่านั้น ห้ามพิมพ์ข้อความ
      return rows;
    })
    .catch((err) => {
      logger.warn(`ล้างข้อความรายงานที่พ้นกำหนดไม่สำเร็จ: ${err.message}`);
      return null;
    });
  return Promise.all([accounts, reportText]).then(([swept, rows]) => ({ accounts: swept, reportTextRows: rows }));
}

module.exports = {
  DELETED_REPORT_NAME,
  pendingError,
  disabledError,
  requestDeletion,
  requestDeletionOfDisabled,
  purgeAccount,
  cancelDeletion,
  purgeDueAccounts,
  maybeSweep,
};
