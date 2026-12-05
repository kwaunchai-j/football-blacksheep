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
    headsup: false,
    betaFrame: true, // แจกกรอบ beta (source='event' · RM-17)
    leaderboard: false, // ตารางคะแนน · การปิดฤดูกาล
    seasonStats: false, // ไม่บันทึก season_game_results / player_season_stats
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
  },
};

const features = Object.freeze({ ...FEATURES_BY_MODE[env.releaseMode] });

module.exports = { features, releaseMode: env.releaseMode, FEATURES_BY_MODE };
