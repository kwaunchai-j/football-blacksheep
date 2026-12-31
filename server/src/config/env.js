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

// commit ที่กำลังรัน — Render ใส่ RENDER_GIT_COMMIT (SHA เต็ม) ให้เองตอน build/รัน · ใช้ดูว่าเวอร์ชันไหนขึ้นอยู่ (deploy.md §14)
// รับเฉพาะ hex 7–40 ตัว แล้วตัดเหลือ 7 ตัว · ค่าอื่น/ไม่มี = null (รันบนเครื่อง) — ไม่สะท้อนค่า env ที่ไม่ใช่ SHA ออกไปทาง /api/health
function parseGitCommit(value) {
  const raw = String(value || '').trim();
  return /^[0-9a-f]{7,40}$/i.test(raw) ? raw.slice(0, 7).toLowerCase() : null;
}

// ค่าที่ตั้งผิดแล้วระบบพังเงียบๆ ต้องดังตั้งแต่ตอนโหลด config ไม่ใช่ตอนบูตเซิร์ฟเวอร์
// เพราะสคริปต์ cron (season-rollover) ไม่ได้เรียก validateEnv() — มันแค่ require ไฟล์นี้แล้วยิงฐานข้อมูลเลย
function parsePositiveInteger(value, fallback, name) {
  if (value === undefined || value === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) {
    throw new Error(`${name} ต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป (ได้รับ "${value}")`);
  }
  return parsed;
}

// ต่างจาก parsePositiveInteger: ไม่ตั้ง/ค่าผิดรูป → ใช้ค่าตั้งต้น ไม่ล้มการบูต · รับเฉพาะเลขจำนวนเต็มบวกล้วน ("5abc" "1.5" ไม่นับ)
function positiveIntegerOrDefault(value, fallback) {
  const parsed = /^\d+$/.test(value || '') ? Number(value) : 0;
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseBoolean(value, fallback) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

// NODE_ENV ชั้นโค้ด (design.md MA-7 · plan.md T-1313 · UQ-25 · security.md #42 #23): ต้องเป็น development / test / production
// **ตรงตัว** — ไม่ตัดช่องว่าง ไม่แปลงตัวพิมพ์ · ไม่ตั้ง (undefined) = development · ค่าอื่นทุกค่า (staging · Production ·
// "production " · prod · สตริงว่าง) → ไม่บูต (throw ตอนโหลด) เพราะถ้าสะกดใกล้เคียงแล้วถูกมองเป็น "ไม่ใช่ production"
// ด่าน FATAL_IN_PRODUCTION ทั้งชุดจะถูกหลบเงียบ ๆ · ตรวจที่ไฟล์นี้ตอนโหลด จึงครอบทุกทางเข้าที่ require config/env
// (server · db:migrate/db:init · db:seed · season:rollover) ไม่ใช่เฉพาะ validateEnv ของ server
const ALLOWED_NODE_ENVS = ['development', 'test', 'production'];
function resolveNodeEnv(raw) {
  if (raw === undefined) return 'development';
  if (!ALLOWED_NODE_ENVS.includes(raw)) {
    throw new Error(`NODE_ENV ไม่ถูกต้อง: ${JSON.stringify(raw)} — ต้องเป็นหนึ่งใน ${ALLOWED_NODE_ENVS.join(' · ')} ตรงตัว (ไม่ตัดช่องว่าง ไม่แปลงตัวพิมพ์) หรือไม่ตั้งเลย (= development)`);
  }
  return raw;
}

// ถอดรหัสกุญแจที่เขียนเป็น hex หรือ base64/base64url เป็นไบต์ — รูปอื่น (หรือว่าง) = ไม่มีไบต์ (ใช้ตัดสิน "สั้นกว่า 32 ไบต์")
// สตริงที่เป็นอักขระ hex ล้วนความยาวคู่ถือเป็น hex (ตีความแบบสั้นกว่า = เข้มกว่า)
function decodeSecretBytes(value) {
  const v = String(value || '');
  if (!v) return Buffer.alloc(0);
  if (/^(?:[0-9a-fA-F]{2})+$/.test(v)) return Buffer.from(v, 'hex');
  if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(v)) return Buffer.from(v, 'base64');
  return Buffer.alloc(0);
}

