# review/phase-7.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-11-26 (วันที่จากสภาพแวดล้อมของ session — ผู้ใช้ยังไม่ได้ยืนยัน)
โดย `qa-engineer` ตาม `policies/documentation.md` §4 — ถูกแทนที่ด้วยรอบ verify **2026-11-26 (TARGETED · แก้ของ devops เฟส 25 + ตรวจ T-402/404/801/1001/1002 เทียบ AC)** ใน `review.md`
· ไม่มีใครเปิดไฟล์นี้ตอนเริ่มงานตามปกติ

ในไฟล์นี้: **`Verification Summary — 2026-11-26 (FULL · เฟส 25 🔒 migration runner)`** พร้อม Contract checks · Verified File Manifest · Per-Task Results · Issues Found ·
Unverified Behaviour — รอบนี้ · Review Outcome ของรอบนั้น (ผล **⚠️ Partial (FULL)**) · Open Issues และ `Unverified Behaviour — undeployed phases` ไม่ได้ย้าย (ยังอยู่ใน `review.md`)

---

## Verification Summary — 2026-11-26 (FULL · เฟส 25 🔒 migration runner)

**ผู้ตรวจ**: agent `qa-engineer` · **โหมด**: **FULL** · **effort**: คำสั่งไม่ได้ระบุ → ทำเต็ม (สวีปกลไกทั้งชุด + cluster ชั่วคราว + mutation 4 ชุด + รอบควบคุม + probe อ่านอย่างเดียวบนฐาน dev)
· **วันที่**: 2026-11-26 — **วันที่จากสภาพแวดล้อมของ session ผู้ใช้ยังไม่ได้ยืนยัน**

