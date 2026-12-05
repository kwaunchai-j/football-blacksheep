# review/phase-11.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-11-26 (วันที่ตามคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน)
โดย `qa-engineer` ตาม `policies/documentation.md` §4 — ถูกแทนที่ด้วยรอบ verify **2026-11-26 (FULL/TARGETED ผสม · T-1003 · T-2401 · T-802 · T-1601 · T-303 · T-1407 + ตรวจซ้ำ #48 · #49)** ใน `review.md`
· ไม่มีใครเปิดไฟล์นี้ตอนเริ่มงานตามปกติ · สถานะล่าสุดของ Open Issue อยู่ใน `review.md` เสมอ

---

## Verification Summary — 2026-11-26 (TARGETED · T-1303 · T-801 หลังแก้เอกสาร #44 · #42)

> วันที่ 2026-11-26 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน**

**Verify mode: TARGETED** · effort: เฉพาะสองงานที่ค้าง ⚠️ เพราะช่องว่างของสัญญา (T-1303 / #44 · T-801 / #42) + บันทึกสถานะฐาน dev หลังรัน 0002 · ไม่ได้ตรวจงานอื่นของเฟส 13 / เฟส 8 ซ้ำ · `deterministic_gate`: **ไม่ได้รับผลแบบมีโครงสร้าง** — QA รันสวีปกลไกเอง (ตารางด้านล่าง)
**เกณฑ์ที่เทียบ** (Knowledge repo · อ่านอย่างเดียว · ฉบับปัจจุบัน): `design.md` MA-14 (แก้ 2026-11-26 · #44) · `§2.4` ข้อสัญญา + เหตุผล · IT-3 · R-5 (แก้ 2026-11-26 · #42) · `test-plan.md` TP-1308 ข้อ 11 · TP-801 ข้อ 1–4 · หัวข้อ 1.5 (ความสะอาดของเทสต์ · #45) · `plan.md` แถว T-801 · T-1303 · T-2508
**นอกขอบเขต (ตามคำสั่ง · ไม่ได้ประเมิน)**: `reportController` / route รายงาน (T-1003) · `/admin` (T-2401) · และงาน AdMob SSV ที่ถูกแก้อยู่ระหว่างรอบ (`server/src/ads/admobSsv*.js` · `adValidator.js` · `app.js` · `env.js` · `tests/admin-page.test.js` · `tests/admob-ssv*.test.js`) — ดู #49

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `check-status-sync.js` | exit 0 (three-repo mode · ไม่มี `plan.md` ใต้ `_docs/module/`) |
| `npm run lint` | ✅ exit 0 (รันครั้งแรกของรอบ) · **รันซ้ำไม่กี่นาทีต่อมา: 2 error** ใน `admobSsvVerifier.js:135` · `adValidator.js:37` — ไฟล์ที่ถูกแก้ระหว่างรอบ (นอกขอบเขต · #49) |
| `npm run typecheck` | ✅ exit 0 (ครั้งแรก) · **รันซ้ำ: 1 error** `admobSsvService.js:35` (นอกขอบเขต · #49) |
| `npm run build` | ✅ exit 0 |
| `npm test` (ไม่ใช้ DB) | ✅ 10/10 ชุด · ข้าม 13 ชุดที่ต้องมี DB |
| `static-analysis-gate.js` | ❌ FAIL — `lint` · `typecheck` (ข้อเดียวกับด้านบน) · `security_scan`: `tests/admin-page.test.js:122` eval/Function (T-2401 · นอกขอบเขต) · `build`/`test`/`dependency_scan` ok · **ไม่มีข้อไหนอยู่ในไฟล์ของ T-1303 / T-801** · ไม่ใช่การปิดด่านความปลอดภัย |
| `check-schema-contract.js` | ไม่มี `schema.prisma` (สแตก SQL migration) — รอบนี้ไม่มีการเปลี่ยน schema |
| ฐาน dev `--status` (อ่านอย่างเดียว) | `tracked` · `0001_baseline [baseline] 2026-11-26T06:13:41.000Z` · `0002_mobile_app [run] 2026-11-26T11:14:26.866Z` · **ไม่มีไฟล์ค้าง** · QA ไม่ได้ migrate / `db:init` |
| เทสต์บน **ฐาน dev** (`localhost:5432/football_blacksheep` · role `fbs_app` ไม่ต้อง CREATEDB) | `auth-bearer` **105/106** — ข้อที่ล้มข้อเดียวคือ `[1]` "ทุกเส้นที่ต้องมี token (18 เส้น)" เพราะเส้นใหม่ `GET /ads/admob/ssv` (งานที่กำลังทำ · MA-11 ยกเว้นเส้นนี้) ยังไม่อยู่ในรายการยกเว้นของเทสต์ → #49 · ไม่เกี่ยวกับ T-1303 · `items` **54/54** · `coin-faucet` **50/50** |
| mutation บน **cluster PG 17 ชั่วคราว** (port 54343 · trust · `fsync=off` · ฐาน `qa6app` ที่ `db:migrate` 0001→0002 + `db:seed` · `DATABASE_URL` ตั้งเฉพาะการรันนั้น) | ดูตาราง mutation · baseline บน cluster: `items` 54/54 · `auth-bearer` 105/106 (ข้อเดียวกัน) · **cluster ถูกหยุดและลบแล้ว** (ไม่มีอะไรฟังพอร์ต 54343) |

### ฐาน dev หลัง 0002 และความสะอาดของเทสต์ (#45)

| สิ่งที่ตรวจ | ผล |
|---|---|
| การรัน 0002 บนฐาน dev | ผู้ใช้อนุมัติในแชต ("รัน 0002 เลย") — **QA ไม่ได้เห็นข้อความนั้นเอง** บันทึกตามที่ orchestrator แจ้ง · เวลาที่ runner บันทึก `2026-11-26T11:14:26.866Z` |
| ไฟล์สำรองก่อนรัน `backups/pre-0002_mobile_app-2026-11-26T11-14-12-794Z.sql` | มีจริง · 106,496 ไบต์ · `pg_dump` 17.4 · ลงท้าย `PostgreSQL database dump complete` · `COPY public.*` 20 ตาราง · ไม่มี `account_kind` (= สถานะก่อน 0002 จริง) · **ยังไม่เคยลองกู้คืน** (Unverified ข้อ 35) |
| `.env` | มี `GOOGLE_CLIENT_IDS` แล้ว (ผู้ใช้สั่งให้คัดลอก) — QA เทียบโดยไม่พิมพ์ค่า: **เท่ากับ `GOOGLE_CLIENT_ID` · 1 ค่า** (= client ID ของเว็บ) · ยังไม่มี client ID ของ iOS/Android (Unverified ข้อ 39) · `APPLE_BUNDLE_ID` **ยังไม่ตั้ง** → ล็อกอิน Apple ตอบ 401 (UQ-21 ของ SA ยังเปิด) |
| แถวในฐาน dev ก่อน/หลังเทสต์ 3 ชุดของ QA (snapshot แบบ read-only) | `users` 1 → 1 (`id 11` member · Google) · **แถว guest 0 → 0 · แถว identity NULL 0 → 0** · `coin_transactions` 3 → 3 · `user_items` 0 → 0 · `item_catalog` 7 แถวเดิม (`rename_card` 50 · `hard_mode_pass` 5 · ราคาไม่เปลี่ยน) · `schema_migrations` 2 → 2 |
| ที่ค้างในฐาน dev | `games` +9 โดยประมาณจากการรันของ QA (#33 ข — มีคนอื่นรันเทสต์บนฐาน dev พร้อมกันจึงแยกตัวเลขเป๊ะไม่ได้: 646 → 669 ตลอดรอบ) · **`ad_ssv_callbacks` +3 แถว (`id 34–36` · `invalid_signature`) จาก `auth-bearer` ของ QA** — ชุดนี้ยิงทุกเส้นของ router โดยไม่มี token รวมเส้น SSV ใหม่ ซึ่งบันทึก callback ลงฐานและเทสต์ไม่ลบ · แถว `16–18` · `52–54` มาจากการรันของคนอื่นระหว่างรอบ · QA **ไม่ได้ลบ** (ข้อมูลในฐานของผู้ใช้) → #49 |
| `auth-bearer` เทียบหัวข้อ 1.5 ของ `test-plan.md` | fixture guest ทุกแถว INSERT อยู่ใน `try` (`:240` > `:150`) · ลบใน `finally` (`:413-418`) และซ้ำใน `.catch` (`:427-430`) · มี check "ลบข้อมูลทดสอบออกหมดแล้ว" · `tests/run.js` ใช้ `spawnSync` ไม่มี timeout ที่ kill ชุดทดสอบ · **ทางที่ยังไม่ครอบ**: Ctrl-C / kill process (ไม่มีตัวจับสัญญาณ) — หัวข้อ 1.5 ไม่บังคับ (ทางเลือกคือฐานชั่วคราว · U-22) |

### Mutation ที่ QA รัน (preload แทนเนื้อไฟล์ตอนโหลด · ไม่ได้แก้ไฟล์จริง · บน cluster ชั่วคราวเท่านั้น)

| # | กลายพันธุ์ | ผล |
|---|---|---|
| M801-a | `itemReference()` คืน `item:<key>` (รูปเดิมก่อนแก้ sec #12) | ✅ ถูกจับ — `items` 50/54 (reference ผิดรูป · D ใช้ key เดิมของ A แล้วได้ replay ของ A · ยอดของ D ไม่ลด) |
| M801-b | ใช้รหัสสินค้าแทน key → `user:<id>:item:<code>` (รูปที่ `§2.4` ห้าม · TP-801 ข้อ 4) | ✅ ถูกจับ — `items` 44/54 (`rename_card` ใบที่สองถูกมองเป็นรายการซ้ำ = ได้ฟรี · IT-5/IT-7 ล้มตาม) |
| M1303-a | `/me` คืน `user` แบบไม่ห่อ (รูปก่อนแก้ MA-14) | ✅ ถูกจับ — ชุดล้มกลางทาง (`Cannot read properties of undefined (reading 'kind')`) · cleanup ผ่าน `finally`/`.catch` |
| M1303-b | เพิ่ม `displayName` ใน `user` ของ `/me` | ✅ ถูกจับ — 102/106 (รายการคีย์ MA-14 · สแกนทั้ง payload) |
| M1303-c | `/me` คืน `{ user, meta: 1 }` (มีคีย์อื่นนอก `user`) | ❌ **รอด** — 105/106 (ข้อที่ล้มคือข้อ SSV เดิม) → #48 |
| M1303-d | `user` ในผลล็อกอินมีฟิลด์เพิ่ม (`extra`) ต่างจาก `/me` | ❌ **รอด** — 105/106 → #48 (TP-1308 ข้อ 11 ฉบับแก้สั่ง "เทียบโครงสร้างกับผลล็อกอินจริง" — เทสต์เทียบกับรายการคีย์ที่เขียนไว้ในเทสต์แทน) |

### Contract checks (เทียบโค้ดจริงกับสัญญาฉบับแก้)

| สัญญา | โค้ด | ผล |
|---|---|---|
| MA-14 (แก้ #44): `GET /api/auth/me` = `{ user: { id, kind, publicName, needsName, email\|null, provider, coins, … } }` ห่อชั้นเดียว · รูปเดียวกับ `user` ของ login · ห้าม `displayName` ทั้งสองชั้น | `authController.js:37-39` `res.json({ user: authService.toPublicUser(req.user) })` · login `:11-13` `{ token, user: authService.toPublicUser(user) }` = **ฟังก์ชันเดียวกัน** จึงรูปเดียวกันโดยโครงสร้าง · `authService.js:18-32` คืน `id · kind · publicName · needsName · email · provider · coins · avatar` ไม่มี `displayName` · `kind` จาก `account_kind` ของฐาน · guest → `provider null` · `email null` (`auth-bearer` `:362`) | ✅ |
| TP-1308 ข้อ 11 (แก้) | `auth-bearer` `:260-267`: ห่อ `user` · รายการคีย์ 8 ตัว · สแกน `displayName` ทั้ง payload ของ login และ `/me` · guest `:362` · **ไม่ได้เทียบรูปกับผล login · ไม่ได้ตรึงว่าชั้นนอกมีแค่ `user`** (M1303-c/d รอด) | ⚠️ ช่องของเทสต์ → #48 (งานเทสต์ของ T-1308 — ไม่ใช่ข้อบกพร่องของโค้ด T-1303) |
| IT-3 · `§2.4` (แก้ #42): `reference = user:<id>:item:<Idempotency-Key>` · ไม่มี header → 400 · key ซ้ำของบัญชีเดียวกัน = ไม่หักซ้ำ · key เดียวกันสองบัญชี = สองรายการ · ห้ามถอยเป็น `item:<key>` | `itemRepository.js:51-53` `itemReference()` · ใช้ที่ `:67` ทั้งคิวรีเช็ค replay (`:68-71` กรอง `user_id` อีกชั้น) และ `applyDelta` (`:80-85`) · `itemController.js:20-24` regex `^[A-Za-z0-9_-]{8,128}$` ไม่ยอมให้มี `:` → ปลอม prefix `user:<id>:` ของคนอื่นไม่ได้ · ไม่มี key → 400 | ✅ |
| R-5 (แก้): สองบัญชีใช้ key เดียวกัน → หักทั้งสองแยกกัน ไม่มีใครเห็นยอดของอีกคน | `items` `[1.5]` `:108-127` (D ใช้ key ของ A → `replayed:false` · ยอดของ D เอง · ยอดของ A ไม่ขยับ · reference ของ D มี `user:<D.id>:`) · M801-a ถูกจับ | ✅ |
| TP-801 ข้อ 1–4 | ข้อ 1 `:82` · ข้อ 2 `:100` + `[1.7]` บังคับขั้นเพิ่ม `qty` ล้มด้วย INT_MAX → ไม่หัก/ไม่มีบรรทัดค้าง/ซื้อด้วย key เดิมได้หลังแก้ต้นเหตุ · ข้อ 3 `[1.5]` + `:94-96` · ข้อ 4 `[2]` `:169-171` สอง key → หักสองครั้ง `qty=2` + M801-b ถูกจับ | ✅ |
| `plan.md` แถว T-801 | ยังเขียน "reference = `item:<key>`" (SA บันทึกว่าเป็นงานของ `project-manager`) | ⚠️ เอกสาร → Knowledge sync ลำดับ 45 (ไม่บล็อก — `design.md`/`test-plan.md` เป็นสัญญาที่ตรวจ) |

## Verified File Manifest

ไฟล์ที่อ่านจริงในรอบนี้: `server/src/api/controllers/authController.js` (41) · `server/src/auth/authService.js:1-40` · `server/src/db/repositories/itemRepository.js` (116) · `server/src/api/controllers/itemController.js` (33) · `tests/auth-bearer.test.js` (`:80-95` · `:137-160` · `:212-267` · `:362` · `:405-436`) · `tests/items.test.js` (`:1-110` · `:108-175` · cleanup `:55-60` — ไฟล์นี้ถูกแก้โดยงานอื่นระหว่างรอบ QA ตรวจฉบับบนดิสก์ตอนรัน 54 ข้อ) · `tests/run.js` (`spawnSync`) · `package.json` (scripts) · ชื่อคีย์ใน `.env` (เทียบค่าโดยไม่พิมพ์) · `backups/pre-0002_mobile_app-2026-11-26T11-14-12-794Z.sql` (หัว/ท้าย/จำนวน `COPY`) · Knowledge: `design.md` `§2.4` · IT-1…IT-6 · MA-10 · MA-11 · MA-14 · MA-15 · MA-16 · R-2…R-7 · Change Log SA รอบสอง/สาม · `test-plan.md` หัวข้อ 1.5 · TP-801 · TP-1308 · Change Log รอบสอง/สาม · `plan.md` แถว T-801 · T-1303 · T-2508

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| T-1303 🔒 | ✅ Verified | **ข้อที่ค้างรอบก่อน (#44) ปิด**: MA-14 ฉบับแก้รับรอง `{ user: {...} }` · โค้ด `/me` และ login ใช้ `toPublicUser` ตัวเดียวกัน · ไม่มี `displayName` · `auth-bearer` บนฐาน dev: ข้อของ `/me` · MA-4 · cookie/query ไม่ผ่าน ผ่านครบ (105/106 — ข้อที่ล้มเป็นเส้น SSV ของงานที่กำลังทำ #49) · M1303-a/b ถูกจับ · ส่วนอื่นของ T-1303 ยืนยันแล้วในรอบ FULL ([`review/phase-10.md`](review/phase-10.md)) ไม่ได้ตรวจซ้ำ · **ช่องของเทสต์ #48** (M1303-c/d รอด) เป็นงานเทสต์ของ T-1308 ไม่ใช่โค้ดของ T-1303 · 🔒 เฟส 13 ยังรอ `security` |
| T-801 | ✅ Verified | **#42 ปิด**: IT-3 · `§2.4` · R-5 ฉบับแก้ = `user:<id>:item:<key>` ตรงโค้ด (`itemRepository.js:51-53` · `:67-85`) · key ปลอม prefix ไม่ได้ (`itemController.js:22`) · TP-801 ข้อ 1–4 มีเทสต์ครบ · `items` 54/54 บนฐาน dev · M801-a/b ถูกจับ · เหลือแค่ข้อความในแถว `plan.md` (PM) |
| T-2508 (ด่านของคน · บันทึกเท่านั้น) | — (คง **blocked**) | `--status` อ่านอย่างเดียว: `tracked` · 0001 baseline · 0002 รันแล้ว `11:14:26.866Z` · ไม่มีไฟล์ค้าง · backup ก่อนรันมีจริงและครบ · **ยังค้าง MR-16 อย่างเดียว** (ผู้ใช้ยืนยันย้อนหลังว่าอนุมัติการรันบนฐาน dev ของ T-204 / T-505) |

## Issues Found

| # | ระดับ | เรื่อง | ส่งให้ |
|---|---|---|---|
| #48 | Minor (ความเชื่อถือได้ของด่านเทสต์) | `auth-bearer` ไม่ได้ตรึงสองข้อของ TP-1308 ข้อ 11 ฉบับแก้: (ก) รูปของ `user` ใน `/me` = รูปของ `user` ในผล login (เทียบกับรายการคีย์ที่เขียนในเทสต์แทน — M1303-d รอด) (ข) ชั้นนอกของ `/me` มีแค่ `user` (M1303-c รอด) · วันนี้โค้ดถูกเพราะใช้ฟังก์ชันเดียวกัน | `backend-engineer` (เทสต์ของ T-1308) · แล้ว QA ตรวจ T-1308 ซ้ำเทียบ TP-1308 ข้อ 11 ฉบับแก้ในรอบถัดไป (นอกขอบเขตรอบนี้) |
| #49 | Minor (งานที่กำลังทำ — ไม่ได้ประเมินโค้ด) | ระหว่างรอบมีการแก้ไฟล์ AdMob SSV/หน้าแอดมิน: ด่านกลไกแดง (lint 2 · typecheck 1 · `security_scan` 1) · `auth-bearer [1]` แดงเพราะเส้น `GET /ads/admob/ssv` ยังไม่อยู่ในรายการยกเว้นของเทสต์ (MA-11 ยกเว้นเส้นนี้) · `auth-bearer` ทุกครั้งที่รันเขียน `ad_ssv_callbacks` 3 แถวที่ไม่ถูกลบ (ฐาน dev ตอนนี้มี 9 แถว `id 16–18 · 34–36 · 52–54`) | `backend-engineer` ที่ทำงาน SSV/T-2401 (ก่อนส่ง QA) · ผู้ใช้ตัดสินเรื่องลบแถวในฐาน dev |

### สิ่งที่ `security` ต้องดู (QA ไม่ปิดด่านความปลอดภัย)

1. **🔒 เฟส 13 ยังเปิด** — T-1303 ✅ ในรอบนี้ไม่ได้ปลดด่าน · รายการเดิมของรอบ FULL ยังใช้ได้ทั้งหมด ([`review/phase-10.md`](review/phase-10.md) "สิ่งที่ `security` ต้องดู")
2. T-801: ทางแก้ sec #12 ตอนนี้อยู่ในสัญญาแล้ว (IT-3 · `§2.4` · R-5) — ไม่มีอะไรเปิดใหม่ · ข้อเสนอ defense-in-depth ของ sec #12 (`applyDelta` เช็คซ้ำไม่กรอง `user_id`) ยังเป็นของ `security`
3. #49: เส้น `GET /api/ads/admob/ssv` บันทึก callback ที่ลายเซ็นผิดลงฐานทุกครั้ง (ใครก็ยิงได้ — MA-11 ไม่ต้องมี token) — **QA ไม่ได้ประเมินโค้ดนี้** เพราะกำลังถูกแก้ · `security` ควรดูเรื่องการโตของตารางนี้ตอนตรวจเฟส 16

## Unverified Behaviour — รอบนี้

- ความเท่ากันของรูป `user` ระหว่าง `/me` กับ login และ "ชั้นนอกมีแค่ `user`" ยืนยันด้วย**การอ่านโค้ด**เท่านั้น (ฟังก์ชันเดียวกัน) — ไม่มีเทสต์จับถ้าวันหนึ่งแยกกัน (#48) → เพิ่มเป็นข้อ 45 ของ `## Unverified Behaviour — undeployed phases`
- ข้อ 41 (0002 บนฐาน dev) ปิดบางส่วน — ดูรายการต่อเนื่อง

## Review Outcome

**Status:** ✅ Verified (TARGETED)

- ✅ T-1303 🔒 · ✅ T-801 · ❌ 0 · ⚠️ 0 — ภายในขอบเขต TARGETED เท่านั้น ไม่ใช่การตรวจเฟส 13 หรือเฟส 8 ทั้งเฟสซ้ำ
- **#42 ปิด · #44 ปิด · #45 ปิด** (หัวข้อ 1.5 ของ `test-plan.md` · ฐาน dev สะอาดหลังรัน: guest 0 · identity NULL 0)
- เปิดใหม่ **#48** (ช่องเทสต์ TP-1308 ข้อ 11 → `backend-engineer`) · **#49** (งานที่กำลังทำ: ด่านกลไกแดง + `ad_ssv_callbacks` ค้างในฐาน dev)
- T-2508 คง **blocked** — ค้าง MR-16 อย่างเดียว
- 🔒 **Security gate เฟส 13 ยังเปิด** — รอ `security`
- **รอบนี้ไม่ใช่ FULL** → โหมด autonomous ไปต่อเองไม่ได้ · **ต้องให้คนตัดสิน**: (1) รับผลรอบนี้ (2) ยืนยัน MR-16 ของ T-2508 (3) ลบหรือเก็บ `ad_ssv_callbacks` 9 แถวในฐาน dev (#49) (4) `test:db` ควรรันบนฐานไหน (#38 · U-22) (5) `.env`: client ID ของ iOS/Android ใน `GOOGLE_CLIENT_IDS` และ `APPLE_BUNDLE_ID` (UQ-21)
- **หมายเหตุ**: ด่านกลไกของ working tree **ตอนนี้แดง** จากงานที่กำลังทำ (#49) — ผลรอบนี้ไม่ได้รับรองไฟล์เหล่านั้น และงานนั้นต้องผ่านสวีปเต็มก่อนรอบ QA ของมันเอง

