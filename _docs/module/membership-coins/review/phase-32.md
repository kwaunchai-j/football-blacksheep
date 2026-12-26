# review/phase-32.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-24 (วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) โดย `qa-engineer` ตอนปิดรอบตรวจซ้ำหลังแก้ #77 · #125–#137 · #139 · Open Issues และ Unverified Behaviour ยังอยู่ใน `review.md`

---

### หัวไฟล์สรุปรอบ (เดิมอยู่บนสุดของ `review.md`)

**รอบ QA ล่าสุด**: **2026-12-23 ถึง 2026-12-24 (วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) · verify mode: TARGETED · ทดสอบ POC (open beta) เต็มเส้นทางแบบผู้เล่นจริงบน emulator + API + `/admin` · working tree บน `bef7ae4` (`v0.2.0`) · ผล: ⚠️ Partial (TARGETED)** — ปิด #121 · #122 · #123 · #124 · **เปิดใหม่** #125–#139 (Important 3 ข้อ: #125 · #126 · #127) · เติมหลักฐาน #77 · ดู [Review Outcome](#review-outcome)
**รอบก่อนหน้า**: TARGETED 2026-12-23 (#116 · #117 · #120 · ✅ Verified (TARGETED)) — ย้ายแบบ verbatim ไป [`review/phase-31.md`](review/phase-31.md) แล้ว · รอบเก่ากว่านั้นอยู่ที่ `review/phase-1.md`…`phase-30.md`
**งาน DEV ที่ตรวจในรอบนี้** (ยังไม่ commit): ดู [Verified File Manifest](#verified-file-manifest) · ไม่มี schema/migration

> **เกณฑ์ที่รอบนี้ใช้เทียบ**: เส้นทาง POC 12 ข้อที่ผู้ประสานงานสั่ง · `design.md` RM-3/5/8 · RM-17 · RM-19 · MD-2/7/9 · GA-12 · PN-8/12 · MA-14 · `test-plan.md` B-801…B-811 · B-1301…B-1311 · แถว #77 · #121–#124 ในไฟล์นี้

---

## Verification Summary — 2026-12-23 ถึง 2026-12-24 (TARGETED · POC เต็มเส้นทาง · #121–#124)

(วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน)

**Verify mode: TARGETED** — ขอบเขต = เส้นทางผู้เล่น POC 12 ข้อ + #121–#124 · โค้ดที่รัน = working tree บน `bef7ae4` ใน `RELEASE_MODE=beta` ตามค่า `render.yaml`
**วิธี**: Android emulator (Pixel_7 · เปิดแบบอ่านอย่างเดียว) + ผู้เล่นจำลองผ่าน socket จริง + `/admin` ผ่าน Edge · ฐานชั่วคราวแยก ไม่แตะฐาน dev · **นี่ไม่ใช่การตรวจบนเครื่องจริงตาม T-2603**
ภาพหน้าจอที่อ้างเป็นเลข/ชื่อ อยู่นอกรีโปที่ `C:\Users\Acer\AppData\Local\Temp\claude\fcad6bdb02d8b6ce\947f52f5-3608-4c1e-81dd-122d31c2bdd6\scratchpad\poc-loop\shots\` (โฟลเดอร์ชั่วคราว อาจถูกลบ)

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `npm run lint` · `typecheck` · `npm test` · `npm run test:db` | ผ่าน · 21/21 · 68/68 รอบ |
| `mobile/` `eslint` · `tsc` · `jest` | ผ่าน · 48 ชุด 880 เทสต์ |
| `static-analysis-gate.js` · `check-schema-contract.js` | ไม่ได้รันรอบนี้ (ไม่มี schema/migration เปลี่ยน · #108 ข ยังเปิด) |

### เส้นทาง POC

| # | เส้นทาง | ผล | ตรวจด้วย | หมายเหตุ |
|---|---|---|---|---|
| 1 | เปิดครั้งแรก · guest · โปรไฟล์ | ผ่าน | emulator | server ตื่นช้า → #128 |
| 2 | แกะดำจนจบ | ไม่ผ่านบางส่วน | emulator | เล่นจบได้ · แกะดำออกกลางรอบ → #125 · โหวตค้าง → #130 |
| 3 | ทายคำถามจนจบ | ไม่ผ่านบางส่วน | emulator | เกมแรกถูก · เกมถัดไปผู้ชนะผิด → #126 · เฉลย A ทุกข้อ → #77 |
| 4 | Heads Up | ผ่าน | emulator | การเอียงใช้ sensor จำลอง |
| 5 | คิวสุ่ม | ไม่ผ่านบางส่วน | emulator + socket | จับคู่และเริ่มได้ · เน็ตหลุด → #129 · ข้อความเหรียญ → #131 |
| 6 | กรอบ beta (guest ใส่ให้เอง · สมาชิกเลือกเอง) | ผ่าน | emulator | ไม่ขึ้นหน้าแรกทันที → #132 |
| 7 | กรณีเสีย (รหัสผิด · ห้องเต็ม · เน็ตหลุด · พับ/ฆ่าแอป · server ดับ · คนไม่พอ) | ผ่าน | emulator | ตัวนับเวลาหลังกลับเข้า → #135 |
| 8 | รายงาน → ปิดบัญชี → เปิดคืน | ผ่าน | emulator + `/admin` | เด้งเงียบ → #137 · รายงานซ้ำ → #134 |
| 9 | `/admin` ส่วนอื่น | ผ่าน | Edge | ตัวเลขเกม → #136 · ไม่ได้ลองเพิ่มหมวดใหม่จนจบ |
| 10 | ของระบบเต็มไม่โผล่ | ผ่าน ยกเว้นข้อความ | emulator + API | #131 |
| 11 | ฟอนต์ 1.3 · ธีมมืด · แป้นพิมพ์ · ปุ่มย้อนกลับ · ตั้งชื่อสมาชิก | ไม่ผ่านบางส่วน | emulator | เลย์เอาต์ผ่าน · ชื่อในห้องไม่อัปเดต → #127 · #138 |
| 12 | #121–#124 | ผ่าน | emulator + socket + mutation | ปิดครบ · #139 |

## Verified File Manifest

QA ไม่แก้โค้ด เทสต์ หรือ config (sha256 ของ 476 ไฟล์ตรงกับก่อนเริ่ม)
- **โค้ดที่เปลี่ยนใน working tree**: `server/src/realtime/**` · `game/RoomManager.js` · `game/modes/{blacksheep,whoami}Mode.js` · `shared/{textClean,clampLimit,errors}.js` · `api/validators/{common,headsupValidator}.js` · `reportController.js` · `reportRepository.js`
- **เทสต์**: `socket-fuzz` · `socket-guard` · `socket-stale-disconnect` · `lib/fuzz-server.js` · `run.js`
- **อ่านไล่สาเหตุ**: `mobile/src/{game/gameStore.ts,api/client.ts,realtime/socket.ts}` · `screens/{Login,SetName,QuizFinished}Screen.tsx` · `components/ReportPlayerButton.tsx` · `game/matchmaking.js` · `realtime/{payloads,timers}.js` · `flows/quizFlow.js` · `modes/quizMode.js`

## Per-Task Results

| งาน | ผล | หลักฐาน |
|---|---|---|
| #121 | ✅ Verified | สลับเครือข่ายบน emulator · log socket เก่าถูกเมิน · หลุดจริงยังถูกตัด |
| #122 | ✅ Verified | 4 กรณีผ่าน socket จริง · ไม่เหลือห้องผี |
| #123 | ✅ Verified | mutation server ลูกบูตไม่ขึ้น → exit 1 · (ช่องที่เหลือ #139 ก) |
| #124 | ✅ Verified | NUL ในคำใบ้/query · object ใน body |
| เส้นทาง POC 12 ข้อ | ⚠️ Partial | เล่นได้จบทุกโหมด · #125 · #126 · #127 ทำให้ผลเกม/ชื่อผิดในสถานการณ์ที่กลุ่มเพื่อนเจอได้จริง |

## Issues Found

**เปิดใหม่** #125 · #126 · #127 (Important) · #128 · #129 · #130 (Medium) · #131–#137 (Minor) · #138 (Low) · #139 (Info) · **ปิด** #121–#124 · **เติมหลักฐาน** #77 — ทั้งหมดมีมาก่อน ไม่ใช่ของ diff DEV รอบ 4

**แก้ได้เลย**: #126 · #127 · #128 · #129 · #131–#137 · #139
**ต้องให้ผู้ใช้ตัดสินก่อน**: #125 (แกะดำออกกลางรอบ) · #130 (เวลาโหวต) · #77 (เนื้อหาคำถาม/สลับตัวเลือก)

**ไม่ใช่บั๊กของแอป**: แอปโหลดใหม่ตอนเข้า Heads Up ครั้งแรกหลังเปิด Metro (ครั้งถัดไปปกติ — คาดว่าเป็นของ dev build ต้องดูซ้ำบน build จริง)

## Review Outcome

**Status:** ⚠️ Partial (TARGETED)

- **ปล่อย POC**: ทุกโหมดเล่นได้จบ ไม่พบแอปหรือ server ล้ม แต่ **แนะนำแก้ #125 · #126 · #127 และเนื้อหาคำถาม #77 ก่อน** — เป็นเรื่องที่ผู้เล่นเห็นว่าเกมตัดสินผิดหรือชื่อผิด
- #128 ควรแก้ด้วยถ้าใช้ Render free ที่ server หลับ · ที่เหลือแก้หลังปล่อยได้
- #121–#124 ปิดครบ — เงื่อนไขที่รอบก่อนแนะนำก่อน POC หมดแล้ว
- 🔒 **Security gate**: คงไว้ทุกด่าน — QA ไม่ปิดแทน `security`
- **ต้องให้คนตัดสิน**: รับผลนี้แล้วปล่อย / ส่งกลับแก้ / ปรับขอบเขต · และคำตอบของ #125 · #130 · #77
