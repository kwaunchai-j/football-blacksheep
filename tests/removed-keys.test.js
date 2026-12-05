// T-1504 · TP-1504 ข้อ 2–3 — กันของที่ถอดแล้วกลับมา (design.md CF-10/CF-11 · AD-9 · AD-15 · M-22)
//
// ไม่ต้องใช้ DB: สแกนโค้ดจริง ตรวจว่าไม่มี "ตัวระบุ" ของสิ่งที่ถอดเหลืออยู่ (คอมเมนต์ที่เล่าว่าถอดแล้วไม่นับ — ตรวจเฉพาะโค้ดจริง/คีย์จริง)
//   ถอดแล้ว (T-1501/T-1502): COIN_GAME_REWARD · GAM_* · AD_REWARD_MIN_WATCH_SECONDS · provider 'gam' · event coinsEarned ฝั่ง server
//   ต้อง "ไม่แตะ": ADSENSE_* (ถอดที่ T-1701) · OMISE_* (ถอดที่ T-1809)
process.env.RELEASE_MODE = process.env.RELEASE_MODE || 'full'; // ชุดนี้ทดสอบเส้นทางเต็ม (design.md RM-12) — ต้องตั้งก่อน require โค้ด server
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  if (ok) { pass++; console.log('  PASS ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? ' :: ' + extra : '')); }
};

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'data') continue;
      walk(full, out);
    } else if (/\.(js|cjs|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

// ตัดคอมเมนต์ออกก่อนค้น — เหลือแต่โค้ดจริง
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

// สแกนเฉพาะโค้ดของ server (รวม scripts/) — ไฟล์เทสต์ใช้ชื่อเหล่านี้เป็น "ข้อความในข้อยืนยันว่าไม่มี" ได้โดยชอบธรรม
const files = walk(path.join(ROOT, 'server'));
const codeOf = new Map(files.map((f) => [f, stripComments(fs.readFileSync(f, 'utf8'))]));
const hits = (re) => [...codeOf].filter(([, code]) => re.test(code)).map(([f]) => path.relative(ROOT, f));

console.log('[1] ตัวระบุที่ถอดแล้วต้องไม่เหลือในโค้ด (server/ รวม scripts/)');
// หมายเหตุ: ค่า 'game_reward' ยังอยู่ได้ (CHECK ของ coin_transactions + label ของแถวเก่า + เทสต์ที่ยืนยันว่าไม่มีการเขียนใหม่) จึงไม่ตรวจที่นี่
const REMOVED = [
  ['COIN_GAME_REWARD', /COIN_GAME_REWARD/],
  ['env.coins.gameReward', /\bgameReward\b/],
  ['GAM_* (GAM_NETWORK_CODE / GAM_REWARDED_AD_UNIT)', /\bGAM_[A-Z_]+/],
  ['gamNetworkCode / gamRewardedAdUnit', /\bgam(NetworkCode|RewardedAdUnit)\b/],
  ['AD_REWARD_MIN_WATCH_SECONDS / rewardMinWatchSeconds / minWatchSeconds', /AD_REWARD_MIN_WATCH_SECONDS|rewardMinWatchSeconds|minWatchSeconds/],
  ["provider 'gam'", /['"]gam['"]/],
  ['SERVER_EVENTS.COINS_EARNED (event coinsEarned ฝั่ง server)', /COINS_EARNED/],
  ['emitCoinAwards / coinAwards (ท่อส่ง event เหรียญจากเกม)', /emitCoinAwards|\bcoinAwards\b/],
];
for (const [label, re] of REMOVED) {
  const found = hits(re);
  check(`ไม่มี ${label}`, found.length === 0, found.join(', '));
}

console.log('\n[2] .env.example ไม่มีคีย์ที่ถอดแล้ว (ดูเฉพาะบรรทัดคีย์ ไม่ใช่คอมเมนต์) และคีย์ที่ห้ามแตะยังอยู่');
const envKeys = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8')
  .split(/\r?\n/).filter((l) => /^[A-Z][A-Z0-9_]*=/.test(l)).map((l) => l.split('=')[0]);
for (const k of ['COIN_GAME_REWARD', 'GAM_NETWORK_CODE', 'GAM_REWARDED_AD_UNIT', 'AD_REWARD_MIN_WATCH_SECONDS']) {
  check(`.env.example ไม่มี ${k}`, !envKeys.includes(k));
}
for (const k of ['ADSENSE_CLIENT', 'ADSENSE_SLOT_LOBBY', 'ADSENSE_SLOT_RESULT']) {
  check(`.env.example ยังมี ${k} (ถอดที่ T-1701 ไม่ใช่งานนี้)`, envKeys.includes(k));
}

console.log('\n[3] env.js — คีย์ที่ห้ามแตะยังอยู่ · คีย์ที่ถอดไม่โผล่ใน config');
const { env } = require(ROOT + '/server/src/config/env');
check('env.ads.adsenseClient/Slot* ยังอยู่ (T-1701)', 'adsenseClient' in env.ads && 'adsenseSlotLobby' in env.ads && 'adsenseSlotResult' in env.ads);
check('env.omise ยังอยู่ (T-1809)', env.omise && 'secretKey' in env.omise && 'publicKey' in env.omise);
check('env.coins ไม่มี gameReward', !('gameReward' in env.coins));
check('env.ads ไม่มี gamNetworkCode / gamRewardedAdUnit / rewardMinWatchSeconds', !['gamNetworkCode', 'gamRewardedAdUnit', 'rewardMinWatchSeconds'].some((k) => k in env.ads));

console.log('\n[4] FREE_COIN_REASONS = [\'ad_reward\'] (CF-11)');
const { FREE_COIN_REASONS, COIN_REASON_LABELS } = require(ROOT + '/server/src/shared/coinReasons');
check("FREE_COIN_REASONS มีแค่ 'ad_reward'", JSON.stringify(FREE_COIN_REASONS) === '["ad_reward"]', JSON.stringify(FREE_COIN_REASONS));
check("label ของ 'game_reward' ยังอยู่ (แถวเก่าในประวัติต้องอ่านออก)", typeof COIN_REASON_LABELS.game_reward === 'string');

console.log('\n[5] ตัวประมวลผลโฆษณา — ไม่มี provider ของ GAM แล้ว');
process.env.ADS_REWARDED_ENABLED = 'true';
env.ads.rewardedEnabled = true;
env.ads.mockRewarded = false;
const adRewardService = require(ROOT + '/server/src/ads/adRewardService');
check('เปิดสวิตช์ + ไม่เปิด mock → ไม่มี provider (activeProvider() = null) ไม่ว่ามี ad unit ใด ๆ', adRewardService.activeProvider() === null, String(adRewardService.activeProvider()));
const cfg = adRewardService.rewardedAdConfig();
check('rewardedAdConfig ไม่มี minWatchSeconds / gamNetworkCode / gamRewardedAdUnit', !['minWatchSeconds', 'gamNetworkCode', 'gamRewardedAdUnit'].some((k) => k in cfg), JSON.stringify(cfg));

console.log(`\nผ่าน ${pass} · ไม่ผ่าน ${fail}`);
process.exit(fail === 0 ? 0 : 1);
