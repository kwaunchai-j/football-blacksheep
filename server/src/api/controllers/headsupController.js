const headsupRepository = require('../../db/repositories/headsupRepository');
const frameRepository = require('../../db/repositories/frameRepository');
const asyncHandler = require('../middlewares/asyncHandler');
const headsupDeckToken = require('../../game/headsupDeckToken');
const headsupArt = require('../../game/headsupArt');
const { BETA_FRAME_CODE } = require('../../game/eventFrames');
const { features } = require('../../config/features');
const { AppError, NotFoundError, ValidationError } = require('../../shared/errors');
const logger = require('../../shared/logger');
const { parseCategoryBody, parseDeckBody } = require('../validators/headsupValidator');
const { parseIdParam } = require('../validators/common');

// เกมทายนักเตะบนหัว — ฝั่งผู้เล่น: ต้องมี Bearer (MA-11 — guest ก็มี token) · ซื้อหมวดใช้ POST /api/items/:code/purchase เดิม
// (รหัสสินค้า = headsup_cat_<code>) จึงไม่มี endpoint ซื้อของตัวเองที่นี่

const categories = asyncHandler(async (req, res) => {
  res.json({ categories: await headsupArt.withArt(await headsupRepository.listForPlayer(req.user.id)) });
}, 'โหลดหมวดนักเตะไม่สำเร็จ');

const FILE_HEADERS = new Set(['cache-control', 'content-type', 'content-length', 'etag', 'last-modified']); // header ของไฟล์รูป ไม่ให้ค้างไปกับคำตอบที่เป็นข้อผิดพลาด

// รูปที่เจ้าของแอปวางเองต่อหมวด (game/headsupArt.js) — ต้องมี Bearer เหมือนเส้นอื่น (MA-11) · URL มี ?v= จึงให้แอปแคชได้นาน
const image = asyncHandler(async (req, res, next) => {
  const file = await headsupArt.imageFileOf(req.params.code);
  if (!file) throw new NotFoundError('ไม่พบรูปของหมวดนี้');
  // Cache-Control ใส่ผ่าน headers ของ sendFile = ติดเฉพาะเมื่อพบไฟล์แล้ว · ไฟล์หายหรือถูกล็อกหลังอ่านรายการ → 404 ที่ไม่ถูกแคช แอปวาดเสื้อแทน (#99)
  res.sendFile(file, { dotfiles: 'allow', acceptRanges: false, cacheControl: false, headers: { 'Cache-Control': 'private, max-age=2592000' } }, (err) => {
    if (!err) return;
    if (res.headersSent) {
      // ส่งไปบางส่วนแล้วอ่านไฟล์ต่อไม่ได้ (ดิสก์เสีย) → ตัดการเชื่อมต่อ ให้แอปเห็นว่าโหลดล้มแล้ววาดเสื้อ ไม่ค้างรอไบต์ที่ไม่มา (security #59 ฉ)
      if (err.code !== 'ECONNABORTED') logger.warn(`รูปหมวด Heads Up: ส่งไฟล์ไม่ครบ (${err.code ?? err.message})`);
      res.destroy();
      return;
    }
    if (err.status !== 404) logger.warn(`รูปหมวด Heads Up: ส่งไฟล์ไม่ได้ (${err.code ?? err.message})`);
    for (const name of res.getHeaderNames()) if (FILE_HEADERS.has(name)) res.removeHeader(name);
    next(new NotFoundError('ไม่พบรูปของหมวดนี้'));
  });
}, 'โหลดรูปหมวดไม่สำเร็จ');

// คืนชุดการ์ด + deckToken แบบไม่เก็บสถานะ (RM-19 ข้อ 3) — minSec คำนวณที่ server จากชุดที่แจกจริง ไม่รับจาก client
// (ขอ count: 1 แล้วเรียก /finish ทันทีต้องไม่ได้กรอบ — U-46)
const deck = asyncHandler(async (req, res) => {
  const { codes, count, seconds } = parseDeckBody(req.body);
  const players = await headsupRepository.drawDeck(req.user.id, codes, count);
  const minSec = headsupDeckToken.minSecFor({ seconds, requested: count, dealt: players.length });
  const deckToken = headsupDeckToken.issue({ userId: req.user.id, seconds, minSec });
  res.json({ players, deckToken });
}, 'เตรียมชุดนักเตะไม่สำเร็จ');

// "เล่นจบ 1 เกม" จากเกมที่ไม่มีห้อง (RM-19): ตรวจ deckToken แล้วแจกกรอบ beta ผ่านทางแจกกรอบกิจกรรมเดิม (idempotent ด้วย PK ของ user_frames)
// · ไม่ผ่านข้อใด → 400 ข้อความเดียวกันหมด (ไม่รั่วว่าตกข้อไหน) · ไม่บันทึกคะแนน/ผลเกม ไม่มีแถว games
// · ตรวจผ่านแต่แจกล้ม → 500 (token ยังดี แอปลองซ้ำได้ภายในหน้าต่างของ token ถึง issuedAt + seconds + 3600)
// · คืน { granted, newlyGranted } — newlyGranted = เพิ่งได้ครั้งแรกในคำขอนี้ (แอปแสดงแถบแจ้งเดียวกับ RM-17) · betaFrame ปิด (full) → ทั้งสองเป็น false
const finish = asyncHandler(async (req, res) => {
  const verdict = headsupDeckToken.verify(req.body?.deckToken, req.user.id);
  if (!verdict.ok) throw new ValidationError('ไม่นับเป็นเกมที่เล่นจบ');
  if (!features.betaFrame) return res.json({ granted: false, newlyGranted: false });
  let result;
  try {
    result = await frameRepository.grantEventFrame(req.user.id, BETA_FRAME_CODE);
  } catch (err) {
    logger.error(`แจกกรอบ beta จาก Heads Up ให้ user ${req.user.id} ไม่สำเร็จ:`, err.message);
    throw new AppError('บันทึกกรอบไม่สำเร็จ ลองใหม่', 500);
  }
  return res.json({ granted: true, newlyGranted: result.newlyGranted === true });
}, 'บันทึกกรอบไม่สำเร็จ ลองใหม่');

// ----- แอดมิน (ด่าน requireAdmin อยู่ที่ route) -----

const adminList = asyncHandler(async (req, res) => {
  res.json({ categories: await headsupRepository.listForAdmin() });
}, 'โหลดหมวดไม่สำเร็จ');

const adminCreate = asyncHandler(async (req, res) => {
  const data = parseCategoryBody(req.body, { requireCode: true });
  const id = await headsupRepository.create({ ...data, entityIds: data.entityIds ?? [] });
  res.status(201).json({ id });
}, 'สร้างหมวดไม่สำเร็จ');

const adminUpdate = asyncHandler(async (req, res) => {
  await headsupRepository.update(parseIdParam(req.params.id), parseCategoryBody(req.body, { requireCode: false }));
  res.status(204).end();
}, 'แก้ไขหมวดไม่สำเร็จ');

const adminRemove = asyncHandler(async (req, res) => {
  await headsupRepository.remove(parseIdParam(req.params.id));
  res.status(204).end();
}, 'ลบหมวดไม่สำเร็จ');

module.exports = { categories, image, deck, finish, adminList, adminCreate, adminUpdate, adminRemove };
