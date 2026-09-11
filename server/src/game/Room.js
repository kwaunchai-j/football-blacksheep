const { ROOM_STATUS } = require('./constants');

// หมายเหตุ: ทุก id ในคลาสนี้คือ "pid" (persistent player id ที่ client สุ่มเก็บไว้ใน localStorage)
// ไม่ใช่ socket.id ของ connection ปัจจุบัน เพื่อให้ผู้เล่นกลับเข้าห้องเดิมได้หลังเน็ตหลุด/รีเฟรช
// (ดู room.connections สำหรับ mapping pid -> socket.id ที่ต่ออยู่ตอนนี้)
//
// Room เก็บ "สถานะ" ของห้องอย่างเดียว ไม่มีกติกาเกมอยู่ในนี้
// กติกาของแต่ละโหมดอยู่ใน game/modes/* ส่วนวงจรชีวิตห้องอยู่ใน game/RoomManager.js
class Room {
  constructor({ code, hostId, hostNickname, hostSocketId, hostRejoinToken, hostUserId, hostAvatar, mode, initialClueRounds }) {
    this.code = code;
    this.mode = mode; // 'blacksheep' | 'quiz' | 'whoami' — คงที่ตลอดอายุห้อง เลือกตอนสร้างห้อง
    this.hostId = hostId;
    // คนละตัวกับ hostId — hostId ย้ายไปคนอื่นได้ตอนหัวห้องออก (ดู RoomManager.removePlayer)
    // แต่สองค่านี้ต้องคงที่ตลอดอายุห้อง ใช้ตัดสินใจตอนคืนค่าสร้างห้องถ้าห้องถูกทิ้งก่อนเริ่มเกม
    // (สมาชิกได้เหรียญคืน, guest ได้สิทธิ์ที่แลกมาจากโฆษณาคืน จึงต้องรู้ pid ของคนสร้างด้วย)
    this.creatorUserId = hostUserId;
    this.creatorPid = hostId;
    this.createdAt = Date.now();
    // pid -> { nickname, rejoinToken, userId, avatar }
    // avatar = ผลของ shared/avatar.js (null สำหรับ guest) ถ่ายสำเนามาตอนเข้าห้องครั้งเดียว
    // ตั้งใจไม่ตามอัปเดตระหว่างอยู่ในห้อง: เปลี่ยนกรอบกลางเกมแล้วให้คนอื่นเห็นทันทีไม่คุ้มกับการ query DB
    // ทุกครั้งที่ broadcast — ออกจากห้องแล้วเข้าใหม่ก็ได้ของใหม่
    // rejoinToken = ความลับที่ส่งให้เจ้าตัวคนเดียวตอนเข้าห้อง ใช้ยืนยันตัวตนตอนกลับเข้าห้อง
    // ห้ามหลุดออกไปกับ payload ที่ broadcast เด็ดขาด (ดู playerList() ที่เลือกส่งเฉพาะ field ที่ปลอดภัย)
    this.players = new Map([
      [hostId, { nickname: hostNickname, rejoinToken: hostRejoinToken, userId: hostUserId, avatar: hostAvatar || null }],
    ]);
    this.connections = new Map([[hostId, hostSocketId]]); // pid -> socket.id ที่ต่ออยู่ตอนนี้ (ไม่มี key = หลุดการเชื่อมต่อ)
    this.initialClueRounds = initialClueRounds; // จำนวนรอบใบ้ที่ host ตั้งไว้ตอนสร้างห้อง คงที่ตลอดอายุห้อง

    this.roundNumber = 0;
    this.gameId = null;
    this.scores = new Map(); // pid -> คะแนนสะสมในห้องนี้ (คนละส่วนกับ leaderboard รวม)

    this.resetRoundState();
  }

  // ล้างสถานะของรอบที่เพิ่งเล่นจบ/ถูกยกเลิก แล้วกลับไปเป็นห้องรอ
  // ไม่ล้าง scores, roundNumber, gameId เพราะเป็นของสะสมตลอดเซสชันของห้อง
  resetRoundState() {
    this.status = ROOM_STATUS.LOBBY;
    this.readyPlayers = new Set(); // pid ที่กดพร้อมเล่นรอบถัดไปแล้ว

    // ----- โหมดแกะดำ -----
    this.entityPair = null;
    this.entityPairId = null;
    this.blacksheepId = null;
    this.turnOrder = [];
    this.currentTurnIndex = 0;
    this.clueRoundsCompleted = 0;
    this.clueRoundsRequired = this.initialClueRounds; // ขยับขึ้นชั่วคราวถ้าโหวตไม่ชี้ขาด แล้ว reset กลับทุกรอบใหม่
    this.clues = [];
    this.votes = new Map(); // pid -> targetId | 'skip'
    this.lastResult = null; // ผลรอบล่าสุด เก็บไว้ส่งให้คนที่ reconnect ตอนอยู่เฟส reveal

    // ----- โหมดทายคำถาม -----
    this.quizQuestions = []; // ชุดคำถามที่สุ่มไว้สำหรับเกมรอบนี้
    this.quizIndex = 0;
    this.quizAnswers = new Map(); // pid -> { choice, answeredAt }
    this.quizQuestionStartedAt = null;
    this.quizLastReveal = null; // เฉลยข้อล่าสุด เก็บไว้ส่งให้คนที่ reconnect ตอนอยู่เฟส question_reveal

    // ----- โหมดใครคือใคร -----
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
  }

  playerList() {
    return [...this.players.entries()].map(([id, p]) => ({
      id,
      nickname: p.nickname,
      isHost: id === this.hostId,
      connected: this.connections.has(id),
      avatar: p.avatar || null,
    }));
  }

  avatarOf(id) {
    return this.players.get(id)?.avatar || null;
  }

  playerIds() {
    return [...this.players.keys()];
  }

  playerCount() {
    return this.players.size;
  }

  has(pid) {
    return this.players.has(pid);
  }

  nicknameOf(id) {
    return this.players.get(id)?.nickname || '(ออกจากห้องไปแล้ว)';
  }

  socketIdOf(id) {
    return this.connections.get(id) || null;
  }

  addPoints(pid, points) {
    this.scores.set(pid, (this.scores.get(pid) || 0) + points);
  }

  scoreboard() {
    return this.playerIds()
      .map((id) => ({ nickname: this.nicknameOf(id), avatar: this.avatarOf(id), points: this.scores.get(id) || 0 }))
      .sort((a, b) => b.points - a.points);
  }
}

module.exports = Room;
