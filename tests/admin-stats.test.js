// dashboard จำนวนคนเล่น — GET /api/admin/stats (T-2412 · TP-2412 · design.md §3.18 AS-1…AS-6 · Q-33 · Q-28 (ก))
//
// ต้องมี Postgres จริง · รันได้ทั้ง RELEASE_MODE=full และ beta (run.js รันให้ทั้งสองโหมด — AS-1 เมานต์ไม่ขึ้นกับ features)
// ข้อมูลทดสอบขึ้นต้นด้วย qa-ast-<สุ่ม> และล้างตัวเองตอนจบ · ไม่แก้/ไม่ลบแถวเดิมของฐาน — ทุกตัวเลขเทียบเป็น "ส่วนต่างจากก่อนใส่ข้อมูล"
//
// หลักของไฟล์นี้: **ห้ามคำนวณคำตอบด้วยนิพจน์เดียวกับโค้ด** (เช่น SQL AT TIME ZONE / merged_into_user_id IS NULL) — เทสต์ที่ทำแบบนั้นผ่านต่อให้โค้ดผิดนิยาม
//   · วันไทยคำนวณใน JS ด้วย +07:00 ตายตัว (ไทยไม่มี DST) · ข้อมูลตั้ง created_at ที่เวลาคงที่ข้ามเที่ยงคืนไทย แล้วเทียบตัวเลขจริงที่ตอบกลับ
//   · mutation ที่ไฟล์นี้ต้องจับได้: (ก) ตัดวันด้วย UTC แทน Asia/Bangkok (ข) นับบัญชีที่ถูกรวม (ค) playersInRooms = 0 เสมอ
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full';
process.env.GAME_MODE_WHOAMI = 'on'; // ชุดนี้สร้างห้อง whoami ผ่าน socket ทั้งใน beta และ full — beta + auto ปิดโหมดนี้ (RM-18)

const http = require('http');
const { isDeepStrictEqual } = require('util');
const ROOT = require('path').join(__dirname, '..');
const { io: ioClient } = require('socket.io-client');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const { env } = require(ROOT + '/server/src/config/env');
const { releaseMode } = require(ROOT + '/server/src/config/features');
const gameRepository = require(ROOT + '/server/src/db/repositories/gameRepository');
const Room = require(ROOT + '/server/src/game/Room');
const { quizMode, whoamiMode } = require(ROOT + '/server/src/game/modes');

const beta = releaseMode === 'beta';
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const rid = Math.random().toString(36).slice(2, 8);
const P = `qa-ast-${rid}`;
const createdUserIds = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!env.adminKey) env.adminKey = ['changeme', 'test', 'admin', rid, 'x'.repeat(12)].join('-'); // ค่าทดสอบสร้างตอนรัน ไม่ใช่ความลับจริง
const KEY = { 'x-admin-key': env.adminKey };

// ── วันปฏิทินไทยใน JS ล้วน (UTC+7 ตายตัว) ──
const BKK_MS = 7 * 3600 * 1000;
const DAY_MS = 86400 * 1000;
const dayOf = (ms) => new Date(ms + BKK_MS).toISOString().slice(0, 10);
const midnightOf = (day) => Date.parse(`${day}T00:00:00Z`) - BKK_MS; // เวลาจริง ณ 00:00:00 ไทยของวันนั้น
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const iso = (ms) => new Date(ms).toISOString();

async function cleanup() {
  await query('DELETE FROM games WHERE room_code LIKE $1', [`${P}%`]);
  if (createdUserIds.length > 0) {
    await query('DELETE FROM coin_transactions WHERE user_id = ANY($1::bigint[])', [createdUserIds]);
    await query('DELETE FROM users WHERE id = ANY($1::bigint[])', [createdUserIds]); // user_frames ฯลฯ ลบตามด้วย CASCADE
  }
}

