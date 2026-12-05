# review/phase-9.md — membership-coins

รอบที่ปิดแล้วย้ายมาจาก `review.md` แบบ **verbatim** เมื่อ 2026-11-26 (วันที่จากสภาพแวดล้อมของ session — ผู้ใช้ยังไม่ได้ยืนยัน)
โดย `qa-engineer` ตาม `policies/documentation.md` §4 — ถูกแทนที่ด้วยรอบ verify **2026-11-26 (FULL · เฟส 13 🔒 Auth ของแอป ฝั่ง server · T-1301…T-1308 + T-2508)** ใน `review.md`
· ไม่มีใครเปิดไฟล์นี้ตอนเริ่มงานตามปกติ · สถานะล่าสุดของ Open Issue อยู่ใน `review.md` เสมอ

---

## Verification Summary — 2026-11-26 (TARGETED รอบสอง · แก้ของ `devops` สองรอบต่อ sec #28 · #30 · #31)

**ผู้ตรวจ**: agent `qa-engineer` · **โหมด**: **TARGETED** · **effort**: คำสั่งไม่ได้ระบุ → ทำเต็มภายในขอบเขต (สวีปกลไกทั้งชุด · `migrate.test.js` บน cluster ชั่วคราว 1 ครั้ง · mutation 13 ชุดระดับฟังก์ชันไม่ใช้ DB · probe บน PG 17 จริง · อ่านอย่างเดียวบนฐาน dev)
· **วันที่**: 2026-11-26 — **วันที่จากสภาพแวดล้อมของ session ผู้ใช้ยังไม่ได้ยืนยัน**
· รอบก่อนหน้า (TARGETED · ⚠️ Partial) ย้ายแบบ verbatim ไป [`review/phase-8.md`](review/phase-8.md) แล้ว

**ขอบเขต** (ตามคำสั่ง ไม่ได้ขยายเงียบ ๆ): การแก้ของ `devops` สองรอบหลังรอบ TARGETED ก่อนหน้า
- `server/src/db/migrate.js` — `DROP_COLUMN_RE` (DROP ตามด้วยช่องว่างหรือ `"` · lookbehind ของ `expression`/`identity`) · `stripSql` โหมด `'dollar'` + `identCont`/`prevIdentCont` + guard ของ `E'…'` · `findDestructive` 4 ฉบับ · รูปแบบใหม่ `DROP FUNCTION|PROCEDURE|ROUTINE|AGGREGATE … CASCADE` · `DROP TYPE|DOMAIN|EXTENSION|COLLATION … CASCADE` · `ALTER TYPE … DROP ATTRIBUTE … CASCADE` · `DOLLAR_TAG_RE` อักษรไม่ใช่ ASCII
- `server/src/db/pgDump.js` — `dumpEnv()` ตัดตัวแปร libpq · probe `--version` timeout 30 s · `hasDumpHeader` 4 KB แรก
- `server/package.json` pin `pg-connection-string@2.14.0` · `package-lock.json` · `tests/migrate.test.js` (232 เคส)
- งานที่ผูก: **T-2504** (dump/ธง/production) · **T-2507** (เทสต์) · finding ที่เกี่ยว: sec **#28** · **#30** · **#31**
- **นอกขอบเขต**: T-2501…T-2503 · T-2505 · T-2506 · T-2508 · ขอบเขต B ของรอบก่อน (T-402/404/801/1001/1002 — คงผลเดิม)

**เกณฑ์ที่ใช้เทียบ** (อ่านจริงรอบนี้): Knowledge `design.md` `§4.2` (MR-4 · MR-5 · MR-7 · MR-9 · MR-AC-5 · MR-AC-8) · `test-plan.md` **TP-2507** (.5 · .7 · .8 · .16 · .17 · .18) · `security.md` รอบตรวจซ้ำ #25/#26/#28 และรอบตรวจซ้ำรอบที่สอง #28/#30/#31 (2026-11-26)
· **Data Model**: รอบนี้ไม่มีไฟล์ schema เปลี่ยน (`0001_baseline.sql` ไม่ถูกแตะ — checksum เท่าเดิม) จึงไม่ได้อ่าน `§2` ทั้งหมด · `check-schema-contract.js` ใช้ไม่ได้ (ไม่มี `schema.prisma` — D-1/R-8) ไม่ใช่การข้าม

