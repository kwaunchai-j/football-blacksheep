const fs = require('fs');
const path = require('path');
const { env } = require('../config/env');
const logger = require('./logger');

// ตัวกรองคำหยาบ — ตะเข็บเดียวที่ design.md M-9 กำหนด: isNameAllowed(name) สำหรับชื่อสาธารณะ (PN-4)
// และ censorText(text) สำหรับคำใบ้กลางเกม (§3.12 MD-1/MD-2 · เฟส 10) — ทั้งสองใช้ "รายการคำชุดเดียวกัน"
//
// ที่มาของรายการ (ผู้ใช้เคาะ 2026-09-12 รอบสอง: รายการเปิดฟรีจาก GitHub · requirement.md R-7/R-8):
//   server/data/profanity/th-sit-sandbox.txt      คำรากไทยจาก SIT-SandBox/thai-bad-words (MIT)
//   server/data/profanity/th-profanity-list.txt   ไทยจาก censor-text/profanity-list (public domain)
//   server/data/profanity/en.txt                  อังกฤษจาก censor-text/profanity-list (public domain)
//   server/data/profanity/th-allow.txt            คำที่ดูเหมือนหยาบแต่ไม่ใช่ (หีบ · สัสดี …) — ห้ามจับ
//   + PROFANITY_EXTRA_WORDS_FILE                  ไฟล์ของเจ้าของระบบ เพิ่มคำได้โดยไม่ต้อง deploy (แค่รีสตาร์ท)
// ห้าม engineer แต่งรายการคำของตัวเองลงในโค้ดหรือไฟล์ที่นำเข้ามา — รายการที่ไม่มีใครเป็นเจ้าของจะกลายเป็นของถาวรที่ไม่มีใครดูแล
// ผู้ใช้รับทราบแล้วว่ารายการเหล่านี้ไม่ครบ และกันคนที่ตั้งใจเลี่ยงการสะกดไม่ได้ — ด่านจริงคือปุ่มรายงาน + ปิดบัญชีด้วยมือ (F-12)
//
// โหลดเข้าหน่วยความจำครั้งเดียวตอน require (design.md R-15: ห้ามอ่านไฟล์ต่อคำใบ้ — อยู่ในเส้นทางที่มีตัวจับเวลาเดินอยู่)
//
// วิธีจับ:
//   · ไทย   — ไม่มีช่องว่างคั่นคำ จึงจับแบบ substring · ยกเว้นตำแหน่งที่อยู่ในคำจากรายการ allow (เช่น "หีบ" มี "หี")
//   · อังกฤษ — จับเป็น "คำ" (คั่นด้วยอักขระที่ไม่ใช่ a-z) ไม่ใช่ substring: "class" ต้องไม่โดนเพราะ "ass"
//              สำหรับชื่อสาธารณะที่ไม่มีช่องว่าง คำอังกฤษจะถูกจับเมื่อชื่อทั้งชื่อ (ตัด _ และตัวเลข) เท่ากับคำหยาบ
//              หรือมีคำหยาบยาว ≥ 5 ตัวเป็นส่วนหนึ่ง (คำสั้น ๆ substring ให้ผลบวกปลอมเยอะเกินไป)

const DATA_DIR = path.join(__dirname, '..', '..', 'data', 'profanity');
const CENSOR = '***';

