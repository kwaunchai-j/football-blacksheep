# review/phase-15.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-04 (วันที่ตามคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) · ถูกแทนด้วยรอบ TARGETED ตรวจ `deploy.md` §7 ซ้ำ (T-2307 / #59)

---

## Verification Summary — 2026-11-27 (TARGETED รอบสอง · T-1312 🔒 #56 #57 · T-1309 🔒 #58 · #45a · #60 · T-2307 #59)

> วันที่ 2026-11-27 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน**

**Verify mode: TARGETED** · ขอบเขตตามที่ orchestrator ส่งมา: การแก้ของรอบก่อน (❌ Failed) — #56 · #57 (T-1312 🔒) · #58 (T-1309 🔒) · `security.md` #45 (ก) · #60 · #59 (T-2307) · **ไม่ขยายขอบเขต** — T-1313 · #53 ผ่านไปแล้วรอบก่อน ไม่ได้ตรวจซ้ำ (สวีปเต็มชุดยังครอบเทสต์ของทั้งคู่และเขียว)
**effort**: อ่านโค้ดจริง (`appleNonceStore.js` ทั้งไฟล์ · `config/env.js` ส่วน `decodeSecretBytes`/`isLowEntropySecret`/`FATAL_IN_PRODUCTION`/`validateEnv` · `profileRoutes.js` · `tests/migrate.test.js` fixture `prodEnv` · `tests/auth-providers.test.js` ส่วน 6b/#57/#58/#45a · `deploy.md` §7 ทั้งหมด เทียบเลขบรรทัดกับ `env.js` จริง) + สวีปเต็มชุด + `npm test` 5 รอบ + `test:db` เต็มชุดบน cluster ชั่วคราว + mutation 5 ตัว (preload) + probe 10 ค่า (`validateEnv` จริงใน process ลูก) · `deterministic_gate`: **ไม่ได้รับผลแบบมีโครงสร้าง** → QA รันสวีปเต็มชุดเอง
**เกณฑ์ที่เทียบ** (Knowledge repo · อ่านอย่างเดียว): `design.md` MA-8 (1) (กุญแจ: ว่าง/< 32 ไบต์/มี `changeme` ไม่สนตัวพิมพ์ → ไม่บูต) · MA-8 (3) (ข) `timingSafeEqual` · MA-7 ฉบับ #42 (`APPLE_BUNDLE_ID` ไม่สนตัวพิมพ์หลังตัดช่องว่าง · มี `changeme` = ไม่ได้ตั้ง) · `plan.md` แถว T-1312 · T-1309 (หมายเหตุ [2026-11-27] ฉบับ #42) · T-2307 · `test-plan.md` TP-1308 ข้อ 6b · 6e4 · 13 · `security.md` #42 (ข) · #44 · #45 (ก)
**หมายเหตุ**: ไม่มีการเปลี่ยน schema · `check-schema-contract.js`: ไม่มี `schema.prisma` ("nothing to check" — ไม่ใช่หลักฐานว่าตรง) · `mobile-schema` 69/69 · `check-status-sync.js`: "No module with a `plan.md` found" (three-repo mode)

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `static-analysis-gate.js` | **PASS** — lint · typecheck · build · test · security_scan · dependency_scan ok · format skip (ไม่มีคำสั่งใน profile) |
| `npm test` (ไม่ใช้ DB) × 5 รอบติดกัน (+ 1 รอบใน gate) | ✅ **13/13 ทุกรอบ** · `auth-providers` **144/144** ทุกรอบ (เดิม 126 · เพิ่ม #57 · #58 · #45a) · `env-node-env` 45/45 · **ไม่สั่นแล้ว** — 6b แก้ตัวอักษรแรกของ `mac` (6 บิตมีข้อมูลเสมอ) + เคส #57 คำนวณครบ 4 ตัวท้ายแบบกำหนดแน่นอน 160 รูปจาก 40 nonce (ไม่พึ่งสุ่มโดน) |
| `test:db` เต็มชุด — cluster ชั่วคราว PG 17.4 port 54352 (`fsync=off` · trust · `db:migrate` 0001+0002 + `db:seed` บนฐานชั่วคราวเท่านั้น · `MIGTEST_ADMIN_URL` ชี้ cluster เดียวกัน) | ✅ **29/29 ชุด** · `migrate.test.js` **244/244** (เดิม 238/244) — เคสบูต production MR-12 ทั้ง 6 (ไม่มีตาราง · ไฟล์ค้าง · ค้างแค่ 0002 · checksum ไม่ตรง · ฐานตรง → บูตได้ · ต่อฐานไม่ได้) ผ่านด้วยข้อความของ MR-12 เอง ไม่ใช่ของด่าน env · `auth-bearer` 127/127 · `public-name` 63/63 · `items` 66/66 · `socket-revoke` 32/32 · `coins-regression` 45/45 · `mobile-schema` 69/69 · ที่เหลือเขียวหมด · หยุดและลบ cluster แล้ว (cluster ถูกเปิดใหม่หนึ่งครั้งระหว่างรอบเพื่อรัน M56 · ข้อมูลเดิมใน data dir เดียวกัน) |
| ฐาน dev | `db:migrate --status`: tracked · 0001 baseline + 0002 run · ไม่มีไฟล์ค้าง · ไม่ได้รัน migration · ชุดที่ล้างตัวเองเท่านั้น (ด้านล่าง) |

### ฐาน dev — ชุดที่ล้างตัวเอง และจำนวนแถวก่อน/หลัง

รันทีละชุดบนฐาน dev: `auth-bearer` **127/127** · `public-name` **63/63** · นับทุกตาราง (24 ตาราง + guest + sequence) ก่อน/หลัง:

| ตาราง | ก่อน | หลัง |
|---|---|---|
| ทุกตาราง (`users` 1 · guest 0 · `games` 741 · `coin_transactions` 3 · `user_items` 0 · `item_catalog` 7 · `ad_reward_tickets` 2 · `ad_ssv_callbacks` 0 · ฯลฯ) | — | **ไม่เปลี่ยนเลยทุกตาราง** |
| `guest_name_seq` (sequence ไม่ใช่แถว) | 915 | 919 (+4 จาก fixture guest ที่ใช้ `nextval` — คืนค่าไม่ได้โดยธรรมชาติของ sequence) |

### Mutation ที่ QA รัน (preload แทนเนื้อไฟล์ตอนโหลด · ไม่ได้แก้ไฟล์จริง · ทุกตัวยืนยันว่า pattern ถูกแทนจริง (log `APPLIED`) · DB mutation บน cluster ชั่วคราวเท่านั้น)

| # | Mutation | ชุดที่รัน | ผล |
|---|---|---|---|
| M57-a | **รับ `mac` ที่ไม่ canonical** — คืนการเทียบไบต์ที่ถอดแล้ว (`Buffer.from(m[3], 'base64url')` เทียบกับ `macOf(...)` ดิบ) | `auth-providers` | ✅ ถูกจับ — 2 FAIL (#57: ตัวแปรตัวท้าย 3 รูปต้องถูกปฏิเสธ · ใช้รูป canonical แล้วตัวแปรใช้ซ้ำไม่ได้) · 6b เดิมยังผ่าน (ถูกต้อง — ตัวอักษรแรกมีข้อมูลเสมอ) |
| M58-a | **คืนการเทียบ placeholder ตรงตัว** (`bundleId !== 'com.example.changeme'`) | `auth-providers` | ✅ ถูกจับ — 7 FAIL (`COM.EXAMPLE.CHANGEME` · `Com.Example.ChangeMe` · `com.example.changeme2` · `com.changeme.app` · `changeme` · `com.example.ChAnGeMe.dev` · ตัดช่องว่างแล้วมี changeme) |
| M58-b | ไม่สนตัวพิมพ์แต่ยังเทียบตรงตัว (`toLowerCase() !== 'com.example.changeme'`) | `auth-providers` | ✅ ถูกจับ — 4 FAIL (`changeme2` · `com.changeme.app` · `changeme` · `ChAnGeMe.dev`) |
| M45a | ถอดด่านกุญแจเอนโทรปีต่ำ (`isLowEntropySecret`) | `auth-providers` | ✅ ถูกจับ — 6 FAIL (hex `aa…a` · `00…0` · base64 `AAAA…` · `x…x` · `ff` ซ้ำ · `0x55` ซ้ำ) |
| M56 | **ถอด `APPLE_NONCE_SECRET` ออกจาก fixture `prodEnv`** (สภาพก่อนแก้ #56) | `migrate.test.js` (cluster ชั่วคราว) | ✅ ถูกจับ — **6 FAIL** (238/244) ตรงกับเคสบูต production MR-12 ทั้ง 6 · เทสต์ assert ข้อความเฉพาะของ MR-12 (`migration` · `ไฟล์ migration ค้าง` · `0002_mobile_app` · `checksum` · `กำลังทำงานที่` · `ตรวจสถานะ migration`) จึงแยกได้ว่าล้มที่ด่าน env หรือด่าน MR-12 — ถ้า fixture ขาดตัวแปรอีก ชุดนี้จะแดงทันที ไม่ผ่านแบบหลอก |

**Probe ของ QA** (`validateEnv` ตัวจริงใน process ลูก · `NODE_ENV=production` · ค่าอื่นครบ · กุญแจสุ่มตอนรัน): `APPLE_BUNDLE_ID` = `COM.EXAMPLE.CHANGEME` · `com.example.changeme2` · `"  com.example.changeme  "` · `x.changeme.y` · `"   "` → **ไม่บูตทั้งห้า (exit 1 บอก `APPLE_BUNDLE_ID`)** · `com.example.realapp` → บูต · `APPLE_NONCE_SECRET` = hex `a`×64 · base64 `A`×43 · hex `ab`×32 (ไบต์ 0xab ซ้ำ) → ไม่บูต · base64 สุ่ม 32 ไบต์ → บูต

### Contract checks (เทียบโค้ดจริงกับสัญญา)

| สัญญา | โค้ด | ผล |
|---|---|---|
| MA-8 (3) (ข) เทียบ `mac` ด้วย `timingSafeEqual` · TP-1308 ข้อ 6b "แก้ 1 ตัวอักษร → ปฏิเสธ" | `appleNonceStore.js:70-72` เทียบสตริง base64url ที่เข้ารหัสใหม่ (canonical) ด้วย `timingSafeEqual` หลังเช็กความยาว · รูป 43 ตัวตรึงด้วย `NONCE_SHAPE` ก่อน | ✅ — nonce หนึ่งใบมีสตริงที่ยอมรับได้รูปเดียว · "ใช้ครั้งเดียว" จึงผูกกับ nonce จริง ไม่ใช่ ≤ 4 (sec #44) · `exp` ที่มีเลข 0 นำหน้าเป็นอินพุต HMAC คนละสตริง → ปลอมไม่ได้ |
| MA-8 (1) กุญแจ ว่าง/< 32 ไบต์/มี `changeme`/ซ้ำ `JWT_SECRET` → ไม่บูต | `env.js:177-182` | ✅ เท่าเดิม + **เพิ่มกติกา #45a** (ตัวอักษรเดียวซ้ำทั้งสตริง หรือถอดแล้วทุกไบต์เท่ากัน → ไม่บูต) · `env.js:59-66` · **เข้มกว่า design** (MA-8 (1) ไม่ได้ระบุ) → #61 Info → SA |
| MA-7 ฉบับ #42 `APPLE_BUNDLE_ID` | `env.js:97` `.trim()` ตอนอ่าน · `env.js:191` `bundleId !== '' && !/changeme/i.test(bundleId)` · ค่าคงที่ placeholder ตรงตัวถูกถอดแล้ว (grep ไม่พบ) | ✅ ตรง TP-1308 ข้อ 13 ทุกค่า (probe + เทสต์) · `com.example.change.me` บูตได้ (ไม่เกินกว่าที่ design สั่ง) |
| TP-1308 ข้อ 13 "มีช่องว่างนำหน้า/ท้าย" | เทสต์ `auth-providers.test.js:216` `.trim()` ค่าเองก่อนส่ง → ไม่ได้ตรวจการตัดช่องว่างของ `env.js:97` | ⚠️ ช่องว่างของเทสต์ (ไม่ใช่บั๊ก — probe ยืนยันโค้ดถูก · กับกติกา `/changeme/i` การตัดช่องว่างมีผลแค่ค่าที่เป็นช่องว่างล้วน) → บันทึกใน #61 |

## Verified File Manifest

`server/src/auth/appleNonceStore.js` · `server/src/config/env.js` · `server/src/api/routes/profileRoutes.js` · `tests/auth-providers.test.js` · `tests/migrate.test.js` (fixture `prodEnv`) · `.env.example` (`APPLE_BUNDLE_ID` · `APPLE_NONCE_SECRET`) · `server/src/index.js:39` · `server/src/shared/logger.js` (รูปบรรทัด log) · `_docs/module/membership-coins/deploy.md` §7

## Per-Task Results

| งาน | ผล | หลักฐาน |
|---|---|---|
| **T-1312** 🔒 (#56 · #57) | ✅ Verified | **#56**: `prodEnv` (`tests/migrate.test.js:938-943`) มี `APPLE_NONCE_SECRET` สุ่ม 32 ไบต์ hex ตอนรัน (ไม่มีค่าลับในไฟล์ · ไม่ซ้ำ `JWT_SECRET`) · `test:db` เต็มชุด 29/29 · `migrate.test.js` 244/244 · M56 ถูกจับ (6 FAIL) · **#57**: `validate` เทียบสตริง canonical (`appleNonceStore.js:67-72`) · เทสต์ 6b แก้ตัวอักษรแรก + เคส #57 ครอบ 4 ตัวท้ายแบบกำหนดแน่นอน · `npm test` 5/5 รอบเขียว · M57-a ถูกจับ · ตรรกะ MA-8 อื่นไม่เปลี่ยน (M1312-a…f รอบก่อนยังใช้ได้ — ไม่ได้รันซ้ำ) |
| **T-1309** 🔒 (#58) | ✅ Verified (ตรวจใหม่ตาม MA-7 ฉบับ #42) | `env.js:191` `/changeme/i` หลัง `.trim()` · TP-1308 ข้อ 13 ครบทุกค่า (เทสต์ 6 ค่า + probe 5 ค่า) · ค่าจริงบูตได้ · dev ไม่ exit · M58-a/b ถูกจับ · ช่องว่างของเทสต์เรื่องตัดช่องว่าง → #61 (ไม่บล็อก) |
| **#45a** (sec #45 (ก) · ไม่มี task ของตัวเอง — อยู่ในไฟล์ของ T-1312) | ✅ ทำแล้ว (ตรวจเชิงฟังก์ชัน) | `isLowEntropySecret` (`env.js:59-66`) ใช้กับ `APPLE_NONCE_SECRET` เท่านั้น · 6 ค่าเอนโทรปีต่ำไม่บูต · ค่าที่ต่างกัน 1 ไบต์บูตได้ · M45a ถูกจับ · **ขอบเขตของกติกา**: กันเฉพาะ "ตัวอักษร/ไบต์เดียวซ้ำ" — รูปซ้ำ 2 ไบต์ขึ้นไป (เช่น hex `abcd`×16) ยังผ่าน (โค้ดเขียนไว้ชัดว่าไม่ใช่การวัดเอนโทรปี) · `JWT_SECRET` ไม่ได้ใช้กติกานี้ (#33 ของ security) · **เข้มกว่า MA-8 (1)** → #61 ให้ SA รับรองลง design/TP · ระดับและการปิด sec #45 เป็นของ `security` |
| **#60** (ใต้ T-1402) | ✅ ปิด | `profileRoutes.js:6-7` เขียนใหม่: guest เป็นบัญชีจริงและผ่าน `requireAuth` · ด่าน `account_kind` ต้องเช็กต่อเส้น · ระบุ `PUT /frame` · `POST /frames/:code/purchase` · `PUT /avatar` ยังไม่มี → T-1402 (ตรงกับรายการของ `security.md` "เส้นที่ guest เข้าถึงได้") · แก้คอมเมนต์อย่างเดียว ไม่มีโค้ดเปลี่ยน |
| **T-2307** (#59) | ⚠️ Partial | **ดีขึ้น**: บรรทัดโหมดใน log ตรงโค้ดตัวอักษรต่อตัวอักษร (`NODE_ENV=production` · `NODE_ENV=development (ไม่ได้ตั้ง — ใช้ค่าตั้งต้น)` · `NODE_ENV ไม่ถูกต้อง:` · `[ERROR] ตั้งค่า environment ไม่ครบสำหรับ production: …` · รูป `[<ISO>] [INFO]` ของ `logger.js`) · T-1312/T-1313 "มีแล้ว" ถูกต้อง · `.env.example:21` ถูก · `index.js:39` ถูก · `env.js:45` ถูก · **ยังล้าหลัง** (เพราะ engineer แก้ `env.js` หลัง devops อัปเดต): (1) แถว `APPLE_BUNDLE_ID` + §7.4 ยังบอกว่า #58 "กำลังแก้ · วันนี้ `COM.EXAMPLE.CHANGEME` · `com.example.changeme2` ยังบูตผ่าน" และอ้าง "placeholder ที่ `env.js:168`" ซึ่งไม่มีแล้ว — **ผิดแล้ววันนี้** (probe: ไม่บูตทั้งคู่) (2) แถว `APPLE_NONCE_SECRET` ไม่มีกติกา #45a (ตัวอักษร/ไบต์เดียวซ้ำ → ไม่บูต) (3) เลขบรรทัด `env.js` เลื่อน +8 ทุกตัวหลังบรรทัด 52: `:60`→68 · `:77`→85 · `:90-93`→99-101 · `:149`→157 · `:170-174`→177-182 · `:176`→184 · `:178`→186 · `:179`→187 · `:181`→191 · `:186`→194 · `:190`→200 · ผิดไปทางปลอดภัย (บอกให้คนตรวจด้วยตาเอง · หัว §7 บอกให้ค้นด้วยชื่อถ้าเลขไม่ตรง) แต่ข้อมูลระบบผิด → #59 คงเปิด (แคบลง) · ส่วน [H] ตรวจได้ตอน deploy จริงเท่านั้น (Unverified ข้อ 54) |

## Issues Found

- **#56** ปิด (ยืนยันด้วย `test:db` เต็มชุด + M56) · **#57** ปิดเชิงฟังก์ชัน 🔒 (การปิด sec #44 เป็นของ `security`) · **#58** ปิดเชิงฟังก์ชัน 🔒 (การปิด sec #42 (ข) เป็นของ `security`) · **#60** ปิด
- **#59** คงเปิด (แคบลง) → `devops` ใน T-2307: อัปเดตแถว `APPLE_BUNDLE_ID` · `APPLE_NONCE_SECRET` · §7.4 · เลขบรรทัด ตามโค้ดสุดท้าย
- **#61 ใหม่** Info → SA (+ `test-planner`): กติกา #45a เข้มกว่า MA-8 (1) — ต้องรับรองลง design/TP หรือสั่งถอด · TP-1308 ข้อ 13 ข้อช่องว่าง ไม่มีเทสต์ที่ผ่าน `env.js:97` จริง

### สิ่งที่ `security` ต้องดู (QA ไม่ปลดด่านความปลอดภัย)

- `security.md` รอบที่สาม (อ่านจริงในรอบนี้): **#44 ✅ Fixed · #42 ✅ Fixed (ทั้งข้อ) · #45(ก) ✅ Fixed** · #45 (ข)(ค) ยังเปิด (Info) — QA ไม่ได้ปิด finding ใด ๆ ของ `security` · 🔒 ของ T-1312 · T-1309 · T-1313 คงไว้ใน plan จนกว่า `security` จะลงชื่อปลดด่านของงาน

## Unverified Behaviour — รอบนี้

- ล็อกอิน Apple กับ Apple จริง (เทสต์ใช้ JWKS/คีย์ทดสอบ) — ข้อ 53 ใน `undeployed phases`
- T-2307 ส่วน [H] ทั้งหมด (ค่าจริงบนโฮสต์ · บรรทัดโหมดใน log จริง) — ข้อ 54
- ช่องใช้ซ้ำหลังรีสตาร์ต (MA-8 (6)) — ไม่มีเคสยืนยัน (ตาม TP-1308 ข้อ 6e2) · `security.md` บันทึกว่าผู้ใช้ตอบ "ยอมรับ" ความเสี่ยงนี้แล้ว (Accepted Risks · 2026-12-03) — QA ไม่ได้เห็นคำตอบของผู้ใช้เอง อ้างตาม `security.md`

## Review Outcome

**Status:** ⚠️ Partial (TARGETED)

- ✅ T-1312 🔒 · ✅ T-1309 🔒 (ตรวจใหม่) · ✅ #45a · ✅ #60 · ⚠️ T-2307 (#59 — เอกสารล้าหลังการแก้ `env.js` รอบล่าสุด)
- ปิด **#56** · **#57** (เชิงฟังก์ชัน 🔒) · **#58** (เชิงฟังก์ชัน 🔒) · **#60** · คงเปิด **#59** (แคบลง) · เปิดใหม่ **#61** (Info → SA)
- ด่านกลไก: gate PASS · `npm test` 5/5 รอบเขียว · `test:db` 29/29 (`migrate.test.js` 244/244) · mutation 5/5 ถูกจับ
- 🔒 T-1312 · T-1309 · T-1313 คงไว้ · `security` ปิด sec #44 · #42 · #45(ก) แล้ว (security.md รอบที่สาม) · การปลด 🔒 ของงานเป็นของ `security`
- **ต้องให้คนตัดสิน** (manual): (1) รับผลรอบนี้ — T-1312 · T-1309 ผ่าน (2) T-2307: ยอมรับเป็น Partial หรือส่ง `devops` อัปเดตตามโค้ดสุดท้าย (QA แนะนำ: ส่งกลับ — แก้เอกสารอย่างเดียว ~10 จุด) (3) #61: ให้ SA รับรองกติกา #45a ลง MA-8 (1) หรือถอด

**ผู้รับงานต่อ**: `devops` (#59 ใน T-2307) · `security` (ปลด 🔒 ของงาน) · `system-analyst` / `test-planner` (#61) · `project-manager` (relay สถานะ) · **ผู้ใช้** (ข้อ 1–3)
