# legacy/ — เก็บเป็นประวัติ ห้ามรันด้วยมือ

ไฟล์ SQL 9 ไฟล์ในโฟลเดอร์นี้คือ migration ชุดเดิมของ `db:init` ก่อนมี migration runner (design.md `§4.2` MR-2)
ย้ายมาทั้งไฟล์ **โดยไม่แก้เนื้อไฟล์แม้แต่ไบต์เดียว** (checksum ถูกตรึงไว้ใน `tests/migrate.test.js`)

- **runner ไม่อ่านโฟลเดอร์นี้** — มันอ่านเฉพาะ `server/src/db/migrations/*.sql` ชั้นบนสุด
- **ห้ามรันด้วยมือ**: `schema.sql` DROP คลังคำ/เกมทุกตาราง และ `monetization.sql` DROP ตาราง `users` พร้อมเหรียญ/ตั๋ว/payments ทิ้งทุกครั้งที่รัน (security.md #20)
- ของที่ใช้จริงคือ **`../0001_baseline.sql`** — schema + ข้อมูลอ้างอิงหลังรันไฟล์ชุดนี้ครบตามลำดับเดิม
  (`schema` → `monetization` → `profile-frames` → `2026-09-12-membership-rules` → `2026-09-13-drop-google-picture` →
  `2026-09-13-items-hard-mode` → `2026-09-13-player-reports` → `2026-09-19-rename-card-price` → `2026-11-24-headsup`)
  `tests/migrate.test.js` (MR-AC-2) พิสูจน์ว่าสองทางได้ schema เท่ากันทุกตัวอักษร
- เทสต์ยังอ่านโฟลเดอร์นี้เพื่อจำลองฐาน "legacy" (ฐานที่สร้างก่อนมี runner) — อย่าลบหรือแก้ไฟล์
