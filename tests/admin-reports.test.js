// หน้ารายงานแอดมิน — ส่วนที่ TP-2406 ต้องพิสูจน์ด้วยการรันฝั่ง API (T-2406 · TP-2406 ข้อ 1–4 · MD-3 · MD-8 · MD-10 · MD-12 · MD-13 · MA-15 · F-12)
//
// ต้องมี Postgres จริง · รันได้ทั้ง RELEASE_MODE=full และ beta (run.js รันให้ทั้งสองโหมด — /api/reports เปิดทั้งสองโหมด)
// ข้อมูลทดสอบทั้งหมดอยู่ในห้อง qa-rep-<สุ่ม> + บัญชี qa-rep-* และล้างตัวเองตอนจบ · ไม่แก้/ไม่ลบแถวเดิมของฐาน
// แถวรายงานสร้างด้วย reportRepository.insert (ตัวเดียวกับที่ handler reportPlayer เรียก) — เส้นทางกดรายงานผ่าน socket ครบวงอยู่ใน moderation.test.js
// guest ทุกคนสร้างผ่าน POST /api/auth/guest จริง
//
// ส่วนฝั่งหน้าจอของ TP-2406 ข้อ 1 (ไม่เก็บคีย์ใน localStorage/cookie · CSP ไม่อนุญาตสคริปต์ภายนอก) เป็นของ admin-page.test.js — ไม่ซ้ำที่นี่
//
//   [1] ข้อ 1  ไม่มีคีย์/คีย์ผิด/Bearer ของสมาชิก-guest → 401 ทุกเส้นของ /api/reports · ข้อมูลและ socket ไม่เปลี่ยนหลังถูกปฏิเสธ
//   [2] ข้อ 2  จำนวนรายงานทั้งหมด vs ผู้รายงานไม่ซ้ำ ตรงข้อมูลจริง (MD-8) · ข้อความถูกลบ (MD-12) แล้วไม่ลด · แถวเก่าไม่มี reporter_user_id นับด้วย reporter_pid
//   [3] ข้อ 3  ข้อความที่ถูกรายงานกลับมาตรงทุกตัวอักษร (ค่าดิบ · MD-3)
//   [4] MD-13  reportedAccountKind + ความหมายของ null (ไม่มีบัญชี → ห้ามเป็น 0)
//   [5] MD-10  รายงานของ guest (เป็นผู้รายงาน/ผู้ถูกรายงาน) เห็นในหน้าและนับถูก
//   [6] ข้อ 4  ปิดบัญชี → socket หลุดทันที (MA-16 · T-1407) · เปิดกลับไม่ตัดใคร
//   [7] MD-14 · GA-14  ตามสายการรวม: guest ที่ถูกรวมเข้าสมาชิก → แถวรายงานชี้บัญชีปัจจุบัน · ตัวนับรวมทั้งสองตัวตน · ผู้รายงานที่ถูกรวมนับเป็นคนเดียว · ปิด/เปิดที่บัญชีปัจจุบัน ไม่แตะแถว guest
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
process.env.JWT_SECRET = 'changeme'.repeat(5); // test-only placeholder (>=32 chars)

