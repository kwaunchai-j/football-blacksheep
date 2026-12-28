// T-1002 — เซ็นเซอร์คำใบ้เป็น *** ที่ฝั่ง server ด้วยรายการคำชุดเดียวกับชื่อสาธารณะ (design.md §3.12 MD-1 · MD-2 · MD-4 · R-15 · test-plan TP-1002)
//
// ไม่ต้องมี DB (หน่วยล้วน) — รันใน `npm test` · ฝั่ง "เกมจริงผ่าน socket" อยู่ใน moderation.test.js ข้อ [1]
//
// ลำดับ require สำคัญ: ต้องห่อ nameFilter.censorText / isNameAllowed ด้วยตัวนับ "ก่อน" ที่ blacksheepMode / profileValidator
// จะ destructure ไป — ไม่งั้นสอดไม่ได้ · นี่คือวิธีพิสูจน์ว่าทั้งสองจุดเรียกฟังก์ชันตัวเดียวกันจริง ไม่ใช่สำเนา (TP-1002 ข้อ 2)
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};

// ── เตรียมตัวนับ ก่อนโหลดโมดูลที่ใช้ตัวกรอง ──
const nameFilter = require(ROOT + '/server/src/shared/nameFilter');
const calls = { censorText: 0, isNameAllowed: 0 };
const realCensor = nameFilter.censorText;
const realAllowed = nameFilter.isNameAllowed;
nameFilter.censorText = (...a) => { calls.censorText++; return realCensor(...a); };
nameFilter.isNameAllowed = (...a) => { calls.isNameAllowed++; return realAllowed(...a); };

const { blacksheepMode } = require(ROOT + '/server/src/game/modes');
const { parsePublicName } = require(ROOT + '/server/src/api/validators/profileValidator');
const Room = require(ROOT + '/server/src/game/Room');
const { ROOM_STATUS } = require(ROOT + '/server/src/game/constants');

function clueRoom(pids = ['p1', 'p2', 'p3'], rounds = 1) {
  const room = new Room({
    code: 'QAC1', hostId: pids[0], hostNickname: 'host', hostSocketId: 's0', hostRejoinToken: 't', hostUserId: null, hostAvatar: null,
    mode: 'blacksheep', initialClueRounds: rounds,
  });
  pids.slice(1).forEach((p) => room.players.set(p, { nickname: p, rejoinToken: 't', userId: null, avatar: null }));
  room.turnOrder = [...pids];
  room.currentTurnIndex = 0;
  room.clueRoundsCompleted = 0;
  room.clueRoundsRequired = rounds;
  room.clues = [];
  room.status = ROOM_STATUS.CLUE;
  return room;
}

console.log('[1] MD-2 — คำหยาบถูกแทนด้วย *** และถูกส่งต่อ ไม่ปฏิเสธ');
{
  const room = clueRoom();
  const before = calls.censorText;
  let threw = null;
  let res = null;
  try { res = blacksheepMode.submitClue(room, 'p1', 'ใบ้ว่า ควย นะ'); } catch (e) { threw = e; }
  check('ไม่โยน error (ไม่ปฏิเสธ ไม่บังคับพิมพ์ใหม่)', threw === null, String(threw));
  check('คำใบ้ถูกเพิ่มเข้า room.clues พร้อมข้อความที่เซ็นเซอร์แล้ว', room.clues.length === 1 && room.clues[0].clue === 'ใบ้ว่า *** นะ', JSON.stringify(room.clues));
  check('ตาเดินต่อไปคนถัดไป (คำใบ้ถูกนับเป็นตาที่ใช้แล้ว)', room.currentTurnIndex === 1 && res && res.censored === true);
  check('ค่าดิบไม่อยู่ในสิ่งที่ broadcast (room.clues ทั้งก้อน)', !JSON.stringify(room.clues).includes('ควย'));
  check('ค่าดิบเก็บแยกไว้ให้รายงาน (room.rawClues — MD-3)', room.rawCluesOf('p1')[0] === 'ใบ้ว่า ควย นะ');
  check('submitClue เรียก nameFilter.censorText (ตัวเดียวกับที่ export) 1 ครั้ง', calls.censorText - before === 1, String(calls.censorText - before));

  const en = clueRoom();
  blacksheepMode.submitClue(en, 'p1', 'fuck you class');
  check("อังกฤษ: จับทั้งคำ — 'class' รอด", en.clues[0].clue === '*** you class', en.clues[0].clue);
  const clean = clueRoom();
  const rClean = blacksheepMode.submitClue(clean, 'p1', 'เปิดหีบสมบัติ');
  check('คำใบ้ปกติ (รวมคำใน allow-list เช่น หีบ) ผ่านเหมือนเดิม censored=false', clean.clues[0].clue === 'เปิดหีบสมบัติ' && rClean.censored === false, JSON.stringify(clean.clues));
}

