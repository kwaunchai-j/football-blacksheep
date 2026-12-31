const crypto = require('crypto');
const userRepository = require('../db/repositories/userRepository');
const walletRepository = require('../db/repositories/walletRepository');
const { env } = require('../config/env');
const { features } = require('../config/features');
const logger = require('../shared/logger');
const { UnauthorizedError, ACCOUNT_DISABLED_MESSAGE, ACCOUNT_DISABLED_CODE } = require('../shared/errors');
const accountDeletion = require('../account/accountDeletion');
const { publicAvatar } = require('../shared/avatar');
const { verifyAuthToken } = require('./tokens');
const guestUpgrade = require('./guestUpgrade');

// วิธีเข้าระบบของบัญชี — ไว้ให้ UI แสดง "เข้าสู่ระบบด้วย Apple/Google" เมื่ออีเมลเป็น NULL (design.md MA-14)
// guest ไม่มีทั้งสองอย่าง → null
function providerOf(user) {
  if (user.has_google) return 'google';
  if (user.has_apple) return 'apple';
  return null;
}

// สิ่งที่ส่งกลับไปให้ client ได้ (design.md MA-14) — ไม่มี google_id · apple_id · token_version · guest_device_hash
// **ห้ามมี displayName**: ชื่อจริงจาก Google/Apple ไม่แสดงที่ไหนเลยในแอป (F-2 · LB-3) ทุกจอใช้ publicName
// kind มาจากคอลัมน์ account_kind ของฐาน (ไม่ใช่ claim ของ token — MA-4)
function toPublicUser(user) {
  const kind = user.account_kind === 'guest' ? 'guest' : 'member';
  return {
    id: Number(user.id),
    kind,
    publicName: user.public_name, // ชื่อที่คนอื่นเห็นบนตารางคะแนน สมาชิกตั้งเองได้ ห้ามซ้ำกัน
    // true = ยังใช้ชื่อชั่วคราวที่ระบบตั้งให้ ('ผู้เล่น<id>') → app ต้องบังคับหน้าตั้งชื่อก่อนเล่นต่อ ข้ามไม่ได้ (PN-7/PN-8)
    // guest ไม่ถูกบังคับตั้งชื่อ (GA-1) จึงไม่เคย needsName
    needsName: kind === 'member' && !user.public_name_set_at,
    email: user.email ?? null, // แสดงได้เฉพาะในจอบัญชีของเจ้าของเอง · NULL ได้ (guest · Apple ซ่อนอีเมล)
    provider: providerOf(user),
    coins: user.coin_balance,
    avatar: publicAvatar(user),
  };
}

// ให้โบนัสสมัครสมาชิกครั้งแรก — ลองสร้างห้องเล่น/ซื้อของตกแต่งได้ทันทีโดยไม่ต้องเติมเงินก่อน
async function grantSignupBonus(user) {
  if (!features.economy) return; // beta: ข้ามเงียบ ๆ ไม่ใช่ error (design.md RM-5) · ย้อนหลังด้วยสคริปต์ RM-14 ในวันสลับ
  if (env.coins.signupBonus <= 0) return;
  try {
    const { balance } = await walletRepository.credit(
      user.id,
      env.coins.signupBonus,
      'signup_bonus',
      `user:${user.id}` // ผูกกับบัญชี = สมัครใหม่กี่ครั้งก็ได้โบนัสรอบเดียวต่อบัญชี
    );
    user.coin_balance = balance;
  } catch (err) {
    // ให้โบนัสไม่สำเร็จไม่ควรทำให้ล็อกอินครั้งแรกล้มเหลวทั้งรายการ
    logger.error('แจกโบนัสสมัครสมาชิกไม่สำเร็จ:', err.message);
  }
}

// guestToken ที่แนบมากับ login Google/Apple → แถว guest ที่อัปเกรด/รวมได้ หรือ null (= login ปกติ ไม่ล้ม login — GA-7)
// ผิดทุกกรณีให้ null เหมือนกันหมด ไม่บอกว่าผิดเพราะอะไร: โหมด beta (RM-5: เมิน) · token ปลอม/หมดอายุ · token_version เก่า (เช่น guest ถูกอัปเกรด/รวมไปแล้ว)
// · บัญชีถูกปิด/ถูกรวมแล้ว (is_active=false) · เป็น token ของสมาชิก (สมาชิก → สมาชิก ห้าม) · สถานะ account_kind อ่านจากฐาน ไม่ใช่ claim `kind` (MA-4)
async function resolveGuestForUpgrade(guestToken) {
  if (!features.guestUpgrade || !guestToken) return null;
  const user = await resolveUserFromClaims(verifyAuthToken(guestToken));
  if (!user || user.account_kind !== 'guest') return null;
  return user;
}

