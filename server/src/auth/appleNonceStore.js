const crypto = require('crypto');
const { env } = require('../config/env');
const { AppError } = require('../shared/errors');
const logger = require('../shared/logger');

// nonce ของ Sign in with Apple แบบ HMAC ไร้สถานะ (design.md MA-8 ข้อ 1–7 · plan.md T-1312 · UQ-24 · security.md #41)
//
// รูป: `v1.<exp>.<rand>.<mac>`
//   exp  = วินาที Unix ที่หมดอายุ (ตอนออก + TTL 10 นาที)
//   rand = สุ่ม 16 ไบต์ base64url
//   mac  = base64url(HMAC-SHA256(APPLE_NONCE_SECRET, "apple-nonce:v1." + exp + "." + rand))
//
// - **ออก**: ไม่เขียนอะไรลงหน่วยความจำหรือฐานเลย (ไม่มีที่เก็บของ nonce ที่ออก) → ยิงออกกี่ใบก็ไม่กินที่
// - **ใช้** (ลำดับตาม MA-8 ข้อ 3): (ก) รูปผิด (ข) mac ไม่ตรง — timingSafeEqual (ค) exp > now และ exp ≤ now + TTL + 60 วินาที
//   → `check()` · (ง) ตรวจ JWT ของ Apple (appleVerify) · (จ) บันทึกว่าใช้แล้วแบบอะตอมมิก → `markUsed()`
//   (ก)–(ง) ไม่ผ่าน = ไม่บันทึก (แอปลองซ้ำด้วย token ที่ถูกได้ภายใน TTL)
// - **ที่เก็บ "ใช้แล้ว"**: Map ในหน่วยความจำ key = sha256(rawNonce) · value = exp · **ไม่เก็บค่าดิบ** · แถวเกิดได้เฉพาะหลัง JWT
//   ของ Apple ผ่านแล้ว (คำขอปลอมจองช่องไม่ได้) · กวาดแถวที่พ้น exp แบบขี้เกียจ (ไม่มี setInterval ค้าง) · เพดานป้องกัน
//   100,000 แถว → 503 + log error (เพดานรวม 10,000 / 429 ของฉบับเก่าถอดแล้ว)
// - **markUsed ไม่มี await**: ตรวจและใส่ใน tick เดียว → คำขอที่แข่งกันด้วย nonce เดียว สำเร็จได้ครั้งเดียว
// - ความเสี่ยงที่ยอมรับ (MA-8 ข้อ 6): รีสตาร์ต = รายการ "ใช้แล้ว" หาย → nonce ที่ใช้ไปแล้วและยังไม่หมด exp ใช้ซ้ำได้ ≤ 10 นาที
//   (เฉพาะผู้ถือทั้ง identity token และ rawNonce) · process เดียว (C-5) — ถ้ารันหลาย instance ต้องกลับไป system-analyst
// - กุญแจ APPLE_NONCE_SECRET แยกจาก JWT_SECRET เสมอ (ห้ามใช้ร่วม) · production ไม่ตั้ง = ไม่บูต (FATAL_IN_PRODUCTION)
//   นอก production ถ้าไม่ตั้ง ใช้กุญแจสุ่มประจำ process (รีสตาร์ตแล้ว nonce เก่าใช้ไม่ได้ — พอสำหรับ dev)

const NONCE_VERSION = 'v1';
const NONCE_TTL_SECONDS = 10 * 60;
const NONCE_FUTURE_SKEW_SECONDS = 60;
const NONCE_MAX_USED = 100000;
const SWEEP_INTERVAL_SECONDS = 60;
const MAC_LABEL = `apple-nonce:${NONCE_VERSION}.`;

// รูปที่ยอมรับตรงตัว: exp เป็นเลขล้วน · rand = 16 ไบต์ base64url (22 ตัว) · mac = 32 ไบต์ base64url (43 ตัว)
const NONCE_SHAPE = /^v1\.(\d{1,12})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/;

const hashNonce = (nonce) => crypto.createHash('sha256').update(nonce, 'utf8').digest('hex');

/** @type {Buffer | null} */
let ephemeralSecret = null;
// กุญแจของ process: ค่าจาก env (ถอดรหัสแล้ว) · ไม่ตั้ง → production ปฏิเสธ (ปกติ validateEnv หยุดก่อนถึงตรงนี้) · dev ใช้กุญแจสุ่ม
function defaultSecret() {
  const configured = env.apple.nonceSecretBytes;
  if (configured.length > 0) return configured;
  if (env.isProduction) throw new Error('APPLE_NONCE_SECRET ไม่ได้ตั้งค่า');
  if (!ephemeralSecret) ephemeralSecret = crypto.randomBytes(32);
  return ephemeralSecret;
}

/**
 * @param {{ now?: () => number, secret?: () => (Buffer | string), ttlSeconds?: number, maxUsed?: number }} [deps]
 *   ฉีดนาฬิกา (ms) / กุญแจ / เพดานได้เพื่อเทสต์ (ไม่ต้องรอจริง)
 */
