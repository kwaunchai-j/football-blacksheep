const { createHash, randomUUID } = require('crypto');
const { io } = require('socket.io-client');
const logger = require('../src/shared/logger');
const { CLIENT_EVENTS: C, SERVER_EVENTS: S } = require('../src/realtime/events');

// ผู้เล่นจำลองสำหรับลองแอปคนเดียวบนเครื่องพัฒนา — เข้าห้องตามรหัสแล้วเล่นเองจนกว่าคนจริงจะออก
//
//   node server/scripts/dev-bots.js <รหัสห้อง> [จำนวน]     (จำนวนเริ่มต้น 2 · สูงสุด 11)
//
// เล่นผ่าน API/socket เดียวกับแอปจริง ไม่แตะฐานข้อมูลตรง · ต่อได้เฉพาะ server ในเครื่องนี้
// บัญชี guest ของบอตผูกกับเลขบอต รันกี่ครั้งก็ใช้บัญชีเดิม ไม่สร้างเพิ่ม · รองรับแกะดำ ทายคำถาม และใครคือใคร (แค่นั่งอยู่ในวง)

const BASE_URL = `http://localhost:${process.env.PORT || 3000}`;
const CLUES = ['เคยเห็นในสนาม', 'แฟนบอลรู้จักดี', 'นึกถึงยุโรป', 'เก่งมาก', 'เคยได้แชมป์', 'สีเสื้อจำง่าย', 'ดังมานานแล้ว', 'เล่นเกมรุกดี'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

const roomCode = String(process.argv[2] || '').trim().toUpperCase();
const count = Math.min(11, Math.max(1, Number.parseInt(process.argv[3] || '2', 10) || 2));
if (!roomCode) {
  logger.error('ใช้: node server/scripts/dev-bots.js <รหัสห้อง> [จำนวน]');
  process.exit(1);
}

const botPids = new Set();

async function startBot(index) {
  const deviceSecret = createHash('sha256').update(`futdiva-dev-bot-${index}`).digest('hex');
  const res = await fetch(`${BASE_URL}/api/auth/guest`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ deviceSecret }),
  });
  if (!res.ok) throw new Error(`เข้าแบบ guest ไม่สำเร็จ (${res.status}) ${await res.text()}`);
  const { token } = await res.json();

  const pid = randomUUID();
  botPids.add(pid);
  let players = [];
  let humanSeen = false;
  let name = `บอต ${index}`;
  let turnTimer = null;
  const log = (text) => logger.info(`[${name}] ${text}`);
  const socket = io(BASE_URL, { auth: { token }, transports: ['websocket'], reconnection: false });

  const updatePlayers = (next) => {
    players = next;
    const humans = players.some((p) => !botPids.has(p.id));
    if (humans) humanSeen = true;
    else if (humanSeen) {
      logger.info('คนจริงออกจากห้องแล้ว — จบ');
      process.exit(0);
    }
  };
  const playTurn = ({ currentTurnId }) => {
    clearTimeout(turnTimer);
    if (currentTurnId !== pid) return;
    turnTimer = setTimeout(() => {
      const clue = pick(CLUES);
      log(`ใบ้: ${clue}`);
      socket.emit(C.SUBMIT_CLUE, clue);
    }, 2000 + Math.random() * 2000);
  };
  const readySoon = () => setTimeout(() => socket.emit(C.READY_FOR_NEXT_ROUND), 4000 + Math.random() * 2000);

  socket.on('connect', () => socket.emit(C.JOIN_ROOM, { code: roomCode, pid, webRoom: true }));
  socket.on('connect_error', (err) => {
    logger.error(`ต่อ server ไม่ได้: ${err.message}`);
    process.exit(1);
  });
  socket.on('disconnect', () => {
    log('หลุดจาก server — จบ');
    process.exit(0);
  });
  socket.on(S.ROOM_JOINED, (p) => {
    name = p.nickname;
    log(`เข้าห้อง ${p.code}`);
    updatePlayers(p.players);
  });
  socket.on(S.PLAYER_LIST_UPDATE, (p) => updatePlayers(p.players));
  socket.on(S.BACK_TO_LOBBY, (p) => updatePlayers(p.players));
  socket.on(S.GAME_ERROR, (p) => {
    log(`server แจ้ง: ${p.message}`);
    if (!players.length) process.exit(1); // เข้าห้องไม่ได้ (รหัสผิด/ห้องเต็ม/เริ่มไปแล้ว)
  });

  // ใครคือใคร — พูดกันเอง บอตจึงแค่บอกว่าเห็นชื่อของใครบ้าง
  socket.on(S.WHOAMI_ROUND_STARTED, (p) => log(`เห็นในวง: ${p.others.map((o) => `${o.nickname} = ${o.name}`).join(' · ')}`));

  // แกะดำ
  for (const event of [S.GAME_STARTED, S.CLUE_SUBMITTED, S.VOTING_INCONCLUSIVE]) socket.on(event, playTurn);
  socket.on(S.CLUE_PHASE_COMPLETE, (p) => {
    updatePlayers(p.players);
    setTimeout(() => {
      const target = pick(players.filter((x) => x.id !== pid));
      log(`โหวต: ${target.nickname}`);
      socket.emit(C.SUBMIT_VOTE, target.id);
    }, 3000 + Math.random() * 3000);
  });
  socket.on(S.ROUND_RESULT, readySoon);

  // ทายคำถาม
  socket.on(S.QUIZ_QUESTION, () => setTimeout(() => socket.emit(C.SUBMIT_ANSWER, pick(['a', 'b', 'c', 'd'])), 2000 + Math.random() * 5000));
}

(async () => {
  for (let i = 1; i <= count; i++) await startBot(i);
})().catch((err) => {
  logger.error(err.message);
  process.exit(1);
});
