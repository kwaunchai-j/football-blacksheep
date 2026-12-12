# review/phase-20.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-07 (วันที่จากสภาพแวดล้อมของ session — ผู้ใช้ยังไม่ได้ยืนยัน) โดย `qa-engineer` ตอนเปิดรอบ FULL เฟส 27 ส่วนเพิ่ม (T-2719 · T-2720 · T-2721) · ครอบ 4 รอบของหน้าแอดมิน POC (เฟส 24): FULL 2026-12-06 · TARGETED 2026-12-06 · FULL 2026-12-07 (T-2402 · T-2406) · TARGETED 2026-12-07 (#85) — รวม `Verified File Manifest` · `Per-Task Results` · `Issues Found` · `Review Outcome` ของรอบเหล่านั้น · สถานะล่าสุดของทุก Open Issue และ Unverified Behaviour ยังอยู่ใน `review.md` (ไม่ได้ย้าย) · relay ของรอบเหล่านั้นยังอยู่ใน `review.md` `## Knowledge sync`

---

## Verification Summary — 2026-12-07 (FULL · หน้ารายงานผู้เล่น — T-2402 🔒 · T-2406)

> วันที่ 2026-12-07 มาจากสภาพแวดล้อมของ session — **ผู้ใช้ยังไม่ได้ยืนยัน** · ค่าลับ/โฮสต์จริงเป็น `changeme` เสมอ · ไม่มีค่าลับใดถูกพิมพ์ในเอกสารนี้ · `ADMIN_KEY` ที่ใช้ทุกคำสั่งเป็นค่าสุ่มชั่วคราวจาก env var ของ shell (ไม่ใช่คีย์จริง ไม่ถูกเขียนลงไฟล์/ล็อก)

