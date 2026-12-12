// หน้า "คลังคำ" (T-2404) — รายการชุดเดียวที่โหมดแกะดำ (ผ่านคู่คำ) และโหมดใครคือใครใช้ร่วมกัน · API: /api/entities (ชื่อใน code คงเป็น entities)
// กติกาจาก API: ซ้ำ = ชนิดเดียวกัน + ชื่อ EN หรือ TH ตรงกัน → 409 · ลบ = คู่ที่ใช้คำนี้และแถวใน Heads Up ถูกลบตาม · ลบไม่ได้ถ้าคู่ถูกเล่นไปแล้ว → 409
(function () {
  'use strict';

  const Admin = (window.Admin = window.Admin || {});
  const { h, replace } = Admin.dom;
  const ui = Admin.ui;

  const PATH = '/api/entities';
  const STATUS = [{ value: 'true', label: 'เปิดใช้' }, { value: 'false', label: 'ปิดอยู่' }];
  const MAX = { name: 80, category: 60 };
  const TYPE_OPTIONS = ui.ENTITY_TYPES.map((t) => ({ value: t[0], label: t[1] }));

  const categoriesOf = (ctl) => ((ctl.meta() && ctl.meta().filters && ctl.meta().filters.category) || []).map((c) => c.value);
  // ระดับของคลังคำมาจาก GET /api/entities/meta (difficulties) — ไม่ฮาร์ดโค้ดสามค่า · meta ใช้ไม่ได้ = ใช้ค่าสำรองสองค่า
  const levelsOf = (ctl) => {
    const list = ctl.meta() && ctl.meta().filters && ctl.meta().filters.difficulty;
    return list && list.length ? list.map((o) => o.value) : ui.ENTITY_DIFFICULTIES_FALLBACK;
  };
  const DEFAULT_LEVEL = 'ยาก'; // ค่าตั้งต้นของ server (§2.16) — ใช้เมื่อมีในรายการระดับ

  // โหมดที่ใช้คลังคำ · โหมดที่ server บอกว่าปิด (modes[x] === false) แสดงเป็น "(… ปิดอยู่)" — ไม่ตัดออกจากข้อความโดยเดา
  const LIBRARY_MODES = [['blacksheep', 'แกะดำ'], ['whoami', 'ใครคือใคร'], ['headsup', 'Heads Up']];
  function usageText() {
    const open = LIBRARY_MODES.filter((m) => !Admin.summary.modeOff(m[0])).map((m) => m[1]);
    const closed = LIBRARY_MODES.filter((m) => Admin.summary.modeOff(m[0])).map((m) => m[1]);
    return `โหมด${open.join(' · ')}${closed.length ? ` (${closed.join(' · ')} ปิดอยู่)` : ''}`;
  }

  function toBody(e, isActive) {
    return { entityType: e.entity_type, nameEn: e.name_en, nameTh: e.name_th, category: e.category || '', difficulty: e.difficulty, isActive };
  }

  /* ---------- ฟอร์มเพิ่ม/แก้ไข ---------- */
  function openForm(ctl, e) {
    const edit = Boolean(e);
    const msgHost = h('div');
    const levels = levelsOf(ctl);
    const typef = ui.field('ประเภท', ui.select([{ value: '', label: 'เลือกประเภท' }].concat(TYPE_OPTIONS), edit ? e.entity_type : ''));
    const thf = ui.field('ชื่อไทย (ที่ผู้เล่นเห็น)', ui.textInput({ maxlength: MAX.name, value: edit ? e.name_th : '', placeholder: 'เช่น ลิโอเนล เมสซี' }));
    const enf = ui.field('ชื่ออังกฤษ', ui.textInput({ maxlength: MAX.name, value: edit ? e.name_en : '', placeholder: 'เช่น Lionel Messi' }));
    const catf = ui.categoryField(categoriesOf(ctl), edit ? e.category : '');
    const diff = ui.field('ระดับ', ui.select(ui.difficultyOptions(levels), edit ? e.difficulty : (levels.includes(DEFAULT_LEVEL) ? DEFAULT_LEVEL : levels[0])));
    const status = ui.field('สถานะ', ui.select(STATUS, edit ? String(e.is_active) : 'true'));

    function validate() {
      let first = null;
      const fail = (f, message) => { f.error(message); first = first || f.control; };
      [typef, thf, enf].forEach((f) => f.error(''));
      if (!typef.control.value) fail(typef, 'กรุณาเลือกประเภท');
      if (!thf.control.value.trim()) fail(thf, 'กรุณากรอกชื่อไทย');
      if (!enf.control.value.trim()) fail(enf, 'กรุณากรอกชื่ออังกฤษ');
      if (first) first.focus();
      return !first;
    }

    function body() {
      const b = {
        entityType: typef.control.value, nameTh: thf.control.value.trim(), nameEn: enf.control.value.trim(),
        category: catf.control.value.trim(), difficulty: diff.control.value,
      };
      if (edit) b.isActive = status.control.value === 'true';
      return b;
    }

    async function save(again) {
      replace(msgHost);
      if (!validate()) return;
      dlg.busy(true);
      try {
        if (edit) await Admin.api.put(`${PATH}/${e.id}`, body());
        else await Admin.api.post(PATH, body());
      } catch (err) {
        dlg.busy(false);
        if (err.kind === 'auth') return;
        // ซ้ำ (409): ข้อความ server บอกว่าซ้ำกับ #id ไหน
        replace(msgHost, ui.banner(err.kind === 'notfound' ? 'ไม่พบคำนี้แล้ว (อาจถูกลบไปแล้ว) — รีเฟรชรายการให้แล้ว' : err.message, 'bad'));
        if (err.kind === 'notfound') ctl.afterMutation('');
        return;
      }
      dlg.busy(false);
      if (again) {
        thf.control.value = '';
        enf.control.value = '';
        replace(msgHost, h('div', { class: 'okmsg', role: 'status' }, 'บันทึกแล้ว — เพิ่มคำถัดไปได้เลย (คงประเภท หมวด และระดับเดิมไว้)'));
        thf.control.focus();
        ctl.afterMutation('');
      } else {
        dlg.close();
        ctl.afterMutation(edit ? 'บันทึกการแก้ไขแล้ว' : 'เพิ่มคำเข้าคลังแล้ว');
      }
    }

    const dlg = ui.openDialog({
      title: edit ? 'แก้ไขคำในคลัง' : 'เพิ่มคำเข้าคลัง',
      body: [typef.el, h('div', { class: 'two' }, thf.el, enf.el), h('div', { class: 'two' }, catf.el, diff.el),
        edit && e.pair_count > 0 ? ui.banner(`อยู่ใน ${ui.fmt.num(e.pair_count)} คู่คำ การแก้ชื่อมีผลกับคู่เหล่านั้นด้วย`, '') : null,
        edit ? status.el : null, msgHost],
      actions: () => [ui.btn('ยกเลิก', { onClick: () => dlg.close() })].concat(edit ? [] : [ui.btn('บันทึกแล้วเพิ่มต่อ', { onClick: () => save(true) })]).concat([ui.btn('บันทึก', { kind: 'p', onClick: () => save(false) })]),
    });
    (edit ? thf : typef).control.focus();
  }

  /* ---------- ยืนยันลบ ---------- */
  function openDelete(ctl, e) {
    const msgHost = h('div');
    async function run(fn, done) {
      dlg.busy(true);
      replace(msgHost);
      try {
        await fn();
      } catch (err) {
        dlg.busy(false);
        if (err.kind === 'auth') return;
        if (err.kind === 'notfound') { dlg.close(); ctl.afterMutation('ไม่พบคำนี้แล้ว (อาจถูกลบไปก่อนหน้า) — รีเฟรชรายการให้แล้ว'); return; }
        // 409 = คู่ที่ใช้คำนี้เคยถูกเล่นแล้ว: ข้อความ server บอกให้ปิดใช้แทน และปุ่ม "ปิดใช้แทน" ยังกดได้
        replace(msgHost, ui.banner(err.message, 'bad'));
        return;
      }
      dlg.close();
      ctl.afterMutation(done);
    }
    const effects = [];
    if (e.pair_count > 0) effects.push(`คู่คำ ${ui.fmt.num(e.pair_count)} คู่ที่มีคำนี้จะถูกลบไปด้วย`);
    if (e.headsup_count > 0) effects.push(`รายการใน Heads Up ${ui.fmt.num(e.headsup_count)} รายการที่ใช้คำนี้จะถูกลบไปด้วย`);
    const dlg = ui.openDialog({
      kind: 'alert',
      title: `ลบ “${e.name_th}” ถาวร?`,
      body: [
        h('div', { class: 'sub' }, `ลบแล้วกู้คืนไม่ได้ มีผลกับ${usageText()}${effects.length ? ` · ${effects.join(' · ')}` : ''}`),
        h('div', { class: 'sub' }, 'ถ้าคู่ใดเคยถูกใช้ในเกมแล้ว server จะไม่ให้ลบ — ให้ปิดใช้แทน'),
        msgHost,
      ],
      actions: () => [
        ui.btn('ยกเลิก', { onClick: () => dlg.close() }),
        e.is_active ? ui.btn('ปิดใช้แทน', { onClick: () => run(() => Admin.api.put(`${PATH}/${e.id}`, toBody(e, false)), 'ปิดใช้คำนี้แล้ว') }) : null,
        ui.btn(effects.length ? 'ลบทั้งหมด' : 'ลบถาวร', { kind: 'd', onClick: () => run(() => Admin.api.del(`${PATH}/${e.id}`), 'ลบคำออกจากคลังแล้ว') }),
      ],
    });
  }

  /* ---------- เพิ่มหลายคำ ---------- */
  const typeFromText = (text) => {
    const t = ui.ENTITY_TYPES.find((x) => x[0] === text.toLowerCase() || x[1] === text);
    return t ? t[0] : '';
  };

  function parseLine(cells, levels) {
    if (cells.length < 3) return { error: 'ต้องมีอย่างน้อย 3 คอลัมน์ (ประเภท · ชื่ออังกฤษ · ชื่อไทย)' };
    if (cells.length > 5) return { error: 'คอลัมน์เกิน 5 ช่อง — ตรวจว่าวางถูกคอลัมน์ ข้อความมีแท็บปนอยู่หรือไม่' };
    const [typeText, nameEn, nameTh, category = '', difficulty = ''] = cells;
    const entityType = typeFromText(typeText);
    if (!entityType) return { error: `ไม่รู้จักประเภท “${typeText}” (ใช้ ${ui.ENTITY_TYPES.map((t) => t[1]).join(' · ')})` };
    if (!nameEn) return { error: 'ไม่มีชื่ออังกฤษ' };
    if (!nameTh) return { error: 'ไม่มีชื่อไทย' };
    if (nameEn.length > MAX.name || nameTh.length > MAX.name) return { error: `ชื่อยาวเกิน ${MAX.name} ตัวอักษร` };
    if (category.length > MAX.category) return { error: `หมวดยาวเกิน ${MAX.category} ตัวอักษร` };
    if (difficulty && !levels.includes(difficulty)) return { error: `ระดับต้องเป็น ${levels.join(' หรือ ')}` };
    return { item: { entityType, nameEn, nameTh, category, difficulty } };
  }

  function openBulkDialog(ctl) {
    const levels = levelsOf(ctl);
    Admin.openBulk({
      title: 'เพิ่มคำเข้าคลังหลายคำ',
      columnsHelp: 'ประเภท · ชื่ออังกฤษ · ชื่อไทย · หมวด · ระดับ — สองคอลัมน์หลังไม่ใส่ก็ได้',
      example: `นักเตะ\tBukayo Saka\tบูกาโย ซาก้า\tนักเตะยุคปัจจุบัน\t${levels[0]}`,
      path: `${PATH}/bulk`,
      unit: 'คำ',
      parseLine: (cells) => parseLine(cells, levels),
      describe: (item) => `${item.nameTh} · ${item.nameEn}`,
      onDone: (n) => ctl.afterMutation(`เพิ่มคำเข้าคลังแล้ว ${ui.fmt.num(n)} คำ`),
    });
  }

  /* ---------- หน้ารายการ ---------- */
  const page = Admin.createListPage({
    title: 'คลังคำ', noun: 'คำ', unit: 'คำ',
    path: PATH, listKey: 'entities',
    searchLabel: 'ค้นชื่อไทยหรืออังกฤษ',
    sidebarLabel: 'ประเภท', sidebarParam: 'entityType', sidebarAllLabel: 'ทุกประเภท',
    filters: [
      { param: 'category', allLabel: 'ทุกหมวด' },
      { param: 'difficulty', allLabel: 'ทุกระดับ' }, // ตัวเลือกมาจาก meta.difficulties (loadMeta)
      { param: 'active', allLabel: 'ทุกการใช้งาน', options: STATUS },
    ],
    async loadMeta() {
      const meta = await Admin.api.get(`${PATH}/meta`);
      const counts = Admin.summary.counts();
      const byType = counts ? counts.entityTypes : {};
      const types = (meta.entityTypes || ui.ENTITY_TYPES.map((t) => t[0])).filter((code) => !counts || byType[code] > 0);
      return {
        sidebar: types.map((code) => ({ value: code, label: ui.typeLabel(code), count: counts ? byType[code] || 0 : undefined })),
        allCount: counts ? counts.entities.total : undefined,
        filters: {
          category: (meta.categories || []).map((c) => ({ value: c.category, label: `${c.category} (${ui.fmt.num(c.count)})` })),
          difficulty: (meta.difficulties && meta.difficulties.length ? meta.difficulties : ui.ENTITY_DIFFICULTIES_FALLBACK).map((d) => ({ value: d, label: d })),
        },
      };
    },
    subtitle() {
      const c = Admin.summary.counts();
      return c ? `${ui.fmt.num(c.entities.total)} คำ · เปิดใช้ ${ui.fmt.num(c.entities.active)} · ใช้ใน${usageText()}` : '';
    },
    headerActions: (ctl) => [ui.btn('เพิ่มหลายคำ', { onClick: () => openBulkDialog(ctl) }), ui.btn('+ เพิ่มคำ', { kind: 'p', onClick: () => openForm(ctl, null) })],
    emptyState: (ctl) => ({
      title: 'ยังไม่มีคำในคลัง',
      text: Admin.summary.modeOff('whoami') ? 'เพิ่มคำก่อน แล้วจึงจับคู่ให้โหมดแกะดำได้' : 'เพิ่มคำก่อน แล้วจึงจับคู่ให้โหมดแกะดำได้ โหมดใครคือใครก็สุ่มจากคลังนี้',
      actions: [ui.btn('เพิ่มหลายคำ', { onClick: () => openBulkDialog(ctl) }), ui.btn('+ เพิ่มคำ', { kind: 'p', onClick: () => openForm(ctl, null) })],
    }),
    columns: [
      { head: 'ชื่อ', cell: (e) => [h('b', null, e.name_th), h('span', { class: 'ans' }, e.name_en)] },
      { head: 'ประเภท', cell: (e) => ui.typeLabel(e.entity_type) },
      { head: 'หมวด', cell: (e) => e.category || '—' },
      { head: 'ระดับ', cls: 'nw', cell: (e) => e.difficulty },
      {
        head: 'คู่คำ', cls: 'nw',
        cell: (e) => (e.pair_count > 0
          ? ui.link(`${ui.fmt.num(e.pair_count)} คู่`, () => Admin.go('pairs', { entityId: e.id, entityName: e.name_th }), '', `ดูคู่คำของ ${e.name_th}`)
          : h('span', { class: 'wmsg' }, 'ยังไม่จับคู่')),
      },
      { head: 'สถานะ', cell: (e) => h('span', { class: `flag${e.is_active ? ' on' : ''}` }, e.is_active ? 'เปิดใช้' : 'ปิดอยู่') },
    ],
    rowClass: (e) => (e.is_active ? '' : 'off'),
    rowActions: (e, ctl) => [
      ui.link('แก้ไข', () => openForm(ctl, e), '', `แก้ไขคำ ${e.name_th}`),
      ui.link('ลบ', () => openDelete(ctl, e), 'bad', `ลบคำ ${e.name_th}`),
    ],
  });

  Admin.pages = Admin.pages || {};
  Admin.pages.entities = page;
})();
