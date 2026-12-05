// วนรายการเส้นทางจริงจาก router (Express 4) — ใช้ร่วมกันโดย auth-bearer.test.js และ route-modes.test.js
function mountPathOf(layer) {
  // layer.regexp ของ router.use('/auth', …) = /^\/auth\/?(?=\/|$)/i
  const m = /^\^((?:\\\/[^\\/?()]+)*)\\\/\?\(\?=\\\/\|\$\)$/.exec(layer.regexp.source);
  if (!m) throw new Error('อ่านจุด mount ของ router ไม่ได้: ' + layer.regexp.source);
  return m[1].replace(/\\\//g, '/');
}

/** @returns {{ method: string, path: string }[]} */
function listRoutes(router, prefix = '') {
  const out = [];
  for (const layer of router.stack) {
    if (layer.route) {
      const full = (prefix + layer.route.path).replace(/\/$/, '') || '/';
      for (const method of Object.keys(layer.route.methods)) out.push({ method: method.toUpperCase(), path: full });
    } else if (layer.name === 'router' && layer.handle.stack) {
      out.push(...listRoutes(layer.handle, prefix + mountPathOf(layer)));
    }
  }
  return out;
}

const fillParams = (p) => p.replace(/:[A-Za-z]+/g, '1');

module.exports = { listRoutes, fillParams };
