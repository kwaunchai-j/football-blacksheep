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
  MAX_PLAYERS_WEB,
  MAX_PLAYERS_WHOAMI,
  INITIAL_CLUE_ROUNDS,
  MIN_CLUE_ROUNDS,
  MAX_CLUE_ROUNDS,
} = require('./constants');

const MODE_CLOSED_MESSAGE = 'โหมดนี้ยังไม่เปิด';
// กลับเข้าที่นั่งที่ไม่ใช่ของบัญชีนี้ (และไม่ใช่ที่นั่งของ guest ที่รวมเข้าบัญชีนี้) — ข้อความเดียวกับ rejoin ที่ข้อมูลไม่ครบ (GA-13)
const REJOIN_DENIED_MESSAGE = 'ไม่สามารถกลับเข้าห้องได้';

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
  // web = คำขอบอกว่ามาจากเว็บ (GAME_MODE_WHOAMI=web เปิดเฉพาะเว็บ) — เป็นคำบอกของ client จึงกันแค่แอปรุ่นเก่าที่ไม่รู้จักกติกาใหม่ ไม่ใช่ด่านความปลอดภัย
  assertModeOpen(mode, web) {
    if (mode === 'whoami' && !(web === true ? features.whoamiWeb : features.whoami)) throw new GameError(MODE_CLOSED_MESSAGE);
  }

  // คืน { room, rejoinToken } — rejoinToken ต้องส่งให้เจ้าตัวคนเดียวเท่านั้น ห้าม broadcast
  createRoom({ pid, socketId, nickname, userId, avatar, mode, clueRounds, difficulty, webRoom }) {
    this.assertModeOpen(mode, webRoom);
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
      maxPlayers: maxPlayersFor(mode, webRoom),
    });
    this.rooms.set(code, room);
    return { room, rejoinToken };
  }

  joinRoom({ code, pid, socketId, nickname, userId, avatar, web }) {
    const room = this.requireRoom(code);
    this.assertModeOpen(room.mode, web); // ห้องค้างของโหมดที่ปิด (RM-18) · แอปเข้าห้องที่เปิดเฉพาะเว็บ
    if (room.status !== ROOM_STATUS.LOBBY) throw new GameError('เกมเริ่มไปแล้ว กรุณารอรอบถัดไป');
    if (room.has(pid)) throw new GameError('คุณอยู่ในห้องนี้อยู่แล้ว');
    if (room.playerCount() >= room.maxPlayers) throw new GameError(`ห้องเต็มแล้ว (สูงสุด ${room.maxPlayers} คน)`);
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
  //
  // เจ้าของที่นั่ง (design.md GA-13 · security.md #64): account = { userId, seatOwnerMergedInto } ที่ handler อ่านจากฐานมาก่อนแล้ว
  //   · userId = บัญชีของ socket ที่ขอกลับเข้า (U) · seatOwnerMergedInto = users.merged_into_user_id ของเจ้าของที่นั่ง (S) ณ ตอนอ่าน (GA-14)
//     · seatOwnerLookedUp = id ของ S ที่อ่านค่านั้นมา — ถ้าเจ้าของที่นั่งเปลี่ยนคั่นกลางระหว่างอ่านฐานกับตรวจ ค่าที่อ่านมาใช้ไม่ได้ (ถือว่าไม่ถูกรวม)
  //   · S = U → ตามเดิม · S ≠ U แต่ S ถูกรวมเข้า U → เปลี่ยนเจ้าของที่นั่งเป็น U (ชื่อในห้องคงเดิม) · นอกนั้น → GameError (handler ส่ง rejoinFailed · ที่นั่งไม่ถูกแตะ)
  //   · ที่นั่งไม่มีเจ้าของ (userId ว่าง) → ตามเดิม · ไม่ส่ง account = ไม่ตรวจเจ้าของ (ใช้เฉพาะจุดที่ไม่มี socket ผู้ใช้ — handler จริงส่งเสมอ)
  // ตรวจ+เปลี่ยนเจ้าของทั้งหมดเป็น sync ในการเรียกเดียว (ฐานข้อมูลอ่านก่อนเรียก) — ผูก connection ก็ต่อเมื่อผ่านทุกด่านแล้วเท่านั้น
  rejoinRoom(code, pid, socketId, rejoinToken, account) {
    const room = this.getRoom(code);
    if (!room || !room.has(pid)) return null;
    const seat = room.players.get(pid);
    if (!safeCompare(rejoinToken, seat.rejoinToken)) return null;
    const transfer = account ? this.planSeatOwner(room, pid, seat, account) : null;
    this.assertModeOpen(room.mode, features.whoamiWeb); // มีที่นั่งอยู่แล้ว = เคยผ่านด่านตอนเข้า ตรวจแค่ว่าโหมดยังเปิดอยู่
    if (transfer) this.transferSeat(room, seat, transfer);
    room.connections.set(pid, socketId);
    room.heldSeats.delete(pid);
    this.passHostFromHeldSeat(room);
    return room;
  }

  // หัวห้องหลุดนานจนเป็นที่นั่งที่เก็บไว้ → ให้คนที่ยังต่ออยู่เป็นแทน ไม่งั้นไม่มีใครสุ่มรอบใหม่ได้
  passHostFromHeldSeat(room) {
    if (!room.heldSeats.has(room.hostId)) return;
    const next = room.playerIds().find((id) => room.connections.has(id));
    if (next) room.hostId = next;
  }

  // คืน { from, to } ถ้าต้องเปลี่ยนเจ้าของที่นั่ง · null ถ้าไม่ต้อง · โยน GameError ถ้าไม่ให้กลับเข้า (ไม่แก้อะไรทั้งสิ้น)
  planSeatOwner(room, pid, seat, { userId, seatOwnerMergedInto, seatOwnerLookedUp }) {
    const owner = seat.userId;
    if (owner === null || owner === undefined) return null;
    const me = userId === null || userId === undefined ? null : String(userId);
    if (me === null) throw new GameError(REJOIN_DENIED_MESSAGE);
    if (String(owner) === me) return null;
    const sameOwnerAsLookup = seatOwnerLookedUp !== null && seatOwnerLookedUp !== undefined && String(seatOwnerLookedUp) === String(owner);
    const merged = !sameOwnerAsLookup || seatOwnerMergedInto === null || seatOwnerMergedInto === undefined ? null : String(seatOwnerMergedInto);
    if (merged !== me) throw new GameError(REJOIN_DENIED_MESSAGE);
    // หนึ่งบัญชีหนึ่งที่นั่งต่อห้อง (เหมือน joinRoom) — U นั่งที่อื่นในห้องนี้อยู่แล้ว = ไม่ให้ย้ายมาซ้อน
    for (const [otherPid, p] of room.players) {
      if (otherPid !== pid && p.userId !== null && p.userId !== undefined && String(p.userId) === me) throw new GameError(REJOIN_DENIED_MESSAGE);
    }
    return { from: String(owner), to: userId };
  }

  // เปลี่ยนเจ้าของที่นั่งจาก guest ที่ถูกรวมเป็นสมาชิก: userId ของที่นั่ง + ตัวนับรายงานของห้อง (key = บัญชีผู้รายงาน · MD-9 ไม่รีเซ็ตเพราะเปลี่ยนบัญชี)
  // nickname/avatar ไม่เปลี่ยนจนออกจากห้อง (คนอื่นเห็นชื่อเดิมตลอดเกม)
  transferSeat(room, seat, { from, to }) {
    seat.userId = to;
    const key = String(to);
    const carried = room.reportCounts.get(from) || 0;
    if (carried > 0) room.reportCounts.set(key, (room.reportCounts.get(key) || 0) + carried);
    room.reportCounts.delete(from);
  }

  // เรียกทันทีตอน socket disconnect เพื่อ mark ว่าออฟไลน์ชั่วคราว โดยยังไม่ตัดผู้เล่นออกจากเกม
  // socketId: socket ที่เพิ่งหลุด — ถ้าที่นั่งผูกกับ socket อื่นไปแล้ว (กลับเข้าห้องด้วย socket ใหม่ก่อนที่ socket เก่าจะหมดเวลา) การหลุดของตัวเก่าห้ามแตะที่นั่ง
  // คืน null = ไม่มีอะไรต้องทำ (review.md #121) · ไม่ส่ง socketId = ผู้เรียกรู้อยู่แล้วว่าที่นั่งยังเป็นของ socket ที่ตายนั้น (เช่น คิวจับคู่ที่ socket ตายก่อนผูก)
  markDisconnected(code, pid, socketId) {
    const room = this.getRoom(code);
    if (!room) return null;
    if (socketId !== undefined && room.connections.get(pid) !== socketId) return null;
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
    // ในห้องรอไม่มีข้อมูลเกมที่อ้างชื่อเขา จึงไม่ต้องจำ (และเข้า-ออกรัว ๆ ในห้องรอจึงไม่สะสม)
    if (room.status !== ROOM_STATUS.LOBBY) room.departed.set(pid, { nickname: removedPlayer.nickname, userId: removedPlayer.userId });
    room.players.delete(pid);
    room.connections.delete(pid);
    room.heldSeats.delete(pid);

    if (room.playerCount() === 0) {
      this.rooms.delete(room.code);
      return { room: null, deleted: true, removedPlayer };
    }

    if (room.hostId === pid) {
      room.hostId = room.players.keys().next().value;
    }

    // ยกเลิกรอบมีทางเดียว: คนเหลือไม่พอ (ข้อความตั้งต้น) หรือโหมดบอกว่าเล่นต่อไม่ได้ (abortMessage · GP-1)
    const tooFew = MID_ROUND_STATUSES.includes(room.status) && room.playerCount() < MIN_PLAYERS;
    const effects = tooFew ? {} : getMode(room.mode).handlePlayerRemoved(room, pid);
    if (tooFew || effects.abortMessage) {
      room.resetRoundState();
      return { room, deleted: false, roundAborted: true, abortMessage: effects.abortMessage, removedPlayer };
    }

    return { room, deleted: false, roundAborted: false, removedPlayer, ...effects };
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

  // หัวห้องสุ่มรอบใหม่กลางรอบ (โหมดที่ไม่มีเฟสผลรอบ — RESTART_STATUS ของโหมด)
  async restartRound(code, requesterPid) {
    const room = this.requireHost(code, requesterPid, 'สุ่มรอบใหม่');
    const restartStatus = getMode(room.mode).RESTART_STATUS;
    if (!restartStatus || room.status !== restartStatus) throw new GameError('ยังไม่ถึงเวลาเริ่มรอบใหม่');
    await this.#runRound(room, restartStatus);
    return room;
  }

  // ล็อกสถานะเป็น 'starting' ทันที (ก่อน await ใดๆ) กันกดซ้ำ/เรียกซ้อนกันจนแต่ละครั้งผ่านเช็ค status พร้อมกัน
  // ถ้าเริ่มรอบไม่สำเร็จ ให้ห้องกลับไปสถานะเดิมเพื่อให้ลองใหม่ได้
  async #runRound(room, previousStatus) {
    if (room.playerCount() < MIN_PLAYERS) throw new GameError(`ต้องมีผู้เล่นอย่างน้อย ${MIN_PLAYERS} คน`);
    room.status = ROOM_STATUS.STARTING;
    const gone = [...room.departed.keys()]; // ของรอบก่อน — คนที่ออกระหว่างกำลังเริ่มรอบนี้ยังต้องจำ
    try {
      await getMode(room.mode).startRound(room);
    } catch (err) {
      room.status = previousStatus;
      throw err;
    }
    for (const pid of gone) room.departed.delete(pid);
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

// เพดานคนของห้อง: ใครคือใครมีเพดานของตัวเอง · webRoom ไม่ใช่ true เป๊ะ = เพดานของแอป
function maxPlayersFor(mode, webRoom) {
  if (mode === 'whoami') return MAX_PLAYERS_WHOAMI;
  return webRoom === true ? MAX_PLAYERS_WEB : MAX_PLAYERS;
}

function clampClueRounds(value) {
  if (!Number.isInteger(value)) return INITIAL_CLUE_ROUNDS;
  return Math.min(MAX_CLUE_ROUNDS, Math.max(MIN_CLUE_ROUNDS, value));
}

module.exports = RoomManager;
