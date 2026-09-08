const http = require('http');
const createApp = require('./app');
const createRealtimeServer = require('./realtime');
const { env, validateEnv } = require('./config/env');
const { closePool } = require('./db/pool');
const logger = require('./shared/logger');

// จุดเริ่มต้นของ backend: ประกอบ express + socket.io เข้าด้วยกันแล้วเปิดพอร์ต
function bootstrap() {
  validateEnv(logger);

  const app = createApp();
  const server = http.createServer(app);
  const { io } = createRealtimeServer(server);

  server.listen(env.port, () => {
    logger.info(`เกมแกะดำฟุตบอล กำลังทำงานที่ http://localhost:${env.port}`);
  });

  registerShutdownHooks(server, io);
  return server;
}

// ปิด connection ค้างให้เรียบร้อยก่อนดับ process (สำคัญตอน deploy/restart)
function registerShutdownHooks(server, io) {
  let shuttingDown = false;
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, async () => {
      if (shuttingDown) return;
      shuttingDown = true;
      logger.info(`ได้รับสัญญาณ ${signal} กำลังปิดเซิร์ฟเวอร์...`);

      // ปิด socket.io ก่อนเสมอ — ไม่งั้น WebSocket connection ที่ยังต่ออยู่จะกัน server.close()
      // ไม่ให้ callback ทำงานเลย (Node ไม่ตัด connection ที่เปิดค้างให้เองตอน .close())
      await new Promise((resolve) => io.close(resolve));
      await /** @type {Promise<void>} */ (new Promise((resolve) => {
        server.close(resolve);
        // เผื่อ keep-alive connection ธรรมดา (เช่น REST client) ที่ไม่ยอมปิดเองภายในเวลาอันควร
        setTimeout(() => {
          server.closeAllConnections?.();
          resolve();
        }, 5000);
      }));

      try {
        await closePool();
      } catch (err) {
        logger.error('ปิด connection pool ไม่สำเร็จ:', err.message);
      }
      process.exit(0);
    });
  }
}

bootstrap();