**`deterministic_gate`**: คำสั่งไม่ได้แนบผลแบบมีโครงสร้าง → ถือเป็น **disabled** · QA รันสวีปกลไกเองทั้งชุด

| คำสั่ง | ผล (QA รันเอง 2026-11-26) |
|---|---|
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm run build` | exit 0 |
| `npm test` | exit 0 · ผ่านครบ 9 ชุด · ข้าม 11 ชุดที่ต้องใช้ DB ตามออกแบบ |
| `npm run test:db` + `MIGTEST_ADMIN_URL` → **cluster PostgreSQL 17.4 ชั่วคราวของ QA** (port 54339 · trust · `fsync=off` · scratchpad `qa4` · **หยุดและลบแล้ว**) | exit 0 · **ผ่านครบ 20 ชุด** · `migrate.test.js` **232/232** (รันครั้งเดียว) · ฐาน `fbs_migtest_*` ค้าง 0 |
| `node .claude/scripts/static-analysis-gate.js` | **PASS** (lint · typecheck · build · test · security_scan · dependency_scan ok · format skip) — ด่าน `test` = `npm test` ไม่ครอบชุด DB |
| `node .claude/scripts/check-status-sync.js` | "nothing to check" — ฝั่ง DEV ไม่มี `plan.md` (three-repo mode) |
| ฐาน dev — `db:migrate -- --status` | exit 2 · สถานะ **legacy** (ตามคาด — T-2508 ยังไม่รัน) · อ่านอย่างเดียว |
| ฐาน dev — `db:migrate -- --baseline --dry-run` | exit 0 · ลายนิ้วมือ 8/8 · checksum `2f9271aadf73…` · ไม่ได้เขียนอะไร |
| `0001_baseline.sql` | `findDestructive` = `[]` · `findTransactionControl` = `[]` · `checksumOf` = **`2f9271aadf73539a…`** (เท่ากับรอบก่อน — QA คำนวณเอง) |

**ผลต่อฐาน dev** (อ่านอย่างเดียว หลังรอบ): ไม่มี `schema_migrations` · `users` 1 · `games` **643** (617 ตอนจบรอบก่อน · รวม `test:db` ของรอบนี้ 1 รอบ = +13 และการรันของ `devops` ระหว่างรอบ) → #33 (ข)

### Mutation ที่ QA รัน (preload แทนเนื้อไฟล์ตอนโหลด · ไม่ได้แก้ไฟล์จริง)

วิธี: ดึงบล็อกเทสต์ที่ไม่ใช้ DB ออกจาก `tests/migrate.test.js` ตามตัวอักษร (บล็อก timeout/probe/`dumpEnv` `:623-682` และบล็อก `security.md #28` `:711-787` = 36 check) มารันในสคริปต์ scratchpad — **assertion เป็นของเทสต์จริง ไม่ได้เขียนใหม่** · โค้ดจริงผ่าน 36/36 ก่อนทุก mutation

