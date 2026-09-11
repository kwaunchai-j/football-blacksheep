const frameRepository = require('../../db/repositories/frameRepository');
const userRepository = require('../../db/repositories/userRepository');
const authService = require('../../auth/authService');
const asyncHandler = require('../middlewares/asyncHandler');
const { AVATAR_PRESETS } = require('../../config/avatarPresets');
const { ForbiddenError } = require('../../shared/errors');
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

const setAvatar = asyncHandler(async (req, res) => {
  const { kind, ref } = parseAvatarChoice(req.body);
  const user = await userRepository.setAvatar(req.user.id, { kind, ref });
  res.json({ user: authService.toPublicUser(user) });
}, 'เปลี่ยนรูปโปรไฟล์ไม่สำเร็จ');

const setFrame = asyncHandler(async (req, res) => {
  const code = parseFrameChoice(req.body);
  // FK บังคับแค่ว่ากรอบมีอยู่จริง ไม่ได้บังคับว่าเป็นของคนนี้ — ด่านความเป็นเจ้าของอยู่ตรงนี้ที่เดียว
  if (code && !(await frameRepository.owns(req.user.id, code))) {
    throw new ForbiddenError('คุณยังไม่มีกรอบนี้');
  }
  const user = await userRepository.setEquippedFrame(req.user.id, code);
  res.json({ user: authService.toPublicUser(user) });
}, 'เปลี่ยนกรอบไม่สำเร็จ');

const purchaseFrame = asyncHandler(async (req, res) => {
  const code = parseFrameCodeParam(req.params.code);
  const { balance, price } = await frameRepository.purchase(req.user.id, code);
  // ซื้อแล้วใส่ให้เลย — คนที่กดซื้อกรอบย่อมอยากเห็นมันทันที ไม่ต้องกดอีกปุ่ม
  const user = await userRepository.setEquippedFrame(req.user.id, code);
  res.json({ user: authService.toPublicUser(user), balance, price });
}, 'ซื้อกรอบไม่สำเร็จ');

// ชื่อที่คนอื่นเห็นบนตารางคะแนน — ชนกับของคนอื่นแล้วได้ 409 จาก repository (unique index เป็นคนตัดสิน)
const setPublicName = asyncHandler(async (req, res) => {
  const name = parsePublicName(req.body);
  const user = await userRepository.setPublicName(req.user.id, name);
  res.json({ user: authService.toPublicUser(user) });
}, 'เปลี่ยนชื่อที่แสดงไม่สำเร็จ');

module.exports = { options, setAvatar, setFrame, purchaseFrame, setPublicName };
