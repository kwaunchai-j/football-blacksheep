# review.md — membership-coins

**โมดูล**: `membership-coins` — สมาชิก Google OAuth + กระเป๋าเหรียญ + guest mode + โฆษณาแลกรางวัล
**Workspace**: DEV (`C:\football-blacksheep`) · three-repo mode
**รอบล่าสุด**: 2026-09-10 · verify mode: **FULL** · ผลรอบ QA: **⚠️ Partial** — ดู [Verify round — 2026-09-10](#verify-round--2026-09-10-full)
**รอบก่อนหน้า**: 2026-09-09 **⚠️ Partial (FULL)** — เก็บถาวรแบบ verbatim ที่ [`review/phase-2.md`](review/phase-2.md)

> ชื่อโมดูลนี้ตั้งจากฝั่ง DEV เพราะ Knowledge repo (`C:\football-blacksheep-knowledge`) ยังไม่มี
> `_docs/module/` สักโฟลเดอร์ ถ้ารอบ BA/SA จริงตั้งชื่ออื่น ให้ยึดชื่อจาก Knowledge repo แล้วย้ายไฟล์นี้ตาม

---

## Open Issues — all phases

| # | ระดับ | เรื่อง | จุด | สถานะ |
|---|---|---|---|---|
| 1 | Blocker (production) | ไม่มีทางได้เหรียญ/สิทธิ์สร้างห้องบน production เลย — ทางเดียวที่มีคือโฆษณา และ provider ที่แจกรางวัลได้จริงมีแค่ `mock` ซึ่งถูกบังคับปิดบน production (GAM ยังไม่มี SSV ดู `security.md` #3, Omise ยังไม่ได้ทำ) | `server/src/ads/adRewardService.js#requireProvider` | เปิด |
| 2 | Blocker (production) | `ADMIN_KEY` ปัจจุบันยาว 14 ตัว < เกณฑ์ 16 ตัว → server จะ `process.exit(1)` ตั้งแต่บูตบน production | `.env`, `server/src/config/env.js#FATAL_IN_PRODUCTION` | **ปิด (2026-09-09)** — ตรวจ `.env` จริงแล้ว: `ADMIN_KEY` 32 ตัว, `JWT_SECRET` 48 ตัว ผ่านเกณฑ์ทั้งคู่ (ข้อนี้ค้างสถานะเก่าไว้ ทั้งที่ security.md #1 บันทึกการหมุนคีย์ไปตั้งแต่ 2026-09-08) |
| 3 | Blocker (production) | `GOOGLE_CLIENT_ID` ยังว่าง → บูต production ไม่ผ่านเช่นกัน และล็อกอิน Google ยังไม่เคยถูกรันจริงสักครั้ง | `.env` | **ปิด (2026-09-10)** — ล็อกอิน Google สำเร็จจริงแล้วทั้งเส้น หลังแก้ #15 (COOP) · หลักฐาน: `GET /api/auth/me` คืน `200` พร้อม `displayName` และ `coins: 4` (โบนัสสมัคร 3 + โฆษณา 1) แปลว่า `verifyIdToken` → สร้าง user → เซ็น JWT → cookie ทำงานครบเส้น · ประวัติเดิม: **ลดระดับ (2026-09-09)** — ผู้ใช้สร้าง OAuth client แล้ว ค่าถูกย้ายจาก `.env.example` (ที่ขึ้น git) มาไว้ใน `.env` ตัวจริง (73 ตัวอักษร) · ยืนยันด้วยการรันจริง: `validateEnv` บน `NODE_ENV=production` ผ่านครบทุกด่านแล้ว (ไม่ `exit(1)`), บูต dev ไม่มี warning `GOOGLE_CLIENT_ID` อีก, และ `GET /api/auth/config` คืนค่า client id ให้ฝั่ง client จริง · **ครึ่งที่ยังเปิด**: การล็อกอิน Google ทั้งเส้น (ปุ่ม GIS → `POST /api/auth/google` → `verifyIdToken`) **ยังไม่เคยถูกรันจริงสักครั้ง** ต้องมีคนกดล็อกอินจริงบนเบราว์เซอร์ และ OAuth client ต้องตั้ง Authorized JavaScript origin ให้ครอบ `http://localhost:3000` ไม่งั้น GIS ตอบ `origin_mismatch` — ดู Unverified Behaviour #1 |
| 4 | Important | ไม่มีเอกสาร `requirement.md` / `design.md` / `plan.md` / `test-plan.md` — ทั้งฟีเจอร์นี้ถูกสร้างจากข้อตกลงปากเปล่าที่บันทึกไว้เท่านั้น (ผู้ใช้อนุมัติให้ข้าม chain โดยรู้ตัว) | Knowledge repo | เปิด ดู [Knowledge sync](#knowledge-sync--three-repo-mode) |
| 5 | Important | ไม่มีชุดทดสอบอัตโนมัติในโปรเจกต์ และ `npm run lint` / `npm run typecheck` ที่ `.agent-team/config.yaml` ประกาศไว้ **ไม่มีอยู่จริง** ใน `package.json` | root `package.json` | **ปิด (2026-09-09, หลังแก้ตามผล QA)** — `npm test` มีจริงแล้ว (`tests/run.js` 3 ชุดที่ไม่ต้องใช้ DB, 27 เคส) และ `npm run test:db` เพิ่มชุด regression ที่ต้องมี Postgres (39 เคส) รวม **66/66 ผ่าน** · `static-analysis-gate.js` ของโปรเจกต์รายงาน **PASS ทุกด่าน** แล้ว · สถานะเดิมก่อนแก้: **ยังเปิด (แก้สถานะโดย QA)** — `lint` มีจริงและเป็นด่านจริง (0 error / 6 warning) · `typecheck` มีจริงแต่**ครอบไม่ครบ** ดู #10 · `npm test` ที่ config ประกาศไว้ยัง**ไม่มีสคริปต์** ทำให้ `static-analysis-gate.js` ของโปรเจกต์รายงาน `FAIL (repo) :: test` และด่านกลไกทั้งชุดยังไม่ผ่าน — DEV เขียนว่า "ครึ่งหนึ่งปิด" ซึ่งเกินจริงไปหนึ่งขั้น |
| 6 | Minor | `roomCreateLimiter` และ `paymentLimiter` ถูกนิยามไว้แต่ไม่เคยถูกใช้ที่ไหนเลย — การสร้างห้องวิ่งผ่าน socket ซึ่ง express limiter ครอบไม่ถึง | `server/src/api/middlewares/rateLimiters.js` | **ปิด (ยืนยันโดย QA 2026-09-09)** — `roomCreateLimiter` ถูกลบจริง ไม่เหลือ reference ที่ไหน และ `realtime/rateLimit.js` ครอบ socket ได้จริง (17/17 + 7/7 ผ่าน) · **แต่ตัวแทนที่มีช่องโหว่ของตัวเอง ดู #11/#12 ซึ่งเป็นข้อใหม่ ไม่ใช่การเปิด #6 ซ้ำ** |
| 7 | Minor | bundle ฝั่ง client 1.15 MB (gzip 360 kB) ยังไม่ได้ code-split | `client/` | เปิด |
| 8 | Minor | `react-hooks/set-state-in-effect` เตือน 5 จุด (`CountdownRing.jsx:11`, `ProfileCustomizeModal.jsx:65`, `RewardedAdModal.jsx:41,68`, `HomeScreen.jsx:242`) + `react-refresh/only-export-components` อีก 2 จุด (`GameContext.jsx:818,824`) รวม **7 warning** | `client/src/`, `eslint.config.js` | เปิด (**แก้ตัวเลข 2026-09-10 โดย QA** จากผล `npm run lint` ที่รันเอง: จำนวนเดิม 6 → 7 เพราะ `ProfileCustomizeModal.jsx:65` เพิ่มมาในรอบนี้ · เลขบรรทัดของ `HomeScreen` เลื่อน 117→242 และ `GameContext` 789,795→818,824 หลัง redesign UI · เคยแก้ตัวเลขมาแล้วครั้งหนึ่งเมื่อ 2026-09-09) |
| 9 | Minor | `paymentLimiter` ยังไม่ถูกใช้ — ต้องผูกเข้ากับ route ชำระเงินตอนทำ Omise ไม่งั้นจะกลายเป็นโค้ดตายอีกตัว | `server/src/api/middlewares/rateLimiters.js` | เปิด (ผูกกับงาน Omise) |
| 10 | Important | **ด่าน `typecheck` ครอบไฟล์ฝั่ง client เป็นศูนย์ไฟล์** — `include` ใช้ `client/src/**/*.{js,jsx}` แต่ glob ของ `include` ใน tsconfig **ไม่รองรับ brace expansion** จึงไม่ match อะไรเลย `tsc --listFiles` เห็นจากฝั่ง client แค่ `client/vite.config.js` ไฟล์เดียว · ลองครอบจริงแล้วมี error ซ่อนอยู่ 10 ข้อ | `tsconfig.json` (บรรทัด `include`) | **ปิด (2026-09-09)** — แยก glob เป็น `client/src/**/*.js` / `*.jsx` / `*.d.ts` ยืนยันด้วย `tsc --listFiles` ว่าเห็นไฟล์ใน `client/src` 20 ไฟล์ (เดิม 0) · error ที่ซ่อนอยู่ 10 ข้อแก้หมดแล้ว |
| 11 | Important 🔒 Security gate | **เพดานต่อ IP บน socket หลบได้ทั้งหมดบน IPv6** — `clientIp()` คืนที่อยู่ดิบ ไม่ได้ย่อเป็น /64 ผู้ใช้ที่ได้ prefix /64 (ปกติของ IPv6 ทั่วไป) สลับที่อยู่ต้นทางได้ไม่จำกัด → `createRoom` 10/นาที และ `joinRoom` 60/นาที ไร้ผล · `roomCreateLimiter` ที่ถูกลบไปเคยใช้ `ipKeyGenerator` จัดการเรื่องนี้ พร้อมคอมเมนต์เตือนว่า "อย่าเขียน req.ip เองตรงๆ" | `server/src/realtime/rateLimit.js#clientKey` | **ปิด (2026-09-10 — ยืนยันและปิดโดย agent `security`)** — `clientKey()` ย่อผ่าน `ipKeyGenerator` ของ express-rate-limit (ฟังก์ชันเดียวกับที่ limiter ฝั่ง HTTP ใช้) IPv6 ถูกย่อเป็น /56, IPv4 และ IPv4-mapped คงเดิม · `security` ไม่ได้เชื่อเทสต์ของ DEV อย่างเดียว: รัน `npm test` เองทั้งชุด (ผ่านครบ 4 ชุด รวมหมวด `[G]` 4 เคส) **และ** เรียก `__test.clientKey()` ตรงๆ ด้วยชุดที่อยู่ที่เลือกเอง — ที่อยู่คนละตัวใน /64 และ /56 เดียวกันได้ key เดียวกัน, `2001:db8:abcd:1300::1` ตกคนละถัง (ขอบ /56 ถูกต้อง), zone id `%eth0` ไม่ทำให้หลุดถัง, IPv4/IPv4-mapped ไม่ถูกย่อ, ค่าว่าง/`null` ตกไปถัง `unknown` (เข้มขึ้น ไม่ใช่หลวมลง) · **ช่องหลบบน IPv6 ถูกปิดจริง** · ความเสี่ยงที่เหลือ (ผู้โจมตีที่ได้ /48 หรือเช่า cloud ยังหมุนถังได้ · ตัวนับอยู่ใน process เดียว) บันทึกไว้ใน `security.md` #5 ไม่ถือว่าเปิดข้อนี้ใหม่ |
| 12 | Minor | **`leaveRoom` ถูกด่านความถี่ทิ้งเมื่อโควตาต่อการเชื่อมต่อเต็ม (120/นาที)** — พิสูจน์แล้วว่า server ไม่เคยเห็น event ผลตามมา: `guestPassRestored` ไม่ยิง → guest ที่จ่ายด้วยการดูโฆษณาเสียบัตรผ่านฟรี และผู้เล่นค้างในห้องฝั่ง server ทั้งที่ UI ออกไปแล้ว (`disconnect` เก็บกวาดให้ทีหลังจึงไม่ค้างถาวร) · เกมจริงยิงแค่ 3-4 event/คน/รอบ โอกาสชนเพดานจึงต่ำมาก | `server/src/realtime/rateLimit.js`, `server/src/realtime/handlers/roomHandlers.js#LEAVE_ROOM` | **ปิด (2026-09-09)** — `leaveRoom` ได้ถังของตัวเอง (`PER_SOCKET_EVENT_RULES`, 60/นาทีต่อการเชื่อมต่อ) การยิง event อื่นรัวๆ เบียดจนไม่เหลือโควตาไม่ได้อีก · เทสต์ [C] กลับด้านมายืนยันพฤติกรรมใหม่แล้ว |
| 13 | Minor | **`socket.use` ทิ้ง packet โดยไม่เรียก `next` → ack/callback ของ packet นั้นไม่ถูกเรียกเลย** (พิสูจน์แล้ว) วันนี้ยังไม่กระทบเพราะ client ไม่ได้ใช้ ack สักจุด แต่เป็นกับดักของโค้ดที่จะเขียนต่อ | `server/src/realtime/rateLimit.js` | **ปิด (2026-09-09)** — บันทึกไว้เหนือ `socket.use` ตรงๆ ว่าถ้ามี event ที่ใช้ ack ต้องเรียก callback ตัวสุดท้ายของ args ด้วย error ที่จุดนั้น ไม่งั้น client ค้าง · เทสต์ [E] ยังยืนยันพฤติกรรมปัจจุบันไว้ |
| 14 | Minor | **`.env.example` ถูกแก้ในรอบ 2026-09-09 แบบไม่มีใครบันทึก**: URL ของ Google Cloud console ถูกลบออกจากคอมเมนต์ เหลือ `# สร้างที่ — ใช้ตัวเดียวกัน…` ที่ไม่ชี้ไปไหน ทั้งที่เป็นทางเดียวที่บอกผู้ใช้ว่าจะไปสร้าง OAuth client ที่ไหน (Open Issue #3 รออยู่) | `.env.example:11` | **ปิด (2026-09-09)** — ผู้ใช้คืนค่า URL เองแล้ว ตรวจกับไฟล์จริง: บรรทัด 11 มี `https://console.cloud.google.com/apis/credentials` ครบ และ `git diff` สะอาด · หมายเหตุ: **ไม่ใช่การแก้ของรอบ DEV/QA**: `git diff` ยืนยันว่าเป็นการแก้ใน working tree จากนอกไปป์ไลน์ (HEAD ยังมี URL ครบ) จึงไม่แตะให้เพราะอาจตั้งใจ · กู้ค่าเดิมได้จาก HEAD — **เป็นการตัดสินใจของผู้ใช้ และเป็นคำสั่ง git ที่ผู้ใช้ต้องรันเอง** |
| 15 | Blocker (dev + production) | **`Cross-Origin-Opener-Policy: same-origin` (ค่า default ของ helmet) ทำให้ล็อกอิน Google ค้างเป็นหน้าขาวถาวร** — Google ส่ง id_token กลับด้วย `window.opener.postMessage` แต่ COOP ตัดสาย opener ของ popup ข้ามโดเมนทิ้ง | `server/src/app.js` | **ปิด (2026-09-10)** — ตั้งเป็น `same-origin-allow-popups` ยืนยันด้วย `curl -I` แล้ว + ตรึงด้วย `tests/security-headers.test.js` ดู [รอบแก้ COOP](#รอบแก้-coop--2026-09-10-dev-ยังไม่ใช่รอบ-qa) · **แต่ยังไม่มีใครล็อกอินสำเร็จจริงหลังแก้** |
| 16 | Important 🔒 | **`npm run test:db` ปิดฤดูกาลจริงบนฐานข้อมูลจริง แล้วแจกกรอบรางวัลถาวรให้บัญชีที่ไม่ใช่ fixture ของตัวเอง** — `tests/profile-frames.test.js` หมวด `[7]` เรียก `seasonRepository.rollover({ force: true })` กับฤดูกาลที่เปิดอยู่ **ของจริง** · `rollover()` จัดอันดับ *ทุก* แถวใน `player_season_stats` ของฤดูกาลนั้น แล้ว `INSERT` ลง `user_frames` ถาวร ส่วน `cleanup()` ลบเฉพาะ `createdUserIds` ของตัวเอง → ของคนอื่นค้างตลอดไป · **พิสูจน์แล้วด้วยของจริง** ไม่ใช่การอ่านโค้ด: แถว `user_frames(user_id=12, champion_s, source=rank, season_id=1, acquired_at=2026-09-10T11:14:47Z)` เป็นของ `qa-dio1ez@example.test` ที่ `created_at=2026-09-09T18:41:37Z` (ไม่ใช่ fixture ของรอบวันนี้) และ `rollover({force,dryRun})` ที่ QA รันวันนี้ตอบว่าจะแจก `champion_s` ให้ `userId 12` ตรงกันเป๊ะ · ถ้าบัญชีจริง (`id 11`) เคยเล่นสักเกมในฤดูกาลนี้ ทุกครั้งที่รัน `test:db` จะได้กรอบรางวัลถาวรฟรี และถ้า process ถูก kill ก่อน `cleanup()` ฤดูกาลจริงจะค้างเป็นปิด + มีฤดูกาลใหม่เปิดแทน = ตารางคะแนนของจริงว่างเปล่า | `tests/profile-frames.test.js` (หมวด `[7]` + `cleanup()`) | **ปิด (2026-09-10, หลังแก้ตามผล QA)** — เทสต์เลิกยุ่งกับฤดูกาลจริงแล้ว: พักฤดูกาลจริงไว้ → เปิด `ฤดูกาลทดสอบ (qa)` → ใส่สถิติเฉพาะ fixture → `rollover` → ลบฤดูกาลทดสอบ → คืนฤดูกาลจริงกลับมาเปิดโดยชี้ด้วย `id` ที่จำไว้ (เดิมใช้ `max(id)` ซึ่งชี้ผิดตัวได้) · เพิ่ม **ด่านนิรภัย** ที่ `throw` ทิ้งก่อนแจกกรอบถ้าฤดูกาลทดสอบมีสถิติของบัญชีอื่นปนอยู่ · เพิ่ม assertion `ไม่มีบัญชีอื่นได้กรอบรางวัลจากการรันเทสต์` เป็นด่านกันถอยหลัง · `cleanup()` ลบ `user_frames`/`player_season_stats` ของฤดูกาลทดสอบเองด้วย และทนถูกเรียกซ้ำได้ · ยืนยันด้วยการรันจริง: หลังรัน `test:db` ฐานข้อมูลเหลือ `seasons` แถวเดียว (`ฤดูกาลที่ 1` เปิดอยู่) และไม่มี `user_frames` แถวใหม่เพิ่ม · **แถวที่การรันครั้งก่อนทำค้างไว้ยังอยู่ ดู #22** |
| 17 | Important | **สลับรูปโปรไฟล์กลับมาที่ "รูป Google" แล้วรูปหายจนกว่าจะล็อกอินใหม่** — `parseAvatarChoice` คืน `ref: null` เมื่อ `kind==="google"` แล้ว `userRepository.setAvatar` เขียน `avatar_ref = NULL` ทับ URL เดิมทิ้ง · ตัวที่เติมค่ากลับคือ `refreshGooglePicture` ซึ่งวิ่งเฉพาะตอน `loginWithGoogle` เท่านั้น ผู้ใช้จึงเห็นตัวเองกลายเป็นอวาตาร์ตัวอักษรแรกทั้งระบบ (ห้อง/ตารางคะแนน/การ์ดโปรไฟล์) จนกว่าจะออกแล้วล็อกอินใหม่ · โมดอลยิ่งกลบอาการ เพราะช่อง "รูป Google" preview ด้วย `ref: null` อยู่แล้วตอนใส่ preset จึงดูเหมือนปกติ · **พิสูจน์ด้วยการยิง API จริง**: `PUT /api/profile/avatar {kind:"preset"}` → `{kind:"google"}` แล้วได้ `avatar.ref = null` ทั้งที่ก่อนหน้ามี URL อยู่ | `server/src/api/validators/profileValidator.js#parseAvatarChoice`, `server/src/db/repositories/userRepository.js#setAvatar` | **ปิด (2026-09-10, หลังแก้ตามผล QA · ผู้ใช้อนุมัติ schema)** — รากของปัญหาคือคอลัมน์ `avatar_ref` ตัวเดียวถูกใช้เก็บสองความหมาย (URL จาก Google กับ preset ที่ผู้ใช้เลือก) จึงแยกเป็น **`users.google_picture TEXT`** (nullable, additive) พร้อม backfill ย้ายค่าที่ `LIKE 'http%'` ออกจาก `avatar_ref` · `refreshGooglePicture` เขียนทับ `google_picture` **ทุกครั้งที่ล็อกอินโดยไม่สนว่าใช้รูปแบบไหนอยู่** · `publicAvatar()` เลือกคอลัมน์ตาม `kind` ให้ client เห็นรูปทรงเดิม · `findLeaderboard` ใช้ `CASE` แบบเดียวกัน · ซ้อมรันใน transaction แล้ว `ROLLBACK` ก่อนรันจริง · เพิ่มด่านกันถอยหลัง 5 ข้อในเทสต์ รวมข้อที่สลับ google → preset → google แล้วยืนยันว่าไม่มีค่าไหนหาย |
| 18 | Important 🔒 | **`GET /api/leaderboard` เป็น endpoint สาธารณะ และตอนนี้ส่ง `avatarRef` = URL รูปโปรไฟล์ Google ของสมาชิกออกไปให้คนที่ไม่ได้ล็อกอิน** — กติกาที่ผู้ใช้เคาะ (Knowledge sync แถว 8) พูดถึงการเห็นรูปกันเฉพาะ **"ในห้อง"** ไม่ได้ครอบถึงหน้าสาธารณะ · ยืนยันด้วยการยิงจริงแบบไม่มี cookie: `200` พร้อมฟิลด์ `avatarKind`/`avatarRef`/`frameCode` · วันนี้ค่ายังเป็น `null` ทุกแถวเพราะบัญชีจริงยังไม่มีรูปเก็บไว้ จึงยัง**ไม่รั่วจริง** แต่จะรั่วทันทีที่มีใครล็อกอินรอบถัดไป (`refreshGooglePicture` เติมค่าให้) | `server/src/db/repositories/playerRepository.js#findLeaderboard`, `server/src/api/routes/leaderboardRoutes.js` | **ปิด (2026-09-10 — ผู้ใช้เคาะกติกาแล้ว)** — ผู้ใช้ตัดสินใจว่า **ให้ตั้งชื่อเล่นสาธารณะเองได้ และห้ามซ้ำกัน** · เพิ่ม `users.public_name` (NOT NULL + unique index บน `lower(public_name)` = เทียบแบบไม่สนตัวพิมพ์) พร้อม backfill ชื่อจาก id ให้บัญชีเดิม **โดยไม่แตะ `display_name`** · บัญชีใหม่ได้ชื่อจาก sequence ของ id จึงไม่มีทางซ้ำและไม่ต้องวนสุ่ม · `PUT /api/profile/name` ให้เปลี่ยนเอง — ความไม่ซ้ำให้ฐานข้อมูลตัดสิน (จับ `23505` → 409) ไม่ใช่ SELECT เช็คก่อนซึ่งมีช่องว่างให้คำขออื่นชิงชื่อไปพอดี · `findLeaderboard` ส่ง `publicName` และ**ไม่มีฟิลด์ `displayName` เลย** · **เพิ่มตามข้อเสนอขั้นต่ำของ `security`**: URL รูป Google ส่งให้เฉพาะผู้เรียกที่ล็อกอินแล้ว (`viewerIsMember`) ส่วน preset/กรอบยังส่งให้ทุกคนตามปกติ — `/api/leaderboard` ยังเปิดสาธารณะเหมือนเดิม **ไม่ได้ใส่ `requireAuth`** · **พบจุดเดียวกันอีกที่แล้วแก้ด้วย**: ช่องชื่อเล่นตอนสร้างห้องเคยเติม `displayName` (ชื่อจริง) ให้อัตโนมัติ = broadcast ชื่อจริงให้ทั้งห้อง · ตรึงด้วยเทสต์ 17 ข้อ รวมข้อที่สแกนทั้ง payload ว่าไม่มีชื่อจริงโผล่ |
| 19 | Minor | **ซื้อกรอบเป็น one-click ไม่มีหน้ายืนยัน** — กดที่ช่องกรอบที่ยังไม่มี = หักเหรียญทันที (`chooseFrame` → `purchaseFrame`) · ไม่มีเส้นทางคืนเงินในระบบเลย และ `aura_gold` ราคา 200 เหรียญ = ~20 วันของการดูโฆษณาเต็มโควตา (1 เหรียญ/คลิป, 10 ครั้ง/24 ชม.) · กดพลาดหนึ่งครั้งบนมือถือจึงแพงมาก | `client/src/components/ProfileCustomizeModal.jsx#chooseFrame` | **ปิดครึ่งหนึ่ง (2026-09-10)** — เพิ่มกล่องยืนยันก่อนซื้อที่แสดงสามอย่าง: หน้าตาจริงหลังใส่กรอบ · ราคา · ยอดที่จะเหลือ (`503 → 473`) พร้อมข้อความว่าคืนเหรียญไม่ได้ · ยืนยันด้วยการกดจริงบนจอ 386px ทั้งสองทาง (ยกเลิก → ยอดไม่ขยับ · ซื้อ → หัก 30 และขึ้น "มีแล้ว") · **ครึ่งที่ยังเปิด**: กติกาทางธุรกิจว่าต้องมีหน้ายืนยันไหม/ต้องมี เส้นทางคืนเหรียญไหม ยังไม่มีใครเคาะ → `business-analyst` · สิ่งที่ทำไปเป็นค่าตั้งต้นฝั่ง UI ที่ปลอดภัยกว่า ไม่ใช่การตัดสินกติกาแทนผู้ใช้ |
| 20 | Minor | **เกณฑ์อันดับตอนแจกกรอบ ไม่ตรงกับเกณฑ์ที่ตารางคะแนนแสดง 2 จุด** — (ก) `rollover()` ตัดเสมอด้วย `user_id ASC` ส่วน `findLeaderboard` ไม่มี tie-break เลย → คนที่เห็นตัวเองอันดับ 10 บนหน้าจออาจไม่ใช่คนที่ได้กรอบ (ข) `findLeaderboard` กรอง `u.is_active` แต่ `rollover()` ไม่กรอง → บัญชีที่ถูกปิดยังกินสล็อต top-10 และดันคนอื่นตกอันดับ · คอมเมนต์ใน `seasonRepository` อ้างว่า "ใช้เกณฑ์เดียวกับที่ตารางคะแนนแสดงอยู่" ซึ่งไม่จริงทั้งสองจุด | `server/src/db/repositories/seasonRepository.js#rollover`, `server/src/db/repositories/playerRepository.js#findLeaderboard` | **ปิด (2026-09-10, หลังแก้ตามผล QA)** — ทำให้ตรงกันจริงทั้งสองจุดแทนที่จะแก้คอมเมนต์ให้ตรงกับโค้ด: `findLeaderboard` เพิ่ม tie-break `s.user_id ASC` และ `rollover()` เพิ่ม `JOIN users u ... AND u.is_active` · คอมเมนต์ของทั้งสองฟังก์ชันตอนนี้ชี้หากันและระบุครบทั้งสามอย่างที่ต้องตรง (ลำดับ · ตัวตัดเสมอ · `is_active`) |
| 21 | Minor | **ถ้าแถวใน `user_frames` ถูกลบด้วยมือ เจ้าของเดิมจะซื้อกรอบใบนั้นซ้ำได้ "ฟรี"** — `applyDelta` เจอ `(reason, reference)` เดิมจะคืน `applied: false` โดยไม่หักเหรียญ แล้ว `purchase()` ก็ `INSERT` แถวใหม่ให้ต่อ · ยอดที่ตอบกลับ client ยังเป็น `balance_after` ของรายการเก่า (ยอดเก่า) ด้วย · วันนี้ไม่มีเส้นทางในแอปที่ลบ `user_frames` จึงยังเกิดไม่ได้จากการใช้งานปกติ — เป็นกับดักของงานคืนเงิน/แอดมินที่จะเขียนต่อ | `server/src/db/repositories/frameRepository.js#purchase` | **เปิด** (บันทึกไว้ ไม่ต้องแก้ตอนนี้) |
| 22 | Minor | **แถว `user_frames` ที่การรัน `test:db` ครั้งก่อนทำค้างไว้ยังอยู่ในฐานข้อมูล dev** — `user_id=12` (`qa-dio1ez@example.test`) ได้ `champion_s` ไปจากบั๊ก #16 เมื่อ `2026-09-10T11:14:47Z` · #16 ปิดแล้วจึงไม่มีแถวใหม่เกิดเพิ่ม แต่แถวเดิมไม่ได้หายไปเอง · เป็นข้อมูลในฐานของผู้ใช้ ไม่ใช่สิ่งที่ agent ลบเองได้ | ฐานข้อมูล dev (`user_frames`) | **ปิด (2026-09-10, ผู้ใช้สั่งลบ)** — ลบบัญชีทดสอบเก่าทั้ง 2 ใบ (`e2e-zm59d3@example.com` จาก 2026-09-07 และ `qa-dio1ez@example.test` จาก 2026-09-09) พร้อม `coin_transactions`/`ad_reward_tickets` ของทั้งคู่ · `user_frames` และ `player_season_stats` หายตามไปด้วย `ON DELETE CASCADE` · เหลือบัญชีจริงของผู้ใช้ใบเดียวและ `ฤดูกาลที่ 1` ที่ยังเปิดอยู่ตามเดิม |
| 23 | Important | **ปุ่มแถวล่างของการ์ดโปรไฟล์ล้นออกนอกจอบนมือถือ** — รอบ API+UI เพิ่มปุ่ม "ปรับแต่งโปรไฟล์" เข้าไปในแถวที่เดิมมีสองปุ่ม กลายเป็นสามปุ่มในแถวเดียวที่ไม่ยอม wrap · วัดจริงที่ viewport 386px: ปุ่ม "ออกจากระบบ" กินถึง x=446 บนพื้นที่กว้าง 371px และหน้าเลื่อนแนวนอนได้ (`scrollWidth` 446 > `clientWidth` 371) · `typecheck`/`lint`/`build`/เทสต์ 47 ข้อ เขียวหมดทั้งที่บั๊กอยู่ตรงนั้น | `client/src/screens/HomeScreen.jsx#ProfileCard` | **ปิด (2026-09-10)** — ใส่ `flexWrap` + `flex: '1 1 130px'` + `minWidth: 0` ให้ยุบเป็นสองแถวเองเมื่อที่ไม่พอ · วัดซ้ำได้ `scrollWidth === clientWidth` และไม่มี element ไหนล้นขอบเลยทั้งหน้าแรก/ห้องรอ/ตารางคะแนน |
| 24 | Important | **กล่องยืนยันการซื้อไม่โผล่เลย และกดซื้อไม่ได้ทั้งปุ่ม** — `Modal.confirm()` ซึ่งเป็น static method ของ antd สร้าง React root **แยกนอก `<GameProvider>`** ทำให้ `<PlayerAvatar>` ที่อยู่ใน `content` โยน `useGameState must be used within GameProvider` ทิ้งตอนเรนเดอร์ · ผลคือไม่มีกล่อง ยืนยันโผล่ ไม่มี error ให้ผู้ใช้เห็น และการซื้อไม่เกิดขึ้น · เจอตอนกดจริงบนจอมือถือ ไม่ใช่จากการอ่านโค้ด (console ของ iframe เป็นตัวชี้) | `client/src/components/ProfileCustomizeModal.jsx` | **ปิด (2026-09-10)** — เปลี่ยนเป็น `<Modal>` ที่เรนเดอร์อยู่ใน tree เดียวกัน (state `confirming`) ทุกอย่างจึงอยู่ใน context เดิม · บันทึกเหตุผลไว้เหนือโค้ดตรงๆ ว่าห้ามกลับไปใช้ static method |

---

## รอบ 2026-09-09 (งานรอบ DEV · Verify round FULL · รอบแก้ตามผล QA) — ปิดแล้ว

ย้ายลง [`review/phase-2.md`](review/phase-2.md) แบบ verbatim เมื่อ 2026-09-10
(ผลรอบ verify 2026-09-09: **⚠️ Partial (FULL)**) · สถานะล่าสุดของทุก Open Issue ที่รอบนั้นเปิดไว้
อยู่ในตาราง `Open Issues — all phases` ด้านบนแล้ว ไม่ต้องเปิดไฟล์เก็บถาวรเพื่ออ่านสถานะ

---

## Verify round — 2026-09-08 (FULL, scope-limited) — ปิดแล้ว

ย้ายลง [`review/phase-1.md`](review/phase-1.md) แบบ verbatim เมื่อ 2026-09-09 (ผล: PASS ในขอบเขตที่ระบุ)
ตาราง **"เทียบกับอะไร" — 5 กติกาที่ผู้ใช้ยืนยัน** ซึ่งเป็นเกณฑ์เทียบเพียงชุดเดียวที่โมดูลนี้มี
อยู่ในไฟล์นั้น รอบ verify ถัดๆ ไปต้องเปิดอ่านก่อนตัดสินจนกว่าจะมี `requirement.md` จริง (Open Issue #4)

---

## รอบแก้ COOP — 2026-09-10 (DEV, ยังไม่ใช่รอบ QA)

### #15 — `Cross-Origin-Opener-Policy: same-origin` ทำให้ล็อกอิน Google ค้างเป็นหน้าขาวถาวร

**อาการที่ผู้ใช้เจอ**: กดปุ่ม Sign in with Google แล้ว popup ค้างขาวที่ `accounts.google.com/gsi/transform`
ไล่หา 3 รอบไปทาง "ตั้งค่า OAuth ผิด" (origin, Branding, test users) ซึ่งผิดทางทั้งหมด

**ที่ตัดออกไปแล้วด้วยหลักฐาน** (ไม่ใช่การเดา — ตรวจในเบราว์เซอร์จริง):
- origin ผ่าน — ปุ่มเรนเดอร์ได้ และ console ไม่มี `[GSI_LOGGER] The given origin is not allowed` เลย
- consent screen ผ่าน — account chooser ขึ้นชื่อแอป "football black sheep" จริง และยิงตรงไปที่
  `/o/oauth2/v2/auth` ได้ `Error 400: redirect_uri_mismatch` (ถ้า Branding ไม่ครบจะเป็น
  "OAuth configuration incomplete" แทน)
- test users ผ่าน — ผู้ใช้ยืนยันว่าใส่ครบทั้งสองบัญชีแล้ว
- `/gsi/transform` **ไม่ใช่ด่านล็อกอิน** แต่เป็นขั้นสุดท้าย *หลัง* เลือกบัญชีเสร็จ ที่ Google ส่ง
  id_token กลับ — พิสูจน์จาก query ของ URL ที่ GIS เปิด: `redirect_uri=gis_transform` + `response_mode=form_post`

**สาเหตุจริง**: บังคับให้ GIS เปิดเป็นแท็บแทน popup แล้วอ่าน console ของหน้า transform ได้ error ตรงๆ:
`Uncaught TypeError: Cannot read properties of null (reading 'postMessage')` ที่ `transform_layer_library`
— Google เรียก `window.opener.postMessage` แต่ `opener` เป็น `null` เพราะ **helmet ตั้ง
`Cross-Origin-Opener-Policy: same-origin` ให้เองเป็นค่า default** ซึ่งตัดสาย opener ของ popup ข้ามโดเมนทิ้ง
ยืนยันด้วย `curl -I` ว่า header นั้นมาจากเซิร์ฟเวอร์เราจริง

**สิ่งที่แก้**: `server/src/app.js` ตั้ง `crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }`
พร้อมคอมเมนต์อธิบายว่าห้ามกลับไปใช้ค่า default — ยังกันหน้าอื่นเปิดเราแล้วถือ opener ไว้เหมือนเดิม
ต่างกันแค่ popup ที่เราเปิดเอง · ยืนยันหลังรีสตาร์ท: header เป็น `same-origin-allow-popups` แล้ว

**ด่านกันถอยหลัง**: `tests/security-headers.test.js` (ใหม่, ไม่ต้องใช้ DB, 4 เคส) ยิง request จริงเข้า
`createApp()` แล้วตรวจ COOP + CSP ทั้งสาม directive ที่ปุ่ม Google ต้องพึ่ง — อาการนี้หน้าตาเหมือน
"ตั้งค่า OAuth ผิด" ทุกประการและกินเวลาไล่หลายรอบ จึงตรึงไว้ด้วยเทสต์ ไม่ใช่แค่คอมเมนต์

**ที่ยังไม่ได้ยืนยัน**: ยังไม่มีใครล็อกอินสำเร็จจริงหลังแก้ — `POST /api/auth/google` ยังไม่เคยมี request
สักครั้งใน log การกดเลือกบัญชีเป็นสิ่งที่ผู้ใช้ต้องทำเอง Unverified Behaviour #1 จึงยังเปิดอยู่

### Deterministic sweep ของรอบนี้
`npm test` **4/4 ชุดผ่าน** (รวมชุดใหม่ 4 เคส) · `npm run lint` **0 error / 6 warning** (warning เดิมทั้งหมด
ไม่มีตัวใหม่ ดู Open Issue #8) · `npm run typecheck` **สะอาด** · `npm run test:db` ยังไม่ได้รันรอบนี้
(ไม่ได้แตะเส้นเหรียญ/ตั๋ว/เกม แตะแค่ header ชั้น express)

---

## รอบ redesign UI — 2026-09-10 (DEV, ยังไม่ใช่รอบ QA)

ผู้ใช้สั่ง redesign: เลิกใช้นีออน · การ์ดเลือกเกมให้กดง่าย · โปรไฟล์ให้ดูทันสมัย · **โทนมืด**
(ระหว่างรอบมีการเปลี่ยนใจจากโทนสว่างเป็นโทนมืด ยืนยันกับผู้ใช้ก่อนทำ ไม่ได้เดาเอง)

**สิ่งที่เปลี่ยน** — งานสี/เลย์เอาต์ล้วน ไม่แตะตรรกะธุรกิจสักบรรทัด:
- `theme.js` เปลี่ยนจาก `NEON_*` เป็น token เชิงความหมาย (`ACCENT`/`SUCCESS`/`HIGHLIGHT`/`INFO`/`DANGER`/`PLUM`
  + `BG_BASE`/`SURFACE`/`SURFACE_ALT`/`BORDER` + `INK`/`INK_MUTED`/`INK_SUBTLE`/`ON_SOLID`) — สีถูกใช้บอกสถานะ
  เท่านั้น ไม่ใช่ประดับ · เปลี่ยนโทนทั้งแอปคราวหน้าจึงแก้ที่ไฟล์เดียว ซึ่งพิสูจน์แล้วในรอบนี้เอง
  (สลับสว่าง→มืดใช้การแก้ `theme.js` + ตัวแปรใน `index.css` เท่านั้น)
- `index.css` ตัด `bgPulse` (พื้นหลังไล่สีนีออน 3 จุดที่ขยับตลอดเวลา), เงาเรืองแสงทุกจุด และ `text-shadow`
  ทิ้ง · `.glow-card` → `.panel`, `.accent-*` → `.tone-*`
- `HomeScreen` — การ์ดเลือกเกมเป็นแถวเต็มความกว้าง 3 ใบ (อีโมจิ + ชื่อ + จำนวนคน + คำอธิบายบรรทัดเดียว)
  และเป็น `<button aria-pressed>` จริง แทน `<div onClick>` เดิมที่คีย์บอร์ดกดไม่ได้ · หัวเรื่อง
  "ใครคือแกะดำ?" ถูกตัด (พูดถึงโหมดเดียวจากสามโหมด และดันการ์ดตกใต้ fold บนมือถือ)
- **การ์ดโปรไฟล์ใหม่** — เดิมเป็นข้อความบรรทัดเดียวปนกับปุ่ม ใหม่: อวาตาร์ตัวอักษรแรกสีคงที่ต่อชื่อ
  (ใช้ `colorForName` ตัวเดิม เพราะ `users` ไม่ได้เก็บรูปจาก Google) + ชื่อ/อีเมล + ยอดเหรียญตัวใหญ่
  + ปุ่มแถวล่างเต็มความกว้าง
- `App.jsx` เลิกใช้ `<Button ghost>` (ออกแบบมาสำหรับพื้นมืดโปร่ง ตอนอยู่ธีมสว่างชั่วคราวมันจมหายทั้งปุ่ม)

**ยืนยันด้วยตาจริงแล้ว**: หน้าแรก (ทั้งตอนล็อกอินอยู่และการ์ดเลือกเกม) + หน้าตารางคะแนน
**ยังไม่ได้ดูด้วยตา**: 9 หน้าจอระหว่างเล่นเกม — ดู Unverified Behaviour ข้อ 11

### Deterministic sweep ของรอบนี้
`npm test` **4/4 ชุดผ่าน** · `npm run lint` **0 error / 6 warning** (warning เดิมทั้งหมด ไม่มีตัวใหม่) ·
`npm run typecheck` **สะอาด** · `npm run build` ผ่าน · `npm run test:db` ไม่ได้รัน (ไม่ได้แตะโค้ดฝั่ง server)

---

## รอบ schema รูปโปรไฟล์+กรอบ — 2026-09-10 (DEV, ยังไม่ใช่รอบ QA)

**สถานะ: ทำเสร็จเฉพาะชั้นข้อมูล ยังไม่มี UI และยังไม่มี API ให้ใช้**

**ด่าน schema confirmation ผ่านแล้ว** — ผู้ใช้ตอบว่า "ถ้าไม่มี error ก็เอา" จึงซ้อมรัน DDL ทั้งชุดกับฐานข้อมูลจริง
ใน transaction แล้ว `ROLLBACK` (สคริปต์อยู่ใน scratchpad ของ session **ไม่ได้ commit**) ก่อนเขียนไฟล์จริง
รอบซ้อมนั้นจับบั๊กใน DDL ของ DEV เองได้ 1 จุด: `CHECK (price_coins > 0)` ปล่อยกรอบที่ไม่มีราคาผ่านได้
เพราะ `NULL > 0` ให้ผลเป็น `NULL` และ **CHECK ปล่อยผ่านเมื่อผลเป็น NULL** — แก้เป็น `IS NOT NULL AND > 0`
แล้วซ้อมซ้ำจนกติกาทุกข้อถูกบังคับจริง (8 เคส ผ่านหมด)

**ตารางใหม่**: `seasons` (+ unique index กันฤดูกาลเปิดซ้อน) · `player_season_stats` (คีย์ `user_id, season_id`) ·
`frames` · `user_frames` (PK กันได้กรอบซ้ำ → แจกรางวัลซ้ำกี่ครั้งก็ปลอดภัย) · `users` เพิ่ม
`avatar_kind`/`avatar_ref`/`equipped_frame_code` · `coin_transactions.reason` เพิ่ม `frame_purchase`

**ตาราง `players` ถูกลบ** (ผู้ใช้อนุมัติ) — ตอนลบมี **0 แถว** ตรวจแล้ว · `schema.sql` เลิกสร้างมันแล้ว
ไม่งั้น `db:init` จะสร้างกลับมาทุกครั้ง · `game_rounds` เก็บชื่อเล่นเป็น TEXT ไม่เคยมี FK มาที่ `players`

**สิ่งที่ตามมา**: สถิติ guest ไม่ถูกเขียนลง DB อีกต่อไป (เดิมเขียนแล้วลบทิ้ง ไม่มีใครอ่าน) → `deleteGuestPlayer`
ถูกลบทั้งฟังก์ชันและจุดเรียกใน `roomFlow.js` · ตารางคะแนนแสดง `display_name` จากบัญชี ไม่ใช่ชื่อเล่น
· กับดักเดิมที่ guest ตั้งชื่อชนบัญชีจริงแล้วลบสถิติของจริงทิ้งได้ หายไปทั้งคลาส

**migration รันจริงกับฐานข้อมูล local แล้ว** และรันซ้ำได้ (พิสูจน์โดยรันสองครั้ง ผลเหมือนเดิม) ·
ฤดูกาลที่ 1 เปิดอัตโนมัติ · กรอบตั้งต้น 8 แบบ (6 ซื้อด้วยเหรียญ 30/80/200 · 2 จากอันดับ)
**ราคาเป็น `(สมมติฐาน — ยังไม่ยืนยัน)`** ตามที่ผู้ใช้บอกให้ใช้ไปก่อน

### Deterministic sweep ของรอบนี้
`npm test` **4/4** · `npm run test:db` **40/40 ผ่าน 5/5 ชุด** (ข้อ 10 เขียนใหม่ให้ยืนยันพฤติกรรมใหม่:
สถิติลงที่ `(user_id, season_id)` และ guest ไม่มีสถิติเลย) · `lint` **0 error / 6 warning** · `typecheck` สะอาด · `build` ผ่าน

### ยังไม่ได้ทำ (ฟีเจอร์ยังใช้ไม่ได้จริง)
**ปิดครบทั้ง 5 ข้อแล้วในรอบ `## รอบ API + UI รูปโปรไฟล์/กรอบ` ด้านล่าง** — เก็บ `payload.picture` ·
ส่ง avatar/frame ไปกับ `playerList()` · `<PlayerAvatar>` · หน้าเลือก preset/กรอบ + API ซื้อกรอบ ·
สคริปต์ปิดฤดูกาล + cron · ข้อความเดิมที่ระบุว่า reference ของ `frame_purchase` เป็น `frame_code`
**ผิด** และถูกแก้แล้ว (เหตุผลอยู่ในรอบด้านล่าง)

---

## รอบ API + UI รูปโปรไฟล์/กรอบ — 2026-09-10 (DEV, ยังไม่ใช่รอบ QA)

**สถานะ: ฟีเจอร์ใช้งานได้ครบเส้นแล้ว** — ล็อกอินได้รูปจาก Google, เปลี่ยนเป็น preset ได้, ซื้อ/ใส่กรอบได้,
คนอื่นในห้องเห็นรูปและกรอบ, ปิดฤดูกาลแล้วแจกกรอบตามอันดับได้

**คำถามที่ค้างจากรอบก่อน ผู้ใช้ตอบแล้วทั้งสองข้อ (2026-09-10)**
1. **art ของ preset/กรอบ**: "คุณทำไปก่อน แต่ผมต้องสามารถเอาไฟล์กรอบที่ผม designed เองเอามาลงได้"
   → preset เป็นชุดอีโมจิ 18 ตัว (`config/avatarPresets.js`) · กรอบวาดด้วย CSS (`client/src/frames.js`)
   · **และเพิ่มคอลัมน์ `frames.asset_url`** เพื่อให้เอาไฟล์ที่ออกแบบเองมาแทนทีละใบได้: วางไฟล์ที่
   `client/public/frames/<code>.png` แล้ว `UPDATE frames SET asset_url = '/frames/<code>.png'` —
   ไม่ต้องแก้โค้ด ไม่ต้อง deploy · `<PlayerAvatar>` วาดไฟล์ทับสูตร CSS ทันทีเมื่อเจอ `asset_url`
2. **cron ปิดฤดูกาล**: เลือก **สคริปต์แยก + OS cron** → `npm run season:rollover`
   (`server/scripts/season-rollover.js`) จับ `pg_try_advisory_xact_lock` · รับ `--dry-run` และ `--force`

### บั๊กที่จับได้ก่อนขึ้นเส้น
- **reference ของ `frame_purchase`**: แผนเดิมในไฟล์ migration เขียนว่าใช้ `frame_code` เปล่าๆ ซึ่ง**ผิด** —
  `coin_transactions_reason_reference_idx` เป็น `UNIQUE (reason, reference)` **ของทั้งระบบ ไม่ได้แยกตาม
  `user_id`** ถ้าใช้ตามนั้น คนที่สองที่ซื้อกรอบเดิมจะถูก `applyDelta` มองว่าเป็นรายการซ้ำ = **ได้กรอบฟรี
  ตลอดกาล** · แก้เป็น `user:<id>:frame:<code>` และตรึงด้วยเทสต์ · ตัวกันซื้อซ้ำของคนเดิมจริงๆ คือ PK ของ `user_frames`
- **CSP `img-src`**: ค่า default ของ helmet คือ `'self' data:` ซึ่ง**บล็อกรูปโปรไฟล์จาก
  `lh3.googleusercontent.com` เงียบๆ ทั้งระบบ** (ไม่มี error ฝั่ง server เลย เห็นเป็นตัวอักษรแรกไปหมด) —
  คลาสเดียวกับบั๊ก COOP #15 ที่เพิ่งแก้ไป · เปิด `https://*.googleusercontent.com` แล้วเพิ่มเทสต์ใน
  `tests/security-headers.test.js`
- **`column reference "source" is ambiguous`**: คิวรีแคตตาล็อก LEFT JOIN `user_frames` ที่มีคอลัมน์ `source`
  ชื่อชนกับของ `frames` · เทสต์จับได้ก่อนถึงมือผู้ใช้ · แก้โดยนำหน้าทุกคอลัมน์ด้วย `f.`

### สิ่งที่เพิ่ม
- **schema**: `frames.asset_url TEXT` (nullable, additive) — ซ้อมรันใน transaction แล้ว `ROLLBACK` ก่อน แล้วรันจริงกับ DB local
- **server**: `shared/avatar.js` (รูปทรงเดียวของอวาตาร์ที่ส่งออก ใช้ทั้ง REST และ socket) ·
  `frameRepository` (ซื้อกรอบ: หักเหรียญ + ลง `user_frames` ใน transaction เดียว) ·
  `seasonRepository.rollover()` · `config/avatarPresets.js` · `api/routes/profileRoutes.js` +
  `frameRoutes.js` · `writeLimiter` · `env.season.lengthDays` (`SEASON_LENGTH_DAYS`, default 30)
- **API**: `GET /api/frames` (สาธารณะ — guest ต้องเห็นกรอบคนอื่นในห้อง) · `GET /api/profile/options` ·
  `PUT /api/profile/avatar` · `PUT /api/profile/frame` · `POST /api/profile/frames/:code/purchase`
- **client**: `<PlayerAvatar>` ใช้ร่วม 6 หน้าจอ (Lobby, Voting, WhoamiTurn, WhoamiReveal, Leaderboard,
  การ์ดโปรไฟล์) · `<ProfileCustomizeModal>` · `frames.js` · `profile.js` · state `frameAssets` + action `setProfile`

### การตัดสินใจที่ DEV ทำเองในรอบนี้ (ต้องลง `design.md`)
- **อวาตาร์ถูกถ่ายสำเนาเข้า `Room` ตอนเข้าห้อง ไม่ตามอัปเดตระหว่างอยู่ในห้อง** — เปลี่ยนกรอบกลางเกมแล้ว
  คนอื่นเห็นทันทีไม่คุ้มกับการ query DB ทุกครั้งที่ broadcast · ออกจากห้องแล้วเข้าใหม่ได้ของใหม่
- **รูปจาก Google ถูกเขียนทับทุกครั้งที่ล็อกอิน** (เฉพาะบัญชีที่ `avatar_kind='google'`) — URL ของ Google
  หมดอายุเองได้ และนี่คือทางที่บัญชีเก่าได้รูปโดยไม่ต้องมี migration ย้อนหลัง
- **ราคากรอบยังเป็น `(สมมติฐาน — ยังไม่ยืนยัน)`** 30/80/200 ตามเดิม

### Deterministic sweep ของรอบนี้
`npm test` **4 ชุด ผ่านหมด** (~~5 ชุด~~ — QA รันเองแล้วได้ 4 ชุด · ที่เป็น 5 คือ *จำนวนเคส* ของ `security-headers`) · `npm run test:db` **6/6 ชุด** โดยชุดใหม่
`profile-frames.test.js` **39/39** · `lint` **0 error / 7 warning** (warning ที่เพิ่มมา 1 ข้อเป็น
`react-hooks/set-state-in-effect` คลาสเดียวกับที่มีอยู่เดิม 4 ข้อ) · `typecheck` สะอาด · `build` ผ่าน ·
`npm run season:rollover -- --dry-run` รันจริงแล้ว ตอบ "ฤดูกาลที่ 1 ยังไม่ครบกำหนด" ถูกต้อง

### ตรวจด้วยตาบนเบราว์เซอร์จริง — 2026-09-10
รันแอปจริงที่ `http://127.0.0.1:3000` แล้วกดดูเองทุกหน้าจอที่แตะในรอบนี้ (ใช้บัญชีทดสอบ `dev-eyeball`
ที่สร้าง/ลบทิ้งภายในรอบ ไม่แตะบัญชีจริงของผู้ใช้ · ยืนยันท้ายรอบว่า DB ไม่มีอะไรตกค้าง)

**ยืนยันแล้ว**: การ์ดโปรไฟล์ · โมดอลปรับแต่ง ทั้งแท็บรูปและแท็บกรอบ · **กดซื้อกรอบจริงหนึ่งใบ**
(503 → 473 เหรียญ ป้ายเปลี่ยนเป็น "มีแล้ว" และกรอบถูกใส่ให้ทันที) · ห้องรอที่มีสมาชิก + guest อยู่ด้วยกัน
(สมาชิกมีกรอบ · guest เป็นตัวอักษรแรก) · ตารางคะแนนแสดงอวาตาร์ · **รูป Google ที่โหลดไม่ขึ้นถอยไปตัวอักษรแรกจริง**
(ตั้งใจใส่ URL เสียเพื่อทดสอบ `onError`)

**สามอย่างที่ตาจับได้ แต่ `typecheck`/`lint`/`build` และเทสต์ทั้งหมดจับไม่ได้เลย**
1. **ตัวอักษรแรกโผล่ทับข้างอีโมจิของ preset** (เห็นเป็น `ท🦊` ทุกช่อง) — `<PlayerAvatar>` เอาชั้น fallback
   ที่ตั้งใจไว้สำหรับ `<img>` ไปใช้กับ preset ด้วย · แก้โดยแยกสามทาง (preset / รูป / ตัวอักษร) ออกจากกันเด็ดขาด
2. **กรอบกลืนหายไปกับพื้นอวาตาร์** — สีพื้นอวาตาร์สุ่มจากชื่อ (`colorForName`) จึงชนกับสีกรอบได้ เช่น
   ทองแดงบนพื้นน้ำตาลอ่อน มองไม่ออกว่ามีกรอบ · แก้ด้วยช่องว่างสีเข้ม 2px คั่นระหว่างกรอบกับหน้า
   (`face.boxShadow`) และเพิ่มความหนากรอบจาก 7% เป็น 9% ของขนาด
3. **โมดอลสูงเกินจอ** — ช่อง preset กว้าง 88px ได้แค่ 3 คอลัมน์ × 18 ตัว = สูง 856px เกินจอ 772px ·
   ลดเป็น 64px (5 คอลัมน์) และแยกกริดของแท็บกรอบไว้ที่ 96px เพราะมีชื่อ+ราคาใต้รูป

**`asset_url` ถูกใช้จริงแล้วหนึ่งรอบ**: วางไฟล์ทดสอบที่ `client/public/frames/ring_bronze.svg` →
`UPDATE frames SET asset_url` → รีโหลด → client วาดไฟล์นั้นแทนสูตร CSS ทันทีโดยไม่แตะโค้ด · **คืนค่ากลับแล้ว**
(ลบไฟล์ + `asset_url = NULL`) เหลือไว้แต่ `client/public/frames/README.md` ที่อธิบายวิธีทำ

**ข้อสังเกตนอกรอบ**: ตารางคะแนนบนเครื่อง dev มีบัญชีทดสอบเก่าค้างอยู่ 2 ใบ (`e2e-zm59d3@example.com`
จาก 2026-09-07 และ `qa-dio1ez@example.test` จาก 2026-09-09) ไม่ได้เกิดจากรอบนี้ (~~ชุดทดสอบของรอบนี้
เก็บกวาดตัวเองครบ~~) — ยังไม่ลบให้ เพราะเป็นข้อมูลในฐานของผู้ใช้

> **QA แก้ข้อความนี้ 2026-09-10**: "ชุดทดสอบของรอบนี้เก็บกวาดตัวเองครบ" **ไม่จริง** — `npm run test:db`
> แจกกรอบ `champion_s` ถาวรให้บัญชีทดสอบเก่าใบหนึ่ง (`qa-dio1ez`) แล้วไม่ลบคืน ดู Open Issue #16

---

## Verify round — 2026-09-10 (FULL)

**ผู้ตรวจ**: `qa-engineer` · workspace DEV (`C:\football-blacksheep`) · three-repo mode · `role: dev`
**โหมด**: **FULL** ในขอบเขตงานรอบ "API + UI รูปโปรไฟล์/กรอบ + ปิดฤดูกาล" ที่ยังไม่ commit (42 รายการใน `git status --short`)
**deterministic_gate**: **ปิด** — QA จึงรันสวีปกลไกทั้งชุดเองก่อนตรวจ ไม่รับตัวเลขที่ DEV รายงานไว้เป็นหลักฐาน

### ขอบเขต + เกณฑ์ที่ใช้เทียบ
โมดูลนี้**ไม่มี** `requirement.md` / `design.md` / `plan.md` / `test-plan.md` (Knowledge repo ยังว่าง — Open Issue #4)
เกณฑ์ที่ใช้ตัดสินรอบนี้จึงมีเพียง **แถวที่ 8 และ 9 ของตาราง [Knowledge sync](#knowledge-sync--three-repo-mode)**
ซึ่งเป็นกติกาที่ผู้ใช้เคาะปากเปล่าเมื่อ 2026-09-10 บวก 5 กติกาเดิมใน [`review/phase-1.md`](review/phase-1.md)
**ไม่มี task id ให้ตัดสิน** เพราะยังไม่เคยมี `plan.md` — ผลรอบนี้จึงเป็น verdict ระดับรอบ ไม่ใช่ระดับ task
**ไม่มีการเทียบ schema กับ design**: โปรเจกต์ไม่มี `schema.prisma` (`check-schema-contract.js` no-op) และไม่มี `design.md`
data model ที่ใช้อ้างอิงจริงคือ `server/src/db/migrations/profile-frames.sql` ซึ่ง QA อ่านทั้งไฟล์แล้วเทียบกับ
**catalog จริงของฐานข้อมูล** (`pg_constraint` / `pg_indexes`) ไม่ใช่เทียบกับตัวไฟล์อย่างเดียว

### Deterministic sweep — QA รันเองทั้งชุด (ผลดิบ 2026-09-10)
| ด่าน | ผลที่ QA วัดเอง | ตรงกับที่ DEV รายงานไหม |
|---|---|---|
| `npm run lint` | **ผ่าน** exit 0 — `7 problems (0 errors, 7 warnings)` | ตรง |
| `npm run typecheck` | **ผ่าน** exit 0, 0 error | ตรง |
| `npm test` | **ผ่าน** — **4 ชุด** (`socket-ratelimit`, `socket-ratelimit-extra`, `shutdown`, `security-headers` 5/5) | **ไม่ตรง** — เอกสารเขียน "5 ชุด" (แก้ในไฟล์นี้แล้ว) |
| `npm run test:db` | **ผ่าน** — **6 ชุด**, `profile-frames.test.js` **39/39** | ตรง — **แต่ตัวชุดทดสอบเองมีปัญหา ดู Open Issue #16** |
| `npm run build` (vite 8) | **ผ่าน** — `index-b-IgGiAw.js 1,151.34 kB (gzip 359.43 kB)` เตือนขนาด chunk ตาม Open Issue #7 | ตรง |
| `npm run season:rollover -- --dry-run` | **ผ่าน** exit 0 — `ฤดูกาลที่ 1 ยังไม่ครบกำหนด (เริ่ม 2026-09-09T18:40:31.699Z) ไม่ทำอะไร` | ตรง |
| `.claude/scripts/static-analysis-gate.js` | **PASS ทุกด่าน** (`format` skip เพราะไม่มีคำสั่งใน profile) | ตรง |
| `.claude/scripts/check-status-sync.js` | ผ่าน — ไม่มีโมดูลที่มี `plan.md` | — |
| `.claude/scripts/check-schema-contract.js` | ผ่านแบบ no-op — ไม่มี `schema.prisma` | — |

> `security_scan` ที่ `static-analysis-gate` รายงาน ok **ไม่ใช่การเซ็นรับรองด้านความปลอดภัย**
> **ไม่ได้รัน `npm run db:init`** ตามคำเตือน (DROP ก่อน CREATE บนฐานที่มีข้อมูลจริง)

### สิ่งที่ QA รันเองเพิ่ม นอกเหนือจากสวีป
เขียน probe ของตัวเอง (อยู่ใน scratchpad ของ session **ไม่ได้ commit**) ยิงเข้า `createApp()` จริง + Postgres 17 จริง
สร้าง fixture ของตัวเองแล้วลบคืนครบ ยืนยันท้ายรอบว่าไม่มีอะไรตกค้าง:

| สิ่งที่พิสูจน์ | ผล |
|---|---|
| หักเหรียญ + ลง `user_frames` อยู่ใน transaction เดียวกันจริง | **ผ่าน** — `purchase()` อยู่ใน `withTransaction` เดียว และ `applyDelta` รับ `client` ตัวเดียวกันเข้าไป |
| กดซื้อรัวพร้อมกัน 6 ครั้ง (กรอบเดียว) | **ผ่าน** — สำเร็จ **1 ครั้งพอดี**, `frame_purchase` **1 แถว รวม −200**, `user_frames` **1 แถว** |
| `reference` ของ `frame_purchase` | **ผ่าน** — ได้ `user:25:frame:aura_gold` ตรงรูปแบบ `user:<id>:frame:<code>` |
| `users.coin_balance` = ผลรวม `coin_transactions` | **ผ่าน** — ทั้งของ fixture และ**ของทั้งฐานข้อมูลจริง** (คิวรีหาแถวที่ไม่ตรง ได้ผลว่าง) |
| เหรียญไม่พอ ต้องไม่เหลือสภาพครึ่งๆ | **ผ่าน** — `402 เหรียญไม่พอ`, ยอดไม่ขยับ, ไม่มีแถว `user_frames` โผล่ |
| ซื้อกรอบรางวัลด้วยเหรียญ | **ผ่าน** — ถูกปฏิเสธที่ `frame.source !== 'coin'` |
| ใส่กรอบที่ไม่ได้เป็นเจ้าของ | **ผ่าน** — `403 คุณยังไม่มีกรอบนี้` |
| injection บน `POST /api/profile/frames/:code/purchase` 8 แบบ (`'--`, `' OR '1'='1`, `../../etc/passwd`, `%2e%2e%2f…`, ตัวพิมพ์ใหญ่, มีช่องว่าง, ยาว 41 ตัว, `'; DROP TABLE frames; --`) | **ผ่านทุกแบบ** — `400 รหัสกรอบไม่ถูกต้อง` ทั้งหมด และตาราง `frames` ยังครบ 8 แถว |
| injection บน `PUT /api/profile/avatar` 5 แบบ (`<img onerror>`, URL ภายนอกทั้งทาง preset และทาง google, `kind` ปลอม, อีโมจิสองตัว) | **ผ่านทุกแบบ** — ไม่มีค่าไหนถูกเก็บลง DB เลย |
| `pg_try_advisory_xact_lock` ของ rollover (สอง transaction พร้อมกัน) | **ผ่าน** — ตัวแรกได้ `true` ตัวที่สองได้ `false` และล็อก**ปลดเองเมื่อ transaction จบ** (ทั้งคู่ `ROLLBACK` ไม่แตะข้อมูลจริง) |
| unique index `one_open_season` | **ผ่าน** — `INSERT` ฤดูกาลที่สองถูกฐานข้อมูลปฏิเสธ (`ROLLBACK` ทันที) |
| `GET /api/frames` สาธารณะไม่บอกความเป็นเจ้าของ | **ผ่าน** — คีย์ที่ส่งออกคือ `code,nameTh,source,priceCoins,rankMin,rankMax,assetUrl` เท่านั้น ทั้งตอนมี cookie และไม่มี |
| `toPublicUser` / `PUBLIC_COLUMNS` | **ผ่าน** — `PUBLIC_COLUMNS` **ไม่มี `google_id`** และ `toPublicUser` ตัด `token_version`/`is_active` ทิ้งอีกชั้น |
| `playerList()` | **ผ่าน** — ส่ง `id, nickname, isHost, connected, avatar` เท่านั้น **ไม่มี `rejoinToken` และไม่มี `userId`** |
| อวาตาร์มาจากฝั่ง server เสมอ | **ผ่าน** — `roomHandlers` เรียก `publicAvatar(user)` จาก session ที่ยืนยันแล้ว client ยัดค่าเข้ามาเองไม่ได้ |
| `GET /api/leaderboard` แบบไม่ล็อกอิน | **ผ่าน 200 — แต่คืน `avatarRef` ออกมาด้วย** → Open Issue #18 |
| สลับ preset → กลับมา "รูป Google" | **ไม่ผ่าน** — `avatar.ref` กลายเป็น `null` → Open Issue #17 |

### ผลตรวจรายหัวข้อ (7 จุดที่ได้รับมอบให้เพ่ง)
| # | หัวข้อ | ผล |
|---|---|---|
| 1 | เส้นเงิน | ✅ **Verified** — transaction เดียวจริง · ยอด = สมุดบัญชีทั้งฐาน · `reference` เป็น `user:<id>:frame:<code>` จริง · unique index ในฐานคือ `(reason, reference) WHERE reference IS NOT NULL` **ของทั้งระบบ** ยืนยันจาก `pg_indexes` จริง = คำอธิบายบั๊กเดิมของ DEV ถูกต้อง · ข้อสังเกตเดียวคือ #21 ซึ่งยังเกิดจากการใช้งานปกติไม่ได้ |
| 2 | ด่านความเป็นเจ้าของกรอบ | ✅ **Verified** — `profileController.setFrame` เป็นด่านเดียวจริง และ `grep` ทั้ง `server/` ยืนยันว่า `setEquippedFrame` ถูกเรียกแค่ 2 จุด: `setFrame` (มี `owns()` คุม) และ `purchaseFrame` (ซึ่ง `purchase()` เพิ่งการันตีความเป็นเจ้าของไปแล้วใน transaction) · ไม่มีช่องทาง socket หรือ route อื่นแตะคอลัมน์นี้ · คิวรีหาผู้ใช้ที่ `equipped_frame_code` ไม่มีใน `user_frames` บนฐานจริง = ว่าง |
| 3 | input จากภายนอก | ✅ **Verified** — `parseAvatarChoice` บังคับ `isValidPreset` (whitelist 18 อีโมจิ) ค่าอื่นไม่มีทางลง DB · `parseFrameChoice`/`parseFrameCodeParam` ใช้ `^[a-z0-9_]{1,40}$` และคิวรีทั้งหมดเป็น parameterized · CSP `img-src` จำกัดที่ `'self' data: https://*.googleusercontent.com` เป็นชั้นกันซ้ำอีกชั้น |
| 4 | การปิดฤดูกาล | ⚠️ **Partial** — ตัวกลไกถูกต้องและพิสูจน์แล้วทั้ง 3 ชั้น (advisory lock ปลดเองเมื่อ transaction จบ = ถูก kill กลางคันไม่ค้าง · `one_open_season` · PK ของ `user_frames`) **แต่** เกณฑ์อันดับไม่ตรงกับตารางคะแนน (#20) และชุดทดสอบของมันทำลายข้อมูลจริง (#16) |
| 5 | ข้อมูลรั่ว | ⚠️ **Partial** — `publicAvatar()`, `playerList()`, `GET /api/frames`, `PUBLIC_COLUMNS` **สะอาดทั้งหมด** แต่ `GET /api/leaderboard` ที่เป็นสาธารณะเริ่มส่ง URL รูปโปรไฟล์ Google ออกไป (#18) |
| 6 | เพดานความถี่ | ✅ **Verified** — ไล่ทุก route ในระบบแล้ว: endpoint ที่เขียน DB ถูกครอบครบทุกตัว — `/api/profile/*` ทั้งสามตัวมี `writeLimiter` (`GET /options` อ่านอย่างเดียวจึงไม่ต้องมี), `/api/ads/*` มี `adRewardLimiter`, `/api/auth/google` มี `authLimiter`, CRUD ของแอดมิน (`entities`, `entity-pairs`, `quiz-questions`) มี `adminLimiter` + `requireAdmin` ทั้ง router, การสร้างห้องอยู่บน socket ตามเดิม · `writeLimiter` วางไว้ **หลัง** `requireAuth` โดยตั้งใจ คนที่ไม่ล็อกอินจึงกินโควตาของ IP ไม่ได้ |
| 7 | ความสอดคล้องของเอกสาร | ⚠️ **Partial** — ข้ออ้างส่วนใหญ่ตรงกับโค้ดจริง แต่มี **3 จุดคลาดเคลื่อน**: (ก) "`npm test` 5 ชุด" จริงคือ 4 ชุด (ข) "ชุดทดสอบของรอบนี้เก็บกวาดตัวเองครบ" **ไม่จริง** (#16) (ค) Open Issue #8 ยังเขียน 6 warning และเลขบรรทัดเก่า ทั้งที่ lint จริงรายงาน 7 · แก้ทั้งสามจุดในไฟล์นี้แล้ว |

### สิ่งที่ยืนยันว่าเป็นไปตามกติกาแถว 8/9 ของ Knowledge sync
- default = รูปจาก Google ✅ (`createWithGoogle` เก็บ `payload.picture`, `avatar_kind` default `'google'`)
- เปลี่ยนเป็น preset ได้ ✅ · **กลับมาที่รูป Google แล้วได้รูปคืน ❌** (#17 — กติกาไม่ได้เขียนไว้ตรงๆ แต่เป็นสิ่งที่ผู้ใช้ย่อมคาดหวัง)
- guest = ตัวอักษรแรก พื้นสีตามชื่อเล่น ✅ (`publicAvatar(null)` → `null` → `<PlayerAvatar>` ถอยไป `colorForName`)
- ผู้เล่นเห็นรูป/กรอบของกันและกันในห้อง ✅ (`playerList()` + `whoamiSecretPayload` + `scoreboard()`)
- กรอบได้ 2 ทาง: ซื้อด้วยเหรียญ / top 10 ตอนปิดฤดูกาล ✅ (CHECK ของตาราง `frames` บังคับให้ทางใดทางหนึ่งเท่านั้น)
- ฤดูกาล ~30 วัน ปิดแล้ว re-rank แจกกรอบ **เก็บถาวร** ✅ (`user_frames` ไม่มีวันหมดอายุ ไม่มี `season_id` ผูกกับการใส่)
- ราคา 30/80/200 ✅ ตรงกับฐานข้อมูลจริง — **ยังเป็น (สมมติฐาน — ยังไม่ยืนยัน)** เหมือนเดิม

### Verified File Manifest — ไฟล์ที่ QA เปิดอ่านจริงในรอบนี้
`server/src/db/migrations/profile-frames.sql` (ทั้งไฟล์) · `server/src/db/repositories/{frameRepository,seasonRepository,walletRepository,userRepository,playerRepository}.js` ·
`server/src/db/pool.js` · `server/src/shared/avatar.js` · `server/src/config/{avatarPresets,env}.js` ·
`server/src/api/controllers/{profile,frame}Controller.js` · `server/src/api/routes/*.js` (ทุกไฟล์) ·
`server/src/api/validators/{profileValidator,common}.js` · `server/src/api/middlewares/rateLimiters.js` ·
`server/src/app.js` · `server/src/auth/{authService,googleVerify}.js` · `server/src/realtime/payloads.js` ·
`server/scripts/season-rollover.js` · diff ของ `server/src/game/{Room,RoomManager}.js`, `game/modes/whoamiMode.js`, `realtime/handlers/roomHandlers.js` ·
`client/src/components/{PlayerAvatar,ProfileCustomizeModal}.jsx` · `client/src/{frames,profile}.js` ·
diff ของ `client/src/GameContext.jsx` และ 6 หน้าจอ · `client/public/frames/README.md` · `tests/profile-frames.test.js` · `.env.example`

### สิ่งที่รอบนี้ไม่ได้ยืนยัน
- **หน้าจอ**: QA ไม่ได้เปิดเบราว์เซอร์ดูเอง — ยึดตามบันทึก `### ตรวจด้วยตาบนเบราว์เซอร์จริง` ของ DEV
  ซึ่งตรวจสอบย้อนกลับไม่ได้ (บัญชี `dev-eyeball` ถูกลบไปแล้ว) · ที่ยืนยันได้เองคือ `coin_transactions` **ไม่มีแถว `frame_purchase` เหลืออยู่เลย** และไม่มีบัญชี `dev-eyeball` ค้าง = การเก็บกวาดของรอบ eyeball ทำจริง
- ทุกข้อใน `## Unverified Behaviour` ด้านล่าง
- `security.md` #1/#2/#5 ยังเป็น **Fix-claimed** — QA ปิด finding ของ `security` ไม่ได้ และรอบนี้เพิ่ม #18 เข้าคิวให้อีกหนึ่งข้อ

### Review Outcome
**Status:** ⚠️ Partial (FULL)

แกนหลักของรอบนี้ **แข็งแรงและพิสูจน์ได้ด้วยการรันจริง**: เส้นเงินถูกต้องทั้งเส้น (transaction เดียว, ยอดตรงกับสมุดบัญชีทั้งฐาน,
`reference` แก้บั๊ก "คนที่สองได้กรอบฟรี" ได้จริง, กดรัว 6 ครั้งพร้อมกันหักครั้งเดียว), ด่านความเป็นเจ้าของไม่มีทางเลี่ยง,
input จากภายนอกถูกกรองด้วย whitelist/regex ที่ทดสอบแล้ว 13 แบบ, การปิดฤดูกาลปลอดภัยทั้งเมื่อรันซ้ำ รันหลาย instance และถูก kill กลางคัน

ที่ทำให้**ไม่ผ่านเต็ม** คือสามข้อที่ด่านกลไกทั้งชุดจับไม่ได้เลยแม้จะเขียวหมด:
**#16** ชุดทดสอบ `test:db` ปิดฤดูกาลจริงและแจกกรอบถาวรให้บัญชีที่ไม่ใช่ของตัวเอง (พิสูจน์ด้วยแถวที่ค้างอยู่ในฐานจริง) ·
**#17** กลับมาใช้รูป Google แล้วรูปหาย · **#18** หน้าตารางคะแนนสาธารณะเริ่มส่ง URL รูปโปรไฟล์ Google ออกไปให้คนที่ไม่ได้ล็อกอิน

**ต้องให้คนตัดสิน** ว่าจะรับสภาพนี้ ส่งกลับให้แก้ #16/#17 ก่อน หรือปรับขอบเขต — QA ไม่เดินต่อเอง
งานรอบนี้**ยังไม่ commit โดยตั้งใจ** และ QA ไม่แตะคำสั่ง git ใดๆ

**การส่งต่อ**: #16, #17, #20 → `backend-engineer` · #19 → `frontend-engineer` (+ `business-analyst` สำหรับกติกาหน้ายืนยัน) ·
**#18 → `security` เท่านั้น** (ข้อมูลส่วนบุคคล — ห้ามให้ใครนอกจาก `security` ปิด) · #21 บันทึกไว้เฉยๆ ·
#4 → `business-analyst`/`system-analyst` ผ่าน [Knowledge sync](#knowledge-sync--three-repo-mode)

**🔒 Security gate**: เฟสนี้มีทั้ง auth, ข้อมูลส่วนบุคคล (อีเมล + ชื่อ + **รูปโปรไฟล์** จาก Google), เส้นทางจ่ายเงินที่กำลังจะมี
และ input จากภายนอกทั้ง HTTP และ socket — ด่านนี้ **เพิ่มได้ ถอดไม่ได้** และตอนนี้ครอบ **รูปโปรไฟล์** เพิ่มเข้ามาด้วย

---

## รอบแก้ตามผล QA — 2026-09-10 (DEV)

ปิด **#16 · #17 · #20 · #22** · **#18 ส่งให้ agent `security` ตรวจตามที่ผู้ใช้สั่ง** ·
**#19 · #21** ยังเปิดโดยตั้งใจ (ดูหัวข้อ "สิ่งที่รอคนตัดสิน" ท้ายหัวข้อนี้)

### #16 — เทสต์เลิกยุ่งกับฤดูกาลจริง
รากของปัญหาไม่ใช่ `cleanup()` ที่ลบไม่ครบ แต่เป็นการที่เทสต์ยิง `rollover()` ใส่ **ฤดูกาลที่เปิดอยู่ของทั้งระบบ**
ทั้งที่ `rollover()` จัดอันดับ *ทุก* แถวใน `player_season_stats` ของฤดูกาลนั้น — ไม่ว่าเก็บกวาดดีแค่ไหน
บัญชีของคนอื่นก็ถูกแตะไปแล้ว การแก้จึงต้องเปลี่ยน "ฤดูกาลที่เทสต์เล่นด้วย" ไม่ใช่เพิ่มคำสั่งลบ

ลำดับใหม่: พักฤดูกาลจริง (`ended_at = now()`) → เปิด `ฤดูกาลทดสอบ (qa)` → ใส่สถิติเฉพาะ fixture →
`rollover` → ลบฤดูกาลทดสอบ (กรอบ/สถิติตามไปด้วย) → คืนฤดูกาลจริงกลับมาเปิด
ต้องพักของจริงก่อนเพราะ unique index `one_open_season` ห้ามมีสองฤดูกาลเปิดพร้อมกัน

สามอย่างที่เพิ่มเข้ามาเป็นด่านกันถอยหลัง ไม่ใช่แค่เก็บกวาด:
- **ด่านนิรภัย** — `throw` ทิ้งก่อนเรียก `rollover` ถ้าฤดูกาลทดสอบมีสถิติของบัญชีอื่นปนอยู่
- **assertion `ไม่มีบัญชีอื่นได้กรอบรางวัลจากการรันเทสต์`** — เทสต์จะจับตัวเองได้ถ้าใครแก้กลับไปแบบเดิม
- **`cleanup()` คืนฤดูกาลจริงด้วย `id` ที่จำไว้** ไม่ใช่ `max(id)` ซึ่งชี้ผิดตัวได้ และทนถูกเรียกซ้ำได้
  (error handler เรียกมันเหมือนกัน)

ยืนยันด้วยการรันจริง: หลัง `npm run test:db` ฐานข้อมูลเหลือ `seasons` แถวเดียว (`ฤดูกาลที่ 1` ยังเปิด)
และ `user_frames` ไม่มีแถวใหม่ · ชุดเทสต์ **42/42** (เดิม 39 เพิ่มมา 3 ข้อจากด่านใหม่)

### #20 — ทำให้เกณฑ์อันดับตรงกันจริง
เลือกแก้โค้ดให้ตรงกับที่คอมเมนต์อ้าง ไม่ใช่แก้คอมเมนต์ให้ตรงกับโค้ด เพราะสิ่งที่คอมเมนต์อ้างคือสิ่งที่ถูก:
อันดับที่ผู้เล่นเห็นตลอดฤดูกาลต้องเป็นอันดับเดียวกับที่ใช้แจกกรอบ ไม่งั้นคนที่เห็นตัวเองอันดับ 3
แล้วไม่ได้กรอบแชมป์จะไม่มีทางรู้ว่าทำไม
- `findLeaderboard` เพิ่ม tie-break `s.user_id ASC`
- `rollover()` เพิ่ม `JOIN users u ... AND u.is_active` (บัญชีที่ถูกปิดไม่ขึ้นตารางคะแนนอยู่แล้ว
  จึงต้องไม่กินสล็อต top-10 ตอนแจกกรอบด้วย)
- คอมเมนต์ของทั้งสองฟังก์ชันชี้หากันและระบุครบทั้งสามอย่างที่ต้องตรง

### #17 — แยกที่เก็บ URL รูป Google ออกจาก preset (ผู้ใช้อนุมัติ schema 2026-09-10)
`avatar_ref` คอลัมน์เดียวถูกใช้เก็บสองความหมายที่ทับกันไม่ได้ พอผู้ใช้เลือก preset URL ของ Google
ก็ถูกเขียนทับหายไปเลย · แก้ที่รากด้วยคอลัมน์ใหม่ `users.google_picture TEXT` (nullable, additive)
พร้อม backfill ย้ายค่าที่ `LIKE 'http%'` ออกจาก `avatar_ref` (เงื่อนไขนี้คือตัวแยก URL ออกจากอีโมจิ
ที่อยู่ปนกันในคอลัมน์เดียวตอนนั้น) · ซ้อมรัน DDL ทั้งชุดใน transaction แล้ว `ROLLBACK` ก่อนรันจริง

กฎที่เปลี่ยนไปพร้อมกัน:
- `refreshGooglePicture` เขียนทับ **ทุกครั้งที่ล็อกอิน โดยไม่สนว่าตอนนั้นใช้รูปแบบไหนอยู่** —
  เดิมมีเงื่อนไข `avatar_kind = 'google'` คุมไว้ ซึ่งเป็นตัวที่ทำให้คนใช้ preset ไม่มีรูปเก็บไว้เลย
- `publicAvatar()` เลือกคอลัมน์ตาม `kind` — client ยังเห็นรูปทรง `{kind, ref, frameCode}` เหมือนเดิม
  ไม่ต้องรู้ว่าฐานข้อมูลเก็บสองที่
- `findLeaderboard` ใช้ `CASE` แบบเดียวกัน

ด่านกันถอยหลังในเทสต์ 5 ข้อ ที่สำคัญคือข้อที่สลับ **google → preset → google** แล้วยืนยันว่าได้ URL
คืนทันทีโดยไม่ต้องล็อกอินใหม่ และข้อที่อ่านฐานข้อมูลตรงๆ ว่าเก็บทั้งสองค่าไว้พร้อมกันจริง

### #22 — เก็บกวาดฐาน dev (ผู้ใช้สั่งลบ 2026-09-10)
ลบบัญชีทดสอบเก่า 2 ใบพร้อมข้อมูลที่ตามมาด้วย CASCADE · เหลือบัญชีจริงใบเดียวและ `ฤดูกาลที่ 1`
ที่ยังเปิดอยู่ตามเดิม · ตารางคะแนนสะอาดแล้ว

### Deterministic sweep หลังแก้ครบ
`lint` **0 error / 7 warning** (เท่าเดิม) · `typecheck` สะอาด · `npm test` **4 ชุดผ่าน** ·
`npm run test:db` **6 ชุดผ่าน** โดย `profile-frames` **47/47** (39 → 42 → 47) · `build` ผ่าน ·
`season:rollover --dry-run` ตอบถูก

### สิ่งที่รอคนตัดสิน
1. **#18** เป็น Important security finding — ผู้ใช้สั่งให้ agent `security` ตรวจแล้ว (2026-09-10) รอผล
2. **#19** ต้องให้ `business-analyst` เคาะกติกาก่อนว่าซื้อกรอบต้องมีหน้ายืนยันไหม
3. **#21** บันทึกไว้เป็นกับดักของงานคืนเงิน/แอดมินที่จะเขียนต่อ ยังไม่ต้องแก้

---

## รอบตรวจจอมือถือ + กล่องยืนยันการซื้อ — 2026-09-10 (DEV)

ผู้ใช้สั่งให้เดินต่อกับงานที่ทำได้เอง · รอบนี้ปิด **#19 (ครึ่งหนึ่ง) · #23 · #24**

### วิธีตรวจ — ทำไมถึงเชื่อผลได้
`resize_window` ของเครื่องมือเบราว์เซอร์**ไม่ถึง viewport ของหน้า** (ย่อหน้าต่างแล้ว `innerWidth`
ยังเป็น 1920 อยู่) ผลที่ได้จึงจะเป็นเท็จ · แทนที่ด้วยการโหลดแอปใส่ `<iframe width=390>` บน origin เดียวกัน
ซึ่งให้ viewport จริงกับเอกสารข้างใน (`innerWidth` = 386) แล้ววัดด้วย
`documentElement.scrollWidth` เทียบ `clientWidth` + ไล่ทุก element หาตัวที่ `right` เกินขอบ
— เป็นตัวเลข ไม่ใช่การเพ่งภาพ

### #23 — ปุ่มล้นขอบจอ
รอบ API+UI เพิ่มปุ่มที่สามเข้าไปในแถวที่ออกแบบไว้สำหรับสองปุ่ม ที่ 386px ปุ่มสุดท้ายกินถึง x=446
บนพื้นที่กว้าง 371px · แก้ด้วย `flexWrap` + `flex: '1 1 130px'` + `minWidth: 0`
(`minWidth: 0` จำเป็นกับ flex item ที่มีข้อความยาว ไม่งั้นมันไม่ยอมหดต่ำกว่าความกว้างของข้อความ)

### #24 — กล่องยืนยันไม่โผล่เลย
ตอนเพิ่มกล่องยืนยันของ #19 ใช้ `Modal.confirm()` ซึ่งเป็น static method ของ antd
มันสร้าง React root แยกนอก `<GameProvider>` ทำให้ `<PlayerAvatar>` ที่อยู่ใน `content` โยน
`useGameState must be used within GameProvider` ทิ้ง → **ไม่มีกล่องโผล่ ไม่มี error ให้ผู้ใช้เห็น
และกดซื้อไม่ได้เลย** · `build`/`typecheck`/`lint`/เทสต์ 47 ข้อ ผ่านหมด เพราะมันพังตอนเรนเดอร์เท่านั้น
· ตัวที่ชี้ให้เห็นคือ console ของ iframe ไม่ใช่การอ่านโค้ด

แก้เป็น `<Modal>` ที่เรนเดอร์อยู่ใน tree เดียวกัน (state `confirming`) และบันทึกเหตุผลไว้เหนือโค้ดตรงๆ
ว่าห้ามกลับไปใช้ static method

### #19 — กล่องยืนยันก่อนซื้อ (ปิดครึ่งหนึ่ง)
แสดงสามอย่างก่อนจ่าย: หน้าตาจริงหลังใส่กรอบ · ราคา · ยอดที่จะเหลือ พร้อมข้อความว่าคืนเหรียญไม่ได้
**กติกาทางธุรกิจยังไม่มีใครเคาะ** — สิ่งที่ทำเป็นค่าตั้งต้นฝั่ง UI ที่ปลอดภัยกว่า ไม่ใช่การตัดสินแทนผู้ใช้

### ที่ยืนยันด้วยการกดจริงบน viewport 386px
กล่องยืนยันโผล่และไม่ล้นขอบ (กว้าง 320px) · **กดยกเลิก → ยอดเหรียญไม่ขยับ (503 → 503)** ·
**กดซื้อ → 503 → 473 กล่องปิดเอง และช่องกรอบขึ้น "มีแล้ว"** · หน้าแรก · ห้องรอ · ตารางคะแนน ·
โมดอลปรับแต่งทั้งสองแท็บ — ทุกหน้า `scrollWidth === clientWidth` และไม่มี element ไหนล้นขอบ
· โมดอลแท็บกรอบสูง 834px บน viewport 840px = ยังพอดีจอ

### Deterministic sweep
`lint` **0 error / 7 warning** · `typecheck` สะอาด · `npm test` **4 ชุด** · `npm run test:db` **6 ชุด**
โดย `profile-frames` **47/47** · `build` ผ่าน · ฐานข้อมูลหลังจบรอบ: `users` เหลือบัญชีจริงใบเดียว,
`user_frames`/`player_season_stats` ว่าง, `ฤดูกาลที่ 1` ยังเปิดอยู่ (บัญชีทดสอบที่รอบนี้สร้างถูกลบครบ)

---

## Unverified Behaviour — undeployed phases

`devops` ต้องเอารายการนี้ให้ผู้ใช้อ่านก่อน deploy จริง — ทั้งหมดนี้ "อ่านโค้ดแล้วดูถูก" แต่ไม่เคยมีอะไรรันจริง:

1. ~~**ล็อกอินด้วย Google จริงทั้งเส้น**~~ — **ยืนยันแล้ว 2026-09-10 ไม่อยู่ในรายการนี้อีกต่อไป**: ล็อกอินสำเร็จจริงบน `http://localhost:3000` หลังแก้ #15 · `GET /api/auth/me` คืน `200` + `coins: 4` · เหลือที่ยังไม่ยืนยันเฉพาะ **บนโดเมนจริง/https** ซึ่งรวมอยู่ในข้อ 5 และ 6 แล้ว
2. **โฆษณาจริงของ Google Ad Manager** — โค้ดฝั่ง client ที่จะเรียก GAM ยังไม่มีเลย (กล่องโฆษณาตอนนี้เป็นกล่องจำลองล้วน) และฝั่ง server จงใจปฏิเสธ provider `gam` อยู่
3. **การเติมเงิน Omise ทั้งระบบ** — มีแค่ schema (`payments`) กับ `coinPackages.js` ที่ยังไม่มีใคร import
4. **พฤติกรรมเมื่อรันหลาย instance** — ทั้งห้องเกมและบัตรผ่านของ guest อยู่ในหน่วยความจำของ process เดียว
5. **การบูตบน `NODE_ENV=production`** — **อัปเดต 2026-09-09**: `validateEnv` ผ่านครบทุกด่านบน `NODE_ENV=production` แล้ว (รันจริง ไม่ `exit(1)`) แต่ที่รันเป็นแค่ตัว validate ตัวเดียว **ยังไม่เคยบูตทั้งเซิร์ฟเวอร์บน production จริง** — เส้นทางที่ยังไม่เคยผ่าน: cookie `secure: true` (ข้อ 6), CORS จริง, การต่อ DB จาก production, และ `AD_MOCK_REWARDED` ที่ต้องปิด (ตอน dev เปิดอยู่) ซึ่งจะทำให้ไม่มีทางได้เหรียญเลยตาม Open Issue #1
6. **cookie `secure: true`** (เปิดเองเมื่อ production) ยังไม่เคยถูกทดสอบบน https จริง
7. **เพดานความถี่บน socket บนสภาพแวดล้อมจริง** — ที่ทดสอบไปทั้งหมดเป็น 127.0.0.1 บน process เดียว
   ยังไม่เคยรันบน IPv6 จริง (Open Issue #11 พิสูจน์ที่ระดับ `clientIp()` เท่านั้น), ยังไม่เคยรันหลัง reverse proxy
   จริงที่ตั้ง `TRUST_PROXY` ไว้, และยังไม่เคยรันหลาย instance ซึ่งจะทำให้เพดานจริงกลายเป็น N เท่า
8. **เพดานจำนวน socket ที่เปิดพร้อมกันต่อ IP** — ยังไม่มีของแบบนี้ในระบบเลย และยังไม่มีใครตรวจว่าเปิดค้างเป็นพันตัวแล้วเกิดอะไรขึ้น (`security.md` #5 ข้อ ค)
9. **โค้ดฝั่ง client ทั้งหมดยังไม่เคยผ่าน `typecheck`** — ด่านครอบ `client/src/` ศูนย์ไฟล์ (Open Issue #10)
10. **ไม่มีอะไรรันตรรกะทางธุรกิจซ้ำได้เองเลย** — `npm test` ไม่มีสคริปต์ หลักฐาน 39/39 และ 17/17 ของรอบนี้
    มาจากสคริปต์ใน scratchpad ของ session ที่**ไม่ได้ commit** เข้าโปรเจกต์ ครั้งหน้าที่จะ deploy จึงไม่มีอะไรให้กดรันซ้ำ
    — `devops` ต้องแจ้งข้อนี้กับผู้ใช้ตรงๆ ก่อน deploy
    · **อัปเดต 2026-09-10**: ข้อนี้แก้ไปแล้วบางส่วน — `npm test`/`npm run test:db` มีจริงและชุดทดสอบถูก commit
    เข้า `tests/` แล้ว (ดู Open Issue #5) ที่ยังจริงอยู่คือไม่มีเทสต์ที่ครอบตรรกะเกมทั้งรอบแบบ end-to-end
11. **9 หน้าจอระหว่างเล่นเกมยังไม่เคยถูกดูด้วยตาหลัง redesign 2026-09-10** — `Lobby`, `Clue`, `Voting`,
    `Result`, `Question`, `QuizReveal`, `QuizFinished`, `WhoamiTurn`, `WhoamiReveal` ผ่านแค่ `typecheck`/`lint`/`build`
    ซึ่งจับได้แต่ error ทางไวยากรณ์ ไม่ได้บอกว่าสีอ่านออกหรือเลย์เอาต์ไม่แตก · การตรวจต้องเปิดห้องแล้วเล่นจนจบรอบจริง
    (ต้องใช้ผู้เล่นหลายคน + เสียเหรียญ) ยังไม่ได้ทำ

12. ~~**หน้าปรับแต่งโปรไฟล์ + กรอบยังไม่เคยถูกดูด้วยตา**~~ — **ปิดแล้ว 2026-09-10** ทั้งบนเดสก์ท็อป
    (ดู `### ตรวจด้วยตาบนเบราว์เซอร์จริง` — จับบั๊กสายตา 3 ข้อ) และบน viewport 386px
    (ดู `## รอบตรวจจอมือถือ + กล่องยืนยันการซื้อ` — จับ #23 และ #24) · ที่ยังไม่เคยทำคือ
    **ดูบนเครื่องมือถือจริง** (touch, safe-area, แถบ URL ที่ยุบได้) ซึ่งต่างจาก viewport แคบบนเดสก์ท็อป
13. ~~**`asset_url` ยังไม่เคยถูกใช้จริงสักใบ**~~ — **ปิดแล้ว 2026-09-10** ทดสอบครบเส้นด้วยไฟล์ชั่วคราว
    แล้วคืนค่ากลับ · ที่ยังจริงอยู่คือ**ยังไม่มีไฟล์กรอบของผู้ใช้จริงสักใบในระบบ** (กรอบทุกใบยังเป็น CSS)
14. ~~**cron ปิดฤดูกาลยังไม่เคยถูกตั้งจริงบนเครื่องไหน**~~ — **ปิดบางส่วน 2026-09-10**: ตั้ง Windows
    Task Scheduler ชื่อ `football-blacksheep season rollover` บนเครื่อง dev แล้ว (รายวัน ตี 4) ·
    กดรันจริงหนึ่งครั้งได้ `LastTaskResult = 0` และ log ตอบ "ฤดูกาลที่ 1 ยังไม่ครบกำหนด ไม่ทำอะไร" ถูกต้อง ·
    **ที่ยังจริงอยู่**: ยังไม่มี cron บนเครื่อง production (ยังไม่มี production) และ**ยังไม่เคยมีการปิด
    ฤดูกาลจริงเกิดขึ้นจากตัวจับเวลา** — ครั้งแรกที่จะเกิดคือ ~2026-10-09 ตาม `SEASON_LENGTH_DAYS=30`
15. **การปิดฤดูกาลตาม "ครบกำหนดจริง" ยังไม่เคยเกิดขึ้นสักครั้ง** — ทุกครั้งที่รันสำเร็จเป็น `--force` (ในเทสต์)
    หรือ `--dry-run` เท่านั้น เส้นทาง `due = (started_at + SEASON_LENGTH_DAYS) <= now()` ที่เป็นจริงเองตามเวลา
    ยังไม่เคยถูกเดินสักครั้ง (ฤดูกาลที่ 1 เริ่ม 2026-09-09 จะครบกำหนดราว 2026-10-09)
16. **ยังไม่มีใครซื้อกรอบด้วยบัญชีจริงสักใบ** — `coin_transactions` ไม่มีแถว `reason = 'frame_purchase'` เลยในฐานข้อมูล
    หลักฐานการซื้อทั้งหมดมาจาก fixture ของเทสต์และ probe ของ QA ที่ลบทิ้งไปแล้ว
17. **ไฟล์กรอบจากโดเมนภายนอกใช้ไม่ได้ และยังไม่มีใครทดสอบ** — CSP `img-src` เปิดแค่ `'self' data: https://*.googleusercontent.com`
    ดังนั้น `frames.asset_url` ที่ชี้ไป CDN/โดเมนอื่นจะถูกเบราว์เซอร์บล็อกเงียบๆ (อาการเดียวกับบั๊ก CSP ที่เพิ่งแก้ไป)
    · README ในโฟลเดอร์บอกให้วางไฟล์ที่ `client/public/frames/` ซึ่งเป็น same-origin จึงถูกต้อง แต่ข้อจำกัดนี้ไม่ได้เขียนไว้ที่ไหน
18. **ยังไม่มีใครดูหน้าปรับแต่งโปรไฟล์บนความกว้างจอมือถือจริง** (ข้อ 12 เหลือครึ่งนี้ไว้) และ **ยังไม่มีไฟล์กรอบของผู้ใช้จริงสักใบ**
    ในระบบ — `asset_url` ทุกแถวเป็น `NULL` (ยืนยันกับฐานข้อมูลจริงแล้ว) กรอบทุกใบยังเป็น CSS

---

## รอบตั้ง cron ปิดฤดูกาล — 2026-09-10 (DEV)

ตั้ง **Windows Task Scheduler** ชื่อ `football-blacksheep season rollover` รายวันตี 4 บนเครื่อง dev
ตามที่ผู้ใช้เลือกทางเดินไว้ (สคริปต์แยก + OS cron) — ปิด Unverified #14 บางส่วน

**บั๊กที่เจอตอนตั้งจริง**: ให้ Task Scheduler เรียก
`cmd.exe /c "C:\Program Files
odejs
pm.cmd" run season:rollover >> log 2>&1` ตรงๆ **ไม่ทำงาน** —
`cmd` แกะเครื่องหมายคำพูดของ path ที่มีช่องว่างผิดเมื่อมี `>>` อยู่ในบรรทัดเดียวกัน งานจบด้วย
`LastTaskResult = 1` และ**ไม่มี log ออกมาเลย** จึงไม่มีอะไรบอกว่าพังเพราะอะไร

แก้ด้วยไฟล์ห่อ `scripts/season-rollover.cmd` (อยู่ใน path ที่ไม่มีช่องว่าง) ซึ่งจัดการ `cd`,
สร้างโฟลเดอร์ log, ประทับเวลาแต่ละรอบ และบันทึก exit code · ต้อง `chcp 65001` ด้วย ไม่งั้นข้อความ
ภาษาไทยใน log เป็นตัวอ่านไม่ออก (default ของ cmd คือ CP-874 ไม่ตรงกับที่ node เขียน) ·
คำสั่งตั้ง/ลบงานอยู่ในคอมเมนต์หัวไฟล์ · `logs/` ถูกเพิ่มใน `.gitignore`

**ยืนยันด้วยการรันจริง**: กด Start งานแล้วได้ `LastTaskResult = 0`, log อ่านออกและตอบ
"ฤดูกาลที่ 1 ยังไม่ครบกำหนด ไม่ทำอะไร" ถูกต้อง, `NextRunTime` = พรุ่งนี้ตี 4 · ตรวจฐานข้อมูลหลังรัน:
`seasons` ยังแถวเดียวเปิดอยู่ `started_at` ไม่ขยับ

**สิ่งที่ผู้ใช้ต้องรู้**: งานนี้ชี้ไปที่ฐานข้อมูล dev ของเครื่องนี้ · ครั้งแรกที่มันจะ**ปิดฤดูกาลจริง**
คือประมาณ **2026-10-09** (30 วันหลัง `started_at`) ซึ่งจะ re-rank แล้วแจกกรอบให้ top 10 ถาวร ·
ถ้ายังไม่อยากให้เกิด ลบงานทิ้งด้วย
`Unregister-ScheduledTask -TaskName 'football-blacksheep season rollover' -Confirm:$false`

---

## รอบชื่อสาธารณะ (ปิด #18) — 2026-09-10 (DEV)

`security` ยืนยัน #18 ระดับ Important และไม่ปิดให้ พร้อมชี้ว่าขอบเขตจริงกว้างกว่าที่ QA เห็น:
สิ่งที่รั่วไม่ใช่แค่ URL รูป แต่คือ **`display_name` = ชื่อ-นามสกุลจริงจาก Google** ซึ่งหลุดออกหน้าสาธารณะ
เพราะรอบก่อนย้ายสถิติจาก "ชื่อเล่น" มาผูกกับ "บัญชี" โดยไม่มีใครตัดสินใจเรื่องหน้าสาธารณะเลย

**ผู้ใช้เคาะเมื่อ 2026-09-10**: ให้ตั้งชื่อเล่นสาธารณะเองได้ และ **ห้ามซ้ำกัน**

### สิ่งที่ทำ
- **`users.public_name`** — NOT NULL + `CREATE UNIQUE INDEX ... ON users (lower(public_name))`
  ความไม่ซ้ำบังคับที่ระดับฐานข้อมูล ไม่ใช่แค่เช็คในโค้ด และเทียบแบบ **ไม่สนตัวพิมพ์**
  (ไม่งั้น `Somchai` กับ `somchai` อยู่ร่วมกันได้ = การบังคับ unique แทบไม่มีความหมาย)
- **backfill** ตั้งชื่อจาก `id` ให้บัญชีเดิม — ห้ามหยิบจาก `display_name` เด็ดขาด
- **บัญชีใหม่** ได้ชื่อจาก sequence ของ `id` ตอน INSERT จึงไม่มีทางซ้ำและไม่ต้องวนสุ่มใหม่
- **`PUT /api/profile/name`** — ให้ฐานข้อมูลเป็นคนตัดสินคนแพ้ (จับ `23505` → 409) ไม่ใช่ `SELECT` เช็คก่อน
  แล้วค่อยเขียน ซึ่งมีช่องว่างระหว่างสองคำสั่งให้คำขออื่นชิงชื่อไปได้พอดี (check-then-act race)
- **`findLeaderboard`** ส่ง `publicName` และ**ไม่มีฟิลด์ `displayName` เลย**
- **URL รูป Google ส่งให้เฉพาะผู้เรียกที่ล็อกอินแล้ว** (ข้อเสนอขั้นต่ำของ `security`) — preset กับกรอบ
  ยังส่งให้ทุกคนตามปกติ เพราะเป็นสิ่งที่ผู้ใช้เลือกเองเพื่อให้คนอื่นเห็นอยู่แล้ว ·
  `/api/leaderboard` **ยังเปิดสาธารณะเหมือนเดิม ไม่ได้ใส่ `requireAuth`** — guest เป็นพลเมืองชั้นหนึ่งของเกมนี้

### จุดเดียวกันที่เจอเพิ่มระหว่างทาง
ช่องชื่อเล่นตอนสร้างห้องเติม `user.displayName` ให้อัตโนมัติ = **สมาชิก broadcast ชื่อจริงให้ทุกคน
ในห้องโดยไม่ได้ตั้งใจ** เป็นคลาสเดียวกับ #18 แต่คนละหน้าจอ · เปลี่ยนเป็น `publicName` แล้ว

### บั๊กที่เทสต์จับได้
ด่านตรวจอักขระควบคุมใน `parsePublicName` **ตายสนิท** เพราะยุบช่องว่างด้วย `/\s+/g` **ก่อน** ตรวจ —
`/\s+/` กิน `\n` และ `\t` ด้วย ตัวขึ้นบรรทัดใหม่จึงกลายเป็นเว้นวรรคแล้วผ่านด่านไปเฉยๆ ·
สลับลำดับให้ตรวจจากค่าดิบก่อน · อาการที่เห็นตอนแรกคือเทสต์พังสามข้อ แต่รากเดียว — สองข้อหลัง
(ชื่อซ้ำไม่ถูกปฏิเสธ) พังเพราะข้อแรกไปเปลี่ยนชื่อของ fixture ทิ้ง ทำให้ชื่อที่ควรชนกันว่างพอดี

### Deterministic sweep
`lint` **0 error / 7 warning** · `typecheck` สะอาด · `npm test` **4 ชุด** · `npm run test:db` **6 ชุด**
โดย `profile-frames` **64/64** (47 → 56 → 64) · `build` ผ่าน · ฐานข้อมูลหลังรัน: บัญชีจริงใบเดียว
`public_name = ผู้เล่น11`, `user_frames`/`player_season_stats` ว่าง, `ฤดูกาลที่ 1` ยังเปิด

### ยังต้องให้คนตัดสิน
- **กติกาชื่อสาธารณะยังไม่มีเอกสารรองรับ** — ความยาว 20 ตัว, คำต้องห้าม, การเปลี่ยนชื่อบ่อยแค่ไหน
  ทั้งหมดยังเป็น `(สมมติฐาน — ยังไม่ยืนยัน)` → `business-analyst`
- **บัญชีเดิมได้ชื่อ `ผู้เล่น<id>`** ซึ่งไม่สวย ผู้ใช้จริงควรถูกชวนให้ตั้งชื่อตอนล็อกอินครั้งถัดไป —
  ยังไม่ได้ทำ flow นั้น

---

## Knowledge sync — three-repo mode

workspace นี้เป็น `role: dev` จึงเขียน `requirement.md`/`design.md`/`plan.md`/`test-plan.md`/`status.md` ไม่ได้
(hook `block-path-permissions.js` ปฏิเสธไม่มีเงื่อนไข) ไม่มี task id ให้ sync เพราะยังไม่เคยมี `plan.md`
สิ่งที่ session ฝั่ง Knowledge (`software-team-agents ba` ที่ `C:\football-blacksheep-knowledge`) ต้องทำ:

| ลำดับ | เจ้าของ | สิ่งที่ต้องสร้าง | ต้องครอบคลุมอะไร |
|---|---|---|---|
| 1 | `business-analyst` | `_docs/module/membership-coins/requirement.md` | 5 กติกาในตาราง "เทียบกับอะไร" ที่ [`review/phase-1.md`](review/phase-1.md) + ราคา/โควตาที่ตอนนี้เป็นค่า default ในโค้ด (ห้อง 3 เหรียญ, โบนัสสมัคร 3, โฆษณา 1 เหรียญ, 10 ครั้ง/24 ชม.) ซึ่ง**ยังไม่เคยมีใครยืนยันว่าเป็นตัวเลขทางธุรกิจจริง** — ต้องลง `## References` หรือกำกับ `(สมมติฐาน — ยังไม่ยืนยัน)` |
| 2 | `system-analyst` | `_docs/module/membership-coins/design.md` | data model ปัจจุบัน (`users`, `coin_transactions`, `payments`, `ad_reward_tickets`, `players.is_guest`) + **การตัดสินใจที่ DEV ทำไปเองแล้ว**: บัตรผ่านของ guest เก็บในหน่วยความจำ ไม่ลงตาราง (เหตุผลอยู่ในหัวไฟล์ `ads/guestPassStore.js`) และการปฏิเสธ provider `gam` จนกว่าจะมี SSV · **เพิ่ม 2026-09-09**: เพดานความถี่ของช่องทาง socket อยู่ในหน่วยความจำ process เดียวเช่นกัน (`realtime/rateLimit.js`) — ย้ายไป Redis พร้อมกันทั้งชุดเมื่อรันหลาย instance |
| 3 | `project-manager` | `plan.md` | เฟสที่เหลือ: GAM SSV, Omise top-up, deploy |
| 4 | `test-planner` | `test-plan.md` | จุดที่ E2E สองชุดนี้ครอบแล้ว vs. ที่ยังไม่ครอบ (ดู Unverified Behaviour) |
| 5 | `project-manager` | 🔒 Security gate บนเฟสนี้ตอนสร้าง `plan.md` | เฟสนี้มี auth (Google OAuth + JWT cookie), ข้อมูลส่วนบุคคล (อีเมล/ชื่อจาก Google), เส้นทางจ่ายเงินที่กำลังจะมี (Omise) และ input จากภายนอกทั้ง HTTP และ socket — QA เพิ่มด่านนี้ได้อย่างเดียว ถอดไม่ได้ และมีเพียง agent `security` ที่ปิด finding ได้ |
| 6 | `system-analyst` | บันทึกการตัดสินใจเรื่องการนับ IP ลง `design.md` | เพดานต่อ IP บน socket นับจากที่อยู่ดิบ ทำให้ (ก) IPv6 หลบได้ทั้งหมด — Open Issue #11 (ข) ผู้ใช้หลัง CGNAT ของเครือข่ายมือถือไทยใช้โควตาถังเดียวกันทั้งพวง ซึ่งของเดิม (`roomCreateLimiter`) เคยแยกด้วย key `user:<id>` เมื่อล็อกอินอยู่ แต่บน socket อ่าน user ตอนเชื่อมต่อไม่ได้ (เป็น promise) — ต้องตัดสินใจว่าจะยอมรับ หรือย้ายไปนับหลัง `userReady` |
| 8 | `business-analyst` | กติกา **รูปโปรไฟล์ + กรอบ** (ผู้ใช้เคาะแล้ว 2026-09-10 ระหว่าง session — ยังไม่มีเอกสารรองรับ) | รูปโปรไฟล์: default = รูปจาก Google · เปลี่ยนเป็น preset ได้ · guest = ตัวอักษร `G` พื้นสีตามชื่อเล่น (`colorForName`) · **ผู้เล่นเห็นรูป/กรอบของกันและกันในห้อง** · กรอบได้ 2 ทาง: ซื้อด้วยเหรียญ (ราคาต่างกันรายกรอบ) และติด top 10 ตอนปิดฤดูกาล · ฤดูกาลยาว ~30 วัน ปิดแล้ว re-rank แจกกรอบให้ top 10 **เก็บถาวร** · ราคา `30/80/200` เหรียญ **(สมมติฐาน — ผู้ใช้บอกให้ใช้ไปก่อน จะตั้งใหม่ทีหลัง)** |
| 9 | `system-analyst` | **ย้ายสถิติของสมาชิกจากชื่อเล่นไปผูกกับบัญชี** (ผู้ใช้เลือก "ทาง ข" 2026-09-10) | เดิม `players.nickname UNIQUE` เก็บสถิติแยกตามชื่อเล่น ไม่มี `user_id` เลย → ตอนปิดฤดูกาลระบบไม่รู้ว่าจะให้กรอบกับบัญชีไหน · ใหม่: สถิติสมาชิกผูก `(user_id, season_id)` · ผลพลอยได้: กับดัก guest ตั้งชื่อชนกับบัญชีจริง (มีคอมเมนต์เตือนไว้ที่ `playerRepository.js:12-15`) หายไปทั้งคลาส · สถิติตลอดชีพ = ผลรวมทุกฤดูกาล ไม่ต้องเก็บแยก |
| 7 | `business-analyst` | ยืนยันตัวเลขทางธุรกิจที่ยังไม่มีใครยืนยัน | ห้อง 3 เหรียญ · โบนัสสมัคร 3 · โฆษณา 1 เหรียญ · โควตา 10 ครั้ง/24 ชม. · cooldown 60 วิ · เวลาดูขั้นต่ำ 5 วิ · บัตรผ่าน guest หมดอายุ 30 นาที — ทั้งหมดเป็นค่า default ในโค้ดที่ QA อ่านมาเอง ต้องกำกับ `(สมมติฐาน — ยังไม่ยืนยัน)` จนกว่าผู้ใช้จะยืนยัน |

| 10 | `system-analyst` | บันทึกการตัดสินใจของรอบ API+UI รูปโปรไฟล์/กรอบ ลง `design.md` | (ก) `frames.asset_url` — กรอบเป็น CSS โดย default และแทนด้วยไฟล์รูปรายใบได้โดยไม่แก้โค้ด/ไม่ deploy (ผู้ใช้ยืนยัน 2026-09-10 ว่าต้องเอาไฟล์ที่ออกแบบเองมาลงได้) (ข) อวาตาร์ถูก**ถ่ายสำเนา**เข้า `Room` ตอนเข้าห้อง ไม่ตามอัปเดตระหว่างอยู่ในห้อง (ค) รูปจาก Google ถูกเขียนทับทุกครั้งที่ล็อกอิน เฉพาะบัญชีที่ `avatar_kind='google'` (ง) reference ของ `frame_purchase` ต้องเป็น `user:<id>:frame:<code>` เพราะ unique index เป็นของทั้งระบบ |
| 11 | `system-analyst` | บันทึกการปิดฤดูกาลลง `design.md` | ผู้ใช้เลือก **สคริปต์แยก + OS cron** (2026-09-10) → `npm run season:rollover` จับ `pg_try_advisory_xact_lock` · ความยาวฤดูกาลอยู่ที่ `SEASON_LENGTH_DAYS` (default 30 — **ยังเป็น (สมมติฐาน)** ผู้ใช้พูดแค่ "~30 วัน") · เกณฑ์อันดับใช้ `games_won DESC, games_played DESC, user_id ASC` และช่วงอันดับของกรอบรางวัลอ่านจากตาราง `frames` ไม่ได้ hard-code |

| 12 | `system-analyst` | บันทึกข้อจำกัดของ `asset_url` ลง `design.md` | ไฟล์กรอบต้องเป็น **same-origin** (`client/public/frames/`) เท่านั้น เพราะ CSP `img-src` ของ `app.js` เปิดแค่ `'self' data: https://*.googleusercontent.com` — ชี้ไป CDN แล้วเบราว์เซอร์บล็อกเงียบๆ ไม่มี error ฝั่ง server (คลาสเดียวกับบั๊ก CSP/COOP ที่เสียเวลาไล่ไปแล้วสองรอบ) · ถ้าอนาคตจะใช้ CDN ต้องแก้ CSP พร้อมกัน |
| 13 | `business-analyst` | เคาะกติกาที่รอบ QA 2026-09-10 พบว่ายังไม่มีใครตัดสิน | (ก) กลับมาใช้ "รูป Google" แล้วต้องได้รูปเดิมคืนทันทีหรือรอล็อกอินรอบหน้า (Open Issue #17 — QA ถือว่าต้องได้คืนทันที) (ข) ซื้อกรอบต้องมีหน้ายืนยันก่อนหักเหรียญไหม (Open Issue #19 — ตอนนี้เป็น one-click กดพลาดเสีย 200 เหรียญ คืนไม่ได้) (ค) บัญชีที่ถูกปิด (`is_active = false`) ควรกินสล็อต top-10 ตอนแจกกรอบไหม (Open Issue #20) (ง) เสมอกันหมดทุกเกณฑ์ ใครควรได้กรอบก่อน |

**การ relay สถานะงาน (T-LV3)**: รอบนี้ **ไม่มี task id ให้ sync** เพราะยังไม่เคยมี `plan.md` ในโมดูลนี้
สิ่งที่ต้อง relay จึงเป็นผลรวมของรอบเท่านั้น: **⚠️ Partial (FULL) ประจำวันที่ 2026-09-10** พร้อม Open Issues
**#16-#21** ที่เพิ่งเปิด และการแก้สถานะ #8 (6 → 7 warning) — ให้ session ฝั่ง Knowledge บันทึกตามนี้โดยไม่ต้องตรวจซ้ำ
· ของรอบก่อน (2026-09-09 **⚠️ Partial** พร้อม #10-#14 และการแก้สถานะ #5/#6/#8) ถ้ายังไม่ได้ relay ให้ relay ไปพร้อมกัน
· **#18 เป็น finding ด้านความปลอดภัย** ห้าม session ฝั่ง Knowledge ปิดเอง มีเพียง agent `security` ที่ปิดได้
· **เพิ่ม 2026-09-10 (หลังรอบ `security`)**: relay เพิ่มอีกสามอย่าง — (ก) **#11 ปิดแล้ว** โดย agent `security`
(ข) **#18 ยังเปิดและยืนยันระดับ Important** พร้อมขอบเขตที่กว้างขึ้น: ตารางคะแนนสาธารณะส่ง **ชื่อจริงจาก Google**
ออกไปด้วย ไม่ใช่แค่ URL รูป — `business-analyst` ต้องเคาะก่อนว่าหน้าสาธารณะแสดงชื่อจริง/รูปได้หรือไม่
แล้วบันทึกลง `requirement.md` (เพิ่มเข้าไปในแถว 13 ที่รวมคำถามที่รอคนตัดสิน) (ค) `system-analyst` ต้องบันทึก
ลง `design.md` ว่า **การย้ายสถิติไปผูกกับบัญชี (แถว 9) เปลี่ยนชื่อที่แสดงบนตารางคะแนนจาก `players.nickname`
เป็น `users.display_name` โดยไม่ได้ตั้งใจ** — เป็นผลข้างเคียงของ data model ที่ต้องมีคนตัดสินใจ ไม่ใช่รายละเอียดการเขียนโค้ด

---

## Change Log

| วันที่ | ผู้แก้ | สิ่งที่เปลี่ยน |
|---|---|---|
| 2026-09-10 | DEV session | ปิด **#18** ตามกติกาที่ผู้ใช้เคาะ (ตั้งชื่อเล่นสาธารณะเองได้ ห้ามซ้ำ): เพิ่ม `users.public_name` + unique index บน `lower()` · `PUT /api/profile/name` · ตารางคะแนนเลิกส่ง `displayName` และส่ง URL รูป Google เฉพาะผู้เรียกที่ล็อกอินแล้ว · แก้จุดเดียวกันที่ช่องชื่อเล่นตอนสร้างห้อง · แก้ด่านตรวจอักขระควบคุมที่ตายเพราะยุบช่องว่างก่อนตรวจ · เทสต์ 47 → **64** · เพิ่ม `## รอบชื่อสาธารณะ (ปิด #18)` |
| 2026-09-10 | DEV session | ตั้ง Windows Task Scheduler รายวันเรียก `season:rollover` บนเครื่อง dev · เพิ่ม `scripts/season-rollover.cmd` เพราะเรียก npm ตรงๆ จาก Task Scheduler พังเงียบ (path มีช่องว่าง + `>>`) และต้อง `chcp 65001` ให้ log ภาษาไทยอ่านออก · `logs/` เข้า `.gitignore` · ปิด Unverified #14 บางส่วน |
| 2026-09-10 | DEV session | ตรวจบนจอมือถือจริง (iframe 390px เพราะ `resize_window` ไม่ถึง viewport): เปิด+ปิด **#23** (ปุ่มล้นขอบจอ) และ **#24** (`Modal.confirm` เรนเดอร์นอก `GameProvider` → กล่องยืนยันไม่โผล่ กดซื้อไม่ได้เลย) · ปิด **#19 ครึ่งหนึ่ง** (กล่องยืนยันก่อนซื้อ · กติกาธุรกิจยังรอ `business-analyst`) · เพิ่ม `## รอบตรวจจอมือถือ + กล่องยืนยันการซื้อ` |
| 2026-09-10 | `security` (agent) | รอบตรวจความปลอดภัยจริงรอบแรกของโปรเจกต์ ครอบรอบ "รูปโปรไฟล์ + กรอบ + ปิดฤดูกาล" · **ปิด #11** (เพดานต่อ IP บน socket — ตรวจโค้ดจริง + รัน `npm test` เอง + probe `clientKey()` ด้วยชุดที่อยู่ของตัวเอง ยืนยันว่าช่องหลบบน IPv6 ถูกปิดจริง) · **#18 ยังเปิด** — ยืนยันระดับ **Important 🔒** และไม่ปิดให้ พร้อมขยายขอบเขต: นอกจาก URL รูป Google แล้ว ตารางคะแนนสาธารณะยังส่ง **ชื่อจริงจากบัญชี Google** ออกไปด้วย ซึ่งเป็นผลข้างเคียงของการย้ายสถิติไปผูกกับบัญชีในรอบนี้ (เดิมเป็นชื่อเล่นที่ผู้ใช้พิมพ์เอง) — **ต้องให้คนตัดสินก่อนเดินต่อ** · ผลเต็มอยู่ที่ `security.md`: ปิด security #1/#2/#5 · เปิด security **#7** (ตารางคะแนน = ข้อนี้), **#8** (CSP `img-src` wildcard, Minor), **#9** (`writeLimiter` นับตาม IP ไม่ใช่ต่อบัญชี, Minor), **#10** (`SEASON_LENGTH_DAYS` ≤ 0 ทำให้ cron ปิดฤดูกาลทุกวัน, Minor → `backend-engineer`), **#11** (ชื่อ `PUBLIC_COLUMNS` ชวนเข้าใจผิด — ยืนยันว่า `google_id` **ไม่**หลุด, Info) · ไม่ได้แก้โค้ดแอปแม้แต่บรรทัดเดียว · ฐานข้อมูลถูกอ่านอย่างเดียว (การพิสูจน์ #18 ทำใน transaction ที่ `ROLLBACK` ยืนยันสถานะหลังจบว่าเหมือนเดิมทุกตาราง) · **หมายเหตุ**: ตอนจบรอบพบ `users.id = 33` (`ทดส…@example.test`, 503 เหรียญจาก `admin_adjust` ref `dev-mobile-topup-1`) ที่ถูกสร้างเมื่อ `12:33:54Z` — **หลัง**คำสั่งตรวจทุกคำสั่งของรอบนี้ และไม่ได้เกิดจาก `security` (รอบนี้ไม่มีคำสั่งเขียนฐานเลย) น่าจะเป็นบัญชีทดสอบจาก session อื่นของผู้ใช้ · ปล่อยไว้ ไม่ลบ |
| 2026-09-10 | DEV session | แก้ตามผล QA: ปิด **#16** (เทสต์เลิกยุ่งกับฤดูกาลจริง — พัก/สร้าง/คืน + ด่านนิรภัย + assertion กันถอยหลัง), **#17** (แยก `users.google_picture` ออกจาก `avatar_ref` — ผู้ใช้อนุมัติ schema · ซ้อมรันแล้ว ROLLBACK ก่อนรันจริง), **#20** (เกณฑ์อันดับของ `findLeaderboard` กับ `rollover()` ตรงกันจริงทั้งสามอย่าง), **#22** (ลบบัญชีทดสอบเก่า 2 ใบตามที่ผู้ใช้สั่ง) · ชุดเทสต์ 39 → **47** เคส · **#18 ส่งให้ agent `security`** ตามที่ผู้ใช้สั่ง · #19/#21 ยังเปิดโดยตั้งใจ · เพิ่ม `## รอบแก้ตามผล QA — 2026-09-10` |
| 2026-09-10 | `qa-engineer` | เพิ่ม `## Verify round — 2026-09-10 (FULL)` ผล **⚠️ Partial** (deterministic_gate ปิด → QA รันสวีปทั้งชุดเอง + probe ของตัวเองกับ Postgres จริง) · เปิด Open Issue **#16-#21** (#16 `test:db` ปิดฤดูกาลจริง+แจกกรอบถาวรให้บัญชีที่ไม่ใช่ fixture · #17 รูป Google หายเมื่อสลับกลับ · #18 🔒 `/api/leaderboard` สาธารณะส่ง URL รูปโปรไฟล์ · #19 ซื้อกรอบ one-click · #20 เกณฑ์อันดับไม่ตรงกับตารางคะแนน · #21 กับดัก reference ซ้ำ) · แก้สถานะ #8 (6 → 7 warning + เลขบรรทัดใหม่) · แก้ข้อความ 2 จุดที่เอกสารเขียนเกินจริง ("`npm test` 5 ชุด", "ชุดทดสอบเก็บกวาดตัวเองครบ") · ย้ายรอบ 2026-09-09 ทั้งสามหัวข้อลง [`review/phase-2.md`](review/phase-2.md) แบบ verbatim · เติม Unverified Behaviour ข้อ 15-18 · เติม Knowledge sync แถว 12-13 และคง 🔒 Security gate ไว้ (ตอนนี้ครอบรูปโปรไฟล์ด้วย) |
| 2026-09-10 | DEV session | ตรวจด้วยตาบนเบราว์เซอร์จริง: จับบั๊กสายตา 3 ข้อที่ด่านกลไกจับไม่ได้ (ตัวอักษรทับอีโมจิ preset · กรอบกลืนพื้นอวาตาร์ · โมดอลสูงเกินจอ) แก้ครบ · พิสูจน์เส้น `asset_url` ด้วยไฟล์จริงแล้วคืนค่า · ปิด Unverified #12 และ #13 |
| 2026-09-10 | DEV session | ทำ 5 ชิ้นที่ค้างของฟีเจอร์รูปโปรไฟล์/กรอบจนครบ (API + UI + สคริปต์ปิดฤดูกาล) · เพิ่ม `frames.asset_url` ให้เอาไฟล์กรอบที่ผู้ใช้ออกแบบเองมาลงได้ · แก้บั๊ก reference ของ `frame_purchase` ที่จะทำให้คนที่สองได้กรอบฟรี · เปิด CSP `img-src` ให้รูป Google · เพิ่ม `tests/profile-frames.test.js` (39 ข้อ) · เพิ่ม `## รอบ API + UI รูปโปรไฟล์/กรอบ` และ Unverified ข้อ 12-14 |
| 2026-09-10 | DEV session | redesign UI ตามคำสั่งผู้ใช้ (เลิกนีออน → โทนมืดนุ่มตา, การ์ดเลือกเกมใหม่, การ์ดโปรไฟล์ใหม่) · `theme.js` เปลี่ยนเป็น token เชิงความหมาย · เพิ่ม `## รอบ redesign UI` และ Unverified ข้อ 11 |
| 2026-09-10 | DEV session | ปิด #3 และ Unverified #1: ล็อกอิน Google สำเร็จจริงทั้งเส้นหลังแก้ #15 (`/api/auth/me` → 200 + coins 4) |
| 2026-09-10 | DEV session | เปิด/ปิด #15 ในรอบเดียว: `Cross-Origin-Opener-Policy: same-origin` (ค่า default ของ helmet) ตัด `window.opener` ทำให้ popup ล็อกอิน Google ค้างขาวถาวรที่ `gsi/transform` — แก้เป็น `same-origin-allow-popups` + เพิ่ม `tests/security-headers.test.js` · เพิ่ม `## รอบแก้ COOP — 2026-09-10` |
| 2026-09-09 | DEV session | ตั้งค่า `GOOGLE_CLIENT_ID` ตัวจริง: ย้ายค่าที่ผู้ใช้วางไว้ใน `.env.example` (ไฟล์ที่ขึ้น git และมีช่องว่างนำหน้าค่า) ไปไว้ที่ `.env` แล้วคืน `.env.example` กลับเป็น placeholder ว่าง (`git diff` สะอาด) · #3 ลดระดับจาก Blocker เหลือ "รอกดล็อกอินจริงหนึ่งครั้ง" · อัปเดต Unverified #1 และ #5 |
| 2026-09-09 | DEV session | แก้ตามผล QA: ปิด #10 (tsconfig ครอบ client + error 10 ข้อ), #12 (`leaveRoom` มีถังของตัวเอง), #13 (บันทึกเรื่อง ack), #5 ส่วนที่เหลือ (`npm test`/`npm run test:db` + ย้ายชุดทดสอบเข้า `tests/`) · #11 เป็น Fix-claimed รอ `security` · เพิ่ม `## รอบแก้ตามผล QA — 2026-09-09` |
| 2026-09-09 | `qa-engineer` | เพิ่ม `## Verify round — 2026-09-09 (FULL)` ผล **⚠️ Partial** · ย้ายรอบ verify 2026-09-08 ลง `review/phase-1.md` แบบ verbatim · เปิด Open Issue #10-#14 · แก้สถานะ #5 (จาก "ครึ่งหนึ่งปิด" กลับเป็น "ยังเปิด" เพราะด่านกลไกทั้งชุดยัง FAIL ที่ `test`), #6 (ยืนยันปิด พร้อมชี้ว่าตัวแทนมีช่องโหว่ของตัวเอง), #8 (แก้เลขบรรทัดและจำนวน warning ให้ตรงกับ lint จริง) · เติม Unverified Behaviour ข้อ 7-10 · เติม Knowledge sync แถว 5-7 รวม 🔒 Security gate |