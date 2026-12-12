# review/phase-24.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-12 (วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) โดย `qa-engineer` ตอนเปิดรอบ TARGETED ตรวจแก้ #96 (T-2106) · ครอบรอบ **TARGETED 2026-12-12 ตรวจซ้ำหลังคำตัดสินของผู้ใช้ — #92 → T-2804 · #93 · #94 · #95 → T-2106 (✅ Verified (TARGETED))** · `Open Issues — all phases` · `Unverified Behaviour` · `Knowledge sync` · `Change Log` ยังอยู่ใน `review.md` (ไม่ถูกย้าย)

---

### หัวไฟล์สรุปรอบ (เดิมอยู่บนสุดของ `review.md`)

**รอบ QA ล่าสุด**: **2026-12-12 · verify mode: TARGETED · ขอบเขต: ตรวจซ้ำหลังคำตัดสินของผู้ใช้ — #92 เทียบ UX-12 ฉบับแก้ → T-2804 · #93 · #94 · #95 เทียบโค้ดและ RM-19 (3.5 ก)(3.5 ข) → T-2106 (ต้องคง verified) · ไม่ถอยหลังของตัวจับเวลา/จอเกมห้อง · ผล: ✅ Verified (TARGETED)** — ✅ T-2804 (จาก ⚠️) · ✅ T-2106 (คงเดิม) · **ปิด #92 · #93 · #94 · #95** · เปิด #96 (Low · ช่องของเทสต์) · ดู [Review Outcome](#review-outcome) · วันที่ 2026-12-12 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน**

**งาน DEV ที่ตรวจในรอบนี้** (ยังไม่ commit · working tree): แอป `mobile/` 11 ไฟล์ — `HeadsUpScreen.tsx` · `headsupEngine.ts` · `headsup/HeadsUpRound.tsx` · `headsup/HeadsUpSummary.tsx` · `Confetti.tsx` · `ReportPlayerButton.tsx` (คอมเมนต์) · เทสต์ `headsup-engine-test.ts` · `headsup-screens-test.tsx` · `headsup-api-test.ts` · `redesign-t2804-test.tsx` · `confetti-test.tsx` (ใหม่) · **ไม่มีไฟล์ใต้ `server/` หรือ `tests/` ใหม่กว่ารอบก่อน** (`find -newer review/phase-22.md` ว่าง) · ไม่มี migration

> **เกณฑ์ที่รอบนี้ใช้เทียบ** คือเอกสารใน Knowledge repo (`C:\football-blacksheep-knowledge`) ฉบับล่าสุด (อ่านอย่างเดียว):
> `uxui/design.md` **UX-12** (ฉบับแก้: ข้อความรายงานใหม่ใช้ทุกจอ) · UX-53 · **UX-54** (หยุดเวลาระหว่างถาม) · UX-58 · Change Log 2026-12-12 · `design.md` §3.17 **RM-19** (3.5) **(3.5 ก)** กล่องยืนยันออกกลางเกม **(3.5 ข)** การเอียงถูกบล็อกระหว่างแฟลช (3.6) · MA-17 (3) · `test-plan.md` TP-RM19 ข้อ 14–27
> Target `review.md` Open Issues #92–#95 · `security.md` #56 (Low · ฝั่ง server) · Unverified #73 · #76 · #77 · #78 — QA ไม่ทำแทน ไม่ปิด/ไม่ให้ระดับข้อของ `security`

---

## Verification Summary — 2026-12-12 (TARGETED · ตรวจซ้ำหลังคำตัดสินของผู้ใช้ — #92 → T-2804 · #93 · #94 · #95 → T-2106)

> วันที่ 2026-12-12 มาจากคำสั่งของ session — **ผู้ใช้ยังไม่ได้ยืนยัน** · ค่าลับ/โฮสต์จริงไม่ถูกเขียนในเอกสารนี้

