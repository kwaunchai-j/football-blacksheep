// ค่าที่ต้องตรงกับ CHECK constraint ใน db/migrations/0001_baseline.sql
// (แก้ CHECK ด้วยไฟล์ migration ใหม่ผ่าน db:migrate แล้วต้องมาแก้ที่นี่ด้วย เพื่อให้ validate ตั้งแต่ชั้น API ไม่ต้องรอ error จาก Postgres)
const ENTITY_TYPES = ['player', 'club', 'national_team', 'tournament', 'stadium', 'coach', 'position', 'rule'];

// design.md §2.16 (ข) · R-26 — คลังคำ (`entities`) แสดงและรับแค่ 2 ระดับ · ฐานไม่เปลี่ยน (CHECK ยังรับ 'กลาง' · DEFAULT ยังเป็น 'กลาง')
// แถวเดิมที่เป็น 'กลาง' อ่านเป็น 'ยาก' ผ่านค่าคงที่ SQL ที่เดียว (db/entityDifficulty.js) — ห้ามใช้รายการนี้ร่วมกับคำถาม quiz
const ENTITY_DIFFICULTIES = ['ง่าย', 'ยาก'];
const DEFAULT_ENTITY_DIFFICULTY = 'ยาก';

// คำถามทายผล (`quiz_questions`) คง 3 ระดับ ไม่มีการแปลง
const QUIZ_DIFFICULTIES = ['ง่าย', 'กลาง', 'ยาก'];
const DEFAULT_QUIZ_DIFFICULTY = 'กลาง';

module.exports = { ENTITY_TYPES, ENTITY_DIFFICULTIES, DEFAULT_ENTITY_DIFFICULTY, QUIZ_DIFFICULTIES, DEFAULT_QUIZ_DIFFICULTY };
