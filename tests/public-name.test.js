// เฟส 3 (plan.md T-307) — ชื่อสาธารณะ + ชื่อ guest จาก SEQUENCE + เลิกชื่อเล่นต่อห้อง (design.md §3.2 PN-1…PN-12)
//
// ต้องมี Postgres จริง และรัน migration 2026-09-12-membership-rules.sql แล้ว (guest_name_seq · public_name_set_at)
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const http = require('http');
const path = require('path');
const { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..');
const { io: ioClient } = require('socket.io-client');
const createApp = require(ROOT + '/server/src/app');
const createRealtimeServer = require(ROOT + '/server/src/realtime');
const { query, closePool } = require(ROOT + '/server/src/db/pool');
const authService = require(ROOT + '/server/src/auth/authService');
const { signAuthToken } = require(ROOT + '/server/src/auth/tokens');
const serverRules = require(ROOT + '/server/src/shared/publicName');
const { censorText, isNameAllowed, listSizes } = require(ROOT + '/server/src/shared/nameFilter');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const rid = Math.random().toString(36).slice(2, 8);
const createdUserIds = [];

async function put(port, p, body, token) {
  const res = await fetch(`http://127.0.0.1:${port}${p}`, {
    method: 'PUT', headers: { 'content-type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}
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
let tempRenameRow = false; // แถว rename_card ชั่วคราว (เฉพาะตอนฐานยังไม่มีแถวจริง) — ลบใน cleanup
async function cleanup() {
  await query('delete from coin_transactions where user_id = any($1::bigint[])', [createdUserIds]);
  await query('delete from users where id = any($1::bigint[])', [createdUserIds]); // user_items ลบตามด้วย ON DELETE CASCADE
  if (tempRenameRow) { await query("delete from item_catalog where code = 'rename_card'"); tempRenameRow = false; }
}

(async () => {
  const server = http.createServer(createApp());
  createRealtimeServer(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const socks = [];
  try {
    // ── 0) client กับ server ใช้กติกาเดียวกัน (PN-11) ──
    console.log('[0] กติกาชื่อ client = server');
    const clientRules = await import(pathToFileURL(path.join(ROOT, 'client', 'src', 'publicName.js')).href);
    check('MIN/MAX เท่ากัน', clientRules.PUBLIC_NAME_MIN === serverRules.PUBLIC_NAME_MIN && clientRules.PUBLIC_NAME_MAX === serverRules.PUBLIC_NAME_MAX);
    check('regex ชื่อเท่ากันทุกตัวอักษร', clientRules.PUBLIC_NAME_PATTERN.source === serverRules.PUBLIC_NAME_PATTERN.source);
    check('regex guest เท่ากัน', clientRules.GUEST_NAME_PATTERN.source === serverRules.GUEST_NAME_PATTERN.source && clientRules.GUEST_NAME_PATTERN.flags === serverRules.GUEST_NAME_PATTERN.flags);
    check('client นับ "น้ำ" = 3 code point', clientRules.publicNameLength('น้ำ') === 3);
    check('client เตือนชื่อ 2 ตัว · ปล่อยชื่อ 3 ตัว', clientRules.publicNameProblem('ab') !== null && clientRules.publicNameProblem('abc') === null);

    // ── 1) รายการคำหยาบโหลดแล้ว + ตะเข็บทำงาน ──
    console.log('\n[1] ตัวกรองคำหยาบ (รายการจาก GitHub)');
    const sizes = listSizes();
    check(`โหลดรายการแล้ว ไทย ${sizes.thai} · อังกฤษ ${sizes.latin} · allow ${sizes.allow}`, sizes.thai > 30 && sizes.latin > 1000 && sizes.allow >= 5);
    check('isNameAllowed: ชื่อธรรมดาผ่าน', isNameAllowed('นักเตะ_007') && isNameAllowed('Messi10'));
    check('isNameAllowed: มีคำหยาบไทยเป็นส่วนหนึ่ง → ไม่ผ่าน', !isNameAllowed('ควยxx'));
    check('isNameAllowed: "หีบ" อยู่ในรายการ allow → ผ่าน (ไม่ใช่ false positive)', isNameAllowed('หีบสมบัติ'));
    check('isNameAllowed: คำหยาบอังกฤษทั้งคำ → ไม่ผ่าน', !isNameAllowed('fuck_1'));
    check('isNameAllowed: "class" ไม่โดนเพราะ "ass" (จับทั้งคำ ไม่ใช่ substring สั้น)', isNameAllowed('class_1'));
    const c1 = censorText('ใบ้ว่า ควย นะ');
    check("censorText: คำหยาบไทยกลางประโยค → '***' และยังส่งต่อได้", c1.censored && c1.text === 'ใบ้ว่า *** นะ', c1.text);
    const c2 = censorText('fuck you class');
    check("censorText: อังกฤษจับทั้งคำ ('class' รอด)", c2.censored && c2.text === '*** you class', c2.text);
    const c3 = censorText('เปิดหีบสมบัติ');
    check('censorText: คำใน allow ไม่ถูกเซ็นเซอร์', !c3.censored && c3.text === 'เปิดหีบสมบัติ', c3.text);
    const c4 = censorText('คำใบ้ปกติ');
    check('censorText: ไม่มีอะไร → ข้อความเดิม censored=false', !c4.censored && c4.text === 'คำใบ้ปกติ');

    // ── 2) PUT /api/profile/name — PN-1…PN-6 ──
    console.log('\n[2] กติกาชื่อสาธารณะผ่าน API');
    const u = await authService.loginWithGoogle({ googleId: `qa-name-${rid}`, email: `qa-name-${rid}@example.test`, displayName: `QA name ${rid}` });
    createdUserIds.push(u.id);
    check('บัญชีใหม่ needsName=true (ยังใช้ชื่อชั่วคราว ผู้เล่น<id>) และไม่มี displayName ใน payload (MA-14)', authService.toPublicUser(u).needsName === true && !('displayName' in authService.toPublicUser(u)) && /^ผู้เล่น\d+$/.test(u.public_name), u.public_name);
    const token = signAuthToken(u);
    const cases = [
      ['ab', 400, 'สั้นกว่า 3'],
      ['a'.repeat(21), 400, 'ยาวกว่า 20'],
      ['น้ำ', 200, '"น้ำ" นับ 3 code point → ผ่าน (PN-11)'],
      ['ก'.repeat(20), 200, 'ไทย 20 ตัวพอดี → ผ่าน'],
      ['ก'.repeat(21), 400, 'ไทย 21 ตัว → ไม่ผ่าน'],
      ['a b', 400, 'มีช่องว่าง (PN-3)'],
      ['a-b', 400, 'ขีดกลางไม่อนุญาต (PN-2)'],
      ['ชื่อ😀', 400, 'อีโมจิไม่อนุญาต'],
      ['ok_name_1', 200, 'ไทย/อังกฤษ/เลข/_ ผ่าน'],
      ['guest123', 400, 'รูป guest<เลข> ต้องห้าม (PN-5)'],
      ['GUEST7', 400, 'guest ตัวใหญ่ก็ต้องห้าม'],
      ['guestx1', 200, 'guest ที่ไม่ตามด้วยตัวเลขล้วน ไม่ใช่รูปต้องห้าม'],
      ['ก' + String.fromCharCode(10) + 'ขค', 400, 'อักขระควบคุมจากค่าดิบ (PN-6)'],
      ['ควยxx', 400, 'คำหยาบไทย (PN-4)'],
      ['fuck_1', 400, 'คำหยาบอังกฤษ'],
      ['class_1', 200, 'class ไม่ใช่ false positive'],
    ];
    for (const [name, expected, why] of cases) {
      // ตั้งชื่อครั้งที่ 2 เป็นต้นไปต้องใช้การ์ดเปลี่ยนชื่อ (เฟส 8 · IT-5) — เทสต์ชุดนี้ทดสอบ "ตัวตรวจชื่อ" จึงรีเซ็ตให้ทุกเคสเป็นครั้งแรก
      await query('update users set public_name_set_at = null where id = $1', [u.id]);
      const r = await put(port, '/api/profile/name', { name }, token);
      check(`${JSON.stringify(name)} → ${expected} (${why})`, r.status === expected, `ได้ ${r.status} ${JSON.stringify(r.body)}`);
    }
    const setAt = await query('select public_name_set_at from users where id=$1', [u.id]);
    check('public_name_set_at ถูกเซ็ตหลังตั้งชื่อสำเร็จ (PN-7 ปลดล็อก)', setAt.rows[0].public_name_set_at !== null);
    await query('update users set public_name_set_at = null where id = $1', [u.id]);
    const final = await put(port, '/api/profile/name', { name: `final_${rid}` }, token);
    check('response user.needsName=false หลังตั้งชื่อแล้ว', final.body?.user?.needsName === false && !('displayName' in (final.body?.user || {})), JSON.stringify(final.body));

    // ── 2.5) T-303 · TP-303 (PN-7 PN-8 PN-9 IT-6): บังคับตั้งชื่อตอนล็อกอิน · ครั้งแรกไม่กินการ์ด · guest ไม่ถูกบังคับ ──
    console.log('\n[2.5] T-303 — needsName ตอนล็อกอิน · ตั้งชื่อครั้งแรกฟรี');
    const N = await authService.loginWithGoogle({ googleId: `qa-name-n-${rid}`, email: `qa-name-n-${rid}@example.test`, displayName: `QA name n ${rid}` });
    createdUserIds.push(N.id);
    const tokenN = signAuthToken(N);
    check('TP-303 ข้อ 1: สมาชิกใหม่ public_name_set_at IS NULL → ผลล็อกอินบอก needsName=true', N.public_name_set_at === null && authService.toPublicUser(N).needsName === true);
    const reloginBefore = await authService.loginWithGoogle({ googleId: `qa-name-n-${rid}`, email: `qa-name-n-${rid}@example.test` });
    check('ล็อกอินซ้ำก่อนตั้งชื่อ → ยัง needsName=true (บังคับทุกครั้งจนกว่าจะตั้ง · ข้ามไม่ได้)', authService.toPublicUser(reloginBefore).needsName === true);
    const itemsBeforeN = (await query('select count(*)::int c from user_items where user_id = $1', [N.id])).rows[0].c;
    const txBeforeN = (await query('select count(*)::int c from coin_transactions where user_id = $1', [N.id])).rows[0].c;
    const first = await put(port, '/api/profile/name', { name: `first_${rid}` }, tokenN);
    check('TP-303 ข้อ 2: ตั้งชื่อครั้งแรกสำเร็จ 200 โดยไม่มีการ์ดเลย (ไม่กินการ์ด)', first.status === 200 && first.body?.user?.publicName === `first_${rid}`, JSON.stringify(first.body));
    const afterN = (await query('select public_name, public_name_set_at from users where id = $1', [N.id])).rows[0];
    check('public_name_set_at ถูกเซ็ตพร้อมชื่อในคำสั่งเดียวกัน (ชื่อใหม่และเวลาไม่ NULL)', afterN.public_name === `first_${rid}` && afterN.public_name_set_at !== null, JSON.stringify(afterN));
    check('ไม่มีแถว user_items เกิดหรือหายและไม่มีบรรทัดเหรียญเพิ่ม (ไม่ซื้อ/ไม่ใช้ของ)',
      (await query('select count(*)::int c from user_items where user_id = $1', [N.id])).rows[0].c === itemsBeforeN
      && (await query('select count(*)::int c from coin_transactions where user_id = $1', [N.id])).rows[0].c === txBeforeN);
    check('response needsName=false หลังตั้งครั้งแรก', first.body?.user?.needsName === false);
    const reloginAfter = await authService.loginWithGoogle({ googleId: `qa-name-n-${rid}`, email: `qa-name-n-${rid}@example.test` });
    check('ล็อกอินซ้ำหลังตั้งชื่อ → needsName=false (ไม่ถูกบังคับซ้ำ)', authService.toPublicUser(reloginAfter).needsName === false);
    const second = await put(port, '/api/profile/name', { name: `second_${rid}` }, tokenN);
    check('ครั้งที่สองไม่มีการ์ด → 402 (ครั้งแรกเท่านั้นที่ฟรี · PN-9)', second.status === 402, JSON.stringify(second.body));
    check('TP-303 ข้อ 3: guest ไม่ถูกบังคับ — needsName=false แม้ public_name_set_at IS NULL (GA-1)',
      authService.toPublicUser({ id: '1', account_kind: 'guest', public_name: 'guest1', public_name_set_at: null, coin_balance: 0 }).needsName === false);

    // ── 2.6) review.md #53 · GA-4 · PN-10: guest ตั้งชื่อเองไม่ได้ทุกกรณี → 403 · ชื่อไม่เปลี่ยน · ไม่กินการ์ด ──
    console.log('\n[2.6] guest ตั้งชื่อเองไม่ได้ (PUT /api/profile/name → 403)');
    // บัญชี guest ยังไม่มีทางสร้างผ่านระบบ (T-1401) — INSERT แถวตรง ๆ แล้วเซ็น token ด้วย signAuthToken เหมือน fixture ของ auth-bearer/moderation
    const guestIns = await query(
      "INSERT INTO users (account_kind, guest_device_hash, public_name) VALUES ('guest', $1, 'guest' || nextval('guest_name_seq')) RETURNING id",
      [`hash-pn-g-${rid}`]
    );
    createdUserIds.push(guestIns.rows[0].id);
    const GST = await authService.resolveUserFromClaims({ sub: String(guestIns.rows[0].id), tv: 0 });
    const tokenGst = signAuthToken(GST);
    check('fixture: แถวเป็น guest · public_name_set_at IS NULL (เส้น "ครั้งแรกฟรี" ถ้าไม่มีด่าน)', GST.account_kind === 'guest' && GST.public_name_set_at === null);
    // rename_card ต้องมีแถวใน item_catalog ก่อน (FK) — ถ้าฐานยังไม่มีแถวจริง ใส่แถวชั่วคราวแล้วลบใน cleanup (ไม่แตะแถวจริง)
    const rcIns = await query("insert into item_catalog (code, name_th, price_coins, repeatable) values ('rename_card', 'การ์ดเปลี่ยนชื่อ (qa)', 5, true) on conflict (code) do nothing");
    tempRenameRow = rcIns.rowCount > 0;
    await query("insert into user_items (user_id, item_code, qty) values ($1, 'rename_card', 2)", [GST.id]);
    const gStateOf = async () => ({
      name: (await query('select public_name, public_name_set_at from users where id = $1', [GST.id])).rows[0],
      qty: (await query("select qty from user_items where user_id = $1 and item_code = 'rename_card'", [GST.id])).rows[0]?.qty,
      tx: (await query('select count(*)::int c from coin_transactions where user_id = $1', [GST.id])).rows[0].c,
    });
    const gBeforeState = await gStateOf();
    const gValid = await put(port, '/api/profile/name', { name: `guest_try_${rid}` }, tokenGst);
    check('guest ส่งชื่อที่ถูกกติกา → 403 (ไม่ใช่ 200)', gValid.status === 403, JSON.stringify(gValid));
    const gInvalid = await put(port, '/api/profile/name', { name: 'a b' }, tokenGst);
    check('guest ส่งชื่อที่ผิดกติกา → 403 เหมือนกัน (ด่านสิทธิ์มาก่อนการตรวจชื่อ ไม่ใช่ 400)', gInvalid.status === 403, JSON.stringify(gInvalid));
    const gEmpty = await put(port, '/api/profile/name', {}, tokenGst);
    check('guest ไม่ส่งชื่อเลย → 403', gEmpty.status === 403, JSON.stringify(gEmpty));
    const gAfterState = await gStateOf();
    check('ชื่อไม่เปลี่ยน · public_name_set_at ยัง NULL', JSON.stringify(gAfterState.name) === JSON.stringify(gBeforeState.name) && gAfterState.name.public_name_set_at === null, JSON.stringify(gAfterState.name));
    check('การ์ดเปลี่ยนชื่อไม่ถูกกิน (qty ยัง 2) · ไม่มีบรรทัดเหรียญเพิ่ม', gAfterState.qty === 2 && gAfterState.tx === gBeforeState.tx, JSON.stringify([gAfterState.qty, gAfterState.tx]));
    // กรณีมุม: แถว guest ที่มี public_name_set_at ไม่ใช่ NULL (เส้น "กินการ์ด") ก็ต้องถูกปฏิเสธก่อนแตะการ์ด
    await query('update users set public_name_set_at = now() where id = $1', [GST.id]);
    const gCard = await put(port, '/api/profile/name', { name: `guest_card_${rid}` }, tokenGst);
    const gCardAfter = await gStateOf();
    check('guest ที่ public_name_set_at ไม่ NULL (เส้นกินการ์ด) → 403 · การ์ดไม่ถูกกิน · ชื่อไม่เปลี่ยน', gCard.status === 403 && gCardAfter.qty === 2 && gCardAfter.name.public_name === gBeforeState.name.public_name, JSON.stringify([gCard.status, gCardAfter]));
    check('ไม่มี token → 401 (ไม่ใช่ 403 — ด่านยืนยันตัวตนมาก่อนด่านสิทธิ์)', (await put(port, '/api/profile/name', { name: `x_${rid}` })).status === 401);

    // ── 3) ห้องกำหนดชื่อเอง (PN-10/PN-12) ──
    console.log('\n[3] server กำหนดชื่อในห้อง');
    const host = await connect(port, token); socks.push(host);
    host.emit('createRoom', { pid: `qa-h-${rid}`, mode: 'blacksheep', clueRounds: 1, nickname: 'ชื่อที่client ยัดมา' });
    const created = await race(host, ['roomCreated', 'gameError']);
    check('สมาชิกสร้างห้องโดยไม่ส่ง nickname ได้', created.event === 'roomCreated', JSON.stringify(created));
    check('ชื่อในห้องของสมาชิก = public_name (ไม่ใช่ที่ client ส่งมา)', created.payload?.nickname === `final_${rid}`, created.payload?.nickname);
    const code = created.payload?.code;

    // เดิมข้อนี้ใช้ socket ไม่ล็อกอินเป็น "guest" ที่ได้ชื่อ guest<เลข> ตอนเข้าห้อง (PN-10/PN-12 ฉบับเว็บ) — ไม่มี socket ไม่ล็อกอินแล้ว (T-1304)
    // ชื่อ guest จะผูกกับบัญชี guest ตอนสร้าง (GA-1 · T-1401) · ที่นี่ตรวจฝั่งสมาชิก: ผู้เล่นอีกสองคนเข้าห้องด้วย token ของตัวเอง
    // ไม่ส่ง nickname ได้ · nickname ที่ client ยัดมาถูกมองข้าม · ชื่อในห้อง = public_name ที่ server กำหนด
    const u1 = await authService.loginWithGoogle({ googleId: `qa-name-j1-${rid}`, email: `qa-name-j1-${rid}@example.test`, displayName: 'QA name j1' });
    const u2 = await authService.loginWithGoogle({ googleId: `qa-name-j2-${rid}`, email: `qa-name-j2-${rid}@example.test`, displayName: 'QA name j2' });
    createdUserIds.push(u1.id, u2.id);
    const g1 = await connect(port, signAuthToken(u1)); socks.push(g1);
    g1.emit('joinRoom', { code, pid: `qa-g1-${rid}` });
    const j1 = await race(g1, ['roomJoined', 'gameError']);
    check('สมาชิกเข้าห้องโดยไม่ส่ง nickname ได้', j1.event === 'roomJoined', JSON.stringify(j1));
    check('ชื่อในห้อง = public_name ของบัญชี', j1.payload?.nickname === u1.public_name, j1.payload?.nickname);
    const g2 = await connect(port, signAuthToken(u2)); socks.push(g2);
    g2.emit('joinRoom', { code, pid: `qa-g2-${rid}`, nickname: 'แขกสอง' });
    const j2 = await race(g2, ['roomJoined', 'gameError']);
    check('nickname ที่ client ยัดมาถูกมองข้าม · ชื่อ = public_name ของบัญชี', j2.payload?.nickname === u2.public_name && j2.payload?.nickname !== 'แขกสอง', j2.payload?.nickname);
    const names = (j2.payload?.players || []).map((p) => p.nickname);
    check('playerList มีทั้งสามชื่อที่ server กำหนด', names.includes(`final_${rid}`) && names.includes(u1.public_name) && names.includes(u2.public_name), JSON.stringify(names));

    // PN-10: ชื่อ guest มาจาก SEQUENCE ของฐาน (ที่มาของชื่อของบัญชี guest ใน T-1401) — ตรวจที่ตัวกำเนิดชื่อโดยตรง
    const userRepo = require(ROOT + '/server/src/db/repositories/userRepository');
    const gn1 = await userRepo.nextGuestName();
    const gn2 = await userRepo.nextGuestName();
    check('nextGuestName ให้รูป guest<เลข> และเลขเพิ่มขึ้นทีละ 1 (SEQUENCE · PN-10)', /^guest\d+$/.test(gn1) && /^guest\d+$/.test(gn2) && Number(gn2.slice(5)) === Number(gn1.slice(5)) + 1, `${gn1} → ${gn2}`);

    // ── TP-306 ข้อ 2 [R] (PN-12): ไม่มี MAX_NICKNAME_LENGTH และไม่มีตัวตรวจชื่อเล่นในเส้นทางห้อง ──
    console.log('\n[R] T-306 — ถอดตัวตรวจชื่อเล่นของเส้นทางห้อง');
    const fsx = require('fs');
    const walkJs = (dir, out = []) => {
      for (const ent of fsx.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) { if (ent.name !== 'migrations') walkJs(full, out); } else if (ent.name.endsWith('.js')) out.push(full);
      }
      return out;
    };
    const codeOnly = (file) => fsx.readFileSync(file, 'utf8').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    const maxNickHits = walkJs(path.join(ROOT, 'server', 'src')).filter((f) => /MAX_NICKNAME_LENGTH/.test(codeOnly(f))).map((f) => path.relative(ROOT, f));
    check('ไม่มี MAX_NICKNAME_LENGTH ในโค้ดฝั่ง server (เหลือแต่คอมเมนต์ได้)', maxNickHits.length === 0, maxNickHits.join(', '));
    const roomHandlersSrc = fsx.readFileSync(path.join(ROOT, 'server', 'src', 'realtime', 'handlers', 'roomHandlers.js'), 'utf8');
    for (const ev of ['CREATE_ROOM', 'JOIN_ROOM']) {
      const from = roomHandlersSrc.indexOf('CLIENT_EVENTS.' + ev + ',');
      const params = roomHandlersSrc.slice(from, roomHandlersSrc.indexOf('=> {', from));
      check(`handler ${ev} ไม่รับฟิลด์ nickname จาก client (ไม่อยู่ในพารามิเตอร์/ชนิดของ payload)`, from > 0 && !/\bnickname\b/.test(params), params.replace(/\s+/g, ' ').slice(0, 160));
    }
    check('ไม่มีไฟล์ validator ที่ตรวจ nickname ของห้อง (ไม่มี parseNickname/validateNickname ใน server/src)', !walkJs(path.join(ROOT, 'server', 'src')).some((f) => /parseNickname|validateNickname|sanitizeNickname/.test(codeOnly(f))));
  } finally {
    for (const s of socks) s.close();
    server.close();
    console.log('\n[cleanup]');
    await cleanup();
    check('ลบข้อมูลทดสอบออกหมดแล้ว', (await query('select count(*)::int c from users where id = any($1::bigint[])', [createdUserIds])).rows[0].c === 0);
    await closePool();
  }
  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('ล้มระหว่างเทสต์:', e);
  try { await cleanup(); await closePool(); } catch (_) { /* ไม่มีอะไรทำต่อ */ }
  process.exit(1);
});
