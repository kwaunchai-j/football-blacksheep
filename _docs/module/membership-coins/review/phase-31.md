# review/phase-31.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-24 (วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) โดย `qa-engineer` ตอนปิดรอบทดสอบ POC เต็มเส้นทาง · Open Issues และ Unverified Behaviour ไม่ได้ย้าย (อยู่ใน `review.md` ต่อ)

---

### หัวไฟล์สรุปรอบ (เดิมอยู่บนสุดของ `review.md`)

**รอบ QA ล่าสุด**: **2026-12-23 (วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) · verify mode: TARGETED (`git diff` เทียบ `bef7ae4` = `v0.2.0` เฉพาะ DEV รอบ 3) · ขอบเขต: #116 · #117 · #120 · ผล: ✅ Verified (TARGETED)** — ปิด #116 · #117 · #120 · **เปิดใหม่** #121 (Important · มีมาก่อน — ผู้เล่นที่ออนไลน์ถูกเอาออกจากห้องหลังสลับเครือข่าย) · #122 (Low · มีมาก่อน) · #123 (Minor · เทสต์เขียวหลอก) · #124 (Minor · มีมาก่อน) · ดู [Review Outcome](#review-outcome)
**รอบก่อนหน้า**: TARGETED 2026-12-22 (GA-6 กรอบ · GA-12 · GA-13 · GA-14 · MD-14 · #109 · #113 · #115 · ⚠️ Partial (TARGETED)) — ย้ายแบบ verbatim ไป [`review/phase-30.md`](review/phase-30.md) แล้ว · FULL 2026-12-22 อยู่ [`review/phase-29.md`](review/phase-29.md) · รอบเก่ากว่านั้นอยู่ที่ `review/phase-1.md`…`phase-28.md`
**งาน DEV ที่ตรวจในรอบนี้** (ยังไม่ commit · working tree บน `bef7ae4`): ดู [Verified File Manifest](#verified-file-manifest) · ไม่มี schema/migration

> **เกณฑ์ที่รอบนี้ใช้เทียบ**: แถว #116 · #117 · #120 ใน Open Issues ของไฟล์นี้ · Unverified 86 · Change Log 2026-12-23 (DEV รอบ 3) · `security.md` #66 · #67 (อ่านเทียบ)

---

## Verification Summary — 2026-12-23 (TARGETED · #116 · #117 · #120)

(วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน)

**Verify mode: TARGETED** — ขอบเขต = ส่วน DEV รอบ 3 ของ `git diff` เทียบ `bef7ae4` · #121 · #122 · #124 เป็นของเดิมนอก diff ที่พบระหว่างตรวจ จึงบันทึกแยก ไม่ขยายรอบเป็น FULL
**deterministic_gate**: ไม่มีชุดหลักฐานส่งมา → QA รัน sweep เอง · ฐานทั้งหมดอยู่บน cluster ทดลอง `127.0.0.1:54331` (ปิดแล้ว) · **ไม่แตะฐาน dev (5432)**

### ด่านกลไก (QA รันเอง)

| ด่าน | ผล |
|---|---|
| `npm run lint` · `typecheck` | exit 0 ทั้งคู่ |
| `npm test` | 20/20 รอบ (19 ชุด) |
| `npm run test:db` | **65/65 รอบ** (52 ชุด) · 2,774 PASS · 0 FAIL — ตรงกับที่ DEV อ้าง · `socket-fuzz` จบครบจริง 29/29 ทั้ง `full` และ `beta` (ไม่ใช่เขียวหลอกแบบ #123) |
| `static-analysis-gate.js` | **FAIL** เฉพาะ `security_scan` ที่ `mobile/design/futdiva/vendor/futdiva-ant.js:9` (#108 ข · ของเดิม) |
| `check-schema-contract.js` | ไม่ได้รัน (Prisma เท่านั้น) · diff ไม่มี migration/schema |
| ชุดของ `mobile/` | ไม่ได้รัน (diff ไม่มีไฟล์แอป) |

### probe ของ QA (คนละชุดกับเทสต์ของ DEV · โค้ด `v0.2.0` เป็นตัวเทียบ)

| เรื่อง | โค้ดปัจจุบัน | `v0.2.0` |
|---|---|---|
| #117 frame ดิบผ่าน WebSocket/polling 33 กลุ่ม — ack id ผิดรูป/ใหญ่มาก · ACK ที่ไม่มีใครรอ · ชื่อ event เป็นตัวเลข/`__proto__` · binary + placeholder เสีย · ซ้อนลึก 50k · 900 KB · CONNECT ซ้อน 20 · ตัดระหว่าง handshake · `X-Forwarded-For` และ JWT ผิดรูป | ไม่ดับ 33/33 | รันเฉพาะหมวด connect 6 กลุ่ม: ดับ 2 |
| #117 `rejoinRoom` ผิดรูป 9 แบบ | `rejoinFailed` ทุกแบบ | — |
| #117 `guardRegistration` เดี่ยว ๆ | จับ sync · async · destructure null · `throw null` · `disconnect` · `once` ได้ · **`addListener` ไม่ถูกครอบ** · โค้ดวันนี้ไม่มีที่ใช้ | — |
| #117 handler นอก guard | มีแค่ `socket.use` ของ rate limit · ป้อนชื่อ prototype/ตัวเลขแล้วไม่ throw · ไม่มี `once`/`onAny` ในโค้ด | — |
| #116 ตัดสุ่มเวลา + หน่วงฐาน 0–60 ms: create 60 · join 60 · rejoin 60 · คิว 12 | ผี 0 ทุกเส้น | create 41 · join 41 · rejoin 0 (ยัง sync) · คิว 6 เกม |
| #120 query/body ผิดรูป 2,705 คำขอ | ตรง #120 = 400 · 5xx ที่เหลือ 11 (เหตุอื่น → #124) | ตรง #120 = 500 |

### mutation (แก้เฉพาะสำเนานอกรีโป · sha256 ของ 333 ไฟล์ใน `server/` `tests/` `mobile/src/` `.env.example` ตรงเดิม)

14 ตัว · **จับได้ 12** — #116 6/6 (create · join · rejoin · คิว: ด่าน/mark/timer) · timer 3/3 · #120 2/2 · #117 ถอดทุกชั้นพร้อมกัน 1/1 (แดงทุกสถานะ)
**รอด 2** → #123: ถอด `guardRegistration` อย่างเดียว · server ลูกบูตไม่ขึ้น

## Verified File Manifest

QA ไม่แก้โค้ดหรือเทสต์
- **โค้ด**: `server/src/realtime/{socketContext,index,timers}.js` · `handlers/{roomHandlers,matchmakingHandlers}.js` · `api/validators/common.js`
- **เทสต์**: `tests/socket-fuzz.test.js` · `timers-guard.test.js` · `admin-content.test.js` (เคส #120) · `lib/fuzz-server.js` · `run.js`
- **อ่านเทียบ**: `realtime/rateLimit.js` · `flows/*` · handler ที่เหลือทุกไฟล์ · `game/RoomManager.js` · `Room.js` · `modes/*` · `socket.io` client/parser

## Per-Task Results

| งาน | ผล | หลักฐาน |
|---|---|---|
| #116 (GA-13 · T-1404 🔒) | ✅ Verified | probe สุ่มเวลา ผี 0 · mutation 6/6 — **GA-13 จึงครบ** (รอบก่อน ⚠️ เพราะ #116) |
| #117 | ✅ Verified | probe 33 กลุ่ม · ตัวเทียบ `v0.2.0` ดับ · ชุดเทสต์มีช่อง → #123 |
| #120 | ✅ Verified | 2,705 คำขอ · mutation 2/2 |

## Issues Found

**เปิดใหม่** #121 (Important · ของเดิม) · #122 (Low · ของเดิม) · #123 (Minor · ของ diff นี้) · #124 (Minor · ของเดิม) — รายละเอียดใน [Open Issues](#open-issues--all-phases) · **ปิด** #116 · #117 · #120

**ข้อสังเกต (ไม่เปิด issue)**: คิวจับคู่ที่มีคนหลุดระหว่างหักเหรียญ — `matchFound` ยังบอกว่าคนนั้นออนไลน์จนกว่าจะมีรายชื่อรอบถัดไป และคนนั้นถูกหักแล้วแต่ไม่ได้ `rejoinToken` จึงกลับเข้าไม่ได้ (ใน `beta` คิวฟรี) · `createRoom`/`reportPlayer` ที่ payload เป็น `null` ตอบข้อความ error ภายในภาษาอังกฤษของ JavaScript

**ชี้ให้ `security`**: #122 · #124 (ก)

## Review Outcome

**Status:** ✅ Verified (TARGETED)

- #116 · #117 · #120 ปิดทั้งสามข้อ
- **ปล่อยขึ้น Render (`beta`)**: ฝั่ง QA ไม่มีข้อที่ diff นี้ทำให้แย่ลง — เงื่อนไข "อย่า deploy ก่อน #116 ปิด" (ลำดับ 148) หมดแล้ว · แต่แนะนำแก้ **#121** ก่อน POC เพราะคนเล่นมือถือสลับเครือข่ายจะเจอจริง (มีอยู่ใน `v0.2.0` แล้ว)
- 🔒 **Security gate**: คงไว้ที่ T-1403 · T-1404 — `security` เป็นผู้ปิดด่านเอง (`security.md` 2026-12-23)
- **ด่านกลไก**: ผ่าน ยกเว้น `security_scan` ของ `mobile/design/futdiva/` (ของเดิม)
- **ต้องให้คนตัดสิน**: แก้ #121 (พร้อม #122 · #123) ก่อนปล่อยรอบนี้ หรือปล่อยก่อนแล้วแก้รอบถัดไป