| mutation | ผล | check ที่จับได้ |
|---|---|---|
| **M-E** guard `E'…'` กลับเป็นแบบเดิม (`[A-Za-z0-9_]` ของตัวก่อน E) | **ถูกจับ** 34/36 | (E1) `ée'a\'` · `a$e'a\'` · `é$E'a\'` → COMMIT · (E1) `ADD d ée DEFAULT ée'a;\', DROP b` / MERGE |
| **M-COLL** ตัด `COLLATION` ออกจากกลุ่ม `DROP … CASCADE` | **ถูกจับ** 35/36 | (C1) |
| M-ATTR ถอด `ALTER TYPE … DROP ATTRIBUTE … CASCADE` | ถูกจับ 35/36 | (C2) |
| M-FUNC ถอด `DROP FUNCTION|… CASCADE` | ถูกจับ 35/36 | (3) |
| M-DQ ถอด `(?=")` ของ `DROP_COLUMN_RE` | ถูกจับ 35/36 | (1) `DROP"b"` |
| M-IDC `$` เริ่ม dollar-quote แม้ต่อท้าย identifier | ถูกจับ 35/36 | (5) `é$$; COMMIT;` |
| M-VAR ใช้แค่ฉบับเดิม (ตัด 3 ฉบับที่ล้างค่าคงที่) | ถูกจับ 31/36 | 5 ข้อ |
| **M-ENV** `dumpEnv` ไม่ตัดอะไรเลย | **ถูกจับ** 34/36 | ตัด PGSERVICE… · `dumpDatabase` ส่ง env ที่ไม่มี PGSERVICE… |
| M-ENVcase `dumpEnv` เทียบชื่อแบบสนตัวพิมพ์ | ถูกจับ 35/36 | `pgservice` ตัวพิมพ์เล็ก |
| M-PROBE probe `--version` ไม่มี timeout | ถูกจับ 35/36 | `PROBE_TIMEOUT_MS` ส่งให้ spawn |
| **M-TAG** `DOLLAR_TAG_RE` กลับเป็น ASCII | **รอด 36/36** | — ดู Issues Found **Q-1** |
| M-DOL ตัดฉบับ `'dollar'` (เหลือ `'strings'` + `true`) | รอด 36/36 | ไม่พบอินพุตที่ฉบับนี้จำเป็น (probe A ด้านล่าง ฉบับนี้ก็จับไม่ได้) — ถือเป็น mutant ที่เทียบเท่า · Info |
| M-HDR `hasDumpHeader` = "ไม่ว่าง" | ไม่ได้รัน | check ไฟล์ขยะของ #31 อยู่ในบล็อกที่ต้องใช้ฐาน (`:600-622`) · รันครั้งเดียวตามคำสั่ง จึงไม่ได้รัน mutation นี้กับ DB · โค้ดจริงผ่าน check เหล่านั้นใน 232/232 |

### Probe บน PG 17.4 จริง (ทรานแซกชัน + `ROLLBACK` · ฐาน `qa4probe` บน cluster ชั่วคราว · ลบแล้ว)

| # | SQL | PG ทำจริง | ตัวตรวจ |
|---|---|---|---|
| B | `ALTER TABLE a ADD c text DEFAULT $é$x;y$é$, DROP b;` | คอลัมน์ `a.b` หาย | ✅ `DROP COLUMN` (ภายใต้ M-TAG = `[]` — เทสต์ไม่ตรึง) |
| A | `DO 'BEGIN ALTER TABLE a ADD c text DEFAULT $$x;y$$, DROP b; END';` | คอลัมน์ `a.b` หาย | ❌ `[]` |
| A2 | `DO 'BEGIN ALTER TABLE a ADD c text DEFAULT ''x;y'', DROP b; END';` | คอลัมน์ `a.b` หาย | ❌ `[]` |
| A3 | `DO $$ BEGIN EXECUTE 'ALTER TABLE a ADD c text DEFAULT ''x;y'', DROP b'; END $$;` | คอลัมน์ `a.b` หาย | ❌ `[]` |
| A4 (ควบคุม) | `DO $$ BEGIN EXECUTE 'ALTER TABLE a DROP b'; END $$;` | คอลัมน์ `a.b` หาย | ✅ `DROP COLUMN` |
| C | `DROP OPERATOR ## (int, int) CASCADE;` (คอลัมน์ generated ใช้ตัวดำเนินการนี้) | คอลัมน์ `g.y` หาย | ❌ `[]` |
| D | `DROP TEXT SEARCH CONFIGURATION qcfg CASCADE;` (คอลัมน์ generated `to_tsvector('qcfg', …)`) | คอลัมน์ `ts.v` หาย | ❌ `[]` |
| E | `DROP LANGUAGE plpgsql CASCADE;` | PG ปฏิเสธ (extension ต้องใช้) | — ไม่ใช่ช่อง |

