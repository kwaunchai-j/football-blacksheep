const { env } = require('../config/env');
const { features } = require('../config/features');
const { withTransaction } = require('../db/pool');
const walletRepository = require('../db/repositories/walletRepository');
const { GameError, InsufficientCoinsError } = require('../shared/errors');

// คิวสุ่มหาผู้เล่น (requirement.md F-11 · design.md §3.11 MM-1…MM-12 · plan.md เฟส 11)
//
// · คิวเดียวทั้งระบบ ระดับมาตรฐาน (MM-1) · สมาชิกเท่านั้น — เป็นเจตนา คิวเป็นเหตุให้สมัคร (MM-2)
// · รอคิวฟรี (MM-3) · เช็ก coin_balance >= ค่าเข้า "ก่อนรับเข้าคิว" (MM-11 — ด่านป้องกันหลัก)
// · หัก 2 เหรียญ/คน "ตอนเกมเริ่มจริง" ทรานแซกชันเดียวทุกคน (MM-4/MM-5) — ใครหักไม่ผ่าน = ไม่มีใครถูกหัก เกมไม่เริ่ม
//   และรายงานเป็น error case ธรรมดา ห้าม hold เหรียญล่วงหน้า (MM-12)
// · คิวอยู่ในหน่วยความจำ process เดียว (design.md R-14) — ยอมรับได้เพราะรอคิวฟรี รีสตาร์ทแล้วไม่มีใครเสียของ
//   **ถ้าวันหนึ่งเปลี่ยนไปหักตอนเข้าคิว คิวต้องย้ายไปที่เก็บถาวรในการเปลี่ยนครั้งเดียวกัน**
// · ค่าตั้งของคิวอยู่ที่ env.matchmaking ที่เดียว (MM-7) — ห้าม hard-code กระจาย

// มีได้แค่สองคิว (MM-1) · ตอนนี้เปิดแค่ standard — คิว hard เป็นงานหลัง MVP (T-1103/T-1901) จึงปฏิเสธทุกโหมด
// ห้ามปล่อยให้ 'hard' หรือชื่ออื่นตกไปเข้าคิว standard เงียบ ๆ (ได้เกมคนละระดับ/ราคากับที่กด)
function assertQueueOpen(name) {
  if (name === undefined || name === null || name === 'standard') return;
  throw new GameError(name === 'hard' ? 'ยังไม่เปิดในรุ่นนี้' : 'ไม่มีคิวนี้');
}

const queue = []; // [{ userId, pid, socketId, publicName, avatar, excluded, joinedAt }] ตามลำดับเข้า

// การบล็อก (design.md BL-3): excluded = บัญชีที่จับคู่ด้วยกันไม่ได้ (ทั้งสองทิศ) อ่านตอนเข้าคิว · blockEpoch(บัญชี) ขยับเมื่อแถวบล็อกของบัญชีนั้นเปลี่ยนจริง
// ผู้ที่กำลังอ่านรายการอยู่จะรู้ว่าต้องอ่านใหม่ก่อนเข้าคิว
// นับแยกต่อบัญชี (security.md #72): การบล็อกของคนอื่นต้องไม่ทำให้ใครต้องอ่านใหม่
const blockChanges = new Map(); // userId -> จำนวนครั้งตั้งแต่ server ตื่น
const blockEpoch = (userId) => blockChanges.get(String(userId)) || 0;
const bumpBlockEpoch = (...userIds) => {
  for (const id of userIds) blockChanges.set(String(id), blockEpoch(id) + 1);
};

const compatible = (a, b) => !a.excluded.has(String(b.userId)) && !b.excluded.has(String(a.userId));

