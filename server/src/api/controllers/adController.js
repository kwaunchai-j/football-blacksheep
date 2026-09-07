const adRewardService = require('../../ads/adRewardService');
const guestPassStore = require('../../ads/guestPassStore');
const asyncHandler = require('../middlewares/asyncHandler');
const { parseTicket, parsePid } = require('../validators/adValidator');
const { AppError } = require('../../shared/errors');

// ค่าตั้งต้นของโฆษณาแลกรางวัล — ไม่ใช่ความลับ client ต้องใช้วาดปุ่ม/ตัวนับถอยหลัง
const config = asyncHandler(async (req, res) => {
  res.json(adRewardService.rewardedAdConfig());
}, 'โหลดค่าตั้งต้นระบบโฆษณาไม่สำเร็จ');

// ----- สมาชิก: ดูโฆษณา -> ได้เหรียญเข้ากระเป๋า -----

const issueRewardedTicket = asyncHandler(async (req, res) => {
  const result = await adRewardService.issueTicket({
    userId: req.user.id,
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });
  res.json(result);
}, 'ขอตั๋วดูโฆษณาไม่สำเร็จ');

const claimRewardedTicket = asyncHandler(async (req, res) => {
  const ticket = parseTicket(req.body);
  const result = await adRewardService.claimReward({ userId: req.user.id, ticket });
  res.json(result);
}, 'รับเหรียญจากโฆษณาไม่สำเร็จ');

// ----- guest: ดูโฆษณา -> ได้สิทธิ์สร้างห้อง 1 ครั้ง (ไม่มีกระเป๋าเหรียญให้เติม) -----
//
// คนที่ล็อกอินอยู่แล้วไม่ต้องใช้ทางนี้ — มีเหรียญเป็นทางจ่ายอยู่แล้ว และการปล่อยให้สมาชิก
// ใช้ทางนี้ได้ = ช่องเลี่ยงไม่ต้องเสียเหรียญค่าสร้างห้อง

function rejectMembers(req) {
  if (req.user) {
    throw new AppError('บัญชีสมาชิกใช้เหรียญสร้างห้องได้เลย (ทางนี้สำหรับผู้เล่นที่ไม่ได้ล็อกอิน)', 400);
  }
}

const issueGuestRoomTicket = asyncHandler(async (req, res) => {
  rejectMembers(req);
  const pid = parsePid(req.body);
  // ใช้ด่านเดียวกับฝั่งสมาชิก — สิทธิ์สร้างห้องมีมูลค่าจริง (เท่ากับเหรียญค่าสร้างห้อง)
  // จึงต้องไม่แจกจากโฆษณาที่ยังพิสูจน์ไม่ได้ว่าดูจริงเหมือนกัน
  const provider = adRewardService.requireProvider();
  res.json(guestPassStore.issueTicket({ pid, provider }));
}, 'ขอตั๋วดูโฆษณาไม่สำเร็จ');

const claimGuestRoomPass = asyncHandler(async (req, res) => {
  rejectMembers(req);
  const pid = parsePid(req.body);
  const ticket = parseTicket(req.body);
  res.json(guestPassStore.claimPass({ pid, ticket }));
}, 'รับสิทธิ์สร้างห้องไม่สำเร็จ');

module.exports = {
  config,
  issueRewardedTicket,
  claimRewardedTicket,
  issueGuestRoomTicket,
  claimGuestRoomPass,
};
