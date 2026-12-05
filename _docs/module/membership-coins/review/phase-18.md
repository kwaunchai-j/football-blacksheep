# review/phase-18.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-06 (วันที่ตามคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) · ถูกแทนด้วยรอบ TARGETED T-2708 / #69

---

## Verification Summary — 2026-12-05 (FULL · รอบเดียวต่อเฟสของเส้นทาง POC / open beta)

> วันที่ 2026-12-05 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน** · ค่าลับ/โฮสต์จริงในรอบนี้เขียนเป็น `changeme` เสมอ (ไม่มีค่าจริงในเอกสารนี้)

**Verify mode: FULL** · ขอบเขตตามที่ผู้สั่งงานส่งมา (ทุกอย่างที่สร้างหลังรอบ FULL 2026-12-04) · ไม่ขยาย · `deterministic_gate`: **ไม่ได้รับผลแบบมีโครงสร้าง** → QA รันสวีปกลไกเต็มชุดเอง (ด้านล่าง) · กติกาช่วง POC (`requirement.md` Scope · เคาะ 2026-12-04): QA หนึ่งรอบต่อเฟส · Low/Info **พักไว้จนหลัง MVP** · Critical/Important ยังเป็นด่านของคน
**effort**: อ่านโค้ดจริงทุกจุดในขอบเขต (รายชื่อไฟล์ที่ [Verified File Manifest](#verified-file-manifest)) + รันเทสต์ทุกชุด + mutation 25 ตัว (preload/transformer เท่านั้น — ไม่มีไฟล์บนดิสก์ถูกแก้)
**เกณฑ์ที่เทียบ** (Knowledge repo · อ่านอย่างเดียว): `requirement.md` Scope "รุ่นแรก (POC / MVP)" · คำตอบ Q-22…Q-28 · F-6 กรอบ beta · F-12 · `design.md` §3.17 RM-1…RM-17 · §2.15 · GA-1…GA-4 · MA-4/6/8/11/12/13/14 · MM-1/2/3/7/10/11/16 · MD-8/9/11/12 · `plan.md` "เส้นทาง MVP / POC" + แถวงานทุกงานในขอบเขต · `test-plan.md` §0 · TP-RM · TP-2708 · TP-2714 · TP-2715 · TP-2716 · TP-2718 · TP-1408 · TP-1406 · TP-1101/1102/1104 · TP-1004 · TP-1009 · TP-2001…2003 · TP-2101 · TP-2104 · TP-2107 · หัวข้อ 5 (R-17)
**schema**: `0003_event_frames.sql` **ตรงกับ `design.md` §2.15 ทุกบรรทัด** (CHECK `frames_source_check` · `frames_check` · `user_frames_source_check` + แถว `beta_tester` `asset_url` NULL · ไม่มี BEGIN/COMMIT · ไม่ติดป้าย irreversible) · CHECK เดิมของ `coin`/`rank` ไม่หลวมลง (เทียบ `0001_baseline.sql:123-133` `:255`) · ชื่อ constraint ถูก (รันผ่าน runner บนฐานว่างสำเร็จ — `DROP CONSTRAINT` ไม่มี `IF EXISTS`) · `check-schema-contract.js`: ไม่มี `schema.prisma` ("nothing to check" — ไม่ใช่หลักฐานว่าตรง) · `check-status-sync.js`: "No module with a `plan.md`" (three-repo mode)

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `static-analysis-gate.js` | **PASS** — lint · typecheck · build · test · security_scan · dependency_scan ok · format skip (ไม่มีคำสั่งใน profile) |
| `npm test` (ไม่ใช้ DB) × 4 รอบ (+1 ใน gate) | ✅ **13/13 ชุดทุกรอบ** · ไม่พบอาการสั่น |
| `RELEASE_MODE=beta npm test` · `RELEASE_MODE=full npm test` | ✅ 13/13 · ✅ 13/13 (ชุดที่ไม่ใช้ DB ไม่ขึ้นกับโหมด — ชุด `beta` จริงอยู่ใน `test:db`) |
| `mobile`: `lint` · `typecheck` · `test` | ✅ exit 0 · exit 0 · **394/394** (31 suites) |
| `expo-doctor` | ✅ **20/20** (patch ของ #65 (ข) ขยับแล้ว: `expo ~58.1.1` · `expo-router ~58.0.34`) |
| `test:db` เต็มชุด — cluster ชั่วคราว PG 17 port 54360 (`fsync=off` · trust · `db:migrate` 0001→0002→0003 + `db:seed` บนฐานชั่วคราวเท่านั้น · `MIGTEST_ADMIN_URL` ชี้ cluster เดียวกัน · ค่าตั้งต้นของตัวรัน = `RELEASE_MODE=full` ตาม RM-12) | ✅ **32/32 ชุด** · `migrate.test.js` **244/244** · `release-mode` **60/60** (ฐานชั่วคราวของตัวเอง · `beta`) · `guest-account` **53/53** · `guest-gates` 40/40 · `moderation` 91/91 · `matchmaking` 41/41 · `socket-revoke` 49/49 (รวม [8] #46) · `auth-bearer` 127/127 · `auth-providers` 152/152 · `mobile-schema` 69/69 · ที่เหลือเขียวหมด · **หยุดและลบ cluster แล้ว** |
| `guest-account.test.js` ซ้ำใน `RELEASE_MODE=beta` (กิ่ง beta ของชุดเดียวกัน) | ✅ **55/55** — guest จากเส้นจริงใน `beta`: ห้อง Hard/คิว hard ปฏิเสธ · ไม่มีสถิติของใครเลย · `/api/leaderboard` 404 · rollover `beta_skipped` · guest ที่เล่นจบได้กรอบ beta และถูกใส่ให้ · ยังถอด/เปลี่ยนเองไม่ได้ |
| ฐาน dev | `db:migrate --status`: tracked · 0001 baseline · 0002 run · **0003 run `2026-12-05T09:15:33Z`** (ผู้ใช้อนุมัติ + `pg_dump` ก่อน — ตามที่ผู้สั่งงานแจ้ง · QA ไม่ได้เห็นไฟล์สำรองเอง) · ไม่มีไฟล์ค้าง · แถว `beta_tester` (`event` · `asset_url` NULL) อยู่ · **QA ไม่ได้รัน migration** · รันเฉพาะชุดที่ล้างตัวเอง (ด้านล่าง) |

### ฐาน dev — ชุดที่ล้างตัวเอง · จำนวนแถวก่อน/หลัง

รันบนฐาน dev (`RELEASE_MODE=full` ตาม RM-12): `guest-gates` **40/40** · `moderation` **91/91** · นับทุกตารางของ `public` ก่อน/หลัง: **ทุกตารางเท่าเดิม** (`users` 1 → 1 · guest 0 → 0 · `user_frames` 0 → 0 (รวม `event` 0) · `player_reports` 0 → 0 · `season_game_results` 0 → 0 · `player_season_stats` 0 → 0 · `user_items` 0 → 0 · `coin_transactions` 3 → 3 · `item_catalog` 7 → 7 · `frames` 12 → 12 · `seasons` 3 → 3 · `game_rounds` 132 → 132) **ยกเว้น** `games` 831 → **833** (+2 · คลาสเดิมของ #33 ข) และ `guest_name_seq` 1112 → **1124** (sequence ไม่ย้อน · ไม่มีแถวค้าง · ไม่ใช่ข้อมูลผู้ใช้) · ไม่ได้รัน `release-mode`/`guest-account` บนฐาน dev (สองชุดนี้สร้างฐานชั่วคราวของตัวเองและต้องมี CREATEDB)

### Mutation (preload `Module.prototype._compile` / transformer ของ jest ที่ห่อ `babel-jest` — แทนข้อความตอนโหลดเท่านั้น · ไม่มีไฟล์บนดิสก์ถูกแก้)

| id | การกลายพันธุ์ | ชุด | ผล |
|---|---|---|---|
| S1 | เมานต์ `/wallet` ใน `beta` (beta เปิดเส้นเหรียญ) | `release-mode` (beta) | ✅ จับได้ 59/60 ("ทุกเส้นที่ปิด … ตอบ 404") |
| S2 | เมานต์ `/leaderboard` ใน `beta` | `release-mode` (beta) | ✅ 59/60 |
| S3 | `guestCreateLimiter` `skip` ทุกคำขอ (สร้าง guest ข้ามเพดาน IP) | `guest-account` (full) | ✅ 52/53 ("สร้างครบ 12 แล้วครั้งถัดไป → 429") |
| S4 | ถอดด่าน `betaFrame` ทั้ง `eventFrames.js` และ `frameRepository.js` (แจกกรอบ beta ใน `full`) | `guest-account` (full) | ✅ 52/53 ("full: guest ไม่ได้กรอบใดเลย") |
| S5 | ใส่กรอบ beta ทับกรอบที่ guest ใส่อยู่ | `release-mode` (beta) | ✅ 59/60 |
| S6 | ใส่กรอบ beta ให้สมาชิกอัตโนมัติ | `release-mode` (beta) | ✅ 59/60 |
| S7 | แจกให้บัญชีที่ปิด | `release-mode` (beta) | ✅ 58/60 |
| S8 | ปิดเพดานรายงาน (`if (false)`) | `moderation` (full) | ✅ 80/91 |
| S9 | ฝังเพดาน 3 แทนการอ่าน `REPORT_LIMIT_PER_REPORTER` | `moderation` (full) | ✅ 89/91 |
| S10 | `applyDelta` ไม่โยนใน `beta` | `release-mode` (beta) | ✅ 55/60 |
| S11 | rollover ปิดฤดูกาลใน `beta` | `release-mode` (beta) | ✅ 57/60 |
| S12 | เช็กยอดก่อนเข้าคิวใน `beta` | `release-mode` (beta) | ✅ guest ยอด 0 ได้ "เหรียญไม่พอ" แล้วชุดล้ม |
| S13 | เขียนสถิติฤดูกาลใน `beta` (ถอดทั้งด่าน repository และด่านแกะดำ) | `release-mode` (beta) | ✅ 58/60 |
| S14 | นับผู้รายงานไม่ซ้ำด้วย `reporter_user_id` อย่างเดียว (ไม่ fallback `reporter_pid`) | `release-mode` (beta) | ✅ 57/60 |
| S15 | ห้อง Hard สร้างได้ใน `beta` | `release-mode` (beta) | ✅ ได้ `roomCreated` แล้วชุดล้ม |
| S16 | handshake ฐานล่ม → `UNAUTHORIZED` (#46 ฝั่ง server) | `socket-revoke` (full) | ✅ 47/49 |
| S17 | ให้โบนัสสมัครใน `beta` (ถอดด่าน `authService` + `applyDelta`) | `release-mode` (beta) | ✅ 55/60 |
| MM1 | แอปส่ง `nickname` ไปกับ `createRoom` | mobile jest (`game*`) | ✅ 1 FAIL / 83 |
| MM2b | ค่าตอนเรียก config ไม่สำเร็จ = `full` (fail open) | mobile jest (`feature-store` · `release-mode` · `app-config`) | ✅ 8 FAIL / 44 · (MM2 รอบแรกข้อความแทนไม่ตรงเพราะการ escape ของ shell — แทนด้วย MM2b) |
| MM3 | ใช้แคชเมื่อ server ตอบผิด (5xx/404) | mobile jest | ✅ 3 FAIL / 27 |
| MM4 | กุญแจแคชไม่ผูก `API_BASE_URL` | mobile jest | ✅ 1 FAIL / 27 |
| MM5 | `401` ลบแคช | mobile jest | ⚪ รอด 27/27 — **mutant สมมูล**: ชั้น HTTP ล้าง session ก่อนถึงบรรทัดนั้น ทำให้ `stale()` (`featureStore.ts`) ออกก่อนทุกครั้ง · พฤติกรรม "401 ไม่ลบแคช" ถูกตรึงด้วยเทสต์ 2 ตัวอยู่แล้ว (ไม่ใช่ช่อง) |
| MM6 | แอปถือ `SERVICE_UNAVAILABLE` เป็น `UNAUTHORIZED` (#46 ฝั่งแอป) | mobile jest (`socket` · `services`) | ✅ 4 FAIL / 36 |
| MM7 | แสดงค่าเข้าคิวใน `beta` | mobile jest (`queue-screen`) | ✅ 1 FAIL / 7 |
| MM8 | ทางเข้าตารางคะแนนแสดงใน `beta` | mobile jest (`home-screen` · `navigation`) | ✅ 3 FAIL / 34 |

### เฟส 27 🔒 — โหมดปล่อย (server)

| ข้อสัญญา | จุดในโค้ด | ผล |
|---|---|---|
| RM-2 ค่าเดียว ตรงตัว · ไม่ตั้ง = `beta` · ค่าอื่นไม่บูต · บรรทัดตอนบูต | `config/env.js:74-87` (ตรวจตอนโหลด = ครอบ server · `db:migrate` · `db:seed` · `season:rollover`) · `:238` | ✅ `env-node-env` [7] (`Beta` · `beta ` · `prod` · ทุกทางเข้า) |
| RM-2/RM-7 จุดเดียว → `features` 12 ค่า · แช่แข็ง · ไม่รับค่าจากคำขอ | `config/features.js:8-41` · grep: ไม่มีไฟล์ใดนอก `env.js`/`features.js` อ่าน `RELEASE_MODE`/`releaseMode` ตรง (ยกเว้น `appRoutes.js:3` ที่ส่ง `releaseMode` ออกไปตาม RM-8) | ✅ |
| RM-3 ตาราง (`beta` ปิดทั้งหมดยกเว้น `betaFrame` · `full` เปิดทั้งหมดยกเว้น `betaFrame`) · โหมดเป็นเพดาน | `features.js:9-38` · `ads` ใน `full` ยังผ่านสวิตช์เดิม `ADS_REWARDED_ENABLED` ข้างใน `adRewardService` | ✅ แอปถือตารางเดียวกัน (`mobile/src/config/releaseMode.ts:7-20` + เทสต์เทียบกับไฟล์ server) |
| RM-4 (ก) ไม่เมานต์ → 404 | `api/routes/index.js:32-39` (`/wallet` `/ads` (รวม SSV) `/items` `/headsup` (รวม admin) `/leaderboard`) · `profileRoutes.js:17` (ซื้อกรอบ) · `/frames` และ `PUT /profile/frame` เมานต์ทั้งสองโหมด (RM-17) · `/iap` ยังไม่มีโค้ด | ✅ 13 เส้น × (ไม่มี token · Bearer · `ADMIN_KEY`) = 404 · ⚠️ ไม่มีเทสต์วนทุก route ของ router ใน `beta` (TP-RM ข้อ 14) → **#69** |
| RM-4 (ข) socket | `roomHandlers.js:44` (`createRoom` Hard) · `matchmaking.js:19-22` `assertQueueOpen` (`hard` → "ยังไม่เปิดในรุ่นนี้" · ชื่ออื่น → "ไม่มีคิวนี้" · ปฏิเสธก่อน `sanitizePid`) | ✅ |
| RM-4 (ค) ด่านชั้นข้อมูล | `walletRepository.js:19` (ทุก `reason`) · `itemRepository.js:57` · `:113` · `frameRepository.js:41` (`purchase`) · `:81` (`event`) · `seasonRepository.js:85` (`rank` ← `seasonFrames`) · `playerRepository.js:45` (`seasonStats`) · grep `INSERT INTO user_frames/user_items/coin_transactions`: ไม่มีทางเขียนอื่น | ✅ · การแปลง/รวมแถว guest (`guestUpgrade`) ยังไม่มีโค้ด (T-1403/T-1404 post-MVP) จึงไม่มีด่านให้ตรวจ |
| RM-4 (ง) · RM-15 rollover ใน `beta` | `seasonRepository.js:56-58` (ข้ามหลังบล็อก "ไม่มีฤดูกาล → เปิดให้" `:43-52` · ครอบ `--force`) · `scripts/season-rollover.js` `beta_skipped` → exit 0 + log | ✅ |
| RM-5 ข้ามเงียบ ๆ | โบนัสสมัคร `authService.js:39` · คิวฟรี `matchmaking.js:77` `:88` · `statusFor`/`matchFound` `entryCoins` 0 · `guestToken` ไม่ถูกอ่านเลย (`authValidator.js:16` `:35`) | ✅ |
| RM-6 ข้อมูลไม่ถูกแตะ · `/auth/me` รูปเดิม | ไม่มีโค้ดลบ/ซ่อนตามโหมด · `toPublicUser` คืน `coins` เสมอ | ✅ `release-mode` [11] บูต `full` บนฐานเดียวกัน ยอด/แถว `user_frames` (รวม `event`) ครบ |
| RM-8 `GET /api/app/config` | `appRoutes.js:9-11` (`requireAuth` · ไม่อ่านอะไรจากคำขอ) | ✅ 401 ไม่มี token · 200 12 ค่า · query/header ไม่มีผล |
| RM-9 · T-2706 `FATAL_IN_PRODUCTION` | `env.js:212-233` บังคับทั้งสองโหมด: `APPLE_NONCE_SECRET` · `DATABASE_URL` · `JWT_SECRET` · `ADMIN_KEY` · `AD_MOCK_REWARDED` ปิด · `GOOGLE_CLIENT_IDS` · `APPLE_BUNDLE_ID` | ✅ ส่วน `beta` ของ TP-RM ข้อ 11 · ⓘ ยังไม่มีกฎผูก `features` เพราะคีย์ AdMob/IAP ยังไม่มีโค้ด → **#70** (Info · พัก) |
| T-2718 ไม่มีตารางคะแนน/สถิติใน `beta` | `index.js:39` · 3 โหมดข้ามก่อนเรียก (`blacksheepMode.js:233` · `quizMode.js:141` · `whoamiMode.js:223`) + repository โยน | ✅ · ⓘ `games`/`game_rounds` ยังถูกเขียนใน `beta` → **#71** (Info → SA) |
| RM-1 ไม่ลบโค้ด/เทสต์/คอลัมน์ | ไฟล์ route · repository · เทสต์ของเส้นทางเต็มอยู่ครบ · ชุดเดิมทั้งหมดรันใน `full` (`tests/run.js:69` + ทุกไฟล์ตั้ง `RELEASE_MODE || 'full'`) | ✅ |

### กรอบ beta — T-2714 · T-2715 🔒 · ข้อยกเว้น GA-4

- **ใครได้/เมื่อไร**: `game/eventFrames.js:17-30` ถูกเรียก **ก่อน/นอก** การบันทึกสถิติในทั้ง 3 โหมด (`blacksheepMode.js:217` ด้วย `room.turnOrder` · `quizMode.js:134` · `whoamiMode.js:216` ด้วย `room.playerIds()`) → คนออกกลางเกมถูกถอดออกไปแล้วจึงไม่ได้ · เรียกเฉพาะจาก `persistOutcome` ซึ่งถูกเรียกเฉพาะเมื่อถึงการประกาศผล (`blacksheepMode.js:166` · `quizFlow.js:37` · `whoamiFlow.js:55`) · ใช้ `userId` ของผู้เล่น ไม่ใช่เงื่อนไขสมาชิก · try/catch ต่อคน (แจกล้มไม่ทำให้จบเกมล้ม — ยิงจริงในเทสต์)
- **การเขียน**: `frameRepository.js:80-99` — ทรานแซกชันเดียว · `SELECT … FOR UPDATE` บัญชี · `is_active=false` ไม่ได้ · INSERT จาก `frames WHERE source='event'` (ขอรหัสร้าน/อันดับไม่ได้อะไร) · `ON CONFLICT DO NOTHING` · guest ใส่ให้เฉพาะเมื่อ `equipped_frame_code IS NULL` · สมาชิกไม่ถูกใส่ · ไม่แตะเหรียญ
- **GA-4 แคบ**: guest ยังเรียก `PUT /api/profile/frame` ไม่ได้ (`profileController.js:44` 403) · ซื้อกรอบไม่ได้ (404 ใน `beta` / 403 ใน `full`) · `publicAvatar` ส่ง `frameCode` ของ guest ไปให้ผู้เล่นอื่น (`shared/avatar.js`)
- **แคตตาล็อก**: `GET /api/frames` คืนแถว `event` (`frameController.js` · `release-mode` [2])

### ทางเข้า guest — T-1503 🔒 · T-1401 🔒 · T-1408 · T-1406 (ด่านปล่อย)

- `POST /api/auth/guest` (`authRoutes.js:11` · `authController.js:27-37` · `authService.js:94-115` · `userRepository.js:27-41`): รูป `deviceSecret` 43–128 ตัว (`authValidator.js:47`) · เก็บแค่ `sha256` · ไม่สะท้อนค่ากลับใน error · คำขอพร้อมกันของเครื่องเดียวได้แถวเดียว (จับ 23505) · บัญชีปิด → 403 ไม่สร้างแถวใหม่ · ไม่มีโบนัสสมัคร · ชื่อจาก SEQUENCE
- GA-3: `guestCreateLimiter` (`rateLimiters.js:55-60`) นับเฉพาะการสร้างใหม่ (`skip` เมื่อเจอแถวเดิม) · `GUEST_CREATE_LIMIT_PER_HOUR` ตั้งต้น 100 · 0 → ไม่บูต · ⓘ การค้นด้วย hash เกิดก่อนถังนี้ → **#73** (Low · พัก)
- T-1503: `0002_mobile_app.sql:145-150` (`hard_mode_pass` true · `hard_mode_unlock`/`rename_card` false · `headsup_cat_*` true) · `headsupRepository.js:84-89` หมวดใหม่ true เสมอ · `hardMode.js:57` ราคาจาก catalog · ยืนยันบนฐานที่ migrate+seed ใหม่ (`guest-account` [1])
- **T-1406 (ด่านของ QA ก่อนเปิด `POST /api/auth/guest`)**: ด้วย guest ที่สร้างผ่านเส้นจริง — (ก) ไม่มีแถว `season_game_results`/`player_season_stats` · ไม่ขึ้น `/api/leaderboard` · `rollover()` ไม่ให้กรอบอันดับ (ข) คิว hard ปฏิเสธ · คิวเดียวที่เปิดคือ standard ซึ่ง GA-4 อนุญาต (ค) ของ `guest_allowed=false` และกรอบ → 403/404 ไม่มีผลข้างเคียง · ฐาน dev วันนี้ **มี guest 0 แถว** → ผ่านในส่วนของ QA · **🔒 ยังต้องให้ `security` ปลด (#24 / เฟส 14) ก่อนเปิดเส้นให้แอปบนสภาพแวดล้อมที่มีคนนอก**

### คิวมาตรฐานฟรี — T-1101 · T-1102 · T-1104

`matchmaking.js` (คิวเดียวในหน่วยความจำ · อยู่ได้ทีละคิว · pid ซ้ำถูกปฏิเสธ · เช็กยอดก่อนเข้าคิวเฉพาะ `queueFee`) · ค่าตั้งที่เดียว `env.matchmaking` (`env.js:146-151`) · `matchmakingHandlers.js:20-46` (guest และสมาชิก · ปฏิเสธ hard ก่อนอย่างอื่น) · ถังความถี่ `joinQueue`/`leaveQueue` แยกจาก `createRoom` (`realtime/rateLimit.js:33-34`) · ⓘ คอมเมนต์หัวไฟล์ `matchmaking.js:8` ล้าหลัง ("สมาชิกเท่านั้น") → **#72** (Low · พัก)

### รายงาน — T-1004 (ตรวจซ้ำ) · T-1009

- T-1004: UQ-27 ตอบแล้ว "3 ต่อห้อง" (MD-9 ฉบับ 2026-12-05) → **#63 ปิด**: `env.js:154-157` `REPORT_LIMIT_PER_REPORTER` (จำนวนเต็มบวก · ไม่ตั้ง/ผิดรูป = 3) · `.env.example:74` · `reportHandlers.js:28-36` นับต่อบัญชี ตรวจแล้วจองไม่มี `await` คั่น · `:51` คืนโควตาเมื่อบันทึกล้ม · `:33` ข้อความบอก "ต่อห้อง" · `Room.js:42` ตัวนับอยู่กับห้อง ไม่รีเซ็ตเมื่อเริ่มเกมใหม่ (`moderation` [7] · [9] · เทสต์ตั้งค่า 4 แล้วมีผล)
- T-1009 (MD-8): `reportRepository.js:27-30` คืน `reportedTotal` + `reportedDistinctReporters` (`reporter_user_id` · แถวเก่าใช้ `reporter_pid`) · ไม่ขึ้นกับ `context_text` · เส้นแอดมินเท่านั้น (`release-mode` [10]: 2/1 → 3/2 → 5/3 · ลบข้อความแล้วไม่ลด · ไม่มี `ADMIN_KEY` → ปฏิเสธ)

### แอป `mobile/` — T-2707 · T-2716 · T-2001 🔒 · T-2002 · T-2003 · T-2101 · T-2104 · T-2107 + ตามงาน T-1204/T-1205

- **T-2707 (RM-8)**: `features/featureStore.ts` — ไม่มี token/ยังไม่ได้คำตอบ/รูปผิด → `beta` · แคชเฉพาะ `200` ที่รูปถูก (`config/releaseMode.ts:26-38` ทุกคีย์ boolean) · ใช้แคชเฉพาะ `ApiError` status 0 (คำขอไม่ถึง server) · `5xx`/`404`/รูปผิด → `beta` + ลบแคช · `401` → `beta` ไม่ลบแคช แล้วถามใหม่เมื่อ token เปลี่ยน · กุญแจแคชผูก `API_BASE_URL` (`auth/storage.ts:19`) · ผลที่มาช้าหลัง token เปลี่ยนถูกทิ้ง · ทุกจอซ่อนตาม `features` (grep: เหรียญ ← `economy` · คิว/ค่าเข้า ← `queueFee` · ตารางคะแนน/Heads Up ← `leaderboard`/`headsup` ทั้งทางเข้าและ `Stack.Protected` · ปุ่มอัปเกรด ← `guestUpgrade` · ห้อง Hard ส่ง `difficulty: 'standard'` เสมอ) · ไม่ส่ง `guestToken` · ⓘ ไม่มี timeout ของ fetch → **#74** (Info · พัก)
- **T-2716**: `config/frames.ts:33-34` สูตร `beta_tester` (วาดด้วยโค้ด · `asset_url` NULL) · จอโปรไฟล์ของสมาชิกแสดงเฉพาะกรอบที่มี · guest เห็นกรอบที่ใส่อยู่แต่ไม่มีปุ่มเปลี่ยน/ถอด (`ProfileScreen.tsx:117-126`) · ห้องแสดงกรอบของผู้เล่นอื่น
- **T-2001 🔒**: guest secret 256 บิต hex ใน AsyncStorage (`auth/guestDevice.ts`) · ไม่ลบ secret ตอน login/sign-out (PQ-22) · ไม่ส่ง `guestToken` · Apple: ขอ nonce จาก server ทุกครั้ง · 401 → ขอใหม่ 1 ครั้ง (`auth/loginActions.ts:56-82`) · ทุกทางผ่าน `services.login` (hold ของ #66)
- **T-2002**: นับ code point · `beta` (`shop` ปิด) บอก "ตั้งได้ครั้งเดียวในช่วงทดสอบ" (`SetNameScreen.tsx:73-74`)
- **T-2101 / หัวข้อ 5**: 8 จอเกม + Home + Lobby + rejoin (`game/gameStore.ts` · `roomSession.ts`) · `createRoom`/`joinRoom` ไม่ส่ง nickname (`gameStore.ts:675` `:686`) · ไม่มี logic ตัดสินเกม/เหรียญในแอป · ไม่มี `displayName`
- **T-2104**: `reportPlayer { reportedId }` เท่านั้น · ข้อความจาก server (ไม่ฝังตัวเลข/หน่วย) · ข้อความไม่สัญญาว่าจะลงโทษ · อยู่ใน Lobby และ Clue
- **T-2107**: ส่ง `queue: 'standard'` · ไม่แสดงราคา/ยอด/"เหรียญไม่พอ" ใน `beta` (`QueueScreen.tsx:29`)
- **ตามงาน**: #46 ฝั่งแอป — `realtime/socket.ts:38-43` ยึด `data.code` · `SERVICE_UNAVAILABLE` = ชั่วคราว → backoff 1–30 วินาที · guest ถาม `/api/auth/me` ก่อนล้าง (`:89-104`) · ฝั่ง server `realtime/index.js:77-98` · #66 hold (`services.ts:33-36` `:93-97`) · #67 เทียบทุก migration (`profile-frame-test.tsx:9-41`) · expo patch (`mobile/package.json`)

## Verified File Manifest

server: `config/env.js` · `config/features.js` · `api/routes/index.js` · `appRoutes.js` · `profileRoutes.js` · `frameRoutes.js` · `authRoutes.js` · `adRoutes.js` · `api/controllers/authController.js` · `profileController.js` (กรอบ) · `frameController.js` · `api/validators/authValidator.js` · `api/middlewares/rateLimiters.js` (guest) · `auth/authService.js` · `db/repositories/userRepository.js` (guest) · `walletRepository.js` (ด่าน) · `itemRepository.js` (ด่าน) · `frameRepository.js` · `playerRepository.js` (ด่าน) · `seasonRepository.js#rollover` · `reportRepository.js` · `gameRepository.js` (การเขียน) · `headsupRepository.js` (guest_allowed) · `game/eventFrames.js` · `game/matchmaking.js` · `game/hardMode.js` (ราคา) · `game/modes/blacksheepMode.js` · `quizMode.js` · `whoamiMode.js` (`persistOutcome`) · `realtime/index.js` (handshake) · `realtime/handlers/roomHandlers.js` · `matchmakingHandlers.js` · `reportHandlers.js` · `realtime/flows/quizFlow.js` · `whoamiFlow.js` · `realtime/rateLimit.js` · `scripts/season-rollover.js` · `db/migrations/0003_event_frames.sql` (เทียบ `0001` · `0002`) · `.env.example` · tests: `run.js` · `release-mode` · `guest-account` · `guest-gates` · `moderation` · `matchmaking` · `env-node-env` · `auth-bearer` (walker) · `socket-revoke` [8]
mobile: `src/api/appConfig.ts` · `client.ts` · `auth.ts` · `profile.ts` · `src/features/*` · `src/config/releaseMode.ts` · `frames.ts` · `src/auth/guestDevice.ts` · `loginActions.ts` · `storage.ts` · `src/realtime/socket.ts` · `src/services.ts` · `src/game/gameStore.ts` · `roomSession.ts` · `src/screens/HomeScreen.tsx` · `ProfileScreen.tsx` · `QueueScreen.tsx` · `SetNameScreen.tsx` · `LobbyScreen.tsx` · `src/components/ReportPlayerButton.tsx` · `src/app/_layout.tsx` · `__tests__/*` (ผลรัน + อ่าน `profile-frame-test`) · `package.json`

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| **T-2701** 🔒 | ✅ Verified | RM-2/RM-3/RM-7 · `env-node-env` [7] · ชุดเดิมรันใน `full` · S1–S17 รันบนตารางเดียว |
| **T-2702** 🔒 | ✅ Verified | 13 เส้น × 3 แบบ = 404 · `/frames` + `PUT /profile/frame` เมานต์ · socket Hard ปฏิเสธ · S1 S2 S15 ถูกจับ |
| **T-2703** 🔒 | ✅ Verified | ด่านชั้นข้อมูลครบทุกทางเขียน (grep) · S10 ถูกจับ |
| **T-2704** 🔒 | ✅ Verified | ไม่มีโบนัส · คิวฟรีไม่มี `match_entry` · rollover `beta_skipped` · S11 S12 S17 ถูกจับ |
| **T-2705** | ✅ Verified | 401 / 200 12 ค่า · คำขอเลือกโหมดไม่ได้ |
| **T-2706** 🔒 | ✅ Verified (ส่วน `beta`) | TP-RM ข้อ 11 · กฎคีย์ AdMob/IAP รอโค้ดของมัน → #70 (Info) |
| **T-2708** | ⚠️ Partial | ทุกเคสของ TP-RM / TP-2708 มีและผ่าน **ยกเว้น** AC "วนทุก route ของ router ทั้งสองโหมด" (TP-RM ข้อ 14) → #69 |
| **T-2718** 🔒 | ✅ Verified | 404 · ข้ามสถิติ 3 โหมด · repository โยน · S2 S13 ถูกจับ · ⓘ #71 → SA |
| **T-2714** | ✅ Verified | ตรง §2.15 · TP-2714 ข้อ 1–7 · อยู่บนฐาน dev แล้ว |
| **T-2715** 🔒 | ✅ Verified | TP-2715 ข้อ 1–11 (ข้อ 1–2 บางส่วนอ่านจากโค้ด → #75 · Unverified 61) · S4–S7 ถูกจับ |
| **T-1503** 🔒 | ✅ Verified | `guest_allowed` บนฐานใหม่ · หมวดใหม่ true · ราคาห้อง Hard จาก catalog |
| **T-1401** 🔒 | ✅ Verified | GA-1/2/3 · ไม่มีค่าดิบ · race → แถวเดียว · บัญชีปิด 403 · S3 ถูกจับ |
| **T-1408** | ✅ Verified | `guest-account` 53/53 (`full`) + 55/55 (`beta`) |
| **T-1406** | ✅ Verified (ส่วนของ QA) | (ก)(ข)(ค) ด้วย guest จากเส้นจริงทั้งสองโหมด · ฐาน dev guest 0 แถว · **🔒 เฟส 14 / `security.md` #24 ยังต้องให้ `security` ปลดก่อนเปิดเส้นให้คนนอก** |
| **T-1101** | ✅ Verified | MM-1/2/3/11/16 · คิว hard ปฏิเสธ (post-MVP) · `matchmaking` 41/41 |
| **T-1102** | ✅ Verified | ค่าตั้งที่เดียว · ห้องอัตโนมัติ · เกมจากคิวเล่นจนจบ (guest 3 คน) |
| **T-1104** | ✅ Verified | ถังแยกจาก `createRoom` (`rateLimit.js:33-34`) |
| **T-1004** | ✅ Verified (เดิม ⚠️) | UQ-27 "3 ต่อห้อง" · อ่าน env · ข้อความ "ต่อห้อง" · ไม่รีเซ็ต · S8 S9 ถูกจับ · #63 ปิด |
| **T-1009** | ✅ Verified | ทั้งหมด + ไม่ซ้ำ · fallback `reporter_pid` · ไม่ลดเมื่อลบข้อความ · S14 ถูกจับ |
| **T-2707** | ✅ Verified (unit) | RM-8 ข้อ 10–10e · MM2b MM3 MM4 MM7 MM8 ถูกจับ · MM5 สมมูล · #74 (Info) |
| **T-2716** | ✅ Verified (unit) | วาดจาก `code` · guest ไม่มีปุ่มเปลี่ยน/ถอด · Unverified 59 |
| **T-2001** 🔒 | ✅ Verified (unit) | nonce + retry 1 ครั้ง · secret ใน AsyncStorage ไม่ถูกลบ · ไม่ส่ง `guestToken` · Unverified 58 |
| **T-2002** | ✅ Verified (unit) | code point · ข้อความ "ตั้งได้ครั้งเดียว" ตาม `features.shop` |
| **T-2003** | ✅ Verified (unit) | `letter` ก่อน · เฉพาะกรอบที่มี · ไม่มีเหรียญ/ราคาใน `beta` |
| **T-2101** | ✅ Verified (unit) | 8 จอเกม + Home + Lobby + rejoin · ไม่ส่ง nickname (MM1) · ไม่มี logic ตัดสินในแอป |
| **T-2104** | ✅ Verified (unit) | `reportPlayer { reportedId }` อย่างเดียว · ข้อความจาก server · ไม่สัญญาว่าจะลงโทษ |
| **T-2107** | ✅ Verified (unit) | คิว standard · ไม่มีราคา/ยอดใน `beta` (MM7) |
| T-1204 · T-1205 (ตามงาน) | ✅ (คง verified) | #46 ฝั่งแอป (MM6) + ฝั่ง server (S16) · #66 hold · #67 ทุก migration · `expo-doctor` 20/20 |

## Unverified Behaviour — รอบนี้

- ทุกอย่างบนเครื่องจริง (iOS/Android) — แอปยังไม่เคยถูก build ลงเครื่อง (T-2602 ยังไม่ทำ) · รายการเต็มอยู่ที่ `## Unverified Behaviour — undeployed phases` ข้อ 58–63
- จอทั้งหมดทดสอบด้วย renderer ของ jest · socket/HTTP เป็นของปลอมในเทสต์แอป

## Issues Found

| # | ระดับ | เรื่อง | ไปที่ |
|---|---|---|---|
| #69 | Minor (ด่านเทสต์ · T-2708) | ไม่มีเทสต์วนทุก route ของ router ใน `beta` พร้อมตารางจัดหมวด (`release-mode.test.js:135-140` เป็นรายการมือ) | `backend-engineer` |
| #70 | Info (พัก) | ยังไม่มีกฎ `FATAL_IN_PRODUCTION` ผูก `features` — คีย์ AdMob/IAP ยังไม่มีโค้ด (`env.js:208-211`) | `backend-engineer` พร้อม T-1603/T-18xx |
| #71 | Info → SA | `games`/`game_rounds` ยังถูกเขียนใน `beta` (`blacksheepMode.js:220`) — ตรง RM-3 แต่ต้องยืนยันกับ Q-28 (ก) | `system-analyst` |
| #72 | Low (พัก) | คอมเมนต์ `matchmaking.js:8` ล้าหลัง | `backend-engineer` |
| #73 | Low (พัก) | ค้น hash ก่อนถังความถี่ของ `POST /api/auth/guest` (`authRoutes.js:11`) | `security` ให้ระดับ |
| #74 | Info (พัก) | ไม่มี timeout ของ `fetch` ในแอป → กรณี "หมดเวลา" ของ RM-8 ไม่เกิด (`client.ts:58-70`) | `frontend-engineer` |
| #75 | Low (ด่านเทสต์ · พัก) | TP-2715 ข้อ 1–2 บางส่วนไม่มีเคสผ่านเกมจริง (`release-mode.test.js:246-282`) | `backend-engineer` |

ปิดในรอบนี้: **#63** (UQ-27 ตอบ · อ่าน env) · **#64** (คอมเมนต์ `roomHandlers.js:50-56` ตรงโค้ดแล้ว) · **#65** (SA รับรอง `expo-linear-gradient` ใน MA-12 · `expo-doctor` 20/20) · **#66** (ปิดเชิงฟังก์ชันระดับ unit — hold ของ `services.login` · บนเครื่องอยู่ใน Unverified 58) · **#67** (เทียบทุก migration)
**ไม่มีข้อบกพร่องของโค้ดที่ทำให้งานใดล้ม · ไม่มี Critical/Important ใหม่** · Low/Info ทั้งหมดของรอบนี้ **พักไว้จนหลัง MVP** ตามกติกาช่วง POC

### สิ่งที่ `security` ต้องดู (QA ไม่ปลดด่านความปลอดภัย)

เฟส 27 🔒 ทั้งเฟส (T-2701 · T-2702 · T-2703 · T-2704 · T-2706 · T-2718 — ด่านที่ตัดสินว่าเส้นเงิน/เหรียญเข้าถึงได้หรือไม่ · ต้องผ่านก่อนปล่อย POC/beta) · T-2715 🔒 (ข้อยกเว้น GA-4 ของกรอบ beta) · T-1503 🔒 · T-1401 🔒 + T-1406 (เฟส 14 · `security.md` #24: ปล่อย `POST /api/auth/guest`) · T-2001 🔒 (ที่เก็บ device secret · nonce) · `security.md` #46 (ฝั่ง server + แอปแก้แล้ว — `security` เป็นคนปิด) · #73 (ให้ระดับ)

## Review Outcome

**Status:** ⚠️ Partial (FULL)

- ✅ **26 งาน Verified** — เฟส 27 🔒: T-2701 · T-2702 · T-2703 · T-2704 · T-2705 · T-2706 · T-2718 · กรอบ beta: T-2714 · T-2715 🔒 · guest: T-1503 🔒 · T-1401 🔒 · T-1408 · T-1406 (ส่วน QA) · คิวฟรี: T-1101 · T-1102 · T-1104 · รายงาน: T-1004 · T-1009 · แอป (unit): T-2707 · T-2716 · T-2001 🔒 · T-2002 · T-2003 · T-2101 · T-2104 · T-2107 + ตามงาน T-1204/T-1205
- ⚠️ **T-2708** — ไม่ใช่บั๊กของโค้ด: ขาดเทสต์วน route ทั้งสองโหมดตาม AC (#69 · Minor) · วันนี้ไม่มีเส้นเปิดผิด (QA ไล่ด้วยมือ + ด่านชั้นข้อมูล)
- 🔒 **ไม่ปลดด่านใด** — เฟส 27 ทั้งเฟส · T-2715 · T-1503 · T-1401/T-1406 (#24) · T-2001 ต้องผ่าน `security` **ก่อนปล่อย POC/beta ให้คนนอก**
- **สิ่งที่บล็อกการลองบนเครื่องจริง (T-2603)**: (1) ยังไม่มี build ลงเครื่อง — T-2602 ยังไม่ทำ (2) ค่าจริงของ build ยังไม่มี — T-2601 / #54 (bundle id · package · โฮสต์ · client id — ในเอกสารยังเป็น `changeme`) (3) ถ้าให้คนนอกเล่น: `security` ต้องปลด 🔒 เฟส 27 + #24 (ปล่อย `POST /api/auth/guest`) และต้องมีโฮสต์ HTTPS (T-2302 · T-2305) · การลองในวงของผู้ใช้เองบน LAN/dev client ไม่ติดข้อ (3)
- **ต้องให้คนตัดสิน**: รับผล Partial (26 งานผ่าน · T-2708 ค้างเทสต์) · ส่ง #69 กลับ `backend-engineer` แล้วรอบ TARGETED · ส่งด่าน 🔒 ให้ `security` · ให้ค่าจริงของ T-2601

**ผู้รับงานต่อ**: `security` (เฟส 27 🔒 · T-2715 · T-1503 · T-1401/T-1406 · T-2001 · #46 · #73) · `backend-engineer` (#69 · พัก #72 #75) · `system-analyst` (#71) · `frontend-engineer`/`devops` (T-2602) · `project-manager` (relay) · **ผู้ใช้** (รับผล · ค่าจริง T-2601)
