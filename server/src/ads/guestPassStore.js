const { generateSecretToken } = require('../game/random');
const { env } = require('../config/env');
const { GameError, ValidationError, TooManyRequestsError, AppError } = require('../shared/errors');

// บัตรผ่าน "สร้างห้องหนึ่งครั้ง" ของ guest ที่แลกมาจากการดูโฆษณา
//
// ทำไมเก็บในหน่วยความจำ ไม่ลงตาราง ad_reward_tickets เหมือนสมาชิก:
//   1. ตารางนั้นผูก user_id NOT NULL — guest ไม่มีบัญชีให้ผูก
//   2. กติกาที่ตกลงไว้คือ "จบเซสชัน guest แล้วไม่เหลืออะไรในระบบ" (record ของ guest ถูกลบทิ้งจริง
//      ดู roomFlow.applyRemovalOutcome) บัตรผ่านที่หายไปพร้อม process จึงตรงกับกติกานั้นพอดี
//   3. ห้องเกมทั้งหมดก็อยู่ในหน่วยความจำอยู่แล้ว (RoomManager) — บัตรผ่านที่อายุสั้นกว่าห้องมาก
//      ไม่ได้ทำให้ระบบทนความล้มเหลวได้แย่ลงกว่าเดิม
//
// ข้อแลกเปลี่ยนที่ต้องรู้: ถ้าวันหนึ่ง deploy หลายอินสแตนซ์ ทั้งบัตรผ่านนี้และตัวห้องเองจะพังพร้อมกัน
// (ต้องมี sticky session หรือย้าย state ออกไป Redis ทั้งคู่) — ไม่ใช่หนี้ที่ไฟล์นี้ก่อขึ้นใหม่

const PASS_TTL_MS = 30 * 60 * 1000; // บัตรผ่านที่แลกแล้วยังไม่ได้ใช้ อยู่ได้ครึ่งชั่วโมง
const MAX_TRACKED_GUESTS = 5000; // เพดานกันหน่วยความจำบวมจากการยิงขอตั๋วรัวๆ

const tickets = new Map(); // ticket -> { pid, issuedAt, expiresAt }
const guests = new Map(); // pid -> { pass, passExpiresAt, lastClaimAt }

function now() {
  return Date.now();
}

// กวาดของหมดอายุทิ้งตอนมีคนเรียกใช้ แทนการตั้ง setInterval ค้างไว้ (timer ที่ไม่มีใครใช้
// ก็ยังทำให้ process ไม่ยอมดับตอน shutdown ถ้าลืม unref)
function sweep() {
  const t = now();
  for (const [ticket, entry] of tickets) {
    if (entry.expiresAt <= t) tickets.delete(ticket);
  }
  for (const [pid, entry] of guests) {
    const passGone = !entry.pass || entry.passExpiresAt <= t;
    const cooldownGone = !entry.lastClaimAt || t - entry.lastClaimAt > env.ads.rewardCooldownSeconds * 1000;
    if (passGone && cooldownGone) guests.delete(pid);
  }
}

function guestEntry(pid) {
  let entry = guests.get(pid);
  if (!entry) {
    entry = { pass: null, passExpiresAt: 0, lastClaimAt: 0 };
    guests.set(pid, entry);
  }
  return entry;
}

function hasValidPass(pid) {
  const entry = guests.get(pid);
  return Boolean(entry?.pass && entry.passExpiresAt > now());
}

