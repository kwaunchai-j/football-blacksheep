// หน้ารายการเนื้อหาแบบมาตรฐาน (ทายคำถาม · คู่คำ · คลังคำ): หมวด/ประเภทด้านข้าง · ค้นหา · ตัวกรอง · ตาราง · แบ่งหน้า
// และสถานะจริงครบ: กำลังโหลด · ผิดพลาด (ลองใหม่) · ว่างทั้งหมด · ค้นไม่เจอ
// แต่ละหน้า (quiz.js · pairs.js · entities.js) ส่ง config มา — ไฟล์นี้ไม่รู้จักกติกาของเนื้อหาใดเลย
(function () {
  'use strict';

  const Admin = (window.Admin = window.Admin || {});
  const { h, replace } = Admin.dom;
  const ui = Admin.ui;

  const SEARCH_DELAY_MS = 300;

  /*
   cfg: {
     title, unit,                               หัวหน้า · หน่วยนับ ('ข้อ' · 'คู่' · 'คำ')
     path, listKey,                             GET list → { [listKey]: [...], total }
     searchLabel,
     loadMeta(): { sidebar: [{value,label,count}], allCount, filters: { [param]: [{value,label}] } }
     sidebarLabel, sidebarParam,                ตัวกรองที่ผูกกับรายการด้านข้าง
     filters: [{ param, allLabel, options | fromMeta:true }]
     columns: [{ head, cls, cell(row) }]
     rowClass(row), rowActions(row, ctl), headerActions(ctl), subtitle(ctl),
     emptyState(ctl) → { title, text, actions },
     fetch(state) → { items, total }            ไม่ใส่ = GET ตรงๆ
     extra(ctl) → Node | null                   แถบเพิ่มเติมเหนือตาราง (เช่น "เฉพาะคู่ที่มีคำ …")
     initial(params) → { filters, extra }       ค่าเริ่มต้นจากการนำทางข้ามหน้า
   }
  */
  function createListPage(cfg) {
    return {
      mount(container, params) {
        const init = cfg.initial ? cfg.initial(params || {}) : {};
        const state = { q: '', filters: Object.assign({}, init.filters), offset: 0, status: 'loading', items: [], total: 0, error: null, meta: null, seq: 0, extra: init.extra || {} };

        const headEl = h('div', { class: 'head' });
        const extraEl = h('div');
        const catsEl = h('div', { class: 'cats' });
        const catSelHost = h('div', { class: 'catsel' });
        const toolsEl = h('div', { class: 'tools' });
        const listEl = h('div');
        const splitEl = h('div', { class: 'split' }, catsEl, h('div', { class: 'main-col' }, catSelHost, toolsEl, listEl));
        const emptyEl = h('div');
        replace(container, headEl, extraEl, splitEl, emptyEl);

        let searchTimer = null;
        const searchInput = ui.textInput({ class: 'in q', type: 'search', placeholder: cfg.searchLabel, 'aria-label': cfg.searchLabel, maxlength: 100 });
        searchInput.addEventListener('input', () => {
          clearTimeout(searchTimer);
          searchTimer = setTimeout(() => {
            state.q = searchInput.value.trim();
            state.offset = 0;
            load();
          }, SEARCH_DELAY_MS);
        });
        let selects = [];

        const hasFilters = () => Boolean(state.q || Object.values(state.filters).some(Boolean) || (cfg.hasExtraFilter && cfg.hasExtraFilter(state)));

        const ctl = {
          state,
          reload: () => load(),
          setFilter(param, value) {
            state.filters[param] = value || undefined;
            state.offset = 0;
            renderSidebar();
            renderTools();
            load();
          },
          clearAll() {
            state.q = '';
            searchInput.value = '';
            state.filters = {};
            if (cfg.clearExtra) cfg.clearExtra(state);
            state.offset = 0;
            renderSidebar();
            renderTools();
            renderExtra();
            load();
          },
          // เรียกหลังเพิ่ม/แก้/ลบสำเร็จ: ข้อความผล · รีโหลดรายการ + หมวด + ตัวเลขในเมนู
          async afterMutation(message) {
            ui.notice(message, 'ok');
            Admin.summary.refresh().then(renderHead, () => {});
            loadMeta();
            await load();
          },
          meta: () => state.meta,
          rerender: () => { renderHead(); renderExtra(); renderList(); },
        };

        function renderHead() {
          replace(headEl,
            h('div', null, h('h1', null, cfg.title), h('div', { class: 'sub' }, cfg.subtitle ? cfg.subtitle(ctl) : '')),
            h('div', { class: 'acts' }, cfg.headerActions ? cfg.headerActions(ctl) : []));
        }
        function renderExtra() {
          replace(extraEl, cfg.extra ? cfg.extra(ctl) : null);
        }

        function renderSidebar() {
          const items = (state.meta && state.meta.sidebar) || [];
          const current = state.filters[cfg.sidebarParam] || '';
          const all = { value: '', label: cfg.sidebarAllLabel, count: state.meta ? state.meta.allCount : undefined };
          const entries = [all].concat(items);
          const countText = (e) => (e.count === undefined || e.count === null ? '' : ui.fmt.num(e.count));
          replace(catsEl,
            h('h2', null, cfg.sidebarLabel),
            entries.map((e) => h('button', { type: 'button', 'aria-pressed': String(e.value === current), on: { click: () => ctl.setFilter(cfg.sidebarParam, e.value) } }, h('span', null, e.label), h('em', null, countText(e)))));
          const sel = ui.select(entries.map((e) => ({ value: e.value, label: countText(e) ? `${e.label} (${countText(e)})` : e.label })), current, { 'aria-label': cfg.sidebarLabel });
          sel.addEventListener('change', () => ctl.setFilter(cfg.sidebarParam, sel.value));
          replace(catSelHost, h('div', { class: 'fld' }, h('label', { for: 'catsel-control' }, cfg.sidebarLabel), Object.assign(sel, { id: 'catsel-control' })));
        }

        function renderTools() {
          for (const s of selects) s.remove();
          selects = cfg.filters.map((f) => {
            const options = f.options || (state.meta && state.meta.filters && state.meta.filters[f.param]) || [];
            const sel = ui.select([{ value: '', label: f.allLabel }].concat(options), state.filters[f.param] || '', { 'aria-label': f.allLabel });
            sel.addEventListener('change', () => ctl.setFilter(f.param, sel.value));
            return sel;
          });
          if (!searchInput.parentNode) toolsEl.appendChild(searchInput);
          for (const s of selects) toolsEl.appendChild(s);
        }

        function renderList() {
          const empty = state.status === 'ready' && state.items.length === 0 && !hasFilters();
          splitEl.hidden = empty;
          extraEl.hidden = empty;
          emptyEl.hidden = !empty;
          if (empty) {
            const e = cfg.emptyState(ctl);
            replace(emptyEl, ui.stateBox(e.title, e.text, e.actions));
            return;
          }
          if (state.status === 'loading') return replace(listEl, ui.loading());
          if (state.status === 'error') return replace(listEl, ui.errorState(`โหลด${cfg.title}ไม่สำเร็จ`, state.error, load));
          if (state.items.length === 0) {
            return replace(listEl, ui.stateBox(`ไม่พบ${cfg.noun}ที่ตรง`, 'ลองคำอื่น หรือล้างตัวกรอง', [ui.btn('ล้างการค้นหา', { onClick: () => ctl.clearAll() })]));
          }
          const cols = cfg.columns;
          replace(listEl,
            h('table', { class: 't' },
              h('thead', null, h('tr', null, cols.map((c) => h('th', { scope: 'col' }, c.head)), h('th', { scope: 'col' }, h('span', { class: 'sr' }, 'การกระทำ')))),
              h('tbody', null, state.items.map((row) => h('tr', { class: cfg.rowClass ? cfg.rowClass(row) : '' },
                cols.map((c, i) => h('td', { class: c.cls, 'data-l': i === 0 ? undefined : c.head }, c.cell(row))),
                h('td', { class: 'ac' }, cfg.rowActions(row, ctl)))))),
            ui.pager(state, state.total, cfg.unit, (offset) => { state.offset = offset; load(); }));
        }

        async function defaultFetch() {
          const query = Object.assign({ q: state.q, limit: ui.PAGE_SIZE, offset: state.offset }, state.filters);
          const res = await Admin.api.get(cfg.path, query);
          return { items: res[cfg.listKey] || [], total: Number(res.total) || 0 };
        }

        async function load() {
          const seq = ++state.seq;
          state.status = 'loading';
          renderList();
          try {
            const res = await (cfg.fetch ? cfg.fetch(state) : defaultFetch());
            if (seq !== state.seq) return undefined;
            // ลบรายการสุดท้ายของหน้าท้าย → ถอยกลับหน้าก่อน ไม่ค้างหน้าว่าง
            if (res.items.length === 0 && state.offset > 0 && res.total > 0) {
              state.offset = (Math.ceil(res.total / ui.PAGE_SIZE) - 1) * ui.PAGE_SIZE;
              return load();
            }
            state.items = res.items;
            state.total = res.total;
            state.status = 'ready';
          } catch (err) {
            if (seq !== state.seq) return undefined;
            if (err.kind === 'auth') return undefined;
            state.status = 'error';
            state.error = err;
          }
          renderList();
          renderHead();
          return undefined;
        }

        async function loadMeta() {
          try {
            state.meta = await cfg.loadMeta();
          } catch (err) {
            if (err.kind !== 'auth') state.meta = state.meta || null; // หมวดโหลดไม่ได้ไม่ขวางรายการ — ด้านข้างแสดงเฉพาะ "ทั้งหมด"
          }
          renderSidebar();
          renderTools();
        }

        renderHead();
        renderExtra();
        renderSidebar();
        renderTools();
        loadMeta();
        load();
        return ctl;
      },
    };
  }

  Admin.createListPage = createListPage;
})();
