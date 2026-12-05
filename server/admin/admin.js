// หน้าแอดมิน (design.md MA-15 · T-2401) — โครงเข้าระบบ: พิมพ์ ADMIN_KEY แล้วเทียบกับ API แอดมินจริงหนึ่งครั้ง
// กติกาที่ห้ามหลุด (security.md #14 #16 · TP-M23 ข้อ 3):
//   · คีย์อยู่ใน sessionStorage เท่านั้น — ห้าม localStorage ห้าม cookie ห้ามใส่ใน URL/query/hash ห้าม log
//   · ใส่ข้อความด้วย textContent เท่านั้น — ห้าม innerHTML (ข้อความดิบของผู้เล่นเป็นค่าที่ผู้โจมตีกำหนดได้)
//   · ไม่มี inline script/handler และไม่โหลดอะไรข้ามโดเมน (CSP ของหน้านี้บังคับอยู่)
// งานจอรายงาน/คืนเงิน/คลังคำ (T-2402…T-2404) ต่อยอดจากไฟล์นี้
(function () {
  'use strict';

  const KEY_NAME = 'adminKey';
  const CHECK_PATH = '/api/reports?limit=1'; // เส้นแอดมินที่เบาที่สุด — 200 = คีย์ถูก · 401 = ผิด

  const gate = document.getElementById('gate');
  const panel = document.getElementById('panel');
  const form = document.getElementById('gateForm');
  const input = document.getElementById('keyInput');
  const enterBtn = document.getElementById('enterBtn');
  const leaveBtn = document.getElementById('leaveBtn');
  const status = document.getElementById('status');

  function show(signedIn) {
    gate.hidden = signedIn;
    panel.hidden = !signedIn;
  }

  function say(text) {
    status.textContent = text;
  }

  function forget() {
    sessionStorage.removeItem(KEY_NAME);
    input.value = '';
    show(false);
  }

  // คืน true เมื่อคีย์ถูก · ข้อความผิดพลาดบอกแค่ว่าเกิดอะไร ไม่ย้อนค่าที่พิมพ์
  async function verify(key) {
    enterBtn.disabled = true;
    say('กำลังตรวจคีย์...');
    try {
      const res = await fetch(CHECK_PATH, { headers: { 'x-admin-key': key }, cache: 'no-store' });
      if (res.status === 200) { say(''); return true; }
      if (res.status === 401) say('คีย์ไม่ถูกต้อง');
      else if (res.status === 429) say('ลองบ่อยเกินไป รอสักครู่แล้วลองใหม่');
      else say('เซิร์ฟเวอร์ตอบผิดปกติ (' + res.status + ')');
      return false;
    } catch (_err) {
      say('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้');
      return false;
    } finally {
      enterBtn.disabled = false;
    }
  }

  async function enter(key) {
    if (!key) { say('กรุณาพิมพ์ ADMIN_KEY'); return; }
    if (await verify(key)) {
      sessionStorage.setItem(KEY_NAME, key);
      input.value = '';
      show(true);
    } else {
      sessionStorage.removeItem(KEY_NAME);
      show(false);
    }
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    enter(input.value.trim());
  });
  leaveBtn.addEventListener('click', function () {
    forget();
    say('');
  });

  // เปิดหน้าซ้ำในแท็บเดิม: ถ้ามีคีย์ค้างใน sessionStorage ให้ตรวจใหม่ ไม่เชื่อค่าที่ค้างไว้
  const saved = sessionStorage.getItem(KEY_NAME);
  if (saved) enter(saved);
})();
