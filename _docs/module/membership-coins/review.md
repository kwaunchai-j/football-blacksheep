# review.md — membership-coins

**โมดูล**: `membership-coins` — สมาชิก Google OAuth + กระเป๋าเหรียญ + guest mode + โฆษณาแลกรางวัล
**Workspace**: DEV (`C:\football-blacksheep`) · three-repo mode
**รอบล่าสุด**: 2026-09-08 · verify mode: **FULL (จำกัดขอบเขตตามที่ระบุ)**

> ชื่อโมดูลนี้ตั้งจากฝั่ง DEV เพราะ Knowledge repo (`C:\football-blacksheep-knowledge`) ยังไม่มี
> `_docs/module/` สักโฟลเดอร์ ถ้ารอบ BA/SA จริงตั้งชื่ออื่น ให้ยึดชื่อจาก Knowledge repo แล้วย้ายไฟล์นี้ตาม

---

## Open Issues — all phases

| # | ระดับ | เรื่อง | จุด | สถานะ |
|---|---|---|---|---|
| 1 | Blocker (production) | ไม่มีทางได้เหรียญ/สิทธิ์สร้างห้องบน production เลย — ทางเดียวที่มีคือโฆษณา และ provider ที่แจกรางวัลได้จริงมีแค่ `mock` ซึ่งถูกบังคับปิดบน production (GAM ยังไม่มี SSV ดู `security.md` #3, Omise ยังไม่ได้ทำ) | `server/src/ads/adRewardService.js#requireProvider` | เปิด |
| 2 | Blocker (production) | `ADMIN_KEY` ปัจจุบันยาว 14 ตัว < เกณฑ์ 16 ตัว → server จะ `process.exit(1)` ตั้งแต่บูตบน production | `.env`, `server/src/config/env.js#FATAL_IN_PRODUCTION` | เปิด (ผู้ใช้ต้องตั้งค่าใหม่) |
| 3 | Blocker (production) | `GOOGLE_CLIENT_ID` ยังว่าง → บูต production ไม่ผ่านเช่นกัน และล็อกอิน Google ยังไม่เคยถูกรันจริงสักครั้ง | `.env` | เปิด (รอผู้ใช้สร้าง OAuth client) |
| 4 | Important | ไม่มีเอกสาร `requirement.md` / `design.md` / `plan.md` / `test-plan.md` — ทั้งฟีเจอร์นี้ถูกสร้างจากข้อตกลงปากเปล่าที่บันทึกไว้เท่านั้น (ผู้ใช้อนุมัติให้ข้าม chain โดยรู้ตัว) | Knowledge repo | เปิด ดู [Knowledge sync](#knowledge-sync--three-repo-mode) |
| 5 | Important | ไม่มีชุดทดสอบอัตโนมัติในโปรเจกต์ และ `npm run lint` / `npm run typecheck` ที่ `.agent-team/config.yaml` ประกาศไว้ **ไม่มีอยู่จริง** ใน `package.json` | root `package.json` | เปิด |
| 6 | Minor | `roomCreateLimiter` และ `paymentLimiter` ถูกนิยามไว้แต่ไม่เคยถูกใช้ที่ไหนเลย — การสร้างห้องวิ่งผ่าน socket ซึ่ง express limiter ครอบไม่ถึง (ตอนนี้กันด้วยต้นทุนเหรียญ/บัตรผ่านแทน) | `server/src/api/middlewares/rateLimiters.js` | เปิด |
| 7 | Minor | bundle ฝั่ง client 1.15 MB (gzip 360 kB) ยังไม่ได้ code-split | `client/` | เปิด |

---

## Verify round — 2026-09-08 (FULL, scope-limited)

### สิ่งที่ตรวจในรอบนี้
โค้ดที่ commit ไว้ที่ `d2b167c` (Google auth + guest mode + coin-gated rooms) **บวกงานที่เพิ่งเพิ่มในรอบนี้**:
โฆษณาแลกรางวัล (`/api/ads/*`), กระเป๋าเหรียญ (`/api/wallet`), และ **กติกาใหม่ที่ผู้ใช้ยืนยันเมื่อ 2026-09-08:
guest สร้างห้องได้ถ้าดูโฆษณา 1 คลิปก่อน** (เดิม DEV เดาเอาเองว่า guest สร้างห้องไม่ได้ — ข้อนั้นถูกยกเลิกแล้ว)

### เทียบกับอะไร
ไม่มี `requirement.md`/`design.md` ให้เทียบ — จึงเทียบกับ **ข้อตกลงที่ผู้ใช้ยืนยันโดยตรง** 5 ข้อ:

| กติกา | ยืนยันเมื่อ | ผลตรวจ |
|---|---|---|
| ล็อกอินด้วย Google เท่านั้น (ไม่มี email/password) | 2026-08-31 | ผ่าน — `authService` มีทางเข้าเดียวคือ `loginWithGoogle` |
| guest ไม่พิมพ์ชื่อเอง ระบบสุ่มให้ | 2026-09-08 (ยืนยันซ้ำ) | ผ่าน — `socket.js#generateGuestNickname` ใช้ทั้งตอนเข้าร่วมและตอนสร้างห้อง |
| สมาชิกยังพิมพ์ชื่อเล่นเองทุกห้อง (prefill ด้วยชื่อ Google) | 2026-09-08 (ยืนยันซ้ำ) | ผ่าน — `HomeScreen.jsx` |
| record ของ guest ถูกลบทิ้งจริงตอนจบ session | 2026-09-06 | ผ่าน — ตรวจทั้งกดออกเองและหลุดจนพ้น grace period 20 วิ |
| guest สร้างห้องได้ถ้าดูโฆษณาก่อน | 2026-09-08 | ผ่าน — บัตรผ่านใช้ได้ครั้งเดียว, ใช้ซ้ำไม่ได้, คืนให้เมื่อทิ้งห้องก่อนเริ่มเกม |

### Deterministic sweep
| ด่าน | ผล |
|---|---|
| `npm run build` (vite) | ผ่าน — 1,151.99 kB (gzip 359.62 kB) |
| โหลดโมดูล server ทั้งกราฟ (`createApp()`) | ผ่าน |
| `npm run lint` / `npm run typecheck` | **ไม่มีอยู่จริง** — สคริปต์ไม่ถูกนิยามใน `package.json` (Open Issue #5) ไม่ถือเป็นผ่าน |
| ชุดทดสอบอัตโนมัติ | ไม่มีในโปรเจกต์ (opt-in, ยังไม่เปิด) |

### หลักฐาน — รันจริงกับ Postgres 17 + server จริง
สคริปต์ E2E สองชุด (อยู่ใน scratchpad ของ session ไม่ได้ commit เพราะโปรเจกต์ยังไม่มีที่ทางของชุดทดสอบ):

**ชุดที่ 1 — auth/guest/เกม (22/22 ผ่าน)**: โบนัสสมัคร · หักเหรียญตอนสร้างห้อง + ลงสมุดบัญชี ·
guest เข้าห้องได้โดยไม่ล็อกอิน · เล่นแกะดำครบรอบ (แจกคำต่างกัน → ใบ้ → โหวต → ประกาศผล) ·
`is_guest` ลงถูกทั้งสองฝั่ง · leaderboard กรอง guest ออก · ลบ record guest ทั้งตอนออกเองและพ้น grace period ·
`/api/auth/me` ตอบถูกทั้ง cookie จริง/ไม่มี/ปลอม · หน้าเว็บที่ build แล้วเสิร์ฟที่ `/`

**ชุดที่ 2 — โฆษณา/เหรียญ/guest สร้างห้อง (24/24 ผ่าน)** รันด้วย `AD_REWARD_MIN_WATCH_SECONDS=2
AD_REWARD_COOLDOWN_SECONDS=1 AD_REWARD_DAILY_CAP=3` (ย่อเวลาให้เทสต์จบไว ตรรกะเดียวกับค่าจริง):

- `GET /api/ads/config` บอก provider/รางวัล/เวลาดูขั้นต่ำ
- ขอตั๋วโดยไม่ล็อกอิน → 401 · ขอตั๋วตอนล็อกอิน → ได้ตั๋ว
- กดรับก่อนครบเวลา → ปฏิเสธ · ครบเวลา → เหรียญเข้าจริง (3 → 4)
- **ตั๋วใบเดิมใช้ซ้ำไม่ได้** · ตั๋วปลอมใช้ไม่ได้ · cooldown ทำงาน · **โควตา 3 ครั้ง/24 ชม. บังคับได้จริง**
- ทุกครั้งที่ได้เหรียญมีบรรทัดใน `coin_transactions` (`ad_reward` 3 แถว)
- สมาชิกยิง endpoint ของ guest → 400 (กันเลี่ยงจ่ายเหรียญ)
- guest: ขอตั๋วได้ไม่ต้องล็อกอิน · กดก่อนครบเวลา → ปฏิเสธ · **ตั๋วของ pid อื่นเอามาแลกไม่ได้** · ได้บัตรผ่าน
- guest ไม่มีบัตรผ่าน → สร้างห้องไม่ได้ · มีบัตรผ่าน → สร้างได้ (`coinBalance` เป็น `null` ตามที่ควร)
- บัตรผ่านใบเดิมสร้างห้องซ้ำไม่ได้ · **ทิ้งห้องก่อนเริ่มเกม → ได้บัตรผ่านใบใหม่คืน และใช้สร้างห้องได้จริง**
- สมาชิกยังหักเหรียญ/คืนเหรียญเหมือนเดิม (ไม่มี regression)

log ของ server ตลอดทั้งสองชุด: ไม่มี error ระดับ 5xx เลย มีแต่ WARN ของ 4xx ที่ตั้งใจให้เกิด

### บั๊กที่เจอและแก้ในรอบนี้
1. `roomCreated` ฝั่ง client ไม่เคยส่ง `coinBalance` ต่อเข้า reducer → ยอดเหรียญบนการ์ดสมาชิกไม่เคยอัปเดตหลังเสียเหรียญสร้างห้อง (`client/src/GameContext.jsx#onRoomCreated`)
2. `TRUST_PROXY` ถูกอ่านเข้ามาใน config แต่ไม่เคยถูก `app.set('trust proxy', …)` → rate limiter ทุกตัวอ่าน IP ผิดเมื่ออยู่หลัง reverse proxy (`server/src/app.js`) ดู `security.md` #2

### Verdict
**PASS — เฉพาะขอบเขตที่ระบุข้างบน และเฉพาะบนสภาพแวดล้อม dev**
ไม่ถือว่าปิดเฟสได้ เพราะ (ก) ไม่มีเอกสารต้นทางให้เทียบ (Open Issue #4) (ข) ไม่มีชุดทดสอบอัตโนมัติ
(Open Issue #5) (ค) เส้นทางหาเหรียญบน production ยังตันอยู่ (Open Issue #1)

---

## Unverified Behaviour — undeployed phases

`devops` ต้องเอารายการนี้ให้ผู้ใช้อ่านก่อน deploy จริง — ทั้งหมดนี้ "อ่านโค้ดแล้วดูถูก" แต่ไม่เคยมีอะไรรันจริง:

1. **ล็อกอินด้วย Google จริงทั้งเส้น** — `googleVerify.js` (`OAuth2Client.verifyIdToken`), `POST /api/auth/google`, และปุ่ม Google Identity Services ฝั่ง client ยังไม่เคยทำงานสักครั้ง เพราะยังไม่มี `GOOGLE_CLIENT_ID` การทดสอบทั้งหมดข้ามด่านนี้ด้วยการเรียก `authService.loginWithGoogle()` ตรงๆ แล้วเซ็น JWT เอง
2. **โฆษณาจริงของ Google Ad Manager** — โค้ดฝั่ง client ที่จะเรียก GAM ยังไม่มีเลย (กล่องโฆษณาตอนนี้เป็นกล่องจำลองล้วน) และฝั่ง server จงใจปฏิเสธ provider `gam` อยู่
3. **การเติมเงิน Omise ทั้งระบบ** — มีแค่ schema (`payments`) กับ `coinPackages.js` ที่ยังไม่มีใคร import
4. **พฤติกรรมเมื่อรันหลาย instance** — ทั้งห้องเกมและบัตรผ่านของ guest อยู่ในหน่วยความจำของ process เดียว
5. **การบูตบน `NODE_ENV=production`** — ยังไม่เคยลอง และตอนนี้จะ exit ทันทีจาก Open Issue #2/#3
6. **cookie `secure: true`** (เปิดเองเมื่อ production) ยังไม่เคยถูกทดสอบบน https จริง

---

## Knowledge sync — three-repo mode

workspace นี้เป็น `role: dev` จึงเขียน `requirement.md`/`design.md`/`plan.md`/`test-plan.md`/`status.md` ไม่ได้
(hook `block-path-permissions.js` ปฏิเสธไม่มีเงื่อนไข) ไม่มี task id ให้ sync เพราะยังไม่เคยมี `plan.md`
สิ่งที่ session ฝั่ง Knowledge (`software-team-agents ba` ที่ `C:\football-blacksheep-knowledge`) ต้องทำ:

| ลำดับ | เจ้าของ | สิ่งที่ต้องสร้าง | ต้องครอบคลุมอะไร |
|---|---|---|---|
| 1 | `business-analyst` | `_docs/module/membership-coins/requirement.md` | 5 กติกาในตาราง "เทียบกับอะไร" ข้างบน + ราคา/โควตาที่ตอนนี้เป็นค่า default ในโค้ด (ห้อง 3 เหรียญ, โบนัสสมัคร 3, โฆษณา 1 เหรียญ, 10 ครั้ง/24 ชม.) ซึ่ง**ยังไม่เคยมีใครยืนยันว่าเป็นตัวเลขทางธุรกิจจริง** — ต้องลง `## References` หรือกำกับ `(สมมติฐาน — ยังไม่ยืนยัน)` |
| 2 | `system-analyst` | `_docs/module/membership-coins/design.md` | data model ปัจจุบัน (`users`, `coin_transactions`, `payments`, `ad_reward_tickets`, `players.is_guest`) + **การตัดสินใจที่ DEV ทำไปเองแล้ว**: บัตรผ่านของ guest เก็บในหน่วยความจำ ไม่ลงตาราง (เหตุผลอยู่ในหัวไฟล์ `ads/guestPassStore.js`) และการปฏิเสธ provider `gam` จนกว่าจะมี SSV |
| 3 | `project-manager` | `plan.md` | เฟสที่เหลือ: GAM SSV, Omise top-up, deploy |
| 4 | `test-planner` | `test-plan.md` | จุดที่ E2E สองชุดนี้ครอบแล้ว vs. ที่ยังไม่ครอบ (ดู Unverified Behaviour) |