// สมาชิกที่ถูกปิด → 403 ACCOUNT_DISABLED (design.md GA-12) — ด่านเดียวของทุกทางที่คืนสมาชิกที่มีอยู่ (หาเจอตรง ๆ · หาเจอหลังชน UNIQUE · หาเจอหลังรวมไม่เข้าเงื่อนไข)
// ต้องเรียก **ก่อน** แตะแถว guest เสมอ: ไม่ล็อก ไม่รวม ไม่อัปเกรด ไม่ออก token ที่ใช้ไม่ได้ ไม่ให้โบนัส · ใช้ทั้ง beta และ full
function assertMemberActive(member) {
  if (!member.is_active) throw accountDeletion.disabledError(member);
  return member;
}

// DL-3 — บัญชีรอลบ: ยังไม่ครบกำหนด → 403 ACCOUNT_DELETION_PENDING พร้อม cancelToken (ไม่ออก token ใช้งาน ไม่แตะ guest)
// · ครบกำหนดแล้วแต่ยังไม่ถูกกวาด → ลบตอนนี้เลยแล้วคืน null = ทำต่อเหมือนไม่เคยมีบัญชี
// ต้องเรียก **หลัง** ด่านบัญชีถูกปิดเสมอ (บัญชีที่ปิดยกเลิกการลบไม่ได้)
async function passDeletionGate(user) {
  if (!user.deletion_due_at) return user;
  if (user.deletion_due) {
    const { status } = await accountDeletion.purgeAccount(user.id);
    if (status === 'purged' || status === 'gone') return null;
  }
  throw accountDeletion.pendingError(user);
}

// มีสมาชิกด้วย identity นี้อยู่แล้ว + มี guest → รวม (GA-6) · ไม่เข้าเงื่อนไขตอนล็อกแถว (null) → login ปกติเป็นสมาชิกคนนั้น ('none')
async function mergeOrPlainLogin(guest, existing, find) {
  const merged = await guestUpgrade.mergeGuestIntoMember(guest, existing);
  if (merged) return { user: merged, guestMerge: 'merged' };
  // ไม่รวม: สมาชิกอาจถูกปิดหรือขอลบคั่นกลางระหว่างเช็กกับล็อกแถว → อ่านสถานะล่าสุดอีกครั้งก่อนตอบ (ไม่ออก token ที่ใช้ไม่ได้)
  return { user: (await find()) || assertMemberActive(existing), guestMerge: 'none' };
}

// หา-หรือ-สร้างสมาชิก โดยอ้างด้วย id ของผู้ให้บริการอย่างเดียว (google_id / apple_id) — ห้ามจับคู่ด้วยอีเมล (MA-9)
// คำขอล็อกอินครั้งแรกสองอันพร้อมกัน: ตัวหลังชน UNIQUE (23505) → หาแถวที่อีกตัวเพิ่งสร้าง แทนที่จะตอบ 500
// guest (มีเมื่อแนบ guestToken ที่ใช้ได้ใน full): ไม่มีสมาชิกด้วย identity นี้ → อัปเกรดแถว guest เป็นสมาชิก (GA-5 · `upgrade`)
// · มีแล้ว → รวม guest เข้าสมาชิกนั้น (GA-6) · ทั้งสองทางไม่เข้าเงื่อนไข → ไหลเข้าเส้น login ปกติข้างล่าง
// คืน { user, guestMerge } (GA-12): 'upgraded' = แถว guest กลายเป็นสมาชิก · 'merged' = รวมเข้าสมาชิกเดิมแล้ว (commit แล้วเท่านั้น) · 'none' = ที่เหลือทั้งหมด
async function findOrCreateMember({ find: findRow, create, upgrade, guest = null }) {
  // ทุกทางที่คืนสมาชิกที่มีอยู่ต้องผ่านด่านเดียวกัน: ถูกปิด (GA-12) → รอลบ (DL-3)
  const find = async () => {
    const member = await findRow();
    return member ? passDeletionGate(assertMemberActive(member)) : null;
  };
  let existing = await find();
  if (guest && existing) return mergeOrPlainLogin(guest, existing, find);
  if (guest && !existing) {
    try {
      const upgraded = await upgrade(guest);
      if (upgraded) return { user: upgraded, guestMerge: 'upgraded' };
    } catch (err) {
      // identity นี้ถูกสร้างเป็นสมาชิกไปแล้วระหว่างทาง (ชน UNIQUE) → กลายเป็นกรณีรวมเข้าสมาชิกที่มีอยู่
      if (err.code !== '23505') throw err;
      existing = await find();
      if (!existing) throw err;
      return mergeOrPlainLogin(guest, existing, find);
    }
    existing = await find(); // upgrade ได้ null (guest ถูกใช้ไปก่อน) — อาจมีสมาชิกที่คำขอคู่ขนานเพิ่งสร้าง
  }
  if (existing) return { user: existing, guestMerge: 'none' };
  let user;
  try {
    user = await create();
  } catch (err) {
    if (err.code === '23505') {
      const winner = await find();
      if (winner) return { user: winner, guestMerge: 'none' };
    }
    throw err;
  }
  await grantSignupBonus(user);
  return { user, guestMerge: 'none' };
}

