const entityPairRepository = require('../../db/repositories/entityPairRepository');
const gameRepository = require('../../db/repositories/gameRepository');
const playerRepository = require('../../db/repositories/playerRepository');
const { features } = require('../../config/features');
const { awardBetaFrames } = require('../eventFrames');
const logger = require('../../shared/logger');
const { GameError } = require('../../shared/errors');
const { censorText } = require('../../shared/nameFilter');
const { stripControlChars } = require('../../shared/textClean');
const { shuffle, pickRandom } = require('../random');
const {
  ROOM_STATUS,
  EXTRA_CLUE_ROUNDS_ON_INCONCLUSIVE,
  INCONCLUSIVE_VOTE_LIMIT,
  MAX_CLUE_LENGTH,
} = require('../constants');

// โหมดแกะดำ: ทุกคนได้คำเดียวกันยกเว้น "แกะดำ" หนึ่งคนที่ได้คำใกล้เคียง
// ผลัดกันให้คำใบ้ครบตามจำนวนรอบที่ตั้งไว้ แล้วโหวตหาว่าใครคือแกะดำ

const REVEAL_STATUS = ROOM_STATUS.REVEAL;

async function startRound(room) {
  const entityPair = await entityPairRepository.findRandomPair(room.contentDifficulty());
  if (!entityPair) throw new GameError('ไม่พบคลังคำในระบบ กรุณาตั้งค่าฐานข้อมูลก่อน');

  if (!room.gameId) {
    room.gameId = await gameRepository.createGame(room.code);
  }

  const ids = room.playerIds();
  room.entityPair = entityPair;
  room.entityPairId = entityPair.id;
  room.blacksheepId = pickRandom(ids);
  room.turnOrder = shuffle(ids);
  room.currentTurnIndex = 0;
  room.clueRoundsCompleted = 0;
  room.clueRoundsRequired = room.initialClueRounds;
  room.clues = [];
  room.votes = new Map();
  room.inconclusiveCount = 0;
  room.readyPlayers = new Set();
  room.lastResult = null;
  room.roundNumber += 1;
  room.status = ROOM_STATUS.CLUE;
}

// เรียกหลังขยับ currentTurnIndex (submitClue/skipTurn) หรือหลังตัดผู้เล่นออกจาก turnOrder
// เพื่อเช็คว่าครบ 1 รอบเวียนหรือยัง ถ้าครบและถึงจำนวนรอบที่ต้องการแล้วค่อยเปิดโหวต
function handleTurnIndexWrap(room) {
  if (room.currentTurnIndex >= room.turnOrder.length) {
    room.currentTurnIndex = 0;
    room.clueRoundsCompleted += 1;
    if (room.clueRoundsCompleted >= room.clueRoundsRequired) {
      room.status = ROOM_STATUS.VOTING;
    }
  }
}

function advanceClueTurn(room) {
  room.currentTurnIndex += 1;
  handleTurnIndexWrap(room);
}

function currentTurnId(room) {
  return room.turnOrder[room.currentTurnIndex];
}

// คำใบ้ผ่านตัวกรองคำหยาบชุดเดียวกับชื่อสาธารณะ (design.md MD-1 · shared/nameFilter.js) ที่ฝั่ง server เท่านั้น (MD-4)
// ติดคำหยาบ = แทนด้วย *** แล้วส่งต่อ ไม่ปฏิเสธ ไม่บังคับพิมพ์ใหม่ (MD-2 — ตัวจับเวลาเดินอยู่ และรายการคำมี false positive)
// ค่าดิบเก็บไว้ในหน่วยความจำของห้อง (room.rawClues) เพื่อแนบไปกับรายงานให้คนตรวจเห็นของจริง (MD-3)
// — ห้ามใส่ลง room.clues ที่ถูก broadcast ให้ทุกคนเห็น
function submitClue(room, pid, clue) {
  if (room.status !== ROOM_STATUS.CLUE) throw new GameError('ยังไม่ถึงรอบให้คำใบ้');
  if (currentTurnId(room) !== pid) throw new GameError('ยังไม่ถึงตาคุณ');
  const trimmed = stripControlChars(clue || '').trim(); // NUL ทำให้เขียนรายงานลงฐานไม่ได้ (review.md #124)
  if (!trimmed) throw new GameError('กรุณาพิมพ์คำใบ้');
  if (trimmed.length > MAX_CLUE_LENGTH) throw new GameError('คำใบ้ยาวเกินไป');

  const { text: shown, censored } = censorText(trimmed);
  room.rememberRawClue(pid, trimmed);
  room.clues.push({ id: pid, nickname: room.nicknameOf(pid), clue: shown, skipped: false });
  advanceClueTurn(room);

  return { roundDone: room.status === ROOM_STATUS.VOTING, censored };
}

