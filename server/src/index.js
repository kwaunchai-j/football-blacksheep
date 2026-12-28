const createApp = require('./app');
const createRealtimeServer = require('./realtime');
const { env, validateEnv } = require('./config/env');
const { closePool } = require('./db/pool');
const { getStatus, isProductionTarget } = require('./db/migrate');
const logger = require('./shared/logger');
const { createHttpServer } = require('./shared/httpLimits');
const accountDeletion = require('./account/accountDeletion');

// ด่านตอนบูต (design.md §4.2 MR-12 · plan.md T-2506): ฐานต้องตรงกับไฟล์ใน db/migrations/ — เทียบด้วยโมดูลเดียวกับ
// runner (db/migrate.js getStatus) ห้ามเขียนตรรกะซ้ำที่นี่ · ไม่มีตาราง / มีไฟล์ค้าง / checksum ไม่ตรง:
//   production (NODE_ENV=production หรือ host ของ DATABASE_URL ไม่ใช่ local — MR-10) → log error แล้ว exit 1
//   อื่น ๆ → log warning แล้วเริ่มต่อ
// **server ห้ามรัน migration เอง** — migrate เป็นขั้น deploy ที่คนเห็น (`npm run db:migrate`) ไม่ใช่ผลข้างเคียงของการบูต
// ด่านนี้ทำให้ "T-1301 + T-1302 ขึ้นพร้อมกัน" ถูกบังคับด้วยเครื่อง: โค้ดที่ต้องการ schema ใหม่ไม่ขึ้นบนฐานที่ยังไม่ migrate
// ตรวจสถานะไม่ได้ (ต่อฐานไม่ติด ฯลฯ): บน production ถือว่าไม่ผ่านเช่นกัน — ยืนยันไม่ได้ว่าฐานตรงกับโค้ด
async function checkMigrations() {
  const production = isProductionTarget({ nodeEnv: env.nodeEnv, databaseUrl: env.databaseUrl });
  /** @type {string[]} */
  let problems;
  try {
    problems = (await getStatus({ connectionString: env.databaseUrl })).problems;
  } catch (err) {
    problems = [`ตรวจสถานะ migration ไม่ได้: ${err.message}`];
  }
  if (problems.length === 0) return;
  for (const problem of problems) {
    if (production) logger.error(`migration ไม่ตรงกับโค้ด: ${problem}`);
    else logger.warn(`migration ไม่ตรงกับโค้ด: ${problem}`);
  }
  if (production) {
    logger.error('ไม่เริ่ม server บน production เมื่อฐานไม่ตรงกับ migration — รัน `npm run db:migrate` (ดู --dry-run ก่อน) แล้วเริ่มใหม่');
    process.exit(1);
  }
  logger.warn('เริ่ม server ต่อ (ไม่ใช่ production) — ฟีเจอร์ที่ต้องใช้ schema ใหม่อาจล้มจนกว่าจะรัน `npm run db:migrate`');
}

// จุดเริ่มต้นของ backend: ประกอบ express + socket.io เข้าด้วยกันแล้วเปิดพอร์ต
async function bootstrap() {
  validateEnv(logger);
  await checkMigrations();

  const app = createApp();
  const server = createHttpServer(app); // ตั้งเวลารับคำขอ (security.md #79)
  const { io } = createRealtimeServer(server);

  // บัญชีที่ครบกำหนดลบระหว่าง server หลับ (design.md DL-6 ข้อ 1) — หลังด่าน migration · ไม่บล็อก listen
  accountDeletion.maybeSweep();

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

bootstrap().catch((err) => {
  logger.error('เริ่ม server ไม่สำเร็จ:', err.message);
  process.exit(1);
});
