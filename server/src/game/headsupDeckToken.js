const crypto = require('crypto');
const { env } = require('../config/env');

// deckToken ของเกม Heads Up (design.md §3.17 RM-19 ข้อ 3 · plan.md T-2721)
//
// รูป: `hd1.<userId>.<issuedAt>.<seconds>.<minSec>.<mac>` · ไม่เก็บสถานะที่ server (ไม่มีตาราง) · การแจกซ้ำถูกกันด้วย PK ของ user_frames
// · mac = HMAC-SHA256 (base64url) ของข้อความ `hd1.<userId>.<issuedAt>.<seconds>.<minSec>` ด้วยกุญแจย่อยที่ HKDF จากความลับของ server
//   (info ตายตัว) — ไม่เพิ่ม env ใหม่ · ไม่ใช้ความลับดิบเป็นกุญแจ HMAC ตรง ๆ
// · server พิสูจน์ไม่ได้ว่า "เล่นจริงบนเครื่อง" — พิสูจน์ได้แค่ว่าบัญชีนี้ขอชุดคำแล้วเวลาผ่านครบ (ยอมรับได้เพราะรางวัลเป็นกรอบฟรี)

const PREFIX = 'hd1';
const HKDF_INFO = 'futdiva/headsup-deck/v1';
const ALLOWED_SECONDS = [30, 60, 90];
const GRACE_EARLY_SEC = 3; // นาฬิกาเครื่อง/เครือข่ายคลาดได้เล็กน้อยก่อนถึง minSec
const WINDOW_AFTER_SEC = 3600; // เวลาจริงยาวกว่า seconds ได้ถึง 1 ชม. (สายเข้า/สลับแอปหยุดเวลา · RM-19 รอบแปด · T-2724) — เดิม 600
const MIN_FLOOR_SEC = 5; // เวลาขั้นต่ำของชุดที่การ์ดหมดเองเพราะหมวดมีรายชื่อไม่พอ
const MAX_TOKEN_LENGTH = 200;
const SHAPE = /^hd1\.(\d{1,18})\.(\d{1,12})\.(30|60|90)\.(\d{1,3})\.([A-Za-z0-9_-]{43})$/;

let cached = { secret: null, key: null };
function subKey() {
  const secret = env.jwtSecret;
  if (!secret) throw new Error('ไม่มีความลับของ server สำหรับเซ็น deckToken');
  if (cached.secret !== secret) {
    cached = { secret, key: Buffer.from(crypto.hkdfSync('sha256', Buffer.from(secret, 'utf8'), Buffer.alloc(0), HKDF_INFO, 32)) };
  }
  return cached.key;
}

const macOf = (message) => crypto.createHmac('sha256', subKey()).update(message).digest('base64url');

// minSec ที่ server คำนวณเอง (U-46): การ์ดที่แจกจริง n น้อยกว่า count ที่ขอ = หมวดมีรายชื่อไม่พอ การ์ดหมดก่อนเวลาได้จริง
// → max(min(seconds, n), 5) · ไม่งั้น (ผู้เรียกขอน้อยเอง เช่น count: 1) → seconds เต็ม · กันการขอชุดสั้นแล้วจบเร็ว
function minSecFor({ seconds, requested, dealt }) {
  if (dealt < requested) return Math.max(Math.min(seconds, dealt * 1), MIN_FLOOR_SEC);
  return seconds;
}

function issue({ userId, seconds, minSec, issuedAt = Math.floor(Date.now() / 1000) }) {
  const body = [PREFIX, String(userId), String(issuedAt), String(seconds), String(minSec)].join('.');
  return `${body}.${macOf(body)}`;
}

// ตรวจตามลำดับของ RM-19: รูปถูก → mac ตรง (timingSafeEqual) → userId = ผู้เรียก → ไม่เร็วเกิน (≥ issuedAt + minSec − 3) → ไม่เก่าเกิน (≤ issuedAt + seconds + 3600)
// คืน { ok } เท่านั้น — ไม่บอกว่าตกข้อไหน (ห้ามรั่วรายละเอียดให้คนลองเดา)
function verify(token, userId, nowSec = Math.floor(Date.now() / 1000)) {
  try {
    if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) return { ok: false };
    const m = SHAPE.exec(token);
    if (!m) return { ok: false };
    const [, tokenUserId, issuedAtText, secondsText, minSecText, mac] = m;
    const body = token.slice(0, token.lastIndexOf('.'));
    const expected = Buffer.from(macOf(body), 'utf8');
    const given = Buffer.from(mac, 'utf8');
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return { ok: false };
    if (tokenUserId !== String(userId)) return { ok: false };
    const issuedAt = Number(issuedAtText);
    const seconds = Number(secondsText);
    const minSec = Number(minSecText);
    if (!Number.isSafeInteger(issuedAt) || !ALLOWED_SECONDS.includes(seconds) || !Number.isInteger(minSec) || minSec < 1 || minSec > seconds) return { ok: false };
    if (nowSec < issuedAt + minSec - GRACE_EARLY_SEC) return { ok: false };
    if (nowSec > issuedAt + seconds + WINDOW_AFTER_SEC) return { ok: false };
    return { ok: true, issuedAt, seconds, minSec };
  } catch {
    return { ok: false };
  }
}

module.exports = { issue, verify, minSecFor, ALLOWED_SECONDS, HKDF_INFO, GRACE_EARLY_SEC, WINDOW_AFTER_SEC, MIN_FLOOR_SEC };
