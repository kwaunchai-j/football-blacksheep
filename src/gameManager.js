const { customAlphabet } = require('nanoid');
const db = require('./db');

const MIN_PLAYERS = 3;
const MAX_PLAYERS = 12;
const INITIAL_CLUE_ROUNDS = 3; // ค่าเริ่มต้น (host ปรับได้ตอนสร้างห้อง)
const MIN_CLUE_ROUNDS = 1;
const MAX_CLUE_ROUNDS = 10;
const EXTRA_CLUE_ROUNDS_ON_INCONCLUSIVE = 2;
const CLUE_TURN_TIMEOUT_MS = 30000;
const READY_TIMEOUT_MS = 30000;
const RECONNECT_GRACE_MS = 20000;

const QUIZ_CHOICES = ['a', 'b', 'c', 'd'];
const QUIZ_QUESTION_COUNT = 8;
const QUIZ_QUESTION_TIMEOUT_MS = 15000;

const WHOAMI_ANSWERS = ['yes', 'no', 'unsure'];
const WHOAMI_MAX_TURNS = 15;
const WHOAMI_TURN_TIMEOUT_MS = 30000;
const WHOAMI_SCORE_QUESTION_CAP = 5; // ทายถูกภายใน 5 คำถามหรือน้อยกว่า = แต้มเกือบเต็ม ยิ่งเกินยิ่งลดลงถึงขั้นต่ำ 500

const genCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 5);

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// หมายเหตุ: ทุก id ในไฟล์นี้คือ "pid" (persistent player id ที่ client สุ่มเก็บไว้ใน localStorage)
// ไม่ใช่ socket.id ของ connection ปัจจุบัน เพื่อให้ผู้เล่นกลับเข้าห้องเดิมได้หลังเน็ตหลุด/รีเฟรช
// (ดู room.connections สำหรับ mapping pid -> socket.id ที่ต่ออยู่ตอนนี้)
class Room {
  constructor(code, hostId, hostNickname, hostSocketId, mode = 'blacksheep', initialClueRounds = INITIAL_CLUE_ROUNDS) {
    this.code = code;
    this.mode = mode; // 'blacksheep' | 'quiz' — คงที่ตลอดอายุห้อง เลือกตอนสร้างห้อง
    this.hostId = hostId;
    this.players = new Map(); // pid -> { nickname }
    this.players.set(hostId, { nickname: hostNickname });
    this.connections = new Map(); // pid -> socket.id ที่ต่ออยู่ตอนนี้ (ไม่มี key = หลุดการเชื่อมต่อ)
    this.connections.set(hostId, hostSocketId);
    this.status = 'lobby'; // lobby | (blacksheep: clue/voting/reveal) | (quiz: question/question_reveal/quiz_over) | (whoami: whoami_turn/whoami_reveal)
    // blacksheep-specific
    this.entityPair = null;
    this.entityPairId = null;
    this.blacksheepId = null;
    this.turnOrder = [];
    this.currentTurnIndex = 0;
    this.clueRoundsCompleted = 0;
    this.initialClueRounds = initialClueRounds; // จำนวนรอบใบ้ที่ host ตั้งไว้ตอนสร้างห้อง คงที่ตลอดอายุห้อง
    this.clueRoundsRequired = initialClueRounds; // ค่านี้จะขยับขึ้นชั่วคราวถ้าโหวตไม่ชี้ขาด แล้ว reset กลับ initialClueRounds ทุกรอบใหม่
    this.clues = [];
    this.votes = new Map();
    this.readyPlayers = new Set(); // pid ที่กดพร้อมเล่นรอบถัดไปแล้ว
    this.lastResult = null; // ผลรอบล่าสุด เก็บไว้ส่งให้คนที่ reconnect ตอนอยู่เฟส reveal
    // quiz-specific
    this.quizQuestions = []; // ชุดคำถามที่สุ่มไว้สำหรับเกมรอบนี้
    this.quizIndex = 0;
    this.quizAnswers = new Map(); // pid -> { choice, answeredAt }
    this.quizQuestionStartedAt = null;
    this.quizLastReveal = null; // เฉลยข้อล่าสุด เก็บไว้ส่งให้คนที่ reconnect ตอนอยู่เฟส question_reveal
    // whoami-specific
    this.assignments = new Map(); // pid -> entityId (ตัวตนลับของแต่ละคน คนอื่นเห็น ตัวเองไม่เห็น)
    this.whoamiEntities = new Map(); // entityId -> entity row เต็มๆ ของรอบนี้ (แคชไว้ไม่ต้อง query ซ้ำตอน reveal)
    this.whoamiTurnOrder = [];
    this.whoamiTurnIndex = 0;
    this.whoamiTurnsUsed = new Map(); // pid -> จำนวนคำถามที่ "ตัวเอง" ถามไปแล้ว (ใช้คิดแต้มตอนทายถูก)
    this.finishedPids = new Set(); // pid ที่ทายตัวตนตัวเองถูกแล้ว
    this.questionLog = []; // { askerId, askerNickname, targetId, targetNickname, question, answer }
    this.whoamiTurnsTaken = 0; // นับตารวมที่ใช้ไปในรอบนี้ (เทียบกับ WHOAMI_MAX_TURNS)
    this.pendingQuestion = null; // { askerId, targetId, question, askedAt } รอคำตอบอยู่ (ยังไม่ advance turn)
    this.whoamiLastResult = null; // ผลรอบล่าสุด เก็บไว้ส่งให้คนที่ reconnect ตอนอยู่เฟส whoami_reveal
    // shared
    this.roundNumber = 0;
    this.gameId = null;
    this.scores = new Map(); // pid -> คะแนนสะสมในห้องนี้ (คนละส่วนกับ leaderboard รวม)
  }

