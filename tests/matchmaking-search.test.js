// เพดานการค้นกลุ่มของคิว (design.md BL-3) — ใช้โมดูลคิวตรง ๆ ไม่ต้องมีฐานข้อมูล
//   node tests/matchmaking-search.test.js
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
process.env.MATCH_SIZE = '3';
const matchmaking = require(ROOT + '/server/src/game/matchmaking');

let passed = 0;
let failed = 0;
const check = (name, ok, extra = '') => {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !extra ? '' : ` :: ${extra}`}`);
};

// นับการตรวจคู่จากการถามรายการบล็อก — การตรวจคู่หนึ่งครั้งถามไม่เกิน 2 ครั้ง
let asked = 0;
class CountingSet extends Set {
  has(value) {
    asked += 1;
    return super.has(value);
  }
}
const MAX_ASKED = 2 * 10000;

const entry = (id, excluded = []) => ({ userId: id, pid: `p${id}`, socketId: `s${id}`, publicName: `n${id}`, avatar: null, excluded: new CountingSet(excluded.map(String)) });
const queued = () => matchmaking.snapshot().map((q) => q.userId);
const idsOf = (batch) => (batch ? batch.map((m) => m.userId) : null);
const clearQueue = () => {
  for (const id of queued()) matchmaking.dequeueByUser(id);
};
// ค้นหนึ่งครั้ง พร้อมจำนวนการตรวจและเวลา
const search = () => {
  asked = 0;
  const started = Date.now();
  const batch = matchmaking.takeMatch();
  if (batch) matchmaking.finishMatching(batch);
  return { batch: idsOf(batch), asked, ms: Date.now() - started };
};

// คิวหนาแน่น: สองฝั่ง ฝั่งเดียวกันบล็อกกันหมด — คู่ที่เข้ากันได้มีมาก แต่ไม่มีกลุ่มสามคนเลย
const DENSE = 120;
const denseIds = Array.from({ length: DENSE }, (_, i) => i + 1);
function fillDense() {
  for (const id of denseIds) {
    const batch = matchmaking.enqueue(entry(id, denseIds.filter((other) => other !== id && other % 2 === id % 2)));
    if (batch) return idsOf(batch);
  }
  return null;
}

function reference(queue) {
  const fits = (a, b) => !a.excluded.has(String(b.userId)) && !b.excluded.has(String(a.userId));
  for (let i = 0; i < queue.length; i += 1) {
    for (let j = i + 1; j < queue.length; j += 1) {
      if (!fits(queue[i], queue[j])) continue;
      for (let k = j + 1; k < queue.length; k += 1) if (fits(queue[i], queue[k]) && fits(queue[j], queue[k])) return [i, j, k];
    }
  }
  return null;
}

// คิวปกติ (บล็อกประปราย) ต้องได้กลุ่มเดียวกับการค้นครบทุกชุดตามลำดับเข้าคิว ทุกครั้งที่มีคนเข้า
function normalQueue(label, firstId) {
  let seed = 7;
  const random = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  const mirror = [];
  let groups = 0;
  let longest = 0;
  let mismatch = '';
  for (let n = 0; n < 400 && !mismatch; n += 1) {
    const id = firstId + n;
    const blocks = mirror.filter(() => random() < 0.45).map((q) => q.userId);
    mirror.push(entry(id, blocks));
    const found = reference(mirror);
    const expected = found ? found.map((i) => mirror[i].userId) : null;
    const got = idsOf(matchmaking.enqueue(entry(id, blocks)));
    if (got) matchmaking.finishMatching(got.map((userId) => ({ userId })));
    if (JSON.stringify(got) !== JSON.stringify(expected)) mismatch = `คนที่ ${n}: ได้ ${JSON.stringify(got)} ควรได้ ${JSON.stringify(expected)}`;
    if (found) {
      groups += 1;
      for (const i of [...found].reverse()) mirror.splice(i, 1);
    }
    longest = Math.max(longest, mirror.length);
  }
  check(label, !mismatch && groups > 100 && longest >= 4, mismatch || `กลุ่ม ${groups} · คิวยาวสุด ${longest}`);
  clearQueue();
}

normalQueue('คิวปกติ: ได้กลุ่มเหมือนค้นครบทุกชุด', 10000);

check('คิวหนาแน่น 120 คน: ไม่มีกลุ่ม ไม่มีใครถูกดึงออก', fillDense() === null && queued().length === DENSE);
const dense = search();
check('ค้นหนึ่งครั้งตรวจคู่ไม่เกิน 10,000 ครั้ง และจบเร็ว', dense.batch === null && dense.asked > 0 && dense.asked <= MAX_ASKED && dense.ms < 1000, JSON.stringify(dense));

// สามคนท้ายคิวเล่นด้วยกันได้ (บล็อกคนข้างหน้าทุกคน) — คนข้างหน้าที่หาไม่เจอต้องไม่บังพวกเขาตลอดไป
const late = [901, 902, 903];
let lateBatch = null;
for (const id of late) {
  const batch = matchmaking.enqueue(entry(id, denseIds));
  if (batch) {
    lateBatch = idsOf(batch);
    matchmaking.finishMatching(batch);
  }
}
let searches = 0;
let worst = 0;
while (!lateBatch && searches < 40) {
  const result = search();
  searches += 1;
  worst = Math.max(worst, result.asked);
  lateBatch = result.batch;
}
check('คนท้ายคิวได้เล่นภายในการค้นไม่กี่ครั้ง · ทุกครั้งยังอยู่ใต้เพดาน', JSON.stringify(lateBatch) === JSON.stringify(late) && searches <= 20 && worst <= MAX_ASKED, JSON.stringify({ lateBatch, searches, worst }));
check('คนข้างหน้ายังอยู่ในคิวครบ', queued().length === DENSE);

// หัวคิวได้ลองก่อนทุกครั้ง แม้การค้นครั้งก่อนค้างอยู่กลางคิว: มีคนที่เข้ากับหัวคิวได้เข้ามา = จับคู่ทันที
search();
const newcomer = matchmaking.enqueue(entry(904, denseIds.filter((id) => id !== 1 && id !== 2)));
if (newcomer) matchmaking.finishMatching(newcomer);
check('หัวคิวที่มีคู่แล้วถูกจับก่อน', JSON.stringify(idsOf(newcomer)) === JSON.stringify([1, 2, 904]), JSON.stringify(idsOf(newcomer)));
clearQueue();

normalQueue('หลังคิวหนาแน่นระบายออก: คิวปกติกลับมาเรียงตามลำดับเข้าเหมือนเดิม', 20000);

console.log(`\nผ่าน ${passed} · ไม่ผ่าน ${failed}`);
process.exit(failed ? 1 : 0);
