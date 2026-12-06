// ตัวสร้าง DOM — ทางเดียวที่ข้อความจาก server เข้าหน้า: เป็น text node เสมอ (ห้าม innerHTML — ข้อความดิบของผู้เล่น/ผู้ดูแลเป็นค่าที่ผู้โจมตีกำหนดได้)
// ไม่มี inline style / on*= attribute (CSP ของหน้านี้บล็อกอยู่แล้ว) — event ผูกด้วย addEventListener ผ่าน props.on
(function () {
  'use strict';

  const Admin = (window.Admin = window.Admin || {});

  const PROPS = new Set(['value', 'checked', 'disabled', 'hidden', 'selected', 'readOnly']);

  function append(parent, children) {
    for (const child of children) {
      if (child === null || child === undefined || child === false || child === true) continue;
      if (Array.isArray(child)) append(parent, child);
      else if (child instanceof Node) parent.appendChild(child);
      else parent.appendChild(document.createTextNode(String(child)));
    }
  }

  // h('div', { class: 'x', on: { click: fn }, 'aria-label': '..' }, 'ข้อความ', node, [..])
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      for (const [name, value] of Object.entries(props)) {
        if (value === undefined || value === null || value === false) continue;
        if (name === 'class') el.className = value;
        else if (name === 'on') for (const [type, fn] of Object.entries(value)) el.addEventListener(type, fn);
        else if (name === 'dataset') Object.assign(el.dataset, value);
        else if (name === 'style' || /^on/i.test(name)) throw new Error(`ห้ามใช้ ${name} (CSP)`);
        else if (PROPS.has(name)) el[name] = value;
        else el.setAttribute(name, value === true ? '' : String(value));
      }
    }
    append(el, children);
    return el;
  }

  function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
    return el;
  }

  function replace(el, ...children) {
    clear(el);
    append(el, children);
    return el;
  }

  let seq = 0;
  const uid = (prefix) => `${prefix || 'id'}-${++seq}`;

  Admin.dom = { h, clear, replace, uid };
})();