**Verify mode: FULL** (รอบเดียวของงานรายงาน ตามกติกาผู้ใช้ "QA once per phase") · ขอบเขต = T-2402 🔒 (หน้า `/admin` → รายงานผู้เล่น + ปิด/เปิดบัญชี + `reportRepository.list` ตาม MD-13) · T-2406 (เทสต์) · **ไม่รวม**: งานที่ verified แล้วของเฟส 24 (T-2410 · T-2411 · T-2404 · T-2408 · T-2412) นอกจากที่ไฟล์ร่วมกระทบ · การให้ระดับความปลอดภัย (ของ `security` — `security.md` รอบ 2026-12-07 บันทึกด่าน 🔒 T-2402 + MD-13 ผ่าน ไม่มี Critical/Important · QA ไม่ทำซ้ำ)
**effort**: อ่านโค้ดจริงทั้งไฟล์ `reports.js` · `reportRepository.js` · `reportController.js` · `reportRoutes.js` · `reportValidator.js` · `sessionRevocation.js` · `api.js` · `dom.js` · `ui.js` · diff `admin.js` · `index.html` · `admin.css` · เทสต์ `admin-reports.test.js` ทั้งไฟล์ · ส่วน [3d] ของ `admin-page.test.js` · diff `run.js` · เทียบ F-12 · MD-3/6/7/8/10/12/13 · TP-2406 · UX-42…46 · Data Model §2.8 (`player_reports`) กับ `0001_baseline.sql` · รัน mutation และ**ขับหน้าในเบราว์เซอร์จริงกับ server จริง**เอง
**deterministic_gate**: orchestrator ไม่ได้ส่งผลแบบมีโครงสร้างมา → QA รันสวีปกลไกเต็มชุดเอง (ตารางด้านล่าง) · ไม่มีการข้ามด่านใด · **สวีปไม่เขียว: `security_scan` FAIL (#85)** — ตามกติกา ความล้มของด่านกลไกต้องส่งกลับก่อน จึงตัดสิน T-2406 เป็น ⚠️ แต่ยังตรวจเชิงฟังก์ชันครบทุกงานในรอบนี้ เพื่อไม่ให้ต้องเปิด FULL ซ้ำ

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `node .claude/scripts/static-analysis-gate.js` | ❌ **FAIL** — lint ok · typecheck ok · build ok · test ok · dependency_scan ok · format ข้าม (โปรไฟล์ไม่มีคำสั่ง) · **`security_scan` FAIL: `tests\admin-reports.test.js:17` — hardcoded fallback secret (JWT/session)** → **#85** · `security_scan` ไม่ใช่การรับรองความปลอดภัย |
| `npm test` (ตัวรันตั้ง `full`) · `RELEASE_MODE=beta npm test` | ✅ 14/14 รอบ · ✅ 14/14 รอบ · `admin-page` **114/114** (`beta` ก็ 114/114) · `route-modes` 13/13 |
| mobile: `npm run lint -w mobile` · `typecheck -w mobile` · `npm test -w mobile` | ✅ exit 0 · ✅ exit 0 · ✅ 31 ชุด **394/394** (ไม่มีไฟล์ mobile เปลี่ยน) |
| `npm run test:db` เต็มชุด — **cluster ชั่วคราว PG 17 port 54372** (initdb trust · `fsync=off` · ฐาน `fbs_qa2402` · `db:migrate` 0001→0002→0003 + `db:seed` บนฐานชั่วคราวเท่านั้น · `MIGTEST_ADMIN_URL` ชี้ cluster เดียวกัน) | ⚠️ **40/41 รอบ (37 ชุด)** — ล้มเฉพาะ `migrate.test.js` **243/244** (ไฟล์ legacy CRLF · **#82** เดิม ไม่เกี่ยวงานนี้) · **`admin-reports` 45/45 `full` + 45/45 `beta`** · `admin-page` 114/114 · ที่เหลือเขียวทั้งหมด (รวม `moderation` · `auth-bearer` · `admin-content` · `admin-stats` · `admin-content-data` ทั้งสองโหมด) · **หยุดและลบ cluster แล้ว** (ยืนยัน: port 54372 ECONNREFUSED · โฟลเดอร์ข้อมูลถูกลบ) |
| `node .claude/scripts/check-schema-contract.js` | ไม่มี `schema.prisma` (สแตกนี้ใช้ SQL migration) → ไม่มีอะไรให้เทียบ · เทียบ Data Model ด้วยมือ: **ไม่มี DDL ใหม่** (`git status` ไม่มี `server/src/db/migrations/**`) ตรง MD-13 "ไม่มีการเปลี่ยน schema" · คอลัมน์ที่ `list` อ่าน (`player_reports.*` · `users.public_name/is_active/account_kind`) มีจริงใน 0001/0002 · ตัวนับใช้ `reported_user_id` ซึ่งมี `player_reports_reported_idx` (เงื่อนไขของ T-2402) · FK `reported_user_id … ON DELETE SET NULL` → บัญชีถูกลบ = แถวกลายเป็น "ไม่มีบัญชี" (เทสต์ [4] ยืนยัน null) |
| ฐาน dev | **ไม่ถูกแตะเลย** — `DATABASE_URL` ชี้ 127.0.0.1:54372 ทุกคำสั่ง · สคริปต์ seed/preload ของ QA ปฏิเสธถ้าไม่ใช่ port นี้ |

### Mutation (preload ห่อ `pool.query` / `sessionRevocation.setAccountActive` หลังโหลด — ไม่มีไฟล์ในรีโปถูกแก้ · รัน `admin-reports.test.js` ใน `beta`)

| # | การเจาะ | ผล |
|---|---|---|
| CONTROL | ไม่แก้อะไร | 45/0 |
| M1 | ตัด `CASE WHEN r.reported_user_id IS NULL THEN NULL` (แถวไม่มีบัญชีได้ 0) | ✅ จับได้ 2 ข้อ ([4] null ห้าม 0 · บัญชีถูกลบ) |
| M2 | ผู้รายงานไม่ซ้ำ = `count(*)` | ✅ จับได้ 8 ข้อ |
| M3 | ผู้รายงานไม่ซ้ำ = `count(DISTINCT reporter_user_id)` (ทิ้ง fallback `reporter_pid` ของแถวเก่า) | ✅ จับได้ 1 ข้อ ([2] แถวเก่า) |
| M4 | `reportedAccountKind` = `'member'` เสมอ | ✅ จับได้ 4 ข้อ |
| M5 | ปิดบัญชีด้วย `UPDATE is_active` ตรง ไม่ผ่านฟังก์ชันเดียวของ T-1407 (ไม่ตัด socket) | ✅ จับได้ ([6] socket ไม่หลุด) |

### ขับหน้า `/admin` → รายงานผู้เล่น ใน Edge แบบ headless กับ server จริง (ไม่ใช่ fake API)

server จริง (`node server/src/index.js` · `RELEASE_MODE=beta` · ฐานชั่วคราว 54372 · `ADMIN_KEY` สุ่มชั่วคราว) · seed ผ่าน `authService.loginWithGoogle` + `reportRepository.insert` ตัวจริง: สมาชิก T ถูกรายงาน 4 ครั้งจาก 2 คน (ข้อความหนึ่งเป็น `<img src=x onerror=alert(1)> …\nบรรทัดสอง` · หนึ่งแถว `context_text` NULL · ชื่อตอนรายงานต่างจากชื่อปัจจุบัน) · guest 1 แถว · แถวเก่าไม่มี `reported_user_id`/`reporter_user_id` 1 แถว · สคริปต์ `qa2402/drive.js` ใน scratchpad

| สิ่งที่ตรวจ | ผล |
|---|---|
| เข้าระบบ → คีย์อยู่ที่ไหน | `sessionStorage` = `["adminKey"]` · `localStorage` = `[]` · `document.cookie` = `""` |
| ชื่อฟิลด์ของหน้า vs ของ server จริง | ตรงทุกตัว: `reportedTotal` · `reportedDistinctReporters` · `reportedAccountKind` · `reportedCurrentName` · `reportedIsActive` · `reviewedAt` (list) · `reviewed_at` (review — #86) · `publicName`/`isActive` (setActive) · id เป็นสตริง (`"532"`) — หน้าเทียบ/ต่อ URL ได้ถูก |
| สองตัวเลข + ป้าย | หัวคอลัมน์ "รายงานทั้งหมด (ครั้ง)" · "ผู้รายงานไม่ซ้ำ (คน)" · คำอธิบายใต้หัว · T = **4 ครั้ง / 2 คน** ทุกแถว · guest 1/1 · แผงรายละเอียดตัวใหญ่สองช่องพร้อมหน่วย · ที่ 390px แต่ละช่องมี `data-l` ชื่อคอลัมน์ |
| null ≠ 0 (MD-13) | แถวเก่า: **"นับไม่ได้" ทั้งสองช่อง** (ไม่ใช่ 0) · "ไม่มีบัญชีผูก (รายงานเก่า)" · แผงรายละเอียด**ไม่มีปุ่มปิด/เปิดบัญชี** · ไม่มีป้าย guest/สมาชิก |
| ป้าย guest/สมาชิก ผ่าน API | "guest" / "สมาชิก" (แผง: "สมาชิก (Google / Apple)") มาจาก `reportedAccountKind` จริง |
| ผู้รายงานเป็นรหัสเท่านั้น | "บัญชี #534" · แถวเก่า "pid pid-7fc9…" · ไม่มีชื่อผู้รายงาน |
| ข้อความดิบ (MD-3) | `textContent` ของกล่องหลักฐาน = ค่าดิบตรงตัวอักษร (รวม `\n`) · **`<img>` ในหน้า = 0 ชิ้น** (ไม่ถูกตีความเป็น HTML) · `context_text` NULL → ข้อความกลางข้อเดียว "ไม่มีข้อความ — อาจไม่เคยมี หรือถูกลบเมื่อครบระยะเก็บ" (ตาม MD-13 ไม่ใช่สามกรณีของ UX-43) |
| ปิดบัญชีผ่านหน้า → socket | เชื่อม socket.io ด้วย token ของ T → กด "ปิดบัญชีนี้" → กล่องยืนยัน → "ปิดบัญชี" → **socket หลุดใน 52 ms** · แผงเปลี่ยนเป็น "ปิดอยู่" + ปุ่ม "เปิดบัญชีกลับ" · **ทุกแถวของ T ในรายการขึ้น "บัญชีปิดอยู่"** โดยไม่โหลดใหม่ |
| ถ้อยคำ (MD-6 · R-13 · MD-10) | หัวหน้า "รายงานเป็นบันทึกให้แอดมินตัดสินเอง ระบบไม่ปิดบัญชีหรือลงโทษให้อัตโนมัติ" · กล่องยืนยัน "เป็นการตัดสินของแอดมิน ระบบไม่ได้ปิดให้เอง" · guest: "…ติดตั้งแอปใหม่ จะได้บัญชี guest ใหม่ที่เล่นได้ การปิดจึงไม่กันเครื่องนั้นถาวร" · ไม่มีปุ่ม/ข้อความลงโทษอัตโนมัติ ไม่มีสีตามจำนวนรายงาน |
| บันทึกผลตรวจ | พิมพ์บันทึก → "บันทึกว่าตรวจแล้ว" → แผงปิด · notice "บันทึกผลตรวจรายงาน #300 แล้ว" · รอตรวจ 6 → 5 · แถวนั้นย้ายไป "ตรวจแล้ว" · เปิดดูได้หัว "ตรวจแล้ว · 7 ธ.ค. 04:08" (เวลาไทยจาก `reviewed_at` ของ server) · กด "รีเฟรช" (โหลดจาก server ใหม่) สถานะเดิมอยู่ครบ |
| console ของหน้า | ไม่มี error/exception/CSP violation · มีแค่ 404 ของ `/favicon.ico` (ไม่เกี่ยว) |

### เทียบสัญญา (อ่านโค้ด + หลักฐานด้านบน)

| ข้อ | ผล | หลักฐาน |
|---|---|---|
| F-12 "หน้าแสดงว่าแต่ละคนโดนรายงานกี่ครั้ง" + MD-8 สองตัวเลข | ✅ | `reportRepository.js:28-34` · `reports.js:171-174` · `:265-266` · `:286` · เทสต์ [2] · browser |
| MD-8 นับผู้ไม่ซ้ำด้วย `reporter_user_id` · แถวเก่าใช้ `reporter_pid` · ไม่ลดหลังลบข้อความ | ✅ | `reportRepository.js:32-35` · เทสต์ [2] (รวมลบข้อความ · ตรวจแล้วยังนับ) · M2/M3 ถูกจับ |
| MD-13 `reportedAccountKind` + null ทั้ง 5 ช่องเมื่อไม่มี `reportedUserId` · ไม่นับด้วย `reported_pid` · ปิดไม่ได้ | ✅ | `reportRepository.js:27-34` · `reports.js:29-30,34,131-133` · เทสต์ [4] (รวมบัญชีถูกลบ → FK SET NULL) · M1/M4 ถูกจับ · browser |
| MD-13 ข้อจำกัดที่ผู้ใช้ยอมรับ: ผู้รายงานเป็นรหัส · "ตรวจแล้ว" = `status=all` กรองที่หน้า · 500 แถว ไม่แบ่งหน้า · ข้อความกลางเมื่อ `contextText` null | ✅ | `reports.js:19,36-40,294,280` · ไม่มี `offset`/pager · แถบ "แสดง 500 รายงานล่าสุดเท่านั้น…" เมื่อครบ 500 |
| MD-3 ค่าดิบเห็นเฉพาะหน้านี้ | ✅ | `/api/reports` อยู่หลัง `adminLimiter, requireAdmin` (`reportRoutes.js:9`) · หน้าใส่เป็น text node (`dom.js` · `reports.js:186`) · browser `<img>` = 0 |
| MD-6 ไม่มีผลอัตโนมัติ | ✅ | ไม่มีโค้ดใดผูกจำนวนรายงานกับการปิด · เทสต์ [6] T ถูกรายงาน 8 ครั้งไม่หลุด · [5] รายงานไม่ถูกตรวจเอง · ถ้อยคำ (browser) |
| MD-7 / T-1407 ปิดบัญชีผ่านฟังก์ชันเดียว + ตัด socket ทันที | ✅ | `reportController.js:26-32` → `sessionRevocation.setAccountActive` → `withRevocation` (`token_version+1` · `is_active=false` · `disconnectSockets(true)` หลัง COMMIT) · ไม่มี `UPDATE users SET is_active` ที่อื่นในงานนี้ · เทสต์ [6] · M5 ถูกจับ · browser 52 ms |
| MD-10 รายงานของ guest เห็น/นับ/ปิดได้ · ไม่สัญญาว่ากันถาวร | ✅ | เทสต์ [5][6] · `reports.js:102,144` |
| MA-15 / TP-M23 ข้อ 2–4 (`sessionStorage` · CSP · ไม่มีคีย์ = 401 · Bearer ไม่ผ่าน) | ✅ | `admin-page` 114/114 · `admin-reports` [1] 6 แบบ × 4 เส้น = 401 + ข้อมูล/สถานะ/socket ไม่เปลี่ยนหลังถูกปฏิเสธ · browser storage |
| UX-42…UX-46 | ✅ (ส่วนที่ MD-13 แทน: UX-43 สามกรณีข้อความ → ข้อความกลางข้อเดียว) | ตัวกรอง รอตรวจ (ค่าตั้งต้น)/ตรวจแล้ว/ทั้งหมด · ค้นชื่อ/ห้อง · สถานะว่าง/โหลด/ล้ม/429 (ข้อความ server)/401 → หน้าเข้าระบบ · กล่องยืนยันปิด/เปิด (เปิดกลับขอบน้ำเงิน) · ล้มบอก "ยังไม่ได้ปิดบัญชี" · บันทึก ≤ 500 พร้อมตัวนับ · 404 ใต้ช่อง · ไม่ใช้ `window.prompt` |
| TP-2406 ข้อ 1–4 | ✅ เชิงพฤติกรรม · ⚠️ ด่านกลไก (#85) | ข้อ 1: `admin-reports` [1] + `admin-page` · ข้อ 2: [2] (คนเดียวหลายครั้ง · ลบข้อความ · แถวเก่า pid) · ข้อ 3: [3] 6 รูปแบบตรงตัวอักษรทั้ง API และฐาน · ข้อ 4: [6] · ทั้งสองโหมดผ่าน `run.js` |

### ข้อสังเกตที่ตัดสินแล้ว (ไม่เปิดเป็น issue)

- ถ้อยคำกล่องยืนยันปิดบัญชีพูดถึง "หลุดจากตารางคะแนนและไม่ได้กรอบรางวัลปิดฤดูกาล" แม้ใน `beta` ไม่มีสองอย่างนี้ — เป็นข้อความที่ UX-45 กำหนด และจริงใน `full` · ไม่สัญญาเกินที่ server ทำ → ไม่เปิด
- "นับไม่ได้" ใช้สีเตือน (`.wmsg`) — เป็นสีของ "ไม่มีข้อมูล" ไม่ใช่สีตามจำนวนรายงาน (UX-42 ห้ามอย่างหลัง) → ไม่เปิด
- แถบ "500 รายงานล่าสุด" ขึ้นเมื่อได้ครบ 500 แถวพอดี (อาจไม่มีแถวเก่ากว่าจริง) — ข้อจำกัดที่ผู้ใช้ยอมรับใน MD-13 → ไม่เปิด
- เทสต์จำลองการลบข้อความด้วย `UPDATE … SET context_text = NULL` แทนการรันสคริปต์ purge — เป็นคำสั่งเดียวกับที่ MD-12 กำหนด และสคริปต์มีเทสต์ของตัวเอง (T-1010) → ยอมรับ
- **เหตุการณ์ใน scratchpad**: QA เผลอสั่ง `pg_ctl start` กับโฟลเดอร์ `pgdata` ของ session ก่อนหน้าที่ค้างอยู่ใน scratchpad (ไม่ได้รันอยู่) แล้วหยุดทันทีโดยไม่ได้ต่อหรือเขียนอะไร — จากนั้นสร้าง cluster ของรอบนี้แยกที่ port 54372 · ไม่เกี่ยวกับฐาน dev

## Verification Summary — 2026-12-06 (TARGETED · ตรวจซ้ำหน้าแอดมิน POC — #76 · #83 · T-2408 · T-2412)

> วันที่ 2026-12-06 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน** · ค่าลับ/โฮสต์จริงเป็น `changeme` เสมอ · ไม่มีค่าลับใดถูกพิมพ์ในเอกสารนี้

**Verify mode: TARGETED** (ตามหลักฐานที่ได้รับ: ตรวจเฉพาะ #76 และ #83 หลังรอบ FULL — ไม่ได้ขยายเป็น FULL · ไม่ตรวจซ้ำ T-2410/T-2411/T-2404 นอกจากข้อความ #76) · **effort**: อ่านโค้ดจริงทั้ง `dashboard.js` · `quizMode.js` · `quiz.js` · CSS · เทสต์ใหม่ 2 ไฟล์ทั้งไฟล์ · diff `run.js` · เทียบ `test-plan.md` TP-2408 ข้อ 1–7 / TP-2412 ข้อ 1–6 · รัน mutation เอง
**deterministic_gate**: orchestrator ไม่ได้ส่งผลแบบมีโครงสร้าง → QA รันด่านที่ขอเอง (lint · `npm test` · `npm run test:db`) · ไม่ได้รัน typecheck/mobile/static-analysis-gate ซ้ำ (ไม่มีไฟล์ที่เกี่ยวเปลี่ยนนอกขอบเขตนี้ · รอบ FULL ผ่านแล้ว) · ไม่มีการอ้างว่าเป็นสวีปเต็ม

| ด่าน | ผล |
|---|---|
| `npm run lint` | ✅ exit 0 |
| `npm test` (ไม่มี DB · ตัวรันตั้ง `full`) | ✅ exit 0 — 14 รอบ / 14 ชุด · ข้าม 22 ชุดที่ต้องมี DB |
| `npm run test:db` — **cluster ชั่วคราว PG 17 port 54361** (initdb trust · `fsync=off` · `db:migrate` 0001→0003 + `db:seed` บนฐานชั่วคราวเท่านั้น · `MIGTEST_ADMIN_URL` ชี้ cluster เดียวกัน) | ⚠️ **38/39 รอบ (36 ชุด)** — ล้มเฉพาะ `migrate.test.js` **243/244** (ไฟล์ legacy CRLF · **#82** — ไม่เกี่ยวงานรอบนี้ ตามที่แจ้งไว้) · `admin-page` **95/95** · `route-modes` **13/13** · `auth-bearer` **127/127** · `admin-content` **67/67 full + 67/67 beta** · `admin-stats` **26/26 full + 28/28 beta** · `admin-content-data` **37/37 full + 37/37 beta** · ที่เหลือเขียว · **หยุดและลบ cluster แล้ว** (ยืนยัน: port 54361 ปฏิเสธการเชื่อมต่อ · โฟลเดอร์ข้อมูลถูกลบ) |
| ฐาน dev | **ไม่ถูกแตะเลย** (`DATABASE_URL` ชี้ 127.0.0.1:54361 ทุกคำสั่ง · preload ปฏิเสธถ้าไม่ใช่ port นี้) |
| `node .claude/scripts/check-schema-contract.js` | ไม่รัน — รอบนี้ไม่มีไฟล์ migration/schema เปลี่ยน (`git status` ไม่มี `server/src/db/migrations/**`) |

### #76 — ข้อความ "เนื้อหาพร้อมเล่นไหม" ของทายคำถาม (✅ ปิด)

| ข้อ | ผล | หลักฐาน |
|---|---|---|
| ตรงพฤติกรรมเกมจริง | ✅ | `quizMode.js:20-21` สุ่ม `QUIZ_QUESTION_COUNT` (=8 `constants.js:48`) แล้วโยน `GameError` เฉพาะ `questions.length === 0` · `dashboard.js:140`: `quizActive < 1` → "เริ่มเกมไม่ได้" · มิฉะนั้น `lowQuiz` (`quizActive < 8` · `:121`) → "เริ่มได้ แต่เกมจะมีแค่ N ข้อ (เกมเต็มใช้ 8 ข้อ)" · ≥ 8 → ว่าง · ลำดับกิ่งถูก (0 ไม่หลุดไปกิ่ง "เริ่มได้") |
| สอดคล้องหน้า "ทายคำถาม" | ✅ | `quiz.js:188` "จะเริ่มเกมไม่ได้จนกว่าจะมีอย่างน้อย 1 ข้อ (เกมเต็มใช้ 8 ข้อ)" · สองหน้าไม่ขัดกันแล้ว · แถวแกะดำ (`:141`) ยัง "เริ่มเกมไม่ได้" เฉพาะ < 1 คู่ตามเดิม |
| ไม่ทำเลย์เอาต์ 390px พัง (อ่าน CSS — ไม่ได้เปิดเบราว์เซอร์) | ✅ (อ่านโค้ด) | ข้อความอยู่ใน `<span class="wmsg">` ในเซลล์ "เกมต้องการ" · ≤ 620px ตารางเป็นการ์ดแบบ block (`admin.css:216-221` `.t td{display:block;width:100%}`) และ `.t td{overflow-wrap:anywhere}` (`:96`) → ข้อความไทยยาวไม่มีช่องว่างก็ตัดบรรทัดได้ · `.main{min-width:0}` (`:42`) + คอลัมน์ `minmax(0,1fr)` (`:198`) กันกล่องถูกดันกว้าง · เซลล์ที่ `white-space:nowrap` มีเฉพาะ "เปิดใช้" (`.nw`) · ข้อความยาวขึ้นราว 1 บรรทัด ไม่กระทบ |
| แถบเฉลยกระจุก (#77) | ไม่แตะ — ยังรอผู้ใช้ | `SKEW_SHARE = 0.5` เดิม (`dashboard.js:16,127`) · QA ไม่รับรองเกณฑ์ |
| เทสต์ครอบข้อความนี้ไหม | ไม่ (Info) | ไม่มีเคสใน `admin-page.test.js` ที่ตรวจถ้อยคำ "เริ่มได้ แต่เกมจะมีแค่" · ตรรกะอ่านแล้วถูกและเรียบง่าย — ไม่เปิดเป็นประเด็นแยก |

### #83 — เทสต์ T-2412 · T-2408 (✅ ปิด)

| AC (test-plan.md) | เคสในรีโปที่ครอบ | ผล |
|---|---|---|
| TP-2412 ข้อ 1 (ไม่มีคีย์/คีย์ผิด/Bearer สมาชิก+**guest** → ปฏิเสธ · คีย์ถูก → ตอบ) | `admin-stats` [1] 8 เคส (stats + content-summary × 4 แบบ) + เคสคีย์ถูก/ไม่ผสมสองระบบ | ✅ |
| ข้อ 2 (เรียกหลายครั้งไม่เขียนอะไร) | `admin-stats` [3]: fingerprint ทุกตาราง `public` (จำนวนแถว + md5 เนื้อหา) ก่อน/หลัง stats ×5 (days ต่างกัน) + content-summary ×3 + คำขอผิดรูป · **มีตัวควบคุม** (เพิ่มแถวแล้วตัวตรวจเห็น) กันตัวตรวจที่ผ่านเสมอ | ✅ |
| ข้อ 3 (`beta`: เล่นจบหลายเกมไม่มีแถว `season_game_results`/`player_season_stats` ใหม่ · dashboard ไม่พึ่งแถวเหล่านั้น) | `admin-stats` [6] (เฉพาะ `beta`): `persistOutcome` จริงของ quiz ×2 + whoami ×2 บน Room ที่มี `userId` สมาชิก → ตารางสถิติเท่าเดิม · `games.total`/`today` +4 จากตาราง `games` | ✅ (ระดับ `persistOutcome` ตรง ไม่ผ่าน socket — เหมือน #75 · แกะดำผ่าน socket อยู่ใน `release-mode.test.js`) |
| ข้อ 4 [R] ไม่มี schema/สถิติใหม่ | ไม่มี migration เปลี่ยน (`git status`) · `statsRepository` อ่านตารางเดิม | ✅ (รอบ FULL) |
| ข้อ 5 (ทั้งสองโหมด) | `run.js` ประกาศ `modes: ['full','beta']` ให้ `admin-content` · `admin-stats` · `admin-content-data` → `test:db` รัน **39 รอบ** (36 ชุด) ยืนยันว่ารันทั้งสองโหมดจริง · ตั้ง `RELEASE_MODE` จากภายนอก = รันโหมดเดียว (ตั้งใจ) | ✅ |
| ข้อ 6 [D] (หน้า: text node · `sessionStorage`) | `admin-page` 95/95 | ✅ (ไม่เปลี่ยน) |
| เคสตัวเลข (Q-33 · AS-2) | `admin-stats` [2]: ข้อมูลเวลาคงที่ 00:00:00 / 06:59:59 / 23:59:59 ไทย **คำนวณวันคาดหวังใน JS ด้วย +07:00 ตายตัว ไม่ใช้นิพจน์ SQL เดียวกับโค้ด** · เทียบ "ส่วนต่างจากก่อนใส่ข้อมูล" (ไม่ผูกกับแถวเดิมของฐาน) · guest/สมาชิก/ปิด/ถูกรวม (ปิดและเปิด) · ห้องซ้ำนับเดียว · `[5]` ห้องจริงผ่าน socket 3 โหมด + ผู้เข้าร่วม + หลุด · `[4]` รูป response (ไม่มี DAU/แยกโหมด/รายคน) | ✅ |
| TP-2408 ข้อ 1 (ทุกเส้น ทุก method · Bearer สมาชิก+guest · ข้อมูลไม่เปลี่ยน · ทั้งสองโหมด) | `admin-content-data` [1]: วนเส้นจาก router จริง (`listRoutes` · ≥ 16 เส้น · ครบ GET/POST/PUT/DELETE ทั้ง 3 กลุ่ม) × Bearer 2 แบบ ด้วย **body ที่ถูกต้อง** (ถ้าด่านพลาดจะสำเร็จจริง) → 401 ทุกคำขอ + fingerprint 3 ตารางเท่าเดิม + ตัวควบคุม | ✅ |
| TP-2408 ข้อ 3 (อักขระ HTML) | `admin-content-data` [2] ฝั่ง API: `<img onerror>` · `<script>` · `&` · `"` · `&amp;` ไป-กลับตรงตัวอักษรทั้ง entity/คำถาม/คู่/meta + `application/json` + `nosniff` · ฝั่งหน้า = อ่านซอร์ส/vm (`admin-page`) | ✅ ส่วน API · **ส่วนแสดงใน DOM จริงยังไม่รัน** (Unverified #65 เดิม) |
| TP-2408 ข้อ 6 (แก้แล้วเกมถัดไปใช้ค่าใหม่ ทั้ง 3 โหมด) | `admin-content-data` [3]: ใครคือใคร — `whoamiMode.startRound` จริงแจกชื่อ/ระดับที่แก้ · ปิด/ลบ/เปิดกลับ · ทายคำถาม — `quizMode.startRound` จริงแจกข้อที่แก้ (ข้อความ/ตัวเลือก/เฉลย) · bulk · แกะดำ — `findRandomPair` (ฟังก์ชันที่ `startRound` เรียก) เพิ่ม/แก้ชื่อ/ปิดคู่/ปิด entity/ลบ | ✅ ระดับ `startRound`/ตัวสุ่ม · ท่อน "เกมที่กำลังเล่นอยู่ไม่พัง" ไม่มีเคส → #84 · Unverified #67 |

**ข้อสังเกตเรื่องความน่าเชื่อถือของเทสต์**: `admin-content.test.js:64-65` แก้เป็นเทียบวันด้วย JS ล้วน (UTC+7) ยอมรับทั้งก่อน/หลังเรียก (กันรอยต่อเที่ยงคืน) · `:88` ยืนยัน `live.rooms = {0,0,0,{}}` และ `playersInRooms = 0` ตอนยังไม่มีห้อง (โพรเซสเดียวกัน) — ไม่ใช่เคสพิสูจน์ตัวเองแล้ว · ข้อมูลทดสอบขึ้นต้น `qa-ast-`/`qa-cnt-` + สุ่ม และล้างตัวเอง (มี `[cleanup]` นับแถวค้าง = 0) · `admin-content-data` แยกโพรเซสจาก `admin-content` โดยเจตนาเพราะ `adminLimiter` นับ 401 ต่อ IP (อ่านแล้วสมเหตุผล)

### Mutation (preload ห่อ `pool.query` / `liveStats.snapshot` หลังโหลด — ไม่มีไฟล์ในรีโปถูกแก้ · สคริปต์อยู่ใน scratchpad นอกรีโป)

| # | การเจาะ | `admin-stats` full | `admin-stats` beta | `admin-content` |
|---|---|---|---|---|
| CONTROL | preload ไม่แก้อะไร | 26/0 | — | 67/0 |
| M-TZ | ตัดวันด้วย `UTC` แทน `Asia/Bangkok` (ทุกคิวรีที่มี `AT TIME ZONE`) | ✅ **จับได้ 4 ข้อ** (newAccountsPerDay · gamesPerDay · accounts · games) | ✅ จับได้ 4 ข้อ | รอด (67/0 · คาดไว้ — เคสข้ามเที่ยงคืนอยู่ใน `admin-stats`) |
| M-MERGED | ไม่กรอง `merged_into_user_id IS NULL` (เฉพาะคิวรีสถิติ) | ✅ **จับได้ 2 ข้อ** (newAccountsPerDay · accounts) | ✅ จับได้ 2 ข้อ | รอด (67/0 — ฐานชั่วคราวไม่มีบัญชีที่ถูกรวม) |
| M-PLAYERS | `playersInRooms` = 0 เสมอ | ✅ **จับได้ 3 ข้อ** (+3 · +4 · กลับ +3) | ✅ จับได้ 3 ข้อ | รอด (67/0 — ตรวจแค่ 0 ตอนไม่มีห้อง) |

→ ทั้ง 3 mutation ที่รอดในรอบ FULL ตอนนี้ถูกจับโดยเทสต์ในรีโป ทั้ง `full` และ `beta` · `hits` ของ preload > 0 ทุกตัว (mutation ถูกใช้จริง: tz 64/20 · merged 32/10 · players 16/5 ครั้งใน stats/content) · `MUT=none` (CONTROL) ผ่านเท่าเดิม · **mutation ที่ไม่ได้ลอง**: `inGame` = 0 · cache ในตัวสุ่ม (TP-2408 ข้อ 6) · DAU ใน response

### ข้อสังเกตของ `backend-engineer` ที่ QA ตัดสิน (3 ข้อ)

| ข้อสังเกต | ตัดสิน | เหตุผล |
|---|---|---|
| เลือกคู่แกะดำใช้การสุ่มซ้ำ (≈ e^-8 ผ่านพลาดเมื่อโค้ดพัง) | **รับได้** (บันทึก Info #84) | ใช้ได้จริงเมื่อ N ≲ 175 คู่ · งบถูกสเกลตามขนาดคลังแต่มีเพดาน 1500/3000 ครั้ง → คลังหลักพันคู่จะอ่อนลงและอาจ flake · ตรงกับธรรมชาติของ `findRandomPair` (คืนคู่เดียวแบบสุ่ม ไม่มีทางตรวจแบบแน่นอนโดยไม่แก้โค้ดแอป) · แกนของ T-2412 (ตัวเลข) ไม่ได้ใช้การสุ่ม |
| ไม่ยืนยัน `inGame` > 0 | **รับได้** (#84 ข้อ ก) | ยืนยัน lobby/total/byMode + `inGame` ไม่ขยับ · `inGame` เป็นกิ่ง `else` เดียวกันของ `lobby` (`liveStats.js:25-26`) · ต้องเล่นเกมจริงผ่าน socket จึงจะยืนยัน — อยู่ในงาน T-2603 บนเครื่องจริง · AC ของ TP-2412 ไม่ได้ระบุ |
| รอจนพ้นนาทีสุดท้ายก่อนเที่ยงคืนไทย (รอ ≤ ~62 วิ) | **รับได้** | ป้องกันวันคาดหวังขยับระหว่างรัน (ถูกต้องกว่าปล่อยให้แดงเทียม) · เกิดวันละ ≤ 1 นาทีต่อ 1 ชุด × 2 โหมด · CI ที่รันในช่วง 23:59 ไทยจะช้าลงเท่านั้น ไม่ล้ม |


## Verification Summary — 2026-12-06 (FULL · หน้าแอดมิน POC — T-2410 · T-2411 · T-2404 🔒 · T-2408 · T-2412)

> วันที่ 2026-12-06 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน** · ค่าลับ/โฮสต์จริงเป็น `changeme` เสมอ · ไม่มีค่าลับใดถูกพิมพ์ในเอกสารนี้

**Verify mode: FULL** (รอบเดียวของเฟสนี้ตามกติกาผู้ใช้ "QA once per phase") · ขอบเขต = T-2410 (API) · T-2411 (หน้าภาพรวม) · T-2404 🔒 (หน้าจัดการคลังคำ/คู่คำ/คำถาม + API แอดมินที่ขยาย) · T-2408 · T-2412 (เทสต์) · **ไม่รวม** T-2402 (หน้ารายงาน — ผู้ใช้เลื่อน) · T-2407 (Heads Up — หลัง MVP) · การแก้ `adminLimiter` (ของ `security`)
**effort**: อ่านโค้ดจริงทุกไฟล์ใน manifest เทียบ `design.md` §3.18 AS-1…AS-6 · MA-11 · MA-15 · RM-3/RM-4 · `requirement.md` Q-33 · Q-28 (ก) · `plan.md` แถวงาน · `test-plan.md` TP-2408 · TP-2412 · ร่าง UX-37…UX-41 + สัญญา API ของ backend · Data Model อ่านเทียบ — **ไม่มีไฟล์ migration ใหม่/แก้** (`git status` ไม่มี `server/src/db/migrations/**`) ตรงกับ AS "ไม่มี schema ใหม่"
**deterministic_gate**: orchestrator ไม่ได้ส่งผลแบบมีโครงสร้างมา → QA รันสวีปกลไกเต็มชุดเอง (ตารางด้านล่าง) · ไม่มีการข้ามด่านใด

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `node .claude/scripts/static-analysis-gate.js` | ✅ **PASS** — lint · typecheck · build · test · `security_scan` · `dependency_scan` ok · format ข้าม (โปรไฟล์ไม่มีคำสั่ง) · `security_scan` ไม่ใช่การรับรองความปลอดภัย |
| `npm run lint` · `npm run typecheck` | ✅ exit 0 · exit 0 |
| `npm test` (ตัวรันตั้ง `full` ตาม RM-12) · `RELEASE_MODE=beta npm test` | ✅ 14/14 · ✅ 14/14 (ข้าม 20 ชุดที่ต้องมี DB) · `admin-page` **95/95** · `route-modes` **13/13** (full 42→**51** เส้น รวม `/admin/*` และเส้นใหม่ของคลังคำ) |
| mobile: `npm run lint -w mobile` · `typecheck -w mobile` · `npm test -w mobile` | ✅ exit 0 · ✅ exit 0 · ✅ 31 ชุด **394/394** (ไม่มีไฟล์ mobile เปลี่ยนในรอบนี้) |
| `npm run test:db` เต็มชุด — **cluster ชั่วคราว PG 17 port 54361** (initdb trust · `fsync=off` · `db:migrate` 0001→0002→0003 + `db:seed` บนฐานชั่วคราวเท่านั้น · `MIGTEST_ADMIN_URL` ชี้ cluster เดียวกัน · ค่าตั้งต้น `full`) | ⚠️ **33/34 ชุด** — `admin-content` **67/67** · `auth-bearer` **127/127** (เส้นแอดมินทุกเส้นรวม `/admin/*`: ไม่มีคีย์ · Bearer สมาชิก · คีย์ผิด → 401) · `release-mode` 60/60 · `moderation` 91/91 · `guest-account` 53/53 · ที่เหลือเขียวหมด · **`migrate.test.js` 243/244** — ข้อ "ไฟล์ใน legacy/ sha256 เท่ากับก่อนย้าย" ล้มเพราะไฟล์ legacy 8 ไฟล์เป็น CRLF บนดิสก์หลัง checkout (ไม่เกี่ยวงานรอบนี้ — **#82**) · **หยุดและลบ cluster แล้ว** |
| `RELEASE_MODE=beta node tests/admin-content.test.js` (cluster ชั่วคราวเดียวกัน) | ✅ **67/67** — ทุกเส้นของงานนี้ทำงานใน `beta` (TP-2412 ข้อ 5 · TP-2408 ข้อ 1) |
| `node .claude/scripts/check-schema-contract.js` | ไม่มี `schema.prisma` (สแตกนี้ใช้ SQL migration) → ไม่มีอะไรให้เทียบ · เทียบ Data Model ด้วยมือ: ไม่มี DDL ใหม่ · `statsRepository` อ่านเฉพาะ `users` · `games` · `entities` · `entity_pairs` · `quiz_questions` (คอลัมน์ที่มีอยู่จริงใน 0001/0002) |
| ฐาน dev | **ไม่ถูกแตะเลย** (ไม่ต่อ ไม่อ่าน ไม่เขียน) |

### Probe ของ QA (สคริปต์ใน scratchpad นอกรีโป · ฐานชั่วคราวเท่านั้น — สคริปต์ปฏิเสธถ้า `DATABASE_URL` ไม่ใช่ port 54361) — **23/23 ผ่านทั้ง `beta` และ `full`**

| กลุ่ม | สิ่งที่พิสูจน์ (เคสที่เทสต์ในรีโปไม่มี — #83) |
|---|---|
| [A] ไม่เขียน (AS-1 "อ่านอย่างเดียว" · AS-5 · TP-2412 ข้อ 2–3) | เรียก stats + content-summary 10 ครั้ง → จำนวนแถวทุกตารางเท่าเดิม · ตัวนับ ins/upd/del ของ `pg_stat_user_tables` เท่าเดิม · `season_game_results`/`player_season_stats` ไม่เปลี่ยน |
| [B] วันปฏิทิน Asia/Bangkok + นิยามบัญชี (AS-2 ข้อ 4–6) | บัญชี/เกมที่ 23:59:59 ไทย → เมื่อวาน · 00:00:00 ไทย → วันนี้ · `newToday` นับเฉพาะของวันนี้ · guest/สมาชิกแยกถูก · บัญชีปิดนับรวมใน `total` และขึ้นใน `deactivated` · บัญชีที่ถูกรวม (`merged_into_user_id`) หายจาก `total`/`guests`/รายวัน · 2 เกมจาก 2 ห้อง = `rooms` 2 |
| [C] ตัวเลข "ตอนนี้" กับห้องจริงผ่าน socket (AS-2 ข้อ 1–3 · AS-5) | บัญชีเดียว 2 socket → `onlineSockets` +2 · `onlineAccounts` +1 · `createRoom` โหมด quiz → `rooms.total` +1 · `lobby` +1 · `byMode.quiz` +1 · `playersInRooms` +1 |
| [D] รูปของ response (AS-3 · AS-4) | คีย์บนสุดตรงสัญญาเป๊ะ · แถวรายวันมีแค่ `{day,members,guests}` / `{day,games,rooms}` · `games` มีแค่ `{total,today}` · ไม่มีคีย์แบบ DAU · ไม่มีรหัสห้อง/id/ชื่อ/อีเมลของผู้เล่น · `timezone = Asia/Bangkok` |
| [E] แก้ข้อมูลแล้วเกมถัดไปใช้ค่าใหม่ (TP-2408 ข้อ 6 — ระดับ repository) | เพิ่ม/ลบคำถามผ่าน API → `findRandomMany` ของ quiz ได้/ไม่ได้ข้อนั้นทันที · เพิ่ม entity 2 ตัว → whoami สุ่มได้สองตัวนั้น · คู่ใหม่ถูกสุ่ม · ปิดคู่/ปิดคำผ่าน API → ไม่ถูกสุ่ม · ไม่มีแคช ไม่ต้องรีสตาร์ต (`startRound` ของทั้ง 3 โหมดเรียกฟังก์ชันเหล่านี้ทุกเกม — อ่านโค้ด) |

### Mutation (preload `Module._load` ห่อ `pool.query` / `liveStats.snapshot` หลังโหลด — ไม่มีไฟล์ในรีโปถูกแก้)

| # | การเจาะ | `admin-content.test.js` | probe ของ QA |
|---|---|---|---|
| CONTROL | preload ไม่แก้อะไร | 67/0 | 23/0 |
| M-TZ | ตัดวันด้วย `UTC` แทน `Asia/Bangkok` ในคิวรีสถิติ | **รอด** (67/0) | ✅ จับได้ 4 ข้อ ([B]) |
| M-MERGED | ไม่กรอง `merged_into_user_id IS NULL` | **รอด** (67/0) | ✅ จับได้ ([B] merged) |
| M-PLAYERS | `playersInRooms` = 0 เสมอ | **รอด** (67/0) | ✅ จับได้ ([C]) |

→ โค้ดถูกตามสัญญา (probe ผ่าน) แต่ **เทสต์ในรีโปจับนิยามตัวเลข 3 ข้อนี้ไม่ได้** = ช่องของ T-2412 (#83)

### เทียบสัญญา (อ่านโค้ด + หลักฐานด้านบน)

| ข้อ | ผล | หลักฐาน |
|---|---|---|
| AS-1 เส้น · ด่าน · ทั้งสองโหมด · `days` 1–365 | ✅ | `adminStatsRoutes.js:9-11` `router.use(adminLimiter, requireAdmin)` · เมานต์ไม่ขึ้นกับ `features` (`routes/index.js:39`) · `parseDays` (`adminStatsController.js:27-33`) ตัวเลขล้วน 1–365 ไม่ส่ง = 30 · `0/366/abc/-1/1.5` → 400 (เทสต์) · `route-modes` ทั้ง `beta`/`full` |
| AS-2 หกตัวเลข → ฟิลด์ | ✅ | `statsRepository.js` · `liveStats.js` · probe [B][C] · `metrics` คำนิยามไทยครบทุกฟิลด์ (`adminStatsController.js:11-25`) |
| AS-3 ไม่มี DAU · ไม่แยกเกมตามโหมด | ✅ | probe [D] · หน้า: `dashboard.js:98` เขียน "ยังแยกโหมดไม่ได้" · `admin-page` [3b] กันคำว่า DAU/"คนที่เล่นจริง" |
| AS-4 ตัวเลขรวมเท่านั้น | ✅ | probe [D] · คิวรีทุกตัวเป็น `count(*)` |
| AS-5 แหล่งข้อมูล · `live: null` | ✅ | `liveStats.js:40-56` คืน `null` เมื่อไม่มี realtime · หน้าแยก "ยังแสดงไม่ได้" (`dashboard.js:54`) · `realtime/index.js:39` ลงทะเบียน/ถอดเมื่อ http ปิด |
| AS-6 / Q-28 (ก) | ✅ | ไม่มีการเขียนเพื่อ dashboard (probe [A]) · dashboard ไม่อ่าน `season_game_results`/`player_season_stats` · ใช้ `games` ตามที่ SA ตีความ (#71 ตอบแล้ว) |
| Q-33 (6 ตัวเลข) + ส่วนต่างที่ผู้ใช้อนุมัติ | ✅ | ภาพรวมแสดงครบ 6 (`dashboard.js:52-102`) ตัวเลขประกอบเป็นของฟิลด์เดียวกัน (`onlineSockets` · `deactivated` · `newToday` · รวม 7 วัน · `games.total`) · ไม่มี DAU/เกมแยกโหมด · ส่วน "เนื้อหาพร้อมเล่นไหม" มาจากร่าง UX-40 (ไม่ใช่ตัวเลขผู้เล่น) · **แถบเฉลยกระจุกเป็นเกณฑ์ที่ engineer ตั้งเอง → #77** |
| MA-11 | ✅ | `requireAdmin` ไม่อ่าน `Authorization` เลย (`requireAdmin.js:8-16`) · `auth-bearer` 127/127 · `route-modes` (Bearer → 401 ทุกเส้นแอดมินทั้งสองโหมด) · Bearer ของ guest ไม่ได้ทดสอบตรง แต่ด่านไม่ดู Bearer ทุกชนิด (อ่านโค้ด — #83) |
| MA-15 (static แยก `client/` · CSP · `sessionStorage`) | ✅ | `admin-page` 95/95 (ทุกไฟล์ที่ index อ้างเสิร์ฟได้ · ไม่มีไฟล์กำพร้า · CSP ไม่ถูกลด · คีย์ใน `sessionStorage` · `localStorage` ใช้เฉพาะ `theme.js` เก็บชื่อธีม · ไม่มี `innerHTML`/inline style/handler) · `dom.js` ใส่ข้อความด้วย text node เท่านั้น · ความสูงแท่งกราฟตั้งผ่าน CSSOM (`dashboard.js:40,74-75` — CSP `style-src 'self'` ไม่บล็อก CSSOM) |
| RM-3 / RM-4 | ✅ | `/api/headsup/*` (รวม admin) ไม่เมานต์ใน `beta` (`route-modes` 404 ทุกแบบคำขอ) · หน้าไม่มีเมนู Heads Up (`index.html:40-46` · `admin-page` [3b]) · คลังคำ 3 โหมดเปิดทั้งสองโหมด |
| T-2404 "ไม่มีเส้น → ส่ง SA ห้ามออกแบบเอง" | ✅ | ไม่มี bulk ของคู่ → ไม่มีปุ่ม (`pairs.js:2` · `admin-page` กัน `/bulk` ใน `pairs.js`) · ตัวกรองระดับคู่/"ไม่มีหมวด" ไม่มีเส้น → ทำฝั่งหน้า/ไม่ทำ (#78 #79) — ไม่มีเส้นใหม่นอกสัญญา |
| ระดับคู่คำ (ส่วนต่างที่อนุมัติ) | ✅ | `ui.js:173` ยากถ้าคำใดยาก ไม่งั้นง่าย = เงื่อนไขเดียวกับ `findRandomPair('ยาก')` (`entityPairRepository.js:53`) · เทสต์ vm ใน `admin-page` [3c] |
| ชื่อเมนู "คลังคำ" | ✅ | `index.html:45` · `admin.js:23` · `admin-page` กัน "ตัวตน / คำ" |

## Verified File Manifest

อ่านจริงทุกไฟล์ · ไม่มีไฟล์แอป/เทสต์ถูกแก้โดย QA (สคริปต์ probe/mutation อยู่ใน scratchpad):
- **รอบ FULL 2026-12-07 (T-2402 · T-2406)**: `server/src/db/repositories/reportRepository.js` · `server/admin/reports.js` (ใหม่) · `server/admin/index.html` · `server/admin/admin.js` · `server/admin/admin.css` · `tests/admin-reports.test.js` (ใหม่) · `tests/run.js` · `tests/admin-page.test.js` ([3d]) — และอ่านประกอบ (ไม่เปลี่ยนในรอบนี้): `server/src/api/controllers/reportController.js` · `routes/reportRoutes.js` · `validators/reportValidator.js` · `server/src/auth/sessionRevocation.js` · `server/admin/api.js` · `dom.js` · `ui.js` · `server/src/db/migrations/0001_baseline.sql` (`player_reports`) · `0002_mobile_app.sql` (`users.account_kind`) · `server/src/realtime/handlers/reportHandlers.js` · `.claude/scripts/static-analysis-gate.js` (กฎที่ #85 ชน)
- **API (T-2410 · T-2404)**: `server/src/api/controllers/adminStatsController.js` (ใหม่) · `server/src/api/routes/adminStatsRoutes.js` (ใหม่) · `server/src/db/repositories/statsRepository.js` (ใหม่) · `server/src/admin/liveStats.js` (ใหม่) · `server/src/db/like.js` (ใหม่) · `server/src/realtime/index.js` · `server/src/api/routes/index.js` · `entityRoutes.js` · `entityPairRoutes.js` · `quizQuestionRoutes.js` · `entityController.js` · `entityPairController.js` · `quizQuestionController.js` · `validators/common.js` · `entityValidator.js` · `quizQuestionValidator.js` · `entityRepository.js` · `entityPairRepository.js` · `quizQuestionRepository.js` · อ่านประกอบ: `requireAdmin.js` · `errorHandler.js` · `asyncHandler.js` · `adminPage.js` · `game/modes/{blacksheep,quiz,whoami}Mode.js` · `gameRepository.js` · `game/Room.js` · `RoomManager.js` · `db/enums.js` · migration 0001–0003 (FK ของคลังคำ)
- **หน้า (T-2411 · T-2404)**: `server/admin/index.html` · `admin.css` · `admin.js` · `api.js` · `dom.js` · `theme.js` · `ui.js` · `list.js` · `bulk.js` · `dashboard.js` · `quiz.js` · `entities.js` · `pairs.js`
- **เทสต์ (T-2408 · T-2412)**: `tests/admin-content.test.js` (ใหม่) · `tests/admin-page.test.js` · `tests/auth-bearer.test.js` · `tests/route-modes.test.js` · `tests/run.js`
- **รอบ TARGETED (2026-12-06)**: `server/admin/dashboard.js` · `server/admin/quiz.js` · `server/admin/admin.css` · `server/src/game/modes/quizMode.js` · `server/src/game/constants.js` · `server/src/admin/liveStats.js` · `tests/admin-stats.test.js` (ใหม่) · `tests/admin-content-data.test.js` (ใหม่) · `tests/admin-content.test.js` · `tests/run.js` · `test-plan.md` (Knowledge · อ่านอย่างเดียว) TP-2408 · TP-2412 — อ่านจริง · ไม่มีไฟล์แอป/เทสต์ถูกแก้โดย QA
- **นอกขอบเขต (ของ `security`)**: `server/src/api/middlewares/rateLimiters.js` — อ่านเพื่อเข้าใจผลต่อเทสต์เท่านั้น ไม่ได้ตัดสิน

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| **T-2402** 🔒 (FULL 2026-12-07) | ✅ Verified · **🔒 คงไว้** (ปลดโดย `security` เท่านั้น — `security.md` 2026-12-07 บันทึกว่าด่านผ่าน) | สองตัวเลขแยกกันพร้อมหน่วย/คำอธิบาย · null → "นับไม่ได้" ไม่ใช่ 0 · ป้าย guest/สมาชิกจาก `reportedAccountKind` · ผู้รายงานเป็นรหัส · ค่าดิบเป็น text node · ข้อความกลางเมื่อ `contextText` null (MD-13) · ปิดบัญชีผ่าน `sessionRevocation.setAccountActive` (T-1407) และ**ขับในเบราว์เซอร์กับ server จริงแล้ว socket หลุดใน 52 ms** · ทุกแถวของบัญชีอัปเดตจากคำตอบ server · ไม่มีปุ่ม/ถ้อยคำลงโทษอัตโนมัติ · guest ไม่สัญญากันถาวร · ชื่อฟิลด์ตรง repository/controller จริงทุกตัว (`reviewed_at` ของ review รับได้ — #86 Info) · `admin-page` 114/114 · `reportRepository.list` ตรง MD-13 (เทสต์ [4] + M1/M4) |
| **T-2406** (FULL 2026-12-07) | ⚠️ Partial — **บล็อกเดียว #85** (`security_scan` แดงที่ `tests/admin-reports.test.js:17`) | เชิงพฤติกรรมครบ TP-2406 ข้อ 1–4: `admin-reports` **45/45 `full` + 45/45 `beta`** ผ่าน `run.js` · mutation **5/5 ถูกจับ** (null→0 · distinct=count(*) · ทิ้ง pid fallback · kind คงที่ · ปิดบัญชีไม่ผ่าน T-1407) · ข้อ 1 ฝั่งหน้า (`localStorage`/cookie/CSP) อยู่ใน `admin-page` · ช่องเล็ก: ไม่ assert รูป response ของ review (#86) · แก้ #85 แล้ว TARGETED = verified ได้ |
| **T-2406** (TARGETED 2026-12-07) | ✅ Verified (TARGETED) | #85 แก้แล้ว: `tests/admin-reports.test.js:17` = `process.env.JWT_SECRET = 'changeme'.repeat(5);` (ไม่มี fallback) · `static-analysis-gate.js` **PASS** (lint · typecheck · build · test · `security_scan` · `dependency_scan` ok · format ข้าม) · `admin-reports` **45/45 `full` + 45/45 `beta`** บน PG17 ชั่วคราว · พฤติกรรม TP-2406 ข้อ 1–4 ตามรอบ FULL ไม่เปลี่ยน |
| **T-2410** | ✅ Verified | `GET /api/admin/stats` ตรง AS-1…AS-6 ครบ (ตารางเทียบสัญญา) · probe 23/23 ทั้ง `beta`/`full` (วันไทยข้ามเที่ยงคืน · guest/ปิด/ถูกรวม · ห้องจริง · ไม่เขียน · ไม่มีรายตัว/DAU/แยกโหมด) · `admin-content` [1] 13 ข้อ · `auth-bearer`/`route-modes` (ด่าน ADMIN_KEY ทั้งสองโหมด) · `content-summary` (AS-1 เส้นคู่กัน) ตรง `playable` = เงื่อนไขเดียวกับตอนสุ่มคู่ · ไม่มี schema ใหม่ · 🔒 อยู่ใต้ด่านเฟส 24 |
| **T-2411** | ✅ Verified (มี Info #77 ไม่บล็อก · **#76 ปิดแล้ว — TARGETED 2026-12-06**) | แสดง 6 ตัวเลขของ Q-33 ครบ (`dashboard.js:52-102`) · ไม่มี DAU/เกมแยกโหมด · `live: null` แยกจาก 0 · วันไทยไม่เลื่อนตาม timezone เครื่อง (`ui.js:30-37` ไม่ผ่าน `Date`) · คีย์ใน `sessionStorage` เท่านั้น · ข้อความเป็น text node · `admin-page` 95/95 · **#76** (ปิดแล้ว: < 1 = เริ่มเกมไม่ได้ · 1–7 = เริ่มได้แต่เกมสั้นลง — ตรง `quizMode.js:20-21`) · **#77** เกณฑ์แถบเฉลยกระจุกยังไม่มีคนยืนยัน — QA ไม่รับรองเกณฑ์นี้ |
| **T-2404** 🔒 | ✅ Verified · **🔒 คงไว้ (ปลดโดย `security` เท่านั้น)** | คลังคำ/คู่คำ/คำถาม: ค้นหา · กรอง · แบ่งหน้า · เพิ่ม · แก้ · ปิดใช้แทนลบ · ลบ (บอกสิ่งที่หายตาม `pair_count`/`headsup_count`) · bulk ตรวจก่อนด้วย `dryRun` จริง · ซ้ำ → 409 บอก #id · คู่ที่เล่นแล้วลบ/เปลี่ยนตัวคู่ไม่ได้ (409) ปิดได้ · `admin-content` [2]–[5] 50 ข้อ ทั้ง `beta`/`full` · ระดับคู่และชื่อ "คลังคำ" ตามที่อนุมัติ · ไม่มีเมนู Heads Up/รายงาน · ไม่มีเส้นนอกสัญญา (#78 #79 พักเป็น Low) · ร่าง UX ยังไม่มีการอนุมัติที่บันทึกไว้ (#81) |
| **T-2408** | ✅ Verified (TARGETED 2026-12-06 · รอบ FULL ก่อนหน้า ⚠️ Partial) | `admin-content-data` 37/37 `full` + 37/37 `beta`: ข้อ 1 (วนเส้นจาก router จริง ≥ 16 เส้น × Bearer สมาชิก/guest ด้วย body ถูกต้อง → 401 ทุกคำขอ · fingerprint เท่าเดิม · มีตัวควบคุม) · ข้อ 3 ฝั่ง API (อักขระ HTML ไป-กลับตรงตัวอักษร) · ข้อ 6 ระดับ `startRound`/ตัวสุ่มทั้ง 3 โหมด (เพิ่ม/แก้/ปิด/ลบ/เปิดกลับ) · ข้อ 2 · 4 · 5 · 7 จากรอบ FULL (`admin-page` 95/95 · `admin-content` · `route-modes` 13/13) · **ไม่ครอบ**: ท่อน "เกมที่กำลังเล่นอยู่ไม่พัง" (#84 · Unverified #67) · การแสดงอักขระ HTML ใน DOM จริง (Unverified #65) · 🔒 เฟส 24 อยู่ใต้ `security.md` (ผ่านแล้ว 2026-12-06) |
| **T-2412** | ✅ Verified (TARGETED 2026-12-06 · รอบ FULL ก่อนหน้า ⚠️ Partial) | `admin-stats` 26/26 `full` + 28/28 `beta` ครอบ TP-2412 ข้อ 1 (รวม Bearer guest) · 2 (fingerprint ทุกตาราง + ตัวควบคุม) · 3 (`beta` ไม่มีแถวสถิติ · `games` +4) · 5 (ทั้งสองโหมดผ่าน `run.js`) · เคสข้ามเที่ยงคืนไทยด้วยเวลาคงที่ที่คำนวณใน JS · guest/ปิด/ถูกรวม · ห้องจริงผ่าน socket · รูป response ไม่มี DAU/แยกโหมด/รายคน · **mutation 3/3 ถูกจับ** (M-TZ 4 · M-MERGED 2 · M-PLAYERS 3 ข้อ ทั้ง `full`/`beta`) · ช่องเล็กที่เหลือ → #84 (`inGame` > 0 · สุ่มแกะดำ) |

## Issues Found

**รอบ FULL 2026-12-07 (T-2402 · T-2406)**: ไม่มี Critical/Important · เปิดใหม่ **#85** Minor (ด่านกลไก — `security_scan` แดงที่ `tests/admin-reports.test.js:17` · บล็อก T-2406 → `backend-engineer`) · **#86** Info (review คืน `reviewed_at` snake_case + เทสต์ไม่ assert รูป response · พัก → SA/`backend-engineer`) · สิ่งที่ผู้สั่งงานให้ตรวจ "แทนการเชื่อ" ตรวจแล้วทุกข้อ: ชื่อฟิลด์ (fake API ↔ จริง) ตรง · null ≠ 0 ตรง · ปิดบัญชีผ่าน T-1407 + socket หลุดทันที (รันจริง) · ไม่มีการลงโทษอัตโนมัติ/ถ้อยคำสัญญาลงโทษ · guest ไม่สัญญาแบนถาวร · สองตัวเลขแสดงพร้อมป้าย · #77 · #81 · #82 · #84 คงเดิม (#82 ยังทำให้ `test:db` 40/41)

**รอบ TARGETED 2026-12-06**: ไม่มี Critical/Important · **ปิด #76** (Minor) · **ปิด #83** (Low) · **เปิดใหม่ #84** Info (ช่องเทสต์ที่เหลือ → `backend-engineer` พัก) · #77 ยังเปิด (รอผู้ใช้) · #78–#82 เดิมไม่เปลี่ยน · ไม่มีข้อที่ต้องตีกลับ

ไม่มี Critical/Important · เปิดใหม่ **#76** Minor (ข้อความภาพรวม → `frontend-engineer`) · **#77** Info → ผู้ใช้ (เกณฑ์แถบเฉลยกระจุก) · **#78** Low พัก · **#79** Low พัก · **#80** Low พัก · **#81** Info → ผู้ใช้/`uxui-designer` (การอนุมัติร่าง UX) · **#82** Low → ผู้ใช้/`devops` (CRLF ของไฟล์ legacy — ไม่เกี่ยวงานนี้ แต่ทำให้สวีปไม่เขียวทั้งหมด) · **#83** Low → `backend-engineer` (ช่องเทสต์ T-2408/T-2412) · อัปเดต **#71** (SA ตอบใน AS-6 แล้ว) · รายละเอียดในตาราง Open Issues

รายการที่ frontend รายงานมาเอง — ตรวจแล้ว ไม่ได้รับตามคำบอก: (1) ไม่มีตัวกรองระดับคู่ฝั่ง server → จริง (สัญญา §4 ไม่มี) กรองฝั่งหน้าถูกต้องตามผล → #78 · (2) ซ่อนปุ่ม bulk ของคู่ → จริง ไม่มีเส้น (`entityPairRoutes.js`) ถูกต้อง · (3) ไม่แสดง "ไม่มีหมวด" → จริง เป็นช่องของ API → #79 · (4) เกณฑ์เฉลยกระจุก > 50% ที่ ≥ 8 ข้อ → เป็นกติกาที่ยังไม่มีใครยืนยัน → #77 (ไม่ verify ว่าถูก) · (5) รู้ว่าไม่มี ADMIN_KEY จากข้อความของ 500 → จริง ทำงานได้แต่เปราะ → #80

## Review Outcome

**Status:** ✅ Verified (TARGETED)

- **รอบ TARGETED 2026-12-07 (ขอบเขต: #85 → T-2406 เท่านั้น)**: ตรวจ (1) `node .claude/scripts/static-analysis-gate.js` → **PASS** ทุกด่านรวม `security_scan` (`security_scan` ไม่ใช่การรับรองความปลอดภัย) (2) `tests/admin-reports.test.js:17` กำหนดค่าตรง ๆ ไม่มี `||` fallback · ไม่มีบรรทัดอื่นเกี่ยวกับ JWT/secret ในไฟล์ (ไฟล์ยังไม่ถูก track จึงเทียบ diff กับ HEAD ไม่ได้ — ตรวจด้วยการอ่าน/grep) (3) `admin-reports` **45/45 `full` + 45/45 `beta`** บนคลัสเตอร์ PG17 ชั่วคราว (พอร์ต 55432 · migrate 0001–0003 · ไม่แตะฐาน dev · หยุดและลบคลัสเตอร์แล้ว) → **ปิด #85 · T-2406 ✅ verified** · 🔒 T-2402/เฟส 24 คงไว้ (ปลดโดย `security` เท่านั้น) · ที่ยังเปิด: #86 (Info · พัก) · #81 · #77 · #82 · Unverified ข้อ 72 ตามเดิม

**ผลรอบ FULL 2026-12-07 (ถูกต่อด้วยรอบ TARGETED ข้างบน — คงไว้เป็นฐาน):**

**Status:** ⚠️ Partial (FULL)

- **ขอบเขตของรอบนี้ (FULL 2026-12-07)**: T-2402 🔒 · T-2406 · ไม่ตรวจซ้ำงาน verified แล้วของเฟส 24
- ✅ **T-2402** (🔒 คงไว้ — QA ไม่ปลด · `security.md` 2026-12-07 บันทึกว่าด่าน 🔒 T-2402 + MD-13 ผ่าน) · ⚠️ **T-2406** — พฤติกรรมครบ TP-2406 (45/45 สองโหมด · mutation 5/5) แต่**สวีปกลไกแดง**: `security_scan` FAIL ที่ `tests/admin-reports.test.js:17` (**#85**) → ส่ง `backend-engineer` แก้บรรทัดเดียว แล้ว QA TARGETED
- ด่านกลไก: gate **FAIL** (เฉพาะ `security_scan` · #85) · lint/typecheck/build/test ok · `npm test` 14/14 (`full`/`beta`) · mobile 394/394 · `test:db` 40/41 (ล้มเฉพาะ `migrate.test.js` 243/244 = #82 เดิม) · `security_scan` ไม่ใช่การรับรองความปลอดภัย
- เบราว์เซอร์จริง (Edge headless · server จริง · ฐานชั่วคราว): หน้ารายงานทำงานครบเส้นตามตาราง "ขับหน้า" ด้านบน · ฐานชั่วคราวหยุดและลบแล้ว · ฐาน dev ไม่ถูกแตะ
- **ต้องให้คนตัดสิน** (โหมด manual — ผลไม่ใช่ Verified ทั้งหมด): (1) **ส่ง #85 กลับ `backend-engineer`** (แนะนำ — แก้หนึ่งบรรทัด) หรือรับไว้/ปรับขอบเขต T-2406 · (2) #81 ลงชื่อ/วันที่อนุมัติร่าง UX `/admin` ในไฟล์ (UX-42…46 อนุมัติในแชต 2026-12-07 ตามคำสั่งของ session แต่ช่องอนุมัติใน `uxui/design.md` ยังว่าง) · (3) #77 · #82 เดิม
- **ผู้รับงานต่อ**: `backend-engineer` (#85 → แล้ว QA TARGETED · #86 พัก) · BA workspace (relay ตามตาราง Knowledge sync: T-2402 → `verified` · T-2406 คง `pending`) · ผู้ใช้ (#81 · #77 · #82) · `devops` (Unverified ข้อ 72 ก่อน deploy)
- **archive ค้าง**: รอบ 2026-12-06 (FULL + TARGETED) ยังอยู่ด้านล่าง ไม่ได้ย้ายไป `review/phase-20.md` เพราะรอบนี้ได้รับสิทธิ์เขียนเฉพาะ `review.md` — QA รอบถัดไปที่เขียน `review/` ได้ควรย้ายแบบ verbatim

**ประวัติ — ผลรอบ TARGETED 2026-12-06: ✅ Verified (TARGETED)**

- **ขอบเขตของรอบนี้ (TARGETED)**: ตรวจซ้ำ #76 และ #83 (T-2408 · T-2412 · ข้อความภาพรวมของ T-2411) · ไม่ขยายเป็น FULL · ไม่ตรวจซ้ำงานที่ผ่านแล้วในรอบ FULL
- ✅ **#76 ปิด** · ✅ **#83 ปิด** · ✅ **T-2408** · ✅ **T-2412** (TARGETED) · T-2410 · T-2411 · T-2404 ยัง ✅ ตามรอบ FULL
- ด่านกลไก: lint 0 · `npm test` 14/14 · `test:db` 38/39 (ล้มเฉพาะ `migrate.test.js` 243/244 = **#82** CRLF ของไฟล์ legacy · ไม่เกี่ยวงานนี้ · ยังไม่ได้แก้) · mutation 3/3 ถูกจับ
- 🔒 **ไม่ปลดด่านใดโดย QA**: `security.md` (รอบ "ด่าน 🔒 หลังบ้านแอดมิน POC" 2026-12-06) บันทึกว่าด่านชุดเฟส 24 ผ่าน (ไม่มี Critical/Important · เปิด #51–#54 ของ security) — QA อ้างตามนั้น · การปลด/คงเครื่องหมาย 🔒 ใน `plan.md` เป็นเรื่องของ `security` + relay ที่ BA workspace ไม่ใช่ QA · `security_scan` ไม่ใช่การรับรองความปลอดภัย
- **ต้องให้คนตัดสิน**: (1) **#77** เกณฑ์/การมีอยู่ของแถบ "เฉลยกระจุก" (เก็บ/เปลี่ยน/เอาออก) — ยังเป็นกติกาที่ยังไม่มีใครยืนยัน (2) #81 ลงชื่ออนุมัติร่าง UX `/admin` (3) #82 CRLF ของไฟล์ legacy (งาน git ของผู้ใช้) · ไม่มีอะไรบล็อกการปล่อย POC จากฝั่ง QA ของเฟสนี้
- **ผู้รับงานต่อ**: BA workspace (relay Status ตามตาราง Knowledge sync) · ผู้ใช้ (#77 · #81 · #82) · `backend-engineer` (#84 พัก) · `devops` (ส่ง Unverified ให้ผู้ใช้ก่อน deploy)

**ประวัติ — ผลรอบ FULL ก่อนหน้าในเฟสเดียวกัน (2026-12-06): ⚠️ Partial (FULL)** — รายการด้านล่างคือผลของรอบนั้น (ข้อ "ส่ง #83 กลับ backend" และ "#76 → frontend" ถูกทำและปิดแล้วโดยรอบ TARGETED ด้านบน):

- ✅ **T-2410** · ✅ **T-2411** · ✅ **T-2404** (🔒 คงไว้) — โค้ดตรงสัญญาและผ่านทั้งเทสต์และ probe ของ QA ทั้ง `beta`/`full`
- ⚠️ **T-2408** · ⚠️ **T-2412** — เทสต์ในรีโปไม่ครอบ AC ทั้งหมดของ TP-2408/TP-2412 (#83) · พฤติกรรมจริงผ่านใน probe ของ QA แต่ probe ไม่ถูกรันซ้ำโดยตัวรันของโปรเจกต์ → ส่ง `backend-engineer` เพิ่มเคส แล้ว TARGETED
- สวีปกลไก: ทุกด่านเขียว **ยกเว้น** `migrate.test.js` 1 ข้อ (#82 — CRLF บนดิสก์หลัง checkout · ไม่เกี่ยวงานรอบนี้ · ผ่าน 244/244 ในรอบ 2026-12-05)
- 🔒 **ไม่ปลดด่านใด**: เฟส 24 (รวม T-2410 · T-2411 · T-2412 ที่อยู่ในเฟสนี้) · T-2404 รายตัว · ด่านเดิมของเฟส 27 ฯลฯ — `security` ตรวจขนานอยู่ (รวม `adminLimiter`) · `security_scan` PASS ไม่ใช่การรับรองความปลอดภัย
- **ต้องให้คนตัดสิน** (โหมด manual): (1) รับผล ⚠️ Partial (FULL) — ส่ง #83 กลับ `backend-engineer` หรือรับไว้ (ยอมรับว่าเทสต์ยังขาด) หรือปรับขอบเขต T-2408/T-2412 · (2) **เกณฑ์แถบ "เฉลยกระจุก"** (#77) — เก็บ/เปลี่ยน/เอาออก · (3) ลงชื่ออนุมัติร่าง UX ของ `/admin` (#81) · (4) เรื่อง CRLF ของไฟล์ legacy (#82 — งาน git ของผู้ใช้)

**ผู้รับงานต่อ**: `backend-engineer` (#83 แล้ว TARGETED) · `frontend-engineer` (#76) · `security` (🔒 เฟส 24 · T-2404 · `adminLimiter`) · ผู้ใช้ (#77 · #81 · #82 · รับผลรอบนี้) · BA workspace (relay ตามตาราง Knowledge sync · #81 ไปที่ `uxui-designer`)


---

## หัวไฟล์ `review.md` ของรอบเหล่านี้ (ย้ายแบบ verbatim — บรรทัดสรุปรอบและเกณฑ์ที่ใช้เทียบ)

**รอบ QA ล่าสุด**: **2026-12-07 · verify mode: TARGETED · ขอบเขต: #85 (บล็อก T-2406) · ผล: ✅ Verified (TARGETED)** — ปิด #85 · **T-2406 ✅ verified** · `static-analysis-gate.js` PASS (รวม `security_scan`) · `admin-reports` 45/45 `full` + 45/45 `beta` · 🔒 เฟส 24/T-2402 คงเดิม (QA ไม่ปลด) · ดู [Review Outcome](#review-outcome) · วันที่ 2026-12-07 มาจากสภาพแวดล้อมของ session — **ผู้ใช้ยังไม่ได้ยืนยัน**
**รอบ QA ก่อนหน้า (FULL 2026-12-07 — ถูกต่อด้วยรอบ TARGETED ด้านบน)**: **2026-12-07 · verify mode: FULL · ขอบเขต: T-2402 🔒 (หน้ารายงานผู้เล่น + ปิด/เปิดบัญชี) · T-2406 (เทสต์) · ผล: ⚠️ Partial (FULL)** — T-2402 ✅ (🔒 คงไว้) · T-2406 ⚠️ (บล็อกเดียว: `security_scan` แดงที่ไฟล์เทสต์ของงานนี้ — **#85**) · เปิดใหม่ #85 (Minor · ด่านกลไก) · #86 (Info) · ดู [Verification Summary — 2026-12-07](#verification-summary--2026-12-07-full--หน้ารายงานผู้เล่น--t-2402---t-2406) · วันที่ 2026-12-07 มาจากสภาพแวดล้อมของ session — **ผู้ใช้ยังไม่ได้ยืนยัน**
**รอบก่อนหน้า (ยังอยู่ในไฟล์นี้ ไม่ได้ย้าย — รอบนี้ได้รับสิทธิ์เขียนเฉพาะ `review.md`)**: **2026-12-06 · verify mode: TARGETED · ขอบเขต: ตรวจซ้ำหน้าแอดมิน POC หลังรอบ FULL — #76 (ข้อความภาพรวมทายคำถาม) · #83 (เทสต์ T-2408 · T-2412) · ผล: ✅ Verified (TARGETED)** — รอบ FULL ของเฟสเดียวกัน (⚠️ Partial) ยังอยู่ด้านล่างเป็นฐาน ไม่ได้ย้ายไป archive เพราะ #77 · 🔒 เฟส 24 ยังเปิดอยู่
· T-2410 ✅ · T-2411 ✅ · T-2404 ✅ (🔒 คงไว้ — `security.md` บันทึกว่าด่านเฟส 24 ผ่านแล้ว 2026-12-06 · QA ไม่ปลดเอง) · **T-2408 ✅ · T-2412 ✅ (TARGETED)** · ปิด #76 · #83 · เปิดใหม่ #84 (Info · พัก) · ยังเปิด #77 (รอผู้ใช้ตัดสินเกณฑ์แถบ "เฉลยกระจุก") · #78–#82 เดิม
· วันที่ 2026-12-06 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน** · ค่าจริงของ build/โฮสต์ในเอกสารนี้เขียนเป็น `changeme`
**รอบก่อนหน้า**: 2026-12-06 (TARGETED · T-2708 / #69 · ✅ Verified (TARGETED)) — ย้ายแบบ verbatim ไป [`review/phase-19.md`](review/phase-19.md) แล้ว · รอบเก่ากว่านั้นอยู่ที่ `review/phase-1.md`…`phase-18.md` (ดู [รอบที่ปิดแล้ว](#รอบที่ปิดแล้ว--ย้ายไป-archive))
**งาน DEV ที่ตรวจในรอบ 2026-12-07** (ยังไม่ commit · working tree): `server/src/db/repositories/reportRepository.js` (MD-13) · `server/admin/reports.js` (ใหม่) · `server/admin/index.html` · `admin.js` · `admin.css` · `tests/admin-reports.test.js` (ใหม่) · `tests/run.js` · `tests/admin-page.test.js` — เกณฑ์: `requirement.md` F-12 (รวม 3 แถว 2026-12-07) · `design.md` §3.12 MD-3 · MD-6 · MD-7 · MD-8 · MD-10 · MD-12 · **MD-13** · `plan.md` T-2402 · T-2406 · `test-plan.md` TP-2406 (+TP-M23 ข้อ 2–4 · 6) · `uxui/design.md` UX-42…UX-46 + `uxui/admin-dashboard.html` (ผู้ใช้อนุมัติในแชต 2026-12-07 ตามคำสั่งของ session — ช่องอนุมัติในไฟล์ยังว่าง ดู #81)
**งาน DEV ที่ตรวจในรอบ 2026-12-06** (ยังไม่ commit · ทั้งหมดอยู่ใน working tree): API `GET /api/admin/stats` · `GET /api/admin/content-summary` · API แอดมินเดิมที่เพิ่มค้นหา/กรอง/แบ่งหน้า/แก้ไข/bulk · หน้า `/admin` ชุดใหม่ (`server/admin/*` 13 ไฟล์) · เทสต์ `tests/admin-content.test.js` (ใหม่) · `admin-page` · `auth-bearer` · `route-modes` · `run.js`

> **เกณฑ์ที่รอบนี้ใช้เทียบ** คือเอกสารใน Knowledge repo (`C:\football-blacksheep-knowledge`) ฉบับล่าสุด (อ่านอย่างเดียว):
> `requirement.md` (Scope "หน้าเว็บแอดมินอยู่ใน POC" · "ลำดับความสำคัญของหน้าแอดมิน" · Q-33 · Q-28 (ก)) · `design.md` (§3.18 AS-1…AS-6 · MA-11 · MA-15 · RM-3 · RM-4 · Data Model §2.7 — ไม่มี schema ใหม่) · `plan.md` (แถว T-2404 · T-2408 · T-2410 · T-2411 · T-2412 · Sequencing) ·
> `test-plan.md` (TP-2408 ข้อ 1–7 · TP-2412 ข้อ 1–6) · `uxui/design.md` "หลังบ้านแอดมิน" UX-37…UX-41 (**ร่าง · ช่องอนุมัติว่าง** — #81) · สัญญา API ของ `backend-engineer` (side-session note `admin-api-contract.md` 2026-12-06) ·
> **ส่วนต่างดีไซน์ที่ผู้ใช้อนุมัติในแชต 2026-12-06 (ตามคำสั่งของ session — QA ไม่ได้เห็นแชตเอง)**: ระดับคู่คำคอลัมน์เดียว ง่าย/ยาก (ยากถ้าคำใดยาก) · เมนู "ตัวตน / คำ" → "คลังคำ" · ภาพรวมมีเฉพาะ 6 ตัวเลขของ Q-33 ไม่มี DAU ไม่แยกเกมตามโหมด · ไม่มีเมนู Heads Up · ไม่มีหน้ารายงานในรอบนี้ ·
> `security.md` — `security` ตรวจขนานอยู่ (รวม `adminLimiter` นับเฉพาะ 401) · QA ไม่ทำซ้ำ ไม่ปิด/ไม่ให้ระดับข้อของ security