**ขอบเขต** = `plan.md` **เฟส 25 🔒** งาน **T-2501 … T-2507** · **T-2508 ไม่ได้รัน** (ด่านของคน — ตามคำสั่ง) · **ไม่ได้ขยายขอบเขตเงียบ ๆ**: TP-2507.15 (T-1301) อยู่นอกรอบ · ไฟล์ที่ไม่ใช่ของเฟส 25 ไม่ได้ตรวจซ้ำ
· **จุดเริ่มคือรายงานของ `devops`** (ส่งผ่าน orchestrator ไม่ได้เขียนลงไฟล์นี้) — ทุกข้อถูกตรวจกับโค้ด/ฐานจริง ไม่ได้เชื่อคำบรรยาย · การตัดสินใจ 9 ข้อที่ `devops` ทำเองนอกเอกสาร ตรวจเทียบสัญญาทีละข้อในตาราง [การตัดสินใจของ devops](#การตัดสินใจที่-devops-ทำเอง--เทียบสัญญา)

**เกณฑ์ที่ใช้เทียบ** (Knowledge repo · อ่านจริงรอบนี้): `design.md` — `§0` (D-8) · `§1` · **`§2` Data Model ทั้งหมด** · `§4` · **`§4.2` (MR-1…MR-16 · MR-AC-1…13)** · `§5` M-24 · `§6` · `§7` (R-1 · R-7 · R-8 · R-23)
· `plan.md` — Plan Summary · เฟส 25 · Sequencing Notes (ขั้น A2 · ข้อ 21) · Unresolved Questions · `test-plan.md` — TP-2507 (.1–.15) · U-19 · U-20
· `security.md` #20 · #21 · #23 (Target repo)

**`deterministic_gate`**: คำสั่งของรอบนี้ไม่ได้แนบผลแบบมีโครงสร้าง → ถือเป็น **disabled** และ QA รันสวีปกลไกเองทั้งชุด (ผลดิบด้านล่าง)

| คำสั่ง | ผล (QA รันเอง 2026-11-26) |
|---|---|
| `npm run lint` | exit 0 · 0 error / 0 warning |
| `npm run typecheck` | exit 0 |
| `npm run build` | exit 0 · vite build สำเร็จ |
| `npm test` | exit 0 · **ผ่านครบ 8 ชุด** (เท่ารอบขั้น A) · ข้าม 11 ชุดที่ต้องใช้ DB ตามออกแบบ |
| `node tests/migrate.test.js` **ค่าตั้งต้นของเครื่องนี้** (ไม่ตั้ง `MIGTEST_ADMIN_URL`) | **exit 1 · ผ่าน 2 / ไม่ผ่าน 1** — `permission denied to create database` (role `fbs_app` ของ `DATABASE_URL` ไม่มี CREATEDB) → **`npm run test:db` แดงโดยค่าตั้งต้นบนเครื่องนี้** → Open Issue **#38** |
| `npm run test:db` + `MIGTEST_ADMIN_URL` → **cluster PostgreSQL 17 ชั่วคราวของ QA** (port 54329 · trust · อยู่ใน scratchpad · ปิดแล้วหลังจบ) | exit 0 · **ผ่านครบ 19 ชุด** · `migrate.test.js` **172/172** · ชุดอื่นเท่ารอบขั้น A · ฐาน dev ไม่ถูกแตะโดย `migrate.test.js` (ไม่มี `schema_migrations` · ไม่มีฐาน `fbs_migtest_*` ค้างทั้งสอง cluster) |
| `node .claude/scripts/static-analysis-gate.js` | **PASS** — lint · typecheck · build · test · security_scan · dependency_scan ok · format = skip · **หมายเหตุ**: ด่าน `test` ของ gate คือ `npm test` (ไม่มี DB) จึง **ไม่ครอบ `migrate.test.js`** — ผ่าน gate ไม่ได้แปลว่า runner ถูกทดสอบ |
| `node .claude/scripts/check-schema-contract.js` | ใช้ไม่ได้ ("No schema.prisma found") — D-1/R-8 · เทียบ Data Model ด้วยมือ + ด้วย `pg_dump` ด้านล่างแทน (ไม่ใช่การข้าม) |
| `node .claude/scripts/check-status-sync.js` | "nothing to check" — ฝั่ง DEV ไม่มี `plan.md` (three-repo mode) |

**ผลต่อฐาน dev** (snapshot อ่านอย่างเดียว ก่อน/หลัง): ตาราง 19 · **ไม่มี `schema_migrations` (ยังเป็นสถานะ legacy — T-2508 ไม่ได้รัน)** · `users` 1 · `coin_transactions` 3 · `seasons` 3 · `user_frames`/`season_game_results`/`player_season_stats` ว่าง — **ไม่เปลี่ยน** · `games` 524 → 537 (+13 จาก `test:db` 1 รอบ — ชุดเดิม ไม่ใช่ `migrate.test.js`) → Open Issue #33 (ข) · ก่อนรอบนี้ `games` โตจาก 498 (จบรอบขั้น A) เป็น 524 แล้ว (+26 จากการรันของ `devops`)

### สิ่งที่ QA รันเองเพิ่ม นอกเหนือจากสวีป

| # | อะไร | ผล |
|---|---|---|
| Q1 | `npm run db:migrate -- --status` บน **ฐาน dev จริง** (อ่านอย่างเดียว — อนุญาตในคำสั่ง) | exit **2** · `สถานะฐาน: legacy` · บอกให้ใช้ `--baseline --dry-run` · พิมพ์ `localhost:5432/football_blacksheep` **ไม่มีรหัสผ่าน** · ฐานไม่เปลี่ยน |
| Q2 | `npm run db:migrate -- --baseline --dry-run` บน **ฐาน dev จริง** | exit **0** · ลายนิ้วมือ MR-8 **ผ่านครบ 8/8** (ตาราง 19 · ไม่มี `players`/`word_pairs` · `guest_name_seq` · `public_name_set_at` ไม่มี `google_picture` · CHECK `('letter','preset')` · `match_entry` · `rename_card` · FK ไป `users(id)` ครบ 9) · จะบันทึก `('0001_baseline', 0876acf5ed82…, 'baseline')` · **ไม่ได้เขียนอะไร** (ยืนยันด้วย snapshot) — นี่คือ output ที่ผู้ใช้ต้องดูก่อนอนุมัติ T-2508 |
| Q3 | **R-23 ทดสอบตรงกับฐาน dev จริง** (เกินกว่า MR-AC-2 ซึ่งเทียบกับฐานที่ replay ไฟล์ `legacy/`): `pg_dump --schema-only` ของฐาน dev (อ่านอย่างเดียว) เทียบกับฐานที่สร้างจาก `0001_baseline.sql` อย่างเดียวใน cluster ชั่วคราว · ตัดคอมเมนต์/บรรทัดว่าง | **เท่ากันทุกบรรทัด (451 = 451 · `diff` ว่าง)** รวมชื่อ constraint · index · sequence · ลำดับคอลัมน์ · ข้อมูลอ้างอิง: `frames` 11 แถวเท่ากันทุกคอลัมน์ · `item_catalog` 3 แถวเท่ากัน (ฐาน dev มี `headsup_cat_*` อีก 4 แถว = ข้อมูล seed ไม่ใช่ข้อมูลอ้างอิงของ MR-3) · `seasons` dev 3 / baseline 1 (ถูกต้อง) → **R-23 ไม่เกิดบนฐาน dev ณ วันนี้** |
| Q4 | ไฟล์ `legacy/` เท่ากับก่อนย้ายจริงหรือไม่ (หลักฐานอิสระจาก hash ที่ตรึงในเทสต์ — hash นั้นพิสูจน์ได้แค่ว่าเทสต์ตรงกับไฟล์ปัจจุบัน) | `schema.sql` **เท่ากับ HEAD ทุกไบต์** · `monetization.sql` / `profile-frames.sql` ต่างจาก HEAD **เฉพาะบรรทัดคอมเมนต์** (ตรงกับที่รอบขั้น A บันทึกไว้ก่อนย้าย) · อีก 6 ไฟล์ไม่อยู่ใน git แต่ **mtime เดิมทุกไฟล์** (2026-09-10 … 2026-11-24 · ไม่มีไฟล์ไหนเป็น 2026-11-26 ยกเว้น `README.md` ใหม่) → ไม่พบหลักฐานการแก้เนื้อ · **การย้ายยังไม่ได้ทำผ่าน git** (`git status` = `D` 3 ไฟล์ + `??` ทั้งโฟลเดอร์) — MR-2 สั่ง `git mv` ซึ่ง agent ทำไม่ได้ → ด่านของคน |
| Q5 | **probe การตัดสิน production / เป้าหมายของ `pg_dump`** ด้วย URL ที่ node-postgres รับได้ (เรียกฟังก์ชันตรง ไม่ต่อฐานนอกเครื่อง) | `postgresql://u:changeme@localhost:5432/appdb?host=db.prod.example.com&port=6543` → node-postgres ต่อ **`db.prod.example.com:6543`** แต่ `isProductionTarget` = **false** · log พิมพ์ `localhost:5432/appdb` · `pg_dump` จะ dump **`localhost:5432/appdb`** (ฐานอื่น) → **Open Issue #39** · URL แบบ `user:pass@/db?host=/socket` → `new URL` ล้ม → ถือเป็น production (ปิดปลอดภัย) · `postgresql:///db?host=/cloudsql/…` → **ไม่ใช่ production** (ถือว่า unix socket = เครื่องตัวเอง) — สัญญา MR-10 ไม่ได้พูดถึง socket → #41 (ข) |
| Q6 | **probe ขอบเขตตัวตรวจคำสั่งทำลายข้อมูล** (`findDestructive` ตรง) | จับได้ตามสัญญาครบ (`DROP TABLE/SCHEMA/COLUMN` · `ALTER TABLE … DROP <col>` · `TRUNCATE` · `DELETE FROM` ทุกตัวพิมพ์ · `DELETE` ใน CTE · คำสั่งในสตริงของ `DO` block) · **จับไม่ได้** (นอกสัญญา MR-7 — ไม่ใช่ข้อบกพร่อง): `DROP TYPE/DOMAIN … CASCADE` (ลบคอลัมน์ที่ใช้ชนิดนั้นตามไปด้วย) · `DROP VIEW` · `DROP MATERIALIZED VIEW` · `DROP SEQUENCE` · `DROP OWNED` · `ALTER COLUMN … TYPE … USING NULL` · `RENAME COLUMN` · `UPDATE` · SQL ที่ประกอบสตริง (`'DR' \|\| 'OP TABLE t'`) → #41 (จ) · U-20 |
| M0–M4 | **mutation run** — สร้างสำเนา `migrate.js` ที่ถูกทำให้อ่อนลงใน scratchpad แล้วใช้ `--require` preload เปลี่ยน `require()` ทุกที่ (รวม child process ผ่าน `NODE_OPTIONS`) ให้ชี้สำเนา · **ไม่แตะไฟล์จริง** (md5 ของ `server/src/db/migrate.js` เท่าเดิม) · รัน `migrate.test.js` เต็มชุดบน cluster ชั่วคราว | ดูตารางถัดไป |

| ชุด | สิ่งที่ทำให้อ่อนลง (เฉพาะในสำเนา) | `migrate.test.js` | เคสที่จับได้ |
|---|---|---|---|
| **M0 (ควบคุม)** | ไม่แก้อะไร — พิสูจน์ว่าเครื่องมือ preload ไม่ทำให้เทสต์ล้มเอง | **172/172 ผ่าน** · exit 0 | — |
| M1 | ตัวตรวจคำสั่งทำลาย: ถอด `DELETE FROM` และรูป `ALTER TABLE … DROP <col>` (เหลือแค่ `DROP COLUMN`) | 169/172 · exit 1 | MR-AC-7: `DROP` ไม่มีคำว่า `COLUMN` · `DROP` ซ่อนหลัง `DROP CONSTRAINT` · `DELETE FROM` |
| M2 | ด่านธง: ธง `--allow-irreversible` ใดก็ได้ปลดทุกไฟล์ (ธงเหมารวม) | 168/172 · exit 1 | MR-AC-8: ธงของไฟล์อื่นไม่ปลดไฟล์นี้ · สองไฟล์ขาดธงไฟล์หลัง (+2 ข้อที่ล้มตามเพราะไฟล์ถูกรันไปแล้ว) |
| M3 | MR-10: ทิ้งสัญญาณ host (ดู `NODE_ENV` อย่างเดียว) | 170/172 · exit 1 | MR-AC-8: host ที่ไม่ใช่เครื่องตัวเอง → production · URL อ่านไม่ได้ → production |
| M4 | ป้าย irreversible นับได้ทุกตำแหน่งในไฟล์ (ไม่ใช่เฉพาะหัวไฟล์) | 170/172 · exit 1 | MR-AC-7: ป้ายกลางไฟล์ไม่นับ (ระดับฟังก์ชัน + ผ่าน runner) |

**ผล**: เทสต์จับการถอยหลังของด่านทั้ง 4 แบบ · ไฟล์จริงไม่ถูกแก้ (md5 `server/src/db/migrate.js` = `a5153f49…` ก่อน/หลัง) · cluster ชั่วคราวถูกปิดและลบแล้ว · **ข้อจำกัด**: M3 จับได้เพราะทิ้งสัญญาณทั้งก้อน — **ไม่มีเคสใดครอบ #39** (`?host=`/`?port=`) จึงไม่มี mutation ที่ทำให้ #39 แย่ลงแล้วถูกจับ

### Contract checks — `§4.2` ทีละข้อ (เทียบโค้ดจริง)

| ข้อ | ของจริง | ผล |
|---|---|---|
| ก. `schema_migrations` | `migrate.js:35-43` ตรงกับ DDL ใน `§4.2` ก ทุกคอลัมน์/CHECK · สร้างในทรานแซกชันของไฟล์แรก (`:612`) หรือของ `--baseline` (`:671`) · ไม่อยู่ในไฟล์ migration ใด | ✅ |
| MR-1 | `loadMigrations` อ่าน `*.sql` ชั้นบนสุดเท่านั้น · ชื่อผิดรูป/เลขซ้ำ → `invalid_files` ปฏิเสธทั้งชุด · ไฟล์ไม่ใช่ `.sql` และโฟลเดอร์ย่อยไม่ถูกอ่าน | ✅ |
| MR-2 | 9 ไฟล์อยู่ใน `legacy/` เนื้อไม่เปลี่ยน (Q4) · `legacy/README.md` มีครบ (ประวัติ · ห้ามรันด้วยมือ · ของจริงคือ `0001_baseline.sql` · เทสต์ยังอ่าน) · **ยังไม่ผ่าน `git mv`** → ด่านของคน | ✅ (โค้ด) · คนต้อง stage |
| MR-3 | `0001_baseline.sql` = legacy replay (MR-AC-2) **และ = ฐาน dev จริง** (Q3) · ไม่มี `DROP`/`UPDATE`/`DO`/`google_picture`/`players`/CHECK `'google'` · มี `payments` · `avatar_kind` DEFAULT `'letter'` · `frames` 11 (`champion_s`/`top_ten_s` ปิด) · `item_catalog` 3 (2/100/50) · `seasons` แถวแรกเมื่อว่าง · FK ประกาศในตัวตาราง · **U-20 อ่านด้วยตา**: มีแค่ `CREATE` + `INSERT … ON CONFLICT DO NOTHING` / `WHERE NOT EXISTS` — ไม่มีการทำลายข้อมูลด้วย `UPDATE` | ✅ · ข้อความคอมเมนต์ราคา → #40 |
| MR-4 | ไฟล์มี `BEGIN`/`COMMIT`/`ROLLBACK`/`START TRANSACTION`/`END`/`ABORT` ระดับคำสั่ง → `transaction_control` · `BEGIN` ใน `DO` block ไม่นับ · ยังไม่มีไฟล์ `0002` (T-1301 ยังไม่เริ่ม — MR-14 ✅) | ✅ |
| MR-5 | lock (`MIGRATE_LOCK_KEY` 7340216 ≠ `ROLLOVER_LOCK_KEY` 815342) **ก่อน** จำแนกสถานะ · ตรวจทั้งชุดก่อนรัน · ไฟล์ละทรานแซกชัน · ล้ม = `ROLLBACK` ไม่บันทึก หยุด · สรุปพิมพ์ host/ชื่อฐาน ไม่มีรหัสผ่าน · `--status`/`--dry-run` ไม่จับ lock (อ่านอย่างเดียว) | ✅ (host ที่พิมพ์ผิดได้ในกรณี #39) |
| MR-6 | fresh = ไม่มีตารางใน `public` · tracked = มี `schema_migrations` · legacy → ไม่รันเอง exit 2 | ✅ |
| MR-7 | checksum (`run` + `baseline`) · id ไม่มีไฟล์ · ลำดับสลับ · คุมทรานแซกชัน · คำสั่งทำลายข้อมูลไม่มีป้าย → exit 2 ก่อนรันอะไร · ตัด `--` / `/* */` (ซ้อนได้) / ชื่อใน `""` ก่อนตรวจ | ✅ (ขอบเขตนอกสัญญา → #41 (จ)) |
| MR-8 | `fingerprintLegacy` ครบ 8 ข้อตามรายการ · ผ่านครบ → `CREATE schema_migrations` + 1 แถว `baseline` ในทรานแซกชันเดียว · ไม่ผ่าน → exit 2 + รายการข้อ · ไม่เขียน · dev ผ่าน 8/8 (Q2) | ✅ |
| MR-9 | ป้ายในคอมเมนต์หัวไฟล์ · ธงต่อไฟล์ (ไม่มีธงเหมารวม) · หา `pg_dump` ไม่เจอ / ขาดธง / production ไม่มี `--confirm-production` → exit 3 **ก่อนรันไฟล์ใด** · dump ก่อนทรานแซกชันของไฟล์นั้น · `backup_file` บันทึก · fresh = ไม่ต้องมีธงและไม่ dump | ⚠️ — dump **ฐานผิดตัว** ได้ในกรณี #39 · dump ล้มระหว่างทาง → #41 (ก) |
| MR-10 | `NODE_ENV=production` **หรือ** host ไม่ใช่ `localhost`/`127.0.0.1`/`::1` · อ่าน URL ไม่ได้ = production | ⚠️ — host ที่ใช้ตัดสินไม่ใช่ host ที่ node-postgres ต่อจริงเมื่อมี `?host=` (#39) · unix socket → #41 (ข) |
| MR-11 | ตัวเรียก `pg_dump` ที่เดียว (`server/src/db/pgDump.js` — เทสต์ [R] ไล่ทุกไฟล์ `server/` ที่ใช้ `child_process`) · ลำดับ `PG_DUMP_PATH` → `pg_dump` → path ของ Windows · รหัสผ่านส่งผ่าน `PGPASSWORD` ไม่ผ่าน argv · ไฟล์ล้มถูกลบทิ้ง · `backups/` อยู่ใน `.gitignore` | ✅ (เป้าหมายของ dump → #39) |
| ตารางคำสั่ง | `db:migrate` root เรียก node ตรง · `db:init` = `main()` ตัวเดียวกัน + บรรทัดแนะนำ 1 บรรทัด (เทสต์เทียบ output 10 สถานการณ์) · `--status`/`--dry-run`/`--baseline`/`--allow-irreversible`/`--confirm-production` · ไม่มี `db:reset` · `season:reset` + `season-reset.js` ถอดแล้ว (สำเนาอยู่ `backups/season-reset.js.bak` — ไม่ขึ้น git) · `db:seed`/`season:rollover` คงเดิม · exit `0/1/2/3` | ✅ |
| MR-12 | `index.js:16-35` ก่อน listen · ใช้ `getStatus()` ของ `migrate.js` (ไม่มีตรรกะซ้ำ) · production → error + `exit 1` · อื่น ๆ → warning แล้วเริ่มต่อ · **ไม่เรียก `migrate()`** (เทสต์ยืนยันฐานว่างยังว่างหลังบูต) | ✅ (ขอบเขตที่กว้างกว่าสัญญา → #41 (ค)) |
| MR-13 | README ข้อ 4 · ท้ายข้อ 8 · หัวข้อ runner (`--baseline` ครั้งเดียว · ธง + `--dry-run` · ห้ามรัน `legacy/`) · ประโยคท้ายไฟล์ที่เคยบอกให้รัน `db:init` ล้างตารางถูกลบ · `enums.js:1` → `0001_baseline.sql` · `ranking.test.js:78` → `db:migrate` · คอมเมนต์ขัดกันเองของ `db-init.js` หายไปพร้อมไฟล์ที่เขียนใหม่ (**#36 (ก) ปิด**) | ✅ (คอมเมนต์เก่าอีก 2 จุดนอกรายการ MR-13 → #36 (ง)(จ)) |
| MR-14 | ยังไม่มีไฟล์ migration ใหม่ · T-1301 ยังไม่เริ่ม | ✅ |
| MR-15 / MR-16 | ไม่มีเส้นทางใดรัน `DROP users` ซ้ำ (เทสต์ MR-AC-1 + `legacy/` ไม่ถูกอ่าน) · ทางของฐานใหม่ไม่มี CHECK ที่ชนกันและไม่มีขั้นถอดรูป Google · **การปิด #20/#21 เป็นของ `security` เท่านั้น** · ส่วนยืนยันย้อนหลัง T-204/T-505 อยู่ใน T-2508 | หลักฐานส่ง `security` |

### การตัดสินใจที่ `devops` ทำเอง — เทียบสัญญา

| # | การตัดสินใจ | สัญญาว่าอย่างไร | QA ตัดสิน |
|---|---|---|---|
| 1 | **exit code**: ต่อฐานไม่ได้ = 1 · ไม่มี `DATABASE_URL`/ธงผิด = 2 · `--status` บนฐาน legacy = 2 · dump ล้มระหว่างรัน = 1 | `§4.2` ฉ: 0 สำเร็จ · 1 SQL ล้ม · 2 ปฏิเสธก่อนรัน · 3 ต้องมีธง — ไม่ได้ระบุกรณีต่อฐานไม่ได้/dump ล้ม | **ไม่ขัด** — ธงผิด/ไม่มี URL = ปฏิเสธก่อนรัน (2) สมเหตุสมผล · ต่อฐานไม่ได้ / dump ล้ม เป็นความล้มเหลวตอนรันซึ่งสัญญาไม่ได้แยก → ให้ SA รับรองหรือกำหนดใหม่ (#41 ก) |
| 2 | **`pg_dump` หาไม่เจอ vs dump ล้ม**: ไม่เจอ = exit 3 ตอนวางแผน ไม่รันอะไร · เจอแต่ dump ล้ม = exit 1 **หลังจากไฟล์ก่อนหน้าที่ไม่ใช่ irreversible COMMIT ไปแล้ว** | MR-9: "ล้มหรือหา `pg_dump` ไม่เจอ = ไม่รัน" (ไฟล์นั้น) · "ขาดข้อใด → ไม่รันอะไรเลยทั้งชุด (ตัดสินตอนวางแผน)" | **ไม่ขัดตัวอักษร** (ไฟล์ irreversible ไม่ถูกรันจริง · การหา `pg_dump` ตัดสินตอนวางแผนจริง) แต่ dump ล้มทิ้งฐานไว้ "รันไปครึ่งชุด" ซึ่งเจตนาของ MR-9 พยายามเลี่ยง — ทางเลือกคือ dump ก่อนเริ่มไฟล์แรกเมื่อชุดมีไฟล์ irreversible → SA ตัดสิน (#41 ก) · มีเทสต์ครอบพฤติกรรมปัจจุบันแล้ว |
| 3 | **ด่านบูต fail-closed เฉพาะ production เมื่อต่อฐานไม่ได้** (dev = เตือนแล้วเริ่มต่อ) | MR-12 ระบุ 3 เงื่อนไข (ไม่มีตาราง · ไฟล์ค้าง · checksum) — ไม่ได้พูดถึงต่อฐานไม่ได้ | **ไม่ขัด · เข้มขึ้นในทิศที่ปลอดภัย** · ผลข้างเคียงที่ต้องให้คนรู้: production ที่ฐานล่มชั่วคราวจะไม่บูตเลย (ต้องพึ่ง process manager ให้รีสตาร์ต) → #41 (ค) · U-31 |
| 4 | **ด่านบูตกว้างกว่าสัญญา**: เพิ่ม legacy · ไฟล์ชื่อผิดรูป · id ในตารางที่ไม่มีไฟล์ (`unknown_applied`) · ลำดับสลับ · ไฟล์ค้างที่มี `BEGIN`/คำสั่งทำลายไม่มีป้าย | MR-12 = 3 เงื่อนไข · "ใช้โมดูลเดียวกับ runner" | **ไม่ขัด** — ทุกข้อเป็นผลของ `buildPlan` ตัวเดียวกับ runner (ไม่มีตรรกะซ้ำ) · **แต่ `unknown_applied` บน production = ถอยโค้ดกลับไปรุ่นที่ไม่มีไฟล์ล่าสุดแล้วบูตไม่ได้** (rollback ของ deploy ถูกบล็อก) — เป็นการตัดสินเชิงปฏิบัติการที่สัญญาไม่ได้พูด → SA/ผู้ใช้ (#41 ค) |
| 5 | **ป้าย irreversible ต้องอยู่ในคอมเมนต์หัวไฟล์** (ป้ายกลางไฟล์ไม่นับ) · ต้องเป็นบรรทัด `-- migrate:irreversible` เดี่ยว ๆ (มีข้อความต่อท้ายไม่นับ) | MR-9 "ในคอมเมนต์หัวไฟล์" · MR-7 "ไม่มีบรรทัด `-- migrate:irreversible`" | **ตรงสัญญา** (MR-9 ชัด) · ข้อสังเกต: ป้ายที่มีข้อความต่อท้าย (`-- migrate:irreversible (DROP payments)`) ไม่ถูกนับ → ไฟล์ที่มี `DROP` จะถูกปฏิเสธ (ปิดปลอดภัย) แต่ไฟล์ที่ทำลายข้อมูลด้วย `UPDATE` อย่างเดียวจะ **ไม่ได้ dump** โดยไม่มีคำเตือน → U-20 · ผู้ตรวจไฟล์ใหม่ต้องดูรูปป้ายด้วย |
| 6 | **ช่องว่างของตัวตรวจ (U-20)** — บันทึกในคอมเมนต์ `migrate.js:152-157` | MR-7 ระบุ 5 รูปคำสั่ง · "การทำลายด้วย `UPDATE` เครื่องตรวจไม่ได้ ผู้เขียนติดป้าย + `qa-engineer` ตรวจ" | **ตรงสัญญา** · Q6 พบช่องเพิ่มนอกรายการ (`DROP TYPE … CASCADE` ฯลฯ) → เสนอ SA ขยายรายการหรือบันทึกเป็นความเสี่ยงที่รับไว้ (#41 จ) |
| 7 | **MR-AC-2 ตัดบรรทัดที่ขึ้นต้นด้วย `\` และไม่เทียบ `item_catalog.created_at`** | MR-AC-2: ตัด "คอมเมนต์และบรรทัดว่างเท่านั้น" · ข้อมูลอ้างอิง "`item_catalog` ทุกคอลัมน์" | **ยอมรับได้ ต้องให้ SA แก้ถ้อยคำ** — `created_at` = `now()` ตอนสร้างแถว ไม่มีทางเท่ากันข้ามสองฐาน (ทำตามตัวอักษรไม่ได้) · `\restrict`/`\unrestrict` เป็นโทเค็นสุ่มของ `pg_dump` รุ่นใหม่ (`pg_dump` บนเครื่องนี้ 17.4 ยังไม่ใส่ — วันนี้ตัวกรองนี้ไม่ได้ตัดอะไร) · ตัวกรองกว้างกว่าที่ต้องการ (ทุกบรรทัดที่ขึ้นต้น `\`) แต่ DDL ไม่มีบรรทัดแบบนั้น จึงไม่บังความต่างจริง · Q3 เทียบแบบเดียวกันกับฐาน dev ได้เท่ากัน (#41 ง) |
| 8 | **ธงหลง** (`--allow-irreversible X` ที่ X ไม่ใช่ไฟล์ค้างที่ติดป้าย) → เตือนแล้วข้าม (`migrate.js:567-568`) | ไม่ได้ระบุ | **ไม่ขัด** — ธงหลงไม่ปลดไฟล์อื่น (M2 พิสูจน์ว่าเทสต์จับธงเหมารวมได้) · การพิมพ์ id ผิดยังจบที่ exit 3 เพราะไฟล์จริงยังขาดธง (#41 ฉ) |
| 9 | **ที่เก็บ backup**: `<repo>/backups/<id>-<ISO timestamp แทน : และ . ด้วย ->.sql` · `backup_file` เก็บแบบ relative `backups/…` เมื่ออยู่ใต้ repo ไม่งั้นเป็น absolute | MR-9: `backups/<id>-<timestamp>.sql` · MR-11: `backups/` อยู่ใน `.gitignore` | **ตรงสัญญา** · ข้อที่ต้องให้ `security`/คนรู้: ไฟล์คือ dump **ทั้งฐานพร้อมข้อมูล** (อีเมล ชื่อจริง สมุดบัญชี) เป็น plain text ในโฟลเดอร์ของ repo · ไม่มีนโยบายเก็บ/ลบ · `.gitignore` (ที่กัน `backups/`) **ยังไม่ commit** |

### Contract checks — Data Model (`design.md` §2 อ่านทั้งหมด)

เฟส 25 **ไม่เปลี่ยนโครงตารางของแอป** (`§4.2` ขอบเขต) — สิ่งที่ต้องพิสูจน์คือ `0001_baseline.sql` สร้างโครงเดียวกับที่สัญญา `§2.1`–`§2.8` ทำไว้บนฐานจริง

| ส่วนของ `§2` | ของจริงใน `0001_baseline.sql` (และ = ฐาน dev ตาม Q3) | ผล |
|---|---|---|
| §2.1 `users` | ไม่มี `google_picture` · `public_name_set_at TIMESTAMPTZ NULL` · `avatar_kind` DEFAULT `'letter'` + CHECK `('letter','preset')` · `equipped_frame_code` FK → `frames(code)` · `users_public_name_lower_idx` | ✅ |
| §2.2 `season_game_results` | คอลัมน์/ชนิด/DEFAULT ตรง · FK `seasons`/`users` CASCADE · `games` SET NULL · CHECK แกะดำ · `season_game_results_rank_idx` | ✅ |
| §2.3 `player_season_stats` | โครงเดิมไม่เปลี่ยน · `player_season_stats_rank_idx` | ✅ |
| §2.4 `item_catalog` / `user_items` · CHECK `reason` | ตรงทุกช่อง · CHECK 10 ค่า (8 + `game_reward` + `match_entry` ตาม `§4` ขั้น 4) · `coin_transactions_reason_reference_idx` | ✅ (ราคาข้อมูล → #26 · #40) |
| §2.5 `frames` | 11 แถว · `rank_1_s`…`rank_3_s` เปิด · `champion_s`/`top_ten_s` ปิด ไม่ถูกลบ | ✅ |
| §2.6 SEQUENCE | `guest_name_seq START 1` | ✅ |
| §2.7 ตารางที่ไม่เปลี่ยน | `payments` · `ad_reward_tickets` · คลังคำ/เกม — มีครบ (`payments` คงไว้ตาม MR-3 จนถึงขั้น 10 ของ `§4.1`) | ✅ |
| §2.8 `player_reports` | คอลัมน์ · CHECK · index 2 ตัวตรง | ✅ |
| §2.9–§2.14 | ยังไม่มี (เป็นของ `0002_mobile_app.sql` T-1301 และไฟล์ DROP `payments` T-1809) | ✅ ถูกต้องตามแผน |

**ด่านกลไกไม่ครอบ schema** (R-8) — ตารางนี้ + Q3 คือการเทียบด้วยมือและด้วย `pg_dump` ไม่ใช่ผลของ checker

---

## Verified File Manifest

ไฟล์ที่ QA เปิดอ่านจริงในรอบนี้ (ไม่ใช่แค่ grep):
`server/src/db/migrate.js` (ทั้งไฟล์) · `server/src/db/pgDump.js` (ทั้งไฟล์) · `server/scripts/db-migrate.js` · `server/scripts/db-init.js` · `server/src/index.js` ·
`server/src/db/migrations/0001_baseline.sql` (ทั้งไฟล์ — U-20) · `server/src/db/migrations/legacy/README.md` · `legacy/*.sql` (diff กับ HEAD + mtime + คอมเมนต์ราคาใน `2026-09-19-rename-card-price.sql`) ·
`tests/migrate.test.js` (ทั้งไฟล์) · `tests/run.js` (diff) · `tests/ranking.test.js` (บรรทัด 70-90) · `server/src/db/enums.js` (diff) · `server/scripts/season-rollover.js` (diff) ·
`package.json` · `server/package.json` · `README.md` (diff) · `.gitignore` (diff) · `docker-compose.yml` · `server/src/db/repositories/seasonRepository.js` (`ROLLOVER_LOCK_KEY`) · `server/src/db/repositories/frameRepository.js` (หัวไฟล์) ·
`backups/` (รายชื่อไฟล์) · `node_modules/pg-connection-string` (พฤติกรรม `parse` — ผ่าน probe Q5)

---

## Per-Task Results

**เฟส 25 🔒 — Migration runner**

| งาน | ผล | หลักฐาน |
|---|---|---|
| T-2501 🔒 | ✅ Verified | แกน runner ครบ MR-1 · MR-5 · MR-6 · MR-7 · `schema_migrations` ตรง `§4.2` ก · MR-AC-1 (fresh รันครบ · รันซ้ำไม่รัน · ข้อมูลที่แทรกระหว่างรอบอยู่ครบ + FK 9 ตัว) · MR-AC-5 · 6 · 7 · 10 (สอง runner พร้อมกัน ทั้งในโปรเซสเดียวและผ่าน CLI จริง) · 11 · TP-2507.14 ผ่านในเทสต์ · M1 / M4 พิสูจน์ว่าเทสต์จับการทำให้ตัวตรวจอ่อนลงได้ · Q1 อ่านอย่างเดียวจริงบนฐาน dev · ข้อความ host ที่พิมพ์ผิดได้ในกรณี #39 นับรวมไว้ที่ T-2504 |
| T-2502 🔒 | ✅ Verified (โค้ด) · **การย้ายต้องให้คน stage ผ่าน git** | MR-AC-2 ผ่าน · **Q3: baseline = ฐาน dev จริงทุกบรรทัด** (R-23) · ข้อห้าม/ข้อบังคับของ MR-3 ครบ · U-20 อ่านด้วยตาแล้วไม่มีการทำลายข้อมูล · Q4 ไฟล์ `legacy/` ไม่ถูกแก้ · `legacy/README.md` ครบ · คอมเมนต์อ้างการยืนยันราคาที่ไม่มีแหล่ง → #40 (Low · **ต้องแก้ก่อน T-2508** เพราะหลังบันทึกแล้วไฟล์นี้แก้ไม่ได้) |
| T-2503 🔒 | ✅ Verified | `fingerprintLegacy` 8 ข้อ ตรงรายการ MR-8 ทุกตัว (ตาราง 19 · FK 9 คอลัมน์) · MR-AC-3 · MR-AC-4 (ล้มทีละข้อ 19 เคสรวมถอด FK ทีละตัว — แต่ละเคสรายงานเฉพาะข้อของตัวเอง) · `--baseline` ซ้ำบน tracked / บนฐานว่าง → exit 2 · Q2 ฐาน dev ผ่าน 8/8 โดยไม่เขียน |
| T-2504 🔒 | ⚠️ **Partial** | ด่านธงต่อไฟล์ · ตัดสินตอนวางแผน · `pg_dump` ก่อนรัน · `--confirm-production` · ข้อยกเว้น fresh · ตัวเรียก `pg_dump` ที่เดียว — ผ่าน MR-AC-8/9 และ M2/M3 พิสูจน์ว่าเทสต์จับธงเหมารวม/การทิ้งสัญญาณ host ได้ · **ไม่ผ่านครบ**: **#39** — host/port/ฐานที่ runner ใช้ตัดสิน production (MR-10) · พิมพ์ลง log (MR-5) · และส่งให้ `pg_dump` (MR-9 ข) อ่านจากส่วน authority ของ URL อย่างเดียว ขณะที่ node-postgres ให้ `?host=`/`?port=` มีผลเหนือกว่า → ฐานที่ถูก migrate กับฐานที่ถูก dump เป็นคนละตัวได้ และ production ถูกมองเป็น local (Q5) · กรณีนี้ต้องใช้ URL ที่ผิดปกติ (Minor) แต่เป็นด่านความปลอดภัยของขั้นที่ถอยไม่ได้ จึงยังไม่ Verified |
| T-2505 | ✅ Verified | `db:migrate`/`db:init` ทั้งสอง `package.json` · `db:init` = `main()` เดียวกัน (เทสต์เทียบ exit code + output 10 สถานการณ์ หลังตัดบรรทัดแนะนำ) · ไม่มี `db:reset` · README ตาม MR-13 ครบทุกข้อ และไม่มีขั้นตอนที่ทำให้ข้อมูลหาย (ประโยค "รัน `db:init` ใหม่เพื่อล้างตาราง" ท้ายไฟล์ถูกลบ) |
| T-2506 🔒 | ✅ Verified | ด่านบูต `index.js:16-35` ใช้ `getStatus()` ตัวเดียวกับ runner · production: ไม่มีตาราง / ไฟล์ค้าง / checksum ไม่ตรง / ต่อฐานไม่ได้ → exit ≠ 0 ไม่ listen · dev → warning แล้วเริ่มต่อ · ฐานยังว่างหลังบูต (ไม่รัน migration เอง) — ทั้งหมดบูต process จริงในเทสต์ · `season-reset.js` + `season:reset` ถอด · `enums.js:1` · `ranking.test.js:78` ชี้ไฟล์ใหม่ · **ข้อสังเกตกระบวนการ**: `plan.md` กำหนด Owner = `backend-engineer` แต่ `devops` เป็นคนทำ — QA ตัดสินที่ผลงานเทียบ AC ไม่ใช่ที่ผู้ทำ · ขอบเขตที่กว้างกว่าสัญญา → #41 (ค) |
| T-2507 | ✅ Verified (ตัวเทสต์) · **แดงโดยค่าตั้งต้นบนเครื่องนี้ → #38** | ครบ MR-AC-1…13 + TP-2507.14 (172 check) · ลงทะเบียนใน SUITES (`needsDb: true`) · ทุกเคสใช้ `fbs_migtest_<สุ่ม>_<n>` แล้ว `DROP … WITH (FORCE)` ใน `finally` (ไม่มีฐานค้าง — ตรวจแล้วทั้งสอง cluster) · ไม่รัน SQL บนฐาน dev · หา `pg_dump` ไม่เจอ = ล้ม ไม่ข้าม · ปฏิเสธ admin URL ที่ไม่ใช่ localhost · **mutation 4 ชุดถูกจับทุกชุด + รอบควบคุมผ่านครบ** · การแดงเมื่อ role ไม่มี CREATEDB เป็นพฤติกรรมที่สัญญาสั่ง ("ล้ม ไม่ใช่ข้าม") ไม่ใช่บั๊กของเทสต์ — แต่ทำให้ `test:db` ของเครื่องนี้แดงทุกครั้งจนกว่าคนจะตัดสิน |
| T-2508 | ⏸ **ไม่ได้รัน — ด่านของคน** | ตามคำสั่ง · QA รันได้เฉพาะ `--status` / `--baseline --dry-run` (Q1 · Q2) · ฐาน dev ยังเป็น legacy · รวมการยืนยันย้อนหลัง T-204 / T-505 (MR-16) |

**สรุปขอบเขต 8 งาน**: ✅ **6** (T-2501 2502 2503 2505 2506 2507) · ⚠️ **1** (T-2504 — #39) · ⏸ ด่านของคน **1** (T-2508) · ❌ **0** · เฟส 25 ยังติด 🔒 ที่มีแต่ `security` ปลดได้

---

## Issues Found

| # | ระดับ | เรื่อง | จุด | ส่งให้ |
|---|---|---|---|---|
| #38 (ใหม่) | Important (ความเชื่อถือได้ของด่านเทสต์) | `npm run test:db` **แดงโดยค่าตั้งต้นบนเครื่องนี้** — `migrate.test.js` ต้องสร้างฐานชั่วคราว แต่ role `fbs_app` ของ `DATABASE_URL` ไม่มี CREATEDB → ล้มที่ข้อ 0 (ตั้งใจล้มแทนข้าม) · เขียวได้เมื่อตั้ง `MIGTEST_ADMIN_URL` ชี้ role ที่ CREATEDB ได้บน localhost เท่านั้น · ความเสี่ยงคือคนเคยชินกับสีแดงแล้วมองข้ามความล้มจริงของชุดอื่น | `tests/migrate.test.js:181-194` · role `fbs_app` | **ผู้ใช้** เลือก: (ก) ให้ superuser `ALTER ROLE fbs_app CREATEDB` (ข) สร้าง role ทดสอบแยกที่ CREATEDB ได้แล้วตั้ง `MIGTEST_ADMIN_URL` ใน `.env` (ค) ใช้ cluster ชั่วคราวแบบรอบนี้ · **agent ไม่แตะ role และไม่ใช้รหัสผ่าน superuser** · `devops` บันทึกวิธีที่เลือกใน README |
| #39 (ใหม่) | Minor 🔒 | **host/port ที่ runner ใช้ตัดสิน ≠ host/port ที่ node-postgres ต่อจริง** — `hostOf()`/`describeTarget()` อ่าน `url.hostname`/`url.port` ก่อน และ `connectionEnv()` ส่ง `PGHOST`/`PGPORT` จาก authority เท่านั้น แต่ `pg-connection-string` ให้ `?host=`/`?port=` มีผลเหนือกว่า · ผล (Q5): `…@localhost:5432/appdb?host=db.prod.example.com&port=6543` → migrate ฐาน prod · `isProductionTarget` = false (ไม่ต้องมี `--confirm-production`) · log พิมพ์ `localhost:5432/appdb` · **`pg_dump` dump `localhost:5432/appdb` ซึ่งเป็นฐานอื่น แล้วรายงานสำเร็จ + บันทึก `backup_file`** | `server/src/db/migrate.js:241-265` · `server/src/db/pgDump.js:25-38` | `devops` — อ่านเป้าหมายจาก `parse()` ของ `pg-connection-string` (ตัวเดียวกับที่ node-postgres ใช้) ทั้งสามจุด หรือปฏิเสธ URL ที่มี `host`/`port` ใน query · เพิ่มเคสใน `migrate.test.js` · `security` ให้ระดับ |
| #40 (ใหม่) | Low · **ต้องแก้ก่อน T-2508** | คอมเมนต์ใน `0001_baseline.sql` ยืนยันกติกาที่เอกสาร Knowledge ยังไม่มี: "ราคากรอบ coin 30/30/30/80/80/200 **ผู้ใช้ยืนยันใช้ของเดิมแล้ว (2026-09-19)**" และ "rename_card 50 เหรียญ/ใบ **(ผู้ใช้เคาะ 2026-09-19)**" — ลอกมาจาก `legacy/2026-09-19-rename-card-price.sql:3-5` · `design.md` §2.5 ยังเขียนว่าราคากรอบเป็น `(สมมติฐาน — ยังไม่ยืนยัน)` และ Open Issue #26 / UQ-7 ยังเปิด · **ค่า** 50 และ 30/80/200 ถูกต้องตาม MR-3 (= ฐาน dev) ปัญหาอยู่ที่ถ้อยคำ · **หลังรัน T-2508 หรือรันบนฐานใดแล้ว ไฟล์นี้แก้ไม่ได้อีก (checksum)** ถ้อยคำนี้จะติดไปตลอด | `server/src/db/migrations/0001_baseline.sql:338` · `:355` | `devops` — เปลี่ยนเป็น "ค่าตามฐาน dev ณ 2026-11-26 · ราคายังไม่ลง `requirement.md` (review #26 · UQ-7)" **ก่อน** T-2508 แล้วรัน MR-AC-2 ซ้ำ |
| #41 (ใหม่) | Info → SA | **การตัดสินใจของ `devops` ที่สัญญาไม่ได้ครอบ — ต้องให้ `system-analyst` รับรองหรือกำหนดใหม่ใน `§4.2`** (ไม่ใช่ข้อบกพร่องของโค้ด): (ก) exit code ของ "ต่อฐานไม่ได้" และ "dump ล้มระหว่างรัน" (= 1 · ไฟล์ก่อนหน้า COMMIT ค้าง) — หรือให้ dump ก่อนเริ่มชุด (ข) MR-10 กับ unix socket (`?host=/…` ถือเป็นเครื่องตัวเอง — บน Cloud SQL/โฮสต์ที่ใช้ socket คือฐาน production) (ค) ด่านบูตที่กว้างกว่า 3 เงื่อนไข: `unknown_applied` บน production บล็อกการถอยโค้ดกลับ · ฐานล่มชั่วคราว = production ไม่บูต (ง) ถ้อยคำ MR-AC-2 (`\restrict` · `item_catalog.created_at`) (จ) ขอบเขตตัวตรวจคำสั่งทำลาย (Q6) — ขยายรายการ หรือบันทึกเป็นความเสี่ยงที่รับไว้ + ให้ป้ายยอมรับข้อความต่อท้าย (ฉ) ธงหลงเตือนแล้วข้าม | ดูตาราง [การตัดสินใจของ devops](#การตัดสินใจที่-devops-ทำเอง--เทียบสัญญา) | `system-analyst` (ข้อ ค ต้องถามผู้ใช้) → `test-planner` เพิ่มเคสตามที่ SA ตัดสิน |
| #36 (อัปเดต) | Low | (ก) **ปิด** — `db-init.js` ถูกเขียนใหม่ คอมเมนต์ที่ขัดกันเองหายไป และไม่มีรายการ `MIGRATIONS` อีก · (ค) **หมดสภาพ** — `2026-09-12-membership-rules.sql` อยู่ใน `legacy/` ซึ่งห้ามแก้แม้แต่ไบต์เดียว (MR-2) และไม่ถูกรันอีก · (ข) ยังเปิด (`.env.example:29-30`) · **เพิ่ม** (ง) `server/src/db/repositories/frameRepository.js:6` "ดู profile-frames.sql" (ไฟล์อยู่ใน `legacy/` แล้ว) (จ) `.gitignore:29` คอมเมนต์ของ `backups/` ยังอ้าง `season:reset` ที่ถอดแล้ว | ตามที่ระบุ | (ข) `backend-engineer` ที่ T-1604 · (ง)(จ) `devops`/`backend-engineer` ตอนแก้ #39/#40 |

Open Issue เดิมที่สถานะเปลี่ยนในรอบนี้: **#36 (ก) ปิด · (ค) หมดสภาพ** · #33 (ข) ได้ตัวเลขใหม่ · #26 ได้หมายเหตุ (โยง #40) · ข้ออื่นไม่ได้แตะ (ไม่อยู่ในขอบเขต)

### สิ่งที่ `security` ต้องดู (QA ไม่ปิดด่านความปลอดภัย — มีเพียง `security` ที่ปิดได้)

1. **🔒 ด่านระดับเฟส 25 + ตรวจซ้ำแล้วปิด/ไม่ปิด `security.md` #20 และ #21** (MR-15) — หลักฐานจากรอบนี้: ไม่มีเส้นทางใดใน `server/` อ่าน `legacy/` (MR-AC-1 · MR-AC-11) · ทางของฐานใหม่ (`0001_baseline.sql`) ไม่มี `DROP`/CHECK `'google'`/ขั้นถอดรูป · ฐาน dev ผ่านลายนิ้วมือ 8/8 รวม FK 9 ตัว (กันแถวกำพร้าของ #20) · `db:init` ไม่มีพฤติกรรมของตัวเองแล้ว
2. **#39** — ให้ระดับ และดูว่าทางแก้ที่เลือกปิดทั้งสองผล (production ถูกมองเป็น local · dump ฐานผิดตัว) · โยงกับ **#23** (MR-10 คือทางแก้สัญญาณที่สองของ #23 — ตรวจว่ายังใช้ได้กับ URL ทุกรูปที่ node-postgres รับ รวม unix socket #41 ข)
3. **ไฟล์ `backups/*.sql`** = dump ทั้งฐานพร้อมอีเมล/ชื่อจริง/สมุดบัญชี เป็น plain text ใต้ repo · ไม่มีนโยบายเก็บ/ลบ · `.gitignore` ที่กัน `backups/` ยังไม่ commit
4. **`MIGTEST_ADMIN_URL`** — เทสต์สร้าง/`DROP DATABASE … WITH (FORCE)` เฉพาะชื่อที่ตัวเองสร้าง (`fbs_migtest_<สุ่ม>_<n>`) และปฏิเสธ admin URL ที่ไม่ใช่ localhost (`migrate.test.js:184-186`) · ยืนยันว่าพอสำหรับวิธีที่ผู้ใช้จะเลือกใน #38 (เช่นถ้าให้ `fbs_app` CREATEDB ถาวร)
5. ข้อยกเว้น MR-9 บนฐาน **fresh** (รันไฟล์ irreversible โดยไม่มีธงและไม่ dump แม้ production) — "fresh" ตัดสินจาก "ไม่มีตารางใน `public`" เท่านั้น

---

## Unverified Behaviour — รอบนี้

รายการเต็มที่สะสมข้ามรอบอยู่ใน `## Unverified Behaviour — undeployed phases` ด้านล่าง (ข้อ 31–36 เพิ่มจากรอบนี้)

กฎที่รอบนี้ **อ่านแล้ว/รันบนเครื่อง dev แต่ไม่เคยเกิดบนสภาพแวดล้อมจริง**:

- `--baseline` จริงบนฐาน dev (T-2508) — มีแค่ `--dry-run` (ข้อ 31)
- runner และด่านบูตบนฐานที่ไม่ใช่ localhost / `NODE_ENV=production` จริง — สัญญาณที่สองของ MR-10 ทดสอบระดับฟังก์ชันเท่านั้น (ข้อ 32 · #39 · #41 ข)
- Postgres 16 ของ `docker-compose.yml` (README ข้อ 3) — ทุกเทสต์รันบน 17.4 (ข้อ 33)
- การทำลายข้อมูลด้วย `UPDATE` และรูปคำสั่งนอกรายการ MR-7 — ตรวจด้วยตาเท่านั้น (ข้อ 34 · U-20)
- การ dump/การกู้จากไฟล์ `backups/` ของฐานขนาดจริง — ไม่เคยลองกู้คืนสักครั้ง (ข้อ 35)
- migrate ขณะ server ทำงานอยู่ (ข้อ 36)

---

## Review Outcome

**Status:** ⚠️ Partial (FULL)

**ทำไมไม่ใช่ Verified**: T-2504 ยังมีข้อบกพร่องในด่านความปลอดภัยของขั้นที่ถอยไม่ได้ (#39) · T-2508 เป็นด่านของคนที่ยังไม่ได้รัน · เฟส 25 ติด 🔒 ที่มีแต่ `security` ปลดได้ (#20/#21) · `test:db` แดงโดยค่าตั้งต้นบนเครื่องนี้ (#38) · ตามกติกา autonomous มีแต่รอบ FULL ที่ Verified ทุกงานเท่านั้นที่ไปต่อได้เอง
**ทำไมไม่ใช่ Failed**: MR-AC-1…13 มีเทสต์ที่ผ่านจริงครบ (172/172) · mutation ทั้ง 4 ชุดถูกจับ · baseline เท่ากับฐาน dev จริงทุกบรรทัด (R-23) · ไม่มีเส้นทางใดที่ทำให้ข้อมูลหายแบบ #20 อีก · #39 ต้องใช้ URL ที่ผิดปกติ

**การตัดสินที่ต้องให้คนทำ** (agent ทำแทนไม่ได้ — ผู้ใช้หลับอยู่ระหว่างรอบนี้ จึงไม่ได้ถามอะไรเลย):

| # | ต้องตัดสิน | ใคร |
|---|---|---|
| 1 | รับผลรอบนี้ **หรือ** ส่ง #39 + #40 กลับ `devops` ก่อน (QA แนะนำ: **#40 ต้องแก้ก่อน T-2508** เพราะหลังบันทึก baseline แล้วแก้ไม่ได้ · #39 แก้ก่อนใช้ `--allow-irreversible` ครั้งแรก — T-1809) | ผู้ใช้ |
| 2 | **#38**: ทำให้ `test:db` เขียวบนเครื่องนี้ด้วยวิธีไหน (CREATEDB ให้ `fbs_app` · role ทดสอบแยก + `MIGTEST_ADMIN_URL` ใน `.env` · cluster ชั่วคราว) — ต้องใช้สิทธิ์ superuser ซึ่ง agent ไม่ใช้ | ผู้ใช้ → `devops` |
| 3 | **T-2508**: ดู output ของ `--baseline --dry-run` (Q2 — ผ่าน 8/8 · checksum `0876acf5ed82…` **จะเปลี่ยนถ้าแก้ #40**) แล้วอนุมัติให้รัน `--baseline` บนฐาน dev · พร้อมยืนยันย้อนหลังการรันบนฐาน dev ของ T-204 (2026-09-19) และ T-505 (2026-09-14) | ผู้ใช้ → `devops` |
| 4 | **git**: ย้าย 9 ไฟล์เข้า `legacy/` ด้วย git (MR-2 สั่ง `git mv` — ตอนนี้เป็น `D` + `??`) และ commit `.gitignore` (`backups/`) พร้อมกัน · `backups/season-reset.js.bak` เก็บหรือลบ | ผู้ใช้ |
| 5 | การตัดสินใจของ `devops` ที่สัญญาไม่ได้ครอบ (#41) — โดยเฉพาะ (ค) ด่านบูตบล็อกการถอยโค้ดกลับบน production หรือไม่ | ผู้ใช้ผ่าน `system-analyst` |
| 6 | แถว `games` ที่ชุดทดสอบสร้างค้าง (#33 ข — 537 แถว · +13 รอบนี้) ลบหรือเก็บ | ผู้ใช้ |
| 7 | ยืนยันวันที่ของรอบนี้ (ใช้ 2026-11-26 จากสภาพแวดล้อมของ session) | ผู้ใช้ |

**ผู้รับงานต่อ**: `security` (ด่านเฟส 25 · #20/#21 · #39) · `devops` (#39 · #40 · #36 ง จ เมื่อผู้ใช้อนุญาต) · `system-analyst` → `test-planner` (#41) · session ฝั่ง Knowledge relay ตาราง "เพิ่ม 2026-11-26 (รอบ QA FULL เฟส 25)" ใน `## Knowledge sync`

---

