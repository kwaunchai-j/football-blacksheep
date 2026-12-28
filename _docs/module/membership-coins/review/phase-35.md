# review/phase-35.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-27 โดย `qa-engineer` ตอนเขียนรอบ TARGETED (ตรวจซ้ำ #149–#155) · Open Issues และ Unverified Behaviour ไม่ย้าย อยู่ที่ `review.md`

---

### หัวไฟล์สรุปรอบ (เดิมอยู่บนสุดของ `review.md`)

**รอบ QA ล่าสุด**: **2026-12-27 · verify mode: FULL · ของที่ยังไม่ commit ทั้งหมดเหนือ `5bf9b53` (v0.2.1) · F-18 · รุ่นเว็บ · GP-8…GP-10 · GR-6 · BL-3 · ผล: ⚠️ Partial (FULL)** — ลบบัญชี บล็อก รุ่นเว็บ และเพดานทำงานถูก · เหลือขั้นตอน deploy ของ `0006` (#149) ข้อ Low #150–#155 และเรื่องที่รอผู้ใช้
**รอบก่อนหน้า**: TARGETED 2026-12-26 (ปิดงาน #140–#145 · ✅ Verified (TARGETED)) — ย้ายแบบ verbatim ไป [`review/phase-34.md`](review/phase-34.md) แล้ว · รอบเก่ากว่านั้นอยู่ที่ `review/phase-1.md`…`phase-33.md`

---

## Verification Summary — 2026-12-27 (FULL)

**Verify mode: FULL** — ของที่ยังไม่ commit ทั้งหมดเหนือ `5bf9b53` (v0.2.1): F-18 (ST-1…ST-26 · DL · BL · WD · PP · migration `0006`) · รุ่นเว็บจากโค้ดแอป · GP-8…GP-10 · GR-6 · BL-3 · ถดถอยกับแอป v0.2.1
**วิธี**: อ่านโค้ดเทียบ `requirement.md` F-18 / `design.md` §2.19 §3.20 §3.21 / UX-61…68 · server จริงใน `NODE_ENV=production` บนฐานชั่วคราวพอร์ต 54330 · รุ่นเว็บที่ build จากโค้ดนี้ใน Edge headless · โค้ดส่วนสถานะของแอปทั้งรุ่นเดิมและรุ่นใหม่ต่อ server ใหม่จาก Node · ไม่แตะฐาน dev, Render หรือ emulator
ภาพ (`r5_*`) อยู่นอกรีโปที่ `C:\Users\Acer\AppData\Local\Temp\claude\fcad6bdb02d8b6ce\947f52f5-3608-4c1e-81dd-122d31c2bdd6\scratchpad\poc-loop\shots\` (โฟลเดอร์ชั่วคราว อาจถูกลบ)

### ด่านกลไก (QA รันเองบนโค้ดปัจจุบัน)

| ด่าน | ผล |
|---|---|
| `npm run lint` · `typecheck` · `mobile` lint · `mobile` typecheck | ผ่านทั้งหมด |
| `test:db` เต็มชุด (รวม `npm test`) | **81/81 รอบเขียว** — แบ่ง 2 กลุ่มขนาน 79 รอบ + `round-rules` 2 รอบรันเดี่ยว (ไม่ใช่คำสั่ง `npm run test:db` ครั้งเดียว) · รันหลังแก้การค้นคิวรอบสุดท้ายแล้ว |
| `mobile` jest | 55 ชุด 1164/1164 |
| สร้างรุ่นเว็บ (`expo export --platform web` · output นอกรีโป) | สำเร็จ |
| `check-schema-contract.js` | ใช้ไม่ได้กับ repo นี้ (ไม่มี `schema.prisma`) — เทียบ `0006` กับ §2.19 ด้วยการอ่าน: ตรงกัน |
| `static-analysis-gate.js` | lint · typecheck · build · test ผ่าน · แดงเฉพาะ `security_scan` ที่ `mobile/design/futdiva/vendor/futdiva-ant.js:9` (#108 ข เดิม · ไฟล์ไม่เข้า git) |
| mutation (นอกรีโป) | 31/39 แดง: server 21/25 · แอป 10/14 · ที่เทสต์จับไม่ได้ 8 จุด: 2 จุดเป็นด่านซ้อนที่ชั้นอื่นกันอยู่ (server) · อีก 6 จุดเป็นช่องว่างของเทสต์ → #155 (จ) |

### ผลการลองจริง

| เรื่อง | ผล |
|---|---|
| `0006` บนฐานที่สร้างและเล่นจริงด้วย v0.2.1 | ผ่าน 28/28 — ไม่มีธง/ขาดธง = ปฏิเสธ ฐานไม่เปลี่ยน รุ่นเดิมยังบูตได้ · ครบธง = ชื่อใน `game_rounds` ว่างทุกแถว ข้อมูลอื่น 23 ตารางเท่าเดิม · token และ guest เดิมใช้ต่อได้ · ไฟล์สำรองมีชื่อเดิม · พบ #149 |
| ลบบัญชี | ข้อมูลหายครบ 10 ตาราง รวม guest ที่ถูกรวม · แถวของคนอื่นไม่เปลี่ยน · รายงานเหลือแบบตัดตัวตน · socket หลุด · log ไม่มีชื่อ/อีเมล |
| ขอลบ + ยกเลิก + ล็อกอินพร้อมกัน | 8 บัญชี × 6 รอบ และตอนครบกำหนด 8 บัญชี ถูกต้องทุกชุด · ลำดับ "ยกเลิกสำเร็จแล้วแอดมินลบ" พบ #150 |
| เพดานห้อง (`security.md` #71) | **ยืนยันว่าแก้แล้ว** — ขอเพดานเว็บได้ 30 แม้ส่งค่าอื่นแนบ · 34 คนเข้าพร้อมกันเข้าได้ 30 · ค่าอื่นที่ไม่ใช่ `true` = 12 · ห้อง 30 คนเล่นจบ (`security` เป็นผู้ปิด) |
| GR-6 | เสมอ/ข้ามปนกันครบ 3 ครั้ง = แกะดำชนะ แต้มเข้าแกะดำคนเดียว · รอบถัดไปนับใหม่ |
| GP-10 | IP เดียวเปิด 170 → ค้าง 150 · ปิดแล้วเปิดใหม่กลับมา 150 · IP อื่นไม่กระทบ · ตั้ง `TRUST_PROXY=2` แล้วแยกตาม IP จริงและปลอม header ไม่ได้โควตาใหม่ (ในเครื่อง) |
| บล็อก | คนถูกบล็อกและคนอื่นไม่ได้รับ event ใด · คิวไม่จับคู่กัน |
| ชื่อคนที่บล็อก (รุ่นเว็บ · จับทุกการเปลี่ยนของหน้า รวมป้ายสำหรับโปรแกรมอ่านจอ) | ไม่หลุดในแกะดำ (ห้องรอ ใบ้ โหวต ผล แถบแจ้งหลุด หลังรีเฟรช) และทายคำถามครบเกม · ฉันคือใครลองเฉพาะจอตา ที่เหลือด้วยเทสต์ |
| รุ่นเว็บครบเส้น | ถามอายุ → guest → ห้อง 30 → เล่นจบ → บล็อก → ลบ → ยกเลิก → ครบกำหนด 28/28 · ไม่บัง `/admin` `/api` `/privacy` |
| หน้าแอดมินคำขอลบ + ป้ายรายงานค้าง 3 วัน | 6/6 · ชื่อที่มี HTML แสดงเป็นข้อความ |
| แอปรุ่นเดิม v0.2.1 กับ server ใหม่ | แกะดำ (รวมโหวตไม่จบ 3 ครั้ง) · ทายคำถาม · รายงาน · กลับเข้าห้อง ใช้ได้ · พบ #154 |

## Verified File Manifest

QA ไม่แก้โค้ด เทสต์ หรือ config (sha256 ของ 665 ไฟล์ตรงกับก่อนเริ่ม ยกเว้น `review.md` ที่ QA เขียน และ `render.yaml` · `deploy.md` ที่ session ประสานงานแก้ · ไฟล์สำรองฐานที่เกิดจากการทดสอบลบแล้ว)
- **server**: `account/*` · `pages/*` · `web/webApp.js` · `realtime/{blockNotifier,connectionLimit,events,payloads}.js` · `flows/{block,match,room}Flow.js` · `handlers/*` · `game/{matchmaking,Room,RoomManager,constants}.js` · `modes/*` · `auth/{appleRevoke,authService,guestUpgrade,tokens}.js` · `db/{migrations/0006_store_compliance.sql,reportRetention.js,repositories/*}` · `api/{routes,controllers,validators}` ที่เปลี่ยน · `server/admin/*` · `server/pages/*`
- **แอป**: `auth/{ageStore,deletion*,entryGate,loginActions,guestDevice}` · `game/{gameStore,blockState,useRoomNames,roomOptions}` · จอในห้องทุกจอ · จอ F-18 ห้าจอ · `components/*` ที่เปลี่ยน · `services.ts` · ไฟล์ `.web` ทั้งหมด · `scripts/export-web.js`
- **ตั้งค่า**: `.env.example` · `render.yaml` · `deploy.md` (session ประสานงานแก้ `TRUST_PROXY` เป็น `2` ระหว่างรอบ · ไม่มีโค้ดเปลี่ยน) · `eas.json` · `app.config.ts`

## Per-Task Results

`plan.md` ยังไม่มีแถวงานของ F-18, รุ่นเว็บ และ GP-8…GP-10 จึงตัดสินตามกติกา

| ขอบเขต | ผล | หลักฐาน / ข้อที่ค้าง |
|---|---|---|
| ST-1…ST-8 · ST-11…ST-14 · ST-20 · ST-23 · ลบบัญชี (DL-1…DL-13) | ⚠️ Partial | ข้อมูลและ race ผ่าน · #150 · #151 |
| ST-15 · ST-16 · ST-24 · บล็อก (BL-1…BL-7) | ✅ Verified | socket + เว็บ + mutation |
| ST-9 · ST-10 · ST-22 · นโยบาย (PP-1 · PP-2) | ⚠️ Partial | #152 · #153 · เนื้อหายังเป็นร่างรอผู้ใช้ |
| ST-17 · ST-21 · หน้าเว็บขอลบ (WD-1…WD-4) | ⚠️ Partial | หน้าและ API ผ่าน · ปุ่ม Google/Apple จริงไม่เคยลอง (Unverified 98) |
| ST-18 · รายงานค้าง 3 วัน | ✅ Verified | หน้าแอดมินในเบราว์เซอร์ |
| ST-19 · ST-25 · ถามอายุ | ✅ Verified | เว็บ + เทสต์ |
| ST-26 · `0006` | ⚠️ Partial | ไฟล์ migration ผ่าน · #149 |
| รุ่นเว็บ (MA-10 · PP-6) | ✅ Verified | Edge · ยกเว้นล็อกอิน Google |
| GP-8 · GP-9/GR-6 · GP-10 · BL-3 | ✅ Verified | socket + mutation |
| ถดถอย: แอป v0.2.1 · login · รวม guest · รายงาน · admin | ✅ Verified | 81/81 + ลองจริง · #154 |

## Issues Found

**เปิดใหม่**: #149 (Medium) · #150–#155 (Low) · **คงเปิดจากรอบก่อน**: #138 · #143 · #146 · #147 · #148 · #77 (บางส่วน)

**ก่อน commit**: ไม่มีข้อที่บล็อก · แนะนำแก้ #150 · #151 ในชุดนี้เลย (จุดเดียวต่อข้อ)
**ก่อน deploy**: #149 (ขั้นตอน deploy) · ตั้งชื่อผู้พัฒนา/อีเมล (#152) · #153
**ผู้ใช้**: ชื่อผู้พัฒนา · อีเมล · รับรองข้อความนโยบาย

## Review Outcome

**Status:** ⚠️ Partial (FULL)

- **commit ได้** — ไม่พบข้อระดับ Critical/Important และไม่มีข้อที่ทำให้ของเดิมเสีย
- **ยัง deploy ไม่ได้** จนกว่า: (1) มีขั้นตอน `0006` ที่ไม่เหลือชื่อค้าง (#149) (2) ตั้งชื่อผู้พัฒนาและอีเมล (#152) และผู้ใช้รับรองนโยบาย (#153) (3) `security` ปิด #71
- **ส่ง store ไม่ได้** จนกว่าจะ build แอปใหม่แล้วลองบนเครื่องจริง และลอง Google/Apple จริง (Unverified 98 · 100)
- 🔒 **Security gate**: คงไว้ทุกด่าน และ F-18 ต้องมีด่านเดียวกัน (บัญชี · ข้อมูลส่วนบุคคล · หน้าสาธารณะ) — QA ไม่ปิดแทน `security`
- ผล Partial ต้องให้ผู้ใช้ตัดสินว่าจะรับ ส่งแก้ หรือปรับขอบเขต

---
