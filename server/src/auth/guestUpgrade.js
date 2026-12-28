const walletRepository = require('../db/repositories/walletRepository');
const userRepository = require('../db/repositories/userRepository');
const blockRepository = require('../db/repositories/blockRepository');
const sessionRevocation = require('./sessionRevocation');
const { env } = require('../config/env');
const { features } = require('../config/features');

// การเปลี่ยน guest เป็นสมาชิก (design.md §3.14 GA-5 · GA-6 · GA-7 · plan.md T-1403 · T-1404) — เปิดเฉพาะเมื่อ features.guestUpgrade
// (RM-5: ใน beta `guestToken` ถูกเมินที่ authService.resolveGuestForUpgrade ก่อนจะมาถึงไฟล์นี้)
//
// ไฟล์นี้ **ไม่ตัดสินว่า login นี้ควรรวมไหม** (authService ตัดสินจากว่ามีสมาชิกอยู่แล้วหรือไม่) · ทำแค่ทรานแซกชันเดียวต่อกรณี
// ทุกกรณีคืนแถวสมาชิกที่ต้องออก token ให้ หรือ null = "ไม่เข้าเงื่อนไข ณ ตอนล็อกแถว" (ผู้เรียกทำ login ปกติต่อ — GA-7 ไม่ล้ม login)
//
// การเพิ่ม token_version ของ guest + ตัด socket หลัง COMMIT ผ่าน sessionRevocation.withRevocation เท่านั้น (MA-16 · T-1407)
// ห้ามเขียน UPDATE users SET token_version / is_active ที่นี่ · เหรียญผ่าน walletRepository.applyDelta เท่านั้น (ห้าม UPDATE coin_balance)

// สถานะของ guest ต้องยังเหมือนตอนที่ authService ตรวจ token — ตรวจซ้ำหลังล็อกแถว กันสองคำขอที่ถือ guestToken ใบเดียวกันวิ่งพร้อมกัน
// (ตัวหลังเห็นแถวที่ถูกอัปเกรด/รวมไปแล้ว: account_kind เปลี่ยน · is_active=false · token_version ขยับ)
function isUsableGuest(locked, snapshot) {
  return Boolean(locked)
    && locked.account_kind === 'guest'
    && locked.is_active === true
    && locked.merged_into_user_id === null
    && !locked.deletion_due_at
    && locked.token_version === snapshot.token_version;
}

// โบนัสสมัครสมาชิก 10 (GA-5) — reference เดียวกับ authService.grantSignupBonus (`user:<id>`) จึงได้ครั้งเดียวต่อ user id
// ข้ามเมื่อ economy ปิด / ค่าโบนัสเป็น 0 เหมือนเส้นสมัครใหม่ปกติ (RM-5)
async function grantSignupBonusIn(client, userId) {
  if (!features.economy || env.coins.signupBonus <= 0) return;
  await walletRepository.applyDelta(client, {
    userId,
    amount: env.coins.signupBonus,
    reason: 'signup_bonus',
    reference: `user:${userId}`,
  });
}

/**
 * GA-5 · T-1403 — guest → สมาชิกใหม่: แปลงแถวเดิม (เหรียญ/ประวัติ/ของอยู่แถวเดิม ไม่ต้องย้าย) ในทรานแซกชันเดียว
 * identity ที่ชน UNIQUE (23505) โยนออกไปให้ผู้เรียกจัดการ (มีสมาชิกด้วย identity นี้แล้ว → เส้นรวมบัญชี)
 * @param {{ id: string|number, token_version: number }} guest แถวที่ตรวจ token แล้ว
 * @param {{ googleId?: string|null, appleId?: string|null, email?: string|null, displayName?: string|null }} identity
 * @returns {Promise<object|null>} แถวสมาชิกใหม่ (เหรียญรวมโบนัส) หรือ null ถ้า guest ไม่เข้าเงื่อนไขแล้ว
 */
async function upgradeGuestToMember(guest, identity) {
  return sessionRevocation.withRevocation(async (tx) => {
    const locked = await userRepository.lockForMerge(tx.client, guest.id);
    if (!isUsableGuest(locked, guest)) return null;
    if (!(await userRepository.convertGuestToMember(tx.client, guest.id, identity))) return null;
    await tx.revoke(guest.id); // token เดิม (kind=guest) ใช้ไม่ได้ · socket เดิมหลุดหลัง COMMIT · client เชื่อมใหม่ด้วย token ที่ login คืนให้
    await grantSignupBonusIn(tx.client, guest.id);
    return userRepository.findById(guest.id, tx.client);
  });
}

