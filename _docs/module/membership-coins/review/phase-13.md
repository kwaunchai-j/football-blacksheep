# review/phase-13.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-11-27 (วันที่ตามคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) · ถูกแทนด้วยรอบ TARGETED #53 · T-1312 · T-1313 · T-2307

---

## Verification Summary — 2026-11-27 (FULL · T-803 · T-804 · T-306 · T-1602 🔒 · T-1309 🔒 · T-1310 🔒 · T-1203 · T-2509 🔒 + ตรวจซ้ำ T-2401 🔒)

> วันที่ 2026-11-27 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน**

**Verify mode: FULL** · effort: อ่านโค้ดจริงทุกงานในขอบเขต + สวีปกลไกเต็มชุด (root + `mobile/`) + `test:db` เต็มชุดบน cluster ชั่วคราว + mutation 14 ตัว · งานโค้ดใหม่ (T-1602 · T-1310 · T-1203 · T-2509) ตรวจลึก · T-803 / T-804 / T-306 (โค้ดเดิม + เทสต์ใหม่) ตรวจเทียบ AC และ TP · `deterministic_gate`: **ไม่ได้รับผลแบบมีโครงสร้าง** — QA รันสวีปกลไกเองทั้งชุด (ตารางด้านล่าง)
**เกณฑ์ที่เทียบ** (Knowledge repo · อ่านอย่างเดียว): `design.md` AD-1…AD-17 (โดยเฉพาะ AD-2 · AD-3 · AD-6 ฉบับแก้ · AD-8 · AD-9 · AD-13 · AD-16 · AD-17) · IT-5 · IT-6 · IT-7 · IT-8 · IT-9 · PN-7…PN-12 · MA-1 · MA-3 · MA-7 · MA-8 (ฉบับแก้ — nonce จาก server) · MA-11 · MA-12 · MA-13 · MR-10 (ฉบับแก้ — unix socket) · M-15 · `plan.md` แถว T-803 · T-804 · T-306 · T-1602 (+ T-1601 · T-1603 · T-1604 เพื่อแบ่งขอบเขต) · T-1309 · T-1310 · T-1203 · T-2509 · T-2401 · `test-plan.md` TP-806 · TP-804 · TP-306 · TP-1606 (ส่วนของ T-1602: ข้อ 8 · 9 · 10) · TP-1308 ข้อ 6 · 6a–6e · 13 (= TP-1311) · TP-1203 · TP-2507.19 · หัวข้อ 5 R-17 (ตรวจว่า route ของแอปครอบชื่อจอเดิม — พฤติกรรม B-* เป็นของ TP-2105)
**หมายเหตุ**: Data Model — งานรอบนี้ไม่มีการเปลี่ยน schema (MA-8 · MR-10 · T-1602 ระบุไว้) · `check-schema-contract.js` ไม่มี `schema.prisma` ให้ตรวจ ("nothing to check" — ไม่ใช่หลักฐานว่าตรง) · `mobile-schema` 69/69 ยืนยันว่า 0002 ยังตรงเดิม · `check-status-sync.js`: "No module with a `plan.md` found" (three-repo mode — `plan.md` อยู่ฝั่ง Knowledge)

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `static-analysis-gate.js` | **PASS** — `lint` ok · `typecheck` ok · `build` ok · `test` ok · **`security_scan` ok** (เดิม FAIL ที่ `tests/admin-page.test.js:122` — label ถูกเขียนใหม่เป็น "… / eval / new Function — security #16" ไม่มีรูป `eval (` แล้ว) · `dependency_scan` ok · `format` skip (ไม่มีคำสั่งใน profile) |
| `npm run build` | ok (exit 0) |
| `npm test` (ไม่ใช้ DB) | 12/12 ชุดผ่าน · `auth-providers` 86/86 |
| `npm run lint -w mobile` | ok (exit 0) |
| `npm run typecheck -w mobile` | ok (exit 0) |
| `npm test -w mobile` | 2 ชุด · **14/14** |
| `npx expo-doctor` (ใน `mobile/`) | **20/20 checks passed** |
| `expo export` | **QA ไม่ได้รัน** — ใช้ผลที่ engineer รายงาน (ไม่อยู่ในสวีปที่สั่ง) |
| `test:db` เต็มชุด — cluster ชั่วคราว PG 17 port 54347 (`fsync=off` · trust · `db:migrate` 0001+0002 + `db:seed` บนฐานชั่วคราวเท่านั้น · `MIGTEST_ADMIN_URL` ชี้ cluster เดียวกัน) | **28/28 ชุดผ่าน · 0 FAIL** · `migrate.test.js` **244/244** · `ad-ticket` 36/36 · `auth-bearer` 120/120 · `items` 66/66 · `public-name` 55/55 · `coins-regression` 45/45 · หยุดและลบ cluster แล้ว |
| ฐาน dev | `db:migrate --status` เท่านั้น: `tracked` · 0001 `[baseline]` · 0002 `[run]` · **ไม่มีไฟล์ค้าง** · ไม่ได้รัน migration |

