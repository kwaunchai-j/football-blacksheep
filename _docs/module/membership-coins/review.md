# review.md — membership-coins

**โมดูล**: `membership-coins` — สมาชิก Google OAuth + กระเป๋าเหรียญ + guest mode + โฆษณาแลกรางวัล
**Workspace**: DEV (`C:\football-blacksheep`) · three-repo mode
**รอบล่าสุด**: 2026-09-09 (แก้ตามผล QA) · verify mode: **FULL** · ผลรอบ QA: **⚠️ Partial** → ข้อที่ QA สั่งแก้แก้แล้ว **รอ QA ตรวจซ้ำ**
**ผลรอบ QA ก่อนแก้**: **⚠️ Partial** — ดู [Verify round — 2026-09-09](#verify-round--2026-09-09-full)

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
| 8 | Minor | `react-hooks/set-state-in-effect` เตือน 4 จุด (`CountdownRing.jsx:11`, `RewardedAdModal.jsx:41,68`, `HomeScreen.jsx:117`) + `react-refresh/only-export-components` อีก 2 จุด (`GameContext.jsx:789,795`) รวม 6 warning | `client/src/`, `eslint.config.js` | เปิด (**แก้ตัวเลข 2026-09-09 โดย QA**: เดิมเขียน `CountdownRing.jsx:10` ซึ่งเลื่อนเป็นบรรทัด 11 หลังการแก้ในรอบเดียวกัน และเดิมนับไว้ 4 จุดทั้งที่ lint รายงาน 6) |
| 9 | Minor | `paymentLimiter` ยังไม่ถูกใช้ — ต้องผูกเข้ากับ route ชำระเงินตอนทำ Omise ไม่งั้นจะกลายเป็นโค้ดตายอีกตัว | `server/src/api/middlewares/rateLimiters.js` | เปิด (ผูกกับงาน Omise) |
| 10 | Important | **ด่าน `typecheck` ครอบไฟล์ฝั่ง client เป็นศูนย์ไฟล์** — `include` ใช้ `client/src/**/*.{js,jsx}` แต่ glob ของ `include` ใน tsconfig **ไม่รองรับ brace expansion** จึงไม่ match อะไรเลย `tsc --listFiles` เห็นจากฝั่ง client แค่ `client/vite.config.js` ไฟล์เดียว · ลองครอบจริงแล้วมี error ซ่อนอยู่ 10 ข้อ | `tsconfig.json` (บรรทัด `include`) | **ปิด (2026-09-09)** — แยก glob เป็น `client/src/**/*.js` / `*.jsx` / `*.d.ts` ยืนยันด้วย `tsc --listFiles` ว่าเห็นไฟล์ใน `client/src` 20 ไฟล์ (เดิม 0) · error ที่ซ่อนอยู่ 10 ข้อแก้หมดแล้ว |
| 11 | Important 🔒 Security gate | **เพดานต่อ IP บน socket หลบได้ทั้งหมดบน IPv6** — `clientIp()` คืนที่อยู่ดิบ ไม่ได้ย่อเป็น /64 ผู้ใช้ที่ได้ prefix /64 (ปกติของ IPv6 ทั่วไป) สลับที่อยู่ต้นทางได้ไม่จำกัด → `createRoom` 10/นาที และ `joinRoom` 60/นาที ไร้ผล · `roomCreateLimiter` ที่ถูกลบไปเคยใช้ `ipKeyGenerator` จัดการเรื่องนี้ พร้อมคอมเมนต์เตือนว่า "อย่าเขียน req.ip เองตรงๆ" | `server/src/realtime/rateLimit.js#clientKey` | **Fix-claimed (2026-09-09)** — `clientKey()` ย่อผ่าน `ipKeyGenerator` ของ express-rate-limit (ฟังก์ชันเดียวกับที่ limiter ฝั่ง HTTP ใช้) IPv6 ถูกย่อเป็น /56, IPv4 และ IPv4-mapped คงเดิม · มีเทสต์กันถอยหลังใน `tests/socket-ratelimit-extra.test.js` [G] · **ยังต้องให้ agent `security` เป็นคนปิด** เกี่ยวโดยตรงกับ `security.md` #5 |
| 12 | Minor | **`leaveRoom` ถูกด่านความถี่ทิ้งเมื่อโควตาต่อการเชื่อมต่อเต็ม (120/นาที)** — พิสูจน์แล้วว่า server ไม่เคยเห็น event ผลตามมา: `guestPassRestored` ไม่ยิง → guest ที่จ่ายด้วยการดูโฆษณาเสียบัตรผ่านฟรี และผู้เล่นค้างในห้องฝั่ง server ทั้งที่ UI ออกไปแล้ว (`disconnect` เก็บกวาดให้ทีหลังจึงไม่ค้างถาวร) · เกมจริงยิงแค่ 3-4 event/คน/รอบ โอกาสชนเพดานจึงต่ำมาก | `server/src/realtime/rateLimit.js`, `server/src/realtime/handlers/roomHandlers.js#LEAVE_ROOM` | **ปิด (2026-09-09)** — `leaveRoom` ได้ถังของตัวเอง (`PER_SOCKET_EVENT_RULES`, 60/นาทีต่อการเชื่อมต่อ) การยิง event อื่นรัวๆ เบียดจนไม่เหลือโควตาไม่ได้อีก · เทสต์ [C] กลับด้านมายืนยันพฤติกรรมใหม่แล้ว |
| 13 | Minor | **`socket.use` ทิ้ง packet โดยไม่เรียก `next` → ack/callback ของ packet นั้นไม่ถูกเรียกเลย** (พิสูจน์แล้ว) วันนี้ยังไม่กระทบเพราะ client ไม่ได้ใช้ ack สักจุด แต่เป็นกับดักของโค้ดที่จะเขียนต่อ | `server/src/realtime/rateLimit.js` | **ปิด (2026-09-09)** — บันทึกไว้เหนือ `socket.use` ตรงๆ ว่าถ้ามี event ที่ใช้ ack ต้องเรียก callback ตัวสุดท้ายของ args ด้วย error ที่จุดนั้น ไม่งั้น client ค้าง · เทสต์ [E] ยังยืนยันพฤติกรรมปัจจุบันไว้ |
| 15 | Blocker (dev + production) | **`Cross-Origin-Opener-Policy: same-origin` (ค่า default ของ helmet) ทำให้ล็อกอิน Google ค้างเป็นหน้าขาวถาวร** — Google ส่ง id_token กลับด้วย `window.opener.postMessage` แต่ COOP ตัดสาย opener ของ popup ข้ามโดเมนทิ้ง | `server/src/app.js` | **ปิด (2026-09-10)** — ตั้งเป็น `same-origin-allow-popups` ยืนยันด้วย `curl -I` แล้ว + ตรึงด้วย `tests/security-headers.test.js` ดู [รอบแก้ COOP](#รอบแก้-coop--2026-09-10-dev-ยังไม่ใช่รอบ-qa) · **แต่ยังไม่มีใครล็อกอินสำเร็จจริงหลังแก้** |
| 14 | Minor | **`.env.example` ถูกแก้ในรอบ 2026-09-09 แบบไม่มีใครบันทึก**: URL ของ Google Cloud console ถูกลบออกจากคอมเมนต์ เหลือ `# สร้างที่ — ใช้ตัวเดียวกัน…` ที่ไม่ชี้ไปไหน ทั้งที่เป็นทางเดียวที่บอกผู้ใช้ว่าจะไปสร้าง OAuth client ที่ไหน (Open Issue #3 รออยู่) | `.env.example:11` | **ปิด (2026-09-09)** — ผู้ใช้คืนค่า URL เองแล้ว ตรวจกับไฟล์จริง: บรรทัด 11 มี `https://console.cloud.google.com/apis/credentials` ครบ และ `git diff` สะอาด · หมายเหตุ: **ไม่ใช่การแก้ของรอบ DEV/QA**: `git diff` ยืนยันว่าเป็นการแก้ใน working tree จากนอกไปป์ไลน์ (HEAD ยังมี URL ครบ) จึงไม่แตะให้เพราะอาจตั้งใจ · กู้ค่าเดิมได้จาก HEAD — **เป็นการตัดสินใจของผู้ใช้ และเป็นคำสั่ง git ที่ผู้ใช้ต้องรันเอง** |

---

## งานรอบ DEV — 2026-09-09 (ยังไม่ใช่รอบ QA)

รอบนี้เป็นงานวิศวกรรม ไม่ใช่รอบ verify — **ไม่มี verdict ของ QA** ในส่วนนี้ สิ่งที่ทำคือปิด Open Issue
ที่ไม่ต้องรอการตัดสินใจของผู้ใช้ (ทั้งหมดคือ #5 ครึ่งหนึ่ง และ #6) ตามลำดับความสำคัญที่ตกลงกันไว้

### 1. ด่าน `lint` / `typecheck` มีอยู่จริงแล้ว (Open Issue #5 ครึ่งแรก)
`.agent-team/config.yaml` ประกาศสองคำสั่งนี้เป็นด่านกลไกของ QA มาตลอดโดยที่ `package.json` ไม่มีมันอยู่จริง
ตอนนี้มีแล้วและรันผ่านทั้งคู่:

| ด่าน | ผล |
|---|---|
| `npm run lint` (eslint 10, flat config ที่ `eslint.config.js`) | **ผ่าน** — 0 error / 6 warning |
| `npm run typecheck` (tsc 7 `--noEmit`, `checkJs` ที่ `tsconfig.json`) | **ผ่าน** — 0 error |

- `eslint.config.js` แยกกฎสองชุด: server เป็น CommonJS + Node globals, client เป็น ESM + JSX + react-hooks
  · `no-console` เป็น error ทุกที่ ยกเว้น `shared/logger.js` ซึ่งเป็นที่เดียวที่ควรเรียก console
- `tsconfig.json` ตั้ง `strict: false` โดยตั้งใจ — เปิด strict บนโค้ด JS ล้วนจะได้ error หลักพันจาก implicit any
  ที่ไม่ใช่บั๊ก ด่านที่พ่น noise จนไม่มีใครอ่านคือด่านที่ตายแล้ว
- ตอนตั้งด่านครั้งแรกมี error 50 + 11 จุด แก้ลงศูนย์ด้วยการเติม JSDoc ที่ต้นเหตุ ไม่ใช่การปิดกฎ:
  `db/pool.js` (overload ของ pg ทำให้ `rows[0].column` error ทั้งโปรเจกต์ — จุดเดียวแก้ได้ 35 จุด),
  `rateLimiters.js#createLimiter` (`keyGenerator` เป็น optional), payload ของ socket ใน `roomHandlers`/`whoamiHandlers`,
  `errors.js#InsufficientCoinsError`, `index.js` (`new Promise` ที่ resolve ไม่รับ argument), `app.js` (ชนิดของ helmet)
- แก้จริง 2 จุดที่เป็นของเสียจริง: `GameContext.jsx` มี `eslint-disable` ที่ไม่มี error ให้ปิดแล้ว (ลบทิ้ง)
  และ `CountdownRing.jsx` เรียก `Date.now()` ระหว่าง render (ย้ายเข้า lazy initializer ของ `useState`)
- warning ที่เหลือ 6 จุดถูกบันทึกเป็น Open Issue #8 ไม่ได้ซ่อนไว้

**ยังไม่ปิดทั้งข้อ**: ชุดทดสอบอัตโนมัติยังไม่มี — สองด่านนี้บอกได้แค่ว่าโค้ดถูกไวยากรณ์/ชนิด ไม่ได้บอกว่าคำตอบถูก

### 2. ช่องทาง socket มีเพดานความถี่แล้ว (Open Issue #6 · `security.md` #5)
เพิ่ม `server/src/realtime/rateLimit.js` เป็น middleware ของ socket (`socket.use`) ลงทะเบียนก่อน handler ทุกตัว
ใน `realtime/index.js` — จงใจไม่ใช้ `next(err)` เพราะ socket.io จะแปลงเป็น reserved event `error`
ซึ่งถ้าไม่มีใครรับจะทำให้ process ล้ม จึงทิ้ง packet ที่เกินโควตาแล้วตอบ `gameError` กลับไปให้คนยิงคนเดียว

| ขอบเขต | เพดาน | นับตาม |
|---|---|---|
| `createRoom` | 10 ครั้ง/นาที | IP (เปิด socket ใหม่หนีไม่ได้) |
| `joinRoom`, `rejoinRoom` | 60 ครั้ง/นาที | IP |
| event ที่เหลือทั้งหมด (ใบ้/โหวต/ตอบ/กดพร้อม) | 120 ครั้ง/นาที | ต่อหนึ่งการเชื่อมต่อ — เพื่อนที่อยู่ WiFi เดียวกันไม่กินโควตากัน |

`roomCreateLimiter` ฝั่ง HTTP ถูกลบทิ้ง (ครอบ socket ไม่ได้ตั้งแต่แรก) · การอ่าน IP เลียนวิธีที่ express
คำนวณ `req.ip` ตาม `TRUST_PROXY` เพราะ socket.io ไม่มี `req.ip` ให้ใช้ — **ตั้ง `TRUST_PROXY` ผิดตอน deploy
ยังทำให้ด่านนี้เพี้ยนได้เหมือนเดิม** (ดู `security.md` #2)

**หลักฐาน — รัน server จริง + socket.io-client จริง (7/7 ผ่าน)** สคริปต์อยู่ใน scratchpad ของ session:
createRoom 10 ครั้งแรกถึง handler จริง ครั้งที่ 11-14 ถูกปัด · เปิดการเชื่อมต่อใหม่จาก IP เดิมยังชนเพดานเดิม ·
event อื่นไม่ถูกเหมารวมกับโควตาของ createRoom · เพดานรวมต่อการเชื่อมต่อ 120 ครั้งแล้วปัด ·
อีกการเชื่อมต่อหนึ่งยังมีโควตาของตัวเองเต็ม

### 3. ตรวจซ้ำกับของจริง
`.env` ปัจจุบัน `ADMIN_KEY` 32 ตัว `JWT_SECRET` 48 ตัว → Open Issue #2 ปิดไปตั้งแต่ 2026-09-08 แล้ว
แต่ตารางยังเขียนว่า "เปิด" อยู่ (แก้แล้วในรอบนี้) · `GOOGLE_CLIENT_ID` ยังว่างจริง → #3 ยังเปิด

### Deterministic sweep ของรอบนี้
| ด่าน | ผล |
|---|---|
| `npm run lint` | ผ่าน (0 error / 6 warning) |
| `npm run typecheck` | ผ่าน (0 error) |
| `npm run build` (vite) | ผ่าน — ยังเตือนเรื่องขนาด chunk ตาม Open Issue #7 |
| โหลดโมดูล server ทั้งกราฟ (`createApp()` + `realtime`) | ผ่าน |
| เทสต์เพดานความถี่บน socket | 7/7 ผ่าน |
| ชุดทดสอบอัตโนมัติ | ยังไม่มีในโปรเจกต์ |

**สิ่งที่รอบนี้ไม่ได้ทำ**: ไม่ได้รันเทสต์ E2E สองชุดของรอบ 2026-09-08 ซ้ำ (ต้องมี Postgres) — งานรอบนี้
ไม่ได้แตะตรรกะเหรียญ/ตั๋ว/บัตรผ่าน แต่**แตะทางเข้าของทุก event บน socket** จึงควรให้รอบ QA ถัดไปรันซ้ำ

## Verify round — 2026-09-09 (FULL)

**ผู้ตรวจ**: `qa-engineer` · workspace DEV (`C:\football-blacksheep`) · three-repo mode
**โหมด**: FULL ในขอบเขต 6 ข้อที่ได้รับมอบ — ทุกข้อถูกยืนยันกับโค้ดจริงและการรันจริง ไม่มีข้อไหนรับรายงานของ DEV มาโดยไม่ตรวจ

### สิ่งที่ตรวจในรอบนี้
งานรอบ DEV 2026-09-09 ที่ยังไม่ commit (working tree: แก้ 15 ไฟล์ + ไฟล์ใหม่ 3 ไฟล์ — `eslint.config.js`,
`tsconfig.json`, `server/src/realtime/rateLimit.js`):

1. ด่าน `npm run lint` / `npm run typecheck` ที่เพิ่งถูกทำให้มีอยู่จริง
2. เพดานความถี่บน socket (`realtime/rateLimit.js` + การต่อสายใน `realtime/index.js`)
3. การลบ `roomCreateLimiter` ออกจาก `api/middlewares/rateLimiters.js`
4. JSDoc 7 ไฟล์ที่เติมเพื่อให้ typecheck ผ่าน — **ต้องไม่เปลี่ยนพฤติกรรม runtime และต้องไม่กลบ error จริง**
5. โค้ดฝั่ง client 2 จุด (`GameContext.jsx`, `components/CountdownRing.jsx`)
6. ความถูกต้องของการอัปเดตเอกสาร `review.md` / `security.md` เอง

### เทียบกับอะไร
Knowledge repo (`C:\football-blacksheep-knowledge\_docs`) **ยังว่างเปล่าจริง** (ตรวจเองแล้ว — Open Issue #4)
จึงไม่มี `requirement.md`/`design.md`/`plan.md`/`test-plan.md` ให้เทียบ เกณฑ์ที่ใช้คือ:

- **5 กติกาที่ผู้ใช้ยืนยัน** ในตาราง "เทียบกับอะไร" ของรอบ 2026-09-08 → [`review/phase-1.md`](review/phase-1.md)
  งานรอบนี้ไม่ได้แก้กติกาข้อไหน แต่**แทรกตัวเองไว้หน้าทางเข้าของทุก event บน socket** จึงต้องพิสูจน์ว่ากติกาทั้ง 5
  ยังเป็นจริงอยู่ — รันซ้ำแล้ว ผ่านทั้งหมด (ดูหลักฐานข้อ 6)
- `.agent-team/config.yaml` `stack.commands` สำหรับด่านกลไก
- `security.md` #2 และ #5 สำหรับข้ออ้างเรื่อง `TRUST_PROXY` และเพดานความถี่

### Deterministic sweep — โปรเจกต์ไม่ได้ตั้ง `deterministic_gate` ไว้ QA จึงรันเองทั้งชุด
ผลดิบทุกข้อ รันจาก `C:\football-blacksheep` เมื่อ 2026-09-09:

| ด่าน | ผลจริง |
|---|---|
| `npm run lint` | **ผ่าน** exit 0 — `6 problems (0 errors, 6 warnings)` · warning อยู่ที่ `GameContext.jsx:789,795` (react-refresh), `CountdownRing.jsx:11`, `RewardedAdModal.jsx:41,68`, `HomeScreen.jsx:117` (set-state-in-effect) |
| `npm run typecheck` | **exit 0, 0 error** — แต่ `tsc --listFiles` เผยว่าครอบ 72 ไฟล์ และ **ไม่มีไฟล์ใน `client/src/` เลยสักไฟล์** ดู Open Issue #10 |
| `npm run build` (vite 8) | **ผ่าน** — `dist/assets/index-mTZYTPwf.js 1,151.99 kB (gzip 359.62 kB)` เตือนขนาด chunk ตาม Open Issue #7 |
| โหลดโมดูล server ทั้งกราฟ (`createApp()` + `require('./server/src/realtime')`) | **ผ่าน** |
| `node --check` ไฟล์ที่แก้/เพิ่มทั้ง 10 ไฟล์ (รวม `eslint.config.js`) | **ผ่านทุกไฟล์** |
| เทสต์เพดานความถี่บน socket — สคริปต์เดิม | **7/7 ผ่าน** |
| เทสต์เพดานความถี่บน socket — **ชุดที่ QA เขียนเพิ่ม** (8 กลุ่มเคส) | **17/17 ผ่าน** |
| regression เหรียญ/ตั๋ว/บัตรผ่าน/เกมเต็มรอบ กับ Postgres 17 จริง | **39/39 ผ่าน** |
| บูต `server/src/index.js` ของจริง + เส้นทางปิดเซิร์ฟเวอร์ | **ผ่าน** — เสิร์ฟ `/api/ads/config` ได้ 200, ปิดแล้ว exit code 0 |
| `node .claude/scripts/check-status-sync.js` | ผ่าน (ยังไม่มี `_docs/status.md`) |
| `node .claude/scripts/check-schema-contract.js` | ผ่านแบบ no-op — โปรเจกต์ไม่มี `schema.prisma` (ใช้ SQL migration ที่ `server/src/db/migrations`) จึง**ไม่มีการเทียบ schema กับ design ในรอบนี้** |
| `node .claude/scripts/static-analysis-gate.js` | **FAIL รวม** — `lint`/`typecheck`/`build`/`security_scan`/`dependency_scan` ok, `format` skip, **`test` FAIL: `Missing script: "test"`** |

> ด่านสุดท้ายสำคัญ: ด่านกลไกของโปรเจกต์เองยัง **ไม่ผ่านทั้งชุด** เพราะ `.agent-team/config.yaml` ประกาศ
> `test: npm test` ไว้แต่ไม่มีสคริปต์ — นี่คือเหตุผลที่ Open Issue #5 ถูกแก้กลับเป็น "ยังเปิด"

### หลักฐาน

**1. ด่าน lint/typecheck (ขอบเขตข้อ 1)** — `lint` เป็นด่านจริง ไม่ใช่ด่านหลอก: `eslint.config.js` เปิด
`js.configs.recommended` + `react-hooks` v7 recommended ทั้งชุด (`rules-of-hooks`, `purity`, `immutability`,
`refs`, `static-components`, `preserve-manual-memoization` เป็น **error** ทั้งหมด) และ `no-console: error`
ฝั่ง server โดยยกเว้นเฉพาะ `shared/logger.js` — ตรวจแล้วว่ากฎเหล่านี้เปิดจริง ไม่ได้ถูกปิดเงียบๆ เพื่อให้ผ่าน
`react-hooks/exhaustive-deps` ก็เปิดอยู่ (warn) จึงยืนยันได้ว่า eslint-disable ที่ถูกลบใน `GameContext.jsx`
"ไม่มี error ให้ปิด" จริง ไม่ใช่เพราะกฎไม่ทำงาน · **แต่ `typecheck` ครอบไม่ครบ — ดู Open Issue #10**

**2. เพดานความถี่บน socket (ขอบเขตข้อ 2)** — อ่านสคริปต์เดิม 7 เคสก่อนแล้วยืนยันว่ามันทดสอบสิ่งที่อ้างจริง
จากนั้นเขียนชุดใหม่เติมเคสที่ขาด รันกับ server จริง + socket.io-client จริง **17/17 ผ่าน**:

| เคสที่เติม | ผล |
|---|---|
| หน้าต่างเวลาหมดแล้วยิงใหม่ได้จริง (ทั้งระดับ integration และระดับ `consume()`) | ผ่าน — ตัวนับเริ่มหนึ่งใหม่ ไม่สะสมข้ามหน้าต่าง |
| **`disconnect` ถูก middleware กินไหม** | **ไม่ถูกกิน** — ดันโควตาต่อการเชื่อมต่อจนเต็ม (ยืนยันว่าเต็มจริงก่อน) แล้วตัดการเชื่อมต่อ handler ฝั่ง server ยังทำงาน → ผู้เล่นออกจากห้องได้เสมอ **บั๊กที่กลัวไว้ไม่มีจริง** |
| `leaveRoom` ตอนโควตาเต็ม | **ถูกทิ้ง server ไม่เคยเห็น** → Open Issue #12 |
| event ที่ไม่มี handler รองรับ | ถูกนับโควตาและถูกปัดเมื่อเกิน ไม่ทำให้ process ล้ม |
| ack/callback เมื่อ packet ถูกทิ้ง | **ไม่ถูกเรียกเลย ค้างจน timeout เอง** → Open Issue #13 |
| ถังของแต่ละ event แยกกันจริง | ผ่าน — `createRoom` เต็มแล้ว `joinRoom` ยังยิงได้ |
| `clientIp()` เทียบพฤติกรรม `req.ip` ของ express | ผ่านทั้ง 4 ค่า hops (0/1/2/เกินความยาวจริง) — เลียนแบบถูกต้อง และ `env.trustProxy` เป็น integer เสมอ (`parseInteger`) จึงไม่เพี้ยนจากค่า string เช่น `true` |
| IPv6 | **ไม่ผ่านเชิงคุณภาพ** — `clientIp()` คืนที่อยู่ดิบ ที่อยู่คนละตัวใน /64 เดียวกันได้คนละโควตา → Open Issue #11 |

**3. การลบ `roomCreateLimiter` (ขอบเขตข้อ 3)** — `grep` ทั้ง `server/` และ `client/` ไม่เหลือ reference
นอกจากคอมเมนต์ 2 บรรทัดที่อธิบายว่าย้ายไปไหน · `ipKeyGenerator` ถูกถอดออกจาก import ด้วยและไม่ถูกใช้ที่อื่น
(ซึ่งเป็นต้นเหตุของ Open Issue #11) · `paymentLimiter` ยังถูก export แต่ไม่ถูกใช้ → Open Issue #9 ยังเปิดถูกต้อง

**4. JSDoc 7 ไฟล์ (ขอบเขตข้อ 4 — ประเด็นหลักของรอบนี้)** — ตรวจทีละจุดว่า**ไม่เปลี่ยนพฤติกรรม runtime**:
เกือบทั้งหมดเป็นคอมเมนต์ล้วน ยกเว้นสองแบบที่แตะ AST จริง คือ `roomHandlers`/`whoamiHandlers` ที่เขียน
`= /** @type {…} */ ({})` (ค่า default ยังเป็น `{}` เหมือนเดิม) และ `index.js` ที่ห่อ `new Promise(...)`
ด้วย cast expression (ยังเป็น Promise ตัวเดิม) พิสูจน์ด้วย `node --check` + โหลดโมดูลทั้งกราฟ + **regression 39/39
ที่วิ่งผ่าน handler เหล่านี้จริง** และ **รัน `server/src/index.js` ของจริง**: บูตติด เสิร์ฟ `/api/ads/config` ได้ 200
และเส้นทางปิดเซิร์ฟเวอร์ (จุดที่แก้ใน `index.js`) ทำงานครบ — log `ได้รับสัญญาณ SIGTERM…` แล้ว exit code 0
(บน Windows ต้องยิง listener ตรงๆ เพราะ `kill -TERM` เป็น TerminateProcess ที่ handler ไม่เคยได้ทำงาน)

**ไม่กลบ error จริงหรือไม่**: จุดเดียวที่ปิดการตรวจชนิดจริงๆ คือ `/** @type {any} */` บน `helmet` ใน `app.js`
ซึ่งจำกัดอยู่ที่ binding เดียวและมีเหตุผลเขียนกำกับไว้ (declaration ของ helmet เป็น ESM ทำให้ tsc มองว่า
`require()` ได้ namespace ที่เรียกไม่ได้) — ยอมรับได้ · ที่เหลือเป็นการ**เติม**ข้อมูลชนิด ไม่ใช่การปิดกฎ
โดยเฉพาะ `db/pool.js` ที่แก้ที่ต้นเหตุจุดเดียวแทนการปิด error 35 จุดปลายทาง

**5. โค้ดฝั่ง client (ขอบเขตข้อ 5)** — `CountdownRing.jsx` ย้าย `Date.now()` เข้า lazy initializer:
ค่าสถานะเริ่มต้นเหมือนเดิมทุกกรณี (React ใช้ค่าจาก render แรกอยู่แล้ว) เปลี่ยนแค่ว่าไม่คำนวณทิ้งทุก render
— **semantics เดิม** · `GameContext.jsx` ลบ `eslint-disable-next-line react-hooks/exhaustive-deps` ที่ไม่มีผล
(ยืนยันแล้วว่ากฎเปิดอยู่จริงและไม่ report จุดนั้น) callback ยังมี deps `[]` เท่าเดิม ไม่กระทบ runtime
· `npm run build` ผ่าน และขนาด bundle เท่าเดิมกับรอบ 2026-09-08 เป๊ะ (1,151.99 kB) = ไม่มีอะไรหลุดเข้ามา

**6. regression เส้นเหรียญ/ตั๋ว/บัตรผ่าน กับ Postgres 17 จริง (39/39)** — งานรอบนี้แตะทางเข้าของ **ทุก** event
บน socket จึงต้องพิสูจน์ว่าเส้นเกมทั้งหมดไม่พัง รันกับ server จริง + DB จริง แล้วลบข้อมูลทดสอบออกหมด
(ยืนยันยอดตารางหลังรันแล้ว): โบนัสสมัคร 3 + บรรทัด `signup_bonus` · สร้างห้องหักเหรียญ 3 + บรรทัด `room_create`
ติดลบ + `coinBalance` ที่ส่งกลับถูกต้อง · เหรียญไม่พอถูกปฏิเสธ · guest ไม่มีบัตรผ่านสร้างห้องไม่ได้ ·
ตั๋ว guest: กดก่อนครบเวลาไม่ได้ / ครบเวลาได้บัตรผ่าน / ใช้ตั๋วซ้ำไม่ได้ / ตั๋วปลอมไม่ได้ / สมาชิกยิงทางของ guest ถูกปฏิเสธ ·
guest ใช้บัตรผ่านสร้างห้องได้ (`coinBalance` = `null`) · **ทิ้งห้องก่อนเริ่มเกมได้บัตรผ่านใบใหม่คืนและใช้ได้จริง
ส่วนใบเดิมใช้ซ้ำไม่ได้** · สมาชิกดูโฆษณาได้เหรียญ + บรรทัด `ad_reward` + ใช้ตั๋วซ้ำไม่ได้ + ไม่ล็อกอินได้ 401 ·
`/api/wallet` ตรงกับ DB และกัน anonymous · **เล่นแกะดำครบรอบ 3 คน** (แจกคำสองแบบ → ใบ้ครบ →
`cluePhaseComplete` → โหวต → `roundResult`) · record ของ guest ถูกลบจริงตอนออก ส่วนแถวของสมาชิกยังอยู่ `is_guest = false`

> **ตัวเลขที่ได้จากการวัดจริง**: เกมเต็มรอบผู้เล่นยิงแค่ **3-4 event ต่อคน** เทียบกับเพดาน 120/นาที
> → เพดานที่ตั้งไว้ไม่แตะผู้เล่นปกติเลย ซึ่งยืนยันสมมติฐานในคอมเมนต์ของ `rateLimit.js` ว่าจริง

**7. ความถูกต้องของเอกสาร (ขอบเขตข้อ 6)** — ตรวจสถานะ Open Issue ทุกข้อกับของจริงเอง:
`#1` เปิดถูกต้อง (`requireProvider()` ยังโยน 503 ให้ `gam`) · `#2` ปิดถูกต้อง (อ่าน `.env` เอง: `ADMIN_KEY` 32 ตัว,
`JWT_SECRET` 48 ตัว) · `#3` เปิดถูกต้อง (`GOOGLE_CLIENT_ID` ยาว 0) · `#4` เปิดถูกต้อง (Knowledge `_docs` ว่างจริง) ·
`#7` เปิดถูกต้อง (1,151.99 kB) · `#9` เปิดถูกต้อง · **`#5`, `#6`, `#8` ต้องแก้ — ดูรายละเอียดในตาราง Open Issues**

### บั๊ก/ปัญหาที่ QA เจอเองในรอบนี้
เรียงตามความรุนแรง — ไม่มีข้อไหนถึงระดับ Critical และ**ไม่มีข้อไหนเป็นการถดถอยของฟังก์ชันที่ผู้ใช้เห็น**:

1. **Open Issue #10 (Important)** — `tsconfig.json` `include` ใช้ brace expansion ที่ tsconfig ไม่รองรับ
   → ด่าน typecheck ครอบ `client/src/` **ศูนย์ไฟล์** ทั้งที่เอกสารรอบ DEV เสนอว่าเป็นด่านของทั้งโปรเจกต์
   (การแก้ฝั่ง client ในรอบเดียวกันจึงไม่เคยผ่าน typecheck เลยสักครั้ง) ลองครอบจริงพบ error ซ่อน 10 ข้อ
   ส่วนใหญ่เป็น noise ของ JS ล้วน (import ไฟล์ CSS, prop ที่ inference มองว่าบังคับ, `window.google`, ชนิดของ antd)
   — ไม่ใช่บั๊ก runtime แต่ต้องตัดสินใจว่าจะจัดการอย่างไรก่อนเรียกด่านนี้ว่าครบ
2. **Open Issue #11 (Important · 🔒 security)** — เพดานต่อ IP หลบได้ทั้งหมดบน IPv6 เพราะไม่ย่อเป็น /64
   ตัวที่ถูกลบทิ้ง (`roomCreateLimiter`) เคยจัดการเรื่องนี้ไว้แล้วพร้อมคอมเมนต์เตือนว่าอย่าเขียน IP เอง
   — **ปิดข้อนี้ได้เฉพาะ agent `security` เท่านั้น** QA ปิด finding ของ security ไม่ได้
3. **Open Issue #12 (Minor)** — `leaveRoom` ถูกทิ้งเมื่อโควตาเต็ม ทำให้ guest เสียบัตรผ่านที่แลกมาด้วยการดูโฆษณา
4. **Open Issue #13 (Minor)** — ack/callback ค้างเมื่อ packet ถูกทิ้ง (ยังไม่มีผู้เรียกใช้จริง เป็นกับดักของโค้ดในอนาคต)
5. **Open Issue #14 (Minor)** — `.env.example` ถูกลบ URL ของ Google Cloud console ออกจากคอมเมนต์แบบไม่มีใครบันทึก
6. **เอกสารคลาดเคลื่อน 3 จุด** — สถานะ "ครึ่งหนึ่งปิด" ของ #5 เกินจริง (ด่านกลไกทั้งชุดยัง FAIL ที่ `test`),
   `#8` อ้าง `CountdownRing.jsx:10` ทั้งที่เลื่อนเป็นบรรทัด 11 จากการแก้ในรอบเดียวกัน, และ `#8` นับ 4 warning
   ทั้งที่ lint รายงาน 6 (อีก 2 คือ `react-refresh` ที่ไม่ถูกบันทึกไว้ที่ไหนเลย) — แก้ทั้งสามจุดแล้วในรอบนี้

### สิ่งที่รอบนี้ยังไม่ได้ยืนยัน
- **ไม่มี `schema.prisma` ในโปรเจกต์** จึงไม่มีการเทียบ Data Model กับ `design.md` (ยังไม่มี `design.md` อยู่ดี — Open Issue #4)
- ทุกข้อใน `## Unverified Behaviour` ด้านล่างยังไม่ถูกแตะในรอบนี้
- `security.md` #1/#2/#5 ยังเป็น **Fix-claimed** — QA ยืนยันได้แค่ว่าโค้ดทำตามที่อ้าง **ปิด finding ไม่ได้**

### Review Outcome
**Status:** ⚠️ Partial (FULL)

งานหลักของรอบทำได้ตามที่อ้างและพิสูจน์ได้ด้วยการรันจริง: เพดานความถี่บน socket ทำงานถูกต้อง
ไม่กิน `disconnect` ไม่ทำให้เส้นเหรียญ/ตั๋ว/บัตรผ่าน/เกมพัง (39/39) และ JSDoc ทั้งชุดไม่เปลี่ยนพฤติกรรม runtime
ที่ทำให้ไม่ผ่านเต็มคือ **ด่านที่เพิ่งตั้งยังไม่เป็นด่านจริงทั้งใบ** (#10 typecheck ครอบ client ศูนย์ไฟล์ และ
#5 `npm test` ไม่มี ทำให้ด่านกลไกของโปรเจกต์ FAIL) กับ **ตัวควบคุมใหม่มีช่องหลบที่ของเดิมเคยปิดไว้แล้ว** (#11 IPv6)

**ต้องให้คนตัดสิน** ว่าจะรับสภาพนี้ ส่งกลับให้แก้ #10/#11 ก่อน หรือปรับขอบเขต — QA ไม่เดินต่อเอง

**การส่งต่อ**: #10, #12, #13, #14 → `backend-engineer`/`frontend-engineer` · #11 → `security` (เปิด finding
`security.md` #5 ต่อ ห้ามให้ใครนอกจาก `security` ปิด) · #4 → `business-analyst`/`system-analyst` ผ่าน Knowledge sync

---

---

## รอบแก้ตามผล QA — 2026-09-09 (DEV, ยังไม่ใช่รอบ QA)

แก้ตามข้อที่ QA เปิดไว้ในรอบเดียวกัน ทำครบทุกข้อที่ทำได้โดยไม่ต้องรอการตัดสินใจของผู้ใช้
(#10, #11, #12, #13 และส่วนที่เหลือของ #5) — **ยังไม่มี QA มาตรวจซ้ำ ผลรอบนี้จึงยังไม่นับเป็น verdict**

### #10 — ด่าน typecheck เคยครอบ client เป็นศูนย์ไฟล์
`include` แยกเป็น `client/src/**/*.js`, `*.jsx`, `*.d.ts` · ยืนยันด้วย `tsc --listFiles`: เดิม 0 ไฟล์ → ตอนนี้ 20 ไฟล์
error 10 ข้อที่ซ่อนอยู่แก้หมด **โดยไม่ปิดกฎสักข้อ**:

| error | แก้อย่างไร |
|---|---|
| `window.google` ไม่มีในชนิดของ Window (3 จุดใน `auth.js`) | เพิ่ม `client/src/global.d.ts` ประกาศ `google?: any` เป็น optional เพื่อให้ `window.google?.` ยังต้องเช็คก่อนใช้เหมือนเดิม |
| import `.css` แบบ side effect (2 จุดใน `main.jsx`) | `declare module '*.css'` ในไฟล์เดียวกัน |
| `label` ของ `CountdownRing` ถูกมองว่าบังคับ (3 จอ) | ให้ default `label = null` — ตรงกับความจริงที่ 3 ใน 4 จุดไม่ส่งมา และ render เช็ค `label &&` อยู่แล้ว |
| `align: 'center'` ไม่เข้ากับ `AlignType` ของ antd | ผูกชนิดให้ `COLUMNS` ทั้งก้อนด้วย `TableProps['columns']` |

### #11 🔒 — เพดานต่อ IP หลบได้บน IPv6
`clientIp` เดิมถูกแยกเป็น `rawClientIp()` (คำนวณ IP ตาม `TRUST_PROXY` เหมือนเดิม) กับ `clientKey()` ที่ย่อ
ที่อยู่ผ่าน `ipKeyGenerator` ของ express-rate-limit — **ฟังก์ชันเดียวกับที่โค้ดเดิมเคยใช้ก่อนถูกลบทิ้ง**
IPv6 → `/56`, IPv4 และ IPv4-mapped (`::ffff:x.x.x.x`) คงเดิม ยืนยันแล้วว่าคนละที่อยู่ในพรีฟิกซ์เดียวกันได้ key เดียวกัน
**ยังเป็น Fix-claimed** — agent `security` เท่านั้นที่ปิด finding นี้ได้

### #12 — `leaveRoom` ถูกถังรวมเบียดจนหาย
เพิ่ม `PER_SOCKET_EVENT_RULES`: `leaveRoom` มีถังของตัวเอง 60 ครั้ง/นาทีต่อการเชื่อมต่อ แยกจากถังรวม 120
เหตุผลอยู่ในคอมเมนต์ของไฟล์: ถ้า event นี้หาย guest จะเสียบัตรผ่านที่แลกมาด้วยการดูโฆษณาไปฟรีๆ

### #13 — ack ค้างเมื่อ packet ถูกทิ้ง
บันทึกไว้เหนือ `socket.use` ว่าถ้ามี event ที่ใช้ ack ต้องเรียก callback ตัวสุดท้ายของ args ด้วย error ที่จุดนั้น

### #5 (ส่วนที่เหลือ) — `npm test` มีจริงแล้ว
ย้ายชุดทดสอบที่เคยอยู่ใน scratchpad ของ session (หายไปพร้อม session) เข้ามาไว้ที่ `tests/` ในโปรเจกต์:

| ชุด | เคส | ต้องมี DB |
|---|---|---|
| `tests/socket-ratelimit.test.js` | 7 | ไม่ |
| `tests/socket-ratelimit-extra.test.js` (เคสขอบที่ QA เขียนเอง) | 20 | ไม่ |
| `tests/shutdown.test.js` | เส้นทางปิดเซิร์ฟเวอร์ exit 0 | ไม่ |
| `tests/coins-regression.test.js` | 39 | **ใช่** |

`npm test` รันสามชุดแรก · `npm run test:db` รันครบทุกชุด · `tests/run.js` เรียกแต่ละชุดเป็น child process แยกกัน
จงใจไม่เลือก test framework เพราะยังไม่มี `test-plan.md` ที่ระบุว่าจะใช้อะไร — เป็นการตัดสินใจที่ยังค้างอยู่

เทสต์ 2 เคสที่ QA เขียนไว้เพื่อ**ยืนยันพฤติกรรมที่เป็นบั๊ก** (IPv6 หลบได้, `leaveRoom` ถูกทิ้ง) ถูกกลับด้าน
มายืนยันพฤติกรรมที่ถูกต้องแทน จึงกันการถอยกลับไปจุดเดิมได้จริง

### Deterministic sweep ของรอบแก้
| ด่าน | ผล |
|---|---|
| `npm run lint` | ผ่าน — 0 error / 6 warning (Open Issue #8) |
| `npm run typecheck` | ผ่าน — 0 error, ครอบ client จริงแล้ว 20 ไฟล์ |
| `npm run build` | ผ่าน |
| `npm test` | ผ่าน — 3 ชุด / 27 เคส |
| `npm run test:db` | ผ่าน — 4 ชุด / **66 เคส** (รวม regression เหรียญ/ตั๋ว/บัตรผ่าน/เกมเต็มรอบกับ Postgres 17 จริง) |
| `.claude/scripts/static-analysis-gate.js` | **PASS ทุกด่าน** (เดิม FAIL ที่ `test`) |

**สิ่งที่รอบนี้ไม่ได้ทำ**: #14 (`.env.example`) ไม่แตะ เพราะ `git diff` ชี้ว่าเป็นการแก้จากนอกไปป์ไลน์
· #7 (code-split) และ #8 (warning ของ react-hooks) ยังเปิด · ไม่มี QA ตรวจซ้ำหลังการแก้ชุดนี้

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
เก็บ `payload.picture` จาก Google · ส่ง avatar/frame ไปกับ `playerList()` · `<PlayerAvatar>` ฝั่ง client ·
หน้าเลือก preset/กรอบ · API ซื้อกรอบ (ต้องลง `coin_transactions` reason `frame_purchase` reference = `frame_code`) ·
สคริปต์ปิดฤดูกาล + cron (ผู้ใช้เลือก cron แทนปุ่มแอดมิน — ยังไม่ได้ออกแบบว่าจะเป็น node-cron ในโปรเซส
หรือ cron ของ OS เรียกสคริปต์ ซึ่งต่างกันตอนรันหลาย instance)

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


**การ relay สถานะงาน (T-LV3)**: รอบนี้ **ไม่มี task id ให้ sync** เพราะยังไม่เคยมี `plan.md` ในโมดูลนี้
สิ่งที่ต้อง relay จึงเป็นผลรวมของรอบเท่านั้น: **⚠️ Partial (FULL) ประจำวันที่ 2026-09-09** พร้อม Open Issues
#10-#14 ที่เพิ่งเปิด และการแก้สถานะ #5/#6/#8 — ให้ session ฝั่ง Knowledge บันทึกตามนี้โดยไม่ต้องตรวจซ้ำ

---

## Change Log

| วันที่ | ผู้แก้ | สิ่งที่เปลี่ยน |
|---|---|---|
| 2026-09-10 | DEV session | redesign UI ตามคำสั่งผู้ใช้ (เลิกนีออน → โทนมืดนุ่มตา, การ์ดเลือกเกมใหม่, การ์ดโปรไฟล์ใหม่) · `theme.js` เปลี่ยนเป็น token เชิงความหมาย · เพิ่ม `## รอบ redesign UI` และ Unverified ข้อ 11 |
| 2026-09-10 | DEV session | ปิด #3 และ Unverified #1: ล็อกอิน Google สำเร็จจริงทั้งเส้นหลังแก้ #15 (`/api/auth/me` → 200 + coins 4) |
| 2026-09-10 | DEV session | เปิด/ปิด #15 ในรอบเดียว: `Cross-Origin-Opener-Policy: same-origin` (ค่า default ของ helmet) ตัด `window.opener` ทำให้ popup ล็อกอิน Google ค้างขาวถาวรที่ `gsi/transform` — แก้เป็น `same-origin-allow-popups` + เพิ่ม `tests/security-headers.test.js` · เพิ่ม `## รอบแก้ COOP — 2026-09-10` |
| 2026-09-09 | DEV session | ตั้งค่า `GOOGLE_CLIENT_ID` ตัวจริง: ย้ายค่าที่ผู้ใช้วางไว้ใน `.env.example` (ไฟล์ที่ขึ้น git และมีช่องว่างนำหน้าค่า) ไปไว้ที่ `.env` แล้วคืน `.env.example` กลับเป็น placeholder ว่าง (`git diff` สะอาด) · #3 ลดระดับจาก Blocker เหลือ "รอกดล็อกอินจริงหนึ่งครั้ง" · อัปเดต Unverified #1 และ #5 |
| 2026-09-09 | DEV session | แก้ตามผล QA: ปิด #10 (tsconfig ครอบ client + error 10 ข้อ), #12 (`leaveRoom` มีถังของตัวเอง), #13 (บันทึกเรื่อง ack), #5 ส่วนที่เหลือ (`npm test`/`npm run test:db` + ย้ายชุดทดสอบเข้า `tests/`) · #11 เป็น Fix-claimed รอ `security` · เพิ่ม `## รอบแก้ตามผล QA — 2026-09-09` |
| 2026-09-09 | `qa-engineer` | เพิ่ม `## Verify round — 2026-09-09 (FULL)` ผล **⚠️ Partial** · ย้ายรอบ verify 2026-09-08 ลง `review/phase-1.md` แบบ verbatim · เปิด Open Issue #10-#14 · แก้สถานะ #5 (จาก "ครึ่งหนึ่งปิด" กลับเป็น "ยังเปิด" เพราะด่านกลไกทั้งชุดยัง FAIL ที่ `test`), #6 (ยืนยันปิด พร้อมชี้ว่าตัวแทนมีช่องโหว่ของตัวเอง), #8 (แก้เลขบรรทัดและจำนวน warning ให้ตรงกับ lint จริง) · เติม Unverified Behaviour ข้อ 7-10 · เติม Knowledge sync แถว 5-7 รวม 🔒 Security gate |