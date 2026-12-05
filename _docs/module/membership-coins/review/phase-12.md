# review/phase-12.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-11-27 (วันที่ตามคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) · ถูกแทนด้วยรอบ FULL T-803 · T-804 · T-306 · T-1602 · T-1309 · T-1310 · T-1203 · T-2509 + ตรวจซ้ำ T-2401

---

## Verification Summary — 2026-11-26 (FULL · T-1003 · T-2401 🔒 · T-802 · T-1601 🔒 · T-303 · T-1407 🔒 + ตรวจซ้ำ #48 · #49)

> วันที่ 2026-11-26 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน**

**Verify mode: FULL** · effort: อ่านโค้ดจริงทุกงานในขอบเขต + สวีปกลไกเต็มชุด + `test:db` เต็มชุดบน cluster ชั่วคราว + mutation 18 ตัว · งานโค้ดใหม่ (T-1601 · T-1407 · T-2401) ตรวจลึก · T-1003 / T-802 / T-303 (โค้ดเดิม + เทสต์ใหม่) ตรวจเทียบ AC และ TP · `deterministic_gate`: **ไม่ได้รับผลแบบมีโครงสร้าง** — QA รันสวีปกลไกเองทั้งชุด (ตารางด้านล่าง)
**เกณฑ์ที่เทียบ** (Knowledge repo · อ่านอย่างเดียว): `design.md` §2.11 (`ad_ssv_callbacks`) · AD-1…AD-15 · MA-4 · MA-10 · MA-11 · MA-14 · MA-15 · MA-16 · MD-3…MD-11 · IT-4…IT-6 · PN-7 · PN-8 · GA-5 · GA-6 · M-23 · `plan.md` แถว T-1003 · T-2401 · T-802 · T-1601 (+ T-1602…T-1606 เพื่อแบ่งขอบเขต) · T-303 · T-1407 · `test-plan.md` TP-1003 (ฉบับเขียนใหม่) · TP-M23 · TP-1606 (ส่วนของ T-1601) · TP-802 · TP-303 · TP-MA16 · TP-1308 ข้อ 11 · หัวข้อ 1.5
**หมายเหตุ**: `test-plan.md` ไม่มีแถว "TP-1601" แยก — T-1601 ชี้ไป TP-1606 (ข้อ 1 · 2 · 7 ส่วนที่เป็นของ T-1601) · Data Model: เทียบ `0002_mobile_app.sql` กับ §2.11 ของ `ad_ssv_callbacks` ด้วยมือ · `check-schema-contract.js` ไม่มี `schema.prisma` ให้ตรวจ (exit 0 "nothing to check" — ไม่ใช่หลักฐานว่าตรง)

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `static-analysis-gate.js` | **FAIL** — `lint` ok · `typecheck` ok · `build` ok · `test` ok · `dependency_scan` ok · **`security_scan` FAIL: `tests/admin-page.test.js:122 — eval / Function constructor`** (ชื่อ check `"... / eval (security #16)"` ตรงกับ pattern `\beval\s*\(` ของ gate — เป็น false positive ในข้อความ label ไม่ใช่การเรียก `eval` จริง แต่ด่านแดง) |
| `npm run build` | ok (exit 0) |
| `npm test` (ไม่ใช้ DB) | ok (ภายใน gate) · `admob-ssv` 29/29 · `admin-page` 58/58 |
| `test:db` เต็มชุด — cluster ชั่วคราว PG 17 port 54344 (`fsync=off` · trust · `db:migrate` 0001+0002 + `db:seed` บนฐานชั่วคราวเท่านั้น · `MIGTEST_ADMIN_URL` ชี้ cluster เดียวกัน) | **27/27 ชุดผ่าน · 1105 PASS / 0 FAIL** · หยุดและลบ cluster แล้ว |
| `check-schema-contract.js` | ไม่มี `schema.prisma` → "nothing to check" · เทียบ §2.11 ด้วยมือ: คอลัมน์ · CHECK 6 ค่า · index `received_at DESC` · ไม่มี UNIQUE บน `transaction_id` — ตรง |
| ฐาน dev | ไม่ได้รัน migration / `db:init` / `--status` ในรอบนี้ · รันเฉพาะชุดที่ล้างตัวเอง (ตารางถัดไป) |

