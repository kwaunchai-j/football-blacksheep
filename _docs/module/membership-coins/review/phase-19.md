# review/phase-19.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-06 (วันที่ตามคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) · ถูกแทนด้วยรอบ FULL หน้าแอดมิน POC (T-2410 · T-2411 · T-2404 · T-2408 · T-2412)

---

## Verification Summary — 2026-12-06 (TARGETED · T-2708 / #69 — เทสต์วนทุก route ของ router ทั้ง `beta` และ `full`)

> วันที่ 2026-12-06 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน** · ค่าลับ/โฮสต์จริงเป็น `changeme` เสมอ

**Verify mode: TARGETED** · ขอบเขต = T-2708 (AC "วนทุก route ของ router ทั้งสองโหมด" · TP-RM ข้อ 14 · R-25 · M-25) + Open Issue #69 เท่านั้น · **ไม่ขยาย** และไม่ถือว่าเป็น FULL — งานอื่นของรอบ FULL 2026-12-05 (26 งาน) คงผลเดิม ไม่ได้ตรวจซ้ำ
**effort**: อ่านโค้ด `tests/route-modes.test.js` · `tests/lib/list-routes.js` · `server/src/api/routes/index.js` · `server/src/config/features.js` · `tests/run.js` เทียบ RM-4 (ก)/RM-12 ใน `design.md` และ TP-RM ข้อ 14 ใน `test-plan.md` (Knowledge repo · อ่านอย่างเดียว) + รันเองทั้งหมดด้านล่าง
**deterministic_gate**: orchestrator ไม่ได้ส่งผลแบบมีโครงสร้างมาในรอบนี้ → QA รันเองเฉพาะด่านที่เกี่ยวกับขอบเขต (lint · typecheck · `npm test` 3 โหมด · เทสต์ใหม่ตรง ๆ) · **ไม่ได้รัน** `security_scan` / `build` / `test:db` / mobile — นอกขอบเขต TARGETED (ไม่ใช่การรับรองว่าผ่าน)

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `npm run lint` | ✅ exit 0 · ไม่มีคำเตือน |
| `npm run typecheck` | ✅ exit 0 |
| `npm test` (ไม่ตั้ง `RELEASE_MODE` = ตัวรันตั้ง `full` ตาม RM-12) | ✅ ผ่านครบ **14 ชุด** (ข้าม 19 ชุดที่ต้องมี DB ตามเดิม) |
| `RELEASE_MODE=beta npm test` | ✅ 14/14 ชุด |
| `RELEASE_MODE=full npm test` | ✅ 14/14 ชุด |
| `node tests/route-modes.test.js` (รันตรง) | ✅ **13 ผ่าน / 0 ไม่ผ่าน** — full **42** เส้น · beta **26** เส้น · ไม่ใช้ DB (ลูกใช้ `DATABASE_URL` ที่ต่อไม่ติดโดยตั้งใจ + `lib/auth-stub`) |

ไม่ได้แตะฐานข้อมูลใดเลย · ไม่มีไฟล์ในรีโปถูกแก้โดย QA (preload ของ mutation อยู่ใน scratchpad นอกรีโป)

### ตรวจว่าเทสต์ "วน router จริง" ไม่ใช่รายการเขียนมือ

