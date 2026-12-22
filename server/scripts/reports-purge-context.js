const { closePool } = require('../src/db/pool');
const reportRepository = require('../src/db/repositories/reportRepository');
const logger = require('../src/shared/logger');

// ล้างข้อความดิบของรายงานผู้เล่น (`player_reports.context_text`) ที่พ้นกำหนดเก็บ (design.md MD-12 · plan.md T-1010)
//
// ทำอะไร: `UPDATE player_reports SET context_text = NULL` เมื่อ created_at (= วันที่รายงาน) พ้น REPORT_CONTEXT_RETENTION_DAYS วัน
//   [ผู้ใช้ตอบ Q-28 (ข) 2026-12-05 "นับจากวันที่รายงาน"] · reviewed_at ไม่มีผลกับการนับ
// ไม่ทำอะไร: ไม่ลบแถว — จำนวนรายงาน ผู้รายงานไม่ซ้ำ (MD-8) และ reviewed_at/reviewed_note ยังอยู่ครบ
//   ข้อความที่ล้างแล้วกู้ไม่ได้ (นโยบายที่ผู้ใช้สั่ง จึงไม่ทำ pg_dump) — log บอกแค่จำนวนแถว ไม่เคยพิมพ์ข้อความ
//
// เรียกวันละครั้งได้เลย ปลอดภัยและรันซ้ำได้ (รอบที่สองไม่เหลืออะไรให้ล้าง) · ทำงานทั้งโหมด beta และ full
// scheduler บนฐานจริงเป็นงาน T-1011 (devops) — ก่อนเปิดต้องรัน --dry-run ให้ผู้ใช้ดูก่อน
//
// สคริปต์ระดับ root เรียก node ตรงๆ (เหมือน season:rollover) เพราะรับธง — `npm run ... -- --dry-run` ผ่าน npm สองชั้นธงจะหาย
//
// ธง:
//   --dry-run  บอกจำนวนแถวที่จะล้าง โดยไม่เขียนอะไรลงฐานข้อมูลเลย
//   ธงอื่นทุกตัว → ไม่รันเลย (พิมพ์ผิดเป็น --dryrun แล้วลบจริงไม่ได้)
//
// env REPORT_CONTEXT_RETENTION_DAYS: จำนวนวันที่เก็บ — จำนวนเต็มบวก · ไม่ตั้ง/ว่าง = 90 · ค่าผิดรูป = ไม่รัน (exit 1)
//   (ต่างจาก REPORT_LIMIT_PER_REPORTER ที่ผิดรูปแล้วใช้ค่าตั้งต้น — ที่นี่ค่าผิดจะลบข้อมูลผิดช่วง จึงต้องดังแทนเดา)
//   อ่านในไฟล์นี้เอง ไม่ผ่าน config/env.js

const DEFAULT_RETENTION_DAYS = 90;
const MAX_RETENTION_DAYS = 1000000; // เพดานทางเทคนิค (~2,700 ปี): เกินนี้ now() − interval ตกนอกช่วง timestamptz ของ Postgres (4713 BC) · ไม่ใช่กติกาธุรกิจ

// คืนจำนวนวัน หรือโยน Error ภาษาไทยเมื่อผิดรูป — รับเฉพาะเลขจำนวนเต็มบวกล้วน ("0" "-1" "abc" "1.5" "5abc" " " ไม่ผ่าน)
function parseRetentionDays(value) {
  if (value === undefined || value === '') return DEFAULT_RETENTION_DAYS;
  const text = String(value);
  const days = /^[1-9]\d*$/.test(text) ? Number(text) : NaN;
  if (!Number.isSafeInteger(days) || days > MAX_RETENTION_DAYS) {
    throw new Error(`REPORT_CONTEXT_RETENTION_DAYS ต้องเป็นจำนวนเต็มตั้งแต่ 1 ถึง ${MAX_RETENTION_DAYS} (ได้รับ "${text}") — ไม่ได้ล้างอะไร`);
  }
  return days;
}

function parseArgs(argv) {
  const unknown = argv.filter((a) => a !== '--dry-run');
  if (unknown.length > 0) throw new Error(`ไม่รู้จักธง ${unknown.join(' ')} (มีแค่ --dry-run) — ไม่ได้ล้างอะไร`);
  return { dryRun: argv.includes('--dry-run') };
}

async function main() {
  // ตรวจอินพุตให้ครบก่อนแตะฐานข้อมูล
  const { dryRun } = parseArgs(process.argv.slice(2));
  const retentionDays = parseRetentionDays(process.env.REPORT_CONTEXT_RETENTION_DAYS);

  const result = await reportRepository.purgeContext({ retentionDays, dryRun });
  const cutoff = new Date(result.cutoff).toISOString();
  if (dryRun) {
    logger.info(`[dry-run] เก็บข้อความรายงาน ${retentionDays} วัน (นับจากวันที่รายงาน ≤ ${cutoff}) — จะล้างข้อความ ${result.rows} แถว (ไม่ลบแถว) · ยังไม่ได้เขียนอะไร`);
    return;
  }
  logger.info(`ล้างข้อความรายงานแล้ว ${result.rows} แถว (เก็บ ${retentionDays} วัน · รายงานที่สร้างก่อนหรือเท่ากับ ${cutoff}) · ไม่ได้ลบแถวใด`);
}

main()
  .catch((err) => {
    logger.error('ล้างข้อความรายงานไม่สำเร็จ:', err.message);
    process.exitCode = 1;
  })
  .finally(closePool);