function createAppleNonceStore({ now = Date.now, secret = defaultSecret, ttlSeconds = NONCE_TTL_SECONDS, maxUsed = NONCE_MAX_USED } = {}) {
  /** @type {Map<string, number>} sha256(rawNonce) → exp (วินาที Unix) */
  const used = new Map();
  let lastSweepAt = 0;
  const nowSeconds = () => Math.floor(now() / 1000);

  const macOf = (exp, rand) => crypto.createHmac('sha256', secret()).update(`${MAC_LABEL}${exp}.${rand}`, 'utf8').digest();

  /** @returns {{ exp: number } | null} null = (ก) รูปผิด · (ข) mac ไม่ตรง · (ค) exp นอกช่วง */
  function validate(nonce) {
    if (typeof nonce !== 'string') return null;
    const m = NONCE_SHAPE.exec(nonce);
    if (!m) return null;
    const exp = Number(m[1]);
    // เทียบ mac แบบ "สตริง canonical" ไม่ใช่เทียบไบต์ที่ถอดแล้ว: mac 32 ไบต์ = 43 ตัว base64url ตัวท้ายมี 2 บิตที่ไม่ใช้ —
    // ถ้าถอดรหัสก่อนเทียบ ตัวท้าย 4 ค่าจะได้ไบต์เดียวกัน (nonce ใบเดียวมี 4 สตริง → ที่เก็บ "ใช้แล้ว" ที่คีย์ด้วยสตริงใช้ได้ 4 ครั้ง ·
    // security.md #44 · review.md #57) · เทียบกับสตริงที่เราเข้ารหัสเองต้องตรงทุกตัวอักษร จึงมีรูปที่ยอมรับได้รูปเดียว
    const given = Buffer.from(m[3], 'utf8');
    const expected = Buffer.from(macOf(m[1], m[2]).toString('base64url'), 'utf8');
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
    const t = nowSeconds();
    if (!(exp > t) || exp > t + ttlSeconds + NONCE_FUTURE_SKEW_SECONDS) return null;
    return { exp };
  }

  function sweepExpired() {
    const t = nowSeconds();
    for (const [key, exp] of used) {
      if (exp <= t) used.delete(key);
    }
    lastSweepAt = t;
  }

  /** @returns {{ nonce: string, expiresInSeconds: number }} ไม่เขียนอะไรลงที่ใดเลย */
  function issue() {
    const exp = nowSeconds() + ttlSeconds;
    const rand = crypto.randomBytes(16).toString('base64url');
    const mac = macOf(String(exp), rand).toString('base64url');
    return { nonce: `${NONCE_VERSION}.${exp}.${rand}.${mac}`, expiresInSeconds: ttlSeconds };
  }

  /** ขั้น (ก)–(ค) ก่อนตรวจ JWT — ไม่เปลี่ยนสถานะใด ๆ */
  function check(nonce) {
    return validate(nonce) !== null;
  }

  /**
   * ขั้น (จ) หลัง JWT ของ Apple ผ่านแล้ว: บันทึกว่าใช้แล้ว — true = เพิ่งใช้ครั้งแรก · false = รูป/mac/exp ผิด หรือเคยใช้แล้ว
   * ตรวจ (ก)–(ค) ซ้ำอีกรอบ (นาฬิกาเดินระหว่างรอ JWT · และกันผู้เรียกที่ข้ามขั้น check) แล้วตรวจ-และ-ใส่ใน tick เดียว ไม่มี await
   * @throws {AppError} 503 เมื่อรายการ "ใช้แล้ว" เต็มเพดานหลังกวาดแล้ว (สัญญาณผิดปกติ)
   */
  function markUsed(nonce) {
    const parsed = validate(nonce);
    if (!parsed) return false;
    const key = hashNonce(nonce);
    if (used.has(key)) return false;
    if (nowSeconds() - lastSweepAt >= SWEEP_INTERVAL_SECONDS) sweepExpired();
    if (used.size >= maxUsed) {
      sweepExpired();
      if (used.size >= maxUsed) {
        logger.error(`รายการ nonce ของ Apple ที่ใช้แล้วเต็มเพดาน ${maxUsed} แถว — ผิดปกติ (ต้องมีล็อกอิน Apple จริงเกินเพดานภายใน 10 นาที)`);
        throw new AppError('ระบบกำลังมีผู้เข้าสู่ระบบจำนวนมาก กรุณารอสักครู่แล้วลองใหม่', 503);
      }
    }
    used.set(key, parsed.exp);
    return true;
  }

  return {
    issue,
    check,
    markUsed,
    // สำหรับเทสต์เท่านั้น — อ่านที่เก็บ "ใช้แล้ว" เพื่อยืนยันว่าไม่มีค่าดิบ/นับจำนวน
    _inspect: () => ({ size: used.size, entries: [...used.entries()] }),
  };
}

const defaultStore = createAppleNonceStore();

module.exports = {
  NONCE_VERSION,
  NONCE_TTL_SECONDS,
  NONCE_FUTURE_SKEW_SECONDS,
  NONCE_MAX_USED,
  hashNonce,
  createAppleNonceStore,
  issueAppleNonce: defaultStore.issue,
  checkAppleNonce: defaultStore.check,
  markAppleNonceUsed: defaultStore.markUsed,
  appleNonceStore: defaultStore,
};
