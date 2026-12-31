// ตัวรันชุดทดสอบของโปรเจกต์ — `npm test` (ไม่ต้องมี DB) และ `npm run test:db` (ต้องมี Postgres)
//
// ทุกไฟล์ในนี้เป็นสคริปต์ยืนเดี่ยวที่นับ pass/fail ของตัวเองแล้ว exit ตามผล ตัวรันนี้จึงแค่เรียกทีละตัว
// เป็น child process (กันเทสต์ตัวหนึ่งทำ state ของอีกตัวเพี้ยน) แล้วสรุปรวม
// จงใจไม่ใช้ test framework: โปรเจกต์ยังไม่มี test-plan.md ที่ระบุว่าจะใช้อะไร การเลือก framework
// เป็นการตัดสินใจที่ค้างอยู่ ไม่ใช่สิ่งที่ตัวรันควรตัดสินแทน
const { spawnSync } = require('child_process');
const path = require('path');

const withDb = process.argv.includes('--db');

const SUITES = [
  { file: 'socket-ratelimit.test.js', needsDb: false, name: 'เพดานความถี่บน socket' },
  { file: 'socket-ratelimit-extra.test.js', needsDb: false, name: 'เพดานความถี่ — เคสขอบ' },
  { file: 'shutdown.test.js', needsDb: false, name: 'เส้นทางปิดเซิร์ฟเวอร์' },
  { file: 'security-headers.test.js', needsDb: false, name: 'server เป็น API ล้วน — ไม่เสิร์ฟเว็บ · ไม่มี CORS/cookie · header เข้มตาม default (T-1307 · MA-10)' },
  { file: 'room-cap.test.js', needsDb: false, name: 'เพดานคนของห้อง — ห้องที่สร้างจากเว็บสูงสุด 30 · ห้องแอป/client เก่าสูงสุด 12 · payload บอก maxPlayers' },
  { file: 'web-app.test.js', needsDb: false, name: 'แอปรุ่นเว็บที่ server เสิร์ฟ — ปิดเป็นค่าตั้งต้น · ไม่บัง/ไม่ผ่อน /api /admin · CSP ของตัวเอง' },
  { file: 'matchmaking-search.test.js', needsDb: false, name: 'เพดานการค้นกลุ่มของคิว (BL-3) — คิวหนาแน่นไม่ค้าง · คนท้ายคิวไม่ถูกบัง · คิวปกติได้กลุ่มเหมือนเดิม' },
  { file: 'socket-limit.test.js', needsDb: false, name: 'เพดานการเชื่อมต่อ socket ต่อ IP (security #67) — กลุ่ม 30 คนบน IP เดียวผ่าน · เกินเพดานถูกปฏิเสธ' },
  { file: 'public-pages.test.js', needsDb: false, name: 'หน้าเว็บ /privacy · /account/delete — 503 เมื่อยังไม่ตั้งค่า · CSP ผ่อนเฉพาะหน้าขอลบ · สคริปต์ของหน้า (F-18 · WD-1…WD-3 · PP-1)' },
  { file: 'admin-page.test.js', needsDb: false, name: 'หน้าแอดมิน /admin — static แยกจาก client/ · CSP เข้มของตัวเอง · คีย์ใน sessionStorage เท่านั้น · เส้นแอดมินใช้ ADMIN_KEY (T-2401 · MA-15 · TP-M23 ข้อ 1–4)' },
  { file: 'socket-handshake.test.js', needsDb: false, name: 'CONNECT ซ้อน/เรียงกันต้องไม่สะสม socket บนการเชื่อมต่อเดียว · client จริงต่อใหม่ได้ (security.md #76)' },
  { file: 'socket-flood.test.js', needsDb: false, name: 'packet/ข้อความถล่มการเชื่อมต่อเดียว ทั้งก่อนและหลังผ่านด่าน — ไม่ค้าง ไม่กินหน่วยความจำ (security.md #78)' },
  { file: 'http-flood.test.js', needsDb: false, name: 'body หั่นชิ้นจิ๋ว/ส่งไม่จบไม่ทำ server ล่ม · polling ถูกปิด · เวลารับคำขอ · อัปโหลดใหญ่ยังได้ (security.md #79)' },
  { file: 'auth-providers.test.js', needsDb: false, name: 'ตัวตรวจ token — Google หลาย audience · Apple JWKS/nonce · Bearer · validator (T-1303/1305/1306 · MA-4/7/8)' },
  { file: 'env-node-env.test.js', needsDb: false, name: 'NODE_ENV ตรงตัว 3 ค่า (T-1313 · MA-7 · UQ-25) — ค่าแปลกไม่บูตทุกทางเข้า · ไม่ตั้ง = development · บรรทัดโหมดตอนบูต' },
  { file: 'admob-ssv.test.js', needsDb: false, name: 'AdMob SSV — ตัวตรวจลายเซ็น ECDSA · query ดิบตามลำดับ · แคช/หมุนคีย์ 24 ชม. · ฟิลด์บันทึกจำกัดขนาด (T-1601 · AD-4)' },
  { file: 'admob-ssv-db.test.js', needsDb: true, name: 'AdMob SSV endpoint — ไม่มี auth · ลง ad_ssv_callbacks ก่อนตัดสินทุกครั้ง · 200/5xx (T-1601 · AD-6 · ฐาน dev เดิม ล้างตัวเองตอนจบ)' },
  { file: 'ad-ticket.test.js', needsDb: true, name: 'ตั๋ว rewarded — เพดาน 10/วันไทยจากสมุดบัญชี · poll เฉพาะเจ้าของ · walletUpdated · ถอด claim/โควตา 24 ชม. (T-1602 · AD-2/3/8/9/13 · CF-4/5)' },
  { file: 'ads-off-switch.test.js', needsDb: false, name: 'สวิตช์ปิดโฆษณาแลกเหรียญ (ADS_REWARDED_ENABLED)' },
  { file: 'display-ads.test.js', needsDb: false, name: 'โฆษณาแบนเนอร์ — config ของ GET /api/ads/config (ส่วน CSP ถอดแล้ว T-1307)' },
  { file: 'route-modes.test.js', needsDb: false, name: 'วนทุกเส้นของ router ทั้ง beta และ full — ปิดใน beta = 404 · ที่เหลือเหมือนกัน · เส้นใหม่ต้องถูกจัดความสามารถ (TP-RM ข้อ 14 · #69)' },
  { file: 'whoami-switch.test.js', needsDb: false, name: 'สวิตช์โหมด "ฉันคือใคร" (T-2719 · RM-18 · TP-RM18 ข้อ 1–5 · 7) — GAME_MODE_WHOAMI × โหมดปล่อย · ค่าแปลกไม่บูต · MATCH_MODE=whoami ขณะปิดไม่บูต · ปิดแล้วสร้าง/เข้า/กลับเข้าห้องไม่ได้และไม่ตกเป็นแกะดำ · /api/app/config 14 คีย์ · web = เปิดเฉพาะเว็บ' },
  { file: 'whoami-circle.test.js', needsDb: false, name: 'ใครคือใครแบบเล่นในวง — ชื่อของตัวเองไม่หลุดก่อนกดดู · หัวห้องเท่านั้นที่สุ่มรอบใหม่ · เพดาน 10 คน · เฉพาะนักเตะ/โค้ช · จอดับไม่หลุดจากวง · กรอบ beta' },
  { file: 'content-summary-modes.test.js', needsDb: false, modes: ['full', 'beta'], name: 'content-summary คืน releaseMode + modes (T-2413 · AS-1 · TP-2413 ข้อ 1–3) — ค่าตาม features ทั้ง beta/full · สลับ GAME_MODE_WHOAMI แล้วค่าตาม · ฟิลด์เดิมไม่เปลี่ยน · 401 · ไม่มีค่าลับ (ไม่ใช้ DB · process ลูกตั้งโหมดเอง)' },
  { file: 'removed-keys.test.js', needsDb: false, name: 'กันของที่ถอดแล้วกลับมา — เหรียญจากเกม · GAM_* · min watch (T-1501/T-1502/T-1504)' },
  { file: 'headsup-deck-token.test.js', needsDb: false, name: 'deckToken ของ Heads Up (T-2721 · RM-19) — HMAC/HKDF · หน้าต่างเวลา minSec−3…seconds+3600 · ปลอม/ของคนอื่น · minSecFor (U-46) · seconds บังคับ 30/60/90' },
  { file: 'headsup-art.test.js', needsDb: false, name: 'ทายนักเตะบนหัว — รูปช่องหมวดที่วางเอง · ลายเสื้อใน shirts.json · ไฟล์ผิดไม่ทำให้ล้ม' },
  { file: 'headsup-tilt.test.js', needsDb: false, name: 'ทายนักเตะบนหัว — ตัวตรวจการเอียงของเครื่อง (ก้ม=ถูก เงย=ผ่าน)' },
  { file: 'clue-censor.test.js', needsDb: false, name: 'เซ็นเซอร์คำใบ้ *** ที่ server · รายการคำชุดเดียวกับชื่อ · โหลดตอนบูตครั้งเดียว (T-1002 · MD-1/MD-2/MD-4 · R-15)' },
  // ต้องรัน migration ถึง 0002_mobile_app แล้ว — auth-bearer: Bearer แทน cookie · ทุก socket ต้องมี token · ทุกเส้นของ router ตาม MA-11
  { file: 'auth-bearer.test.js', needsDb: true, name: 'auth แอป — Bearer · socket handshake · Google/Apple login · MA-9 อีเมลเดียวกันสองบัญชี · NULL ได้ (T-1303…T-1308)' },
  { file: 'release-mode.test.js', needsDb: true, name: 'โหมด beta (เฟส 27 · RM) — 404/ด่านชั้นข้อมูล/คิวฟรี/กรอบ beta/0003/กลับเป็น full (ฐานชั่วคราว ต้องมี CREATEDB)' },
  { file: 'guest-account.test.js', needsDb: true, name: 'บัญชี guest จากเส้นจริง (T-1401 · T-1408 · GA-1…GA-4) — สร้าง/กลับเข้า · เพดานต่อ IP · ด่านสิทธิ์ · เล่นจบแล้วไม่มีสถิติ (ฐานชั่วคราว ต้องมี CREATEDB)' },
  { file: 'guest-gates.test.js', needsDb: true, name: 'ด่านสิทธิ์ guest (T-1402 · GA-4 · IT-8 · RK-12 · LB-5) — กรอบ/รูป/ชื่อ/ร้านค้า 403 · Hard pass จ่ายได้ · ไม่มีสถิติฤดูกาล' },
  { file: 'socket-guard.test.js', needsDb: false, name: 'guardRegistration ครอบ socket.on ทุกตัว (sync throw/async reject/disconnect ไม่หลุดเป็น uncaught) + ตัดอักขระควบคุม/NUL (review.md #117 · #123 · #124)' },
  { file: 'socket-stale-disconnect.test.js', needsDb: true, modes: ['full', 'beta'], name: 'socket เก่าไม่ตอบ ping หลังกลับเข้าห้องด้วย socket ใหม่ต้องไม่แตะที่นั่ง/หัวห้อง · socket เดียวหลายห้องไม่เหลือห้องผี · คำใบ้มี NUL รายงานได้ (review.md #121 · #122 · #124 · ฐานชั่วคราว ต้องมี CREATEDB)' },
  { file: 'timers-guard.test.js', needsDb: false, name: 'ตัวจับเวลา — callback ที่ throw/reject ไม่หลุดเป็น unhandled rejection จน process ดับ (review.md #117)' },
  { file: 'room-followups.test.js', needsDb: true, modes: ['full', 'beta'], name: 'จอจบ quiz เป็นคะแนนของเกมนี้+winners · ชื่อสมาชิกจากแถวสด · เข้าคิวซ้ำ/ซ้อน · ข้อความ beta ไม่พูดถึงเหรียญ · rejoin มี remainingMs · listener ถูกครอบ · บัญชีถูกปิดได้ ACCOUNT_DISABLED (review.md #126 · #127 · #129 · #131 · #135 · #136 · #137 · #139 · ฐานชั่วคราว ต้องมี CREATEDB)' },
  { file: 'round-rules.test.js', needsDb: true, modes: ['full', 'beta'], name: 'แกะดำออกกลางรอบ = ยกเลิกรอบ · เวลาโหวต (ครบแล้ว = ข้ามโหวต) · สลับตัวเลือกคำถาม (review.md #125 · #130 · #77 · ฐานชั่วคราว ต้องมี CREATEDB)' },
  { file: 'socket-fuzz.test.js', needsDb: true, modes: ['full', 'beta'], name: 'ข้อความ socket ผิดรูปไม่ล้ม process (ยิงทุก CLIENT_EVENTS + ชื่อสงวน + handshake ผิดรูป · server ตัวจริงใน process ลูก) · socket ตายระหว่างรอไม่เป็นผู้เล่นผี — rejoin/create/join/คิว (review.md #116 · #117 · ฐานชั่วคราว ต้องมี CREATEDB)' },
  { file: 'rejoin-merge.test.js', needsDb: true, modes: ['full', 'beta'], name: 'กลับเข้าห้องหลังรวมบัญชี (GA-13 · security #64) — บัญชีเดียวกันกลับเข้าได้ · guest ที่ถูกรวมเข้าสมาชิก → สมาชิกรับที่นั่งต่อ ชื่อคงเดิม ตัวนับรายงานย้ายตาม · บัญชีอื่น/ที่นั่งซ้อน → rejoinFailed ที่นั่งไม่เปลี่ยน (ฐานชั่วคราว ต้องมี CREATEDB)' },
  { file: 'guest-upgrade.test.js', needsDb: true, modes: ['full', 'beta'], name: 'อัปเกรด guest → สมาชิก · รวมเข้าสมาชิกที่มีอยู่ (T-1403 · T-1404 · T-1405 🔒 · GA-5…GA-7 · AD-11 · RM-5) — แถวเดิมกลายเป็นสมาชิก+โบนัสครั้งเดียว · merge_out/merge_in ยอดตรง · ของย้าย/ทิ้ง · guestToken ใช้ไม่ได้ = login ปกติ · ROLLBACK ไม่ตัด socket · ไม่ deadlock · beta เมิน guestToken (ฐานชั่วคราว ต้องมี CREATEDB)' },
  { file: 'socket-revoke.test.js', needsDb: true, name: 'socket หลุดทันทีเมื่อ token ใช้ไม่ได้ (T-1407 · MA-16) — logout · ปิดบัญชี · รวมบัญชี · ROLLBACK ไม่ตัด · บัญชีอื่นไม่หลุด' },
  { file: 'socket-room30.test.js', needsDb: true, modes: ['full', 'beta'], name: 'ห้องเว็บ 30 คนบน IP เดียวเล่นจบรอบผ่าน socket จริง — หลุดแล้วกลับเข้าได้ เพดานข้อมูลขาเข้าไม่โดนผู้เล่นปกติ (ฐานชั่วคราว ต้องมี CREATEDB)' },
  { file: 'coins-regression.test.js', needsDb: true, name: 'regression เหรียญ/ตั๋ว/สร้างห้องฟรี/เกมเต็มรอบ' },
  { file: 'profile-frames.test.js', needsDb: true, name: 'รูปโปรไฟล์ / กรอบ / ปิดฤดูกาล' },
  { file: 'ranking.test.js', needsDb: true, name: 'อันดับฤดูกาล — ตัวตัดเสมอ RK-2 · แจกกรอบ top 3 · invariant log' },
  { file: 'coin-faucet.test.js', needsDb: true, name: 'เพดานเหรียญฟรี 10/วันไทย (ad_reward ตัวเดียว) · เล่นจบไม่ได้เหรียญ · ประวัติเหรียญ' },
  { file: 'wallet-history.test.js', needsDb: true, modes: ['full', 'beta'], name: 'ประวัติเหรียญ GET /api/wallet/history (T-404 · T-405 · CH-1…CH-5 · IAP-13) — token guest · beta=404 · limit/cursor ขอบ · cursor ละเอียดไมโครวินาที · ทุก reason มีข้อความไทย (ฐานชั่วคราว)' },
  { file: 'public-name.test.js', needsDb: true, name: 'ชื่อสาธารณะ PN-1…PN-12 · คำหยาบ · ชื่อ guest จาก SEQUENCE' },
  { file: 'items.test.js', needsDb: true, name: 'ร้านค้า IT-1…IT-7 · การ์ดเปลี่ยนชื่อ · โหมด hard ตามราคาในแคตตาล็อก หรือ 100 ถาวร' },
  { file: 'admin-content.test.js', needsDb: true, modes: ['full', 'beta'], name: 'dashboard แอดมิน (API) — สถิติผู้เล่น GET /api/admin/stats · สรุปเนื้อหา · จัดการตัวตน/คู่คำ/คำถาม: ค้นหา กรอง แบ่งหน้า ซ้ำ bulk · ด่านกันเดาคีย์ (T-2404 · MA-15 · ฐาน dev ล้างตัวเองตอนจบ)' },
  { file: 'admin-stats.test.js', needsDb: true, modes: ['full', 'beta'], name: 'dashboard จำนวนคนเล่น (T-2412 · TP-2412 · AS-1…AS-6) — วันไทยข้ามเที่ยงคืนด้วยเวลาคงที่ · guest/ปิด/ถูกรวม · ไม่เขียน · ห้องจริงผ่าน socket · ไม่มี DAU/แยกโหมด · beta ไม่มีแถวสถิติ (Q-28 ก)' },
  { file: 'admin-content-data.test.js', needsDb: true, modes: ['full', 'beta'], name: 'จัดการคลังคำผ่าน API (T-2408 · TP-2408 ข้อ 1 · 3 · 6) — Bearer สมาชิก/guest 401 ทุกเส้น ข้อมูลไม่เปลี่ยน · อักขระ HTML ไป-กลับเป็นข้อความ · แก้แล้วเกมถัดไปสุ่มค่าใหม่ครบ 3 โหมด' },
  { file: 'entity-difficulty.test.js', needsDb: true, modes: ['full', 'beta'], name: 'คลังคำสองระดับ ง่าย/ยาก บนฐานที่มีแถว กลาง จริง (T-2904 · T-2902 · §2.16 (ข) · R-26 · TP-2.16) — ไม่มี response ใดมี กลาง · กรอง/สุ่ม/นับ ยาก รวม กลาง · ระดับของคู่ · เขียน กลาง = 400 · quiz ยัง 3 ระดับ · seed ไม่แทรก กลาง (ฐานชั่วคราว ต้องมี CREATEDB)' },
  { file: 'admin-reports.test.js', needsDb: true, modes: ['full', 'beta'], name: 'หน้ารายงานแอดมิน (API) — T-2406 · TP-2406 · 401 ทุกเส้น · นับรายงานทั้งหมด/ผู้รายงานไม่ซ้ำ (MD-8) · ข้อความครบ · MD-13 null ไม่ใช่ 0 · guest เห็น (MD-10) · ปิดบัญชีแล้ว socket หลุดทันที' },
  { file: 'moderation.test.js', needsDb: true, name: 'เซ็นเซอร์คำใบ้ *** · รายงานผู้เล่น · หน้าแอดมิน · ปิดบัญชีด้วยมือ' },
  // สองชุดนี้สร้างฐานชั่วคราว fbs_migtest_* เอง (role ต้องมี CREATEDB — MIGTEST_ADMIN_URL) ไม่แตะฐาน dev
  { file: 'report-quota-scope.test.js', needsDb: true, name: 'โควตารายงานต่อห้อง/ต่อบัญชี — ต่อ socket ใหม่ไม่ได้โควตาใหม่ · ห้องใหม่ได้โควตาใหม่ (T-1007 · TP-1004 ข้อ 4/8 · MD-9)' },
  { file: 'reports-purge-context.test.js', needsDb: true, name: 'สคริปต์ล้างข้อความรายงาน reports:purge-context (T-1010 🔒 · TP-1010 · MD-12) — ล้างเฉพาะ context_text ที่พ้น 90 วันจากวันที่รายงาน · ไม่ลบแถว · --dry-run · ค่าผิดรูปไม่รัน' },
  { file: 'matchmaking.test.js', needsDb: true, name: 'คิวสุ่มหาผู้เล่น MM-1…MM-12 · หัก 2/คน ตอนเกมเริ่ม · ไม่มีใครเสียเมื่อล้ม · คำสั่งซ้อนระหว่างหัก (review.md #145)' },
  { file: 'headsup-finish.test.js', needsDb: true, modes: ['full', 'beta'], name: 'Heads Up ใน beta (T-2721 🔒 · RM-19) — หมวดที่ยังไม่ซื้อล็อก เล่นไม่ได้ · deckToken/minSec (U-46) · POST /finish ได้กรอบ · 400 ไม่รั่ว · 500 เมื่อแจกล้ม · แอดมินปฏิเสธเมื่อไม่มีคีย์ · ไม่นับใน dashboard' },
  { file: 'beta-frame-notify.test.js', needsDb: true, modes: ['full', 'beta'], name: 'แจ้งกรอบ beta ครั้งแรก ฝั่ง server (T-2722 🔒 · RM-17 · TP-2722) — socket betaFrameGranted ถึง user:<id> ของผู้ได้คนเดียวหลัง COMMIT · ได้แล้ว/เกมที่สอง/แจกล้ม/INSERT ล้มจริง = ไม่มี event เกมยังจบ · full ไม่แจกไม่ส่ง · repository RETURNING' },
  { file: 'headsup.test.js', needsDb: true, name: 'ทายนักเตะบนหัว — หมวด · ปลดล็อคด้วยเหรียญ · สิทธิ์แจกชุด · แอดมินจัดการหมวด' },
  { file: 'headsup-admin-page.test.js', needsDb: true, modes: ['full', 'beta'], name: 'หน้าแอดมิน Heads Up · หมวด กับฐานจริง (T-2407 · TP-RM19 ข้อ 13a 13b) — body จริงของหน้า: แก้ชื่อ/รายชื่อแล้วหน้าตา ราคา ฟรี/ต้องซื้อไม่เปลี่ยน · ปิด/เปิดไม่ล้างรายชื่อ · หมวดใหม่ฟรีและผู้เล่นเห็นทันที' },
  { file: 'mode-rewards.test.js', needsDb: true, name: 'สถิติโหมดทายคำถาม/ใครคือใคร — คะแนนสูงสุดชนะ · เล่นจบไม่ได้เหรียญ (CF-10)' },
  // ใช้ฐานชั่วคราวเช่นกัน — 0002_mobile_app.sql ผ่าน runner: CHECK · UNIQUE · ตาราง IAP/SSV · แต้มอันดับ · ราคา hard (T-1301 · TP-1301)
  { file: 'mobile-schema.test.js', needsDb: true, name: 'schema ของ 0002_mobile_app — users · IAP · SSV · แต้มอันดับ · item_catalog (ฐานชั่วคราว)' },
  // ใช้ฐานชั่วคราว fbs_migtest_* ที่สร้าง/ลบเอง ไม่แตะฐาน dev · ต้องมี pg_dump และ role ที่ CREATEDB ได้ (หรือตั้ง MIGTEST_ADMIN_URL) — ไม่มี = ล้ม ไม่ข้าม
  { file: 'migrate.test.js', needsDb: true, name: 'migration runner MR-AC-1…13 — schema_migrations · baseline · ธง irreversible · ด่านบูต (ฐานชั่วคราว)' },
  { file: 'account-deletion.test.js', needsDb: true, modes: ['full', 'beta'], name: 'ลบบัญชี (F-18 · DL/WD) — ยกเลิกใน 7 วัน · ครบกำหนดลบจริงทุกตาราง · cancelToken · ลบคนอื่นไม่ได้ · ตัวกวาด · เว็บ · แอดมิน (ฐานชั่วคราว)' },
  { file: 'player-block.test.js', needsDb: true, modes: ['full', 'beta'], name: 'บล็อกผู้เล่น (F-18 · BL) — ส่งเฉพาะผู้บล็อก · คิวไม่จับคู่กันทั้งสองทิศและไม่ค้าง · รวม guest (ฐานชั่วคราว)' },
];

