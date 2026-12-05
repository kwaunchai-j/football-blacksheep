const { withTransaction } = require('../pool');
const { env } = require('../../config/env');
const { RANKED_SEASON_CTE } = require('../rankingQuery');
const { features } = require('../../config/features');

// การปิดฤดูกาล — ทั้งหมดอยู่ที่นี่ที่เดียว เรียกได้จากสคริปต์ (scripts/season-rollover.js)
// หรือจากที่อื่นในอนาคต (ปุ่มแอดมิน) โดยไม่ต้องคัดลอกตรรกะ

// เลขล็อกของ pg_try_advisory_lock — ต้องเป็นค่าคงที่ที่ไม่ชนกับ advisory lock อื่นในระบบเดียวกัน
// ตอนนี้ระบบมีล็อกตัวนี้ตัวเดียว เลขจึงเลือกมาลอยๆ ได้ แต่ต้องจดไว้เมื่อมีตัวที่สอง
const ROLLOVER_LOCK_KEY = 815342;

// ตั้งชื่อฤดูกาลถัดไปจากเลขที่นับได้ ไม่ใช่จาก id (id กระโดดได้เมื่อ INSERT ล้ม)
function nextSeasonName(count) {
  return `ฤดูกาลที่ ${count + 1}`;
}

/**
 * ปิดฤดูกาลที่เปิดอยู่ แจกกรอบตามอันดับ แล้วเปิดฤดูกาลถัดไป — ทั้งหมดใน transaction เดียว
 *
 * ปลอดภัยเมื่อถูกเรียกซ้ำและเมื่อรันหลาย instance พร้อมกัน ด้วยสามชั้นซ้อนกัน:
 *   1. pg_try_advisory_xact_lock — ตัวที่สองที่เข้ามาพร้อมกันได้ค่า false แล้วออกไปเงียบๆ
 *   2. unique index one_open_season — ด่านสุดท้ายของฐานข้อมูล เปิดฤดูกาลซ้อนไม่ได้แม้ล็อกจะพลาด
 *   3. PRIMARY KEY ของ user_frames — แจกกรอบซ้ำให้คนเดิมไม่ได้
 *
 * @param {{ force?: boolean, dryRun?: boolean }} [options] force = ปิดทันทีโดยไม่สนว่าครบกำหนดหรือยัง
 */
async function rollover({ force = false, dryRun = false } = {}) {
  return withTransaction(async (client) => {
    // advisory_xact_lock ปลดเองตอนจบ transaction — ไม่มีทางค้างแม้สคริปต์จะถูก kill กลางคัน
    const lock = await client.query('SELECT pg_try_advisory_xact_lock($1) AS got', [ROLLOVER_LOCK_KEY]);
    if (!lock.rows[0].got) return { status: 'locked' };

    const open = await client.query(
      `SELECT id, name_th, started_at,
              (started_at + ($1 || ' days')::interval) <= now() AS due
         FROM seasons WHERE ended_at IS NULL
         LIMIT 1`,
      [String(env.season.lengthDays)]
    );

    // ไม่มีฤดูกาลเปิดอยู่เลย = สถานะที่ไม่ควรเกิด (migration เปิดให้ตั้งแต่ต้น) แต่ถ้าเกิดก็เปิดให้ใหม่
    // ดีกว่าปล่อยไว้ เพราะไม่มีฤดูกาลเปิด = เกมทุกห้องบันทึกสถิติไม่ได้เลย (ดู playerRepository.recordGameResults)
    if (open.rows.length === 0) {
      if (dryRun) return { status: 'would_open_first' };
      const { rows } = await client.query('SELECT count(*)::int AS n FROM seasons');
      const created = await client.query(
        'INSERT INTO seasons (name_th) VALUES ($1) RETURNING id, name_th',
        [nextSeasonName(rows[0].n)]
      );
      return { status: 'opened', opened: created.rows[0] };
    }

    const season = open.rows[0];
    // beta (design.md RM-15): ไม่ปิดฤดูกาล ไม่แจกกรอบ ไม่แตะ started_at — รวมกรณี --force · เปิดฤดูกาลแรกให้ยังทำ (บล็อกด้านบน)
    if (!features.leaderboard) {
      return { status: 'beta_skipped', season: { id: season.id, nameTh: season.name_th, startedAt: season.started_at } };
    }
    if (!season.due && !force) {
      return { status: 'not_due', season: { id: season.id, nameTh: season.name_th, startedAt: season.started_at } };
    }

    // อันดับมาจาก db/rankingQuery.js ตัวเดียวกับที่ playerRepository.findLeaderboard แสดง (RK-4)
    // ไม่งั้นผู้เล่นเห็นตัวเองอันดับ 3 ทั้งฤดูกาลแล้วไม่ได้กรอบ โดยไม่มีทางรู้ว่าทำไม (Open Issue #20)
    // ห้ามเขียน SQL อันดับซ้ำที่นี่ — ทั้งลำดับ ตัวตัดเสมอ RK-2 ตัวตัดสุดท้าย และ is_active อยู่ใน CTE ตัวนั้นแล้ว
    const ranked = await client.query(`WITH ${RANKED_SEASON_CTE} SELECT user_id, rank FROM ranked ORDER BY rank`, [season.id]);

    // กรอบรางวัลอ่านจากตาราง ไม่ได้ hard-code ช่วงอันดับไว้ในโค้ด — เปลี่ยนเกณฑ์ = UPDATE frames
    const rankFrames = await client.query(
      `SELECT code, rank_min, rank_max FROM frames WHERE source = 'rank' AND is_active`
    );

    const awards = [];
    for (const { user_id: userId, rank } of ranked.rows) {
      for (const frame of rankFrames.rows) {
        if (rank >= frame.rank_min && rank <= frame.rank_max) awards.push({ userId, rank, code: frame.code });
      }
    }

    if (dryRun) {
      return { status: 'dry_run', season: { id: season.id, nameTh: season.name_th }, awards };
    }

    // user_frames source='rank' ต้องมี seasonFrames (RM-4 ค)
    for (const award of features.seasonFrames ? awards : []) {
      await client.query(
        `INSERT INTO user_frames (user_id, frame_code, source, season_id)
         VALUES ($1, $2, 'rank', $3)
         ON CONFLICT (user_id, frame_code) DO NOTHING`,
        [award.userId, award.code, season.id]
      );
    }

    await client.query('UPDATE seasons SET ended_at = now() WHERE id = $1', [season.id]);

    const { rows: counted } = await client.query('SELECT count(*)::int AS n FROM seasons');
    const opened = await client.query(
      'INSERT INTO seasons (name_th) VALUES ($1) RETURNING id, name_th',
      [nextSeasonName(counted[0].n)]
    );

    return {
      status: 'rolled',
      closed: { id: season.id, nameTh: season.name_th },
      opened: opened.rows[0],
      ranked: ranked.rows.length,
      awards,
    };
  });
}

module.exports = { rollover, ROLLOVER_LOCK_KEY };
