const { closePool } = require('../src/db/pool');
const reportRepository = require('../src/db/repositories/reportRepository');
const { parseRetentionDays } = require('../src/db/reportRetention');
const logger = require('../src/shared/logger');

// ล้างข้อความดิบของรายงานผู้เล่น (`player_reports.context_text`) ที่พ้นกำหนดเก็บ (design.md MD-12 · plan.md T-1010)
//
// ทำอะไร: `UPDATE player_reports SET context_text = NULL` เมื่อ created_at (= วันที่รายงาน) พ้น REPORT_CONTEXT_RETENTION_DAYS วัน
//   [ผู้ใช้ตอบ Q-28 (ข) 2026-12-05 "นับจากวันที่รายงาน"] · reviewed_at ไม่มีผลกับการนับ
// ไม่ทำอะไร: ไม่ลบแถว — จำนวนรายงาน ผู้รายงานไม่ซ้ำ (MD-8) และ reviewed_at/reviewed_note ยังอยู่ครบ
//   ข้อความที่ล้างแล้วกู้ไม่ได้ (นโยบายที่ผู้ใช้สั่ง จึงไม่ทำ pg_dump) — log บอกแค่จำนวนแถว ไม่เคยพิมพ์ข้อความ
//
// เรียกวันละครั้งได้เลย ปลอดภัยและรันซ้ำได้ (รอบที่สองไม่เหลืออะไรให้ล้าง) · ทำงานทั้งโหมด beta และ full
// server เรียกการล้างเดียวกันเองแล้ว (ตอนบูต + ไม่เกินชั่วโมงละครั้ง) — สคริปต์นี้เหลือไว้สั่งมือและดู --dry-run
// T-1011: ก่อน deploy รุ่นที่ล้างเองครั้งแรก ต้องรัน --dry-run กับฐานจริงให้ผู้ใช้ดูก่อน
//
// สคริปต์ระดับ root เรียก node ตรงๆ (เหมือน season:rollover) เพราะรับธง — `npm run ... -- --dry-run` ผ่าน npm สองชั้นธงจะหาย
//
// ธง:
//   --dry-run  บอกจำนวนแถวที่จะล้าง โดยไม่เขียนอะไรลงฐานข้อมูลเลย
//   ธงอื่นทุกตัว → ไม่รันเลย (พิมพ์ผิดเป็น --dryrun แล้วลบจริงไม่ได้)
//
// env REPORT_CONTEXT_RETENTION_DAYS: จำนวนวันที่เก็บ — จำนวนเต็มบวก · ไม่ตั้ง/ว่าง = 90 · ค่าผิดรูป = ไม่รัน (exit 1)
//   (ต่างจาก REPORT_LIMIT_PER_REPORTER ที่ผิดรูปแล้วใช้ค่าตั้งต้น — ที่นี่ค่าผิดจะลบข้อมูลผิดช่วง จึงต้องดังแทนเดา)
//   ตัวตรวจค่าอยู่ที่ src/db/reportRetention.js (ใช้ร่วมกับ server)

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
