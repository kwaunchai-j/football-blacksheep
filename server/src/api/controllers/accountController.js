const accountDeletion = require('../../account/accountDeletion');
const authService = require('../../auth/authService');
const appleRevoke = require('../../auth/appleRevoke');
const userRepository = require('../../db/repositories/userRepository');
const repository = require('../../db/repositories/accountDeletionRepository');
const { signAuthToken, verifyCancelToken, verifyDeletionToken } = require('../../auth/tokens');
const { verifyGoogleCredential } = require('../../auth/googleVerify');
const { verifyAppleWebIdentityToken } = require('../../auth/appleVerify');
const { checkAppleNonce, markAppleNonceUsed } = require('../../auth/appleNonceStore');
const { isPublicPagesReady } = require('../../pages/privacyConfig');
const { env } = require('../../config/env');
const { AppError, UnauthorizedError } = require('../../shared/errors');
const asyncHandler = require('../middlewares/asyncHandler');
const { parseDeletionRequest, readDeletionToken, parseCancel, parseWebDeletion } = require('../validators/accountValidator');

// การลบบัญชี (design.md §3.21 DL-1 · DL-7 · DL-13 · WD-2) — ผู้ลบถูกตัดสินจาก token ที่ยืนยันแล้วเท่านั้น ไม่มีเส้นไหนรับรหัสบัญชีจาก client

// ข้อความเดียวกันทั้งพบและไม่พบบัญชี — ไม่บอกว่ามีบัญชีไหม (WD-2)
const WEB_RECEIVED = 'ได้รับคำขอแล้ว หากบัญชีนี้มีอยู่ในระบบ เราจะลบภายใน 30 วัน';

const requestDeletion = asyncHandler(async (req, res) => {
  const input = parseDeletionRequest(req.body);
  res.json(await accountDeletion.requestDeletion(req.user, input));
}, 'ขอลบบัญชีไม่สำเร็จ');

// DL-13: บัญชีที่ถูกปิดไม่มี token ปกติ — ไม่มี Bearer แต่มี deletionToken → ทางนี้ (มี Bearer = ทางปกติเสมอ)
const usesDeletionToken = (req) => !req.headers.authorization && Boolean(readDeletionToken(req.body));

const requestDeletionWithToken = asyncHandler(async (req, res) => {
  const input = parseDeletionRequest(req.body);
  const claims = verifyDeletionToken(readDeletionToken(req.body));
  if (!claims) throw new UnauthorizedError('ขอลบด้วยคำขอนี้ไม่ได้แล้ว กรุณาเข้าสู่ระบบใหม่');
  res.json(await accountDeletion.requestDeletionOfDisabled(claims, input));
}, 'ขอลบบัญชีไม่สำเร็จ');

// ไม่ใช้ requireAuth: token ปกติตายไปแล้วตั้งแต่ขอลบ — เชื่อ cancelToken ที่ได้จากการล็อกอินระหว่างรอ (DL-3)
const cancelDeletion = asyncHandler(async (req, res) => {
  const claims = verifyCancelToken(parseCancel(req.body).cancelToken);
  if (!claims) throw new UnauthorizedError('ยกเลิกการลบด้วยคำขอนี้ไม่ได้แล้ว กรุณาเข้าสู่ระบบใหม่');
  const user = await accountDeletion.cancelDeletion(claims);
  res.json({ token: signAuthToken(user), user: authService.toPublicUser(user), guestMerge: 'none' });
}, 'ยกเลิกการลบบัญชีไม่สำเร็จ');

// ยืนยันตัวตนแบบเดียวกับแอป (MA-9: หาด้วย google_id / apple_id เท่านั้น ห้ามใช้อีเมล) → สมาชิกเท่านั้น guest ไม่มีอะไรพิสูจน์ตัว
async function verifyWebIdentity(input) {
  if (input.provider === 'google') {
    const claims = await verifyGoogleCredential(input.idToken);
    return { account: await userRepository.findByGoogleId(claims.googleId) };
  }
  const rejected = 'เริ่มยืนยันตัวตนกับ Apple ใหม่อีกครั้ง';
  if (!checkAppleNonce(input.rawNonce)) throw new UnauthorizedError(rejected);
  const claims = await verifyAppleWebIdentityToken(input);
  if (!markAppleNonceUsed(input.rawNonce)) throw new UnauthorizedError(rejected);
  return { account: await userRepository.findByAppleId(claims.appleId), appleId: claims.appleId };
}

const webRequest = asyncHandler(async (req, res) => {
  // หน้านโยบายยังไม่พร้อม (ไม่ตั้งชื่อผู้พัฒนา/อีเมล) = เส้นของหน้าเว็บขอลบก็ยังไม่เปิด (PP-1)
  if (!isPublicPagesReady()) throw new AppError('ยังไม่พร้อมให้บริการ', 503);
  const input = parseWebDeletion(req.body);
  const { account, appleId } = await verifyWebIdentity(input);
  if (account) {
    await repository.createWebRequest(account.id);
    // DL-4: code ของ Apple อายุ 5 นาที รอให้แอดมินกดลบไม่ได้ จึง revoke ตอนส่งคำขอ
    if (input.provider === 'apple') {
      await appleRevoke.revokeAppleAuthorization({
        code: input.authorizationCode,
        appleId,
        clientId: env.deletionWeb.appleServicesId,
        redirectUri: env.deletionWeb.appleRedirectUri,
      });
    }
  }
  res.json({ message: WEB_RECEIVED });
}, 'ส่งคำขอลบบัญชีไม่สำเร็จ');

module.exports = { requestDeletion, usesDeletionToken, requestDeletionWithToken, cancelDeletion, webRequest };
