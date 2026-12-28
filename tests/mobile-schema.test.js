// T-1301 · TP-1301 (design.md §2.9–§2.13 · §4.1 ขั้น 1–9 · §4.2 MR-4 MR-7 MR-14) — ไฟล์ migration 0002_mobile_app.sql
//
// ต้องมี Postgres จริง และ role ที่สร้างฐานได้ (CREATEDB — ตั้ง MIGTEST_ADMIN_URL ได้ เหมือน tests/migrate.test.js)
// **ทุกเคสใช้ฐานชั่วคราว fbs_migtest_* ที่สร้างเองแล้ว DROP ตอนจบ (แม้เคสล้ม) — ไม่แตะฐาน dev เลย** (การรัน migration กับฐานจริงเป็นด่านของคน)
// ไม่ต้องมี pg_dump (ไฟล์นี้ไม่มีขั้นที่ถอยไม่ได้ — ไม่ต้องสำรอง)
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Client } = require('pg');

const ROOT = path.join(__dirname, '..');
const { env } = require(ROOT + '/server/src/config/env');
const { migrate, getStatus, findDestructive, findTransactionControl, hasIrreversibleLabel, isProductionTarget } = require(ROOT + '/server/src/db/migrate');

const MIG_DIR = path.join(ROOT, 'server', 'src', 'db', 'migrations');
const FILE_0002 = path.join(MIG_DIR, '0002_mobile_app.sql');

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const section = (t) => console.log(`\n[${t}]`);

const rid = crypto.randomBytes(4).toString('hex');
const createdDbs = [];
const tmp = [];

function adminUrl() {
  const url = new URL(process.env.MIGTEST_ADMIN_URL || env.databaseUrl);
  url.pathname = '/postgres';
  return url;
}
function dbUrl(name) {
  const url = adminUrl();
  url.pathname = '/' + name;
  return url.toString();
}
async function adminQuery(sql) {
  const client = new Client({ connectionString: adminUrl().toString() });
  await client.connect();
  try { return await client.query(sql); } finally { await client.end(); }
}
async function createDb() {
  const name = `fbs_migtest_${rid}_m${createdDbs.length + 1}`;
  await adminQuery(`CREATE DATABASE ${name}`);
  createdDbs.push(name);
  return name;
}
async function dropAll() {
  for (const name of createdDbs.splice(0)) {
    try { await adminQuery(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); } catch (e) { console.log(`  (ลบฐานชั่วคราว ${name} ไม่สำเร็จ: ${e.message})`); }
  }
  for (const p of tmp.splice(0)) fs.rmSync(p, { recursive: true, force: true });
}
async function q(db, sql, params) {
  const client = new Client({ connectionString: dbUrl(db) });
  await client.connect();
  try { return await client.query(sql, params); } finally { await client.end(); }
}
// รัน SQL ที่ "ควรล้ม" แล้วคืน SQLSTATE (ไม่ล้ม = null)
async function errOf(db, sql, params) {
  try { await q(db, sql, params); return null; } catch (e) { return e.code || e.message; }
}
function quiet() {
  const lines = [];
  const push = (...a) => lines.push(a.join(' '));
  return { lines, info: push, warn: push, error: push, text: () => lines.join('\n') };
}
function run(db, extra = {}) {
  const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), `fbs-m13-${rid}-`));
  tmp.push(backupDir);
  return migrate({ connectionString: dbUrl(db), nodeEnv: 'development', log: quiet(), backupDir, ...extra });
}

