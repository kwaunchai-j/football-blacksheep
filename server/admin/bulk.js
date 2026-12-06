// เพิ่มหลายรายการ (คำถาม · คลังคำ): วางจากสเปรดชีต → ตรวจก่อนเพิ่ม (dryRun ของ API จริง ไม่เขียนอะไร) → เพิ่มเฉพาะที่ผ่าน → แสดงผล
// API รับชุดละ 1–200 รายการ และทำในธุรกรรมเดียว: รายการใดผิดรูปจะถูกปฏิเสธทั้งชุด จึงตรวจรูปแบบฝั่งนี้ก่อน (กฎเดียวกับ validator ของ server)
// แล้วส่งเฉพาะบรรทัดที่ผ่าน · ซ้ำกับของเดิม/ซ้ำกันเองในชุด server เป็นคนตัดสินและส่งเหตุผลกลับมา
(function () {
  'use strict';

  const Admin = (window.Admin = window.Admin || {});
  const { h, replace } = Admin.dom;
  const ui = Admin.ui;

  const MAX_ITEMS = 200;

  /*
   o: {
     title, columnsHelp, example,
     path,                                         เช่น '/api/quiz-questions/bulk'
     parseLine(cells) → { item } | { error },      ตรวจรูปแบบแบบเดียวกับ validator
     describe(item) → string,
     unit,                                         'ข้อ' | 'คำ'
     onDone(createdCount)                          เรียกหลังเพิ่มสำเร็จ (หน้ารายการรีโหลด)
   }
  */
  function openBulk(o) {
    const area = ui.textArea({ class: 'in paste', rows: 6, placeholder: o.example, spellcheck: 'false', wrap: 'off' });
    const areaField = ui.field(`วางข้อมูล (${o.columnsHelp})`, area, { hint: 'คัดลอกจากสเปรดชีตมาวาง หนึ่งบรรทัดต่อหนึ่งรายการ คอลัมน์คั่นด้วยแท็บ ไม่เกิน 200 บรรทัดต่อครั้ง' });
    const previewHost = h('div');
    const msgHost = h('div');
    let rows = null; // ผลตรวจล่าสุด · null = ยังไม่ได้ตรวจ หรือข้อความเปลี่ยนหลังตรวจ

    area.addEventListener('input', () => {
      rows = null;
      replace(previewHost);
      replace(msgHost);
      dlg.setActions(actions());
    });

    function readLines() {
      return area.value.split('\n').map((l) => l.replace(/\r$/, '')).map((text, i) => ({ line: i + 1, text })).filter((l) => l.text.trim() !== '');
    }

    function problem(err) {
      replace(msgHost, ui.banner(err.message || 'ทำรายการไม่สำเร็จ', 'bad'));
    }

    async function check() {
      areaField.error('');
      replace(msgHost);
      const lines = readLines();
      if (lines.length === 0) return areaField.error('วางข้อมูลก่อนตรวจ');
      if (lines.length > MAX_ITEMS) return areaField.error(`วางได้ไม่เกิน ${MAX_ITEMS} บรรทัดต่อครั้ง (ตอนนี้ ${lines.length} บรรทัด)`);
      const checked = lines.map((l) => {
        const r = o.parseLine(l.text.split('\t').map((c) => c.trim()));
        return r.error ? { line: l.line, status: 'bad', label: l.text.split('\t')[0], message: r.error } : { line: l.line, status: 'ok', label: o.describe(r.item), message: 'พร้อมเพิ่ม', item: r.item };
      });
      const sendable = checked.filter((r) => r.status === 'ok');
      dlg.busy(true);
      replace(previewHost, ui.loading('กำลังตรวจกับรายการที่มีอยู่…'));
      try {
        if (sendable.length > 0) {
          const res = await Admin.api.post(o.path, { items: sendable.map((r) => r.item), dryRun: true });
          for (const s of res.skipped || []) {
            const row = sendable[s.index];
            if (row) { row.status = 'dup'; row.message = s.reason; }
          }
        }
        rows = checked;
        renderPreview();
      } catch (err) {
        if (err.kind === 'auth') return;
        replace(previewHost);
        problem(err);
      } finally {
        dlg.busy(false);
        dlg.setActions(actions());
      }
    }

    function renderPreview() {
      const count = (s) => rows.filter((r) => r.status === s).length;
      replace(previewHost,
        h('div', null, h('b', null, 'ตรวจก่อนเพิ่ม')),
        h('div', { class: 'sub' }, `พร้อมเพิ่ม ${ui.fmt.num(count('ok'))} · ซ้ำจะข้าม ${ui.fmt.num(count('dup'))} · มีปัญหา ${ui.fmt.num(count('bad'))} (บรรทัดที่มีปัญหาจะไม่ถูกเพิ่ม แก้ข้อความแล้วตรวจใหม่ได้)`),
        h('table', { class: 't' },
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'บรรทัด'), h('th', { scope: 'col' }, 'รายการ'), h('th', { scope: 'col' }, 'ผลตรวจ'))),
          h('tbody', null, rows.map((r) => h('tr', null,
            h('td', { 'data-l': 'บรรทัด' }, r.line),
            h('td', null, r.label),
            h('td', { class: r.status === 'ok' ? 'okmsg' : r.status === 'dup' ? 'wmsg' : 'emsg' }, (r.status === 'ok' ? '✓ ' : r.status === 'bad' ? '✕ ' : '') + r.message))))));
    }

    async function commit() {
      const sendable = rows.filter((r) => r.status === 'ok');
      dlg.busy(true);
      replace(msgHost);
      try {
        const res = await Admin.api.post(o.path, { items: sendable.map((r) => r.item) });
        showResult(res, sendable);
        o.onDone(res.createdCount);
      } catch (err) {
        if (err.kind === 'auth') return;
        problem(err); // 429 ฯลฯ — ข้อความอยู่ครบ ลองกดเพิ่มอีกครั้งได้ ไม่มีรายการใดถูกเขียน (ธุรกรรมเดียว)
        dlg.busy(false);
        dlg.setActions(actions());
      }
    }

    function showResult(res, sent) {
      const skipped = (res.skipped || []).map((s) => ({ line: sent[s.index] ? sent[s.index].line : '', reason: s.reason }));
      areaField.el.hidden = true;
      replace(previewHost,
        h('div', { class: 'ban ok', role: 'status' }, h('span', null, `เพิ่มแล้ว ${ui.fmt.num(res.createdCount)} ${o.unit}${skipped.length ? ` · ข้าม ${ui.fmt.num(skipped.length)} ${o.unit}` : ''}`)),
        skipped.length ? h('div', null, h('div', { class: 'sub' }, 'ที่ข้าม (เพิ่งมีรายการซ้ำเกิดขึ้นระหว่างตรวจกับเพิ่ม)'), h('div', { class: 'res-list' }, skipped.map((s) => h('div', null, h('span', null, `บรรทัด ${s.line}`), h('span', null, s.reason))))) : null);
      dlg.busy(false);
      dlg.setActions([ui.btn('ปิด', { kind: 'p', onClick: () => dlg.close() })]);
    }

    function actions() {
      const ok = rows ? rows.filter((r) => r.status === 'ok').length : 0;
      const list = [ui.btn('ปิด', { onClick: () => dlg.close() }), ui.btn(rows ? 'ตรวจใหม่' : 'ตรวจก่อนเพิ่ม', { kind: rows ? '' : 'p', onClick: check })];
      if (rows) list.push(ui.btn(ok > 0 ? `เพิ่ม ${ui.fmt.num(ok)} ${o.unit}ที่ผ่าน` : 'ไม่มีรายการที่เพิ่มได้', { kind: 'p', disabled: ok === 0, onClick: commit }));
      return list;
    }

    const dlg = ui.openDialog({ title: o.title, wide: true, body: [areaField.el, msgHost, previewHost], actions });
    area.focus();
  }

  Admin.openBulk = openBulk;
})();
