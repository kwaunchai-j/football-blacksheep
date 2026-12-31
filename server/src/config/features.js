const { env } = require('./env');

// ความสามารถของระบบตามโหมดปล่อย (design.md §3.17 RM-1…RM-17 · plan.md T-2701)
//
// **จุดเดียวที่แปลง RELEASE_MODE เป็นความสามารถ** — โค้ดอื่นต้องอ่านจาก `features` เท่านั้น ห้ามอ่าน RELEASE_MODE หรือ env ตรง
// อ่านครั้งเดียวตอนบูต แล้วแช่แข็ง: ไม่มีทางเปลี่ยนขณะรัน และไม่รับค่าจากคำขอ (RM-7)
// ปิดฟีเจอร์ = ไม่มีทางเข้า (route · socket · repository · งานตามรอบ) **ไม่ใช่ลบโค้ด** (RM-1)
// โหมดเป็น "เพดาน": ใน full สวิตช์เดิม (เช่น ADS_REWARDED_ENABLED) ยังมีผลซ้อนอยู่ข้างในตามเดิม (RM-3)
const FEATURES_BY_MODE = {
  beta: {
    economy: false, // กระเป๋า · ประวัติ · โบนัสสมัคร · การเขียนสมุดบัญชีทุกชนิด
    ads: false,
    iap: false,
    shop: false, // item_catalog · ซื้อกรอบ · การ์ดเปลี่ยนชื่อ
    hard: false, // ห้อง Hard · คิว Hard
    queueFee: false, // คิวมาตรฐานฟรี
    guestUpgrade: false,
    seasonFrames: false,
    headsup: true, // เกมทายนักเตะบนหัว เปิดใน beta (RM-19) · หมวดที่ต้องซื้อแสดงแบบล็อก เล่นไม่ได้ถ้าไม่ถือสิทธิ์ (ด่านที่ headsupRepository.drawDeck)
    betaFrame: true, // แจกกรอบ beta (source='event' · RM-17)
    leaderboard: false, // ตารางคะแนน · การปิดฤดูกาล
    seasonStats: false, // ไม่บันทึก season_game_results / player_season_stats
    whoami: false, // โหมด "ฉันคือใคร" — ค่าของ GAME_MODE_WHOAMI=auto · on/off/web ทับได้ (RM-18)
    whoamiWeb: false, // โหมดเดียวกันบนเว็บ — แยกคีย์เพราะเปิดเฉพาะเว็บได้ (GAME_MODE_WHOAMI=web) แอปรุ่นเก่าไม่รู้จักคีย์นี้จึงไม่แสดงการ์ด
  },
  full: {
    economy: true,
    ads: true,
    iap: true,
    shop: true,
    hard: true,
    queueFee: true,
    guestUpgrade: true,
    seasonFrames: true,
    headsup: true,
    betaFrame: false, // คนใหม่ไม่ได้กรอบ beta หลังสลับเป็น full (Q-27) · แถวที่ได้ไปแล้วยังอยู่
    leaderboard: true,
    seasonStats: true,
    whoami: true,
    whoamiWeb: true,
  },
};

// RM-18: `whoami` เป็นข้อยกเว้นข้อเดียวของ "โหมดเป็นเพดาน" — GAME_MODE_WHOAMI=on/off ทับค่าของโหมดได้ทั้ง beta และ full
// (ไม่เกี่ยวกับเงิน/เหรียญ จึงไม่มีทิศทาง "ปลอดภัยกว่า" ที่ต้องบังคับ) · auto = ใช้ค่าตามโหมดในตารางข้างบน
const resolved = { ...FEATURES_BY_MODE[env.releaseMode] };
if (env.gameModeWhoami !== 'auto') {
  resolved.whoami = env.gameModeWhoami === 'on';
  resolved.whoamiWeb = env.gameModeWhoami === 'on' || env.gameModeWhoami === 'web';
}

// ค่าตั้งผิด: คิวจับคู่ตั้งโหมด whoami ทั้งที่โหมดปิด → ไม่บูต (RM-18) · ตรวจตอนโหลดเหมือน RELEASE_MODE
if (env.matchmaking.mode === 'whoami' && !resolved.whoami) {
  throw new Error('MATCH_MODE=whoami แต่โหมด "ฉันคือใคร" ปิดอยู่ (features.whoami = false) — ตั้ง GAME_MODE_WHOAMI=on หรือเปลี่ยน MATCH_MODE (RM-18)');
}

const features = Object.freeze(resolved);

module.exports = { features, releaseMode: env.releaseMode, FEATURES_BY_MODE };