**Verify mode: TARGETED** · ขอบเขต = (1) #92 เทียบ UX-12 ฉบับแก้ → T-2804 (2) #93 · #94 · #95 เทียบโค้ดและ RM-19 (3.5 ก) (3.5 ข) → T-2106 ต้องคง verified (3) ไม่ถอยหลังของตัวจับเวลา/จอเกมห้อง — ไม่ขยายไปงานอื่น · ไม่เปลี่ยน server
**effort**: อ่านโค้ดทุกไฟล์ที่เปลี่ยน (11 ไฟล์ — ดู Manifest) เทียบ `uxui/design.md` UX-12 · UX-54 · UX-53 และ `design.md` RM-19 (3.5)(3.5 ก)(3.5 ข)(3.6) ฉบับปัจจุบัน · อ่านเทสต์ใหม่ · **mutation 2 ตัว** (preload นอกรีโป — QA ไม่แก้ไฟล์แอป) เพื่อดูว่าเทสต์จับการถอยหลังของ #93 และการเดินสาย 3.5 ข ได้จริงไหม · รันด่านกลไกทีละขั้นตามคำสั่ง
**deterministic_gate**: ไม่มีชุดหลักฐานส่งมา → ตามคำสั่ง session: รัน typecheck → lint → `npm test -w mobile` → `static-analysis-gate.js` เองทีละขั้น (เครื่องช้า) · `security_scan` ไม่ใช่การรับรองความปลอดภัย

### ด่านกลไก (QA รันเอง · ทีละขั้น)

