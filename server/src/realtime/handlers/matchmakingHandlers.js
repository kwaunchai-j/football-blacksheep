const { CLIENT_EVENTS, SERVER_EVENTS } = require('../events');
const { safeHandler, sanitizePid } = require('../socketContext');
const { GameError } = require('../../shared/errors');
const { publicAvatar } = require('../../shared/avatar');
const matchmaking = require('../../game/matchmaking');
const userRepository = require('../../db/repositories/userRepository');
const blockRepository = require('../../db/repositories/blockRepository');
const { playMatch } = require('../flows/matchFlow');
const { broadcastQueueStatus } = require('../flows/queueFlow');

// อ่านรายการบล็อกซ้ำได้สูงสุดกี่รอบเมื่อรายการของตัวเองเปลี่ยนระหว่างอ่าน (security.md #72)
const MAX_BLOCK_READS = 3;

// event ของคิวสุ่มหาผู้เล่น (design.md §3.11) — joinQueue / leaveQueue · server ยิง queueUpdate / matchFound / matchFailed
// ตั้งเกมเมื่อคิวครบอยู่ที่ flows/matchFlow.js

function registerMatchmakingHandlers(ctx, socket) {
  socket.on(
    CLIENT_EVENTS.JOIN_QUEUE,
    safeHandler(socket, async ({ pid: rawPid, queue } = /** @type {{ pid?: string, queue?: string }} */ ({})) => {
      matchmaking.assertQueueOpen(queue); // hard (RM-4 ข) และชื่อที่ไม่มี → ไม่เข้าคิว
      const pid = sanitizePid(rawPid);
      if (!pid) throw new GameError('เซสชันไม่ถูกต้อง กรุณารีเฟรชหน้า');
      if (socket.data.roomCode) throw new GameError('ออกจากห้องปัจจุบันก่อนเข้าคิว');
      const user = await socket.data.userReady;
      // คิวนี้คือคิว standard: **guest และสมาชิกเข้าได้** (design.md MM-2 แก้ 2026-11-25 · GA-4 · จ่ายเท่ากัน MM-13)
      // คิว hard (สมาชิกเท่านั้น) ยังไม่มีโค้ด — เมื่อทำต้องเช็ก isMember (auth/membership.js) ห้ามเช็กแค่ว่ามี userId (R-16)
      // `!user` เหลือไว้กันกรณีผิดปกติ (ทุก socket ผ่านด่าน token แล้ว)
      if (!user) throw new GameError('กรุณาเข้าสู่ระบบก่อน');
      await matchmaking.assertCanAfford(user.id); // MM-11
      const row = (await userRepository.findById(user.id)) || user;
      // คนที่บล็อกกัน (ทั้งสองทิศ) ไม่ถูกจับคู่ (BL-3) · การบล็อกของตัวเองเปลี่ยนระหว่างอ่าน → อ่านใหม่ แบบมีเพดานรอบ
      // ครบเพดานแล้วยังเปลี่ยน = ไม่ให้เข้าคิว (ดีกว่าเข้าด้วยรายการเก่าแล้วจับคู่คนที่บล็อกกัน)
      let excluded;
      for (let attempt = 1; !excluded; attempt += 1) {
        const epoch = matchmaking.blockEpoch(user.id);
        const related = await blockRepository.relatedIds(user.id);
        if (epoch === matchmaking.blockEpoch(user.id)) excluded = related;
        else if (attempt >= MAX_BLOCK_READS) throw new GameError('รายการบล็อกกำลังเปลี่ยน ลองเข้าคิวอีกครั้ง');
      }
      // ระหว่าง await ข้างบน socket อาจหลุด (disconnect ผ่านไปแล้ว จะไม่มีใครถอดออกจากคิวให้) หรือเข้าห้องไปแล้ว
      if (!socket.connected) return;
      if (socket.data.roomCode) throw new GameError('ออกจากห้องปัจจุบันก่อนเข้าคิว');

      // บัญชีเดิมอยู่ในคิวด้วย socket อื่นอยู่แล้ว → socket นี้รับช่วง (enqueue) · บอกตัวเก่าถ้ายังต่ออยู่ ไม่ให้ค้างหน้ารอคิว
      const heldBy = matchmaking.snapshot().find((q) => String(q.userId) === String(user.id))?.socketId;
      const matched = matchmaking.enqueue({
        userId: user.id,
        pid,
        socketId: socket.id,
        publicName: row.public_name, // แถวสด ไม่ใช่ค่าตอนต่อ socket (review.md #127)
        avatar: publicAvatar(row),
        excluded,
      });
      socket.data.inQueue = true;
      socket.data.queueTakenOver = false;
      if (heldBy) {
        const old = ctx.io.sockets.sockets.get(heldBy);
        if (old) old.data.queueTakenOver = true; // leaveQueue ที่ตามมาจากตัวเก่าห้ามถอนแถวของตัวใหม่ (review.md #145)
        ctx.io.to(heldBy).emit(SERVER_EVENTS.QUEUE_LEFT, {});
      }
      if (!matched) {
        broadcastQueueStatus(ctx);
        return;
      }
      await playMatch(ctx, matched);
      broadcastQueueStatus(ctx);
    })
  );

  socket.on(
    CLIENT_EVENTS.LEAVE_QUEUE,
    safeHandler(socket, async () => {
      const user = await socket.data.userReady;
      // ถอนทั้งบัญชี (เผื่อแถวยังผูกกับ socket ที่ตายไปแล้ว) ยกเว้น socket ที่ถูกรับช่วงไปแล้ว — ถอนได้แค่แถวของตัวเอง
      if (user && !socket.data.queueTakenOver) matchmaking.dequeueByUser(user.id);
      else matchmaking.dequeueBySocket(socket.id);
      socket.data.inQueue = false;
      socket.emit(SERVER_EVENTS.QUEUE_LEFT, {});
      broadcastQueueStatus(ctx);
    })
  );

  // เน็ตหลุด/ปิดแท็บระหว่างรอคิว — ออกจากคิวเงียบ ๆ (รอคิวฟรี ไม่มีอะไรให้เสีย · MM-3)
  socket.on(CLIENT_EVENTS.DISCONNECT, () => {
    if (matchmaking.dequeueBySocket(socket.id)) broadcastQueueStatus(ctx);
  });
}

module.exports = registerMatchmakingHandlers;
