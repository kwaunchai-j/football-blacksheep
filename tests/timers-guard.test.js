// review.md #117 — callback ของตัวจับเวลา (TimerRegistry) ที่ throw หรือ reject ต้องไม่หลุดเป็น uncaughtException/unhandledRejection (process ดับ)
// ไม่ใช้ DB · ไม่ต่อเน็ต · ตัวจับเวลาจริงของเกม (หมดเวลาใบ้/ตอบ/หลุด) เป็น async เกือบทั้งหมด — ที่นี่จำลองด้วย callback ที่ล้มโดยตรง
const { TimerRegistry, TIMER } = require('../server/src/realtime/timers');

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const escaped = [];
  process.on('unhandledRejection', (e) => escaped.push(`unhandledRejection: ${e && e.message}`));
  process.on('uncaughtException', (e) => escaped.push(`uncaughtException: ${e && e.message}`));
  const reg = new TimerRegistry();
  let healthy = 0;

  reg.schedule(TIMER.CLUE, 'T1', 5, async () => { throw new Error('async ล้ม'); });
  reg.schedule(TIMER.READY, 'T2', 5, () => { throw new Error('sync ล้ม'); });
  reg.schedule(TIMER.QUIZ_REVEAL, 'T3', 5, () => Promise.reject(new Error('reject ตรง ๆ')));
  reg.schedule(TIMER.DISCONNECT, 'T4', 5, async () => { healthy += 1; }, 'pid-x'); // negative control: ตัวที่ไม่ล้มยังทำงาน
  reg.schedule(TIMER.WHOAMI_TURN, 'T5', 5, () => { healthy += 1; });
  await sleep(200);

  check('callback ที่ throw/reject 3 แบบ ไม่หลุดออกเป็น uncaughtException/unhandledRejection', escaped.length === 0, escaped.join(' | '));
  check('negative control: callback ที่ไม่ล้มยังทำงานครบ (async + sync)', healthy === 2, String(healthy));
  check('ตัวจับเวลาที่ทำงานแล้วถูกลบออกจากทะเบียน (ไม่ค้าง) แม้ callback ล้ม', reg.timers.size === 0, String(reg.timers.size));
  reg.schedule(TIMER.CLUE, 'T6', 5, () => { healthy += 1; });
  await sleep(60);
  check('หลังมี callback ล้ม ทะเบียนยังใช้ตั้งตัวจับเวลาใหม่ได้', healthy === 3, String(healthy));

  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  process.exit(fail === 0 ? 0 : 1);
})();
