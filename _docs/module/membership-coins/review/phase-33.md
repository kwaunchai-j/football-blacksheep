# review/phase-33.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-26 (วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) โดย `qa-engineer` ตอนปิดรอบตรวจซ้ำ #140–#142 · #144 · #145 · Open Issues และ Unverified Behaviour ยังอยู่ใน `review.md`

---

### หัวไฟล์สรุปรอบ (เดิมอยู่บนสุดของ `review.md`)

**รอบ QA ล่าสุด**: **2026-12-24 (วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) · verify mode: TARGETED · ตรวจซ้ำหลังแก้ #77 · #125–#137 · #139 บน emulator + socket + `/admin` · working tree บน `bef7ae4` · ผล: ⚠️ Partial (TARGETED)** — ปิด #125–#137 · #139 · ส่วนสลับตัวเลือกของ #77 · **เปิดใหม่** #140–#146 (Important 1 ข้อ: **#140 จอขาวหลังกลับเข้าห้องตอนโหวต**) · ดู [Review Outcome](#review-outcome)
**รอบก่อนหน้า**: TARGETED 2026-12-23 ถึง 2026-12-24 (POC เต็มเส้นทาง · #121–#124 · ⚠️ Partial (TARGETED)) — ย้ายแบบ verbatim ไป [`review/phase-32.md`](review/phase-32.md) แล้ว · รอบเก่ากว่านั้นอยู่ที่ `review/phase-1.md`…`phase-31.md`
**งาน DEV ที่ตรวจในรอบนี้** (ยังไม่ commit): ดู [Verified File Manifest](#verified-file-manifest) · ไม่มี schema/migration

> **เกณฑ์ที่รอบนี้ใช้เทียบ**: `requirement.md` F-17 GR-1…GR-4 (GR-4 ยังเป็นสมมติฐาน · Q-49 ยังเปิด) · `design.md` §3.20 GP-1…GP-6 · MA-18 · RM-5/8/17 · PN-8/12 · แถว #77 · #125–#139 ในไฟล์นี้

---

## Verification Summary — 2026-12-24 (TARGETED · ตรวจซ้ำ #77 · #125–#137 · #139)

(วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน)

**Verify mode: TARGETED** — ขอบเขต = ข้อที่แก้หลังรอบ POC + ถอยหลัง 3 โหมด · แอปกับ server ชุดใหม่ต่อกันจริงครั้งแรก · `RELEASE_MODE=beta` (ลองคิวเสียเหรียญใน `full` แยกฐาน)
**วิธี**: Android emulator (Pixel_7 · อ่านอย่างเดียว) + ผู้เล่นจำลองผ่าน socket จริง + `/admin` ผ่าน Edge · ฐานชั่วคราว ไม่แตะฐาน dev · **ไม่ใช่การตรวจบนเครื่องจริงตาม T-2603**
ภาพหน้าจอที่อ้างอยู่นอกรีโปที่ `C:\Users\Acer\AppData\Local\Temp\claude\fcad6bdb02d8b6ce\947f52f5-3608-4c1e-81dd-122d31c2bdd6\scratchpad\poc-loop\shots\` (โฟลเดอร์ชั่วคราว อาจถูกลบ)

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `npm run lint` · `typecheck` · `npm test` | ผ่าน · 21/21 รอบ |
| `npm run test:db` | รันทั้งชุด 1 ครั้ง: 42/72 รอบเขียว · อีก 30 รอบล้มเพราะ QA เตรียมฐาน/ค่า env ไม่ครบ (ฐานยังไม่ migrate · ไม่มี `JWT_SECRET`/`ADMIN_KEY`) → ตั้งให้ครบแล้วรันซ้ำเฉพาะ 30 รอบนั้น เขียวหมด · **ไม่ใช่ 72/72 ในการรันครั้งเดียว** |
| `mobile/` `eslint` · `tsc` · `jest` | ผ่าน · 50 ชุด 929 เทสต์ |
| `static-analysis-gate.js` | แดงเฉพาะ `security_scan` ที่ `mobile/design/futdiva/vendor/futdiva-ant.js:9` (#108 ข เดิม) · ที่เหลือผ่าน |
| `check-schema-contract.js` | ไม่มีอะไรให้ตรวจ (โปรเจกต์นี้ไม่มี `schema.prisma`) · รอบนี้ไม่มี migration |
| mutation | 16/16 แดง (นอกรีโป): ยกเลิกรอบ · เวลาโหวต 2 จุด · สลับตัวเลือก 2 จุด · ผู้ชนะ 2 จุด · ชื่อสด 2 จุด · คิว 3 จุด · MA-18 2 จุด · `remainingMs` · `guardRegistration` |

**เทสต์เก่าที่ถูกแก้** (`admin-content-data` · `matchmaking` · `lib/auth-stub`): ไม่ได้ทำให้หย่อน — ตัวแรกยังตรวจข้อความตัวเลือกและเฉลยครบ · ตัวที่สองเพิ่มเช็ก `queueLeft` และคงด่านแถวค้าง

## Verified File Manifest

QA ไม่แก้โค้ด เทสต์ หรือ config (sha256 ของ 481 ไฟล์ตรงกับก่อนเริ่ม · ไฟล์ดิสก์ของ AVD ไม่เปลี่ยน)
- **server**: `game/{Room,RoomManager,matchmaking,random,constants}.js` · `game/modes/{blacksheep,quiz}Mode.js` · `realtime/{index,payloads,timers}.js` · `flows/{blacksheep,quiz,room,queue}Flow.js` · `handlers/{room,matchmaking}Handlers.js` · `auth/authService.js` · `middlewares/requireAuth.js` · `profileController.js` · `adminStatsController.js` · `admin/dashboard.js`
- **แอป**: `api/{auth,client}.ts` · `app/login.tsx` · `auth/{loginActions,session}.ts` · `game/{GameProvider.tsx,gameStore.ts}` · `realtime/socket.ts` · `services.ts` · `components/BootOverlay.tsx` · `screens/{Login,QuizFinished,Voting}Screen.tsx`
- **เทสต์**: `room-followups` · `round-rules` · `matchmaking` · `admin-content-data` · `lib/auth-stub` · `mobile/__tests__/poc-fixes*`

## Per-Task Results

| งาน | ผล | หลักฐาน |
|---|---|---|
| #125 · #126 · #128 · #129 · #132–#136 | ✅ Verified | emulator/`/admin` + socket + mutation (รายละเอียดในแถว issue) |
| #127 · #131 | ✅ Verified | API/socket + เทสต์ |
| #137 · MA-18 | ✅ Verified | guest บน emulator · สมาชิกตรวจด้วยเทสต์ |
| #77 (GP-3) | ✅ Verified | emulator 3 เกม + socket 3 เกม |
| #139 | ✅ Verified | ถอดด่านแล้วเทสต์แดง |
| #130 (GP-2) | ⚠️ Partial | เวลาและผลถูก · แต่คนที่กลับเข้าห้องตอนโหวตเจอจอขาว → #140 |
| ถอยหลัง 3 โหมด · กลับเข้าห้อง | ⚠️ Partial | แกะดำ · ทายคำถาม · Heads Up เล่นจบ · กลับเข้าห้องได้ทุกช่วง ยกเว้น #140 |

## Issues Found

**เปิดใหม่** #140 (Important) · #141 · #142 (Medium) · #143 (Info) · #144 · #145 · #146 (Low) · **ปิด** #125–#137 · #139 · **คงเปิด** #138 (พัก) · #77 เฉพาะแถบเตือน/จำนวนคำถาม

**แก้ได้เลย**: #140 · #142 · #144 · #145 · #146
**ต้องให้ผู้ใช้ตัดสินก่อน**: #141 (โหวตที่ชี้คนที่ออกไปแล้ว) · #143 (คืนค่าเข้าใน full) · Q-49 · GR-4 · Q-34

## Review Outcome

**Status:** ⚠️ Partial (TARGETED)

- **ปล่อย POC**: **ยังไม่แนะนำ จนกว่า #140 จะแก้** — สลับแอปหรือเน็ตสะดุดตอนโหวตเป็นเรื่องปกติของมือถือ และคนนั้นจะเห็นจอขาวไม่มีทางออก · ถ้าจำเป็นต้องปล่อยก่อน ให้บอกผู้ทดสอบว่าเจอจอขาวให้ปิดแล้วเปิดแอปใหม่
- #141 · #142 ควรแก้พร้อมกันเพราะอยู่ช่วงโหวตเหมือนกัน แต่ไม่บล็อก · #143–#146 ไม่กระทบ POC
- ข้อที่รอบก่อนแนะนำให้แก้ก่อนปล่อย (#125 · #126 · #127 · #77 ส่วนเฉลย) แก้ครบแล้ว
- 🔒 **Security gate**: คงไว้ทุกด่าน — QA ไม่ปิดแทน `security`
- **ต้องให้คนตัดสิน**: ส่งกลับแก้ #140 / รับความเสี่ยงแล้วปล่อย / ปรับขอบเขต · และคำตอบของ #141