// เพดานการค้นกลุ่ม (design.md BL-3 · ค่าคงที่ทางเทคนิค): ค้นหนึ่งครั้งตรวจคู่ได้ไม่เกินนี้ ครบแล้วไม่เจอ = รอ
// ไม่มีเพดาน = คิวยาวที่คนบล็อกกันหนาแน่นทำให้ลองทุกชุดจน event loop ค้างทั้ง server
const MAX_PAIR_CHECKS = 10000;
// หัวกลุ่มหนึ่งคนใช้ได้ไม่เกินนี้ — คนหัวคิวที่หากลุ่มไม่เจอต้องไม่กินโควตาของคนข้างหลังจนหมด
const MAX_PAIR_CHECKS_PER_HEAD = 1000;
let resumeFrom = 1; // ตำแหน่งหัวกลุ่ม (หลังหัวคิว) ที่การค้นครั้งถัดไปเริ่มต่อ เมื่อครั้งก่อนหมดโควตา

// ต่อกลุ่มจากคนที่เลือกแล้ว โดยเลือกคนที่ไม่ขัดกับทุกคนที่เลือก — ถอยกลับไปลองคนถัดไปเมื่อไปต่อไม่ได้
function extendGroup(size, chosen, from, budget) {
  if (chosen.length === size) return chosen;
  for (let i = from; i <= queue.length - (size - chosen.length); i += 1) {
    let fits = true;
    for (const j of chosen) {
      if (budget.left === 0) return null;
      budget.left -= 1;
      if (!compatible(queue[i], queue[j])) {
        fits = false;
        break;
      }
    }
    if (!fits) continue;
    const found = extendGroup(size, [...chosen, i], i + 1, budget);
    if (found) return found;
  }
  return null;
}

// ไล่หัวกลุ่มตามลำดับเข้าคิว (คู่ที่บล็อกกันจึงไม่ทำให้คนอื่นค้าง) · คืนตำแหน่งในคิว (น้อยไปมาก) หรือ null
// หัวคิวได้ลองทุกครั้ง · หมดโควตาก่อนถึงท้ายคิว → ครั้งหน้าเริ่มต่อจากตำแหน่งที่ค้าง ทุกตำแหน่งจึงได้เป็นหัวกลุ่มในที่สุด
function findGroup(size) {
  const heads = queue.length - size + 1; // จำนวนตำแหน่งที่เป็นหัวกลุ่มได้
  const start = resumeFrom < heads ? resumeFrom : 1;
  let remaining = MAX_PAIR_CHECKS;
  for (let n = 0; n < heads; n += 1) {
    const head = n === 0 ? 0 : 1 + ((start + n - 2) % (heads - 1));
    const share = Math.min(MAX_PAIR_CHECKS_PER_HEAD, remaining);
    const budget = { left: share };
    const found = extendGroup(size, [head], head + 1, budget);
    if (found) {
      resumeFrom = 1;
      return found;
    }
    remaining -= share - budget.left;
    if (remaining === 0) {
      // โควตารวมตัดกลางหัวนี้ (ได้ไม่ครบส่วนของตัวเอง) → ครั้งหน้าเริ่มที่หัวนี้ · ไม่งั้นเริ่มหัวถัดไป
      resumeFrom = share < MAX_PAIR_CHECKS_PER_HEAD ? head : head + 1;
      return null;
    }
  }
  resumeFrom = 1;
  return null;
}

// ดึงกลุ่มที่เล่นด้วยกันได้ออกจากคิว (null = ยังไม่มี) · ผู้เรียกต้อง finishMatching(batch) เมื่อตั้งเกมเสร็จหรือล้ม
function takeMatch() {
  const group = findGroup(settings().size);
  if (!group) return null;
  const batch = group.map((i) => queue[i]);
  for (let k = group.length - 1; k >= 0; k -= 1) queue.splice(group[k], 1);
  for (const m of batch) matching.set(String(m.userId), m.socketId);
  return batch;
}

// บล็อก/เลิกบล็อกระหว่างอยู่ในคิว → แทนชุดของแถวนั้น (ไม่อยู่ในคิว = ไม่ทำอะไร)
function setExcluded(userId, excluded) {
  const i = position(userId);
  if (i !== -1) queue[i].excluded = excluded;
}

