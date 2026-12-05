# review/phase-17.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-05 (วันที่ตามคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) · ถูกแทนด้วยรอบ FULL POC / open beta (เฟส 27 · กรอบ beta · guest · คิวฟรี · แอป)

---

## Verification Summary — 2026-12-04 (FULL · T-1314 🔒 · T-1402 🔒 · T-1004 · T-1006 · T-1204 · T-1205)

> วันที่ 2026-12-04 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน**

**Verify mode: FULL** · ขอบเขตตามที่ orchestrator ส่งมา 6 งาน · ไม่ขยาย · `deterministic_gate`: **ไม่ได้รับผลแบบมีโครงสร้าง** → QA รันสวีปเต็มชุดเอง (ด้านล่าง)
**effort**: อ่านโค้ดจริงทุกจุด (`auth/membership.js` · `profileController.js` · `profileRoutes.js` · `itemRepository.js#purchase` · `game/hardMode.js#chargeHost` · `playerRepository.js#recordGameResults` · `db/rankingQuery.js` · `roomHandlers.js` · `matchmakingHandlers.js` · `reportHandlers.js` · `reportRoutes.js` · `reportController.js` · `reportValidator.js` · `config/env.js` ส่วน `JWT_SECRET` · `mobile/src/api/*` · `auth/*` · `realtime/socket.ts` · `services.ts` · `config/env.ts` · `config/frames.ts` · `components/ProfileFrame.tsx` · `PlayerAvatar.tsx` · `game/*`) + เทสต์ `guest-gates` · `moderation` [5][6] · `auth-providers` (TP-1308 ข้อ 14) · `mobile/__tests__/*`
**เกณฑ์ที่เทียบ** (Knowledge repo · อ่านอย่างเดียว): `design.md` GA-1…GA-10 · D-7 · R-16 · IT-8 · RK-12 · MD-5 · MD-8…MD-11 · MA-1/3/4/5/6/8/11/12/13/14/16 · `plan.md` แถว T-1314 · T-1402 · T-1004 · T-1006 · T-1204 · T-1205 · PQ-9 · `test-plan.md` TP-1308 ข้อ 14 · TP-1405 ข้อ 3 · 11 · 12 · TP-1004 · TP-1006 · TP-1204 · TP-1205 · U-26 · `security.md` #24 + ตาราง "เส้นที่ guest เข้าถึงได้" (2026-11-27)
**schema**: ไม่มีการเปลี่ยน schema ในงานชุดนี้ · `check-schema-contract.js`: ไม่มี `schema.prisma` ("nothing to check" — ไม่ใช่หลักฐานว่าตรง) · `mobile-schema` 69/69 (ฐานชั่วคราว) · Data Model ที่งานนี้พึ่ง (`users.account_kind` · `item_catalog.guest_allowed` · `player_reports`) ตรงกับ `§2.8` `§2.9` `§2.13` · `check-status-sync.js`: "No module with a `plan.md` found" (three-repo mode)

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `static-analysis-gate.js` | **PASS** — lint · typecheck · build · test · security_scan · dependency_scan ok · format skip (ไม่มีคำสั่งใน profile) |
| `npm test` (ไม่ใช้ DB) × 9 รอบ (+1 ใน gate) | ✅ **13/13 ชุดทุกรอบ** · **ไม่พบอาการสั่น** — คำรายงานของ engineer ว่ารอบแรกล้ม 1 ชุด **ทำซ้ำไม่ได้** (QA ไม่รู้ว่าชุดไหน · ถ้าเห็นอีกให้แนบ log) |
| `mobile`: `lint` · `typecheck` · `test` | ✅ exit 0 · exit 0 · **100/100** (8 suites) |
| `expo-doctor` | ⚠️ **19/20** — `expo` 58.1.0 (ต้องการ ~58.1.1) · `expo-router` 58.0.33 (~58.0.34) · patch ล้วน → #65 |
| `test:db` เต็มชุด — cluster ชั่วคราว PG 17 port 54356 (`fsync=off` · trust · `db:migrate` 0001+0002 + `db:seed` บนฐานชั่วคราวเท่านั้น · `MIGTEST_ADMIN_URL` ชี้ cluster เดียวกัน) | ✅ **30/30 ชุด** · `migrate.test.js` **244/244** · `guest-gates` **40/40** · `moderation` **76/76** · `auth-bearer` 127/127 · `socket-revoke` 32/32 · `auth-providers` 152/152 · ที่เหลือเขียวหมด · **หยุดและลบ cluster แล้ว** |
| ฐาน dev | `db:migrate --status`: tracked · 0001 baseline + 0002 run · ไม่มีไฟล์ค้าง · **ไม่ได้รัน migration** · รันเฉพาะชุดที่ล้างตัวเอง (ด้านล่าง) |