// ก้าวที่ 1: ขอตั๋วก่อนเริ่มดูโฆษณา (เหมือนฝั่งสมาชิก — ตั๋วคือหลักฐานว่าเริ่มดูตอนไหน)
function issueTicket({ pid, provider }) {
  sweep();
  if (guests.size >= MAX_TRACKED_GUESTS) {
    throw new AppError('ระบบโฆษณากำลังหนาแน่น กรุณาลองใหม่อีกครั้ง', 503);
  }

  const entry = guestEntry(pid);
  if (hasValidPass(pid)) {
    throw new ValidationError('คุณมีสิทธิ์สร้างห้องอยู่แล้ว ไม่ต้องดูโฆษณาซ้ำ');
  }
  const sinceLast = entry.lastClaimAt ? Math.floor((now() - entry.lastClaimAt) / 1000) : null;
  if (sinceLast !== null && sinceLast < env.ads.rewardCooldownSeconds) {
    throw new TooManyRequestsError(`เพิ่งดูโฆษณาไป กรุณารออีก ${env.ads.rewardCooldownSeconds - sinceLast} วินาที`);
  }

  const ticket = generateSecretToken(24);
  const ttlMs = env.ads.rewardTicketTtlSeconds * 1000;
  tickets.set(ticket, { pid, issuedAt: now(), expiresAt: now() + ttlMs });
  return { ticket, provider, minWatchSeconds: env.ads.rewardMinWatchSeconds };
}

// ก้าวที่ 2: ดูจบแล้วเอาตั๋วมาแลกบัตรผ่าน
function claimPass({ pid, ticket }) {
  sweep();
  const entry = tickets.get(ticket);
  if (!entry) throw new ValidationError('ไม่พบตั๋วใบนี้ กรุณาดูโฆษณาใหม่อีกครั้ง');
  // ตั๋วผูกกับ pid ที่ขอไว้ — กันคนอื่นหยิบตั๋วที่ไม่ใช่ของตัวเองไปแลก
  if (entry.pid !== pid) throw new ValidationError('ตั๋วใบนี้ไม่ใช่ของเซสชันนี้');

  const watchedSeconds = Math.floor((now() - entry.issuedAt) / 1000);
  if (watchedSeconds < env.ads.rewardMinWatchSeconds) {
    throw new ValidationError(`ยังดูโฆษณาไม่ครบเวลา กรุณารออีก ${env.ads.rewardMinWatchSeconds - watchedSeconds} วินาที`);
  }

  tickets.delete(ticket); // ตั๋วหนึ่งใบแลกได้ครั้งเดียว
  const guest = guestEntry(pid);
  guest.lastClaimAt = now();
  return { pass: grantPass(pid), minWatchSeconds: env.ads.rewardMinWatchSeconds };
}

// ออกบัตรผ่านให้ตรงๆ ใช้ทั้งตอนแลกจากตั๋ว และตอนคืนให้เพราะห้องถูกทิ้งก่อนเริ่มเกม
// (คู่ขนานกับการคืนเหรียญให้สมาชิกใน roomFlow.applyRemovalOutcome)
function grantPass(pid) {
  const entry = guestEntry(pid);
  entry.pass = generateSecretToken(24);
  entry.passExpiresAt = now() + PASS_TTL_MS;
  return entry.pass;
}

// ใช้ตอนสร้างห้องจริง — ใช้ได้ครั้งเดียว ใช้แล้วหายทันที
// โยน GameError เพราะจุดเรียกอยู่บน socket (ชั้น realtime แปลง error เป็น event gameError)
function consumePass({ pid, pass }) {
  sweep();
  const entry = guests.get(pid);
  if (!entry?.pass || entry.passExpiresAt <= now()) {
    throw new GameError('ต้องดูโฆษณาก่อนจึงจะสร้างห้องได้ (หรือเข้าสู่ระบบด้วย Google เพื่อใช้เหรียญ)');
  }
  if (entry.pass !== pass) {
    throw new GameError('สิทธิ์สร้างห้องไม่ถูกต้อง กรุณาดูโฆษณาใหม่อีกครั้ง');
  }
  entry.pass = null;
  entry.passExpiresAt = 0;
  return true;
}

// ใช้ในเทสต์เท่านั้น — กันสถานะค้างข้ามเคส
function _reset() {
  tickets.clear();
  guests.clear();
}

module.exports = { issueTicket, claimPass, grantPass, consumePass, hasValidPass, _reset };
