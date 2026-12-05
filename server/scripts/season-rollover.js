const { closePool } = require('../src/db/pool');
const seasonRepository = require('../src/db/repositories/seasonRepository');
const logger = require('../src/shared/logger');

// ปิดฤดูกาลที่ครบกำหนด แจกกรอบให้ผู้เล่นตามอันดับ แล้วเปิดฤดูกาลถัดไป
//
// ทำไมเป็นสคริปต์แยกแทนที่จะเป็น node-cron ในโปรเซสของเซิร์ฟเวอร์ (ผู้ใช้เลือกทางนี้ 2026-09-10):
//   - รันหลาย instance แล้วไม่ปิดฤดูกาลซ้ำ — advisory lock ตัดตัวที่สองออกตั้งแต่ต้น
//   - เซิร์ฟเวอร์ล่มตอนถึงกำหนด ฤดูกาลก็ยังปิดได้ (cron ของ OS ไม่ได้อยู่ในโปรเซสเดียวกัน)
//   - กดรันเองได้เมื่อต้องการ ไม่ต้องรอ / ไม่ต้องรีสตาร์ทแอป
//
// ตั้ง cron ให้เรียกวันละครั้งได้เลย ปลอดภัย: ถ้าฤดูกาลยังไม่ครบกำหนดจะไม่ทำอะไรและออกด้วยรหัส 0
//
//   Linux/macOS (crontab -e) — ตี 4 ทุกวัน:
//     0 4 * * * cd /path/to/football-blacksheep && /usr/bin/npm run season:rollover >> /var/log/season.log 2>&1
//
//   Windows (Task Scheduler) — สร้าง Basic Task รายวัน สั่งรัน:
//     cmd /c cd /d C:\football-blacksheep && npm run season:rollover
//
// สคริปต์ระดับ root เรียก node ตรงๆ (ไม่ผ่าน --workspace=server เหมือน db:migrate) เพราะสคริปต์นี้รับธง
// และ `npm run ... -- --dry-run` ที่วิ่งผ่าน npm สองชั้นจะถูก npm ชั้นในกลืนไปเป็นธงของ npm เอง
//
// ธง:
//   --dry-run  บอกว่าจะปิดฤดูกาลไหนและใครได้กรอบอะไร โดยไม่เขียนอะไรลงฐานข้อมูลเลย
//   --force    ปิดทันทีแม้ยังไม่ครบ SEASON_LENGTH_DAYS (ใช้ตอนทดสอบ/ปิดฤดูกาลด้วยมือ)

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const force = args.includes('--force');

function describeAwards(awards) {
  if (awards.length === 0) return 'ไม่มีใครได้กรอบรางวัล (ไม่มีสถิติในฤดูกาลนี้)';
  return awards.map((a) => `  อันดับ ${a.rank} · user ${a.userId} → ${a.code}`).join('\n');
}

async function main() {
  const result = await seasonRepository.rollover({ force, dryRun });

  switch (result.status) {
    case 'locked':
      // ไม่ใช่ความผิดพลาด — อีก instance กำลังทำอยู่ ออกด้วยรหัส 0 เพื่อไม่ให้ cron เตือนทุกวัน
      logger.info('มีการปิดฤดูกาลทำงานอยู่แล้วที่อื่น รอบนี้ข้ามไป');
      return;
    case 'beta_skipped':
      // scheduler เรียกต่อได้ตามเดิม ออกด้วยรหัส 0 (design.md RM-15)
      logger.info('beta: ข้ามการปิดฤดูกาล');
      return;
    case 'not_due':
      logger.info(
        `${result.season.nameTh} ยังไม่ครบกำหนด (เริ่ม ${new Date(result.season.startedAt).toISOString()}) ไม่ทำอะไร`
      );
      return;
    case 'opened':
      logger.info(`ไม่พบฤดูกาลที่เปิดอยู่ จึงเปิด ${result.opened.name_th} ให้ใหม่`);
      return;
    case 'would_open_first':
      logger.info('[dry-run] ไม่พบฤดูกาลที่เปิดอยู่ — การรันจริงจะเปิดฤดูกาลใหม่ให้');
      return;
    case 'dry_run':
      logger.info(`[dry-run] จะปิด ${result.season.nameTh} และแจกกรอบ ${result.awards.length} ใบ:`);
      logger.info(describeAwards(result.awards));
      return;
    case 'rolled':
      logger.info(
        `ปิด ${result.closed.nameTh} แล้ว (ผู้เล่นมีสถิติ ${result.ranked} คน) และเปิด ${result.opened.name_th}`
      );
      logger.info(describeAwards(result.awards));
      return;
    default:
      logger.error(`ผลลัพธ์ที่ไม่รู้จักจาก rollover: ${result.status}`);
      process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    logger.error('ปิดฤดูกาลไม่สำเร็จ:', err.message);
    process.exitCode = 1;
  })
  .finally(closePool);
