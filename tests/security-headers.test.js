// ด่านกันถอยหลังของ header ที่ปุ่ม Google Sign-In ต้องพึ่ง
//
// ที่มา: helmet ตั้ง Cross-Origin-Opener-Policy: same-origin ให้เองเป็นค่า default ซึ่งตัดสาย
// window.opener ของ popup ข้ามโดเมนทิ้ง ปุ่ม Google เปิด popup ไป accounts.google.com แล้วส่ง
// id_token กลับด้วย window.opener.postMessage — พอ opener เป็น null ฝั่ง Google โยน
// "Cannot read properties of null (reading 'postMessage')" ที่ accounts.google.com/gsi/transform
// แล้วค้างเป็นหน้าขาวถาวร ฝั่งเราไม่เห็น error อะไรเลยและ request ไม่เคยมาถึง /api/auth/google
// อาการนี้กินเวลาไล่หลายรอบเพราะมันหน้าตาเหมือน "ตั้งค่า OAuth ผิด" ทุกประการ จึงตรึงไว้ด้วยเทสต์
//
// ไม่ต้องใช้ DB — ยิง request จริงเข้า app ที่ createApp() คืนมา แล้วอ่าน header ที่ตอบกลับ
const http = require('http');
const createApp = require('../server/src/app');

let passed = 0;
let failed = 0;

function check(name, actual, expected) {
  if (actual === expected) {
    passed += 1;
    console.log(`✓ ${name}`);
  } else {
    failed += 1;
    console.log(`✗ ${name}\n    ได้: ${JSON.stringify(actual)}\n    ต้องเป็น: ${JSON.stringify(expected)}`);
  }
}

function checkIncludes(name, actual, needle) {
  if (typeof actual === 'string' && actual.includes(needle)) {
    passed += 1;
    console.log(`✓ ${name}`);
  } else {
    failed += 1;
    console.log(`✗ ${name}\n    ได้: ${JSON.stringify(actual)}\n    ต้องมี: ${JSON.stringify(needle)}`);
  }
}

const server = http.createServer(createApp()).listen(0, '127.0.0.1', () => {
  const { port } = server.address();
  http.get({ host: '127.0.0.1', port, path: '/api/auth/config' }, (res) => {
    res.resume();

    const coop = res.headers['cross-origin-opener-policy'];
    check('COOP เป็น same-origin-allow-popups (ไม่ใช่ same-origin ที่ตัด opener ของ popup Google ทิ้ง)', coop, 'same-origin-allow-popups');

    const csp = res.headers['content-security-policy'];
    checkIncludes('CSP script-src เปิดให้ accounts.google.com (สคริปต์ gsi/client)', csp, "script-src 'self' https://accounts.google.com");
    checkIncludes('CSP connect-src เปิดให้ accounts.google.com', csp, "connect-src 'self' https://accounts.google.com");
    checkIncludes('CSP frame-src เปิดให้ accounts.google.com (iframe ยืนยันตัวตน)', csp, "frame-src 'self' https://accounts.google.com");
    // อวาตาร์จาก Google จะถูกบล็อกเงียบๆ ถ้า directive นี้หลุดกลับไปเป็นค่า default ('self' data:)
    checkIncludes('CSP img-src เปิดให้ googleusercontent.com (รูปโปรไฟล์จากบัญชี Google)', csp, "img-src 'self' data: https://*.googleusercontent.com");

    server.close(() => {
      console.log(`\nผ่าน ${passed} · ไม่ผ่าน ${failed}`);
      process.exit(failed === 0 ? 0 : 1);
    });
  });
});
