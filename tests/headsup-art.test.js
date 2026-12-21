// รูปช่องหมวดของเกมทายนักเตะบนหัว (ผู้ใช้ขอ 2026-12-19): เจ้าของแอปวางไฟล์เอง หรือเลือกลายเสื้อใน shirts.json — ไม่ใช้ฐานข้อมูล
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const art = require(ROOT + '/server/src/game/headsupArt');

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};
const CATS = [{ code: 'aa', nameTh: 'เอ' }, { code: 'bb', nameTh: 'บี' }, { code: 'cc', nameTh: 'ซี' }, { code: 'constructor', nameTh: 'ดี' }];
const shippedDir = art.source.dir;

(async () => {
  // ไฟล์ตั้งค่าจริงใน repo
  const shipped = JSON.parse(fs.readFileSync(path.join(shippedDir, 'shirts.json'), 'utf8'));
  check('shirts.json ในโปรเจกต์ใช้แต่ลายที่มีจริง', Object.values(shipped).every((s) => art.SHIRTS.includes(s)));
  const readme = fs.readFileSync(path.join(shippedDir, 'README.txt'), 'utf8');
  check('เพดานรูป 1 MB และ README บอกตรงกัน', art.MAX_BYTES === 1024 * 1024 && readme.includes('ไม่เกิน 1 MB'));
  check('README บอกลายครบทุกแบบ และรหัสหมวดครบ', [...art.SHIRTS, ...Object.keys(shipped)].every((s) => readme.includes(s)));
  const appSource = fs.readFileSync(path.join(ROOT, 'mobile/src/game/headsup.ts'), 'utf8');
  const appStyles = appSource.match(/SHIRT_STYLES = \[([^\]]+)\]/)[1].match(/[a-z]+/g);
  check('ลายฝั่งแอปตรงกับฝั่ง server', JSON.stringify(appStyles) === JSON.stringify(art.SHIRTS), String(appStyles));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hu-art-'));
  const put = (name, body = 'x') => fs.writeFileSync(path.join(dir, name), body);
  const get = async () => Object.fromEntries((await art.withArt(CATS)).map((c) => [c.code, c]));
  const realWarn = console.warn;
  const warnings = [];
  console.warn = (...a) => warnings.push(a.join(' '));
  try {
    art.source.dir = path.join(dir, 'missing');
    let r = await get();
    check('ไม่มีโฟลเดอร์ → ทุกหมวดเป็นเสื้อ plain ไม่ล้ม', Object.values(r).every((c) => c.imagePath === null && c.shirt === 'plain'));

    art.source.dir = dir;
    put('shirts.json', '\uFEFF{"aa":"hoops","bb":"zigzag"}');
    r = await get();
    check('ลายตาม shirts.json (มี BOM จาก Notepad ได้) · ลายไม่รู้จัก/ไม่ได้เขียน = plain', r.aa.shirt === 'hoops' && r.bb.shirt === 'plain' && r.constructor.shirt === 'plain');
    check('ลายไม่รู้จัก → เตือนใน log', warnings.some((w) => w.includes('zigzag')));
    put('shirts.json', '{"AA":"sash","bb":{"toString":1},"cc":null}');
    r = await get();
    check('shirts.json: รหัสตัวใหญ่ใช้ได้ · ค่าเป็นออบเจกต์/null → plain ไม่ล้ม (#99)', r.aa.shirt === 'sash' && r.bb.shirt === 'plain' && r.cc.shirt === 'plain');
    check('ฟิลด์เดิมของหมวดไม่หาย', r.aa.nameTh === 'เอ');

    put('AA.JPG');
    r = await get();
    check('วางรูปแล้วเห็นทันที ชื่อไฟล์ตัวใหญ่ก็ได้', /^\/api\/headsup\/images\/aa\?v=\d+$/.test(r.aa.imagePath), String(r.aa.imagePath));
    fs.utimesSync(path.join(dir, 'AA.JPG'), new Date(0), new Date(5000));
    check('แทนไฟล์แล้ว URL เปลี่ยน (ไม่ค้างแคช)', (await get()).aa.imagePath === '/api/headsup/images/aa?v=5000');
    check('imageFileOf คืนไฟล์จริง', (await art.imageFileOf('aa')) === path.join(dir, 'AA.JPG'));
    check('imageFileOf: รหัสในคำขอเป็นตัวใหญ่ก็ได้', (await art.imageFileOf('AA')) === path.join(dir, 'AA.JPG'));
    put('bb.webp');
    put('bb.png');
    fs.writeFileSync(path.join(dir, 'cc.jpeg'), Buffer.alloc(art.MAX_BYTES));
    r = await get();
    check('.webp และ .jpeg ใช้ได้ · 1 MB พอดีใช้ได้', r.bb.imagePath !== null && r.cc.imagePath !== null);
    check('หลายไฟล์ของหมวดเดียว → ใช้ไฟล์แรกตามชื่อ และเตือน', (await art.imageFileOf('bb')) === path.join(dir, 'bb.png') && warnings.some((w) => w.includes('bb.webp')));
    fs.rmSync(path.join(dir, 'bb.png'));
    check('เหลือ .webp ไฟล์เดียว → ใช้ไฟล์นั้น', (await art.imageFileOf('bb')) === path.join(dir, 'bb.webp'));
    for (const f of ['bb.webp', 'cc.jpeg']) fs.rmSync(path.join(dir, f));
    put('bb.jpg', '');
    check('ไฟล์ว่าง → ใช้เสื้อ และเตือน', (await get()).bb.imagePath === null && warnings.some((w) => w.includes('bb.jpg')));
    fs.rmSync(path.join(dir, 'bb.jpg'));
    for (const bad of ['../package', '..', 'shirts', 'shirts.json', 'zz', '']) check(`imageFileOf ปฏิเสธ "${bad}"`, (await art.imageFileOf(bad)) === null);

    put('bb.heic');
    fs.writeFileSync(path.join(dir, 'cc.png'), Buffer.alloc(art.MAX_BYTES + 1));
    put('zz.png');
    r = await get();
    check('.heic และไฟล์ใหญ่เกิน → ใช้เสื้อ', r.bb.imagePath === null && r.cc.imagePath === null);
    check('บอกเหตุผลใน log ครบ: ชนิดไฟล์ · ใหญ่เกิน · ชื่อไม่ตรงหมวด', ['bb.heic', 'cc.png', 'zz.png'].every((f) => warnings.some((w) => w.includes(f))), warnings.join('\n'));
    const n = warnings.length;
    await get();
    check('เตือนเรื่องเดิมครั้งเดียว', warnings.length === n);

    put('shirts.json', '{ พัง');
    r = await get();
    check('shirts.json พัง → plain ไม่ล้ม และรูปยังใช้ได้', r.aa.shirt === 'plain' && r.aa.imagePath !== null);
  } finally {
    console.warn = realWarn;
    art.source.dir = shippedDir;
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(`\nผ่าน ${pass} · ไม่ผ่าน ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
