const adTicketRepository = require('../db/repositories/adTicketRepository');
const walletRepository = require('../db/repositories/walletRepository');
const { generateSecretToken } = require('../game/random');
const { env } = require('../config/env');
const { AppError, NotFoundError, TooManyRequestsError } = require('../shared/errors');

// ดูโฆษณาแลกเหรียญ (rewarded · AdMob + SSV) ของสมาชิกและ guest — design.md §3.6 AD-2/AD-3/AD-8
// ฝั่งนี้มีหน้าที่ "ออกตั๋ว" และ "บอกสถานะตั๋ว" เท่านั้น — **เหรียญไม่ได้มาจากที่นี่เลย**: client รายงานว่าดูจบไม่มีผลกับยอด (AD-2)
// เหรียญมาจาก SSV callback ของ AdMob เท่านั้น (admobSsvService · T-1603) · POST /api/ads/rewarded/claim ถอดแล้ว
//
// ด่านกันฟาร์มเหรียญ:
//   1. adRewardLimiter  — ตาม IP กันยิงถล่ม (ที่ route)
//   2. เพดานรายวัน      — env.coins.dailyFreeCap (CF-4) นับจากสมุดบัญชีตามวันปฏิทิน Asia/Bangkok (CF-5) ด้วยคิวรีเดียวกับ §3.9
//                         เช็กตอนออกตั๋ว (ที่นี่) และตอน callback (T-1603 ในทรานแซกชันเดียวกับเครดิต) — ห้ามมีตัวนับแยก
//   3. cooldown         — AD_REWARD_COOLDOWN_SECONDS default 0 (AD-9) ตั้ง > 0 เมื่อไหร่จึงบังคับ

// ด่านแรกสุดคือสวิตช์ ADS_REWARDED_ENABLED (design.md AD-1) — ปิดอยู่ = ไม่มี provider เลย ไม่ว่าจะตั้งค่าอื่นไว้อย่างไร
// 'mock' = โฆษณาจำลองไว้เทสต์ครบ flow (ห้ามเปิดบน production — ด่านนั้นอยู่ที่ validateEnv และไม่เกี่ยวกับสวิตช์นี้)
// provider จริงของเว็บ (GAM/AdSense) ถูกถอดแล้ว (design.md AD-15 · 2026-11-25) — provider จริงตัวต่อไปคือ 'admob' + SSV (เฟส 16)
// ระหว่างนี้ production จึงไม่มี provider เลย → requireProvider() ตอบ 503 เสมอ
function activeProvider() {
  if (!env.ads.rewardedEnabled) return null;
  if (env.ads.mockRewarded) return 'mock';
  return null;
}

// ตัวบอกว่าโหมดจำลอง (mock) ทำงานอยู่ไหม — การออกตั๋วไม่ใช้ตัวนี้แล้ว (ดู requireRewardedEnabled) เหลือไว้ให้ T-1604 จัดการ provider/mock ต่อ
// (design.md AD-12 · tests/ads-off-switch.test.js ยังอ้างถึง)
function requireProvider() {
  const provider = activeProvider();
  if (provider === 'mock') return provider;
  throw new AppError('ยังไม่ได้เปิดใช้งานโฆษณาแลกรางวัล', 503);
}

// ข้อมูลที่ client ต้องใช้วาดปุ่ม/ตัวนับเวลาของโฆษณาแลกเหรียญ โดยไม่ต้องรู้ค่าคอนฟิกฝั่ง server
function rewardedAdConfig() {
  return {
    // enabled = สวิตช์ ADS_REWARDED_ENABLED · provider = ตัวที่จะทำงานจริง (null ได้แม้ enabled ถ้าไม่มี provider ตั้งไว้)
    // client ต้องเช็คทั้งคู่ก่อนวาดปุ่ม — ปิดแล้วต้องไม่วาดเลย ไม่ใช่วาดแล้วกดไม่ได้ (design.md AD-2)
    enabled: env.ads.rewardedEnabled,
    provider: activeProvider(),
    coins: env.coins.adReward,
    dailyCap: env.coins.dailyFreeCap,
    cooldownSeconds: env.ads.rewardCooldownSeconds,
  };
}

