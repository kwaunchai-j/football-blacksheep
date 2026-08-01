const { customAlphabet } = require('nanoid');
const db = require('./db');

const MIN_PLAYERS = 3;
const MAX_PLAYERS = 12;
const INITIAL_CLUE_ROUNDS = 5;
const EXTRA_CLUE_ROUNDS_ON_INCONCLUSIVE = 2;
const CLUE_TURN_TIMEOUT_MS = 30000;
const READY_TIMEOUT_MS = 30000;
const RECONNECT_GRACE_MS = 20000;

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
  constructor(code, hostId, hostNickname, hostSocketId) {
    this.code = code;
    this.hostId = hostId;
    this.players = new Map(); // pid -> { nickname }
    this.players.set(hostId, { nickname: hostNickname });
    this.connections = new Map(); // pid -> socket.id ที่ต่ออยู่ตอนนี้ (ไม่มี key = หลุดการเชื่อมต่อ)
    this.connections.set(hostId, hostSocketId);
    this.status = 'lobby'; // lobby | clue | voting | reveal
    this.entityPair = null;
    this.entityPairId = null;
    this.blacksheepId = null;
    this.turnOrder = [];
    this.currentTurnIndex = 0;
    this.clueRoundsCompleted = 0;
    this.clueRoundsRequired = INITIAL_CLUE_ROUNDS;
    this.clues = [];
    this.votes = new Map();
    this.roundNumber = 0;
    this.gameId = null;
    this.scores = new Map(); // pid -> คะแนนสะสมในห้องนี้ (คนละส่วนกับ leaderboard รวม)
    this.readyPlayers = new Set(); // pid ที่กดพร้อมเล่นรอบถัดไปแล้ว
    this.lastResult = null; // ผลรอบล่าสุด เก็บไว้ส่งให้คนที่ reconnect ตอนอยู่เฟส reveal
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

  createRoom(pid, socketId, nickname) {
    let code;
    do {
      code = genCode();
    } while (this.rooms.has(code));
    const room = new Room(code, pid, nickname, socketId);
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
    if ((room.status === 'clue' || room.status === 'voting' || room.status === 'reveal') && room.players.size < MIN_PLAYERS) {
      this.resetToLobby(room);
      roundAborted = true;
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

    return { room, deleted: false, roundAborted, cluePhaseUpdate, cluePhaseJustEnded, votingNowComplete, readyNowComplete };
  }

  resetToLobby(room) {
    room.status = 'lobby';
    room.entityPair = null;
    room.entityPairId = null;
    room.blacksheepId = null;
    room.turnOrder = [];
    room.currentTurnIndex = 0;
    room.clueRoundsCompleted = 0;
    room.clueRoundsRequired = INITIAL_CLUE_ROUNDS;
    room.clues = [];
    room.votes = new Map();
    room.readyPlayers = new Set();
    room.lastResult = null;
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
    room.clueRoundsRequired = INITIAL_CLUE_ROUNDS;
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
    await this.runRound(room);
    return room;
  }

  // เรียกหลังทุกคนกดพร้อมในเฟส reveal เพื่อเข้ารอบถัดไปทันทีโดยไม่ต้องกลับ lobby
  async continueToNextRound(code) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    if (room.status !== 'reveal') throw new Error('ยังไม่ถึงเวลาเริ่มรอบใหม่');
    if (room.players.size < MIN_PLAYERS) throw new Error(`ต้องมีผู้เล่นอย่างน้อย ${MIN_PLAYERS} คน`);
    await this.runRound(room);
    return room;
  }

  markReady(code, pid) {
    const room = this.getRoom(code);
    if (!room) throw new Error('ไม่พบห้องนี้');
    if (room.status !== 'reveal') throw new Error('ยังไม่ถึงเวลากดพร้อม');
    if (!room.players.has(pid)) throw new Error('คุณไม่อยู่ในห้องนี้แล้ว');
    room.readyPlayers.add(pid);
    const allReady = room.readyPlayers.size >= room.players.size;
    return { room, allReady };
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
  skipClueTurn(code) {
    const room = this.getRoom(code);
    if (!room || room.status !== 'clue') return null;
    const skippedId = room.turnOrder[room.currentTurnIndex];
    const skippedNickname = room.nicknameOf(skippedId);
    room.clues.push({ id: skippedId, nickname: skippedNickname, clue: '(หมดเวลา)', skipped: true });
    this.advanceClueTurn(room);

    const roundDone = room.status === 'voting';
    return { room, roundDone, skippedNickname };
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
};
