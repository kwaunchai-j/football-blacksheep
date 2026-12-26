// ตัวช่วยของชุดทดสอบที่ "ไม่ใช้ DB" (npm test) แต่ต้องผ่านด่าน Bearer/handshake ของ T-1303/T-1304
//
// requireAuth และ handshake ของ socket เทียบ token กับแถวในฐาน (authService.resolveUserFromClaims) — ไม่มี DB ก็ผ่านไม่ได้
// ไฟล์นี้จึง (1) ตั้ง JWT_SECRET ทดสอบ (ค่าปลอมชัดเจน ไม่ใช่ความลับจริง) ก่อนที่ config/env.js จะถูกโหลด
//                (2) แทนที่ resolveUserFromClaims (socket) และ authenticateClaims (requireAuth — MA-18) ด้วยตัวที่คืนผู้ใช้ปลอมตาม claim `sub`
// ต้อง require ไฟล์นี้เป็นอันดับแรกของเทสต์ (ก่อน server/src/**) · ห้ามใช้ในเทสต์ที่ต้องพิสูจน์ด่านยืนยันตัวตนจริง (tests/auth-bearer.test.js ใช้ DB จริง)
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)

const authService = require('../../server/src/auth/authService');
const { signAuthToken } = require('../../server/src/auth/tokens');

function fakeUser(id, overrides = {}) {
  return {
    id,
    email: null,
    display_name: null,
    public_name: `qa${id}`,
    public_name_set_at: new Date(),
    coin_balance: 0,
    token_version: 0,
    is_active: true,
    avatar_kind: 'letter',
    avatar_ref: null,
    equipped_frame_code: null,
    account_kind: 'member',
    has_google: true,
    has_apple: false,
    ...overrides,
  };
}

authService.resolveUserFromClaims = async (claims) => (claims && /^[1-9][0-9]*$/.test(String(claims.sub)) ? fakeUser(Number(claims.sub)) : null);

authService.authenticateClaims = authService.resolveUserFromClaims;

// token ที่ผ่านด่านด้วยผู้ใช้ปลอมหมายเลข id
function tokenFor(id = 1) {
  return signAuthToken({ id, token_version: 0 });
}

module.exports = { tokenFor, fakeUser };