async function main() {
  console.log('TP-1301 — 0002_mobile_app.sql ผ่าน runner');

  section('0. เงื่อนไข: ฐานชั่วคราว');
  if (isProductionTarget({ nodeEnv: 'development', databaseUrl: adminUrl().toString() })) {
    check('ฐานที่ใช้สร้างฐานชั่วคราวเป็นเครื่องตัวเองเท่านั้น', false, 'MIGTEST_ADMIN_URL / DATABASE_URL ต้องชี้ localhost');
    return;
  }
  let db;
  try {
    db = await createDb();
    check('สร้างฐานชั่วคราวได้ (role ต้องมี CREATEDB)', (await q(db, 'SELECT 1 AS ok')).rows[0].ok === 1);
  } catch (err) {
    check('สร้างฐานชั่วคราวได้ (role ต้องมี CREATEDB)', false, `${err.message} — ตั้ง MIGTEST_ADMIN_URL ให้ชี้ role ที่สร้างฐานได้`);
    return;
  }

  section('1. รูปแบบไฟล์ตาม MR-4 / MR-7 (ตรวจก่อนรัน)');
  const sql = fs.readFileSync(FILE_0002, 'utf8');
  check('ไม่มี BEGIN / COMMIT / ROLLBACK (runner คุมทรานแซกชัน)', findTransactionControl(sql).length === 0, JSON.stringify(findTransactionControl(sql)));
  check('ไม่มีคำสั่งทำลายข้อมูล (DROP TABLE/COLUMN · TRUNCATE · DELETE FROM) — จึงไม่ต้องติดป้าย irreversible', findDestructive(sql).length === 0, JSON.stringify(findDestructive(sql)));
  check('ไม่ติดป้าย -- migrate:irreversible (ไฟล์นี้ถอยกลับได้ — ขั้น 10 DROP payments เป็นไฟล์แยก T-1809)', !hasIrreversibleLabel(sql));
  check('ไม่มี DROP TABLE payments ในไฟล์นี้ (ห้ามรวมขั้น 10)', !/\bpayments\b/i.test(sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')));

  section('2. รันบนฐาน fresh: 0001_baseline → 0002_mobile_app · รอบสองไม่มีไฟล์ค้าง (TP-1301 ข้อ 1)');
  const r1 = await run(db);
  check('รอบแรก exit 0 · รัน 0001 · 0002 · 0003 · 0004 · 0005 · 0006', r1.exitCode === 0 && JSON.stringify(r1.ran) === JSON.stringify(['0001_baseline', '0002_mobile_app', '0003_event_frames', '0004_art_frames', '0005_retire_plain_coin_frames', '0006_store_compliance']), JSON.stringify([r1.exitCode, r1.ran, r1.problems]));
  const rows = (await q(db, 'SELECT id, checksum, method FROM schema_migrations ORDER BY id')).rows;
  const expectSum = crypto.createHash('sha256').update(sql.replace(new RegExp('^' + String.fromCharCode(0xfeff)), '').replace(/\r\n/g, '\n')).digest('hex');
  const row2 = rows.find((r) => r.id === '0002_mobile_app');
  check('มีแถว schema_migrations ของ 0002_mobile_app (method=run) ที่ checksum ตรงกับไฟล์', row2 && row2.method === 'run' && row2.checksum === expectSum, JSON.stringify(row2));
  const r2 = await run(db);
  check('รอบสอง exit 0 ไม่มีไฟล์ถูกรัน', r2.exitCode === 0 && r2.ran.length === 0, JSON.stringify([r2.exitCode, r2.ran]));
  const st = await getStatus({ connectionString: dbUrl(db), dir: MIG_DIR });
  check('getStatus ไม่เห็นปัญหา (ด่านบูต MR-12 ผ่าน)', st.problems.length === 0, JSON.stringify(st.problems));
  check('ไม่มีขั้น 10: ตาราง payments ยังอยู่หลังรัน', (await q(db, "SELECT to_regclass('public.payments') AS t")).rows[0].t !== null);

  section('3. users — account_kind · identity · NULL ได้ (§2.9 · TP-1301 ข้อ 2–4)');
  const cols = Object.fromEntries((await q(db, "SELECT column_name, is_nullable, column_default FROM information_schema.columns WHERE table_name='users'")).rows.map((r) => [r.column_name, r]));
  check('google_id · email · display_name เป็น NULL ได้', ['google_id', 'email', 'display_name'].every((c) => cols[c].is_nullable === 'YES'), JSON.stringify(['google_id', 'email', 'display_name'].map((c) => cols[c].is_nullable)));
  check('มีคอลัมน์ account_kind · apple_id · guest_device_hash · merged_into_user_id', ['account_kind', 'apple_id', 'guest_device_hash', 'merged_into_user_id'].every((c) => c in cols));
  check("account_kind NOT NULL DEFAULT 'member'", cols.account_kind.is_nullable === 'NO' && /'member'/.test(cols.account_kind.column_default || ''), JSON.stringify(cols.account_kind));
  check('public_name ยัง NOT NULL (guest มีชื่อ guest<เลข> เสมอ)', cols.public_name.is_nullable === 'NO');

  // แถวเดิมจากก่อน 0002 ต้องได้ 'member' และผ่าน users_identity_check — จำลองด้วยฐานที่รันแค่ 0001 แล้วใส่สมาชิกก่อนรัน 0002
  const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), `fbs-m13d-${rid}-`));
  tmp.push(dir1);
  fs.copyFileSync(path.join(MIG_DIR, '0001_baseline.sql'), path.join(dir1, '0001_baseline.sql'));
  const dbOld = await createDb();
  const rOnly1 = await run(dbOld, { dir: dir1 });
  check('ฐานที่รันแค่ 0001 สร้างได้ (จำลองฐานก่อนรอบแอป)', rOnly1.exitCode === 0 && rOnly1.ran.length === 1, JSON.stringify(rOnly1.ran));
  await q(dbOld, "INSERT INTO users (google_id, email, display_name, public_name) VALUES ('g-old', 'old@example.test', 'เก่า', 'old_member')");
  const price0 = (await q(dbOld, "SELECT price_coins FROM item_catalog WHERE code='hard_mode_pass'")).rows[0].price_coins;
  check('ก่อน 0002: hard_mode_pass ราคา 2 (ค่าของ baseline)', price0 === 2, String(price0));
  // dir เริ่มต้น = ของจริง → รันเฉพาะไฟล์ที่ค้าง · 0006 ถอยกลับไม่ได้ ฐานที่มีอยู่แล้วต้องสั่งด้วยธง
  const rBoth = await run(dbOld, { allowIrreversible: ['0006_store_compliance'] });
  check('0002 รันบนฐานที่มีสมาชิกเดิมอยู่แล้วได้ (exit 0 · รันเฉพาะไฟล์ที่ค้าง: 0002 · 0003 · 0004 · 0005 · 0006)', rBoth.exitCode === 0 && JSON.stringify(rBoth.ran) === JSON.stringify(['0002_mobile_app', '0003_event_frames', '0004_art_frames', '0005_retire_plain_coin_frames', '0006_store_compliance']), JSON.stringify([rBoth.exitCode, rBoth.ran, rBoth.problems]));
  const old = (await q(dbOld, "SELECT account_kind, google_id, guest_device_hash, apple_id FROM users WHERE public_name='old_member'")).rows[0];
  check("แถวเดิมทุกแถวได้ account_kind='member' และยังอยู่ครบ (ผ่าน users_identity_check)", old && old.account_kind === 'member' && old.google_id === 'g-old' && old.guest_device_hash === null && old.apple_id === null, JSON.stringify(old));

  const ins = (cols2, vals) => `INSERT INTO users (${cols2}) VALUES (${vals})`;
  check('member ไม่มี google_id/apple_id → ถูกปฏิเสธ (23514)', (await errOf(db, ins('account_kind, public_name', "'member', 'mem_noid_" + rid + "'"))) === '23514');
  check('member ที่มี guest_device_hash → ถูกปฏิเสธ (23514)', (await errOf(db, ins('account_kind, google_id, guest_device_hash, public_name', "'member', 'g-x1-" + rid + "', 'h-x1-" + rid + "', 'mem_hash_" + rid + "'"))) === '23514');
  check('guest ที่มี google_id → ถูกปฏิเสธ (23514)', (await errOf(db, ins('account_kind, google_id, public_name', "'guest', 'g-x2-" + rid + "', 'gst_gid_" + rid + "'"))) === '23514');
  check('guest ที่มี apple_id → ถูกปฏิเสธ (23514)', (await errOf(db, ins('account_kind, apple_id, public_name', "'guest', 'a-x3-" + rid + "', 'gst_aid_" + rid + "'"))) === '23514');
  check('account_kind นอก (guest, member) → ถูกปฏิเสธ (23514)', (await errOf(db, ins('account_kind, google_id, public_name', "'admin', 'g-x4-" + rid + "', 'adm_" + rid + "'"))) === '23514');
  check('guest ไม่มี id และมี hash ✓ · ไม่มี hash ✓ (google_id/email/display_name เป็น NULL ได้)',
    (await errOf(db, ins('account_kind, guest_device_hash, public_name', "'guest', 'h-ok1-" + rid + "', 'guest9" + rid + "'"))) === null &&
    (await errOf(db, ins('account_kind, public_name', "'guest', 'guest8" + rid + "'"))) === null);
  check('member ที่มี apple_id อย่างเดียว (ไม่มี google_id/email/display_name) ✓', (await errOf(db, ins('apple_id, public_name', "'a-ok-" + rid + "', 'apple_mem_" + rid + "'"))) === null);
  check('apple_id ซ้ำ → UNIQUE ปฏิเสธ (23505)', (await errOf(db, ins('apple_id, public_name', "'a-ok-" + rid + "', 'apple_dup_" + rid + "'"))) === '23505');
  check('guest_device_hash ซ้ำ → UNIQUE ปฏิเสธ (23505)', (await errOf(db, ins('account_kind, guest_device_hash, public_name', "'guest', 'h-ok1-" + rid + "', 'guest7" + rid + "'"))) === '23505');
  check('google_id เป็น NULL หลายแถวได้ (UNIQUE เดิมไม่ชน NULL)', (await q(db, "SELECT count(*)::int n FROM users WHERE google_id IS NULL")).rows[0].n >= 3);
  const guestId = (await q(db, "SELECT id FROM users WHERE public_name = 'guest8" + rid + "'")).rows[0].id;
  check('merged_into_user_id ชี้แถว users ได้ (FK)', (await errOf(db, 'UPDATE users SET merged_into_user_id = $1 WHERE public_name = $2', [guestId, 'guest9' + rid])) === null && (await errOf(db, 'UPDATE users SET merged_into_user_id = 999999999 WHERE public_name = $1', ['guest9' + rid])) === '23503');

  section('4. coin_transactions.reason += 4 ค่า (§2.9 ช · TP-1301 ข้อ 5)');
  const def = (await q(db, "SELECT pg_get_constraintdef(oid) d FROM pg_constraint WHERE conname='coin_transactions_reason_check'")).rows[0].d;
  const allowed = [...def.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  const OLD = ['signup_bonus', 'topup', 'ad_reward', 'room_create', 'refund', 'admin_adjust', 'frame_purchase', 'item_purchase', 'game_reward', 'match_entry'];
  const NEW = ['iap_purchase', 'iap_refund', 'merge_in', 'merge_out'];
  check('ค่าเดิมทั้ง 10 ยังอยู่ครบ (มีแถวเก่าอ้างอยู่)', OLD.every((r) => allowed.includes(r)), def);
  check('ค่าใหม่ 4 ค่า (iap_purchase · iap_refund · merge_in · merge_out)', NEW.every((r) => allowed.includes(r)) && allowed.length === 14, def);
  const owner = (await q(db, "SELECT id FROM users WHERE apple_id = 'a-ok-" + rid + "'")).rows[0].id;
  for (const r of NEW) {
    check(`แทรก reason='${r}' ได้`, (await errOf(db, 'INSERT INTO coin_transactions (user_id, amount, balance_after, reason, reference) VALUES ($1, 1, 1, $2, $3)', [owner, r, `mig-${r}-${rid}`])) === null);
  }
  check("reason นอกรายการ ('refund_all') ถูกปฏิเสธ (23514)", (await errOf(db, "INSERT INTO coin_transactions (user_id, amount, balance_after, reason) VALUES ($1, 1, 1, 'refund_all')", [owner])) === '23514');

  section('5. IAP (§2.10 · TP-1301 ข้อ 6)');
  await q(db, "INSERT INTO iap_products (product_id, coins, label_th) VALUES ('coins_test_" + rid + "', 100, 'แพ็กทดสอบ')");
  const pur = (cols2, vals) => `INSERT INTO iap_purchases (user_id, product_id, environment, purchased_at, ${cols2}) VALUES (${owner}, 'coins_test_${rid}', 'sandbox', now(), ${vals})`;
  check('ไม่มีแถว iap_products ที่ migration ใส่ให้ (แพ็ก/ราคารอ Q-1)', (await q(db, "SELECT count(*)::int n FROM iap_products WHERE product_id <> 'coins_test_" + rid + "'")).rows[0].n === 0);
  check('google ไม่มี purchase_token → ปฏิเสธ (23514)', (await errOf(db, pur('platform, store_transaction_id, coins', "'google', 'o1', 100"))) === '23514');
  check('google + purchase_token ✓', (await errOf(db, pur('platform, store_transaction_id, coins, purchase_token', "'google', 'o1', 100, 'tok-" + rid + "'"))) === null);
  check('apple ไม่ต้องมี purchase_token ✓', (await errOf(db, pur('platform, store_transaction_id, coins', "'apple', 't1', 100"))) === null);
  check('UNIQUE (platform, store_transaction_id) → 23505', (await errOf(db, pur('platform, store_transaction_id, coins', "'apple', 't1', 100"))) === '23505');
  check('purchase_token ซ้ำ → 23505 (unique index)', (await errOf(db, pur('platform, store_transaction_id, coins, purchase_token', "'google', 'o2', 100, 'tok-" + rid + "'"))) === '23505');
  check('clawback_coins + shortfall_coins > coins → 23514', (await errOf(db, pur('platform, store_transaction_id, coins, clawback_coins, shortfall_coins', "'apple', 't2', 100, 60, 50"))) === '23514');
  check('clawback + shortfall = coins พอดี ✓', (await errOf(db, pur('platform, store_transaction_id, coins, clawback_coins, shortfall_coins', "'apple', 't3', 100, 60, 40"))) === null);
  check('platform / status / environment นอกรายการ → 23514', (await errOf(db, pur('platform, store_transaction_id, coins', "'huawei', 't4', 100"))) === '23514' &&
    (await errOf(db, pur('platform, store_transaction_id, coins, status', "'apple', 't5', 100, 'pending'"))) === '23514');
  check('coins ≤ 0 ในแพ็ก → 23514', (await errOf(db, "INSERT INTO iap_products (product_id, coins, label_th) VALUES ('bad_" + rid + "', 0, 'x')")) === '23514');
  check('iap_purchases ไม่มี ON DELETE CASCADE: ลบ user ที่มีหลักฐานการซื้อไม่ได้ (23503)', (await errOf(db, 'DELETE FROM users WHERE id = $1', [owner])) === '23503');
  const notif = "INSERT INTO iap_store_notifications (platform, notification_id, notification_type, payload) VALUES ('apple', 'n1-" + rid + "', 'DID_RENEW', '{}')";
  check('iap_store_notifications: แทรกได้ · (platform, notification_id) ซ้ำ → 23505', (await errOf(db, notif)) === null && (await errOf(db, notif)) === '23505');

  section('6. SSV (§2.11 · TP-1301 ข้อ 7)');
  const ssv = (outcome) => `INSERT INTO ad_ssv_callbacks (transaction_id, signature_valid, outcome) VALUES ('tx-${rid}', true, '${outcome}')`;
  for (const o of ['credited', 'duplicate', 'invalid_signature', 'unknown_ticket', 'quota_full', 'expired']) {
    check(`outcome='${o}' แทรกได้ · transaction_id ซ้ำแทรกได้ (ไม่มี UNIQUE)`, (await errOf(db, ssv(o))) === null);
  }
  check("outcome นอก 6 ค่า ('weird') → 23514", (await errOf(db, ssv('weird'))) === '23514');
  const tk = (n, tx) => `INSERT INTO ad_reward_tickets (ticket, user_id, provider, coins, expires_at, ssv_transaction_id, ad_unit) VALUES ('tk${n}-${rid}', ${owner}, 'admob', 1, now() + interval '1 hour', ${tx}, 'unit-1')`;
  check("ad_reward_tickets ใช้ provider='admob' ได้ (ไม่มี CHECK) · ssv_transaction_id NULL ซ้ำได้", (await errOf(db, tk(1, 'NULL'))) === null && (await errOf(db, tk(2, 'NULL'))) === null);
  check('ssv_transaction_id ซ้ำ → 23505 (AD-5)', (await errOf(db, tk(3, "'ssv-1'"))) === null && (await errOf(db, tk(4, "'ssv-1'"))) === '23505');

  section('7. แต้มอันดับ (§2.12 · TP-1301 ข้อ 8)');
  const season = (await q(db, 'SELECT id FROM seasons ORDER BY id LIMIT 1')).rows[0].id;
  const sgr = (cols2, vals) => `INSERT INTO season_game_results (season_id, user_id, won, ${cols2}) VALUES (${season}, ${owner}, true, ${vals})`;
  check("แถวใหม่ไม่ระบุ origin → 'room' · rank_points 0 · game_score NULL", (await errOf(db, sgr('finished_at', 'now()'))) === null &&
    JSON.stringify((await q(db, 'SELECT origin, rank_points, game_score FROM season_game_results WHERE user_id = $1 ORDER BY id DESC LIMIT 1', [owner])).rows[0]) === JSON.stringify({ origin: 'room', rank_points: 0, game_score: null }));
  check("origin นอก (room, standard_queue, hard_queue) → 23514", (await errOf(db, sgr('origin', "'tournament'"))) === '23514');
  check('rank_points > 0 กับ origin ≠ hard_queue → ถูกปฏิเสธ (sgr_points_hard_only · RK-9)', (await errOf(db, sgr('origin, rank_points', "'room', 3"))) === '23514' && (await errOf(db, sgr('origin, rank_points', "'standard_queue', 1"))) === '23514');
  check('rank_points > 0 กับ origin = hard_queue ✓ (game_score เก็บได้)', (await errOf(db, sgr('origin, rank_points, game_score', "'hard_queue', 3, 12"))) === null);
  check('rank_points < 0 → 23514', (await errOf(db, sgr('origin, rank_points', "'hard_queue', -1"))) === '23514');
  await q(db, 'INSERT INTO player_season_stats (user_id, season_id) VALUES ($1, $2)', [owner, season]);
  check('player_season_stats.season_points เริ่ม 0 · < 0 → 23514', (await q(db, 'SELECT season_points FROM player_season_stats WHERE user_id=$1 AND season_id=$2', [owner, season])).rows[0].season_points === 0 &&
    (await errOf(db, 'UPDATE player_season_stats SET season_points = -1 WHERE user_id=$1', [owner])) === '23514');
  const idx = (await q(db, "SELECT indexdef FROM pg_indexes WHERE tablename='player_season_stats' AND indexname='player_season_stats_points_rank_idx'")).rows[0];
  check('index อันดับใหม่ (season_id, season_points DESC, games_won DESC, games_played DESC)', idx && /\(season_id, season_points DESC, games_won DESC, games_played DESC\)/.test(idx.indexdef), idx?.indexdef);

  section('8. item_catalog (§2.13 · TP-1301 ข้อ 9)');
  const items = Object.fromEntries((await q(db, 'SELECT code, price_coins, guest_allowed FROM item_catalog')).rows.map((r) => [r.code, r]));
  check('hard_mode_pass = 5 เหรียญ และ guest_allowed=true', items.hard_mode_pass.price_coins === 5 && items.hard_mode_pass.guest_allowed === true, JSON.stringify(items.hard_mode_pass));
  check('hard_mode_unlock ยัง 100 และ guest_allowed=false (Q-12)', items.hard_mode_unlock.price_coins === 100 && items.hard_mode_unlock.guest_allowed === false);
  check('rename_card ยัง 50 และ guest_allowed=false', items.rename_card.price_coins === 50 && items.rename_card.guest_allowed === false);
  const gaCol = (await q(db, "SELECT is_nullable, column_default FROM information_schema.columns WHERE table_name='item_catalog' AND column_name='guest_allowed'")).rows[0];
  check('guest_allowed NOT NULL DEFAULT false (สมาชิกเท่านั้นเป็นค่าตั้งต้น — IT-8)', gaCol.is_nullable === 'NO' && gaCol.column_default === 'false');
  // headsup_cat_% ที่มีอยู่ก่อน 0002 ต้องได้ guest_allowed=true: จำลองด้วยฐานเก่าที่เพิ่มหมวดก่อนรัน 0002
  const dbHu = await createDb();
  await run(dbHu, { dir: dir1 });
  await q(dbHu, "INSERT INTO item_catalog (code, name_th, price_coins, repeatable) VALUES ('headsup_cat_qa" + rid + "', 'หมวดทดสอบ', 50, false), ('headsupXcat_not', 'ไม่ใช่หมวด', 9, false)");
  const huRun = await run(dbHu, { allowIrreversible: ['0006_store_compliance'] });
  check('ฐานเก่าที่มีหมวด headsup: รันไฟล์ที่ค้างครบ', huRun.exitCode === 0, JSON.stringify([huRun.exitCode, huRun.problems]));
  const hu = Object.fromEntries((await q(dbHu, "SELECT code, guest_allowed FROM item_catalog WHERE code LIKE 'headsup%'")).rows.map((r) => [r.code, r.guest_allowed]));
  check("headsup_cat_% ที่มีอยู่ → guest_allowed=true · ชื่ออื่นที่ขึ้นต้นคล้ายกัน (headsupXcat_) ไม่โดน (LIKE escape ถูก)", hu['headsup_cat_qa' + rid] === true && hu.headsupXcat_not === false, JSON.stringify(hu));
}

main()
  .catch((err) => { fail++; console.error('ล้มระหว่างเทสต์:', err); })
  .finally(async () => {
    await dropAll();
    console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
    process.exit(fail === 0 ? 0 : 1);
  });
