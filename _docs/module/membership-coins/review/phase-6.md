# review/phase-6.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-11-26 (วันที่จากสภาพแวดล้อมของ session — ผู้ใช้ยังไม่ได้ยืนยัน)
โดย `qa-engineer` ตาม `policies/documentation.md` §4 — ถูกแทนที่ด้วยรอบ verify **2026-11-26 (FULL · เฟส 25 migration runner)** ใน `review.md`
· ไม่มีใครเปิดไฟล์นี้ตอนเริ่มงานตามปกติ

ในไฟล์นี้: **`Verification Summary — 2026-11-26 (FULL · ขั้น A)`** พร้อม Verified File Manifest · Per-Task Results · Issues Found ·
Unverified Behaviour — รอบนี้ · Review Outcome ของรอบนั้น (ผล **⚠️ Partial (FULL)**)

สถานะปัจจุบันของ Open Issue ทุกข้อที่กล่าวถึงที่นี่ อยู่ในตาราง `Open Issues — all phases` ของ `review.md` เสมอ ·
สถานะงานที่ relay ให้ฝั่ง Knowledge อยู่ใน `## Knowledge sync — three-repo mode` ของ `review.md` (ไม่ได้ย้าย — ตาราง "เพิ่ม 2026-11-26 (รอบ QA FULL ขั้น A)" ยังอยู่ที่นั่น) ·
`Unverified Behaviour — undeployed phases` ไม่ได้ย้าย (ยังมีเฟสที่ยังไม่ deploy) · ลิงก์ anchor ภายในไฟล์นี้ชี้หัวข้อในไฟล์นี้เอง

---

## Verification Summary — 2026-11-26 (FULL · ขั้น A)

**ผู้ตรวจ**: agent `qa-engineer` · **โหมด**: **FULL** · **effort**: คำสั่งไม่ได้ระบุ → ทำเต็ม (สวีปกลไกทั้งชุด + mutation run 2 ชุด + probe ฐานข้อมูล 2 ชุด)
· **วันที่**: 2026-11-26 — **วันที่จากสภาพแวดล้อมของ session ผู้ใช้ยังไม่ได้ยืนยัน**

**ขอบเขต** = ขั้น A ของ `plan.md` `## Sequencing Notes` [2026-11-25]: **เฟส 1 · เฟส 2 · เฟส 3 · เฟส 5 · T-1501 · T-1502** — งานที่ยังใช้ (ไม่ใช่ `superseded`) **25 งาน**
· ดู T-1504 เท่าที่ `backend-engineer` ทำ (ข้อ 1–3 ของ TP-1504) · **ไม่ได้ขยายขอบเขตเงียบ ๆ**: เฟส 8/10/11 (PQ-4 ส่วนที่เหลือ) ไม่อยู่ในรอบนี้ · T-1201 (คน) ไม่ใช่งานโค้ด
· งาน `superseded` (T-106 T-304 T-504) ไม่ได้ตรวจ — `project-manager` ตั้งไว้ว่าห้ามส่งให้ engineer

**เกณฑ์ที่ใช้เทียบ** (Knowledge repo · อ่านจริงรอบนี้): `design.md` 2026-11-25 รอบสาม — `§0` · `§1` · **`§2` Data Model ทั้งหมด** · `§3.1` `§3.2` `§3.3` `§3.4` `§3.5` `§3.6` (AD-9 · AD-12 · AD-15) `§3.9` · `§4` · `§5` · `§6` · `§7`
· `plan.md` 2026-11-25 รอบสี่ — Plan Summary · เฟส 1 2 3 5 15 · Sequencing Notes · Unresolved Questions · เฟส 16/23 เฉพาะแถวที่อ้าง (T-1602 · T-1604 · T-2301)
· `test-plan.md` — §1 (รวม §1.4) · §3 เฟส 1 2 3 4 5 15 · `requirement.md` — หัวข้อ/สถานะ (ใช้ `design.md` เป็นแหล่งความจริงตาม PQ-5)
· **จุดเริ่มคือรายงานของ `backend-engineer`** (ส่งผ่าน orchestrator) — ทุกข้อถูกตรวจกับโค้ด/ฐานจริง ไม่ได้เชื่อคำบรรยาย

**`deterministic_gate`**: คำสั่งของรอบนี้ไม่ได้แนบผลแบบมีโครงสร้าง → ถือเป็น **disabled** และ QA รันสวีปกลไกเองทั้งชุด (ผลดิบด้านล่าง)

