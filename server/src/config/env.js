const path = require('path');

// รากของ repo (โฟลเดอร์ที่มี .env, docker-compose.yml, client/, server/)
const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');

require('dotenv').config({ path: path.join(ROOT_DIR, '.env') });

function parseList(value) {
  return String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseBoolean(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

// จุดเดียวในระบบที่อ่าน process.env — โมดูลอื่นให้ require ไฟล์นี้แทน
// เพื่อให้รู้ได้ทันทีว่าแอปใช้ค่า config อะไรบ้าง และเปลี่ยนที่มาของค่าได้ที่เดียว
const env = {
  rootDir: ROOT_DIR,
  nodeEnv,
  isProduction,
  port: parseInteger(process.env.PORT, 3000),
  databaseUrl: process.env.DATABASE_URL || '',
  adminKey: process.env.ADMIN_KEY || '',
  corsOrigins: parseList(process.env.CORS_ORIGIN),
  // URL สาธารณะของเว็บ ใช้ประกอบลิงก์ที่ผู้ใช้ถูกส่งกลับมาหลังจ่ายเงิน
  publicUrl: (process.env.PUBLIC_URL || '').replace(/\/+$/, ''),
  // จำนวนชั้นของ reverse proxy (nginx/cloudflare) ที่อยู่หน้าแอป
  // ต้องตั้งให้ถูก ไม่งั้น rate limit อ่าน IP ผิด (เห็นเป็น IP ของ proxy ทุกคน = แบนยกเข่ง)
  trustProxy: parseInteger(process.env.TRUST_PROXY, 0),

  // ----- ระบบสมาชิก -----
  jwtSecret: process.env.JWT_SECRET || '',
  jwtTtlSeconds: parseInteger(process.env.JWT_TTL_SECONDS, 60 * 60 * 24 * 30), // 30 วัน
  // cookie ต้องเป็น secure บน production เสมอ (ส่งผ่าน https เท่านั้น)
  cookieSecure: parseBoolean(process.env.COOKIE_SECURE, isProduction),
  // Client ID ของ Google OAuth — ไม่ใช่ความลับ (ฝัง client-side ได้ตามปกติของ Google Identity Services)
  // ใช้ตรวจ audience ตอน verify id token ฝั่ง server ด้วย
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',

  // ----- ระบบเหรียญ -----
  coins: {
    roomCost: parseInteger(process.env.COIN_ROOM_COST, 3), // สร้างห้อง 1 ครั้ง หักกี่เหรียญ
    signupBonus: parseInteger(process.env.COIN_SIGNUP_BONUS, 3), // แถมตอนสมัคร ให้ลองเล่นได้ทันที 1 ห้อง
    adReward: parseInteger(process.env.COIN_AD_REWARD, 1), // ดูโฆษณาจบ 1 ครั้ง ได้กี่เหรียญ
  },

  // ----- ฤดูกาลของตารางคะแนน -----
  season: {
    // ความยาวหนึ่งฤดูกาล ใช้ตัดสินว่าถึงเวลาปิดหรือยังตอน season:rollover ถูกเรียก
    // cron ตั้งให้เรียกถี่กว่านี้ได้ (เช่นวันละครั้ง) สคริปต์จะไม่ทำอะไรจนกว่าจะครบกำหนดจริง
    lengthDays: parseInteger(process.env.SEASON_LENGTH_DAYS, 30),
  },

  // ----- โฆษณา -----
  ads: {
    // AdSense: โฆษณา display ธรรมดา (ห้ามใช้ทำ rewarded ad เด็ดขาด ผิดนโยบาย incentivized traffic)
    adsenseClient: process.env.ADSENSE_CLIENT || '', // ca-pub-xxxxxxxxxxxxxxxx
    adsenseSlotLobby: process.env.ADSENSE_SLOT_LOBBY || '',
    adsenseSlotResult: process.env.ADSENSE_SLOT_RESULT || '',
    // Google Ad Manager: rewarded ad ที่ "อนุญาต" ให้แลกของรางวัลได้อย่างถูกนโยบาย
    gamNetworkCode: process.env.GAM_NETWORK_CODE || '',
    gamRewardedAdUnit: process.env.GAM_REWARDED_AD_UNIT || '', // /network/ad-unit-path
    // เปิดโหมดจำลองโฆษณาไว้เทสต์ครบ flow ก่อน GAM อนุมัติ (ห้ามเปิดบน production)
    mockRewarded: parseBoolean(process.env.AD_MOCK_REWARDED, !isProduction),
    // กันฟาร์มเหรียญ
    rewardDailyCap: parseInteger(process.env.AD_REWARD_DAILY_CAP, 10), // ดูได้กี่ครั้ง/วัน/บัญชี
    rewardCooldownSeconds: parseInteger(process.env.AD_REWARD_COOLDOWN_SECONDS, 60),
    rewardMinWatchSeconds: parseInteger(process.env.AD_REWARD_MIN_WATCH_SECONDS, 5),
    rewardTicketTtlSeconds: parseInteger(process.env.AD_REWARD_TICKET_TTL_SECONDS, 600),
  },

  // ----- เติมเงิน (Omise) -----
  omise: {
    publicKey: process.env.OMISE_PUBLIC_KEY || '', // pkey_... ใช้ฝั่ง browser ได้ (ไม่ลับ)
    secretKey: process.env.OMISE_SECRET_KEY || '', // skey_... ห้ามหลุดออกจาก server เด็ดขาด
    apiBase: process.env.OMISE_API_BASE || 'https://api.omise.co',
    apiVersion: process.env.OMISE_API_VERSION || '2019-05-29',
  },

  // ผลลัพธ์ build ของ frontend ที่ backend เอามาเสิร์ฟเป็นไฟล์ static
  clientDistDir: process.env.CLIENT_DIST_DIR
    ? path.resolve(ROOT_DIR, process.env.CLIENT_DIST_DIR)
    : path.join(ROOT_DIR, 'client', 'dist'),
};

// ค่าที่ถ้าตั้งผิดบน production แล้วระบบไม่ปลอดภัย ต้องหยุดตั้งแต่บูต ไม่ใช่แค่เตือน
// (เตือนเฉยๆ = ขึ้น production ไปทั้งอย่างนั้นแล้วค่อยรู้ตอนโดนเจาะ)
const FATAL_IN_PRODUCTION = [
  { ok: () => env.databaseUrl, message: 'DATABASE_URL' },
  { ok: () => env.jwtSecret.length >= 32, message: 'JWT_SECRET (ต้องยาวอย่างน้อย 32 ตัวอักษร)' },
  { ok: () => env.adminKey.length >= 16, message: 'ADMIN_KEY (ต้องยาวอย่างน้อย 16 ตัวอักษร)' },
  { ok: () => !env.ads.mockRewarded, message: 'AD_MOCK_REWARDED ต้องปิด (ไม่งั้นแจกเหรียญฟรีไม่จำกัด)' },
  { ok: () => env.googleClientId, message: 'GOOGLE_CLIENT_ID (ต้องตั้งค่าเพื่อให้ระบบสมาชิกใช้งานได้)' },
];

function validateEnv(logger) {
  if (env.isProduction) {
    const problems = FATAL_IN_PRODUCTION.filter((rule) => !rule.ok()).map((rule) => rule.message);
    if (problems.length > 0) {
      logger.error(`ตั้งค่า environment ไม่ครบสำหรับ production: ${problems.join(', ')} (ดู .env.example)`);
      process.exit(1);
    }
    return;
  }

  // ตอน dev เตือนอย่างเดียว ให้รันโปรเจกต์ได้โดยยังไม่ต้องตั้งค่าครบทุกอย่าง
  if (!env.databaseUrl) logger.warn('ยังไม่ได้ตั้งค่า DATABASE_URL — คำสั่งที่ต้องใช้ฐานข้อมูลจะล้มเหลว (ดู .env.example)');
  if (!env.adminKey) logger.warn('ยังไม่ได้ตั้งค่า ADMIN_KEY — หน้าแอดมิน /admin.html จะใช้งานไม่ได้');
  if (!env.jwtSecret) logger.warn('ยังไม่ได้ตั้งค่า JWT_SECRET — ระบบสมาชิก/เหรียญจะใช้งานไม่ได้');
  if (!env.googleClientId) logger.warn('ยังไม่ได้ตั้งค่า GOOGLE_CLIENT_ID — ล็อกอินด้วย Google จะใช้งานไม่ได้');
  if (!env.omise.secretKey) logger.warn('ยังไม่ได้ตั้งค่า OMISE_SECRET_KEY — การเติมเงินจะใช้งานไม่ได้');
  if (env.ads.mockRewarded) logger.warn('AD_MOCK_REWARDED เปิดอยู่ — ปุ่มดูโฆษณาเป็นโฆษณาจำลอง (ห้ามเปิดบน production)');
}

module.exports = { env, validateEnv };