| ด่าน | ผล |
|---|---|
| `npm run typecheck -w mobile` | ✅ exit 0 (11 วินาที) |
| `npm run lint -w mobile` | ✅ exit 0 · ไม่มี warning/error |
| `npm test -w mobile` | ✅ **833/833 · 46/46 ชุด** (48 วินาที · รอบก่อน 823/823 · 45 ชุด → **+10 เคส +1 ชุด** = `confetti-test.tsx` + เคส leave/flash/#95) · ไม่มี `console.error`/`console.warn` ใน log |
| `node .claude/scripts/static-analysis-gate.js` | ✅ **PASS** (lint · typecheck · build · test · `security_scan` · `dependency_scan` ok · format ข้ามเพราะไม่มีคำสั่ง) |
| ไฟล์ใต้ `server/` · `tests/` ที่ใหม่กว่ารอบก่อน | **ไม่มี** — `find server tests -newer review/phase-22.md` (ไฟล์ที่ถูกเขียนตอนเปิดรอบ FULL ก่อนหน้า) ว่าง และ `-newer review.md` ว่าง · ไม่มี migration · จึงไม่รัน `npm test` ราก/`test:db` (ตามคำสั่ง) · ฐาน dev ไม่ถูกแตะ |
| ไฟล์แอปที่ใหม่กว่า `review.md` รอบก่อน | 11 ไฟล์ (รายการใน Manifest) — ตรงกับรายการที่ session แจ้งทุกไฟล์ · ไม่มีไฟล์แอปอื่นเปลี่ยน → ตัวจับเวลา/จอเกมห้อง (`CountdownTimer` · `RoomFrame` · จอเกมห้องทุกจอ) **ไม่ถูกแตะ** · เทสต์ของจอเหล่านั้นผ่านทั้งหมดในชุด 833 |
| ของที่ค้าง | ไม่มี process ค้าง (jest ทุกรอบจบเอง · `netstat` ไม่พบ `:45998` / `:54330` / `:8081` / `:3000`) · ไฟล์ mutation อยู่ใน scratchpad เท่านั้น · QA ไม่ได้แก้ไฟล์แอป/เทสต์ใด |

### #92 — ถ้อยคำรายงาน (เทียบ UX-12 ฉบับแก้ 2026-12-12)

| ข้อตรวจ | ผล | หลักฐาน |
|---|---|---|
| UX-12 บอกอะไรตอนนี้ | อ่านจริง | `uxui/design.md` แถว UX-12: "ข้อความรายงาน**ทุกจอ** (ผู้ใช้ 2026-12-12: 'ใช้ข้อความใหม่ทุกจอ' · review #92) รวมจอใบ้คำ" · หัว "รายงาน {ชื่อ}?" · เนื้อความ "ชื่อของผู้เล่นคนนี้และรหัสห้องจะถูกส่งให้ทีมงานดู รวมคำใบ้ที่เขาพิมพ์ไว้ในห้องนี้ (ถ้ามี) · การรายงานไม่มีผลอัตโนมัติ ทีมงานเป็นคนตรวจเอง" · เกณฑ์รับ: ตรงข้อมูลที่ส่งจริง · **ไม่มีข้อความแบบ "คำใบ้ล่าสุด" เหลือ** |
| โค้ดตรง | ✅ | `ReportPlayerButton.tsx:33-34` ตรงทุกตัวอักษร · คอมโพเนนต์เดียวที่ `LobbyScreen.tsx:113` และ `ClueScreen.tsx:108` ใช้ (ไม่มี prop ให้แยกข้อความ) → ทุกจอได้ข้อความเดียวกันโดยโครงสร้าง |
| ไม่มีข้อความเดิมเหลือ | ✅ | `grep "คำใบ้ล่าสุด"` ทั้ง `src/` และ `__tests__/` = 0 |
| ตรงข้อมูลที่ส่งจริง | ✅ | รอบก่อนยืนยันแล้วว่า server เก็บ ชื่อ + รหัสห้อง + คำใบ้ดิบทุกคำของคนนั้น (`reportHandlers.js` · ไม่เปลี่ยนตั้งแต่รอบก่อน) → ข้อความไม่สัญญาลงโทษอัตโนมัติ ไม่ใส่ตัวเลข/หน่วยของเพดาน (ผลมาจาก server ทั้งหมด) |
| เทสต์ | ✅ (มีช่องเล็ก → #96) | `redesign-t2804-test.tsx` "the report dialog uses the confirmed UX-12 wording" · `lobby-screen-test.tsx:115` · เคสจอใบ้คำเดิม (ปุ่มต่อคน · ส่งแค่ pid) ผ่าน · **ยังไม่มีเคสที่เปิดกล่องจากจอใบ้คำแล้วเทียบถ้อยคำ** — ปลอดภัยเพราะคอมโพเนนต์เดียวกัน แต่ถ้ามีใครแยกข้อความรายจอภายหลัง เทสต์จะไม่เห็น |

**สรุป #92: ✅ ปิด** · UX-12 ฉบับแก้ตรงโค้ดทั้งสองจอ → **T-2804 → verified** (เกณฑ์ที่ค้างรอบก่อนคือข้อนี้ข้อเดียว)

### #93 · #94 · #95 และ RM-19 (3.5 ก)(3.5 ข)

| กติกา / ข้อ | ผล | หลักฐาน |
|---|---|---|
| **3.5 ก** หยุดเวลาระหว่างกล่อง | ✅ | `openLeave` → `engine.pause()` เมื่อกำลัง `playing` (จำไว้ใน `pausedByLeave`) · `pause()` เรียก `tick()` ก่อน แล้วตั้ง `paused` + `detector.disarm()` · ระหว่าง `paused`: `answer`/`feedTilt` คืนเงียบ (`status !== 'playing'`) · `tick()` ไม่ทำอะไร (ตรวจเฉพาะ `playing`) → **หมดเวลาเกิดไม่ได้** · interval ของ `HeadsUpPlay` หยุดเมื่อ `status !== 'playing'` |
| 3.5 ก ยกเลิก = เล่นต่อ + ไม่พร้อมจนตั้งตรง | ✅ | `cancelLeave` → `resume()` เฉพาะที่กล่องเป็นคนหยุดเอง · `resume()` ตั้ง `deadline = now + remainingMs` · `detector.disarm()` · `tapOpenAt = t + 300` · เปิดจากจอ "พักเกมอยู่" แล้วยกเลิก = ยังพัก (ไม่เล่นต่อเอง) · เทสต์ "the dialog stops the clock…" (เหลือ 40 วินาทีหลังพัก 10 นาที · เอียงตอนยังไม่ตั้งตรง = ไม่นับ · ตั้งตรงแล้วเอียง = นับ) · "opening it from the pause screen and cancelling leaves the game paused" |
| 3.5 ก ยืนยัน = ทิ้งรอบ ไม่เรียก `/finish` (**#93**) | ✅ ตามโค้ด · ⚠️ เทสต์จับไม่ได้ (→ #96) | `confirmLeave`: `finishRun.current++` (ทิ้งผลที่ค้าง) · `finishedFor.current = engineRef.current` (effect "รอบจบ" ข้าม `/finish`) · `engine.pause()` (หยุดนาฬิกา · ถ้าเลยเส้นตายแล้วจบรอบ แต่ `finishedFor` กัน `/finish`) · แล้ว `goHome()` · ไล่ทางที่ #93 เคยรั่ว (ยืนยันในเสี้ยววินาทีสุดท้าย แล้ว interval เดินต่อระหว่างแอนิเมชันถอย) → ปิดครบ: นาฬิกาหยุด + ธง `finishedFor` ตั้งก่อนเดินทาง · เคส "confirming marks the round abandoned…" ผ่าน · **แต่ mutation (ถอดสองบรรทัดนี้ออก) รอด** — ดูด้านล่าง |
| **3.5 ข** การเอียงถูกบล็อกระหว่างแฟลช | ✅ | `createHeadsEngine({ flashMs })` → `visibleAt = t + flashMs` ทุกครั้งที่เปลี่ยนใบ (`resume()` ตั้ง `visibleAt = t`) · `answer` ทิ้งเมื่อ `t < visibleAt` (ทั้งแตะและเอียง) · `feedTilt` ไม่ป้อนตัวตรวจระหว่างแฟลช (จึงไม่เลื่อนการ์ดและไม่ปลด/ตั้ง armed ผิด) · `HeadsUpScreen` ส่ง `flashMs: ANSWER_FLASH_MS` (= 650 ms เท่าที่จอใช้ซ่อนชื่อ) · เคสระดับ engine 2 เคส ("tilt is ignored while the flash hides the next name; it counts again once the name is visible and the phone was upright" · "taps are ignored for the whole flash too") ผ่าน |
| 3.5 / 3.6 เดิมไม่ถอย | ✅ | เคสเดิมของ engine ผ่านทั้งหมด (ใบละหนึ่งคำตอบ · แตะปลดเอียง · ล็อก 300 ms · หมดเวลาไม่รับ · พัก 20 วิ + 5 นาที → เหลือ 40) · ปุ่ม "ถูก/ข้าม" ปิดระหว่างแฟลช (`disabled={locked}`) |
| **#94** `Confetti` เคารพลดการเคลื่อนไหว (MA-17) | ✅ | `Confetti.tsx` ใช้ `useReduceMotion()` (ตัวเดียวกับ `FieldOrb`/`BootOverlay`/`QueueScreen`) → `true` = `return null` (ไม่โปรย ไม่ตั้ง `Animated`) · effect หยุด/ล้างอนิเมชันเมื่อสถานะเปลี่ยน · ผลชนะสื่อด้วยข้อความบนจอผลอยู่แล้ว · `confetti-test.tsx` 2 เคส (ปกติ = มี overlay · ลดการเคลื่อนไหว = ไม่มี) · ข้อสังเกต: ก่อนคำตอบ `isReduceMotionEnabled` มาถึง ค่าเริ่มเป็น `false` (ธรรมเนียมของ hook ทั้งแอป) แต่ชิ้นแรกอยู่ที่ `opacity 0` จึงไม่เห็นก่อนสถานะมาถึง |
| **#95 (ก)** โหมด `full` สรุปไม่พูดถึงกรอบ | ✅ | `HeadsUpScreen` อ่าน `features.betaFrame` ผ่าน `useFeatures` (ไม่ฝังค่า — RM-8) ส่งเป็น `frameEnabled` → `FrameBlock` คืน `null` ก่อนดูสถานะ `/finish` ทุกกรณี · ผลเกม/รายการการ์ดยังอยู่ · เคส `it.each` 400/429/network ใน `full`: ไม่มี `headsup-frame-*` · ไม่มีปุ่มลองอีกครั้ง · JSON ของจอไม่มีคำว่า กรอบ/Beta · เคส `beta` เดิม (400 → "ไม่นับเป็นเกมที่เล่นจบ" · 500 → ลองซ้ำ/ลองอีกครั้ง · `granted:false` → ไม่มีกล่อง) ผ่านทั้งหมด · `/finish` ยังถูกเรียกใน `full` (เรียกฝั่ง server ได้ตามเดิม ไม่ใช่ข้อผิด — เป็นการเรียกที่ไม่แสดงผล) |
| **#95 (ข)** ชื่อเคสล้าสมัย | ✅ | `redesign-t2804-test.tsx:101` "result has no 'got beta frame' bar unless the server sent betaFrameGranted (UX-59 approved · T-2723)" · `grep unapproved/not approved` = 0 |
| token ปลอมใน `headsup-api-test.ts` · `headsup-screens-test.tsx` | ✅ | ตอนนี้ประกอบจาก `['hd1','…','placeholder-mac-not-a-secret'].join('.')` — ไม่ใช่ค่ารูป token จริง · ไม่มีความลับ |
| คอมเมนต์ใน `ReportPlayerButton.tsx` | ✅ | บรรทัด 12 บันทึกคำตัดสิน "ใช้ข้อความใหม่ทุกจอ (#92 · UX-12)" ตรงโค้ดและเอกสาร |

### mutation (preload นอกรีโป · ไม่แก้ไฟล์แอป)

วิธี: คัดลอก `HeadsUpScreen.tsx` ไป scratchpad (ปรับ import เป็นพาธเต็ม) แก้ 1 จุด แล้วชี้ `jest --moduleNameMapper` ให้เทสต์ใช้สำเนา — ยืนยันว่าสำเนาถูกใช้จริง (stack trace ของความพยายามแรกชี้ไฟล์ใน scratchpad)

| ตัว | สิ่งที่ถอด | เทสต์ที่ควรจับ | ผล |
|---|---|---|---|
| M93 | `confirmLeave`: ถอด `finishedFor.current = engineRef.current` + `engine.pause()` (ยังมี `goHome()`) | "confirming marks the round abandoned … never calls /finish (#93)" | **รอด** (ผ่าน 1/1) — เคสผ่านแม้ไม่มีรั้ว → **ไม่ได้ตรึง** สิ่งที่ชื่อบอก · เหตุที่น่าจะเป็น (QA อ่านไม่ได้พิสูจน์): ในชุดเทสต์ `goHome()` พาไปจอ home แล้วถอด `HeadsUpScreen` ทันที ไม่มีช่วงแอนิเมชันถอยแบบเครื่องจริงที่ interval ยังเดิน |
| M3.5ข | ถอด `flashMs: ANSWER_FLASH_MS` ออกจาก `createHeadsEngine(...)` ใน `onReadyDone` | ไม่มีเคสระดับจอที่เอียงระหว่างแฟลช | **รอด** (52/52 ผ่าน) — ตรรกะของ engine มีเคสครบ (จับได้ที่ engine) แต่การ "เดินสาย" จากจอไปถึง engine ไม่มีเคสคุม |

ทั้งสองตัวเป็นช่องของเทสต์ ไม่ใช่บั๊กของผลิตภัณฑ์ — โค้ดวันนี้ถูกตามที่อ่าน (และ engine ระดับหน่วยตรึงกติกาไว้แล้ว: "pausing right at the deadline ends the round instead of pausing it") · บันทึกเป็น #96 (Low)

### คำตัดสินที่ frontend ทำเอง 8 ข้อ (รอบก่อน) — สถานะหลังคำตัดสินของผู้ใช้ 2026-12-12

| ข้อ | สถานะ |
|---|---|
| 1 ตัวจับเวลา Heads Up ไม่มีช่วงเหลือง (UX-53) | **ปิด** — ผู้ใช้: "คงตาม UX-53" |
| 2 จอนับ 3 + หมดเวลาแนวนอน | **ปิด** — ผู้ใช้ยอมรับ |
| 3 กล่องยืนยันออกไม่หยุดนาฬิกา (ข้อสังเกตของ QA) | **ปิด** — ผู้ใช้ "หยุดเวลาไว้ระหว่างถาม" = RM-19 (3.5 ก) · โค้ดตรง (ตารางด้านบน) |
| 4 แฟลช 650 ms ไม่บล็อกการเอียง (ข้อสังเกตของ QA) | **ปิด** — ผู้ใช้ "บล็อกด้วย" = RM-19 (3.5 ข) · โค้ดตรง |
| 5 ปุ่ม "ลองอีกครั้ง" + "รอบนี้ไม่ได้ใช้รับกรอบ" | **ปิด** — ผู้ใช้ยอมรับ |
| 6 ปุ่ม Google ใช้ Bai Jamjuree แทน Google Sans | **ยังเปิด** — ผู้ใช้ยังไม่ได้ตัดสิน |
| 7 ออฟไลน์ปิดปุ่มสร้างห้อง/เข้าคิว/เข้าด้วยรหัส | **ยังเปิด** — ผู้ใช้ยังไม่ได้ตัดสิน |
| 8 ตัวเลขที่ FE ตั้งเอง (splash 6 วินาที · ลองซ้ำ 1/3/6 · ค่าเริ่ม 60 วินาที + 2 หมวด · BootOverlay 8 วินาที) | **ยังเปิด** — ผู้ใช้ยังไม่ได้ตัดสิน |

## Verified File Manifest

อ่านจริงทุกไฟล์ · ไม่มีไฟล์แอป/เทสต์ถูกแก้โดย QA
- **โค้ดแอป (6)**: `mobile/src/screens/HeadsUpScreen.tsx` (`openLeave` · `cancelLeave` · `confirmLeave` · `pausedByLeave` · `features.betaFrame` → `frameEnabled`) · `mobile/src/game/headsupEngine.ts` (`flashMs` · `visibleAt` · `ANSWER_FLASH_MS`) · `mobile/src/screens/headsup/HeadsUpRound.tsx` · `mobile/src/screens/headsup/HeadsUpSummary.tsx` (`frameEnabled` → `FrameBlock`) · `mobile/src/components/Confetti.tsx` · `mobile/src/components/ReportPlayerButton.tsx` (คอมเมนต์)
- **เทสต์ (5)**: `mobile/__tests__/headsup-engine-test.ts` · `headsup-screens-test.tsx` · `headsup-api-test.ts` · `redesign-t2804-test.tsx` · `confetti-test.tsx` (ใหม่)
- **อ่านประกอบ (ไม่เปลี่ยน)**: `mobile/src/components/ConfirmDialog.tsx` · `useReduceMotion.ts` · `screens/ClueScreen.tsx` · `screens/LobbyScreen.tsx` · `features/useFeatures.ts`
- **เอกสาร (อ่านอย่างเดียว)**: Knowledge `uxui/design.md` UX-12 · UX-53 · UX-54 · UX-58 · Change Log 2026-12-12 (สองแถว) · `design.md` RM-19 (3.5)(3.5 ก)(3.5 ข)(3.6) + Change Log 2026-12-12

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| **T-2804** | ✅ Verified (จาก ⚠️ Partial) | ข้อที่ค้างข้อเดียวคือ **#92** — UX-12 ฉบับแก้ ("ใช้ข้อความใหม่ทุกจอ") ตรงโค้ดทั้งห้องรอและจอใบ้คำ (คอมโพเนนต์เดียว) · ไม่มีข้อความ "คำใบ้ล่าสุด" เหลือ · ข้ออื่นของ T-2804 ผ่านแล้วรอบก่อนและไม่ถูกแตะ (ตัวจับเวลา/จอเกมห้องไม่มีไฟล์เปลี่ยน · เทสต์ผ่านทั้งชุด 833) |
| **T-2106** | ✅ Verified (คงเดิม) | RM-19 (3.5 ก)(3.5 ข) ตรงโค้ด · **#93 ปิด** (ตามโค้ด — เทสต์ยังตรึงไม่ได้ → #96) · **#94 ปิด** (`Confetti` เคารพลดการเคลื่อนไหว) · **#95 ปิด** (`full` ไม่พูดถึงกรอบ · ชื่อเคสแก้) · ชุดแอป 833/833 · ส่วนเครื่องจริงอยู่ Unverified 78 (เพิ่ม ฎ) |
| T-2802 · T-2803 · T-2723 | ✅ Verified (ไม่เปลี่ยน · นอกขอบเขตรอบนี้) | ไม่มีไฟล์ของงานเหล่านี้เปลี่ยน · เทสต์ผ่านทั้งชุด |

## Issues Found

**รอบ TARGETED 2026-12-12**: ไม่มี Critical/Important · **ปิด #92 · #93 · #94 · #95** · เปิด **#96** Low (ช่องของเทสต์ + ข้อสังเกตแคบ ๆ ของกล่องออกจากเกม — ไม่บล็อก) · Unverified ข้อ 78 ต่อท้าย (ฎ) · ไม่เพิ่ม/ไม่เปลี่ยน 🔒 (ดู Review Outcome)

## Review Outcome

**Status:** ✅ Verified (TARGETED)

- **ขอบเขต**: #92 → T-2804 · #93 · #94 · #95 → T-2106 · ไม่ถอยหลังของตัวจับเวลา/จอเกมห้อง — ไม่ขยาย · server/`tests/` ไม่เปลี่ยนตั้งแต่รอบก่อน
- ✅ **T-2804** (จาก ⚠️) · ✅ **T-2106** (คงเดิม) · T-2802 · T-2803 · T-2723 ไม่เปลี่ยน (✅)
- ด่านกลไก: typecheck/lint แอป exit 0 · `npm test -w mobile` **833/833 (46 ชุด)** · gate **PASS** · `test:db`/`npm test` ราก ไม่รัน (ไม่มีไฟล์ server/tests ใหม่กว่ารอบก่อน)
- **ปิด**: #92 · #93 · #94 · #95 · **เปิดใหม่**: #96 (Low · พัก)
- 🔒 **Security gate**: ไม่เพิ่ม ไม่ปลด — ไม่มีช่องรับข้อมูลใหม่ ไม่เก็บข้อมูลใหม่ (token ปลอมในเทสต์เปลี่ยนเป็น placeholder) · `security.md` #56 ยังเป็นของ `backend-engineer`/`security`
- **Unverified**: ข้อ 78 ต่อท้าย (ฎ) (กล่องออกจากเกมบนเครื่องจริง · จอ "พักเกมอยู่" ใต้กล่อง · `Confetti` ลดการเคลื่อนไหวบนเครื่อง) · ข้อ 73 · 77 ไม่เปลี่ยน — ต้อง build dev client ใหม่ก่อน T-2603
- **ต้องให้คนตัดสิน**: (1) คำตัดสิน FE ที่ยังเปิด 3 ข้อ (6 ฟอนต์ปุ่ม Google · 7 ออฟไลน์ปิดปุ่ม · 8 ตัวเลขที่ FE ตั้งเอง) — รับหรือสั่งแก้ (2) วันที่ 2026-12-12 ของรอบนี้ (3) เลือกว่า #96 จะทำก่อน T-2603 หรือพัก
- **ผู้รับงานต่อ**: BA workspace (relay ตาราง Knowledge sync ลำดับ 113–116 · ตั้ง T-2804 → `verified`) · `frontend-engineer` (#96 · พัก) · `devops` (Unverified 78 · build dev client ใหม่)

