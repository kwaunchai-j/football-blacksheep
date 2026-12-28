// หน้า "รายงานผู้เล่น" (T-2402 · design.md MD-3 · MD-6…MD-8 · MD-13 · requirement F-12 · uxui UX-42…UX-46)
// API (แอดมินเท่านั้น): GET /api/reports?status&limit · POST /api/reports/:id/review {note} · POST /api/reports/users/:id/active {active}
// กติกาที่หน้านี้ยึด:
//   · รายงานเป็นบันทึกให้คนตัดสิน (MD-6) — ไม่มีปุ่มลงโทษอัตโนมัติ ไม่ใช้สีเตือนตามจำนวนรายงาน ไม่มีข้อความที่สัญญาว่าจะลงโทษ
//   · แสดง "รายงานทั้งหมด (ครั้ง)" กับ "ผู้รายงานไม่ซ้ำ (คน)" แยกกันเสมอ (MD-8) · แถวที่ server ส่ง null = "นับไม่ได้" ไม่ใช่ 0 (MD-13)
//   · contextText เป็นข้อความดิบของผู้เล่น → text node เท่านั้น (dom.js) · null = ข้อความกลางข้อเดียว (แยก "ไม่เคยมี" กับ "ถูกลบ" ไม่ได้ — MD-13 พักไว้)
//   · ปิด/เปิดบัญชีทำที่ตัวบัญชีผ่านกล่องยืนยันเท่านั้น (MD-7) · อัปเดตแถวจากคำตอบของ server ไม่โหลดทั้งหน้าใหม่
//   · "ตรวจแล้ว" = ดึง status=all แล้วกรองที่หน้า · สูงสุด 500 แถวล่าสุด ไม่มีแบ่งหน้า (ข้อจำกัดที่ผู้ใช้ยอมรับ)
(function () {
  'use strict';

  const Admin = (window.Admin = window.Admin || {});
  const { h, replace } = Admin.dom;
  const ui = Admin.ui;

  const PATH = '/api/reports';
  const LIMIT = 500; // เพดานของ server (reportRepository.list)
  const NOTE_MAX = 500; // reportController.review ตัดที่ 500
  const NO_TEXT = 'ไม่มีข้อความ — อาจไม่เคยมี หรือถูกลบเมื่อครบระยะเก็บ';
  const UNCOUNTABLE = 'นับไม่ได้';

  /* ---------- ตรรกะล้วน (ไม่แตะ DOM — ทดสอบใน vm ได้) ---------- */
  const whenFmt = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
  const when = (iso) => {
    const date = new Date(iso);
    return iso && !Number.isNaN(date.getTime()) ? whenFmt.format(date) : '—';
  };
  const hasNum = (value) => typeof value === 'number' && Number.isFinite(value);
  // null/undefined (แถวไม่มีบัญชีผูก) → "นับไม่ได้" · 0 จริงยังแสดง 0
  const countText = (value, unit) => (hasNum(value) ? `${ui.fmt.num(value)} ${unit}` : UNCOUNTABLE);
  const hasText = (r) => typeof r.contextText === 'string' && r.contextText.trim() !== '';
  const displayName = (r) => r.reportedCurrentName || r.reportedName || '(ไม่มีชื่อ)';
  const kindLabel = (kind) => (kind === 'guest' ? 'guest' : kind === 'member' ? 'สมาชิก' : '');
  const hasAccount = (r) => r.reportedUserId !== null && r.reportedUserId !== undefined;
  const isPending = (r) => !r.reviewedAt;
  // ตรวจรายงานภายใน 3 วัน (design.md PP-4 · ST-18)
  const OVERDUE_MS = 3 * 24 * 60 * 60 * 1000;
  const isOverdue = (r, now) => isPending(r) && new Date(r.createdAt).getTime() < (now || Date.now()) - OVERDUE_MS;
  const reporterLabel = (r) => {
    if (r.reporterUserId !== null && r.reporterUserId !== undefined) return `บัญชี #${r.reporterUserId}`;
    if (r.reporterPid) return `pid ${String(r.reporterPid).slice(0, 8)}…`;
    return 'ไม่ทราบ';
  };
  // ค้นชื่อ (ปัจจุบันและตอนถูกรายงาน) หรือรหัสห้อง — เฉพาะแถวที่โหลดมา (สูงสุด 500)
  function matches(r, filter, query) {
    if (filter === 'pending' && !isPending(r)) return false;
    if (filter === 'done' && isPending(r)) return false;
    const q = String(query || '').trim().toLowerCase();
    if (!q) return true;
    return [r.reportedName, r.reportedCurrentName, r.roomCode].some((v) => String(v || '').toLowerCase().includes(q));
  }

  Admin.reportsLogic = { LIMIT, NO_TEXT, UNCOUNTABLE, when, countText, hasText, displayName, kindLabel, hasAccount, isPending, isOverdue, reporterLabel, matches };

  /* ---------- ชิ้นส่วนเล็ก ---------- */
  const kindFlag = (r) => (kindLabel(r.reportedAccountKind) ? h('span', { class: 'flag' }, kindLabel(r.reportedAccountKind)) : null);
  const accountLine = (r) => (hasAccount(r) ? `บัญชี #${r.reportedUserId}` : 'ไม่มีบัญชีผูก (รายงานเก่า หรือบัญชีถูกลบแล้ว)');
  const renamed = (r) => Boolean(r.reportedCurrentName && r.reportedName && r.reportedCurrentName !== r.reportedName);
  const countCell = (value, unit) => (hasNum(value) ? countText(value, unit) : h('span', { class: 'wmsg' }, UNCOUNTABLE));

  function statusFlags(r) {
    return [
      isPending(r) ? h('span', { class: 'flag warn' }, 'รอตรวจ') : h('span', { class: 'flag on' }, 'ตรวจแล้ว'),
      r.reportedIsActive === false ? [' ', h('span', { class: 'flag bad' }, 'บัญชีปิดอยู่')] : null,
      r.reportedDeletionDueAt ? [' ', h('span', { class: 'flag warn' }, 'รอลบ')] : null,
      isOverdue(r) ? [' ', h('span', { class: 'flag bad' }, 'ค้างเกิน 3 วัน')] : null,
    ];
  }

  /* ---------- ปิด/เปิดบัญชี (กล่องยืนยัน) ---------- */
  // detail = { done(active, res) } — แผงรายละเอียดที่เปิดอยู่ · onApplied() = อัปเดตทุกแถวของบัญชีเดียวกันแล้ววาดรายการใหม่
  function openAccountConfirm(r, nextActive, detail) {
    const name = `“${displayName(r)}” (#${r.reportedUserId})`;
    const msgHost = h('div');
    const guest = r.reportedAccountKind === 'guest';
    let failed = false;

    async function run() {
      dlg.busy(true);
      replace(msgHost);
      try {
        const res = await Admin.api.post(`${PATH}/users/${r.reportedUserId}/active`, { active: nextActive });
        dlg.busy(false);
        dlg.close();
        detail.done(nextActive, res);
      } catch (err) {
        dlg.busy(false);
        if (err.kind === 'auth') return;
        failed = true;
        // ล้มเหลว = สถานะบัญชียังเหมือนเดิม — บอกชัด ไม่ให้แอดมินเข้าใจว่าปิดไปแล้ว
        replace(msgHost, h('div', { class: 'emsg', role: 'alert' }, `✕ ${nextActive ? 'ยังไม่ได้เปิดบัญชีกลับ' : 'ยังไม่ได้ปิดบัญชี'} — ${err.message}`));
        if (err.kind !== 'notfound') dlg.setActions(actions(dlg));
      }
    }
    const actions = (ctl) => [
      ui.btn('ยกเลิก', { onClick: () => ctl.close() }),
      nextActive
        ? ui.btn(failed ? 'ลองเปิดบัญชีกลับอีกครั้ง' : 'เปิดบัญชีกลับ', { kind: 'p', onClick: run })
        : ui.btn(failed ? 'ลองปิดบัญชีอีกครั้ง' : 'ปิดบัญชี', { kind: 'd', onClick: run }),
    ];

    const body = nextActive
      ? [h('div', { class: 'sub' }, 'บัญชีนี้จะเข้าเกมได้อีก และกลับมาอยู่ในตารางคะแนน ผู้เล่นต้องเข้าสู่ระบบใหม่เอง'), msgHost]
      : [
        h('div', null, 'บัญชีนี้จะ', h('b', null, 'หลุดจากเกมที่เล่นอยู่ทันที'), ' และเข้าเกมหรือล็อกอินไม่ได้จนกว่าจะเปิดกลับ · หลุดจากตารางคะแนนและไม่ได้กรอบรางวัลปิดฤดูกาล'),
        h('div', { class: 'sub' }, 'เป็นการตัดสินของแอดมิน ระบบไม่ได้ปิดให้เอง'),
        guest ? h('div', { class: 'sub' }, 'บัญชี guest ผูกกับเครื่อง ถ้าเจ้าของลบแล้วติดตั้งแอปใหม่ จะได้บัญชี guest ใหม่ที่เล่นได้ การปิดจึงไม่กันเครื่องนั้นถาวร') : null,
        msgHost,
      ];
    const dlg = ui.openDialog({ kind: 'alert', title: nextActive ? `เปิดบัญชี ${name} กลับ?` : `ปิดบัญชี ${name}?`, body, actions });
    if (nextActive) dlg.el.classList.add('calm'); // เปิดกลับเบากว่าปิด — ขอบสีน้ำเงินแทนสีแดง
    return dlg;
  }

  /* ---------- แผงรายละเอียด + บันทึกผลตรวจ ---------- */
  // env = { applyAccount(r, res), applyReview(r, res, note) } — เปลี่ยนข้อมูลในหน้ารายการ
  function openDetail(r, env) {
    const acctHost = h('div', { class: 'blk' });
    const reviewHead = h('b');
    const msgHost = h('div');
    const noteField = ui.field('', ui.textArea({ maxlength: NOTE_MAX, rows: 4, value: r.reviewedNote || '', placeholder: 'พิมพ์บันทึก…' }));
    const counter = h('div', { class: 'sub', 'aria-live': 'polite' });
    const reviewHint = h('div', { class: 'sub' });
    // บันทึกผลตรวจไม่ถูกลบตามบัญชี (design.md DL-5)
    const noteWarning = h('div', { class: 'sub' }, 'ห้ามใส่ชื่อ อีเมล หรือข้อมูลติดต่อของผู้เล่นในบันทึก — บันทึกยังอยู่หลังบัญชีถูกลบ');
    const labelEl = noteField.el.querySelector('label');
    const syncCounter = () => { counter.textContent = `${noteField.control.value.length} / ${NOTE_MAX}`; };
    noteField.control.addEventListener('input', syncCounter);

    function renderReviewTexts() {
      const pending = isPending(r);
      replace(reviewHead, pending ? 'บันทึกผลตรวจ' : `ตรวจแล้ว · ${when(r.reviewedAt)}`);
      labelEl.textContent = pending ? `บันทึกสั้น ๆ ว่าตรวจแล้วเป็นอย่างไร (ไม่บังคับ · ไม่เกิน ${NOTE_MAX} ตัวอักษร)` : 'บันทึกผลตรวจ (ตรวจซ้ำจะเขียนทับบันทึกและเวลาเดิม)';
      replace(reviewHint, `การกด “${pending ? 'บันทึกว่าตรวจแล้ว' : 'บันทึกการแก้ไข'}” ไม่ได้ปิดบัญชีและไม่ลงโทษใคร · ย้อนกลับเป็นรอตรวจไม่ได้`);
    }

    function renderAccount(okText) {
      if (!hasAccount(r)) {
        replace(acctHost, h('b', null, 'บัญชีผู้ถูกรายงาน'), h('div', { class: 'sub' }, 'รายงานนี้ไม่ได้ผูกกับบัญชี (รายงานเก่า หรือบัญชีถูกลบแล้ว) จึงปิดบัญชีจากหน้านี้ไม่ได้'));
        return;
      }
      const known = typeof r.reportedIsActive === 'boolean';
      const guest = r.reportedAccountKind === 'guest';
      replace(acctHost,
        h('b', null, 'บัญชีผู้ถูกรายงาน'),
        h('div', { class: 'acct' },
          h('span', null, known ? (r.reportedIsActive ? h('span', { class: 'flag on' }, 'เปิดอยู่') : h('span', { class: 'flag bad' }, 'ปิดอยู่')) : h('span', { class: 'flag' }, 'ไม่พบสถานะ'), ` บัญชี #${r.reportedUserId}`),
          known ? ui.btn(r.reportedIsActive ? 'ปิดบัญชีนี้' : 'เปิดบัญชีกลับ', { kind: r.reportedIsActive ? 'd' : '', onClick: () => openAccountConfirm(r, !r.reportedIsActive, { done: onAccountDone }) }) : null),
        okText ? h('div', { class: 'okmsg', role: 'status' }, okText) : null,
        h('div', { class: 'sub' }, 'การปิดบัญชีเป็นการตัดสินของแอดมิน ระบบไม่ได้ปิดให้เองตามจำนวนรายงาน · ปิดที่ตัวบัญชี ทุกรายงานของบัญชีนี้จึงเห็นสถานะเดียวกัน'),
        guest ? h('div', { class: 'sub' }, 'บัญชี guest ผูกกับเครื่อง ถ้าเจ้าของลบแล้วติดตั้งแอปใหม่จะได้บัญชี guest ใหม่ที่เล่นได้ การปิดจึงไม่กันเครื่องนั้นถาวร') : null);
    }

    function onAccountDone(active, res) {
      env.applyAccount(r, res, active);
      renderAccount(active ? 'เปิดบัญชีกลับแล้ว' : 'ปิดบัญชีแล้ว — บัญชีนี้หลุดจากเกมที่เล่นอยู่ทันที');
    }

    async function save() {
      replace(msgHost);
      noteField.error('');
      const note = noteField.control.value.trim();
      dlg.busy(true);
      try {
        const res = await Admin.api.post(`${PATH}/${r.id}/review`, { note });
        dlg.busy(false);
        dlg.close();
        env.applyReview(r, res, note);
      } catch (err) {
        dlg.busy(false);
        if (err.kind === 'auth') return;
        if (err.kind === 'notfound') noteField.error(`${err.message} — รายงานอาจถูกลบไปแล้ว ปิดหน้าต่างนี้แล้วรีเฟรชรายการ`);
        else replace(msgHost, ui.banner(`ยังไม่ได้บันทึกผลตรวจ — ${err.message}`, 'bad'));
      }
    }

    // เลขรวมสองตัว — แยกกันเสมอ · null = นับไม่ได้ (ไม่ใช่ 0)
    const countBlock = (label, value, unit, note) => h('div', null, h('div', { class: 'sub' }, label), hasNum(value) ? h('span', { class: 'num' }, ui.fmt.num(value)) : h('span', { class: 'wmsg' }, UNCOUNTABLE), h('div', { class: 'sub' }, hasNum(value) ? `${unit} · ${note}` : 'รายงานเก่านี้ไม่ได้ผูกกับบัญชี'));
    const counts = h('div', { class: 'cnt' },
      countBlock('รายงานทั้งหมด', r.reportedTotal, 'ครั้ง', 'ทุกรายงานของบัญชีนี้'),
      countBlock('ผู้รายงานไม่ซ้ำ', r.reportedDistinctReporters, 'คน', 'คนเดียวกันกดซ้ำนับ 1'));
    const kv = (label, value) => h('div', { class: 'kv' }, h('span', null, label), h('b', null, value));
    const facts = h('div', null,
      kv('ผู้ถูกรายงาน', displayName(r)),
      renamed(r) ? kv('ชื่อตอนถูกรายงาน', r.reportedName) : null,
      kindLabel(r.reportedAccountKind) ? kv('ประเภทบัญชี', r.reportedAccountKind === 'guest' ? 'guest' : 'สมาชิก (Google / Apple)') : null,
      kv('ห้อง · เวลาที่รายงาน', `${r.roomCode || '—'} · ${when(r.createdAt)}`),
      kv('ผู้รายงาน', reporterLabel(r)));
    const evidence = h('div', { class: 'blk' },
      h('b', null, 'ข้อความที่ผู้ถูกรายงานพิมพ์ในห้องนี้'),
      h('div', { class: 'sub' }, 'ค่าดิบก่อนเซ็นเซอร์ เห็นได้เฉพาะหน้านี้ ผู้เล่นไม่เคยเห็น'),
      hasText(r)
        ? h('div', { class: 'evid', tabindex: '0', role: 'region', 'aria-label': 'ข้อความที่ถูกรายงาน' }, r.contextText)
        : h('div', { class: 'evid gone' }, h('b', null, NO_TEXT), h('div', { class: 'sub' }, 'ระบบแยกสองกรณีนี้ไม่ได้ · จำนวนรายงานที่นับไว้ไม่ถูกลบตามข้อความ')));
    const review = h('div', { class: 'blk' }, reviewHead, noteField.el, noteWarning, counter, msgHost, reviewHint);

    renderReviewTexts();
    renderAccount('');
    syncCounter();

    const dlg = ui.openDialog({
      kind: 'drawer',
      wide: true,
      title: `รายงาน #${r.id}`,
      body: [counts, facts, evidence, acctHost, review],
      actions: (ctl) => [
        ui.btn('ปิด', { onClick: () => ctl.close() }),
        ui.btn(isPending(r) ? 'บันทึกว่าตรวจแล้ว' : 'บันทึกการแก้ไข', { kind: 'p', onClick: save }),
      ],
    });
    return dlg;
  }

  /* ---------- หน้า ---------- */
  function mount(container) {
    // loaded = ชุดข้อมูลที่ดึงมา: 'pending' (status=pending) หรือ 'all' (status=all — ใช้ทั้ง "ตรวจแล้ว" และ "ทั้งหมด")
    const state = { filter: 'pending', q: '', loaded: null, rows: [], status: 'loading', error: null, seq: 0 };

    const headEl = h('div', { class: 'head' });
    const legEl = h('div', { class: 'leg' },
      h('span', null, h('b', null, 'รายงานทั้งหมด'), ' = ผู้เล่นคนนี้ถูกกดรายงานกี่ครั้ง (คนเดียวกันกดซ้ำได้)'),
      h('span', null, h('b', null, 'ผู้รายงานไม่ซ้ำ'), ' = มีกี่คนที่กดรายงาน · ทั้งสองเลขนับจากทุกรายงานของบัญชี ไม่ใช่เฉพาะแถวที่เห็น'));
    const pendingBtn = h('button', { type: 'button', on: { click: () => setFilter('pending') } });
    const doneBtn = h('button', { type: 'button', on: { click: () => setFilter('done') } }, 'ตรวจแล้ว');
    const allBtn = h('button', { type: 'button', on: { click: () => setFilter('all') } }, 'ทั้งหมด');
    const filterBtns = { pending: pendingBtn, done: doneBtn, all: allBtn };
    let searchTimer = null;
    const search = ui.textInput({ class: 'in q', type: 'search', placeholder: 'ค้นชื่อผู้เล่นหรือรหัสห้อง', 'aria-label': 'ค้นชื่อผู้เล่นหรือรหัสห้อง', maxlength: 100 });
    search.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { state.q = search.value.trim(); renderList(); }, 250);
    });
    const toolsEl = h('div', { class: 'tools' }, h('div', { class: 'fil', role: 'group', 'aria-label': 'กรองตามสถานะ' }, pendingBtn, doneBtn, allBtn), search);
    const bannerEl = h('div');
    const listEl = h('div');
    replace(container, headEl, legEl, toolsEl, bannerEl, listEl);

    const pendingCount = () => state.rows.filter(isPending).length;

    function renderHead() {
      const ready = state.status === 'ready';
      const sub = state.status === 'loading' ? 'กำลังโหลดรายงาน'
        : ready ? `รอตรวจ ${ui.fmt.num(pendingCount())} รายการ · รายงานเป็นบันทึกให้แอดมินตัดสินเอง ระบบไม่ปิดบัญชีหรือลงโทษให้อัตโนมัติ` : '';
      replace(headEl,
        h('div', null, h('h1', null, 'รายงานผู้เล่น'), h('div', { class: 'sub' }, sub)),
        h('div', { class: 'acts' }, ui.btn('รีเฟรช', { disabled: state.status === 'loading', onClick: () => load() })));
      replace(pendingBtn, ready ? `รอตรวจ ${ui.fmt.num(pendingCount())}` : 'รอตรวจ');
      for (const [name, el] of Object.entries(filterBtns)) el.setAttribute('aria-pressed', String(name === state.filter));
    }

    function emptyView() {
      const f = state.filter;
      if (state.rows.length === 0) {
        if (state.loaded === 'pending') {
          return ui.stateBox('ไม่มีรายงานรอตรวจ', 'ตรวจครบทุกรายการแล้ว ดูย้อนหลังได้ที่ “ตรวจแล้ว”', [ui.btn('ดูที่ตรวจแล้ว', { onClick: () => setFilter('done') })]);
        }
        return ui.stateBox('ยังไม่มีรายงาน', 'เมื่อผู้เล่นกดรายงานคนอื่นในเกม รายงานจะมาแสดงที่นี่', [ui.btn('รีเฟรช', { onClick: () => load() })]);
      }
      if (state.q) return ui.stateBox('ไม่พบรายงานที่ตรง', 'ลองชื่ออื่น รหัสห้องอื่น หรือเปลี่ยนตัวกรองสถานะ (ค้นได้เฉพาะรายงานที่โหลดมา)', [ui.btn('ล้างการค้นหา', { onClick: () => { search.value = ''; state.q = ''; renderList(); } })]);
      if (f === 'pending') return ui.stateBox('ไม่มีรายงานรอตรวจ', 'ตรวจครบทุกรายการแล้ว ดูย้อนหลังได้ที่ “ตรวจแล้ว”', [ui.btn('ดูที่ตรวจแล้ว', { onClick: () => setFilter('done') })]);
      return ui.stateBox('ยังไม่มีรายงานที่ตรวจแล้ว', 'เมื่อบันทึกผลตรวจแล้ว รายงานจะมาอยู่ที่นี่', [ui.btn('ดูที่รอตรวจ', { onClick: () => setFilter('pending') })]);
    }

    function rowEl(r) {
      const pending = isPending(r);
      const who = displayName(r);
      return h('tr', null,
        h('td', null,
          h('b', null, who), ' ', kindFlag(r),
          h('span', { class: 'ans' }, accountLine(r), renamed(r) ? ` · ตอนถูกรายงานชื่อ “${r.reportedName}”` : ''),
          hasText(r) ? h('div', { class: 'clip' }, r.contextText.replace(/\s*\n\s*/g, ' / ')) : h('span', { class: 'ans' }, NO_TEXT)),
        h('td', { class: 'nw', 'data-l': 'รายงานทั้งหมด' }, countCell(r.reportedTotal, 'ครั้ง')),
        h('td', { class: 'nw', 'data-l': 'ผู้รายงานไม่ซ้ำ' }, countCell(r.reportedDistinctReporters, 'คน')),
        h('td', { class: 'nw', 'data-l': 'ห้อง · เวลา' }, `${r.roomCode || '—'} · ${when(r.createdAt)}`),
        h('td', { 'data-l': 'สถานะ' }, statusFlags(r)),
        h('td', { class: 'ac' }, ui.link(pending ? 'ตรวจ' : 'ดู', () => openDetail(r, env), '', `${pending ? 'ตรวจ' : 'ดู'}รายงาน #${r.id} ของ ${who}`)));
    }

    function renderList() {
      renderHead();
      if (state.status === 'loading') { replace(bannerEl); return replace(listEl, ui.loading('กำลังโหลดรายงาน…')); }
      if (state.status === 'error') {
        replace(bannerEl);
        // 429/500 ใช้ข้อความของ server ตามที่ได้ (api.js) — ไม่เติมคำสัญญาเอง
        return replace(listEl, ui.stateBox('โหลดรายงานไม่สำเร็จ', state.error && state.error.message ? state.error.message : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ', [ui.btn('ลองใหม่', { kind: 'p', onClick: () => load() })]));
      }
      replace(bannerEl, state.rows.length >= LIMIT ? ui.banner(`แสดง ${ui.fmt.num(LIMIT)} รายงานล่าสุดเท่านั้น รายงานที่เก่ากว่านี้ยังเปิดดูในหน้านี้ไม่ได้`, '') : null);
      const shown = state.rows.filter((r) => matches(r, state.filter, state.q));
      if (shown.length === 0) return replace(listEl, emptyView());
      return replace(listEl,
        h('table', { class: 't' },
          h('thead', null, h('tr', null,
            ['ผู้ถูกรายงาน', 'รายงานทั้งหมด (ครั้ง)', 'ผู้รายงานไม่ซ้ำ (คน)', 'ห้อง · เวลา', 'สถานะ'].map((t) => h('th', { scope: 'col' }, t)),
            h('th', { scope: 'col' }, h('span', { class: 'sr' }, 'การกระทำ')))),
          h('tbody', null, shown.map(rowEl))),
        h('div', { class: 'pager' }, h('span', null, `แสดง ${ui.fmt.num(shown.length)} รายการ เรียงใหม่ไปเก่า${state.rows.length >= LIMIT ? ` (สูงสุด ${ui.fmt.num(LIMIT)} ที่ server ให้)` : ''}`)));
    }

    async function load() {
      const seq = ++state.seq;
      const dataset = state.filter === 'pending' ? 'pending' : 'all';
      state.status = 'loading';
      renderList();
      try {
        const res = await Admin.api.get(PATH, { status: dataset, limit: LIMIT });
        if (seq !== state.seq) return;
        state.rows = Array.isArray(res && res.reports) ? res.reports : [];
        state.loaded = dataset;
        state.status = 'ready';
      } catch (err) {
        if (seq !== state.seq || err.kind === 'auth') return; // 401 = admin.js พากลับหน้าเข้าระบบแล้ว
        state.status = 'error';
        state.error = err;
      }
      renderList();
    }

    function setFilter(filter) {
      state.filter = filter;
      const need = filter === 'pending' ? 'pending' : 'all';
      if (state.status === 'ready' && state.loaded === need) renderList();
      else load();
    }

    // อัปเดตจากคำตอบของ server — ไม่โหลดทั้งหน้าใหม่
    const env = {
      applyReview(r, res, note) {
        r.reviewedAt = (res && (res.reviewedAt || res.reviewed_at)) || new Date().toISOString();
        r.reviewedNote = note || null;
        renderList();
        ui.notice(`บันทึกผลตรวจรายงาน #${r.id} แล้ว`, 'ok');
      },
      // สถานะอยู่ที่ตัวบัญชี → ทุกแถวของบัญชีเดียวกันที่โหลดมาเปลี่ยนพร้อมกัน
      applyAccount(r, res, active) {
        const isActive = res && typeof res.isActive === 'boolean' ? res.isActive : active;
        for (const x of state.rows) {
          if (x.reportedUserId !== r.reportedUserId) continue;
          x.reportedIsActive = isActive;
          if (res && res.publicName) x.reportedCurrentName = res.publicName;
        }
        renderList();
      },
    };

    renderHead();
    load();
    return { reload: load };
  }

  Admin.pages = Admin.pages || {};
  Admin.pages.reports = { mount };
})();
