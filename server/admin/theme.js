// ธีมมืด/สว่างของหน้าแอดมิน — โหลดใน <head> แบบไม่ defer เพื่อตั้งธีมก่อนวาดหน้า (ไม่วาบ)
// ไฟล์นี้เป็นที่เดียวที่แตะ localStorage และเก็บ "ชื่อธีม" เท่านั้น — ADMIN_KEY ไม่เคยผ่านไฟล์นี้ (อยู่ใน sessionStorage ที่ api.js)
(function () {
  'use strict';

  const STORAGE_NAME = 'adminTheme';
  const THEMES = ['dark', 'light'];

  function read() {
    try {
      const saved = localStorage.getItem(STORAGE_NAME);
      return THEMES.includes(saved) ? saved : 'dark';
    } catch (_err) {
      return 'dark'; // เบราว์เซอร์ปิด storage — ใช้ค่าตั้งต้น ไม่ให้หน้าพัง
    }
  }

  function apply(theme) {
    document.documentElement.setAttribute('data-theme', theme);
  }

  function set(theme) {
    if (!THEMES.includes(theme)) return;
    apply(theme);
    try {
      localStorage.setItem(STORAGE_NAME, theme);
    } catch (_err) {
      // จำค่าไม่ได้ก็ไม่เป็นไร — ธีมยังเปลี่ยนในแท็บนี้
    }
  }

  const Admin = (window.Admin = window.Admin || {});
  Admin.theme = { get: () => document.documentElement.getAttribute('data-theme') || 'dark', set };
  apply(read());
})();
