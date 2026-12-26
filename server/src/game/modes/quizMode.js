const quizQuestionRepository = require('../../db/repositories/quizQuestionRepository');
const gameRepository = require('../../db/repositories/gameRepository');
const playerRepository = require('../../db/repositories/playerRepository');
const { features } = require('../../config/features');
const { awardBetaFrames } = require('../eventFrames');
const logger = require('../../shared/logger');
const { GameError } = require('../../shared/errors');
const { shuffle } = require('../random');
const {
  ROOM_STATUS,
  QUIZ_CHOICES,
  QUIZ_QUESTION_COUNT,
  QUIZ_QUESTION_TIMEOUT_MS,
} = require('../constants');

// โหมดทายคำถามฟุตบอล: ทุกคนเห็นคำถามเดียวกัน ตอบถูก + ตอบไวกว่า = ได้แต้มมากกว่า

const REVEAL_STATUS = null; // โหมดนี้ไม่มีเฟส "กดพร้อมเล่นรอบถัดไป"

// สลับตำแหน่งตัวเลือกของคำถามหนึ่งข้อ (review.md #77 · ผู้ใช้เคาะ 2026-12-24) — คืนสำเนาใหม่ ไม่แก้ object ต้นทาง
// ทำครั้งเดียวตอนเริ่มเกม สำเนาอยู่ในห้องนั้น: ทั้งห้อง (รวมคนที่กลับเข้ามา) เห็นลำดับเดียวกัน · correct_choice ย้ายตามตำแหน่งใหม่
function shuffleChoices(question) {
  const copy = { ...question };
  shuffle(QUIZ_CHOICES).forEach((from, i) => {
    const to = QUIZ_CHOICES[i];
    copy[`choice_${to}`] = question[`choice_${from}`];
    if (from === question.correct_choice) copy.correct_choice = to;
  });
  return copy;
}

async function startRound(room) {
  const questions = await quizQuestionRepository.findRandomMany(QUIZ_QUESTION_COUNT, room.contentDifficulty());
  if (questions.length === 0) throw new GameError('ไม่พบคำถามในระบบ กรุณาเพิ่มคำถามในหน้าแอดมินก่อน');

  if (!room.gameId) {
    room.gameId = await gameRepository.createGame(room.code);
  }

  // ต้อง snapshot ก่อน addPoints ครั้งแรกของเกมนี้เท่านั้น (ยังไม่มีการเรียก addPoints ใดๆ ก่อนจุดนี้ในเกมใหม่
  // เพราะ submitAnswer เก็บแค่คำตอบไว้ใน quizAnswers, คะแนนถูกคิดตอน resolveQuestion ซึ่งมาหลัง startRound เสมอ)
  // แก้ Open Issue #31 — persistOutcome ต้องใช้คะแนนของเกมนี้เท่านั้น ไม่ใช่คะแนนสะสมทั้งห้อง
  room.snapshotScoresForRound();

  room.quizQuestions = questions.map(shuffleChoices);
  room.quizIndex = 0;
  room.quizAnswers = new Map();
  room.quizQuestionStartedAt = Date.now();
  room.roundNumber += 1;
  room.status = ROOM_STATUS.QUESTION;
}

function currentQuestion(room) {
  return room.quizQuestions[room.quizIndex] || null;
}

function submitAnswer(room, pid, choice) {
  if (room.status !== ROOM_STATUS.QUESTION) throw new GameError('ยังไม่ถึงเวลาตอบคำถาม');
  if (!QUIZ_CHOICES.includes(choice)) throw new GameError('ตัวเลือกไม่ถูกต้อง');
  if (!room.has(pid)) throw new GameError('คุณไม่อยู่ในห้องนี้แล้ว');
  if (room.quizAnswers.has(pid)) throw new GameError('คุณตอบไปแล้ว');

  room.quizAnswers.set(pid, { choice, answeredAt: Date.now() });
  return { allAnswered: room.quizAnswers.size >= room.playerCount() };
}

// ปิดรับคำตอบข้อปัจจุบัน คิดคะแนน (ตอบถูก + ไวกว่า = แต้มมากกว่า) แล้วสรุปเฉลย
function resolveQuestion(room) {
  const question = currentQuestion(room);
  if (!question) throw new GameError('ไม่พบคำถามปัจจุบัน');

  const correct = question.correct_choice;
  const startedAt = room.quizQuestionStartedAt || Date.now();
  const results = [];

  for (const pid of room.players.keys()) {
    const answer = room.quizAnswers.get(pid);
    const isCorrect = !!answer && answer.choice === correct;
    let points = 0;
    if (isCorrect) {
      points = scoreBySpeed(answer.answeredAt - startedAt);
      room.addPoints(pid, points);
    }
    results.push({
      pid,
      nickname: room.nicknameOf(pid),
      choice: answer ? answer.choice : null,
      correct: isCorrect,
      points,
    });
  }

  const reveal = {
    questionIndex: room.quizIndex,
    totalQuestions: room.quizQuestions.length,
    question: question.question_th,
    choices: { a: question.choice_a, b: question.choice_b, c: question.choice_c, d: question.choice_d },
    correctChoice: correct,
    category: question.category,
    results,
    scoreboard: room.roundScoreboard(), // คะแนนของเกมนี้ ให้ตรงกับจอจบ (review.md #126)
  };
  room.quizLastReveal = reveal;
  room.status = ROOM_STATUS.QUESTION_REVEAL;
  return reveal;
}