| คำสั่ง | ผล (QA รันเอง 2026-11-26) |
|---|---|
| `npm run lint` | exit 0 · 0 error / 0 warning |
| `npm run typecheck` | exit 0 |
| `npm run build` | exit 0 · vite build สำเร็จ |
| `npm test` | exit 0 · **ผ่านครบ 8 ชุด** — `socket-ratelimit` 7 · `socket-ratelimit-extra` 20 · `shutdown` (ไม่พิมพ์ยอด) · `security-headers` 5 · `ads-off-switch` 15 · `display-ads` 14 · **`removed-keys` 23 (ใหม่)** · `headsup-tilt` 16 |
| `npm run test:db` (PostgreSQL 17 native · 5432) | exit 0 · **ผ่านครบ 18 ชุด · 473 เคสที่นับได้** — เพิ่มจาก 8 ชุดข้างบน: `coins-regression` 44 · `profile-frames` 68 · `ranking` 23 · `coin-faucet` 32 · `public-name` 43 · `items` 37 · `moderation` 24 · `matchmaking` 32 · `headsup` 33 · `mode-rewards` 37 |
| `node .claude/scripts/static-analysis-gate.js` | **PASS** — lint · typecheck · build · test · security_scan · dependency_scan ok · format = skip (โปรไฟล์ไม่มีคำสั่ง) |
| `node .claude/scripts/check-schema-contract.js` | ใช้ไม่ได้ ("No schema.prisma found") — `design.md` D-1/R-8 · เทียบ Data Model ด้วยมือด้านล่างแทน (ไม่ใช่การข้าม) |
| `node .claude/scripts/check-status-sync.js` | "nothing to check" — ฝั่ง DEV ไม่มี `plan.md` (three-repo mode) |

**ตัวเลขที่ต่างจาก baseline รอบ 2026-11-05** (15 ชุด · 400 เคส): `coin-faucet` 33→32 และ `mode-rewards` 35→37 และ `matchmaking` 31→32 = การแก้เทสต์ตามที่ T-1501 สั่ง (ถอดเหรียญ/`coinsEarned` กลับด้านเป็น "ไม่ได้เหรียญ") · ชุดใหม่ `removed-keys` (T-1504) · `headsup`/`headsup-tilt` (งาน Heads Up — ไม่อยู่ในเอกสาร · `design.md` D-4) · `moderation` 25→24 **QA ไม่ได้ไล่สาเหตุ** (เฟส 10 อยู่นอกขอบเขต — ไฟล์ไม่อยู่ใน git จึงเทียบไม่ได้) · `profile-frames` 68 เท่าเดิม = เทสต์ R-6 ไม่ลด

**ผลต่อฐาน dev** (snapshot ก่อน/หลังของ QA): `users` 1 ใบ (บัญชีจริง) · `coin_transactions` 3 แถว · `season_game_results`/`player_season_stats`/`user_frames` ว่าง · ฤดูกาลเปิดอยู่ 1 ฤดูกาล (`ฤดูกาลที่ 3`) — **ไม่เปลี่ยน** · `games` 476 → 498 (+13 จาก `test:db` · +9 จาก mutation run ของ QA) → Open Issue #33 (ข)

### สิ่งที่ QA รันเองเพิ่ม นอกเหนือจากสวีป

| # | อะไร | ผล |
|---|---|---|
| M1 | **mutation: คืนเหรียญจากเกมจบ** (preload ใน scratchpad ห่อ `recordGameResults` ให้ `credit(…, 'game_reward', 'sgr:<id>')` — ไม่แตะโค้ดแอป) แล้วรันชุดที่ T-1501 แก้ | **จับได้ทุกชุด**: `coin-faucet` 30/32 · `mode-rewards` 34/37 (quiz ตรรกะ + quiz ผ่าน socket) · `coins-regression` 42/44 (แกะดำเต็มรอบผ่าน socket) · `matchmaking` 31/32 (เกมจากคิว) = ถ้าใครใส่ท่อเหรียญจากเกมกลับมา `test:db` แดงทันที |
| M2 | **mutation: ใส่ `GAM_NETWORK_CODE` + provider `'gam'` + `AD_REWARD_MIN_WATCH_SECONDS` กลับ** (สำเนาโค้ดใน scratchpad) แล้วรัน `removed-keys.test.js` | **จับได้ 5 ข้อ** (`GAM_*` · `gamNetworkCode` · provider `'gam'` · คีย์ใน `.env.example` · `env.ads`) |
| P1 | **probe ทรานแซกชันเดียวของ `recordGameResults`** (TP-202 ข้อ 2): สมาชิกจริง + `userId` ที่ไม่มีอยู่ในเกมเดียวกัน | FK ล้ม (`23503`) → **ไม่มีแถวค้างครึ่งเดียว** (`season_game_results` 0 · `player_season_stats` 0) · เกมปกติคืน `{ userId, resultId }` และ **ไม่มีบรรทัดเหรียญเลย** · fixture ลบแล้ว |
| P2 | **probe การถอด `FOR UPDATE`** (ความเสี่ยงที่ engineer แจ้ง): 20 เกมพร้อมกันของบัญชีเดียว + 20 เกมพร้อมกันที่มีสมาชิก 2 คนเดียวกันสลับลำดับ | บัญชีเดียว: **ผ่านทั้ง 20** · invariant `§2.3` = 0 แถว · **สลับลำดับ: 14/20 ถูก Postgres ตัดด้วย deadlock (`40P01`)** — invariant ยังถูก (โรลแบ็กทั้งก้อน) แต่**สถิติของทั้งเกมหายเงียบ ๆ** (`persistOutcome` จับ error แล้ว log) → **Open Issue #35** |
| Q1 | เทียบ `.env` จริง (เฉพาะชื่อคีย์ ไม่อ่านค่า) | ไม่มี `GAM_*` · `AD_REWARD_MIN_WATCH_SECONDS` · `COIN_GAME_REWARD` · `COIN_ROOM_COST` |

