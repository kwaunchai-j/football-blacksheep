# review/phase-14.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-11-27 (วันที่ตามคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) · ถูกแทนด้วยรอบ TARGETED รอบสอง (#56 · #57 · #58/T-1309 · #45a · #60 · T-2307/#59)

---

## Verification Summary — 2026-11-27 (TARGETED · #53 · T-1312 🔒 · T-1313 🔒 · T-2307)

> วันที่ 2026-11-27 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน**

**Verify mode: TARGETED** · ขอบเขต 4 ข้อตามที่ orchestrator ส่งมา: #53 (guest → 403 ที่ `PUT /api/profile/name`) · T-1312 🔒 (nonce Apple แบบ HMAC ไร้สถานะ) · T-1313 🔒 (`NODE_ENV` ตรงตัว 3 ค่า) · T-2307 (`deploy.md` §7) · **ไม่ขยายขอบเขต** — สิ่งที่เจอนอกขอบเขตลงเป็น Open Issue (#58 · #60) และส่งต่อ ไม่ได้ตัดสิน Status ของงานอื่น
**effort**: อ่านโค้ดจริงทุกไฟล์ที่แตะ (`appleNonceStore.js` · `authController.js` · `authRoutes.js` · `rateLimiters.js` · `config/env.js` · `profileController.js` · `profileRoutes.js` · `.env.example` · `deploy.md` §7) + สวีปกลไกเต็มชุด (root + `mobile/`) + `test:db` เต็มชุดบน cluster ชั่วคราว + mutation 11 ตัว (preload) + probe 2 ตัว · `deterministic_gate`: **ไม่ได้รับผลแบบมีโครงสร้าง** → QA รันสวีปเต็มชุดเอง
**เกณฑ์ที่เทียบ** (Knowledge repo · อ่านอย่างเดียว): `design.md` MA-8 (1)–(7) ฉบับแก้ UQ-24 · MA-7 (ส่วน `NODE_ENV` ฉบับ UQ-25 + `APPLE_BUNDLE_ID` ฉบับ #42) · MA-11 · GA-4 · PN-9 · PN-10 · `plan.md` แถว T-1312 · T-1313 · T-2307 (+ T-1402 · T-1309 เพื่อแบ่งขอบเขต) · `test-plan.md` TP-1308 ข้อ 6a–6e5 (= TP-1311) · TP-1313 ข้อ 1–6 · แถว T-2307 (H · R)
**หมายเหตุ**: Data Model — งานรอบนี้ไม่มีการเปลี่ยน schema (MA-8 · T-1312 · T-1313 ระบุไว้) · `check-schema-contract.js`: ไม่มี `schema.prisma` ("nothing to check" — ไม่ใช่หลักฐานว่าตรง) · `mobile-schema` 69/69 ยืนยันว่า 0002 ยังตรงเดิม · `check-status-sync.js`: "No module with a `plan.md` found" (three-repo mode)

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `static-analysis-gate.js` | **PASS** — lint · typecheck · build · test · security_scan · dependency_scan ok · format skip (ไม่มีคำสั่งใน profile) |
| `npm run build` | ok (exit 0) |
| `npm test` (ไม่ใช้ DB) — รันครั้งที่ 1 | **❌ 12/13** — `auth-providers` **125/126** · FAIL `6b. mac ผิด (แก้ 1 ตัวอักษร) → ปฏิเสธ` (เทสต์สั่นตามค่าสุ่ม — ดู #57) |
| `npm test` — รันครั้งที่ 2 | ✅ 13/13 · `auth-providers` 126/126 · `env-node-env` 45/45 |
| `npm run lint -w mobile` · `typecheck -w mobile` · `test -w mobile` | ok · ok · 2 ชุด 14/14 |
| `test:db` เต็มชุด — cluster ชั่วคราว PG 17 port 54349 (`fsync=off` · trust · `db:migrate` 0001+0002 + `db:seed` บนฐานชั่วคราวเท่านั้น · `MIGTEST_ADMIN_URL` ชี้ cluster เดียวกัน) | **❌ 28/29** — `migrate.test.js` **238/244 · 6 FAIL** (ด่านบูต MR-12 บน production ทั้ง 6 เคส: ล้มที่ `FATAL_IN_PRODUCTION` เพราะ fixture `prodEnv` ไม่มี `APPLE_NONCE_SECRET` — ดู #56) · ที่เหลือผ่านหมด: `auth-bearer` 127/127 · `public-name` 63/63 · `items` 66/66 · `socket-revoke` 32/32 · `coins-regression` 45/45 · `mobile-schema` 69/69 · หยุดและลบ cluster แล้ว |
| ฐาน dev | ไม่ได้รัน migration · ใช้เฉพาะชุดที่ล้างตัวเอง (ด้านล่าง) |

> **ข้อสังเกตต่อรายงานของ engineer**: "`auth-bearer` 127/127 · `npm test` 13 ชุด" ตรงกับที่ QA เห็น แต่ **ไม่ได้รัน `test:db` เต็มชุด** — `migrate.test.js` แดงตั้งแต่ T-1312 เพิ่ม `APPLE_NONCE_SECRET` ใน `FATAL_IN_PRODUCTION` (สุ่มซ้ำได้ทุกครั้ง ไม่ใช่สั่น)

### ฐาน dev — ชุดที่ล้างตัวเอง และจำนวนแถวก่อน/หลัง

รันทีละชุดบนฐาน dev: `auth-bearer` 127/127 · `public-name` 63/63 · นับทุกตาราง (24 ตาราง + guest + sequence) ก่อน/หลัง:

| ตาราง | ก่อน | หลัง |
|---|---|---|
| ทุกตาราง (`users` 1 · guest 0 · `games` 741 · `coin_transactions` 3 · `user_items` 0 · `item_catalog` 7 · `ad_reward_tickets` 2 · `ad_ssv_callbacks` 0 · ฯลฯ) | — | **ไม่เปลี่ยนเลยทุกตาราง** |
| `guest_name_seq` (sequence ไม่ใช่แถว) | 910 | 914 (+4 จาก fixture guest ที่ใช้ `nextval` — ไม่คืนค่าได้โดยธรรมชาติของ sequence) |

### Mutation ที่ QA รัน (preload แทนเนื้อไฟล์ตอนโหลด · ไม่ได้แก้ไฟล์จริง · ทุกตัวยืนยันว่า pattern ถูกแทนจริง · DB mutation บน cluster ชั่วคราวเท่านั้น)

| # | Mutation | ชุดที่รัน | ผล |
|---|---|---|---|
| M1312-a | **รับ nonce ที่หมดอายุ** (ตัด `!(exp > t)` ออกจาก `validate`) | `auth-providers` | ✅ ถูกจับ — 2 FAIL (`exp = now` · ครบ 10 นาทีด้วยนาฬิกาปลอม) |
| M1312-b | **ข้ามการเช็ก "ใช้แล้ว"** (ลบ `if (used.has(key)) return false`) | `auth-providers` | ✅ ถูกจับ — 6d ใช้ครั้งเดียว · 20 ครั้งสำเร็จ 1 |
| M1312-c | controller ไม่เรียก `markAppleNonceUsed` | `auth-bearer` | ✅ ถูกจับ — 3 FAIL (ใช้ซ้ำ → 401 · 20 พร้อมกัน → 200 หนึ่ง · สร้างบัญชีแค่หนึ่ง — ได้ 20) |
| M1312-d | บันทึก "ใช้แล้ว" **ก่อน** ตรวจ JWT (ลำดับ (จ) ก่อน (ง)) | `auth-bearer` | ✅ ถูกจับ — ล็อกอินที่ถูกได้ 401 |
| M1312-e | เส้น nonce ใช้ถัง `authLimiter` ร่วม (6e3) | `auth-bearer` | ✅ ถูกจับ — 4 FAIL |
| M1312-f | ถอดเงื่อนไข "ห้ามซ้ำ `JWT_SECRET`" | `auth-providers` | ✅ ถูกจับ — 6e4 |
| M1313-a | **ตัดช่องว่าง `NODE_ENV`** (`.trim()`) | `env-node-env` | ✅ ถูกจับ — `"production "` · `" production"` · `"production\n"` |
| M1313-b | **ไม่สนตัวพิมพ์ `NODE_ENV`** (`.toLowerCase()`) | `env-node-env` | ✅ ถูกจับ — `Production` · `PRODUCTION` · `Development` · `TEST` |
| M1313-c | สตริงว่าง = development | `env-node-env` | ✅ ถูกจับ |
| M53-a | ถอดด่าน guest ชั้นแรก (ก่อน parse ชื่อ) | `public-name` | ✅ ถูกจับ — ชื่อผิดกติกา/ไม่ส่งชื่อ ได้ 400 แทน 403 |
| M53-b | ถอดด่าน guest ทั้งสองชั้น | `public-name` | ✅ ถูกจับ — 5 FAIL (guest ตั้งชื่อได้ 200) |

**Probe ของ QA (ไม่ใช่ mutation)**:
- P-1 (`appleNonceStore` ตรง ๆ · กุญแจทดสอบ): ออก nonce จน `mac` ลงท้าย `A` (20 ครั้ง) → แก้ตัวท้ายเป็น `B` / `C` / `D` → **`check` ผ่านทั้งสาม** (`E` ถูกปฏิเสธ) · `markUsed` ของตัวจริงแล้วของตัวแปร **ได้ true ทั้งคู่** (ที่เก็บมี 2 แถว) → #57
- P-2 (`validateEnv` · production · ค่าอื่นครบ): `APPLE_BUNDLE_ID=COM.EXAMPLE.CHANGEME` → **BOOTED** · `com.example.changeme2` → **BOOTED** · `com.example.changeme` → ไม่บูต → #58 (นอกขอบเขต)

### Contract checks (เทียบโค้ดจริงกับสัญญา)

| สัญญา | โค้ด | ผล |
|---|---|---|
| MA-8 (1) `APPLE_NONCE_SECRET` ≥ 32 ไบต์หลังถอดรหัส · ไม่มี `changeme` · แยกจาก `JWT_SECRET` · `FATAL_IN_PRODUCTION` | `env.js` `decodeSecretBytes` + แถวแรกของ `FATAL_IN_PRODUCTION` | ✅ (เทียบแยกกุญแจเป็นสตริง — กุญแจเดียวกันคนละรูปเขียนไม่ถูกจับ · design ไม่ได้ระบุถึงขั้นนั้น) |
| MA-8 (2) ออก `v1.<exp>.<rand>.<mac>` · TTL 10 นาที · rand 16 ไบต์ · ไม่เขียนอะไร · ไม่ใช้ Bearer · ถังแยก 60/15 นาที | `issue()` · `authRoutes.js:12` · `appleNonceLimiter` | ✅ |
| MA-8 (3) ลำดับ (ก) รูป → (ข) `timingSafeEqual` → (ค) ช่วง `exp` → (ง) JWT → (จ) บันทึกอะตอมมิก · ล้มก่อน (จ) ไม่บันทึก · 401 ข้อความกลาง | `authController.js:36-38` · `validate` · `markUsed` | ⚠️ ลำดับและอะตอมมิกถูก · **(ข) รับ `mac` รูปไม่ canonical** (#57) |
| MA-8 (4) คีย์ `sha256(rawNonce)` ค่า `exp` · ไม่เก็บค่าดิบ · กวาด lazy · เพดาน 100,000 → 503 + log · ถอด 10,000/429 | `markUsed` · `sweepExpired` | ✅ |
| MA-8 (6)(7) รีสตาร์ต · process เดียว | ความเสี่ยงที่ยอมรับ — ไม่มีโค้ด · อยู่ใน `deploy.md` §7.1 | ✅ (อ่าน) |
| MA-7 `NODE_ENV` ตรงตัว 3 ค่า · ไม่ตั้ง = development · ค่าอื่นไม่บูต · ตรวจตอนโหลด `config/env.js` · พิมพ์โหมด 1 บรรทัด | `env.js:41-61` · `validateEnv` บรรทัดแรก | ✅ |
| GA-4 · PN-10 guest ตั้งชื่อไม่ได้ · เช็ก `account_kind` ไม่ใช่การมี `userId` | `profileController.js:62` + `:66` (แถวที่ล็อก) | ✅ |
| `rateLimiters.js` (นอกรายการไฟล์ของ engineer) | เพิ่ม `appleNonceLimiter` อย่างเดียว ค่า 60/15 นาที — ไม่แตะ limiter อื่น | ✅ จำเป็นตาม MA-8 (2) / TP-1308 ข้อ 6e3 · ไฟล์นี้เป็นที่รวม limiter ทุกตัว |

## Verified File Manifest

`server/src/auth/appleNonceStore.js` · `server/src/api/controllers/authController.js` · `server/src/api/routes/authRoutes.js` · `server/src/api/middlewares/rateLimiters.js` · `server/src/config/env.js` · `server/src/api/controllers/profileController.js` · `server/src/api/routes/profileRoutes.js` · `server/src/api/middlewares/requireAuth.js` · `server/src/index.js` (`validateEnv`) · `.env.example` (`APPLE_NONCE_SECRET`) · `tests/auth-providers.test.js` · `tests/auth-bearer.test.js` · `tests/env-node-env.test.js` · `tests/public-name.test.js` · `tests/migrate.test.js` (fixture `prodEnv`) · `_docs/module/membership-coins/deploy.md` §7

## Per-Task Results

| งาน | ผล | หลักฐาน |
|---|---|---|
| **#53** (อยู่ใต้ T-1402 · ไม่ใช่ task เอง) | ✅ Verified | `profileController.js:62` ปฏิเสธ guest ก่อน `parsePublicName` · `:66` เช็กซ้ำจากแถวที่ `FOR UPDATE` ก่อนแตะการ์ด · `public-name` [2.6] 7 เคส (ชื่อถูก/ผิด/ว่าง → 403 · ชื่อไม่เปลี่ยน · การ์ดไม่หาย · เส้นกินการ์ด → 403 · ไม่มี token → 401) · M53-a/b ถูกจับ · **ยิงจริงด้วยแถว guest** (fixture) แล้ว → ปิด #53 · Unverified ข้อ 52 ปิด |
| **T-1312** 🔒 | ❌ Failed | ตรรกะ MA-8 (1)–(7) ถูกเกือบทั้งหมด (อ่าน + M1312-a…f ถูกจับทั้งหก) **แต่** (1) **`test:db` แดง**: `migrate.test.js` 6 FAIL — fixture `prodEnv` (`tests/migrate.test.js:938-940`) ไม่มี `APPLE_NONCE_SECRET` → server ออกที่ด่าน env ก่อนถึงด่าน MR-12 → เคสด่านบูต production ทั้งชุดไม่ได้ตรวจสิ่งที่อ้าง (#56) (2) **`npm test` สั่น**: 6b แก้ตัวท้ายของ `mac` — โค้ดรับ base64url ไม่ canonical (ตัวท้ายมี 2 บิตที่ไม่ถูกใช้) → TP-1308 ข้อ 6b "แก้ 1 ตัวอักษร → ปฏิเสธ" ไม่ผ่านจริงเมื่อ `mac` ลงท้าย `A` (≈ 1/16 ของการรัน · รอบนี้ล้ม 1 ใน 2) (#57) · ด่านกลไกแดง = ส่งกลับ engineer ก่อน |
| **T-1313** 🔒 | ✅ Verified | TP-1313 ข้อ 1 (11 ค่าไม่บูต รวม `""` · `production\n`) · ข้อ 2 (5 ทางเข้า × 4 ค่า: server · `db:migrate` · `db:init` · `db:seed` · `season:rollover`) · ข้อ 3 · ข้อ 4 (บรรทัด `NODE_ENV=<ค่า>` · ไม่ตั้ง → บอกว่าใช้ค่าตั้งต้น) · ข้อ 6 (`production` ตรงตัวเปิด `FATAL_IN_PRODUCTION` ทั้งชุด · สะกดใกล้เคียงไม่ลอดเป็น dev) · `env-node-env` 45/45 · M1313-a/b/c ถูกจับ · ข้อ 5 [H] อยู่ที่ T-2307 · `.env` ของ dev ไม่ได้ตั้ง `NODE_ENV` (= development) |
| **T-2307** | ⚠️ Partial | §7 มีครบสามข้อของแผน: (ก) `APPLE_NONCE_SECRET` ≥ 32 ไบต์ แยกจาก `JWT_SECRET` (§7.1) · (ข) ยืนยัน `NODE_ENV=production` ก่อนสตาร์ต (§7.1) + ดูบรรทัดโหมดหลังบูต (§7.3) · (ค) instance เดียว/sticky (§7.1) · `.env.example:21` มี `APPLE_NONCE_SECRET=` ค่าว่าง · **แต่คอลัมน์ "ด่านโค้ดวันนี้" และ §7.4 ล้าหลังโค้ดปัจจุบัน** (ยังเขียนว่า T-1312/T-1313 "ยังไม่มี" · `.env.example` ยังไม่มีตัวแปร · บรรทัดโหมด "ยังไม่ขึ้น" · อ้าง `env.js:36` · `env.js:140,148` ซึ่งเลื่อนไปแล้ว) และ §7.3 ไม่ได้บอกข้อความที่ต้องหา (`NODE_ENV=production`) (#59) · ส่วน [H] ตรวจได้ตอน deploy จริงเท่านั้น (Unverified ข้อ 54) |

## Issues Found

- **#56** Important (ความเชื่อถือได้ของด่านเทสต์ · regression จาก T-1312) → `backend-engineer`
- **#57** Minor 🔒 (`mac` ไม่ canonical + เทสต์ 6b สั่น) → `backend-engineer` · `security` ให้ระดับ
- **#58** Important 🔒 (**นอกขอบเขต** — MA-7 ฉบับ #42 ของ `APPLE_BUNDLE_ID` ยังไม่อยู่ในโค้ด · T-1309) → `backend-engineer` · ต้องตรวจ T-1309 ใหม่
- **#59** Minor (`deploy.md` §7 ล้าหลังโค้ด) → `devops`
- **#60** Low (คอมเมนต์ `profileRoutes.js:6` ล้าหลัง + เส้นกรอบยังไม่มีด่าน guest — งานของ T-1402) → `backend-engineer`

### สิ่งที่ `security` ต้องดู (QA ไม่ปลดด่านความปลอดภัย)

- T-1312 🔒 (sec #41) · T-1313 🔒 (sec #42 #23) · #57 🔒 · #58 🔒 · #53 🔒 (QA ปิดเชิงฟังก์ชันแล้ว — การให้ระดับ/ตรวจซ้ำเป็นของ `security`)
- ความเห็นของ QA ต่อ #57: ไม่พบทางใช้ซ้ำจริง เพราะ claim `nonce` ใน JWT ของ Apple ผูกกับ `sha256` ของสตริงที่ส่งตรงตัว — ตัวแปรของสตริงไม่ผ่าน (ง) · แต่ "ใช้ครั้งเดียว" ของที่เก็บผูกกับสตริง ไม่ใช่กับ `(exp, rand)` → ให้ `security` ตัดสิน

## Unverified Behaviour — รอบนี้

- ล็อกอิน Apple กับ Apple จริง (เทสต์ใช้ JWKS/คีย์ทดสอบ) — ข้อ 53 ใน `undeployed phases`
- ช่องใช้ซ้ำหลังรีสตาร์ต (MA-8 (6)) = ความเสี่ยงที่ยอมรับ ไม่มีเคสยืนยัน (ตาม TP-1308 ข้อ 6e2)
- เพดาน 100,000 → 503 ตรวจด้วยเพดานที่ฉีดเล็กลง ไม่ได้ทดสอบที่ขนาดจริง
- T-2307 ส่วน [H] ทั้งหมด — ข้อ 54

## Review Outcome

**Status:** ❌ Failed (TARGETED)

- ✅ #53 · ❌ T-1312 🔒 · ✅ T-1313 🔒 · ⚠️ T-2307
- **#53 ปิด** · Unverified ข้อ 52 ปิด · เปิดใหม่ **#56** · **#57 🔒** · **#58 🔒** · **#59** · **#60**
- ด่านกลไก: `test:db` **28/29** (`migrate.test.js` 6 FAIL) · `npm test` สั่น 1 ใน 2 รอบ → ส่งกลับ `backend-engineer` ก่อนรอบ QA ถัดไป
- 🔒 T-1312 · T-1313 · #57 · #58 · #53 รอ `security`
- **ต้องให้คนตัดสิน** (manual): (1) รับผล / ส่ง T-1312 กลับ (QA แนะนำ: ส่งกลับ — แก้ fixture `prodEnv` + ให้ `mac` เทียบแบบ canonical + เทสต์แก้ตัวอักษรที่มีข้อมูล) (2) T-2307: ยอมรับเป็น Partial หรือส่ง `devops` อัปเดตคอลัมน์ "ด่านโค้ดวันนี้" (3) #58: เปิด T-1309 ใหม่ (นอกขอบเขตรอบนี้ — QA ไม่เปลี่ยน Status)

**ผู้รับงานต่อ**: `backend-engineer` (#56 · #57 ใน T-1312 · #58 ใน T-1309 · #60 ใน T-1402) · `devops` (#59 ใน T-2307) · `security` (🔒 ข้างบน) · `project-manager` (relay สถานะ) · **ผู้ใช้** (ข้อ 1–3)