ข้อสังเกต: A/A2/A3 คือ `;` ใน **ค่าคงที่ที่ซ้อนอยู่ในสตริง** ที่ PG รันจริง (เนื้อ `DO '…'` หรือ `EXECUTE '…'` ที่ไม่ได้ต่อสตริง) — `stripSql` คัดลอกเนื้อสตริงดิบ (ไม่ล้างค่าคงที่ข้างใน) ฉบับที่เก็บสตริงจึงถูก `;` ตัด ส่วนฉบับที่ล้างสตริงก็ล้างคำสั่งทิ้งทั้งก้อน · ไม่ใช่ "ต่อสตริง" ตามรายการที่ยอมรับ (U-20 / `security.md` #28) เพราะ A4 แบบเดียวกันที่ไม่มี `;` ถูกจับ — ตัวตรวจตั้งใจอ่านเนื้อ `EXECUTE '…'` · C/D ลบคอลัมน์ generated (ข้อมูลคำนวณใหม่ได้) — คลาสเดียวกับ `DROP FUNCTION … CASCADE` ที่ `security` ให้แก้ และไม่อยู่ในรายการที่ยอมรับ

### Contract checks (เทียบโค้ดจริง)

| ข้อ | ผล | หลักฐาน |
|---|---|---|
| **sec #28 ข้อ (1)** guard ของ `E'…'` | ✅ | `migrate.js` `stripSql` ใช้ `prevIdentCont` (สถานะ token ของตัวก่อน E ตาม `IDENT_CONT_RE` ซึ่งรวม `$` และ `\u0080-￿`) แทนการดูอักขระใน `out` · ไล่ทุกทางที่ `out` ลงท้ายด้วย `E`/`e` ได้ — มีแต่สาขาปกติ (สตริง/คอมเมนต์/`""`/dollar ลงท้ายด้วย `'`·` `·`"`·`$`) จึงไม่มีสถานะค้าง · ตรงกฎ lexer ของ PG (`ée'…'` = สตริงธรรมดา · `$$x$$E'…'` / `"x"E'…'` = E-string) · M-E ถูกจับ |
| **sec #28 ข้อ (2)** `DROP COLLATION … CASCADE` · `ALTER TYPE … DROP ATTRIBUTE … CASCADE` | ✅ | ทั้งสองใช้ `either()` (4 ฉบับ) · ไม่มี CASCADE / `ADD ATTRIBUTE` / คอมเมนต์ `cascade` ไม่ถูกจับ · M-COLL · M-ATTR ถูกจับ |
| `DROP_COLUMN_RE` · `DROP FUNCTION… CASCADE` · `DOLLAR_TAG_RE` · `identCont` (รอบแรกของ `devops`) | ✅ ทำงาน · ⚠️ M-TAG ไม่มีเทสต์จับ | M-DQ · M-FUNC · M-IDC ถูกจับ · probe B ผ่านบนโค้ดจริง |
| checksum (MR-AC-5) | ✅ ไม่เปลี่ยน | `normalizeSql` = ตัด BOM + CRLF→LF เท่านั้น · CR เดี่ยวแปลงเฉพาะ `normalizeForScan` · baseline `2f9271aadf73539a…` |
| `0001_baseline.sql` ไม่เกิด false positive | ✅ | `findDestructive` = `[]` · `findTransactionControl` = `[]` (QA เรียกเอง + check ในเทสต์) |
| **sec #30** `dumpEnv()` | ✅ | ตัด `PGSERVICE` · `PGSERVICEFILE` · `PGSYSCONFDIR` · `PGHOSTADDR` · `PGTARGETSESSIONATTRS` · `PGLOADBALANCEHOSTS` แบบไม่สนตัวพิมพ์ แล้วทับด้วย `connectionEnv()` (`resolveTarget` ตัวเดียวกับไดรเวอร์ — MR-9 ข / TP-2507.16) · `dumpDatabase` ใช้ `dumpEnv` จุดเดียว · เคส pg_dump ตัวจริง + service หลอกผ่านใน 232/232 · M-ENV · M-ENVcase ถูกจับ |
| **sec #31 (ข)** probe `--version` 30 s · หัวไฟล์ 4 KB | ✅ | `PROBE_TIMEOUT_MS = 30000` + `killSignal: 'SIGKILL'` · `hasDumpHeader` ใช้ `/^-- PostgreSQL database dump\r?$/m` กับ 4096 ไบต์แรก · ไฟล์ขยะ 1 ไบต์/ข้อความอื่น/หัวเลย 4 KB → backup_failed ไม่รัน (ใน 232/232) · M-PROBE ถูกจับ · ข้อสังเกต Info ของ `security` (หัวอยู่ตำแหน่งใดใน 4 KB ก็ผ่าน · คอมเมนต์เขียน "ขึ้นต้น") ยังจริง — ไม่ใช่ช่อง |
| **sec #31 (ก)** dependency ตรง | ✅ | `server/package.json:26` `"pg-connection-string": "2.14.0"` · lockfile `:5864` (workspace `server`) · ไม่มีแพ็กเกจเพิ่ม |

## Verified File Manifest

ไฟล์ที่ QA เปิดอ่านจริงในรอบนี้: `server/src/db/migrate.js` (`:55-260`) · `server/src/db/pgDump.js` (ทั้งไฟล์) · `server/package.json` (dependency) · `package-lock.json` (`pg-connection-string`) ·
`tests/migrate.test.js` (`:1-63` · `:581-790`) · `server/src/db/migrations/0001_baseline.sql` (ผ่าน `findDestructive`/`findTransactionControl`/`checksumOf`) ·
Knowledge `design.md` `§4.2` (MR-4 · 5 · 7 · 9 · MR-AC-8/9) · `test-plan.md` TP-2507 · `security.md` #28 · #30 · #31 + รอบตรวจซ้ำสองรอบ

---

## Per-Task Results

| งาน / รายการ | ผล | หลักฐาน |
|---|---|---|
| **T-2504** 🔒 | ✅ **Verified** (ฟังก์ชัน) · 🔒 เฟส 25 ยังรอ `security` | sec #30: `dumpEnv` ทำให้ `pg_dump` ต่อเป้าหมายเดียวกับไดรเวอร์แม้ environment ตั้ง service/hostaddr ไว้ (เทสต์ pg_dump จริง + M-ENV/M-ENVcase) · sec #31: probe มีเพดานเวลา · ไฟล์สำรองต้องมีหัว pg_dump · MR-AC-8/9 · TP-2507.16 ไม่ถดถอย (232/232) |
| **T-2507** | ✅ **Verified** | MR-AC-1…13 + TP-2507.14/.16 · 232/232 · mutation 10 จาก 13 ชุดถูกจับ (M-TAG รอด → Q-1 · M-DOL เทียบเท่า · M-HDR ไม่ได้รัน) · ช่องที่ Q-1 ชี้เป็นการแก้เสริมของ sec #28 ไม่ใช่ MR-AC — ไม่ทำให้ T-2507 ตก |
| sec **#28** (การแก้รอบสองของ `devops`) | ⚠️ **Partial** | สองกลุ่มที่ `security` ค้างไว้แก้จริงและมีเทสต์จับ (M-E · M-COLL · M-ATTR) · **แต่ QA พบช่องใหม่ที่ PG รันจริงและตัวตรวจคืน `[]` นอกรายการที่ยอมรับ**: Q-2 (`;` ในค่าคงที่ซ้อนในสตริงที่ถูกรัน) · Q-3 (`DROP OPERATOR` / `DROP TEXT SEARCH CONFIGURATION … CASCADE`) · และ Q-1 (เทสต์ไม่ตรึง tag ไม่ใช่ ASCII) · QA ไม่ปิด/ไม่ให้ระดับ finding ของ `security` |
| sec **#30** | ✅ (ผลเชิงฟังก์ชัน) | ตรงกับที่ `security` ปิดแล้ว |
| sec **#31** | ✅ (ผลเชิงฟังก์ชัน) | ตรงกับที่ `security` ปิดแล้ว |

**สรุป**: งาน 2 ✅ (T-2504 · T-2507) · ❌ 0 · รายการแก้ 1 ⚠️ (#28) · **ไม่มี task เปลี่ยนสถานะ** → ไม่มีแถว Knowledge sync ใหม่

---

## Issues Found

| # | ระดับ (QA) | เรื่อง | จุด | ส่งให้ |
|---|---|---|---|---|
| Q-1 | Minor (ความเชื่อถือได้ของเทสต์) | **เทสต์ไม่ตรึง dollar-tag ที่ไม่ใช่ ASCII ใน `findDestructive`** — M-TAG (คืน `DOLLAR_TAG_RE` เป็น ASCII) ผ่าน 232 ข้อที่เกี่ยวทั้งหมด แต่ทำให้ probe B (`DEFAULT $é$x;y$é$, DROP b`) หลุดเป็น `[]` · check `(5 ควบคุม)` ใช้ `$é$ COMMIT; $é$` กับ `findTransactionControl` ซึ่งให้ `[]` ทั้งก่อนและหลัง mutation (ไม่มี `;` อยู่ระหว่าง tag กับ COMMIT ในรูปที่ทำให้ต่างกัน) | `tests/migrate.test.js:757` · `server/src/db/migrate.js` `DOLLAR_TAG_RE` | `devops` — เพิ่ม check `findDestructive('ALTER TABLE t ADD c text DEFAULT $é$x;y$é$, DROP b;')` ต้องมี `DROP COLUMN` และ/หรือ `findTransactionControl('SELECT $é$x; COMMIT; y$é$;')` ต้อง `[]` |
| Q-2 | → `security` ให้ระดับ (#28) | **`;` ในค่าคงที่ที่ซ้อนอยู่ในสตริงที่ PG รันจริง ทำให้ `DROP COLUMN` แบบจุลภาค (และ `MERGE … DELETE` / `DROP … CASCADE` ที่ผูกด้วย `[^;]` ทุกตัว) หลุด** — probe A · A2 · A3 ลบคอลัมน์จริง ตัวตรวจ `[]` · A4 ที่ไม่มี `;` ถูกจับ จึงไม่ใช่ "ต่อสตริง" ที่ยอมรับไว้ · ต้องเขียนเนื้อ `DO '…'` แบบสตริงหรือ `EXECUTE '…'` ที่มีค่าคงที่ซ้อน — ไม่เคยพบในไฟล์ของโปรเจกต์ | `server/src/db/migrate.js` `stripSql` (สาขา `'` คัดลอกเนื้อดิบ) · `findDestructive` | `security` (ให้ระดับ / รับเป็น Accepted / สั่ง `devops`) |
| Q-3 | → `security` ให้ระดับ (#28) | **`DROP OPERATOR … CASCADE` และ `DROP TEXT SEARCH CONFIGURATION … CASCADE` ลบคอลัมน์ generated ที่พึ่งมัน** (probe C · D) · คลาสเดียวกับ `DROP FUNCTION … CASCADE` ที่ `security` สั่งแก้ · ข้อมูลที่หายคำนวณใหม่ได้ · role ธรรมดาสร้างของเหล่านี้ได้ · (ที่ QA ไม่ได้ probe: `DROP TEXT SEARCH DICTIONARY/PARSER/TEMPLATE` · `DROP OPERATOR CLASS/FAMILY` · `DROP ACCESS METHOD` · `DROP CAST` — สองตัวหลังต้อง superuser สร้าง) | `server/src/db/migrate.js` `findDestructive` | `security` |
| Q-4 | Info | M-DOL (ตัดฉบับ `'dollar'`) รอดเทสต์ และ QA หาอินพุตที่ฉบับนี้จำเป็นไม่เจอ — ฉบับนี้ไม่ช่วยกรณี Q-2 เพราะเนื้อสตริงไม่ถูกล้างค่าคงที่ข้างใน · ไม่ใช่ข้อบกพร่อง (ไม่ทำให้หลวมลง) | `findDestructive` `variants` | `devops` (ไม่เร่ง — ถ้าแก้ Q-2 ให้ทบทวนพร้อมกัน) |

ข้อที่ไม่ได้เปลี่ยน: #38 (ค่าตั้งต้นของเครื่องยังแดง) · #41 · #33 (ข) ได้ตัวเลขใหม่ (643)

### สิ่งที่ `security` ต้องดู (QA ไม่ปิดด่านความปลอดภัย — มีเพียง `security` ที่ปิดได้)

1. **🔒 เฟส 25 / #28** — สองกลุ่มที่ค้าง (`E'…'` guard · COLLATION + ALTER TYPE DROP ATTRIBUTE CASCADE) QA ยืนยันว่าแก้จริงและมีเทสต์จับ · **แต่ #28 ยังไม่แคบเหลือแค่ช่องที่ยอมรับ (U-20)** — Q-2 และ Q-3 เป็นช่องที่ PG รันจริงและไม่อยู่ในรายการยอมรับ · ให้ `security` ให้ระดับ แล้วเลือก: แก้ (`devops`) หรือ ให้คนรับเป็น Accepted แล้วเพิ่มลง U-20 / TP-2507.18
2. Q-1 — การแก้ `DOLLAR_TAG_RE` ของรอบแรกถูกต้องบนโค้ดจริง (probe B) แต่ไม่มีเทสต์กันถอยหลัง

---

## Unverified Behaviour — รอบนี้

รายการเต็มอยู่ใน `## Unverified Behaviour — undeployed phases` ด้านล่าง (ข้อ 38 เพิ่มจากรอบนี้ · ข้อ 34 ได้หมายเหตุ)

- `dumpEnv` กับ `pg_service.conf` ของจริงบนเครื่อง production — พิสูจน์ด้วย service หลอกบน localhost เท่านั้น (เทสต์ + `security`)
- probe `--version` ที่ค้างนาน 30 s ของจริง — เทสต์ลดเพดานเหลือ 400 ms
- M-HDR ไม่ได้รัน (ดูตาราง mutation) — ด่านหัวไฟล์ยืนยันด้วยการรันบนโค้ดจริงเท่านั้น
- รูปคำสั่งทำลายที่ QA ไม่ได้ probe (Q-3 ส่วนท้าย) — ตรวจด้วยตาต่อไฟล์ migration ใหม่ทุกไฟล์ตาม TP-2507.18

---

## Review Outcome

**Status:** ⚠️ Partial (TARGETED)

**ทำไมไม่ใช่ Verified**: งาน T-2504 · T-2507 ผ่าน แต่รายการแก้ที่อยู่ในขอบเขต (sec #28) ยังไม่ครบ — QA พบช่องใหม่ที่ PG รันจริงและตัวตรวจไม่เห็น (Q-2 · Q-3) และการแก้ข้อหนึ่งของรอบแรกไม่มีเทสต์กันถอยหลัง (Q-1) · 🔒 เฟส 25 ยังรอ `security` (#28 เปิด) · รอบนี้เป็น TARGETED — ตามกติกา autonomous มีแต่รอบ FULL ที่ Verified ทุกงานเท่านั้นที่ไปต่อได้เอง
**ทำไมไม่ใช่ Failed**: ไม่มีข้อบกพร่องของโค้ดที่ขัดสัญญา `§4.2` (MR-7 ระบุแค่ DROP TABLE/COLUMN/SCHEMA · TRUNCATE · DELETE FROM — ทุกตัวยังถูกจับ) · #30 · #31 และสองกลุ่มของ #28 แก้จริงพร้อม mutation ที่ถูกจับ · `test:db` 20/20 ชุด (`migrate.test.js` 232/232) · baseline สะอาดและ checksum เท่าเดิม

**การตัดสินที่ต้องให้คนทำ** (agent ทำแทนไม่ได้ — ไม่ได้ถามผู้ใช้ตามคำสั่ง):

| # | ต้องตัดสิน | ใคร |
|---|---|---|
| 1 | รับผลรอบนี้ (T-2504 · T-2507 คง verified) **หรือ** ส่งกลับ | ผู้ใช้ |
| 2 | **Q-2 · Q-3** — แก้ก่อนรันไฟล์ irreversible แรก หรือรับเป็น Accepted (ผู้เขียนติดป้ายเอง + QA ตรวจด้วยตา) | ผู้ใช้ ← `security` ให้ระดับ |
| 3 | **Q-1** — ให้ `devops` เพิ่ม check 1–2 ข้อ | ผู้ใช้ → `devops` |
| 4 | **#38** ยังเปิด · **T-2508** checksum ที่จะเห็นยังเป็น `2f9271aadf73…` | ผู้ใช้ |
| 5 | ยืนยันวันที่ของรอบนี้ (ใช้ 2026-11-26 จากสภาพแวดล้อมของ session) | ผู้ใช้ |

**ผู้รับงานต่อ**: `security` (🔒 เฟส 25 — ให้ระดับ Q-2 · Q-3 ใน #28) · `devops` (Q-1 · และ Q-2/Q-3 ถ้าผู้ใช้สั่งแก้) · ไม่มีแถว relay ใหม่สำหรับ session ฝั่ง Knowledge

