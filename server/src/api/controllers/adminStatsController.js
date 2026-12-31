const statsRepository = require('../../db/repositories/statsRepository');
const liveStats = require('../../admin/liveStats');
const asyncHandler = require('../middlewares/asyncHandler');
const { ValidationError } = require('../../shared/errors');
const { asTrimmedString } = require('../validators/common');
const { features, releaseMode } = require('../../config/features');

const DEFAULT_DAYS = 30;
const MAX_DAYS = 365;

// คำนิยามของแต่ละตัวเลข — ส่งไปกับ response เพื่อให้หน้าจอโชว์คำอธิบายได้ และให้คนยืนยันความหมายได้ที่จุดเดียว
const METRICS = {
  'live.onlineSockets': 'จำนวน socket ที่เชื่อมต่ออยู่ ณ ตอนที่เรียก (หนึ่งเครื่อง/แท็บ = หนึ่ง socket · ผ่านด่าน token แล้วเท่านั้น)',
  'live.onlineAccounts': 'จำนวนบัญชีไม่ซ้ำที่มี socket เชื่อมต่ออยู่ ณ ตอนที่เรียก (guest นับเป็นบัญชี)',
  'live.rooms': 'ห้องที่มีอยู่ในหน่วยความจำของ server ตอนนี้ · lobby = ยังรอเริ่มเกม · inGame = สถานะอื่นทั้งหมด · byMode = แยกตามโหมด',
  'live.playersInRooms': 'ผู้เล่นที่ยังต่อ socket อยู่ในห้องใดห้องหนึ่งตอนนี้ (ไม่นับคนที่หลุดและรอกลับเข้าห้อง) · ค่านี้หายเมื่อ server รีสตาร์ท',
  'accounts.total': 'บัญชีทั้งหมดในตาราง users ไม่รวมบัญชีที่ถูกรวมเข้าบัญชีอื่น (merged_into_user_id) — ผู้ที่เคยเปิดแอปแล้วได้บัญชี ไม่ใช่ผู้เล่นที่เล่นเกมจริง',
  'accounts.members': 'บัญชี account_kind = member (เข้าด้วย Google/Apple)',
  'accounts.guests': 'บัญชี account_kind = guest (เข้าแบบแขก — หนึ่งเครื่องต่อหนึ่งบัญชี ถ้าลบแอปแล้วติดตั้งใหม่จะได้บัญชีใหม่)',
  'accounts.deactivated': 'บัญชีที่แอดมินปิด (is_active = false) — นับรวมอยู่ใน total',
  'reports.overdue': 'รายงานผู้เล่นที่ยังไม่ตรวจและเก่ากว่า 3 วัน',
  'accounts.newToday': 'บัญชีที่สร้างวันนี้ (วันปฏิทิน Asia/Bangkok)',
  newAccountsPerDay: 'บัญชีใหม่ต่อวันตาม users.created_at แยก member/guest · วันที่ไม่มีบัญชีใหม่ = 0',
  'games.total': 'จำนวนห้องที่เคยเริ่มเกมทั้งหมด = จำนวนแถวใน games (เขียนครั้งเดียวตอนห้องเริ่มเกมแรก ทุกโหมด ทั้ง beta และ full · เล่นต่อในห้องเดิมไม่นับเพิ่ม)',
  'games.today': 'ห้องที่เริ่มเกมแรกวันนี้ (วันปฏิทิน Asia/Bangkok) — นับต่อห้อง ไม่ใช่ต่อเกม',
  gamesPerDay: 'games = ห้องที่เริ่มเกมแรกในวันนั้น (ไม่ใช่จำนวนเกม) · rooms = จำนวนรหัสห้องไม่ซ้ำในวันนั้น · ยังแยกโหมดหรือนับจำนวนคนเล่นต่อเกมไม่ได้ (ตาราง games ไม่เก็บ)',
};

const parseDays = (value) => {
  const text = asTrimmedString(value);
  if (!text) return DEFAULT_DAYS;
  const days = /^\d+$/.test(text) ? Number(text) : 0;
  if (days < 1 || days > MAX_DAYS) throw new ValidationError(`days ต้องเป็น 1–${MAX_DAYS}`);
  return days;
};

const stats = asyncHandler(async (req, res) => {
  const days = parseDays(req.query.days);
  const [accounts, newAccountsPerDay, games, gamesPerDay, overdueReports] = await Promise.all([
    statsRepository.accountTotals(),
    statsRepository.newAccountsPerDay(days),
    statsRepository.gameTotals(),
    statsRepository.gamesPerDay(days),
    statsRepository.overdueReports(),
  ]);
  res.json({
    generatedAt: new Date().toISOString(),
    timezone: 'Asia/Bangkok',
    days,
    live: liveStats.snapshot(),
    accounts,
    games,
    reports: { overdue: overdueReports },
    newAccountsPerDay,
    gamesPerDay,
    metrics: METRICS,
  });
}, 'โหลดสถิติไม่สำเร็จ');

// คลังเนื้อหาต่อโหมด/หมวด: whoami = entities เดี่ยว · blacksheep = คู่คำ · quiz = คำถาม (category เป็น null = ไม่มีหมวด)
// + releaseMode · modes = ค่า `features` ตัวเดียวกับที่ server ใช้ตัดสิน (AS-1 · T-2413) ให้หน้าแอดมินแสดงป้าย "ปิดอยู่" จากค่านี้ ไม่เดาเอง · ไม่มีค่าลับ
// blacksheep · quiz เปิดทั้งสองโหมดเสมอ · whoami ตาม GAME_MODE_WHOAMI (RM-18) · headsup (RM-19) · ฟิลด์เดิม (whoami · blacksheep · quiz) ไม่เปลี่ยน
const contentSummary = asyncHandler(async (req, res) => {
  const summary = await statsRepository.contentSummary();
  res.json({
    ...summary,
    releaseMode,
    modes: { blacksheep: true, quiz: true, whoami: features.whoami || features.whoamiWeb, headsup: features.headsup },
  });
}, 'โหลดสรุปเนื้อหาไม่สำเร็จ');

module.exports = { stats, contentSummary };