const selected = SUITES.filter((s) => withDb || !s.needsDb);
const skipped = SUITES.filter((s) => !selected.includes(s));

// design.md RM-12: ชุดเดิมรันในโหมด full (ไม่ตั้ง = beta ซึ่งปิดเหรียญ/ร้าน/ตารางคะแนน) · ตั้ง RELEASE_MODE จากภายนอกได้เมื่ออยากดูพฤติกรรม beta
// ชุดที่ประกาศ `modes` (เส้นที่เปิดทั้งสองโหมด — dashboard/คลังคำของแอดมิน) รันทุกโหมดที่ประกาศ · ตั้ง RELEASE_MODE จากภายนอก = รันโหมดนั้นโหมดเดียว
const runs = selected.flatMap((suite) => {
  const modes = process.env.RELEASE_MODE ? [process.env.RELEASE_MODE] : suite.modes || ['full'];
  return modes.map((mode) => ({ suite, mode, label: suite.modes && !process.env.RELEASE_MODE ? `${suite.name} [${mode}]` : suite.name }));
});

let failed = 0;
for (const { suite, mode, label } of runs) {
  console.log(`\n${'='.repeat(70)}\n▶ ${label} (${suite.file})\n${'='.repeat(70)}`);
  const result = spawnSync(process.execPath, [path.join(__dirname, suite.file)], { stdio: 'inherit', env: { ...process.env, RELEASE_MODE: mode } });
  if (result.status !== 0) {
    failed += 1;
    console.log(`✗ ${label} — exit ${result.status}`);
  }
}

console.log(`\n${'='.repeat(70)}`);
if (skipped.length > 0) {
  console.log(`ข้ามไป ${skipped.length} ชุด (ต้องมี Postgres — รันด้วย \`npm run test:db\`): ${skipped.map((s) => s.file).join(', ')}`);
}
console.log(failed === 0 ? `✓ ผ่านครบ ${runs.length} รอบ (${selected.length} ชุด)` : `✗ ไม่ผ่าน ${failed} จาก ${runs.length} รอบ (${selected.length} ชุด)`);
process.exit(failed === 0 ? 0 : 1);
