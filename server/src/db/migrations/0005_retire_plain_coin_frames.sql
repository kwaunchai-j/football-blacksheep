-- 0005_retire_plain_coin_frames.sql — ปิดกรอบซื้อแบบเรียบ 6 ใบเดิม (ผู้ใช้ตัดสิน 2026-12-19: "เอาออก" เหลือเฉพาะชุดมีเอฟเฟกต์ใน 0004)
--
-- ปิดด้วย is_active ไม่ลบแถว: user_frames / users.equipped_frame_code มี FK มาที่นี่ · แบบเดียวกับ champion_s / top_ten_s ใน 0001
-- ผล: ไม่อยู่ในแคตตาล็อกและช่องเลือกกรอบ ซื้อไม่ได้ · คนที่ใส่อยู่ยังเห็นกรอบเดิม (แอปยังมีสูตรวาด)
-- ถอยกลับได้ด้วย migration ไฟล์ใหม่ที่ตั้ง is_active = true · เมื่อไฟล์นี้ถูกรันที่ใดแล้ว **ห้ามแก้**
UPDATE frames SET is_active = false
 WHERE code IN ('ring_bronze', 'ring_silver', 'ring_forest', 'glow_sunset', 'glow_ocean', 'aura_gold');
