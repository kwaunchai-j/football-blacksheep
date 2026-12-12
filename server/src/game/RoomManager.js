const Room = require('./Room');
const { getMode } = require('./modes');
const { generateRoomCode, generateSecretToken, safeCompare } = require('./random');
const { GameError, NotFoundError } = require('../shared/errors');
const { parseDifficulty } = require('./hardMode');
const { features } = require('../config/features');
const {
  ROOM_STATUS,
  ROOM_MODES,
  MID_ROUND_STATUSES,
  MIN_PLAYERS,
  MAX_PLAYERS,
  INITIAL_CLUE_ROUNDS,
  MIN_CLUE_ROUNDS,
  MAX_CLUE_ROUNDS,
} = require('./constants');

const MODE_CLOSED_MESSAGE = 'โหมดนี้ยังไม่เปิด';

// จัดการ "วงจรชีวิตของห้อง" — สร้าง/เข้า/กลับเข้า/ออก และสั่งเริ่มรอบตามโหมดของห้อง
// กติกาเฉพาะโหมดไม่ได้อยู่ในคลาสนี้ (อยู่ใน game/modes/*) และคลาสนี้ก็ไม่รู้จัก socket.io ด้วย
class RoomManager {
  constructor() {
    this.rooms = new Map(); // code -> Room
  }

  // ---------- lookup ----------

  getRoom(code) {
    return this.rooms.get(String(code || '').toUpperCase());
  }

  requireRoom(code) {
    const room = this.getRoom(code);
    if (!room) throw new NotFoundError('ไม่พบห้องนี้');
    return room;
  }

  requireHost(code, pid, action = 'ทำสิ่งนี้') {
    const room = this.requireRoom(code);
    if (room.hostId !== pid) throw new GameError(`เฉพาะหัวห้องเท่านั้นที่${action}ได้`);
    return room;
  }

  // ---------- สมาชิกในห้อง ----------

  // สวิตช์โหมด (design.md RM-18): ห้องโหมดที่ปิดอยู่ต้องไม่เกิดและไม่มีใครเข้า — ต้องเช็กก่อนที่ createRoom จะแปลงโหมดที่ไม่รู้จัก
  // เป็น blacksheep (ห้ามตกไปเป็นแกะดำเงียบ ๆ) · handler เรียกซ้ำก่อนแตะฐานข้อมูล · โหมดอื่นไม่ถูกกั้นที่นี่
  assertModeOpen(mode) {
    if (mode === 'whoami' && !features.whoami) throw new GameError(MODE_CLOSED_MESSAGE);
  }

  // คืน { room, rejoinToken } — rejoinToken ต้องส่งให้เจ้าตัวคนเดียวเท่านั้น ห้าม broadcast
  createRoom({ pid, socketId, nickname, userId, avatar, mode, clueRounds, difficulty }) {
    this.assertModeOpen(mode);
    let code;
    do {
      code = generateRoomCode();
    } while (this.rooms.has(code));

    const rejoinToken = generateSecretToken();
    const room = new Room({
      code,
      hostId: pid,
      hostNickname: nickname,
      hostSocketId: socketId,
      hostRejoinToken: rejoinToken,
      hostUserId: userId,
      hostAvatar: avatar,
      mode: ROOM_MODES.includes(mode) ? mode : 'blacksheep',
      initialClueRounds: clampClueRounds(clueRounds),
      difficulty: parseDifficulty(difficulty),
    });
    this.rooms.set(code, room);
    return { room, rejoinToken };
  }

  joinRoom({ code, pid, socketId, nickname, userId, avatar }) {
    const room = this.requireRoom(code);
    this.assertModeOpen(room.mode); // ห้องค้างของโหมดที่ปิด (RM-18)
    if (room.status !== ROOM_STATUS.LOBBY) throw new GameError('เกมเริ่มไปแล้ว กรุณารอรอบถัดไป');
    if (room.has(pid)) throw new GameError('คุณอยู่ในห้องนี้อยู่แล้ว');
    if (room.playerCount() >= MAX_PLAYERS) throw new GameError(`ห้องเต็มแล้ว (สูงสุด ${MAX_PLAYERS} คน)`);
    // หนึ่งบัญชีนั่งได้ที่เดียวต่อห้อง กันเปิดหลายแท็บมาปั่นจำนวนคน/คะแนน
    if (userId && [...room.players.values()].some((p) => p.userId === userId)) {
      throw new GameError('บัญชีนี้อยู่ในห้องนี้อยู่แล้ว');
    }
    const nameTaken = [...room.players.values()].some(
      (p) => p.nickname.toLowerCase() === nickname.toLowerCase()
    );
    if (nameTaken) throw new GameError('ชื่อนี้มีคนใช้ในห้องแล้ว');

    const rejoinToken = generateSecretToken();
    room.players.set(pid, { nickname, rejoinToken, userId, avatar: avatar || null });
    room.connections.set(pid, socketId);
    return { room, rejoinToken };
  }

