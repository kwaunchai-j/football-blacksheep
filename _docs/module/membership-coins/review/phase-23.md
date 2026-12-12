# review/phase-23.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-12-12 (วันที่จากคำสั่งของ session — ผู้ใช้ยังไม่ได้ยืนยัน) โดย `qa-engineer` ตอนเปิดรอบ TARGETED ตรวจซ้ำหลังคำตัดสินของผู้ใช้ + แก้ #92–#95 (T-2804 · T-2106) · ครอบรอบ **FULL 2026-12-12 redesign + Heads Up ฝั่งแอป (T-2802 · T-2803 · T-2804 · T-2723 · T-2106 · ⚠️ Partial (FULL))** · `Open Issues — all phases` · `Unverified Behaviour` · `Knowledge sync` · `Change Log` ยังอยู่ใน `review.md` (ไม่ถูกย้าย)

---

### หัวไฟล์สรุปรอบ (เดิมอยู่บนสุดของ `review.md`)

**รอบ QA ล่าสุด**: **2026-12-12 · verify mode: FULL · ขอบเขต: redesign + Heads Up ฝั่งแอป — T-2802 (ฐานดีไซน์ · ธีม · ฟอนต์ · ThemePicker · Button) · T-2803 (จอโหลด · Login · หน้าแรก · โลโก้ C · splash · ไอคอน) · T-2804 (จอที่เหลือของ POC + คำตัดสินของผู้ใช้ 2026-12-12: UX-31 · UX-12 · "คำใบ้ทั้งหมด" · UX-32/33/34) · T-2723 (แถบกรอบ beta บนจอผลเกมห้อง · UX-59) · T-2106 ("ทายนักเตะบนหัว" + #87) · ผล: ⚠️ Partial (FULL)** — ✅ T-2802 · ✅ T-2803 · ⚠️ T-2804 (#92 ถ้อยคำรายงานบนจอใบ้คำ — ต้องให้คนตัดสิน) · ✅ T-2723 · ✅ T-2106 · **ปิด #87** · เปิด #92 (Minor) · #93 · #94 · #95 (Low) · ดู [Review Outcome](#review-outcome) · วันที่ 2026-12-12 มาจากสภาพแวดล้อมของ session — **ผู้ใช้ยังไม่ได้ยืนยัน**
**รอบก่อนหน้า**: FULL 2026-12-07 ส่วนต่างรอบแปด (T-2722 🔒 · T-2724 🔒 · T-2902 · T-2904 · T-2413 · T-2903 · T-2414 · ✅ Verified (FULL)) — ย้ายแบบ verbatim ไป [`review/phase-22.md`](review/phase-22.md) แล้ว · รอบเก่ากว่านั้นอยู่ที่ `review/phase-1.md`…`phase-21.md`
**งาน DEV ที่ตรวจในรอบนี้** (ยังไม่ commit · working tree): แอป `mobile/` เท่านั้น — รายการเต็มใน [Verified File Manifest](#verified-file-manifest) · ไฟล์ server ของรอบก่อนที่ยังไม่ commit ยังอยู่ใน tree เดียวกัน แต่**ไม่มีไฟล์ใต้ `server/` หรือ `tests/` ใหม่กว่ารอบก่อน** (`find -newer review/phase-21.md` ว่าง) · ไม่มี migration

> **เกณฑ์ที่รอบนี้ใช้เทียบ** คือเอกสารใน Knowledge repo (`C:\football-blacksheep-knowledge`) ฉบับล่าสุด (อ่านอย่างเดียว):
> `plan.md` แถว T-2802 · T-2803 · T-2804 · T-2723 · T-2106 (รวมบันทึก relay การอนุมัติ UX-58 · UX-59 "ปลื้ม" 12/12/69 และ relay #87) · T-2801 · T-2806 (ด่านของคน — verified) · `design.md` §3.17 **RM-8** · **RM-17** · **RM-19** (3)…(3.7) · §3.13 **MA-12** · **MA-17** · Data Model §2.15 (`beta_tester` · `event`)
> `uxui/design.md` UX-9…UX-13 · UX-21…UX-36 · UX-50…UX-59 · คำตัดสิน 2026-12-12 (UX-12 · UX-31…UX-34) · ช่องอนุมัติสามบล็อก · `uxui/design-archive.md` (UX-12 ฉบับก่อนตัดสิน) · `uxui/redesign-v2.html` (อ่าน source: `RMSG`/`RMSG_LOBBY` · `hready`/`hplay`/`htime`/`hsummary` · ข้อความที่ร่างติดป้าย "ข้อเสนอ") · `uxui/design-principles.md`
> `test-plan.md` **TP-2802** ข้อ 1–10 · **TP-2803** ข้อ 1–5 · **TP-2804** ข้อ 1–3 · **TP-2723** ข้อ 1–3 · **TP-RM19** ข้อ 14–27 (รวม 17a) · TP-RM18 ข้อ 8 · หัวข้อ 5.9 (B-901…B-911)
> Target `review.md` Open Issues #87 · #88 · #90 · #91 · `security.md` #56 (Low · ฝั่ง server) · Unverified #73 · #76 · #77 — QA ไม่ทำแทน ไม่ปิด/ไม่ให้ระดับข้อของ `security`


---

## Verification Summary — 2026-12-12 (FULL · redesign + Heads Up ฝั่งแอป — T-2802 · T-2803 · T-2804 · T-2723 · T-2106)

> วันที่ 2026-12-12 มาจากสภาพแวดล้อมของ session — **ผู้ใช้ยังไม่ได้ยืนยัน** · ค่าลับ/โฮสต์จริงไม่ถูกเขียนในเอกสารนี้

**Verify mode: FULL** · ขอบเขต = 5 งานตามคำสั่งของ session ผู้สั่งงาน: T-2802 (ผ่าน gate มาแล้วแต่ QA ยังไม่เคยตรวจ) · T-2803 · T-2804 (+ งานตามคำตัดสิน 2026-12-12) · T-2723 · T-2106 (+ #87) — ไม่ขยายไปงานอื่น (server ไม่เปลี่ยน — ครอบเฉพาะส่วนที่ชุดเทสต์รันซ้ำให้)
**effort**: อ่านโค้ดทุกไฟล์แอปใน diff ของ 5 งานเทียบสัญญาด้านบนทีละข้อ · อ่าน source ของร่างอนุมัติเพื่อเทียบถ้อยคำ/สถานะ · ดูภาพไอคอนและ splash ที่ส่งออกจริง · รันด่านกลไกครบทีละขั้น
**deterministic_gate**: คำสั่งของ package = รันสวีปกลไกเต็มชุดเอง (ทีละขั้น ตามคำสั่ง — เครื่องช้า) → ผลตามตารางด้านล่าง · `security_scan` ไม่ใช่การรับรองความปลอดภัย · gate ไม่ครอบชุดแอป จึงรันแยก

### ด่านกลไก (QA รันเอง · ทีละขั้น)

| ด่าน | ผล |
|---|---|
| `npm run typecheck -w mobile` | ✅ exit 0 (9 วินาที) |
| `npm run lint -w mobile` | ✅ exit 0 · ไม่มี warning/error |
| `npm test -w mobile` | ✅ **823/823 · 45/45 ชุด** (32 วินาที) · ไม่มี `console.error`/`console.warn` ใน log · `release-mode-test.ts` เขียวทั้งชุด (#87) |
| `node .claude/scripts/static-analysis-gate.js` | ✅ **PASS** (lint · typecheck · build · test · `security_scan` · `dependency_scan` ok · format ข้ามเพราะไม่มีคำสั่ง) |
| `npm test` (ตัวรันตั้ง `full`) · `RELEASE_MODE=beta npm test` | ✅ **ผ่านครบ 18 รอบ (17 ชุด)** · ✅ **ผ่านครบ 17 รอบ (17 ชุด)** · ไม่มีบรรทัด FAIL ทั้งสอง log |
| `npm run test:db` | **ไม่ได้รัน (ตั้งใจ)** — ไม่มีไฟล์ใต้ `server/` หรือ `tests/` ที่ใหม่กว่ารอบก่อน (`find server tests -newer review/phase-21.md` ว่าง) และรอบก่อน `test:db` ผ่าน 51/51 รอบ · คลัสเตอร์ชั่วคราว `:54330` ไม่ได้เปิด · ฐาน dev `:5432` ไม่ถูกแตะ |
| `check-schema-contract.js` · `check-status-sync.js` | ไม่มีอะไรให้ตรวจ (ไม่มี `schema.prisma` — schema เป็น SQL migration · ไม่มี `plan.md` ใน DEV) · `git status server/src/db/migrations` ว่าง → **ไม่มี schema change** (ตรง T-2802/T-2803 "ไม่แตะ server ไม่มี schema") · Data Model §2.15: แอปใช้รหัส `beta_tester` ถาวรตามสัญญา · วาดจาก `code` เมื่อ `asset_url` NULL |
| ของที่ค้าง | ไม่มี process ค้าง (`netstat` ไม่พบ `:45998` / `:54330`) · QA ไม่ได้แก้ไฟล์แอป/เทสต์ใด |

### เทียบสัญญา (อ่านโค้ด + เทสต์ที่รัน)

| กติกา | ผล | หลักฐาน |
|---|---|---|
| RM-19 (3.5) ใบละหนึ่งคำตอบ | ✅ | `headsupEngine.ts` `answer(cardIndex, …)` ทิ้งเมื่อ `cardIndex !== state.index` · ทั้งปุ่มและตัวตรวจเอียงเรียก `answer` ตัวเดียว (ตัวตรวจส่ง `state.index` ณ ตอนยิง) · เคส "tilt then tap … counts once (and the reverse)" · "stale answer … dropped" |
| แตะแล้วปลดการเอียงจนเครื่องตั้งตรง | ✅ | `if (source === 'tap') detector.disarm()` · `createTiltDetector` นับได้เมื่อ `armed` ซึ่งได้คืนเมื่อค่าสัมบูรณ์ของ u ≤ 0.3 เท่านั้น · เริ่มรอบ/เล่นต่อจากพักก็ไม่ armed · แตะที่ถูกล็อกไม่ปลด · เคส TP-RM19 ข้อ 20 |
| ล็อกแตะ 300 ms หลังเปลี่ยนใบ | ✅ | `TAP_LOCK_MS = 300` · `tapOpenAt = t + 300` ทุกครั้งที่การ์ดเปลี่ยน/เริ่ม/เล่นต่อ · ล็อกเฉพาะแตะ (การเอียงไม่ช้าลง) · เคสทดสอบก่อน/หลังครบ 300 ms ด้วยนาฬิกาจำลอง · จอปิดปุ่มเพิ่มระหว่างแฟลช 650 ms (เข้มกว่ากติกา — ดูคำตัดสินของ FE ข้อ 4) |
| หมดเวลาไม่รับอะไร | ✅ | `answer`/`feedTilt`/`pause` เรียก `tick()` ก่อนเสมอ → ถึง deadline แล้วจบทันทีแม้ interval ยังไม่เดิน · ใบที่ค้างไม่ลง `judged` (B-907) · เคส "an answer arriving after the deadline (before any tick) is rejected" |
| คะแนน = จำนวนถูก · ข้ามไม่หัก | ✅ | `hits`/`passes` แยก · เคส 8 ถูก + 3 ข้าม → 8 |
| `/finish` เฉพาะหมดเวลา/การ์ดหมด · ไม่เรียกเมื่อออก | ✅ (มีช่องแคบ #93) | เรียกจาก effect เดียวเมื่อ `engine.get().status === 'ended'` (สองเหตุ `time`/`cards`) ครั้งเดียวต่อ engine (`finishedFor`) · ยืนยันออก → `goHome()` ไม่มีสรุป · เคส UX-54 นับ `/finish` = 0 · **#93**: ยืนยันออกในเสี้ยววินาทีก่อนหมดเวลา engine ยังเดินระหว่างแอนิเมชันถอยกลับ |
| `count` = `DECK_SIZE` · ส่ง `seconds` | ✅ | `fetchHeadsDeck(api, codes, DECK_SIZE, secs)` · `DECK_SIZE = 60` · เคส 30/60/90 |
| 400 เรียบ ๆ · 500 ลองซ้ำ token เดิม · 429 ไม่ลองซ้ำ | ✅ | `submitFinish`: 400 → `notCounted` ทันที (กล่อง "ไม่นับเป็นเกมที่เล่นจบ" ไม่มีแถบ error ไม่มีปุ่ม) · 500 → ลองซ้ำ 3 ครั้ง (1/3/6 วินาที) ด้วย `deckToken` เดิม แล้ว `failed` + ปุ่มลองอีกครั้ง (token เดิม) · เลยหน้าต่าง `issuedAt + seconds + 3600` → หยุด · 429/เครือข่ายหลุด → `failed` ทันที (#88) · ผลเกมแสดงทุกกรณี |
| RM-19 (3.6) แนวนอน · กันจอดับ | ✅ (อ่านโค้ด — เครื่องจริงดู Unverified 78) | `lockLandscape` ตอน ready→play→timeup · cleanup `lockPortrait` · `_layout` ล็อกแนวตั้งตอนเปิด · `app.config` `orientation: 'default'` + ปลั๊กอิน `initialOrientation: 'PORTRAIT'` · keep-awake ช่วง ready/play · iOS ปัดกลับปิด (`gestureEnabled: false`) · ปุ่มย้อนกลับ Android = กล่องเดียวกัน |
| UX-58 พักเมื่อ `AppState` ไม่ active | ✅ | `watchActive` → `engine.pause()` (เวลาเหลือคงที่ · ไม่รับคำตอบ · ปลด tilt) · จอ "พักเกมอยู่" ซ่อนชื่อการ์ด · "เล่นต่อ" → deadline ใหม่จากเวลาที่เหลือ + ล็อกแตะ 300 ms + ต้องตั้งเครื่องตรง · ช่วงนับ 3 → นับใหม่ · เคส 20 วิ · พัก 5 นาที · เหลือ 40 |
| UX-59 / `newlyGranted` | ✅ | `HeadsUpSummary`: `newlyGranted` → "ได้กรอบ Beta Tester" (คอมโพเนนต์ `BetaFrameBanner` เดียวกับเกมห้อง) · ได้แล้ว → "คุณมีกรอบ Beta Tester แล้ว" (UX-56) · `granted:false` → ไม่มีกล่องกรอบ · ตัดสินจาก `newlyGranted` ไม่ใช่ `granted` (`security.md` #56) · ได้ครั้งแรก → `user.refresh()` ให้ guest เห็นกรอบที่ระบบใส่ |
| T-2723 วงจร `betaGrant` ใน store | ✅ | `betaFrameGranted` → `BETA_FRAME_GRANTED` (ต้องมี `frameCode`) · ไม่อยู่ใน `CLEARED_ROUND` → `ROUND_RESULT`/`QUIZ_FINISHED` ไม่ล้าง (มาก่อน/หลังจอผลก็แสดง — server แจกก่อนส่ง `roundResult` ใน `blacksheepMode.persistOutcome`) · ล้างที่ `GAME_STARTED` · `QUIZ_QUESTION` · `WHOAMI_STARTED` · `ROOM_ENTERED` · `BACK_TO_LOBBY` · `ROUND_ABORTED` · `RESET` · `REJOINED` ไปจออื่น · แสดงเฉพาะ `result`/`quizFinished` · TP-2723 ข้อ 1–3 มีเคสทุกข้อ |
| ด่านกันค่าสีตรง (MA-17 · TP-2802 ข้อ 3) | ✅ | `theme-guard-test.ts` สแกนทุกไฟล์ `src/**` ยกเว้น `theme.ts` · `config/frames.ts` หา hex · `rgb()/hsl()` · ชื่อสี · ค่าคงที่สีเก่า (มี self-test) · ผ่านทั้งหมด · QA ค้นเพิ่ม `fill=`/`stroke=` ใน SVG — ทุกค่ามาจาก `useTheme()` หรือค่าคงที่ใน `theme.ts` (`GOOGLE_BUTTON` · `SHEEP_COLORS`) หรือสีเสื้อของหมวดจาก server (ตรวจรูป `#RRGGBB` ก่อนใช้) |
| ธีมสองชุด (MA-17 · TP-2802) | ✅ | คีย์ `dark`/`light` ตรงกัน · ค่าตาม UX-21 (`#06090F`/`#41B8FF` · `#FFFFFF`/`#0862C9`) · คอนทราสต์ ≥ 4.5:1 / ขอบ ≥ 3:1 คำนวณในเทสต์ · `system` ตามเครื่องขณะเปิดแอป · ค่าเสีย = `system` · `AsyncStorage` คีย์ `futdiva.theme` ไม่ส่ง server · สีกรอบไม่อ่านธีม · `userInterfaceStyle: 'automatic'` |
| dependency (MA-12 · MA-17) | ✅ | ใหม่ 6 ตัวตรงรายการรับรอง: `expo-font` · `react-native-svg` · `expo-splash-screen` · `expo-sensors` · `expo-screen-orientation` · `expo-keep-awake` (`@expo/vector-icons` มากับ `expo`) · ไม่มีไลบรารีแอนิเมชัน · ฟอนต์ 5 ไฟล์ + `OFL-*.txt` ฝังผ่านปลั๊กอิน |
| whoami ซ่อนใน `beta` | ✅ | `BETA_FEATURES.whoami = false` · การ์ด "ใครคือใคร" กรองด้วย `features.whoami` (ไม่ใช่แสดงแบบกดไม่ได้) · Login ไม่แสดงชื่อโหมดนี้ (เคส) · ห้องรอไม่มีตัวเลือกโหมด |
| RM-8 Heads Up | ✅ | การ์ด/ทางเข้าอ่าน `features.headsup` · route `/headsup` อยู่ใต้ `Stack.Protected guard={inApp && features.headsup}` · fallback `beta` เปิด `headsup` + `betaFrame` (TP-RM19 ข้อ 27) |
| UX-12 ถ้อยคำรายงาน | ⚠️ **#92** | ห้องรอตรง UX-12 ทุกตัวอักษร (หัว "รายงาน {ชื่อ}?" + เนื้อความ) · **แต่จอใบ้คำได้ข้อความเดียวกัน** ขณะที่ UX-12 เขียน "จอใบ้คำใช้ข้อความเดิม" และร่าง (`RMSG` ≠ `RMSG_LOBBY`) แยกไว้ |
| UX-31 กล่องตัวเลข + แถบเต็มความกว้าง | ✅ | `CountdownTimer.tsx` `TimerBox` (ขวาแถบบน) + `TimerBar` (เต็มความกว้างใต้แถบบน ใน `RoomFrame`) · ฟ้า > 50% · เหลือง > 20% · แดงที่เหลือ · ตัวเลขเห็นตลอด · `accessibilityRole="timer"` + "เหลือ N วินาที" · `CountdownRing` ถูกลบ ไม่มีที่อ้างค้าง · Heads Up ใช้ scheme UX-53 (ดูคำตัดสินของ FE ข้อ 1) |
| UX-34 "คำใบ้ทั้งหมด" · UX-32 · UX-33 | ✅ | `ClueScreen` หัวข้อ "คำใบ้ทั้งหมด" + สถานะว่าง "ยังไม่มีคำใบ้" + ปุ่มรายงานต่อคน · โปรไฟล์: ปุ่มกลับ · แท็บ รูปโปรไฟล์/กรอบ · ThemePicker · guest/โหลด/โหลดพลาดครบ · ห้องรอ: รายชื่อมีเลข · ปุ่มเริ่มติดล่าง · ลูกศรมี label "ออกจากห้อง" + ถามยืนยัน · จอรอสุ่มใช้ `FieldOrb` |
| ข้อเสนอที่ยังไม่อนุมัติไม่ทำ (TP-2804 ข้อ 3) | ✅ | UX-35 ขั้นยืนยันโหวตไม่ถูกทำ (เคส "no ยืนยันโหวต" · แตะแล้วส่งทันที) · ไม่มีจอ "ฉันคือใคร" ใหม่ |
| ภาพ/ไอคอน (T-2803 · T-2806) | ✅ (ไฟล์ — เครื่องจริงดู Unverified 78) | `icon.png` 1024 ทึบ · adaptive foreground/monochrome มี alpha · splash สว่าง/มืด · SVG ต้นฉบับ + `export-brand.mjs` เก็บไว้ · QA เปิดดูภาพ: แท่งเอียง 5 แท่ง แท่งที่ 4 ฟ้าเยื้อง = แบบร่าง C ที่ผู้ใช้เลือก (T-2806 verified) |
| สถานะจริงตาม design-principles | ✅ | Heads Up: โหลด (โครง + ข้อความ) · ว่าง · พลาด + ลองใหม่ · ออฟไลน์ (ต่างจาก server error) · กำลังเตรียม (กดซ้ำไม่ส่งซ้ำ) · ไม่มีเซ็นเซอร์ · พัก · หมดเวลา/การ์ดหมด · สรุปไม่มีการ์ด · กำลังบันทึก/พลาด/ไม่นับ · ชื่อยาวไม่ตัด · BootOverlay ปกติ/ช้า 8 วิ/ล้ม/ลดการเคลื่อนไหว · Login กำลังเข้า/พลาด/Google ไม่ตั้งค่า · มีเคสรันทุกข้อ · ข้อยกเว้น #94 (`Confetti` ไม่เคารพลดการเคลื่อนไหว) |
| TP-RM19 ข้อ 25 กับ UX-56 | ✅ (ข้อสังเกต) | TP เขียน "`false` → ไม่แสดง" — โค้ดไม่แสดง**ข้อความ "ได้กรอบ"** แต่แสดง "คุณมีกรอบ Beta Tester แล้ว" ตาม UX-56 ฉบับอนุมัติ · อ่านว่าสอดคล้อง · `test-planner` อาจเขียนข้อ 25 ให้ชัด (ไม่บล็อก) |

### คำตัดสินที่ frontend ทำเอง — แจ้งผู้ใช้ (QA ไม่ตัดสิน)

1. **ตัวจับเวลา Heads Up ตาม UX-53** (ฟ้า → แดงเมื่อ ≤ 10 วินาที ไม่มีช่วงเหลือง) ต่างจากเกมห้อง (UX-31 ฟ้า→เหลือง→แดง) — `uxui/design.md` เปิดเป็นคำถามไว้แล้ว ("ยังเปิดอยู่: … จะให้เหมือนกันไหม")
2. **จอนับ 3 และจอหมดเวลาเป็นแนวนอน** — ผู้ใช้ตัดสินแนวนอนเฉพาะจอกำลังเล่น · สองจอนี้เป็นข้อเสนอของ UX ที่ส่งต่อ `system-analyst` (ร่างวาดแนวนอน)
3. **กล่องยืนยันออกไม่หยุดนาฬิกา** — QA เพิ่ม: ระหว่างกล่องเปิด **การเอียงยังนับคำตอบ** (engine ยังเล่นอยู่) · ถ้าเวลาหมดขณะกล่องเปิด กล่องปิดเองและรอบนับว่าเล่นจบ (เรียก `/finish`)
4. **แฟลชคำตอบ 650 ms** — ปุ่มแตะปิดตลอดแฟลช (เข้มกว่ากติกา 300 ms) · QA เพิ่ม: **การเอียงไม่ถูกปิดระหว่างแฟลช** — คนที่ตั้งเครื่องกลับตรงแล้วเอียงซ้ำเร็วภายใน 650 ms จะตอบใบถัดไปที่ชื่อยังถูกแฟลชบังอยู่
5. **ปุ่ม "ลองอีกครั้ง" และบรรทัดรอง "รอบนี้ไม่ได้ใช้รับกรอบ"** — ทั้งสองติดป้าย "ข้อเสนอ" ในร่างที่อนุมัติ (`redesign-v2.html` `hsummary`)
6. **ปุ่ม Google ใช้ Bai Jamjuree แทน Google Sans** — ข้อต่างจากคู่มือแบรนด์ Google (Google Sans ไม่ใช่ SIL OFL ฝังไม่ได้ตาม MA-17) · สี/เส้น/ระยะ/โลโก้ G ตามคู่มือ
7. **ออฟไลน์ปิดปุ่มสร้างห้อง · เข้าคิว · เข้าห้องด้วยรหัส** (แถบ "กำลังเชื่อมต่อเซิร์ฟเวอร์…") — ทางเข้า Heads Up ยังกดได้ตาม UX-50
8. ตัวเลขที่ FE ตั้งเอง (ไม่มีในเอกสาร): splash กันเหนียว 6 วินาที (`SPLASH_MAX_HOLD_MS`) · ระยะลองซ้ำ `/finish` 1/3/6 วินาที (สัญญาบอกแค่ "เว้นระยะเพิ่มขึ้น ≤ 3 ครั้ง") · ค่าเริ่ม 60 วินาที + 2 หมวดแรก (UX-51 "ยกมาจากเว็บเดิม ยังไม่ใช่กติกาในเอกสาร") · BootOverlay "ช้า" 8 วินาที (ข้อเสนอของ UX-24)

## Verified File Manifest

อ่านจริงทุกไฟล์ · ไม่มีไฟล์แอป/เทสต์ถูกแก้โดย QA
- **T-2802**: `mobile/src/theme.ts` · `useTheme.tsx` · `themeStore.ts` · `themeInstance.ts` · `useReduceMotion.ts` · `components/ThemePicker.tsx` · `components/Button.tsx` · `components/Plate.tsx` · `auth/storage.ts` · `app.config.ts` · `package.json` · `assets/fonts/*` (5 ไฟล์ + OFL 2 ไฟล์) · เทสต์ `theme-tokens-test.ts` · `theme-store-test.ts` · `theme-switching-test.tsx` · `theme-guard-test.ts` · `theme-config-test.ts` · `theme-screens-test.tsx`
- **T-2803**: `src/splash.ts` · `app/_layout.tsx` · `components/BootOverlay.tsx` · `FieldOrb.tsx` · `LogoC.tsx` · `ModePicture.tsx` · `GoogleButton.tsx` · `AppleButton.tsx` · `screens/LoginScreen.tsx` · `screens/HomeScreen.tsx` · `assets/icon.png` · `splash-icon.png` · `splash-icon-dark.png` · `android-icon-*.png` · `favicon.png` · `assets/brand/*` · เทสต์ `splash-test.ts` · `brand-assets-test.ts` · `boot-overlay-test.tsx` · `login-redesign-test.tsx` · `home-screen-test.tsx`
- **T-2804**: `components/CountdownTimer.tsx` (ใหม่ · แทน `CountdownRing.tsx` ที่ถูกลบ) · `RoomFrame.tsx` · `ScreenFrame.tsx` · `TopBar.tsx` · `AlertLine.tsx` · `LeaveRoomButton.tsx` · `ReportPlayerButton.tsx` · `ConfirmDialog.tsx` · `NoticeBar.tsx` · `ReadyFooter.tsx` · `Confetti.tsx` · `GameScreen.tsx` · `GuessPicker.tsx` · `PlayerAvatar.tsx` · `RankList.tsx` · `SectionTitle.tsx` · `Screen.tsx` · `PlaceholderScreen.tsx` · `ProfileFrame.tsx` · `config/frames.ts` · `screens/SetNameScreen.tsx` · `ProfileScreen.tsx` · `LobbyScreen.tsx` · `QueueScreen.tsx` · `ClueScreen.tsx` · `VotingScreen.tsx` · `ResultScreen.tsx` · `QuestionScreen.tsx` · `QuizRevealScreen.tsx` · `QuizFinishedScreen.tsx` · `WhoamiTurnScreen.tsx` · `WhoamiRevealScreen.tsx` (restyle) · เทสต์ `redesign-t2804-test.tsx` · `countdown-timer-test.tsx` · `lobby-screen-test.tsx` · `profile-screen-test.tsx` · `game-*-screens-test.tsx` · `game-full-round-test.tsx` · `navigation-shell-test.tsx` · `profile-frame-test.tsx` · `test-utils/*`
- **T-2723**: `components/BetaFrameBanner.tsx` (ใหม่) · `game/gameStore.ts` · `screens/ResultScreen.tsx` · `screens/QuizFinishedScreen.tsx` · เทสต์ `beta-frame-banner-test.tsx` · `game-store-test.ts` — อ่านประกอบ (ไม่เปลี่ยน): `server/src/game/modes/blacksheepMode.js` (`persistOutcome` แจกก่อนคืนผล) · `server/src/realtime/betaFrameNotifier.js` · `events.js`
- **T-2106 / #87**: `screens/HeadsUpScreen.tsx` · `screens/headsup/HeadsUpSetup.tsx` · `HeadsUpRound.tsx` · `HeadsUpSummary.tsx` · `game/headsup.ts` · `game/headsupEngine.ts` · `game/headsupDevice.ts` · `app/headsup.tsx` · `config/releaseMode.ts` · `api/appConfig.ts` · เทสต์ `headsup-engine-test.ts` · `headsup-api-test.ts` · `headsup-screens-test.tsx` · `release-mode-test.ts` · `app-config-test.ts` — อ่านประกอบ (ไม่เปลี่ยน): `server/src/api/validators/headsupValidator.js` · `server/src/realtime/handlers/reportHandlers.js` (ข้อมูลที่รายงานส่งจริง — #92)
- **เอกสาร (อ่านอย่างเดียว)**: ตามบล็อก "เกณฑ์ที่รอบนี้ใช้เทียบ" ด้านบน

## Per-Task Results

| Task | ผล | หลักฐาน |
|---|---|---|
| **T-2802** | ✅ Verified | TP-2802 ข้อ 1–10 มีเคสและผ่านทุกข้อ (ข้อ 9 "โหลดฟอนต์ไม่ได้ไม่ค้าง" = ฝังตอน build ไม่มีการโหลดตอนรัน) · MA-17 (1)(2)(3) ครบ · ด่านกันค่าสีตรงทำงานจริง (มี self-test) · ส่วน [D] ที่ต้องเห็นบนเครื่อง → Unverified 78 |
| **T-2803** | ✅ Verified | TP-2803 ข้อ 1–5: splash ค้างจนอ่านธีม+session เสร็จ + ตัวกันเหนียว + ไม่ค้างเมื่อล้ม · BootOverlay ช้า/ล้ม/ลองใหม่/ลดการเคลื่อนไหว · Login เดิมไม่เปลี่ยน (TP-2001 ผ่าน) · ปุ่ม Google/Apple ตามคู่มือ (ยกเว้นฟอนต์ — แจ้งผู้ใช้) · หน้าแรก 3 การ์ด ไม่มี "ใครคือใคร" · ไม่มีทางเข้าฟีเจอร์ที่ปิด · ไอคอน/splash = แบบร่าง C ตาม T-2806 |
| **T-2804** | ⚠️ Partial | ครบเกือบทั้งหมด: UX-31 · UX-32 · UX-33 · UX-34 "คำใบ้ทั้งหมด" · UX-57 · UX-35 ไม่ถูกทำ · TP-2804 ข้อ 2 (ชุดเคสเดิมผ่าน) · **ขาดข้อเดียว: #92** — ถ้อยคำรายงานบนจอใบ้คำไม่ตรง UX-12 ("จอใบ้คำใช้ข้อความเดิม") และข้อความเดิมเองไม่ตรงข้อมูลที่ส่งจริง → ต้องให้คนเลือก |
| **T-2723** | ✅ Verified | RM-17 "มาก่อนหรือหลังจอผลก็แสดง" · ไม่ได้ event = ไม่มีแถบ · ไม่ค้างไปเกมถัดไป · ตำแหน่งตาม UX-59 (ใต้หัวผล `result` · บนสุด `quiz-finished`) ไม่บังปุ่มหลัก · คอมโพเนนต์เดียวกับ Heads Up · TP-2723 ข้อ 1–3 |
| **T-2106** | ✅ Verified (+ #93 Low) | TP-RM19 ข้อ 14–27 (รวม 17a) มีเคสหน่วย/จอทุกข้อที่เป็น [U*] · RM-19 (3.5)(3.6) · UX-50…UX-59 · ออกกลางเกมกลับหน้าแรกตาม requirement · #87 ปิด · ส่วนเครื่องจริง → Unverified 78 · ข้อสังเกตไม่บล็อก #93 · #95 |

## Issues Found

**รอบ FULL 2026-12-12**: ไม่มี Critical/Important · **ปิด #87** · เปิด **#92** Minor (T-2804 · ถ้อยคำรายงานจอใบ้คำ — ต้องให้คนตัดสิน) · **#93** Low (T-2106 · ยืนยันออกก่อนหมดเวลาเสี้ยววินาที) · **#94** Low (`Confetti` กับลดการเคลื่อนไหว) · **#95** Low (สรุป Heads Up ใน `full` พูดถึงกรอบเมื่อ `/finish` ล้ม · ชื่อเคสล้าสมัย) · อัปเดต #88 (ฝั่งแอปทำแล้ว) · Unverified ข้อ 73 · 77 อัปเดต · เพิ่มข้อ 78 · ไม่เพิ่ม 🔒 (ดู Review Outcome)

## Review Outcome

**Status:** ⚠️ Partial (FULL)

- **ขอบเขต**: T-2802 · T-2803 · T-2804 · T-2723 · T-2106 (+ #87) — ไม่ขยาย · server ไม่เปลี่ยนตั้งแต่รอบก่อน
- ✅ **T-2802** · ✅ **T-2803** · ⚠️ **T-2804** (#92) · ✅ **T-2723** · ✅ **T-2106**
- ด่านกลไก: typecheck/lint แอป exit 0 · `npm test -w mobile` **823/823 (45 ชุด)** · gate **PASS** · `npm test` 18/18 (`full`) + 17/17 (`beta`) · `test:db` ไม่รันเพราะ server/tests ไม่เปลี่ยน (รอบก่อน 51/51)
- 🔒 **Security gate**: ไม่เพิ่ม — 5 งานนี้เป็นจอของแอป ไม่มีช่องรับข้อมูลใหม่ ไม่เก็บข้อมูลส่วนตัวใหม่ (ค่าธีมไม่ใช่ความลับ · `deckToken` อยู่ในหน่วยความจำ ส่งผ่าน client Bearer เดิม) · ข้อของ `security` ที่เกี่ยว: `security.md` #56 (Low · server ตอบ `granted:true` เกินจริง → แอปจะเขียน "คุณมีกรอบ Beta Tester แล้ว" ในกรณีนั้น) ยังเป็นของ `backend-engineer` — QA ไม่ปิด
- **Unverified**: ข้อ 78 (การเอียง · การหมุนจอ · กันจอดับ · พักเกม · splash · ฟอนต์ · ทรงเอียง · ปุ่มแบรนด์ · ทุกจอทั้งสองธีมด้วยตา) + ข้อ 73 · 77 — ต้อง build dev client ใหม่ (native module ใหม่ 6 ตัว + ปลั๊กอิน) ก่อน T-2603
- **ต้องให้คนตัดสิน**: (1) **#92** เลือก (ก) ตาม UX-12 ตัวอักษร (FE แยกข้อความจอใบ้คำกลับเป็นข้อความเดิม) หรือ (ข) แก้ UX-12 ให้จอใบ้คำใช้ข้อความใหม่ด้วย (โค้ดวันนี้ตรงแล้ว · ข้อความเดิม "คำใบ้ล่าสุด" ไม่ตรงข้อมูลที่ server เก็บจริงซึ่งเป็นคำใบ้ดิบทุกคำ) (2) **T-2804 ⚠️ Partial**: ยอมรับ / ส่งกลับ / แบ่งขอบเขต (3) คำตัดสินที่ FE ทำเอง 8 ข้อด้านบน — รับหรือสั่งแก้ (4) วันที่ 2026-12-12 ของรอบนี้
- **ผู้รับงานต่อ**: ผู้ใช้ (ผ่าน `uxui-designer`/BA workspace) → #92 · BA workspace (relay ตาราง Knowledge sync ลำดับ 108–112) · `frontend-engineer` (#92 หลังตัดสิน · #93 · #94 · #95) · `devops` (Unverified 78 · build dev client ใหม่)
