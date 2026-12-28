// ค่าคงที่ของกติกาเกมทั้งหมดอยู่ที่ไฟล์นี้ที่เดียว (ปรับสมดุลเกมได้โดยไม่ต้องไล่แก้หลายไฟล์)

const ROOM_MODES = ['blacksheep', 'quiz', 'whoami'];

const ROOM_STATUS = {
  LOBBY: 'lobby',
  STARTING: 'starting',
  // blacksheep
  CLUE: 'clue',
  VOTING: 'voting',
  REVEAL: 'reveal',
  // quiz
  QUESTION: 'question',
  QUESTION_REVEAL: 'question_reveal',
  QUIZ_OVER: 'quiz_over',
  // whoami
  WHOAMI_TURN: 'whoami_turn',
  WHOAMI_REVEAL: 'whoami_reveal',
};

// สถานะที่ถือว่า "กำลังเล่นอยู่กลางรอบ" — ถ้าคนออกจนเหลือน้อยกว่า MIN_PLAYERS ต้องยกเลิกรอบ
const MID_ROUND_STATUSES = [
  ROOM_STATUS.CLUE,
  ROOM_STATUS.VOTING,
  ROOM_STATUS.REVEAL,
  ROOM_STATUS.QUESTION,
  ROOM_STATUS.QUESTION_REVEAL,
  ROOM_STATUS.WHOAMI_TURN,
  ROOM_STATUS.WHOAMI_REVEAL,
];

// ===== ทั่วไป =====
const MIN_PLAYERS = 3;
const MAX_PLAYERS = 12;
// ห้องที่สร้างจากเว็บ (ผู้ใช้ตัดสิน 2026-12-27 · security.md #71: ห้องไม่จำกัดคนทำ server ล่มได้) — client ขอได้แค่ "ห้องแบบเว็บ" ตัวเลขอยู่ที่นี่ที่เดียว
const MAX_PLAYERS_WEB = 30;
const READY_TIMEOUT_MS = 30000;
const RECONNECT_GRACE_MS = 20000;

// ===== โหมดแกะดำ =====
const INITIAL_CLUE_ROUNDS = 3; // ค่าเริ่มต้น (host ปรับได้ตอนสร้างห้อง)
const MIN_CLUE_ROUNDS = 1;
const MAX_CLUE_ROUNDS = 10;
const EXTRA_CLUE_ROUNDS_ON_INCONCLUSIVE = 2;
// โหวตไม่ได้ข้อสรุปครบจำนวนนี้ในรอบเดียวกัน = แกะดำชนะ จบรอบ (requirement GR-6)
const INCONCLUSIVE_VOTE_LIMIT = 3;
const CLUE_TURN_TIMEOUT_MS = 30000;
const MAX_CLUE_LENGTH = 60;
const VOTE_TIMEOUT_MS = 60000; // ครบแล้วคนที่ยังไม่โหวตนับเป็น "ข้ามโหวต" (review.md #130 · ผู้ใช้เคาะ 2026-12-24)

// ===== โหมดทายคำถามฟุตบอล =====
const QUIZ_CHOICES = ['a', 'b', 'c', 'd'];
const QUIZ_QUESTION_COUNT = 8;
const QUIZ_QUESTION_TIMEOUT_MS = 15000;
const QUIZ_REVEAL_DISPLAY_MS = 4000;

// ===== โหมดใครคือใคร =====
const WHOAMI_ANSWERS = ['yes', 'no', 'unsure'];
const WHOAMI_MAX_TURNS = 15;
const WHOAMI_TURN_TIMEOUT_MS = 30000;
const WHOAMI_SCORE_QUESTION_CAP = 5; // ทายถูกภายใน 5 คำถามหรือน้อยกว่า = แต้มเกือบเต็ม ยิ่งเกินยิ่งลดลงถึงขั้นต่ำ 500
const MAX_WHOAMI_QUESTION_LENGTH = 120;

// ===== ข้อจำกัดของ input ที่รับจาก client =====
// MAX_NICKNAME_LENGTH ถูกถอด 2026-09-13 — client เลิกส่งชื่อเล่นต่อห้อง (design.md PN-12) server กำหนดชื่อเองจาก public_name / guest_name_seq
const MAX_PID_LENGTH = 100;

module.exports = {
  ROOM_MODES,
  ROOM_STATUS,
  MID_ROUND_STATUSES,
  MIN_PLAYERS,
  MAX_PLAYERS,
  MAX_PLAYERS_WEB,
  READY_TIMEOUT_MS,
  RECONNECT_GRACE_MS,
  INITIAL_CLUE_ROUNDS,
  MIN_CLUE_ROUNDS,
  MAX_CLUE_ROUNDS,
  EXTRA_CLUE_ROUNDS_ON_INCONCLUSIVE,
  INCONCLUSIVE_VOTE_LIMIT,
  CLUE_TURN_TIMEOUT_MS,
  VOTE_TIMEOUT_MS,
  MAX_CLUE_LENGTH,
  QUIZ_CHOICES,
  QUIZ_QUESTION_COUNT,
  QUIZ_QUESTION_TIMEOUT_MS,
  QUIZ_REVEAL_DISPLAY_MS,
  WHOAMI_ANSWERS,
  WHOAMI_MAX_TURNS,
  WHOAMI_TURN_TIMEOUT_MS,
  WHOAMI_SCORE_QUESTION_CAP,
  MAX_WHOAMI_QUESTION_LENGTH,
  MAX_PID_LENGTH,
};