// ภาพรวมของทุกตารางใน public: จำนวนแถว + md5 ของเนื้อหาทุกแถว — เทียบก่อน/หลังเรียก API
async function fingerprint() {
  const tables = (await query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename")).rows.map((r) => r.tablename);
  const out = {};
  for (const t of tables) {
    const r = (await query(`SELECT count(*)::int AS n, md5(coalesce(string_agg(x::text, '|' ORDER BY x::text), '')) AS h FROM "${t}" x`)).rows[0];
    out[t] = `${r.n}:${r.h}`;
  }
  return out;
}
const diffTables = (a, b) => Object.keys(a).filter((t) => a[t] !== b[t]).join(', ');

function race(sock, events, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const hs = [];
    const t = setTimeout(() => { off(); resolve({ event: '__timeout' }); }, timeoutMs);
    const off = () => hs.forEach(([e, h]) => sock.off(e, h));
    for (const e of events) {
      const h = (payload) => { clearTimeout(t); off(); resolve({ event: e, payload }); };
      hs.push([e, h]); sock.on(e, h);
    }
  });
}

(async () => {
  const server = http.createServer(createApp());
  createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const raw = async (method, p, headers = KEY) => {
    const res = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'content-type': 'application/json', ...headers } });
    const text = await res.text();
    let body = null;
    try { body = JSON.parse(text); } catch (_) { /* ไม่ใช่ JSON */ }
    return { status: res.status, body, text };
  };
  const stats = async (days = 7) => (await raw('GET', `/api/admin/stats?days=${days}`)).body;
  const socks = [];
  const open = (token) => new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${port}`, { transports: ['websocket'], reconnection: false, auth: { token } });
    socks.push(s);
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
  const newMember = async (tag) => {
    const u = await authService.loginWithGoogle({ googleId: `${P}-${tag}`, email: `${P}-${tag}@example.test`, displayName: `QA ast ${tag}` });
    createdUserIds.push(u.id);
    return u;
  };
  const insertUser = async (kind, tag, atMs, { active = true, mergedInto = null } = {}) => {
    const sql = kind === 'guest'
      ? "INSERT INTO users (account_kind, guest_device_hash, public_name, is_active, created_at, merged_into_user_id) VALUES ('guest', $1, $2, $3, $4, $5) RETURNING id"
      : "INSERT INTO users (account_kind, google_id, email, display_name, public_name, is_active, created_at, merged_into_user_id) VALUES ('member', $1, $1 || '@example.test', $1, $2, $3, $4, $5) RETURNING id";
    const r = await query(sql, [`${P}-${tag}`, `${P}-${tag}`, active, iso(atMs), mergedInto]);
    createdUserIds.push(r.rows[0].id);
    return r.rows[0].id;
  };
  const insertGame = (room, atMs) => query('INSERT INTO games (room_code, created_at) VALUES ($1, $2)', [`${P}-${room}`, iso(atMs)]);

  try {
    // ── 1) ด่านสิทธิ์ (AS-1 · MA-11) ──
    console.log(`\n[1] ด่านสิทธิ์ของ GET /api/admin/stats · content-summary (โหมด ${releaseMode})`);
    const guestRow = (await query("INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id", [`${P}-gh`])).rows[0];
    createdUserIds.push(guestRow.id);
    const guestToken = signAuthToken(await authService.resolveUserFromClaims({ sub: String(guestRow.id), tv: 0 }));
    const memberA = await newMember('a');
    const memberToken = signAuthToken(memberA);
    const denies = {};
    for (const route of ['/api/admin/stats', '/api/admin/content-summary']) {
      denies[`${route} ไม่มีคีย์`] = (await raw('GET', route, {})).status;
      denies[`${route} คีย์ผิด`] = (await raw('GET', route, { 'x-admin-key': 'changeme-wrong' })).status;
      denies[`${route} Bearer สมาชิก`] = (await raw('GET', route, { authorization: `Bearer ${memberToken}` })).status;
      denies[`${route} Bearer guest`] = (await raw('GET', route, { authorization: `Bearer ${guestToken}` })).status;
    }
    check('ไม่มีคีย์ · คีย์ผิด · Bearer สมาชิก · Bearer guest → 401 ทั้ง stats และ content-summary (8 เคส)', Object.values(denies).length === 8 && Object.values(denies).every((s) => s === 401), JSON.stringify(denies));
    check('ADMIN_KEY ถูกต้อง → 200 (ไม่ต้องมี Bearer) · Bearer สมาชิก + คีย์ถูกก็ผ่านด้วยคีย์ (ไม่ผสมสองระบบ)', (await raw('GET', '/api/admin/stats')).status === 200 && (await raw('GET', '/api/admin/stats', { ...KEY, authorization: `Bearer ${memberToken}` })).status === 200);

    // ── 2) ตัดวัน Asia/Bangkok · นิยามบัญชี (AS-2 ข้อ 4–6) ด้วยเวลาคงที่ข้ามเที่ยงคืนไทย ──
    console.log('\n[2] วันไทยข้ามเที่ยงคืน · guest/สมาชิก · บัญชีปิด · บัญชีที่ถูกรวม · เกม/ห้องรายวัน');
    // ไม่เริ่มวัดใกล้เที่ยงคืนไทย — วันที่ใช้คำนวณคำตอบที่คาดไว้ต้องไม่ขยับระหว่างทาง
    const secsToMidnight = 86400 - (((Date.now() + BKK_MS) / 1000) % 86400);
    if (secsToMidnight < 60) await sleep((secsToMidnight + 2) * 1000);
    const T = dayOf(Date.now());
    const labels = [6, 5, 4, 3, 2, 1, 0].map((i) => addDays(T, -i));
    const [dT4, dT3, dT2] = [addDays(T, -4), addDays(T, -3), addDays(T, -2)];
    const base = await stats(7);
    check('days=7 → วันที่ในกราฟเป็นวันปฏิทินไทย 7 วันเรียงเก่า→ใหม่ จบที่วันนี้ (คำนวณใน JS ไม่ใช่ SQL) · timezone = Asia/Bangkok',
      isDeepStrictEqual(base.newAccountsPerDay.map((d) => d.day), labels) && isDeepStrictEqual(base.gamesPerDay.map((d) => d.day), labels) && base.timezone === 'Asia/Bangkok' && base.days === 7,
      JSON.stringify([base.newAccountsPerDay.map((d) => d.day), labels]));

    const at = (day, s) => midnightOf(day) + s * 1000; // เวลาจริง ณ วินาทีที่ s ของวันไทย `day`
    // บัญชี — ที่ 00:00:00 และ 06:59:59 ของวันไทย เวลา UTC ยังเป็น "เมื่อวาน" · ที่ 23:59:59 ไทย UTC เป็นวันเดียวกัน
    await insertUser('guest', 'a', at(dT3, 0)); // วัน T-3 ต้นวัน
    const uB = await insertUser('member', 'b', at(dT3, 6 * 3600 + 59 * 60 + 59)); // วัน T-3 06:59:59
    await insertUser('guest', 'c', at(dT3, 86399)); // วัน T-3 23:59:59
    await insertUser('member', 'd', at(dT3, -1)); // วัน T-4 23:59:59
    await insertUser('guest', 'e', at(dT2, 0)); // วัน T-2 ต้นวัน
    await insertUser('guest', 'g', at(T, -1)); // วัน T-1 23:59:59 (อีก 1 วินาทีจะเป็นวันนี้)
    await insertUser('member', 'f', at(T, 0)); // วันนี้ 00:00:00 (UTC ยังเป็นเมื่อวาน)
    await insertUser('guest', 'x', Date.now() - 1000, { active: false }); // ถูกปิด · วันนี้ — นับรวมใน total และ deactivated
    await insertUser('member', 'm1', Date.now() - 1000, { active: false, mergedInto: uB }); // ถูกรวม (ปิดแล้ว) · วันนี้
    await insertUser('guest', 'm2', Date.now() - 1000, { mergedInto: uB }); // ถูกรวม (ยังเปิด) · วันนี้
    // เกม — ห้อง r1 เล่น 2 เกมในวัน T-3 · r2 เล่น 1 เกม T-3 + 1 เกม T-4 · r3 เล่นเกมวันนี้ 00:00:00 + เกมวัน T-1 23:59:59
    await insertGame('r1', at(dT3, 0));
    await insertGame('r1', at(dT3, 6 * 3600 + 59 * 60 + 59));
    await insertGame('r2', at(dT3, 86399));
    await insertGame('r2', at(dT3, -1));
    await insertGame('r3', at(T, 0));
    await insertGame('r3', at(T, -1));

    const aft = await stats(7);
    const deltaOf = (key, fields) => aft[key].map((row, i) => Object.fromEntries(fields.map((f) => [f, row[f] - base[key][i][f]])));
    const zero = { members: 0, guests: 0 };
    const expectedAccounts = [zero, zero, { members: 1, guests: 0 }, { members: 1, guests: 2 }, { members: 0, guests: 1 }, { members: 0, guests: 1 }, { members: 1, guests: 1 }];
    check(`newAccountsPerDay: ส่วนต่างรายวัน (${dT4}…${T}) ตรงตัวเลขที่ตั้งไว้ — T-4 สมาชิก 1 · T-3 สมาชิก 1 guest 2 · T-2 guest 1 · T-1 guest 1 · วันนี้ สมาชิก 1 guest 1 · บัญชีที่ถูกรวมไม่ขึ้น`,
      isDeepStrictEqual(deltaOf('newAccountsPerDay', ['members', 'guests']), expectedAccounts), JSON.stringify(deltaOf('newAccountsPerDay', ['members', 'guests'])));
    const g0 = { games: 0, rooms: 0 };
    const expectedGames = [g0, g0, { games: 1, rooms: 1 }, { games: 3, rooms: 2 }, g0, { games: 1, rooms: 1 }, { games: 1, rooms: 1 }];
    check('gamesPerDay: ส่วนต่างรายวัน — T-4 1 เกม/1 ห้อง · T-3 3 เกม/2 ห้อง (r1 สองเกมนับห้องเดียว) · T-1 1/1 · วันนี้ 1/1 (เกม 00:00:00 ไทยเป็นของวันนี้)',
      isDeepStrictEqual(deltaOf('gamesPerDay', ['games', 'rooms']), expectedGames), JSON.stringify(deltaOf('gamesPerDay', ['games', 'rooms'])));
    const dAcc = Object.fromEntries(['total', 'members', 'guests', 'deactivated', 'newToday'].map((k) => [k, aft.accounts[k] - base.accounts[k]]));
    check('accounts: total +8 · สมาชิก +3 · guest +5 · deactivated +1 · newToday +2 (บัญชี 00:00:00 ไทย + บัญชีที่ปิด) — บัญชีที่ถูกรวม 2 บัญชี (ทั้งที่ปิดและที่ยังเปิด) ไม่ถูกนับในทุกช่อง',
      isDeepStrictEqual(dAcc, { total: 8, members: 3, guests: 5, deactivated: 1, newToday: 2 }), JSON.stringify(dAcc));
    check('accounts.members + guests = total · deactivated ≤ total', aft.accounts.members + aft.accounts.guests === aft.accounts.total && aft.accounts.deactivated <= aft.accounts.total);
    const dGames = { total: aft.games.total - base.games.total, today: aft.games.today - base.games.today };
    check('games: total +6 · today +1 (เกม 23:59:59 ไทยของเมื่อวานไม่ใช่วันนี้)', isDeepStrictEqual(dGames, { total: 6, today: 1 }), JSON.stringify(dGames));

    // ── 3) เรียกแล้วไม่เขียน (TP-2412 ข้อ 2 · AS-1 · AS-5) ──
    console.log('\n[3] เรียกแล้วไม่เขียนข้อมูล');
    const f0 = await fingerprint();
    for (const d of [1, 7, 30, 365, 30]) await stats(d);
    for (let i = 0; i < 3; i++) await raw('GET', '/api/admin/content-summary');
    await raw('GET', '/api/admin/stats?days=0'); // ขอผิดรูปก็ไม่เขียน
    const f1 = await fingerprint();
    check(`เรียก stats 5 ครั้ง (days ต่างกัน) + content-summary 3 ครั้ง + ขอผิดรูป 1 ครั้ง → จำนวนแถวและเนื้อหาทุกตารางเท่าเดิม (${Object.keys(f0).length} ตาราง)`, Object.keys(f0).length > 10 && diffTables(f0, f1) === '', diffTables(f0, f1));
    await insertGame('ctl', Date.now());
    check('ตัวควบคุม: ถ้ามีแถวใหม่เกิดขึ้น ตัวตรวจนี้เห็น (กันตัวตรวจที่ผ่านเสมอ)', diffTables(f1, await fingerprint()) === 'games');

    // ── 4) รูปของ response (AS-3 · AS-4) ──
    console.log('\n[4] รูปของ response — ไม่มี DAU/แยกโหมด · ตัวเลขรวมเท่านั้น');
    const shape = (await raw('GET', '/api/admin/stats?days=3')).body;
    const keys = (o) => Object.keys(o).sort();
    check('คีย์ชั้นบนตรงสัญญาเป๊ะ', isDeepStrictEqual(keys(shape), ['accounts', 'days', 'games', 'gamesPerDay', 'generatedAt', 'live', 'metrics', 'newAccountsPerDay', 'reports', 'timezone']), keys(shape).join());
    check('reports = {overdue} — จำนวนรายงานค้างเกิน 3 วัน (PP-4)', isDeepStrictEqual(keys(shape.reports), ['overdue']));
    check('accounts = {deactivated,guests,members,newToday,total} · games = {today,total} (ไม่มีแยกโหมด) · แถวรายวันมีแค่ {day,members,guests} / {day,games,rooms}',
      isDeepStrictEqual(keys(shape.accounts), ['deactivated', 'guests', 'members', 'newToday', 'total']) && isDeepStrictEqual(keys(shape.games), ['today', 'total'])
      && shape.newAccountsPerDay.length === 3 && shape.newAccountsPerDay.every((r) => isDeepStrictEqual(keys(r), ['day', 'guests', 'members']))
      && shape.gamesPerDay.length === 3 && shape.gamesPerDay.every((r) => isDeepStrictEqual(keys(r), ['day', 'games', 'rooms'])));
    check('live = {onlineAccounts,onlineSockets,playersInRooms,rooms} · rooms = {byMode,inGame,lobby,total}', isDeepStrictEqual(keys(shape.live), ['onlineAccounts', 'onlineSockets', 'playersInRooms', 'rooms']) && isDeepStrictEqual(keys(shape.live.rooms), ['byMode', 'inGame', 'lobby', 'total']));
    const allKeys = [];
    const walk = (o, skip) => { for (const [k, v] of Object.entries(o)) { if (skip === k) continue; allKeys.push(k); if (v && typeof v === 'object') walk(v, null); } };
    walk(shape, 'metrics'); // คำนิยามใน metrics เป็นข้อความอธิบาย ไม่ใช่ข้อมูล
    check('ไม่มีคีย์แบบ DAU / ผู้เล่นรายวัน / ผู้เล่นไม่ซ้ำ ที่ใดเลยของ response · games ไม่แยกโหมด', !allKeys.some((k) => /dau|daily|unique|activePlayers|activeUsers/i.test(k)) && !('byMode' in shape.games) && !('byMode' in shape.gamesPerDay[0]), allKeys.join());
    check('metrics มีคำนิยามภาษาไทยของทุกตัวเลข (ไม่ว่าง)', Object.keys(shape.metrics).length >= 10 && Object.values(shape.metrics).every((v) => typeof v === 'string' && /[ก-๙]/.test(v)));
    const data = JSON.stringify({ ...shape, metrics: undefined }); // metrics เป็นคำอธิบาย ไม่ใช่ข้อมูล
    check('ไม่มีข้อมูลรายผู้เล่น: ไม่มีอีเมล · ชื่อ · id · pid · รหัสห้อง ของข้อมูลทดสอบที่ใส่ไว้ และไม่มีคีย์ที่ชี้ตัวบุคคล',
      !data.includes(P) && !data.includes('@') && !allKeys.some((k) => /email|name|pid|roomCode|userId|^id$/i.test(k)), data.slice(0, 200));

    // ── 5) ตัวเลข "ตอนนี้" กับห้องจริงในทะเบียน (AS-2 ข้อ 1–3 · AS-5) ──
    console.log('\n[5] ออนไลน์ · คนอยู่ในห้อง · ห้องแยกโหมด — ห้องจริงผ่าน socket');
    const live0 = (await stats(1)).live;
    const memberB = await newMember('b');
    const memberC = await newMember('c');
    const sA = await open(memberToken);
    const sA2 = await open(memberToken); // บัญชีเดียวกัน อีกเครื่องหนึ่ง
    const sG = await open(guestToken);
    const sB = await open(signAuthToken(memberB));
    const sC = await open(signAuthToken(memberC));
    await sleep(200);
    const live1 = (await stats(1)).live;
    check('socket 5 ตัวจาก 4 บัญชี (สมาชิก 3 · guest 1 · บัญชีหนึ่งต่อสองเครื่อง) → onlineSockets +5 · onlineAccounts +4',
      live1.onlineSockets - live0.onlineSockets === 5 && live1.onlineAccounts - live0.onlineAccounts === 4, JSON.stringify([live0, live1]));
    check('ยังไม่มีใครสร้างห้อง → ห้อง/คนอยู่ในห้องไม่ขยับ', isDeepStrictEqual(live1.rooms, live0.rooms) && live1.playersInRooms === live0.playersInRooms);

    const createRoom = async (sock, mode, tag) => {
      sock.emit('createRoom', { pid: `${P}-pid-${tag}`, mode, clueRounds: 1 });
      const r = await race(sock, ['roomCreated', 'gameError']);
      return r.event === 'roomCreated' ? r.payload.code : null;
    };
    const codeBs = await createRoom(sA, 'blacksheep', 'a');
    const codeQz = await createRoom(sG, 'quiz', 'g');
    const codeWh = await createRoom(sB, 'whoami', 'b');
    check('สร้างห้องจริงได้ครบ 3 โหมด (ผ่าน socket createRoom)', Boolean(codeBs && codeQz && codeWh));
    const live2 = (await stats(1)).live;
    const dBy = (mode) => (live2.rooms.byMode[mode] || 0) - (live0.rooms.byMode[mode] || 0);
    check('ห้อง 3 ห้องในทะเบียน: rooms.total +3 · lobby +3 · inGame +0 · byMode แกะดำ +1 · quiz +1 · whoami +1',
      live2.rooms.total - live0.rooms.total === 3 && live2.rooms.lobby - live0.rooms.lobby === 3 && live2.rooms.inGame === live0.rooms.inGame && dBy('blacksheep') === 1 && dBy('quiz') === 1 && dBy('whoami') === 1, JSON.stringify([live0.rooms, live2.rooms]));
    check('playersInRooms +3 (หัวห้อง 3 คนที่ต่อ socket อยู่) — ไม่ใช่ 0 · ไม่นับ socket ที่ไม่ได้อยู่ในห้อง', live2.playersInRooms - live0.playersInRooms === 3, JSON.stringify([live0.playersInRooms, live2.playersInRooms]));

    sC.emit('joinRoom', { code: codeQz, pid: `${P}-pid-c` });
    const joined = await race(sC, ['roomJoined', 'gameError']);
    const live3 = (await stats(1)).live;
    check('คนที่ 4 เข้าห้อง quiz → playersInRooms +4 · จำนวนห้อง/โหมดเท่าเดิม', joined.event === 'roomJoined' && live3.playersInRooms - live0.playersInRooms === 4 && live3.rooms.total === live2.rooms.total && isDeepStrictEqual(live3.rooms.byMode, live2.rooms.byMode), JSON.stringify([joined.event, live3]));
    check('ตัวเลขถูกที่ response ของ API จริง ไม่รั่วรหัสห้อง/pid ออกมา', ![codeBs, codeQz, codeWh, `${P}-pid`].some((s) => JSON.stringify(live3).includes(s)));
    sC.close();
    await sleep(300);
    const live4 = (await stats(1)).live;
    check('คนที่ 4 หลุดการเชื่อมต่อ → playersInRooms กลับเป็น +3 · onlineSockets +4 · onlineAccounts +3 (ไม่นับคนที่หลุดรอกลับ)',
      live4.playersInRooms - live0.playersInRooms === 3 && live4.onlineSockets - live0.onlineSockets === 4 && live4.onlineAccounts - live0.onlineAccounts === 3, JSON.stringify([live0, live4]));
    sA2.close();
    await sleep(300);
    const live5 = (await stats(1)).live;
    check('socket ที่สองของบัญชีเดียวกันหลุด → onlineSockets −1 แต่ onlineAccounts เท่าเดิม (นับบัญชีไม่ซ้ำ)', live5.onlineSockets === live4.onlineSockets - 1 && live5.onlineAccounts === live4.onlineAccounts, JSON.stringify([live4, live5]));

    // ── 6) Q-28 (ก) — beta: เล่นจบเกมแล้วไม่มีแถวสถิติ แต่ dashboard ยังนับเกมจาก games ──
    console.log(`\n[6] Q-28 (ก) — ${beta ? 'beta: เล่นจบเกมหลายเกม ไม่มีแถว season_game_results / player_season_stats ใหม่' : 'full: ข้าม (ข้อนี้ของ beta · ไม่เขียนสถิติฤดูกาลลงฐานจริง)'}`);
    if (beta) {
      const seasonRows = async () => (await query('SELECT (SELECT count(*) FROM season_game_results)::int AS r, (SELECT count(*) FROM player_season_stats)::int AS s')).rows[0];
      const s0 = await seasonRows();
      const gamesBefore = (await stats(1)).games;
      const fakeRoom = (code, mode, ids) => {
        const room = new Room({ code, hostId: 'p0', hostNickname: 'p0', hostSocketId: null, hostRejoinToken: 't0', hostUserId: ids[0], hostAvatar: null, mode, initialClueRounds: 1 });
        for (let i = 1; i < ids.length; i++) room.players.set(`p${i}`, { nickname: `p${i}`, rejoinToken: `t${i}`, userId: ids[i], avatar: null });
        room.scores.set('p0', 900);
        room.scores.set('p1', 100);
        return room;
      };
      let played = 0;
      for (const [i, m] of [quizMode, whoamiMode, quizMode, whoamiMode].entries()) {
        const room = fakeRoom(`${P}-bt${i}`, m === quizMode ? 'quiz' : 'whoami', [memberA.id, memberB.id]);
        room.gameId = await gameRepository.createGame(room.code); // เหมือน startRound ของโหมดนั้น
        await m.persistOutcome(room);
        played += 1;
      }
      const s1 = await seasonRows();
      check('เล่นจบ 4 เกม (quiz ×2 · whoami ×2) ใน beta → season_game_results / player_season_stats ไม่มีแถวใหม่', played === 4 && isDeepStrictEqual(s0, s1), JSON.stringify([s0, s1]));
      const gamesAfter = (await stats(1)).games;
      check('dashboard ไม่พึ่งแถวสถิติเหล่านั้น: games.total +4 · today +4 จากตาราง games', gamesAfter.total - gamesBefore.total === 4 && gamesAfter.today - gamesBefore.today === 4, JSON.stringify([gamesBefore, gamesAfter]));
    }
  } finally {
    for (const s of socks) s.close();
    server.close();
    await sleep(300);
    await cleanup();
    const left = (await query('SELECT (SELECT count(*) FROM users WHERE public_name LIKE $1 OR google_id LIKE $1 OR guest_device_hash LIKE $1) + (SELECT count(*) FROM games WHERE room_code LIKE $1) AS n', [`${P}%`])).rows[0].n;
    check('[cleanup] ลบข้อมูลทดสอบหมดแล้ว', Number(left) === 0, String(left));
    await closePool();
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน (โหมด ${releaseMode})`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await cleanup(); await closePool(); } catch (_) { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});