- ลูกแต่ละโหมดโหลด `server/src/app` + `server/src/api/routes` จริง แล้ว `listRoutes(apiRouter)` (`route-modes.test.js:71,75,103`) เดิน `router.stack` ของ Express เอง (`tests/lib/list-routes.js:10-21`) — เส้นที่เมานต์ได้ไม่ได้มาจากตารางในเทสต์ · แยก process ลูกโหมดละตัวเพราะ `features` ถูกอ่านและแช่แข็งตอนโหลด (RM-7) · ลูกล้มถ้าไม่ได้ใช้ฐานปลอม/คีย์ทดสอบ (`:73`) และตัวแม่เช็กว่าโหมดที่ลูกรายงานตรงที่สั่ง
- ถ้า `mountPathOf` อ่านจุด mount ของ router ย่อยไม่ออก → **throw ดัง ๆ** (`list-routes.js:5`) ไม่ข้ามเงียบ
- ตาราง `ROUTES` 42 บรรทัด (นับด้วย grep ตรงกับ 42 เส้นของ full) · `CLOSED_IN_BETA` = {economy, shop, ads, headsup, leaderboard} **เขียนจากสัญญา RM-3/RM-4 ก ไม่อ่านจาก `config/features.js`** (ถ้าตารางในโค้ดผิดต้องจับได้) → ปิดใน beta 16 เส้น = `/wallet` 2 · `/items` 2 · ซื้อกรอบ 1 · `/ads` 4 (รวม SSV) · `/headsup` 6 (รวม admin) · `/leaderboard` 1 — **ตรง RM-4 (ก) ครบ** · `/frames` + `PUT /profile/frame` เป็น `both` ตาม RM-17 · `/iap` ยังไม่มีโค้ด (ไม่มีให้วน)
- ตรวจ 13 ข้อ: (1) ลูกรันโหมดที่สั่งจริง (2) วนเจอเส้นจริง (3) **เส้นที่ router มีแต่ `ROUTES` ไม่มี → ล้ม** (4) รายการค้างใน `ROUTES` ที่ router ไม่มีแล้ว → ล้ม (5) beta ไม่มีเส้นที่ full ไม่มี (6) ชื่อความสามารถสะกดผิด → ล้ม (7) เส้นปิดไม่อยู่ใน router ของ beta (8) เส้นเปิดสองโหมดอยู่ใน beta ครบ (9) ตัวเทียบ 404 "ไม่พบ endpoint" (10) **16 เส้นปิด × 5 แบบคำขอ (ไม่มี token · token ขยะ · Bearer จริง · ADMIN_KEY ผิด · ADMIN_KEY ถูก) = 404 เหมือนไม่มีอยู่** (11) 26 เส้นที่เปิดสองโหมดตอบสถานะ/การเมานต์เท่ากันทุกแบบ (12–13) กติกา token/ADMIN_KEY ของ MA-11 บน 42 เส้น (full) และ 26 เส้น (beta) · กันตอบ 429 มาบังผล

### Mutation (preload `Module._load` ห่อ `server/src/api/routes/index.js` หลังโหลด — ไม่มีไฟล์ในรีโปถูกแก้ · ใช้ `NODE_OPTIONS=--require` ซึ่งลูกสืบทอดต่อ)

> หมายเหตุความซื่อตรง: preload ครั้งแรกของ QA ผิดเอง (path แบบ `/c/…` ที่ Node บน Windows หาไม่เจอ · แล้ว regex ของ path ผิด) จึงมีรอบที่ mutation "ไม่ถูกใช้" แล้วเทสต์ผ่านทั้งหมด — **ผลรอบนั้นทิ้ง ไม่นับ** · แก้ preload แล้วรันใหม่ทั้งหมด พร้อม CONTROL (preload ที่ไม่แก้อะไร → 13/0) ยืนยันว่าตัว preload เองไม่ทำให้ล้ม

| # | การเจาะ | ผล |
|---|---|---|
| M1 | **เมานต์ `/items` (ร้านค้า) ใน beta** (เส้นนอกฟีเจอร์เปิดจริง) | ✅ จับได้ · exit 1 · 2 ข้อล้ม — "เส้นปิดไม่อยู่ใน router" (`GET /items` · `POST /items/:code/purchase`) + "เส้นปิดตอบ 404" (401/500 แทน 404 ทุกแบบ) |
| M2 | เพิ่มเส้นใหม่ `GET /wallet/qa-extra` ใต้ prefix ที่ปิด เฉพาะ beta | ✅ จับได้ · exit 1 · "เส้นไม่ถูกจัดความสามารถ" + "beta มีเส้นที่ full ไม่มี" |
| M3 | เพิ่มเส้นใหม่ `GET /qa-new-unclassified` ทั้งสองโหมด (ลืมจัดหมวด) | ✅ จับได้ · exit 1 · "เส้นไม่ถูกจัดความสามารถ" |
| M4 | เปิด `GET /leaderboard` (เส้นสาธารณะ) ใน beta | ✅ จับได้ · exit 1 · 2 ข้อล้ม (200 ทั้ง 5 แบบ — รวมไม่มี token) |
| CONTROL | preload ไม่แก้อะไร | 13/0 · exit 0 |

