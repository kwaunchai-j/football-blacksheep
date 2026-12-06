// ตัวเรียก API แอดมิน + ที่เก็บ ADMIN_KEY (security.md #14 #16 · TP-M23 ข้อ 3)
//   · คีย์อยู่ใน sessionStorage เท่านั้น — ห้าม localStorage ห้าม cookie ห้ามใส่ใน URL/query/hash ห้าม log
//   · ส่งคีย์ด้วยเฮดเดอร์ x-admin-key เท่านั้น (ไม่ใช่ Bearer ของผู้เล่น — MA-11)
//   · 401 ระหว่างใช้งาน = คีย์บน server เปลี่ยนไป → เรียก onAuthLost ให้ admin.js กลับหน้าเข้าระบบ
(function () {
  'use strict';

  const Admin = (window.Admin = window.Admin || {});
  const KEY_NAME = 'adminKey';

  // kind: auth | limit | config | invalid | conflict | notfound | server | network
  class ApiError extends Error {
    constructor(kind, status, message, data) {
      super(message);
      this.kind = kind;
      this.status = status;
      this.data = data || null;
    }
  }

  const keyStore = {
    get: () => sessionStorage.getItem(KEY_NAME),
    set: (key) => sessionStorage.setItem(KEY_NAME, key),
    clear: () => sessionStorage.removeItem(KEY_NAME),
  };

  const hooks = { onAuthLost: null };

  function kindOf(status, message) {
    if (status === 401) return 'auth';
    if (status === 429) return 'limit';
    if ((status === 500 || status === 503) && /ADMIN_KEY/.test(message)) return 'config';
    if (status === 400) return 'invalid';
    if (status === 404) return 'notfound';
    if (status === 409) return 'conflict';
    return 'server';
  }

  function buildQuery(query) {
    if (!query) return '';
    const parts = [];
    for (const [name, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      parts.push(`${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`);
    }
    return parts.length ? `?${parts.join('&')}` : '';
  }

  // opts: { query, body, key (ใช้ตอนตรวจคีย์ที่เพิ่งพิมพ์), quiet401 (ไม่เรียก onAuthLost) }
  async function call(method, path, opts) {
    const o = opts || {};
    const key = o.key !== undefined ? o.key : keyStore.get();
    if (!key) throw new ApiError('auth', 401, 'ยังไม่ได้เข้าสู่ระบบ');
    const headers = { 'x-admin-key': key };
    let body;
    if (o.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(o.body);
    }
    let res;
    try {
      res = await fetch(path + buildQuery(o.query), { method, headers, body, cache: 'no-store' });
    } catch (_err) {
      throw new ApiError('network', 0, 'เชื่อมต่อ server ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่');
    }
    let data = null;
    if (res.status !== 204) {
      try {
        data = await res.json();
      } catch (_err) {
        data = null; // เช่น proxy ตอบ HTML — ไม่ใช่ JSON ของ API
      }
    }
    if (res.ok) return data;
    const message = (data && typeof data.error === 'string' && data.error) || `เซิร์ฟเวอร์ตอบผิดปกติ (${res.status})`;
    const error = new ApiError(kindOf(res.status, message), res.status, message, data);
    if (error.kind === 'auth' && !o.quiet401 && hooks.onAuthLost) hooks.onAuthLost(error);
    throw error;
  }

  Admin.api = {
    ApiError,
    key: keyStore,
    hooks,
    get: (path, query) => call('GET', path, { query }),
    post: (path, body, query) => call('POST', path, { body, query }),
    put: (path, body) => call('PUT', path, { body }),
    del: (path) => call('DELETE', path, {}),
    // เส้นเบาที่สุดของแอดมิน — 200 = คีย์ถูก
    verify: (key) => call('GET', '/api/quiz-questions/meta', { key, quiet401: true }),
  };
})();
