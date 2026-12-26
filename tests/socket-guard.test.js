// review.md #117 · #123 — guardRegistration (realtime/socketContext.js) ทดสอบตรง ๆ โดยไม่ต้องมี server/DB:
// listener ที่ throw แบบ sync หรือ reject แบบ async ต้องถูกจับ+ตอบ gameError ทั่วไป ไม่หลุดเป็น uncaughtException/unhandledRejection (process ดับ)
// และการครอบ `socket.on` เป็นแค่ช่วงลงทะเบียน (คืนค่าเดิมหลังจากนั้น)
const { EventEmitter } = require('events');
const { guardRegistration, sanitizePid } = require('../server/src/realtime/socketContext');
const { stripControlChars } = require('../server/src/shared/textClean');

let pass = 0;
let fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fakeSocket() {
  const s = new EventEmitter();
  s.connected = true;
  s.sent = [];
  const rawEmit = s.emit.bind(s);
  s.emit = (ev, ...args) => { if (ev === 'gameError') { s.sent.push(args[0]); return true; } return rawEmit(ev, ...args); };
  s.trigger = (ev, ...args) => rawEmit(ev, ...args);
  return s;
}

// เทสต์ที่จบโดยไม่ผ่านบรรทัดสรุป = รันไม่ครบ = ไม่ผ่าน (review.md #123)
let finished = false;
process.on('exit', () => {
  if (finished) return;
  console.log('  FAIL เทสต์จบก่อนถึงบรรทัดสรุป — รันไม่ครบ');
  process.exitCode = 1;
});

(async () => {
  const escaped = [];
  process.on('unhandledRejection', (e) => escaped.push(`unhandledRejection: ${e && e.message}`));
  process.on('uncaughtException', (e) => escaped.push(`uncaughtException: ${e && e.message}`));

  console.log('sanitizePid — ค่าสงวนของการข้ามโหวต');
  check("pid 'skip' ถูกปฏิเสธ (รวมมีช่องว่างรอบ)", sanitizePid('skip') === null && sanitizePid(' skip ') === null);
  check('pid ปกติยังผ่าน', sanitizePid('skip-1') === 'skip-1' && sanitizePid('p1') === 'p1');

  console.log('guardRegistration — ครอบ socket.on ทุกตัวที่ลงทะเบียน');
  const socket = fakeSocket();
  const calls = [];
  guardRegistration(socket, () => {
    socket.on('syncThrow', () => { throw new Error('sync ล้ม'); });
    socket.on('asyncReject', async () => { throw new Error('async ล้ม'); });
    socket.on('promiseReject', () => Promise.reject(new Error('reject ตรง ๆ')));
    socket.on('destructureNull', ({ a } = {}) => calls.push(a)); // ค่าเริ่มต้นกันได้เฉพาะ undefined — null ยังโยน
    socket.on('fine', (x) => calls.push(x));
    socket.on('disconnect', () => { throw new Error('disconnect ล้ม'); });
    socket.on('lateRegistered', () => { throw new Error('ลงทะเบียนทีหลัง'); }); // ลงทะเบียนในชุดเดียวกัน = ถูกครอบด้วย
  });
  // listener ที่ไม่ถูกครอบจะโยนกลับมาที่ผู้ยิงตรง ๆ — จับไว้เป็นความล้มเหลวของเทสต์ (ไม่ปล่อยให้เทสต์ตายเงียบ ๆ · review.md #123)
  const fire = (...args) => { try { socket.trigger(...args); } catch (e) { escaped.push(`sync: ${e.message}`); } };
  fire('syncThrow');
  fire('asyncReject');
  fire('promiseReject');
  fire('destructureNull', null);
  fire('disconnect');
  fire('lateRegistered');
  await sleep(100);
  check('listener ที่ throw sync / reject async / reject ตรง ๆ / destructure null / disconnect ล้ม → ไม่หลุดเป็น uncaught', escaped.length === 0, escaped.join(' | '));
  check('ผู้เล่นได้ gameError ทั่วไป (ข้อความไม่เปิดรายละเอียด) สำหรับ event ปกติ 5 ตัว และ disconnect ไม่ส่งอะไร', socket.sent.length === 5 && socket.sent.every((p) => p.message === 'เกิดข้อผิดพลาด'), JSON.stringify(socket.sent));
  socket.trigger('fine', 7);
  check('negative control: listener ปกติยังทำงาน · ได้ argument ครบ', calls.at(-1) === 7, JSON.stringify(calls));

  console.log('\nหลังลงทะเบียนเสร็จ — คืน socket.on เดิม');
  check('socket.on ไม่ค้างเป็น wrapper (ไม่มี own property)', !Object.prototype.hasOwnProperty.call(socket, 'on'));
  socket.on('after', () => { throw new Error('นอกช่วงลงทะเบียน'); });
  let leaked = false;
  const onUncaught = () => { leaked = true; };
  process.once('uncaughtException', onUncaught);
  try { socket.trigger('after'); } catch { /* EventEmitter ปล่อย throw ตรง ๆ = ไม่ถูกครอบ ซึ่งถูกต้อง */ leaked = true; }
  process.off('uncaughtException', onUncaught);
  check('ตัวที่ลงทะเบียนนอก guardRegistration ไม่ถูกครอบ (จึงไม่มีผลข้างเคียงนอกช่วง)', leaked === true);

  console.log('\nregister() โยน error — ต้องคืน socket.on เดิมก่อนโยนต่อ');
  const s2 = fakeSocket();
  let threw = false;
  try { guardRegistration(s2, () => { throw new Error('ลงทะเบียนพัง'); }); } catch { threw = true; }
  check('error จากการลงทะเบียนโยนต่อ (ให้ชั้น connection ตัดทิ้ง) และ socket.on ถูกคืน', threw && !Object.prototype.hasOwnProperty.call(s2, 'on'));

  console.log('\nstripControlChars (review.md #124)');
  check('ตัด NUL และ C0 อื่น (ยกเว้น \\t \\n \\r) · DEL', stripControlChars('a\u0000b\u0001c\u007fd\te\nf\rg') === 'abcd\te\nf\rg');
  check('ข้อความไทย/อีโมจิ/ช่องว่างปกติไม่เปลี่ยน', stripControlChars('ใบ้ ⚽ 🙂 ok') === 'ใบ้ ⚽ 🙂 ok');
  check('รับค่าที่ไม่ใช่สตริงโดยไม่โยน', stripControlChars(12) === '12' && stripControlChars('') === '');

  console.log(`\nรวม: ${pass} ผ่าน / ${fail} ไม่ผ่าน`);
  finished = true;
  process.exit(fail === 0 ? 0 : 1);
})();
