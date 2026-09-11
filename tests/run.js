// ตัวรันชุดทดสอบของโปรเจกต์ — `npm test` (ไม่ต้องมี DB) และ `npm run test:db` (ต้องมี Postgres)
//
// ทุกไฟล์ในนี้เป็นสคริปต์ยืนเดี่ยวที่นับ pass/fail ของตัวเองแล้ว exit ตามผล ตัวรันนี้จึงแค่เรียกทีละตัว
// เป็น child process (กันเทสต์ตัวหนึ่งทำ state ของอีกตัวเพี้ยน) แล้วสรุปรวม
// จงใจไม่ใช้ test framework: โปรเจกต์ยังไม่มี test-plan.md ที่ระบุว่าจะใช้อะไร การเลือก framework
// เป็นการตัดสินใจที่ค้างอยู่ ไม่ใช่สิ่งที่ตัวรันควรตัดสินแทน
const { spawnSync } = require('child_process');
const path = require('path');

const withDb = process.argv.includes('--db');

const SUITES = [
  { file: 'socket-ratelimit.test.js', needsDb: false, name: 'เพดานความถี่บน socket' },
  { file: 'socket-ratelimit-extra.test.js', needsDb: false, name: 'เพดานความถี่ — เคสขอบ' },
  { file: 'shutdown.test.js', needsDb: false, name: 'เส้นทางปิดเซิร์ฟเวอร์' },
  { file: 'security-headers.test.js', needsDb: false, name: 'header ที่ปุ่ม Google Sign-In ต้องพึ่ง (COOP/CSP)' },
  { file: 'coins-regression.test.js', needsDb: true, name: 'regression เหรียญ/ตั๋ว/บัตรผ่าน/เกมเต็มรอบ' },
  { file: 'profile-frames.test.js', needsDb: true, name: 'รูปโปรไฟล์ / กรอบ / ปิดฤดูกาล' },
];

const selected = SUITES.filter((s) => withDb || !s.needsDb);
const skipped = SUITES.filter((s) => !selected.includes(s));

let failed = 0;
for (const suite of selected) {
  console.log(`\n${'='.repeat(70)}\n▶ ${suite.name} (${suite.file})\n${'='.repeat(70)}`);
  const result = spawnSync(process.execPath, [path.join(__dirname, suite.file)], { stdio: 'inherit' });
  if (result.status !== 0) {
    failed += 1;
    console.log(`✗ ${suite.name} — exit ${result.status}`);
  }
}

console.log(`\n${'='.repeat(70)}`);
if (skipped.length > 0) {
  console.log(`ข้ามไป ${skipped.length} ชุด (ต้องมี Postgres — รันด้วย \`npm run test:db\`): ${skipped.map((s) => s.file).join(', ')}`);
}
console.log(failed === 0 ? `✓ ผ่านครบ ${selected.length} ชุด` : `✗ ไม่ผ่าน ${failed} จาก ${selected.length} ชุด`);
process.exit(failed === 0 ? 0 : 1);