// คนที่ถูกดึงออกจากคิวแล้วแต่เกมยังตั้งไม่เสร็จ (กำลังหักเหรียญ) — userId → socketId (review.md #145)
// ช่วงนี้รับคำสั่งซ้อนไม่ได้: เข้าคิวซ้ำ = แถวค้าง+ถูกหักอีกรอบ · สร้าง/เข้าห้องจาก socket เดิม = เสียเหรียญโดยไม่ได้เล่น
const matching = new Map();
const MATCHING_MESSAGE = 'กำลังจับคู่ให้คุณอยู่ รอสักครู่';

function finishMatching(members) {
  for (const m of members) matching.delete(String(m.userId));
}

// ด่านของ createRoom/joinRoom/rejoinRoom — เฉพาะ socket ที่กำลังถูกจับคู่ (socket อื่นของบัญชีเดียวกันไม่กระทบเกมนั้น)
function assertSocketNotMatching(socketId) {
  if ([...matching.values()].includes(socketId)) throw new GameError(MATCHING_MESSAGE);
}

function settings() {
  return env.matchmaking;
}

function position(userId) {
  return queue.findIndex((q) => String(q.userId) === String(userId));
}

function pidTaken(pid) {
  return queue.some((q) => q.pid === pid);
}

// สถานะที่ส่งให้คนในคิว — ไม่มีชื่อคนอื่น (คิวไม่ใช่ห้อง ยังไม่ต้องรู้จักกัน)
// คนในคิวครบจำนวนแต่ยังไม่จับคู่ได้เฉพาะเมื่อมีการบล็อก — ตัวเลขจึงไม่เกิน needed-1 ไม่บอกใครว่ารอเพราะบล็อก (BL-3)
function statusFor(userId) {
  const cap = (n) => Math.min(n, settings().size - 1);
  return { waiting: cap(queue.length), needed: settings().size, position: cap(position(userId) + 1), entryCoins: features.queueFee ? settings().entryCoins : 0 };
}

function snapshot() {
  return queue.map((q) => ({ ...q }));
}

// รับเข้าคิว — ผู้เรียกต้อง await เช็คยอดเหรียญมาก่อน (MM-11) เพราะโมดูลนี้ไม่แตะฐานข้อมูลตอนเข้าคิว
//
// **pid มาจาก client เลือกเองได้ (แค่ต้องไม่ว่างและไม่ยาวเกิน) — ไม่ใช่ค่าที่เชื่อได้** (security.md #13)
// สองบัญชีคนละคนส่ง pid ค่าเดียวกันเข้าคิวพร้อมกันได้ (dedupe เดิมเช็คแค่ userId) แล้วพอคิวครบ
// startMatchedGame() พยายามยัดทั้งคู่เข้าห้องเดียวกันด้วย pid ซ้ำ → RoomManager.joinRoom throw
// 'คุณอยู่ในห้องนี้อยู่แล้ว' แบบไม่มี try/catch ห่อ → ห้องค้าง + คนที่ไม่ได้กดอะไรผิดไม่ได้ matchFound/matchFailed เลย
// (พิสูจน์แล้วโดย agent security 2026-09-20 — เรียกฟังก์ชันจริงในหน่วยความจำ) แก้ที่ต้นตอ: กันไม่ให้ pid ซ้ำ
// เข้าคิวพร้อมกันได้ตั้งแต่แรก จึงรับประกันได้ว่าทุก batch ที่ enqueue() คืนมามี pid ไม่ซ้ำกันเสมอ
// บัญชีเดิมจาก socket ใหม่ (เน็ตหลุดเงียบแล้วต่อใหม่ก่อน socket เก่าหมดเวลา) = รับช่วงตำแหน่งเดิมทันที ไม่เสียลำดับ (review.md #129)
// ตัดสินด้วย "บัญชี" เท่านั้น — คนอื่นที่ส่ง pid เดียวกันไม่เข้าเงื่อนไขนี้และยังถูก pidTaken ปฏิเสธ
function enqueue(entry) {
  if (matching.has(String(entry.userId))) throw new GameError(MATCHING_MESSAGE);
  const held = position(entry.userId);
  if (held !== -1) {
    const old = queue[held];
    if (old.socketId === entry.socketId) throw new GameError('คุณอยู่ในคิวแล้ว');
    if (entry.pid !== old.pid && pidTaken(entry.pid)) throw new GameError('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้าแล้วลองใหม่');
    // รับช่วงตำแหน่ง: รายการบล็อกที่เพิ่งอ่านมาใหม่กว่าของแถวเดิม จึงใช้ของคำขอนี้
    queue[held] = { ...entry, excluded: entry.excluded || old.excluded, joinedAt: old.joinedAt };
    return takeMatch();
  }
  if (pidTaken(entry.pid)) throw new GameError('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้าแล้วลองใหม่');
  queue.push({ ...entry, excluded: entry.excluded || new Set(), joinedAt: Date.now() });
  return takeMatch(); // ผู้เรียกต้อง finishMatching(batch) เมื่อตั้งเกมเสร็จหรือล้ม
}

