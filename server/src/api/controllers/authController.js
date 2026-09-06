const authService = require('../../auth/authService');
const { verifyGoogleCredential } = require('../../auth/googleVerify');
const asyncHandler = require('../middlewares/asyncHandler');
const { signAuthToken, setAuthCookie, clearAuthCookie } = require('../../auth/tokens');
const { env } = require('../../config/env');
const { parseGoogleCredential } = require('../validators/authValidator');

// ไม่ใช่ความลับ — ปุ่ม Google Sign-In ฝั่ง client ต้องใช้ค่านี้ประกอบปุ่ม
const config = asyncHandler(async (req, res) => {
  res.json({ googleClientId: env.googleClientId });
}, 'โหลดค่าตั้งต้นระบบสมาชิกไม่สำเร็จ');

const googleLogin = asyncHandler(async (req, res) => {
  const credential = parseGoogleCredential(req.body);
  const claims = await verifyGoogleCredential(credential);
  const user = await authService.loginWithGoogle(claims);
  setAuthCookie(res, signAuthToken(user));
  res.json({ user: authService.toPublicUser(user) });
}, 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ');

const logout = asyncHandler(async (req, res) => {
  clearAuthCookie(res);
  res.status(204).end();
}, 'ออกจากระบบไม่สำเร็จ');

// client เรียกตอนเปิดเว็บเพื่อรู้ว่าล็อกอินค้างอยู่ไหม — ไม่ล็อกอินก็ตอบ 200 พร้อม user: null
const me = asyncHandler(async (req, res) => {
  res.json({ user: req.user ? authService.toPublicUser(req.user) : null });
}, 'ไม่สามารถโหลดข้อมูลผู้ใช้ได้');

module.exports = { config, googleLogin, logout, me };