// กุญแจที่เอนโทรปีต่ำชัด ๆ (security.md #45a): สตริงที่เป็นอักขระตัวเดียวซ้ำทั้งหมด (aaaa… · 0000… · AAAA…) หรือถอดรหัสแล้วทุกไบต์เท่ากัน
// (เช่น hex 00…0 / aa…a · base64 AAAA… = ศูนย์ล้วน) — ไม่ใช่การวัดเอนโทรปี แค่กันค่าที่เดาได้แน่นอน · ใช้กับ APPLE_NONCE_SECRET
function isLowEntropySecret(raw, bytes) {
  const v = String(raw || '');
  if (v.length > 0 && new Set(v).size === 1) return true;
  return bytes.length > 0 && bytes.every((b) => b === bytes[0]);
}

// RELEASE_MODE (design.md §3.17 RM-2 · plan.md T-2701): `beta` / `full` ตรงตัว (ไม่ตัดช่องว่าง ไม่แปลงตัวพิมพ์) ·
// ไม่ตั้ง = `beta` (ล้มไปทางปลอดภัยกว่า: ไม่มีเงิน ไม่มีเหรียญ) · ค่าอื่นทุกค่า → ไม่บูต · ตรวจตอนโหลดจึงครอบทุกทางเข้า
// โค้ดอื่นห้ามอ่านค่านี้ตรง — อ่านจาก config/features.js เท่านั้น
const ALLOWED_RELEASE_MODES = ['beta', 'full'];
function resolveReleaseMode(raw) {
  if (raw === undefined) return 'beta';
  if (!ALLOWED_RELEASE_MODES.includes(raw)) {
    throw new Error(`RELEASE_MODE ไม่ถูกต้อง: ${JSON.stringify(raw)} — ต้องเป็น ${ALLOWED_RELEASE_MODES.join(' หรือ ')} ตรงตัว หรือไม่ตั้งเลย (= beta)`);
  }
  return raw;
}

// GAME_MODE_WHOAMI (design.md RM-18 · plan.md T-2719): `auto` / `on` / `off` ตรงตัว (ไม่ตัดช่องว่าง ไม่แปลงตัวพิมพ์) ·
// ไม่ตั้ง = `auto` (ตามโหมดปล่อย: beta ปิด · full เปิด) · ค่าอื่นทุกค่า (On · yes · "off ") → ไม่บูต · ตรวจตอนโหลดจึงครอบทุกทางเข้า
// ค่าที่ได้ไปตัดสินที่ config/features.js เท่านั้น — โค้ดอื่นอ่าน features.whoami ห้ามอ่านค่านี้ตรง
const ALLOWED_GAME_MODE_SWITCHES = ['auto', 'on', 'off', 'web']; // web = เปิดเฉพาะบนเว็บ (ผู้ใช้สั่ง 2026-12-31)
function resolveGameModeWhoami(raw) {
  if (raw === undefined) return 'auto';
  if (!ALLOWED_GAME_MODE_SWITCHES.includes(raw)) {
    throw new Error(`GAME_MODE_WHOAMI ไม่ถูกต้อง: ${JSON.stringify(raw)} — ต้องเป็น ${ALLOWED_GAME_MODE_SWITCHES.join(' · ')} ตรงตัว (ไม่ตัดช่องว่าง ไม่แปลงตัวพิมพ์) หรือไม่ตั้งเลย (= auto)`);
  }
  return raw;
}

const nodeEnv = resolveNodeEnv(process.env.NODE_ENV);
const releaseMode = resolveReleaseMode(process.env.RELEASE_MODE);
const gameModeWhoami = resolveGameModeWhoami(process.env.GAME_MODE_WHOAMI);
const isProduction = nodeEnv === 'production';

