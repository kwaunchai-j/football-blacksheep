const authService = require('../../auth/authService');
const sessionRevocation = require('../../auth/sessionRevocation');
const { verifyGoogleCredential } = require('../../auth/googleVerify');
const { verifyAppleIdentityToken } = require('../../auth/appleVerify');
const { issueAppleNonce, checkAppleNonce, markAppleNonceUsed } = require('../../auth/appleNonceStore');
const { UnauthorizedError } = require('../../shared/errors');
const asyncHandler = require('../middlewares/asyncHandler');
const { signAuthToken } = require('../../auth/tokens');
const { parseGoogleLogin, parseAppleLogin, parseGuestLogin } = require('../validators/authValidator');
const userRepository = require('../../db/repositories/userRepository');

// ทุกเส้น login คืน { token, user } (design.md MA-4) — client เก็บ token แล้วส่ง Authorization: Bearer ทุกคำขอ
// ไม่มี Set-Cookie อีกต่อไป · guestToken ที่ client แนบมา: ใน full อัปเกรด/รวม guest เข้าบัญชี (GA-5 · GA-6 · T-1403/T-1404) · ใน beta ถูกเมิน (RM-5)
// ตรวจ guestToken **หลัง** ยืนยัน token ของ Google/Apple สำเร็จเท่านั้น — คำขอที่ปลอมไม่ทำให้ฐานถูกอ่านเพิ่ม
// guestMerge (design.md GA-12 · เฉพาะ /google และ /apple): 'upgraded' | 'merged' | 'none' — แอปลบ device secret/token ของ guest เฉพาะสองค่าแรก (GA-8)
function loginResponse(user, guestMerge) {
  return { token: signAuthToken(user), user: authService.toPublicUser(user), ...(guestMerge ? { guestMerge } : {}) };
}

const googleLogin = asyncHandler(async (req, res) => {
  const { idToken, guestToken } = parseGoogleLogin(req.body);
  const claims = await verifyGoogleCredential(idToken);
  const { user, guestMerge } = await authService.signInWithGoogle(claims, await authService.resolveGuestForUpgrade(guestToken));
  res.json(loginResponse(user, guestMerge));
}, 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ');

// POST /api/auth/guest { deviceSecret } (design.md GA-2 · MA-4 · plan.md T-1401) — สองขั้น เพราะเพดาน GA-3 นับเฉพาะการสร้างใหม่
// ขั้นแรก: ตรวจคำขอ (ผิด = 400 ไม่นับเพดาน) แล้วหาว่ามีบัญชีของเครื่องนี้แล้วหรือยัง · เก็บแต่ hash ไว้ ไม่ส่งค่าดิบต่อ
const prepareGuestLogin = asyncHandler(async (req, res, next) => {
  const { deviceSecret } = parseGuestLogin(req.body);
  const hash = authService.guestDeviceHash(deviceSecret);
  res.locals.guest = { hash, existing: await userRepository.findByGuestDeviceHash(hash) };
  next();
}, 'เข้าเล่นแบบ guest ไม่สำเร็จ');

const guestLogin = asyncHandler(async (req, res) => {
  const { hash, existing } = res.locals.guest;
  res.json(loginResponse(await authService.loginAsGuest(hash, existing)));
}, 'เข้าเล่นแบบ guest ไม่สำเร็จ');

// ออก nonce ให้แอปส่ง sha256(nonce) ให้ Apple ก่อนล็อกอิน (design.md MA-8 · T-1312 · UQ-24) — ไม่ต้องมี Bearer (MA-11 ข้อ 2)
// nonce เป็น HMAC ไร้สถานะ `v1.<exp>.<rand>.<mac>` — ออกแล้วไม่เขียนอะไรลงหน่วยความจำ/ฐานเลย
const appleNonce = asyncHandler(async (req, res) => {
  res.json(issueAppleNonce());
}, 'ออก nonce สำหรับเข้าสู่ระบบด้วย Apple ไม่สำเร็จ');

const NONCE_REJECTED = 'เริ่มเข้าสู่ระบบใหม่อีกครั้ง';

const appleLogin = asyncHandler(async (req, res) => {
  const { identityToken, rawNonce, fullName, guestToken } = parseAppleLogin(req.body);
  // ลำดับตาม MA-8 ข้อ 3: (ก)(ข)(ค) รูป · mac · exp ของ nonce ก่อน → (ง) ตรวจ JWT ของ Apple → (จ) บันทึกว่าใช้แล้วแบบอะตอมมิก
  // (ก)–(ง) ไม่ผ่านไม่บันทึก (แอปลองซ้ำได้ภายใน TTL) · ทุกกรณี 401 ข้อความกลางเดียวกัน · เต็มเพดานที่เก็บ = 503 (markUsed โยนเอง)
  if (!checkAppleNonce(rawNonce)) throw new UnauthorizedError(NONCE_REJECTED);
  const claims = await verifyAppleIdentityToken({ identityToken, rawNonce });
  if (!markAppleNonceUsed(rawNonce)) throw new UnauthorizedError(NONCE_REJECTED);
  const guest = await authService.resolveGuestForUpgrade(guestToken);
  const { user, guestMerge } = await authService.signInWithApple({ appleId: claims.appleId, email: claims.email, displayName: fullName }, guest);
  res.json(loginResponse(user, guestMerge));
}, 'เข้าสู่ระบบด้วย Apple ไม่สำเร็จ');

// ออกจากระบบ = เพิ่ม token_version → token ทุกใบของบัญชีนี้ (ทุกเครื่อง) ใช้ไม่ได้ทันที (design.md MA-4/MA-11)
// ต้องมี token ของตัวเอง (requireAuth ที่ route) — ใครก็เตะบัญชีคนอื่นไม่ได้
const logout = asyncHandler(async (req, res) => {
  await sessionRevocation.revokeUserSessions(req.user.id); // เพิ่ม token_version + ตัด socket ที่เชื่อมอยู่หลัง COMMIT (MA-16)
  res.status(204).end();
}, 'ออกจากระบบไม่สำเร็จ');

// app เรียกตอนเปิดเพื่อรู้ว่า token ที่เก็บไว้ยังใช้ได้ไหม — ไม่มี/ใช้ไม่ได้ = 401 (ไม่มี "user: null" อีกแล้ว)
const me = asyncHandler(async (req, res) => {
  res.json({ user: authService.toPublicUser(req.user) });
}, 'ไม่สามารถโหลดข้อมูลผู้ใช้ได้');

module.exports = { googleLogin, appleNonce, appleLogin, prepareGuestLogin, guestLogin, logout, me };
