# review/phase-27.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-21 (วันที่จากคำสั่งของ session) โดย `qa-engineer` ตอนเปิดรอบ FULL T-2407 (หน้าแอดมิน Heads Up · หมวด) · ครอบ: รอบ TARGETED 2026-12-20 ตรวจแก้ #98 · #99 · #100 · #101 → T-2109 (✅ Verified (TARGETED)) · สถานะล่าสุดของ Open Issues และ Unverified Behaviour อยู่ใน `review.md` (ไม่ได้ย้าย) · relay ลำดับ 124–128 ยังอยู่ใน `## Knowledge sync` ของ `review.md`

---

### หัวไฟล์สรุปรอบ (เดิมอยู่บนสุดของ `review.md`)

**รอบ QA ล่าสุด**: **2026-12-20 (วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) · verify mode: TARGETED · ขอบเขต: ตรวจแก้ #98 · #99 · #100 · #101 → T-2109 (+ ไม่ถอยหลังของ T-2725 · T-2726 · T-2108) · ผล: ✅ Verified (TARGETED)** — ✅ T-2109 (จาก ⚠️) · T-2725 · T-2726 (🔒 คงไว้รอ `security`) · T-2108 คงเดิม · **ปิด #98 · #99 · #100** · #101 แคบลงเหลือ (ข) (ร่างใน Knowledge repo) · **เปิดใหม่ #103** (Low · ช่องของเทสต์) · #102 ไม่แตะ (เปิดอยู่) · ดู [Review Outcome](#review-outcome)
**รอบก่อนหน้า**: FULL 2026-12-19 (T-2725 · T-2726 · T-2108 · T-2109 · ⚠️ Partial (FULL)) — ย้ายแบบ verbatim ไป [`review/phase-26.md`](review/phase-26.md) แล้ว · TARGETED 2026-12-12 (#96 → T-2106) อยู่ [`review/phase-25.md`](review/phase-25.md) · รอบเก่ากว่านั้นอยู่ที่ `review/phase-1.md`…`phase-24.md`
**งาน DEV ที่ตรวจในรอบนี้** (ยังไม่ commit · working tree บน `b700343`): `HeadsUpSetup.tsx` · `headsupController.js` · `headsupArt.js` · เทสต์ `tests/headsup-art.test.js` `tests/headsup.test.js` `mobile/__tests__/headsup-screens-test.tsx` `mobile/__tests__/headsup-category-art-test.tsx` · แก้คอมเมนต์/ชื่อเคสของ #101 (`deploy.md` `12.1 · `tests/headsup-finish.test.js` · `tests/run.js` · `home-screen-test.tsx` · `navigation-shell-test.tsx` · `release-mode-test.ts`) · ไม่มี schema/migration · ใน tree เดียวกันมีงานอื่นที่**ไม่ได้ตรวจ**: กรอบโปรไฟล์ (migration 0005 · `mobile-schema` · `profile-frames`) · ช่องกรอก Android (`keyboard-android-test.tsx` · เคส `join-code-input` ใน `home-screen-test.tsx`) · `dev-bots.js` · `mobile/design/futdiva/`

> **เกณฑ์ที่รอบนี้ใช้เทียบ** (อ่านอย่างเดียวจาก Knowledge repo `C:\football-blacksheep-knowledge` ฉบับ working tree) : `uxui/design.md` UX-51 (ฉบับช่องใหญ่) · `requirement.md` หัวข้อ Heads Up 2026-12-19 · `design.md` `3.17 RM-19 (1)(1.5) · `plan.md` แถว T-2109 · `test-plan.md` TP-RM19 ข้อ 2ฌ · ผลรอบ FULL 2026-12-19 ใน [`review/phase-26.md`](review/phase-26.md)
> **ช่องเซ็นของ UX-51 ที่แก้ 2026-12-19 ยังว่าง** — QA ไม่เติมช่องเซ็นแทน และรอบนี้ไม่มีคำอนุมัติของผู้ใช้ให้อ้าง (ผู้ใช้สั่งแก้ #98–#101 และให้ QA ตรวจซ้ำเท่านั้น)

---

## Verification Summary — 2026-12-20 (TARGETED · ตรวจแก้ #98 · #99 · #100 · #101 → T-2109)

(วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน)

**Verify mode: TARGETED** — ตรวจเฉพาะที่ขอบเขตแตะ: #98 · #99 · #100 · #101 และคำถามว่า T-2109 ขึ้น `verified` ได้ไหม · T-2725 · T-2726 · T-2108 ตรวจเฉพาะว่าไม่ถอยหลัง · #102 ไม่แตะ (เปิดอยู่) · ไม่มีงานที่ต้องทำนอกขอบเขตนี้ (ไม่ขยายเป็น FULL)
**deterministic_gate**: ไม่มีชุดหลักฐานส่งมา (`sta` ไม่ได้ติดตั้ง) → QA รันเองทีละขั้นเฉพาะที่ขอบเขตแตะ · เทสต์ที่ใช้ฐานชี้ฐานชั่วคราว `127.0.0.1:54330` (`fbs_frames`) ผ่านตัวแปรแวดล้อมทุกคำสั่ง — ไม่แตะฐาน dev (5432) · **ไม่ได้รัน**: `npm run test:db` ทั้งชุด/`migrate` (ไม่มี migration หรือ schema ในงานนี้) · `vite build` ของ `client/` (ไม่แตะ `client/`) · `static-analysis-gate.js` ตัวเต็ม/แพตเทิร์น `security_scan` (ไม่ใช่การรับรองความปลอดภัย) · schema-contract checker (ไม่มี schema ที่เปลี่ยน)

### ด่านกลไก (QA รันเอง)

| ขั้น | ผล |
|---|---|
| ราก `npm run lint` · `npm run typecheck` | ✅ ไม่มี error · ไม่มี error |
| แอป `typecheck` · `lint` | ✅ ไม่มี error · ไม่มี error |
| `node tests/headsup-art.test.js` | ✅ **26/0** (เดิม 20) |
| `node tests/headsup.test.js` (ฐาน 54330) | ✅ **43/0** (เดิม 38) |
| `node tests/headsup-finish.test.js` (`RELEASE_MODE` `full` · `beta`) | ✅ **43/0** · **55/0** |
| `auth-bearer` · `release-mode` · `headsup-deck-token` | ✅ **128/0** · **61/0** · **38/0** |
| `route-modes` · `security-headers` | ✅ exit 0 · exit 0 |
| `npm test -w mobile -- --maxWorkers=2` | ✅ **880/880 (48 ชุด)** (เดิม 875) |

ตัวเลขที่ผู้พัฒนาอ้าง (880 · 26 · 43 · 43/55 · 128 · 61 · 38) ตรงกับที่รันได้ทั้งหมด

### สิ่งที่ QA ตรวจเพิ่ม

| เรื่อง | ผล |
|---|---|
| **#99 probe กับ controller จริง** (express เปล่า · โฟลเดอร์ชั่วคราว · ไม่ใช้ DB) | ปกติ `200` · `Cache-Control: private, max-age=2592000` · `image/png` · ไม่มี `Accept-Ranges` · ส่ง `Range: bytes=0-2` ได้ `200` ทั้งไฟล์ · ให้ `fs.createReadStream` โยน EACCES หลัง header ถูกตั้ง (กรณีเปิดไฟล์ไม่ได้ ซึ่งเทสต์ในรีโปไม่ครอบ) → `404` `{"error":"ไม่พบรูปของหมวดนี้"}` **ไม่มี `Cache-Control` และไม่มี `Content-Type: image/png`** · log เตือนครั้งเดียว (`EACCES`) |
| **#98 ภาพจากเครื่องจำลอง** (ของผู้พัฒนา · QA เปิดดูทั้ง 4 ภาพ · ไม่ได้เปิดเครื่องจำลองเอง) | `q3` 360 dp × 1.3 + ข้อความล็อกเปิด · `q8` 320 dp × 1.3 · `q67` ซ้าย 411 dp ปกติ · `q910` ธีมสว่าง ชื่อจริง — ชื่อชั่วคราวยาว 39–40 ตัวตามที่ผู้พัฒนาแจ้ง (อังกฤษ 1 · ไทย 2) ขึ้นหลายบรรทัดครบ **ไม่ถูกตัด ไม่ถูกป้าย/ข้อความล็อกทับ** · ช่องและช่องข้างเคียงสูงขึ้นตามชื่อ · ชื่อ ≥ 3 บรรทัดบนเสื้อมีแถบมืด อ่านออก · ชื่อ 2 บรรทัดบนเสื้อ (เช่น "นักเตะแมน/ยู" ที่ 320 × 1.3) ยังเป็นตัวมืดบนพื้นอ่อน อ่านออก · ข้อสังเกต: ที่ 320 × 1.3 คำอังกฤษ "Champions" ถูกหักกลางคำ ("Champion/s") — ไม่ใช่การตัด แต่ไม่สวย · ธีมสว่างเห็นเฉพาะชื่อจริงตัวหนังสือปกติ |
| **คำตัดสินว่าหลักฐานของ #98 พอไหม** | jest ไม่มี layout engine → เทสต์ใหม่ตรึง**โครง** (ไม่มีความสูงตายตัว · ตัวค้ำ · ชื่อ/ป้าย/ข้อความล็อกไม่ `absolute` · เพดานฟอนต์ 1.3 · เกณฑ์แถบ) และ mutation 7/7 ยืนยันว่าโครงนี้ถูกตรึงจริง · ภาพจากเครื่องจำลองเป็นหลักฐานว่าโครงนี้วางจริงที่ขนาดที่ยากที่สุด (320 และ 360 × 1.3) · **พอสำหรับปิด #98 และขึ้น `verified`** · ที่เหลือคือเครื่องจริง/iPhone/ธีมสว่างกับชื่อยาว → Unverified 79 |

### mutation (ไฟล์จริง → คืนด้วย sha256 · ไม่มีสำเนาค้าง)

| ชุด | ตัวที่ลอง | ผล |
|---|---|---|
| แอป โครงของ #98 (7) | `aspectRatio` กลับมาที่ช่อง · ป้ายเป็น `absolute` · ข้อความล็อกเป็น `absolute` · ตัวค้ำไม่มี `aspectRatio` · เกณฑ์แถบ `>2`→`>9` · ถอดแถบ (`setTall(false)`) · `numberOfLines={2}` | **จับได้ 7/7** (แต่ละตัวล้ม 1 เคส) |
| แอป ตัวอย่างของ #100 (7) | เพดานฟอนต์ 1.3→2 · ถอดภาพมืด · ช่อง 49.6%→100% · ถอดคำว่า "ล็อก" · รูปโผล่ก่อนโหลด · ถอดแถบมืดบนรูป · **สีชื่อของช่องล็อก** | จับได้ 6/7 · **รอด 1: สีชื่อช่องล็อก → #103 (ค)** |
| server `headsupArt.js` (3) | ถอด `JSON.stringify` · ถอด `toLowerCase` ของรหัสใน `shirts.json` · รับลายอะไรก็ได้ | **จับได้ 3/3** (ตัวแรกล้มด้วย TypeError — จับได้) |
| server `headsupController.js` (6) | ตั้ง `Cache-Control` ก่อน `sendFile` (callback ยังล้างให้) · เหมือนกันแต่ถอดลูปล้าง · `acceptRanges: true` · ส่ง error ดิบเข้า `next` · `max-age=1` · ถอดลูปล้างอย่างเดียว | จับได้ 3/6 (ตั้งก่อน+ถอดลูป · error ดิบ · `max-age=1`) · **รอด 3**: ตั้งก่อน `sendFile` โดยลูปยังล้างให้ = **mutant สมมูล** (ผลที่ผู้ใช้เห็นเหมือนเดิม) · `acceptRanges` · ถอดลูปล้างอย่างเดียว (probe ยืนยันว่าบั๊กกลับมาจริง) → **#103 (ก)(ข)** |

**หมายเหตุวิธีทำงาน**: ระหว่างชุด server ผมสั่ง mutation สองครั้งซ้อนกันในคำสั่งเดียว ทำให้ไฟล์สำรองถูกเขียนทับด้วยรูปที่ถูกแก้แล้ว — `headsupController.js` ค้างเป็นรูป "ตั้ง header ก่อน `sendFile`" อยู่ช่วงสั้น ๆ (3 mutation ถัดมา `acceptRanges` · error ดิบ · `max-age=1` รันบนรูปนั้น — ไม่กระทบผล: อย่างหลังสองตัวจับได้ไม่ว่ารูปไหน · `acceptRanges` ไม่เกี่ยวกับ header ที่เติม) · กู้โดยลบบรรทัดที่เติมออก แล้วยืนยัน **sha256 ตรงกับก่อนรอบ (`c2ef4234e536…`)** · แล้วรันซ้ำจนจบด้วยการสำรองแยกครั้ง · `git status` และ sha256 ของไฟล์ที่เปลี่ยนทุกไฟล์ก่อน/หลังเหมือนกัน (ยกเว้นไฟล์ review ที่รอบนี้ตั้งใจเขียน)

## Verified File Manifest

อ่านจริงทุกไฟล์ · QA ไม่แก้โค้ดหรือเทสต์
- **แอป**: `screens/headsup/HeadsUpSetup.tsx` · `screens/headsup/CategoryArt.tsx` (ผ่านเทสต์) · เทสต์ `headsup-screens-test.tsx` (diff) · `headsup-category-art-test.tsx` · `home-screen-test.tsx` · `navigation-shell-test.tsx` · `release-mode-test.ts` (diff เฉพาะส่วนคอมเมนต์/ชื่อเคสของ #101)
- **server**: `api/controllers/headsupController.js` · `game/headsupArt.js` · `repositories/headsupRepository.js:17` (คอมเมนต์) · เทสต์ `tests/headsup-art.test.js` · `tests/headsup.test.js` (diff) · `tests/headsup-finish.test.js` (diff) · `tests/route-modes.test.js` · `tests/run.js`
- **เอกสาร**: `deploy.md` §12.1 แถว 14 (diff) · Knowledge repo `uxui/design.md` แถว UX-51 (อ่านอย่างเดียว)
- **ภาพ**: `q3.png` · `q8.png` · `q67.png` · `q910.png` (scratchpad ของผู้พัฒนา)

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| **T-2109** | ✅ Verified (จาก ⚠️) | AC "ชื่อ ≤ 40 ตัว ฟอนต์ 1.3 เท่าไม่ล้น" (UX-51 · TP-RM19 ข้อ 2ฌ) ผ่าน: โครงช่องไม่ตรึงความสูง + ภาพจากเครื่องจำลอง 320/360 × 1.3 + เทสต์โครง/mutation 7/7 (#98 ปิด) · ส่วนอื่นของ T-2109 (2 คอลัมน์ · รูป/เสื้อ 8 ลาย · token · แถบล่าง · label) ผ่านตั้งแต่รอบก่อนและเทสต์ใหม่ยังผ่านครบ (880/880) |
| T-2725 | ✅ ไม่ถอยหลัง (คง `verified`) | `headsup` 43/0 · `headsup-finish` 43/0 `full` · 55/0 `beta` · ไม่แตะ `drawDeck`/validator ในรอบนี้ |
| T-2726 | ✅ ไม่ถอยหลัง (คง `verified` · 🔒 คงไว้) | `headsup-art` 26/0 · `headsup` 43/0 (เส้นรูป 200/401/404/ปีนโฟลเดอร์) · probe ตามตารางข้างบน · **ฟังก์ชัน `image` ถูกเปลี่ยนหลังรอบ FULL** (header ผ่าน `sendFile` · `acceptRanges:false` · 404 JSON เมื่อส่งไฟล์ไม่ได้) → ต้องให้ `security` อ่านฉบับใหม่ · QA ไม่ปลด 🔒 |
| T-2108 | ✅ ไม่ถอยหลัง (คง `verified`) | `headsup-screens-test` ผ่าน (เลือก 1 หมวด · แตะล็อกไม่เปลี่ยนหมวด · `deck` ของหมวดล็อก 403 · ไม่มีราคา/ปุ่มซื้อ) |
| T-2106 · T-2721 | ไม่เปลี่ยน | `headsup-deck-token` 38/0 · `headsup-finish` ผ่าน |

## Issues Found

ไม่มี Critical/Important · **ปิด #98 · #99 · #100** · **#101 แคบลงเหลือ (ข)** (ร่างใน Knowledge repo — ไม่ใช่งานโค้ด) · **เปิดใหม่ #103** (Low · ช่องของเทสต์ · พัก) · #102 (Info) ไม่แตะ

**ข้อสังเกตที่ไม่ถึงขั้น issue**: เคส `join-code-input` ใน `home-screen-test.tsx` (ช่องกรอก Android) อยู่ใน working tree เดียวกันแต่ไม่ใช่ของรอบนี้ — ไม่ได้ตรวจ

**ชี้ให้ `security` ดู (QA ไม่ให้ระดับแทน)**: ฟังก์ชัน `headsupController.js#image` เปลี่ยนจากฉบับที่ QA ตรวจ 2026-12-19 · รายการเดิมของรอบนั้นยังใช้ได้ (อ่านโฟลเดอร์ต่อคำขอ · ตรวจแค่นามสกุล · `dotfiles: 'allow'` · Bearer ใน `<Image>`) · เพิ่ม: ปิด range · ล้าง header เมื่อส่งไฟล์ไม่ได้ · log `warn` ต่อคำขอที่ส่งไฟล์ล้มที่ไม่ใช่ 404 (ไม่มีเพดานต่อคำขอ นอกจาก `apiLimiter` รวม)

## Review Outcome

**Status:** ✅ Verified (TARGETED)

- ✅ **T-2109** (จาก ⚠️ Partial) · T-2725 · T-2726 (🔒 คงไว้รอ `security`) · T-2108 · T-2106 · T-2721 ไม่ถอยหลัง
- **ปิด**: #98 · #99 · #100 · #101 (ก)(ค)(ง) · **เปิดอยู่**: #101 (ข) · #102 · #103 (ใหม่ Low)
- 🔒 **Security gate**: ไม่ปลด ไม่เพิ่ม — T-2726 ยังรอ `security` (ฟังก์ชัน `image` เปลี่ยนหลังรอบก่อน)
- **Unverified**: อัปเดตข้อ 79 (ธีมสว่าง · จอเล็ก เห็นบนเครื่องจำลองแล้วเฉพาะบางส่วน · เครื่องจริง · iPhone · เน็ตช้า ยังไม่เคยเห็น)
- **ช่องเซ็น UX-51 ยังว่าง** — ต้องเป็นคนเซ็น · รอบนี้ไม่มีคำอนุมัติของผู้ใช้ให้อ้าง
- **ถ้อยคำ UX-51 ที่ Knowledge repo ต้องปรับ** (relay ลำดับ 125): แถว UX-51 ใน `uxui/design.md` ยังเขียนว่าแถบมืดรองชื่ออยู่ "บนรูป" เท่านั้น และไม่พูดถึงว่าช่องสูงอย่างน้อยจัตุรัสแล้วโตตามชื่อยาว — โค้ดทำ: ชื่อ **3 บรรทัดขึ้นไป** บนเสื้อก็ได้แถบมืด+ตัวสว่างเหมือนบนรูป (เพราะตัวมืดบนตัวเสื้ออ่านยาก) · ชื่อ 1–2 บรรทัดเหมือนเดิม · ช่องไม่ตรึงความสูง
- **ต้องให้ผู้ใช้ตัดสิน (ยกมาจากรอบ 2026-12-19 · ไม่เปลี่ยน)**: ข้อ 2 ผู้เล่นที่ซื้อหมวดไว้แต่สินค้าถูกปิดขายภายหลัง (`requirement.md` "เล่นได้เสมอ" ขัดกับ `design.md` RM-19 (1) "ซ่อน/`404`") · ข้อ 3 รูปหมวดที่เจ้าของวางเอง จะให้ขึ้น git ไหม (ลิขสิทธิ์ A-17 ยังไม่ยืนยัน) · ข้อ 4 เซ็นหรือไม่เซ็น UX-51 ฉบับช่องใหญ่ · ส่วนข้อ 1 (#98) แก้แล้ว ไม่ต้องตัดสินอีก
- **ผู้รับงานต่อ**: BA workspace (relay ด้านล่าง + #101 ข + ถ้อยคำ UX-51) · `security` (T-2726) · `backend-engineer` / `frontend-engineer` (#103 · #102 — พัก) · `devops` (โฟลเดอร์ `server/images/headsup/` บนโฮสต์ · Unverified 79)

---
