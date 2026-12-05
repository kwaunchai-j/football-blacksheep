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

const queue = []; // [{ userId, pid, socketId, publicName, avatar, joinedAt }] ตามลำดับเข้า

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
function statusFor(userId) {
  return { waiting: queue.length, needed: settings().size, position: position(userId) + 1, entryCoins: features.queueFee ? settings().entryCoins : 0 };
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
function enqueue(entry) {
  if (position(entry.userId) !== -1) throw new GameError('คุณอยู่ในคิวแล้ว');
  if (pidTaken(entry.pid)) throw new GameError('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้าแล้วลองใหม่');
  queue.push({ ...entry, joinedAt: Date.now() });
  return queue.length >= settings().size ? queue.splice(0, settings().size) : null;
}

function dequeueByUser(userId) {
  const i = position(userId);
  if (i === -1) return false;
  queue.splice(i, 1);
  return true;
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

module.exports = { assertQueueOpen, settings, statusFor, snapshot, enqueue, dequeueByUser, dequeueBySocket, assertCanAfford, chargeEntry, position };
