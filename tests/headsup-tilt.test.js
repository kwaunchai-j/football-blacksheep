// ทายนักเตะบนหัว — ตัวตรวจการเอียง (client/src/headsup.js) · ไม่ต้องมี DB
// ตรวจสูตรที่เกมพึ่งพา: หน้าจอหงาย/คว่ำ/ตั้งตรง ในทั้งท่าแนวตั้งและแนวนอน และกฎ "ต้องตั้งตรงก่อนถึงนับครั้งถัดไป"
const ROOT = require('path').join(__dirname, '..');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const near = (a, b) => Math.abs(a - b) < 1e-9;

(async () => {
  const { screenUpness, createTiltDetector } = await import('file:///' + (ROOT + '/client/src/headsup.js').replace(/\\/g, '/'));

  console.log('\n[1] screenUpness');
  check('วางราบหน้าจอหงาย = +1', near(screenUpness(0, 0), 1));
  check('วางราบคว่ำหน้า = -1', near(screenUpness(180, 0), -1));
  check('ตั้งตรงแนวตั้ง (beta 90) = 0', Math.abs(screenUpness(90, 0)) < 1e-9);
  check('ตั้งตรงแนวนอน (gamma ±90) = 0', Math.abs(screenUpness(0, 90)) < 1e-9 && Math.abs(screenUpness(0, -90)) < 1e-9);
  check('ไม่ขึ้นกับทิศที่หมุนจอ: เอียงหน้าจอลง 45° ท่าแนวตั้งกับแนวนอนได้ค่าเท่ากัน',
    near(screenUpness(135, 0), screenUpness(0, 135)) && screenUpness(135, 0) < -0.7);
  check('ค่า null → null', screenUpness(null, 0) === null && screenUpness(0, undefined) === null);

  console.log('\n[2] createTiltDetector');
  let hits = 0, passes = 0;
  const mk = () => { hits = 0; passes = 0; return createTiltDetector({ onHit: () => hits++, onPass: () => passes++ }); };

  let d = mk();
  d.feed(-0.9);
  check('เริ่มโดยเครื่องคว่ำอยู่แล้ว → ไม่นับ (ต้องตั้งตรงก่อน)', hits === 0 && passes === 0);
  d.feed(0.0); d.feed(-0.8);
  check('ตั้งตรงแล้วก้ม → ถูก 1', hits === 1 && passes === 0);
  d.feed(-0.9); d.feed(-1);
  check('ก้มค้างไว้ไม่นับซ้ำ', hits === 1);
  d.feed(0.1); d.feed(0.8);
  check('กลับตั้งตรงแล้วเงย → ผ่าน 1', hits === 1 && passes === 1);
  d.feed(0.9);
  check('เงยค้างไว้ไม่นับซ้ำ', passes === 1);

  d = mk();
  d.feed(0); d.feed(-0.5); d.feed(0.5);
  check('เอียงไม่ถึงเกณฑ์ (±0.6) → ไม่นับ', hits === 0 && passes === 0);
  d.feed(-0.61);
  check('เกินเกณฑ์ก้ม → ถูก', hits === 1);
  d.feed(0.5); d.feed(0.65);
  check('เอียงกลับมาถึงแค่ 0.5 ยังไม่ถือว่าตั้งตรง (เกณฑ์ 0.3) → ยังไม่นับผ่าน', passes === 0);
  d.feed(0.2); d.feed(0.7);
  check('ตั้งตรงแล้วเงย → ผ่าน', passes === 1);

  d = mk();
  d.feed(0); d.feed(NaN); d.feed(null); d.feed(undefined);
  check('ค่าเซ็นเซอร์ว่าง/NaN ไม่ทำให้พัง ไม่นับ', hits === 0 && passes === 0);

  console.log(`\nผล: ผ่าน ${pass} · ไม่ผ่าน ${fail}`);
  process.exit(fail ? 1 : 0);
})();
