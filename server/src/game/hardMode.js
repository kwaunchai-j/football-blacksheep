const { withTransaction } = require('../db/pool');
const walletRepository = require('../db/repositories/walletRepository');
const itemRepository = require('../db/repositories/itemRepository');
const entityPairRepository = require('../db/repositories/entityPairRepository');
const entityRepository = require('../db/repositories/entityRepository');
const quizQuestionRepository = require('../db/repositories/quizQuestionRepository');
const { generateSecretToken } = require('./random');
const { GameError, InsufficientCoinsError } = require('../shared/errors');
const { isMember } = require('../auth/membership');
const { WHOAMI_ENTITY_TYPES } = require('./constants');

// โหมด hard — requirement.md F-10 [เคาะ 2026-09-13] · design.md §2.4 · plan.md T-804/T-808
//
//   · ระดับความยากขั้นต้น (standard = คลังคำ/คำถามทั้งหมดที่เล่นฟรีอยู่วันนี้) ฟรีตลอดไป — ห้ามล็อกของเก่า
//   · hard = เนื้อหาชั้น difficulty 'ยาก' เท่านั้น (ชั้นนี้มีอยู่แล้วในตาราง entities / quiz_questions)
//   · จ่ายได้ 2 แบบ: ต่อครั้ง (hard_mode_pass — วันนี้ 5 เหรียญ IT-9) หรือซื้อขาด (hard_mode_unlock — วันนี้ 100 เหรียญ)
//     **ราคาอ่านจาก item_catalog.price_coins เสมอ ห้ามฝังตัวเลขในโค้ดนี้** (มีเทสต์ตรึง: items.test.js [5])
//   · ในห้องที่สร้างเอง หัวห้องจ่ายคนเดียว ทุกคนในห้องเล่น hard ได้ · เจ้าของสิทธิ์ถาวรไม่ถูกหักต่อครั้งอีก
//   · หัก "ตอนเกมเริ่มจริง" (startRound จากห้องรอ) · รอบถัดไปของเกมเดียวกัน (กดพร้อมต่อเนื่อง) ไม่หักซ้ำ
//     กลับห้องรอแล้วเริ่มใหม่ = เกมใหม่ = หักใหม่
//   · จ่ายแล้วเกมถูกยกเลิกกลางคัน — ไม่คืนเหรียญ (F-10) client ต้องเตือนก่อนหัก (T-809)
//
// "ครั้ง" นิยามโดย DEV ว่า = การเริ่มเกมจากห้องรอหนึ่งครั้ง (ไม่ใช่ต่อรอบใบ้) — requirement.md ไม่ได้นิยามละเอียดกว่านี้

const DIFFICULTIES = ['standard', 'hard'];
const HARD_TIER = 'ยาก';

function parseDifficulty(value) {
  return DIFFICULTIES.includes(value) ? value : 'standard';
}

// ต้องมีเนื้อหาชั้นยากพอสำหรับโหมดนั้นก่อนหักเหรียญ — หักแล้วเกมเริ่มไม่ได้เพราะคลังว่างคือความผิดพลาดที่รับไม่ได้
async function assertHardContentAvailable(room) {
  let ok = true;
  if (room.mode === 'blacksheep') ok = (await entityPairRepository.countByDifficulty(HARD_TIER)) > 0;
  else if (room.mode === 'quiz') ok = (await quizQuestionRepository.countByDifficulty(HARD_TIER)) > 0;
  else if (room.mode === 'whoami') ok = (await entityRepository.countByDifficulty(HARD_TIER, WHOAMI_ENTITY_TYPES)) >= room.playerCount();
  if (!ok) throw new GameError('คลังระดับยากของโหมดนี้ยังมีไม่พอ กรุณาเลือกระดับมาตรฐาน');
}

// หักค่าเข้าโหมด hard จากหัวห้อง — เรียกก่อน mode.startRound ตอนเริ่มเกมจากห้องรอเท่านั้น
// คืน { charged, price, balance } · เจ้าของสิทธิ์ถาวร → charged=false ไม่แตะกระเป๋า
async function chargeHost(room, hostUser) {
  if (room.difficulty !== 'hard') return { charged: false };
  if (!hostUser) throw new GameError('โหมดยากต้องล็อกอิน (หัวห้องจ่ายด้วยเหรียญ)');
  await assertHardContentAvailable(room);

  return withTransaction(async (client) => {
    const host = (await client.query('SELECT account_kind FROM users WHERE id = $1 FOR UPDATE', [hostUser.id])).rows[0];
    // สิทธิ์ถาวร (hard_mode_unlock) เป็นของสมาชิกเท่านั้น (GA-4) · ผู้ที่ไม่ใช่สมาชิกจ่ายได้เฉพาะเมื่อ hard_mode_pass.guest_allowed = true (IT-8 · Q-12)
    if (isMember(host)) {
      if ((await itemRepository.ownedQty(hostUser.id, itemRepository.ITEM.HARD_MODE_UNLOCK, client)) > 0) {
        return { charged: false, unlocked: true };
      }
    } else if (!(await itemRepository.guestAllowed(itemRepository.ITEM.HARD_MODE_PASS, client))) {
      throw new GameError('บัญชีผู้เล่นชั่วคราว (guest) เล่นโหมดยากไม่ได้ในขณะนี้ — สมัครสมาชิกก่อน');
    }
    const price = await itemRepository.priceOf(itemRepository.ITEM.HARD_MODE_PASS, client);
    if (price === null) throw new GameError('โหมดยากยังไม่เปิดขาย');
    try {
      // reference สุ่มต่อการเริ่มเกม — ไม่ใช่ idempotency ของ HTTP แต่ต้องไม่ซ้ำเพราะ unique (reason, reference)
      const { balance } = await walletRepository.applyDelta(client, {
        userId: hostUser.id,
        amount: -price,
        reason: 'item_purchase',
        reference: `item:hardpass:${room.code}:${generateSecretToken(8)}`,
      });
      return { charged: true, price, balance };
    } catch (err) {
      if (err instanceof InsufficientCoinsError) {
        throw new GameError(`เหรียญไม่พอสำหรับโหมดยาก (ต้องใช้ ${price} เหรียญ)`);
      }
      throw err;
    }
  });
}

module.exports = { DIFFICULTIES, HARD_TIER, parseDifficulty, chargeHost, assertHardContentAvailable };