### Contract checks — Data Model (`design.md` §2 อ่านทั้งหมด) เทียบ migration + ฐาน dev จริง

| ส่วนของ `§2` | ของจริง (`information_schema` / `pg_constraint` / `pg_indexes` ของฐาน dev) | ผล |
|---|---|---|
| §2.1 `users` | `google_picture` **ไม่มีแล้ว** · `public_name_set_at TIMESTAMPTZ NULL` · `avatar_kind` DEFAULT `'letter'` + CHECK `('letter','preset')` · `users_public_name_lower_idx` · แถวเดียวเป็น `letter` | ✅ ตรง |
| §2.2 `season_game_results` | ทุกคอลัมน์/ชนิด/NOT NULL/DEFAULT ตรง · FK `seasons` CASCADE · `users` CASCADE · `games` SET NULL · CHECK แกะดำ · `season_game_results_rank_idx (season_id, user_id, finished_at)` | ✅ ตรง |
| §2.3 invariant | คิวรีสอบทาน (`rankingQuery.js#STATS_LOG_MISMATCH_SQL`) บนฐานจริง = **0 แถว** · เขียนสองตารางในทรานแซกชันเดียว (P1) | ✅ |
| §2.4 `item_catalog` / `user_items` | โครงตรงทุกช่อง · CHECK ของ `reason` = 10 ค่า (8 ใน §2.4 + `game_reward` + `match_entry` ตาม §4 ขั้น 4) · `room_create`/`refund` ยังอยู่ | ✅ ตรง (ข้อมูล: `rename_card` 50 → #26 · `hard_mode_pass` 2 → T-1301 ขั้น 9) |
| §2.5 `frames` | `rank_1_s`/`rank_2_s`/`rank_3_s` เปิด · `champion_s`/`top_ten_s` ปิด **ไม่ถูกลบ** | ✅ ตรง |
| §2.6 SEQUENCE | `guest_name_seq` มีอยู่ · `nextGuestName()` = `'guest' || nextval(...)` | ✅ ตรง |
| §2.8 `player_reports` | มีตาราง (เฟส 10 — ไม่ได้เทียบรายช่องในรอบนี้) | — นอกขอบเขต |
| §2.9–§2.14 (รอบแอปมือถือ) | **ยังไม่มีเลย** (`account_kind` · `apple_id` · `guest_allowed` · `ad_ssv_callbacks` · `iap_*` · `origin`/`rank_points` · `payments` ยังอยู่) | ✅ ถูกต้องตามแผน — เป็นของ T-1301/T-1809 (ขั้น C) ไม่ใช่ขั้น A |
| ห้ามแก้ `monetization.sql`/`profile-frames.sql` (T-201) | `git diff` ทั้งสองไฟล์ = **คอมเมนต์ล้วน** (ป้ายเลิกใช้ `room_create`/`refund` · คอมเมนต์ provider) ไม่มี DDL เปลี่ยน | ✅ |

**ด่านกลไกไม่ครอบ schema** (R-8) — ตารางนี้คือการเทียบด้วยมือ ไม่ใช่ผลของ checker

---

## Verified File Manifest

ไฟล์ที่ QA เปิดอ่านจริงในรอบนี้ (ไม่ใช่แค่ grep):
`server/src/db/repositories/playerRepository.js` · `server/src/db/rankingQuery.js` · `server/src/db/repositories/seasonRepository.js` · `server/src/db/repositories/userRepository.js` (หัวไฟล์ + `createWithGoogle`/`nextGuestName`) · `server/src/db/repositories/adTicketRepository.js` ·
`server/src/shared/coinReasons.js` · `server/src/shared/avatar.js` · `server/src/shared/publicName.js` · `server/src/shared/nameFilter.js` (ส่วนโหลดรายการ) · `server/src/config/env.js` ·
`server/src/ads/adRewardService.js` · `server/src/api/controllers/adController.js` · `server/src/api/routes/adRoutes.js` · `server/src/api/validators/adValidator.js` · `server/src/api/validators/profileValidator.js` · `server/src/api/controllers/leaderboardController.js` ·
`server/src/realtime/handlers/roomHandlers.js` (createRoom/joinRoom/rejoin/startRound) · `server/src/realtime/events.js` · `server/src/game/modes/blacksheepMode.js#persistOutcome` · `server/src/game/modes/quizMode.js#persistOutcome` ·
`server/scripts/db-init.js` · `server/scripts/season-reset.js` · `server/src/db/migrations/2026-09-12-membership-rules.sql` · `2026-09-13-drop-google-picture.sql` · `monetization.sql` (หัวไฟล์ + diff) · `profile-frames.sql` (diff) ·
`tests/run.js` · `tests/removed-keys.test.js` · `tests/coin-faucet.test.js` (ส่วน [1]–[2] + รายการ check) · `tests/ranking.test.js` (รายการ check) · `.env.example` (+ diff กับ HEAD) ·
`client/src/components/RewardedAdModal.jsx` (ส่วนตั๋ว) · `client/src/GameContext.jsx` (ตัวฟัง socket) · `logs/season-rollover.log` · `backups/` (รายชื่อไฟล์)

---

## Per-Task Results

**เฟส 1 — สร้างห้องฟรี และถอดบัตรผ่าน guest**

| งาน | ผล | หลักฐาน |
|---|---|---|
| T-101 | ✅ Verified | `createRoom` ไม่แตะกระเป๋าเลย (`roomHandlers.js` — ไม่มี import ของ wallet) · ทุกจุดที่เขียน `coin_transactions` ทั้ง `server/src` ไม่มี `room_create` · `coins-regression` 44/44 (ยอด/สมุดบัญชีไม่ขยับ) · `COIN_ROOM_COST` เหลือแค่ในคอมเมนต์ที่บอกว่าถอดแล้ว (`env.js:65` · `.env.example:19`) ไม่ใช่การใช้งาน · ไม่มีใน `.env` จริง |
| T-102 | ✅ Verified | RC-2 · ไม่มีเส้นทางใดเครดิต `room_create`/`refund` (ไล่ทุก call site ของ `credit`/`applyDelta`) · เทสต์ "ไม่มีบรรทัด refund" ผ่าน |
| T-103 | ✅ Verified | `adRoutes.js` เหลือ `/config` · `/rewarded/ticket` · `/rewarded/claim` · เทสต์ยิง `POST /api/ads/guest-room/ticket` และ `/claim` → **404** ทั้งคู่ |
| T-104 | ✅ Verified | ไฟล์ `ads/guestPassStore.js` ถูกลบ · ไม่มี `guestPassStore`/`GUEST_PASS_RESTORED` ใน `server/` เลยแม้แต่คอมเมนต์ · `events.js` ไม่มี event นี้ · ตรวจเฉพาะ server ตาม AC (MA-1) |
| T-105 | ⏸ ไม่ได้ตรวจ — **ติด Depends จริง** | รอ T-1304 (socket token) + T-1401 (`POST /api/auth/guest`) — ทั้งสองยังไม่มีในโค้ด · โค้ดวันนี้ยังใช้ "มี `userId`" แยกสมาชิก/guest (`roomHandlers.js` `!user`) ซึ่ง AC ใหม่ห้าม (D-7) — ถูกต้องที่ยังไม่แตะจนกว่าจะมี guest ที่มี token |
| T-107 | ⏸ ติด Depends จริง | รอ T-105 · เทสต์ RC-1…RC-3 แบบเดิม (guest ไม่มี `userId`) ยังผ่านใน `coins-regression` แต่ AC ใหม่ต้องใช้ guest ที่มี token |

**เฟส 2 — Migration ชุดปลอดภัย และโครงอันดับใหม่**

| งาน | ผล | หลักฐาน |
|---|---|---|
| T-201 | ✅ Verified | ไฟล์ใหม่ `2026-09-12-membership-rules.sql` ขั้น 1–6 ครบ · `IF NOT EXISTS`/`ON CONFLICT`/DO block รันซ้ำได้ · เทียบฐานจริงตรงทุกส่วน (ตาราง Contract checks) · สองไฟล์เดิมแก้แค่คอมเมนต์ |
| T-202 | ✅ Verified | `recordGameResults` เขียน log + UPSERT ใน `withTransaction` เดียว · P1 พิสูจน์ว่าล้มกลางทางแล้วไม่มีแถวค้าง · invariant = 0 แถว · `ranking` 23/23 · ข้อสังเกต deadlock → #35 (ไม่ทำให้ invariant พัง) |
| T-203 | ✅ Verified (ตามเกณฑ์ฉบับ 2026-09-12 ที่ AC ระบุ) | `RANKED_SEASON_CTE` อยู่ที่ `rankingQuery.js` ที่เดียว ถูก import โดย `findLeaderboard` และ `rollover()` — ทั้งสองที่เรียงด้วย `r.rank` ของ CTE เท่านั้น ไม่มี ORDER BY ซ้อน (R-2) · เกณฑ์ใหม่ RK-1/RK-2 (`season_points`) + `account_kind` เป็นของ T-1902 ตามที่ AC เขียนไว้ |
| T-204 | 🚧 **blocked — ด่านของคน** | สคริปต์ `season-reset.js` มีด่าน `--confirm` + `pg_dump` ก่อนลบในทรานแซกชันเดียว · **ข้อเท็จจริงที่ต่างจากรายงาน DEV**: รีเซ็ตนี้ **ถูกรันบนฐาน dev ไปแล้ว 2026-09-19** (`backups/season-reset-2026-09-19T16-34-57-178Z.sql`) และฤดูกาลนั้นถูกปิดตามกำหนดไปแล้วสองครั้ง (ฤดูกาลที่ 1→2→3) · QA ยืนยันการอนุมัติของผู้ใช้ไม่ได้ และสคริปต์ยังรันซ้ำได้กับฤดูกาลที่ 3 (จะลบสถิติของฤดูกาลที่เปิดอยู่) ขณะที่ `plan.md` [2026-11-25] บอกว่ารอบแอปไม่รีเซ็ตเพิ่ม → คนตัดสิน |
| T-205 | ⏸ ติด Depends จริง | รอ T-1902 (เกณฑ์ RK-1/RK-2 ใหม่) · เทสต์ RK เดิมใน `ranking` 23/23 ยังผ่าน |
| T-206 | ✅ Verified | `ranking` — อันดับ 1/2/3 ได้ `rank_1_s`/`rank_2_s`/`rank_3_s` · กรอบเก่าไม่ถูกแจก · ลำดับที่แจกตรงกับลำดับที่ตารางแสดงทุกตำแหน่ง · ช่วงอันดับอ่านจาก `frames` |

**เฟส 3 — ชื่อสาธารณะ และเลิกชื่อเล่นต่อห้อง**

| งาน | ผล | หลักฐาน |
|---|---|---|
| T-301 | ✅ Verified | `parsePublicName`: ตรวจอักขระควบคุมก่อน (PN-6) → นับ `[...raw].length` (PN-11) → regex สัญญา `/^[฀-๿a-zA-Z0-9_]{3,20}$/` ตรงตัวอักษร → `/^guest\d+$/i` (PN-5) · `public-name` 43/43 |
| T-302 | ✅ Verified | ตะเข็บเดียว `isNameAllowed` · รายการจาก `server/data/profanity/` (ที่มาเขียนกำกับ) + `PROFANITY_EXTRA_WORDS_FILE` เพิ่มคำโดยไม่ deploy · เตือนตอนบูตถ้ารายการว่าง (#30) |
| T-303 | ⏸ ติด Depends จริง | รอ T-1301 (`account_kind`) — AC ใหม่ "เฉพาะ member" ทำไม่ได้ถ้ายังไม่มีคอลัมน์ · การบังคับตั้งชื่อฉบับเว็บยังทำงาน (`public_name_set_at`) |
| T-305 | ✅ Verified | `nextGuestName()` = `'guest' || nextval('guest_name_seq')` · SEQUENCE มีจริงในฐาน · ไม่มีตัวนับในหน่วยความจำ |
| T-306 | ⏸ ติด Depends จริง | รอ T-303 · **หมายเหตุ**: ฝั่ง server ทำ PN-12 ไปแล้วตั้งแต่ฉบับเว็บ (`roomNameFor` ไม่อ่าน `nickname` · ไม่มี `MAX_NICKNAME_LENGTH`) · ที่ยังขาดตาม AC ใหม่คือ **แก้เทสต์ที่ยังส่ง `nickname`** (`coins-regression:101,116,125,132,194,196` · `profile-frames:243,252` · `public-name:127,139` ตั้งใจส่งเพื่อพิสูจน์ว่าถูกเมิน) |
| T-307 | ⏸ ติด Depends จริง | รอ T-306 · เทสต์ PN-* เดิมอยู่ใน `public-name` 43/43 |

**เฟส 5 🔒 — ถอดรูปโปรไฟล์จาก Google**

| งาน | ผล | หลักฐาน |
|---|---|---|
| T-501 | ✅ Verified | ไม่มี `refreshGooglePicture` · `PUBLIC_COLUMNS` และ `createWithGoogle` ไม่มี `google_picture` (พารามิเตอร์ `picture` หายทั้งตัว) · ฐานจริงไม่มีคอลัมน์แล้ว |
| T-502 | ✅ Verified (AV-1 · AV-3) | `publicAvatar()` ไม่มี branch ตาม kind ที่อ่าน URL — `ref` เป็น preset หรือ null · `parseAvatarChoice` รับ `letter`/`preset` เท่านั้น preset ต้องอยู่ในลิสต์ · **ข้อขัดกับ test-plan**: TP-501 ข้อ 1 คาดว่า `parseAvatarChoice('google')` → `{kind:'letter'}` แต่โค้ดตอบ **400** (รอบ 2026-09-19 ยืนยันพฤติกรรมนี้) — ถ้อยคำ `design.md` §3.3 อ่านได้สองทาง → #37 |
| T-503 | ✅ Verified · **🔒 ด่านระดับเฟสรอ `security`** | `findLeaderboard(limit)` ไม่มี `CASE avatar_kind` และไม่มีพารามิเตอร์ `viewerIsMember` · `leaderboardController` ไม่ส่งอะไรตามผู้เรียก · ไม่มี `viewerIsMember` ใน `server/`/`tests/`/`client/src` · `profile-frames` 68 เท่า baseline (R-6 ไม่ลด) |
| T-505 | 🚧 **blocked — ด่านของคน** (โค้ด ✅) | ไฟล์แยก `2026-09-13-drop-google-picture.sql` ขั้น 7→8→9 ตามลำดับ (ปลด CHECK เก่าก่อน backfill) รันซ้ำได้ · ฐาน dev ถูกรันไปแล้ว (มี `backups/users-before-drop-google-picture-20260914T004917.sql`) และตรงสัญญา · **แต่**: ขั้นที่ถอยไม่ได้นี้ **อยู่ในรายการ `db:init` อัตโนมัติ** ทั้งที่หัว `db-init.js` เขียนว่าขั้นที่ถอยไม่ได้ "ไม่อยู่ในรายการนี้" และ `design.md` §4 ว่าขั้น 7/9 "ต้องรันเมื่อคนตัดสินใจแล้วเท่านั้น" · QA ยืนยันการอนุมัติการรันบน dev ไม่ได้ → คนยืนยัน + กำหนดวิธีรันบน production (ผูก T-2301) |
| T-506 | ✅ Verified · 🔒 ด่านระดับเฟส | สแกนทั้ง payload ของ `/api/leaderboard` ไม่มี `displayName`/`email` (เทสต์ใน `profile-frames`) · ชุดฟิลด์ LB-2 ฉบับใหม่ (`seasonPoints`) เป็นของ T-1902 |

**เฟส 15 — ถอดท่อเหรียญจากเกม (เฉพาะงานของขั้น A + T-1504 เท่าที่ทำ)**

| งาน | ผล | หลักฐาน |
|---|---|---|
| T-1501 | ✅ Verified | `recordGameResults` ไม่แตะ `coin_transactions`/`coin_balance` เลย คืน `{ userId, resultId }` · ไม่มี `coinAwards`/`COINS_EARNED`/`emitCoinAwards` ใน `server/` · `FREE_COIN_REASONS = ['ad_reward']` · `COIN_GAME_REWARD` ถอดจาก `env.js`/`.env.example` · `game_reward` ยังอยู่ใน CHECK + label "(กติกาเก่า)" · เทสต์ `coin-faucet`/`mode-rewards` ถูกกลับด้านตาม AC · **ส่วนที่ตรวจ label เทียบ CHECK ยังอยู่** (`coin-faucet:165` — T-1302 พึ่ง) · SUITES อัปเดต · M1 พิสูจน์ว่าเทสต์จับการถอยหลังได้ทุกเส้น · การถอด `FOR UPDATE`: invariant ยังถูก (P2) แต่เจอ deadlock เมื่อสมาชิกซ้ำกันข้ามเกม → #35 (ไม่ขัด AC — ไม่มีเหรียญให้ล็อกแล้ว) |
| T-1502 | ✅ Verified | ไม่มี `GAM_*` · `gamNetworkCode`/`gamRewardedAdUnit` · provider `'gam'` · `AD_REWARD_MIN_WATCH_SECONDS`/`minWatchSeconds` ในโค้ด server · `activeProvider()` เหลือ `mock` (dev) หรือ null · `ADSENSE_*` และ `OMISE_*` **ยังอยู่** ตามที่ AC สั่งห้ามแตะ · เทสต์ min-watch ใน `coins-regression` ถูกแก้ (ยืนยันว่าตั๋วไม่มี `minWatchSeconds`) · cooldown default ยัง 60 — **ถูกต้อง**: การตั้งเป็น 0 อยู่ใน AC ของ T-1602 ไม่ใช่งานนี้ · M2 พิสูจน์ด่านกันถอยหลัง |
| T-1503 | ⏸ ติด Depends จริง | รอ T-801 · T-804 · **T-1301** (`guest_allowed` ยังไม่มีในฐาน) · **T-1402** · 🔒 รายตัว |
| T-1504 | ⏸ ทำได้บางส่วน — ส่วนที่เหลือติด Depends | ข้อ 1 (เล่นจบทุกโหมด/ห้อง/คิวไม่ได้เหรียญ สถิติยังขึ้น) ✅ จาก 4 ชุด + M1 · ข้อ 2–3 (ไม่มีคีย์ที่ถอด · ไม่แตะ `ADSENSE_*`/`OMISE_*`) ✅ `removed-keys` 23/23 + M2 · **ข้อ 4–6 (`guest_allowed` 403 · `hardMode.js` · แอดมิน `headsup_cat_*`) รอ T-1503** |

**สรุปขอบเขต 25 งาน**: ✅ **17** (T-101 102 103 104 · 201 202 203 206 · 301 302 305 · 501 502 503 506 · 1501 1502) · 🚧 ด่านของคน **2** (T-204 · T-505) · ⏸ ติด Depends จริง **6** (T-105 107 205 303 306 307) · ❌ **0**
· **ตรวจ Depends ของงานที่รายงานว่าติดแล้ว — จริงทุกข้อ**: T-1304 · T-1401 · T-1301 · T-1402 · T-1902 ยังไม่มีโค้ด/คอลัมน์ในระบบ (ฐานยังไม่มี `account_kind`/`guest_allowed`/`rank_points`) · T-801/T-804 มีโค้ดฉบับเว็บแต่ `plan.md` ยัง `pending` (PQ-4 — ไม่อยู่ในรอบนี้)

---

## Issues Found

| # | ระดับ | เรื่อง | จุด | ส่งให้ |
|---|---|---|---|---|
| #35 (ใหม่) | Minor | `recordGameResults` เขียนสมาชิกตามลำดับ `turnOrder` → สองเกมที่จบพร้อมกันและมีบัญชีซ้ำกัน ≥2 คนในลำดับสลับกัน เกิด deadlock → Postgres ตัดทรานแซกชันหนึ่งทิ้ง → **สถิติของทั้งเกมนั้นหายเงียบ ๆ** (P2: 14/20) · invariant ไม่พัง · เกิดได้เมื่อบัญชีเดียวอยู่สองห้องพร้อมกัน (สองแท็บ/สองเครื่อง) — โอกาสต่ำ | `server/src/db/repositories/playerRepository.js:41` (`for … of members` ไม่เรียงลำดับ) | `backend-engineer` — เรียง `members` ตาม `userId` ก่อนเขียน (ทางที่ถูกที่สุด) · ไม่บล็อก |
| #36 (ใหม่) | Low | คอมเมนต์/เอกสารในโค้ดล้าหลังกติกา: (ก) `db-init.js:13` บอกว่าขั้นที่ถอยไม่ได้ (7–9) "ไม่อยู่ในรายการนี้" แต่บรรทัด 14–16 ใส่ `2026-09-13-drop-google-picture.sql` ไว้ใน `MIGRATIONS` — คอมเมนต์ขัดกันเอง (ข) `.env.example` เหนือ `ADS_REWARDED_ENABLED` ยังบอก "ท่อรายได้คือแบนเนอร์ ไม่ใช่ rewarded" + เช็กลิสต์ F-4.3 ซึ่งกลับด้านแล้ว 2026-11-25 (ค) `2026-09-12-membership-rules.sql:97` เรียก `game_reward` ว่า "ท่อเหรียญฟรีทางหลัก" | `server/scripts/db-init.js:13-16` · `.env.example:29-30` · `2026-09-12-membership-rules.sql:97` | (ก) `devops` ที่ T-2301 · (ข)(ค) `backend-engineer` ตอนทำ T-1604/T-1301 |
| #37 (ใหม่) | Low | TP-501 ข้อ 1 คาด `parseAvatarChoice('google')` → `{kind:'letter', ref:null}` แต่โค้ดตอบ 400 · `design.md` §3.3 "`'google'` → `'letter'` (คืน `{ kind: 'letter', ref: null }`)" อ่านได้ทั้ง "แปลงค่าที่ส่งมา" และ "เปลี่ยนตัวเลือก" · AV-1 ("2 แบบเท่านั้น") เข้ากับการปฏิเสธมากกว่า · QA ไม่ตัดสินแทน | `server/src/api/validators/profileValidator.js#parseAvatarChoice` · `test-plan.md` TP-501 | `system-analyst` ยืนยันความหมาย → `test-planner` ปรับ TP-501 (หรือ `backend-engineer` ถ้า SA ว่าต้องแปลง) |
| ข้อสังเกต | Info (ยอมรับตาม MA-1) | `client/` (Vite ที่เลิกพัฒนา) ยังอ่าน `issued.minWatchSeconds` (`RewardedAdModal.jsx:51-52`) → ถ้าเปิด rewarded + mock บน dev กล่องโฆษณาจะนับถอยหลังเป็น `NaN` ไม่จบ · ตัวฟัง `coinsEarned` (`GameContext.jsx:691`) ไม่มีใครยิงแล้ว (ไม่เสียหาย) · ปิดอยู่โดยค่าตั้งต้น (`ADS_REWARDED_ENABLED=false`) | `client/src/components/RewardedAdModal.jsx` · `client/src/GameContext.jsx` | ไม่ส่ง — MA-1 · ใช้เป็นแหล่งอ้างอิงพฤติกรรมอ่านโค้ดได้ตามเดิม |
| ข้อสังเกต | Info | เส้น mock claim ขึ้นเงินได้ทันทีหลังขอตั๋ว (ไม่มีเวลาดูขั้นต่ำแล้ว) — บน production ปิดสองชั้น (`AD_MOCK_REWARDED` อยู่ใน `FATAL_IN_PRODUCTION` · `ADS_REWARDED_ENABLED` ค่าตั้งต้น false · ไม่มี provider อื่น → 503) · ถูกแทนที่ทั้งเส้นที่ T-1602/T-1604 | `ads/adRewardService.js` | `security` ดูประกอบ (ด้านล่าง) |

Open Issue เดิมที่สถานะเปลี่ยนในรอบนี้: **#4 ปิด** (มี `test-plan.md` แล้ว) · #1 #9 #26 #33 ได้หมายเหตุใหม่ (ดูตาราง Open Issues) · #32 #34 ไม่ได้แตะ (ไม่มีใครอ้างว่าแก้ · ไม่อยู่ในขอบเขต)

### สิ่งที่ `security` ต้องดู (QA ไม่ปิดด่านความปลอดภัย — มีเพียง `security` ที่ปิดได้)

1. **🔒 ด่านระดับเฟส 5** (`plan.md` ยังติดไว้หลังจัดเฟสใหม่): T-503 (ถอด `viewerIsMember` — LB-6 · R-6) และ T-505 (DROP COLUMN) บนต้นไม้ปัจจุบัน · `security` ปลดธงสองงานนี้ไปเมื่อ 2026-09-20 (`security.md` "สิ่งที่ตรวจแล้วว่าทำถูก" แถวเฟส 5) — QA ไม่พบการแก้ `findLeaderboard`/`publicAvatar`/`leaderboardController` หลังจากนั้น แต่ยืนยันด้วย git ไม่ได้ (ทั้งหมดยังไม่ commit) จึงต้องให้ `security` ยืนยันซ้ำว่ายังใช้ผลเดิมได้
2. **T-1502 ถอดเวลาดูขั้นต่ำ** ซึ่ง `security.md` #3 เคยอ้างเป็น "หลักฐานเดียว" ของการดูโฆษณา → ยืนยันว่าไม่มีทางได้เหรียญบน production (ข้อสังเกตด้านบน) · และตัดสินสถานะ #3 เองหลัง provider `gam` ถูกถอดทั้งคลาส
3. **รูป response ที่เปลี่ยน** — `POST /api/ads/rewarded/ticket` (ไม่มี `minWatchSeconds`) และ `GET /api/ads/config` (`rewarded`: `enabled` `provider` `coins` `dailyCap` `cooldownSeconds`) — ไม่มีค่าลับ ตามที่ QA อ่าน
4. **ล่วงหน้าสำหรับ T-1402** (ไม่ใช่ขั้น A): `recordGameResults` ยังกรองด้วย `r.userId` — ทันทีที่ guest มี `userId` (T-1401) สถิติ guest จะลงตารางฤดูกาลผิด RK-12 · R-16 🔒

---

## Unverified Behaviour — รอบนี้

รายการเต็มที่สะสมข้ามรอบอยู่ใน `## Unverified Behaviour — undeployed phases` ด้านล่าง (ข้อ 26–30 เพิ่มจากรอบนี้)

กฎที่รอบนี้ **อ่านแล้วแต่ไม่มีเทสต์ที่ commit ไว้รันซ้ำ** (รายละเอียดในข้อที่อ้าง):

- TP-202 ข้อ 2 — ทรานแซกชันเดียวเมื่อขั้นที่สองล้ม · และเกมที่จบพร้อมกัน (probe ของ QA เท่านั้น · ข้อ 26 · #35)
- D-7 / R-16 — ด่านที่ใช้ "มี `userId`" ในเส้นทางที่ T-1402 ต้องแก้ (ข้อ 27)
- พฤติกรรม `client/` เว็บเก่าหลังเปลี่ยน response (ข้อ 28 · ยอมรับตาม MA-1)
- ขั้นที่ถอยไม่ได้ T-204/T-505 บนฐานอื่นนอกจาก dev และ `season:reset` ที่ยังรันซ้ำได้ (ข้อ 29)
- เส้น mock rewarded บน `NODE_ENV=production` จริง (ข้อ 30 · ข้อ 5)

---

## Review Outcome

**Status:** ⚠️ Partial (FULL)

**ทำไมไม่ใช่ Verified**: ขั้น A ยังไม่ครบ — 6 งานติด Depends ของขั้น C/D จริง (ไม่ใช่ช่องว่างของ DEV) และ 2 งานเป็นด่านของคน (T-204 · T-505) · เฟส 5 ยังติด 🔒 ที่มีแต่ `security` ปลดได้ · ตามกติกา autonomous มีแต่รอบ FULL ที่ Verified ทุกงานเท่านั้นที่ไปต่อได้เอง
**ทำไมไม่ใช่ Failed**: ทุกงานที่ทำได้ในขั้น A ผ่านเทียบ AC + สัญญา (17 งาน) · สวีปกลไกเขียวทั้งชุด · mutation พิสูจน์ว่าเทสต์ของงานใหม่จับการถอยหลังได้ · ข้อบกพร่องที่เจอ (#35 Minor · #36/#37 Low) ไม่ทำให้ AC ข้อไหนตก

**การตัดสินที่ต้องให้คนทำ** (agent ทำแทนไม่ได้):

| # | ต้องตัดสิน | ใคร |
|---|---|---|
| 1 | รับผลรอบนี้ (17 ✅) แล้วให้ไปขั้น B/C ต่อ (T-1201 → T-1202 → T-1301…) **หรือ** ส่ง #35 กลับ `backend-engineer` ก่อน (ไม่บล็อก) | ผู้ใช้ |
| 2 | **T-204**: ยืนยันว่าการรีเซ็ตฤดูกาลบนฐาน dev เมื่อ 2026-09-19 ได้รับอนุมัติ · ถือว่างานนี้จบแล้วหรือไม่ (ฤดูกาลนั้นปิดไปแล้ว) · และจะให้ `season:reset` รันได้ต่อไหม (ตอนนี้ `--confirm` จะลบสถิติของฤดูกาลที่ 3 ทันที) | ผู้ใช้ → `project-manager` |
| 3 | **T-505**: ยืนยันการรัน DROP `google_picture` บนฐาน dev (2026-09-14 · มี backup) · และวิธีรันขั้นที่ถอยไม่ได้บน production (ตอนนี้อยู่ใน `db:init` อัตโนมัติ — ผูกกับ T-2301) | ผู้ใช้ → `devops` |
| 4 | แถว `games` ที่ชุดทดสอบสร้างค้าง (#33 ข — +22 แถวรอบนี้) ลบหรือเก็บ | ผู้ใช้ |
| 5 | ยืนยันวันที่ของรอบนี้ (ใช้ 2026-11-26 จากสภาพแวดล้อมของ session) | ผู้ใช้ |

**ผู้รับงานต่อ**: `security` (ด่านเฟส 5 + ข้อ 2–3 ด้านบน) · `backend-engineer` (#35 · ขั้น C เมื่อผู้ใช้อนุญาต) · `system-analyst` → `test-planner` (#37) · session ฝั่ง Knowledge relay ตาราง 2026-11-26 ใน `## Knowledge sync`