// เจ้าตัวกดข้ามตาเอง — ต้องเป็นตาของคนที่กดจริงเท่านั้น
function skipOwnTurn(room, pid) {
  if (room.status !== ROOM_STATUS.CLUE) throw new GameError('ยังไม่ถึงรอบให้คำใบ้');
  if (currentTurnId(room) !== pid) throw new GameError('ยังไม่ถึงตาคุณ');
  return skipTurn(room, 'voluntary');
}

// reason: 'timeout' (หมดเวลา 30 วิอัตโนมัติ) หรือ 'voluntary' (เจ้าตัวกดข้ามตาเอง)
function skipTurn(room, reason = 'timeout') {
  if (room.status !== ROOM_STATUS.CLUE) return null;
  const skippedId = currentTurnId(room);
  const skippedNickname = room.nicknameOf(skippedId);
  const voluntary = reason === 'voluntary';
  room.clues.push({
    id: skippedId,
    nickname: skippedNickname,
    clue: voluntary ? '(ข้ามตา)' : '(หมดเวลา)',
    skipped: true,
  });
  advanceClueTurn(room);

  return { roundDone: room.status === ROOM_STATUS.VOTING, skippedNickname, voluntary };
}

function submitVote(room, voterId, targetId) {
  if (room.status !== ROOM_STATUS.VOTING) throw new GameError('ยังไม่ถึงรอบโหวต');
  if (targetId === voterId) throw new GameError('โหวตตัวเองไม่ได้');
  if (targetId !== 'skip' && !room.has(targetId)) throw new GameError('ผู้เล่นที่โหวตไม่อยู่ในห้องแล้ว');
  room.votes.set(voterId, targetId);
  return { allVoted: room.votes.size >= room.turnOrder.length };
}

// หมดเวลาโหวต: คนที่ยังไม่โหวต (รวมคนที่หลุดรอกลับ) นับเป็น "ข้ามโหวต" แล้วสรุปผลด้วยกติกาเดิม (review.md #130)
function skipMissingVotes(room) {
  for (const pid of room.turnOrder) {
    if (!room.votes.has(pid)) room.votes.set(pid, 'skip');
  }
}

function tallyVotes(room) {
  const counts = new Map();
  for (const targetId of room.votes.values()) {
    counts.set(targetId, (counts.get(targetId) || 0) + 1);
  }
  let topId = null;
  let topCount = -1;
  let tie = false;
  for (const [id, count] of counts.entries()) {
    if (count > topCount) {
      topCount = count;
      topId = id;
      tie = false;
    } else if (count === topCount) {
      tie = true;
    }
  }
  return { eliminatedId: tie ? null : topId, counts };
}

