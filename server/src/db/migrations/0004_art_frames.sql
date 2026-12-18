-- 0004_art_frames.sql — กรอบซื้อแบบภาพมีเอฟเฟกต์ 3 ใบ (ผู้ใช้เลือกแบบและราคา 2026-12-19)
--
-- เพิ่มแถวอย่างเดียว ไม่แก้โครงตาราง ไม่แตะกรอบเดิม · หน้าตาอยู่ในแอป (mobile/src/config/frameArt.ts) จึง asset_url = NULL
-- ถอยกลับได้ด้วยการลบ 3 แถวนี้ ตราบที่ยังไม่มี user_frames / users.equipped_frame_code ชี้มา (มีแล้วใช้ is_active = false แทน)
-- ราคา 200 เหรียญเท่า aura_gold · ปรับภายหลังด้วย migration ไฟล์ใหม่ · เมื่อไฟล์นี้ถูกรันที่ใดแล้ว **ห้ามแก้**
INSERT INTO frames (code, name_th, source, price_coins, rank_min, rank_max)
VALUES ('aura_storm', 'พายุสายฟ้าคลั่ง', 'coin', 200, NULL, NULL),
       ('trophy_golden_ball', 'ลูกหนังทองคำ', 'coin', 200, NULL, NULL),
       ('trophy_silver_cup', 'ถ้วยเงินสามสี', 'coin', 200, NULL, NULL)
ON CONFLICT (code) DO NOTHING;
