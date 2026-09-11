const entityRepository = require('../../db/repositories/entityRepository');
const gameRepository = require('../../db/repositories/gameRepository');
const { GameError } = require('../../shared/errors');
const { shuffle } = require('../random');
const {
  ROOM_STATUS,
  WHOAMI_ANSWERS,
  WHOAMI_MAX_TURNS,
  WHOAMI_SCORE_QUESTION_CAP,
  MAX_WHOAMI_QUESTION_LENGTH,
} = require('../constants');

// โหมดใครคือใคร: แต่ละคนได้ entity ลับ 1 ตัว (คนอื่นเห็น ตัวเองไม่เห็น)
// ผลัดตาถามคำถาม yes/no คนถัดไปในเทิร์นเกี่ยวกับตัวตนตัวเอง หรือทายตัวตนตัวเองแทนก็ได้ในตาของตัวเอง
// ทายถูกให้แต้มตามจำนวนคำถามที่ใช้ไป (น้อยกว่า = เยอะกว่า)

const REVEAL_STATUS = ROOM_STATUS.WHOAMI_REVEAL;

async function startRound(room) {
  const ids = room.playerIds();
  const entities = await entityRepository.findRandomMany(ids.length);
  if (entities.length < ids.length) {
    throw new GameError('คลังตัวตนในระบบไม่พอสำหรับจำนวนผู้เล่น กรุณาเพิ่มในหน้าแอดมิน');
  }
  if (!room.gameId) {
    room.gameId = await gameRepository.createGame(room.code);
  }

  const shuffledEntities = shuffle(entities);
  room.whoamiEntities = new Map(entities.map((e) => [e.id, e]));
  room.assignments = new Map(ids.map((pid, i) => [pid, shuffledEntities[i].id]));
  room.whoamiTurnOrder = shuffle(ids);
  room.whoamiTurnIndex = 0;
  room.whoamiTurnsUsed = new Map();
  room.finishedPids = new Set();
  room.questionLog = [];
  room.whoamiTurnsTaken = 0;
  room.pendingQuestion = null;
  room.whoamiLastResult = null;
  room.roundNumber += 1;
  room.status = ROOM_STATUS.WHOAMI_TURN;
}

function currentTurnId(room) {
  return room.whoamiTurnOrder[room.whoamiTurnIndex];
}

// คนที่ถึงตาปัจจุบันจะ "ถาม" คนนี้เสมอ (คนถัดไปในเทิร์น ไม่ให้เลือกเอง กันความซับซ้อน)
function nextTargetId(room) {
  const n = room.whoamiTurnOrder.length;
  if (n === 0) return null;
  return room.whoamiTurnOrder[(room.whoamiTurnIndex + 1) % n];
}

function askQuestion(room, askerId, targetId, questionText) {
  if (room.status !== ROOM_STATUS.WHOAMI_TURN) throw new GameError('ยังไม่ถึงรอบถามตอบ');
  if (room.pendingQuestion) throw new GameError('มีคำถามค้างรอคำตอบอยู่');
  if (currentTurnId(room) !== askerId) throw new GameError('ยังไม่ถึงตาคุณ');
  if (targetId !== nextTargetId(room)) throw new GameError('ต้องถามคนถัดไปในเทิร์นเท่านั้น');
  const trimmed = (questionText || '').trim();
  if (!trimmed) throw new GameError('กรุณาพิมพ์คำถาม');
  if (trimmed.length > MAX_WHOAMI_QUESTION_LENGTH) throw new GameError('คำถามยาวเกินไป');

  room.pendingQuestion = { askerId, targetId, question: trimmed, askedAt: Date.now() };
}

function answerQuestion(room, answererId, answer) {
  if (room.status !== ROOM_STATUS.WHOAMI_TURN) throw new GameError('ยังไม่ถึงรอบถามตอบ');
  if (!room.pendingQuestion) throw new GameError('ไม่มีคำถามค้างอยู่');
  if (room.pendingQuestion.targetId !== answererId) throw new GameError('ไม่ใช่คำถามที่ถามคุณ');
  if (!WHOAMI_ANSWERS.includes(answer)) throw new GameError('คำตอบไม่ถูกต้อง');

  closePendingQuestion(room, answer);
  room.whoamiTurnsTaken += 1;
  return { roundFinished: advanceTurn(room) };
}

// ปิดคำถามที่ค้างอยู่ลง log พร้อมคำตอบ (หรือเหตุผลที่ไม่มีคำตอบ) และนับว่าคนถามใช้คำถามไป 1 ครั้ง
function closePendingQuestion(room, answer) {
  const { askerId, targetId, question } = room.pendingQuestion;
  room.questionLog.push({
    askerId,
    askerNickname: room.nicknameOf(askerId),
    targetId,
    targetNickname: room.nicknameOf(targetId),
    question,
    answer,
  });
  room.whoamiTurnsUsed.set(askerId, (room.whoamiTurnsUsed.get(askerId) || 0) + 1);
  room.pendingQuestion = null;
}

function submitGuess(room, pid, guessEntityId) {
  if (room.status !== ROOM_STATUS.WHOAMI_TURN) throw new GameError('ยังไม่ถึงรอบทาย');
  if (room.pendingQuestion) throw new GameError('มีคำถามค้างรอคำตอบอยู่ ทายไม่ได้ตอนนี้');
  if (currentTurnId(room) !== pid) throw new GameError('ยังไม่ถึงตาคุณ');
  if (room.finishedPids.has(pid)) throw new GameError('คุณทายถูกไปแล้ว');

  const correct = Number(guessEntityId) === room.assignments.get(pid);
  let points = 0;
  if (correct) {
    room.finishedPids.add(pid);
    points = scoreByQuestionsUsed(room.whoamiTurnsUsed.get(pid) || 0);
    room.addPoints(pid, points);
  }
  room.whoamiTurnsTaken += 1;
  return { correct, points, finished: advanceTurn(room) };
}