const crypto = require('crypto');
const http = require('http');
const { io: ioClient } = require('socket.io-client');
const ROOT = require('path').join(__dirname, '..');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const { env } = require(ROOT + '/server/src/config/env');
const reportRepository = require(ROOT + '/server/src/db/repositories/reportRepository');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);
const rid = Math.random().toString(36).slice(2, 8);
const ROOM = `qa-rep-${rid}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const createdUserIds = [];
const sockets = [];
const originalAdminKey = env.adminKey;
if (!env.adminKey) env.adminKey = ['changeme', 'test', 'admin', rid, 'x'.repeat(12)].join('-'); // ค่าทดสอบสร้างตอนรัน ไม่ใช่ความลับจริง
const KEY = { 'x-admin-key': env.adminKey };

let port = 0;
async function call(method, p, { token, headers = {}, body } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${p}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) { /* ไม่ใช่ JSON */ }
  return { status: res.status, body: json, text };
}
const listAll = async () => (await call('GET', '/api/reports?status=all&limit=500', { headers: KEY })).body?.reports || [];
// แถวของชุดทดสอบนี้เท่านั้น (ฐานอาจมีรายงานจริงอยู่ด้วย)
const mine = async () => (await listAll()).filter((r) => r.roomCode === ROOM);
const rowsFor = (rows, reportedUserId) => rows.filter((r) => String(r.reportedUserId) === String(reportedUserId));

async function makeMember(tag) {
  const u = await authService.loginWithGoogle({ googleId: `qa-rep-${tag}-${rid}`, email: `qa-rep-${tag}-${rid}@example.test`, displayName: `QA rep ${tag}` });
  createdUserIds.push(u.id);
  return u;
}
let guestSeq = 0;
async function makeGuest() {
  const ip = `10.24.${Math.floor(Math.random() * 200) + 1}.${(guestSeq++ % 200) + 1}`;
  const r = await call('POST', '/api/auth/guest', { body: { deviceSecret: crypto.randomBytes(32).toString('hex') }, headers: { 'x-forwarded-for': ip } });
  if (r.status !== 200) throw new Error(`สร้าง guest ไม่สำเร็จ: ${r.status} ${r.text}`);
  createdUserIds.push(r.body.user.id);
  return { id: r.body.user.id, name: r.body.user.publicName, token: r.body.token };
}
function connect(token) {
  return new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token } });
    s.on('connect', () => { sockets.push(s); resolve(s); });
    s.on('connect_error', reject);
  });
}
async function waitGone(s, ms = 2000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!s.connected) return true;
    await sleep(25);
  }
  return !s.connected;
}
// แถวรายงานของชุดนี้ — ผู้ถูกรายงานเป็นบัญชี
const report = ({ by, pid, target, name, text = null }) => reportRepository.insert({
  reporterUserId: by ? by.id : null, reporterPid: pid ?? `qa-rep-pid-${rid}-${Math.random().toString(36).slice(2, 7)}`,
  reportedUserId: target ? target.id : null, reportedPid: `qa-rep-tp-${rid}`, reportedName: name || (target ? `snap-${target.id}` : `qa-rep-legacy-${rid}`),
  roomCode: ROOM, contextText: text,
});

async function cleanup() {
  for (const s of sockets) { try { s.close(); } catch (_) { /* ปิดแล้ว */ } }
  env.adminKey = originalAdminKey;
  await query('DELETE FROM player_reports WHERE room_code = $1', [ROOM]);
  if (createdUserIds.length > 0) {
    await query('DELETE FROM player_reports WHERE reporter_user_id = ANY($1::bigint[]) OR reported_user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM coin_transactions WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [createdUserIds]);
  }
}

(async () => {
  const server = http.createServer(createApp());
  createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  try {
    const T = await makeMember('t');   // ผู้ถูกรายงานหลัก (สมาชิก)
    const U = await makeMember('u');   // ผู้ถูกรายงานอีกคน — ไว้พิสูจน์ว่าตัวเลขไม่ปนข้ามคน
    const L = await makeMember('l');   // ผู้ถูกรายงานที่มีแถว "เก่า" ไม่มี reporter_user_id
    const R1 = await makeMember('r1');
    const R2 = await makeMember('r2');
    const R3 = await makeMember('r3');
    const tokenT = signAuthToken(T);

    // ── 1) ด่านสิทธิ์ ──
    section('1. ไม่มีคีย์ · คีย์ผิด · Bearer ของสมาชิก/guest → 401 ทุกเส้น (TP-2406 ข้อ 1 · MA-15)');
    const G0 = await makeGuest();
    const seed = await report({ by: R1, target: T, text: `qa-rep เลขหนึ่ง ${rid}` });
    const sockT = await connect(tokenT);
    const endpoints = [
      ['GET', '/api/reports'], ['GET', '/api/reports?status=all'],
      ['POST', `/api/reports/${seed.id}/review`], ['POST', `/api/reports/users/${T.id}/active`],
    ];
    const bodyOf = (m, p) => (m === 'POST' ? (p.endsWith('/active') ? { active: false } : { note: 'qa-rep' }) : undefined);
    const variants = [
      ['ไม่มีคีย์', {}],
      ['คีย์ผิด', { headers: { 'x-admin-key': `${env.adminKey}x` } }],
      ['คีย์ว่าง', { headers: { 'x-admin-key': '' } }],
      ['Bearer ของสมาชิก', { token: tokenT }],
      ['Bearer ของ guest', { token: G0.token }],
      ['Bearer ของสมาชิก + คีย์ผิด', { token: tokenT, headers: { 'x-admin-key': 'wrong' } }],
    ];
    for (const [label, opt] of variants) {
      const statuses = [];
      for (const [m, p] of endpoints) statuses.push((await call(m, p, { ...opt, body: bodyOf(m, p) })).status);
      check(`${label} → 401 ทั้ง ${endpoints.length} เส้น (GET list ×2 · review · active)`, statuses.every((s) => s === 401), JSON.stringify(statuses));
    }
    const leak = await call('GET', '/api/reports', { token: tokenT });
    check('ตัว 401 ไม่หลุดข้อความผู้เล่นหรือรายการรายงาน', !leak.text.includes('qa-rep เลขหนึ่ง') && !('reports' in (leak.body || {})), leak.text.slice(0, 120));
    const afterDenied = (await query('SELECT reviewed_at FROM player_reports WHERE id = $1', [seed.id])).rows[0];
    const tRow = (await query('SELECT is_active FROM users WHERE id = $1', [T.id])).rows[0];
    check('หลังถูกปฏิเสธ: รายงานยังไม่ถูกตรวจ · บัญชียังเปิด', afterDenied.reviewed_at === null && tRow.is_active === true);
    await sleep(150);
    check('หลังถูกปฏิเสธ: socket ของบัญชีเป้าหมายไม่หลุด', sockT.connected === true);
    const okAuth = await call('GET', '/api/reports', { headers: KEY });
    check('negative control: คีย์ถูก → 200 มี reports เป็นอาร์เรย์', okAuth.status === 200 && Array.isArray(okAuth.body?.reports));

    // ── 2) จำนวนรายงาน vs ผู้รายงานไม่ซ้ำ ──
    section('2. จำนวนรายงานทั้งหมด / ผู้รายงานไม่ซ้ำ ตรงข้อมูลจริง (TP-2406 ข้อ 2 · MD-8 · MD-12)');
    // T ตอนนี้มี 1 แถว (R1) · เพิ่ม: R1 อีก 2 ครั้ง (รวมผู้รายงานคนเดียว 3 ครั้ง) · R2 สองครั้งคนละ pid · R3 หนึ่งครั้ง → total 6 · distinct 3
    await report({ by: R1, target: T }); await report({ by: R1, target: T });
    await report({ by: R2, pid: `qa-rep-pidA-${rid}`, target: T }); await report({ by: R2, pid: `qa-rep-pidB-${rid}`, target: T });
    await report({ by: R3, target: T });
    await report({ by: R1, target: U });
    const rows = await mine();
    let tRows = rowsFor(rows, T.id);
    check('T มี 6 แถว', tRows.length === 6, String(tRows.length));
    check('reportedTotal = 6 ทุกแถวของ T (นับทุกรายงาน)', tRows.every((r) => r.reportedTotal === 6), JSON.stringify(tRows.map((r) => r.reportedTotal)));
    check('reportedDistinctReporters = 3 ทุกแถวของ T (R1 สามครั้ง · R2 สองครั้งคนละ pid · R3 หนึ่ง → 3 คน)', tRows.every((r) => r.reportedDistinctReporters === 3), JSON.stringify(tRows.map((r) => r.reportedDistinctReporters)));
    const before = tRows.length;
    await report({ by: R1, target: T });
    tRows = rowsFor(await mine(), T.id);
    check('ผู้รายงานคนเดียวรายงานเพิ่มอีกครั้ง → จำนวนรายงานเพิ่มเป็น 7 · ผู้ไม่ซ้ำคงที่ 3', tRows.length === before + 1 && tRows.every((r) => r.reportedTotal === 7 && r.reportedDistinctReporters === 3), JSON.stringify(tRows.map((r) => [r.reportedTotal, r.reportedDistinctReporters])));
    const uRows = rowsFor(await mine(), U.id);
    check('U (คนอื่น) = 1 / 1 — ตัวเลขไม่ปนข้ามคน', uRows.length === 1 && uRows[0].reportedTotal === 1 && uRows[0].reportedDistinctReporters === 1, JSON.stringify(uRows));
    // ผู้รายงานใหม่หนึ่งคน → distinct เพิ่ม 1 (ไม่ใช่ค่าคงที่ที่ถูกฮาร์ดโค้ด)
    const R4 = await makeMember('r4');
    await report({ by: R4, target: T });
    tRows = rowsFor(await mine(), T.id);
    check('ผู้รายงานคนใหม่ → total 8 · distinct 4', tRows.every((r) => r.reportedTotal === 8 && r.reportedDistinctReporters === 4), JSON.stringify(tRows.map((r) => [r.reportedTotal, r.reportedDistinctReporters])));

    // ข้อความถูกลบ (MD-12): UPDATE context_text = NULL ตามที่สคริปต์ purge ทำ ไม่ลบแถว
    await query('UPDATE player_reports SET context_text = NULL WHERE room_code = $1 AND reported_user_id = $2', [ROOM, T.id]);
    tRows = rowsFor(await mine(), T.id);
    check('ข้อความถูกลบแล้ว: contextText = null ทุกแถว · แถวยังอยู่ครบ 8', tRows.length === 8 && tRows.every((r) => r.contextText === null), String(tRows.length));
    check('ข้อความถูกลบแล้ว: total 8 · distinct 4 ไม่ลด (MD-8 · MD-12)', tRows.every((r) => r.reportedTotal === 8 && r.reportedDistinctReporters === 4), JSON.stringify(tRows.map((r) => [r.reportedTotal, r.reportedDistinctReporters])));
    // ตรวจแล้ว ≠ ลบ: แถวที่ตรวจแล้วหายจาก pending แต่ยังนับ
    const reviewedRes = await call('POST', `/api/reports/${seed.id}/review`, { headers: KEY, body: { note: 'qa-rep ตรวจแล้ว' } });
    const pendingT = rowsFor((await call('GET', '/api/reports?limit=500', { headers: KEY })).body.reports.filter((r) => r.roomCode === ROOM), T.id);
    check('ตรวจแล้ว 1 แถว: หายจาก pending (7) แต่ total ยัง 8 · distinct ยัง 4', reviewedRes.status === 200 && pendingT.length === 7 && pendingT.every((r) => r.reportedTotal === 8 && r.reportedDistinctReporters === 4), `${reviewedRes.status} ${pendingT.length}`);

    // แถวเก่า: ไม่มี reporter_user_id → นับด้วย reporter_pid (MD-8) · L: pidX ×2, pidY ×1 (ไม่มีผู้รายงานเป็นบัญชี) + R1 ×1 → total 4 · distinct 3
    await report({ by: null, pid: `qa-rep-px-${rid}`, target: L }); await report({ by: null, pid: `qa-rep-px-${rid}`, target: L });
    await report({ by: null, pid: `qa-rep-py-${rid}`, target: L }); await report({ by: R1, target: L });
    const lRows = rowsFor(await mine(), L.id);
    check('แถวเก่าไม่มี reporter_user_id: total 4 · distinct 3 (pid เดียวกันนับครั้งเดียว · ผู้รายงานบัญชีนับแยก)', lRows.length === 4 && lRows.every((r) => r.reportedTotal === 4 && r.reportedDistinctReporters === 3), JSON.stringify(lRows.map((r) => [r.reportedTotal, r.reportedDistinctReporters])));
    check('แถวเก่าคืน reporterUserId = null จริง (ไม่ใช่ 0/ค่าเดา)', lRows.filter((r) => r.reporterUserId === null).length === 3);
    // pid ของผู้รายงานที่เป็นบัญชีหลายค่า ต้องไม่ถูกนับเป็นหลายคน — ครอบคลุมใน T แล้ว (R2 คนละ pid)

    // ── 3) ข้อความครบ ──
    section('3. ข้อความที่ถูกรายงานเก็บและส่งกลับครบทุกตัวอักษร (TP-2406 ข้อ 3 · MD-3)');
    const V = await makeMember('v');
    const texts = [
      'ควย ไอ้เหี้ย พิมพ์ตรง ๆ ไม่ใช่ ***',
      '<script>alert(1)</script> & "quote" \'single\' <b>x</b> &amp; &lt;',
      '  เว้นวรรคหัวท้าย  \n\nบรรทัดสอง\tแท็บ\r\nบรรทัดสาม  ',
      '😀 อีโมจิ ⚽ 𝒳 ตัวอักษรนอก BMP ก็ครบ',
      'ก'.repeat(1000),
      '0',
    ];
    const inserted = [];
    for (const t of texts) inserted.push(await report({ by: R1, target: V, text: t }));
    const vRows = rowsFor(await mine(), V.id);
    const byId = new Map(vRows.map((r) => [String(r.id), r]));
    check('ข้อความทั้ง 6 รูปแบบกลับมาตรงทุกตัวอักษร (HTML · whitespace · อีโมจิ · 1000 ตัว · ศูนย์)', inserted.every((ins, i) => byId.get(String(ins.id))?.contextText === texts[i]), JSON.stringify(inserted.map((ins, i) => byId.get(String(ins.id))?.contextText === texts[i])));
    const dbSide = (await query('SELECT id, context_text FROM player_reports WHERE id = ANY($1::bigint[])', [inserted.map((i) => i.id)])).rows;
    check('ค่าในฐานก็ตรง (ไม่ได้เซ็นเซอร์ตอนเก็บ)', dbSide.every((r) => r.context_text === texts[inserted.findIndex((i) => String(i.id) === String(r.id))]));
    const none = await report({ by: R1, target: V, text: null });
    check('ไม่มีข้อความ → contextText = null (ไม่ใช่สตริงว่าง)', (await mine()).find((r) => String(r.id) === String(none.id))?.contextText === null);

    // ── 4) MD-13 ──
    section('4. MD-13 — reportedAccountKind และ null ของแถวไม่มีบัญชี');
    const W = await makeMember('w'); // เปลี่ยนชื่อสาธารณะหลังถูกรายงาน → reportedCurrentName = ชื่อปัจจุบัน · reportedName = สำเนาตอนรายงาน
    await report({ by: R1, target: W, name: `ชื่อเก่า-${rid}` });
    await query('UPDATE users SET public_name = $2 WHERE id = $1', [W.id, `ชื่อใหม่-${rid}`]);
    const wRow = rowsFor(await mine(), W.id)[0];
    check('สมาชิก → reportedAccountKind = "member"', wRow?.reportedAccountKind === 'member', String(wRow?.reportedAccountKind));
    check('reportedCurrentName = ชื่อปัจจุบัน · reportedName = สำเนาตอนรายงาน', wRow?.reportedCurrentName === `ชื่อใหม่-${rid}` && wRow?.reportedName === `ชื่อเก่า-${rid}`, JSON.stringify([wRow?.reportedCurrentName, wRow?.reportedName]));
    check('reportedIsActive = true สำหรับบัญชีที่เปิดอยู่', wRow?.reportedIsActive === true);
    const GT = await makeGuest();
    await report({ by: R1, target: GT, name: GT.name });
    const gRow = rowsFor(await mine(), GT.id)[0];
    check('guest → reportedAccountKind = "guest" · นับได้ 1/1 · เปิดอยู่', gRow?.reportedAccountKind === 'guest' && gRow.reportedTotal === 1 && gRow.reportedDistinctReporters === 1 && gRow.reportedIsActive === true, JSON.stringify(gRow));
    check('ค่า reportedAccountKind ทุกแถวในชุดนี้อยู่ใน {guest, member, null}', (await mine()).every((r) => ['guest', 'member', null].includes(r.reportedAccountKind)));
    // แถวไม่มี reportedUserId (รายงานเก่าก่อน guest มีบัญชี) → null ทั้งห้าช่อง ห้าม 0
    await report({ by: null, pid: `qa-rep-lg-${rid}-1`, target: null });
    await report({ by: R1, target: null }); // reportedPid ซ้ำกับแถวข้างบน — ต้องไม่ถูกนับรวมด้วย pid ของผู้ถูกรายงาน
    const orphan = (await mine()).filter((r) => r.reportedUserId === null && r.reportedName === `qa-rep-legacy-${rid}`);
    const NULL_FIELDS = ['reportedTotal', 'reportedDistinctReporters', 'reportedIsActive', 'reportedCurrentName', 'reportedAccountKind'];
    check('มีแถวไม่มี reportedUserId 2 แถวในผลลัพธ์', orphan.length === 2, String(orphan.length));
    check('แถวไม่มี reportedUserId: ทั้ง 5 ช่องมีอยู่ใน JSON และเป็น null เท่านั้น (=== null · ไม่ใช่ 0 · ไม่ใช่ false · ไม่ใช่ "")',
      orphan.every((r) => NULL_FIELDS.every((f) => f in r && r[f] === null)), JSON.stringify(orphan.map((r) => NULL_FIELDS.map((f) => r[f]))));
    check('แถวไม่มี reportedUserId ยังมี reportedPid/ข้อมูลรายงานครบ (แถวไม่หาย)', orphan.every((r) => r.reportedPid === `qa-rep-tp-${rid}` && typeof r.id !== 'undefined' && r.reportedName === `qa-rep-legacy-${rid}`));
    // ไม่พบแถวบัญชี: บัญชีถูกลบ → FK SET NULL → reportedUserId เป็น null → ต้องได้ null ไม่ใช่ 0
    const X = await makeMember('x');
    const xRep = await report({ by: R1, target: X });
    await query('DELETE FROM coin_transactions WHERE user_id = $1', [X.id]);
    await query('DELETE FROM users WHERE id = $1', [X.id]);
    createdUserIds.splice(createdUserIds.indexOf(X.id), 1);
    const xRow = (await mine()).find((r) => String(r.id) === String(xRep.id));
    check('บัญชีที่ถูกรายงานถูกลบแล้ว → แถวยังอยู่ · reportedUserId = null · ทั้ง 5 ช่อง null (ไม่ใช่ 0)', xRow && xRow.reportedUserId === null && NULL_FIELDS.every((f) => xRow[f] === null), JSON.stringify(xRow));
    const keysOk = (await mine()).every((r) => ['reportedTotal', 'reportedDistinctReporters', 'reportedIsActive', 'reportedCurrentName', 'reportedAccountKind'].every((f) => f in r));
    check('ทุกแถวมีครบ 5 ช่องของ MD-13 (ไม่ขาดช่อง)', keysOk);

    // ── 5) guest (MD-10) ──
    section('5. รายงานของ guest เห็นในหน้า (MD-10 · TP-2406 ข้อ 2)');
    const GR = await makeGuest(); // guest เป็นผู้รายงาน
    const GV = await makeGuest(); // guest เป็นผู้ถูกรายงาน (ถูกรายงานโดย guest และสมาชิก)
    const g1 = await report({ by: GR, target: GV, text: `guest→guest ${rid}` });
    const g2 = await report({ by: R2, target: GV, text: `member→guest ${rid}` });
    await report({ by: GR, target: GV }); // guest คนเดิมรายงานซ้ำ
    const pendingAll = (await call('GET', '/api/reports?limit=500', { headers: KEY })).body.reports;
    const seen = (id) => pendingAll.find((r) => String(r.id) === String(id));
    check('รายงานที่ guest ส่งอยู่ในรายการ pending ของแอดมิน (reporterUserId = id ของ guest)', String(seen(g1.id)?.reporterUserId) === String(GR.id) && seen(g1.id)?.contextText === `guest→guest ${rid}`, JSON.stringify(seen(g1.id)));
    check('รายงานที่มี guest เป็นผู้ถูกรายงาน: reportedAccountKind = guest · reportedUserId ตรง', seen(g2.id)?.reportedAccountKind === 'guest' && String(seen(g2.id)?.reportedUserId) === String(GV.id));
    const gvRows = rowsFor(await mine(), GV.id);
    check('guest ถูกรายงาน 3 ครั้งจาก 2 คน (GR ×2 · R2 ×1): total 3 · distinct 2', gvRows.length === 3 && gvRows.every((r) => r.reportedTotal === 3 && r.reportedDistinctReporters === 2), JSON.stringify(gvRows.map((r) => [r.reportedTotal, r.reportedDistinctReporters])));
    const grRows = (await mine()).filter((r) => String(r.reporterUserId) === String(GR.id));
    check('รายงานทั้งหมดที่ guest ส่ง (2 แถว) ปรากฏในหน้าและยังไม่ถูกตรวจอัตโนมัติ (MD-6)', grRows.length === 2 && grRows.every((r) => r.reviewedAt === null));

    // ── 6) ปิดบัญชี → socket หลุดทันที ──
    section('6. ปิดบัญชีจากหน้ารายงาน → socket หลุดทันที · บัญชีอื่นไม่หลุด (TP-2406 ข้อ 4 · MA-16)');
    const sockGV = await connect(GV.token);
    const sockW = await connect(signAuthToken(W)); // negative control: บัญชีอื่นที่ไม่ถูกปิด
    const sockT2 = await connect(signAuthToken(T)); // T ถูกรายงานเยอะแต่ไม่ถูกปิด — รายงานไม่ปิดอัตโนมัติ (MD-6)
    const off = await call('POST', `/api/reports/users/${GV.id}/active`, { headers: KEY, body: { active: false } });
    check('POST …/active {active:false} → 200 isActive=false', off.status === 200 && off.body?.isActive === false, JSON.stringify(off));
    check('socket ของ guest ที่ถูกปิดหลุดทันที (≤ 2 วินาที ไม่ใช่รอหลุดเอง)', await waitGone(sockGV));
    await sleep(150);
    check('negative control: socket ของบัญชีอื่น (W · T) ไม่หลุด — ถูกรายงานหลายครั้งก็ไม่ถูกปิดเอง', sockW.connected === true && sockT2.connected === true);
    const after = rowsFor(await mine(), GV.id);
    check('หน้ารายงานเห็น reportedIsActive = false ทุกแถวของบัญชีนั้น (และตัวเลขเท่าเดิม 3/2)', after.length === 3 && after.every((r) => r.reportedIsActive === false && r.reportedTotal === 3 && r.reportedDistinctReporters === 2), JSON.stringify(after.map((r) => r.reportedIsActive)));
    const rejoin = await new Promise((resolve) => {
      const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token: GV.token } });
      s.on('connect', () => { sockets.push(s); resolve('connected'); });
      s.on('connect_error', (e) => { s.close(); resolve(e.message); });
    });
    check('token เดิมของบัญชีที่ปิดต่อ socket ใหม่ไม่ได้', rejoin === 'unauthorized', rejoin);
    const on = await call('POST', `/api/reports/users/${GV.id}/active`, { headers: KEY, body: { active: true } });
    const afterOn = rowsFor(await mine(), GV.id);
    check('เปิดบัญชีกลับ → 200 · หน้าเห็น reportedIsActive = true · ไม่ตัด socket ของคนอื่น', on.status === 200 && on.body?.isActive === true && afterOn.every((r) => r.reportedIsActive === true) && sockW.connected === true);
    const ghost = await call('POST', '/api/reports/users/999999999999/active', { headers: KEY, body: { active: false } });
    check('ปิดบัญชีที่ไม่มี → 404', ghost.status === 404, String(ghost.status));

    // ── 7) MD-14 · GA-14 ──
    section('7. MD-14 · GA-14 — ตามสายการรวม (guest → สมาชิก) · ฟิลด์เดิมไม่หาย');
    // จำลองผลของ mergeGuestIntoMember ด้วย SQL (ตัวรวมจริงทดสอบใน guest-upgrade.test.js): guest ปิด + ชี้ merged_into_user_id
    const markMerged = (g, m) => query('UPDATE users SET merged_into_user_id = $2, is_active = false, guest_device_hash = NULL WHERE id = $1', [g.id, m.id]);
    const M = await makeMember('m14');
    const G = await makeGuest();
    const RG = await makeGuest();  // guest ผู้รายงาน ที่ถูกรวมเข้า RM
    const RM = await makeMember('rm14');
    await markMerged(G, M); await markMerged(RG, RM);
    await report({ by: R1, target: G }); await report({ by: R1, target: G }); await report({ by: R3, target: G });
    await report({ by: R2, target: M });
    await report({ by: RG, target: M }); await report({ by: RM, target: M }); // RG กับ RM เป็นคนเดียวกัน
    const m14 = await mine();
    const gRows14 = rowsFor(m14, G.id), mRows14 = rowsFor(m14, M.id);
    check('แถวที่ถูกรายงานเป็น guest ที่รวมแล้ว (3 แถว): reportedUserId ยังเป็น guest เดิม · reportedAccountId = สมาชิกปัจจุบัน · reportedViaMergedGuest = true',
      gRows14.length === 3 && gRows14.every((r) => String(r.reportedUserId) === String(G.id) && String(r.reportedAccountId) === String(M.id) && r.reportedViaMergedGuest === true), JSON.stringify(gRows14.map((r) => [r.reportedUserId, r.reportedAccountId, r.reportedViaMergedGuest])));
    check('แถวที่ถูกรายงานเป็นสมาชิกตรง ๆ (3 แถว): reportedAccountId = ตัวเอง · reportedViaMergedGuest = false',
      mRows14.length === 3 && mRows14.every((r) => String(r.reportedAccountId) === String(M.id) && r.reportedViaMergedGuest === false), JSON.stringify(mRows14.map((r) => [r.reportedAccountId, r.reportedViaMergedGuest])));
    check('ข้อมูลตัวคนมาจากบัญชีปัจจุบัน (สมาชิก · เปิดอยู่ · ชื่อสมาชิก) ทั้งแถว guest และแถวสมาชิก — ไม่ใช่ guest ที่ปิดไปแล้ว',
      [...gRows14, ...mRows14].every((r) => r.reportedAccountKind === 'member' && r.reportedIsActive === true && r.reportedCurrentName === M.public_name), JSON.stringify(gRows14[0]));
    check('reportedTotal = 6 ทุกแถว (guest ×3 + สมาชิก ×3 รวมกัน)', [...gRows14, ...mRows14].every((r) => r.reportedTotal === 6), JSON.stringify([...gRows14, ...mRows14].map((r) => r.reportedTotal)));
    check('reportedDistinctReporters = 4 (R1 · R3 · R2 · RM) — RG ที่รวมเข้า RM นับเป็นคนเดียวกับ RM', [...gRows14, ...mRows14].every((r) => r.reportedDistinctReporters === 4), JSON.stringify([...gRows14, ...mRows14].map((r) => r.reportedDistinctReporters)));
    check('ฟิลด์เดิมที่หน้าแอดมินใช้ยังอยู่ครบในแถว guest ที่รวมแล้ว (id · reporterUserId · reportedPid · reportedName · roomCode · contextText · createdAt · reviewedAt · reviewedNote · 5 ช่อง MD-13)',
      ['id', 'reporterUserId', 'reporterPid', 'reportedUserId', 'reportedPid', 'reportedName', 'roomCode', 'contextText', 'createdAt', 'reviewedAt', 'reviewedNote', ...NULL_FIELDS].every((f) => f in gRows14[0]));
    const orphan14 = (await mine()).filter((r) => r.reportedUserId === null);
    check('แถวไม่มี reportedUserId: reportedAccountId และ reportedViaMergedGuest เป็น null (MD-13 · ไม่ใช่ 0/false)',
      orphan14.length > 0 && orphan14.every((r) => r.reportedAccountId === null && r.reportedViaMergedGuest === null), JSON.stringify(orphan14.map((r) => [r.reportedAccountId, r.reportedViaMergedGuest])));
    check('บัญชีอื่นไม่ปนตัวเลข: T ยัง total 8 · distinct 4 หลังมีการรวมของคนอื่น', rowsFor(m14, T.id).every((r) => r.reportedTotal === 8 && r.reportedDistinctReporters === 4));
    // chain depth > 1 (ข้อมูลผิด): ไม่ตามต่อ — ใช้ชั้นแรก
    const G2 = await makeGuest();
    await markMerged(G2, G); // G2 → G → M (ลึก 2 ชั้น)
    await report({ by: R1, target: G2 });
    const g2Row = rowsFor(await mine(), G2.id)[0];
    check('สายลึกเกิน 1 ชั้น: reportedAccountId = ชั้นแรก (G) ไม่ตามไป M', g2Row && String(g2Row.reportedAccountId) === String(G.id), JSON.stringify(g2Row));

    // ปิด/เปิดตามบัญชีปัจจุบัน
    const sockM = await connect(signAuthToken(M));
    const before14 = (await query('SELECT is_active, token_version FROM users WHERE id = $1', [G.id])).rows[0];
    const off14 = await call('POST', `/api/reports/users/${G.id}/active`, { headers: KEY, body: { active: false } });
    check('POST /users/<guest ที่รวมแล้ว>/active {false} → 200 · id = สมาชิก · requestedId = guest · isActive=false',
      off14.status === 200 && String(off14.body?.id) === String(M.id) && String(off14.body?.requestedId) === String(G.id) && off14.body?.isActive === false && off14.body?.publicName === M.public_name, JSON.stringify(off14.body));
    check('สมาชิกปลายทางถูกปิดจริง (is_active=false) · socket หลุดทันที', (await query('SELECT is_active FROM users WHERE id = $1', [M.id])).rows[0].is_active === false && await waitGone(sockM));
    const gAfter = (await query('SELECT is_active, token_version, merged_into_user_id FROM users WHERE id = $1', [G.id])).rows[0];
    check('แถว guest ที่รวมแล้วไม่ถูกแตะ (is_active · token_version เท่าเดิม · ยังชี้สมาชิก)', gAfter.is_active === before14.is_active && gAfter.token_version === before14.token_version && String(gAfter.merged_into_user_id) === String(M.id), JSON.stringify(gAfter));
    const offRows = rowsFor(await mine(), G.id);
    check('หน้ารายงานเห็น reportedIsActive = false ทั้งแถว guest และแถวสมาชิก', offRows.length === 3 && offRows.every((r) => r.reportedIsActive === false) && rowsFor(await mine(), M.id).every((r) => r.reportedIsActive === false));
    const on14 = await call('POST', `/api/reports/users/${G.id}/active`, { headers: KEY, body: { active: true } });
    const gAfterOn = (await query('SELECT is_active FROM users WHERE id = $1', [G.id])).rows[0];
    check('เปิดกลับผ่านแถว guest → สมาชิกเปิด · แถว guest ยังปิดอยู่ (ไม่ถูกปลุก)', on14.status === 200 && String(on14.body?.id) === String(M.id) && on14.body?.isActive === true && (await query('SELECT is_active FROM users WHERE id = $1', [M.id])).rows[0].is_active === true && gAfterOn.is_active === false, JSON.stringify(on14.body));
    const direct = await call('POST', `/api/reports/users/${M.id}/active`, { headers: KEY, body: { active: true } });
    check('ส่ง id สมาชิกตรง ๆ → id = requestedId = สมาชิก (ไม่ตามต่อ)', direct.status === 200 && String(direct.body?.id) === String(M.id) && String(direct.body?.requestedId) === String(M.id), JSON.stringify(direct.body));
    const viaDeep = await call('POST', `/api/reports/users/${G2.id}/active`, { headers: KEY, body: { active: true } });
    check('สายลึกเกิน 1 ชั้น: ปิด/เปิดที่ชั้นแรก (G) ไม่ตามไป M', viaDeep.status === 200 && String(viaDeep.body?.id) === String(G.id) && String(viaDeep.body?.requestedId) === String(G2.id), JSON.stringify(viaDeep.body));
    await query('UPDATE users SET is_active = false WHERE id = $1', [G.id]); // คืนสภาพ (G ปิดอยู่ตั้งแต่รวม)
    const ghost14 = await call('POST', '/api/reports/users/999999999998/active', { headers: KEY, body: { active: true } });
    check('id ที่ไม่มี → 404 (ยังเหมือนเดิม)', ghost14.status === 404, String(ghost14.status));
    // จำกัดจำนวน: limit ผิดรูปไม่ทำให้ 500 (#109)
    for (const q of ['limit=1.5', 'limit[toString]=1', 'limit[]=5&limit[]=6', 'limit=abc', 'limit=0', 'limit=-3', 'limit=1e9']) {
      const r = await call('GET', `/api/reports?${q}`, { headers: KEY });
      check(`GET /api/reports?${q} → 200 (ไม่ใช่ 500) มี reports เป็นอาร์เรย์`, r.status === 200 && Array.isArray(r.body?.reports), `${r.status} ${r.text.slice(0, 80)}`);
    }
    const lim = await call('GET', '/api/reports?status=all&limit=2', { headers: KEY });
    check('limit=2 ยังใช้ได้จริง (ไม่เกิน 2 แถว)', lim.status === 200 && lim.body.reports.length <= 2 && lim.body.reports.length > 0);
  } catch (e) {
    fail++;
    console.log('  FAIL ข้อผิดพลาดที่ไม่คาดคิด ::', e && e.stack ? e.stack : e);
  } finally {
    try { await cleanup(); } catch (e) { fail++; console.log('  FAIL cleanup ::', e.message); }
    server.close();
    await closePool();
  }
  console.log(`\nผล: ผ่าน ${pass} · ไม่ผ่าน ${fail}`);
  process.exit(fail === 0 ? 0 : 1);
})();
