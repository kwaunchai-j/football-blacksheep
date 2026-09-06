const userRepository = require('../db/repositories/userRepository');
const walletRepository = require('../db/repositories/walletRepository');
const { env } = require('../config/env');
const logger = require('../shared/logger');

// สิ่งที่ส่งกลับไปให้ client ได้ — ไม่มี google_id และ token_version
function toPublicUser(user) {
  return {
    id: Number(user.id),
    email: user.email,
    displayName: user.display_name,
    coins: user.coin_balance,
  };
}

// เข้าสู่ระบบด้วย Google — สมัครสมาชิกอัตโนมัติถ้ายังไม่เคยมีบัญชี (ไม่มีขั้นตอนสมัครแยกต่างหาก)
async function loginWithGoogle({ googleId, email, displayName }) {
  let user = await userRepository.findByGoogleId(googleId);
  if (user) return user;

  user = await userRepository.createWithGoogle({ googleId, email, displayName });

  // โบนัสสมัครสมาชิกให้ลองสร้างห้องเล่นได้ทันทีโดยไม่ต้องเติมเงินก่อน
  if (env.coins.signupBonus > 0) {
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

  return user;
}

// ยืนยันว่า token ที่ถอดออกมาแล้วยังตรงกับสถานะปัจจุบันของบัญชีในฐานข้อมูล
// (บัญชีอาจถูกปิด หรือ token_version ถูกเพิ่มไปแล้วหลังกด "ออกจากระบบทุกเครื่อง")
async function resolveUserFromClaims(claims) {
  if (!claims?.sub) return null;
  const user = await userRepository.findById(claims.sub);
  if (!user || !user.is_active || user.token_version !== claims.tv) return null;
  return user;
}

module.exports = { loginWithGoogle, resolveUserFromClaims, toPublicUser };
