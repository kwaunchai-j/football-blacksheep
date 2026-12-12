# review/phase-21.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-07 (วันที่จากสภาพแวดล้อมของ session — ผู้ใช้ยังไม่ได้ยืนยัน) โดย `qa-engineer` ตอนเปิดรอบ FULL ส่วนต่างรอบแปด (T-2722 · T-2724 · T-2902 · T-2904 · T-2413 · T-2903 · T-2414) · ครอบรอบ **FULL 2026-12-07 เฟส 27 ส่วนเพิ่ม (T-2719 · T-2720 · T-2721 🔒 · ✅ Verified (FULL))** — รวมหัวไฟล์สรุปรอบ · `Verification Summary` · `Verified File Manifest` · `Per-Task Results` · `Issues Found` · `Review Outcome` ของรอบนั้น · สถานะล่าสุดของทุก Open Issue และ Unverified Behaviour ยังอยู่ใน `review.md` (ไม่ได้ย้าย) · relay ของรอบนั้นยังอยู่ใน `review.md` `## Knowledge sync`

---

### หัวไฟล์สรุปรอบ (เดิมอยู่บนสุดของ `review.md`)

**รอบ QA ล่าสุด**: **2026-12-07 · verify mode: FULL · ขอบเขต: เฟส 27 ส่วนเพิ่ม — T-2719 (สวิตช์ "ฉันคือใคร" ฝั่ง server · RM-18) · T-2720 (แอปซ่อนการ์ด · RM-18) · T-2721 🔒 (Heads Up ใน `beta` ฝั่ง server · RM-19 · U-46) · ผล: ✅ Verified (FULL)** — ทั้งสามงาน ✅ · 🔒 T-2721 / เฟส 27 คงไว้ (ยังไม่มีรอบ `security` ของ T-2721) · ปิด #82 · เปิดใหม่ #87 (Minor → T-2106) · #88 (Low · พัก) · #89 (Info → SA) · ดู [Review Outcome](#review-outcome) · วันที่ 2026-12-07 มาจากสภาพแวดล้อมของ session — **ผู้ใช้ยังไม่ได้ยืนยัน**
**รอบก่อนหน้า**: หน้าแอดมิน POC (เฟส 24) 4 รอบ — FULL/TARGETED 2026-12-06 · FULL 2026-12-07 (T-2402 · T-2406) · TARGETED 2026-12-07 (#85 · ✅ Verified (TARGETED)) — ย้ายแบบ verbatim ไป [`review/phase-20.md`](review/phase-20.md) แล้ว · รอบเก่ากว่านั้นอยู่ที่ `review/phase-1.md`…`phase-19.md`
**งาน DEV ที่ตรวจในรอบนี้** (ยังไม่ commit · working tree): server — `config/env.js` · `config/features.js` · `game/RoomManager.js` · `realtime/handlers/roomHandlers.js` · `game/headsupDeckToken.js` (ใหม่) · `api/controllers/headsupController.js` · `api/routes/headsupRoutes.js` · `api/validators/headsupValidator.js` · `db/repositories/headsupRepository.js` · `db/repositories/statsRepository.js` (คอมเมนต์) · `.env.example` · แอป — `mobile/src/api/appConfig.ts` · `mobile/src/config/releaseMode.ts` · `mobile/src/screens/HomeScreen.tsx` · เทสต์ — `tests/whoami-switch.test.js` · `tests/headsup-deck-token.test.js` · `tests/headsup-finish.test.js` (ใหม่ทั้งสาม) · `tests/run.js` · `tests/release-mode.test.js` · `tests/route-modes.test.js` · `tests/headsup.test.js` · `tests/auth-bearer.test.js` · `tests/admin-stats.test.js` · `tests/migrate.test.js` (pin `schema.sql` — #82) · `mobile/__tests__/home-screen-test.tsx` · `mobile/__tests__/game-store-test.ts` · `mobile/test-utils/harness.tsx` · `gameHarness.tsx`

> **เกณฑ์ที่รอบนี้ใช้เทียบ** คือเอกสารใน Knowledge repo (`C:\football-blacksheep-knowledge`) ฉบับล่าสุด (อ่านอย่างเดียว):
> `design.md` §3.17 RM-3 (ตาราง — `headsup` เปิดใน `beta` · `whoami` ปิดด้วย `auto`) · RM-4 · RM-8 · RM-17 · **RM-18** · **RM-19** (รวม U-45 · U-46) · Data Model (§2.15 และหัวข้ออื่น — รอบนี้ไม่มี migration) ·
> `plan.md` แถว T-2719 · T-2720 · T-2721 (และ T-2106 · Sequencing "2026-12-07 RM-18/RM-19") · `test-plan.md` **TP-RM18** ข้อ 1–9 · **TP-RM19** ข้อ 1–13 (รวม 6a · 6b · 11a) · ตาราง "เทสต์เดิมที่ต้องเปลี่ยน" (`headsup.test.js` · เว็บเดิม `client/src/headsup.js`) ·
> `security.md` — ยังไม่มีรอบที่ครอบ T-2721 · QA ไม่ทำแทน ไม่ปิด/ไม่ให้ระดับข้อของ security

---

## Verification Summary — 2026-12-07 (FULL · เฟส 27 ส่วนเพิ่ม — T-2719 · T-2720 · T-2721 🔒)

> วันที่ 2026-12-07 มาจากสภาพแวดล้อมของ session — **ผู้ใช้ยังไม่ได้ยืนยัน** · ค่าลับ/โฮสต์จริงไม่ถูกเขียนในเอกสารนี้

**Verify mode: FULL** · ขอบเขต = T-2719 · T-2720 · T-2721 🔒 (ตามคำสั่งของ session ผู้สั่งงาน) · ไม่ตรวจซ้ำงาน verified แล้วของเฟส 27/24 นอกจากที่เทสต์ทั้งชุดรันซ้ำให้
**effort**: อ่านโค้ดทุกไฟล์ใน diff เทียบ RM-18 · RM-19 · RM-3/4/8/17 · TP-RM18 · TP-RM19 ทีละข้อ + รันด่านกลไกครบ + mutation ในหน่วยความจำ (preload ใน scratchpad · ไม่มีไฟล์ในรีโปถูกแก้)
**deterministic_gate**: คำสั่งของ package = รันสวีปกลไกเต็มชุดเอง → `node .claude/scripts/static-analysis-gate.js` **PASS** (lint · typecheck · build · test · `security_scan` · `dependency_scan` ok · format ข้ามเพราะไม่มีคำสั่ง) — `security_scan` ไม่ใช่การรับรองความปลอดภัย · สวีปของ gate **ไม่ครอบชุดแอป** (`npm test -w mobile`) จึงรันแยก — ผลอยู่ในตารางด้านล่าง

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `static-analysis-gate.js` | ✅ PASS |
| `npm run lint` · `npm run typecheck` (root) | ✅ exit 0 · exit 0 |
| `npm test` (ตัวรันตั้ง `full`) · `RELEASE_MODE=beta npm test` | ✅ 16/16 ชุด · ✅ 16/16 ชุด — รวม `whoami-switch` **59/59** · `headsup-deck-token` **37/37** · `route-modes` 13/13 |
| `npm run test:db` (ฐานชั่วคราว `127.0.0.1:54330/fbs_t2721` · `MIGTEST_ADMIN_URL` = `…:54330/postgres` · ไม่แตะฐาน dev) | ✅ **ผ่านครบ 45 รอบ (40 ชุด)** · ชุดสองโหมด: `headsup-finish` **40/40 `full` + 50/50 `beta`** · `admin-content` 67/67 ×2 · `admin-stats` 26/26 `full` + 28/28 `beta` · `admin-content-data` 37/37 ×2 · `admin-reports` 45/45 ×2 · อื่น ๆ: `release-mode` 61/61 · `headsup` 34/34 · `auth-bearer` 128/128 · `mode-rewards` 37/37 · **`migrate` 244/244** (#82 ปิด) |
| `RELEASE_MODE=beta npm run test:db` (บังคับทุกชุดเป็น `beta`) | ⚠️ (ตามคาด) **ผ่าน 28/40 รอบ** — ล้ม 12 รอบ: ทั้ง 12 ชุดไม่มี `modes` ใน `tests/run.js` = ประกาศเป็นชุดโหมด `full` (RM-12 "ชุดเดิมรันใน `full`"): `admob-ssv-db` · `ad-ticket` · `auth-bearer` · `guest-gates` · `socket-revoke` · `coins-regression` · `profile-frames` · `ranking` · `coin-faucet` · `items` · `headsup` · `mode-rewards` · ทุก FAIL ที่ QA อ่านมาจากความสามารถที่ปิดใน `beta` (404 ของ `/api/leaderboard` · `/api/ads/*` · `/api/items` · `/api/wallet` · โบนัสสมัคร 0 · `FeatureDisabledError` ของชั้นข้อมูล · หมวดเสียเหรียญถูกซ่อน) — ไม่มีข้อใดชี้ไปที่ whoami/Heads Up ที่แก้รอบนี้ · ชุดที่ประกาศสองโหมด + ชุด `beta` เฉพาะ (`release-mode` 61/61 · `guest-account` 55/55 · `whoami-switch` 59/59 · `headsup-finish` · `admin-*`) ผ่านหมด · `migrate` 244/244 |
| `npm test -w mobile` | ⚠️ **400/401** (30/31 ชุด) — ล้ม 1 ข้อ: `release-mode-test.ts` "the app fallback equals the server beta table" ต่างกันคีย์เดียว `headsup` (server `beta` = `true` · แอป `BETA_FEATURES.headsup` = `false`) → **#87** (ตัดสินด้านล่าง) |
| `npm run typecheck -w mobile` · `npm run lint -w mobile` | ✅ exit 0 · exit 0 |
| `check-schema-contract.js` · `check-status-sync.js` | ไม่มีอะไรให้ตรวจ (ไม่มี `schema.prisma` — schema เป็น SQL migration · ไม่มี `plan.md` ใน DEV) · `git status` ไม่มีไฟล์ใต้ `server/src/db/migrations/` เปลี่ยน → **ไม่มี schema change** ตรง RM-18/RM-19 "ไม่มีการเปลี่ยน schema" |

### Mutation (preload แก้ข้อความ source ของไฟล์เป้าตอน compile ในหน่วยความจำ — ไม่มีไฟล์ในรีโปถูกแก้ · สคริปต์อยู่ใน scratchpad)

| การเจาะ | ชุดที่ใช้ | ผล |
|---|---|---|
| `minSecFor` คืนค่าสั้นเสมอ (ช่องโหว่ U-46 กลับมา) | `headsup-deck-token` · `headsup-finish` `beta` | ✅ จับได้ทั้งสอง (finish 13 FAIL) |
| ตัดการเทียบ `userId` ของ token | ทั้งสอง | ✅ จับได้ (token ของบัญชีอื่นได้กรอบ) |
| ตัดเงื่อนไข "เร็วเกิน" (`< issuedAt + minSec − 3`) | ทั้งสอง | ✅ จับได้ (finish 12 FAIL) |
| ตัดเงื่อนไข "เก่าเกิน" (`> issuedAt + seconds + 600`) | `headsup-deck-token` | ✅ จับได้ |
| HMAC ด้วย `JWT_SECRET` ดิบแทนกุญแจ HKDF | `headsup-deck-token` | ✅ จับได้ |
| ตัดการบังคับ `seconds` ∈ {30, 60, 90} | ทั้งสอง | ✅ จับได้ |
| `listForPlayer` ไม่สน `features.shop` (หมวดที่ต้องซื้อโผล่ใน `beta`) | `headsup-finish` `beta` | ✅ จับได้ (5 FAIL) · ใน `full` รอด = mutant สมมูล (`shop` เปิด) ตามคาด |
| แจกล้มตอบ `400` แทน `500` | `headsup-finish` `beta` | ✅ จับได้ |
| ตัดเช็ก `betaFrame` ใน `/finish` (`full`) | `headsup-finish` `full` | ✅ จับได้ — และด่านชั้นข้อมูล RM-4 (ค) ยังกันจริง: `grantEventFrame` โยน `FeatureDisabledError` → ไม่มีแถว (ได้ `500` แทน `granted:false`) |
| `assertModeOpen` ไม่กั้นอะไร | `whoami-switch` | ✅ จับได้ (8 FAIL — ได้ห้อง whoami จริงทั้งที่ปิด) |
| ตัดเช็กโหมดใน `joinRoom` อย่างเดียว | `whoami-switch` | ✅ จับได้ (2 FAIL) |

### เทียบสัญญา (อ่านโค้ด + หลักฐานด้านบน)

| สัญญา | ตรงไหม | จุดในโค้ด / หลักฐาน |
|---|---|---|
| RM-18 env `GAME_MODE_WHOAMI` = `auto`/`on`/`off` ตรงตัว · ไม่ตั้ง = `auto` · ค่าอื่นไม่บูต · อ่านครั้งเดียวตอนโหลด (RM-7) | ✅ | `env.js` `resolveGameModeWhoami` (`includes` ตรงตัว · ไม่ trim) · `whoami-switch` [1][2]: 9 แถวของเมทริกซ์ · 10 ค่าผิด × 2 โหมด (รวม `""` · `"off\n"`) · `server/src/index.js` ไม่บูตจริง |
| RM-18 `auto` ตามโหมด · `on`/`off` ทับได้ทั้งสองโหมด (ข้อยกเว้นเดียวของ "โหมดเป็นเพดาน") | ✅ | `features.js` ตาราง `beta.whoami=false` · `full.whoami=true` แล้วทับด้วย `on`/`off` · `Object.freeze` คงเดิม |
| RM-18 `MATCH_MODE=whoami` ขณะปิด → ไม่บูต | ✅ | `features.js` โยนตอนโหลด · `whoami-switch` [5] (3 แบบปิด → ไม่บูต · 2 แบบเปิด → บูต · `server/src/index.js` จริง) |
| RM-18 `createRoom {mode:'whoami'}` ตอนปิด → error "โหมดนี้ยังไม่เปิด" **ไม่ตกเป็นแกะดำ** · ไม่มีห้องเกิด | ✅ | `RoomManager.assertModeOpen` เรียกก่อนบรรทัดแปลงโหมดไม่รู้จัก (`createRoom`) และ handler เรียกซ้ำก่อนแตะฐาน · probe socket จริง: `gameError` + ทะเบียนห้องว่าง · ควบคุมแกะดำยังสร้างได้ |
| RM-18 `joinRoom`/`rejoinRoom` เข้าห้อง whoami ตอนปิด → error เดียวกัน | ✅ | `joinRoom` เช็กก่อนสถานะห้อง · `rejoinRoom` เช็ก**หลัง** token ตรง (คนถือ token ผิดได้ข้อความทั่วไป ไม่รู้โหมด) · handler แปลงเป็น `rejoinFailed` |
| RM-18 / RM-8 `/api/app/config` 13 คีย์ · dashboard ไม่มี `whoami` เมื่อปิด · แอดมิน/คลังคำไม่เปลี่ยน · ไม่ลบโค้ด/ข้อมูล | ✅ | `appRoutes.js` ส่ง `{...features}` · `liveStats` นับ `byMode` จากห้องจริง (ไม่มีห้อง = ไม่มีคีย์) · ไม่มีไฟล์ถูกลบ (`whoamiHandlers` ฯลฯ คงอยู่) · `mode-rewards` (ชุดเดิมของ whoami) ผ่านใน `full` = TP-RM18 ข้อ 6 |
| RM-18 / RM-8 แอปซ่อนการ์ด (ไม่ใช่ปิดปุ่ม) · config ล้ม = ซ่อน · server ตอบ "ยังไม่เปิด" → แสดงข้อความ + กลับจอหลัก | ✅ | `HomeScreen.tsx` `visibleModes` กรองด้วย `features[m.feature]` · ถ้าโหมดที่เลือกถูกปิดทีหลังตกกลับแกะดำ (ไม่ส่งห้อง whoami) · `BETA_FEATURES.whoami=false` · `parseAppConfig` คีย์ไม่ครบ = beta · `home-screen-test` 5 เคส · `game-store-test` 2 เคส (`gameError`/`rejoinFailed` → home + notice + ลืมห้อง) · "ตัวเลือกในห้องรอ": แอปไม่มีตัวเลือกโหมดในห้องรอ (`LobbyScreen` แสดงชื่อโหมดอย่างเดียว · โหมดคงที่ตลอดอายุห้อง `Room.js:12`) |
| RM-3/RM-4 (ก) `headsup` เปิดทั้งสองโหมด · `/api/headsup/*` เมานต์รวมแอดมิน | ✅ | `features.js` `beta.headsup=true` · `routes/index.js:40` เมานต์ตาม `features.headsup` · `route-modes` จัด 7 เส้น headsup เป็น `both` · `release-mode` [1] (401/200/400/401/400/401/200) |
| RM-19 (1) shop ปิด → `listForPlayer` คืนเฉพาะ `is_free` แม้เคยถือ · `deck` หมวดที่ต้องซื้อ → `404` "ไม่พบหมวดที่เลือก" · ผสม → `404` ทั้งคำขอ | ✅ | `headsupRepository.js` `($2::boolean AND i.code IS NOT NULL)` ด้วย `features.shop` — ด่านอยู่ชั้นข้อมูล · `drawDeck` ตรวจจากรายการเดียวกัน · `headsup-finish` `beta` [1] (seed `user_items` แล้วยังไม่เห็น · guest/สมาชิกที่ถือสิทธิ์ → 404 ไม่มี `players`/`deckToken`) · `full`: ราคา 50 · `403` ตามเดิม |
| RM-19 (2) `requireAuth` ไม่มีด่านสมาชิก · guest เรียกได้ทั้งสามเส้น · ไม่มี token → 401 | ✅ | `headsupRoutes.js` · `headsup-finish` [1] · `auth-bearer` (เพิ่ม `/finish`) · บัญชีปิด → 401 ที่ `requireAuth` (`resolveUserFromClaims`) |
| RM-19 (3) `/deck { categories, count, seconds }` · `seconds` ∈ {30,60,90} ตัวเลขเท่านั้น · token `hd1.<userId>.<issuedAt>.<seconds>.<minSec>.<mac>` · `mac` = HMAC-SHA256 base64url ด้วยกุญแจ HKDF-SHA256(`JWT_SECRET`, info `futdiva/headsup-deck/v1`) · ไม่เพิ่ม env · ไม่เก็บสถานะ | ✅ | `headsupValidator.js` (`"30"` · `null` · `30.5` · ไม่ส่ง → 400) · `headsupDeckToken.js` `subKey()` (`hkdfSync` · แคชตามค่าลับ) · `SHAPE` บังคับ `mac` 43 ตัว base64url และเทียบเป็นสตริงของค่าที่ server สร้าง (ไม่มีช่อง non-canonical แบบ #57) · `headsup-deck-token` [1] คำนวณ HKDF แยกแล้วเทียบ |
| U-46 `minSec` server คำนวณ: `n < count` → `max(min(seconds, n×1), 5)` · ไม่งั้น `seconds` · ค่าจากผู้เรียกไม่มีผล | ✅ | `minSecFor` · controller ส่ง `requested: count` · `dealt: players.length` · token ไม่รับ `minSec` จากคำขอ · TP-RM19 ข้อ 4/6a/6b: unit (1→30/90 · 12/20/39 · พื้น 5 · ไม่เกิน `seconds`) + integration (ได้ 2 จาก 10 → 5 · `count:1` → 60 · 2 จาก 2 → 90) |
| RM-19 `/finish` ลำดับตรวจ: รูป → `mac` (`timingSafeEqual`) → `userId` → `now ≥ issuedAt+minSec−3` → `now ≤ issuedAt+seconds+600` · ไม่ผ่าน → `400` ข้อความกลาง | ✅ | `verify()` ตามลำดับเป๊ะ · คืน `{ok}` ไม่บอกข้อที่ตก · ทุกเคสใน `headsup-finish` [2] ได้ body เดียวกัน · ขอบทั้งสองด้านทดสอบด้วยนาฬิกาเลื่อน (ไม่นอนรอ) |
| RM-19 ผ่าน → `betaFrame` เปิด: `grantEventFrame` (guest ใส่อัตโนมัติ · สมาชิกไม่ใส่) → `{granted:true}` · ส่งซ้ำไม่มีแถวเพิ่ม · `full` → `{granted:false}` · แจกล้ม → `500` "บันทึกกรอบไม่สำเร็จ ลองใหม่" · token เดิมลองซ้ำได้ | ✅ | controller `finish` · `frameRepository.grantEventFrame` (ทรานแซกชันเดียว · `ON CONFLICT DO NOTHING` · `FOR UPDATE` · `is_active`) · `headsup-finish` [3][4] · `full` ตรวจ token ก่อนแล้วค่อยดู `betaFrame` (token เสีย → 400 ใน `full` ด้วย) |
| RM-19 (4) ไม่บันทึกคะแนน/ผลเกม · ไม่มีแถว `games` · dashboard ไม่ขยับ · เหรียญไม่ขยับ | ✅ | `/finish` รับแค่ `deckToken` · `headsup-finish` นับ `games` + `gamesPerDay`/`gameTotals` ก่อน/หลัง · `coin_balance` เท่าเดิม |
| RM-19 แอดมิน `/api/headsup/admin/*` ทั้งสองโหมด · ไม่มี/ผิดคีย์/Bearer แทนคีย์ → 401 | ✅ | `headsup-finish` [5] ทั้ง 4 method · หมวดทดสอบยังอยู่ครบหลังเคสปฏิเสธ |
| `/finish` มี `writeLimiter` (AC ของ T-2721) | ✅ (มีข้อสังเกต #88) | `headsupRoutes.js` — ถังเดียวกับการแก้โปรไฟล์ · ข้อความ 429 "ปรับแต่งโปรไฟล์ถี่เกินไป" |
| T-2721 AC: `headsup.test.js` ส่ง `seconds` · ชุดที่คาด 404 ของ headsup ใน `beta` แก้ตาม · เว็บเดิม `client/src/headsup.js` ได้ 400 **ไม่ต้องแก้** | ✅ | `headsup.test.js` ทุกคำขอ `/deck` ส่ง `seconds: 30` (34/34) · `route-modes` · `release-mode` แก้แล้ว · `client/src/headsup.js:18` ส่ง `{categories, count}` → 400 ตามที่ `plan.md` T-2721 และ `test-plan.md` ตาราง "เทสต์เดิมที่ต้องเปลี่ยน" เขียนว่า "ตั้งใจไม่แก้" (`client/` เลิกพัฒนา MA-1 · server ไม่เสิร์ฟแล้ว T-1307) |

### ข้อที่ผู้สั่งงานขอให้ตัดสิน (ตรวจเอง ไม่ได้รับตามคำบอก)

1. **`release-mode-test.ts` ของแอปแดง (`headsup`)** → เปิด **#87** (Minor) **ผูกกับ T-2106 ไม่ใช่ T-2720/T-2721**: ตาราง `beta` ของ server ตรง RM-3 แล้ว (`headsup` = เปิด) · RM-8 ให้ "เรียกไม่สำเร็จ → ทำตัวเป็น `beta`" ดังนั้นข้อ assert ของเทสต์ถูก และสิ่งที่ล้าหลังคือ `mobile/src/config/releaseMode.ts` `BETA_FEATURES.headsup` · แต่การพลิกเป็น `true` ตอนนี้จะเปิดทางเข้า "ทายนักเตะบนหัว" ไปหา `PlaceholderScreen` (`mobile/src/app/headsup.tsx`) และ `fetchHeadsDeck` ยังไม่ส่ง `seconds` (`mobile/src/game/headsup.ts:19` → จะได้ 400) — ทั้งสองอย่างเป็นงานของ T-2106 (จอ Heads Up · อ่านการเปิด/ซ่อนจาก `features` · ส่ง `seconds`) ซึ่ง `plan.md` เรียงไว้หลัง T-2721 และ T-2602 (build ลงเครื่อง) รอ T-2106 → ไม่มี build ที่ออกไปพร้อมความต่างนี้ · T-2720 แตะ `BETA_FEATURES` เฉพาะ `whoami` ตามขอบเขตของตัวเอง · **ช่องของแผน**: AC ของ T-2721/T-2106 และตาราง "เทสต์เดิมที่ต้องเปลี่ยน" ของ `test-plan.md` ไม่ได้ระบุเทสต์ตัวนี้ (และข้อ "fallback hides everything: only betaFrame is on" ที่ต้องแก้พร้อมกัน) · ระหว่างนี้: ถ้าเปิดแอปปัจจุบันกับ server `beta` ที่ตอบได้ จะเห็นทางเข้า Heads Up ที่ไปจอ placeholder (ไม่มีอันตราย · ไม่ได้ build ออก)
2. **pin ของ `schema.sql` ใน `tests/migrate.test.js`** (`8f4641f8…` → `845f59e3…`) → **ถูกต้อง**: `git show HEAD:…/legacy/schema.sql | sha256sum` = `845f59e3…` · blob ก่อนย้าย (`db526dd^:server/src/db/migrations/schema.sql`) = `845f59e3…` เท่ากัน (การย้ายใน `db526dd` เป็น rename 0 บรรทัด) · ค่าเดิม `8f4641f8…` = sha256 ของ blob เดียวกันเมื่อแปลงเป็น CRLF (QA คำนวณซ้ำได้ตรง) · ไฟล์บนดิสก์ตอนนี้ไม่มี `\r` · `.gitattributes` (`server/src/db/migrations/**/*.sql text eol=lf` · commit `0f65955`) ทำให้ดิสก์ = blob ทุกเครื่อง → เจตนาของเทสต์ "ย้ายแล้วไม่แก้แม้ไบต์เดียว" ยังเทียบกับเนื้อใน git จริง ไม่ได้อ่อนลง · `migrate` 244/244 → **ปิด #82**
3. **ช่องโกงที่เหลือของ Heads Up (หมวดฟรีเล็ก → พื้น 5 วินาที)** → **ตรง RM-19/U-46** ไม่ใช่ข้อบกพร่อง: สูตรในโค้ดเท่ากับสูตรใน design ทุกตัว · ผู้ยิงตรงเลือก `seconds: 30` + `count` สูงสุด (80) ได้ `minSec = max(min(30, n), 5)` เมื่อ `n` < 80 — แย่สุด = ขนาดหมวดฟรีที่เล็กที่สุด พื้น 5 · design เขียนรับความเสี่ยงนี้ไว้ ("เลือกหมวดฟรีที่มีรายชื่อน้อยแล้วรออย่างน้อย 5 วินาที — หมวดเป็นของที่แอดมินคุม · ยอมรับเพราะรางวัลฟรี") และ TP-RM19 ข้อ 6b ตรึง "ผ่านตั้งแต่ `issuedAt + 2`" · **ข้อสังเกตเดียว**: เพราะสูตรมี `− 3` เวลารอจริงขั้นต่ำคือ **2 วินาที** ไม่ใช่ "อย่างน้อย 5 วินาที" ตามถ้อยคำใน design → **#89** (Info → SA: ถ้อยคำของความเสี่ยงที่ผู้ใช้รับไว้ควรตรงตัวเลขจริง) · ไม่บล็อก
4. **`test:db` บังคับ `beta`** → **ไม่ใช่ regression**: ล้ม 12/40 รอบ ตามคาด — ทั้ง 12 ชุดไม่มี `modes` ใน `tests/run.js` = ประกาศเป็นชุดโหมด `full` (RM-12 "ชุดเดิมรันใน `full`"): `admob-ssv-db` · `ad-ticket` · `auth-bearer` · `guest-gates` · `socket-revoke` · `coins-regression` · `profile-frames` · `ranking` · `coin-faucet` · `items` · `headsup` · `mode-rewards` · ทุก FAIL ที่ QA อ่านมาจากความสามารถที่ปิดใน `beta` (404 ของ `/api/leaderboard` · `/api/ads/*` · `/api/items` · `/api/wallet` · โบนัสสมัคร 0 · `FeatureDisabledError` ของชั้นข้อมูล · หมวดเสียเหรียญถูกซ่อน) — ไม่มีข้อใดชี้ไปที่ whoami/Heads Up ที่แก้รอบนี้ · ชุดที่ประกาศสองโหมด + ชุด `beta` เฉพาะ (`release-mode` 61/61 · `guest-account` 55/55 · `whoami-switch` 59/59 · `headsup-finish` · `admin-*`) ผ่านหมด · `migrate` 244/244
5. **เว็บเดิม `client/src/headsup.js` ได้ 400** → **ตรงแผน**: `plan.md` T-2721 "… `client/src/headsup.js` ของเว็บเดิมก็จะได้ `400` — **ไม่ต้องแก้**" และ `test-plan.md` ตาราง "เทสต์เดิมที่ต้องเปลี่ยน" "เว็บเดิมได้ `400` **ตั้งใจไม่แก้**" · โค้ดยืนยัน (`:18` ไม่ส่ง `seconds`) · ไม่เปิด issue

## Verified File Manifest

อ่านจริงทุกไฟล์ · ไม่มีไฟล์แอป/เทสต์ถูกแก้โดย QA (preload ของ mutation อยู่ใน scratchpad นอกรีโป · ฐานที่ใช้คือคลัสเตอร์ชั่วคราว `127.0.0.1:54330` เท่านั้น):
- **T-2719**: `server/src/config/env.js` · `server/src/config/features.js` · `server/src/game/RoomManager.js` · `server/src/realtime/handlers/roomHandlers.js` · `.env.example` · `tests/whoami-switch.test.js` (ใหม่) · `tests/admin-stats.test.js` · `tests/release-mode.test.js` · `tests/run.js` — อ่านประกอบ (ไม่เปลี่ยน): `server/src/game/Room.js` · `game/constants.js` · `realtime/handlers/matchmakingHandlers.js` · `api/routes/appRoutes.js` · `server/src/admin/liveStats.js`
- **T-2720**: `mobile/src/api/appConfig.ts` · `mobile/src/config/releaseMode.ts` · `mobile/src/screens/HomeScreen.tsx` · `mobile/__tests__/home-screen-test.tsx` · `mobile/__tests__/game-store-test.ts` · `mobile/test-utils/harness.tsx` · `gameHarness.tsx` — อ่านประกอบ: `mobile/src/screens/LobbyScreen.tsx` · `mobile/__tests__/release-mode-test.ts` · `mobile/src/app/headsup.tsx` · `mobile/src/game/headsup.ts`
- **T-2721**: `server/src/game/headsupDeckToken.js` (ใหม่) · `server/src/api/controllers/headsupController.js` · `server/src/api/routes/headsupRoutes.js` · `server/src/api/validators/headsupValidator.js` · `server/src/db/repositories/headsupRepository.js` · `server/src/db/repositories/statsRepository.js` (คอมเมนต์) · `tests/headsup-deck-token.test.js` (ใหม่) · `tests/headsup-finish.test.js` (ใหม่) · `tests/headsup.test.js` · `tests/route-modes.test.js` · `tests/auth-bearer.test.js` — อ่านประกอบ: `server/src/db/repositories/frameRepository.js` · `api/middlewares/requireAuth.js` · `asyncHandler.js` · `errorHandler.js` · `rateLimiters.js` · `api/routes/index.js` · `client/src/headsup.js`
- **#82**: `tests/migrate.test.js` · `.gitattributes` · blob ของ `legacy/schema.sql` ที่ `HEAD` และ `db526dd^` (อ่านอย่างเดียว)

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| **T-2719** | ✅ Verified | RM-18 ครบทุกข้อ (ตารางเทียบสัญญา) · TP-RM18 ข้อ 1–5 · 7 ใน `whoami-switch` 59/59 (process ลูกจริง · socket จริง · ไม่แตะฐาน) · ข้อ 6 = `mode-rewards` 37/37 ใน `full` + `admin-stats` `beta` ด้วย `on` · ข้อ 9 อ่านโค้ด (คลังคำ/แอดมินไม่เปลี่ยน · ไม่ลบไฟล์ · ไม่มี migration) · mutation 2/2 ถูกจับ |
| **T-2720** | ✅ Verified | TP-RM18 ข้อ 8: ซ่อนการ์ด (ไม่ใช่ปิดปุ่ม) · config ล้ม/คีย์ไม่ครบ = ซ่อน · ปิดทีหลังตกกลับแกะดำ · "ยังไม่เปิด" → ข้อความ + จอหลัก + ลืมห้อง (`home-screen-test` 5 เคส · `game-store-test` 2 เคส ผ่าน) · อ่านจาก `/api/app/config` ไม่ฝังค่า · ไม่ลบจอ/โค้ด whoami · mobile typecheck/lint 0 · ข้อเดียวที่แดงในชุดแอปเป็นคีย์ `headsup` → #87 ของ T-2106 (ไม่ใช่ขอบเขตงานนี้) |
| **T-2721** 🔒 | ✅ Verified · **🔒 คงไว้** (ปลดโดย `security` เท่านั้น — ยังไม่มีรอบ `security` ที่ครอบ T-2721) | RM-19 (1)(2)(3)(4) + U-45 + U-46 ครบ · TP-RM19 ข้อ 1–4 · 6 · 6a · 6b · 7 · 8 · 9 · 11 · 11a · 12 · 13 มีเคสใน `headsup-finish` (40 `full` + 50 `beta`) / `headsup-deck-token` 37/37 / `release-mode` / `route-modes` · ข้อ 5 (HKDF · ไม่ใช่ค่าลับดิบ) ตรวจแล้ว · ข้อ 10 ส่วน "ส่งพร้อมกัน" และข้อ 9 ส่วน "บัญชีปิด" อ่านโค้ดเท่านั้น → Unverified ข้อ 75 · mutation 9/9 ที่มีผล ถูกจับ (+1 mutant สมมูลใน `full`) |

## Issues Found

**รอบ FULL 2026-12-07 (T-2719 · T-2720 · T-2721)**: ไม่มี Critical/Important · **ปิด #82** (Low — `migrate` 244/244 หลัง `.gitattributes` + pin LF) · เปิดใหม่ **#87** Minor (ชุดแอปแดง 1 ข้อ: `BETA_FEATURES.headsup` ต้องตามตาราง `beta` ของ server → `frontend-engineer` ใน T-2106 · + PM/`test-planner` ใส่เป็น AC ของ T-2106) · **#88** Low (`/finish` ใช้ถัง `writeLimiter` ร่วมกับการแก้โปรไฟล์ และข้อความ 429 พูดถึงโปรไฟล์ → `backend-engineer` · พัก · แจ้ง T-2106 ว่า 429 ไม่ใช่เคสลองซ้ำ) · **#89** Info → SA (ถ้อยคำ "รออย่างน้อย 5 วินาที" ใน RM-19 vs เวลาจริง 2 วินาทีจาก `− 3`) · ข้อของ security ไม่ได้แตะ

## Review Outcome

**Status:** ✅ Verified (FULL)

- **ขอบเขต**: T-2719 · T-2720 · T-2721 🔒 (เฟส 27 ส่วนเพิ่ม · RM-18 · RM-19) — ไม่ขยาย
- ✅ **T-2719** · ✅ **T-2720** · ✅ **T-2721** (🔒 คงไว้ — QA ไม่ปลด)
- ด่านกลไก: gate **PASS** · `npm test` 16/16 (`full`/`beta`) · `test:db` **45/45 รอบ** (`migrate` 244/244) · ชุดสองโหมด `headsup-finish` 40/40 + 50/50 · mobile **400/401** (ข้อเดียวที่แดง = #87 ผูก T-2106) · mobile typecheck/lint 0 · mutation 11/11 ที่มีผล ถูกจับ (9 ของ T-2721 · 2 ของ T-2719) · `security_scan` ไม่ใช่การรับรองความปลอดภัย
- 🔒 **Security gate**: T-2721 (เส้นใหม่ที่แจกของจากสัญญาณของ client · HMAC/HKDF จาก `JWT_SECRET` · guest เรียกได้) — **ต้องผ่าน `security` ก่อน deploy** · เฟส 27 🔒 คงเดิม · QA ไม่ปิด/ไม่ให้ระดับข้อของ security
- **ต้องให้คนตัดสิน**: (1) **#87** — ยอมให้ชุดแอปแดง 1 ข้อจนกว่า T-2106 จะพลิก `BETA_FEATURES.headsup` (แนะนำ — ตรงลำดับแผน · ไม่มี build ออกระหว่างนี้) **หรือ** สั่ง `frontend-engineer` แก้ก่อน (ต้องซ่อนทางเข้า Heads Up ด้วยวิธีอื่นจนจอเสร็จ — ซึ่งขัด RM-8 ที่ให้ fallback = `beta`) (2) **#89** — ยืนยันว่ารับความเสี่ยง "หมวดฟรีเล็ก รอ ~2 วินาทีก็ได้กรอบ" (ตัวเลขจริง) หรือให้ SA ปรับสูตร (3) วันที่ 2026-12-07 ของรอบนี้
- **ผู้รับงานต่อ**: `security` (🔒 T-2721) · `frontend-engineer` (T-2106 + #87) · BA workspace (relay ตาราง Knowledge sync · ส่ง #87 ให้ PM/`test-planner` · #89 ให้ SA) · `backend-engineer` (#88 พัก) · `devops` (Unverified ข้อ 73–75 และตั้ง `GAME_MODE_WHOAMI` ในเช็กลิสต์ deploy)