  playerList() {
    return [...this.players.entries()].map(([id, p]) => ({
      id,
      nickname: p.nickname,
      isHost: id === this.hostId,
      connected: this.connections.has(id),
    }));
  }

  nicknameOf(id) {
    return this.players.get(id)?.nickname || '(ออกจากห้องไปแล้ว)';
  }

  socketIdOf(id) {
    return this.connections.get(id) || null;
  }

  scoreboard() {
    return [...this.players.keys()]
      .map((id) => ({ nickname: this.nicknameOf(id), points: this.scores.get(id) || 0 }))
      .sort((a, b) => b.points - a.points);
  }
}

class GameManager {
  constructor() {
    this.rooms = new Map(); // code -> Room
  }

  createRoom(pid, socketId, nickname, mode = 'blacksheep', initialClueRounds) {
    let code;
    do {
      code = genCode();
    } while (this.rooms.has(code));
    const clueRounds = Number.isInteger(initialClueRounds)
      ? Math.min(MAX_CLUE_ROUNDS, Math.max(MIN_CLUE_ROUNDS, initialClueRounds))
      : INITIAL_CLUE_ROUNDS;
    const room = new Room(code, pid, nickname, socketId, mode, clueRounds);
    this.rooms.set(code, room);
    return room;
  }

  getRoom(code) {
    return this.rooms.get((code || '').toUpperCase());
  }