**mutation 4/4 ถูกจับ · ไม่มีตัวรอด** — เส้นใหม่ที่ลืมเช็ก `features` (กรณีที่ #69 ห่วง) ทำให้เทสต์ล้มจริง ทั้งกรณีเส้นใหม่ใต้ router ที่เมานต์สองโหมดและเส้นของความสามารถที่ปิดหลุดเข้า beta

## Verified File Manifest

`tests/route-modes.test.js` (ใหม่ · 215 บรรทัด) · `tests/lib/list-routes.js` · `tests/run.js` (เพิ่มชุด `route-modes` แถวที่ 13 · `needsDb: false`) · `server/src/api/routes/index.js` · `server/src/config/features.js` — อ่านจริงทุกไฟล์ · ไม่มีไฟล์แอป/ไฟล์ server ถูกแก้โดย QA

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| **T-2708** | ✅ Verified (TARGETED) | AC ที่ค้าง "วนทุก route ของ router ทั้งสองโหมด" (TP-RM ข้อ 14 · R-25 · M-25) มีและผ่านแล้ว: วน router จริงทั้งสองโหมด · เส้นที่ไม่ถูกจัด → ล้ม (M2 M3 ถูกจับ) · beta เส้นปิด = 404 ทุกแบบคำขอ (M1 M4 ถูกจับ) · full/beta ถือกติกา token ตาม MA-11 · เคสอื่นของ TP-RM/TP-2708 ผ่านมาแล้วในรอบ FULL 2026-12-05 และคงเดิม · **ไม่ได้ปลด 🔒 เฟส 27** (เป็นของ `security`) |

## Unverified Behaviour — รอบนี้

อ่านโค้ดแล้วแต่ไม่ได้รันเป็นเคส (ข้อมูลเพื่อให้ `devops` ทราบ — ไม่บล็อก T-2708):
- **ทางเข้าที่ไม่ใช่ `Router` ของ Express** — `listRoutes` เดินเฉพาะ layer ชื่อ `router` (`list-routes.js:14`) · ถ้าอนาคตมีคนเมานต์ sub-app (`mounted_app`) หรือ handler ฟังก์ชันที่แตกเส้นเองใต้ `/api` ตัวเดินจะไม่เห็นและไม่ล้ม · วันนี้ `server/src/api/routes/index.js` ใช้ `Router` ทุกจุด (ไม่มีช่องจริง)
- **`/admin` (หน้า static) และ socket** อยู่นอก `/api` router — ไม่ถูกวนโดยเทสต์นี้ · ครอบโดย `admin-page.test.js` และ `release-mode.test.js` (socket Hard) ตามเดิม ซึ่งไม่ได้รันซ้ำในรอบนี้ (TARGETED)
- handler ที่ต้องใช้ฐานตอบ 5xx เหมือนกันทั้งสองโหมดในเทสต์นี้ (ไม่มี DB) — พฤติกรรมเมื่อมีฐานจริงอยู่ที่ `release-mode`/`auth-bearer` (ต้อง `test:db`)

## Issues Found

ไม่มีข้อบกพร่องใหม่ · **#69 ปิดแล้ว** (เทสต์วนทุก route ทั้งสองโหมดมีและจับ mutation ได้ 4/4) · Open Issue อื่นไม่เปลี่ยน (#70–#75 พักตามเดิม)

## Review Outcome

**Status:** ✅ Verified (TARGETED)

- ✅ **T-2708** Verified — ปิดช่องที่ทำให้ Partial ในรอบ FULL 2026-12-05 · **#69 ปิด**
- ผลรวมของเฟสไม่ถูกยกระดับเป็น FULL: ส่วนที่เหลือของรอบ FULL 2026-12-05 คงผลเดิม (26 งาน ✅ · ไม่มี Critical/Important ใหม่)
- 🔒 **ไม่ปลดด่านใด** — เฟส 27 ทั้งเฟส · T-2715 · T-1503 · T-1401/T-1406 (#24) · T-2001 ยังต้องผ่าน `security` ก่อนปล่อย POC/beta ให้คนนอก · `security_scan` ไม่ใช่การรับรองความปลอดภัย
- **ต้องให้คนตัดสิน**: รับผล ✅ (TARGETED) ของ T-2708 · ส่งด่าน 🔒 ให้ `security` · ให้ค่าจริงของ T-2601 (ยังค้างจากรอบก่อน)

**ผู้รับงานต่อ**: `project-manager` / BA workspace (relay T-2708 → `verified` ตามตาราง Knowledge sync) · `security` (ด่าน 🔒 เฟส 27 ฯลฯ ตามเดิม) · **ผู้ใช้** (รับผล · ค่าจริง T-2601)