### ฐาน dev — ชุดที่ล้างตัวเอง และจำนวนแถวก่อน/หลัง

รันทีละชุดบนฐาน dev (`fbs_app`): `admob-ssv-db` 25/25 · `auth-bearer` 111/111 · `socket-revoke` 32/32 · `moderation` 47/47 · `items` 54/54 · `public-name` 51/51

| ตาราง | ก่อน | หลัง |
|---|---|---|
| `ad_ssv_callbacks` | **0** | **0** (ชุด SSV + `auth-bearer` เขียนแล้วลบใน `finally` — #49 ค ปิด) |
| `users` / แถว guest / identity NULL | 1 / 0 / 0 | 1 / 0 / 0 |
| `player_reports` · `user_items` · `ad_reward_tickets` · `coin_transactions` | 0 · 0 · 2 · 3 | 0 · 0 · 2 · 3 |
| `games` | 688 | 692 (+4 — คลาสเดิม #33 ข) |

**บันทึกตามข้อเท็จจริง (#49)**: ตอนเริ่มรอบนี้ `ad_ssv_callbacks` = 0 แถว — ตามที่ orchestrator แจ้ง session ของ engineer งาน SSV รอบแรก **ลบแถวทดสอบค้าง 12 แถวจากฐาน dev โดยไม่ได้ขออนุมัติผู้ใช้** · รอบก่อน QA ระบุให้ผู้ใช้เป็นคนตัดสินแถวเหล่านี้ · แถวเหล่านั้นเป็น `invalid_signature` จากเทสต์ (ไม่มีข้อมูลผู้ใช้) แต่การตัดสินใจลบไม่ใช่ของ agent → แจ้งผู้ใช้ · QA ไม่ได้ลบอะไรในรอบนี้

### Mutation ที่ QA รัน (preload แทนเนื้อไฟล์ตอนโหลด · ไม่ได้แก้ไฟล์จริง · DB mutation บน cluster ชั่วคราวเท่านั้น)

| ID | การกลายพันธุ์ | ชุดที่รัน | ผล |
|---|---|---|---|
| M1601-a | ข้ามการตรวจลายเซ็น (ลบ `if (!ok) return … signature_mismatch`) | `admob-ssv` · `admob-ssv-db` | จับได้ (24/29 · 24/25) |
| M1601-b | ใส่ `requireAuth` ให้ `GET /admob/ssv` | `admob-ssv-db` · `auth-bearer` | `admob-ssv-db` จับได้ (3/25) · **`auth-bearer` รอด 111/111** (#52) |
| M1601-c | หา `signature=` ที่ตำแหน่งใดก็ได้ แล้วเซ็นพารามิเตอร์ที่เหลือทั้งหมด | `admob-ssv` | รอด 29/29 — **mutant เทียบเท่า** (พารามิเตอร์ต่อท้ายถูกนับเข้าข้อความที่เซ็น ลายเซ็นไม่ผ่านอยู่ดี) ไม่ใช่ช่อง |
| M1407-a | ไม่ตัด socket หลัง COMMIT | `socket-revoke` | จับได้ (26/32) |
| M1407-b | ตัด socket ก่อน COMMIT | `socket-revoke` | จับได้ (30/32 — ข้อ "ระหว่างทรานแซกชัน" + ROLLBACK) |
| M1407-c | logout เขียน `UPDATE users SET token_version` ตรง ๆ ข้ามฟังก์ชันเดียว | `socket-revoke` | จับได้ (29/32) |
| M1407-d | ไม่ join room `user:<id>` ตอน handshake | `socket-revoke` | จับได้ (25/32) |
| M2401-a | ถอด CSP ของ `/admin` | `admin-page` | จับได้ (49/58) |
| M2401-b | `script-src` เพิ่ม `'unsafe-inline'` + CDN | `admin-page` | จับได้ (55/58) |
| M2401-c | เสิร์ฟโฟลเดอร์แม่ของ `server/admin` | `admin-page` | จับได้ (ชุดล้ม EISDIR) |
| M802-a | ถอด `AND qty > 0` | `items` | จับได้ (ชุดล้มที่ "ไม่มีการ์ดแล้ว → 402") |
| M802-b | อ่านแล้วเขียน (SELECT qty → หน่วง 20ms → UPDATE qty = q-1) | `items` | จับได้ (53/54 — "ของ 3 ชิ้น ยิง 12 คำขอพร้อมกัน → สำเร็จพอดี 3") · ข้อสองคำขอพร้อมกันรอด — ข้อ storm เป็นตัวจับจริง |
| M1003-a | ยอมให้รายงานตัวเอง | `moderation` | จับได้ (40/47) |
| M1003-b | broadcast `playerReported` + ค่าดิบให้ทั้งห้อง | `moderation` | จับได้ (46/47) |
| M303-a | guest ได้ `needsName` | `public-name` | จับได้ (50/51) |
| M48-c | `/me` คืน `{ user, meta }` | `auth-bearer` | จับได้ (108/111) |
| M48-d | login คืน `user` ที่มีฟิลด์เพิ่ม | `auth-bearer` | จับได้ (109/111) |

### Contract checks (เทียบโค้ดจริงกับสัญญา)

- **AD-4 (T-1601)**: ECDSA SHA-256 · ลายเซ็น DER ใน base64url · ข้อความที่เซ็น = query ดิบจาก `req.originalUrl` ก่อน `&signature=` (`adController.js:32-37` · `admobSsvVerifier.js:95-117`) ไม่ประกอบใหม่ · `signature`/`key_id` ต้องเป็นสองตัวท้าย · ชื่อซ้ำ → ปฏิเสธ · พารามิเตอร์หลัง `key_id` → ปฏิเสธ · URL คีย์ตรึง `https://www.gstatic.com/admob/reward/verifier-keys.json` (`:12`) · แคช ≤ 24 ชม. (`:14`) · **ลิงก์เอกสารที่ engineer อ้าง** (`admobSsvVerifier.js:4`): `developers.google.com/admob/android/ssv` · `developers.google.com/admob/ios/ssv` → `business-analyst` ลง `## References` (UQ-17)
- **AD-6 (T-1601)**: INSERT ก่อนตัดสินด้วยค่าปลอดภัย (`signature_valid=false` · `invalid_signature`) แล้วค่อย UPDATE (`adSsvCallbackRepository.js:8-20`) · ไม่มี `requireAuth` (`adRoutes.js:13`) · 200 ทุกกรณีที่ประมวลผลแล้ว · 5xx เมื่อ INSERT ล้มหรือดึงคีย์ไม่ได้ · ค่าที่บันทึกตัด NUL + จำกัด 256 ตัว
- **ขอบเขต T-1601 vs T-1603**: ตัวตัดสินเป็นตะเข็บที่คืน `unknown_ticket` เสมอ (`admobSsvService.js:17-19`) → **ไม่มีทางได้เหรียญจาก SSV จนกว่า T-1603** (ยืนยันด้วย `admob-ssv-db [4]`) · `POST /rewarded/claim` ยังอยู่ (ถอดใน T-1602 — นอกขอบเขต)
- **§2.11**: `0002` ตรงกับ Data Model ของ `ad_ssv_callbacks`
- **MA-16 (T-1407)**: ฟังก์ชันเดียว `auth/sessionRevocation.js` (`withRevocation` · `revokeUserSessions` · `setAccountActive`) · ตัด `io.in('user:<id>').disconnectSockets(true)` หลัง COMMIT (`:43-64`) · logout (`authController.js:32`) และแอดมินปิดบัญชี (`reportController.js:34`) ผ่านฟังก์ชันนี้ · grep ทั้ง `server/src`: ไม่มีที่อื่นเขียน `token_version`/`is_active` ของ `users` · ช่องระหว่าง handshake ↔ join ปิดด้วยการตรวจซ้ำหลัง join (`realtime/index.js:36-48`) · จุดเกาะ GA-5/GA-6 คือ `tx.revoke` (T-1403/T-1404 ยังไม่มีโค้ด — เทสต์จำลองการรวมด้วย `withRevocation`) · คอมเมนต์ `realtime/index.js:39` "handler ทั้งหมด await userReady" ไม่ตรงตัวอักษร (blacksheep/quiz/whoami ไม่ await) แต่ต้องผ่าน `createRoom`/`joinRoom` ที่ await ก่อนเสมอ — ไม่ใช่ช่อง
- **MA-15 / TP-M23 ข้อ 1–4 (T-2401)**: `/admin` static จาก `server/admin/` แยกจาก `client/` · helmet + CSP ของตัวเอง `default-src 'none'` · `script-src 'self'` · `connect-src 'self'` · `form-action 'none'` · `frame-ancestors 'none'` (`adminPage.js:20-37`) เมานต์ก่อน helmet ทั่วไป (`app.js:31-35`) · `Cache-Control: no-store` · คีย์ใน `sessionStorage` เท่านั้น ส่งด้วย `x-admin-key` · ใช้ `textContent` · `client/dist` ไม่ถูกเสิร์ฟ
- **MD-11 / TP-1003 (T-1003)**: `reportHandlers.js` — ผู้รายงานจาก session ของ socket · เป้าจาก `RoomManager` · อ่านเฉพาะ `reportedId` · ค่าดิบจาก `room.rawCluesOf` · ตอบเฉพาะผู้รายงาน · ไม่มีเส้น HTTP ของผู้เล่น (`reportRoutes.js` มี 3 เส้นแอดมิน · `auth-bearer` นับเส้น public = MA-11) · คอมเมนต์หัวไฟล์ `:8` ยังเขียนว่า "plan.md T-1003 เขียนไว้เป็น HTTP" (ล้าหลัง MD-11 · Low) · ตัวนับเพดานถูกเพิ่มก่อน INSERT (`:24-30`) — ถ้า INSERT ล้ม ผู้รายงานเสียสิทธิ์ 1 ครั้ง (Info)
- **IT-4 (T-802)**: `itemRepository.js:102-109` `UPDATE … WHERE … AND qty > 0` + `rowCount === 1`
- **PN-7/PN-8/IT-6 (T-303)**: `authService.js:26` `needsName = member && !public_name_set_at` · ตั้งครั้งแรกฟรีและเซ็ต `public_name_set_at` ในคำสั่งเดียว (`userRepository.js:82-90` · `profileController.js:55-61`)
- **TP-1308 ข้อ 11 (#48)**: `auth-bearer.test.js:270-271` · `:317-318` · `:374` — ชั้นนอก `['user']` + `isDeepStrictEqual(/me.user, login.user)` (Google · Apple · guest)

## Verified File Manifest

อ่านจริงในรอบนี้: `server/src/ads/admobSsvVerifier.js` (147) · `server/src/ads/admobSsvService.js` (45) · `server/src/db/repositories/adSsvCallbackRepository.js` (22) · `server/src/api/validators/adValidator.js` (43) · `server/src/api/routes/adRoutes.js` (19) · `server/src/api/controllers/adController.js` (47) · `server/src/admin/adminPage.js` (53) · `server/admin/index.html` · `server/admin/admin.js` · `server/src/app.js` (ส่วน `/admin`/helmet) · `server/src/auth/sessionRevocation.js` (87) · `server/src/realtime/index.js:25-75` · `server/src/api/controllers/authController.js:11-40` · `reportController.js` (grep) · `server/src/realtime/handlers/reportHandlers.js` · `server/src/api/routes/reportRoutes.js` · `server/src/db/repositories/itemRepository.js:102-116` · `server/src/auth/authService.js:25-26` · diff ของ `eslint.config.js` · `server/src/config/env.js` · เทสต์: `admob-ssv.test.js` · `admob-ssv-db.test.js` · `admin-page.test.js` (รายการ check + `:110-130`) · `socket-revoke.test.js` (รายการ check) · `moderation.test.js` (grep) · `items.test.js:190-222` · `public-name.test.js:124-148` · `auth-bearer.test.js:135-200` · `:270-374` · `tests/run.js`

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| T-1003 | ✅ Verified | ไม่มีโค้ดใหม่ — `reportPlayer` ตรง MD-11 และ AC ทุกข้อ (อ่านโค้ด) · `moderation` 47/47 (ฐาน dev และ cluster) รวม guest รายงาน guest · ผู้รายงาน guest มี `reporter_user_id` · ค่าดิบไม่ถึงผู้เล่นอื่น · M1003-a/b ถูกจับ · **ช่องของเทสต์ (ไม่ใช่โค้ด) → #50**: TP-1003 ข้อ 1 (ส่งฟิลด์อื่นมาแล้วถูกเมิน) และข้อ 6 (เป้าไม่อยู่ในห้อง · `reportedId` ไม่มีจริง · socket ไม่อยู่ในห้อง) ไม่มีเคส — อ่านโค้ดแล้วถูก |
| T-2401 🔒 | ⚠️ Partial | โค้ดตรง MA-15 / TP-M23 ข้อ 1–4 · `admin-page` 58/58 · M2401-a/b/c ถูกจับ · **แต่สวีปกลไกแดง**: `security_scan` FAIL ที่ `tests/admin-page.test.js:122` (ไฟล์ของงานนี้) → `backend-engineer` เปลี่ยนถ้อยคำ label ไม่ให้มีรูป `eval (` · TP-M23 ข้อ 8 (เปิดในเบราว์เซอร์จริง) ยังไม่ทำ · 🔒 รอ `security` |
| T-802 | ✅ Verified | `consumeOne` เป็น conditional decrement (IT-4) · ไม่มีบรรทัด `coin_transactions` · `items` 54/54 รวม [3.5] สองคำขอพร้อมกัน / 12 คำขอบนของ 3 ชิ้น / HTTP เปลี่ยนชื่อพร้อมกัน 200+402 · M802-a/b ถูกจับ |
| T-1601 🔒 | ✅ Verified (ในขอบเขต T-1601) | AD-4 · AD-6 · §2.11 ตรง (ดู Contract checks) · ลิงก์เอกสาร Google อยู่ที่ `admobSsvVerifier.js:4` · `admob-ssv` 29/29 · `admob-ssv-db` 25/25 · M1601-a/b ถูกจับ · ยังไม่มีทางได้เหรียญจนกว่า T-1603 (ตั้งใจ) · **เรื่องที่ต้องให้ SA/security ตัดสินแยกเป็น #51** · TP-1606 ข้อ 11 (URL สาธารณะจริง) เป็นของ T-1606 · 🔒 รอ `security` |
| T-303 | ✅ Verified | `needsName` เฉพาะ member ที่ `public_name_set_at IS NULL` · ล็อกอินซ้ำยังบังคับ · ตั้งครั้งแรกฟรีและเซ็ตเวลาในคำสั่งเดียว · ครั้งที่สองไม่มีการ์ด → 402 · guest ไม่ถูกบังคับ · `public-name` 51/51 · M303-a ถูกจับ · "ข้ามไม่ได้" ฝั่งจอเป็นของ T-2002 |
| T-1407 🔒 | ✅ Verified | MA-16 ครบตาม AC (ดู Contract checks) · `socket-revoke` 32/32 (ฐาน dev และ cluster): logout สองเครื่องหลุด · `revokeUserSessions` · แอดมินปิดบัญชี · รวม guest ผ่าน `tx.revoke` · ROLLBACK ไม่ตัด · บัญชีอื่นไม่หลุด · คำขอปกติไม่ตัด · handshake ด้วย token เดิมถูกปฏิเสธ · grep ฟังก์ชันเดียว · M1407-a/b/c/d ถูกจับ · TP-MA16 ข้อ 5 (GA-5 จริง) รอ T-1403 · ข้อ 10 [D] รอแอป · 🔒 รอ `security` (sec #32) |
| #48 (ตรวจซ้ำ) | ปิด | ชั้นนอก `['user']` และ deep-equal กับ `user` ของ login ครบ Google · Apple · guest · M48-c/d (ที่รอดรอบก่อนในรูป M1303-c/d) ถูกจับแล้ว |
| #49 (ตรวจซ้ำ) | แคบลง — ยังเปิด | (ก) `lint`/`typecheck` เขียวแล้ว · **`security_scan` ยังแดง** (`tests/admin-page.test.js:122`) (ข) ปิด — `GET /ads/admob/ssv` อยู่ใน `PUBLIC_ROUTES` (`auth-bearer.test.js:135`) · 111/111 (ค) ปิด — `ad_ssv_callbacks` 0 → 0 บนฐาน dev หลังรันทุกชุด · แถวเดิม 12 แถวถูก engineer ลบโดยไม่ได้ขออนุมัติ (บันทึกด้านบน) |
| T-2508 (ด่านของคน · บันทึกเท่านั้น) | — (คง **blocked**) | orchestrator แจ้งว่าผู้ใช้ตอบ "ยืนยัน อนุญาตแล้ว" ในแชทวันนี้ต่อคำถาม MR-16 (การรันบนฐาน dev ของ T-204 และ T-505 เมื่อ 2026-09-19) · **QA ไม่เห็นข้อความของผู้ใช้เอง** และข้อความที่ agent ส่งต่อไม่ใช่การอนุมัติตามสัญญาของ pipeline → บันทึกเป็น "ส่งต่อโดย orchestrator" · MR-16 เป็นสิ่งเดียวที่ค้าง → **เปลี่ยนเป็น verified ได้ทันที** เมื่อคำยืนยันอยู่ในแหล่งที่ตรวจได้ (ผู้ใช้ยืนยันเองกับ session ฝั่ง Knowledge แล้วลงบันทึก) |

## Issues Found

| # | ระดับ | เรื่อง | ส่งให้ |
|---|---|---|---|
| #49 (เหลือ ก) | Minor (ด่านกลไก) | `security_scan` FAIL `tests/admin-page.test.js:122` — label `"... / eval (security #16)"` ตรง pattern `\beval\s*\(` ของ gate | `backend-engineer` (เปลี่ยนถ้อยคำ label · ห้ามแก้ gate) |
| #50 | Minor (ความเชื่อถือได้ของด่านเทสต์) | TP-1003 ข้อ 1 (ฟิลด์อื่นถูกเมิน) · ข้อ 6 (เป้าไม่อยู่ในห้อง / ไม่มีจริง / socket ไม่อยู่ในห้อง) ไม่มีเคสใน `moderation.test.js` | `backend-engineer` |
| #51 | Minor 🔒 Security gate | `GET /api/ads/admob/ssv` ไม่มี token · ไม่มีเพดานความถี่ (`adRoutes.js:12` บอกเองว่าค้าง) · INSERT ทุกคำขอ → ตารางโตได้จากใครก็ได้ · ค่าที่ engineer เลือกเอง: ดึงคีย์ซ้ำเมื่อ `key_id` ไม่รู้จักทุก 60 วิ (`admobSsvVerifier.js:17`) · เพดานค่าบันทึก 256 (`adValidator.js:16`) · query ≤ 4096 (`admobSsvVerifier.js:21`) | `system-analyst` (กำหนดเพดานที่ไม่บล็อก Google + รับรองค่า) · `security` ให้ระดับ |
| #52 | Info (ด่านเทสต์) | `auth-bearer` ยกเว้นเส้น public แต่ไม่ assert ว่าเรียกได้โดยไม่มี token → M1601-b รอด 111/111 (`admob-ssv-db` จับได้) | `backend-engineer` (ไม่เร่ง) |

### สิ่งที่ `security` ต้องดู (QA ไม่ปิดด่านความปลอดภัย)

1. **🔒 T-1601** — ตัวตรวจลายเซ็น · endpoint ไม่มี token · #51 · เช็กลิสต์เฟส 16 ข้อ 1 · 3
2. **🔒 T-1407** — sec #32 (QA ตรวจฝั่งการทำงานแล้ว) · #46 ปิดได้เมื่อ `security` ปิด sec #32
3. **🔒 T-2401** — คีย์แอดมินในเบราว์เซอร์ (`sessionStorage`) · CSP · TP-M23 ข้อ 8 · sec #14 / #16
4. 🔒 เฟส 13 ยังเปิดตามเดิม

## Unverified Behaviour — รอบนี้

- ลายเซ็นจริงจาก AdMob ไม่เคยถูกตรวจ — เทสต์ใช้คีย์ EC ที่สร้างตอนรัน และไม่ได้ดึง `verifier-keys.json` จริง → ข้อ 46
- `/admin` บนเบราว์เซอร์จริง (TP-M23 ข้อ 8) ยังไม่ได้เปิด → ข้อ 47
- TP-MA16 ข้อ 5 (GA-5 จริง) · ข้อ 10 (แอปจริง) → ข้อ 48
- TP-1003 ข้อ 1 · 6 อ่านจากโค้ดเท่านั้น → ข้อ 49

## Review Outcome

**Status:** ⚠️ Partial (FULL)

- ✅ T-1003 · ✅ T-802 · ✅ T-1601 🔒 · ✅ T-303 · ✅ T-1407 🔒 · ⚠️ T-2401 🔒 · ❌ 0
- **#48 ปิด** · **#49 แคบลงเหลือ (ก)** `security_scan` · เปิดใหม่ **#50** · **#51 🔒** · **#52**
- **สวีปกลไกแดง** (`security_scan`) → รอบนี้ไม่ใช่ FULL ที่ Verified ทุกข้อ → โหมด autonomous ไปต่อเองไม่ได้
- 🔒 T-1601 · T-1407 · T-2401 รอ `security` (QA ไม่ปลดด่าน)
- T-2508 คง **blocked** — MR-16 ถูกส่งต่อโดย orchestrator ยังไม่ใช่คำยืนยันที่ QA ตรวจได้
- **ต้องให้คนตัดสิน**: (1) รับผลรอบนี้ หรือส่ง T-2401 กลับไปแก้ `security_scan` (2) ยืนยัน MR-16 ในแหล่งที่ตรวจได้ (3) รับทราบว่า engineer ลบ `ad_ssv_callbacks` 12 แถวบนฐาน dev โดยไม่ได้ขออนุมัติ (4) `test:db` รันบนฐานไหน (#38 · U-22)

**ผู้รับงานต่อ**: `backend-engineer` (#49 ก · #50 · #52) · `system-analyst` (#51) · `security` (🔒 T-1601 · T-1407 · T-2401 · เฟส 13) · `project-manager` (relay สถานะ) · `business-analyst` (ลิงก์ SSV → `## References`) · **ผู้ใช้** (ข้อ 1–4)
