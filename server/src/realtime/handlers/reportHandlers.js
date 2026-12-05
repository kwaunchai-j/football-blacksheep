const { CLIENT_EVENTS, SERVER_EVENTS } = require('../events');
const { safeHandler, requireSocketSession, sanitizePid } = require('../socketContext');
const { GameError } = require('../../shared/errors');
const reportRepository = require('../../db/repositories/reportRepository');
const logger = require('../../shared/logger');
const { env } = require('../../config/env');

// รายงานผู้เล่น (design.md §3.12 MD-3, MD-5, MD-6, MD-9 · requirement.md F-12)
//
// ทำเป็น socket event ไม่ใช่ POST /api/reports (plan.md T-1003 เขียนไว้เป็น HTTP) เพราะ:
//   · ตัวตนของ guest (pid) ผูกกับ session ของ socket ที่ server ยืนยันแล้ว — ทาง HTTP client จะยัด pid ใครก็ได้
//   · ห้องและคำใบ้ดิบอยู่ในหน่วยความจำของชั้น realtime (RoomManager) ซึ่ง HTTP ไม่มีทางเข้าถึง
// สิ่งที่ T-1003 ต้องการ (guest กดได้ · เก็บค่าดิบใน context_text · ไม่ส่งค่าดิบกลับ) ครบเหมือนกัน
function registerReportHandlers(ctx, socket) {
  socket.on(
    CLIENT_EVENTS.REPORT_PLAYER,
    safeHandler(socket, async ({ reportedId } = /** @type {{ reportedId?: string }} */ ({})) => {
      // ตัวตนผู้รายงานมาจากบัญชีของ socket (handshake) — ต้อง await ก่อนตรวจเพดาน เพื่อให้ "ตรวจแล้วจอง" ข้างล่างไม่มี await คั่น
      const reporter = await socket.data.userReady;
      const { code, pid } = requireSocketSession(socket);
      const room = ctx.rooms.requireRoom(code);
      const targetPid = sanitizePid(reportedId);
      if (!targetPid || targetPid === pid) throw new GameError('เลือกผู้เล่นที่ต้องการรายงาน');
      const target = room.players.get(targetPid);
      if (!target) throw new GameError('ไม่พบผู้เล่นคนนี้ในห้อง');

      // เพดานต่อผู้รายงานต่อห้อง (MD-9 · REPORT_LIMIT_PER_REPORTER) — กันคนนัดกันถล่มรายงานคนที่ไม่ผิด ไม่ใช่กันคนรายงานจริง
      // นับต่อ "บัญชี" ไม่ใช่ pid: pid เป็นค่าที่ client สุ่มเอง ออกแล้วเข้าใหม่ด้วย pid ใหม่ต้องไม่ได้โควตาใหม่
      const reporterKey = String(reporter.id);
      const used = room.reportCounts.get(reporterKey) || 0;
      const limit = env.reports.limitPerReporter;
      if (used >= limit) {
        throw new GameError(`รายงานได้สูงสุด ${limit} ครั้งต่อห้อง`);
      }
      // จองก่อนเขียนฐาน (กันยิงรัวทะลุเพดาน) แล้วคืนถ้าเขียนไม่สำเร็จ — รายงานที่ไม่ถูกบันทึกต้องไม่กินโควตา
      room.reportCounts.set(reporterKey, used + 1);

      // ค่าดิบก่อนเซ็นเซอร์ของคำใบ้ที่คนถูกรายงานพิมพ์ในห้องนี้ (MD-3) — ไปถึงหน้าแอดมินเท่านั้น
      const raw = room.rawCluesOf(targetPid);
      try {
        await reportRepository.insert({
          reporterUserId: reporter.id,
          reporterPid: pid,
          reportedUserId: target.userId ?? null,
          reportedPid: targetPid,
          reportedName: target.nickname,
          roomCode: code,
          contextText: raw.length > 0 ? raw.join('\n') : null,
        });
      } catch (err) {
        room.reportCounts.set(reporterKey, room.reportCounts.get(reporterKey) - 1);
        logger.error('บันทึกรายงานไม่สำเร็จ:', err.message);
        throw new GameError('ส่งรายงานไม่สำเร็จ ลองอีกครั้ง'); // ไม่ส่งข้อความ error ของฐานให้ผู้เล่น
      }
      // ไม่สัญญาว่าจะมีการลงโทษ — รายงานเป็น log ให้คนดู (MD-6) และบังคับใช้กับ guest ไม่ได้ (R-13)
      socket.emit(SERVER_EVENTS.PLAYER_REPORTED, {
        reportedName: target.nickname,
        remaining: limit - used - 1,
        message: 'ส่งรายงานให้ทีมงานตรวจแล้ว ขอบคุณที่ช่วยดูแลชุมชน',
      });
    })
  );
}

module.exports = registerReportHandlers;
