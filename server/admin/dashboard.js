// หน้า "ภาพรวม" (T-2411 · design.md §3.18 AS-1…AS-6) — ตัวเลขเดียวกับที่ผู้ใช้เลือกไว้ใน Q-33 หกอย่าง ไม่มีอย่างอื่นเพิ่ม:
//   (1) ออนไลน์ตอนนี้ (2) คนอยู่ในห้อง (3) ห้องที่เล่นอยู่แยกตามโหมด (4) บัญชีทั้งหมด สมาชิก/guest (5) บัญชีใหม่รายวัน (6) เกมรายวัน
// วัน = วันปฏิทิน Asia/Bangkok ตามที่ server นับ · ไม่มี DAU และไม่แยกจำนวนเกมตามโหมด (AS-3 — ต้องเปลี่ยน schema)
// ส่วน "เนื้อหาพร้อมเล่นไหม" ใช้ GET /api/admin/content-summary + รายการคู่/คำถามที่เปิดใช้ (นับระดับของคู่ และการกระจายของเฉลย)
(function () {
  'use strict';

  const Admin = (window.Admin = window.Admin || {});
  const { h, replace } = Admin.dom;
  const ui = Admin.ui;

  const DAYS = 14;
  const CHART_PX = 115;
  const QUIZ_PER_GAME = 8; // game/constants.js QUIZ_QUESTION_COUNT
  const WHOAMI_TYPES = ['player', 'coach']; // game/constants.js WHOAMI_ENTITY_TYPES
  const MAX_PLAYERS = 10; // game/constants.js MAX_PLAYERS_WHOAMI
  const SKEW_SHARE = 0.5; // เฉลยข้อเดียวเกินครึ่งของข้อที่เปิดใช้ = เตือนว่ากระจุก (สุ่มเท่ากัน = 25%)

  const METRIC_LABELS = {
    'live.onlineAccounts': 'ออนไลน์ตอนนี้', 'live.onlineSockets': 'การเชื่อมต่อที่เปิดอยู่', 'live.playersInRooms': 'คนอยู่ในห้อง', 'live.rooms': 'ห้องที่เปิดอยู่',
    'accounts.total': 'บัญชีทั้งหมด', 'accounts.members': 'สมาชิก', 'accounts.guests': 'guest', 'accounts.deactivated': 'บัญชีที่ปิดใช้งาน', 'reports.overdue': 'รายงานค้างเกิน 3 วัน', 'accounts.newToday': 'บัญชีใหม่วันนี้',
    newAccountsPerDay: 'บัญชีใหม่ต่อวัน', 'games.total': 'ห้องที่เริ่มเล่นทั้งหมด', 'games.today': 'ห้องที่เริ่มเล่นวันนี้', gamesPerDay: 'ห้องที่เริ่มเล่นต่อวัน',
  };

  const sum = (list, pick) => list.reduce((n, x) => n + (Number(pick(x)) || 0), 0);

  /* ---------- ชิ้นส่วน ---------- */
  function section(title, note, ...children) {
    return h('section', { class: 'sec' }, h('header', null, h('h2', null, title), note ? h('span', { class: 'sub' }, note) : null), children);
  }
  const kv = (label, value, swatch) => h('div', { class: 'kv' }, h('span', null, swatch ? h('i', { class: `sw${swatch === 'a' ? ' a' : ''}`, 'aria-hidden': 'true' }) : null, label), h('b', null, value));

  // แท่งกราฟรายวัน — segs(row) = ค่าที่ซ้อนกันในแท่งเดียว (สมาชิก/guest) · ความสูงตั้งผ่าน CSSOM (CSP ไม่ให้ใช้ attribute style)
  function chart(label, rows, segs, titleOf, single) {
    const totals = rows.map((r) => sum(segs(r), (v) => v));
    const max = Math.max(1, ...totals);
    const cols = rows.map((r, i) => {
      const stack = h('div', { class: `stack${single ? ' single' : ''}` });
      for (const v of segs(r)) {
        const seg = h('i');
        seg.style.height = `${v > 0 ? Math.max(2, Math.round((v / max) * CHART_PX)) : 0}px`;
        stack.appendChild(seg);
      }
      return h('div', { title: titleOf(r) }, h('span', null, totals[i]), stack);
    });
    return [
      h('div', { class: 'chart', role: 'img', 'aria-label': `${label} ${rows.length} วัน รวม ${ui.fmt.num(sum(totals, (v) => v))} · ${rows.map((r, i) => `${ui.fmt.day(r.day)} ${totals[i]}`).join(' · ')}` }, cols),
      h('div', { class: 'xlab', 'aria-hidden': 'true' }, rows.map((r, i) => h('span', null, i === rows.length - 1 ? 'วันนี้' : ui.fmt.dayOfMonth(r.day)))),
    ];
  }

  /* ---------- ตอนนี้ ---------- */
  function liveSection(live) {
    const note = 'นับจากหน่วยความจำของ server ตอนเรียก — เริ่ม server ใหม่แล้วนับจาก 0';
    if (!live) return section('ตอนนี้', note, ui.banner('ตอนนี้ยังแสดงไม่ได้ — server ยังไม่เริ่มระบบห้องเล่น', ''));
    const known = new Set(ui.MODES.map((m) => m[0]));
    // โหมดที่ server บอกว่าปิด (modes[x] === false) และไม่มีห้องค้างอยู่ → ไม่แสดงแถว "0" · มีห้องค้างอยู่ก็แสดงตัวเลขจริงพร้อมป้าย (ไม่ซ่อนตัวเลข)
    const modes = ui.MODES.filter((m) => !(Admin.summary.modeOff(m[0]) && !live.rooms.byMode[m[0]]))
      .map((m) => [m[1] + (Admin.summary.modeOff(m[0]) ? ' (ปิดอยู่)' : ''), live.rooms.byMode[m[0]] || 0])
      .concat(Object.keys(live.rooms.byMode).filter((k) => !known.has(k)).map((k) => [k, live.rooms.byMode[k]]));
    return section('ตอนนี้', note,
      h('div', { class: 'now' },
        h('div', null, h('div', { class: 'sub' }, 'ออนไลน์ตอนนี้'), h('span', { class: 'num' }, ui.fmt.num(live.onlineAccounts)), h('div', { class: 'sub' }, `บัญชีที่เปิดแอปอยู่ · ${ui.fmt.num(live.onlineSockets)} การเชื่อมต่อ`)),
        h('div', null, h('div', { class: 'sub' }, 'คนอยู่ในห้อง'), h('span', { class: 'num' }, ui.fmt.num(live.playersInRooms)), h('div', { class: 'sub' }, 'ยังเชื่อมต่ออยู่ในห้อง (ไม่นับคนที่หลุดรอกลับ)')),
        h('div', null, h('div', { class: 'sub' }, 'ห้องที่เปิดอยู่'), h('span', { class: 'num' }, ui.fmt.num(live.rooms.total)), h('div', { class: 'sub' }, `รอเริ่ม ${ui.fmt.num(live.rooms.lobby)} · กำลังเล่น ${ui.fmt.num(live.rooms.inGame)}`),
          h('div', null, modes.map((m) => kv(m[0], ui.fmt.num(m[1]))))))
    );
  }

  /* ---------- บัญชีผู้เล่น ---------- */
  function accountsSection(s) {
    const a = s.accounts;
    const rows = s.newAccountsPerDay;
    const week = sum(rows.slice(-7), (r) => r.members + r.guests);
    if (a.total === 0) return section('บัญชีผู้เล่น', '', ui.stateBox('ยังไม่มีผู้เล่น', 'เมื่อมีคนเข้าแอปครั้งแรก จำนวนบัญชีจะขึ้นที่นี่'));
    const bar = h('div', { class: 'splitbar', 'aria-hidden': 'true' }, h('i'), h('i'));
    bar.firstChild.style.flexGrow = String(a.members);
    bar.lastChild.style.flexGrow = String(a.guests);
    return section('บัญชีผู้เล่น', '',
      h('div', { class: 'acc' },
        h('div', null,
          h('div', { class: 'sub' }, 'บัญชีทั้งหมด'), h('span', { class: 'num' }, ui.fmt.num(a.total)), bar,
          kv('สมาชิก (Google / Apple)', ui.fmt.num(a.members), 'a'), kv('guest', ui.fmt.num(a.guests), 'b'),
          h('div', { class: 'sub' }, 'guest นับตามเครื่อง คนเดียวอาจมีมากกว่าหนึ่งบัญชี'),
          a.deactivated > 0 ? h('div', { class: 'sub' }, `ในนี้ปิดใช้งานอยู่ ${ui.fmt.num(a.deactivated)} บัญชี`) : null),
        h('div', null,
          h('div', { class: 'sub' }, `บัญชีใหม่ต่อวัน · ${rows.length} วัน · วันนี้ ${ui.fmt.num(a.newToday)} · 7 วันล่าสุด ${ui.fmt.num(week)}`),
          chart('บัญชีใหม่รายวัน', rows, (r) => [r.members, r.guests], (r) => `${ui.fmt.day(r.day)} · สมาชิก ${r.members} · guest ${r.guests}`, false),
          h('div', { class: 'sub' }, h('i', { class: 'sw a', 'aria-hidden': 'true' }), 'สมาชิก  ', h('i', { class: 'sw', 'aria-hidden': 'true' }), 'guest'))));
  }

  /* ---------- การเล่น ---------- */
  function gamesSection(s) {
    const rows = s.gamesPerDay;
    const today = rows[rows.length - 1] || { games: 0, rooms: 0 };
    return section('การเล่น', '',
      h('div', { class: 'acc' },
        h('div', null,
          h('div', { class: 'sub' }, 'ห้องที่เริ่มเล่นวันนี้'), h('span', { class: 'num' }, ui.fmt.num(s.games.today)),
          kv('รหัสห้องไม่ซ้ำ', `${ui.fmt.num(today.rooms)} ห้อง`), kv('7 วันล่าสุด', ui.fmt.num(sum(rows.slice(-7), (r) => r.games))), kv('ทั้งหมด', ui.fmt.num(s.games.total)),
          h('div', { class: 'sub' }, 'นับต่อห้อง ไม่ใช่ต่อเกม: ห้องนับ 1 ตอนเริ่มเกมแรก เล่นต่อกี่เกมในห้องเดิมก็ไม่นับเพิ่ม · ทุกโหมดรวมกัน (ยังแยกโหมดไม่ได้)')),
        h('div', null,
          h('div', { class: 'sub' }, `ห้องที่เริ่มเล่นต่อวัน · ${rows.length} วัน`),
          chart('ห้องที่เริ่มเล่นรายวัน', rows, (r) => [r.games], (r) => `${ui.fmt.day(r.day)} · ${r.games} ห้อง`, true))));
  }

  function definitions(metrics) {
    const entries = Object.entries(metrics || {});
    if (entries.length === 0) return null;
    return h('details', { class: 'defs' }, h('summary', null, 'ตัวเลขเหล่านี้นับอย่างไร'),
      h('dl', null, entries.map(([key, text]) => [h('dt', null, METRIC_LABELS[key] || key), h('dd', null, text)])));
  }

  /* ---------- เนื้อหาพร้อมเล่นไหม ---------- */
  function contentSection(content) {
    if (content.error) return section('เนื้อหาพร้อมเล่นไหม', '', ui.errorState('โหลดสรุปเนื้อหาไม่สำเร็จ', content.error, content.retry));
    const s = content.summary;
    const byLevel = (list, level) => sum(list.filter((r) => r.difficulty === level), (r) => r.active);
    const quizActive = sum(s.quiz, (r) => r.active);
    const whoRows = s.whoami.filter((r) => WHOAMI_TYPES.includes(r.entityType)); // เกมสุ่มเฉพาะนักเตะและโค้ช
    const whoActive = sum(whoRows, (r) => r.active);
    const bsPlayable = sum(s.blacksheep, (r) => r.playable);
    const pairs = content.pairs; // null = ดึงรายการคู่ไม่ได้ → ไม่แยกระดับ
    const pairLevel = (level) => (pairs ? ui.fmt.num(pairs.filter((p) => Admin.pairsPlayable(p) && Admin.pairLevel(p) === level).length) : '—');
    const lowQuiz = quizActive < QUIZ_PER_GAME; // เกมเริ่มได้ตั้งแต่ 1 ข้อ (quizMode.startRound) — น้อยกว่า 8 แค่ได้เกมสั้นลง
    const lowWho = whoActive < MAX_PLAYERS;

    const dist = content.answers;
    const total = dist ? sum(Object.values(dist), (v) => v) : 0;
    const top = dist ? Object.entries(dist).sort((x, y) => y[1] - x[1])[0] : null;
    const skewed = dist && total >= QUIZ_PER_GAME && top[1] / total > SKEW_SHARE;
    const distText = dist ? `เฉลยของข้อที่เปิดใช้: ${['a', 'b', 'c', 'd'].map((k) => `${k.toUpperCase()} ${ui.fmt.num(dist[k])}`).join(' · ')} จาก ${ui.fmt.num(total)} ข้อ` : '';

    // modeKey → ถ้า server บอกว่าโหมดปิด: ติดป้าย "ปิดอยู่" · แถวสีจาง · ไม่เตือนจำนวนเนื้อหา (ปิดอยู่ ไม่ต้องรอให้พอ) · ยังแสดงตัวเลขเนื้อหา (จัดการต่อได้)
    const row = (modeKey, mode, active, easy, mid, hard, need, warn) => {
      const off = Admin.summary.modeOff(modeKey);
      return h('tr', { class: off ? 'off' : '' },
      h('td', null, h('b', null, mode), off ? [' ', h('span', { class: 'flag' }, 'ปิดอยู่')] : null), h('td', { class: 'nw', 'data-l': 'เปิดใช้' }, active),
      h('td', { class: 'num-c', 'data-l': 'ง่าย' }, easy), h('td', { class: 'num-c', 'data-l': 'กลาง' }, mid), h('td', { class: 'num-c', 'data-l': 'ยาก' }, hard),
      h('td', { 'data-l': 'เกมต้องการ' }, off ? 'ปิดอยู่ ผู้เล่นสร้างห้องโหมดนี้ไม่ได้' : need, warn && !off ? h('span', { class: 'wmsg' }, ` · ${warn}`) : null));
    };
    const n = ui.fmt.num;
    return section('เนื้อหาพร้อมเล่นไหม', '',
      skewed ? ui.banner(`เฉลยกระจุกที่ข้อ ${top[0].toUpperCase()}: ${['a', 'b', 'c', 'd'].map((k) => `${k.toUpperCase()} ${dist[k]}`).join(' · ')} จาก ${total} ข้อ (เกมสลับตำแหน่งตัวเลือกตอนเล่น ผู้เล่นจึงเดาจากตำแหน่งไม่ได้)`, '', [ui.link('ดูคำถาม', () => Admin.go('quiz'))]) : null,
      h('table', { class: 't' },
        h('thead', null, h('tr', null, ['โหมด', 'เปิดใช้', 'ง่าย', 'กลาง', 'ยาก', 'เกมต้องการ'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', null,
          row('quiz', 'ทายคำถาม', `${n(quizActive)} ข้อ`, n(byLevel(s.quiz, 'ง่าย')), n(byLevel(s.quiz, 'กลาง')), n(byLevel(s.quiz, 'ยาก')), `${QUIZ_PER_GAME} ข้อต่อเกม`, quizActive < 1 ? 'เริ่มเกมไม่ได้' : lowQuiz ? `เริ่มได้ แต่เกมจะมีแค่ ${n(quizActive)} ข้อ (เกมเต็มใช้ ${QUIZ_PER_GAME} ข้อ)` : ''),
          row('blacksheep', 'แกะดำ', `${n(bsPlayable)} คู่`, pairLevel('ง่าย'), '—', pairLevel('ยาก'), 'อย่างน้อย 1 คู่', bsPlayable < 1 ? 'เริ่มเกมไม่ได้' : ''),
          row('whoami', 'ใครคือใคร', `${n(whoActive)} คำ`, n(byLevel(whoRows, 'ง่าย')), '—', n(byLevel(whoRows, 'ยาก')), `ไม่น้อยกว่าจำนวนคนในห้อง (สูงสุด ${MAX_PLAYERS})`, lowWho ? `ห้องที่มีมากกว่า ${n(whoActive)} คนเริ่มไม่ได้` : ''))),
      distText ? h('div', { class: 'sub' }, distText) : null);
  }

  /* ---------- หน้า ---------- */
  function mount(container) {
    const headEl = h('div', { class: 'head' });
    const body = h('div', { class: 'dash' });
    replace(container, headEl, body);
    let seq = 0;

    function renderHead(sub, busy) {
      replace(headEl,
        h('div', null, h('h1', null, 'ภาพรวม'), h('div', { class: 'sub' }, sub)),
        h('div', { class: 'acts' }, ui.btn('รีเฟรช', { disabled: busy, onClick: load })));
    }

    async function load() {
      const mine = ++seq;
      renderHead('กำลังดึงข้อมูล', true);
      replace(body, ui.loading());
      const [stats, summary, pairs, quiz] = await Promise.allSettled([
        Admin.api.get('/api/admin/stats', { days: DAYS }),
        Admin.summary.refresh(),
        Admin.api.get('/api/entity-pairs', { active: true }),
        Admin.api.get('/api/quiz-questions', { active: true }),
      ]);
      if (mine !== seq) return;
      if ([stats, summary].some((r) => r.status === 'rejected' && r.reason.kind === 'auth')) return; // กลับหน้าเข้าระบบแล้ว

      const content = summary.status === 'fulfilled'
        ? {
          summary: summary.value,
          pairs: pairs.status === 'fulfilled' ? pairs.value.entityPairs || [] : null,
          answers: quiz.status === 'fulfilled' ? ['a', 'b', 'c', 'd'].reduce((o, k) => Object.assign(o, { [k]: (quiz.value.questions || []).filter((q) => q.correct_choice === k).length }), {}) : null,
        }
        : { error: summary.reason, retry: load };

      if (stats.status === 'rejected') {
        renderHead('', false);
        replace(body, ui.errorState('โหลดภาพรวมไม่สำเร็จ', stats.reason, load), contentSection(content));
        return;
      }
      const s = stats.value;
      renderHead(`อัปเดตเมื่อ ${ui.fmt.time(s.generatedAt)} · เวลาไทย`, false);
      // ตัวนับรายงานค้างเกิน 3 วัน (design.md PP-4) — ไม่มีค้าง = ไม่แสดง
      const overdue = s.reports && s.reports.overdue > 0
        ? ui.banner(`รายงานผู้เล่นค้างตรวจเกิน 3 วัน ${ui.fmt.num(s.reports.overdue)} รายการ`, 'bad', [ui.btn('ไปตรวจ', { onClick: () => Admin.go('reports') })])
        : null;
      replace(body, overdue, liveSection(s.live), accountsSection(s), gamesSection(s), contentSection(content), definitions(s.metrics));
    }

    renderHead('', true);
    load();
    return { reload: load };
  }

  Admin.pages = Admin.pages || {};
  Admin.pages.dashboard = { mount };
})();