// เข้าสู่ระบบด้วย Google — สมัครสมาชิกอัตโนมัติถ้ายังไม่เคยมีบัญชี (ไม่มีขั้นตอนสมัครแยกต่างหาก)
// picture จาก Google ถูกทิ้งโดยเจตนา — ระบบไม่อ่าน ไม่เก็บ ไม่แสดงรูปจากบัญชี Google (design.md AV-2 · เคาะ 2026-09-12)
// email / displayName เป็น null ได้
// guest = แถวจาก resolveGuestForUpgrade (ไม่ส่ง = login ปกติ)
// signInWith* คืน { user, guestMerge } (ที่ controller ใช้) · loginWith* คืนแค่แถวผู้ใช้ (รูปเดิมที่เทสต์/สคริปต์เรียกใช้)
function signInWithGoogle({ googleId, email = null, displayName = null }, guest = null) {
  return findOrCreateMember({
    find: () => userRepository.findByGoogleId(googleId),
    create: () => userRepository.createWithGoogle({ googleId, email, displayName }),
    upgrade: (g) => guestUpgrade.upgradeGuestToMember(g, { googleId, email, displayName }),
    guest,
  });
}
async function loginWithGoogle(claims, guest = null) {
  return (await signInWithGoogle(claims, guest)).user;
}

// เข้าสู่ระบบด้วย Apple (design.md MA-8/MA-9) — apple_id = claim `sub` · Google กับ Apple ที่อีเมลเดียวกัน = สองบัญชีแยกกัน
// email มีแค่ครั้งแรกและอาจเป็น relay · displayName มาจาก fullName ที่แอปส่งมา (มีแค่ครั้งแรกเช่นกัน) ห้ามแสดงที่ไหน (F-2)
function signInWithApple({ appleId, email = null, displayName = null }, guest = null) {
  return findOrCreateMember({
    find: () => userRepository.findByAppleId(appleId),
    create: () => userRepository.createWithApple({ appleId, email, displayName }),
    upgrade: (g) => guestUpgrade.upgradeGuestToMember(g, { appleId, email, displayName }),
    guest,
  });
}
async function loginWithApple(claims, guest = null) {
  return (await signInWithApple(claims, guest)).user;
}

// ตัวผูกเครื่องของ guest — ในฐานมีแค่ค่านี้ ไม่มีค่าดิบของ secret (design.md GA-2)
function guestDeviceHash(deviceSecret) {
  return crypto.createHash('sha256').update(deviceSecret).digest('hex');
}

// แถว guest ของเครื่องนี้ก่อนตัดสินเพดานการสร้าง — ที่ครบกำหนดลบแล้วถูกลบตรงนี้ คำขอจึงนับเป็นการสร้างใหม่ (DL-3 · GA-3)
async function findGuestForLogin(hash) {
  const user = await userRepository.findByGuestDeviceHash(hash);
  if (!user || !user.is_active || !user.deletion_due) return user;
  const { status } = await accountDeletion.purgeAccount(user.id);
  return status === 'purged' || status === 'gone' ? null : user;
}

