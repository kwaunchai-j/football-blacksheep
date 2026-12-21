// หน้า "Heads Up · หมวด" (T-2407 · UX-47…UX-49 · RM-19 3.7) — API: /api/headsup/admin/categories · รายชื่อนักเตะจาก /api/entities?entityType=player
// กติกาที่ห้ามหลุด:
//   · แก้ได้แค่ชื่อหมวดกับรายชื่อนักเตะ — ไม่มีช่องหน้าตาตัวละคร ราคา ฟรี/ต้องซื้อ ลำดับ หรือคำอธิบาย (RM-19 3.7 · TP-RM19 ข้อ 13a 13b)
//   · PUT เขียนทั้งก้อน → ส่งค่าเดิมที่อ่านจาก GET กลับไปทุกช่อง (bodyFor) ไม่งั้นสี ทรงผม เลขเสื้อ ราคา กลับเป็นค่าตั้งต้น
//   · หมวดใหม่ส่ง isFree: true เสมอ ไม่ส่งราคา · หมวดที่ต้องซื้อเดิมคง isFree=false และราคาเดิม
//   · ไม่ส่ง entityIds = server คงรายชื่อเดิม (ใช้ตอนเปิด/ปิดใช้ และตอนโหลดรายชื่อนักเตะไม่ได้)
//   · "ผู้เล่นเห็น" คิดตามเงื่อนไขเดียวกับ listForPlayer ของ server: เปิดอยู่ + มีนักเตะที่เปิดใช้ (+ ต้องซื้อ = มีสินค้าเปิดขาย และเห็นเป็นหมวดล็อก)
//     เงื่อนไขนี้เหมือนกันทั้ง beta และ full (ผู้ใช้ตัดสิน 2026-12-19) จึงไม่อ่าน releaseMode · โหมด Heads Up ปิดอยู่ (modes.headsup === false) แจ้งเป็นแถบด้านบน
(function () {
  'use strict';

  const Admin = (window.Admin = window.Admin || {});
  const { h, replace } = Admin.dom;
  const ui = Admin.ui;

  const PATH = '/api/headsup/admin/categories';
  const PLAYERS_PATH = '/api/entities';
  const MAX_NAME = 40;
  const MAX_CODE = 24;
  const CODE_RE = /^[a-z0-9]{1,24}$/;
  const FULL_DECK = 60; // แอปขอชุดละ 60 ใบเสมอ (mobile/src/game/headsup.ts DECK_SIZE)
  const SEARCH_LIMIT = 8;
  // ข้อความเดียวกับ server (headsupValidator.parseCategoryBody) — ตรวจก่อนส่งเพื่อบอกที่ช่องทันที
  const CODE_MSG = 'รหัสหมวดต้องเป็นตัวพิมพ์เล็กหรือตัวเลข 1–24 ตัว (ไม่มีช่องว่าง/ขีด)';
  const NAME_MSG = 'ชื่อหมวดต้องมี 1–40 ตัวอักษร';

  /* ---------- ตรรกะ (ไม่แตะ DOM — ทดสอบใน vm ได้) ---------- */

  // players = Map(id → entity ของคลังคำ) หรือ null (โหลดไม่ได้ → นับคนที่เปิดใช้ไม่ได้)
  function countPlayers(cat, players) {
    const ids = cat.entityIds || [];
    if (!players) return { total: ids.length, active: null, off: null };
    let active = 0;
    for (const id of ids) {
      const e = players.get(Number(id));
      if (e && e.is_active) active += 1;
    }
    return { total: ids.length, active, off: ids.length - active };
  }

  // 'off' ปิดอยู่ · 'nosale' ต้องซื้อแต่ไม่มีสินค้าเปิดขาย · 'empty' ไม่มีนักเตะที่เปิดใช้ · 'locked' เห็นเป็นหมวดล็อก · 'open' เห็นและเล่นได้
  // null = ยังบอกไม่ได้ (โหลดรายชื่อนักเตะไม่ได้)
  function visibility(cat, active) {
    if (!cat.isActive) return 'off';
    if (!cat.isFree && !cat.itemActive) return 'nosale';
    if (active === null) return null;
    if (active === 0) return 'empty';
    return cat.isFree ? 'open' : 'locked';
  }

  function summarize(cats, players) {
    const s = { total: cats.length, free: 0, paid: 0, open: 0, locked: 0, known: Boolean(players) };
    for (const c of cats) {
      if (c.isFree) s.free += 1;
      else s.paid += 1;
      const v = visibility(c, countPlayers(c, players).active);
      if (v === 'open') s.open += 1;
      if (v === 'locked') s.locked += 1;
    }
    return s;
  }

  // ค่าเดิมทุกช่องที่ PUT ต้องได้ (เขียนทั้งก้อน) + ค่าที่หน้านี้เปลี่ยน · ไม่มี code (เปลี่ยนไม่ได้หลังสร้าง)
  function bodyFor(cat, changes) {
    const b = {
      nameTh: cat.nameTh,
      subtitle: cat.subtitle || '',
      isFree: cat.isFree === true,
      isActive: cat.isActive !== false,
      sortOrder: cat.sortOrder,
      kitColor: cat.kitColor,
      trimColor: cat.trimColor,
      skinColor: cat.skinColor,
      hairColor: cat.hairColor,
      hairStyle: cat.hairStyle,
      shirtNo: cat.shirtNo,
    };
    if (!b.isFree) b.priceCoins = cat.priceCoins;
    return Object.assign(b, changes || {});
  }

  // หมวดใหม่: ฟรีเสมอ ไม่มีราคา · ค่าอื่นใช้ค่าตั้งต้นของ server · entityIds ไม่ส่ง = ว่าง
  function newBody(code, nameTh, entityIds) {
    const b = { code, nameTh, isFree: true };
    if (entityIds) b.entityIds = entityIds;
    return b;
  }

  function checkCode(raw) {
    const code = String(raw || '').trim().toLowerCase();
    return { code, error: CODE_RE.test(code) ? '' : CODE_MSG };
  }
  function checkName(raw) {
    const name = String(raw || '').trim();
    return { name, error: name && name.length <= MAX_NAME ? '' : NAME_MSG };
  }

  // ค้นนักเตะในคลังคำ (ชื่อไทยหรืออังกฤษ ไม่สนตัวพิมพ์) ไม่รวมคนที่อยู่ในหมวดแล้ว
  function searchPlayers(list, q, chosen, limit) {
    const needle = String(q || '').trim().toLowerCase();
    if (!needle) return { items: [], total: 0 };
    const found = list.filter((e) => !chosen.has(e.id) && (String(e.name_th).toLowerCase().includes(needle) || String(e.name_en).toLowerCase().includes(needle)));
    return { items: found.slice(0, limit || SEARCH_LIMIT), total: found.length };
  }

  // ข้อผิดพลาดตอนบันทึกไปแสดงที่ไหน: ช่องรหัส · ช่องชื่อ · หมวดถูกลบไปแล้ว · แถบรวม
  function errorPlace(err) {
    if (err.kind === 'conflict') return 'code';
    if (err.kind === 'notfound') return 'gone';
    if (err.kind === 'invalid' && /รหัสหมวด/.test(err.message)) return 'code';
    if (err.kind === 'invalid' && /ชื่อหมวด/.test(err.message)) return 'name';
    return 'banner';
  }

  /* ---------- หน้า ---------- */
  function mount(container) {
    const state = { status: 'loading', cats: [], error: null, players: null, playerList: [], playersStatus: 'loading', seq: 0, onPlayers: null };

    const headEl = h('div', { class: 'head' });
    const topEl = h('div', { class: 'stack' });
    const bodyEl = h('div');
    replace(container, headEl, topEl, bodyEl);

    const addBtn = () => ui.btn('+ เพิ่มหมวด', { kind: 'p', onClick: () => openForm(null) });

    function renderHead() {
      let sub = '';
      if (state.status === 'ready') {
        const s = summarize(state.cats, state.players);
        sub = `${ui.fmt.num(s.total)} หมวด · ฟรี ${ui.fmt.num(s.free)} · ต้องซื้อ ${ui.fmt.num(s.paid)}`;
        if (s.known) sub += ` · ผู้เล่นเห็น ${ui.fmt.num(s.open + s.locked)} หมวด (เล่นได้ ${ui.fmt.num(s.open)} · ล็อก ${ui.fmt.num(s.locked)})`;
      }
      replace(headEl,
        h('div', null, h('h1', null, 'Heads Up · หมวด'), h('div', { class: 'sub' }, sub)),
        h('div', { class: 'acts' }, ui.btn('รีเฟรช', { onClick: () => loadAll() }), addBtn()));
    }

    function renderTop() {
      const parts = [];
      if (Admin.summary.modeOff('headsup')) {
        parts.push(ui.banner('โหมด Heads Up ปิดอยู่ที่ server — ตอนนี้ผู้เล่นไม่เห็นหมวดใดเลย สถานะในตารางคือสิ่งที่ผู้เล่นจะเห็นเมื่อเปิดโหมดแล้ว', 'info'));
      }
      if (state.playersStatus === 'error') {
        parts.push(ui.banner('โหลดรายชื่อนักเตะจากคลังคำไม่สำเร็จ — ยังไม่รู้ว่านักเตะคนไหนปิดอยู่ จึงยังไม่แสดงว่าผู้เล่นเห็นหมวดไหน', 'bad', [ui.btn('ลองใหม่', { onClick: () => loadPlayers() })]));
      }
      if (state.status === 'ready' && state.cats.length > 0 && state.players) {
        const s = summarize(state.cats, state.players);
        if (s.open === 0 && s.locked === 0) parts.push(ui.banner('ตอนนี้ผู้เล่นไม่เห็นหมวดใดเลย — เกม Heads Up จะไม่มีหมวดให้เลือก', 'bad'));
        else if (s.open === 0) parts.push(ui.banner('ตอนนี้ไม่มีหมวดฟรีที่ผู้เล่นเห็น (เห็นแต่หมวดล็อก) — คนที่ยังไม่ได้ซื้อหมวดจะเริ่มเกม Heads Up ไม่ได้', 'bad'));
      }
      parts.push(h('div', { class: 'sub' }, `ผู้เล่นเลือกได้ 1 หมวดต่อรอบ · “ผู้เล่นเห็น” = เปิดอยู่ และมีนักเตะที่เปิดใช้ในคลังคำ · หมวดที่ต้องซื้อเห็นเป็นหมวดล็อก (ต้องมีสินค้าเปิดขายด้วย) · “เล่นได้” = ฟรี หรือซื้อแล้ว`));
      replace(topEl, parts);
    }

    function statusCell(cat, count) {
      const v = visibility(cat, count.active);
      if (v === 'off') return h('span', { class: 'flag' }, 'ปิดอยู่');
      if (v === 'nosale') return [h('span', { class: 'flag warn' }, 'ผู้เล่นไม่เห็น'), h('span', { class: 'ans' }, 'หมวดต้องซื้อนี้ไม่มีสินค้าเปิดขาย')];
      // null = ยังไม่รู้ว่านักเตะคนไหนเปิดใช้ — แยก "กำลังโหลด" กับ "โหลดไม่ได้" (UX-49 · review #106)
      if (v === null) return h('span', { class: 'ans' }, state.playersStatus === 'loading' ? 'กำลังตรวจ…' : 'ยังบอกไม่ได้');
      if (v === 'empty') return [h('span', { class: 'flag warn' }, 'ผู้เล่นไม่เห็น'), h('span', { class: 'ans' }, 'ไม่มีนักเตะที่เปิดใช้')];
      if (v === 'locked') return [h('span', { class: 'flag on' }, 'ผู้เล่นเห็นเป็นหมวดล็อก'), h('span', { class: 'ans' }, 'คนที่ยังไม่ซื้อเล่นไม่ได้')];
      return h('span', { class: 'flag on' }, 'ผู้เล่นเห็น');
    }

    function playersCell(count) {
      const out = [h('span', { class: 'nw' }, `${ui.fmt.num(count.active === null ? count.total : count.active)} คน`)];
      if (count.active === null) out.push(h('span', { class: 'ans' }, state.playersStatus === 'loading' ? 'กำลังนับคนที่เปิดใช้…' : 'นับรวมคนที่ปิดอยู่ (โหลดคลังคำไม่ได้)'));
      else {
        if (count.off > 0) out.push(h('span', { class: 'ans' }, `ปิดอยู่ในคลังคำ ${ui.fmt.num(count.off)} คน`));
        if (count.active > 0 && count.active < FULL_DECK) out.push(h('span', { class: 'ans' }, `ไม่ถึงชุดเต็ม ${FULL_DECK} ใบ`));
      }
      return out;
    }

    function renderBody() {
      if (state.status === 'loading') return replace(bodyEl, ui.loading('กำลังโหลดหมวดและรายชื่อ…'));
      if (state.status === 'error') return replace(bodyEl, ui.errorState('โหลดหมวด Heads Up ไม่สำเร็จ', state.error, () => loadAll()));
      if (state.cats.length === 0) {
        return replace(bodyEl, ui.stateBox('ยังไม่มีหมวด', 'เกม Heads Up จะไม่มีหมวดให้เลือกจนกว่าจะมีหมวดที่เปิดอยู่และมีนักเตะ', [addBtn()]));
      }
      const cols = ['หมวด', 'นักเตะ', 'การเข้าเล่น', 'ลำดับ', 'สถานะ'];
      return replace(bodyEl, h('table', { class: 't' },
        h('thead', null, h('tr', null, cols.map((c) => h('th', { scope: 'col' }, c)), h('th', { scope: 'col' }, h('span', { class: 'sr' }, 'การกระทำ')))),
        h('tbody', null, state.cats.map((cat) => {
          const count = countPlayers(cat, state.players);
          const v = visibility(cat, count.active);
          return h('tr', { class: v === 'open' || v === 'locked' || v === null ? '' : 'off' },
            h('td', null, h('b', null, cat.nameTh), h('span', { class: 'ans' }, `${cat.subtitle || 'ไม่มีคำอธิบาย'} · รหัส ${cat.code}`)),
            h('td', { 'data-l': cols[1] }, playersCell(count)),
            h('td', { 'data-l': cols[2], class: 'nw' }, cat.isFree ? 'ฟรี' : `${ui.fmt.num(cat.priceCoins)} เหรียญ`),
            h('td', { 'data-l': cols[3], class: 'num-c' }, String(cat.sortOrder)),
            h('td', { 'data-l': cols[4] }, statusCell(cat, count)),
            h('td', { class: 'ac' },
              ui.link('แก้ไข', () => openForm(cat), '', `แก้ไขหมวด ${cat.nameTh}`),
              cat.isActive
                ? ui.link('ปิดใช้', () => openDisable(cat), '', `ปิดใช้หมวด ${cat.nameTh}`)
                : ui.link('เปิดใช้', () => setActive(cat, true), '', `เปิดใช้หมวด ${cat.nameTh}`),
              ui.link('ลบ', () => openDelete(cat), 'bad', `ลบหมวด ${cat.nameTh}`)));
        }))));
    }

    function renderAll() {
      renderHead();
      renderTop();
      renderBody();
    }

    async function loadCats() {
      const seq = ++state.seq;
      state.status = 'loading';
      renderAll();
      try {
        const res = await Admin.api.get(PATH);
        if (seq !== state.seq) return;
        state.cats = (res && res.categories) || [];
        state.status = 'ready';
      } catch (err) {
        if (seq !== state.seq || err.kind === 'auth') return;
        state.status = 'error';
        state.error = err;
      }
      renderAll();
    }

    async function loadPlayers() {
      state.playersStatus = 'loading';
      renderTop();
      try {
        const res = await Admin.api.get(PLAYERS_PATH, { entityType: 'player' }); // ไม่ส่ง limit = ได้ทั้งหมด
        state.playerList = ((res && res.entities) || []).filter((e) => e.entity_type === 'player');
        state.players = new Map(state.playerList.map((e) => [Number(e.id), e]));
        state.playersStatus = 'ready';
      } catch (err) {
        if (err.kind === 'auth') return;
        state.players = null;
        state.playerList = [];
        state.playersStatus = 'error';
      }
      renderAll();
      if (state.onPlayers) state.onPlayers(); // drawer ที่เปิดอยู่วาดส่วนรายชื่อใหม่
    }

    function loadAll() {
      Admin.summary.refresh().then(renderTop, () => {});
      loadPlayers();
      loadCats();
    }

    async function afterMutation(message, kind) {
      ui.notice(message, kind || 'ok');
      await loadCats();
    }

    /* ---------- เปิด/ปิดใช้ ---------- */
    async function setActive(cat, isActive, dlg) {
      if (dlg) dlg.busy(true);
      try {
        await Admin.api.put(`${PATH}/${cat.id}`, bodyFor(cat, { isActive })); // ไม่ส่ง entityIds = คงรายชื่อเดิม
      } catch (err) {
        if (dlg) dlg.busy(false);
        if (err.kind === 'auth') return false;
        if (err.kind === 'notfound') {
          if (dlg) dlg.close();
          afterMutation('ไม่พบหมวดนี้แล้ว (อาจถูกลบไปก่อนหน้า) — รีเฟรชรายการให้แล้ว', 'bad');
          return false;
        }
        const text = `ยังไม่ได้${isActive ? 'เปิด' : 'ปิด'}หมวด “${cat.nameTh}” — ${err.message}`;
        if (dlg && dlg.msg) replace(dlg.msg, ui.banner(text, 'bad'));
        else ui.notice(text, 'bad');
        return false;
      }
      if (dlg) {
        dlg.busy(false);
        dlg.close();
      }
      afterMutation(isActive ? `เปิดใช้หมวด “${cat.nameTh}” แล้ว` : `ปิดใช้หมวด “${cat.nameTh}” แล้ว`);
      return true;
    }

    function openDisable(cat) {
      const msg = h('div');
      const dlg = ui.openDialog({
        kind: 'alert',
        title: `ปิดหมวด “${cat.nameTh}”?`,
        body: [
          h('div', { class: 'sub' }, 'ผู้เล่นจะไม่เห็นหมวดนี้และขอชุดคำใหม่ไม่ได้ รายชื่อในหมวดยังอยู่ เปิดกลับได้ทุกเมื่อ'),
          cat.isFree ? null : h('div', { class: 'sub' }, 'หมวดนี้ต้องซื้อ — ระหว่างปิด คนที่ซื้อไว้แล้วก็เล่นหมวดนี้ไม่ได้ สิทธิ์ที่ซื้อยังอยู่และกลับมาเมื่อเปิดหมวด'),
          msg,
        ],
        actions: (ctl) => [ui.btn('ยกเลิก', { onClick: () => ctl.close() }), ui.btn('ปิดหมวด', { kind: 'p', onClick: () => setActive(cat, false, ctl) })],
      });
      dlg.msg = msg;
    }

    /* ---------- ลบ ---------- */
    function openDelete(cat) {
      const msg = h('div');
      const n = (cat.entityIds || []).length;
      const links = n > 0 ? `หมวดและรายชื่อในหมวด (${ui.fmt.num(n)} คน) จะถูกลบ กู้คืนไม่ได้ · ตัวนักเตะยังอยู่ในคลังคำ` : 'หมวดจะถูกลบ กู้คืนไม่ได้ (หมวดนี้ไม่มีรายชื่อนักเตะ)';
      const text = cat.isFree ? links : `หมวดนี้ต้องซื้อด้วยเหรียญ ลบแล้วจะเลิกขาย และคนที่ซื้อไว้จะเล่นหมวดนี้ไม่ได้อีก · ${links}`;
      async function remove() {
        dlg.busy(true);
        replace(msg);
        try {
          await Admin.api.del(`${PATH}/${cat.id}`);
        } catch (err) {
          dlg.busy(false);
          if (err.kind === 'auth') return;
          if (err.kind === 'notfound') {
            dlg.close();
            afterMutation('ไม่พบหมวดนี้แล้ว (อาจถูกลบไปก่อนหน้า) — รีเฟรชรายการให้แล้ว', 'bad');
            return;
          }
          replace(msg, ui.banner(`ยังไม่ได้ลบ — ${err.message}`, 'bad'));
          return;
        }
        dlg.close();
        afterMutation(`ลบหมวด “${cat.nameTh}” แล้ว`);
      }
      const dlg = ui.openDialog({
        kind: 'alert',
        title: `ลบหมวด “${cat.nameTh}” ถาวร?`,
        body: [
          h('div', { class: 'sub' }, text),
          cat.isActive ? h('div', { class: 'sub' }, `ถ้าแค่ไม่อยากให้ผู้เล่นเห็น${cat.isFree ? '' : ' หรือจะหยุดแค่ชั่วคราว'} ให้ปิดใช้แทน`) : null,
          msg,
        ],
        actions: (ctl) => [
          ui.btn('ยกเลิก', { onClick: () => ctl.close() }),
          cat.isActive ? ui.btn('ปิดใช้แทน', { onClick: () => setActive(cat, false, ctl) }) : null,
          ui.btn('ลบถาวร', { kind: 'd', onClick: remove }),
        ],
      });
      dlg.msg = msg;
    }

    /* ---------- เพิ่ม/แก้ไข (drawer) ---------- */
    function openForm(cat) {
      const edit = Boolean(cat);
      const msgHost = h('div');
      const codeField = edit ? null : ui.field('รหัสหมวด', ui.textInput({ maxlength: MAX_CODE, placeholder: 'เช่น thaileague', autocapitalize: 'none' }), { hint: 'a–z และ 0–9 ไม่เกิน 24 ตัว · ตั้งแล้วเปลี่ยนไม่ได้' });
      const nameField = ui.field(`ชื่อหมวด (ผู้เล่นเห็น · ไม่เกิน ${MAX_NAME})`, ui.textInput({ maxlength: MAX_NAME, value: edit ? cat.nameTh : '', placeholder: 'เช่น ไทยลีก' }));

      // รายชื่อที่เลือก — โหลดรายชื่อนักเตะไม่ได้ = ไม่แตะรายชื่อ (ไม่ส่ง entityIds)
      const chosen = edit ? (cat.entityIds || []).map(Number) : [];
      const chosenSet = new Set(chosen);
      let gone = false;

      const countEl = h('b');
      const listEl = h('div', { class: 'plist', tabindex: '0', 'aria-label': 'นักเตะในหมวด' });
      const searchInput = ui.textInput({ type: 'search', maxlength: 100, placeholder: 'พิมพ์ชื่อไทยหรืออังกฤษเพื่อค้น' });
      const searchField = ui.field('เพิ่มนักเตะ', searchInput);
      const searchInfo = h('div', { class: 'sub', role: 'status' });
      const results = h('div', { class: 'picker-list', hidden: true });
      const playersHost = h('div', { class: 'stack' });

      function nameOf(id) {
        const e = state.players && state.players.get(id);
        return e || null;
      }

      function renderChosen() {
        countEl.textContent = `นักเตะในหมวด · เลือกแล้ว ${ui.fmt.num(chosen.length)} คน`;
        if (chosen.length === 0) {
          replace(listEl, h('div', { class: 'plist-empty' }, 'ยังไม่มีนักเตะ — บันทึกได้ แต่ผู้เล่นจะไม่เห็นหมวดนี้'));
          return;
        }
        replace(listEl, chosen.map((id) => {
          const e = nameOf(id);
          return h('div', { class: 'prow' },
            h('span', { class: 'pname' }, e ? [h('b', null, e.name_th), h('small', null, e.name_en)] : h('b', null, `#${id} (ไม่พบในคลังคำ)`)),
            e && !e.is_active ? h('span', { class: 'flag' }, 'ปิดอยู่ในคลังคำ') : null,
            ui.link('เอาออก', () => removePlayer(id), 'bad', `เอา ${e ? e.name_th : `#${id}`} ออกจากหมวด`));
        }));
      }

      function addPlayer(e) {
        if (chosenSet.has(e.id)) return;
        chosen.push(e.id);
        chosenSet.add(e.id);
        renderChosen();
        runSearch();
        searchInput.focus();
      }
      function removePlayer(id) {
        const i = chosen.indexOf(id);
        if (i >= 0) chosen.splice(i, 1);
        chosenSet.delete(id);
        renderChosen();
        runSearch();
      }

      function runSearch() {
        const q = searchInput.value.trim();
        if (!q) {
          results.hidden = true;
          replace(searchInfo);
          return;
        }
        const found = searchPlayers(state.playerList, q, chosenSet, SEARCH_LIMIT);
        if (found.total === 0) {
          results.hidden = true;
          replace(searchInfo, 'ไม่พบนักเตะที่ตรง (หรืออยู่ในหมวดแล้ว) — ถ้ายังไม่มี ให้เพิ่มใน “คลังคำ” ก่อน');
          return;
        }
        replace(searchInfo, found.total > found.items.length ? `พบ ${ui.fmt.num(found.total)} คน แสดง ${found.items.length} คนแรก พิมพ์เพิ่มเพื่อให้แคบลง` : `พบ ${ui.fmt.num(found.total)} คน`);
        replace(results, found.items.map((e) => h('button', { type: 'button', on: { click: () => addPlayer(e) } },
          h('span', null, `${e.name_th} · ${e.name_en}`), h('small', null, e.is_active ? 'เพิ่ม' : 'ปิดอยู่ในคลังคำ · เพิ่ม'))));
        results.hidden = false;
      }
      searchInput.addEventListener('input', runSearch);

      function renderPlayers() {
        const hint = h('div', { class: 'sub' }, `เลือกได้เฉพาะคำประเภท “นักเตะ” ในคลังคำ · แอปขอชุดละ ${FULL_DECK} ใบ ถ้าหมวดมีนักเตะน้อยกว่านั้น การ์ดอาจหมดก่อนเวลา`);
        if (state.playersStatus === 'loading') {
          replace(playersHost, h('b', null, 'นักเตะในหมวด'), hint, ui.loading('กำลังโหลดรายชื่อนักเตะ…'));
          return;
        }
        if (state.playersStatus === 'error') {
          replace(playersHost, h('b', null, `นักเตะในหมวด · ${ui.fmt.num(chosen.length)} คน`), hint,
            ui.banner(edit ? 'โหลดรายชื่อนักเตะไม่สำเร็จ — ยังบันทึกชื่อหมวดได้ รายชื่อเดิมจะไม่ถูกเปลี่ยน' : 'โหลดรายชื่อนักเตะไม่สำเร็จ — ยังสร้างหมวดได้ แต่จะยังไม่มีนักเตะ', 'bad',
              [ui.btn('ลองใหม่', { onClick: () => loadPlayers() })]));
          return;
        }
        renderChosen();
        replace(playersHost, countEl, hint, searchField.el, searchInfo, results, listEl,
          chosen.length > 8 ? h('div', { class: 'sub' }, 'เลื่อนดูรายชื่อทั้งหมดในกรอบ') : null);
      }

      async function save() {
        if (gone) return;
        replace(msgHost);
        if (codeField) codeField.error('');
        nameField.error('');
        const c = codeField ? checkCode(codeField.control.value) : null;
        const n = checkName(nameField.control.value);
        if (c && c.error) codeField.error(c.error);
        if (n.error) nameField.error(n.error);
        if ((c && c.error) || n.error) {
          ((c && c.error) ? codeField : nameField).control.focus();
          return;
        }
        const ids = state.playersStatus === 'ready' ? chosen.slice() : undefined;
        dlg.busy(true);
        try {
          if (edit) {
            const changes = { nameTh: n.name };
            if (ids) changes.entityIds = ids;
            await Admin.api.put(`${PATH}/${cat.id}`, bodyFor(cat, changes));
          } else {
            await Admin.api.post(PATH, newBody(c.code, n.name, ids));
          }
        } catch (err) {
          dlg.busy(false);
          if (err.kind === 'auth') return;
          const place = errorPlace(err);
          if (place === 'code' && codeField) {
            codeField.error(err.message);
            codeField.control.focus();
          } else if (place === 'name') {
            nameField.error(err.message);
            nameField.control.focus();
          } else if (place === 'gone') {
            gone = true;
            replace(msgHost, ui.banner('ไม่พบหมวดนี้ (อาจถูกลบไปแล้ว) ปิดหน้าต่างแล้วรายการจะรีเฟรชให้', 'bad'));
            dlg.setActions([ui.btn('ปิด', { kind: 'p', onClick: () => dlg.close() })]);
          } else {
            replace(msgHost, ui.banner(`ยังไม่ได้บันทึก — ${err.message} ข้อมูลที่กรอกยังอยู่ กดบันทึกอีกครั้งได้`, 'bad'));
          }
          return;
        }
        dlg.busy(false);
        dlg.close();
        afterMutation(edit ? `บันทึกหมวด “${n.name}” แล้ว` : `เพิ่มหมวด “${n.name}” แล้ว`);
      }

      const dlg = ui.openDialog({
        title: edit ? `แก้ไขหมวด “${cat.nameTh}”` : 'เพิ่มหมวด Heads Up',
        wide: true,
        body: [
          edit ? h('div', { class: 'fld' }, h('span', { class: 'sub' }, 'รหัสหมวด (เปลี่ยนไม่ได้หลังสร้าง)'), h('b', null, cat.code)) : codeField.el,
          nameField.el,
          edit && !cat.isFree
            ? ui.banner(`หมวดนี้ต้องซื้อ ${ui.fmt.num(cat.priceCoins)} เหรียญ · หน้านี้ไม่มีช่องเปลี่ยนการเข้าเล่นหรือราคา บันทึกแล้วค่าเดิมไม่เปลี่ยน`, 'info')
            : null,
          edit ? null : h('div', { class: 'sub' }, 'หมวดใหม่เป็นหมวดฟรีและเปิดใช้ทันที (ผู้เล่นเห็นเมื่อมีนักเตะที่เปิดใช้)'),
          h('div', { class: 'blk' }, playersHost),
          msgHost,
        ],
        actions: (ctl) => [ui.btn('ยกเลิก', { onClick: () => ctl.close() }), ui.btn('บันทึก', { kind: 'p', onClick: save })],
        onClose: () => {
          state.onPlayers = null;
          if (gone) loadCats();
        },
      });
      state.onPlayers = renderPlayers;
      renderPlayers();
      (codeField || nameField).control.focus();
    }

    loadAll();
  }

  Admin.headsupLogic = { countPlayers, visibility, summarize, bodyFor, newBody, checkCode, checkName, searchPlayers, errorPlace, FULL_DECK, CODE_MSG, NAME_MSG };
  Admin.pages = Admin.pages || {};
  Admin.pages.headsup = { mount };
})();