function scoreByQuestionsUsed(questionsUsed) {
  const remainingFraction = Math.max(0, (WHOAMI_SCORE_QUESTION_CAP - questionsUsed) / WHOAMI_SCORE_QUESTION_CAP);
  return Math.round(500 + 500 * remainingFraction);
}

// เรียกจากตัวจับเวลาฝั่ง server เมื่อเงียบเกินไป ไม่ถาม/ไม่ทาย/ไม่ตอบทันเวลา
// ครอบคลุมทั้งสองกรณี: มีคำถามค้างรอคำตอบอยู่ (ปิดให้เป็น "หมดเวลา") หรือยังไม่ได้ทำอะไรเลย (ข้ามตาเฉยๆ)
function skipTurn(room) {
  if (room.status !== ROOM_STATUS.WHOAMI_TURN) return null;
  if (room.pendingQuestion) {
    closePendingQuestion(room, '(หมดเวลา)');
  }
  room.whoamiTurnsTaken += 1;
  return { finished: advanceTurn(room) };
}

// ตรวจว่าจบรอบหรือยัง (ทุกคนทายถูกหมด หรือครบจำนวนตาสูงสุด) ถ้ายัง ขยับไปตาถัดไป (ข้ามคนที่ทายถูกแล้ว)
// คืนค่า true ถ้าจบรอบ (ตั้ง status เป็น whoami_reveal ให้แล้ว), false ถ้ายังเล่นต่อ
// หมายเหตุ: ฟังก์ชันนี้ไม่แตะ whoamiTurnsTaken เอง ผู้เรียกต้องเพิ่มเองก่อนถ้านับเป็นการใช้ตาจริง
function advanceTurn(room) {
  const n = room.whoamiTurnOrder.length;
  if (room.finishedPids.size >= room.playerCount() || room.whoamiTurnsTaken >= WHOAMI_MAX_TURNS || n === 0) {
    room.status = ROOM_STATUS.WHOAMI_REVEAL;
    room.readyPlayers = new Set();
    return true;
  }
  for (let i = 0; i < n; i++) {
    room.whoamiTurnIndex = (room.whoamiTurnIndex + 1) % n;
    if (!room.finishedPids.has(currentTurnId(room))) break;
  }
  return false;
}

function resolveRound(room) {
  const reveals = room.whoamiTurnOrder.map((pid) => {
    const entity = room.whoamiEntities.get(room.assignments.get(pid));
    return {
      pid,
      nickname: room.nicknameOf(pid),
      avatar: room.avatarOf(pid),
      entity: entity ? { id: entity.id, nameTh: entity.name_th, category: entity.category } : null,
      guessedCorrectly: room.finishedPids.has(pid),
    };
  });
  const result = { reveals, scoreboard: room.scoreboard() };
  room.whoamiLastResult = result;
  return result;
}

function handlePlayerRemoved(room, pid) {
  if (room.status === ROOM_STATUS.WHOAMI_REVEAL) {
    room.readyPlayers.delete(pid);
    return { readyNowComplete: room.readyPlayers.size >= room.playerCount() };
  }
  if (room.status !== ROOM_STATUS.WHOAMI_TURN) return {};

  const wasCurrentTurn = currentTurnId(room) === pid;
  const wasPendingTarget = room.pendingQuestion && room.pendingQuestion.targetId === pid;
  const removedIndex = room.whoamiTurnOrder.indexOf(pid);
  room.whoamiTurnOrder = room.whoamiTurnOrder.filter((id) => id !== pid);
  room.finishedPids.delete(pid);
  room.whoamiTurnsUsed.delete(pid);
  if (!wasCurrentTurn && removedIndex !== -1 && removedIndex < room.whoamiTurnIndex) {
    room.whoamiTurnIndex -= 1;
  }
  // whoamiTurnOrder.length > 0 เสมอตรงนี้ เพราะ RoomManager เช็ค MIN_PLAYERS มาก่อนแล้ว
  room.whoamiTurnIndex %= room.whoamiTurnOrder.length;

  let roundFinished = false;
  if (wasPendingTarget) {
    // คนที่กำลังถูกถามออกจากห้องไปพอดี ถือว่าไม่มีคำตอบ ปิดคำถามค้างแล้วเดินตาต่อ (นับเป็นการใช้ 1 ตา)
    closePendingQuestion(room, '(ออกจากห้อง)');
    room.whoamiTurnsTaken += 1;
    roundFinished = advanceTurn(room);
  } else if (room.finishedPids.has(currentTurnId(room))) {
    // คนที่ landed อยู่ index ปัจจุบันหลัง filter ทายถูกไปแล้ว ขยับหาคนถัดไปที่ยังไม่จบให้
    // (ไม่นับเป็นการใช้ตา เพราะ advanceTurn ไม่แตะ whoamiTurnsTaken เอง)
    roundFinished = advanceTurn(room);
  }
  // กรณีคนถามออกไปแต่คำถามยังค้างรอคำตอบ (pendingQuestion.askerId === pid) ไม่ต้องทำอะไรพิเศษ
  // เป้าหมายยังตอบได้ตามปกติ แล้ว advance ตอนตอบใน answerQuestion() เอง

  return { whoamiRoundFinished: roundFinished, whoamiTurnUpdated: !roundFinished };
}

module.exports = {
  REVEAL_STATUS,
  startRound,
  currentTurnId,
  nextTargetId,
  askQuestion,
  answerQuestion,
  submitGuess,
  skipTurn,
  advanceTurn,
  resolveRound,
  handlePlayerRemoved,
};
