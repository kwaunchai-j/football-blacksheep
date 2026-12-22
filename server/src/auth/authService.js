const crypto = require('crypto');
const userRepository = require('../db/repositories/userRepository');
const walletRepository = require('../db/repositories/walletRepository');
const { env } = require('../config/env');
const { features } = require('../config/features');
const logger = require('../shared/logger');
const { ForbiddenError } = require('../shared/errors');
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
    // guest ตั้งชื่อเองไม่ได้ (GA-1) จึงไม่เคย needsName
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

// มีสมาชิกด้วย identity นี้อยู่แล้ว + มี guest → รวม (GA-6) · ไม่เข้าเงื่อนไขตอนล็อกแถว (null) → login ปกติเป็นสมาชิกคนนั้น
async function mergeOrPlainLogin(guest, existing) {
  return (await guestUpgrade.mergeGuestIntoMember(guest, existing)) || existing;
}

// หา-หรือ-สร้างสมาชิก โดยอ้างด้วย id ของผู้ให้บริการอย่างเดียว (google_id / apple_id) — ห้ามจับคู่ด้วยอีเมล (MA-9)
// คำขอล็อกอินครั้งแรกสองอันพร้อมกัน: ตัวหลังชน UNIQUE (23505) → หาแถวที่อีกตัวเพิ่งสร้าง แทนที่จะตอบ 500
// guest (มีเมื่อแนบ guestToken ที่ใช้ได้ใน full): ไม่มีสมาชิกด้วย identity นี้ → อัปเกรดแถว guest เป็นสมาชิก (GA-5 · `upgrade`)
// · มีแล้ว → รวม guest เข้าสมาชิกนั้น (GA-6) · ทั้งสองทางไม่เข้าเงื่อนไข → ไหลเข้าเส้น login ปกติข้างล่าง
async function findOrCreateMember({ find, create, upgrade, guest = null }) {
  let existing = await find();
  if (guest && existing) return mergeOrPlainLogin(guest, existing);
  if (guest && !existing) {
    try {
      const upgraded = await upgrade(guest);
      if (upgraded) return upgraded;
    } catch (err) {
      // identity นี้ถูกสร้างเป็นสมาชิกไปแล้วระหว่างทาง (ชน UNIQUE) → กลายเป็นกรณีรวมเข้าสมาชิกที่มีอยู่
      if (err.code !== '23505') throw err;
      existing = await find();
      if (!existing) throw err;
      return mergeOrPlainLogin(guest, existing);
    }
    existing = await find(); // upgrade ได้ null (guest ถูกใช้ไปก่อน) — อาจมีสมาชิกที่คำขอคู่ขนานเพิ่งสร้าง
  }
  if (existing) return existing;
  let user;
  try {
    user = await create();
  } catch (err) {
    if (err.code === '23505') {
      const winner = await find();
      if (winner) return winner;
    }
    throw err;
  }
  await grantSignupBonus(user);
  return user;
}

// เข้าสู่ระบบด้วย Google — สมัครสมาชิกอัตโนมัติถ้ายังไม่เคยมีบัญชี (ไม่มีขั้นตอนสมัครแยกต่างหาก)
// picture จาก Google ถูกทิ้งโดยเจตนา — ระบบไม่อ่าน ไม่เก็บ ไม่แสดงรูปจากบัญชี Google (design.md AV-2 · เคาะ 2026-09-12)
// email / displayName เป็น null ได้
// guest = แถวจาก resolveGuestForUpgrade (ไม่ส่ง = login ปกติ)
async function loginWithGoogle({ googleId, email = null, displayName = null }, guest = null) {
  return findOrCreateMember({
    find: () => userRepository.findByGoogleId(googleId),
    create: () => userRepository.createWithGoogle({ googleId, email, displayName }),
    upgrade: (g) => guestUpgrade.upgradeGuestToMember(g, { googleId, email, displayName }),
    guest,
  });
}

// เข้าสู่ระบบด้วย Apple (design.md MA-8/MA-9) — apple_id = claim `sub` · Google กับ Apple ที่อีเมลเดียวกัน = สองบัญชีแยกกัน
// email มีแค่ครั้งแรกและอาจเป็น relay · displayName มาจาก fullName ที่แอปส่งมา (มีแค่ครั้งแรกเช่นกัน) ห้ามแสดงที่ไหน (F-2)
async function loginWithApple({ appleId, email = null, displayName = null }, guest = null) {
  return findOrCreateMember({
    find: () => userRepository.findByAppleId(appleId),
    create: () => userRepository.createWithApple({ appleId, email, displayName }),
    upgrade: (g) => guestUpgrade.upgradeGuestToMember(g, { appleId, email, displayName }),
    guest,
  });
}

// ตัวผูกเครื่องของ guest — ในฐานมีแค่ค่านี้ ไม่มีค่าดิบของ secret (design.md GA-2)
function guestDeviceHash(deviceSecret) {
  return crypto.createHash('sha256').update(deviceSecret).digest('hex');
}

// สร้าง/กลับเข้าบัญชี guest (design.md GA-1 · GA-2 · plan.md T-1401) — ไม่มีโบนัสสมัคร ไม่ผ่าน grantSignupBonus (GA-4)
// existing = แถวที่ผู้เรียกหาไว้แล้วด้วย hash เดียวกัน (route ใช้ตัดสินว่าคำขอนี้ต้องนับเพดานการสร้างไหม)
async function loginAsGuest(hash, existing = null) {
  let user = existing || (await userRepository.findByGuestDeviceHash(hash));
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
  // บัญชีที่ถูกปิด (MD-10): ตอบ 403 ไม่ออก token ที่ใช้ไม่ได้ และไม่สร้างแถวใหม่ให้ secret เดิม
  if (!user.is_active) throw new ForbiddenError('บัญชีนี้ถูกปิดการใช้งาน');
  return user;
}

// ยืนยันว่า token ที่ถอดออกมาแล้วยังตรงกับสถานะปัจจุบันของบัญชีในฐานข้อมูล
// (บัญชีอาจถูกปิด หรือ token_version ถูกเพิ่มไปแล้วหลังกด "ออกจากระบบทุกเครื่อง")
// claim `kind` ไม่ถูกอ่านที่นี่ — สิทธิ์ตัดสินจาก user.account_kind ที่ได้จากฐานเท่านั้น (MA-4)
async function resolveUserFromClaims(claims) {
  if (!claims?.sub) return null;
  // sub ต้องเป็นเลขจำนวนเต็มบวก — token ที่เซ็นถูกต้องก็ไม่ควรพา query ไปเจอค่าแปลก ๆ
  if (!/^[1-9][0-9]{0,17}$/.test(String(claims.sub))) return null;
  const user = await userRepository.findById(claims.sub);
  if (!user || !user.is_active || user.token_version !== claims.tv) return null;
  return user;
}

module.exports = { loginWithGoogle, loginWithApple, loginAsGuest, guestDeviceHash, resolveGuestForUpgrade, resolveUserFromClaims, toPublicUser };
