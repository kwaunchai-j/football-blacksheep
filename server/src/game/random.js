const crypto = require('crypto');
const { customAlphabet } = require('nanoid');

// ตัดตัวอักษร/ตัวเลขที่อ่านสับสน (0/O, 1/I) ออก เพราะโค้ดห้องต้องบอกกันปากเปล่าได้
const generateRoomCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 5);

// ความลับที่เดาไม่ได้ (ใช้กับ rejoin token, ตั๋วดูโฆษณา ฯลฯ) — ต้องใช้ CSPRNG ไม่ใช่ Math.random
function generateSecretToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('hex');
}

// เทียบความลับแบบ constant-time กัน timing attack (ยาวไม่เท่ากันถือว่าไม่ตรงทันที)
function safeCompare(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1); // เดาลำดับไม่ได้ (ใช้สลับตัวเลือกคำถาม — design.md GP-3)
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

module.exports = { generateRoomCode, generateSecretToken, safeCompare, shuffle, pickRandom };
