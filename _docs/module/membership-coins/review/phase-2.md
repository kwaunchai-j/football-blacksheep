# review/phase-2.md — membership-coins

รอบที่ปิดแล้วของวันที่ 2026-09-09 ย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-09-10 โดย `qa-engineer`
ตาม `policies/documentation.md` §4 — `review.md` เก็บเฉพาะ `Open Issues` ทุกเฟส, รอบ verify ปัจจุบัน
และ `Unverified Behaviour` ที่ยังไม่ deploy · ไม่มีใครเปิดไฟล์นี้ตอนเริ่มงานตามปกติ

ในไฟล์นี้: งานรอบ DEV 2026-09-09 · `Verify round — 2026-09-09 (FULL)` (ผล ⚠️ Partial) · รอบแก้ตามผล QA 2026-09-09
สถานะปัจจุบันของ Open Issue ทุกข้อที่กล่าวถึงที่นี่ อยู่ในตาราง `Open Issues — all phases` ของ `review.md` เสมอ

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