### ฐาน dev — ชุดที่ล้างตัวเอง และจำนวนแถวก่อน/หลัง

รันทีละชุดบนฐาน dev (`fbs_app`): `ad-ticket` 36/36 · `auth-bearer` 120/120 · `items` 66/66

| ตาราง | ก่อน | หลัง |
|---|---|---|
| `games` | 733 | 737 (+4 จาก `items` — คลาสเดิม #33 ข) |
| `ad_ssv_callbacks` | 0 | 0 |
| `ad_reward_tickets` | 2 | 2 (`ad-ticket` ลบตั๋วของตัวเองครบ) |
| `users` / guest | 1 / 0 | 1 / 0 |
| `coin_transactions` | 3 | 3 |
| `user_items` | 0 | 0 |

### Mutation ที่ QA รัน (preload แทนเนื้อไฟล์ตอนโหลด · ไม่ได้แก้ไฟล์จริง · DB mutation บน cluster ชั่วคราวเท่านั้น)

| ID | การกลายพันธุ์ | ชุดที่รัน | ผล |
|---|---|---|---|
| M1602-a | **ตัดด่านเพดาน 10/วันตอนออกตั๋ว** (`if (earnedToday + adReward > dailyFreeCap)` → `if (false)`) | `ad-ticket` | จับได้ (34/36 — "ครบ 10 เหรียญวันนี้ → 429" · "ครบเพดาน 00:00:01 วันนี้ → 429") |
| M1602-b | `walletUpdated` ส่งให้ทุก socket (`io.emit`) แทน room `user:<id>` | `ad-ticket` | จับได้ (34/36 — "socket ของผู้ใช้อื่นไม่ได้อะไร") |
| M1602-c | poll ตั๋วไม่กรองเจ้าของ (ตัด `AND user_id = $2`) | `ad-ticket` | จับได้ (33/36 — ตั๋วของคนอื่น / guest เปิดตั๋วสมาชิก → 404) |
| M1602-d | นับเพดานเป็น 24 ชม. หมุนแทนวันไทย | `ad-ticket` | จับได้ (35/36 — "ครบเพดานเมื่อ 23:59 เมื่อวาน → วันนี้ขอได้") |
| M1309-a | ยอมรับ `com.example.changeme` บน production (ตัดเงื่อนไขค่าตัวอย่าง) | `auth-providers` | จับได้ (85/86) |
| M1309-b | ถอดกฎ `APPLE_BUNDLE_ID` ออกจาก `FATAL_IN_PRODUCTION` | `auth-providers` | จับได้ (84/86) |
| M1310-a | **ข้ามการใช้ nonce** (`if (!consumeAppleNonce(...))` → `if (false)`) | `auth-bearer` | จับได้ (116/120 — 6b ใช้ซ้ำ · 6b/6e ไม่เคยออก · 6c พร้อมกัน ×2) |
| M1310-b | ใช้ nonce **ก่อน** ตรวจ JWT | `auth-bearer` | จับได้ (119/120 — "6c. JWT ไม่ผ่านไม่ใช้ nonce ทิ้ง") |
| M1310-c | `consume()` ไม่ลบ entry (ใช้ซ้ำได้) | `auth-providers` | จับได้ (2 ข้อ — ใช้ซ้ำ · หมดอายุแล้วใช้ซ้ำ) |
| M1310-d | ไม่มีเพดาน 10,000 (ไม่ตอบ 429) | `auth-providers` | จับได้ (84/86) |
| M1310-e | เก็บค่าดิบของ nonce เป็น key แทน sha256 | `auth-providers` | จับได้ (key = sha256 · ไม่มีค่าดิบ) |
| M804-a | **hard-code ราคาห้อง Hard** (`const price = 5;`) | `items` | จับได้ (65/66 — "ราคาในแคตตาล็อกเปลี่ยน (จำลองเป็น 7) → หักตามนั้น") · ข้อสังเกต: ราคาจริงในฐาน = 5 จึงมีเคสเดียวที่จับได้ ซึ่งพอ เพราะเคสนั้นเปลี่ยนราคาจริงก่อนวัด |
| M2509-a | **socket ทุก path = เครื่องตัวเอง** (`isLocalSocket: isSocket`) | `migrate.test.js` | จับได้ (238/244 · 6 FAIL — socket path อื่น/Cloud SQL → production · เทียบทั้ง path · ไม่ normalize · `hostOf` · `resolveTarget`) |
| M2509-b | เทียบแบบ "ขึ้นต้นด้วย" แทนทั้ง path | `migrate.test.js` | จับได้ (240/244 — `/tmp2` · `/tmp/x` · `/var/run/postgresql-x` → production · `hostOf`) |

### Contract checks (เทียบโค้ดจริงกับสัญญา)

- **AD-2 · AD-3 · AD-8 · AD-9 · AD-13 (T-1602)**: `POST /api/ads/rewarded/ticket` (`adRewardLimiter` → `requireAuth` · guest และสมาชิก) · `GET /api/ads/rewarded/ticket/:ticket` (`requireAuth` · `adRoutes.js:18-19`) · ตั๋ว `provider='admob'` ไม่มี `minWatchSeconds` (`adRewardService.js:59-94`) · เพดานตอนออกตั๋ว = `walletRepository.earnedFreeToday` (คิวรีเดียวกับ §3.9 · `reason = ANY(['ad_reward'])` · `amount > 0` · ต้นวัน `Asia/Bangkok` · `walletRepository.js:62-73`) — ไม่มีตัวนับแยก · cooldown default 0 · poll ตอบเฉพาะเจ้าของ (`WHERE ticket = $1 AND user_id = $2` · `adTicketRepository.js:20-29`) ของคนอื่น/ไม่มี → 404 ข้อความเดียวกัน · `POST /rewarded/claim` · `claimTicket` · `countRewardedWithin` · `rewardDailyCap` · `guestPassStore.js` ถอดแล้ว (grep `server/src` ว่าง) · `walletUpdated` = `SERVER_EVENTS.WALLET_UPDATED` ส่งเข้า `user:<id>` ผ่าน `sessionRevocation.userRoom` (`walletNotifier.js:24-35`) · payload มีแค่ `balance`/`coins`
- **ขอบเขต T-1602 vs T-1603**: ยังไม่มีโค้ดเรียก `emitWalletUpdated` (grep) — ตัวให้เหรียญคือ T-1603 · เทสต์ยิง `emitWalletUpdated` ตรงผ่าน socket จริง · การเช็กเพดานซ้ำ "ตอน callback" (AD-8 · AD-17 (5)) เป็นของ T-1603
- **MA-7 · TP-1308 ข้อ 13 (T-1309)**: `env.js:140-148` — `APPLE_BUNDLE_ID` ว่าง หรือ `com.example.changeme` → อยู่ใน `FATAL_IN_PRODUCTION` → `process.exit(1)` · นอก production เตือนอย่างเดียว (`:166`) · `.env.example:16` = `com.example.changeme`
- **MA-8 (1)–(5) · MA-11 · TP-1308 ข้อ 6a–6e (T-1310)**: `appleNonceStore.js` — 32 ไบต์ `randomBytes` base64url · key `sha256(nonce)` value = เวลาหมดอายุ ไม่มีค่าดิบ · TTL 600 วิ · เพดาน 10,000 → กวาดตัวหมดอายุก่อน ยังเต็ม → 429 · ไม่มี `setInterval` · `consume()` ไม่มี `await` (อ่าน-ลบใน tick เดียว) · `POST /api/auth/apple/nonce` ใช้ `authLimiter` ไม่มี Bearer (`authRoutes.js:11`) · อยู่ใน `PUBLIC_ROUTES` ของ `auth-bearer` (`:135`) · `appleLogin` ตรวจ JWT ก่อน แล้วค่อย `consumeAppleNonce` → 401 "เริ่มเข้าสู่ระบบใหม่อีกครั้ง" (`authController.js:29-36`) — JWT ไม่ผ่านไม่ลบ nonce · ข้อสังเกต: entry ที่หมดอายุถูกลบตอนถูกลองใช้ (ไม่ใช่ช่อง)
- **MR-10 ฉบับแก้ · TP-2507.19 (T-2509)**: `connectionTarget.js:22-31` — `LOCAL_SOCKET_DIRS` = `/var/run/postgresql` · `/run/postgresql` · `/tmp` · เทียบทั้ง path หลังตัด `/` ท้าย · ไม่ normalize (`//tmp` · `/TMP` · `/tmp/../x` = production) · `effectiveHost` = host ใน URL ก่อน แล้วค่อย `PGHOST` (ตรงกับไดรเวอร์) · `hostOf()`/`isProductionTarget()` (`migrate.js:330-351`) อ่านผ่าน `resolveTarget()` ตัวเดียว · ด่านบูต `index.js:17` ใช้ฟังก์ชันเดียวกัน · เทสต์ครอบ `%2F` · `?host=/` · `?host=%2F` · `PGHOST=/` · Cloud SQL
- **IT-5 · IT-6 · IT-7 (T-803)**: `profileController.js:57-67` — ทรานแซกชันเดียว `SELECT … FOR UPDATE` → ตั้งแล้ว = `consumeOne(rename_card)` (IT-4) ไม่มีการ์ด → 402 · ครั้งแรกไม่กิน · ชื่อซ้ำ 409 โรลแบ็กทั้งก้อน · TP-806 ข้อ 2–3 อยู่ใน `items` / `public-name`
- **IT-9 (T-804)**: `hardMode.js:41-69` — ราคา `itemRepository.priceOf('hard_mode_pass')` จาก `item_catalog` · หัวห้องจ่ายคนเดียวตอนเริ่มเกมจากห้องรอ · เจ้าของ `hard_mode_unlock` ไม่ถูกหัก · ระดับมาตรฐานไม่หัก · ราคาในฐาน = 5 (0002:147) · "ไม่มีแต้มอันดับ" ถูกบังคับด้วย schema (`sgr_points_hard_only` · `origin` default `'room'`) และยังไม่มีโค้ดเขียน `rank_points` เลย · ด่าน `guest_allowed` ของห้อง Hard เป็นของ T-1503 (`roomHandlers.js:45` ระบุ)
- **PN-12 (T-306)**: `roomHandlers.js` ใช้ `roomNameFor(user)` · ไม่อ่าน `nickname` จาก payload · `MAX_NICKNAME_LENGTH` ถอด (`constants.js:60` เหลือคอมเมนต์) · ไม่มี validator ชื่อเล่นใน `server/src` · เทสต์ที่ยังส่ง `nickname` มีแค่ `public-name.test.js:152` · `:170` ซึ่งตั้งใจยัดค่าเพื่อพิสูจน์ว่าถูกเมิน
- **MA-1 · MA-3 · M-15 (T-1203)**: `mobile/` Expo + `expo-router` · 14 route (`src/app/*.tsx`) ครอบจอเดิมใน `client/src/screens` + `headsup` · `queue` · `set-name` · ทุกจอเป็น `PlaceholderScreen` (ไม่มี logic เกม/เหรียญ — MA-13) · `eas.json` 3 profile ใส่ `APP_ENV` + `API_BASE_URL` · `app.config.ts#resolveEnv` — production ต้อง https และไม่ใช่ค่าตัวอย่าง/`.invalid` · bundle id / package ยังเป็นค่าตัวอย่าง → production throw · localhost → เตือน (MA-3) · แอปอ่าน URL จาก `src/config/env.ts` ที่เดียว · `mobile/.gitignore` กัน `secrets/` · `scheme: 'football-blacksheep'` เป็นค่าที่ engineer เลือก (รอผู้ใช้ยืนยัน — ไม่อยู่ใน design)
- **MA-15 / sweep (T-2401 ตรวจซ้ำ)**: ข้อเดียวที่ค้างรอบก่อนคือ `security_scan` → **เขียวแล้ว** · `admin-page` ผ่านใน `npm test` · โค้ด `/admin` ไม่เปลี่ยนจากรอบก่อน (ตรวจเฉพาะ label `admin-page.test.js:122`)

## Verified File Manifest

อ่านจริงในรอบนี้: `server/src/ads/adRewardService.js` (120) · `server/src/ads/walletNotifier.js` (37) · `server/src/api/routes/adRoutes.js` (21) · `server/src/api/controllers/adController.js` (47) · `server/src/db/repositories/adTicketRepository.js` (42) · `server/src/db/repositories/walletRepository.js:62-73` · `server/src/shared/coinReasons.js` (grep) · `server/src/realtime/index.js:25-40` · `server/src/config/env.js:60-175` (ส่วน Apple + validateEnv) · `server/src/auth/appleNonceStore.js` (78) · `server/src/api/controllers/authController.js` (50) · `server/src/api/routes/authRoutes.js` (grep) · `server/src/db/connectionTarget.js` (67) · `server/src/db/migrate.js:325-351` · `server/src/game/hardMode.js` (71) · `server/src/db/repositories/itemRepository.js:111-116` · `server/src/api/controllers/profileController.js:40-69` · `server/src/api/routes/profileRoutes.js` (grep) · `server/src/realtime/handlers/roomHandlers.js` (grep) · `mobile/app.config.ts` (139) · `mobile/eas.json` · `mobile/src/config/env.ts` (24) · `mobile/package.json` · `mobile/.gitignore` · root `package.json` · เทสต์: `ad-ticket.test.js` (รายการ check) · `auth-bearer.test.js:135` · `:300-380` · `auth-providers.test.js` (grep nonce) · `items.test.js:240-385` · `public-name.test.js:150-201` · `migrate.test.js:555-600` · `admin-page.test.js:118-123` · `coins-regression.test.js` (grep claim) · `mobile/__tests__/*` (รายการ it)

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| T-803 | ✅ Verified | IT-5/IT-6/IT-7 ตรง (Contract checks) · `public-name` 55/55 · `items` 66/66 (cluster) และ `items` 66/66 (ฐาน dev) · TP-806 ข้อ 2–3 มีเคส · ไม่มีโค้ดใหม่ · **ข้อสังเกตนอกขอบเขต → #53** (guest ตั้งชื่อเองผ่านเส้นเดียวกันได้) |
| T-804 | ✅ Verified | IT-9 ราคาอ่านจาก `item_catalog` · หัวห้องจ่ายคนเดียว · guest หัวห้องจ่ายได้ · สองคนในห้องไม่ถูกหัก · เจ้าของสิทธิ์ถาวรไม่ถูกหัก · ระดับมาตรฐานยังฟรี · ไม่คืนเหรียญเมื่อเกมล่ม · M804-a ถูกจับ · TP-804 ข้อ 3 (ไม่มีเหรียญรางวัล/แต้มอันดับ) **ไม่มีเคสเฉพาะของห้อง Hard** — ถูกบังคับด้วย schema + CF-10 (อ่านเท่านั้น → Unverified ข้อ 50) |
| T-306 | ✅ Verified | PN-12 · TP-306 ข้อ 1 (`createRoom` + `joinRoom` ที่ยัด `nickname` → ถูกเมิน ชื่อ = `public_name`) · ข้อ 2 [R] ไม่มี `MAX_NICKNAME_LENGTH`/validator (เทสต์ grep `public-name.test.js:199-201`) · เทสต์ที่เคยส่ง `nickname` ถูกแก้ครบตาม test-plan §1.4 |
| T-1602 🔒 | ✅ Verified (ในขอบเขต T-1602) | AD-2/3/8/9/13 ตรง (Contract checks) · `ad-ticket` 36/36 (cluster + ฐาน dev) · TP-1606 ข้อ 8 (claim → 404 · ไม่มี 24 ชม. หมุน · cooldown 0) · ข้อ 9 (poll เฉพาะเจ้าของ) · ข้อ 10 (`walletUpdated` ถึงเจ้าของคนเดียว · หลาย socket ของเจ้าของได้ครบ) · ขอบวันไทย 23:59 เมื่อวาน / 00:00:01 วันนี้ · guest ขอตั๋วได้ · M1602-a/b/c/d ถูกจับ · **ยังไม่มีทางได้เหรียญ** จนกว่า T-1603 (ตั้งใจ) · 🔒 รอ `security` |
| T-1309 🔒 | ✅ Verified | MA-7 / TP-1308 ข้อ 13 ตรง · ว่างหรือค่าตัวอย่าง → ไม่บูต · dev ไม่บังคับ · M1309-a/b ถูกจับ · 🔒 รอ `security` (sec #35) |
| T-1310 🔒 | ✅ Verified | MA-8 (1)–(5) · MA-11 ตรง · TP-1308 ข้อ 6a–6e มีเคสครบ (ออก · ไม่มี Bearer · ถัง `authLimiter` ร่วมกับ login · ไม่เคยออก/ใช้ซ้ำ/หมดอายุ → 401 ข้อความกลาง · JWT ไม่ผ่านไม่ใช้ nonce ทิ้ง · พร้อมกันสำเร็จหนึ่ง · เก็บแค่ sha256 · 10,000 → 429 · รีสตาร์ต) · M1310-a/c/d/e ถูกจับ · M1310-b (ใช้ nonce ก่อนตรวจ JWT) ถูกจับ · ข้อ (5) "แอปขอ nonce ใหม่แล้วลองซ้ำ" เป็นของ T-2001 · 🔒 รอ `security` (sec #34) |
| T-1203 | ✅ Verified | MA-1 · MA-3 · M-15 ตรง · `lint`/`typecheck` ของ `mobile/` เขียว · `npm test -w mobile` 14/14 · `expo-doctor` 20/20 · TP-1203 ข้อ 2 [U*] มีเทสต์ (`app-config-test.ts`) · **ข้อ 1 ส่วน production ทำไม่ได้โดยตั้งใจ** จนกว่าผู้ใช้ให้ bundle id/package + host (config throw — ถูกต้องตาม MA-3) · ข้อ 3 [D] เครื่องจริงผ่าน LAN/tunnel ยังไม่ทำ (Unverified ข้อ 51) · `scheme` รอผู้ใช้ยืนยัน (#54 · ไม่บล็อก) · QA ไม่ได้รัน `expo export` เอง |
| T-2509 🔒 | ✅ Verified | MR-10 ฉบับแก้ / TP-2507.19 ตรง (Contract checks) · `migrate.test.js` 244/244 (cluster) · ทุกทาง (`%2F` · `?host=` · `PGHOST`) ผ่าน `resolveTarget()` ตัวเดียว · M2509-a (ทุก socket = local) ถูกจับ · M2509-b (เทียบขึ้นต้นด้วย) ถูกจับ · 🔒 รอ `security` |
| T-2401 🔒 (ตรวจซ้ำ) | ✅ Verified | ข้อเดียวที่ค้าง (#49 ก — `security_scan`) ปิดแล้ว: gate PASS ทุกด่าน · `admin-page` ผ่าน · โค้ดตรง MA-15 / TP-M23 ข้อ 1–4 ตามรอบก่อน ([`review/phase-12.md`](review/phase-12.md)) · TP-M23 ข้อ 8 (เบราว์เซอร์จริง) ยังไม่ทำ — Unverified ข้อ 47 คงไว้ · 🔒 รอ `security` |

## Issues Found

| # | ระดับ | เรื่อง | ส่งให้ |
|---|---|---|---|
| #53 | Important 🔒 Security gate (→ `security` ให้ระดับ · ผูก T-1402 / T-1406) | **guest ตั้ง `public_name` เองได้ฟรีผ่าน `PUT /api/profile/name`** — PN-10 "guest ตั้งชื่อเองไม่ได้ทั้งตอนเข้าร่วมและตอนใด ๆ" · `profileRoutes.js:10` มีแค่ `requireAuth` (ซึ่งปล่อย guest — `requireAuth.js:10`) และ `setPublicName` (`profileController.js:57-67`) ไม่ดู `account_kind` · แถว guest มี `public_name_set_at IS NULL` → เข้าเส้น "ครั้งแรกฟรี" · **อ่านจากโค้ด ไม่ได้ยิงจริง** · ยังไม่มีบัญชี guest จริงในสภาพแวดล้อมใด (T-1401 ยังไม่ทำ · ฐาน dev guest = 0) | `backend-engineer` ใน T-1402 (ด่าน GA-4 ทุกจุด — ต้องรวมเส้นนี้) · ต้องปิดก่อนมี guest แถวแรก (T-1406) · `security` ให้ระดับ |
| #54 | Info → ผู้ใช้ | `mobile/app.config.ts:115` `scheme: 'football-blacksheep'` เป็นค่าที่ engineer เลือก (deep link) · ไม่อยู่ใน design · engineer แจ้งว่ารอผู้ใช้ยืนยัน · bundle id / package / host production / `ascAppId` / service account เป็นค่าตัวอย่าง `REPLACE-ME` (ถูกต้อง — ห้ามแต่งค่า) | ผู้ใช้ (ยืนยัน scheme + ให้ค่าจริงตอนพร้อม) · `business-analyst` ลงบันทึกถ้าผู้ใช้เคาะ |
| #55 | Info (กระบวนการ) | engineer ของ T-1203 แก้ไฟล์ prompt ของตัวเอง `.claude/agents/frontend-engineer.md` (ส่วน stack) · orchestrator แจ้งว่าผู้ใช้ยืนยัน stack แล้ว · **QA ไม่เห็นคำยืนยันของผู้ใช้เอง** และไม่ได้ตรวจ diff ของไฟล์นั้น (QA ไม่รัน git) · MA-2 กำหนดให้ "คน" แก้ stack config | ผู้ใช้ตรวจ diff ของ `.claude/agents/frontend-engineer.md` เอง |

### สิ่งที่ `security` ต้องดู (QA ไม่ปิดด่านความปลอดภัย)

1. **🔒 T-1602** — เส้นออกตั๋ว/poll · เพดานรายวัน · `walletUpdated` เฉพาะเจ้าของ
2. **🔒 T-1309** — sec #35 · **🔒 T-1310** — sec #34 (ค) · nonce ในหน่วยความจำ (process เดียว · เพดาน 10,000 เป็นทางให้คนนอกทำให้ 429 ได้ภายในถัง `authLimiter` — ให้ระดับ)
3. **🔒 T-2509** — MR-10 unix socket · sec #23
4. **🔒 T-2401** — ด่านกลไกเขียวแล้ว · คีย์แอดมินใน `sessionStorage` · TP-M23 ข้อ 8
5. **#53 🔒** — guest ตั้งชื่อเอง (ก่อนมี guest แถวแรก)

## Unverified Behaviour — รอบนี้

- TP-804 ข้อ 3 (ห้อง Hard ไม่มีเหรียญรางวัล/แต้มอันดับ) อ่านจาก schema + โค้ดเท่านั้น → ข้อ 50
- TP-1203 ข้อ 3 (เครื่องจริงผ่าน LAN/tunnel) · build production จริง (`eas build`) → ข้อ 51
- #53 guest ตั้งชื่อเอง — อ่านจากโค้ด ยังไม่มีบัญชี guest ให้ยิงจริง → ข้อ 52
- Sign in with Apple จริงกับ nonce จาก server (ข้อ 40 เดิม — ขยาย)

## Review Outcome

**Status:** ✅ Verified (FULL)

- ✅ T-803 · ✅ T-804 · ✅ T-306 · ✅ T-1602 🔒 · ✅ T-1309 🔒 · ✅ T-1310 🔒 · ✅ T-1203 · ✅ T-2509 🔒 · ✅ T-2401 🔒 (ตรวจซ้ำ) · ❌ 0
- **#49 ปิด** (ด่านกลไก `security_scan` เขียว) · เปิดใหม่ **#53 🔒** · **#54** · **#55**
- สวีปกลไกเขียวทั้งชุด (root + `mobile/`) · `test:db` 28/28 บน cluster ชั่วคราว
- 🔒 T-1602 · T-1309 · T-1310 · T-2509 · T-2401 รอ `security` (QA ไม่ปลดด่าน) · #53 🔒 ใหม่
- T-2508 คง **blocked** — MR-16 ยังไม่มีคำยืนยันของผู้ใช้ในแหล่งที่ตรวจได้ฝั่ง Knowledge (orchestrator ส่งต่อซ้ำว่าผู้ใช้ยืนยันแล้ว — ยังเป็นข้อความที่ agent ส่งต่อ)
- **ต้องให้คนตัดสิน**: (1) รับผลรอบนี้ (2) ยืนยัน MR-16 กับ session ฝั่ง Knowledge (3) ยืนยัน `scheme` ของแอป (#54) (4) ตรวจ diff ของ `.claude/agents/frontend-engineer.md` (#55) (5) `test:db` รันบนฐานไหน (#38 · U-22 · T-2512)

**ผู้รับงานต่อ**: `security` (🔒 T-1602 · T-1309 · T-1310 · T-2509 · T-2401 · #53) · `backend-engineer` (#53 ใน T-1402 · #50 · #52 เดิม) · `project-manager` (relay สถานะ) · **ผู้ใช้** (ข้อ 1–5)