// ตอบถูกได้ 500 แต้มพื้นฐาน + อีกสูงสุด 500 แต้มตามเวลาที่เหลือ
function scoreBySpeed(elapsedMs) {
  const elapsed = Math.max(0, elapsedMs);
  const remainingFraction = Math.max(0, Math.min(1, (QUIZ_QUESTION_TIMEOUT_MS - elapsed) / QUIZ_QUESTION_TIMEOUT_MS));
  return Math.round(500 + 500 * remainingFraction);
}

// เรียกหลังโชว์เฉลยครบเวลาแล้ว ไปข้อถัดไป หรือจบเกมถ้าหมดคำถามในชุดนี้
function advanceQuestion(room) {
  room.quizIndex += 1;
  room.quizAnswers = new Map();
  if (room.quizIndex >= room.quizQuestions.length) {
    room.status = ROOM_STATUS.QUIZ_OVER;
    room.quizLastReveal = null;
    return { finished: true };
  }
  room.quizQuestionStartedAt = Date.now();
  room.status = ROOM_STATUS.QUESTION;
  return { finished: false };
}

function handlePlayerRemoved(room, pid) {
  if (room.status !== ROOM_STATUS.QUESTION) return {};
  room.quizAnswers.delete(pid);
  return {
    quizQuestionNowComplete: room.playerCount() > 0 && room.quizAnswers.size >= room.playerCount(),
  };
}

// ผู้ชนะของเกมนี้ — นิยามเดียวที่ทั้งสถิติ (persistOutcome) และจอจบ (finalStandings) ใช้ร่วมกัน (review.md #126 · #31):
// คะแนนสูงสุดของเกมนี้ = ชนะ · เสมอกันที่สูงสุด = ชนะร่วม · สูงสุดเป็น 0 = ไม่มีใครชนะ · นับเฉพาะคนที่ยังอยู่ในห้อง
function winnerIds(room) {
  const ids = room.playerIds();
  const topScore = Math.max(0, ...ids.map((id) => room.pointsThisRound(id)));
  return topScore > 0 ? ids.filter((id) => room.pointsThisRound(id) === topScore) : [];
}

// ข้อมูลจอจบเกม (quizFinished · rejoin ตอน quiz_over): scoreboard = คะแนนของเกมนี้ · winners = แถวรูปเดียวกันของผู้ชนะ
function finalStandings(room) {
  return { scoreboard: room.roundScoreboard(), winners: room.roundScoreboard(winnerIds(room)) };
}

// สถิติเป็นข้อมูลรอง — เขียนไม่สำเร็จก็ไม่ควรทำให้เกมที่กำลังเล่นอยู่พัง (เหตุผลเดียวกับ blacksheepMode#persistOutcome)
//
// บันทึกสถิติของโหมดนี้ลง season_game_results/player_season_stats (เล่นเกมจบไม่ได้เหรียญแล้ว — CF-10 · เคาะ 2026-11-25)
// **"ชนะ" ยังไม่มีนิยามใน requirement.md/design.md มาก่อน — ผู้ใช้เคาะตอนนี้ว่า "คะแนนสูงสุด = ชนะ"**
// **สมมติฐานของ DEV ที่ยังไม่มีใครเคาะเรื่องเสมอกันโดยเฉพาะ**: เสมอกันที่คะแนนสูงสุด = ชนะร่วมกันทุกคน
// (ไม่ใช่ "ไม่มีใครชนะ") และคะแนน 0 (ไม่มีใครตอบถูกสักข้อ) = ไม่มีใครชนะ ไม่ใช่ทุกคนชนะร่วมกันที่ 0
// "ชนะ"/"แพ้" มีผลแค่สถิติ (games_won) และการจัดอันดับ — ไม่เกี่ยวกับเหรียญ (เล่นเกมจบไม่ได้เหรียญเลย)
// ผู้ที่ถูกนับ = ยังอยู่ใน room.players ตอนนี้ (คนออกกลางเกมถูกลบออกไปแล้ว)
async function persistOutcome(room) {
  // กรอบ beta แจกนอกการบันทึกสถิติ ไม่พึ่งแถวสถิติ และไม่ล้มการจบเกม (design.md RM-17)
  await awardBetaFrames(room, room.playerIds());
  try {
    const ids = room.playerIds();
    // ใช้คะแนนของ "เกมนี้เท่านั้น" (Open Issue #31) — ห้ามอ่าน room.scores ตรงๆ ที่นี่ เพราะเป็นคะแนนสะสม
    // ตลอดเซสชันของห้อง ถ้าห้องนี้เคยเล่นเกมก่อนหน้ามาแล้ว room.scores จะรวมของเกมก่อนด้วย
    const winners = new Set(winnerIds(room));
    // seasonStats ปิด (beta) = ข้ามทั้งก้อน ไม่ใช่ error ต่อผู้เล่น (T-2718)
    if (!features.seasonStats) return;
    await playerRepository.recordGameResults(
      room.gameId,
      ids.map((id) => ({
        userId: room.players.get(id)?.userId ?? null,
        won: winners.has(id),
        wasBlacksheep: false,
        blacksheepWon: false,
      }))
    );
  } catch (err) {
    logger.error('Failed to persist quiz outcome:', err.message);
  }
}

module.exports = {
  REVEAL_STATUS,
  startRound,
  currentQuestion,
  shuffleChoices,
  submitAnswer,
  winnerIds,
  finalStandings,
  persistOutcome,
  resolveQuestion,
  advanceQuestion,
  handlePlayerRemoved,
};