// สร้าง/กลับเข้าบัญชี guest (design.md GA-1 · GA-2 · plan.md T-1401) — ไม่มีโบนัสสมัคร ไม่ผ่าน grantSignupBonus (GA-4)
// existing = แถวที่ผู้เรียกหาไว้แล้วด้วย hash เดียวกัน (route ใช้ตัดสินว่าคำขอนี้ต้องนับเพดานการสร้างไหม)
async function loginAsGuest(hash, existing = null) {
  let user = existing || (await userRepository.findByGuestDeviceHash(hash));
  // รอลบ (DL-3) — บัญชีที่ถูกปิดตอบ ACCOUNT_DISABLED ข้างล่างก่อน · ครบกำหนดแล้ว = ลบแล้วสร้างใหม่ด้วย secret เดิมได้
  if (user && user.is_active) user = await passDeletionGate(user);
  // 23505 ได้สองสาเหตุ: คำขอพร้อมกันของเครื่องเดียวกันสร้างไปก่อน (หาแถวนั้นกลับมา) หรือเลข SEQUENCE ชนชื่อที่มีอยู่ (ลองเลขถัดไป)
  for (let attempt = 1; !user; attempt += 1) {
    try {
      user = await userRepository.createGuest(hash);
    } catch (err) {
      if (err.code !== '23505') throw err;
      user = await userRepository.findByGuestDeviceHash(hash);
      if (!user && attempt >= 3) throw err;
    }
  }
  // บัญชีที่ถูกปิด (MD-10): ตอบ 403 ไม่ออก token ที่ใช้ไม่ได้ และไม่สร้างแถวใหม่ให้ secret เดิม · แนบทางขอลบ (DL-13)
  if (!user.is_active) throw accountDeletion.disabledError(user);
  return user;
}

// ยืนยันว่า token ที่ถอดออกมาแล้วยังตรงกับสถานะปัจจุบันของบัญชีในฐานข้อมูล
// (บัญชีอาจถูกปิด หรือ token_version ถูกเพิ่มไปแล้วหลังกด "ออกจากระบบทุกเครื่อง")
// claim `kind` ไม่ถูกอ่านที่นี่ — สิทธิ์ตัดสินจาก user.account_kind ที่ได้จากฐานเท่านั้น (MA-4)
async function findClaimedUser(claims) {
  if (!claims?.sub) return null;
  // sub ต้องเป็นเลขจำนวนเต็มบวก — token ที่เซ็นถูกต้องก็ไม่ควรพา query ไปเจอค่าแปลก ๆ
  if (!/^[1-9][0-9]{0,17}$/.test(String(claims.sub))) return null;
  return userRepository.findById(claims.sub);
}

// บัญชีรอลบใช้ไม่ได้ (DL-2) — token เดิมตายจาก token_version อยู่แล้ว เงื่อนไขนี้กันซ้ำอีกชั้น
function isSessionValid(user, claims) {
  return Boolean(user && user.is_active && !user.deletion_due_at && user.token_version === claims.tv);
}

async function resolveUserFromClaims(claims) {
  const user = await findClaimedUser(claims);
  return isSessionValid(user, claims) ? user : null;
}

// ของ requireAuth (REST) เท่านั้น — เหมือน resolveUserFromClaims แต่บอกสาเหตุเมื่อ **บัญชีถูกปิด** (design.md MA-18):
// token ใช้ไม่ได้/หาแถวไม่เจอ → null · ถูกปิด (ไม่ใช่ guest ที่ถูกรวม) → 401 ACCOUNT_DISABLED · นอกนั้น null/แถว ตามเดิม
// ต้องเช็กการปิด **ก่อน** token_version — การปิดบัญชีเพิ่มเวอร์ชันเสมอ token ที่ออกก่อนปิดจึงไม่ตรงทุกใบ
async function authenticateClaims(claims) {
  const user = await findClaimedUser(claims);
  if (user && !user.is_active && !user.merged_into_user_id) {
    throw new UnauthorizedError(ACCOUNT_DISABLED_MESSAGE, ACCOUNT_DISABLED_CODE);
  }
  return isSessionValid(user, claims) ? user : null;
}

module.exports = { signInWithGoogle, signInWithApple, loginWithGoogle, loginWithApple, findGuestForLogin, loginAsGuest, guestDeviceHash, resolveGuestForUpgrade, resolveUserFromClaims, authenticateClaims, toPublicUser };