### ฐาน dev — ชุดที่ล้างตัวเอง · จำนวนแถวก่อน/หลัง

รันบนฐาน dev: `guest-gates` **40/40** · `moderation` **76/76** · นับทุกตารางของ `public` ก่อน/หลัง: **ทุกตารางเท่าเดิม** (`users` 1 → 1 · guest 0 → 0 · `player_reports` 0 → 0 · `season_game_results` 0 → 0 · `player_season_stats` 0 → 0 · `user_items` 0 → 0 · `user_frames` 0 → 0 · `coin_transactions` 3 → 3 · `item_catalog` 7 → 7 และค่า `guest_allowed` ทั้ง 7 แถวไม่เปลี่ยน) **ยกเว้น** `games` 770 → **771** (+1 · คลาสเดิมของ #33 ข) และ `guest_name_seq` 975 → **982** (sequence ไม่ย้อนตาม ROLLBACK/DELETE · ไม่มีแถวค้าง · ไม่ใช่ข้อมูลผู้ใช้)

### Mutation (preload เท่านั้น · ไม่มีไฟล์บนดิสก์ถูกแก้)

server: hook `Module.prototype._compile` แทนข้อความตอนโหลด · รันบนฐานชั่วคราว · mobile: transformer ของ jest ห่อ `babel-jest` แทนข้อความตอน transform (`--no-cache`)

| id | การกลายพันธุ์ | ชุด | ผล |
|---|---|---|---|
| M1314 | ถอดเงื่อนไข "อักขระตัวเดียวซ้ำ" ของ `JWT_SECRET` (`env.js:187`) | `auth-providers` | ✅ จับได้ 148/152 (j×40 · x×64 · 0×32 · ไทย×40) |
| M1402-a | `isMember` → `account_kind !== 'guest'` (เปิดเมื่อสงสัย) | `guest-gates` | ✅ จับได้ 39/40 — **จับได้แค่ข้อ unit [0]** (ค่าแปลก · null · undefined) · เป็นธรรมชาติของกติกา fail-closed: guest จริงยังถูกปฏิเสธทั้งสองแบบ |
| M1402-b | ถอดด่าน `guest_allowed` ใน `itemRepository.purchase` | `guest-gates` | ✅ 36/40 |
| M1402-c | ถอด `requireMember` ของ `POST /frames/:code/purchase` | `guest-gates` | ✅ 37/40 |
| M1402-g | ถอด `requireMember` ของ `PUT /avatar` | `guest-gates` | ✅ 36/40 |
| M1402-d | ถอดตัวกรอง `account_kind='member'` ใน `recordGameResults` | `guest-gates` | ✅ 3 FAIL แล้วชุดล้ม (duplicate key) — จับได้ |
| M1402-e | `chargeHost`: guest ใช้สิทธิ์ `hard_mode_unlock` ได้ | `guest-gates` | ✅ 38/40 |
| M1402-f | ถอดตัวกรอง member ใน `rankingQuery` | `guest-gates` | ✅ 38/40 |
| M1004-a | นับเพดานรายงานต่อ `pid` แทนบัญชี | `moderation` | ✅ 74/76 ("pid ใหม่ไม่ได้โควตาใหม่" · แถวที่ 4 เกิด) |
| M1004-b | บันทึกล้มแล้วไม่คืนโควตา | `moderation` | ✅ 72/76 |
| M1006-a | เปิด `POST /api/reports` ให้ผู้เล่น (Bearer) ก่อน `requireAdmin` | `moderation` | ✅ 74/76 |
| M1006-b | `active` รับค่าที่ไม่ใช่ boolean | `moderation` | ✅ 74/76 |
| MM-a | client ไม่แนบ `Authorization: Bearer` | mobile jest | ✅ 94/100 (6 FAIL) |
| MM-b | client ไม่ทิ้ง token เมื่อ 401 | mobile jest | ✅ 98/100 (2 FAIL) |
| MM-c | token guest ลง secure store แทน AsyncStorage | mobile jest | ✅ 97/100 (3 FAIL) |
| MM-d | socket ไม่ส่ง `transports: ['websocket']` | mobile jest | ✅ 18/19 ใน `socket-test` + `services-test` ("websocket-only transport") · รอบแรกค่าแทนไม่ตรงเพราะการ quote ของ shell — รันซ้ำด้วยไฟล์ JSON |
| MM-e | socket ไม่ล้าง session เมื่อ handshake ถูกปฏิเสธ | mobile jest | ✅ 99/100 ("clears the session when the handshake is rejected") |

### T-1402 — รายการจุดที่แก้ (QA สร้างเองจากการ grep `isMember`/`requireMember`/`account_kind` · เทียบ GA-4 ทีละข้อ · TP-1405 ข้อ 11)

| GA-4 | จุดในโค้ด | ผล |
|---|---|---|
| ตัวช่วยเดียว fail-closed | `server/src/auth/membership.js:16-23` — `account_kind === 'member'` ตรงตัว · ไม่มีแถว/ค่าแปลก = ไม่ใช่สมาชิก | ✅ |
| ตั้งชื่อ (PN-10 · #53) | `profileController.js:71` + เช็กซ้ำจากแถวที่ล็อก `:74-75` | ✅ ด่านเดิมคงอยู่ |
| รูปโปรไฟล์ (AV-4) | `profileController.js:37` | ✅ 403 ก่อน parse |
| กรอบ: สวม · ซื้อ | `profileController.js:44` · `:55` (จุดเดียวที่เรียก `frameRepository.purchase` / `setEquippedFrame`) | ✅ |
| `rename_card` · `hard_mode_unlock` (IT-8) | `itemRepository.js:66` ล็อกแถวผู้ซื้อ · `:79` `!isMember && guest_allowed !== true` → 403 ก่อน 409/402 และก่อนหักเหรียญ | ✅ · `headsup_cat_*` (true) ซื้อได้ · หมวดที่แอดมินสร้างใหม่ได้ `true` |
| ห้อง Hard (IT-8 · Q-12) | `hardMode.js:48-55` — สิทธิ์ถาวรเฉพาะสมาชิก · guest จ่าย pass ได้เมื่อ `guest_allowed` | ✅ · ด่าน `!user` ที่ `roomHandlers.js:44` เหลือเป็นตัวกันกรณีผิดปกติ (คอมเมนต์ `:41` ล้าหลัง → #64) |
| ขึ้นตารางคะแนน · ได้กรอบ top 3 (RK-12 · LB-5) | `playerRepository.js:55-60` (ถามฐานในทรานแซกชันเดียวกัน) · `rankingQuery.js:48` (ใช้ทั้งแสดงผลและ `rollover`) | ✅ |
| คิว `standard` (guest ได้) | `matchmakingHandlers.js:24-28` | ✅ เคสยิงจริงผ่าน socket |
| คิว `hard` · IAP | ยังไม่มีโค้ด → ไม่มีด่าน (ตรง AC: ด่านฟีเจอร์ใหม่อยู่ในงานของตัวเอง) | — ต้องตรวจใน T-1101/IAP |
| โบนัสสมัคร | ให้เฉพาะเส้น login Google/Apple (สร้างสมาชิก) · ยังไม่มีเส้นสร้าง guest (T-1401) | ✅ (ตรวจอีกครั้งที่ T-1401/T-1403) |
| ทำได้: ห้อง · rewarded · รายงาน · ดูตาราง | ไม่มีด่านสมาชิก · `moderation` ใช้แถว guest เป็นผู้รายงานจริง | ✅ |
| [R] ไม่มีด่านแบบ "ไม่ใช่ guest" | `guest-gates` [6] สแกน `server/src` (ยกเว้น `auth/`) | ✅ · ข้อสังเกต Info: `authService.js:19` · `tokens.js:14` แปลงค่าที่ไม่ใช่ `'guest'` เป็น `'member'` สำหรับ `kind` ของ UI (ไม่ใช่ด่านสิทธิ์) → #68 |

ตาราง `security.md` (2026-11-27) ทั้ง 5 เส้นที่เคยตอบ 200 — `POST /api/profile/frames/:code/purchase` · `PUT /api/profile/frame` · `PUT /api/profile/avatar` · `POST /api/items/rename_card/purchase` · `POST /api/items/hard_mode_unlock/purchase` → **403 ทุกเส้น ไม่มีผลข้างเคียง** (เหรียญ · กรอบ · ของ · สมุดบัญชี · รูป · ชื่อ ไม่ขยับ) และสมาชิกยังทำได้ (control)

### T-1004 — เพดานรายงาน: ไม่ได้แต่งตัวเลขใหม่ แต่ยังไม่ตรงเกณฑ์

- กลไกถูก: นับต่อ **บัญชี** (`reportHandlers.js:30`) · ตรวจแล้วจองโดยไม่มี `await` คั่น (`:20` อยู่ก่อน · `:31-36`) · บันทึกล้มคืนโควตา (`:51`) · ข้อความ error ไม่มีรายละเอียดฐาน (`:53`) · ยิงรัว 5 ครั้งไม่ทะลุ
- **ตัวเลข/หน่วย**: `MAX_REPORTS_PER_REPORTER_PER_ROOM = 3` ต่อ **ห้อง** (`:13`) **เป็นค่าเดิมจาก T-1003** (PQ-9 อ้างค่านี้ตั้งแต่ 2026-11-26) — engineer **ไม่ได้แต่งตัวเลขใหม่** แต่ (ก) PQ-9 / U-26 ยังไม่มีคำตัดสินของ SA (`design.md` MD-9 ยังเขียน "ต่อเกม") (ข) TP-1004 สั่ง "เพดานอ่านจากคอนฟิก (ไม่ hard-code)" — ยัง hard-code (ค) ข้อความถึงผู้เล่น `:33` บอกหน่วย "ต่อห้อง" → #63 · **T-1004 ปิดไม่ได้จนกว่า SA ตอบ PQ-9**

### T-1006 — API แอดมิน

`reportRoutes.js:9` `requireAdmin` ครอบทุกเส้น · ไม่มี `POST /` (ผู้เล่นและแอดมินได้ 401/404) · `parseReportId` เลขล้วน (`12abc` → 400) · `parseActive` boolean ตรงตัว · `limit` ถูกตัด 1–500 · `reportedTotal` = จำนวนครั้งที่ถูกรายงาน (MD-8) · ปิดบัญชีผ่าน `sessionRevocation.setAccountActive` (MA-16) · input ผิดไม่มีผลต่อสถานะ · กิ่ง `if (env.adminKey)` ของเทสต์ **รันจริง** (M1006-a ล้มในกิ่งนั้น)

### T-1204 · T-1205 — แอป

- TP-1204 ข้อ 1–4: Bearer ทุกเส้นที่ต้องมี token · login/nonce เรียกด้วย `auth: false` · ไม่มี token → ไม่ยิง HTTP และไม่เรียก `io()` · token สมาชิก → secure store · guest + `pid` → AsyncStorage · `save()` ลบ token ของอีกชนิด · 401 ล้าง session **เฉพาะเมื่อ token ที่ถูกปฏิเสธยังเป็นปัจจุบัน** · handshake ถูกปฏิเสธ (`err.data.code === 'UNAUTHORIZED'` — ตรงกับ `realtime/index.js`) ล้าง session · ถูก server ตัด (MA-16) ต่อใหม่ด้วย token ปัจจุบัน
- `loginAsGuest` (`api/auth.ts:46`) ยังเรียกจริงไม่ได้ (T-1401 ยังไม่มี) · race ตอนอัปเกรด GA-5 → #66
- TP-1205 ข้อ 1: `config/frames.ts` มีครบ 11 code ตาม `0001_baseline.sql` (เทสต์อ่านไฟล์จริง) · code ไม่รู้จัก → ไม่วาดกรอบ (อวาตาร์ยังแสดง) · `asset_url` ทับสูตร · รูปโหลดไม่ได้ → ถอยไปใช้สูตร · ข้อ 2: ไม่มี logic ตัดสินเกม/เหรียญในแอป (grep · `game/headsup.ts` มีแค่ค่าตั้ง + ตัวจับการเอียงของเครื่อง ซึ่งเป็น input ของเกมบนเครื่องเดิม) · ไม่มี `displayName` ในแอป (MA-14)
- `expo-linear-gradient` ไม่อยู่ใน design → #65 (Info)

## Verified File Manifest

`server/src/auth/membership.js` · `server/src/api/controllers/profileController.js` · `server/src/api/routes/profileRoutes.js` · `server/src/db/repositories/itemRepository.js` · `server/src/game/hardMode.js` · `server/src/db/repositories/playerRepository.js` · `server/src/db/rankingQuery.js` · `server/src/realtime/handlers/roomHandlers.js` · `server/src/realtime/handlers/matchmakingHandlers.js` · `server/src/realtime/handlers/reportHandlers.js` · `server/src/api/routes/reportRoutes.js` · `server/src/api/controllers/reportController.js` · `server/src/api/validators/reportValidator.js` · `server/src/config/env.js` (ส่วน `JWT_SECRET`) · `tests/guest-gates.test.js` · `tests/moderation.test.js` · `tests/auth-providers.test.js` · `tests/migrate.test.js` (ผลรัน) · `mobile/src/api/client.ts` · `mobile/src/api/auth.ts` · `mobile/src/auth/*` · `mobile/src/realtime/socket.ts` · `mobile/src/services.ts` · `mobile/src/servicesInstance.ts` · `mobile/src/config/env.ts` · `mobile/src/config/frames.ts` · `mobile/src/theme.ts` · `mobile/src/game/*` · `mobile/src/components/ProfileFrame.tsx` · `mobile/src/components/PlayerAvatar.tsx` · `mobile/__tests__/*` · `mobile/package.json`

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| **T-1314** 🔒 | ✅ Verified | TP-1308 ข้อ 14 ครบ: j×40 · x×64 · 0×32 · ไทย×40 → ไม่บูต · `6a`×32 → บูตได้ (ไม่ถอดรหัส) · นอก production ไม่ล้ม · `env.js:186-189` · fixture ของ `migrate.test.js` และ `auth-providers.test.js` (`VALID_JWT_SECRET` สุ่ม `:178`) เปลี่ยนแล้ว · `migrate.test.js` 244/244 · M1314 ถูกจับ · 🔒 คงไว้ → `security` |
| **T-1402** 🔒 | ✅ Verified | GA-4 ครบทุกข้อที่มีโค้ด (ตารางด้านบน) · 5 เส้นในตาราง `security.md` → 403 · `guest-gates` 40/40 (ฐานชั่วคราว + ฐาน dev) · M1402-a…g ถูกจับ · RK-12 (TP-1405 ข้อ 12) ผ่าน · คิว hard / IAP ยังไม่มีโค้ด · 🔒 คงไว้ → `security` (#24) · **ยังไม่เปิด guest**: T-1401 รอ T-1503 และ `POST /api/auth/guest` รอ T-1406 |
| **T-1004** | ⚠️ Partial | กลไกถูก (M1004-a/b ถูกจับ) แต่ตัวเลข/หน่วยรอ SA (PQ-9 · U-26) และยัง hard-code ขัด TP-1004 → #63 |
| **T-1006** | ✅ Verified | TP-1006 ข้อ 1–3 · M1006-a/b ถูกจับ · ไม่มีเส้นของผู้เล่น (MD-11) |
| **T-1204** | ✅ Verified (ระดับ unit) | TP-1204 ข้อ 1–4 · MM-a…e · ส่วนบนเครื่องจริง/guest login ทั้งเส้นอยู่ใน Unverified · เพิ่ม 🔒 ขอ `security` ดูที่เก็บ token |
| **T-1205** | ✅ Verified (ระดับ unit) | TP-1205 ข้อ 1–2 · การเรนเดอร์บนเครื่องจริงอยู่ใน Unverified · #65 · #67 ไม่บล็อก |

## Unverified Behaviour — รอบนี้

- การเรนเดอร์ `ProfileFrame` / `PlayerAvatar` บน iOS/Android จริง (เงาเรืองแสง · `elevation` บน Android · ความหนาวงแหวนทุกขนาด · รูป `asset_url` จริง) — เทสต์ใช้ renderer ของ jest
- `loginAsGuest` → `POST /api/auth/guest` ทั้งเส้น (ยังไม่มีเส้นบน server — T-1401) · การอัปเกรด guest → สมาชิกบนเครื่องจริง (race #66)
- `expo-secure-store` / AsyncStorage จริงบนเครื่อง (เทสต์ใช้ memory store) · socket.io-client ต่อ server จริงด้วย `transports: ['websocket']`
- ห้อง Hard ของ guest ผ่าน socket `startRound` จริง — เทสต์เรียก `chargeHost` ตรง
- ทั้งหมดอยู่ใน `## Unverified Behaviour — undeployed phases` ข้อ 55–57 ด้วย

## Issues Found

| # | ระดับ | เรื่อง | ไปที่ |
|---|---|---|---|
| #63 | Minor (T-1004 · รอ SA) | เพดานรายงาน 3 ต่อห้อง hard-code (`reportHandlers.js:13` · `:33`) — PQ-9 ยังไม่ตัดสิน · TP-1004 ต้องอ่านจากคอนฟิก | `system-analyst` → `backend-engineer` |
| #64 | Low | คอมเมนต์ `roomHandlers.js:41` ล้าหลัง | `backend-engineer` |
| #65 | Info | `expo-linear-gradient` ไม่อยู่ใน design · `expo-doctor` 19/20 (patch) | `system-analyst`/ผู้ใช้ · `frontend-engineer` |
| #66 | Minor | race ตอนอัปเกรด GA-5 → หน้า login กระพริบ | `frontend-engineer` (T-1403 / T-2001) |
| #67 | Low (ด่านเทสต์) | `profile-frame-test` อ่านแค่ `0001_baseline.sql` | `frontend-engineer` |
| #68 | Info | `kind` ของ UI แปลงค่าที่ไม่รู้จักเป็น `member` | `backend-engineer` (ไม่เร่ง) |

ไม่มีข้อบกพร่องของโค้ดที่ทำให้งานใดล้ม · ไม่มี Critical/Important ใหม่

### สิ่งที่ `security` ต้องดู (QA ไม่ปลดด่านความปลอดภัย)

T-1314 🔒 (sec #45 ก) · T-1402 🔒 (sec #24 — ตาราง 5 เส้นตอบ 403 แล้ว) · T-1204 (เพิ่ม 🔒: ที่เก็บ token · การล้าง token) · T-1006 (เฟส 10 🔒 เดิม: เส้นแอดมิน + `context_text` ดิบ)

## Review Outcome

**Status:** ⚠️ Partial (FULL)

- ✅ **T-1314** 🔒 · ✅ **T-1402** 🔒 · ✅ **T-1006** · ✅ **T-1204** (unit) · ✅ **T-1205** (unit)
- ⚠️ **T-1004** — ไม่ใช่บั๊กของโค้ด: ตัวเลข/หน่วยของเพดานเป็นการตัดสินของ SA ที่ยังค้าง (PQ-9) + TP-1004 สั่งอ่านจากคอนฟิก (#63)
- 🔒 ไม่ปลดด่านใด · เพิ่ม 🔒 ให้เฟส 12 (T-1204) ผ่าน Knowledge sync
- **ต้องให้คนตัดสิน**: รับผล Partial (5 งานผ่าน · T-1004 ค้าง) · ให้ SA ตอบ PQ-9 แล้วส่ง T-1004 กลับ `backend-engineer` (อ่านค่าจากคอนฟิก + หน่วยตามคำตัดสิน) แล้วรอบ TARGETED · ส่ง T-1314 · T-1402 · T-1204 ให้ `security`

**ผู้รับงานต่อ**: `system-analyst` (PQ-9 · #65) · `backend-engineer` (T-1004 หลัง SA · #64) · `frontend-engineer` (#66 · #67) · `security` · `project-manager` (relay) · **ผู้ใช้** (รับผล)