  // ใช้ตอน socket ใหม่ (เน็ตหลุดแล้วต่อใหม่ หรือรีเฟรชหน้า) พยายามกลับเข้าที่นั่งเดิม
  // ต้องมี rejoinToken ที่ตรงกับที่ออกให้ตอนเข้าห้องด้วย — pid อย่างเดียวไม่พอ เพราะ pid ของทุกคน
  // ถูก broadcast ไปกับ playerList อยู่แล้ว ถ้าเช็คแค่ pid ใครก็ยึดที่นั่ง (และคำลับ) ของคนอื่นได้
  // คืนค่า null ถ้าไม่พบห้อง / ไม่เคยอยู่ในห้อง (หมด grace period) / token ไม่ตรง
  // โยน GameError "โหมดนี้ยังไม่เปิด" ถ้าเป็นห้องของโหมดที่ปิด (RM-18) — เช็กหลัง token ตรงแล้ว คนนอกไม่ได้ข้อมูลเพิ่ม
  rejoinRoom(code, pid, socketId, rejoinToken) {
    const room = this.getRoom(code);
    if (!room || !room.has(pid)) return null;
    if (!safeCompare(rejoinToken, room.players.get(pid).rejoinToken)) return null;
    this.assertModeOpen(room.mode);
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

  // ตัดผู้เล่นออกจากห้องจริง (กดออกเอง หรือหลุดเกิน grace period)
  // คืน side effect ที่ชั้น realtime ต้องกระจายต่อ — ตัวมันเองไม่ emit อะไรทั้งสิ้น
  removePlayer(code, pid) {
    const room = this.getRoom(code);
    if (!room || !room.has(pid)) return null;

    // เก็บไว้ก่อนลบ — ชั้น realtime ใช้ตัดสินว่าต้องลบ record ของ guest ทิ้งจาก DB ด้วยไหม (ปิด session แล้ว)
    const removedPlayer = room.players.get(pid);
    room.players.delete(pid);
    room.connections.delete(pid);

    if (room.playerCount() === 0) {
      this.rooms.delete(room.code);
      return { room: null, deleted: true, removedPlayer };
    }

    if (room.hostId === pid) {
      room.hostId = room.players.keys().next().value;
    }

    if (MID_ROUND_STATUSES.includes(room.status) && room.playerCount() < MIN_PLAYERS) {
      room.resetRoundState();
      return { room, deleted: false, roundAborted: true, removedPlayer };
    }

    return {
      room,
      deleted: false,
      roundAborted: false,
      removedPlayer,
      ...getMode(room.mode).handlePlayerRemoved(room, pid),
    };
  }

  // ---------- วงจรของรอบเกม ----------

  // เริ่มรอบใหม่จากห้องรอ (เฉพาะหัวห้อง) — เลือกกติกาตามโหมดที่ห้องตั้งไว้ตอนสร้าง
  async startRound(code, requesterPid) {
    const room = this.requireHost(code, requesterPid, 'เริ่มเกม');
    if (room.status !== ROOM_STATUS.LOBBY) throw new GameError('รอบนี้กำลังเล่นอยู่แล้ว');
    await this.#runRound(room, ROOM_STATUS.LOBBY);
    return room;
  }

  // เรียกหลังทุกคนกดพร้อมในเฟส reveal เพื่อเข้ารอบถัดไปทันทีโดยไม่ต้องกลับห้องรอ
  async continueToNextRound(code) {
    const room = this.requireRoom(code);
    const revealStatus = getMode(room.mode).REVEAL_STATUS;
    if (!revealStatus || room.status !== revealStatus) throw new GameError('ยังไม่ถึงเวลาเริ่มรอบใหม่');
    await this.#runRound(room, revealStatus);
    return room;
  }

  // ล็อกสถานะเป็น 'starting' ทันที (ก่อน await ใดๆ) กันกดซ้ำ/เรียกซ้อนกันจนแต่ละครั้งผ่านเช็ค status พร้อมกัน
  // ถ้าเริ่มรอบไม่สำเร็จ ให้ห้องกลับไปสถานะเดิมเพื่อให้ลองใหม่ได้
  async #runRound(room, previousStatus) {
    if (room.playerCount() < MIN_PLAYERS) throw new GameError(`ต้องมีผู้เล่นอย่างน้อย ${MIN_PLAYERS} คน`);
    room.status = ROOM_STATUS.STARTING;
    try {
      await getMode(room.mode).startRound(room);
    } catch (err) {
      room.status = previousStatus;
      throw err;
    }
  }

  markReady(code, pid) {
    const room = this.requireRoom(code);
    const revealStatus = getMode(room.mode).REVEAL_STATUS;
    if (!revealStatus || room.status !== revealStatus) throw new GameError('ยังไม่ถึงเวลากดพร้อม');
    if (!room.has(pid)) throw new GameError('คุณไม่อยู่ในห้องนี้แล้ว');
    room.readyPlayers.add(pid);
    return { room, allReady: room.readyPlayers.size >= room.playerCount() };
  }

  backToLobby(code) {
    const room = this.requireRoom(code);
    room.resetRoundState();
    return room;
  }
}

function clampClueRounds(value) {
  if (!Number.isInteger(value)) return INITIAL_CLUE_ROUNDS;
  return Math.min(MAX_CLUE_ROUNDS, Math.max(MIN_CLUE_ROUNDS, value));
}

module.exports = RoomManager;
