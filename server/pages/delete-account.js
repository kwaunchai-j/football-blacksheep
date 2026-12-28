// หน้า "ขอลบบัญชี" (design.md WD-2) — ล็อกอิน Google/Apple แล้วส่ง POST /api/account/deletion/web
// ไม่มีช่องกรอกข้อความ (WD-3) · token ของ Google/Apple ใช้ครั้งเดียว ไม่เก็บไว้ที่ใดในเบราว์เซอร์
/* global document, window */
(function () {
  'use strict';

  const data = document.body.dataset;
  const confirmBox = document.getElementById('confirm');
  const login = document.getElementById('login');
  const status = document.getElementById('status');
  const appleButton = document.getElementById('apple-button');
  if (!confirmBox || !login) return;

  const say = (text) => { status.textContent = text; };
  const FAILED = 'ส่งคำขอไม่สำเร็จ ลองใหม่อีกครั้ง';

  async function post(path, body) {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), cache: 'no-store' });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error((json && json.error) || FAILED);
    return json;
  }

  async function send(payload) {
    if (!confirmBox.checked) return say('ติ๊กยืนยันการลบก่อน');
    say('กำลังส่งคำขอ…');
    try {
      const result = await post('/api/account/deletion/web', Object.assign({ confirm: true }, payload));
      say(result.message);
      login.hidden = true;
      confirmBox.disabled = true;
    } catch (err) {
      say(err.message);
    }
  }

  /* ---------- Google ---------- */
  let googleRendered = false;
  function renderGoogle() {
    const host = document.getElementById('google-button');
    if (!host || googleRendered) return;
    if (!window.google || !window.google.accounts) return say('โหลดปุ่มของ Google ไม่สำเร็จ รีเฟรชหน้าแล้วลองใหม่');
    googleRendered = true;
    window.google.accounts.id.initialize({
      client_id: data.googleClientId,
      callback: (response) => send({ provider: 'google', idToken: response.credential }),
    });
    window.google.accounts.id.renderButton(host, { theme: 'outline', size: 'large', text: 'continue_with' });
  }

  /* ---------- Apple ---------- */
  // เตรียม nonce ไว้ก่อนกด: signIn() ต้องถูกเรียกในจังหวะที่กดทันที ไม่งั้นเบราว์เซอร์บล็อกหน้าต่างล็อกอิน
  let rawNonce = null;
  async function sha256Hex(text) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  async function prepareApple() {
    if (!appleButton) return;
    appleButton.disabled = true;
    rawNonce = null;
    try {
      if (!window.AppleID) throw new Error('no_sdk');
      const next = (await post('/api/auth/apple/nonce')).nonce;
      window.AppleID.auth.init({ clientId: data.appleServicesId, redirectURI: data.appleRedirectUri, usePopup: true, scope: '', nonce: await sha256Hex(next) });
      rawNonce = next;
      appleButton.disabled = false;
    } catch (_err) {
      say('เตรียมปุ่ม Apple ไม่สำเร็จ รีเฟรชหน้าแล้วลองใหม่');
    }
  }
  if (appleButton) {
    appleButton.addEventListener('click', async () => {
      const nonce = rawNonce;
      if (!nonce) return;
      appleButton.disabled = true;
      try {
        const { authorization } = await window.AppleID.auth.signIn();
        await send({ provider: 'apple', identityToken: authorization.id_token, authorizationCode: authorization.code, rawNonce: nonce });
      } catch (_err) {
        say('ยังไม่ได้ยืนยันตัวตนกับ Apple');
      }
      prepareApple(); // nonce ใช้ได้ครั้งเดียว
    });
    setInterval(prepareApple, 8 * 60 * 1000); // ก่อน nonce หมดอายุ (≤ 10 นาที)
  }

  confirmBox.addEventListener('change', () => {
    login.hidden = !confirmBox.checked;
    say('');
    if (confirmBox.checked) renderGoogle();
  });
  confirmBox.checked = false;
  prepareApple();
})();
