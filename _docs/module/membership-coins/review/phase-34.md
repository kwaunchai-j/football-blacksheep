# review/phase-34.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-27 (วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) โดย `qa-engineer` ตอนเริ่มรอบ FULL (F-18 · รุ่นเว็บ · GR-6 · GP-8…GP-10 · BL-3) · Open Issues และ Unverified Behaviour ไม่ย้าย อยู่ที่ `review.md`

---

### หัวไฟล์สรุปรอบ (เดิมอยู่บนสุดของ `review.md`)

**รอบ QA ล่าสุด**: **2026-12-26 (วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) · verify mode: TARGETED · รอบปิดงานก่อน commit: #140 · #141 · #142 · #144 · #145 · จำนวนรอบใบ้ในห้องรอ · `sanitizePid` · บน package ที่อัปเดตแล้ว (`engine.io` 6.6.13) · working tree บน `bef7ae4` · ผล: ✅ Verified (TARGETED)** — ปิด #140 · #141 · #142 · #144 · #145 · **เปิดใหม่** #147 · #148 (Low ทั้งคู่) · ดู [Review Outcome](#review-outcome)
**รอบก่อนหน้า**: TARGETED 2026-12-24 (ตรวจซ้ำหลังแก้ #77 · #125–#139 · ⚠️ Partial (TARGETED)) — ย้ายแบบ verbatim ไป [`review/phase-33.md`](review/phase-33.md) แล้ว · รอบเก่ากว่านั้นอยู่ที่ `review/phase-1.md`…`phase-32.md`
**งาน DEV ที่ตรวจในรอบนี้** (ยังไม่ commit): ดู [Verified File Manifest](#verified-file-manifest) · ไม่มี schema/migration

> **เกณฑ์ที่รอบนี้ใช้เทียบ**: `requirement.md` F-17 GR-5 (เวลาโหวตนับต่อยังเป็นสมมติฐาน) · `design.md` §3.20 GP-5 · GP-7 · B-806 · แถว #140–#146 ในไฟล์นี้

---

## Verification Summary — 2026-12-26 (TARGETED · #140 · #141 · #142 · #144 · #145)

(วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน)

**Verify mode: TARGETED** — ขอบเขต = ข้อที่แก้หลังรอบ 2026-12-24 + ถอยหลังแกะดำและทายคำถาม · ผลด้านล่างรัน **หลัง** อัปเดต (ยกเว้นที่ระบุ) `package-lock.json` (`security.md` #68)
**วิธี**: Android emulator (Pixel_7 · อ่านอย่างเดียว) ต่อ server จริงใน `RELEASE_MODE=beta` + ผู้เล่นจำลองผ่าน socket · พร็อกซีคั่นกลางเพื่อหน่วง/ตัดสัญญาณ · #145 ใน `full` แยกฐาน · ฐานชั่วคราว ไม่แตะฐาน dev · **ไม่ใช่การตรวจบนเครื่องจริงตาม T-2603**
ภาพ (`r3_*`) อยู่นอกรีโปที่ `C:\Users\Acer\AppData\Local\Temp\claude\fcad6bdb02d8b6ce\947f52f5-3608-4c1e-81dd-122d31c2bdd6\scratchpad\poc-loop\shots\` (โฟลเดอร์ชั่วคราว อาจถูกลบ)

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `npm run lint` · `typecheck` · `npm test` | ผ่าน · 21/21 รอบ |
| `test:db` | **72/72 รอบเขียว** · แบ่ง 3 กลุ่มขนาน ฐานคนละตัว 70 รอบ + `round-rules` 2 รอบตอนเครื่องว่าง (ไม่ใช่คำสั่ง `npm run test:db` ครั้งเดียว) · ก่อนอัปเดต package ก็ 72/72 |
| `mobile/` `eslint` · `tsc` · `jest` | ผ่าน · 51 ชุด 970 เทสต์ |
| `static-analysis-gate.js` | แดงเฉพาะ `security_scan` ที่ `mobile/design/futdiva/vendor/futdiva-ant.js:9` (#108 ข เดิม · ไฟล์ไม่เข้า git) |
| mutation | 22/22 แดง (นอกรีโป): server 13 · แอป 9 (4 จุดรันก่อนอัปเดต package) · ชุดที่ไม่กลายเขียว |

**เทสต์เปราะ:** `round-rules` ล้ม 3 ข้อหนึ่งครั้งเมื่อรันพร้อม `jest` และ `test:db` (ย่อเวลาโหวตเหลือ 1.5 วิ จึงหมดเวลาก่อนเช็ก) · รันเดี่ยวบนโค้ดเดิมผ่าน 56/56 → รันชุดนี้ตอนเครื่องว่าง

## Verified File Manifest

QA ไม่แก้โค้ด เทสต์ หรือ config (sha256 ของ 575 ไฟล์ตรงกับก่อนเริ่ม ยกเว้น `security.md` ที่ `security` เขียนพร้อมกัน · ไฟล์ดิสก์ของ AVD ไม่เปลี่ยน)
- **server**: `game/matchmaking.js` · `game/modes/blacksheepMode.js` · `realtime/{events,payloads,socketContext}.js` · `flows/roomFlow.js` · `handlers/{room,matchmaking}Handlers.js` · `admin/{dashboard,quiz}.js`
- **แอป**: `components/RoomResync.tsx` · `game/{gameStore,roomSession}.ts` · จอในห้อง 8 จอ + `LobbyScreen.tsx`
- **เทสต์**: `round-rules` · `matchmaking` · `socket-guard` · `run.js` · `mobile/__tests__/{game-store,poc-fixes-app,poc-fixes-rejoin-vote}-test`
- **package**: `package-lock.json` เท่านั้น (`engine.io` 6.6.13 · `ws` 8.23.4 ใต้ engine.io/socket.io-adapter · `socket.io-adapter` 2.5.9 · `body-parser` 1.20.9 · `qs` · `proxy-addr` 2.0.8 · `ws` 7.5.16) — ไม่มี `package.json` เปลี่ยน

## Per-Task Results

| งาน | ผล | หลักฐาน |
|---|---|---|
| #140 (GP-5) · `RoomResync` | ✅ Verified | emulator 2 บทบาท × 3 วิธีหลุด + server เงียบ + mutation |
| #141 (GR-5 · GP-7) | ✅ Verified | emulator ทั้งสองทาง + เทสต์ + mutation |
| #142 | ✅ Verified | emulator + mutation |
| #144 | ✅ Verified | ข้อความที่ server เสิร์ฟ |
| #145 | ✅ Verified | สคริปต์ใน `full` + mutation |
| จำนวนรอบใบ้ในห้องรอ | ✅ Verified | ตั้ง 1 รอบ · กลับเข้าห้องตอนโหวตหลังรอบเพิ่มเป็น 11 · กลับห้องรอยังขึ้น "1 รอบใบ้" (r3_r3) |
| `sanitizePid` ปฏิเสธ `'skip'` | ✅ Verified | อ่านโค้ด + เทสต์ + mutation แดง |
| กลับเข้าห้องทุกช่วง | ✅ Verified | ใบ้ → โหวต · โหวต → ใบ้ · ผล/พร้อม → ห้องรอ · คำถาม → เฉลย · เฉลย → คำถาม · จบเกม → ห้องรอ ไม่มีจอค้าง (แวบสั้น → #147) |
| ถอยหลัง: แกะดำ · ทายคำถาม | ✅ Verified | เล่นจบทั้งสองโหมด · ชนะร่วมถูกต้อง (r3_f1) |

## Issues Found

**ปิด** #140 · #141 · #142 · #144 · #145 · **เปิดใหม่** #147 · #148 (Low) · **คงเปิด** #138 · #146 (พัก) · #143 (ผู้ใช้ · เฉพาะ full) · #77 เฉพาะแถบเตือน/จำนวนคำถาม

**แก้ได้เลย**: #146 · #147
**ต้องให้ผู้ใช้ตัดสินก่อน**: #148 · #143 · Q-49 · GR-4 · GR-5 (เวลาโหวตนับต่อ) · Q-34

## Review Outcome

**Status:** ✅ Verified (TARGETED)

- **ปล่อย POC**: **ฝั่ง QA ไม่มีข้อที่บล็อกแล้ว** · ก่อนให้คนลองต้อง (1) commit และ deploy ชุดนี้พร้อม `package-lock.json` ใหม่ — server ที่ deploy อยู่ยังเป็นชุดเก่าตาม `security.md` #68 (2) ทำ T-2603 บนเครื่องจริงกับ Render จริง (ยังไม่เคยทำ)
- #143 · #146–#148 ไม่กระทบการปล่อย POC
- 🔒 **Security gate**: คงไว้ทุกด่าน — QA ไม่ปิดแทน `security`
- **TARGETED ไม่ใช่ FULL**: ใช้ยืนยันเฉพาะขอบเขตข้างบน · การปล่อยเป็นการตัดสินใจของผู้ใช้
