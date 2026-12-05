// ค่าที่ต้องตรงกับ CHECK constraint ใน db/migrations/0001_baseline.sql
// (แก้ CHECK ด้วยไฟล์ migration ใหม่ผ่าน db:migrate แล้วต้องมาแก้ที่นี่ด้วย เพื่อให้ validate ตั้งแต่ชั้น API ไม่ต้องรอ error จาก Postgres)
const ENTITY_TYPES = ['player', 'club', 'national_team', 'tournament', 'stadium', 'coach', 'position', 'rule'];
const DIFFICULTIES = ['ง่าย', 'กลาง', 'ยาก'];
const DEFAULT_DIFFICULTY = 'กลาง';

module.exports = { ENTITY_TYPES, DIFFICULTIES, DEFAULT_DIFFICULTY };
