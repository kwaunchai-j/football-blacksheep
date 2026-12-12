// แจ้งการได้กรอบ beta ครั้งแรก ฝั่ง server (T-2722 🔒 · design.md §3.17 RM-17 · MA-16 · TP-2722 ข้อ 1–5 · TP-2715 เดิมยังผ่าน)
//
// ต้องมี Postgres จริง (migration ถึง 0003 + seed) · รันทั้ง RELEASE_MODE=full และ beta (run.js รันให้ทั้งสองโหมด)
//   beta = เกมห้องที่จบ → ผู้ที่ "เพิ่งได้" กรอบได้ socket `betaFrameGranted { frameCode }` ใน room user:<id> ของตัวเองคนเดียว
//   full = betaFrame ปิด → ไม่แจก ไม่ส่ง
// ใช้ socket.io จริง (server จริง + client จริง) · เกมจบจำลองด้วยการเรียก persistOutcome ของโหมดกับห้องที่ประกอบเอง
// ข้อมูลทดสอบสร้างเองด้วยรหัสสุ่ม แล้วลบตอนจบ — ไม่แตะแถวเดิม
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)

const fs = require('fs');
const http = require('http');
const path = require('path');
const { io: ioClient } = require('socket.io-client');
const ROOT = path.join(__dirname, '..');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const { releaseMode } = require(ROOT + '/server/src/config/features');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const frameRepository = require(ROOT + '/server/src/db/repositories/frameRepository');
const Room = require(ROOT + '/server/src/game/Room');
const blacksheepMode = require(ROOT + '/server/src/game/modes/blacksheepMode');
const quizMode = require(ROOT + '/server/src/game/modes/quizMode');
const whoamiMode = require(ROOT + '/server/src/game/modes/whoamiMode');
const betaFrameNotifier = require(ROOT + '/server/src/realtime/betaFrameNotifier');

const beta = releaseMode === 'beta';
let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rid = Math.random().toString(36).slice(2, 8);
const createdUserIds = [];
const sockets = [];
let port = 0;

async function cleanup() {
  for (const s of sockets) { try { s.close(); } catch { /* ปิดแล้ว */ } }
  if (createdUserIds.length) {
    await query('DELETE FROM user_frames WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM coin_transactions WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [createdUserIds]);
  }
}

const framesOf = async (id) => (await query('SELECT frame_code, source FROM user_frames WHERE user_id = $1 ORDER BY frame_code', [id])).rows;

async function guest(tag) {
  const { rows } = await query("INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id", [`hash-bn-${tag}-${rid}`.padEnd(64, '0')]);
  createdUserIds.push(rows[0].id);
  const u = await authService.resolveUserFromClaims({ sub: String(rows[0].id), tv: 0 });
  return { id: rows[0].id, token: signAuthToken(u) };
}
async function member(tag) {
  const u = await authService.loginWithGoogle({ googleId: `qa-bn-${tag}-${rid}`, email: `qa-bn-${tag}-${rid}@example.test`, displayName: `QA bn ${tag}` });
  createdUserIds.push(u.id);
  return { id: u.id, token: signAuthToken(u) };
}

// socket จริงที่จดทุก betaFrameGranted ที่ได้รับ
function connect(user) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token: user.token } });
    s.__got = [];
    s.onAny((event, payload) => { if (event === 'betaFrameGranted') s.__got.push(payload); });
    s.on('connect', () => { sockets.push(s); resolve(s); });
    s.on('connect_error', reject);
  });
}

