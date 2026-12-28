// หน้าแอดมิน FUTDiva (design.md MA-15 · T-2401 เข้าระบบ · T-2411 ภาพรวม · T-2404 จัดการเนื้อหา · T-2402 รายงานผู้เล่น) — ตัวควบคุมหลัก: เข้า/ออกระบบ · เมนู · ธีม
// กติกาที่ห้ามหลุด (security.md #14 #16 · TP-M23 ข้อ 3):
//   · ADMIN_KEY อยู่ใน sessionStorage เท่านั้น (api.js) — ห้าม localStorage ห้าม cookie ห้ามใส่ใน URL/hash ห้าม log
//   · ข้อความจาก server ใส่ด้วย textContent/text node เท่านั้น (dom.js) — ห้าม innerHTML
//   · ไม่มี inline script/handler และไม่โหลดอะไรข้ามโดเมน (CSP ของหน้านี้บังคับอยู่)
// หน้าย่อยอยู่ใน dashboard.js · quiz.js · pairs.js · entities.js · headsup.js (T-2407) · reports.js
(function () {
  'use strict';

  const Admin = (window.Admin = window.Admin || {});
  const { h, replace } = Admin.dom;
  const ui = Admin.ui;

  const loginEl = document.getElementById('login');
  const appEl = document.getElementById('app');
  const form = document.getElementById('gateForm');
  const input = document.getElementById('keyInput');
  const enterBtn = document.getElementById('enterBtn');
  const toggleBtn = document.getElementById('keyToggle');
  const gateMsg = document.getElementById('gateMsg');
  const view = document.getElementById('view');

  const TITLES = { dashboard: 'ภาพรวม', quiz: 'ทายคำถาม', pairs: 'แกะดำ · คู่คำ', entities: 'คลังคำ', headsup: 'Heads Up · หมวด', reports: 'รายงานผู้เล่น', deletions: 'คำขอลบ' };

  /* ---------- สรุปเนื้อหา (ใช้ทั้งตัวเลขในเมนูและหัวหน้ารายการ) ---------- */
  const sumOf = (list, pick) => list.reduce((n, x) => n + (Number(pick(x)) || 0), 0);
  Admin.summary = {
    data: null,
    // ดึง /api/admin/content-summary ใหม่ · ผิดพลาดแล้วโยนต่อ (ผู้เรียกที่ไม่สนใจใช้ .catch)
    async refresh() {
      const data = await Admin.api.get('/api/admin/content-summary');
      Admin.summary.data = data;
      updateNavCounts();
      return data;
    },
    // โหมดนี้ปิดอยู่ไหม — จริงเมื่อ server ส่ง modes[key] === false เท่านั้น (AS-1 · T-2414 · ui.modeClosed)
    modeOff(key) {
      return ui.modeClosed(Admin.summary.data && Admin.summary.data.modes, key);
    },
    counts() {
      const s = Admin.summary.data;
      if (!s) return null;
      const entityTypes = {};
      for (const r of s.whoami) entityTypes[r.entityType] = (entityTypes[r.entityType] || 0) + r.total;
      return {
        quiz: { total: sumOf(s.quiz, (r) => r.total), active: sumOf(s.quiz, (r) => r.active) },
        pairs: { total: sumOf(s.blacksheep, (r) => r.total), playable: sumOf(s.blacksheep, (r) => r.playable) },
        entities: { total: sumOf(s.whoami, (r) => r.total), active: sumOf(s.whoami, (r) => r.active) },
        entityTypes,
      };
    },
  };

  function updateNavCounts() {
    const c = Admin.summary.counts();
    for (const el of document.querySelectorAll('[data-count]')) {
      const n = c ? c[el.getAttribute('data-count')] : null;
      el.textContent = n ? ui.fmt.num(n.total) : '';
    }
  }

  /* ---------- เมนู / หน้า ---------- */
  let pendingParams = {};
  let first = true;

  function currentRoute() {
    const name = location.hash.replace(/^#\/?/, '').split('/')[0];
    return Admin.pages[name] ? name : 'dashboard';
  }

  function render() {
    const name = currentRoute();
    const params = pendingParams;
    pendingParams = {};
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    for (const a of document.querySelectorAll('.nav a')) {
      if (a.getAttribute('data-route') === name) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    document.title = `${TITLES[name]} · FUTDiva หลังบ้านแอดมิน`;
    const pageEl = h('div', { class: name === 'dashboard' ? 'dash' : 'page' });
    replace(view, h('div', { id: 'notice', role: 'status' }), pageEl);
    Admin.pages[name].mount(pageEl, params);
    window.scrollTo(0, 0);
    if (!first) view.focus();
    first = false;
  }

  // ไปหน้าอื่นพร้อมพารามิเตอร์ในหน่วยความจำ (เช่นดูคู่ของคำหนึ่ง) — ไม่ใส่ในที่อยู่หน้าเว็บ
  Admin.go = (name, params) => {
    pendingParams = params || {};
    if (location.hash === `#/${name}`) render();
    else location.hash = `#/${name}`;
  };
  window.addEventListener('hashchange', () => { if (!appEl.hidden) render(); });

  /* ---------- ธีม ---------- */
  function syncTheme() {
    for (const b of document.querySelectorAll('[data-theme]')) b.setAttribute('aria-pressed', String(b.getAttribute('data-theme') === Admin.theme.get()));
  }
  for (const b of document.querySelectorAll('[data-theme]')) {
    b.addEventListener('click', () => { Admin.theme.set(b.getAttribute('data-theme')); syncTheme(); });
  }
  syncTheme();

  /* ---------- เข้า/ออกระบบ ---------- */
  function showLogin(message) {
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    appEl.hidden = true;
    loginEl.hidden = false;
    input.value = '';
    input.setAttribute('type', 'password');
    toggleBtn.textContent = 'แสดง';
    toggleBtn.setAttribute('aria-pressed', 'false');
    input.removeAttribute('aria-invalid');
    replace(gateMsg, message || null);
    input.focus();
  }

  function showApp() {
    loginEl.hidden = true;
    appEl.hidden = false;
    replace(gateMsg);
    first = true;
    Admin.summary.refresh().catch(() => {}); // ตัวเลขในเมนู — โหลดไม่ได้ก็ไม่ขวาง
    render();
  }

  // ข้อความตามผลการตรวจคีย์ — บอกแค่ว่าเกิดอะไร ไม่ย้อนค่าที่พิมพ์
  function gateProblem(err, fromSaved) {
    if (err.kind === 'auth') {
      return fromSaved
        ? ui.banner('คีย์ที่ใช้อยู่ใช้ไม่ได้แล้ว กรุณาพิมพ์คีย์ใหม่ งานที่ยังไม่ได้บันทึกจะต้องกรอกอีกครั้ง', '')
        : h('div', { class: 'emsg' }, '✕ คีย์ไม่ถูกต้อง ตรวจแล้วพิมพ์ใหม่');
    }
    if (err.kind === 'limit') return ui.banner(`${err.message} (server พักการเข้าส่วนแอดมินจากเครือข่ายนี้ชั่วคราว)`, 'bad');
    if (err.kind === 'config') return ui.banner(`server ยังไม่ได้กำหนด ADMIN_KEY ต้องตั้งค่าที่ server ก่อน (${err.message})`, 'bad');
    if (err.kind === 'network') return h('div', { class: 'emsg' }, `✕ ${err.message}`);
    return ui.banner(err.message, 'bad');
  }

  async function enter(key, fromSaved) {
    if (!key) {
      replace(gateMsg, h('div', { class: 'emsg' }, '✕ กรุณาพิมพ์ ADMIN_KEY'));
      input.focus();
      return;
    }
    enterBtn.disabled = true;
    replace(gateMsg, h('div', null, h('div', { class: 'load', role: 'status', 'aria-label': 'กำลังตรวจคีย์' })));
    enterBtn.textContent = 'กำลังตรวจคีย์…';
    try {
      await Admin.api.verify(key);
      Admin.api.key.set(key);
      showApp();
    } catch (err) {
      Admin.api.key.clear();
      replace(gateMsg, gateProblem(err, fromSaved));
      if (err.kind === 'auth' && !fromSaved) input.setAttribute('aria-invalid', 'true');
    } finally {
      enterBtn.disabled = false;
      enterBtn.textContent = 'เข้าสู่ระบบ';
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    input.removeAttribute('aria-invalid');
    enter(input.value.trim(), false);
  });
  toggleBtn.addEventListener('click', () => {
    const show = input.getAttribute('type') === 'password';
    input.setAttribute('type', show ? 'text' : 'password');
    toggleBtn.textContent = show ? 'ซ่อน' : 'แสดง';
    toggleBtn.setAttribute('aria-pressed', String(show));
    input.focus();
  });
  document.getElementById('leaveBtn').addEventListener('click', () => {
    Admin.api.key.clear();
    Admin.summary.data = null;
    showLogin(null);
  });

  // คีย์ใช้ไม่ได้ระหว่างใช้งาน (server เปลี่ยนคีย์) — กลับหน้าเข้าระบบพร้อมข้อความ
  Admin.api.hooks.onAuthLost = () => {
    Admin.api.key.clear();
    Admin.summary.data = null;
    showLogin(ui.banner('คีย์ที่ใช้อยู่ใช้ไม่ได้แล้ว กรุณาพิมพ์คีย์ใหม่ งานที่ยังไม่ได้บันทึกจะต้องกรอกอีกครั้ง', ''));
  };

  /* ---------- เริ่มต้น ---------- */
  // เปิดหน้าซ้ำในแท็บเดิม: ถ้ามีคีย์ค้างใน sessionStorage ให้ตรวจใหม่กับ server ไม่เชื่อค่าที่ค้างไว้
  const saved = Admin.api.key.get();
  loginEl.hidden = false;
  if (saved) enter(saved, true);
  else input.focus();
})();
