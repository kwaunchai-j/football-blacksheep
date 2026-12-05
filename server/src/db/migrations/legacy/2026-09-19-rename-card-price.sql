-- 2026-09-19-rename-card-price.sql — แถว item_catalog ของการ์ดเปลี่ยนชื่อ (plan.md T-807 · UP-2)
--
-- ผู้ใช้เคาะราคา 2026-09-19: การ์ดเปลี่ยนชื่อ (rename_card) = 50 เหรียญ/ใบ (repeatable — ซื้อเก็บได้หลายใบ)
-- เปลี่ยนชื่อครั้งแรกฟรีเสมอ (public_name_set_at IS NULL) การ์ดนี้ใช้ตั้งแต่ครั้งที่ 2 เป็นต้นไป (T-803)
-- ราคากรอบ 30/80/200 ผู้ใช้ยืนยันใช้ของเดิม (ไม่ใช่สมมติฐานอีกต่อไป) — ไม่มีอะไรให้ UPDATE เพราะค่าตรงกับ
-- ที่อยู่ในฐานอยู่แล้ว (ตรวจแล้วก่อนเขียนไฟล์นี้) เหลือแค่ปลดป้าย "(สมมติฐาน)" ในเอกสารซึ่งเป็นงานของ business-analyst
INSERT INTO item_catalog (code, name_th, price_coins, repeatable) VALUES
  ('rename_card', 'การ์ดเปลี่ยนชื่อ', 50, true)
ON CONFLICT (code) DO NOTHING;
