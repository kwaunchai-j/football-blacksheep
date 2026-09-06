const { ValidationError } = require('../shared/errors');

// แพ็กเกจเหรียญกำหนดไว้ฝั่ง server เท่านั้น — ห้ามให้ client ส่งราคา/จำนวนเหรียญมาเอง
// ไม่งั้นแก้ค่าใน devtools แล้วจ่าย 1 บาทได้ 1000 เหรียญ
// ราคาเก็บเป็น "สตางค์" (จำนวนเต็ม) ตามที่ Omise ใช้ — ห้ามใช้ทศนิยมกับเงิน
const COIN_PACKAGES = [
  { id: 'starter', coins: 10, amountSatang: 2000, label: '10 เหรียญ' },
  { id: 'standard', coins: 35, amountSatang: 6000, label: '35 เหรียญ', badge: 'คุ้มที่สุด' },
  { id: 'pro', coins: 80, amountSatang: 12000, label: '80 เหรียญ' },
  { id: 'mega', coins: 200, amountSatang: 25000, label: '200 เหรียญ' },
];

function listPackages() {
  return COIN_PACKAGES.map((pkg) => ({
    ...pkg,
    amountBaht: pkg.amountSatang / 100,
    // ราคาต่อเหรียญ ใช้โชว์ให้ผู้ใช้เทียบความคุ้มได้
    satangPerCoin: Math.round(pkg.amountSatang / pkg.coins),
  }));
}

function requirePackage(packageId) {
  const pkg = COIN_PACKAGES.find((item) => item.id === packageId);
  if (!pkg) throw new ValidationError('ไม่พบแพ็กเกจเหรียญที่เลือก');
  return pkg;
}

module.exports = { listPackages, requirePackage };
