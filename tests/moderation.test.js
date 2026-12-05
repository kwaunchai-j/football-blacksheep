// เฟส 10 (plan.md T-1007) — เซ็นเซอร์คำใบ้ + รายงานผู้เล่น + หน้าแอดมิน (design.md §3.12 MD-1…MD-9 · requirement.md F-12)
//
// ต้องมี Postgres จริง + ตาราง player_reports (อยู่ใน migrations/0001_baseline.sql) · ใช้ ADMIN_KEY จาก .env ของเครื่อง (ถ้าไม่มีจะข้ามส่วนแอดมิน)
// ข้อ [0] = T-1001 / TP-1001: โครง player_reports ตรง design.md §2.8 (อ่านจากฐานจริง ไม่ได้รัน migration)
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
// ตั้งค่าที่ไม่ใช่ค่าตั้งต้นก่อน require โค้ด server — เคสเกินเพดานทั้งไฟล์จึงพิสูจน์ว่าเพดานอ่านจาก env จริง ไม่ใช่เลข 3 ในโค้ด (TP-1004 ข้อ 2 · TP-1007)
process.env.REPORT_LIMIT_PER_REPORTER = '4';

const http = require('http');
const { spawnSync } = require('child_process');
const ROOT = require('path').join(__dirname, '..');
const { io: ioClient } = require('socket.io-client');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const { env } = require(ROOT + '/server/src/config/env');
const LIMIT = env.reports.limitPerReporter;

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const rid = Math.random().toString(36).slice(2, 8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const createdUserIds = [];
const createdReportIds = [];

function connect(port, token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: token ? { token: token } : {} });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}
function race(sock, events, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const hs = [];
    const t = setTimeout(() => { cleanup(); resolve({ event: '__timeout' }); }, timeoutMs);
    const cleanup = () => hs.forEach(([e, h]) => sock.off(e, h));
    for (const e of events) {
      const h = (payload) => { clearTimeout(t); cleanup(); resolve({ event: e, payload }); };
      hs.push([e, h]); sock.on(e, h);
    }
  });
}
async function api(port, method, p, body, headers = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
async function cleanup() {
  if (createdReportIds.length > 0) await query('delete from player_reports where id = any($1::bigint[])', [createdReportIds]);
  await query('delete from player_reports where room_code = any($1::text[])', [roomCodes]);
  await query('delete from coin_transactions where user_id = any($1::bigint[])', [createdUserIds]);
  await query('delete from users where id = any($1::bigint[])', [createdUserIds]);
}
const roomCodes = [];

// บัญชี guest = แถวใน users ที่ account_kind='guest' (design.md GA-1 · 0002_mobile_app) — คืนแถวเต็มรูปเดียวกับที่ socket handshake ใช้
async function makeGuestRow(tag) {
  const r = await query(
    "INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id",
    [`hash-mod-${tag}-${rid}`]
  );
  createdUserIds.push(r.rows[0].id);
  return authService.resolveUserFromClaims({ sub: String(r.rows[0].id), tv: 0 });
}

(async () => {
  const server = http.createServer(createApp());
  const { ctx } = createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const socks = [];
  try {
    const M = await authService.loginWithGoogle({ googleId: `qa-mod-m-${rid}`, email: `qa-mod-m-${rid}@example.test`, displayName: 'QA mod m' });
    createdUserIds.push(M.id);
    await query('update users set public_name = $2, public_name_set_at = now() where id = $1', [M.id, `mod_${rid}`]);
    const tokenM = signAuthToken(M);

    // ── 0) T-1001 · §2.8 — โครง player_reports ในฐานตรงสัญญา ──
    console.log('\n[0] player_reports ตรง design.md §2.8');
    const cols = (await query("select column_name, data_type, is_nullable from information_schema.columns where table_schema='public' and table_name='player_reports'")).rows;
    const colMap = Object.fromEntries(cols.map((c) => [c.column_name, c]));
    const expectCols = { id: ['bigint', 'NO'], reporter_user_id: ['bigint', 'YES'], reporter_pid: ['text', 'YES'], reported_user_id: ['bigint', 'YES'], reported_pid: ['text', 'YES'], reported_name: ['text', 'NO'], room_code: ['text', 'YES'], context_text: ['text', 'YES'], created_at: ['timestamp with time zone', 'NO'], reviewed_at: ['timestamp with time zone', 'YES'], reviewed_note: ['text', 'YES'] };
    const colProblems = Object.entries(expectCols).filter(([n, [t, nul]]) => colMap[n]?.data_type !== t || colMap[n]?.is_nullable !== nul).map(([n]) => n);
    check('11 คอลัมน์ ชนิด + nullable ตรงสัญญา (คอลัมน์ฝั่งผู้ใช้ nullable · reported_name NOT NULL)', cols.length === 11 && colProblems.length === 0, `${cols.length} cols · ผิด: ${colProblems.join(',')}`);
    const idx = (await query("select indexname, indexdef from pg_indexes where schemaname='public' and tablename='player_reports'")).rows;
    const pending = idx.find((i) => i.indexname === 'player_reports_pending_idx');
    const reportedIdx = idx.find((i) => i.indexname === 'player_reports_reported_idx');
    check('index player_reports_pending_idx (created_at DESC) WHERE reviewed_at IS NULL', /\(created_at DESC\) WHERE \(reviewed_at IS NULL\)/.test(pending?.indexdef || ''), pending?.indexdef);
    check('index player_reports_reported_idx (reported_user_id, created_at DESC) WHERE reported_user_id IS NOT NULL', /\(reported_user_id, created_at DESC\) WHERE \(reported_user_id IS NOT NULL\)/.test(reportedIdx?.indexdef || ''), reportedIdx?.indexdef);
    const fks = (await query("select pg_get_constraintdef(oid) d from pg_constraint where conrelid='player_reports'::regclass and contype='f'")).rows.map((r) => r.d);
    check('FK ทั้ง reporter/reported → users(id) ON DELETE SET NULL', fks.length === 2 && fks.every((d) => /REFERENCES users\(id\) ON DELETE SET NULL/.test(d)), JSON.stringify(fks));
    roomCodes.push('QA-NOTARGET'); // ถ้าด่าน CHECK พังแถวนี้จะหลุดเข้าฐาน — ให้ cleanup เก็บให้
    let checkErr = null;
    try { await query("insert into player_reports (reported_name, room_code) values ('qa-no-target', 'QA-NOTARGET')"); } catch (e) { checkErr = e; }
    check('CHECK: ไม่ระบุทั้ง reported_user_id และ reported_pid → ฐานปฏิเสธ (23514)', checkErr?.code === '23514', checkErr?.code || 'ไม่ล้ม');
    // ON DELETE SET NULL: ลบบัญชีที่ถูกรายงาน → แถวรายงานยังอยู่ ช่อง user_id เป็น NULL (guest/บัญชีที่ลบแล้วยังเป็นหลักฐานได้)
    const Z = await authService.loginWithGoogle({ googleId: `qa-mod-z-${rid}`, email: `qa-mod-z-${rid}@example.test`, displayName: 'QA mod z' });
    const zRep = (await query("insert into player_reports (reported_user_id, reported_pid, reported_name, room_code, context_text) values ($1, 'qa-z-pid', 'qa-z', $2, 'raw') returning id", [Z.id, `QA-Z-${rid}`])).rows[0];
    createdReportIds.push(zRep.id);
    await query('delete from coin_transactions where user_id = $1', [Z.id]);
    await query('delete from users where id = $1', [Z.id]);
    const zAfter = (await query('select reported_user_id, reported_pid, context_text from player_reports where id = $1', [zRep.id])).rows[0];
    check('ลบบัญชีแล้ว แถวรายงานอยู่ครบ · reported_user_id = NULL · pid/ข้อความยังอยู่', zAfter && zAfter.reported_user_id === null && zAfter.reported_pid === 'qa-z-pid' && zAfter.context_text === 'raw', JSON.stringify(zAfter));

    // ── 1) เกมแกะดำ: คำใบ้ติดคำหยาบถูกส่งต่อพร้อม *** (MD-1/MD-2/MD-4) ──
    console.log('\n[1] คำใบ้ถูกเซ็นเซอร์แต่ไม่ถูกปฏิเสธ');
    const host = await connect(port, tokenM); socks.push(host);
    host.emit('createRoom', { pid: `qa-mod-host-${rid}`, mode: 'blacksheep', clueRounds: 1 });
    const created = await race(host, ['roomCreated', 'gameError']);
    const code = created.payload.code; roomCodes.push(code);
    // ทุก socket ต้องมี token (T-1304) — ผู้เล่นอีกสองคนเป็น **guest ที่มีแถวใน users** (MD-10 · GA-1) เพื่อพิสูจน์ MD-5/MD-10 ตั้งแต่ก่อน T-1401
    // ยังไม่มีเส้นออก token guest (T-1401 ถูกบล็อก) จึง INSERT แถวตรงเข้าฐานแล้วเซ็นด้วย signAuthToken เหมือน auth-bearer.test.js — ไม่ใช่โค้ดของแอป
    const G1 = await makeGuestRow('g1');
    const G2 = await makeGuestRow('g2');
    check('fixture: G1/G2 เป็นบัญชี guest จริงในฐาน (account_kind=guest · ไม่มี google_id/email)', G1.account_kind === 'guest' && G2.account_kind === 'guest' && !G1.email && !G2.email, JSON.stringify([G1.account_kind, G2.account_kind]));
    const userByPid = { [`qa-mod-host-${rid}`]: M, [`qa-mod-g1-${rid}`]: G1, [`qa-mod-g2-${rid}`]: G2 };
    const g1 = await connect(port, signAuthToken(G1)); socks.push(g1);
    const g2 = await connect(port, signAuthToken(G2)); socks.push(g2);
    g1.emit('joinRoom', { code, pid: `qa-mod-g1-${rid}` }); await race(g1, ['roomJoined']);
    g2.emit('joinRoom', { code, pid: `qa-mod-g2-${rid}` }); await race(g2, ['roomJoined']);
    const all = { [`qa-mod-host-${rid}`]: host, [`qa-mod-g1-${rid}`]: g1, [`qa-mod-g2-${rid}`]: g2 };
    const started = {};
    const sp = Object.entries(all).map(([pid, s]) => race(s, ['gameStarted'], 6000).then((r) => { started[pid] = r.payload; }));
    host.emit('startRound');
    await Promise.all(sp);
    const turn = started[`qa-mod-host-${rid}`].currentTurnId;
    check('เกมเริ่ม มีตาแรก', typeof turn === 'string');
    const dirty = 'ใบ้ว่า ควย นะ';
    // เก็บทุก event ของทุก socket ไว้ก่อนส่งคำใบ้หยาบ — ใช้สแกนหาค่าดิบใน [2] (TP-1003 ข้อ 3)
    const eventLog = new Map([host, g1, g2].map((s) => [s, []]));
    for (const s of eventLog.keys()) s.onAny((ev, ...args) => eventLog.get(s).push(`${ev} ${JSON.stringify(args)}`));
    const seenByG2 = race(g2, ['clueSubmitted', 'cluePhaseComplete'], 4000);
    all[turn].emit('submitClue', dirty);
    const evt = await seenByG2;
    const clues = evt.payload?.clues || [];
    const last = clues[clues.length - 1];
    check('คำใบ้ถูกส่งต่อ (ไม่ถูกปฏิเสธ)', Boolean(last), JSON.stringify(evt).slice(0, 200));
    check("คำหยาบถูกแทนด้วย *** ที่ทุกคนเห็น", last?.clue === 'ใบ้ว่า *** นะ', last?.clue);
    check('ค่าดิบไม่หลุดไปกับ payload ที่ broadcast', !JSON.stringify(evt.payload).includes('ควย'));
    const firstClueBy = turn;

    // ── 2) รายงานผู้เล่น — guest กดได้ · เก็บค่าดิบ · เพดานต่อห้อง (MD-3/MD-5/MD-9) ──
    console.log('\n[2] รายงานผู้เล่น');
    const reporter = firstClueBy === `qa-mod-g2-${rid}` ? g1 : g2; // ใช้ guest ที่ไม่ใช่คนใบ้เป็นผู้รายงาน
    const reporterPid = firstClueBy === `qa-mod-g2-${rid}` ? `qa-mod-g1-${rid}` : `qa-mod-g2-${rid}`;
    // TP-1003 ข้อ 3 — event ทั้งหมดที่ผู้เล่น **คนอื่น** (ไม่ใช่ผู้รายงาน) ได้รับ ตั้งแต่ก่อนส่งคำใบ้หยาบจนหลังกดรายงาน (เก็บไว้ตั้งแต่ [1])
    const seenByOthers = [host, g1, g2].filter((s) => s !== reporter).flatMap((s) => eventLog.get(s));
    const selfReport = race(reporter, ['playerReported', 'gameError']);
    reporter.emit('reportPlayer', { reportedId: reporterPid });
    check('รายงานตัวเองไม่ได้', (await selfReport).event === 'gameError');
    const ack = race(reporter, ['playerReported', 'gameError']);
    reporter.emit('reportPlayer', { reportedId: firstClueBy });
    const acked = await ack;
    check('ผู้เล่นรายงานได้ ได้ playerReported กลับ', acked.event === 'playerReported', JSON.stringify(acked));
    check('ข้อความตอบกลับไม่สัญญาว่าจะลงโทษ', acked.event === 'playerReported' && !/แบน|ปิดบัญชี|ลงโทษ/.test(acked.payload.message), acked.payload?.message);
    await sleep(200);
    const rows = await query('select * from player_reports where room_code = $1 order by id', [code]);
    createdReportIds.push(...rows.rows.map((r) => r.id));
    check('มีแถว player_reports 1 แถว', rows.rowCount === 1, String(rows.rowCount));
    const rep = rows.rows[0];
    check('context_text เก็บค่าดิบก่อนเซ็นเซอร์', rep?.context_text === dirty, rep?.context_text);
    // ผู้รายงานเป็นสมาชิกแล้ว (เดิมเป็น guest ที่ reporter_user_id = NULL) — เคส "guest รายงาน/ถูกรายงาน" กลับมากับบัญชี guest ใน T-1401 (GA-11)
    check('reporter_user_id = บัญชีของผู้รายงาน + reporter_pid มีค่า', String(rep?.reporter_user_id) === String(userByPid[reporterPid].id) && rep?.reporter_pid === reporterPid);
    const reportedIsMember = true;
    check('reported_user_id/pid/name ถูกต้องตามคนที่ถูกรายงาน', String(rep?.reported_user_id) === String(userByPid[firstClueBy].id) && rep?.reported_pid === firstClueBy && typeof rep?.reported_name === 'string');
    // MD-5/MD-10 (TP-1003 ข้อ 1): ผู้รายงานเป็น guest ที่มี user_id จริง · ถ้าคนถูกรายงานเป็น guest ก็ใส่ reported_user_id ได้
    const accountKind = async (id) => (await query('select account_kind from users where id = $1', [id])).rows[0]?.account_kind;
    check('MD-5: ผู้รายงานเป็น guest (account_kind=guest) และมี reporter_user_id', (await accountKind(rep?.reporter_user_id)) === 'guest');
    if (userByPid[firstClueBy] === M) {
      check('MD-10: (รอบนี้คนถูกรายงานเป็นสมาชิก — เคส guest ถูกรายงานอยู่ใน [4])', String(rep?.reported_user_id) === String(M.id));
    } else {
      check('MD-10: คนถูกรายงานเป็น guest → reported_user_id ใส่ได้ + context_text ค่าดิบของ guest', (await accountKind(rep?.reported_user_id)) === 'guest' && rep?.context_text === dirty);
    }
    check('TP-1003 ข้อ 3: ผู้เล่นคนอื่นไม่ได้รับ event ใดที่มีค่าดิบ (ไม่มี "ควย" ใน payload ไหนเลย)', seenByOthers.length > 0 && seenByOthers.every((e) => !e.includes('ควย')), `${seenByOthers.length} events`);
    check('ผู้เล่นคนอื่นไม่ได้รับ event playerReported/ผลรายงาน (ผู้รายงานเท่านั้นที่ได้ ack)', !seenByOthers.some((e) => e.startsWith('playerReported')));
    check('ack ถึงผู้รายงานไม่มีค่าดิบ', !JSON.stringify(acked.payload).includes('ควย'));
    check('reviewed_at ว่าง (ยังไม่มีผลอัตโนมัติใด ๆ)', rep?.reviewed_at === null);
    const stillActive = await query('select is_active from users where id=$1', [M.id]);
    check('บัญชีไม่ถูกปิดอัตโนมัติ (MD-6)', stillActive.rows[0].is_active === true);
    const allActive = await query('select count(*)::int c from users where id = any($1::bigint[]) and is_active = false', [[M.id, G1.id, G2.id]]);
    check('ไม่มีบัญชีใด (ผู้รายงาน/ผู้ถูกรายงาน ทั้งสมาชิกและ guest) ถูกปิดอัตโนมัติ (MD-6)', allActive.rows[0].c === 0, String(allActive.rows[0].c));

    // เพดานต่อห้องตามค่าคอนฟิก — ครั้งที่เกินถูกปฏิเสธ
    check('เพดานอ่านจาก REPORT_LIMIT_PER_REPORTER (ตั้ง 4)', LIMIT === 4, String(LIMIT));
    check('remaining ของครั้งแรก = เพดาน - 1', acked.payload?.remaining === LIMIT - 1, JSON.stringify(acked.payload));
    for (let i = 0; i < LIMIT - 1; i++) { const a = race(reporter, ['playerReported', 'gameError']); reporter.emit('reportPlayer', { reportedId: firstClueBy }); await a; }
    const fourth = race(reporter, ['playerReported', 'gameError']);
    reporter.emit('reportPlayer', { reportedId: firstClueBy });
    const r4 = await fourth;
    check('ครั้งที่เกินเพดานในห้องเดียวกันถูกปฏิเสธ ข้อความบอก "ต่อห้อง" (MD-9)', r4.event === 'gameError' && (r4.payload?.message || '').includes(`${LIMIT} ครั้งต่อห้อง`), JSON.stringify(r4));
    await sleep(200);
    const count = await query('select count(*)::int c from player_reports where room_code = $1', [code]);
    createdReportIds.push(...(await query('select id from player_reports where room_code=$1', [code])).rows.map((r) => r.id));
    check('ในฐานมีเท่าเพดานพอดี ไม่เกิน', count.rows[0].c === LIMIT, String(count.rows[0].c));

    // ── 3) หน้าแอดมิน (MD-8) ──
    console.log('\n[3] endpoint แอดมิน');
    const anon = await api(port, 'GET', '/api/reports');
    check('ไม่มี x-admin-key → ถูกปฏิเสธ (ค่าดิบไม่หลุด)', anon.status === 401 || anon.status === 403, String(anon.status));
    if (env.adminKey) {
      const H = { 'x-admin-key': env.adminKey };
      const list = await api(port, 'GET', '/api/reports', undefined, H);
      const mine = list.body?.reports?.filter((r) => r.roomCode === code) || [];
      check('แอดมินเห็นรายงานของห้องนี้ครบ พร้อม contextText ดิบ', list.status === 200 && mine.length === LIMIT && mine.every((r) => r.contextText === dirty), JSON.stringify(mine.length));
      if (reportedIsMember) check('reportedTotal นับจำนวนครั้งที่สมาชิกคนนี้ถูกรายงาน', mine[0].reportedTotal >= LIMIT, String(mine[0]?.reportedTotal));
      const reviewed = await api(port, 'POST', `/api/reports/${mine[0].id}/review`, { note: 'qa ตรวจแล้ว' }, H);
      check('ตรวจแล้ว → reviewed_at ถูกเซ็ต', reviewed.status === 200 && reviewed.body.reviewed_at);
      const pending = await api(port, 'GET', '/api/reports', undefined, H);
      check('รายการ pending ไม่มีแถวที่ตรวจแล้ว', pending.body.reports.filter((r) => r.roomCode === code).length === LIMIT - 1);
      const allList = await api(port, 'GET', '/api/reports?status=all', undefined, H);
      check('status=all เห็นครบ พร้อม reviewedNote', allList.body.reports.filter((r) => r.roomCode === code).length === LIMIT && allList.body.reports.find((r) => String(r.id) === String(mine[0].id))?.reviewedNote === 'qa ตรวจแล้ว');
      // ปิดบัญชีด้วยมือ (MD-7) — มีผลทันที: token ทุกใบตาย ตารางคะแนนคัดออก
      const off = await api(port, 'POST', `/api/reports/users/${M.id}/active`, { active: false }, H);
      check('ปิดบัญชีได้ isActive=false', off.status === 200 && off.body.isActive === false, JSON.stringify(off.body));
      const me = await fetch(`http://127.0.0.1:${port}/api/auth/me`, { headers: { Authorization: `Bearer ${tokenM}` } });
      const meBody = await me.json().catch(() => null);
      check('บัญชีที่ปิดแล้วใช้ token เดิมไม่ได้ (token_version ขยับ + is_active=false)', me.status === 401 || meBody?.user === null, `${me.status} ${JSON.stringify(meBody).slice(0, 80)}`);
      const on = await api(port, 'POST', `/api/reports/users/${M.id}/active`, { active: true }, H);
      check('เปิดบัญชีกลับได้', on.status === 200 && on.body.isActive === true);
    } else {
      console.log('  (ข้ามส่วนแอดมิน — ไม่มี ADMIN_KEY ใน .env)');
    }

    // ── 4) guest รายงาน guest (MD-5 · MD-10 · GA-11 · TP-1003 ข้อ 1) ──
    // ผู้รายงานคือ guest อีกคนที่ยังไม่เคยกดรายงานในห้องนี้ (reporter ของรอบก่อนใช้เพดานไปแล้ว) · คนถูกรายงานคือ guest ที่ไม่ใช่คนใบ้
    console.log('\n[4] guest รายงาน guest');
    const reporter2 = reporter === g1 ? g2 : g1;
    const reporter2Pid = reporter === g1 ? `qa-mod-g2-${rid}` : `qa-mod-g1-${rid}`;
    const reporter2User = userByPid[reporter2Pid];
    const target2Pid = reporterPid; // guest ที่ไม่ใช่คนใบ้ในรอบนี้ → ไม่มีคำใบ้ดิบ
    const target2User = userByPid[target2Pid];
    const ack2 = race(reporter2, ['playerReported', 'gameError']);
    reporter2.emit('reportPlayer', { reportedId: target2Pid });
    const acked2 = await ack2;
    check('guest รายงาน guest ได้ ได้ playerReported กลับ', acked2.event === 'playerReported', JSON.stringify(acked2));
    await sleep(200);
    const rep2 = (await query('select * from player_reports where room_code = $1 and reporter_pid = $2 and reported_pid = $3', [code, reporter2Pid, target2Pid])).rows[0];
    if (rep2) createdReportIds.push(rep2.id);
    check('แถวรายงาน: reporter_user_id / reported_user_id เป็น id ของ guest ทั้งคู่ (MD-10)', Boolean(rep2) && String(rep2.reporter_user_id) === String(reporter2User.id) && String(rep2.reported_user_id) === String(target2User.id), JSON.stringify(rep2));
    check('ทั้งสองฝั่งเป็น account_kind=guest จริง', (await accountKind(rep2?.reporter_user_id)) === 'guest' && (await accountKind(rep2?.reported_user_id)) === 'guest');
    check('reported_name = ชื่อที่แสดงตอนนั้น (public_name ของ guest)', rep2?.reported_name === target2User.public_name, `${rep2?.reported_name} vs ${target2User.public_name}`);
    check('guest ที่ไม่ได้พิมพ์คำใบ้ → context_text เป็น NULL (ไม่แต่งค่า)', rep2?.context_text === null, String(rep2?.context_text));
    const guestsActive = await query('select count(*)::int c from users where id = any($1::bigint[]) and is_active = false', [[reporter2User.id, target2User.id]]);
    check('รายงาน guest ไม่ปิดบัญชีอัตโนมัติ (MD-6 · MD-10)', guestsActive.rows[0].c === 0);

    // ── 4.5) TP-1003 ข้อ 1 + ข้อ 6 (review.md #50): ฟิลด์เกินถูกเมิน · เป้าไม่อยู่ในห้อง/ไม่มีจริง/socket ไม่อยู่ในห้อง → ปฏิเสธ ไม่เขียนแถว ──
    console.log('\n[4.5] รายงาน: ฟิลด์เกินจาก client ถูกเมิน · เงื่อนไขที่ผิดไม่เขียนแถว');
    // ข้อ 1: client ยัดฟิลด์ที่ไม่ควรเชื่อ (user id · ชื่อ · ข้อความ · pid ผู้รายงาน · รหัสห้อง) มากับ reportedId ที่ถูกต้อง
    // → ค่าในแถวต้องมาจาก session ของ socket + RoomManager เท่านั้น
    const fakeFields = {
      reportedId: target2Pid,
      reporterUserId: M.id, reportedUserId: M.id, userId: M.id,
      reporterPid: `qa-mod-host-${rid}`, pid: `qa-mod-host-${rid}`,
      reportedName: 'ชื่อปลอมจาก client', contextText: 'ข้อความปลอมจาก client', context_text: 'ข้อความปลอมจาก client',
      roomCode: 'FAKE99', room_code: 'FAKE99',
    };
    const maxIdBefore = Number((await query('select coalesce(max(id), 0) m from player_reports where room_code = $1', [code])).rows[0].m);
    const ackFake = race(reporter2, ['playerReported', 'gameError']);
    reporter2.emit('reportPlayer', fakeFields);
    const ackedFake = await ackFake;
    check('ส่ง reportedId ที่ถูกต้องพร้อมฟิลด์เกิน → รายงานสำเร็จ (ฟิลด์เกินไม่ทำให้พัง)', ackedFake.event === 'playerReported', JSON.stringify(ackedFake));
    check('ข้อความตอบกลับใช้ชื่อจากห้อง ไม่ใช่ reportedName ที่ client ยัดมา', ackedFake.payload?.reportedName === target2User.public_name, JSON.stringify(ackedFake.payload));
    await sleep(200);
    const fakeRows = (await query('select * from player_reports where room_code = $1 and id > $2', [code, maxIdBefore])).rows;
    createdReportIds.push(...fakeRows.map((r) => r.id));
    const fr = fakeRows[0];
    check('เกิดแถวใหม่ 1 แถว ในห้องจริง (room_code ไม่ใช่ FAKE99)', fakeRows.length === 1 && fr.room_code === code, JSON.stringify(fakeRows.map((r) => r.room_code)));
    check('reporter_user_id / reporter_pid มาจาก session ของ socket (ไม่ใช่ M / host ที่ client ยัดมา)', String(fr?.reporter_user_id) === String(reporter2User.id) && fr?.reporter_pid === reporter2Pid, JSON.stringify([fr?.reporter_user_id, fr?.reporter_pid]));
    check('reported_user_id / reported_pid / reported_name มาจากห้อง (ไม่ใช่ที่ client ยัดมา)', String(fr?.reported_user_id) === String(target2User.id) && fr?.reported_pid === target2Pid && fr?.reported_name === target2User.public_name, JSON.stringify([fr?.reported_user_id, fr?.reported_pid, fr?.reported_name]));
    check('context_text ไม่ใช่ข้อความที่ client ยัดมา (ผู้ถูกรายงานไม่ได้พิมพ์คำใบ้ → NULL)', fr?.context_text === null, String(fr?.context_text));
    const fakeLeak = await query("select count(*)::int c from player_reports where context_text like '%ปลอมจาก client%' or reported_name like '%ปลอมจาก client%' or room_code = 'FAKE99'");
    check('ไม่มีแถวใดในฐานที่มีค่าปลอมจาก client', fakeLeak.rows[0].c === 0);

    // ข้อ 6: ผิดเงื่อนไข → gameError ตามปกติ · ไม่เขียนแถว · ไม่กินเพดาน (ตรวจเป้าก่อนนับ)
        // (ก) เป้าอยู่ในห้องอื่น (ไม่อยู่ห้องเดียวกับผู้รายงาน): สร้างห้องที่สองด้วยสมาชิกอีกคน
    const X = await authService.loginWithGoogle({ googleId: `qa-mod-x-${rid}`, email: `qa-mod-x-${rid}@example.test`, displayName: 'QA mod x' });
    createdUserIds.push(X.id);
    const xPid = `qa-mod-x-${rid}`;
    const xSock = await connect(port, signAuthToken(X)); socks.push(xSock);
    xSock.emit('createRoom', { pid: xPid, mode: 'blacksheep', clueRounds: 1 });
    const xCreated = await race(xSock, ['roomCreated', 'gameError']);
    check('fixture: ห้องที่สองสร้างสำเร็จ (ผู้เล่น X อยู่คนละห้องกับผู้รายงาน)', xCreated.event === 'roomCreated' && xCreated.payload.code !== code, JSON.stringify(xCreated));
    if (xCreated.payload?.code) roomCodes.push(xCreated.payload.code);
    // fixture ของข้อ (ค): สมาชิกที่เชื่อมแล้วแต่ไม่ได้ createRoom/joinRoom · snapshot จำนวนแถวก่อนยิงกรณีปฏิเสธแรก
    const loner = await authService.loginWithGoogle({ googleId: `qa-mod-loner-${rid}`, email: `qa-mod-loner-${rid}@example.test`, displayName: 'QA mod loner' });
    createdUserIds.push(loner.id);
    const lonerSock = await connect(port, signAuthToken(loner)); socks.push(lonerSock);
    const rejectScopeCodes = [code, xCreated.payload?.code].filter(Boolean);
    const rowsInScope = async () => Number((await query('select count(*) c from player_reports where room_code = any($1::text[]) or reporter_user_id = $2', [rejectScopeCodes, loner.id])).rows[0].c);
    // (ฐานนี้ใช้ร่วมกับเซสชันอื่น — นับเฉพาะแถวในห้อง/ผู้รายงานของเทสต์นี้ ไม่นับทั้งตาราง)
    const scopeBefore = await rowsInScope();
    // (ก) ยิงรายงานเป้าที่อยู่คนละห้อง
    const otherRoom = race(reporter2, ['playerReported', 'gameError']);
    reporter2.emit('reportPlayer', { reportedId: xPid });
    const rOther = await otherRoom;
    check('เป้าอยู่คนละห้อง → gameError (ไม่พบผู้เล่นคนนี้ในห้อง) ไม่ใช่ playerReported', rOther.event === 'gameError' && /ไม่พบผู้เล่น/.test(rOther.payload?.message || ''), JSON.stringify(rOther));
    // (ข) reportedId ที่ไม่มีอยู่จริง
    const ghost = race(reporter2, ['playerReported', 'gameError']);
    reporter2.emit('reportPlayer', { reportedId: `qa-mod-ghost-${rid}` });
    const rGhost = await ghost;
    check('reportedId ที่ไม่มีอยู่จริง → gameError ไม่ใช่ playerReported', rGhost.event === 'gameError' && /ไม่พบผู้เล่น/.test(rGhost.payload?.message || ''), JSON.stringify(rGhost));
    // (ค) socket ที่ไม่ได้อยู่ในห้องใดเลย
    const noRoom = race(lonerSock, ['playerReported', 'gameError']);
    lonerSock.emit('reportPlayer', { reportedId: target2Pid }); // เป้ามีอยู่จริงในห้องอื่น แต่ผู้รายงานไม่ได้อยู่ในห้องใด
    const rNoRoom = await noRoom;
    check('socket ที่ไม่ได้อยู่ในห้อง → gameError ไม่ใช่ playerReported', rNoRoom.event === 'gameError', JSON.stringify(rNoRoom));
    await sleep(300);
    check('ทั้งสามกรณีไม่เขียนแถวใด ๆ ลง player_reports (นับเฉพาะห้อง/ผู้รายงานของเทสต์)', (await rowsInScope()) === scopeBefore, `${scopeBefore} → ${await rowsInScope()}`);
    // เป้าไม่อยู่/ไม่มีจริงไม่กินเพดานของผู้รายงาน (ตรวจเป้าก่อนนับ) → reporter2 ยังรายงานของจริงได้อีก
    const stillOk = race(reporter2, ['playerReported', 'gameError']);
    reporter2.emit('reportPlayer', { reportedId: target2Pid });
    const rStill = await stillOk;
    check('การถูกปฏิเสธข้างบนไม่กินโควตารายงาน — รายงานจริงครั้งถัดไปยังสำเร็จ', rStill.event === 'playerReported', JSON.stringify(rStill));
    await sleep(200);
    createdReportIds.push(...(await query('select id from player_reports where room_code = $1 and reporter_pid = $2 and id > $3', [code, reporter2Pid, maxIdBefore])).rows.map((r) => r.id));
    if (env.adminKey) {
      const H = { 'x-admin-key': env.adminKey };
      const list = await api(port, 'GET', '/api/reports', undefined, H);
      const row = list.body?.reports?.find((r) => String(r.id) === String(rep2?.id));
      check('แอดมินเห็นแถวรายงาน guest พร้อม reportedTotal ≥ 1 และ reportedIsActive=true', list.status === 200 && Boolean(row) && row.reportedTotal >= 1 && row.reportedIsActive === true, JSON.stringify(row));
      // MD-10: ปิด guest ด้วยมือได้ (is_active=false) แล้วเปิดกลับ
      const off = await api(port, 'POST', `/api/reports/users/${target2User.id}/active`, { active: false }, H);
      check('แอดมินปิดบัญชี guest ด้วยมือได้ (MD-10 · MD-7)', off.status === 200 && off.body.isActive === false, JSON.stringify(off.body));
      const on = await api(port, 'POST', `/api/reports/users/${target2User.id}/active`, { active: true }, H);
      check('เปิดบัญชี guest กลับได้', on.status === 200 && on.body.isActive === true);
    }

    // ── 5) T-1004 — เพดานต่อผู้รายงาน: นับต่อบัญชี · รายงานที่บันทึกไม่ได้ไม่กินโควตา · ยิงรัวไม่ทะลุ ──
    console.log('\n[5] เพดานการรายงาน (T-1004)');
    const room2 = xCreated.payload.code;
    const Y = await makeGuestRow('y');
    const join = async (pid) => {
      const s = await connect(port, signAuthToken(Y)); socks.push(s);
      const joined = race(s, ['roomJoined', 'gameError']);
      s.emit('joinRoom', { code: room2, pid });
      const r = await joined;
      check(`fixture: Y เข้าห้องที่สองด้วย pid ${pid.slice(7, 9)}`, r.event === 'roomJoined', JSON.stringify(r));
      return s;
    };
    const report = (s) => { const a = race(s, ['playerReported', 'gameError']); s.emit('reportPlayer', { reportedId: xPid }); return a; };
    const yRows = async () => (await query('select count(*)::int c from player_reports where room_code = $1 and reporter_user_id = $2', [room2, Y.id])).rows[0].c;
    const y1 = await join(`qa-mod-y1-${rid}`);
    const reportRepository = require(ROOT + '/server/src/db/repositories/reportRepository');
    const realInsert = reportRepository.insert;
    reportRepository.insert = async () => { throw new Error('qa-db-detail'); };
    let failed;
    try { failed = await report(y1); } finally { reportRepository.insert = realInsert; }
    check('บันทึกไม่สำเร็จ → gameError ข้อความกลาง ๆ ไม่มีรายละเอียดฐาน', failed.event === 'gameError' && !/qa-db-detail/.test(failed.payload?.message || ''), JSON.stringify(failed));
    const replies = [];
    y1.on('playerReported', (p) => replies.push(['playerReported', p]));
    y1.on('gameError', (p) => replies.push(['gameError', p]));
    const burst = LIMIT + 2;
    for (let i = 0; i < burst; i++) y1.emit('reportPlayer', { reportedId: xPid });
    for (let i = 0; i < 40 && replies.length < burst; i++) await sleep(100);
    const okCount = replies.filter(([e]) => e === 'playerReported').length;
    check('ยิงรัวเกินเพดาน 2 ครั้งหลังบันทึกล้ม 1 ครั้ง → สำเร็จเท่าเพดาน ปฏิเสธ 2 (ครั้งที่ล้มไม่กินโควตา)', replies.length === burst && okCount === LIMIT, JSON.stringify(replies.map(([e]) => e)));
    check('ในฐานมีแถวของ Y เท่าเพดาน', (await yRows()) === LIMIT, String(await yRows()));
    y1.close();
    await sleep(300);
    ctx.rooms.removePlayer(room2, `qa-mod-y1-${rid}`); // เหมือนหมดเวลารอ reconnect แล้วถูกถอดออกจากห้อง
    const y2 = await join(`qa-mod-y2-${rid}`);
    const again = await report(y2);
    check('บัญชีเดิมเข้าใหม่ด้วย pid ใหม่ ไม่ได้โควตาใหม่', again.event === 'gameError' && /สูงสุด/.test(again.payload?.message || ''), JSON.stringify(again));
    await sleep(200);
    check('จำนวนแถวเท่าเดิม', (await yRows()) === LIMIT, String(await yRows()));

    // ── 6) T-1006 — API รายงานเป็นของแอดมินเท่านั้น · ไม่มีเส้นของผู้เล่น · input ผิดไม่มีผล ──
    console.log('\n[6] API แอดมิน (T-1006)');
    const bearer = { Authorization: `Bearer ${signAuthToken(Y)}` };
    const someReport = (await query('select id from player_reports where room_code = $1 order by id limit 1', [room2])).rows[0].id;
    const routes = [['GET', '/api/reports'], ['POST', '/api/reports'], ['POST', `/api/reports/${someReport}/review`], ['POST', `/api/reports/users/${Y.id}/active`]];
    const denied = [];
    for (const [method, path] of routes) {
      const body = method === 'GET' ? undefined : { active: false, reportedId: xPid };
      for (const headers of [{}, bearer, { 'x-admin-key': 'changeme-wrong-key' }]) {
        denied.push((await api(port, method, path, body, headers)).status);
      }
    }
    check('ไม่มีคีย์ / Bearer ของผู้เล่น / คีย์ผิด → 401 ทุกเส้น รวม POST /api/reports', denied.every((s) => s === 401), JSON.stringify(denied));
    const untouched = (await query('select u.is_active, r.reviewed_at from users u, player_reports r where u.id = $1 and r.id = $2', [Y.id, someReport])).rows[0];
    check('คำขอที่ถูกปฏิเสธไม่มีผลใด ๆ', untouched.is_active === true && untouched.reviewed_at === null, JSON.stringify(untouched));
    if (env.adminKey) {
      const H = { 'x-admin-key': env.adminKey };
      const noRoute = await api(port, 'POST', '/api/reports', { reportedId: xPid }, H);
      check('ไม่มีเส้นสร้างรายงานผ่าน HTTP (404)', noRoute.status === 404, String(noRoute.status));
      const list = await api(port, 'GET', '/api/reports?status=all&limit=500', undefined, H);
      const total = (await query('select count(*)::int c from player_reports where reported_user_id = $1', [X.id])).rows[0].c;
      const xRow = list.body?.reports?.find((r) => String(r.id) === String(someReport));
      check('reportedTotal = จำนวนครั้งที่ผู้เล่นคนนั้นถูกรายงาน (MD-8)', total >= 3 && xRow?.reportedTotal === total, `${xRow?.reportedTotal} vs ${total}`);
      const frac = await api(port, 'GET', '/api/reports?limit=1.5', undefined, H);
      check('limit ไม่เป็นจำนวนเต็ม → ไม่ล้ม', frac.status === 200 && frac.body.reports.length === 1, String(frac.status));
      const bad = [];
      for (const body of [{}, { active: 'true' }, { active: 0 }]) bad.push((await api(port, 'POST', `/api/reports/users/${Y.id}/active`, body, H)).status);
      check('active ไม่ใช่ boolean → 400 (ไม่ถูกตีความเป็นปิดบัญชี)', bad.every((s) => s === 400), JSON.stringify(bad));
      const badId = await api(port, 'POST', `/api/reports/users/${Y.id}abc/active`, { active: false }, H);
      const badReview = await api(port, 'POST', `/api/reports/${someReport}abc/review`, { note: 'x' }, H);
      check('id มีตัวอักษรต่อท้าย → 400', badId.status === 400 && badReview.status === 400, `${badId.status} ${badReview.status}`);
      const after = (await query('select u.is_active, r.reviewed_at from users u, player_reports r where u.id = $1 and r.id = $2', [Y.id, someReport])).rows[0];
      check('input ที่ถูกปฏิเสธไม่เปลี่ยนสถานะบัญชีหรือรายงาน', after.is_active === true && after.reviewed_at === null, JSON.stringify(after));
      const missing = await api(port, 'POST', '/api/reports/999999999999/review', { note: 'x' }, H);
      check('ตรวจรายงานที่ไม่มีจริง → 404', missing.status === 404, String(missing.status));
    }

    // ── 7) T-1007 ข้อ 8 — ครบเพดานแล้วเริ่มเกมในห้องเดิม ตัวนับไม่รีเซ็ต (MD-9) ──
    console.log('\n[7] เริ่มเกมในห้องเดิม ตัวนับรายงานไม่รีเซ็ต');
    const Z3 = await makeGuestRow('z3');
    const z3 = await connect(port, signAuthToken(Z3)); socks.push(z3);
    const z3Joined = race(z3, ['roomJoined', 'gameError']);
    z3.emit('joinRoom', { code: room2, pid: `qa-mod-z3-${rid}` });
    check('fixture: ผู้เล่นคนที่สามเข้าห้อง', (await z3Joined).event === 'roomJoined');
    const gameOn = race(y2, ['gameStarted', 'gameError'], 6000);
    xSock.emit('startRound');
    check('fixture: เกมในห้องเดิมเริ่ม', (await gameOn).event === 'gameStarted');
    const afterStart = await report(y2);
    check('ครบเพดานแล้วเริ่มเกมในห้องเดิม → ยังถูกปฏิเสธ', afterStart.event === 'gameError' && /ต่อห้อง/.test(afterStart.payload?.message || ''), JSON.stringify(afterStart));

    // ── 8) T-1009 / T-2406 ข้อ 2–3 — จำนวนรายงานทั้งหมด และจำนวนผู้รายงานไม่ซ้ำ (MD-8) ──
    console.log('\n[8] ตัวเลขต่อผู้ถูกรายงาน (T-1009)');
    if (env.adminKey) {
      const H = { 'x-admin-key': env.adminKey };
      const target = await makeGuestRow('t9');
      const r1 = await makeGuestRow('r1');
      const r2 = await makeGuestRow('r2');
      const numbersRoom = `QA-N-${rid}`;
      roomCodes.push(numbersRoom);
      const add = (reporterUserId, reporterPid, context) => query(
        'insert into player_reports (reporter_user_id, reporter_pid, reported_user_id, reported_name, room_code, context_text) values ($1, $2, $3, $4, $5, $6)',
        [reporterUserId, reporterPid, target.id, 'qa-t9', numbersRoom, context]
      );
      const numbers = async () => {
        const list = await api(port, 'GET', '/api/reports?status=all&limit=500', undefined, H);
        const mine = list.body.reports.filter((r) => r.roomCode === numbersRoom);
        return { total: mine[0]?.reportedTotal, distinct: mine[0]?.reportedDistinctReporters, texts: mine.map((r) => r.contextText), same: new Set(mine.map((r) => `${r.reportedTotal}/${r.reportedDistinctReporters}`)).size === 1 };
      };
      const is = (n, total, distinct) => n.total === total && n.distinct === distinct && n.same;
      const longText = 'บรรทัดหนึ่ง\nบรรทัดสอง ' + 'ก'.repeat(300);
      await add(r1.id, 'p-a', longText);
      let n = await numbers();
      check('รายงานแรก: ทั้งหมด 1 · ไม่ซ้ำ 1', is(n, 1, 1), JSON.stringify([n.total, n.distinct]));
      check('ข้อความที่ถูกรายงานเก็บและแสดงครบ (หลายบรรทัด ยาว)', n.texts[0] === longText);
      await add(r1.id, 'p-b', 'x');
      n = await numbers();
      check('ผู้รายงานคนเดิมรายงานซ้ำ (คนละ pid) → ทั้งหมดเพิ่ม ไม่ซ้ำคงที่', is(n, 2, 1), JSON.stringify([n.total, n.distinct]));
      await add(r2.id, 'p-a', 'y');
      n = await numbers();
      check('คนที่สองรายงาน → เพิ่มทั้งคู่', is(n, 3, 2), JSON.stringify([n.total, n.distinct]));
      await add(null, 'old-pid', 'z');
      await add(null, 'old-pid', 'z');
      n = await numbers();
      check('แถวที่ไม่มี reporter_user_id นับผู้รายงานด้วย reporter_pid', is(n, 5, 3), JSON.stringify([n.total, n.distinct]));
      await query('update player_reports set context_text = null where room_code = $1', [numbersRoom]);
      n = await numbers();
      check('ข้อความถูกลบแล้ว ตัวเลขทั้งสองไม่ลด', is(n, 5, 3) && n.texts.every((x) => x === null), JSON.stringify([n.total, n.distinct]));
    }

    // ── 9) TP-1004 ข้อ 2–3 — ค่าอื่นมีผลจริง · ไม่ตั้ง/ผิดรูป = 3 และยังโหลดได้ ──
    console.log('\n[9] REPORT_LIMIT_PER_REPORTER');
    const load = (value) => {
      const childEnv = { ...process.env };
      if (value === undefined) delete childEnv.REPORT_LIMIT_PER_REPORTER;
      else childEnv.REPORT_LIMIT_PER_REPORTER = value;
      const script = 'process.stdout.write("LIMIT=" + require(process.argv[1]).env.reports.limitPerReporter)';
      const out = spawnSync(process.execPath, ['-e', script, ROOT + '/server/src/config/env.js'], { env: childEnv, encoding: 'utf8' });
      return out.status === 0 ? Number(out.stdout.split('LIMIT=')[1]) : `exit ${out.status}`;
    };
    const table = [[undefined, 3], ['', 3], ['0', 3], ['-1', 3], ['abc', 3], ['1.5', 3], ['5abc', 3], ['   ', 3], ['99999999999999999999', 3], ['1', 1], ['5', 5]];
    const wrong = table.map(([v, want]) => [v, want, load(v)]).filter(([, want, got]) => got !== want);
    check('ตารางค่า: ไม่ตั้ง/ผิดรูป → 3 (ยังโหลดได้) · 1 และ 5 มีผลตามนั้น', wrong.length === 0, JSON.stringify(wrong));

    // เพดาน 1 กับ handler จริง: ครั้งแรกเหลือ 0 ครั้งที่สองถูกปฏิเสธ
    const host9 = await authService.loginWithGoogle({ googleId: `qa-mod-h9-${rid}`, email: `qa-mod-h9-${rid}@example.test`, displayName: 'QA mod h9' });
    createdUserIds.push(host9.id);
    const guest9 = await makeGuestRow('g9');
    const h9 = await connect(port, signAuthToken(host9)); socks.push(h9);
    const made9 = race(h9, ['roomCreated', 'gameError']);
    h9.emit('createRoom', { pid: `qa-mod-h9-${rid}`, mode: 'blacksheep', clueRounds: 1 });
    const room9 = (await made9).payload?.code;
    roomCodes.push(room9);
    const g9 = await connect(port, signAuthToken(guest9)); socks.push(g9);
    const joined9 = race(g9, ['roomJoined', 'gameError']);
    g9.emit('joinRoom', { code: room9, pid: `qa-mod-g9-${rid}` });
    check('fixture: ห้องสำหรับเพดาน 1', (await joined9).event === 'roomJoined');
    env.reports.limitPerReporter = 1;
    try {
      const once = race(g9, ['playerReported', 'gameError']);
      g9.emit('reportPlayer', { reportedId: `qa-mod-h9-${rid}` });
      const first = await once;
      const twice = race(g9, ['playerReported', 'gameError']);
      g9.emit('reportPlayer', { reportedId: `qa-mod-h9-${rid}` });
      const second = await twice;
      check('เพดาน 1: ครั้งแรกสำเร็จ remaining=0 · ครั้งที่สองถูกปฏิเสธ', first.payload?.remaining === 0 && second.event === 'gameError' && /1 ครั้งต่อห้อง/.test(second.payload?.message || ''), JSON.stringify([first, second]));
    } finally {
      env.reports.limitPerReporter = LIMIT;
    }
    const example = require('fs').readFileSync(ROOT + '/.env.example', 'utf8');
    check('.env.example มี REPORT_LIMIT_PER_REPORTER=3 (TP-1004 ข้อ 7)', /^REPORT_LIMIT_PER_REPORTER=3\r?$/m.test(example));
  } finally {
    for (const s of socks) s.close();
    server.close();
    await sleep(300);
    console.log('\n[cleanup]');
    await cleanup();
    check('ลบข้อมูลทดสอบออกหมดแล้ว', (await query('select count(*)::int c from users where id = any($1::bigint[])', [createdUserIds])).rows[0].c === 0 && (await query('select count(*)::int c from player_reports where room_code = any($1::text[])', [roomCodes])).rows[0].c === 0);
    await closePool();
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await cleanup(); await closePool(); } catch (_) { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});
