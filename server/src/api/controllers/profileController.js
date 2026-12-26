const frameRepository = require('../../db/repositories/frameRepository');
const userRepository = require('../../db/repositories/userRepository');
const itemRepository = require('../../db/repositories/itemRepository');
const { withTransaction } = require('../../db/pool');
const { InsufficientCoinsError } = require('../../shared/errors');
const authService = require('../../auth/authService');
const asyncHandler = require('../middlewares/asyncHandler');
const { AVATAR_PRESETS } = require('../../config/avatarPresets');
const { ForbiddenError } = require('../../shared/errors');
const { requireMember } = require('../../auth/membership');
const { features } = require('../../config/features');
const {
  parseAvatarChoice,
  parseFrameChoice,
  parseFrameCodeParam,
  parsePublicName,
} = require('../validators/profileValidator');

// ทุกอย่างที่ผู้ใช้ "ปรับแต่งหน้าตาตัวเอง" ได้ — รูปโปรไฟล์ + กรอบ
// ทุก endpoint ตอบ user ชุดเต็มกลับไปเสมอ เพื่อให้ client มีแหล่งความจริงเดียว
// (ไม่ต้องเดาสถานะใหม่เองแล้วหลุด sync กับ DB)

const options = asyncHandler(async (req, res) => {
  const frames = await frameRepository.listWithOwnership(req.user.id);
  res.json({
    presets: AVATAR_PRESETS,
    frames,
    user: authService.toPublicUser(req.user),
  });
}, 'โหลดตัวเลือกรูปโปรไฟล์ไม่สำเร็จ');

// GA-4 / T-1402: กรอบและรูปโปรไฟล์เป็นของสมาชิกเท่านั้น (GA-4 "กรอบ ทำไม่ได้" · AV-4 guest ไม่มีรูปโปรไฟล์ให้ตั้ง)
// ด่านมาก่อน parse ข้อมูลเสมอ: guest ได้ 403 ไม่ว่าส่งอะไรมา และไม่มีผลข้างเคียง
const GUEST_AVATAR_FORBIDDEN = 'บัญชีผู้เล่นชั่วคราว (guest) ตั้งรูปโปรไฟล์ไม่ได้ — สมัครสมาชิกก่อน';
const GUEST_FRAME_FORBIDDEN = `บัญชีผู้เล่นชั่วคราว (guest) ${features.shop ? 'ใช้/ซื้อกรอบ' : 'ใช้กรอบ'}ไม่ได้ — สมัครสมาชิกก่อน`; // ร้านปิดไม่พูดถึงการซื้อ (review.md #131)

const setAvatar = asyncHandler(async (req, res) => {
  requireMember(req.user, GUEST_AVATAR_FORBIDDEN);
  const { kind, ref } = parseAvatarChoice(req.body);
  const user = await userRepository.setAvatar(req.user.id, { kind, ref });
  res.json({ user: authService.toPublicUser(user) });
}, 'เปลี่ยนรูปโปรไฟล์ไม่สำเร็จ');

const setFrame = asyncHandler(async (req, res) => {
  requireMember(req.user, GUEST_FRAME_FORBIDDEN);
  const code = parseFrameChoice(req.body);
  // FK บังคับแค่ว่ากรอบมีอยู่จริง ไม่ได้บังคับว่าเป็นของคนนี้ — ด่านความเป็นเจ้าของอยู่ตรงนี้ที่เดียว
  if (code && !(await frameRepository.owns(req.user.id, code))) {
    throw new ForbiddenError('คุณยังไม่มีกรอบนี้');
  }
  const user = await userRepository.setEquippedFrame(req.user.id, code);
  res.json({ user: authService.toPublicUser(user) });
}, 'เปลี่ยนกรอบไม่สำเร็จ');

const purchaseFrame = asyncHandler(async (req, res) => {
  requireMember(req.user, GUEST_FRAME_FORBIDDEN);
  const code = parseFrameCodeParam(req.params.code);
  const { balance, price } = await frameRepository.purchase(req.user.id, code);
  // ซื้อแล้วใส่ให้เลย — คนที่กดซื้อกรอบย่อมอยากเห็นมันทันที ไม่ต้องกดอีกปุ่ม
  const user = await userRepository.setEquippedFrame(req.user.id, code);
  res.json({ user: authService.toPublicUser(user), balance, price });
}, 'ซื้อกรอบไม่สำเร็จ');

// ชื่อที่คนอื่นเห็นบนตารางคะแนน — ชนกับของคนอื่นแล้วได้ 409 จาก repository (unique index เป็นคนตัดสิน)
// ตั้งครั้งแรก (public_name_set_at IS NULL) ฟรี (IT-6) · ครั้งถัดไปกินการ์ดเปลี่ยนชื่อ 1 ใบในทรานแซกชันเดียวกัน (IT-5)
// ไม่มีการ์ด → 402 · ชื่อซ้ำ → 409 และการ์ดต้องไม่หาย (IT-7 — ทรานแซกชันโรลแบ็กทั้งก้อน)
// guest ตั้งชื่อเองไม่ได้ทุกกรณี (GA-4 · PN-10 · review.md #53) → 403 (ForbiddenError — รูปเดียวกับด่านสิทธิ์อื่น: IAP-1 · IT-8)
// ตัดสินจาก account_kind ที่มาจากแถวในฐาน ไม่ใช่ claim ใน token (MA-4) · เช็กก่อน parse ชื่อ: guest ได้ 403 เสมอ ไม่ว่าชื่อถูกหรือผิด
// และเช็กซ้ำจากแถวที่ล็อกแล้วในทรานแซกชัน (ไม่พึ่ง req.user ที่อ่านมาก่อนหน้า) — guest ไม่มีทางเข้าเส้น "ครั้งแรกฟรี" (IT-6) หรือกินการ์ด
const GUEST_NAME_FORBIDDEN = 'บัญชีผู้เล่นชั่วคราว (guest) ตั้งชื่อเองไม่ได้ — สมัครสมาชิกก่อนเพื่อตั้งชื่อ';
const setPublicName = asyncHandler(async (req, res) => {
  requireMember(req.user, GUEST_NAME_FORBIDDEN);
  const name = parsePublicName(req.body);
  const user = await withTransaction(async (client) => {
    const locked = await client.query('SELECT public_name_set_at, account_kind FROM users WHERE id = $1 FOR UPDATE', [req.user.id]);
    requireMember(locked.rows[0], GUEST_NAME_FORBIDDEN);
    if (locked.rows[0]?.public_name_set_at) {
      const used = await itemRepository.consumeOne(req.user.id, itemRepository.ITEM.RENAME_CARD, client);
      // ร้านปิด (beta) ไม่มีการ์ดให้ซื้อ — ข้อความไม่ชวนซื้อ (review.md #131)
      if (!used) {
        throw new InsufficientCoinsError(features.shop
          ? 'ต้องใช้การ์ดเปลี่ยนชื่อ 1 ใบ (ตั้งชื่อครั้งแรกฟรี ครั้งถัดไปต้องซื้อการ์ด)'
          : 'ตอนนี้ยังเปลี่ยนชื่อซ้ำไม่ได้ (ตั้งชื่อได้ครั้งแรกครั้งเดียว)');
      }
    }
    return userRepository.setPublicName(req.user.id, name, client);
  });
  res.json({ user: authService.toPublicUser(user) });
}, 'เปลี่ยนชื่อที่แสดงไม่สำเร็จ');

module.exports = { options, setAvatar, setFrame, purchaseFrame, setPublicName };