  joinRoom(code, pid, socketId, nickname) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    if (room.status !== 'lobby') throw new Error('เกมเริ่มไปแล้ว กรุณารอรอบถัดไป');
    if (room.players.size >= MAX_PLAYERS) throw new Error('ห้องเต็มแล้ว');
    const nameTaken = [...room.players.values()].some(
      (p) => p.nickname.toLowerCase() === nickname.toLowerCase()
    );
    if (nameTaken) throw new Error('ชื่อนี้มีคนใช้ในห้องแล้ว');
    room.players.set(pid, { nickname });
    room.connections.set(pid, socketId);
    return room;
  }

  // ใช้ตอน socket ใหม่ (เน็ตหลุดแล้วต่อใหม่ หรือรีเฟรชหน้า) พยายามกลับเข้าที่นั่งเดิมด้วย pid เดิม
  // คืนค่า null ถ้าไม่พบห้อง หรือ pid นี้ไม่เคยอยู่ในห้อง (เช่น หมดเวลา grace period ไปแล้ว)
  rejoinRoom(code, pid, socketId) {
    const room = this.getRoom(code);
    if (!room || !room.players.has(pid)) return null;
    room.connections.set(pid, socketId);
    return room;
  }

  // เรียกทันทีตอน socket disconnect เพื่อ mark ว่าออฟไลน์ชั่วคราว โดยยังไม่ตัดผู้เล่นออกจากเกม
  markDisconnected(code, pid) {
    const room = this.getRoom(code);
    if (!room) return null;
    room.connections.delete(pid);
    return room;
  }

  removePlayer(code, pid) {
    const room = this.getRoom(code);
    if (!room || !room.players.has(pid)) return null;
    room.players.delete(pid);
    room.connections.delete(pid);

    if (room.players.size === 0) {
      this.rooms.delete(room.code);
      return { room: null, deleted: true };
    }

    if (room.hostId === pid) {
      room.hostId = room.players.keys().next().value;
    }

    let roundAborted = false;
    let cluePhaseUpdate = null;
    let cluePhaseJustEnded = false;
    let votingNowComplete = false;
    let readyNowComplete = false;
    let quizQuestionNowComplete = false;
    let whoamiTurnUpdated = false;
    let whoamiRoundFinished = false;
    const midRoundStatuses = ['clue', 'voting', 'reveal', 'question', 'question_reveal', 'whoami_turn', 'whoami_reveal'];
    if (midRoundStatuses.includes(room.status) && room.players.size < MIN_PLAYERS) {
      this.resetToLobby(room);
      roundAborted = true;
    } else if (room.status === 'whoami_turn') {
      const wasCurrentTurn = room.whoamiTurnOrder[room.whoamiTurnIndex] === pid;
      const wasPendingTarget = room.pendingQuestion && room.pendingQuestion.targetId === pid;
      const removedIndex = room.whoamiTurnOrder.indexOf(pid);
      room.whoamiTurnOrder = room.whoamiTurnOrder.filter((id) => id !== pid);
      room.finishedPids.delete(pid);
      room.whoamiTurnsUsed.delete(pid);
      if (!wasCurrentTurn && removedIndex !== -1 && removedIndex < room.whoamiTurnIndex) {
        room.whoamiTurnIndex -= 1;
      }
      // room.whoamiTurnOrder.length > 0 เสมอตรงนี้ เพราะเช็ค MIN_PLAYERS ไปแล้วด้านบน (midRoundStatuses)
      room.whoamiTurnIndex = room.whoamiTurnIndex % room.whoamiTurnOrder.length;

      if (wasPendingTarget) {
        // คนที่กำลังถูกถามออกจากห้องไปพอดี ถือว่าไม่มีคำตอบ ปิดคำถามค้างแล้วเดินตาต่อ (นับเป็นการใช้ 1 ตา)
        const { askerId, question } = room.pendingQuestion;
        room.questionLog.push({
          askerId,
          askerNickname: room.nicknameOf(askerId),
          targetId: pid,
          targetNickname: room.nicknameOf(pid),
          question,
          answer: '(ออกจากห้อง)',
        });
        room.whoamiTurnsUsed.set(askerId, (room.whoamiTurnsUsed.get(askerId) || 0) + 1);
        room.pendingQuestion = null;
        room.whoamiTurnsTaken += 1;
        whoamiRoundFinished = this.advanceWhoamiTurn(room);
      } else if (room.finishedPids.has(room.whoamiTurnOrder[room.whoamiTurnIndex])) {
        // คนที่ landed อยู่ index ปัจจุบันหลัง filter ทายถูกไปแล้ว ขยับหาคนถัดไปที่ยังไม่จบให้ (ไม่นับเป็นการใช้ตา เพราะ advanceWhoamiTurn ไม่แตะ whoamiTurnsTaken เอง)
        whoamiRoundFinished = this.advanceWhoamiTurn(room);
      }
      // กรณีคนถามออกไปแต่คำถามยังค้างรอคำตอบ (pendingQuestion.askerId === pid) ไม่ต้องทำอะไรพิเศษ
      // เป้าหมายยังตอบได้ตามปกติ แล้ว advance ตอนตอบใน answerQuestion() เอง
      whoamiTurnUpdated = !whoamiRoundFinished;
    } else if (room.status === 'question') {
      room.quizAnswers.delete(pid);
      if (room.players.size > 0 && room.quizAnswers.size >= room.players.size) {
        quizQuestionNowComplete = true;
      }
    } else if (room.status === 'clue') {
      const wasCurrentTurn = room.turnOrder[room.currentTurnIndex] === pid;
      const removedIndex = room.turnOrder.indexOf(pid);
      room.turnOrder = room.turnOrder.filter((id) => id !== pid);
      if (!wasCurrentTurn && removedIndex !== -1 && removedIndex < room.currentTurnIndex) {
        room.currentTurnIndex -= 1;
      }
      this.handleTurnIndexWrap(room);
      if (room.status === 'voting') {
        cluePhaseJustEnded = true;
      } else {
        cluePhaseUpdate = {
          clues: room.clues,
          currentTurnNickname: room.nicknameOf(room.turnOrder[room.currentTurnIndex]),
          currentTurnId: room.turnOrder[room.currentTurnIndex],
          clueRoundNumber: room.clueRoundsCompleted + 1,
          clueRoundsRequired: room.clueRoundsRequired,
        };
      }
    } else if (room.status === 'voting') {
      room.turnOrder = room.turnOrder.filter((id) => id !== pid);
      room.votes.delete(pid);
      if (room.turnOrder.length > 0 && room.votes.size >= room.turnOrder.length) {
        votingNowComplete = true;
      }
    } else if (room.status === 'reveal') {
      room.readyPlayers.delete(pid);
      if (room.readyPlayers.size >= room.players.size) {
        readyNowComplete = true;
      }
    }

    return {
      room,
      deleted: false,
      roundAborted,
      cluePhaseUpdate,
      cluePhaseJustEnded,
      votingNowComplete,
      readyNowComplete,
      quizQuestionNowComplete,
      whoamiTurnUpdated,
      whoamiRoundFinished,
    };
  }

  resetToLobby(room) {
    room.status = 'lobby';
    room.entityPair = null;
    room.entityPairId = null;
    room.blacksheepId = null;
    room.turnOrder = [];
    room.currentTurnIndex = 0;
    room.clueRoundsCompleted = 0;
    room.clueRoundsRequired = room.initialClueRounds;
    room.clues = [];
    room.votes = new Map();
    room.readyPlayers = new Set();
    room.lastResult = null;
    room.quizQuestions = [];
    room.quizIndex = 0;
    room.quizAnswers = new Map();
    room.quizQuestionStartedAt = null;
    room.quizLastReveal = null;
    room.assignments = new Map();
    room.whoamiEntities = new Map();
    room.whoamiTurnOrder = [];
    room.whoamiTurnIndex = 0;
    room.whoamiTurnsUsed = new Map();
    room.finishedPids = new Set();
    room.questionLog = [];
    room.whoamiTurnsTaken = 0;
    room.pendingQuestion = null;
    room.whoamiLastResult = null;
    // room.scores ไม่ล้าง เพราะเป็นคะแนนสะสมของห้องนี้ตลอดเซสชัน
  }

  // เรียกหลังขยับ currentTurnIndex (submitClue/skipClueTurn) หรือหลังตัดผู้เล่นออกจาก turnOrder
  // เพื่อเช็คว่าครบ 1 รอบเวียนหรือยัง ถ้าครบและถึงจำนวนรอบที่ต้องการแล้วค่อยเปิดโหวต
  handleTurnIndexWrap(room) {
    if (room.currentTurnIndex >= room.turnOrder.length) {
      room.currentTurnIndex = 0;
      room.clueRoundsCompleted += 1;
      if (room.clueRoundsCompleted >= room.clueRoundsRequired) {
        room.status = 'voting';
      }
    }
  }

  advanceClueTurn(room) {
    room.currentTurnIndex += 1;
    this.handleTurnIndexWrap(room);
  }

  async runRound(room) {
    const entityPair = await db.getRandomEntityPair();
    if (!entityPair) throw new Error('ไม่พบคลังคำในระบบ กรุณาตั้งค่าฐานข้อมูลก่อน');

    if (!room.gameId) {
      room.gameId = await db.ensureGame(room.code);
    }

    const ids = [...room.players.keys()];
    room.blacksheepId = ids[Math.floor(Math.random() * ids.length)];
    room.entityPair = entityPair;
    room.entityPairId = entityPair.id;
    room.turnOrder = shuffle(ids);
    room.currentTurnIndex = 0;
    room.clueRoundsCompleted = 0;
    room.clueRoundsRequired = room.initialClueRounds;
    room.clues = [];
    room.votes = new Map();
    room.readyPlayers = new Set();
    room.lastResult = null;
    room.roundNumber += 1;
    room.status = 'clue';
  }

  async startRound(code) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    if (room.status !== 'lobby') throw new Error('รอบนี้กำลังเล่นอยู่แล้ว');
    if (room.players.size < MIN_PLAYERS) throw new Error(`ต้องมีผู้เล่นอย่างน้อย ${MIN_PLAYERS} คน`);
    // ล็อกสถานะทันที (ก่อน await ใดๆ) กันกดซ้ำ/เรียกซ้อนกันจนแต่ละครั้งผ่านเช็ค status ด้านบนพร้อมกัน
    room.status = 'starting';
    try {
      await this.runRound(room);
    } catch (err) {
      room.status = 'lobby';
      throw err;
    }
    return room;
  }

  // เรียกหลังทุกคนกดพร้อมในเฟส reveal เพื่อเข้ารอบถัดไปทันทีโดยไม่ต้องกลับ lobby
  // ใช้ร่วมกันทั้งโหมดแกะดำ (status 'reveal') และโหมด whoami (status 'whoami_reveal')
  async continueToNextRound(code) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    const revealStatus = room.mode === 'whoami' ? 'whoami_reveal' : 'reveal';
    if (room.status !== revealStatus) throw new Error('ยังไม่ถึงเวลาเริ่มรอบใหม่');
    if (room.players.size < MIN_PLAYERS) throw new Error(`ต้องมีผู้เล่นอย่างน้อย ${MIN_PLAYERS} คน`);
    room.status = 'starting';
    try {
      if (room.mode === 'whoami') {
        await this.runWhoamiRound(room);
      } else {
        await this.runRound(room);
      }
    } catch (err) {
      room.status = revealStatus;
      throw err;
    }
    return room;
  }

  markReady(code, pid) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    if (room.status !== 'reveal' && room.status !== 'whoami_reveal') throw new Error('ยังไม่ถึงเวลากดพร้อม');
    if (!room.players.has(pid)) throw new Error('คุณไม่อยู่ในห้องนี้แล้ว');
    room.readyPlayers.add(pid);
    const allReady = room.readyPlayers.size >= room.players.size;
    return { room, allReady };
  }

  // ===== โหมดทายคำถามฟุตบอล =====

  async startQuizRound(code) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    if (room.mode !== 'quiz') throw new Error('ห้องนี้ไม่ใช่โหมดทายคำถาม');
    if (room.status !== 'lobby') throw new Error('รอบนี้กำลังเล่นอยู่แล้ว');
    if (room.players.size < MIN_PLAYERS) throw new Error(`ต้องมีผู้เล่นอย่างน้อย ${MIN_PLAYERS} คน`);
    room.status = 'starting';
    try {
      const questions = await db.getRandomQuizQuestions(QUIZ_QUESTION_COUNT);
      if (questions.length === 0) throw new Error('ไม่พบคำถามในระบบ กรุณาเพิ่มคำถามในหน้าแอดมินก่อน');
      if (!room.gameId) {
        room.gameId = await db.ensureGame(room.code);
      }
      room.quizQuestions = questions;
      room.quizIndex = 0;
      room.quizAnswers = new Map();
      room.quizQuestionStartedAt = Date.now();
      room.roundNumber += 1;
      room.status = 'question';
    } catch (err) {
      room.status = 'lobby';
      throw err;
    }
    return room;
  }

  currentQuizQuestion(room) {
    return room.quizQuestions[room.quizIndex] || null;
  }

  submitQuizAnswer(code, pid, choice) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    if (room.status !== 'question') throw new Error('ยังไม่ถึงเวลาตอบคำถาม');
    if (!QUIZ_CHOICES.includes(choice)) throw new Error('ตัวเลือกไม่ถูกต้อง');
    if (!room.players.has(pid)) throw new Error('คุณไม่อยู่ในห้องนี้แล้ว');
    if (room.quizAnswers.has(pid)) throw new Error('คุณตอบไปแล้ว');
    room.quizAnswers.set(pid, { choice, answeredAt: Date.now() });
    const allAnswered = room.quizAnswers.size >= room.players.size;
    return { room, allAnswered };
  }

  // ปิดรับคำตอบข้อปัจจุบัน คิดคะแนน (ตอบถูก + ไวกว่า = แต้มมากกว่า) แล้วสรุปเฉลย
  resolveQuizQuestion(code) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    const q = this.currentQuizQuestion(room);
    if (!q) throw new Error('ไม่พบคำถามปัจจุบัน');
    const correct = q.correct_choice;
    const startedAt = room.quizQuestionStartedAt || Date.now();
    const results = [];
    for (const pid of room.players.keys()) {
      const ans = room.quizAnswers.get(pid);
      const isCorrect = !!ans && ans.choice === correct;
      let points = 0;
      if (isCorrect) {
        const elapsedMs = Math.max(0, ans.answeredAt - startedAt);
        const remainingFraction = Math.max(0, Math.min(1, (QUIZ_QUESTION_TIMEOUT_MS - elapsedMs) / QUIZ_QUESTION_TIMEOUT_MS));
        points = Math.round(500 + 500 * remainingFraction);
        room.scores.set(pid, (room.scores.get(pid) || 0) + points);
      }
      results.push({
        pid,
        nickname: room.nicknameOf(pid),
        choice: ans ? ans.choice : null,
        correct: isCorrect,
        points,
      });
    }

    const reveal = {
      questionIndex: room.quizIndex,
      totalQuestions: room.quizQuestions.length,
      question: q.question_th,
      choices: { a: q.choice_a, b: q.choice_b, c: q.choice_c, d: q.choice_d },
      correctChoice: correct,
      category: q.category,
      results,
      scoreboard: room.scoreboard(),
    };
    room.quizLastReveal = reveal;
    room.status = 'question_reveal';
    return reveal;
  }

  // เรียกหลังโชว์เฉลยครบเวลาแล้ว ไปข้อถัดไป หรือจบเกมถ้าหมดคำถามในชุดนี้
  advanceQuizQuestion(code) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    room.quizIndex += 1;
    room.quizAnswers = new Map();
    if (room.quizIndex >= room.quizQuestions.length) {
      room.status = 'quiz_over';
      room.quizLastReveal = null;
      return { room, finished: true };
    }
    room.quizQuestionStartedAt = Date.now();
    room.status = 'question';
    return { room, finished: false };
  }

  // ===== โหมดใครคือใคร (whoami) =====
  // แต่ละคนได้ entity ลับ 1 ตัว (คนอื่นเห็น ตัวเองไม่เห็น) ผลัดตาถามคำถาม yes/no คนถัดไปในเทิร์นเกี่ยวกับตัวตนตัวเอง
  // หรือทายตัวตนตัวเองแทนก็ได้ในตาของตัวเอง — ทายถูกให้แต้มตามจำนวนคำถามที่ใช้ไป (น้อยกว่า = เยอะกว่า)

  async runWhoamiRound(room) {
    const ids = [...room.players.keys()];
    const entities = await db.getRandomEntities(ids.length);
    if (entities.length < ids.length) {
      throw new Error('คลังตัวตนในระบบไม่พอสำหรับจำนวนผู้เล่น กรุณาเพิ่มในหน้าแอดมิน');
    }
    if (!room.gameId) {
      room.gameId = await db.ensureGame(room.code);
    }

    room.whoamiEntities = new Map(entities.map((e) => [e.id, e]));
    const shuffledEntities = shuffle(entities);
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
    room.status = 'whoami_turn';
  }

  async startWhoamiRound(code) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    if (room.mode !== 'whoami') throw new Error('ห้องนี้ไม่ใช่โหมดใครคือใคร');
    if (room.status !== 'lobby') throw new Error('รอบนี้กำลังเล่นอยู่แล้ว');
    if (room.players.size < MIN_PLAYERS) throw new Error(`ต้องมีผู้เล่นอย่างน้อย ${MIN_PLAYERS} คน`);
    room.status = 'starting';
    try {
      await this.runWhoamiRound(room);
    } catch (err) {
      room.status = 'lobby';
      throw err;
    }
    return room;
  }

  // คนที่ถึงตาปัจจุบันจะ "ถาม" คนนี้เสมอ (คนถัดไปในเทิร์น ไม่ให้เลือกเอง กันความซับซ้อน)
  getWhoamiNextTarget(room) {
    const n = room.whoamiTurnOrder.length;
    if (n === 0) return null;
    return room.whoamiTurnOrder[(room.whoamiTurnIndex + 1) % n];
  }

  askQuestion(code, askerId, targetId, questionText) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    if (room.status !== 'whoami_turn') throw new Error('ยังไม่ถึงรอบถามตอบ');
    if (room.pendingQuestion) throw new Error('มีคำถามค้างรอคำตอบอยู่');
    const currentPid = room.whoamiTurnOrder[room.whoamiTurnIndex];
    if (currentPid !== askerId) throw new Error('ยังไม่ถึงตาคุณ');
    const expectedTarget = this.getWhoamiNextTarget(room);
    if (targetId !== expectedTarget) throw new Error('ต้องถามคนถัดไปในเทิร์นเท่านั้น');
    const trimmed = (questionText || '').trim();
    if (!trimmed) throw new Error('กรุณาพิมพ์คำถาม');
    if (trimmed.length > 120) throw new Error('คำถามยาวเกินไป');
    room.pendingQuestion = { askerId, targetId, question: trimmed, askedAt: Date.now() };
    return room;
  }

  answerQuestion(code, answererId, answer) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    if (room.status !== 'whoami_turn') throw new Error('ยังไม่ถึงรอบถามตอบ');
    if (!room.pendingQuestion) throw new Error('ไม่มีคำถามค้างอยู่');
    if (room.pendingQuestion.targetId !== answererId) throw new Error('ไม่ใช่คำถามที่ถามคุณ');
    if (!WHOAMI_ANSWERS.includes(answer)) throw new Error('คำตอบไม่ถูกต้อง');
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
    room.whoamiTurnsTaken += 1;
    const roundFinished = this.advanceWhoamiTurn(room);
    return { room, roundFinished };
  }

  submitGuess(code, pid, guessEntityId) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    if (room.status !== 'whoami_turn') throw new Error('ยังไม่ถึงรอบทาย');
    if (room.pendingQuestion) throw new Error('มีคำถามค้างรอคำตอบอยู่ ทายไม่ได้ตอนนี้');
    const currentPid = room.whoamiTurnOrder[room.whoamiTurnIndex];
    if (currentPid !== pid) throw new Error('ยังไม่ถึงตาคุณ');
    if (room.finishedPids.has(pid)) throw new Error('คุณทายถูกไปแล้ว');
    const correctEntityId = room.assignments.get(pid);
    const correct = Number(guessEntityId) === correctEntityId;
    let points = 0;
    if (correct) {
      room.finishedPids.add(pid);
      const questionsUsed = room.whoamiTurnsUsed.get(pid) || 0;
      const remainingFraction = Math.max(0, (WHOAMI_SCORE_QUESTION_CAP - questionsUsed) / WHOAMI_SCORE_QUESTION_CAP);
      points = Math.round(500 + 500 * remainingFraction);
      room.scores.set(pid, (room.scores.get(pid) || 0) + points);
    }
    room.whoamiTurnsTaken += 1;
    const finished = this.advanceWhoamiTurn(room);
    return { room, correct, points, finished };
  }

  // เรียกจากตัวจับเวลาฝั่ง server เมื่อเงียบเกินไป ไม่ถาม/ไม่ทาย/ไม่ตอบทันเวลา
  // ครอบคลุมทั้งสองกรณี: มีคำถามค้างรอคำตอบอยู่ (ปิดให้เป็น "หมดเวลา") หรือยังไม่ได้ทำอะไรเลย (ข้ามตาเฉยๆ)
  skipWhoamiTurn(code) {
    const room = this.getRoom(code);
    if (!room || room.status !== 'whoami_turn') return null;
    if (room.pendingQuestion) {
      const { askerId, targetId, question } = room.pendingQuestion;
      room.questionLog.push({
        askerId,
        askerNickname: room.nicknameOf(askerId),
        targetId,
        targetNickname: room.nicknameOf(targetId),
        question,
        answer: '(หมดเวลา)',
      });
      room.whoamiTurnsUsed.set(askerId, (room.whoamiTurnsUsed.get(askerId) || 0) + 1);
      room.pendingQuestion = null;
    }
    room.whoamiTurnsTaken += 1;
    const finished = this.advanceWhoamiTurn(room);
    return { room, finished };
  }

  // ตรวจว่าจบรอบหรือยัง (ทุกคนทายถูกหมด หรือครบจำนวนตาสูงสุด) ถ้ายัง ขยับไปตาถัดไป (ข้ามคนที่ทายถูกแล้ว)
  // คืนค่า true ถ้าจบรอบ (ตั้ง status เป็น whoami_reveal ให้แล้ว), false ถ้ายังเล่นต่อ
  // หมายเหตุ: ฟังก์ชันนี้ไม่แตะ whoamiTurnsTaken เอง ผู้เรียกต้องเพิ่มเองก่อนถ้านับเป็นการใช้ตาจริง
  advanceWhoamiTurn(room) {
    if (room.finishedPids.size >= room.players.size || room.whoamiTurnsTaken >= WHOAMI_MAX_TURNS) {
      room.status = 'whoami_reveal';
      room.readyPlayers = new Set();
      return true;
    }
    const n = room.whoamiTurnOrder.length;
    if (n === 0) {
      room.status = 'whoami_reveal';
      room.readyPlayers = new Set();
      return true;
    }
    for (let i = 0; i < n; i++) {
      room.whoamiTurnIndex = (room.whoamiTurnIndex + 1) % n;
      if (!room.finishedPids.has(room.whoamiTurnOrder[room.whoamiTurnIndex])) break;
    }
    return false;
  }

  async resolveWhoamiRound(code) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    const reveals = room.whoamiTurnOrder.map((pid) => {
      const entityId = room.assignments.get(pid);
      const entity = room.whoamiEntities.get(entityId);
      return {
        pid,
        nickname: room.nicknameOf(pid),
        entity: entity ? { id: entity.id, nameTh: entity.name_th, category: entity.category } : null,
        guessedCorrectly: room.finishedPids.has(pid),
      };
    });
    const result = { reveals, scoreboard: room.scoreboard() };
    room.whoamiLastResult = result;
    return result;
  }

  submitClue(code, pid, clue) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    if (room.status !== 'clue') throw new Error('ยังไม่ถึงรอบให้คำใบ้');
    const currentPlayerId = room.turnOrder[room.currentTurnIndex];
    if (currentPlayerId !== pid) throw new Error('ยังไม่ถึงตาคุณ');
    const trimmed = (clue || '').trim();
    if (!trimmed) throw new Error('กรุณาพิมพ์คำใบ้');
    if (trimmed.length > 60) throw new Error('คำใบ้ยาวเกินไป');

    room.clues.push({ id: pid, nickname: room.nicknameOf(pid), clue: trimmed, skipped: false });
    this.advanceClueTurn(room);

    const roundDone = room.status === 'voting';
    return { room, roundDone };
  }

  // เรียกจากตัวจับเวลาฝั่ง server เมื่อผู้เล่นไม่พิมพ์คำใบ้ทันภายในเวลาที่กำหนด
  // reason: 'timeout' (หมดเวลา 30 วิอัตโนมัติ) หรือ 'voluntary' (เจ้าตัวกดข้ามตาเอง)
  skipClueTurn(code, reason = 'timeout') {
    const room = this.getRoom(code);
    if (!room || room.status !== 'clue') return null;
    const skippedId = room.turnOrder[room.currentTurnIndex];
    const skippedNickname = room.nicknameOf(skippedId);
    const label = reason === 'voluntary' ? '(ข้ามตา)' : '(หมดเวลา)';
    room.clues.push({ id: skippedId, nickname: skippedNickname, clue: label, skipped: true });
    this.advanceClueTurn(room);

    const roundDone = room.status === 'voting';
    return { room, roundDone, skippedNickname, voluntary: reason === 'voluntary' };
  }

  submitVote(code, voterId, targetId) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    if (room.status !== 'voting') throw new Error('ยังไม่ถึงรอบโหวต');
    if (targetId !== 'skip' && !room.players.has(targetId)) throw new Error('ผู้เล่นที่โหวตไม่อยู่ในห้องแล้ว');
    room.votes.set(voterId, targetId);
    const allVoted = room.votes.size >= room.turnOrder.length;
    return { room, allVoted };
  }

  tallyVotes(room) {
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

  async resolveRound(code) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    const { eliminatedId, counts } = this.tallyVotes(room);
    const voteCounts = [...counts.entries()].map(([id, count]) => ({
      nickname: id === 'skip' ? 'ข้ามโหวต' : room.nicknameOf(id),
      count,
    }));

    // เสมอ หรือ "ข้าม" ได้คะแนนสูงสุด -> ยังชี้ขาดไม่ได้ ไปให้คำใบ้กันต่ออีก 2 รอบแล้วโหวตใหม่
    if (eliminatedId === null || eliminatedId === 'skip') {
      room.clueRoundsRequired += EXTRA_CLUE_ROUNDS_ON_INCONCLUSIVE;
      room.status = 'clue';
      room.votes = new Map();
      return {
        inconclusive: true,
        voteCounts,
        clues: room.clues,
        clueRoundNumber: room.clueRoundsCompleted + 1,
        clueRoundsRequired: room.clueRoundsRequired,
        currentTurnNickname: room.nicknameOf(room.turnOrder[room.currentTurnIndex]),
        currentTurnId: room.turnOrder[room.currentTurnIndex],
      };
    }

    const eliminatedIsBlacksheep = eliminatedId === room.blacksheepId;
    const outcome = eliminatedIsBlacksheep ? 'villagers_win' : 'blacksheep_win_survived';

    // คิดคะแนน: จับแกะดำได้ -> คนที่โหวตถูกได้คนละ 1 แต้ม
    // จับไม่ได้ (โหวตผิดคนแบบชี้ขาด) -> แกะดำได้แต้มเท่ากับจำนวนคนที่ "ไม่ได้" โหวตถูก
    const pointsAwarded = [];
    if (eliminatedIsBlacksheep) {
      for (const [voterId, targetId] of room.votes.entries()) {
        if (targetId === room.blacksheepId) {
          room.scores.set(voterId, (room.scores.get(voterId) || 0) + 1);
          pointsAwarded.push({ nickname: room.nicknameOf(voterId), points: 1 });
        }
      }
    } else {
      let correctVoterCount = 0;
      for (const targetId of room.votes.values()) {
        if (targetId === room.blacksheepId) correctVoterCount += 1;
      }
      const blacksheepPoints = room.turnOrder.length - correctVoterCount;
      room.scores.set(room.blacksheepId, (room.scores.get(room.blacksheepId) || 0) + blacksheepPoints);
      pointsAwarded.push({ nickname: room.nicknameOf(room.blacksheepId), points: blacksheepPoints });
    }

    room.status = 'reveal';
    room.readyPlayers = new Set();
    await this.persistOutcome(room, eliminatedId, outcome);

    const result = {
      inconclusive: false,
      eliminatedId,
      eliminatedNickname: room.nicknameOf(eliminatedId),
      blacksheepId: room.blacksheepId,
      blacksheepNickname: room.nicknameOf(room.blacksheepId),
      majorityWord: room.entityPair.majority_word,
      blacksheepWord: room.entityPair.blacksheep_word,
      category: room.entityPair.category,
      voteCounts,
      outcome,
      pointsAwarded,
      scoreboard: room.scoreboard(),
    };
    room.lastResult = result;
    return result;
  }

  async persistOutcome(room, eliminatedId, outcome) {
    const blacksheepWon = outcome === 'blacksheep_win_survived';
    try {
      await db.recordRound({
        gameId: room.gameId,
        roundNumber: room.roundNumber,
        entityPairId: room.entityPairId,
        playerCount: room.turnOrder.length,
        blacksheepNickname: room.nicknameOf(room.blacksheepId),
        eliminatedNickname: eliminatedId ? room.nicknameOf(eliminatedId) : null,
        outcome,
      });

      const statUpdates = room.turnOrder.map((id) => {
        const isBlacksheep = id === room.blacksheepId;
        const won = isBlacksheep ? blacksheepWon : !blacksheepWon;
        return db.upsertPlayerStats(room.nicknameOf(id), {
          won,
          wasBlacksheep: isBlacksheep,
          blacksheepWon,
        });
      });
      await Promise.all(statUpdates);
    } catch (err) {
      console.error('Failed to persist round outcome:', err.message);
    }
  }

  backToLobby(code) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    this.resetToLobby(room);
    return room;
  }
}

module.exports = {
  GameManager,
  MIN_PLAYERS,
  MAX_PLAYERS,
  CLUE_TURN_TIMEOUT_MS,
  READY_TIMEOUT_MS,
  RECONNECT_GRACE_MS,
  QUIZ_QUESTION_TIMEOUT_MS,
  QUIZ_QUESTION_COUNT,
  WHOAMI_TURN_TIMEOUT_MS,
  WHOAMI_MAX_TURNS,
};