// ลำดับล็อก id น้อยไปมาก (GA-6) — id เป็น bigint ที่ pg ส่งมาเป็นสตริง จึงเทียบด้วย BigInt ไม่ใช่เทียบสตริง ("10" < "9")
const byIdAscending = (a, b) => (BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0);

/**
 * GA-6 · T-1404 — guest → สมาชิกที่มีอยู่แล้ว: ย้ายเหรียญ (merge_out/merge_in) + ของใน user_items แล้วปิดแถว guest ในทรานแซกชันเดียว
 * ไม่มีโบนัส · ไม่ใช่การโอน (AD-11): ปลายทางคือสมาชิกที่ identity ของ Google/Apple ที่ยืนยันแล้วชี้ — ผู้ใช้เลือกเองไม่ได้
 * @param {{ id: string|number, token_version: number }} guest แถวที่ตรวจ token แล้ว
 * @param {{ id: string|number }} member แถวสมาชิกที่หาได้จาก identity ที่ยืนยันแล้ว
 * @returns {Promise<object|null>} แถวสมาชิกหลังรวม (ยอดใหม่) หรือ null ถ้าไม่เข้าเงื่อนไข ณ ตอนล็อก (login ปกติต่อ)
 */
async function mergeGuestIntoMember(guest, member) {
  return sessionRevocation.withRevocation(async (tx) => {
    const { client } = tx;
    // ล็อกทีละแถวตามลำดับ id น้อยไปมาก — สองการรวมสวนทางกันจึงต่อคิวกัน ไม่รอวนกัน (ไม่ใช้ WHERE id = ANY(...) FOR UPDATE:
    // Postgres ไม่รับประกันลำดับที่ล็อกของคำสั่งเดียว)
    const locked = new Map();
    for (const id of [guest.id, member.id].map(String).sort(byIdAscending)) {
      locked.set(id, await userRepository.lockForMerge(client, id));
    }
    const lockedGuest = locked.get(String(guest.id));
    const lockedMember = locked.get(String(member.id));
    if (!isUsableGuest(lockedGuest, guest)) return null;
    // GA-7: ปลายทางต้องเป็นสมาชิก (ไม่ใช่ guest) และยังใช้งานได้ — ไม่รวมเข้าบัญชีที่ถูกปิด (เหรียญจะติดอยู่ในบัญชีที่เข้าไม่ได้)
    if (!lockedMember || lockedMember.account_kind !== 'member' || !lockedMember.is_active || lockedMember.deletion_due_at) return null;

    const balance = lockedGuest.coin_balance;
    if (balance > 0) {
      const reference = `merge:${guest.id}`; // ทั้งสองบรรทัดใช้ reference เดียวกัน ต่างกันที่ reason (unique ของสมุดบัญชีคือ reason+reference)
      const out = await walletRepository.applyDelta(client, { userId: guest.id, amount: -balance, reason: 'merge_out', reference });
      const into = await walletRepository.applyDelta(client, { userId: member.id, amount: balance, reason: 'merge_in', reference });
      // applied=false = มีรายการ reference นี้ในสมุดบัญชีอยู่แล้ว (ไม่ควรเกิดกับ guest ที่ยังไม่เคยรวม) → ยกเลิกทั้งก้อน ไม่ให้เหรียญเพี้ยนข้างเดียว
      if (!out.applied || !into.applied) throw new Error(`รวมบัญชี: มีรายการ merge:${guest.id} ในสมุดบัญชีอยู่แล้ว`);
    }
    await userRepository.moveItemsToMember(client, guest.id, member.id);
    // กรอบ (GA-6 ฉบับ 2026-12-22): ย้ายแถว user_frames ด้วย SQL ตรงในทรานแซกชันนี้ — **ไม่ผ่าน** frameRepository.grantEventFrame / ด่าน features.betaFrame
    // (เป็นการย้าย ไม่ใช่การแจก: ใน full betaFrame ปิดเสมอ) · ไม่ย้ายการใส่ (users.equipped_frame_code ของสมาชิกคงเดิม)
    await userRepository.moveFramesToMember(client, guest.id, member.id);
    await blockRepository.moveToMember(client, guest.id, member.id); // BL-6: บล็อกทั้งสองทิศตามตัวคนไป
    await userRepository.markGuestMerged(client, guest.id, member.id);
    await tx.revoke(guest.id, { deactivate: true }); // is_active=false + token_version+1 + ตัด socket หลัง COMMIT
    return userRepository.findById(member.id, client);
  });
}

module.exports = { upgradeGuestToMember, mergeGuestIntoMember };