function readWordFile(file) {
  if (!file || !fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((w) => w.toLowerCase());
}

const THAI_RE = /[฀-๿]/;

function buildLists() {
  const raw = [
    ...readWordFile(path.join(DATA_DIR, 'th-sit-sandbox.txt')),
    ...readWordFile(path.join(DATA_DIR, 'th-profanity-list.txt')),
    ...readWordFile(path.join(DATA_DIR, 'en.txt')),
    ...readWordFile(env.profanityExtraWordsFile),
  ];
  const allow = readWordFile(path.join(DATA_DIR, 'th-allow.txt'));
  const thai = [...new Set(raw.filter((w) => THAI_RE.test(w)))].sort((a, b) => b.length - a.length);
  const latin = new Set(raw.filter((w) => !THAI_RE.test(w) && /^[a-z0-9' -]+$/.test(w)));
  return { thai, latin, allow: [...new Set(allow)] };
}

const LISTS = buildLists();

// readWordFile คืน [] เงียบๆ ถ้าไฟล์หาย (review.md Open Issue #30) — ไม่งั้นการกรองคำหยาบทั้งชื่อสาธารณะ
// และคำใบ้กลางเกม (เฟส 10) จะกลายเป็น no-op ทั้งระบบโดยไม่มีใครรู้จนกว่าจะมีคนร้องเรียน · ต้องเห็นตอนบูตทันที
if (LISTS.thai.length === 0 && LISTS.latin.size === 0) {
  logger.warn(`ตัวกรองคำหยาบโหลดรายการว่างเปล่า (${DATA_DIR}) — การกรองชื่อสาธารณะและคำใบ้จะไม่ทำอะไรเลย ตรวจว่าไฟล์ server/data/profanity/*.txt มีอยู่จริง`);
}

// ช่วง [start, end) ของทุกคำใน allow ที่ปรากฏใน text — ตำแหน่งเหล่านี้ห้ามจับเป็นคำหยาบ
function allowedSpans(text) {
  const spans = [];
  for (const word of LISTS.allow) {
    let from = 0;
    for (;;) {
      const at = text.indexOf(word, from);
      if (at === -1) break;
      spans.push([at, at + word.length]);
      from = at + 1;
    }
  }
  return spans;
}

function insideAllowed(spans, start, end) {
  return spans.some(([a, b]) => start >= a && end <= b);
}

// หาช่วงคำหยาบไทยใน text (lowercase แล้ว) คืน [[start, end], …] ไม่ซ้อนกัน
function findThaiHits(text) {
  const spans = allowedSpans(text);
  const hits = [];
  for (const word of LISTS.thai) {
    let from = 0;
    for (;;) {
      const at = text.indexOf(word, from);
      if (at === -1) break;
      const end = at + word.length;
      if (!insideAllowed(spans, at, end) && !hits.some(([a, b]) => at < b && end > a)) hits.push([at, end]);
      from = at + 1;
    }
  }
  return hits.sort((x, y) => x[0] - y[0]);
}

// ชื่อสาธารณะ — true = ใช้ได้ · เรียกจาก parsePublicName เท่านั้น (design.md M-9)
function isNameAllowed(name) {
  const lower = String(name).toLowerCase();
  if (findThaiHits(lower).length > 0) return false;
  const latinOnly = lower.replace(/[^a-z]/g, '');
  if (!latinOnly) return true;
  if (LISTS.latin.has(latinOnly)) return false;
  for (const word of LISTS.latin) {
    if (word.length >= 5 && /^[a-z]+$/.test(word) && latinOnly.includes(word)) return false;
  }
  return true;
}

// คำใบ้/ข้อความอิสระ — แทนคำหยาบด้วย *** แล้วส่งต่อ ไม่ปฏิเสธ (MD-2: ปฏิเสธกลางเกมที่มีตัวจับเวลาทำให้คนเสียรอบทั้งที่อาจเป็น false positive)
// คืน { text, censored } · censored = true เมื่อมีอะไรถูกแทน
function censorText(input) {
  const text = String(input ?? '');
  const lower = text.toLowerCase();
  const ranges = findThaiHits(lower);
  // อังกฤษ: จับทั้งคำ คั่นด้วยอักขระที่ไม่ใช่ตัวอักษรละติน
  const wordRe = /[a-z][a-z']*/g;
  let m;
  while ((m = wordRe.exec(lower)) !== null) {
    if (LISTS.latin.has(m[0])) ranges.push([m.index, m.index + m[0].length]);
  }
  if (ranges.length === 0) return { text, censored: false };
  ranges.sort((x, y) => x[0] - y[0]);
  let out = '';
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start < cursor) continue; // ซ้อนกับช่วงก่อนหน้า
    out += text.slice(cursor, start) + CENSOR;
    cursor = end;
  }
  out += text.slice(cursor);
  return { text: out, censored: true };
}

function listSizes() {
  return { thai: LISTS.thai.length, latin: LISTS.latin.size, allow: LISTS.allow.length };
}

module.exports = { isNameAllowed, censorText, listSizes, CENSOR };
