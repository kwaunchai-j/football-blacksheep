# review/phase-25.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-19 โดย `qa-engineer` ตอนเปิดรอบ FULL T-2725 · T-2726 · T-2108 · T-2109 · ครอบรอบ **TARGETED 2026-12-12 ตรวจแก้ #96 → T-2106 (✅ Verified (TARGETED))** · `Open Issues — all phases` · `Unverified Behaviour` · `Knowledge sync` · `Change Log` ยังอยู่ใน `review.md` (ไม่ถูกย้าย)

---

### หัวไฟล์สรุปรอบ (เดิมอยู่บนสุดของ `review.md`)

**รอบ QA ล่าสุด**: **2026-12-12 · verify mode: TARGETED · ขอบเขต: ตรวจแก้ #96 ก่อน build dev client — `HeadsUpScreen.tsx` + `headsup-screens-test.tsx` → T-2106 (ต้องคง verified) · ผล: ✅ Verified (TARGETED)** — ✅ T-2106 (คงเดิม · ไม่มีสถานะเปลี่ยน) · **ปิด #96** (ก · ข · ง) · เปิด #97 (Low · เคสถ้อยคำรายงานจากจอใบ้คำ) · typecheck/lint exit 0 · `npm test -w mobile` 836/836 · gate PASS · ดู [Review Outcome](#review-outcome) · วันที่ 2026-12-12 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน**
**รอบก่อนหน้า**: TARGETED 2026-12-12 ตรวจซ้ำหลังคำตัดสินของผู้ใช้ (#92 → T-2804 · #93 · #94 · #95 → T-2106 · ✅ Verified (TARGETED)) — ย้ายแบบ verbatim ไป [`review/phase-24.md`](review/phase-24.md) แล้ว · รอบ FULL 2026-12-12 redesign + Heads Up อยู่ [`review/phase-23.md`](review/phase-23.md) · รอบเก่ากว่านั้นอยู่ที่ `review/phase-1.md`…`phase-22.md`
**งาน DEV ที่ตรวจในรอบนี้** (ยังไม่ commit · working tree): แอป `mobile/` 2 ไฟล์ — `src/screens/HeadsUpScreen.tsx` · `__tests__/headsup-screens-test.tsx` · **ไม่มีไฟล์ใต้ `server/` หรือ `tests/` ใหม่กว่ารอบก่อน** (`find -newer review/phase-23.md` ว่าง) · ไม่มี migration

> **เกณฑ์ที่รอบนี้ใช้เทียบ** คือเอกสารใน Knowledge repo (`C:\football-blacksheep-knowledge`) ฉบับล่าสุด (อ่านอย่างเดียว): `design.md` §3.17 **RM-19** (3.5) **(3.5 ก)** กล่องยืนยันออกกลางเกม **(3.5 ข)** การเอียงถูกบล็อกระหว่างแฟลช (3.6)
> Target `review.md` Open Issues #96 · #97 · `security.md` #56 (Low · ฝั่ง server) · Unverified #73 · #76 · #77 · #78 — QA ไม่ทำแทน ไม่ปิด/ไม่ให้ระดับข้อของ `security`


---

## Verification Summary — 2026-12-12 (TARGETED · ตรวจแก้ #96 ก่อน build dev client — T-2106)

> วันที่ 2026-12-12 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน** · ค่าลับ/โฮสต์จริงไม่ถูกเขียนในเอกสารนี้

**Verify mode: TARGETED** · ขอบเขต = #96 เท่านั้น → T-2106 ต้องคง verified · ไฟล์ที่เปลี่ยน 2 ไฟล์: `mobile/src/screens/HeadsUpScreen.tsx` · `mobile/__tests__/headsup-screens-test.tsx` · ไม่ขยายไปงานอื่น
**effort**: อ่านโค้ด `HeadsUpScreen.tsx` ทั้งไฟล์เทียบ RM-19 (3.5 ก)(3.5 ข)(3.6) (`design.md` §3.17 ฉบับปัจจุบัน) · อ่านเคสใหม่ 4 เคส + เคส #93 ที่แก้ · **mutation 12 ตัว + 1 เคสตรวจเพิ่มของ QA** (ทำบนสำเนาไฟล์ใน scratchpad แล้วคืนไฟล์จริง — ตรวจ sha256 ก่อน/หลังตรงกัน) · ตรวจ `eslint-disable` ใหม่ · รันด่านกลไกทีละขั้น
**deterministic_gate**: ไม่มีชุดหลักฐานส่งมา → ตามคำสั่ง session: รัน typecheck → lint → `npm test -w mobile` → `static-analysis-gate.js` เองทีละขั้น · `security_scan` ไม่ใช่การรับรองความปลอดภัย

### ด่านกลไก (QA รันเอง · ทีละขั้น)

| ขั้น | ผล |
|---|---|
| `npm run typecheck -w mobile` | ✅ exit 0 |
| `npm run lint -w mobile` | ✅ exit 0 (0 warning) |
| `npm test -w mobile` | ✅ **836/836 (46 ชุด)** — เพิ่ม 3 เคสจาก 833 |
| `node .claude/scripts/static-analysis-gate.js` | ✅ **PASS** (lint · typecheck · build · test · security_scan · dependency_scan) |
| `server/` · `tests/` | ✅ ไม่เปลี่ยน — `find server tests -newer review/phase-23.md` = 0 ไฟล์ (ใต้ `mobile/` ใหม่กว่าแค่ 2 ไฟล์ข้างบน) จึงไม่รัน `test:db` |

### โค้ดเทียบ RM-19 (3.5 ก)(3.5 ข)

| กติกา | ผล | หลักฐาน |
|---|---|---|
| (3.5 ก) เปิดกล่อง = นาฬิกาหยุด · หมดเวลาไม่ได้ | ✅ | `openLeave`: `tick()` ก่อน แล้ว `pause()` ถ้ากำลังเล่น · `pausedByLeave` เก็บว่ากล่องเป็นคนหยุด |
| (3.5 ก) ปิดช่อง "เปิดซ้ำ" | ✅ (**#96 ง**) | `leaveOpenRef` ตั้งใน `setLeave` เป็นทางเดียว · `if (leaveOpenRef.current) return;` ต้นฟังก์ชัน → ไม่เขียน `pausedByLeave` ทับ · ref (ไม่ใช่ state) จึงอ่านได้ใน handler ที่จับค่าเก่าของ `BackHandler` |
| (3.5 ก) กล่องเปิดตอนหลังเส้นตายก่อน interval เดิน | ✅ (**#96 ง**) | `e?.tick()` ก่อน → ถ้า `ended` ก็ `return` ไม่เปิดกล่อง → effect "รอบจบ" พาไปจอหมดเวลา + `/finish` ครั้งเดียว (อาการ "กล่องขึ้นทับจอหมดเวลา · ยืนยัน = ไม่เห็นสรุปทั้งที่ `/finish` ถูกเรียกแล้ว" ที่ #96 ง บันทึกไว้ ไม่เกิดอีก) · effect เคลียร์ `leaveOpenRef` ตอนรอบจบด้วย |
| (3.5 ก) ยกเลิก = เล่นต่อ + ตัวตรวจเอียงต้องตั้งตรงใหม่ | ✅ | `cancelLeave` → `engine.resume()` เฉพาะที่กล่องหยุดเอง · ถ้าเปิดจากจอพัก ยกเลิกแล้วยังพัก (เคสเดิมผ่าน) |
| (3.5 ก)/(3.6) ยืนยัน = ทิ้งรอบ ไม่เรียก `/finish` | ✅ (**#93**) | `confirmLeave`: `finishRun++` · `finishedFor = engine` · `pause()` · `setAbandoned(true)` → `return null` ทุกจอ (ไม่วาดการ์ด/จอพักกะพริบ · `HeadsUpPlay` ถูกถอด = interval 100 ms ที่เป็นทางเดียวที่จะทำให้รอบจบ หยุดทันที) · แล้ว `goHome()` |
| (3.5 ข) เอียงถูกบล็อกระหว่างแฟลช | ✅ (**#96 ข**) | `createHeadsEngine({ …, flashMs: ANSWER_FLASH_MS })` ใน `onReadyDone` · เคสจอใหม่ผูก screen → engine |

### `eslint-disable-next-line react-hooks/exhaustive-deps` ของ effect ปุ่มย้อนกลับ

- มีเหตุผลเขียนกำกับคอมเมนต์ และ **ใช้จริง**: `eslint --no-inline-config` ให้ warning เดียวตรงบรรทัดนั้น (`missing dependencies: 'backToSetup' and 'openLeave'`) · `--report-unused-disable-directives` ไม่ฟ้อง → ไม่ใช่คำสั่งที่เหลือค้าง · ขอบเขตแค่บรรทัดเดียว (ไม่ใช่ทั้งไฟล์)
- เหตุผล "อ่านจาก ref + setState เท่านั้น" ถูกตามโค้ด: `openLeave` อ่าน `leaveOpenRef` · `engineRef` · `pausedByLeave` และเรียก `setLeave` (เขียน ref + `setLeaveOpen` ที่คงที่) · `backToSetup` ใช้ setter + `finishRun` · ไม่มีตัวไหนจับ state ของ render เก่า → handler ที่ลงทะเบียนตาม `[phase]` ไม่ใช้ค่าเก่า · **รับได้**

### mutation (บนสำเนาใน scratchpad · คืนไฟล์จริงแล้ว sha256 ตรง · ไม่มีไฟล์แอป/เทสต์ถูกแก้ค้าง)

รันเฉพาะ `headsup-screens-test.tsx` (55 เคส) ต่อหนึ่งตัวแปร

| # | ตัวแปร | ผล | เคสที่จับ |
|---|---|---|---|
| M1c | ถอด `setAbandoned(true)` | ✅ KILLED 1 | "confirming marks the round abandoned … (#93)" |
| M2 | `flashMs: 0` ที่จอ | ✅ KILLED 1 | "tilt is blocked during the answer flash … (#96)" |
| M2b | ถอด `flashMs` ทิ้ง | ✅ KILLED 1 | เคสเดียวกัน |
| M3 | ถอด `if (leaveOpenRef.current) return;` | ✅ KILLED 1 | "a second open while the dialog is already open … (#96)" |
| M3b | `setLeave` ไม่เขียน `leaveOpenRef` | ✅ KILLED 1 | เคสเดียวกัน |
| M4a | `openLeave` ไม่ `tick()` | ✅ KILLED 1 | "✕ pressed after the deadline but before the next clock tick … (#96)" |
| M4b | ถอด `if (… === 'ended') return;` | ✅ KILLED 1 | เคสเดียวกัน |
| M5 | `cancelLeave` ไม่ `resume()` | ✅ KILLED 3 | เคสเดิมของกล่องออก |
| M1 | ถอด `finishedFor` + `pause()` ออกจาก `confirmLeave` (M93 ตัวเดิมของรอบก่อน) | ⚪ รอด 55/55 | — (ดูด้านล่าง) |
| M1a | ถอดเฉพาะ `finishedFor` | ⚪ รอด | — |
| M1b | ถอดเฉพาะ `pause()` | ⚪ รอด | — |
| M1d | ถอด `finishRun++` ใน `confirmLeave` | ⚪ รอด | — |

**ทำไม M1/M1a/M1b/M1d รอด และไม่ใช่ช่องของเทสต์:** QA เพิ่มเคสตรวจของตัวเอง (ไฟล์ชั่วคราว ลบแล้ว) — ยืนยันออกตอน 55 วิ ขณะจอยังไม่ถูกถอด, เลื่อนนาฬิกาเลยเส้นตาย 10 นาที, ป้อนสัญญาณเอียงล่าช้า + `AppState` ไม่ active — แล้วดู `/finish`: **ผ่านบนโค้ดจริง และรอดทั้ง M1/M1a/M1b เหมือนกัน** → ทางที่ทำให้รอบจบหลังยืนยันปิดอยู่แล้วโดยสามชั้นอื่น: (1) `openLeave` หยุดเอนจินไว้ตั้งแต่เปิดกล่อง (เอนจินที่หยุดไม่ `tick` ไปจบ) (2) `setAbandoned` ถอด `HeadsUpPlay` = ไม่มี interval (3) `finishRun` เป็นเรื่องของ `/finish` ที่ค้างระหว่างบิน ซึ่งเกิดไม่ได้ขณะอยู่ใน phase `play` · บรรทัดใน `confirmLeave` จึงเป็นรั้วซ้ำ (defense-in-depth) ที่ **ไม่มีทางสังเกตผ่านจอได้** — mutant สมมูล ไม่ใช่เทสต์หลวม · **การถอยหลังจริงของ #93 (ถอด `setAbandoned`) ถูกจับแล้ว (M1c)** · ข้อ 1 ของงานแก้ ("หลัง Confirm จอไม่วาดอะไรและ `/finish` = 0") เป็นจริง

### ช่องที่ยังเหลือ (ไม่บล็อก) → #97

- #96 (ค) เดิม: **ไม่มีเคสเปิดกล่องรายงานจากจอใบ้คำเทียบถ้อยคำ UX-12** — งานแก้รอบนี้ไม่ได้ครอบข้อนี้ (ไฟล์ที่เปลี่ยนมีแค่ 2 ไฟล์ข้างบน; `redesign-t2804-test.tsx:106` และ `lobby-screen-test.tsx:115` ยังเทียบแค่ห้องรอ) · คอมโพเนนต์เดียวกัน (`ReportPlayerButton`) จึงยังถูก · แยกเป็น **#97 (Low)** แทนการปิดเงียบ ๆ

## Verified File Manifest

อ่านจริงทุกไฟล์ · ไม่มีไฟล์แอป/เทสต์ถูกแก้โดย QA (mutation ทำบนสำเนา แล้วคืนไฟล์ · เคสตรวจเพิ่มเป็นไฟล์ชั่วคราว ลบแล้ว)
- **โค้ดแอป (1)**: `mobile/src/screens/HeadsUpScreen.tsx` (`openLeave` · `cancelLeave` · `confirmLeave` · `setLeave` · `leaveOpenRef` · `abandoned` · effect รอบจบ · effect `BackHandler` + `eslint-disable`)
- **เทสต์ (1)**: `mobile/__tests__/headsup-screens-test.tsx` (เคส #93 ที่แก้ · เคส flash wiring · เคส second open · เคส ✕ หลังเส้นตาย · `mockNav.hold`)
- **อ่านประกอบ (ไม่เปลี่ยน)**: `mobile/src/screens/headsup/HeadsUpRound.tsx` (interval 100 ms) · `mobile/src/game/headsupEngine.ts` (`tick` · `pause` · `flashMs`) · `mobile/src/components/ConfirmDialog.tsx`
- **เอกสาร (อ่านอย่างเดียว)**: Knowledge `design.md` RM-19 (3.5)(3.5 ก)(3.5 ข)(3.6)

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| **T-2106** | ✅ Verified (คงเดิม) | RM-19 (3.5 ก)(3.5 ข) ตรงโค้ด · #96 ก/ข/ง ปิด (mutation 8/8 ของตัวที่สังเกตได้ถูกจับ · 4 ตัวที่รอดเป็น mutant สมมูล) · ชุดแอป 836/836 · gate PASS · ส่วนเครื่องจริงอยู่ Unverified 78 (ฎ) |
| T-2804 · T-2802 · T-2803 · T-2723 | ✅ Verified (ไม่เปลี่ยน · นอกขอบเขตรอบนี้) | ไม่มีไฟล์ของงานเหล่านี้เปลี่ยน · เทสต์ผ่านทั้งชุด |

## Issues Found

**รอบ TARGETED 2026-12-12 (แก้ #96)**: ไม่มี Critical/Important · **ปิด #96** (ก · ข · ง) · **เปิด #97** Low (เคสถ้อยคำรายงานจากจอใบ้คำ — ส่วน (ค) ของ #96 ที่งานแก้ไม่ได้ครอบ · ไม่บล็อก) · ไม่เพิ่ม/ไม่เปลี่ยน 🔒

## Review Outcome

**Status:** ✅ Verified (TARGETED)

- **ขอบเขต**: #96 → T-2106 · ไม่ขยาย · server/`tests/` ไม่เปลี่ยนตั้งแต่รอบก่อน
- ✅ **T-2106** (คงเดิม · ไม่มีสถานะเปลี่ยน) · T-2804 · T-2802 · T-2803 · T-2723 ไม่เปลี่ยน (✅)
- ด่านกลไก: typecheck/lint แอป exit 0 · `npm test -w mobile` **836/836 (46 ชุด)** · gate **PASS** · `test:db`/`npm test` ราก ไม่รัน (ไม่มีไฟล์ server/tests ใหม่กว่ารอบก่อน)
- **ปิด**: #96 (ก · ข · ง) · **เปิดใหม่**: #97 (Low · ไม่บล็อก)
- 🔒 **Security gate**: ไม่เพิ่ม ไม่ปลด — ไม่มีช่องรับข้อมูล/เก็บข้อมูลใหม่ · `security.md` #56 ยังเป็นของ `backend-engineer`/`security`
- **Unverified**: ข้อ 78 (ฎ) ไม่เปลี่ยน — ครอบกล่องออกจากเกม/ปุ่มย้อนกลับ Android ตอนกล่องเปิดบนเครื่องจริง (ตรงกับที่ #96 ง แก้) · ต้อง build dev client ใหม่ก่อน T-2603
- **ต้องให้คนตัดสิน**: (1) คำตัดสิน FE ที่ยังเปิด 3 ข้อ (6 ฟอนต์ปุ่ม Google · 7 ออฟไลน์ปิดปุ่ม · 8 ตัวเลขที่ FE ตั้งเอง) — ค้างจากรอบก่อน (2) วันที่ 2026-12-12 ของรอบนี้ (3) #97 ทำตอนไหนหรือพัก
- **ผู้รับงานต่อ**: BA workspace (relay ลำดับ 113 — ตั้ง T-2804 → `verified` — ค้างอยู่ ยังไม่ได้ relay) · `frontend-engineer` (#97 · พัก) · `devops` (Unverified 78 · build dev client ใหม่)
