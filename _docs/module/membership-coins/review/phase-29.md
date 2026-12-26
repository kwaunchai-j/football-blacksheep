# review/phase-29.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-22 (วันที่ผู้ใช้ให้ไว้) โดย `qa-engineer` ตอนเปิดรอบ TARGETED ตรวจแก้หลัง FULL · Open Issues และ Unverified Behaviour ยังอยู่ที่ `review.md`

---

### หัวไฟล์สรุปรอบ (เดิมอยู่บนสุดของ `review.md`)

**รอบ QA ล่าสุด**: **2026-12-22 (วันที่ผู้ใช้ให้ไว้) · verify mode: FULL (งานที่ไม่เคยตรวจ) + TARGETED (`/api/health` · #105 · #106 · #108 ก) · ขอบเขต: T-1403 🔒 · T-1404 🔒 · T-1405 · T-404 · T-405 · T-1007 · T-1010 🔒 · ผล: ✅ Verified (FULL)** — ✅ ทั้ง 7 งาน (🔒 คงไว้รอ `security`) · **ปิด #105 · #106** · #108 เหลือ (ข) · **เปิดใหม่** #109 (Low) · #110 (Minor · ต้องตัดสินก่อน T-2006) · #111 (Minor) · #112 (Info → T-1603) · #113 (Low · ช่องของเทสต์) · #114 (Info → SA/ผู้ใช้) · #115 (Info → `devops`) · ดู [Review Outcome](#review-outcome)
**รอบก่อนหน้า**: FULL 2026-12-21 (T-2407 🔒 · ✅ Verified (FULL)) — ย้ายแบบ verbatim ไป [`review/phase-28.md`](review/phase-28.md) แล้ว · TARGETED 2026-12-20 อยู่ [`review/phase-27.md`](review/phase-27.md) · รอบเก่ากว่านั้นอยู่ที่ `review/phase-1.md`…`phase-26.md`
**งาน DEV ที่ตรวจในรอบนี้** (ยังไม่ commit · working tree บน `1fd96ae`): ดู [Verified File Manifest](#verified-file-manifest) · ไม่มี schema/migration

> **เกณฑ์ที่รอบนี้ใช้เทียบ** (อ่านอย่างเดียวจาก Knowledge repo `C:\football-blacksheep-knowledge`): `design.md` §3.14 GA-1…GA-11 · MA-4 · MA-16 · AD-11 · RM-5 · RM-17 · CH-1…CH-5 · IAP-13 · MD-7…MD-12 · §7 R-16 · R-19 · `plan.md` แถวของ 7 งาน · `test-plan.md` TP-404 · TP-405 · TP-1007 · TP-1010 · TP-1405 ข้อ 4–10 · TP-MA16

---

## Verification Summary — 2026-12-22 (FULL · T-1403 · T-1404 · T-1405 · T-404 · T-405 · T-1007 · T-1010 · + TARGETED)

(วันที่ผู้ใช้ให้ไว้)

**Verify mode: FULL** สำหรับ 7 งานที่ไม่เคยตรวจ · **TARGETED** สำหรับ `/api/health` (ฟิลด์ `commit`) และการแก้ #105 · #106 · #108 (ก) · **effort**: สูง (เงินและสถานะบัญชี — QA เขียน probe แข่งกันเองนอกรีโป)
**deterministic_gate**: ไม่มีชุดหลักฐานส่งมา → QA รัน sweep เต็มเอง · ทุกคำสั่งที่ใช้ฐานชี้ cluster ทดลอง `127.0.0.1:54330` (ปิดแล้วตอนจบ) · **ไม่แตะฐาน dev (5432)**

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `npm run lint` · `typecheck` · `build` | exit 0 ทั้งสาม |
| `npm test` | **19/19 รอบ** (18 ชุด) |
| `npm run test:db` | **60/60 รอบ** (49 ชุด · รวมชุดของ `npm test`) · ไม่มีบรรทัด FAIL · `guest-upgrade` 71/0 (`full`) 9/0 (`beta`) · `wallet-history` 43/0 · 13/0 · `reports-purge-context` 43/0 · `report-quota-scope` 16/0 · `moderation` 91/0 · `socket-revoke` 49/0 · `headsup-admin-page` 12/0 ทั้งสองโหมด |
| `static-analysis-gate.js` | **FAIL** — เหลือเฉพาะ `security_scan` ที่ `mobile/design/futdiva/vendor/futdiva-ant.js:9` (#108 ข · ผู้ใช้รับทราบแล้ว) · จุดของ `tests/headsup-art.test.js` หายแล้ว · ส่วนอื่นผ่าน |
| `check-schema-contract.js` | ใช้ไม่ได้ (รองรับเฉพาะ Prisma) → QA เทียบ `convertGuestToMember`/`markGuestMerged` กับตารางสถานะของ `users` ใน §2.9 ด้วยการอ่าน · CHECK `users_identity_check` บังคับซ้ำที่ฐาน · **ไม่มี migration ใหม่** |

### probe แข่งกัน ผ่าน HTTP/socket จริง (สคริปต์นอกรีโป · ฐานชั่วคราวของ QA ลบแล้ว · ลายเซ็น Google ถูกแทน)

| กรณี | ผล |
|---|---|
| กดซ้ำพร้อมกัน 6 คำขอ (guest เดียว สมาชิกเดียว) × 8 รอบ | 8/8 — รวมครั้งเดียว · `merge_out`/`merge_in` อย่างละแถว |
| guest เดียวเข้าสองสมาชิกพร้อมกัน × 12 รอบ (id สูง/ต่ำสลับ) | 12/12 — เหรียญไปที่เดียว · ไม่มี 5xx |
| guest ซื้อหมวด Heads Up ระหว่างรวม × 25 รอบ | 25/25 — ซื้อทัน 13 รอบ: ของย้ายตาม หักครั้งเดียว · ไม่ทัน 12 รอบ: `402`/`401` เหรียญครบ · ไม่มีของหรือเหรียญค้างที่ guest |
| guest ถูกหักค่าคิวระหว่างรวม × 20 รอบ | 20/20 ยอดตรง (หักทัน 17) |
| guest คนละเครื่อง identity ใหม่เดียวกัน × 15 รอบ (ชน `23505`) | 15/15 — ตัวหนึ่งอัปเกรด อีกตัวรวมเข้า |
| อัปเกรดพร้อม login เปล่าของ identity เดียวกัน × 15 รอบ | 15/15 — บัญชีเดียว ยอดครบ |
| ออกจากระบบ/แอดมินปิด guest คั่นกลาง × 12 รอบ | ไม่มี 5xx · ไม่มีการรวมด้วยสิทธิ์ที่หมดอายุ (ทุกรอบการปิดมาก่อน — ลำดับกลับกันไม่เกิดใน probe) |
| `POST /auth/guest` เครื่องเดียวกันพร้อมอัปเกรด × 15 รอบ | ไม่มี token guest ใบใดเปิดบัญชีสมาชิกได้ |
| token guest เก่าหลังรวม | `401` ทั้ง 6 เส้นที่ลอง · handshake ถูกปฏิเสธ · socket ทั้ง 2 ตัวของ guest หลุด · socket คนอื่นไม่หลุด |
| อัปเกรดกลางห้อง แล้วเชื่อมใหม่ด้วย token ใหม่ | กลับที่นั่งเดิมได้ |
| สมาชิกที่ไม่มีโบนัส (สมัครช่วง `beta`) + รวม | ไม่มีโบนัสเพิ่ม (GA-6) |
| `beta`: กดซ้ำพร้อมกันพร้อม `guestToken` | guest ไม่ถูกแตะ · token/socket ใช้ต่อได้ · สมุดบัญชีว่าง |
| ท้าย probe ทุกครั้ง | ยอดของทุกบัญชี = ผลรวมสมุดบัญชี · ไม่มี `signup_bonus` เกินหนึ่งแถวต่อบัญชี |

### mutation (preload นอกรีโป · ไฟล์จริงไม่ถูกแตะ · sha256 ของ 221 ไฟล์ใน `server/` `tests/` ตรงเดิม)

52 ตัว · **จับได้ 45 · รอด 7** (อัปเกรด/รวม 21 ตัว รอด 6 · ประวัติเหรียญ 8/8 · รายงาน 10/10 · health 4 ตัว รอด 1 · หน้าแอดมิน Heads Up 9/9) — `nextCursor` ไม่เป็น null และ "ยอดบวกจากประวัติ" จับได้ที่ `coin-faucet` ไม่ใช่ `wallet-history`
รอด: ช่องจริง 4 ตัว → #113 · อีก 3 ตัว (ตรวจ `is_active` ซ้ำหลังล็อก · ปลายทางเป็น guest · รับ token สมาชิกที่ `resolveGuestForUpgrade`) เป็นด่านซ้ำชั้นที่มีอีกด่านกันอยู่หรือไปไม่ถึงจากเส้นจริง จึงไม่นับเป็นช่อง

### เรื่องที่ผู้เขียนขอให้ตรวจ

| เรื่อง | QA เห็นว่า |
|---|---|
| โบนัสล้ม = ยกเลิกทั้งการอัปเกรด | ตรงสัญญา — GA-5 ให้อยู่ในทรานแซกชันเดียว · TP-1405 ข้อ 4 ห้ามสถานะครึ่งเดียว · ลองใหม่แล้วสำเร็จ |
| ชื่อยังเป็น `guest<id>` จนกว่าจะตั้ง | ตรงสัญญา — GA-5 + PN-7 (`needsName=true`) |
| สมาชิกปลายทางที่ถูกปิด = ไม่รวม | สัญญาไม่ได้เขียน · ไม่มีเหรียญหายที่ server แต่ผลที่ตามมาฝั่งแอปยังมีช่อง → **#110** |
| ไม่ย้ายกรอบ beta/รายงาน | สัญญาไม่ได้เขียน · QA ไม่ตัดสิน → **#114** |
| ไม่ย้ายโควตาโฆษณา | **ตัดสินไว้แล้ว** — GA-9 และ R-19 "นับแยกตามแถว · ยอมรับ" ไม่ต้องถามซ้ำ |
| `REPORT_CONTEXT_RETENTION_DAYS` อ่านในสคริปต์เอง | ไม่ขัด MD-12/TP-1010 ข้อ 4 ("ไม่บูต/ไม่รัน") · อ่านจาก `.env` ได้เพราะ pool โหลด dotenv ก่อน · ขาดใน `.env.example` → **#115** |
| cursor ของประวัติ 2 จุด | แก้ถูกทั้งสอง (mutation จับได้) · เหลือ `limit` ทศนิยม → **#109** |

## Verified File Manifest

QA ไม่แก้โค้ดหรือเทสต์
- **ชุด ก**: `server/src/auth/guestUpgrade.js` · `authService.js` · `sessionRevocation.js` · `tokens.js` · `controllers/authController.js` · `validators/authValidator.js` (diff) · `repositories/userRepository.js` · `walletRepository.js` · จุดที่แข่งล็อกด้วย: `itemRepository.js#purchase` · `game/hardMode.js#chargeHost` · `game/matchmaking.js#chargeEntry` · `RoomManager.js` (join/rejoin) · `tests/guest-upgrade.test.js` · `tests/auth-providers.test.js` (diff)
- **ชุด ข**: `controllers/walletController.js` · `walletRepository.js#listHistory` · `shared/coinReasons.js` · `tests/wallet-history.test.js`
- **ชุด ค**: `server/scripts/reports-purge-context.js` · `reportRepository.js#purgeContext` · `realtime/handlers/reportHandlers.js` · `package.json` · `server/package.json` · `tests/reports-purge-context.test.js` · `tests/report-quota-scope.test.js` · `tests/moderation.test.js` (รายชื่อเคส)
- **TARGETED**: `config/env.js#parseGitCommit` · `api/routes/index.js` · `tests/security-headers.test.js` [health] · `server/admin/headsup.js` · `tests/admin-page.test.js` [3f] · `tests/headsup-admin-page.test.js` · `tests/headsup-art.test.js`

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| **T-1403** 🔒 | ✅ Verified | แปลงแถวเดิมในทรานแซกชันเดียว · `token_version+1` ผ่าน `withRevocation` · โบนัสครั้งเดียว · `guestToken` ผิดทุกแบบ → login ปกติ · ชน identity พร้อมกันแล้วกลายเป็นรวม (probe 15/15) · `beta` เมิน |
| **T-1404** 🔒 | ✅ Verified | ล็อก id น้อยไปมาก · `merge_out`/`merge_in` ตรงกัน · ของย้าย/ทิ้ง · guest ปิด · ไม่มีโบนัส · แข่งกับการซื้อ/หักเหรียญแล้วยอดตรงทุกรอบ · เหลือเรื่องที่สัญญาไม่ได้พูดถึง: #110 · #111 · #112 · #114 |
| **T-1405** | ✅ Verified | TP-1405 ข้อ 4–10 มีเคสครบ 71/71 · 9/9 · ช่องของเทสต์ → #113 |
| **T-404** | ✅ Verified | CH-1 · CH-2 · CH-4 · CH-5 · TP-404 ครบรวมครึ่งหลังของข้อ 1 (token guest จริง) · `limit` ทศนิยม → #109 (Low) |
| **T-405** | ✅ Verified | ทุกค่าใน CHECK มีข้อความไทยจาก server · ถ้อยคำ 4 ค่า (`iap_*` · `merge_*`) ยังเป็นถ้อยคำชั่วคราวตาม IAP-13 รอ BA/ผู้ใช้ |
| **T-1007** | ✅ Verified | AC ครบใน `moderation` 91/91 + `report-quota-scope` 16/16 (socket ใหม่ไม่ได้โควตาใหม่ · ห้องใหม่ได้) |
| **T-1010** 🔒 | ✅ Verified | TP-1010 ข้อ 1–7 ครบ · mutation 8/8 · QA รันผ่าน `npm run … -- --dry-run` ทั้งจาก root และ `-w server` รวม `NODE_ENV=production` บน cluster ทดลอง · ค่า `0` → exit 1 |
| `/api/health` `commit` (TARGETED) | ✅ Verified | บูต app จริงสองโหมด: SHA 40 ตัว → `1fd96ae` · ค่าที่ไม่ใช่ SHA/ว่าง → `null` · ไม่มีฟิลด์อื่นเพิ่ม |
| #105 · #106 · #108 (ก) (TARGETED) | ✅ ปิด | mutation เดิมทั้ง 6 ตัว + #106 2 ตัว + (ช) 1 ตัว ถูกจับครบ 9/9 · `security_scan` ไม่จับ `headsup-art.test.js` แล้ว |

## Issues Found

ไม่มี Critical/Important · **เปิดใหม่** #109–#115 (รายละเอียดใน [Open Issues](#open-issues--all-phases)) · **ปิด** #105 · #106 · #108 เฉพาะ (ก)

**ชี้ให้ `security` ดู (QA ไม่ให้ระดับแทน)**: T-1403 · T-1404 · T-1010 รอด่าน 🔒 · #111 (หลบการปิดบัญชีด้วยการรวมกลางห้อง) · #112 · `/api/health` เปิดเผย commit 7 ตัวต่อสาธารณะโดยไม่ต้องล็อกอิน

## Review Outcome

**Status:** ✅ Verified (FULL)

- ✅ T-1403 🔒 · T-1404 🔒 · T-1405 · T-404 · T-405 · T-1007 · T-1010 🔒 · ✅ (TARGETED) `/api/health` · #105 · #106 · #108 (ก)
- 🔒 **Security gate**: ไม่ปลด — T-1403 · T-1404 · T-1010 ต้องให้ `security` ตรวจก่อนใช้จริง
- **ด่านกลไก**: ผ่านทั้งหมด ยกเว้นผลรวมของ `static-analysis-gate` ที่ยังแดงจาก `mobile/design/futdiva/` (#108 ข · ไม่ใช่ไฟล์ของงานใดในรอบนี้)
- **ต้องให้คนตัดสิน**: (1) #110 ก่อนเริ่ม T-2006 (2) #114 กรอบ beta/รายงานของ guest ตอนรวม (3) #111 รายงานหลังรวมกลางห้อง (4) ถ้อยคำไทย 4 ค่าของ T-405
- **ผู้รับงานต่อ**: BA workspace (relay ลำดับ 136–143) · `security` · `system-analyst` · `backend-engineer` (#109 · #113) · `devops` (#115 · Unverified 81–83)

---
