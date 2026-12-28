// หน้า "คำขอลบ" (design.md §3.21 WD-4 · DL-6 ข้อ 4)
// API (แอดมินเท่านั้น): GET /api/admin/account-deletions · POST …/run[?dryRun=1] · POST …/requests/:id/delete · POST …/requests/:id/reject {note}
// กติกา: ลบ = ลบทันที กู้ไม่ได้ (UQ-47) · ปฏิเสธมีหมายเหตุ ≤ 200 ตัว ห้ามใส่ชื่อหรือข้อมูลติดต่อ · ข้อความจาก server เป็น text node เท่านั้น (dom.js)
(function () {
  'use strict';

  const Admin = (window.Admin = window.Admin || {});
  const { h, replace } = Admin.dom;
  const ui = Admin.ui;

  const PATH = '/api/admin/account-deletions';
  const NOTE_MAX = 200;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const WARN_DAYS = 7;

  /* ---------- ตรรกะล้วน (ทดสอบใน vm ได้) ---------- */
  const whenFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric' });
  const when = (iso) => {
    const date = new Date(iso);
    return iso && !Number.isNaN(date.getTime()) ? whenFmt.format(date) : '—';
  };
  const kindLabel = (kind) => (kind === 'guest' ? 'guest' : 'สมาชิก');
  const daysLeft = (iso, now) => Math.ceil((new Date(iso).getTime() - (now || Date.now())) / DAY_MS);
  const isUrgent = (request, now) => daysLeft(request.deadlineAt, now) < WARN_DAYS;

  // ปฏิเสธได้เฉพาะคำขอจากหน้าเว็บ — บัญชีที่กดลบในแอปไว้ด้วยยังถูกลบตามกำหนด ห้ามบอกว่า "บัญชีไม่ถูกลบ"
  const rejectNote = (request) => (request.appDeletionDueAt
    ? `ปฏิเสธเฉพาะคำขอจากหน้าเว็บ · บัญชีนี้กดลบในแอปไว้ด้วย จึงยังถูกลบตามกำหนด (${when(request.appDeletionDueAt)})`
    : 'ปฏิเสธเฉพาะคำขอจากหน้าเว็บ บัญชีไม่ถูกลบจากคำขอนี้ ผู้ขอส่งคำขอใหม่ได้ · ถ้าเจ้าของกดลบในแอปด้วย บัญชียังถูกลบตามกำหนด');

  Admin.deletionsLogic = { when, kindLabel, daysLeft, isUrgent, rejectNote };

  const accountCell = (row) => h('td', null,
    h('b', null, row.publicName || '(ไม่มีชื่อ)'),
    h('span', { class: 'ans' }, `บัญชี #${row.userId} · ${kindLabel(row.accountKind)}`),
    row.isActive === false ? h('span', { class: 'flag bad' }, 'บัญชีปิดอยู่') : null,
    row.hasPurchases ? [' ', h('span', { class: 'flag warn' }, 'มีประวัติซื้อ — ยังลบไม่ได้')] : null);

  const table = (heads, rows) => h('table', { class: 't' },
    h('thead', null, h('tr', null, heads.map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', null, rows));

  function mount(container) {
    const state = { data: null, seq: 0 };
    const headEl = h('div', { class: 'head' });
    const bannerEl = h('div');
    const listEl = h('div');
    replace(container, headEl, bannerEl, listEl);

    function renderHead(loading) {
      replace(headEl,
        h('div', null, h('h1', null, 'คำขอลบบัญชี'), h('div', { class: 'sub' }, 'คำขอจากหน้าเว็บต้องดำเนินการภายใน 30 วัน · บัญชีที่ขอในแอปครบ 7 วันแล้วระบบลบเองเมื่อมีการใช้งาน (อาจช้ากว่ากำหนดถ้าไม่มีใครใช้)')),
        h('div', { class: 'acts' }, ui.btn('รีเฟรช', { disabled: loading, onClick: () => load() })));
    }

    // ทำงานกับ server แล้วโหลดรายการใหม่ — ล้มเหลวแสดงในกล่องเดิม
    async function act(dlg, msgHost, call, doneText) {
      dlg.busy(true);
      replace(msgHost);
      try {
        await call();
        dlg.busy(false);
        dlg.close();
        ui.notice(doneText, 'ok');
        load();
      } catch (err) {
        dlg.busy(false);
        if (err.kind === 'auth') return;
        replace(msgHost, ui.banner(err.message, 'bad'));
      }
    }

    function confirmDelete(request) {
      const msgHost = h('div');
      const name = `“${request.publicName}” (#${request.userId})`;
      ui.openDialog({
        kind: 'alert',
        title: `ลบบัญชี ${name} ตอนนี้?`,
        body: [
          h('div', null, 'ลบทันที ', h('b', null, 'กู้คืนไม่ได้'), ' · บัญชี ชื่อ อีเมล ของในเกม และบัญชี guest ที่รวมเข้าบัญชีนี้หายทั้งหมด รายงานยังอยู่โดยตัดตัวตนออก'),
          msgHost,
        ],
        actions: (ctl) => [
          ui.btn('ยกเลิก', { onClick: () => ctl.close() }),
          ui.btn('ลบบัญชี', { kind: 'd', onClick: () => act(ctl, msgHost, () => Admin.api.post(`${PATH}/requests/${request.id}/delete`, {}), `ลบบัญชี ${name} แล้ว`) }),
        ],
      });
    }

    function confirmReject(request) {
      const msgHost = h('div');
      const note = ui.field(`หมายเหตุ (ไม่บังคับ · ไม่เกิน ${NOTE_MAX} ตัวอักษร)`, ui.textArea({ maxlength: NOTE_MAX, rows: 3 }), { hint: 'ห้ามใส่ชื่อ อีเมล เบอร์โทร หรือข้อมูลติดต่อของผู้เล่น — หมายเหตุยังอยู่หลังบัญชีถูกลบ' });
      ui.openDialog({
        kind: 'alert',
        title: `ปฏิเสธคำขอของ “${request.publicName}”?`,
        body: [h('div', null, rejectNote(request)), note.el, msgHost],
        actions: (ctl) => [
          ui.btn('ยกเลิก', { onClick: () => ctl.close() }),
          ui.btn('ปฏิเสธคำขอ', { kind: 'p', onClick: () => act(ctl, msgHost, () => Admin.api.post(`${PATH}/requests/${request.id}/reject`, { note: note.control.value.trim() }), 'ปฏิเสธคำขอแล้ว') }),
        ],
      });
    }

    function confirmRun(due) {
      const msgHost = h('div');
      ui.openDialog({
        kind: 'alert',
        title: `ลบ ${ui.fmt.num(due)} บัญชีที่ครบกำหนด?`,
        body: [h('div', null, 'ครั้งละไม่เกิน 20 บัญชี · ', h('b', null, 'กู้คืนไม่ได้')), msgHost],
        actions: (ctl) => [
          ui.btn('ยกเลิก', { onClick: () => ctl.close() }),
          ui.btn('ลบตอนนี้', { kind: 'd', onClick: () => act(ctl, msgHost, () => Admin.api.post(`${PATH}/run`, {}), 'ลบบัญชีที่ครบกำหนดแล้ว') }),
        ],
      });
    }

    function requestRow(request) {
      return h('tr', null,
        accountCell(request),
        h('td', { class: 'nw', 'data-l': 'สมัครเมื่อ' }, when(request.userCreatedAt)),
        h('td', { class: 'nw', 'data-l': 'ขอเมื่อ' }, when(request.createdAt)),
        h('td', { class: 'nw', 'data-l': 'ครบ 30 วัน' }, when(request.deadlineAt), ' ',
          h('span', { class: isUrgent(request) ? 'flag bad' : 'flag' }, `เหลือ ${ui.fmt.num(daysLeft(request.deadlineAt))} วัน`),
          request.appDeletionDueAt ? [' ', h('span', { class: 'flag' }, `ขอในแอปด้วย · ลบเอง ${when(request.appDeletionDueAt)}`)] : null),
        h('td', { class: 'ac' },
          ui.link('ลบ', () => confirmDelete(request), 'bad', `ลบบัญชี #${request.userId}`), ' ',
          ui.link('ปฏิเสธ', () => confirmReject(request), '', `ปฏิเสธคำขอของบัญชี #${request.userId}`)));
    }

    function accountRow(row) {
      return h('tr', null,
        accountCell(row),
        h('td', { class: 'nw', 'data-l': 'ขอเมื่อ' }, when(row.requestedAt)),
        h('td', { class: 'nw', 'data-l': 'ครบกำหนดลบ' }, when(row.dueAt), ' ', row.due ? h('span', { class: 'flag warn' }, 'ครบแล้ว รอลบ') : null));
    }

    function render() {
      const data = state.data;
      replace(bannerEl,
        data.due > 0 ? ui.banner(`ครบกำหนดแล้วแต่ยังไม่ถูกลบ ${ui.fmt.num(data.due)} บัญชี`, '', [ui.btn('ลบตอนนี้', { kind: 'd', onClick: () => confirmRun(data.due) })]) : null,
        data.blocked > 0 ? ui.banner(`ครบกำหนดแต่ลบไม่ได้เพราะมีประวัติซื้อ ${ui.fmt.num(data.blocked)} บัญชี`, 'bad') : null,
        data.appleRevokeFailed > 0 ? ui.banner(`ยกเลิกสิทธิ์กับ Apple ไม่สำเร็จ ${ui.fmt.num(data.appleRevokeFailed)} ครั้ง (นับตั้งแต่ server เริ่มทำงานรอบนี้) · การลบยังเดินต่อ ตรวจค่า APPLE_* ของ server`, 'bad') : null);
      replace(listEl,
        h('h2', null, `คำขอจากหน้าเว็บ (${ui.fmt.num(data.requests.length)})`),
        data.requests.length === 0
          ? ui.stateBox('ไม่มีคำขอค้าง', 'เมื่อมีคนส่งคำขอจากหน้า /account/delete จะขึ้นที่นี่')
          : table(['บัญชี', 'สมัครเมื่อ', 'ขอเมื่อ', 'ครบ 30 วัน', 'การกระทำ'], data.requests.map(requestRow)),
        h('h2', null, `รอลบจากแอป (${ui.fmt.num(data.accounts.length)})`),
        data.accounts.length === 0
          ? ui.stateBox('ไม่มีบัญชีรอลบ', 'บัญชีที่กดลบในแอปจะขึ้นที่นี่จนกว่าจะถูกลบจริงหรือยกเลิก')
          : table(['บัญชี', 'ขอเมื่อ', 'ครบกำหนดลบ'], data.accounts.map(accountRow)));
    }

    async function load() {
      const seq = ++state.seq;
      renderHead(true);
      replace(bannerEl);
      replace(listEl, ui.loading('กำลังโหลดคำขอ…'));
      try {
        const data = await Admin.api.get(PATH);
        if (seq !== state.seq) return;
        state.data = data;
        render();
      } catch (err) {
        if (seq !== state.seq || err.kind === 'auth') return;
        replace(listEl, ui.errorState('โหลดคำขอลบไม่สำเร็จ', err, () => load()));
      }
      renderHead(false);
    }

    load();
    return { reload: load };
  }

  Admin.pages = Admin.pages || {};
  Admin.pages.deletions = { mount };
})();
