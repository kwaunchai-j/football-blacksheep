# review/phase-8.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-11-26 (วันที่จากสภาพแวดล้อมของ session — ผู้ใช้ยังไม่ได้ยืนยัน)
โดย `qa-engineer` ตาม `policies/documentation.md` §4 — ถูกแทนที่ด้วยรอบ verify **2026-11-26 (TARGETED รอบสอง · แก้ของ `devops` สองรอบต่อ sec #28 · #30 · #31)** ใน `review.md`
· ไม่มีใครเปิดไฟล์นี้ตอนเริ่มงานตามปกติ · สถานะล่าสุดของ Open Issue อยู่ใน `review.md` เสมอ

---

## Verification Summary — 2026-11-26 (TARGETED · แก้ของ `devops` เฟส 25 + T-402/404/801/1001/1002 เทียบ AC)

**ผู้ตรวจ**: agent `qa-engineer` · **โหมด**: **TARGETED** · **effort**: คำสั่งไม่ได้ระบุ → ทำเต็มภายในขอบเขต (สวีปกลไกทั้งชุด + cluster ชั่วคราว + mutation 9 ชุด + probe อ่านอย่างเดียวบนฐาน dev)
· **วันที่**: 2026-11-26 — **วันที่จากสภาพแวดล้อมของ session ผู้ใช้ยังไม่ได้ยืนยัน**
· รอบก่อนหน้านี้ที่ถูกตัดกลางทางเพราะโควตา API ไม่ได้เขียนอะไรลงไฟล์นี้ — รอบนี้เริ่มใหม่ทั้งหมด

**ขอบเขต** (ตามคำสั่ง ไม่ได้ขยายเงียบ ๆ):
- **A — แก้ของ `devops` ต่อ runner เฟส 25**: T-2504 (⚠️ ในรอบ FULL เพราะ #39) · #39 (= `security.md` #25) · `security.md` #26 · #28 · #40 · #36 (ง)(จ)
- **B — `backend-engineer` ตรวจงานเดิมเทียบ AC ปัจจุบัน**: T-402 · T-404 · T-801 · T-1001 · T-1002 (โค้ดทำไว้แล้ว — รอบนี้แก้ `walletController.historyItem` + เพิ่มเทสต์)
- **นอกขอบเขต**: T-2501…T-2503 · T-2505…T-2508 (คงผลรอบ FULL) · เคส guest token ของ TP-404 ข้อ 1 (ต้องรอ T-1303/T-1401) · `.env.example:29-30` (#36 ข — T-1604)

**เกณฑ์ที่ใช้เทียบ** (Knowledge repo · อ่านจริงรอบนี้): `design.md` — `§4.2` (MR-4 · 5 · 6 · 7 · 10 · 12 · MR-AC-5 · checksum ใน DDL ของ `schema_migrations`) · `§3.8` IT-1…IT-9 · `§3.9` CF-4/5/10/11/12 + คิวรีเพดาน · `§3.10` CH-1…CH-5 · `§3.12` MD-1…MD-10 · Data Model `§2.4` · `§2.8`
· `plan.md` — แถว T-402 · T-404 · T-801 · T-1001 · T-1002 · T-2504 · `test-plan.md` — TP-402 · TP-404 · TP-801 · TP-1001 · TP-1002 (TP-2504 ไม่มีในเอกสาร — เคสของ T-2504 อยู่ใน TP-2507 / MR-AC-8/9)
· `security.md` #25…#31 (Target repo) — #25 · #26 ปิดโดย `security` แล้ว · #28 เปิดแบบแคบลง · #30 · #31 ใหม่ (Info)
· **Data Model อ่านเฉพาะส่วนที่ขอบเขตแตะ** (`§2.4` · `§2.8` · DDL `schema_migrations` ใน `§4.2`) — รอบ TARGETED ไม่ได้อ่าน `§2` ทั้งหมด (รอบ FULL เฟส 25 อ่านครบแล้ว · ไม่มีไฟล์ schema เปลี่ยนในรอบนี้นอกจากคอมเมนต์ #40)

**`deterministic_gate`**: คำสั่งไม่ได้แนบผลแบบมีโครงสร้าง → ถือเป็น **disabled** · QA รันสวีปกลไกเองทั้งชุด

| คำสั่ง | ผล (QA รันเอง 2026-11-26) |
|---|---|
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm run build` | exit 0 |
| `npm test` | exit 0 · **ผ่านครบ 9 ชุด** (8 → 9: `clue-censor.test.js` ใหม่ 21/21) · ข้าม 11 ชุดที่ต้องใช้ DB ตามออกแบบ |
| `npm run test:db` + `MIGTEST_ADMIN_URL` → **cluster PostgreSQL 17.4 ชั่วคราวของ QA** (port 54335 · trust · ใน scratchpad `qa3` · **หยุดและลบแล้ว**) | exit 0 · **ผ่านครบ 20 ชุด** · `migrate.test.js` **202/202** (172 → 202) · `coin-faucet` 49/49 · `items` 43/43 · `moderation` 42/42 · ไม่มีฐาน `fbs_migtest_*` ค้าง |
| `node tests/migrate.test.js` ค่าตั้งต้นของเครื่องนี้ | ไม่ได้รันซ้ำ — #38 ยังเปิดและไม่มีอะไรเปลี่ยน (role `fbs_app` ยังไม่มี CREATEDB) |
| `node .claude/scripts/static-analysis-gate.js` | **PASS** (lint · typecheck · build · test · security_scan · dependency_scan ok · format skip) — ด่าน `test` = `npm test` ไม่ครอบชุด DB |
| `node .claude/scripts/check-schema-contract.js` | ใช้ไม่ได้ ("No schema.prisma found") — D-1/R-8 · เทียบ `§2.8` ด้วย `moderation.test.js` [0] บนฐานจริงแทน (ไม่ใช่การข้าม) |
| `node .claude/scripts/check-status-sync.js` | "nothing to check" — ฝั่ง DEV ไม่มี `plan.md` (three-repo mode) |
| ฐาน dev — `db:migrate -- --status` | exit 2 · สถานะ **legacy** (ตามคาด — T-2508 ยังไม่รัน) · อ่านอย่างเดียว |
| ฐาน dev — `db:migrate -- --baseline --dry-run` | exit 0 · ลายนิ้วมือ 8/8 · **checksum ใหม่ `2f9271aadf73…`** (เดิม `0876acf5ed82…`) — ตรงกับ `checksumOf(0001_baseline.sql)` ที่ QA คำนวณเอง · ไม่ได้เขียนอะไร |

**ผลต่อฐาน dev** (อ่านอย่างเดียว หลังรอบ): ไม่มี `schema_migrations` · `users` 1 · `seasons` 3 · ไม่มีแถว `item_catalog` `qa%` · ไม่มีบัญชี `qa-%@example.test` · ไม่มี `user_items` กำพร้า · `games` 537 → **617** (+80 จาก `test:db` 1 รอบ + mutation run 3 รอบของชุด DB) → #33 (ข)

### Probe และ mutation ที่ QA รันเอง (สคริปต์อยู่ใน scratchpad · ไม่ได้แก้ไฟล์จริง — mutation ใช้ preload แทนเนื้อไฟล์ตอนโหลด)

| # | สิ่งที่ทำ | ผล |
|---|---|---|
| P1 (#39 end-to-end) | ฐาน tracked บน cluster ชั่วคราว · URL `postgresql://postgres:changeme@localhost:1/qa39?port=54335` (authority ชี้พอร์ตที่ไม่มีอะไรฟัง · `?port=` ชี้ฐานจริง) · ไฟล์ `0002` ติดป้าย irreversible `DROP TABLE qa_victim` (มีแถว 4242) + `--allow-irreversible` | exit 0 · log `ฐานเป้าหมาย: localhost:54335/qa39` · **`pg_dump` สำรองฐานเดียวกับที่ migrate** (40,474 ไบต์ มี `CREATE TABLE public.qa_victim` และค่า 4242) · `backup_file` ชี้ไฟล์ที่มีจริง · ตารางถูก DROP หลังสำรองเท่านั้น — **ผลของรอบ FULL (dump ฐานผิดตัวแล้วรายงานสำเร็จ) ไม่เกิดอีก** |
| P2 (#39 ฟังก์ชัน) | `postgresql://u:changeme@localhost:5432/appdb?host=db.prod.example.com&port=6543` | `isProductionTarget` = **true** · `describeTarget` = `db.prod.example.com:6543/appdb` · `connectionEnv` = `PGHOST=db.prod.example.com` `PGPORT=6543` — สามจุดเห็นเป้าหมายเดียวกับไดรเวอร์ |
| P3 (#39 URL เสีย) | `migrate()` กับ `mysql://…` · `postgres://u@localhost:5x/d` · `host=localhost dbname=d` · ว่าง · และ CLI จริง `DATABASE_URL=mysql://… db-migrate.js --status` | exit 2 `bad_database_url` ทุกตัว (ว่าง = `no_database_url`) · ไม่ throw · CLI exit 2 พร้อมข้อความ ไม่มีรหัสผ่านใน output |
| P4 (scheme) | grep `DATABASE_URL` / `postgres(ql)://` ทั้ง repo (ยกเว้น `node_modules`/`_docs`) · `.env` (เฉพาะ scheme) | ใช้ `postgresql://` ทุกที่: `.env.example:2` · `.env` · `docker-compose.yml` (ไม่มี URL — README ให้ตั้งเอง) · `pool.js` ไม่ผ่าน `resolveTarget` (ไม่กระทบแอป) → **การปฏิเสธ scheme อื่นไม่ทำให้การใช้งานจริงใดพัง** · ข้อสังเกต: รูป keyword ของ libpq (`host=… dbname=…`) ที่ `pg` รับได้ถูก runner ปฏิเสธ — fail-closed (exit 2) และไม่มีใครใช้ · ด่านบูตบน dev ไม่กระทบ (`getStatus` ไม่เรียก `resolveTarget`) แต่ `isProductionTarget` ของรูปนั้น = true → บน dev จะบูตไม่ขึ้นถ้าฐานไม่ตรง (เข้มไว้ก่อน — ยอมรับได้) |
| M-39 | `connectionTarget.js`: `parse()` → อ่าน authority ของ `new URL` (พฤติกรรมก่อนแก้) | **ถูกจับ** — `migrate.test.js` ส่วน `security.md #25 / review #39` ล้ม (ดูตารางผล mutation ด้านล่าง) |
| M-26 | `pgDump.js`: ตัดด่าน `size === 0` | **ถูกจับ** (ดูด้านล่าง) |
| M-28cr | `normalizeForScan` ไม่แปลง CR เดี่ยว | **ถูกจับ** (ดูด้านล่าง) |
| M-28split | `either()` ใช้แค่ฉบับเก็บ string (ตัดฉบับ `blankLiterals:'strings'`) | **ถูกจับ** (ดูด้านล่าง) |
| M-28merge | ถอดรูปแบบ `MERGE … DELETE` | **ถูกจับ** (ดูด้านล่าง) |
| M-404 | `historyItem()` ใส่ `id` กลับ | **ถูกจับ** — `coin-faucet` 48/49 · FAIL "ชุดคีย์ของแต่ละ item ตรงเป๊ะ … (ไม่มี id)" |
| M-402 | คิวรีเพดาน `amount > 0` → `amount <> 0` | **ถูกจับ** — `coin-faucet` 47/49 · FAIL "แถว ad_reward ที่ amount < 0 ไม่นับ" + "item_purchase / admin_adjust ไม่นับ" |
| M-801 | `itemRepository.purchase` ไม่ใช้ทรานแซกชัน (ส่ง pool แทน client) | **ถูกจับ** — `items` 39/42 · FAIL "เหรียญไม่ถูกหัก (60 → 57)" · "ไม่มีบรรทัด item_purchase ค้าง" · "ซื้อด้วย key เดิมได้หลังแก้ต้นเหตุ" |
| M-1002 | `nameFilter.js` `CENSOR = '***'` → `'###'` | **ถูกจับ** — `clue-censor` FAIL 2 ข้อ (คำใบ้ใน `room.clues` · ตัวอย่างอังกฤษ) |

**ผล mutation ของ runner** (รัน `migrate.test.js` บน cluster ชั่วคราว 5 ชุดพร้อมกัน — ทุกชุดพิมพ์ผล check ครบแล้วจึงไปค้างที่ขั้นลบฐานชั่วคราวตอนจบ เพราะ `DROP DATABASE … WITH (FORCE)` 5 โปรเซสพร้อมกันบน Windows รอ IPC — QA หยุดโปรเซสเองแล้วหยุด/ลบ cluster · เป็นผลของการรันขนานของ QA ไม่ใช่ข้อบกพร่อง · รอบปกติไม่ขนาน `test:db` เหลือฐานชั่วคราว 0):

| mutation | FAIL ที่เทสต์จับได้ |
|---|---|
| M-39 (อ่าน authority แทน `parse()`) | 7 — `?host=db.prod…` → production · `?host=localhost` เหนือ authority ไกล · socket · อ่านไม่ได้ → production · `describeTarget` · `connectionEnv` (`PGHOST=localhost PGPORT=5432` ผิด) · เทสต์พังกลางทาง |
| M-26 (ตัดด่านไฟล์ว่าง) | 2 — pg_dump ปลอม exit 0 ไม่เขียนไฟล์ · เขียนไฟล์ว่าง |
| M-28cr (ไม่แปลง CR เดี่ยว) | 2 — CR เดี่ยวซ่อน `DROP TABLE` · ซ่อน `COMMIT` |
| M-28split (ตัดฉบับล้าง string) | 1 — `ADD c DEFAULT 'a;b', DROP col` |
| M-28merge (ถอดรูปแบบ MERGE) | 1 — `MERGE … WHEN MATCHED THEN DELETE` |

### Contract checks — ขอบเขต A (เทียบโค้ดจริง)

| ข้อ | ผล | หลักฐาน |
|---|---|---|
| **#39 / sec #25** — runner อ่านเป้าหมายด้วยตัวอ่านเดียวกับไดรเวอร์ | ✅ | `server/src/db/connectionTarget.js` `resolveTarget()` ห่อ `pg-connection-string.parse()` · ใช้โดย `migrate.js` `describeTarget` (`:266`) · `hostOf` (`:283`) → `isProductionTarget` (`:299`) และ `pgDump.js` `connectionEnv` (`:34`) — ไม่มีจุดใดอ่าน URL เอง (`grep new URL` ใน `server/src/db` ไม่พบ) · P1 · P2 · M-39 |
| `newClient()` ใน `try` · URL เสีย = exit 2 | ✅ | `migrate.js:538-543` ตรวจ `resolveTarget` ก่อนทุกอย่าง → `bad_database_url` exit 2 · `:555` `newClient` อยู่ใน `try` · P3 (รวม CLI จริง) |
| ปฏิเสธ scheme ที่ไม่ใช่ `postgres(ql)://` | ✅ ไม่กระทบการใช้งานจริง | P4 · MR-10 ไม่ได้กำหนดรูป URL — การปฏิเสธเป็น fail-closed |
| **sec #26** — dump ต้องได้ไฟล์ไม่ว่าง · timeout 600000 ms + SIGKILL · จุดฉีด spawn สำหรับเทสต์ | ✅ | `pgDump.js:15` `DUMP_TIMEOUT_MS = 10*60*1000` · `:73-77` `timeout` + `killSignal:'SIGKILL'` · `:83-88` หมดเวลา/exit≠0/ไฟล์ไม่มีหรือว่าง → ลบไฟล์แล้ว throw · `migrate.js:639` ส่ง `spawn: o.spawnPgDump` — ผู้เรียกจริงเดียว (`scripts/db-migrate.js`) ไม่ส่งคีย์นี้ (ยืนยันตรงกับ `security.md` รอบตรวจซ้ำ ข้อ 5) · M-26 · ข้อที่เหลือเป็น sec #31 (ข) Info |
| **sec #28** — `normalizeForScan()` แปลง CR เดี่ยว · `normalizeSql` (checksum) ไม่เปลี่ยน | ✅ **การไม่ทำตามข้อเสนอของ `security` ถูกต้อง** | สัญญาคือ DDL ของ `schema_migrations` ใน `§4.2`: `checksum … -- sha256 หลังตัด BOM และแปลง CRLF→LF` + MR-AC-5 — ถ้าแปลง CR เดี่ยวใน `normalizeSql` ด้วย checksum จะไม่ใช่นิยามในเอกสารอีก · ความเสี่ยงที่ `security` ห่วง ("ตัวตรวจกับตัวรันเห็นไฟล์ต่างกัน") ไม่เกิด เพราะ PG เองจบคอมเมนต์ `--` ที่ `\r` ด้วย — ฉบับที่ใช้ตรวจ (CR→LF) จึงตีความเหมือน PG ส่วนไฟล์ที่ส่งให้ PG เป็นเนื้อเดิม · `findTransactionControl` ใช้ `normalizeForScan` ด้วย (`:197`) · เทสต์ "checksum ยังตามสัญญา MR-AC-5 … CR เดี่ยวไม่ถูกแปลงใน checksum" ผ่าน · M-28cr |
| รูปแบบใหม่: `MERGE … THEN DELETE` · `DROP OWNED` · `DROP TYPE/DOMAIN/EXTENSION … CASCADE` · `ADD … DEFAULT 'a;b', DROP col` | ✅ (ตามที่ขอ) | `migrate.js:176-191` · รูปที่ผูกด้วย `[^;]` ใช้ `either()` (ฉบับเก็บ string + ฉบับล้าง string) · M-28split · M-28merge · **#28 ยังไม่ปิด** — `security` พบทางหลบใหม่ 6 รูป (`DROP"b"` · `;` ใน `$$…$$` · `DROP FUNCTION … CASCADE` · ฯลฯ) ซึ่งอยู่นอกสิ่งที่ `devops` แก้รอบนี้ — QA ไม่ปิด finding ของ `security` |
| **#40** — ถ้อยคำคอมเมนต์ `0001_baseline.sql:338` · `:355` | ✅ | ตอนนี้เขียน "= ค่าเดิมจากฐาน dev — ราคายังไม่เคาะ ดู design UQ-7 / review #26" ทั้งสองจุด · ไม่มีคำว่า "ผู้ใช้ยืนยัน/เคาะ" เหลือในไฟล์ · **ค่าไม่เปลี่ยน**: MR-AC-2 ใน `migrate.test.js` (schema + `frames` ทุกคอลัมน์ + `item_catalog`) เท่ากับ legacy 9 ไฟล์ · checksum `2f9271aadf73539a…` |
| **#36 (ง)** `frameRepository.js:6` | ✅ ปิด | ชี้ `server/src/db/migrations/0001_baseline.sql` และบอกว่า `profile-frames.sql` อยู่ใน `legacy/` |
| **#36 (จ)** `.gitignore:29-30` | ✅ ปิด | คอมเมนต์ของ `backups/` อ้าง migration runner (MR-9/MR-11) · `season:reset` เหลือแค่ในวงเล็บ "ถูกถอดแล้ว" |

### Contract checks — ขอบเขต B (เทียบโค้ดจริง)

| ข้อ | ผล | หลักฐาน |
|---|---|---|
| **CH-2** ชุดคีย์ของ `items` ใน `GET /api/wallet/history` | ✅ | `walletController.js:24-32` `historyItem()` = `{ amount, reason, reasonLabel, balanceAfter, createdAt }` ตรงสัญญาเป๊ะ (CH-2 ระบุรายการคีย์ปิด — `id` ไม่อยู่ในนั้น) · ระดับบน `{ balance, dailyFreeCap, earnedFreeToday, items, nextCursor }` · M-404 |
| `GET /api/wallet` ยังส่ง `id` | ✅ ไม่ขัดสัญญา | `publicTransaction()` (`:35-37`) — CH-1…CH-5 กำกับเฉพาะ `/history` · ไม่ส่ง `reference` ทั้งสองเส้น · client `CoinHistoryModal.jsx` ไม่ได้ใช้ `id` (ไม่มี `rowKey`) |
| CH-1 · CH-4 · CH-5 · "ห้ามส่ง `reference`" | ✅ | `coin-faucet` [6] + [6.5]: 401 ไม่มี token · สแกน payload ดิบไม่มี `reference`/`ticket:`/`frame:`/`iap:` · cursor `(created_at, id)` กับ 7 แถวเวลาเท่ากันเป๊ะเดินครบไม่ซ้ำ · ไม่มี `OFFSET` · ยอดจาก `users.coin_balance` |
| **CF-4 · CF-5 · CF-12** คิวรีเพดาน | ✅ | `walletRepository.js:62-73` = คิวรีสัญญา `§3.9` (ใช้ `FREE_COIN_REASONS` = `['ad_reward']` แทนลิสต์ตายตัว — ค่าเท่ากัน) · [2.5]: 00:00:00 ไทยนับ · 23:59:59 เมื่อวานไม่นับ · ยอดลบไม่นับ · `signup_bonus`/`item_purchase`/`admin_adjust` ไม่นับ · ไม่มีตาราง/คอลัมน์ตัวนับแยก · M-402 |
| **IT-1 · IT-2** ซื้อของ: หักเหรียญ + upsert ในทรานแซกชันเดียว | ✅ | `itemRepository.js:57` `withTransaction` · [1.7] บังคับ upsert ล้มด้วย `qty = 2147483647` → ไม่เสียเหรียญ · ไม่มีบรรทัดค้าง · key เดิมซื้อได้หลังแก้ · M-801 |
| **IT-3** `reference` = `item:<key>` | ⚠️ **โค้ดต่างจากตัวอักษรของสัญญา — โดยตั้งใจ** | โค้ด `itemRepository.js:43-52` ใช้ `user:<id>:item:<key>` = ทางแก้ `security.md` #12 (ปิดโดย `security` 2026-09-20 — key ของสองบัญชีชนกันใน unique `(reason, reference)` ทำให้เห็นยอดของบัญชีอื่น) · `design.md` `§2.4` / IT-3 · `plan.md` T-801 · `test-plan.md` TP-801 ข้อ 2 ยังเขียน `item:<key>` · **QA ไม่ให้โค้ดชนะเอกสาร และไม่ส่งให้ engineer แก้กลับ (จะเปิดช่องโหว่ #12 อีก)** → **Open Issue #42 → `system-analyst`** แก้ IT-3/`§2.4` เป็น `user:<id>:item:<key>` แล้ว `test-planner` แก้ TP-801 ข้อ 2 |
| **§2.8** `player_reports` (T-1001) | ✅ | `moderation` [0] อ่านจากฐาน dev จริง: 11 คอลัมน์ ชนิด + nullable ตรง DDL · `reported_name` NOT NULL · index 2 ตัวตรง predicate · FK 2 ตัว `ON DELETE SET NULL` · CHECK ฝั่งผู้ถูกรายงาน → 23514 · ลบบัญชีแล้วแถวรายงานอยู่ · "รันซ้ำได้" ของ TP-1001 ไม่บังคับแล้วตาม MR-4 (ไฟล์อยู่ใน `0001_baseline.sql`) |
| **MD-1 · MD-2 · MD-4 · R-15** (T-1002) | ✅ | `clue-censor.test.js` 21/21 (ใน `npm test` · ไม่ใช้ DB): แทนเป็น `***` แล้วส่งต่อ · ชื่อกับคำใบ้ใช้ `nameFilter` ตัวเดียว · ทุกคำในรายการ "ชื่อถูกปฏิเสธ" ⇔ "คำใบ้ถูกเซ็นเซอร์" · 300 คำใบ้ อ่านไฟล์ 0 / ยิง DB 0 · ค่าจาก client เปลี่ยนผลไม่ได้ · ไม่มี broadcast `rawClues` · M-1002 · ลงทะเบียนใน `tests/run.js:21` (`needsDb: false`) |

## Verified File Manifest

ไฟล์ที่ QA เปิดอ่านจริงในรอบนี้ (ไม่ใช่แค่ grep):
`server/src/db/connectionTarget.js` (ทั้งไฟล์) · `server/src/db/pgDump.js` (ทั้งไฟล์) · `server/src/db/migrate.js` (`:55-200` · `:255-320` · `:505-570` · `:600-660` · `:734-750`) · `server/src/index.js` (`:10-40`) ·
`server/src/db/migrations/0001_baseline.sql` (`:336-356`) · `server/src/db/repositories/frameRepository.js` (หัวไฟล์) · `.gitignore` (`:27-31`) · `.env.example` (`:1-2` · `:27-32`) ·
`server/src/api/controllers/walletController.js` (`:20-70`) · `server/src/db/repositories/walletRepository.js` (`earnedFreeToday`) · `server/src/db/repositories/itemRepository.js` (`:40-96`) · `client/src/components/CoinHistoryModal.jsx` (รายการ) ·
`tests/migrate.test.js` (`:181-194` · `:535-660`) · `tests/coin-faucet.test.js` ([2.5] · [6.5]) · `tests/items.test.js` ([1.7] · cleanup) · `tests/moderation.test.js` ([0]) · `tests/clue-censor.test.js` (ผลรัน) · `tests/run.js` (SUITES)

---

## Per-Task Results

| งาน | ผล | หลักฐาน |
|---|---|---|
| T-2504 🔒 | ✅ **Verified** (ฟังก์ชัน) · 🔒 เฟส 25 ยังรอ `security` (#28 เปิด) | #39 แก้ครบทั้งสามผลของรอบ FULL: ตัดสิน production · log · `pg_dump` อ่านเป้าหมายจาก `parse()` ตัวเดียวกับไดรเวอร์ (P1 end-to-end: dump ฐานเดียวกับที่ migrate · P2) · URL เสีย = exit 2 (P3) · sec #26: ไฟล์ว่าง/ไม่มีไฟล์/หมดเวลา = ไม่รัน · mutation M-39 · M-26 ถูกจับ · `migrate.test.js` 202/202 · ด่านธง/`--confirm-production`/ข้อยกเว้น fresh ของรอบ FULL ไม่ถดถอย (MR-AC-8/9 ผ่าน) · **ข้อที่ยังเปิดไม่ใช่ของ T-2504 โดยตรง**: sec #28 (ตัวตรวจคำสั่งทำลาย = MR-7 ของ T-2501) · #30/#31 Info · #41 (ข) socket รอ SA |
| T-402 | ✅ **Verified** | คิวรีเพดาน = สัญญา `§3.9` · TP-402 ข้อ 1–4 มีเทสต์ผ่านจริง ([2.5]) · M-402 ถูกจับ |
| T-404 | ⚠️ **Partial** | CH-1 · CH-2 (ชุดคีย์เป๊ะ — `historyItem()`) · CH-4 · CH-5 · ห้ามส่ง `reference` ผ่านทั้งหมด ([6] · [6.5] · M-404) · **ขาด TP-404 ข้อ 1 ครึ่งหลัง** "token ของ guest → 200 เห็นเฉพาะรายการตัวเอง" — guest ยังไม่มีแถว `users` จนกว่า T-1303 / T-1401 (ตามที่ `backend-engineer` แจ้ง) · ไม่ใช่ข้อบกพร่องของโค้ด แต่ AC ยังพิสูจน์ไม่ครบ |
| T-801 | ⚠️ **Partial** | IT-1 · IT-2 (M-801 ถูกจับ) · IT-3 ข้อ "ไม่มี key → 400" ผ่าน · **`reference` ≠ ตัวอักษรของ IT-3** (`user:<id>:item:<key>` = ทางแก้ sec #12 ที่ปิดแล้ว) → **#42 → `system-analyst`** — QA ไม่ตัดสินแทนเอกสาร และไม่ส่งโค้ดกลับไปแก้ |
| T-1001 🔒 | ✅ **Verified** (ฟังก์ชัน) · 🔒 เฟส 10 ยังรอ `security` ตามแถวเดิม | `§2.8` ตรงฐานจริงทุกช่อง (`moderation` [0]) · TP-1001 |
| T-1002 | ✅ **Verified** | TP-1002 ข้อ 1–4 · `clue-censor.test.js` 21/21 · M-1002 ถูกจับ |

**สรุปขอบเขต 6 งาน**: ✅ **4** (T-2504 · T-402 · T-1001 · T-1002) · ⚠️ **2** (T-404 — รอ T-1303/T-1401 · T-801 — #42 SA) · ❌ **0**

---

## Issues Found

| # | ระดับ | เรื่อง | จุด | ส่งให้ |
|---|---|---|---|---|
| #42 (ใหม่) | Info → SA (contract gap) | **IT-3 / `§2.4` / TP-801 ข้อ 2 เขียน `reference = item:<key>` แต่โค้ดใช้ `user:<id>:item:<key>`** ซึ่งเป็นทางแก้ `security.md` #12 (ปิด 2026-09-20) — เอกสารไม่ได้ตามการแก้ความปลอดภัยที่ปิดแล้ว · ถ้าใครทำตามตัวอักษรของ IT-3 จะเปิด #12 อีก | `server/src/db/repositories/itemRepository.js:43-52` · `design.md` `§2.4` · IT-3 · `plan.md` T-801 · `test-plan.md` TP-801 ข้อ 2 | `system-analyst` (amend IT-3/`§2.4`) → `test-planner` (TP-801) |
| #39 (ปิด) | — | แก้แล้ว — `security` ปิด #25 · QA ยืนยันด้วย P1–P3 + M-39 | `connectionTarget.js` · `migrate.js` · `pgDump.js` | — |
| #40 (ปิด) | — | ถ้อยคำแก้แล้ว ค่าไม่เปลี่ยน · checksum ใหม่ `2f9271aadf73…` | `0001_baseline.sql:338` · `:355` | ผู้ใช้ดู checksum ใหม่ตอน T-2508 |
| #36 (แคบลง) | Low | (ง)(จ) ปิด · เหลือ (ข) `.env.example:29-30` | `.env.example` | `backend-engineer` ตอน T-1604 |

ข้อที่ไม่ได้เปลี่ยน: #38 (ยังแดงโดยค่าตั้งต้น — ต้องให้คนตัดสิน) · #41 · #33 (ข) ได้ตัวเลขใหม่ (617)

### สิ่งที่ `security` ต้องดู (QA ไม่ปิดด่านความปลอดภัย — มีเพียง `security` ที่ปิดได้)

1. **🔒 เฟส 25** — #25 · #26 ปิดแล้วโดย `security` · ผลรอบนี้ของ QA สอดคล้อง (P1–P3 · M-39 · M-26) · **#28 ยังเปิด** (ทางหลบ 6 รูปที่ `security` พบหลังการแก้) — `devops` แก้เฉพาะรายการเดิม 4 ข้อ ซึ่ง QA ยืนยันว่าทำงานและมีเทสต์จับ
2. การที่ `normalizeSql` (checksum) ไม่แปลง CR เดี่ยว ต่างจากข้อเสนอใน #28 — QA ตัดสินว่าถูกตามสัญญา (`§4.2` DDL + MR-AC-5) และไม่เปิดช่อง "ตรวจกับรันเห็นต่างกัน" เพราะ PG จบคอมเมนต์ที่ `\r` เอง · ให้ `security` ยืนยันในรอบตรวจซ้ำ #28
3. #30 (`PGSERVICE`/`PGHOSTADDR` ของ libpq) · #31 (ก) `pg-connection-string` ไม่ได้ประกาศเป็น dependency ตรง — ไม่ได้ถูกแก้รอบนี้ (Info · ต้องให้คนเคาะ)

---

## Unverified Behaviour — รอบนี้

รายการเต็มที่สะสมข้ามรอบอยู่ใน `## Unverified Behaviour — undeployed phases` ด้านล่าง (ข้อ 37 เพิ่มจากรอบนี้ · ข้อ 32 ได้หมายเหตุ)

- `pg_dump` หมดเวลา 600000 ms ของจริง — ทดสอบด้วย spawn ปลอม + `timeoutMs` สั้นเท่านั้น · `SIGKILL` บน Windows ไม่มีสัญญาณจริง (Node ใช้ TerminateProcess) — อ่านจากโค้ด (ข้อ 37)
- `?host=` ที่ชี้ไปเครื่องอื่นจริงผ่านเครือข่าย — P1 ใช้ `?port=` บนเครื่องเดียว · กรณี host ระยะไกลพิสูจน์ระดับฟังก์ชัน (P2) (ข้อ 32)
- TP-404 ข้อ 1 ครึ่ง guest — ยังไม่มีเส้นทางให้ทดสอบ (T-1303/T-1401)

---

## Review Outcome

**Status:** ⚠️ Partial (TARGETED)

**ทำไมไม่ใช่ Verified**: T-404 ยังพิสูจน์ AC ไม่ครบ (เคส guest — รอ T-1303/T-1401) · T-801 โค้ดต่างจากตัวอักษรของ IT-3 (#42 — ต้องให้ SA แก้เอกสาร) · เฟส 25 และเฟส 10 ยังติด 🔒 ที่มีแต่ `security` ปลดได้ (#28 เปิด) · รอบนี้เป็น TARGETED — ตามกติกา autonomous มีแต่รอบ FULL ที่ Verified ทุกงานเท่านั้นที่ไปต่อได้เอง
**ทำไมไม่ใช่ Failed**: ไม่มีข้อบกพร่องของโค้ดในขอบเขต · #39 · #40 · #36 (ง)(จ) แก้จริงและพิสูจน์ด้วยการรัน · mutation 9 ชุดถูกจับทุกชุด · `test:db` 20/20 ชุด (`migrate.test.js` 202/202) บน cluster ชั่วคราว

**การตัดสินที่ต้องให้คนทำ** (agent ทำแทนไม่ได้ — ไม่ได้ถามผู้ใช้ตามคำสั่ง):

| # | ต้องตัดสิน | ใคร |
|---|---|---|
| 1 | รับผลรอบนี้ (T-2504 · T-402 · T-1001 · T-1002 → verified) **หรือ** ส่งกลับ · และยอมรับว่า T-404 ค้าง ⚠️ จนกว่า T-1303/T-1401 | ผู้ใช้ |
| 2 | **#42**: ให้ `system-analyst` แก้ IT-3/`§2.4` เป็น `user:<id>:item:<key>` (QA แนะนำ — ตรงกับทางแก้ sec #12 ที่ปิดแล้ว) | ผู้ใช้ → `system-analyst` → `test-planner` |
| 3 | **T-2508**: checksum ที่จะเห็นใน `--baseline --dry-run` เปลี่ยนเป็น **`2f9271aadf73…`** (เพราะแก้ #40) — ใช้ค่านี้ตอนอนุมัติ | ผู้ใช้ → `devops` |
| 4 | **#38** ยังเปิด (CREATEDB / role ทดสอบ / cluster ชั่วคราว) · **#28** ทางหลบ 6 รูปของ `security` — แก้ก่อนรันไฟล์ irreversible แรก · #30 · #31 รับหรือแก้ | ผู้ใช้ → `devops` / `security` |
| 5 | แถว `games` ที่ชุดทดสอบสร้างค้าง (#33 ข — 617 แถว) ลบหรือเก็บ | ผู้ใช้ |
| 6 | ยืนยันวันที่ของรอบนี้ (ใช้ 2026-11-26 จากสภาพแวดล้อมของ session) | ผู้ใช้ |

**ผู้รับงานต่อ**: `security` (🔒 เฟส 25 — ตรวจซ้ำ #28 · ข้อ 2 ด้านบน) · `system-analyst` → `test-planner` (#42 · #41) · `devops` (#28 · #30 · #31 เมื่อผู้ใช้อนุญาต) · session ฝั่ง Knowledge relay ตาราง "เพิ่ม 2026-11-26 (รอบ QA TARGETED)" ใน `## Knowledge sync`