// จุดเดียวในระบบที่อ่าน process.env — โมดูลอื่นให้ require ไฟล์นี้แทน
// เพื่อให้รู้ได้ทันทีว่าแอปใช้ค่า config อะไรบ้าง และเปลี่ยนที่มาของค่าได้ที่เดียว
const env = {
  rootDir: ROOT_DIR,
  nodeEnv,
  isProduction,
  releaseMode,
  gameModeWhoami, // 'auto' | 'on' | 'off' | 'web' — ใช้ผ่าน config/features.js เท่านั้น (RM-18)
  port: parseInteger(process.env.PORT, 3000),
  databaseUrl: process.env.DATABASE_URL || '',
  adminKey: process.env.ADMIN_KEY || '',
  // ไม่มี CORS_ORIGIN แล้ว (design.md MA-10 · T-1307): แอป native ไม่ผ่าน CORS ของเบราว์เซอร์ จึงไม่เปิด CORS ที่ไหนเลย
  // URL สาธารณะของ server — ใช้ประกอบ URL callback ของ SSV และของสโตร์ (design.md MA-10 คงไว้ · ไม่ใช่ของเว็บ)
  publicUrl: (process.env.PUBLIC_URL || '').replace(/\/+$/, ''),
  // จำนวนชั้นของ reverse proxy (nginx/cloudflare) ที่อยู่หน้าแอป
  // ต้องตั้งให้ถูก ไม่งั้น rate limit อ่าน IP ผิด (เห็นเป็น IP ของ proxy ทุกคน = แบนยกเข่ง)
  trustProxy: parseInteger(process.env.TRUST_PROXY, 0),
  // แอปรุ่นเว็บ (web/webApp.js) — โฟลเดอร์ที่ export ไว้ (path เทียบจากรากของ repo เช่น mobile/dist) · ว่าง = ไม่เสิร์ฟหน้าเว็บ
  webAppDir: process.env.WEB_APP_DIR ? path.resolve(ROOT_DIR, process.env.WEB_APP_DIR) : '',
  // ปุ่ม Google บนเว็บ — ค่าตั้งต้นปิด · เปิดเมื่อเพิ่ม origin ของเว็บใน Google Cloud แล้ว (ผ่อน CSP ของหน้าเว็บเฉพาะตอนเปิด)
  webGoogleSignIn: parseBoolean(process.env.WEB_GOOGLE_SIGNIN, false),
  gitCommit: parseGitCommit(process.env.RENDER_GIT_COMMIT), // ส่งออกทาง GET /api/health เท่านั้น

  // ----- ระบบสมาชิก -----
  jwtSecret: process.env.JWT_SECRET || '',
  jwtTtlSeconds: parseInteger(process.env.JWT_TTL_SECONDS, 60 * 60 * 24 * 30), // 30 วัน
  // auth เป็น Bearer token ใน header (design.md MA-4) — ไม่มี cookie แล้ว จึงไม่มี COOKIE_SECURE
  // Client ID ของ Google OAuth ที่ server ยอมรับเป็น audience ของ ID token (design.md MA-7) — ไม่ใช่ความลับ
  // รายการคั่นจุลภาค: แอป iOS และ Android ใช้ client ID คนละตัว · token ที่ aud ไม่อยู่ในรายการนี้ถูกปฏิเสธ
  // GOOGLE_CLIENT_ID เดี่ยวของเว็บเลิกใช้แล้ว
  googleClientIds: parseList(process.env.GOOGLE_CLIENT_IDS),
  // Sign in with Apple (design.md MA-8): aud ของ identity token = bundle id ของแอป · ไม่ใช่ความลับ
  apple: {
    bundleId: (process.env.APPLE_BUNDLE_ID || '').trim(),
    // กุญแจเซ็น nonce ของ Apple แบบ HMAC (MA-8 ข้อ 1 · T-1312) — **ลับ** · สุ่ม ≥ 32 ไบต์เขียนเป็น hex/base64 · **แยกจาก JWT_SECRET**
    // · production ว่าง/สั้นกว่า 32 ไบต์/มี changeme/ซ้ำ JWT_SECRET = ไม่บูต · นอก production ไม่ตั้ง = nonce ใช้กุญแจสุ่มประจำ process
    nonceSecret: process.env.APPLE_NONCE_SECRET || '',
    nonceSecretBytes: decodeSecretBytes(process.env.APPLE_NONCE_SECRET),
    // ยกเลิกสิทธิ์ Sign in with Apple ตอนลบบัญชี (design.md DL-4) — ไม่ตั้ง = การลบยังเดินต่อ แต่ revoke นับว่าไม่สำเร็จ · privateKey **ลับ** (ไฟล์ .p8 · ใส่ \n แทนขึ้นบรรทัดได้)
    teamId: (process.env.APPLE_TEAM_ID || '').trim(),
    keyId: (process.env.APPLE_KEY_ID || '').trim(),
    privateKey: (process.env.APPLE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
  },
  // หน้าเว็บสาธารณะ (design.md PP-1) — ไม่มีค่าตั้งต้น: ไม่ตั้ง = /privacy และ /account/delete ตอบ 503
  privacy: {
    developerName: (process.env.PRIVACY_DEVELOPER_NAME || '').trim(),
    contactEmail: (process.env.PRIVACY_CONTACT_EMAIL || '').trim(),
  },
  // ล็อกอินบนหน้าขอลบบัญชี (WD-2) — ไม่ใช่ความลับ · googleWebClientId ต้องอยู่ใน GOOGLE_CLIENT_IDS ด้วย
  deletionWeb: {
    googleWebClientId: (process.env.GOOGLE_WEB_CLIENT_ID || '').trim(),
    appleServicesId: (process.env.APPLE_SERVICES_ID || '').trim(),
    appleRedirectUri: (process.env.APPLE_WEB_REDIRECT_URI || '').trim()
      || (process.env.PUBLIC_URL ? `${process.env.PUBLIC_URL.replace(/\/+$/, '')}/account/delete` : ''),
  },

  // ----- socket -----
  socket: {
    // การเชื่อมต่อ socket ที่เปิดพร้อมกันได้ต่อ IP (security.md #67) — คอนฟิกกันยิงถล่ม ไม่ใช่กติกาธุรกิจ
    // ต้องเผื่อกลุ่มเพื่อน 30 คนบน Wi-Fi เดียว: ที่หลุดแล้วต่อใหม่ การเชื่อมต่อเก่าค้างได้ ~45 วินาที และบางคนเปิดสองเครื่อง/สองแท็บ
    maxConnectionsPerIp: positiveIntegerOrDefault(process.env.SOCKET_MAX_CONNECTIONS_PER_IP, 150),
  },

  // ----- บัญชี guest -----
  guest: {
    // เพดานการ "สร้าง" บัญชี guest ต่อ IP ต่อชั่วโมง (design.md GA-3) — คอนฟิกกันยิงถล่ม ไม่ใช่กติกาธุรกิจ
    // ต้องสูงพอที่คนหลายคนหลัง NAT เดียวกันไม่โดนตัด · การกลับเข้าบัญชีเดิมไม่นับ
    createLimitPerHour: parsePositiveInteger(process.env.GUEST_CREATE_LIMIT_PER_HOUR, 100, 'GUEST_CREATE_LIMIT_PER_HOUR'),
  },

  // ----- ระบบเหรียญ -----
  // สร้างห้องไม่เสียเหรียญแล้ว (เคาะ 2026-09-12) — COIN_ROOM_COST ถูกถอดออก ห้ามใส่กลับ
  // เหรียญซื้อได้แต่ของที่ไม่กั้นการเล่น (กรอบ · การ์ดเปลี่ยนชื่อ · โหมด hard)
  coins: {
    // แถมตอนสมัครสมาชิกครั้งแรก — เงินตั้งต้นสำหรับซื้อของตกแต่ง (requirement.md F-3 · เคาะ 10 เมื่อ 2026-09-12)
    signupBonus: parseInteger(process.env.COIN_SIGNUP_BONUS, 10),
    adReward: parseInteger(process.env.COIN_AD_REWARD, 1), // ดูโฆษณาจบ 1 ครั้ง ได้กี่เหรียญ (เส้นนี้ปิดอยู่ — ADS_REWARDED_ENABLED)
    // เล่นเกมจบไม่ได้เหรียญ (design.md CF-10/CF-11 · เคาะ 2026-11-25) — COIN_GAME_REWARD ถูกถอดออก ห้ามใส่กลับ
    // ท่อเหรียญฟรีเหลือท่อเดียวคือ rewarded (`ad_reward`)
    // เพดานเหรียญฟรี "รวมทุกท่อ" ต่อวันปฏิทินไทย (CF-4/CF-5) — ท่อใหม่แบ่งโควตานี้ ห้ามบวกเพิ่ม
    // เป็นด่านความปลอดภัยด้วย ไม่ใช่แค่คุมเศรษฐกิจ (design.md AD-8): โกงท่อไหนก็ได้ไม่เกินนี้
    dailyFreeCap: parseInteger(process.env.COIN_DAILY_FREE_CAP, 10),
  },

  // ----- คิวสุ่มหาผู้เล่น (requirement.md F-11 · design.md §3.11) — ค่าตั้งของคิวทั้งหมดอยู่ที่นี่ที่เดียว (MM-7) -----
  matchmaking: {
    size: parseInteger(process.env.MATCH_SIZE, 3), // จำนวนคนต่อเกมที่จับคู่ (ขั้นต่ำของเกมคือ 3)
    entryCoins: parseInteger(process.env.MATCH_ENTRY_COINS, 2), // ค่าเข้าต่อคน หักตอนเกมเริ่มจริง (เคาะ 2 · 2026-09-13)
    mode: process.env.MATCH_MODE || 'blacksheep', // โหมดของคิว (คิวเดียว ระดับมาตรฐาน)
    clueRounds: parseInteger(process.env.MATCH_CLUE_ROUNDS, 3),
  },

  // ----- รายงานผู้เล่น (design.md MD-9) -----
  reports: {
    // เพดานต่อผู้รายงาน (บัญชี) ต่อห้อง · ค่าตั้งต้น 3 · ค่าผิดรูป/ไม่ตั้ง = 3
    limitPerReporter: positiveIntegerOrDefault(process.env.REPORT_LIMIT_PER_REPORTER, 3),
  },

  // ----- ตัวกรองคำหยาบ (ชื่อสาธารณะ + คำใบ้) -----
  // ไฟล์คำเพิ่มเติมของเจ้าของระบบ (หนึ่งคำต่อบรรทัด) — เพิ่มคำได้โดยไม่ต้อง deploy แค่รีสตาร์ท (design.md M-9)
  // รายการหลักอยู่ที่ server/data/profanity/ ซึ่งนำเข้าจาก GitHub ตามที่ผู้ใช้เคาะ (requirement.md R-7/R-8)
  profanityExtraWordsFile: process.env.PROFANITY_EXTRA_WORDS_FILE || '',

  // ----- ฤดูกาลของตารางคะแนน -----
  season: {
    // ความยาวหนึ่งฤดูกาล ใช้ตัดสินว่าถึงเวลาปิดหรือยังตอน season:rollover ถูกเรียก
    // cron ตั้งให้เรียกถี่กว่านี้ได้ (เช่นวันละครั้ง) สคริปต์จะไม่ทำอะไรจนกว่าจะครบกำหนดจริง
    // ต้อง >= 1 เสมอ: ค่า 0 หรือติดลบทำให้เงื่อนไข (started_at + '0 days') <= now() เป็นจริงทันที
    // = cron รายวันปิดฤดูกาลแล้วเปิดใหม่ทุกเช้า ตารางคะแนนถูกล้างทุกวันและกรอบรางวัลถูกแจกจากสถิติวันเดียว
    // (security.md finding #10) — โยนทิ้งตั้งแต่โหลด config ดีกว่าปล่อยให้ cron ทำลายข้อมูลเงียบๆ
    lengthDays: parsePositiveInteger(process.env.SEASON_LENGTH_DAYS, 30, 'SEASON_LENGTH_DAYS'),
  },

  // ----- โฆษณา -----
  ads: {
    // สวิตช์เปิด/ปิดโฆษณาแลกเหรียญทั้งระบบ — ค่าตั้งต้น "ปิด" (ผู้ใช้เคาะ 2026-09-12: เก็บโค้ดไว้ แต่ปิดด้วยคอนฟิก)
    // เป็นด่านแรกสุดของ adRewardService.activeProvider() — ปิดแล้วไม่มี provider ไหนทำงานเลย ไม่ว่าจะตั้งค่า
    // AD_MOCK_REWARDED ไว้อย่างไร (design.md AD-1/AD-3: ห้ามใช้ "ไม่ใส่ ad unit" เป็นสวิตช์ปิด)
    // ก่อนเปิดกลับต้องตอบเช็กลิสต์ 4 ข้อใน requirement.md F-4.3 ให้ครบ — สวิตช์ตัวเดียวไม่ได้ตัดสินข้อเหล่านั้นให้
    rewardedEnabled: parseBoolean(process.env.ADS_REWARDED_ENABLED, false),
    // AdSense: โฆษณาแบนเนอร์ (display) — ท่อรายได้จากโฆษณาทางเดียวที่เปิดใช้ (design.md §3.7) แสดงกับทุกคนรวม guest
    // ห้ามเอา ad unit แบบ display "ตรงนี้" ไปผูกกับรางวัลใด ๆ — ผิดนโยบาย incentivized traffic
    // (ไม่ได้แปลว่า AdSense ทำ rewarded ไม่ได้ — AdSense มี rewarded format ของตัวเองบนเว็บ ซึ่งเป็นคนละ ad unit · design.md D-3)
    // ค่าว่าง = ยังไม่มีบัญชี AdSense · client จะไม่วาดกล่องโฆษณาเลย และ CSP จะไม่เปิดโดเมนของ AdSense
    adsenseClient: process.env.ADSENSE_CLIENT || '', // ca-pub-xxxxxxxxxxxxxxxx
    adsenseSlotLobby: process.env.ADSENSE_SLOT_LOBBY || '',
    adsenseSlotResult: process.env.ADSENSE_SLOT_RESULT || '',
    // rewarded ของเว็บ (Google Ad Manager · GAM_*) ถูกถอดแล้ว (design.md AD-15 · 2026-11-25) — rewarded จริงจะมาทาง AdMob + SSV (เฟส 16)
    // เปิดโหมดจำลองโฆษณาไว้เทสต์ครบ flow (ห้ามเปิดบน production)
    mockRewarded: parseBoolean(process.env.AD_MOCK_REWARDED, !isProduction),
    // กันฟาร์มเหรียญ — เพดานรายวันคือ coins.dailyFreeCap (CF-4/CF-5 · นับจากสมุดบัญชี) ไม่มีตัวนับ/คอนฟิกแยกของโฆษณา
    // AD_REWARD_DAILY_CAP (โควตา 24 ชม. หมุนของเว็บ) ถอดแล้ว (T-1602)
    // ไม่มี cooldown ระหว่างคลิป (AD-9 · Q-17) — default 0 · ตั้ง > 0 เมื่อไหร่ ด่านออกตั๋วจะบังคับตามนั้น
    rewardCooldownSeconds: parseInteger(process.env.AD_REWARD_COOLDOWN_SECONDS, 0),
    rewardTicketTtlSeconds: parseInteger(process.env.AD_REWARD_TICKET_TTL_SECONDS, 600),
  },

  // ----- เติมเงิน (Omise) -----
  omise: {
    publicKey: process.env.OMISE_PUBLIC_KEY || '', // pkey_... ใช้ฝั่ง browser ได้ (ไม่ลับ)
    secretKey: process.env.OMISE_SECRET_KEY || '', // skey_... ห้ามหลุดออกจาก server เด็ดขาด
    apiBase: process.env.OMISE_API_BASE || 'https://api.omise.co',
    apiVersion: process.env.OMISE_API_VERSION || '2019-05-29',
  },
};

// ค่าที่ถ้าตั้งผิดบน production แล้วระบบไม่ปลอดภัย ต้องหยุดตั้งแต่บูต ไม่ใช่แค่เตือน
// (เตือนเฉยๆ = ขึ้น production ไปทั้งอย่างนั้นแล้วค่อยรู้ตอนโดนเจาะ)
// T-2706 (design.md RM-9): รายการข้างล่างบังคับ **ทั้ง beta และ full** (ล็อกอินเปิดทุกโหมด · AD_MOCK_REWARDED ปิดเสมอ)
// คีย์ของความสามารถที่ปิดได้ (AdMob / IAP) ต้องเพิ่มเป็นกฎที่ผูกกับ features เมื่อมีโค้ดของมัน (T-1603 · T-18xx) —
// ห้ามใช้ "ไม่ใส่คีย์" เป็นสวิตช์ปิดฟีเจอร์
const FATAL_IN_PRODUCTION = [
  // MA-8 ข้อ 1: กุญแจ nonce ของ Apple — ถอดรหัสแล้วต้อง ≥ 32 ไบต์ · มี changeme (ไม่สนตัวพิมพ์) = ยังเป็นค่าตัวอย่าง · ห้ามซ้ำ JWT_SECRET
  {
    ok: () => env.apple.nonceSecretBytes.length >= 32 && !/changeme/i.test(env.apple.nonceSecret) && env.apple.nonceSecret !== env.jwtSecret
      && !isLowEntropySecret(env.apple.nonceSecret, env.apple.nonceSecretBytes),
    message: 'APPLE_NONCE_SECRET (สุ่ม ≥ 32 ไบต์ เขียนเป็น hex หรือ base64 · ห้ามมี changeme · ห้ามใช้ร่วมกับ JWT_SECRET · ห้ามเป็นตัวอักษร/ไบต์เดียวซ้ำ)',
  },
  { ok: () => env.databaseUrl, message: 'DATABASE_URL' },
  // MA-4 (T-1314 · review.md #61 ก): ยาว ≥ 32 และไม่ใช่อักขระตัวเดียวซ้ำทั้งสตริง · ตรวจที่ตัวสตริงอย่างเดียว ไม่ถอดรหัส hex/base64
  // (JWT_SECRET ใช้เป็นกุญแจในรูปสตริง) จึงส่ง bytes ว่างให้ isLowEntropySecret — ตรวจแค่สตริงซ้ำตัวเดียว
  {
    ok: () => env.jwtSecret.length >= 32 && !isLowEntropySecret(env.jwtSecret, Buffer.alloc(0)),
    message: 'JWT_SECRET (ต้องยาวอย่างน้อย 32 ตัวอักษร และไม่ใช่อักขระตัวเดียวซ้ำ)',
  },
  { ok: () => env.adminKey.length >= 16, message: 'ADMIN_KEY (ต้องยาวอย่างน้อย 16 ตัวอักษร)' },
  { ok: () => !env.ads.mockRewarded, message: 'AD_MOCK_REWARDED ต้องปิด (ไม่งั้นแจกเหรียญฟรีไม่จำกัด)' },
  { ok: () => env.googleClientIds.length > 0, message: 'GOOGLE_CLIENT_IDS (ต้องมีอย่างน้อย 1 ค่า เพื่อให้ล็อกอินด้วย Google บนแอปใช้งานได้)' },
  // UQ-21 (MA-7): ว่าง หรือยังเป็นค่าตัวอย่างของ .env.example = ไม่ได้ตั้ง (security.md #35) · ใช้กับทั้ง iOS และ Android
  // [แก้ 2026-11-27 · security.md #42 · review.md #58] ค่าใดที่มี `changeme` (ไม่สนตัวพิมพ์) = ยังเป็นค่าตัวอย่าง ไม่ได้ตั้ง — ไม่ใช่เทียบตรงตัวกับ com.example.changeme
  // (COM.EXAMPLE.CHANGEME · com.example.changeme2 ต้องไม่บูต) · ตัดช่องว่างหัวท้ายแล้ว (parse ด้านบน)
  { ok: () => env.apple.bundleId !== '' && !/changeme/i.test(env.apple.bundleId), message: 'APPLE_BUNDLE_ID (ต้องเป็น bundle id จริงของแอป ไม่ใช่ค่าว่างหรือค่าตัวอย่างจาก .env.example)' },
];

function validateEnv(logger) {
  // บอกโหมดที่ใช้จริงบรรทัดเดียวตอนบูต (UQ-25 · TP-1313 ข้อ 4) — ให้ขั้น deploy ดูยืนยันว่าเป็น production จริง
  logger.info(`NODE_ENV=${env.nodeEnv}${process.env.NODE_ENV === undefined ? ' (ไม่ได้ตั้ง — ใช้ค่าตั้งต้น)' : ''}`);
  logger.info(`RELEASE_MODE=${env.releaseMode}${process.env.RELEASE_MODE === undefined ? ' (ไม่ได้ตั้ง — ใช้ค่าตั้งต้น)' : ''}`);
  logger.info(`GAME_MODE_WHOAMI=${env.gameModeWhoami}${process.env.GAME_MODE_WHOAMI === undefined ? ' (ไม่ได้ตั้ง — ใช้ค่าตั้งต้น)' : ''}`);
  // เตือนทุกโหมดรวม production (ไม่ถึงกับห้ามบูต): ปุ่ม Google บนหน้าขอลบจะขึ้น แต่ server จะปฏิเสธ token เพราะ aud ไม่อยู่ในรายการ
  const webClientId = env.deletionWeb.googleWebClientId;
  if (webClientId && !env.googleClientIds.includes(webClientId)) {
    logger.warn('GOOGLE_WEB_CLIENT_ID ไม่อยู่ใน GOOGLE_CLIENT_IDS — ขอลบบัญชีด้วย Google บนหน้าเว็บจะไม่ผ่าน');
  }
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
  if (!env.adminKey) logger.warn('ยังไม่ได้ตั้งค่า ADMIN_KEY — หน้าแอดมิน /admin จะใช้งานไม่ได้');
  if (!env.jwtSecret) logger.warn('ยังไม่ได้ตั้งค่า JWT_SECRET — ระบบสมาชิก/เหรียญจะใช้งานไม่ได้');
  if (env.googleClientIds.length === 0) logger.warn('ยังไม่ได้ตั้งค่า GOOGLE_CLIENT_IDS — ล็อกอินด้วย Google จะใช้งานไม่ได้');
  if (!env.apple.bundleId) logger.warn('ยังไม่ได้ตั้งค่า APPLE_BUNDLE_ID — ล็อกอินด้วย Apple จะใช้งานไม่ได้');
  if (env.apple.nonceSecretBytes.length === 0) logger.warn('ยังไม่ได้ตั้งค่า APPLE_NONCE_SECRET — nonce ของ Apple ใช้กุญแจสุ่มประจำ process (รีสตาร์ตแล้ว nonce เก่าใช้ไม่ได้ · production ไม่ยอมบูต)');
  if (!env.omise.secretKey) logger.warn('ยังไม่ได้ตั้งค่า OMISE_SECRET_KEY — การเติมเงินจะใช้งานไม่ได้');
  if (env.ads.mockRewarded && env.ads.rewardedEnabled) {
    logger.warn('AD_MOCK_REWARDED เปิดอยู่ — ปุ่มดูโฆษณาเป็นโฆษณาจำลอง (ห้ามเปิดบน production)');
  }
  if (!env.ads.rewardedEnabled) logger.info('โฆษณาแลกเหรียญปิดอยู่ (ADS_REWARDED_ENABLED ไม่ได้เปิด) — ปุ่มดูโฆษณาจะไม่แสดง');
}

module.exports = { env, validateEnv, parseGitCommit };
