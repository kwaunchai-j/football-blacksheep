const adRewardService = require('../../ads/adRewardService');
const admobSsvService = require('../../ads/admobSsvService');
const asyncHandler = require('../middlewares/asyncHandler');
const { parseTicket } = require('../validators/adValidator');

// ค่าตั้งต้นของโฆษณาทั้งสองแบบ — ไม่ใช่ความลับ client ต้องใช้วาดปุ่ม/ตัวนับถอยหลัง (rewarded) และกล่องแบนเนอร์ (display)
// รูปทรง { rewarded, display } คงที่เสมอแม้ค่าว่าง (design.md DA-4)
const config = asyncHandler(async (req, res) => {
  res.json(adRewardService.adsConfig());
}, 'โหลดค่าตั้งต้นระบบโฆษณาไม่สำเร็จ');

// ----- ดูโฆษณา rewarded (สมาชิกและ guest · requireAuth ที่ route) -----
// ออกตั๋ว -> client ดูโฆษณาพร้อม SSV options -> AdMob เรียก SSV callback -> เหรียญเข้ากระเป๋า (AD-3)
// ไม่มี endpoint ที่ client บอกว่า "ดูจบแล้ว" เพื่อขอเหรียญ (AD-2)

const issueRewardedTicket = asyncHandler(async (req, res) => {
  const result = await adRewardService.issueTicket({
    userId: req.user.id,
    ip: req.ip,
    userAgent: req.get('user-agent'),
  });
  res.json(result);
}, 'ขอตั๋วดูโฆษณาไม่สำเร็จ');

const getRewardedTicketStatus = asyncHandler(async (req, res) => {
  const ticket = parseTicket({ ticket: req.params.ticket });
  res.json(await adRewardService.getTicketStatus({ userId: req.user.id, ticket }));
}, 'ดูสถานะตั๋วโฆษณาไม่สำเร็จ');

// ----- callback ของ AdMob (SSV) — ไม่มี requireAuth ความน่าเชื่อถือมาจากลายเซ็นเท่านั้น (AD-4 · AD-6 · MA-11 ข้อ 4) -----
// ตอบ 200 ทุกกรณีที่ประมวลผลแล้ว รวมที่ปฏิเสธ (AdMob ลองใหม่เมื่อไม่ได้ 200) · 5xx เฉพาะ server ล้มจริง (ผ่าน asyncHandler)
// ต้องส่ง query "ดิบ" จาก originalUrl: ข้อความที่ AdMob เซ็นคือ bytes ตามลำดับที่ส่งมา req.query ที่ Express parse แล้วใช้ไม่ได้
const admobSsvCallback = asyncHandler(async (req, res) => {
  const queryStart = req.originalUrl.indexOf('?');
  const rawQuery = queryStart === -1 ? '' : req.originalUrl.slice(queryStart + 1);
  await admobSsvService.handleCallback({ rawQuery });
  res.sendStatus(200);
}, 'ประมวลผล callback ของ AdMob ไม่สำเร็จ');

// บัตรผ่านสร้างห้องของ guest (guest-room) ถูกถอดตั้งแต่ 2026-09-12 และไม่กลับมา — แต่ guest ดู rewarded ได้เหรียญแล้ว (AD-13 · guest มีกระเป๋า)

module.exports = {
  config,
  issueRewardedTicket,
  getRewardedTicketStatus,
  admobSsvCallback,
};
