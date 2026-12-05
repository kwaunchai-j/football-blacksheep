const logger = require('../src/shared/logger');
const { main } = require('./db-migrate');

// `db:init` เป็นชื่อเรียกอีกชื่อของ `db:migrate` (ผู้ใช้เลือก 2026-11-26 · design.md §4.2 ท้ายตารางคำสั่ง)
//
// เรียก runner ตัวเดียวกันกับ db-migrate.js ด้วยธงชุดเดียวกัน — พิมพ์แค่บรรทัดแนะนำบรรทัดเดียว ไม่มีพฤติกรรมต่างกันแม้แต่ธงเดียว
// (เดิมไฟล์นี้รันไฟล์ SQL ทุกไฟล์ซ้ำทุกครั้งและ DROP ตาราง users — เลิกแล้วทั้งหมด · ดู security.md #20/#21)
// ไฟล์ SQL เดิม 9 ไฟล์ย้ายไป server/src/db/migrations/legacy/ เก็บเป็นประวัติ ห้ามรันด้วยมือ ของที่ใช้จริงคือ 0001_baseline.sql

logger.warn('db:init เป็นชื่อเรียกอีกชื่อของ db:migrate — ต่อไปใช้ `npm run db:migrate` (ทำงานเหมือนกันทุกประการ)');

main(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
});
