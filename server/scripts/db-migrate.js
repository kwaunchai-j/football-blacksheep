const { env } = require('../src/config/env');
const logger = require('../src/shared/logger');
const { migrate, EXIT } = require('../src/db/migrate');

// รัน migration ที่ค้าง — design.md §4.2 · แทน db:init เดิมที่ DROP ตารางทุกครั้ง (security.md #20 / #21)
//
//   npm run db:migrate                                   รันไฟล์ค้างตามลำดับ (แต่ละไฟล์ครั้งเดียวต่อฐาน)
//   npm run db:migrate -- --status                       บันทึกแล้ว · ค้าง · checksum ไม่ตรง (ไม่เขียนอะไร)
//   npm run db:migrate -- --dry-run                      แผนที่จะรัน + ธงที่ต้องใส่ (ไม่เขียนอะไร)
//   npm run db:migrate -- --baseline [--dry-run]         ฐานที่สร้างก่อนมี runner: ตรวจลายนิ้วมือแล้วบันทึก 0001_baseline (ครั้งเดียว)
//   npm run db:migrate -- --allow-irreversible <id>      อนุญาตไฟล์ที่ติดป้าย "-- migrate:irreversible" ทีละไฟล์ (ต้องมี pg_dump)
//   npm run db:migrate -- --confirm-production           ยืนยันว่าตั้งใจกับฐาน production (ใช้คู่กับ --allow-irreversible)
//
// สคริปต์ระดับ root เรียก node ตรง ๆ (ไม่ผ่าน --workspace=server) เพราะ `npm run ... -- --flag` ที่วิ่งผ่าน npm สองชั้น
// ธงจะถูก npm ชั้นในกลืนไป (เหตุผลเดียวกับ season:rollover)
//
// exit code: 0 สำเร็จ/ไม่มีอะไรค้าง · 1 SQL ล้ม (ไฟล์นั้น ROLLBACK) · 2 ปฏิเสธเพราะเงื่อนไขก่อนรัน · 3 ต้องมีธงจากคน

const USAGE = 'ใช้: npm run db:migrate [-- --status | --dry-run | --baseline] [--allow-irreversible <id>]... [--confirm-production]';
const ID_RE = /^[0-9]{4}_[a-z0-9_]+$/;

/**
 * @param {string[]} argv
 * @returns {{ error: string } | { help: true } | { mode: 'run' | 'status' | 'baseline', dryRun: boolean, allowIrreversible: string[], confirmProduction: boolean }}
 */
function parseArgs(argv) {
  /** @type {string[]} */
  const allowIrreversible = [];
  let status = false;
  let dryRun = false;
  let baseline = false;
  let confirmProduction = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') return { help: true };
    if (arg === '--status') status = true;
    else if (arg === '--dry-run') dryRun = true;
    else if (arg === '--baseline') baseline = true;
    else if (arg === '--confirm-production') confirmProduction = true;
    else if (arg === '--allow-irreversible' || arg.startsWith('--allow-irreversible=')) {
      const id = arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : argv[++i];
      if (!id || !ID_RE.test(id)) return { error: `--allow-irreversible ต้องตามด้วย id ของไฟล์ (เช่น 0003_drop_payments) — ได้รับ "${id ?? ''}"` };
      allowIrreversible.push(id);
    } else {
      return { error: `ไม่รู้จักธง "${arg}"` };
    }
  }
  if (status && baseline) return { error: '--status ใช้ร่วมกับ --baseline ไม่ได้' };
  return { mode: status ? 'status' : baseline ? 'baseline' : 'run', dryRun, allowIrreversible, confirmProduction };
}

/**
 * ตัวเข้าเดียวของ runner — db-migrate.js และ db-init.js (ชื่อเรียกอีกชื่อ) เรียกฟังก์ชันนี้ตัวเดียวกัน
 * จึงไม่มีทางที่สองคำสั่งจะมีพฤติกรรมต่างกัน (MR-AC-13)
 * @param {string[]} argv
 * @returns {Promise<number>} exit code
 */
async function main(argv) {
  const parsed = parseArgs(argv);
  if ('help' in parsed) {
    logger.info(USAGE);
    return EXIT.OK;
  }
  if ('error' in parsed) {
    logger.error(parsed.error);
    logger.error(USAGE);
    return EXIT.REFUSED;
  }
  const outcome = await migrate({
    connectionString: env.databaseUrl,
    nodeEnv: env.nodeEnv,
    mode: parsed.mode,
    dryRun: parsed.dryRun,
    allowIrreversible: parsed.allowIrreversible,
    confirmProduction: parsed.confirmProduction,
  });
  return outcome.exitCode;
}

if (require.main === module) {
  main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}

module.exports = { main, parseArgs };
