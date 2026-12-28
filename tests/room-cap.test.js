// เพดานคนของห้อง (ผู้ใช้ตัดสิน 2026-12-27 · security.md #71): ห้องที่สร้างจากเว็บสูงสุด 30 · ห้องจากแอป/client เก่าสูงสุด 12 เท่าเดิม
// ตัดสินตอนสร้างห้องและจดไว้บนห้อง — ไม่ขึ้นกับว่าใครเข้ามาหรือใครเป็นหัวห้องทีหลัง · ไม่ใช้ DB
const ROOT = require('path').join(__dirname, '..');
const RoomManager = require(ROOT + '/server/src/game/RoomManager');
const { MIN_PLAYERS, MAX_PLAYERS, MAX_PLAYERS_WEB } = require(ROOT + '/server/src/game/constants');
const { rejoinPayload } = require(ROOT + '/server/src/realtime/payloads');
const userRepository = require(ROOT + '/server/src/db/repositories/userRepository');
const registerRoomHandlers = require(ROOT + '/server/src/realtime/handlers/roomHandlers');
const { CLIENT_EVENTS, SERVER_EVENTS } = require(ROOT + '/server/src/realtime/events');

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};

const create = (rooms, extra = {}) =>
  rooms.createRoom({ pid: 'p0', socketId: 's0', nickname: 'n0', userId: 1, mode: 'blacksheep', clueRounds: 1, ...extra }).room;
const join = (rooms, code, i) =>
  rooms.joinRoom({ code, pid: `p${i}`, socketId: `s${i}`, nickname: `n${i}`, userId: i + 1 });
// เข้าห้องจนมี total คน · คืนข้อความ error ตัวแรก (null = เข้าได้ครบ)
const fill = (rooms, code, total) => {
  for (let i = rooms.getRoom(code).playerCount(); i < total; i += 1) {
    try { join(rooms, code, i); } catch (e) { return e.message; }
  }
  return null;
};

// ยิง createRoom/joinRoom ผ่าน handler จริง — socket ปลอมเก็บ event ที่ server ส่งให้เจ้าตัว
function fakeSocket(ctx, id) {
  const handlers = new Map();
  const sent = [];
  const socket = {
    id,
    connected: true,
    data: { userReady: Promise.resolve({ id }) },
    on: (event, fn) => handlers.set(event, fn),
    emit: (event, payload) => sent.push([event, payload]),
    to: () => ({ emit() {} }),
    join() {},
    leave() {},
  };
  registerRoomHandlers(ctx, socket);
  return {
    async send(event, payload) {
      sent.length = 0;
      await handlers.get(event)(payload);
      return sent[0] || [];
    },
  };
}

async function main() {
  console.log('เพดานคนของห้อง — ห้องเว็บสูงสุด 30 · ห้องแอปสูงสุด 12');

  check('ขั้นต่ำ 3 · แอป 12 · เว็บ 30', MIN_PLAYERS === 3 && MAX_PLAYERS === 12 && MAX_PLAYERS_WEB === 30);

  for (const [label, extra] of [
    ['client เก่า/แอป (ไม่ส่งค่า)', {}],
    ['ส่ง false', { webRoom: false }],
    ['ส่ง "true" (สตริง)', { webRoom: 'true' }],
    ['ส่ง 1', { webRoom: 1 }],
    ['ส่ง maxPlayers เอง', { maxPlayers: 1000 }],
  ]) {
    const rooms = new RoomManager();
    const room = create(rooms, extra);
    const error = fill(rooms, room.code, 13);
    check(`${label}: maxPlayers = 12 · คนที่ 12 เข้าได้ คนที่ 13 ถูกปฏิเสธ`, room.maxPlayers === 12 && room.playerCount() === 12 && /สูงสุด 12 คน/.test(error || ''), `${room.maxPlayers} ${room.playerCount()} ${error}`);
  }

  const rooms = new RoomManager();
  const web = create(rooms, { webRoom: true, maxPlayers: 1000 });
  const error = fill(rooms, web.code, 31);
  check('ห้องเว็บ: คนที่ 30 เข้าได้ คนที่ 31 ถูกปฏิเสธ', web.maxPlayers === 30 && web.playerCount() === 30 && /สูงสุด 30 คน/.test(error || ''), `${web.maxPlayers} ${web.playerCount()} ${error}`);
  // หัวห้องออก → หัวห้องคนใหม่ (อาจเป็นคนในแอป) เพดานของห้องไม่เปลี่ยน
  rooms.removePlayer(web.code, 'p0');
  join(rooms, web.code, 30);
  check('หัวห้องเปลี่ยนแล้วเพดานยัง 30 · มีที่ว่าง 1 ที่เข้าได้', web.hostId !== 'p0' && web.maxPlayers === 30 && web.playerCount() === 30);
  let extraError = null;
  try { join(rooms, web.code, 99); } catch (e) { extraError = e.message; }
  check('ห้องกลับมาเต็มแล้วคนถัดไปถูกปฏิเสธ', /สูงสุด 30 คน/.test(extraError || ''), String(extraError));
  check('payload ตอนกลับเข้าห้องบอก maxPlayers = 30', rejoinPayload(web, 'p1').maxPlayers === 30);

  userRepository.findById = async (id) => ({ id, public_name: `u${id}` });
  const ctx = { rooms: new RoomManager(), timers: { clear() {} }, io: { sockets: { sockets: new Map() } } };
  for (const [label, extra, expected] of [
    ['เว็บ', { webRoom: true }, 30],
    ['แอป', {}, 12],
  ]) {
    const host = fakeSocket(ctx, `host-${label}`);
    const [createdEvent, created] = await host.send(CLIENT_EVENTS.CREATE_ROOM, { pid: `h-${label}`, mode: 'blacksheep', clueRounds: 1, ...extra });
    check(`${label}: roomCreated ส่ง maxPlayers = ${expected}`, createdEvent === SERVER_EVENTS.ROOM_CREATED && created.maxPlayers === expected, JSON.stringify([createdEvent, created]));
    const [joinedEvent, joined] = await fakeSocket(ctx, `guest-${label}`).send(CLIENT_EVENTS.JOIN_ROOM, { code: created?.code, pid: `g-${label}` });
    check(`${label}: roomJoined ส่ง maxPlayers = ${expected}`, joinedEvent === SERVER_EVENTS.ROOM_JOINED && joined.maxPlayers === expected, JSON.stringify([joinedEvent, joined]));
  }
}

main()
  .catch((e) => { fail++; console.error('ล้มระหว่างเทสต์:', e); })
  .finally(() => {
    console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
    process.exit(fail === 0 ? 0 : 1);
  });