async function resolveRound(room) {
  const { eliminatedId, counts } = tallyVotes(room);
  const voteCounts = [...counts.entries()].map(([id, count]) => ({
    nickname: id === 'skip' ? 'ข้ามโหวต' : room.nicknameOf(id),
    count,
  }));

  // เสมอ หรือ "ข้าม" ได้คะแนนสูงสุด -> ยังชี้ขาดไม่ได้ ไปให้คำใบ้กันต่ออีก 2 รอบแล้วโหวตใหม่
  // ครบ INCONCLUSIVE_VOTE_LIMIT ครั้งในรอบเดียว = ไม่ต่อแล้ว แกะดำชนะ ทางแต้ม/ผลเดียวกับแกะดำรอด (GR-6)
  const undecided = eliminatedId === null || eliminatedId === 'skip';
  if (undecided) room.inconclusiveCount += 1;
  if (undecided && room.inconclusiveCount < INCONCLUSIVE_VOTE_LIMIT) {
    room.clueRoundsRequired += EXTRA_CLUE_ROUNDS_ON_INCONCLUSIVE;
    room.status = ROOM_STATUS.CLUE;
    room.votes = new Map();
    return {
      inconclusive: true,
      inconclusiveCount: room.inconclusiveCount,
      inconclusiveLimit: INCONCLUSIVE_VOTE_LIMIT,
      voteCounts,
      clues: room.clues,
      clueRoundNumber: room.clueRoundsCompleted + 1,
      clueRoundsRequired: room.clueRoundsRequired,
      currentTurnNickname: room.nicknameOf(currentTurnId(room)),
      currentTurnId: currentTurnId(room),
    };
  }

  const eliminatedIsBlacksheep = !undecided && eliminatedId === room.blacksheepId;
  const outcome = eliminatedIsBlacksheep ? 'villagers_win' : 'blacksheep_win_survived';
  const pointsAwarded = awardPoints(room, eliminatedIsBlacksheep);

  room.status = ROOM_STATUS.REVEAL;
  room.readyPlayers = new Set();

  // ประกอบผลให้เสร็จก่อน await — ระหว่างบันทึกสถิติมีคนออกได้ (รอบอาจถูกยกเลิกและสถานะห้องถูกล้าง)
  const result = {
    inconclusive: false,
    reason: undecided ? 'inconclusive_limit' : undefined, // มีเฉพาะรอบที่จบเพราะโหวตไม่ได้ข้อสรุปครบ (ไม่มีใครถูกโหวตออก)
    eliminatedId: undecided ? null : eliminatedId,
    eliminatedNickname: undecided ? null : room.nicknameOf(eliminatedId),
    blacksheepId: room.blacksheepId,
    blacksheepNickname: room.nicknameOf(room.blacksheepId),
    majorityWord: room.entityPair.majorityWord,
    blacksheepWord: room.entityPair.blacksheepWord,
    category: room.entityPair.category,
    voteCounts,
    outcome,
    pointsAwarded,
    scoreboard: room.scoreboard(),
  };
  room.lastResult = result;
  await persistOutcome(room, outcome);
  return result;
}

// จับแกะดำได้ -> คนที่โหวตถูกได้คนละ 1 แต้ม
// จับไม่ได้ (โหวตผิดคนแบบชี้ขาด) -> แกะดำได้แต้มเท่ากับจำนวนคนที่ "ไม่ได้" โหวตถูก
function awardPoints(room, eliminatedIsBlacksheep) {
  const pointsAwarded = [];
  if (eliminatedIsBlacksheep) {
    for (const [voterId, targetId] of room.votes.entries()) {
      if (targetId === room.blacksheepId) {
        room.addPoints(voterId, 1);
        pointsAwarded.push({ nickname: room.nicknameOf(voterId), points: 1 });
      }
    }
    return pointsAwarded;
  }

  let correctVoterCount = 0;
  for (const targetId of room.votes.values()) {
    if (targetId === room.blacksheepId) correctVoterCount += 1;
  }
  const blacksheepPoints = room.turnOrder.length - correctVoterCount;
  room.addPoints(room.blacksheepId, blacksheepPoints);
  pointsAwarded.push({ nickname: room.nicknameOf(room.blacksheepId), points: blacksheepPoints });
  return pointsAwarded;
}

// สถิติเป็นข้อมูลรอง — เขียนไม่สำเร็จก็ไม่ควรทำให้เกมที่กำลังเล่นอยู่พัง
// บันทึกเฉพาะสถิติ — เล่นเกมจบ **ไม่ได้เหรียญ** (design.md CF-10/CF-11 · เคาะ 2026-11-25) จึงไม่คืนอะไรให้ชั้น realtime
//
// ผู้ที่ถูกนับในสถิติ = คนที่อยู่ใน room.turnOrder ตอนนี้: คนที่ออกกลางเกม (leaveRoom หรือหลุดเกิน grace
// period) ถูกถอดออกจาก turnOrder แล้วโดย handlePlayerRemoved · คนที่เน็ตหลุดแต่ยังอยู่ใน grace 20 วินาที "ยังอยู่"
async function persistOutcome(room, outcome) {
  // กรอบ beta แจกนอกการบันทึกสถิติ ไม่พึ่งแถวสถิติ และไม่ล้มการจบเกม (design.md RM-17)
  await awardBetaFrames(room, room.turnOrder);
  const blacksheepWon = outcome === 'blacksheep_win_survived';
  try {
    await gameRepository.recordRound({
      gameId: room.gameId,
      roundNumber: room.roundNumber,
      entityPairId: room.entityPairId,
      playerCount: room.turnOrder.length,
      outcome,
    });

    // ผลของทุกคนในเกมลงในทรานแซกชันเดียว (log รายเกม + ยอดรวม — design.md §2.3)
    // guest (ไม่มี userId) ถูกข้ามใน recordGameResults — ไม่มีบัญชีให้ผูกสถิติ
    // seasonStats ปิด (beta) = ข้ามทั้งก้อน ไม่ใช่ error ต่อผู้เล่น (T-2718)
    if (!features.seasonStats) return;
    await playerRepository.recordGameResults(
      room.gameId,
      room.turnOrder.map((id) => {
        const isBlacksheep = id === room.blacksheepId;
        return {
          userId: room.players.get(id)?.userId ?? null,
          won: isBlacksheep ? blacksheepWon : !blacksheepWon,
          wasBlacksheep: isBlacksheep,
          blacksheepWon,
        };
      })
    );
  } catch (err) {
    logger.error('Failed to persist round outcome:', err.message);
  }
}

