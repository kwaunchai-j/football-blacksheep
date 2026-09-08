// Windows ไม่มีสัญญาณจริง (kill -TERM = TerminateProcess ทันที ตัว handler ไม่เคยได้ทำงาน)
// จึงเรียก listener ตรงๆ ด้วย process.emit เพื่อวิ่งผ่านโค้ดปิดเซิร์ฟเวอร์ที่รอบนี้แก้ JSDoc ไว้
process.env.PORT = '45998';
require('../server/src/index.js');
const t0 = Date.now();
process.on('exit', (code) => {
  console.log(`[qa] process exit code=${code} หลังจาก ${Date.now() - t0} ms`);
});
setTimeout(() => {
  console.log('[qa] ยิง SIGTERM เข้า listener โดยตรง');
  process.emit('SIGTERM');
}, 1500);