// ห้องที่ประกอบเอง (ผู้เล่น p0..pn ผูกกับบัญชี) — ไม่ผ่านการสร้างห้องจริง
const fakeRoom = (mode, users) => {
  const r = new Room({ code: `BN${mode.slice(0, 2)}${rid}`, hostId: 'p0', hostNickname: 'p0', hostSocketId: null, hostRejoinToken: 't', hostUserId: users[0].id, hostAvatar: null, mode, initialClueRounds: 1 });
  users.slice(1).forEach((u, i) => r.players.set(`p${i + 1}`, { nickname: `p${i + 1}`, rejoinToken: 't', userId: u.id, avatar: null }));
  r.turnOrder = r.playerIds();
  return r;
};
// แกะดำ: persistOutcome เป็นฟังก์ชันภายใน — ขับผ่าน resolveRound (โหวตชี้ขาดจับแกะดำได้ · ห้องจำลองไม่มีแถว games จึงมี log "Failed to persist round outcome" ของสถิติ — คาดไว้ ไม่เกี่ยวกับการแจกกรอบ) แล้วเก็บ payload ผลเกมที่จะถูกส่งทั้งห้องไว้ตรวจ
const roomResults = [];
const endGame = {
  blacksheep: async (room) => {
    room.blacksheepId = 'p0';
    room.entityPair = { majorityWord: 'a', blacksheepWord: 'b', category: 'c' };
    room.votes = new Map(room.playerIds().filter((id) => id !== 'p0').map((id) => [id, 'p0']));
    roomResults.push(await blacksheepMode.resolveRound(room));
  },
  quiz: (room) => quizMode.persistOutcome(room),
  whoami: (room) => whoamiMode.persistOutcome(room),
};