// ผู้เล่นออกจากห้องกลางรอบ (ห้องยังมีคนพอเล่นต่อ) — คืน side effect ที่ชั้น realtime ต้องกระจายต่อ
function handlePlayerRemoved(room, pid) {
  // แกะดำออก (กดออก หรือหลุดจนหมดเวลารอ) ระหว่างใบ้/โหวต → รอบเล่นต่อไม่ได้ ให้ RoomManager ยกเลิกรอบ (GP-1 · review.md #125)
  // รอบที่เฉลยแล้วไม่ยกเลิกย้อนหลัง · แค่หลุดชั่วคราวไม่เข้าทางนี้ จึงไม่มีอะไรบอกใบ้ว่าใครคือแกะดำ
  if ((room.status === ROOM_STATUS.CLUE || room.status === ROOM_STATUS.VOTING) && pid === room.blacksheepId) {
    return { abortMessage: 'แกะดำออกจากห้อง รอบนี้ยกเลิก กลับห้องรอเพื่อเริ่มใหม่' };
  }

  if (room.status === ROOM_STATUS.CLUE) {
    const wasCurrentTurn = currentTurnId(room) === pid;
    const removedIndex = room.turnOrder.indexOf(pid);
    room.turnOrder = room.turnOrder.filter((id) => id !== pid);
    if (!wasCurrentTurn && removedIndex !== -1 && removedIndex < room.currentTurnIndex) {
      room.currentTurnIndex -= 1;
    }
    handleTurnIndexWrap(room);

    if (room.status === ROOM_STATUS.VOTING) {
      // ตาสุดท้ายในเฟสให้คำใบ้หลุดออกไป ข้ามไปเฟสโหวตทันที
      return { cluePhaseJustEnded: true };
    }
    return { cluePhaseUpdate: true };
  }

  if (room.status === ROOM_STATUS.VOTING) {
    room.turnOrder = room.turnOrder.filter((id) => id !== pid);
    room.votes.delete(pid);
    // โหวตที่ชี้คนที่ออกเป็นโมฆะ คนที่โหวตเขาได้สิทธิ์คืน (review.md #141) — ต้องลบก่อนนับว่าครบหรือยัง
    const voteReturnedTo = [...room.votes].filter(([, targetId]) => targetId === pid).map(([voterId]) => voterId);
    for (const voterId of voteReturnedTo) room.votes.delete(voterId);
    // votingUpdated: จำนวนคนโหวตเปลี่ยนแล้ว ต้องบอกทุกคนแม้ยังโหวตไม่ครบ (review.md #142)
    return { votingUpdated: true, voteReturnedTo, votingNowComplete: room.turnOrder.length > 0 && room.votes.size >= room.turnOrder.length };
  }

  if (room.status === ROOM_STATUS.REVEAL) {
    room.readyPlayers.delete(pid);
    return { readyNowComplete: room.readyPlayers.size >= room.playerCount() };
  }

  return {};
}

module.exports = {
  REVEAL_STATUS,
  startRound,
  currentTurnId,
  submitClue,
  skipTurn,
  skipOwnTurn,
  submitVote,
  skipMissingVotes,
  resolveRound,
  handlePlayerRemoved,
};
