const frameRepository = require('../db/repositories/frameRepository');
const { features } = require('../config/features');
const betaFrameNotifier = require('../realtime/betaFrameNotifier');
const logger = require('../shared/logger');

// กรอบ beta: ผู้เล่นทุกคน (รวม guest) ที่ยังอยู่ในห้องตอนประกาศผลได้ทันที (design.md §3.17 RM-17 · plan.md T-2715)
//
// · เรียกจาก persistOutcome ของทั้ง 3 โหมด **นอกการบันทึกสถิติ** — ไม่อ่าน/ไม่พึ่ง season_game_results / player_season_stats
//   (ใน beta ตารางเหล่านั้นไม่ถูกเขียนเลย)
// · ใช้ userId จากแถว users ของผู้เล่น — **ไม่ใช่เงื่อนไข "เป็นสมาชิก"** (ต่างจากสถิติ RK-12)
// · แจกไม่สำเร็จต้องไม่ทำให้การจบเกมล้ม (try/catch ต่อคน + log) · ไม่แตะเหรียญ · ไม่มีการให้ย้อนหลัง
// · เพิ่งได้ครั้งแรก (RETURNING ของ INSERT) → socket `betaFrameGranted { frameCode }` ถึง user:<id> ของคนนั้นเท่านั้น (T-2722 · RM-17)
const BETA_FRAME_CODE = 'beta_tester';

/**
 * @param {import('./Room')} room
 * @param {string[]} pids ผู้เล่นที่ "เล่นจบ" เกมนี้
 */
async function awardBetaFrames(room, pids) {
  if (!features.betaFrame) return;
  for (const pid of pids) {
    const player = room.players.get(pid);
    if (!player?.userId) continue;
    try {
      const { equipped, newlyGranted, frameCode } = await frameRepository.grantEventFrame(player.userId, BETA_FRAME_CODE);
      // guest ถูกใส่กรอบให้อัตโนมัติ — อัปเดตอวาตาร์ในห้องนี้ด้วย ผู้เล่นคนอื่นจะเห็นกรอบใน payload ถัดไป
      if (equipped && player.avatar) player.avatar = { ...player.avatar, frameCode: BETA_FRAME_CODE };
      // เพิ่งได้ครั้งแรก = แจ้งเจ้าของบัญชีคนเดียว **หลัง COMMIT** (grantEventFrame คืนค่าหลังทรานแซกชันจบแล้ว) · ไม่ใส่ใน payload ผลเกมของห้อง
      // ส่งไม่สำเร็จก็ไม่ล้มการจบเกม (notifier กลืนข้อผิดพลาดเอง) · ล้ม/ได้แล้วครั้งก่อน = ไม่มี event
      if (newlyGranted) betaFrameNotifier.emitBetaFrameGranted(player.userId, frameCode);
    } catch (err) {
      logger.error(`แจกกรอบ beta ให้ user ${player.userId} ไม่สำเร็จ:`, err.message);
    }
  }
}

module.exports = { awardBetaFrames, BETA_FRAME_CODE };
