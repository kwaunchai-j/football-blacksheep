# review/phase-10.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-11-26 (วันที่ตามคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน)
โดย `qa-engineer` ตาม `policies/documentation.md` §4 — ถูกแทนที่ด้วยรอบ verify **2026-11-26 (TARGETED · T-1303 · T-801 หลังแก้เอกสาร #44 · #42)** ใน `review.md`
· ไม่มีใครเปิดไฟล์นี้ตอนเริ่มงานตามปกติ · สถานะล่าสุดของ Open Issue อยู่ใน `review.md` เสมอ

---

## Verification Summary — 2026-11-26 (FULL · เฟส 13 🔒 Auth ของแอป ฝั่ง server · T-1301…T-1308 + T-2508)

> วันที่ 2026-11-26 มาจากสภาพแวดล้อมของ session — **ผู้ใช้ยังไม่ได้ยืนยัน**

**Verify mode: FULL** · effort: เต็มเฟส (ทุกงานในเฟส 13 + ด่านของคน T-2508) · `deterministic_gate`: **ปิด** — QA รันด่านกลไกครบชุดเอง (ตารางด้านล่าง) ไม่ได้รับผลแบบมีโครงสร้างมา
**เกณฑ์ที่เทียบ** (Knowledge repo · อ่านอย่างเดียว): `design.md` `§2.9`–`§2.14` (Data Model ทั้งหมด) · `§3.13` MA-1…MA-15 · `§3.14` · `§4.1` · `§4.2` MR-4/MR-6/MR-14/MR-16 · `§7` R-6 · R-16 · `plan.md` เฟส 13 + Plan Summary + Sequencing Notes (ข้อ 10–12 · 19 · 21–22) + Unresolved Questions · `test-plan.md` TP-1301 · TP-1302 · TP-1307 · TP-1308 · `security.md` #24 · #28 (Accepted by user)
**ผู้ส่งงาน**: `backend-engineer` (รายงานผ่าน orchestrator — ไม่ได้เขียนลงไฟล์นี้)

### ด่านกลไก (QA รันเองทั้งหมด)

| ด่าน | ผล |
|---|---|
| `check-status-sync.js` | exit 0 ("ไม่มี `plan.md` ใต้ `_docs/module/`" — three-repo mode · แผนอยู่ Knowledge repo) |
| `npm run lint` | ✅ exit 0 · 0 error / 0 warning |
| `npm run typecheck` | ✅ exit 0 |
| `npm run build` | ✅ exit 0 (build ของ `client/` ที่ยังไม่ลบ — T-2105) |
| `npm test` (ไม่ใช้ DB) | ✅ 10/10 ชุด · ข้าม 13 ชุดที่ต้องมี DB |
| `static-analysis-gate.js` | ✅ PASS ทุกด่าน (`test` · `security_scan` · `dependency_scan`) — **ไม่ใช่การปิดด่านความปลอดภัย** |
| `check-schema-contract.js` | ไม่มี `schema.prisma` (สแตกนี้ใช้ SQL migration) → ใช้การเทียบ schema จริงบนฐานชั่วคราวแทน (หัวข้อถัดไป) |
| `npm run test:db` บน **cluster PG 17.4 ชั่วคราวของ QA** (port 54341 · `fsync=off` · trust · ฐาน `qa5app` ที่ `npm run db:migrate` รัน `0001_baseline` → `0002_mobile_app` แล้ว · `DATABASE_URL`/`MIGTEST_ADMIN_URL` ตั้งเฉพาะการรันนี้) | รอบแรก **18/23 ชุดผ่าน** — 5 ชุดล้ม (`coins-regression` 39/46 · `items` 35/44 · `moderation` · `matchmaking` · `mode-rewards`) **ทั้งหมดเพราะฐานใหม่ไม่มีคลังคำ/คำถาม** (`ฐาน dev มีคู่คำชั้นยาก 0 คู่` · `gameStarted` timeout) ไม่ใช่เพราะโค้ดรอบนี้ → รัน `npm run db:seed` บนฐานชั่วคราวแล้วรัน 5 ชุดนั้นซ้ำ: **46/46 · 44/44 · 31/31 · 32/32 · 37/37** = **23/23 ชุดผ่าน** · `migrate.test.js` 235/235 (รันครั้งเดียว) · `auth-bearer` 106/106 · `auth-providers` 67/67 · `mobile-schema` 69/69 · `security-headers` 21/21 · `public-name` 42/42 · `profile-frames` 69/69 · `ranking` 30/30 · `coin-faucet` 50/50 · **cluster ถูกหยุดและลบทิ้งแล้ว** (ไม่มีอะไรฟังพอร์ต 54341) |
| ฐาน dev (`localhost:5432/football_blacksheep`) | **อ่านอย่างเดียว**: `--status` + `--dry-run` เท่านั้น (ผลที่ T-2508) · **ไม่ได้ migrate · ไม่ได้รัน `test:db` บนฐาน dev** · รอบนี้ไม่เพิ่มแถวใดในฐาน dev |

### เทียบ `0002_mobile_app.sql` กับ `design.md` `§2.9`–`§2.13` ทีละบรรทัด (schema ที่เกิดจริงบนฐานชั่วคราว · `information_schema` + `pg_constraint` + `pg_indexes`)

| design | ที่เกิดจริง | ผล |
|---|---|---|
| §2.9 ก `account_kind TEXT NOT NULL DEFAULT 'member'` + CHECK `('guest','member')` | `text · NO · 'member'::text` · `users_account_kind_check` ตรง | ✅ |
| §2.9 ข `google_id`/`email`/`display_name` DROP NOT NULL · UNIQUE ของ `google_id` คงอยู่ | ทั้งสามเป็น `YES` (nullable) | ✅ |
| §2.9 ค `apple_id TEXT UNIQUE` | `users_apple_id_key UNIQUE (apple_id)` | ✅ |
| §2.9 ง `guest_device_hash TEXT UNIQUE` | `users_guest_device_hash_key` | ✅ |
| §2.9 จ `merged_into_user_id BIGINT REFERENCES users(id)` | `bigint · YES` · `users_merged_into_user_id_fkey` | ✅ |
| §2.9 ฉ `users_identity_check` | `pg_get_constraintdef` ตรงทุกเงื่อนไข (member: google หรือ apple + hash NULL · guest: google/apple NULL) | ✅ |
| §2.9 ช CHECK `reason` 14 ค่า | ตรงทั้ง 14 ค่าและลำดับ · เป็น superset ของ 10 ค่าใน `0001_baseline.sql:182-184` | ✅ |
| §2.10 `iap_products` · `iap_purchases` · `iap_store_notifications` + 3 index | ทุกคอลัมน์/CHECK/UNIQUE/FK ตรง (รวม `CHECK (platform <> 'google' OR purchase_token IS NOT NULL)` · `clawback+shortfall <= coins`) · `iap_purchases_token_idx` partial UNIQUE · `iap_purchases_user_idx` · `iap_purchases_review_idx` partial · ไม่มี ON DELETE CASCADE · ไม่ INSERT สินค้า | ✅ |
| §2.11 `ad_reward_tickets.ssv_transaction_id TEXT UNIQUE` · `ad_unit TEXT` · `ad_ssv_callbacks` + index | ตรง · `outcome` CHECK 6 ค่า · ไม่มี UNIQUE บน `transaction_id` | ✅ |
| §2.12 `origin` · `game_score` · `rank_points` + `sgr_origin_check` · `sgr_rank_points_check` · `sgr_points_hard_only` · `season_points` + `player_season_stats_points_check` | ตรงทุกตัว | ✅ |
| §2.12 index ขึ้นต้น `(season_id, season_points DESC, games_won DESC, games_played DESC)` (ชื่อเป็นของ engineer) | `player_season_stats_points_rank_idx` ตรง · ตัวเดิม `player_season_stats_rank_idx` ยังอยู่ (design ไม่สั่งถอด · T-1902 เปลี่ยนคิวรี) | ✅ |
| §2.13 `guest_allowed BOOLEAN NOT NULL DEFAULT false` · `hard_mode_pass` = 5 + `true` · `headsup_cat_%` = `true` · `hard_mode_unlock`/`rename_card` คง `false` | `hard_mode_pass 5 t` · `hard_mode_unlock 100 f` · `rename_card 50 f` | ✅ |
| §2.14 / §4.1 ขั้น 10 (DROP `payments`) **ต้องไม่อยู่ในไฟล์นี้** | `to_regclass('payments')` ยังอยู่หลังรัน | ✅ |
| §4.1 ลำดับ 1→9 (ขั้น 4 หลัง 1–3) · MR-4 ไม่มี `BEGIN`/`COMMIT`/`ROLLBACK` | ตรง (`0002_mobile_app.sql:15-150`) | ✅ |

**การตรวจไฟล์ migration ก่อนรันตามมาตรการชดเชยของ sec #28 (Accepted by user)**: อ่าน `0002_mobile_app.sql` ครบ 150 บรรทัด — **ไม่มี** `DO` · `EXECUTE` · `DROP TABLE/COLUMN/TYPE/…` · `TRUNCATE` · `DELETE` · `ALTER COLUMN … TYPE` · มีแค่ `DROP CONSTRAINT IF EXISTS` ที่ตามด้วย `ADD CONSTRAINT` ทันที (ตัวเดียวที่มีอยู่ก่อนคือ `coin_transactions_reason_check` ซึ่งถูกแทนด้วย superset) และ `UPDATE item_catalog` 2 คำสั่งตาม `§2.13` (ถอยได้ — ราคา `hard_mode_pass` กลับเป็น 2 ด้วย `UPDATE`) · ไม่ติดป้าย `-- migrate:irreversible` ถูกต้อง · sha256 ของไบต์ไฟล์ ณ รอบนี้ `95b3a5e14ae2a9b1…`

### Mutation ที่ QA รัน (preload แทนเนื้อไฟล์ตอนโหลด · ไม่ได้แก้ไฟล์จริง · รันกับ `tests/auth-bearer.test.js` บนฐานชั่วคราว)

| # | กลายพันธุ์ | ผล |
|---|---|---|
| M-1 | `resolveUserFromClaims` ไม่เทียบ `token_version` (รับ token ที่ `tv` เก่า) | ✅ ถูกจับ — 100/106 (6 ข้อล้ม: `tv` ผิด · token เก่าหลังเพิ่ม `token_version` · หลัง logout · ทุกเครื่อง …) |
| M-2 | Google: `verifyIdToken` ไม่ส่ง `audience` (ข้ามการตรวจ `aud`) | ✅ ถูกจับ — 105/106 (`aud ผิด → 401` ได้ 200) |
| M-3 | socket: ปล่อย handshake ที่ไม่มี token ผ่าน | ✅ ถูกจับ — 100/106 (ไม่มี token · auth ว่าง · token ไม่ใช่สตริง · token ใน cookie อย่างเดียว …) |
| M-4 | Apple: ตัดการตรวจ `nonce` | ✅ ถูกจับ — 103/106 (nonce ผิด · rawNonce ผิด · มีบัญชีหลุดเข้าฐาน 2 แถว) |
| M-5 | Apple: ตัด `audience` ออกจาก `jwt.verify` | ✅ ถูกจับ — 104/106 |
| (M-6) | ให้ `requireAuth` อ่าน token จาก cookie | **ไม่นับ** — การกลายพันธุ์ของ QA เองทำให้ Bearer ถูกต้องล้มด้วย (401/401) จึงไม่ใช่หลักฐานว่าเทสต์จับได้ · การไม่รับ cookie ยืนยันด้วยเคสตรงใน `auth-bearer` [1]/[2] แทน |

### Contract checks (เทียบโค้ดจริง)

| สัญญา | โค้ด | ผล |
|---|---|---|
| MA-4 Bearer เท่านั้น · ถอด cookie ทั้งชุด · claim `kind` ไม่ใช้ตัดสิทธิ์ · `token_version` ยังเตะ | `auth/tokens.js:10-35` (HS256 ล็อก · `issuer`) · `requireAuth.js:12-22` · `authService.js:92-99` อ่าน `account_kind` จากฐาน · ไม่มี `cookie`/`AUTH_COOKIE`/`COOKIE_SECURE` เหลือใน `server/src` · `cookie-parser`/`cors` ถอดจาก `server/package.json` (lockfile: −32 บรรทัด +1 ซึ่งเป็น `pg-connection-string` ของเฟส 25) | ✅ |
| MA-6 ทุก socket ต้องมี token | `realtime/index.js:30` `io.use(authenticateHandshake)` · `:54-66` ไม่มี/ผิด/ฐานล่ม → ปฏิเสธ | ✅ (ดู #46) |
| MA-7 audience หลายค่าจาก `GOOGLE_CLIENT_IDS` · `FATAL_IN_PRODUCTION` | `googleVerify.js:14-31` · `config/env.js:62` · `:144` | ✅ |
| MA-8 Apple: JWKS · `iss` · `aud`=`APPLE_BUNDLE_ID` · `exp` · `nonce`=sha256(`rawNonce`) · `apple_id`=`sub` | `appleVerify.js:78-115` · alg ล็อก RS256 (`:90`) · URL JWKS ตรึงในโค้ด (`:20`) · ข้อความ error เดียวทุกกรณี | ✅ (ดู #47) |
| MA-9 ห้ามจับคู่ด้วยอีเมล | `authService.js:53-87` หาเฉพาะ `google_id` / `apple_id` · เทสต์ [6] สองแถวอีเมลเดียวกัน | ✅ |
| MA-10 ถอด `client/dist` · CSP เว็บ · GIS · CORS · คง `PUBLIC_URL` · ไม่ลบ `client/` | `app.js:18-42` · `env.js:48-50` · `client/` ยังอยู่ | ✅ (`/admin` ยังไม่มี — T-2401 · ดู Unverified 44) |
| MA-11 รายการเส้นที่ไม่ต้องมี Bearer | `routes/*.js` ทุกเส้นมี `requireAuth` ยกเว้น `/health` · `/auth/google` · `/auth/apple` · `/leaderboard` · เส้นแอดมิน (`requireAdmin`) · `GET /auth/config` ถอด · `auth-bearer` [1] วนจาก router จริง | ✅ |
| MA-14 `GET /api/auth/me` คืน `{ id, kind, publicName, needsName, email\|null, provider, coins, … }` ห้ามมี `displayName` | ฟิลด์ครบ ไม่มี `displayName` (`authService.js:18-32`) · **แต่ห่อเป็น `{ user: {...} }`** (`authController.js:38`) | ⚠️ **#44 → `system-analyst`** |
| LB-1 / R-6 `/api/leaderboard` สาธารณะ · เทสต์ no-PII ห้ามลด | `leaderboardRoutes.js:7` ไม่มี `requireAuth` · `profile-frames` [6b] ของ payload สาธารณะ **8 ข้อ (HEAD `633d5cf`) → 10 ข้อ** · ข้อ "ชื่อสาธารณะไม่ใช่ชื่อจริง" ถูกรวมเป็นข้อที่เข้มกว่า (`:148`) · ข้อที่หายไปจาก HEAD คือข้อของรูป Google/`viewerIsMember` ซึ่งถอดตั้งแต่ T-503 (AV-2 · LB-6) ไม่ใช่รอบนี้ · บวก `auth-bearer` สแกน `displayName`/`google_id` ทั้ง payload | ✅ (QA ไล่รายการ "17 ข้อ" ต้นฉบับ 2026-09-10 ทีละข้อไม่ได้ เพราะไฟล์เทสต์ส่วนหนึ่งไม่อยู่ใน git — เทียบได้กับ HEAD เท่านั้น) |
| §4.1 "ต้องเปลี่ยนพร้อม migration" | `coinReasons.js:14-17` label 4 ค่า · NULL ของ identity รับได้ทุกจุด (`userRepository.js:9-46` · `authService.js:27`) · **`rankingQuery.js` CTE ใหม่ยังไม่เปลี่ยน** — plan ให้ T-1902 · คอลัมน์ใหม่มี DEFAULT จึงไม่ล้ม (ยืนยัน: `ranking` 30/30 บน schema หลัง 0002) | ✅ · หมายเหตุถึง SA (Knowledge sync 40) |

### การตัดสินใจที่ engineer ทำเอง — เทียบสัญญา

| เรื่อง | ผลของ QA |
|---|---|
| `/api/auth/me` คืน `{ user }` | **ไม่ตรงตัวอักษรของ MA-14 / TP-1308 ข้อ 11** → #44 · QA ไม่ให้โค้ดชนะเอกสาร · ต้นทุนต่ำ (ยังไม่มีแอปเรียก) |
| `needsName` แทน `publicNameSet` | ✅ ตรง MA-14 (มี `needsName` ในรายการ) · guest ไม่เคย `needsName` (GA-1) |
| ไม่มี `APPLE_BUNDLE_ID` บน production แค่เตือน (`env.js:162`) | ไม่ขัด MA-8 (MA-7 สั่ง fatal เฉพาะ Google) · ล้มแบบปิด (401 ทุกคำขอ Apple) · **ถ้าแอป iOS ออกพร้อมปุ่ม Apple แล้วลืมตั้ง = Apple ล็อกอินไม่ได้แบบเงียบ** → SA ตัดสิน (Knowledge sync 40) |
| ข้อความไทยของ 4 เหตุผลเหรียญ (`coinReasons.js:14-17`) | design ไม่กำหนดถ้อยคำ · เป็นข้อความที่ผู้ใช้เห็นในประวัติเหรียญ (CH) → BA/SA รับรองถ้อยคำได้ ไม่บล็อก |
| ชื่อ index `player_season_stats_points_rank_idx` · คง index เดิมถึง T-1902 | ✅ `§2.12` ให้ชื่อเป็นของ engineer และไม่สั่งถอดตัวเดิม |
| ไม่เสิร์ฟ `/admin.html` จนถึง T-2401 | สอดคล้อง MA-15 ("แยกจาก `client/`") — หน้าเดิมอยู่ใน `client/public/` · ผลข้างเคียง: ไม่มี UI ตรวจรายงานผู้เล่น (MD-8) จนถึง T-2401 → Unverified 44 |

### เทสต์ที่ถูกแก้เพราะยังไม่มีบัญชี guest (ก่อน T-1401) — ตรวจว่าถอดมีเหตุผลและไม่ทิ้ง AC ปัจจุบัน

| ไฟล์ | ที่เปลี่ยน | ผลของ QA |
|---|---|---|
| `coins-regression` | [4] "socket ไม่ล็อกอินสร้างห้อง" → ไม่มี token/ token มั่ว ถูกปฏิเสธ + สมาชิกสร้างฟรี · [10] ส่วน "guest ไม่มีสถิติ" (RK-12) ย้ายไป T-1402/TP-1904 ข้อ 13 | มีเหตุผล — พฤติกรรมเดิม (socket ไม่มีบัญชี) ไม่มีอยู่แล้วตาม MA-6 · RC-1 ยังถูกตรวจด้วยสมาชิก · **ช่องว่างชั่วคราว**: RK-12 ไม่มีเทสต์จนถึง T-1405/T-1406 (Unverified 42) |
| `items` | เคส guest ห้อง Hard ย้ายไป T-1503/TP-1405 · ราคา `hard_mode_pass` อ่านจากแคตตาล็อก (5 หลัง 0002) | มีเหตุผล (Q-12 เปลี่ยนกติกา guest แล้ว) · ไม่ hard-code ราคา ✅ |
| `public-name` (43→42) | เคส "socket ไม่ล็อกอินได้ชื่อ guest ตอนเข้าห้อง" → สมาชิกสองคนเข้าห้อง + PN-10 ตรวจที่ `nextGuestName()` | มีเหตุผล (PN-10 ชื่อ guest ผูกกับบัญชีตอนสร้าง — GA-1/T-1401) · ไม่มีข้อของ LB-3/LB-4 หายไป |
| `moderation` | ผู้รายงานเป็นสมาชิก (เดิม guest ที่ `reporter_user_id = NULL`) · เคส guest กลับมากับ GA-11/T-1405 | มีเหตุผล |
| `profile-frames` · `headsup` · `matchmaking` · `migrate` | ล็อกอินด้วย Bearer / handshake token · `matchmaking` คิวสมาชิกเท่านั้นยังตรวจด้วยบัญชีสมาชิก | ✅ ไม่พบ AC ปัจจุบันที่ถูกทิ้ง · ชุด no-PII ของตารางคะแนนไม่ลด (ดู Contract checks) |

## Verified File Manifest

ไฟล์ที่อ่านจริงในรอบนี้: `server/src/db/migrations/0002_mobile_app.sql` (150) · `0001_baseline.sql:182-184` · `server/src/auth/tokens.js` (37) · `googleVerify.js` (33) · `appleVerify.js` (133) · `authService.js` (101) · `server/src/api/middlewares/requireAuth.js` (24) · `controllers/authController.js` (41) · `controllers/leaderboardController.js` · `controllers/reportController.js:28-37` · `routes/*.js` ทุกไฟล์ (บรรทัดประกาศเส้น) · `validators/authValidator.js` (44) · `server/src/app.js` (44) · `realtime/index.js` (74) · `config/env.js` (บรรทัด auth/FATAL) · `shared/coinReasons.js` · `db/repositories/userRepository.js:1-46` · `game/random.js:13-18` · `server/package.json` · `.env.example:7-16` · ชื่อคีย์ใน `.env` (ไม่ได้อ่านค่า) · `tests/lib/auth-stub.js` · `tests/auth-bearer.test.js` (รายการ check) · `tests/mobile-schema.test.js` (หัวข้อ) · `tests/run.js` (SUITES) · ส่วนที่ถูกแก้ของ `coins-regression` · `items` · `public-name` · `profile-frames` [6b]

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| T-1301 🔒 | ✅ Verified | schema จริงตรง `§2.9`–`§2.13` ทุกบรรทัด (ตารางด้านบน) · ลำดับ `§4.1` 1–9 · ไม่มีขั้น 10 · MR-4 · รอบสองไม่มีไฟล์ค้าง · `mobile-schema` 69/69 (TP-1301 ข้อ 1–9) · ตรวจไฟล์ก่อนรันตามมาตรการชดเชย #28 แล้ว · **ยังไม่ได้รันบนฐาน dev (ด่านของคน)** · พึ่ง T-2508: ส่วนที่ MR-14 ต้องการ (runner + baseline บนฐาน dev) **เสร็จจริง** — ส่วนที่ค้างของ T-2508 (MR-16) ไม่เกี่ยวกับไฟล์นี้ |
| T-1302 | ✅ Verified | label 4 ค่าตรง CHECK (`coin-faucet` 50/50 · `auth-bearer` [8]) · ทุกจุดที่อ่าน `google_id`/`email`/`display_name` รับ NULL · แถว identity NULL เรียก `/me` · profile · wallet · history · leaderboard ได้ไม่ 500 (TP-1302 ข้อ 1–2) · ข้อ 3 (ขึ้นพร้อม T-1301) = เงื่อนไข deploy · ด่านบูต MR-12 บังคับบน production |
| T-1303 🔒 | ⚠️ Partial | Bearer เท่านั้น · ถอด cookie ครบ · `kind` ไม่ใช้ตัดสิทธิ์ (TP-1308 ข้อ 3) · `token_version` เตะได้ (M-1 ถูกจับ) · MA-11 วนจาก router จริง (ข้อ 9–10 · 12) · logout ต้องมี token · leaderboard สาธารณะ · 9 ไฟล์เทสต์ย้ายเป็น Bearer · **ขาดข้อเดียว: รูปของ `GET /api/auth/me` = `{ user }` ไม่ตรง MA-14 (#44)** → `system-analyst` |
| T-1304 🔒 | ✅ Verified | handshake ปฏิเสธ ไม่มี/ผิด/หมดอายุ/`tv` เก่า/บัญชีปิด/token ใน cookie · guest (fixture) เชื่อมต่อได้ · M-3 ถูกจับ · ข้อสังเกตเรื่อง socket ที่ค้างหลัง logout/ปิดบัญชี = #46 (ไม่อยู่ใน AC) |
| T-1305 🔒 | ✅ Verified | aud หลายค่า (ตัวไหนก็ได้ผ่าน · ผิด → 401 · M-2 ถูกจับ) · `{ idToken, guestToken? }` (`guestToken` ยังไม่อ่าน — T-1403) · field เว็บ `credential` → 400 · ไม่มี `GOOGLE_CLIENT_ID` เดี่ยว · `FATAL_IN_PRODUCTION` ตรวจด้วยการบูตจริง · **UQ-17**: engineer รายงานว่าตรวจเอกสาร Google จริงแล้ว (QA ไม่ได้เห็นลิงก์) → ลิงก์ต้องไปถึง BA (Knowledge sync 41) |
| T-1306 🔒 | ✅ Verified | `iss`/`aud`/`exp`/`nonce`/ลายเซ็นผิดถูกปฏิเสธทีละข้อ (M-4 · M-5 ถูกจับ) · `apple_id`=`sub` · Apple ซ่อนอีเมล = `email null` · ล็อกอินซ้ำไม่สร้างบัญชีใหม่ · **UQ-17 (หลักฐานจาก orchestrator 2026-11-26 — QA บันทึก ไม่ได้ดึงเอง)**: JWKS จริงที่ `https://appleid.apple.com/auth/keys` มี 3 คีย์ ทุกคีย์ `kty RSA` `alg RS256` = ตรงกับที่โค้ดล็อก RS256 · หน้า "Verifying a user" ของ Apple ระบุ `nonce` · `iss = https://appleid.apple.com` · `aud = client_id` · `exp` = ตรง MA-8 · หน้าเดียวกันเขียน "JWS E256" ซึ่งไม่ตรงกับคีย์จริง → #47 |
| T-1307 | ✅ Verified | ไม่เสิร์ฟ `client/dist` · ไม่มี CSP/COOP ของเว็บ · ไม่มี GIS · ไม่มี CORS · `PUBLIC_URL` คง · `client/` คง (TP-1307 ข้อ 1–2) · `security-headers` 21/21 · ส่วน AdSense ของ `display-ads` ถอด · TP-1307 ข้อ 3 (`/admin`) เป็นของ T-2401/TP-M23 |
| T-1308 🔒 | ✅ Verified | ครบทุกข้อใน AC ของแผน: ไม่มี token (HTTP + socket) · Bearer ผิด/หมดอายุ/`tv` เก่า · Google aud ผิด · Apple `nonce`/`aud`/`iss` ผิด · อีเมลเดียวกันสองบัญชี · leaderboard ไม่มี token · `auth-bearer` 106 + `auth-providers` 67 ข้อ · mutation 5/5 ที่นับได้ถูกจับ · SUITES ใน `tests/run.js` อัปเดตแล้ว |
| T-2508 (ด่านของคน) | ⚠️ Partial | **ส่วน baseline ยืนยันแล้วด้วยการรันอ่านอย่างเดียวของ QA**: `--status` → `tracked` · `0001_baseline [baseline] 2026-11-26T06:13:41.000Z` · ค้างแค่ `0002_mobile_app` · `--dry-run` → "จะรัน 1 ไฟล์ … ไม่ได้เขียนอะไรลงฐาน" (การตรวจทั้งชุดก่อนรันผ่าน = checksum ของ `0001_baseline` ตรงไฟล์ · ไม่มี `checksum_mismatch`) · การอนุมัติของผู้ใช้ ("รับ #28 ไปต่อ") **QA ไม่ได้เห็นเอง** — บันทึกตามที่ orchestrator แจ้งและ `security.md` บันทึกการตัดสินใจ #28 + T-2508 · **ส่วนที่ยังไม่มีหลักฐาน: MR-16 — การยืนยันย้อนหลังว่าผู้ใช้อนุมัติการรันบนฐาน dev ของ T-204 และ T-505** (AC ของ T-2508 · `design.md` MR-16 "เอกสารนี้ปิดแทนไม่ได้") → **ผู้ใช้** |

## Issues Found

| # | ระดับ | เรื่อง | ส่งให้ |
|---|---|---|---|
| #44 | Minor (contract gap) | `/api/auth/me` คืน `{ user: {...} }` แต่ MA-14 / TP-1308 ข้อ 11 เขียน `{ id, kind, … }` | `system-analyst` รับรอง `{ user }` (ตรงกับรูป `{ token, user }` ของ login) แล้ว `test-planner` แก้ TP-1308 ข้อ 11 — หรือ `backend-engineer` แผ่ฟิลด์ออก |
| #45 | Low | `auth-bearer` INSERT แถว guest (identity NULL) เป็น fixture — ถ้ารัน `test:db` บนฐาน dev หลัง 0002 แล้ว process ถูก kill ก่อน cleanup แถว NULL ค้าง = ถอยขั้น 3 ของ `§4.1` ไม่ได้โดยไม่ลบ | `backend-engineer` / ผู้ใช้ (ข้อตกลงว่ารัน `test:db` บนฐานไหน — เกี่ยวกับ #38) |
| #46 | Minor 🔒 | socket ที่เชื่อมต่ออยู่แล้วไม่ถูกเตะเมื่อ logout / ปิดบัญชี (`token_version` เพิ่ม) — ตรวจเฉพาะตอน handshake · ไม่ใหม่ (สมัย cookie ก็เป็น) แต่คอมเมนต์ `reportController.js:28` อ้างว่า "หลุดจากระบบทันที" | `security` ให้ระดับ → `system-analyst` (MD-7) |
| #47 | Info → SA/`security` | Apple: (ก) เอกสารเขียน "JWS E256" แต่คีย์จริงเป็น RS256 — โค้ดล็อก RS256 ถ้า Apple เพิ่ม/เปลี่ยนเป็นคีย์ EC ล็อกอิน Apple ล้มทั้งหมด (ล้มแบบปิด) (ข) ตอน Apple ล่ม แคชหมดอายุ + ดึงไม่ได้ → ทุกคำขอพยายามดึงใหม่ (timeout 5 วิ) ก่อนใช้แคชเก่า (`appleVerify.js:47-62`) | `system-analyst` (UQ-17 ระบุให้ส่ง SA เมื่อเอกสารไม่ตรง) · `security` ดูประกอบ |

### สิ่งที่ `security` ต้องดู (QA ไม่ปิดด่านความปลอดภัย — มีเพียง `security` ที่ปิดได้)

1. **🔒 เฟส 13 ทั้งเฟส** — ชั้นยืนยันตัวตนเปลี่ยนทั้งระบบ: `tokens.js` (HS256 ล็อก · `issuer` · อายุ 30 วัน `env.js:57`) · `requireAuth` · handshake socket · Google `verifyIdToken` หลาย audience · Apple JWKS (URL ตรึง · แคช/รีเฟรช · `kid` ไม่รู้จักดึงใหม่ได้นาทีละครั้ง · alg RS256) · validator (ขนาด token ≤ 8192 · `rawNonce` ≤ 512 · `fullName` ตัดอักขระควบคุม)
2. **#46** socket ค้างหลัง logout/ปิดบัญชี · **#47** ความทนทานของตัวตรวจ Apple
3. `APPLE_BUNDLE_ID` ว่างบน production แค่เตือน · `GOOGLE_CLIENT_IDS` fatal
4. `security.md` **#24** ยังเปิด: `requireAuth` วันนี้ = "มี token" ไม่ใช่ "เป็นสมาชิก" (คอมเมนต์ `requireAuth.js:10-11` ระบุตรง ๆ) · ยังไม่มีทางสร้าง guest (ไม่มี `POST /api/auth/guest`) จึงยังไม่รั่ว · ห้ามเปิด T-1401 ก่อน T-1406
5. #28 (Accepted by user): QA ตรวจไฟล์ `0002_mobile_app.sql` ก่อนรันแล้ว — ไม่มีรูปที่อยู่ในรายการยอมรับ

## Unverified Behaviour — รอบนี้

ดูรายการต่อเนื่องที่ `## Unverified Behaviour — undeployed phases` ข้อ 39–44 (เพิ่มรอบนี้) — โดยสรุป: token จริงของ Google/Apple จากแอปจริงทั้งเส้น · การดึง JWKS ของ Apple จากเน็ตจริง (`fetchAppleJwks` ไม่เคยถูกรันในเทสต์ — ถูกแทนด้วยชุดคีย์ของเทสต์ทุกครั้ง) · 0002 บนฐาน dev · พฤติกรรม guest ที่ย้ายเทสต์ออก · socket ค้าง · ไม่มีหน้า `/admin`

## Review Outcome

**Status:** ⚠️ Partial (FULL)

- เฟส 13: ✅ 7 จาก 8 งาน (T-1301 · T-1302 · T-1304 · T-1305 · T-1306 · T-1307 · T-1308) · ⚠️ 1 (T-1303 — #44 รูป response ของ `/me` → `system-analyst`) · ❌ 0
- T-2508: ⚠️ ส่วน baseline ยืนยันแล้ว · ส่วน MR-16 (ยืนยันย้อนหลัง T-204/T-505) ยังไม่มีหลักฐาน → **ผู้ใช้**
- 🔒 **Security gate เฟส 13 ยังเปิด** — รอ `security` ตรวจ (QA ไม่ปิด)
- **ต้องให้คนตัดสิน**: (1) รับ T-1303 แบบมีเงื่อนไขหรือส่ง #44 ให้ SA/engineer (2) ยืนยัน MR-16 (3) อนุมัติการรัน `0002_mobile_app` บนฐาน dev — **ยังไม่ได้รัน** ดูเช็กลิสต์ข้างล่าง
- mode เป็น autonomous ไม่ได้: รอบนี้ไม่ใช่ all-Verified

**ก่อนรัน `0002_mobile_app` บนฐาน dev (ด่านของคน)**

1. ผู้ใช้อนุมัติหลังดู `npm run db:migrate -- --dry-run` (วันนี้: ค้างไฟล์เดียว `0002_mobile_app`) · ไฟล์ถอยกลับได้ runner จึงไม่ `pg_dump` ให้ — จะสำรองเองก่อนก็ได้ (ทางเลือก ไม่ใช่ข้อบังคับของสัญญา)
2. **โค้ดใน working tree ตอนนี้ต้องใช้ 0002 แล้ว** (`userRepository.js:11-13` อ่าน `account_kind`/`apple_id`) — server ที่รันกับฐาน dev ปัจจุบันจะล้มทุกคำขอที่อ่านผู้ใช้ และด่านบูตนอก production แค่เตือน · ฝั่งกลับกัน รัน 0002 แล้วอย่ารัน server รุ่น `633d5cf` ต่อ (T-1301 + T-1302 ต้องขึ้นพร้อมกัน)
3. `.env` จริงมีแค่ `GOOGLE_CLIENT_ID` (เว็บ — เลิกใช้แล้ว) · ต้องเพิ่ม `GOOGLE_CLIENT_IDS` (client ID ของ iOS/Android) และ `APPLE_BUNDLE_ID` ไม่งั้นล็อกอินทั้งสองทางตอบ 401 · `client/` (เว็บ) ล็อกอินด้วย cookie ไม่ได้อีก (ตั้งใจ — MA-10)
4. หลังมีแถว guest แถวแรก (T-1401 หรือ fixture ของเทสต์ที่ค้าง — #45) ขั้น 3 ถอยไม่ได้โดยไม่ลบ guest
5. ปิด MR-16 ของ T-2508 ให้เรียบร้อย · แนะนำให้ `security` ตรวจด่าน 🔒 เฟส 13 ก่อน deploy ที่ใดที่มีผู้ใช้จริง (ฐาน dev ไม่ใช่ deploy)

**ผู้รับงานต่อ**: `security` (🔒 เฟส 13 · #46 · #47) · `system-analyst` (#44 · #47 · ข้อสังเกต `§4.1` rankingQuery · `APPLE_BUNDLE_ID` fatal หรือไม่) · `business-analyst` (UQ-17 References) · **ผู้ใช้** (MR-16 · อนุมัติ 0002 บนฐาน dev · `.env`)

