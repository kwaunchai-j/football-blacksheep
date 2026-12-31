const entityRepository = require('../../db/repositories/entityRepository');
const gameRepository = require('../../db/repositories/gameRepository');
const playerRepository = require('../../db/repositories/playerRepository');
const { features } = require('../../config/features');
const { awardBetaFrames } = require('../eventFrames');
const logger = require('../../shared/logger');
const { GameError } = require('../../shared/errors');
const { shuffle } = require('../random');
const { ROOM_STATUS, WHOAMI_ENTITY_TYPES } = require('../constants');

// โหมดใครคือใคร — เล่นต่อหน้ากันในวง คนละเครื่อง (ผู้ใช้เคาะกติกาใหม่ 2026-12-31 แทนแบบพิมพ์ถาม-ตอบในแอปทั้งหมด)
// server ทำแค่: แจกตัวตนคนละ 1 ชื่อ · ให้ทุกคนเห็นของคนอื่น · ส่งของตัวเองให้เมื่อเจ้าตัวกดดู · หัวห้องสุ่มรอบใหม่
// ถาม ตอบ และทายกันปากเปล่า จึงไม่มีตา ไม่จับเวลา ไม่มีคะแนน

// ไม่มีเฟสผลรอบ/กดพร้อม — หัวห้องสุ่มรอบใหม่จากสถานะนี้ได้เลย (RoomManager#restartRound)
const REVEAL_STATUS = null;
const RESTART_STATUS = ROOM_STATUS.WHOAMI_PLAYING;

async function startRound(room) {
  const entities = await entityRepository.findRandomMany(room.playerCount(), room.contentDifficulty(), WHOAMI_ENTITY_TYPES);
  if (entities.length < room.playerCount()) {
    throw new GameError('รายชื่อนักเตะในระบบไม่พอสำหรับจำนวนผู้เล่น กรุณาเพิ่มในหน้าแอดมิน');
  }
  if (!room.gameId) {
    room.gameId = await gameRepository.createGame(room.code);
  }

  const ids = room.playerIds(); // อ่านหลัง await — คนที่ออกระหว่างกำลังสุ่มต้องไม่ได้ชื่อค้างอยู่ในวง
  const shuffled = shuffle(entities);
  room.assignments = new Map(ids.map((pid, i) => [pid, shuffled[i].name_th]));
  room.whoamiRevealed = new Set();
  room.roundNumber += 1;
  room.status = ROOM_STATUS.WHOAMI_PLAYING;
}

// เจ้าตัวขอดูชื่อของตัวเอง — คืน true ถ้าเป็นการเปิดครั้งแรกของรอบ
function revealMine(room, pid) {
  if (room.status !== ROOM_STATUS.WHOAMI_PLAYING) throw new GameError('ยังไม่ได้เริ่มรอบ');
  if (!room.assignments.has(pid)) throw new GameError('คุณไม่ได้อยู่ในรอบนี้');
  if (room.whoamiRevealed.has(pid)) return false;
  room.whoamiRevealed.add(pid);
  return true;
}

function handlePlayerRemoved(room, pid) {
  if (room.status !== ROOM_STATUS.WHOAMI_PLAYING) return {};
  room.assignments.delete(pid);
  room.whoamiRevealed.delete(pid);
  return { whoamiUpdated: true };
}

// บันทึกตอนหัวห้องจบรอบ (สุ่มรอบใหม่/กลับห้องรอ) — สถิติเป็นข้อมูลรอง เขียนไม่สำเร็จต้องไม่ทำให้เกมพัง (เหตุผลเดียวกับ blacksheepMode#persistOutcome)
// ทายกันปากเปล่า ระบบไม่รู้ว่าใครชนะ — นับแค่ว่าได้เล่น · กติกาการชนะของโหมดนี้ใน full ยังไม่มีใครเคาะ
async function persistOutcome(room) {
  // กรอบ beta แจกนอกการบันทึกสถิติ ไม่พึ่งแถวสถิติ และไม่ล้มการจบเกม (design.md RM-17)
  await awardBetaFrames(room, room.playerIds());
  try {
    // seasonStats ปิด (beta) = ข้ามทั้งก้อน ไม่ใช่ error ต่อผู้เล่น (T-2718)
    if (!features.seasonStats) return;
    await playerRepository.recordGameResults(
      room.gameId,
      room.playerIds().map((id) => ({
        userId: room.players.get(id)?.userId ?? null,
        won: false,
        wasBlacksheep: false,
        blacksheepWon: false,
      }))
    );
  } catch (err) {
    logger.error('Failed to persist whoami outcome:', err.message);
  }
}

module.exports = { REVEAL_STATUS, RESTART_STATUS, startRound, revealMine, persistOutcome, handlePlayerRemoved };
