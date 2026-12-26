# review/phase-30.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-23 (วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) โดย `qa-engineer` ตอนเปิดรอบ TARGETED ตรวจ #116 · #117 · #120 · Open Issues และ Unverified Behaviour ยังอยู่ที่ `review.md`

---

### หัวไฟล์สรุปรอบ (เดิมอยู่บนสุดของ `review.md`)

**รอบ QA ล่าสุด**: **2026-12-22 (วันที่ผู้ใช้ให้ไว้) · verify mode: TARGETED (แก้หลังรอบ FULL · `git diff` เทียบ `bef7ae4` = `v0.2.0`) · ขอบเขต: GA-6 (ย้ายกรอบ) · GA-12 · GA-13 · GA-14 · MD-14 · #109/#65 · #113 · #115 · ผล: ⚠️ Partial (TARGETED)** — ปิด #109 · #110 · #111 · #113 · #114 · #115 (ส่วน `.env.example`) · **เปิดใหม่ #116 (Medium · ถอยหลังจาก diff นี้ · แนะนำแก้ก่อนปล่อย)** · **#117 (Important · มีมาก่อน — อยู่ใน `v0.2.0`)** · #118 (Low) · #119 · #120 (Info) · ดู [Review Outcome](#review-outcome)
**รอบก่อนหน้า**: FULL + TARGETED 2026-12-22 (T-1403 🔒 · T-1404 🔒 · T-1405 · T-404 · T-405 · T-1007 · T-1010 🔒 · ✅ Verified (FULL)) — ย้ายแบบ verbatim ไป [`review/phase-29.md`](review/phase-29.md) แล้ว · FULL 2026-12-21 อยู่ [`review/phase-28.md`](review/phase-28.md) · รอบเก่ากว่านั้นอยู่ที่ `review/phase-1.md`…`phase-27.md`
**งาน DEV ที่ตรวจในรอบนี้** (ยังไม่ commit · working tree บน `bef7ae4`): ดู [Verified File Manifest](#verified-file-manifest) · ไม่มี schema/migration

> **เกณฑ์ที่รอบนี้ใช้เทียบ** (อ่านอย่างเดียวจาก Knowledge repo `C:\football-blacksheep-knowledge`): `design.md` GA-6 (ส่วนกรอบ) · GA-7 · GA-8 · GA-12 · GA-13 · GA-14 · MD-14 · RM-4 (ค) · RM-17 · `requirement.md` F-1 · F-6 · F-12 · `review.md` #109–#115 · Unverified 84 · `security.md` #64 · #65

---

## Verification Summary — 2026-12-22 (TARGETED · ตรวจแก้หลัง FULL · GA-6 กรอบ · GA-12 · GA-13 · GA-14 · MD-14 · #109 · #113 · #115)

(วันที่ผู้ใช้ให้ไว้ · ผู้ใช้อนุมัติให้แก้และตรวจ)

**Verify mode: TARGETED** — ขอบเขต = `git diff` เทียบ `bef7ae4` (`v0.2.0`) เท่านั้น · #117 และ #120 พบระหว่างตรวจ เป็นของเดิมนอก diff จึงบันทึกแยก ไม่ขยายรอบเป็น FULL · **effort**: สูง (login · บัญชี · ที่นั่งในห้องที่ใช้จริง)
**deterministic_gate**: ไม่มีชุดหลักฐานส่งมา → QA รัน sweep เอง · ฐานทั้งหมดชี้ cluster ทดลอง `127.0.0.1:54330` (ปิดแล้ว) · **ไม่แตะฐาน dev (5432)**

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `npm run lint` · `typecheck` | exit 0 ทั้งคู่ |
| `npm test` | **19/19 รอบ** (18 ชุด) |
| `npm run test:db` | **62/62 รอบ** (50 ชุด) · ไม่มีบรรทัด FAIL — ตรงกับที่ผู้เขียนอ้าง |
| `static-analysis-gate.js` | **FAIL** เฉพาะ `security_scan` ที่ `mobile/design/futdiva/vendor/futdiva-ant.js:9` (#108 ข · ของเดิม) |
| `check-schema-contract.js` | ใช้ไม่ได้ (Prisma เท่านั้น) · diff ไม่มี migration · SQL ย้ายกรอบเทียบคอลัมน์ `user_frames` ครบ 5 ช่องด้วยการอ่านและเทสต์ |
| ชุดของ `mobile/` | ไม่ได้รัน (diff ไม่มีไฟล์แอป) |

### ถอยหลังใน `beta` (ข้อที่สำคัญที่สุด)

| กรณี | ผล |
|---|---|
| rejoin บัญชีเดิม ผ่าน socket จริง `beta`: แกะดำ · ทายคำถาม × ห้องรอ/ระหว่างเล่น × หัวห้อง guest/สมาชิก/guest · สมาชิกได้ token ใหม่แล้วกลับเข้า | 18/18 (ใครคือใคร ปิดใน `beta`) |
| บัญชีอื่นถือ `rejoinToken` ถูกต้อง | `rejoinFailed` ที่นั่งไม่เปลี่ยน |
| **socket หลุดระหว่าง rejoin กำลังรอ** | **ไม่ผ่าน → #116** (20/20 เมื่อหน่วง 150 ms · ของเดิม 0/20) |
| login guest / Google / Apple | ชุด auth ผ่าน · `beta` ได้ `guestMerge: 'none'` แถว guest ไม่ถูกแตะ |
| แอปปัจจุบันอ่านคำตอบใหม่ (อ่านโค้ด `mobile/src`) | ไม่พัง — `api/client.ts` อ่านแค่ `error` · ฟิลด์ `guestMerge`/`code` ที่เพิ่มถูกเมิน · `rejoinFailed { message }` และ `rejoined` รูปเดิม · `403` ของสมาชิกถูกปิดขึ้นข้อความจาก server · Apple ลองใหม่เฉพาะ `401` |

### สัญญา

| เรื่อง | ผล |
|---|---|
| GA-12 | ด่านเดียวครบทุกทางที่คืนสมาชิกเดิม · สมาชิกถูกปิดคั่นกลางก่อนล็อกแถว → `403` และแถว guest ไม่ถูกแตะ (probe) · คำขอซ้อน 3 ตัวด้วย guest เดียว × 25 รอบ: รวม = `merged+none+none` 25/25 · อัปเกรด = `upgraded+none+none` 25/25 |
| GA-13 | ตรงทุกข้อ (เจ้าของ · บัญชีอื่น · ที่นั่งซ้ำ · หัวห้องผูกกับ pid จึงตามที่นั่ง · ตัวนับรายงานย้าย · อ่านฐานก่อนแล้วตรวจแบบ sync) — ยกเว้นผลข้างเคียง #116 |
| `rejoinRoom()` ไม่ส่ง `account` = ข้ามการตรวจ | **ไม่เป็น finding** — ผู้เรียกจริงมีที่เดียว (`roomHandlers.js`) และส่ง object เสมอ · `userId` ว่าง = ปฏิเสธ · แนะนำให้บังคับพารามิเตอร์ตอนแก้ #116 (ไม่บังคับ) |
| MD-14 | 4 guest + รายงานตรง รวมเข้าสมาชิกเดียว: 13 แถว · total 13 · ผู้รายงานไม่ซ้ำ 2 (ผู้รายงานที่รวมกันนับ 1) · `limit=2` ยังได้ยอดทั้งบัญชี · ปิดจาก id guest → ปิดสมาชิก socket หลุด แถว guest ไม่ถูกปลุก (ชุด `admin-reports`) |
| ความเร็ว query รายงาน (ไม่มี index) | users 100k · reports 300k: `pending/100` 4 → 128 ms · `all/500` 194 → 293 ms · users 20k · reports 50k: 4 → 27 ms · 41 → 56 ms — รับได้สำหรับหน้าแอดมิน · โตตามจำนวนรายงานทั้งหมด |
| GA-6 กรอบ | คง `source`/`season_id`/`acquired_at` · ซ้ำไม่ซ้อน · ไม่ใส่ให้เอง · ย้ายได้ตอน `betaFrame` ปิด · ในทรานแซกชันเดียวกับเหรียญ |
| #109 / #65 | ค่าทุกรูปของ `limit` ได้ 200 |
| #115 | `.env.example` มี `REPORT_CONTEXT_RETENTION_DAYS=90` พร้อมคำอธิบายตรง MD-12 |

### mutation (preload นอกรีโป · ไฟล์จริงไม่ถูกแตะ · sha256 ของ 330 ไฟล์ใน `server/` `tests/` `mobile/src/` `.env.example` ตรงเดิม)

31 ตัว · **จับได้ 28 · รอด 3** — #113 4/4 · GA-12 5/6 · GA-6 6/6 · GA-13 6/8 · MD-14 4/4 · `limit` 3/3
ที่รอดไม่นับเป็นช่อง: ถอด `assertMemberActive` ทางชน `23505` ของอัปเกรด (ด่านใน `mergeOrPlainLogin` ยังตอบ `403` — ต่างแค่ล็อกแถว guest โดยไม่แก้) · ถอดตัวกันเจ้าของที่นั่งเปลี่ยนคั่นกลาง (ไม่มีทางทำให้เกิดด้วยกติกาวันนี้) · ยอมให้ `userId` ว่าง (ไปไม่ถึง — `userReady` ไม่คืนค่าว่าง)

## Verified File Manifest

QA ไม่แก้โค้ดหรือเทสต์
- **โค้ด**: `server/src/auth/authService.js` · `guestUpgrade.js` · `api/controllers/authController.js` · `reportController.js` · `api/middlewares/errorHandler.js` · `shared/errors.js` · `shared/clampLimit.js` · `db/repositories/userRepository.js` · `reportRepository.js` · `walletRepository.js` · `game/RoomManager.js` · `realtime/handlers/roomHandlers.js` · `.env.example`
- **เทสต์**: `tests/rejoin-merge.test.js` (ใหม่) · `guest-upgrade` · `admin-reports` · `wallet-history` · `security-headers` · `whoami-switch` (เปลี่ยนให้ rejoin จากบัญชีเจ้าของที่นั่ง — ถูกตามสัญญาใหม่) · `run.js`
- **อ่านเทียบ**: `server/admin/reports.js` · `auth/sessionRevocation.js` · `realtime/index.js` · `handlers/reportHandlers.js` · `mobile/src/{api,auth,game,realtime}`

## Per-Task Results

| งาน | ผล | หลักฐาน |
|---|---|---|
| GA-6 ย้ายกรอบ (T-1404 🔒) | ✅ Verified | เทสต์ + mutation 6/6 |
| GA-12 (T-1403 🔒 · T-1404 🔒) | ✅ Verified | เทสต์ + probe แข่ง/ปิดคั่นกลาง |
| GA-13 (ส่วนเพิ่มของ T-1404 · #111) | ⚠️ Partial | กติกาเจ้าของที่นั่งผ่าน · **#116** ถอยหลังในเส้น rejoin ของทุกคน |
| GA-14 | ✅ Verified | ตามหนึ่งชั้น · สายลึกกว่านั้นไม่ตามต่อ + log |
| MD-14 server (T-2406) | ✅ Verified | เทสต์ + probe หลาย guest + วัดเวลา |
| MD-14 หน้าแอดมิน (T-2402) | ⚠️ Partial | หน้าเดิมใช้ได้กับรูปคำตอบใหม่ แต่ส่วนของ MD-14 ยังไม่ทำ → #118 |
| #109 · #65 (T-404) | ✅ Verified | รันจริง + mutation 3/3 |
| #113 | ✅ Verified | mutation 4/4 |
| #115 (`.env.example`) | ✅ Verified | อ่านเทียบ MD-12 |

## Issues Found

**เปิดใหม่** #116 (Medium · ของ diff นี้) · #117 (Important · ของเดิม) · #118 (Low) · #119 · #120 (Info) — รายละเอียดใน [Open Issues](#open-issues--all-phases) · **ปิด** #109 · #110 · #111 · #113 · #114 · #115 เฉพาะ `.env.example`

**ชี้ให้ `security`**: #117 · ตรวจซ้ำ `security.md` #64 · #65 (QA ปิดแทนไม่ได้) · login/รวมบัญชี/rejoin เปลี่ยนหลังด่าน 🔒 รอบก่อน

## Review Outcome

**Status:** ⚠️ Partial (TARGETED)

- ✅ GA-6 กรอบ · GA-12 · GA-14 · MD-14 (server) · #109/#65 · #113 · #115 · ⚠️ GA-13 (#116) · MD-14 หน้าแอดมิน (#118)
- **ปล่อยขึ้น Render (`beta`) ได้ไหม**: **ยังไม่แนะนำ** จนกว่าจะแก้ #116 (หนึ่งบรรทัด + เทสต์) แล้วตรวจซ้ำ TARGETED · #117 ไม่ได้เกิดจาก diff นี้ (ปล่อยหรือไม่ก็มีอยู่) แต่เป็นเรื่องด่วนกว่าและอยู่ไฟล์/handler เดียวกัน ควรแก้พร้อมกัน
- 🔒 **Security gate**: คงไว้ — T-1403 · T-1404 มีโค้ด auth/บัญชีเปลี่ยนหลัง `security` ตรวจ
- **ด่านกลไก**: ผ่าน ยกเว้น `security_scan` ของ `mobile/design/futdiva/` (ของเดิม)
- **ต้องให้คนตัดสิน**: รับ/ส่งกลับ/ปรับขอบเขต — แนะนำส่งกลับ `backend-engineer` (#116 + #117)
