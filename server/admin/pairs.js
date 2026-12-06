// หน้า "แกะดำ · คู่คำ" (T-2404) — จับคู่คำจากคลังคำให้โหมดแกะดำ · API: /api/entity-pairs (ดู admin-api-contract §4)
// กติกาจาก API: คู่ซ้ำ (สลับข้างก็ซ้ำ) → 409 · คู่ที่เคยถูกเล่นแล้ว (has_rounds) ลบไม่ได้ → 409 ปิดใช้แทน · ไม่มี bulk ของคู่ (จึงไม่มีปุ่ม "จับหลายคู่")
// ระดับของคู่ "ไม่ได้เก็บ" — คำนวณ: ยากถ้าคำฝั่งใดฝั่งหนึ่งยาก ไม่งั้นง่าย (กติกาเดียวกับ findRandomPair โหมด hard)
// API ยังไม่มีตัวกรองระดับของคู่ → เมื่อกรองระดับ หน้านี้ดึงทั้งหมดแล้วกรองและแบ่งหน้าเอง (ดู fetchPairs)
(function () {
  'use strict';

  const Admin = (window.Admin = window.Admin || {});
  const { h, replace } = Admin.dom;
  const ui = Admin.ui;

  const PATH = '/api/entity-pairs';
  const STATUS = [{ value: 'true', label: 'เปิดใช้' }, { value: 'false', label: 'ปิดอยู่' }];
  const PAIR_LEVELS = ['ง่าย', 'ยาก'];
  const SEARCH_DELAY_MS = 250;

  const levelOf = (p) => ui.pairDifficulty(p.entity_a_difficulty, p.entity_b_difficulty);
  const playable = (p) => p.is_active && p.entity_a_is_active && p.entity_b_is_active;

  async function fetchPairs(state) {
    const base = { q: state.q, category: state.filters.category, entityType: state.filters.entityType, active: state.filters.active, entityId: state.extra.entityId };
    if (!state.filters.difficulty) {
      const res = await Admin.api.get(PATH, Object.assign(base, { limit: ui.PAGE_SIZE, offset: state.offset }));
      return { items: res.entityPairs || [], total: Number(res.total) || 0 };
    }
    const res = await Admin.api.get(PATH, base); // ไม่ส่ง limit = ได้ทั้งหมด
    const all = (res.entityPairs || []).filter((p) => levelOf(p) === state.filters.difficulty);
    return { items: all.slice(state.offset, state.offset + ui.PAGE_SIZE), total: all.length };
  }

  /* ---------- ตัวเลือกคำ (ค้นแล้วเลือกจากรายการ) ---------- */
  function picker(label, onChange) {
    let chosen = null;
    let timer = null;
    let seq = 0;
    const input = ui.textInput({ placeholder: 'พิมพ์ชื่อไทยหรืออังกฤษเพื่อค้น', maxlength: 100 });
    const f = ui.field(label, input);
    const list = h('div', { class: 'picker-list', hidden: true });
    const info = h('div', { class: 'sub', role: 'status' });
    const picked = h('div', { class: 'picked', hidden: true });

    function choose(e) {
      chosen = e;
      replace(picked, h('span', null, h('b', null, e.name_th), ` · ${ui.typeLabel(e.entity_type)} · ระดับ${e.difficulty}${e.is_active ? '' : ' · ปิดอยู่'}`),
        ui.link('เปลี่ยน', () => { chosen = null; picked.hidden = true; f.el.hidden = false; list.hidden = true; replace(info); onChange(); input.focus(); }));
      picked.hidden = false;
      f.el.hidden = true;
      list.hidden = true;
      replace(info, e.pair_count > 0 ? `${e.name_th} อยู่ในคู่คำแล้ว ${ui.fmt.num(e.pair_count)} คู่` : '');
      onChange();
    }

    async function search() {
      const q = input.value.trim();
      const mine = ++seq;
      if (!q) { list.hidden = true; replace(info); return; }
      replace(info, 'กำลังค้น…');
      try {
        const res = await Admin.api.get('/api/entities', { q, limit: 8 });
        if (mine !== seq) return;
        const found = res.entities || [];
        replace(info, found.length ? `พบ ${ui.fmt.num(res.total)} คำ${res.total > found.length ? ` แสดง ${found.length} คำแรก พิมพ์เพิ่มเพื่อให้แคบลง` : ''}` : 'ไม่พบคำที่ตรง — เพิ่มคำใน “คลังคำ” ก่อน');
        replace(list, found.map((e) => h('button', { type: 'button', on: { click: () => choose(e) } },
          h('span', null, `${e.name_th} · ${e.name_en}`), h('small', null, `${ui.typeLabel(e.entity_type)} · ${e.difficulty}${e.is_active ? '' : ' · ปิดอยู่'}`))));
        list.hidden = found.length === 0;
      } catch (err) {
        if (mine !== seq || err.kind === 'auth') return;
        list.hidden = true;
        replace(info, h('span', { class: 'emsg' }, err.message));
      }
    }
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, SEARCH_DELAY_MS); });

    return { el: h('div', { class: 'fld' }, f.el, picked, info, list), get chosen() { return chosen; }, error: (m) => f.error(m), focus: () => input.focus() };
  }

  /* ---------- จับคู่ ---------- */
  function openAdd(ctl) {
    const msgHost = h('div');
    const levelHost = h('div');
    const a = picker('คำ A', refreshLevel);
    const b = picker('คำ B', refreshLevel);

    function refreshLevel() {
      replace(msgHost);
      if (!a.chosen || !b.chosen) return replace(levelHost);
      const level = ui.pairDifficulty(a.chosen.difficulty, b.chosen.difficulty);
      const closed = [a.chosen, b.chosen].filter((e) => !e.is_active).map((e) => `“${e.name_th}”`);
      return replace(levelHost,
        h('div', { class: 'ban info' }, h('span', null, 'ระดับของคู่นี้: ', h('b', null, level), ' — คิดจากระดับของคำทั้งสอง (ยากถ้ามีคำใดคำหนึ่งยาก ไม่งั้นง่าย)')),
        closed.length ? h('div', { class: 'wmsg' }, `${closed.join(' และ ')} ปิดอยู่ คู่นี้จะยังไม่ถูกสุ่มจนกว่าจะเปิดใช้คำนั้น`) : null);
    }

    async function save() {
      replace(msgHost);
      a.error(''); b.error('');
      if (!a.chosen) { a.error('กรุณาเลือกคำ A'); a.focus(); return; }
      if (!b.chosen) { b.error('กรุณาเลือกคำ B'); b.focus(); return; }
      if (a.chosen.id === b.chosen.id) { replace(msgHost, h('div', { class: 'emsg', role: 'alert' }, 'กรุณาเลือกคำสองคำที่ไม่ซ้ำกัน')); return; }
      dlg.busy(true);
      try {
        await Admin.api.post(PATH, { entityAId: a.chosen.id, entityBId: b.chosen.id });
      } catch (err) {
        dlg.busy(false);
        if (err.kind === 'auth') return;
        replace(msgHost, h('div', { class: 'emsg', role: 'alert' }, `✕ ${err.message}`)); // 409 คู่ซ้ำ · 400 คำถูกลบไปแล้ว
        return;
      }
      dlg.busy(false);
      dlg.close();
      ctl.afterMutation('จับคู่แล้ว');
    }

    const dlg = ui.openDialog({
      title: 'จับคู่คำ',
      body: [h('div', { class: 'sub' }, 'พิมพ์เพื่อค้น แล้วเลือกจากรายการ · คำหนึ่งอยู่ได้หลายคู่'), a.el, b.el, levelHost,
        h('div', { class: 'sub' }, 'ระบบเรียงคู่ตามลำดับที่คำถูกเพิ่มเข้าคลัง คำ A ในรายการจึงอาจสลับกับที่เลือกตรงนี้ · หมวดของคู่ใช้หมวดของคำ A'), msgHost],
      actions: () => [ui.btn('ยกเลิก', { onClick: () => dlg.close() }), ui.btn('จับคู่', { kind: 'p', onClick: save })],
    });
    a.focus();
  }

  /* ---------- เปิด/ปิดใช้ · ลบ ---------- */
  async function setActive(ctl, p, isActive) {
    try {
      await Admin.api.put(`${PATH}/${p.id}`, { isActive });
      ctl.afterMutation(isActive ? 'เปิดใช้คู่แล้ว' : 'ปิดใช้คู่แล้ว');
    } catch (err) {
      if (err.kind === 'auth') return;
      if (err.kind === 'notfound') { ctl.afterMutation('ไม่พบคู่นี้แล้ว (อาจถูกลบไปก่อนหน้า) — รีเฟรชรายการให้แล้ว'); return; }
      ui.notice(err.message, 'bad');
    }
  }

  function openDelete(ctl, p) {
    const msgHost = h('div');
    const names = `“${p.entity_a_name_th}” กับ “${p.entity_b_name_th}”`;
    let dlg;
    const refusal = 'คู่ที่เคยถูกใช้ในเกมแล้วลบไม่ได้ เพราะประวัติรอบยังอ้างถึง — ปิดใช้แทนได้ คู่จะไม่ถูกสุ่มอีก';
    const disable = () => ui.btn('ปิดใช้แทน', {
      onClick: async () => {
        dlg.busy(true);
        try {
          await Admin.api.put(`${PATH}/${p.id}`, { isActive: false });
        } catch (err) {
          dlg.busy(false);
          if (err.kind !== 'auth') replace(msgHost, ui.banner(err.message, 'bad'));
          return;
        }
        dlg.close();
        ctl.afterMutation('ปิดใช้คู่แล้ว');
      },
    });

    async function remove() {
      dlg.busy(true);
      replace(msgHost);
      try {
        await Admin.api.del(`${PATH}/${p.id}`);
      } catch (err) {
        dlg.busy(false);
        if (err.kind === 'auth') return;
        if (err.kind === 'notfound') { dlg.close(); ctl.afterMutation('ไม่พบคู่นี้แล้ว (อาจถูกลบไปก่อนหน้า) — รีเฟรชรายการให้แล้ว'); return; }
        replace(msgHost, ui.banner(err.kind === 'conflict' ? `ลบไม่ได้: ${err.message}` : err.message, 'bad'));
        return;
      }
      dlg.close();
      ctl.afterMutation('ลบคู่แล้ว');
    }

    if (p.has_rounds) {
      dlg = ui.openDialog({
        kind: 'alert', title: 'ลบคู่นี้ไม่ได้',
        body: [h('div', { class: 'sub' }, `${names} — ${refusal}`), msgHost],
        actions: () => [ui.btn('เข้าใจแล้ว', { onClick: () => dlg.close() }), p.is_active ? disable() : null],
      });
      return;
    }
    dlg = ui.openDialog({
      kind: 'alert', title: 'ลบคู่นี้?',
      body: [h('div', { class: 'sub' }, `${names} จะไม่ถูกสุ่มอีก ตัวคำทั้งสองยังอยู่ในคลังคำ`), msgHost],
      actions: () => [ui.btn('ยกเลิก', { onClick: () => dlg.close() }), ui.btn('ลบคู่', { kind: 'd', onClick: remove })],
    });
  }

  /* ---------- หน้ารายการ ---------- */
  function statusCell(p) {
    if (!p.is_active) return h('span', { class: 'flag' }, 'ปิดอยู่');
    const closed = [!p.entity_a_is_active ? 'คำ A' : null, !p.entity_b_is_active ? 'คำ B' : null].filter(Boolean);
    if (closed.length) return [h('span', { class: 'flag warn' }, 'ยังไม่เล่นได้'), h('span', { class: 'ans' }, `${closed.join(' และ ')} ปิดอยู่`)];
    return [h('span', { class: 'flag on' }, 'เล่นได้'), p.has_rounds ? h('span', { class: 'ans' }, 'เคยถูกเล่นแล้ว') : null];
  }

  const page = Admin.createListPage({
    title: 'แกะดำ · คู่คำ', noun: 'คู่คำ', unit: 'คู่',
    path: PATH, listKey: 'entityPairs',
    searchLabel: 'ค้นชื่อไทยหรืออังกฤษ',
    sidebarLabel: 'หมวด (ของคำ A)', sidebarParam: 'category', sidebarAllLabel: 'ทุกหมวด',
    filters: [
      { param: 'entityType', allLabel: 'ทุกประเภท', options: ui.ENTITY_TYPES.map((t) => ({ value: t[0], label: t[1] })) },
      { param: 'difficulty', allLabel: 'ทุกระดับ', options: PAIR_LEVELS.map((d) => ({ value: d, label: d })) },
      { param: 'active', allLabel: 'ทุกสถานะ', options: STATUS },
    ],
    fetch: fetchPairs,
    initial: (params) => ({ filters: {}, extra: params.entityId ? { entityId: params.entityId, entityName: params.entityName } : {} }),
    hasExtraFilter: (state) => Boolean(state.extra.entityId),
    clearExtra: (state) => { state.extra = {}; },
    extra: (ctl) => {
      const x = ctl.state.extra;
      if (!x.entityId) return null;
      return h('div', { class: 'chip' }, h('span', null, `เฉพาะคู่ที่มีคำ “${x.entityName || `#${x.entityId}`}”`),
        ui.link('ล้าง', () => { ctl.state.extra = {}; ctl.state.offset = 0; ctl.rerender(); ctl.reload(); }));
    },
    async loadMeta() {
      const s = await Admin.summary.refresh().catch(() => Admin.summary.data);
      const byCategory = new Map();
      for (const r of (s && s.blacksheep) || []) {
        if (r.category) byCategory.set(r.category, (byCategory.get(r.category) || 0) + r.total);
      }
      const counts = Admin.summary.counts();
      return {
        sidebar: [...byCategory.entries()].sort((x, y) => x[0].localeCompare(y[0], 'th')).map(([category, count]) => ({ value: category, label: category, count })),
        allCount: counts ? counts.pairs.total : undefined,
        filters: {},
      };
    },
    subtitle() {
      const c = Admin.summary.counts();
      return c ? `${ui.fmt.num(c.pairs.total)} คู่ · เล่นได้ ${ui.fmt.num(c.pairs.playable)} · คำหนึ่งอยู่ได้หลายคู่` : '';
    },
    headerActions: (ctl) => [ui.btn('+ จับคู่', { kind: 'p', onClick: () => openAdd(ctl) })],
    emptyState: (ctl) => ({
      title: 'ยังไม่มีคู่คำ',
      text: 'โหมดแกะดำจะเริ่มเกมไม่ได้ ต้องมีคำในคลังอย่างน้อย 2 คำก่อนจึงจับคู่ได้',
      actions: [ui.btn('ไปที่คลังคำ', { onClick: () => Admin.go('entities') }), ui.btn('+ จับคู่', { kind: 'p', onClick: () => openAdd(ctl) })],
    }),
    columns: [
      { head: 'คำ A', cell: (p) => [h('b', null, p.entity_a_name_th), h('span', { class: 'ans' }, p.entity_a_name_en)] },
      { head: 'คำ B', cell: (p) => [h('b', null, p.entity_b_name_th), h('span', { class: 'ans' }, p.entity_b_name_en)] },
      { head: 'หมวด', cell: (p) => p.category || '—' },
      { head: 'ระดับ', cls: 'nw', cell: levelOf },
      { head: 'สถานะ', cell: statusCell },
    ],
    rowClass: (p) => (playable(p) ? '' : 'off'),
    rowActions: (p, ctl) => [
      ui.link(p.is_active ? 'ปิดใช้' : 'เปิดใช้', () => setActive(ctl, p, !p.is_active), '', `${p.is_active ? 'ปิดใช้' : 'เปิดใช้'}คู่ ${p.entity_a_name_th} กับ ${p.entity_b_name_th}`),
      ui.link('ลบคู่', () => openDelete(ctl, p), 'bad', `ลบคู่ ${p.entity_a_name_th} กับ ${p.entity_b_name_th}`),
    ],
  });

  Admin.pages = Admin.pages || {};
  Admin.pages.pairs = page;
  Admin.pairsPlayable = playable;
  Admin.pairLevel = levelOf;
})();