(async () => {
  const server = http.createServer(createApp());
  createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  try {
    section(`1. ผู้ที่เพิ่งได้กรอบ → ได้ event คนเดียว หลัง COMMIT (โหมด ${releaseMode} · TP-2722 ข้อ 1 · 5)`);
    for (const mode of ['blacksheep', 'quiz', 'whoami']) {
      const newGuest = await guest(`${mode}-ng`);
      const newMember = await member(`${mode}-nm`);
      const old = await guest(`${mode}-old`);
      await query("INSERT INTO user_frames (user_id, frame_code, source) VALUES ($1, 'beta_tester', 'event')", [old.id]);
      const bystander = await member(`${mode}-by`); // ต่อ socket แต่ไม่ได้อยู่ในห้องเกม
      const [sg, sm, so, sb] = await Promise.all([connect(newGuest), connect(newMember), connect(old), connect(bystander)]);
      const seenInDb = [];
      // จดว่าตอน event ถูกส่ง แถวกรอบอยู่ในฐานแล้วหรือยัง (พิสูจน์ว่าส่งหลัง COMMIT)
      sg.on('betaFrameGranted', async () => { seenInDb.push((await framesOf(newGuest.id)).length); });
      await endGame[mode](fakeRoom(mode, [newGuest, newMember, old]));
      await sleep(300);
      if (beta) {
        check(`${mode}: ผู้เล่นใหม่ (guest) ได้ betaFrameGranted { frameCode: beta_tester } ครั้งเดียว`, sg.__got.length === 1 && JSON.stringify(sg.__got[0]) === JSON.stringify({ frameCode: 'beta_tester' }), JSON.stringify(sg.__got));
        check(`${mode}: ผู้เล่นใหม่ (สมาชิก) ได้ event เช่นกัน`, sm.__got.length === 1 && sm.__got[0].frameCode === 'beta_tester', JSON.stringify(sm.__got));
        check(`${mode}: payload มีฟิลด์เดียว frameCode (ไม่มีข้อมูลบัญชีอื่น)`, Object.keys(sg.__got[0] || {}).join() === 'frameCode');
        check(`${mode}: ผู้ที่ได้กรอบไว้แล้วก่อนหน้า ไม่ได้ event`, so.__got.length === 0 && (await framesOf(old.id)).length === 1);
        check(`${mode}: คนที่ไม่ได้อยู่ในห้องเกม (socket อื่น) ไม่ได้ event`, sb.__got.length === 0);
        check(`${mode}: ตอน event ถึง แถว user_frames อยู่ในฐานแล้ว (ส่งหลัง COMMIT)`, seenInDb.length === 1 && seenInDb[0] === 1, JSON.stringify(seenInDb));
        // เกมที่สอง — มีกรอบแล้วทุกคน → ไม่มี event ใหม่
        await endGame[mode](fakeRoom(mode, [newGuest, newMember, old]));
        await sleep(300);
        check(`${mode}: เกมที่สอง (มีกรอบแล้ว) → ไม่มี event เพิ่มของใครเลย`, sg.__got.length === 1 && sm.__got.length === 1 && so.__got.length === 0 && (await framesOf(newGuest.id)).length === 1);
      } else {
        check(`${mode}: full (betaFrame ปิด) → ไม่แจกและไม่ส่ง event`, sg.__got.length === 0 && sm.__got.length === 0 && (await framesOf(newGuest.id)).length === 0 && (await framesOf(newMember.id)).length === 0);
      }
    }

    section('2. แจกล้ม → ไม่มี event · เกมยังจบปกติ (TP-2722 ข้อ 4)');
    const bad = await guest('bad');
    const good = await guest('good');
    const [sBad, sGood] = await Promise.all([connect(bad), connect(good)]);
    const realGrant = frameRepository.grantEventFrame;
    let finished = false;
    try {
      frameRepository.grantEventFrame = async (userId, code) => {
        if (userId === bad.id) throw new Error('qa-forced-grant-failure');
        return realGrant(userId, code);
      };
      await quizMode.persistOutcome(fakeRoom('quiz', [bad, good]));
      finished = true;
    } finally { frameRepository.grantEventFrame = realGrant; }
    await sleep(300);
    check('แจกล้มของคนหนึ่ง → persistOutcome ไม่โยน (เกมจบปกติ)', finished);
    check('คนที่แจกล้ม ไม่มีแถวกรอบและไม่มี event', sBad.__got.length === 0 && (await framesOf(bad.id)).length === 0);
    if (beta) check('คนถัดไปในห้องเดียวกันยังได้กรอบและ event ตามปกติ', sGood.__got.length === 1 && (await framesOf(good.id)).length === 1);

    section('3. ทรานแซกชันแจกกรอบ ROLLBACK จริง → ไม่มี event (TP-2722 ข้อ 4 ส่วน I)');
    if (beta) {
      const rb = await guest('rb');
      const sRb = await connect(rb);
      // บังคับให้ INSERT ล้มกลางทรานแซกชัน: ใส่ทริกเกอร์ชั่วคราวที่โยนเมื่อ user_id นี้ถูกแทรก แล้วถอดทิ้งเสมอ
      const fn = `qa_bn_fail_${rid}`;
      await query(`CREATE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.user_id = ${Number(rb.id)} THEN RAISE EXCEPTION 'qa-forced-insert-failure'; END IF; RETURN NEW; END $$`);
      await query(`CREATE TRIGGER ${fn} BEFORE INSERT ON user_frames FOR EACH ROW EXECUTE FUNCTION ${fn}()`);
      try {
        let threw = false;
        try { await endGame.quiz(fakeRoom('quiz', [rb])); } catch { threw = true; }
        await sleep(300);
        check('INSERT ล้มจริงในฐาน → เกมยังจบ (ไม่โยน) · ไม่มีแถว · ไม่มี event', !threw && (await framesOf(rb.id)).length === 0 && sRb.__got.length === 0, JSON.stringify(sRb.__got));
      } finally {
        await query(`DROP TRIGGER ${fn} ON user_frames`);
        await query(`DROP FUNCTION ${fn}()`);
      }
      await endGame.quiz(fakeRoom('quiz', [rb]));
      await sleep(300);
      check('ถอดตัวบังคับแล้วเกมถัดไปได้กรอบและ event (ล้มรอบก่อนไม่ทำให้ติดสถานะ)', sRb.__got.length === 1 && (await framesOf(rb.id)).length === 1);
    } else {
      check('full: ข้ามส่วนนี้ (ไม่มีการแจก)', true);
    }

    section('4. การส่ง event ล้มก็ไม่ล้มการจบเกม · ไม่มี io = ไม่โยน');
    check('emitBetaFrameGranted คืน boolean ไม่โยน (ไม่ว่ามี io หรือไม่)', (() => { try { return typeof betaFrameNotifier.emitBetaFrameGranted(1, 'beta_tester') === 'boolean'; } catch { return false; } })());
    if (beta) {
      const brokenIo = { to() { throw new Error('qa-forced-emit-failure'); } };
      betaFrameNotifier.attachIo(brokenIo);
      const em = await guest('em');
      let ok = true;
      try { await endGame.whoami(fakeRoom('whoami', [em])); } catch { ok = false; }
      check('io.to โยนข้อผิดพลาด → เกมยังจบ · กรอบยังถูกแจกแล้ว', ok && (await framesOf(em.id)).length === 1);
    }

    section('5. repository คืนค่า "เพิ่งได้" จริง (INSERT … RETURNING)');
    if (beta) {
      const r1 = await guest('repo');
      const a = await frameRepository.grantEventFrame(r1.id, 'beta_tester');
      const b = await frameRepository.grantEventFrame(r1.id, 'beta_tester');
      check('ครั้งแรก newlyGranted/granted = true พร้อม frameCode · ครั้งต่อมา false และ frameCode = null', a.newlyGranted === true && a.granted === true && a.frameCode === 'beta_tester' && b.newlyGranted === false && b.granted === false && b.frameCode === null, JSON.stringify([a, b]));
      const shop = await frameRepository.grantEventFrame(r1.id, 'ring_bronze');
      check('ขอกรอบร้าน (source ไม่ใช่ event) → ไม่ได้ newlyGranted false', shop.newlyGranted === false && (await framesOf(r1.id)).length === 1);
      const off = await guest('repo-off');
      await query('UPDATE users SET is_active = false WHERE id = $1', [off.id]);
      const z = await frameRepository.grantEventFrame(off.id, 'beta_tester');
      check('บัญชีที่ปิด → newlyGranted false ไม่มีแถว', z.newlyGranted === false && (await framesOf(off.id)).length === 0);
    } else {
      let threw = false;
      try { await frameRepository.grantEventFrame(1, 'beta_tester'); } catch { threw = true; }
      check('full: grantEventFrame ปิด (โยน FeatureDisabled) ไม่แจก', threw);
    }

    section('6. รูปทรงของโค้ด');
    const hits = [];
    (function walk(dir) {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) { walk(full); continue; }
        if (!ent.name.endsWith('.js')) continue;
        const code = fs.readFileSync(full, 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
        if (/betaFrameGranted|BETA_FRAME_GRANTED|emitBetaFrameGranted/.test(code)) hits.push(path.relative(ROOT, full).replace(/\\/g, '/'));
      }
    })(path.join(ROOT, 'server', 'src'));
    hits.sort();
    check('event นี้ถูกอ้างเฉพาะ events.js · betaFrameNotifier.js · eventFrames.js (ไม่มีใน flow/handler ที่ส่งผลเกมให้ทั้งห้อง)', JSON.stringify(hits) === JSON.stringify(['server/src/game/eventFrames.js', 'server/src/realtime/betaFrameNotifier.js', 'server/src/realtime/events.js']), hits.join(' | '));
    check('payload ผลเกมแกะดำที่ส่งทั้งห้อง (resolveRound) ไม่มีข้อมูลกรอบ beta', roomResults.length > 0 && roomResults.every((r) => !/beta|frame/i.test(JSON.stringify(r))), JSON.stringify(roomResults[0] || null));
    check('payload ผลเกมของห้อง (flows/handlers) ไม่อ้างกรอบ beta', !fs.readdirSync(path.join(ROOT, 'server', 'src', 'realtime', 'flows')).some((f) => /beta_tester|betaFrame/.test(fs.readFileSync(path.join(ROOT, 'server', 'src', 'realtime', 'flows', f), 'utf8'))));
  } catch (err) {
    fail++;
    console.log('  FAIL ข้อยกเว้นระหว่างรัน :: ' + err.stack);
  } finally {
    for (const s of sockets) { try { s.close(); } catch { /* ปิดแล้ว */ } }
    await sleep(200);
    server.close();
    await cleanup().catch((e) => console.log('  (cleanup ล้มเหลว: ' + e.message + ')'));
    await closePool();
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail ? 1 : 0);
})();
