// สร้างไฟล์โลโก้ C (T-2803 · UX-23 · T-2806: ผู้ใช้อนุมัติให้ใช้แบบร่าง C ช่วง POC) — SVG ต้นฉบับ + PNG สำหรับไอคอนแอปและ splash
// รัน: node mobile/assets/brand/export-brand.mjs  (ต้องมี Microsoft Edge หรือ Chrome บนเครื่อง — ใช้ headless วาด SVG เป็น PNG, ตัวอักษร FUTDiva ใช้ Chakra Petch Bold จาก assets/fonts)
// รูปทรงมาจาก `uxui/redesign-v2.html` ฟังก์ชัน mark('C') — 5 แท่งเอียง แท่งที่ 4 สูงกว่าและเป็นสีฟ้า ("คนที่ไม่เหมือน")
// สีคงที่ตามธีม (src/theme.ts): dark ink #F2F6FF ฟ้า #41B8FF พื้น #06090F · light ink #0A1322 ฟ้า #0862C9 พื้น #FFFFFF — ไฟล์นี้อยู่นอก bundle จึงเก็บสำเนาค่า (เทสต์ brand-assets ตรวจว่าตรงกับ theme.ts)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = resolve(HERE, '..');
const FONT = pathToFileURL(join(ASSETS, 'fonts', 'ChakraPetch-Bold.ttf')).href;

const THEMES = {
  dark: { bg: '#06090F', ink: '#F2F6FF', blue: '#41B8FF' },
  light: { bg: '#FFFFFF', ink: '#0A1322', blue: '#0862C9' },
};

// พิกัดแท่ง (viewBox 0 0 52 48) — ตรงกับ mark('C') ในร่างที่อนุมัติ
const BARS = [0, 1, 2, 3, 4].map((i) => {
  const x = 2 + i * 9.4;
  const top = i === 3 ? 4 : 11;
  const h = i === 3 ? 40 : 26;
  return { d: `M${+(x + 5).toFixed(1)} ${top}h6.4l-5 ${h}h-6.4z`, accent: i === 3 };
});

export function markSvgInner(ink, blue) {
  return BARS.map((b) => `<path d="${b.d}" fill="${b.accent ? blue : ink}"/>`).join('');
}

const svgMark = (t) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 48" width="520" height="480" role="img" aria-label="FUTDiva">${markSvgInner(t.ink, t.blue)}</svg>\n`;

// ป้ายรวม: แท่ง 96×96 (viewBox 52×48 → 104×96) + ช่องว่าง 16 + ตัวอักษร 40 (ตามร่าง `.logo.big`)
const svgLockup = (t) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 160" width="800" height="640" role="img" aria-label="FUTDiva"><g transform="translate(48 0) scale(2)">${markSvgInner(t.ink, t.blue)}</g><text x="100" y="146" text-anchor="middle" font-family="Chakra Petch" font-weight="700" font-size="40" fill="${t.ink}">FUTDiva</text></svg>\n`;

function findBrowser() {
  const candidates = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ];
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('ไม่พบ Edge/Chrome — ติดตั้งแล้วรันใหม่');
  return found;
}

function render(browser, html, size, outPng, transparent) {
  const tmp = join(HERE, `.tmp-${Date.now()}.html`);
  writeFileSync(tmp, `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:'Chakra Petch';font-weight:700;src:url('${FONT}')}html,body{margin:0;padding:0;width:${size}px;height:${size}px;overflow:hidden;background:${transparent ? 'transparent' : 'var(--bg)'}}</style>${html}`);
  try {
    execFileSync(browser, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${size},${size}`, '--default-background-color=00000000', `--screenshot=${outPng}`, pathToFileURL(tmp).href], { stdio: 'ignore' });
  } finally {
    rmSync(tmp, { force: true });
  }
}

// วางภาพ SVG กลางผืน size×size ให้กว้าง width px
function place(svg, size, width, bg) {
  const inline = svg.replace(/ width="\d+" height="\d+"/, ` style="width:${width}px;height:auto;display:block"`);
  return `<div style="width:${size}px;height:${size}px;display:grid;place-items:center;${bg ? `background:${bg}` : ''}">${inline}</div>`;
}

const out = (name) => join(ASSETS, name);
mkdirSync(join(ASSETS, 'brand'), { recursive: true });

// SVG ต้นฉบับ
writeFileSync(join(HERE, 'logo-c-mark-dark.svg'), svgMark(THEMES.dark));
writeFileSync(join(HERE, 'logo-c-mark-light.svg'), svgMark(THEMES.light));
writeFileSync(join(HERE, 'logo-c-lockup-dark.svg'), svgLockup(THEMES.dark));
writeFileSync(join(HERE, 'logo-c-lockup-light.svg'), svgLockup(THEMES.light));

const browser = findBrowser();
const dark = THEMES.dark;
const markDark = svgMark(dark);
const markWhite = svgMark({ ink: '#FFFFFF', blue: '#FFFFFF' });

// ไอคอนแอป (iOS: ทึบ ไม่โปร่งใส) — แท่งกว้าง 600 จาก 1024
render(browser, place(markDark, 1024, 600, dark.bg), 1024, out('icon.png'), false);
// Android adaptive: พื้นทึบ + ภาพหน้าโปร่งใส (เนื้อภาพอยู่ในโซนปลอดภัย ≤ 66% = 676px) + ภาพเงาเดียวสำหรับไอคอนธีม
render(browser, `<div style="width:1024px;height:1024px;background:${dark.bg}"></div>`, 1024, out('android-icon-background.png'), false);
render(browser, place(markDark, 1024, 560, null), 1024, out('android-icon-foreground.png'), true);
render(browser, place(markWhite, 1024, 560, null), 1024, out('android-icon-monochrome.png'), true);
// favicon (เว็บ ไม่ใช่เป้าหมายของแอป แต่ไฟล์ต้องไม่เป็นรูปเดิมของเทมเพลต)
render(browser, place(markDark, 48, 34, dark.bg), 48, out('favicon.png'), false);
// splash: ป้ายรวม (แท่ง + ชื่อ) พื้นโปร่งใส — พื้นหลังสีมาจาก config ของปลั๊กอิน (มืด/สว่าง) · ผืน 1024 เนื้อภาพกว้าง 440 (อยู่ในวงกลมของ Android 12)
render(browser, place(svgLockup(THEMES.light), 1024, 440, null), 1024, out('splash-icon.png'), true);
render(browser, place(svgLockup(THEMES.dark), 1024, 440, null), 1024, out('splash-icon-dark.png'), true);

console.log('ok — ตรวจไฟล์ในโฟลเดอร์ assets/ และ assets/brand/');
void readFileSync;
