// หน้า "ทายคำถาม" (T-2404) — จัดการคำถามของโหมดทายคำถาม · API: /api/quiz-questions (ดู admin-api-contract §5)
// กติกาจาก API: ซ้ำ = คำถามตรงกัน (ไม่สนตัวพิมพ์/ช่องว่างหัวท้าย) → 409 · PUT ไม่ส่ง isActive = คงเดิม · DELETE id ที่ไม่มี → 404
(function () {
  'use strict';

  const Admin = (window.Admin = window.Admin || {});
  const { h, replace } = Admin.dom;
  const ui = Admin.ui;

  const PATH = '/api/quiz-questions';
  const LETTERS = ['a', 'b', 'c', 'd'];
  const STATUS = [{ value: 'true', label: 'เปิดใช้' }, { value: 'false', label: 'ปิดอยู่' }];
  const MAX = { question: 200, choice: 100, category: 60 };

  const choiceOf = (q, letter) => q[`choice_${letter}`];
  const categoriesOf = (ctl) => ((ctl.meta() && ctl.meta().sidebar) || []).map((c) => c.label);

  function toBody(q, isActive) {
    return {
      questionTh: q.question_th, choiceA: q.choice_a, choiceB: q.choice_b, choiceC: q.choice_c, choiceD: q.choice_d,
      correctChoice: q.correct_choice, category: q.category || '', difficulty: q.difficulty, isActive,
    };
  }

  /* ---------- ฟอร์มเพิ่ม/แก้ไข ---------- */
  function openForm(ctl, q) {
    const edit = Boolean(q);
    const msgHost = h('div');
    const qf = ui.field('คำถาม', ui.textArea({ maxlength: MAX.question, value: edit ? q.question_th : '', placeholder: 'พิมพ์คำถาม' }));
    const choiceFields = LETTERS.map((l) => {
      const f = ui.field(`ตัวเลือก ${l.toUpperCase()}`, ui.textInput({ maxlength: MAX.choice, value: edit ? choiceOf(q, l) : '', placeholder: `ตัวเลือก ${l.toUpperCase()}` }));
      f.el.firstChild.classList.add('sr');
      return f;
    });
    const radios = LETTERS.map((l) => h('input', { type: 'radio', name: 'correct', value: l, 'aria-label': `เฉลยคือข้อ ${l.toUpperCase()}`, checked: edit && q.correct_choice === l }));
    const correctErr = h('div', { class: 'emsg', role: 'alert', hidden: true });
    const choiceRows = LETTERS.map((l, i) => h('div', { class: 'choice' }, h('label', { class: 'k' }, radios[i], l.toUpperCase()), choiceFields[i].el));
    const catf = ui.categoryField(categoriesOf(ctl), edit ? q.category : '');
    const diff = ui.field('ระดับ', ui.select(ui.difficultyOptions(ui.QUIZ_DIFFICULTIES), edit ? q.difficulty : 'กลาง'));
    const status = ui.field('สถานะ', ui.select(STATUS, edit ? String(q.is_active) : 'true'));

    const correct = () => (radios.find((r) => r.checked) || {}).value || '';

    function validate() {
      let first = null;
      const fail = (f, message) => { f.error(message); first = first || f.control; };
      qf.error(''); choiceFields.forEach((f) => f.error('')); correctErr.hidden = true;
      if (!qf.control.value.trim()) fail(qf, 'กรุณาพิมพ์คำถาม');
      choiceFields.forEach((f, i) => { if (!f.control.value.trim()) fail(f, `กรุณากรอกตัวเลือก ${LETTERS[i].toUpperCase()}`); });
      if (!correct()) {
        correctErr.hidden = false;
        correctErr.textContent = 'กรุณาเลือกข้อที่ถูก (กดตัวอักษรหน้าช่อง) — ระบบไม่เลือก A ให้อัตโนมัติ';
        first = first || radios[0];
      }
      if (first) first.focus();
      return !first;
    }

    function body() {
      const b = {
        questionTh: qf.control.value.trim(),
        choiceA: choiceFields[0].control.value.trim(), choiceB: choiceFields[1].control.value.trim(),
        choiceC: choiceFields[2].control.value.trim(), choiceD: choiceFields[3].control.value.trim(),
        correctChoice: correct(), category: catf.control.value.trim(), difficulty: diff.control.value,
      };
      if (edit) b.isActive = status.control.value === 'true';
      return b;
    }

    async function save(again) {
      replace(msgHost);
      if (!validate()) return;
      dlg.busy(true);
      try {
        if (edit) await Admin.api.put(`${PATH}/${q.id}`, body());
        else await Admin.api.post(PATH, body());
      } catch (err) {
        dlg.busy(false);
        if (err.kind === 'auth') return;
        if (err.kind === 'conflict') qf.error(err.message); // ซ้ำ: server บอก #id ของข้อที่ซ้ำมาในข้อความ
        else replace(msgHost, ui.banner(err.kind === 'notfound' ? 'ไม่พบคำถามนี้แล้ว (อาจถูกลบไปแล้ว) — รีเฟรชรายการให้แล้ว' : err.message, 'bad'));
        if (err.kind === 'notfound') ctl.afterMutation('');
        if (err.kind === 'conflict') qf.control.focus();
        return;
      }
      dlg.busy(false);
      if (again) {
        qf.control.value = '';
        choiceFields.forEach((f) => { f.control.value = ''; });
        radios.forEach((r) => { r.checked = false; });
        replace(msgHost, h('div', { class: 'okmsg', role: 'status' }, 'บันทึกแล้ว — เพิ่มข้อถัดไปได้เลย (คงหมวดและระดับเดิมไว้)'));
        qf.control.focus();
        ctl.afterMutation('');
      } else {
        dlg.close();
        ctl.afterMutation(edit ? 'บันทึกการแก้ไขแล้ว' : 'เพิ่มคำถามแล้ว');
      }
    }

    const dlg = ui.openDialog({
      title: edit ? `แก้ไขคำถาม #${q.id}` : 'เพิ่มคำถาม',
      body: [qf.el, h('div', { class: 'sub' }, 'กดตัวอักษรหน้าช่องเพื่อเลือกข้อที่ถูก · เกมสลับตำแหน่งตัวเลือกให้เอง อย่าเขียนตัวเลือกที่อ้างถึงตำแหน่ง เช่น "ถูกทุกข้อ"'), choiceRows, correctErr,
        h('div', { class: 'two' }, catf.el, diff.el), edit ? status.el : null, msgHost],
      actions: () => [ui.btn('ยกเลิก', { onClick: () => dlg.close() })].concat(edit ? [] : [ui.btn('บันทึกแล้วเพิ่มต่อ', { onClick: () => save(true) })]).concat([ui.btn('บันทึก', { kind: 'p', onClick: () => save(false) })]),
    });
    qf.control.focus();
  }

  /* ---------- ยืนยันลบ ---------- */
  function openDelete(ctl, q) {
    const msgHost = h('div');
    async function run(fn, done) {
      dlg.busy(true);
      replace(msgHost);
      try {
        await fn();
      } catch (err) {
        dlg.busy(false);
        if (err.kind === 'auth') return;
        if (err.kind === 'notfound') { dlg.close(); ctl.afterMutation('ไม่พบคำถามนี้แล้ว (อาจถูกลบไปก่อนหน้า) — รีเฟรชรายการให้แล้ว'); return; }
        replace(msgHost, ui.banner(err.message, 'bad'));
        return;
      }
      dlg.close();
      ctl.afterMutation(done);
    }
    const dlg = ui.openDialog({
      kind: 'alert',
      title: 'ลบคำถามนี้ถาวร?',
      body: [h('div', { class: 'sub' }, `“${q.question_th}” ลบแล้วกู้คืนไม่ได้ ถ้าแค่ไม่อยากให้ออกในเกม ให้ปิดใช้แทน`), msgHost],
      actions: () => [
        ui.btn('ยกเลิก', { onClick: () => dlg.close() }),
        q.is_active ? ui.btn('ปิดใช้แทน', { onClick: () => run(() => Admin.api.put(`${PATH}/${q.id}`, toBody(q, false)), 'ปิดใช้คำถามแล้ว') }) : null,
        ui.btn('ลบถาวร', { kind: 'd', onClick: () => run(() => Admin.api.del(`${PATH}/${q.id}`), 'ลบคำถามแล้ว') }),
      ],
    });
  }

  /* ---------- เพิ่มหลายข้อ ---------- */
  function parseLine(cells) {
    if (cells.length < 6) return { error: 'ต้องมีอย่างน้อย 6 คอลัมน์ (คำถาม · A · B · C · D · เฉลย)' };
    if (cells.length > 8) return { error: 'คอลัมน์เกิน 8 ช่อง — ตรวจว่าวางถูกคอลัมน์ ข้อความมีแท็บปนอยู่หรือไม่' };
    const [questionTh, choiceA, choiceB, choiceC, choiceD, correct, category = '', difficulty = ''] = cells;
    if (!questionTh || !choiceA || !choiceB || !choiceC || !choiceD) return { error: 'กรุณากรอกคำถามและตัวเลือกให้ครบทั้ง 4 ข้อ' };
    if (questionTh.length > MAX.question) return { error: `คำถามยาวเกิน ${MAX.question} ตัวอักษร` };
    if ([choiceA, choiceB, choiceC, choiceD].some((c) => c.length > MAX.choice)) return { error: `ตัวเลือกยาวเกิน ${MAX.choice} ตัวอักษร` };
    if (category.length > MAX.category) return { error: `หมวดยาวเกิน ${MAX.category} ตัวอักษร` };
    if (!LETTERS.includes(correct.toLowerCase())) return { error: 'เฉลยต้องเป็น a, b, c หรือ d' };
    if (difficulty && !ui.QUIZ_DIFFICULTIES.includes(difficulty)) return { error: 'ระดับต้องเป็น ง่าย กลาง หรือ ยาก' };
    return { item: { questionTh, choiceA, choiceB, choiceC, choiceD, correctChoice: correct.toLowerCase(), category, difficulty } };
  }

  function openBulkDialog(ctl) {
    Admin.openBulk({
      title: 'เพิ่มคำถามหลายข้อ',
      columnsHelp: 'คำถาม · A · B · C · D · เฉลย (a–d) · หมวด · ระดับ — สองคอลัมน์หลังไม่ใส่ก็ได้',
      example: 'ใครคือเจ้าภาพบอลโลก 2018?\tรัสเซีย\tกาตาร์\tบราซิล\tเยอรมนี\ta\tฟุตบอลโลก\tง่าย',
      path: `${PATH}/bulk`,
      unit: 'ข้อ',
      parseLine,
      describe: (item) => item.questionTh,
      onDone: (n) => ctl.afterMutation(`เพิ่มคำถามแล้ว ${ui.fmt.num(n)} ข้อ`),
    });
  }

  /* ---------- หน้ารายการ ---------- */
  const page = Admin.createListPage({
    title: 'ทายคำถาม', noun: 'คำถาม', unit: 'ข้อ',
    path: PATH, listKey: 'questions',
    searchLabel: 'ค้นในคำถามและตัวเลือก',
    sidebarLabel: 'หมวด', sidebarParam: 'category', sidebarAllLabel: 'ทุกหมวด',
    filters: [
      { param: 'difficulty', allLabel: 'ทุกระดับ', options: ui.QUIZ_DIFFICULTIES.map((d) => ({ value: d, label: d })) },
      { param: 'active', allLabel: 'ทุกสถานะ', options: STATUS },
    ],
    async loadMeta() {
      const meta = await Admin.api.get(`${PATH}/meta`);
      const counts = Admin.summary.counts();
      return { sidebar: (meta.categories || []).map((c) => ({ value: c.category, label: c.category, count: c.count })), allCount: counts ? counts.quiz.total : undefined, filters: {} };
    },
    subtitle() {
      const c = Admin.summary.counts();
      return c ? `${ui.fmt.num(c.quiz.total)} ข้อ · เปิดใช้ ${ui.fmt.num(c.quiz.active)} · เกมละ 8 ข้อ` : '';
    },
    headerActions: (ctl) => [ui.btn('เพิ่มหลายข้อ', { onClick: () => openBulkDialog(ctl) }), ui.btn('+ เพิ่มคำถาม', { kind: 'p', onClick: () => openForm(ctl, null) })],
    emptyState: (ctl) => ({
      title: 'ยังไม่มีคำถาม',
      text: 'โหมดทายคำถามจะเริ่มเกมไม่ได้จนกว่าจะมีอย่างน้อย 1 ข้อ (เกมเต็มใช้ 8 ข้อ)',
      actions: [ui.btn('เพิ่มหลายข้อ', { onClick: () => openBulkDialog(ctl) }), ui.btn('+ เพิ่มคำถาม', { kind: 'p', onClick: () => openForm(ctl, null) })],
    }),
    columns: [
      { head: 'คำถาม / เฉลย', cell: (q) => [q.question_th, h('span', { class: 'ans' }, 'เฉลย ', h('b', null, String(q.correct_choice).toUpperCase()), ` · ${choiceOf(q, q.correct_choice) || ''}`)] },
      { head: 'หมวด', cell: (q) => q.category || '—' },
      { head: 'ระดับ', cls: 'nw', cell: (q) => q.difficulty },
      { head: 'สถานะ', cell: (q) => h('span', { class: `flag${q.is_active ? ' on' : ''}` }, q.is_active ? 'เปิดใช้' : 'ปิดอยู่') },
    ],
    rowClass: (q) => (q.is_active ? '' : 'off'),
    rowActions: (q, ctl) => [
      ui.link('แก้ไข', () => openForm(ctl, q), '', `แก้ไขคำถาม #${q.id}`),
      ui.link('ลบ', () => openDelete(ctl, q), 'bad', `ลบคำถาม #${q.id}`),
    ],
  });

  Admin.pages = Admin.pages || {};
  Admin.pages.quiz = page;
})();