// คืนแถวที่เอาออก (null = ไม่ได้อยู่ในคิว)
function dequeueByUser(userId) {
  const i = position(userId);
  if (i === -1) return null;
  return queue.splice(i, 1)[0];
}

function dequeueBySocket(socketId) {
  const i = queue.findIndex((q) => q.socketId === socketId);
  if (i === -1) return null;
  return queue.splice(i, 1)[0];
}

// เช็คยอดก่อนรับเข้าคิว (MM-11): เหรียญไม่พอ = ไม่ให้เข้าคิวเลย ไม่ใช่รอถึงตอนเกมเริ่ม
async function assertCanAfford(userId) {
  if (!features.queueFee) return; // คิวฟรี: ไม่เช็กยอด (design.md RM-5 · MM-11 ไม่ทำงานใน beta)
  const balance = await walletRepository.getBalance(userId);
  if (balance < settings().entryCoins) {
    throw new GameError(`เหรียญไม่พอสำหรับเข้าคิว (ต้องมีอย่างน้อย ${settings().entryCoins} เหรียญ · มี ${balance})`);
  }
  return balance;
}

// หักค่าเข้าจากทุกคนในเกมเดียวกันในทรานแซกชันเดียว (MM-5) — reference = match:<room_code>:user:<id> (MM-6)
// คืน [{ userId, balance }] · โยน MatchChargeError ที่บอกว่าใครหักไม่ผ่าน (MM-12) แล้วไม่มีใครถูกหัก
async function chargeEntry(roomCode, members) {
  if (!features.queueFee) return members.map((m) => ({ userId: m.userId, balance: null })); // คิวฟรี: ไม่หัก ไม่มีแถว match_entry (RM-5)
  const price = settings().entryCoins;
  return withTransaction(async (client) => {
    // ล็อกเรียงตาม userId เสมอ กัน deadlock เมื่อสองเกมมีคนซ้อนกัน (เป็นไปไม่ได้ในคิวเดียว แต่ถูกไว้ก่อน)
    const sorted = [...members].sort((a, b) => Number(a.userId) - Number(b.userId));
    const results = [];
    for (const m of sorted) {
      try {
        const { balance } = await walletRepository.applyDelta(client, {
          userId: m.userId,
          amount: -price,
          reason: 'match_entry',
          reference: `match:${roomCode}:user:${m.userId}`,
        });
        results.push({ userId: m.userId, balance });
      } catch (err) {
        if (err instanceof InsufficientCoinsError) {
          const e = new GameError('เหรียญไม่พอ');
          /** @type {any} */ (e).failedUserId = m.userId;
          throw e;
        }
        throw err;
      }
    }
    return results;
  });
}

module.exports = { blockEpoch, bumpBlockEpoch, takeMatch, setExcluded, assertQueueOpen, settings, statusFor, snapshot, enqueue, dequeueByUser, dequeueBySocket, assertCanAfford, chargeEntry, position, finishMatching, assertSocketNotMatching };
