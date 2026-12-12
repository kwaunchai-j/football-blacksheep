// ชิ้นส่วน UI ที่ทุกหน้าใช้ร่วมกัน: ปุ่ม · ช่องกรอก · drawer/กล่องยืนยัน (<dialog>) · สถานะว่าง/โหลด/ผิดพลาด · ตัวแบ่งหน้า · ตัวจัดรูปแบบ
// ข้อความทุกอย่างผ่าน h() = text node (ดู dom.js)
(function () {
  'use strict';

  const Admin = (window.Admin = window.Admin || {});
  const { h, replace, uid } = Admin.dom;

  /* ---------- ป้ายภาษาไทยของค่าที่ server ส่งเป็นรหัส ---------- */
  const ENTITY_TYPES = [
    ['player', 'นักเตะ'], ['club', 'สโมสร'], ['national_team', 'ทีมชาติ'], ['tournament', 'ทัวร์นาเมนต์'],
    ['stadium', 'สนามฟุตบอล'], ['coach', 'โค้ช'], ['position', 'ตำแหน่ง'], ['rule', 'กติกา'],
  ];
  const typeLabel = (code) => (ENTITY_TYPES.find((t) => t[0] === code) || [code, code])[1];
  const MODES = [['blacksheep', 'แกะดำ'], ['quiz', 'ทายคำถาม'], ['whoami', 'ใครคือใคร']];
  // ระดับของคำถามทายผล (quiz_questions) = 3 ค่า · ระดับของคลังคำ (entities) = 2 ค่า ง่าย/ยาก (§2.16) — แยกกัน ห้ามใช้ร่วม
  const QUIZ_DIFFICULTIES = ['ง่าย', 'กลาง', 'ยาก'];
  // ใช้เฉพาะตอน GET /api/entities/meta ใช้ไม่ได้ — ปกติรายการระดับของคลังคำมาจาก meta.difficulties ของ server
  const ENTITY_DIFFICULTIES_FALLBACK = ['ง่าย', 'ยาก'];
  const PAGE_SIZE = 25;
  const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

  /* ---------- จัดรูปแบบ ---------- */
  const numberFmt = new Intl.NumberFormat('th-TH');
  const timeFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false });
  const fmt = {
    num: (n) => numberFmt.format(Number(n) || 0),
    time: (iso) => {
      const date = new Date(iso);
      return Number.isNaN(date.getTime()) ? '' : timeFmt.format(date);
    },
    // 'YYYY-MM-DD' (วันปฏิทิน Asia/Bangkok ที่ server ส่งมา) → '12 ธ.ค.' · ไม่ผ่าน Date เพื่อไม่ให้ timezone ของเครื่องเลื่อนวัน
    day: (ymd) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd));
      return m ? `${Number(m[3])} ${THAI_MONTHS[Number(m[2]) - 1]}` : String(ymd);
    },
    dayOfMonth: (ymd) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd));
      return m ? String(Number(m[3])) : '';
    },
  };

  /* ---------- ปุ่ม ---------- */
  // opts: { kind: 'p' | 'd' | '', onClick, type, disabled }
  function btn(label, opts) {
    const o = opts || {};
    return h('button', { type: o.type || 'button', class: `btn ${o.kind || ''}`.trim(), disabled: o.disabled, on: o.onClick ? { click: o.onClick } : undefined }, label);
  }
  // aria = ชื่อเต็มสำหรับโปรแกรมอ่านจอ (ปุ่ม "แก้ไข" ซ้ำทุกแถว) — ไม่ใส่ = ใช้ข้อความบนปุ่ม
  function link(label, onClick, kind, aria) {
    return h('button', { type: 'button', class: `lnk ${kind || ''}`.trim(), 'aria-label': aria, on: { click: onClick } }, label);
  }

  /* ---------- ช่องกรอก ---------- */
  // field(label, control, { hint }) → { el, control, error(msg) } · error() ตั้ง aria-invalid และข้อความ role=alert
  function field(label, control, opts) {
    const id = uid('f');
    control.id = id;
    const msg = h('div', { class: 'emsg', id: `${id}-e`, role: 'alert', hidden: true });
    const hint = opts && opts.hint ? h('div', { class: 'sub', id: `${id}-h` }, opts.hint) : null;
    control.setAttribute('aria-describedby', `${id}-e${hint ? ` ${id}-h` : ''}`);
    const el = h('div', { class: 'fld' }, h('label', { for: id }, label), control, hint, msg);
    return {
      el,
      control,
      error(message) {
        msg.hidden = !message;
        msg.textContent = message || '';
        if (message) control.setAttribute('aria-invalid', 'true');
        else control.removeAttribute('aria-invalid');
      },
    };
  }
  function textInput(attrs) {
    return h('input', Object.assign({ type: 'text', class: 'in', autocomplete: 'off', spellcheck: 'false' }, attrs));
  }
  function textArea(attrs) {
    return h('textarea', Object.assign({ class: 'in', rows: 3 }, attrs));
  }
  // options: [{ value, label }] · value ที่ไม่อยู่ในรายการ (เช่นระดับเดิมที่ server ส่งมา) ไม่ถูกเพิ่มเอง
  function select(options, value, attrs) {
    const el = h('select', Object.assign({ class: 'in' }, attrs), options.map((o) => h('option', { value: o.value }, o.label)));
    el.value = value === undefined || value === null ? '' : String(value);
    return el;
  }
  // levels = รายการระดับของหน้านั้น (quiz = QUIZ_DIFFICULTIES · คลังคำ = meta.difficulties)
  const difficultyOptions = (levels, allLabel) => (allLabel ? [{ value: '', label: allLabel }] : []).concat(levels.map((d) => ({ value: d, label: d })));
  // ช่องหมวด: พิมพ์ใหม่ได้ หรือเลือกของเดิม (datalist)
  function categoryField(categories, value) {
    const listId = uid('cat');
    const input = textInput({ maxlength: 60, list: listId, value: value || '' });
    const list = h('datalist', { id: listId }, categories.map((c) => h('option', { value: c })));
    const f = field('หมวด (เลือกของเดิมหรือพิมพ์ใหม่)', input);
    f.el.appendChild(list);
    return f;
  }

  /* ---------- dialog: drawer ด้านข้าง / กล่องยืนยัน ---------- */
  // o: { title, body, actions(ctl) → Node[], kind: 'drawer' | 'alert', wide, onClose }
  // คืน ctl: { el, close(), busy(flag) } · busy = ล็อกปุ่มและกัน Esc ระหว่างรอ server
  function openDialog(o) {
    const titleId = uid('dt');
    const dlg = h('dialog', { class: o.kind === 'alert' ? 'dlg' : `drawer${o.wide ? ' wide' : ''}`, 'aria-labelledby': titleId });
    if (o.kind === 'alert') dlg.setAttribute('role', 'alertdialog');
    const foot = h('div', { class: 'dfoot' });
    const ctl = {
      el: dlg,
      isBusy: false,
      close() {
        if (dlg.open) dlg.close();
      },
      busy(flag) {
        ctl.isBusy = flag;
        for (const b of foot.querySelectorAll('button')) b.disabled = flag;
      },
      setActions(nodes) {
        replace(foot, nodes);
      },
    };
    dlg.appendChild(h('h2', { id: titleId }, o.title));
    dlg.appendChild(h('div', { class: 'dbody' }, o.body));
    dlg.appendChild(foot);
    dlg.addEventListener('cancel', (event) => {
      if (ctl.isBusy) event.preventDefault();
    });
    dlg.addEventListener('close', () => {
      dlg.remove();
      if (o.onClose) o.onClose();
    });
    ctl.setActions(o.actions ? o.actions(ctl) : []);
    document.body.appendChild(dlg);
    dlg.showModal();
    return ctl;
  }

  /* ---------- สถานะ ---------- */
  function stateBox(title, text, actions) {
    return h('div', { class: 'state' }, h('h2', null, title), text ? h('div', { class: 'sub' }, text) : null, actions && actions.length ? h('div', { class: 'acts' }, actions) : null);
  }
  function loading(label) {
    return h('div', null,
      h('div', { class: 'load', role: 'status', 'aria-label': 'กำลังโหลด' }),
      h('div', { class: 'sub' }, label || 'กำลังโหลด…'),
      h('div', { class: 'skel', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'), h('i'), h('i')));
  }
  // err = ApiError · 401 ไม่แสดง (admin.js พากลับหน้าเข้าระบบแล้ว)
  function errorState(title, err, onRetry) {
    const text = err && err.message ? err.message : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ';
    return stateBox(title, text, onRetry ? [btn('ลองใหม่', { kind: 'p', onClick: onRetry })] : []);
  }
  function banner(text, kind, actions) {
    return h('div', { class: `ban ${kind || ''}`.trim(), role: kind === 'bad' ? 'alert' : undefined }, h('span', null, text), actions && actions.length ? h('span', { class: 'acts' }, actions) : null);
  }
  // ข้อความผลสำเร็จของการกระทำ (บันทึกแล้ว/ลบแล้ว) — แสดงในช่อง #notice ที่ router ใส่ไว้บนสุดของหน้า
  function notice(text, kind) {
    const host = document.getElementById('notice');
    if (!host) return;
    replace(host, text ? banner(text, kind || 'ok') : null);
  }

  /* ---------- ตัวแบ่งหน้า ---------- */
  function pager(state, total, unit, onPage) {
    const from = total === 0 ? 0 : state.offset + 1;
    const to = Math.min(state.offset + PAGE_SIZE, total);
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.floor(state.offset / PAGE_SIZE) + 1;
    return h('div', { class: 'pager' },
      h('span', null, `แสดง ${fmt.num(from)}–${fmt.num(to)} จาก ${fmt.num(total)} ${unit}`),
      h('span', { class: 'acts' },
        h('button', { type: 'button', class: 'lnk', disabled: page <= 1, on: { click: () => onPage(Math.max(0, state.offset - PAGE_SIZE)) } }, '‹ ก่อนหน้า'),
        h('span', null, `หน้า ${page} / ${pages}`),
        h('button', { type: 'button', class: 'lnk', disabled: page >= pages, on: { click: () => onPage(state.offset + PAGE_SIZE) } }, 'ถัดไป ›')));
  }

  /* ---------- ระดับของคู่คำ ---------- */
  // ไม่ได้เก็บในฐาน: คู่เป็น "ยาก" ถ้าคำฝั่งใดฝั่งหนึ่งเป็น 'ยาก' หรือ 'กลาง' ไม่งั้น "ง่าย" (§2.16 — กติกาเดียวกับ pairDifficulty ของ server)
  // server ไม่ส่ง 'กลาง' ของคลังคำออกมาแล้ว (อ่านเป็น 'ยาก') — ยังนับ 'กลาง' เป็นยากไว้ให้ตรงกติกาแม้ได้ค่านี้มา
  const isHard = (level) => level === 'ยาก' || level === 'กลาง';
  const pairDifficulty = (a, b) => (isHard(a) || isHard(b) ? 'ยาก' : 'ง่าย');

  /* ---------- โหมดที่ปิดอยู่ (AS-1 · T-2414) ---------- */
  // modes = `modes` จาก GET /api/admin/content-summary · "ปิดอยู่" เฉพาะเมื่อ server ส่ง modes[key] === false
  // ไม่มีข้อมูล / ไม่มีคีย์ / ค่าอื่น = ไม่รู้ → false (ไม่แสดงป้ายโดยเดา)
  const modeClosed = (modes, key) => Boolean(modes) && modes[key] === false;

  Admin.ui = {
    ENTITY_TYPES, MODES, QUIZ_DIFFICULTIES, ENTITY_DIFFICULTIES_FALLBACK, PAGE_SIZE, typeLabel, fmt, pairDifficulty, modeClosed,
    btn, link, field, textInput, textArea, select, difficultyOptions, categoryField,
    openDialog, stateBox, loading, errorState, banner, notice, pager,
  };
})();