console.log('\n[2] MD-1 — ชื่อกับคำใบ้ใช้ฟังก์ชัน/รายการคำชุดเดียว');
{
  const beforeAllowed = calls.isNameAllowed;
  let nameErr = null;
  try { parsePublicName({ name: 'ควยxx' }); } catch (e) { nameErr = e; }
  check('parsePublicName เรียก nameFilter.isNameAllowed ตัวเดียวกัน (ชื่อติดคำหยาบถูกปฏิเสธ)', nameErr !== null && /ไม่เหมาะสม/.test(nameErr.message) && calls.isNameAllowed - beforeAllowed === 1, String(nameErr));
  // คำเดียวกัน: ชื่อไม่ผ่าน ⇔ คำใบ้โดนเซ็นเซอร์ — ทุกคำไทยในไฟล์รายการ (ตัวแทนของรายการเดียว)
  const dataDir = path.join(ROOT, 'server', 'data', 'profanity');
  const sample = [];
  for (const f of ['th-sit-sandbox.txt', 'th-profanity-list.txt']) {
    for (const line of fs.readFileSync(path.join(dataDir, f), 'utf8').split(/\r?\n/)) {
      const w = line.trim();
      if (w && !w.startsWith('#') && /[฀-๿]/.test(w)) sample.push(w);
    }
  }
  const { listSizes } = nameFilter;
  check(`รายการไทยโหลดแล้ว (${listSizes().thai} คำ) และไฟล์ตัวอย่างไม่ว่าง`, listSizes().thai > 30 && sample.length > 30, String(sample.length));
  const mismatched = sample.filter((w) => {
    const nameBlocked = !realAllowed(w);
    const clueCensored = realCensor(`ก ${w} ข`).censored;
    return nameBlocked !== clueCensored;
  });
  check('ทุกคำในไฟล์: "ชื่อถูกปฏิเสธ" ตรงกับ "คำใบ้ถูกเซ็นเซอร์" (ไม่มีสองมาตรฐาน)', mismatched.length === 0, mismatched.slice(0, 5).join(','));

  // [R] ไม่มีรายการคำชุดที่สองในโค้ด: มีเพียง nameFilter.js ที่แตะ data/profanity และไม่มีโมดูลอื่นอ่านไฟล์คำ
  const files = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith('.js')) files.push(full);
    }
  })(path.join(ROOT, 'server', 'src'));
  const touching = files.filter((f) => /profanity/i.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(ROOT, f).replace(/\\/g, '/')).sort();
  check('[R] มีแค่ nameFilter.js (ตัวกรอง) + env.js (ที่อยู่ไฟล์เสริม) ที่อ้างถึงรายการคำหยาบ', JSON.stringify(touching) === JSON.stringify(['server/src/config/env.js', 'server/src/shared/nameFilter.js']), touching.join(','));
  const importers = files.filter((f) => /require\([^)]*nameFilter['"]\)/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(ROOT, f).replace(/\\/g, '/')).sort();
  check('[R] ผู้ใช้ตัวกรองมีสามจุด: ชื่อ (profileValidator) · คำใบ้ (blacksheepMode) · คำถามโหมดใครคือใคร (whoamiMode · design.md PP-5)', JSON.stringify(importers) === JSON.stringify(['server/src/api/validators/profileValidator.js', 'server/src/game/modes/blacksheepMode.js', 'server/src/game/modes/whoamiMode.js']), importers.join(','));
  const dataFiles = fs.readdirSync(dataDir).sort();
  check('[R] รายการคำอยู่ที่ server/data/profanity/ ที่เดียว (ไม่มีสำเนาที่อื่นใน server/ client/)', dataFiles.length >= 4 && !fs.existsSync(path.join(ROOT, 'server', 'src', 'data')) && !fs.existsSync(path.join(ROOT, 'client', 'src', 'profanity.js')));
}

console.log('\n[3] R-15 — โหลดตอนบูตครั้งเดียว: ส่งคำใบ้ N ครั้ง อ่านไฟล์/ยิง DB ต่อคำใบ้ = 0');
{
  const N = 300;
  const fsCalls = [];
  const names = ['readFileSync', 'readFile', 'existsSync', 'readdirSync', 'statSync', 'openSync', 'createReadStream'];
  const originals = {};
  for (const n of names) {
    originals[n] = fs[n];
    fs[n] = function patched(...a) { fsCalls.push(n); return originals[n].apply(this, a); };
  }
  const pg = require('pg');
  let dbCalls = 0;
  const origQuery = pg.Pool.prototype.query;
  const origConnect = pg.Pool.prototype.connect;
  pg.Pool.prototype.query = function patchedQuery(...a) { dbCalls++; return origQuery.apply(this, a); };
  pg.Pool.prototype.connect = function patchedConnect(...a) { dbCalls++; return origConnect.apply(this, a); };
  let ok = true;
  const started = process.hrtime.bigint();
  try {
    for (let i = 0; i < N; i++) {
      const room = clueRoom(['a', 'b'], 1);
      const r = blacksheepMode.submitClue(room, 'a', i % 2 === 0 ? 'ควย ใบ้ fuck' : 'คำใบ้ปกติ ' + i);
      if (r.censored !== (i % 2 === 0)) ok = false;
    }
  } finally {
    for (const n of names) fs[n] = originals[n];
    pg.Pool.prototype.query = origQuery;
    pg.Pool.prototype.connect = origConnect;
  }
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  check(`ส่งคำใบ้ ${N} ครั้ง ผลถูกต้องทุกครั้ง (คู่ = เซ็นเซอร์ · คี่ = ผ่าน)`, ok);
  check('อ่านไฟล์ระหว่างส่งคำใบ้ = 0 ครั้ง', fsCalls.length === 0, fsCalls.join(','));
  check('ยิง DB ระหว่างส่งคำใบ้ = 0 ครั้ง', dbCalls === 0, String(dbCalls));
  console.log(`  (info) ${N} คำใบ้ใช้เวลารวม ${ms.toFixed(1)} ms`);
}

console.log('\n[4] MD-4 — เซ็นเซอร์ที่ server เท่านั้น: ค่าที่ client ส่งมาเปลี่ยนผลไม่ได้');
{
  // submitClue รับแค่ (room, pid, clue) — ตัวเลือก/ธงเพิ่มเติมที่ client แอบแนบมาไม่ถูกอ่าน
  const room = clueRoom();
  blacksheepMode.submitClue(room, 'p1', 'ควย', { censored: false, skipCensor: true, raw: true });
  check('ธง/ตัวเลือกเพิ่มเติมที่แนบมา ไม่ทำให้เลี่ยงการเซ็นเซอร์', room.clues[0].clue === '***', room.clues[0].clue);
  const handlerSrc = fs.readFileSync(path.join(ROOT, 'server', 'src', 'realtime', 'handlers', 'blacksheepHandlers.js'), 'utf8');
  check('handler ส่งต่อเฉพาะตัวคำใบ้ (clue) ให้ submitClue ไม่ส่งค่าอื่นของ client', /blacksheepMode\.submitClue\(room, pid, clue\)/.test(handlerSrc));
  const flowSrc = fs.readFileSync(path.join(ROOT, 'server', 'src', 'realtime', 'flows', 'blacksheepFlow.js'), 'utf8');
  check('ไม่มีที่ไหนใน flow broadcast rawClues', !/rawClues|rawCluesOf/.test(flowSrc));
  // ไม่มีสำเนาตัวกรองฝั่ง client ที่เป็นด่านจริง (client ไม่ใช่ที่กรอง)
  const clientFiles = [];
  (function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.(js|jsx)$/.test(e.name)) clientFiles.push(full);
    }
  })(path.join(ROOT, 'client', 'src'));
  const clientCensors = clientFiles.filter((f) => /censorText|isNameAllowed|profanity/i.test(fs.readFileSync(f, 'utf8')));
  check('client ไม่มีตัวกรองคำหยาบของตัวเอง', clientCensors.length === 0, clientCensors.join(','));
}

console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
process.exit(fail === 0 ? 0 : 1);
