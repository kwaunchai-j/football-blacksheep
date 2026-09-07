const adTicketRepository = require('../db/repositories/adTicketRepository');
const walletRepository = require('../db/repositories/walletRepository');
const { generateSecretToken } = require('../game/random');
const { env } = require('../config/env');
const { AppError, ValidationError, TooManyRequestsError } = require('../shared/errors');

// ดูโฆษณาแลกเหรียญของ "สมาชิก" — สองก้าวเสมอ: ขอตั๋วก่อนดู แล้วเอาตั๋วมาขึ้นเงินหลังดูจบ
// ถ้าให้เหรียญจากคำขอเดียวจบ ใครก็ยิง endpoint ขอเหรียญรัวๆ ได้โดยไม่ต้องดูโฆษณาจริง
//
// ด่านกันฟาร์มเหรียญมี 3 ชั้น (ชั้นบนสุดอ่อนที่สุด):
//   1. adRewardLimiter  — ตาม IP กันยิงถล่ม
//   2. cooldown         — ต่อบัญชี กันกดรัวติดๆ กัน
//   3. โควตา 24 ชม.     — ต่อบัญชี เพดานจริงว่าวันหนึ่งแจกได้กี่เหรียญ
const DAILY_WINDOW_SECONDS = 24 * 60 * 60;

// 'mock' = โฆษณาจำลองไว้เทสต์ครบ flow ก่อน Google Ad Manager อนุมัติ (ห้ามเปิดบน production)
// 'gam'  = rewarded ad จริงของ Google Ad Manager
function activeProvider() {
  if (env.ads.mockRewarded) return 'mock';
  if (env.ads.gamRewardedAdUnit) return 'gam';
  return null;
}

// จงใจยังไม่ยอมแจกเหรียญให้ provider 'gam':
// หลักฐาน "ดูโฆษณาจบแล้ว" ตอนนี้มาจาก client ล้วนๆ (ตั๋ว + เวลาขั้นต่ำ) ซึ่งพอสำหรับโฆษณาจำลอง
// ตอน dev แต่ไม่พอกับเงินจริง — ใครก็ขอตั๋วแล้วรอ 5 วินาทีแล้วกดรับได้โดยไม่เคยเห็นโฆษณา
// ด่านที่ถูกต้องคือ Server-Side Verification ของ GAM (Google ยิง callback ที่เซ็นมาให้ verify)
// เปิดใช้ 'gam' ได้เมื่อ endpoint รับ SSV นั้นมีจริงแล้วเท่านั้น
function requireProvider() {
  const provider = activeProvider();
  if (provider === 'mock') return provider;
  if (provider === 'gam') {
    throw new AppError('โฆษณาจริงยังใช้แลกรางวัลไม่ได้ (ต้องต่อ server-side verification ของ GAM ก่อน)', 503);
  }
  throw new AppError('ยังไม่ได้เปิดใช้งานโฆษณาแลกรางวัล', 503);
}

// ข้อมูลที่ client ต้องใช้วาดปุ่ม/ตัวนับเวลา โดยไม่ต้องรู้ค่าคอนฟิกฝั่ง server
function rewardedAdConfig() {
  return {
    provider: activeProvider(),
    coins: env.coins.adReward,
    minWatchSeconds: env.ads.rewardMinWatchSeconds,
    dailyCap: env.ads.rewardDailyCap,
    cooldownSeconds: env.ads.rewardCooldownSeconds,
    gamNetworkCode: env.ads.gamNetworkCode,
    gamRewardedAdUnit: env.ads.gamRewardedAdUnit,
  };
}

async function issueTicket({ userId, ip, userAgent }) {
  const provider = requireProvider();

  const rewardedToday = await adTicketRepository.countRewardedWithin(userId, DAILY_WINDOW_SECONDS);
  if (rewardedToday >= env.ads.rewardDailyCap) {
    throw new TooManyRequestsError(
      `รับเหรียญจากโฆษณาครบ ${env.ads.rewardDailyCap} ครั้งแล้วใน 24 ชั่วโมงที่ผ่านมา กรุณากลับมาใหม่พรุ่งนี้`
    );
  }

  const sinceLast = await adTicketRepository.secondsSinceLastReward(userId);
  if (sinceLast !== null && sinceLast < env.ads.rewardCooldownSeconds) {
    const wait = env.ads.rewardCooldownSeconds - sinceLast;
    throw new TooManyRequestsError(`เพิ่งรับเหรียญไป กรุณารออีก ${wait} วินาที`);
  }

  const ticket = generateSecretToken(24);
  const row = await adTicketRepository.insertTicket({
    ticket,
    userId,
    provider,
    coins: env.coins.adReward,
    ttlSeconds: env.ads.rewardTicketTtlSeconds,
    ip,
    userAgent,
  });

  return {
    ticket: row.ticket,
    coins: row.coins,
    provider,
    minWatchSeconds: env.ads.rewardMinWatchSeconds,
    expiresAt: row.expires_at,
    remainingToday: env.ads.rewardDailyCap - rewardedToday,
  };
}

async function claimReward({ userId, ticket }) {
  const claimed = await adTicketRepository.claimTicket({
    ticket,
    userId,
    minWatchSeconds: env.ads.rewardMinWatchSeconds,
  });
  if (!claimed) throw await explainClaimFailure({ userId, ticket });

  // reference ผูกกับตั๋ว = เครดิตซ้ำจากตั๋วใบเดิมไม่ได้ แม้ตัว UPDATE ด้านบนจะกันไว้ชั้นหนึ่งแล้ว
  const { balance } = await walletRepository.credit(userId, claimed.coins, 'ad_reward', `ticket:${ticket}`);
  return { balance, coins: claimed.coins };
}

// ตั๋วที่ claim ไม่ผ่านต้องบอกสาเหตุให้ตรง ไม่งั้นผู้ใช้ที่ดูโฆษณาจบจริงแต่กดช้าไปจะไม่รู้ว่าต้องทำอะไรต่อ
async function explainClaimFailure({ userId, ticket }) {
  const row = await adTicketRepository.findTicket({ ticket, userId });
  if (!row) return new ValidationError('ไม่พบตั๋วรับเหรียญใบนี้ กรุณาดูโฆษณาใหม่อีกครั้ง');
  if (row.status === 'rewarded') return new ValidationError('ตั๋วใบนี้รับเหรียญไปแล้ว');
  if (row.status === 'rejected') return new ValidationError('ตั๋วใบนี้ถูกยกเลิกไปแล้ว');
  if (row.expired) return new ValidationError('ตั๋วหมดอายุแล้ว กรุณาดูโฆษณาใหม่อีกครั้ง');
  const wait = env.ads.rewardMinWatchSeconds - row.watched_seconds;
  return new ValidationError(`ยังดูโฆษณาไม่ครบเวลา กรุณารออีก ${Math.max(wait, 1)} วินาที`);
}

module.exports = { activeProvider, requireProvider, rewardedAdConfig, issueTicket, claimReward };