// ออกตั๋วต้องมีสวิตช์เปิดเท่านั้น (AD-1) — ไม่ผูกกับ provider ของโหมด mock: ตั๋วที่ออกที่นี่เป็นของ AdMob เสมอ (provider='admob' · AD-15)
// ส่วน mock (AD-12) เป็นเรื่องของตัวประมวลผล callback (T-1604) ไม่ใช่ของการออกตั๋ว
function requireRewardedEnabled() {
  if (!env.ads.rewardedEnabled) throw new AppError('ยังไม่ได้เปิดใช้งานโฆษณาแลกรางวัล', 503);
}

// ตอบจำนวนคลิปเป็นหน่วยที่ผู้ใช้เข้าใจ: เพดานเป็น "เหรียญ" · 1 คลิป = coins.adReward เหรียญ
function clipsLeft(earnedToday) {
  return Math.max(0, Math.floor((env.coins.dailyFreeCap - earnedToday) / env.coins.adReward));
}

async function issueTicket({ userId, ip, userAgent }) {
  requireRewardedEnabled();

  // เพดานรายวันจากสมุดบัญชี (วันปฏิทินไทย) — ตั๋วที่ออกไปแล้วแต่ยังไม่ถูกเครดิตไม่นับ จึงต้องเช็กซ้ำตอน callback (AD-8)
  const earnedToday = await walletRepository.earnedFreeToday(userId);
  if (earnedToday + env.coins.adReward > env.coins.dailyFreeCap) {
    const clipsPerDay = Math.floor(env.coins.dailyFreeCap / env.coins.adReward);
    throw new TooManyRequestsError(`รับเหรียญจากโฆษณาครบ ${clipsPerDay} ครั้งแล้วสำหรับวันนี้ (รีเซ็ตเที่ยงคืนเวลาไทย) กรุณากลับมาใหม่พรุ่งนี้`);
  }

  if (env.ads.rewardCooldownSeconds > 0) {
    const sinceLast = await adTicketRepository.secondsSinceLastReward(userId);
    if (sinceLast !== null && sinceLast < env.ads.rewardCooldownSeconds) {
      throw new TooManyRequestsError(`เพิ่งรับเหรียญไป กรุณารออีก ${env.ads.rewardCooldownSeconds - sinceLast} วินาที`);
    }
  }

  const ticket = generateSecretToken(24);
  const row = await adTicketRepository.insertTicket({
    ticket,
    userId,
    provider: 'admob',
    coins: env.coins.adReward,
    ttlSeconds: env.ads.rewardTicketTtlSeconds,
    ip,
    userAgent,
  });

  return {
    ticket: row.ticket,
    coins: row.coins,
    provider: 'admob',
    expiresAt: row.expires_at,
    remainingToday: clipsLeft(earnedToday),
  };
}

// poll สั้น ๆ หลังดูจบ — บอกว่า SSV callback ให้เหรียญแล้วหรือยัง (AD-3) · ดูได้เฉพาะตั๋วของเจ้าของ: ของคนอื่น/ไม่มี ตอบเหมือนกัน (404)
// ไม่คืนตัว ticket กลับ (client มีอยู่แล้ว) และไม่คืนอะไรที่เปิดโครงภายใน
async function getTicketStatus({ userId, ticket }) {
  const row = await adTicketRepository.findTicket({ ticket, userId });
  if (!row) throw new NotFoundError('ไม่พบตั๋วรับเหรียญใบนี้');
  const status = row.status === 'issued' && row.expired ? 'expired' : row.status;
  return { status, coins: row.coins, expiresAt: row.expires_at, rewardedAt: row.rewarded_at };
}

// โฆษณาแบนเนอร์ (AdSense display) — ไม่แจกเหรียญ ไม่มีตั๋ว ไม่มีโควตา จึงไม่มี service อื่นนอกจากบอกค่าคอนฟิก (design.md DA-1/DA-3)
// ค่าว่างทั้งสาม = ยังไม่มีบัญชี AdSense · client ต้องไม่วาดกล่องโฆษณาเลยในกรณีนั้น
function displayAdConfig() {
  return {
    client: env.ads.adsenseClient,
    slotLobby: env.ads.adsenseSlotLobby,
    slotResult: env.ads.adsenseSlotResult,
  };
}

// รูปทรงของ GET /api/ads/config — ทั้งสอง key ต้องมีเสมอแม้ค่าจะว่าง (design.md DA-4)
function adsConfig() {
  return { rewarded: rewardedAdConfig(), display: displayAdConfig() };
}

module.exports = { activeProvider, requireProvider, requireRewardedEnabled, rewardedAdConfig, displayAdConfig, adsConfig, issueTicket, getTicketStatus };
