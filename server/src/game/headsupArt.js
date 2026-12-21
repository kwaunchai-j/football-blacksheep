const fs = require('fs/promises');
const path = require('path');
const logger = require('../shared/logger');

// รูปบนช่องหมวดของเกมทายนักเตะบนหัว (ผู้ใช้ขอ 2026-12-19): เจ้าของแอปวางไฟล์ <code>.png ใน server/images/headsup/ เอง
// ไม่มีไฟล์ → แอปวาดเสื้อบอลตามลายใน shirts.json (สีและเลขมาจากตารางหมวดเดิม) · วิธีใช้อยู่ใน README.txt ของโฟลเดอร์นั้น
// อ่านโฟลเดอร์ใหม่ทุกครั้งที่ขอรายการหมวด (ไฟล์มีไม่กี่ไฟล์) → วางรูปแล้วเห็นผลโดยไม่ต้องเปิด server ใหม่
const SHIRTS = ['plain', 'stripes', 'hoops', 'halves', 'band', 'sash', 'sleeves', 'checks'];
const MAX_BYTES = 1024 * 1024; // 1 MB (ผู้ใช้เลือก 2026-12-21 · security #57) — รูปเดียวกันถูกโหลดซ้ำได้ ไฟล์ใหญ่ = ค่าเน็ตของ server
const IMAGE_FILE = /^([a-z0-9]{1,24})\.(png|jpe?g|webp)$/i;
const CONFIG_FILES = new Set(['readme.txt', 'shirts.json']);
const URL_PREFIX = '/api/headsup/images/';

const source = { dir: path.join(__dirname, '..', '..', 'images', 'headsup') }; // เทสต์ชี้ไปโฟลเดอร์ชั่วคราว

const warned = new Set(); // เตือนเรื่องเดิมครั้งเดียว ไม่ใช่ทุกคำขอ
function warnOnce(message) {
  if (warned.has(message)) return;
  warned.add(message);
  logger.warn(`รูปหมวด Heads Up: ${message}`);
}

// Map<code, { file, version }> — ชื่อไฟล์ไม่สนตัวพิมพ์เล็กใหญ่ · มีหลายไฟล์ของหมวดเดียว ใช้ไฟล์แรกตามลำดับชื่อ
async function readImages() {
  const names = await fs.readdir(source.dir).catch(() => []);
  const images = new Map();
  for (const file of names.sort()) {
    if (file.startsWith('.') || CONFIG_FILES.has(file.toLowerCase())) continue;
    const m = IMAGE_FILE.exec(file);
    if (!m) {
      warnOnce(`ไม่ใช้ไฟล์ "${file}" — ต้องชื่อเป็นรหัสหมวด และเป็น .png .jpg .jpeg หรือ .webp`);
      continue;
    }
    const code = m[1].toLowerCase();
    const stat = await fs.stat(path.join(source.dir, file)).catch(() => null);
    if (!stat?.isFile()) continue;
    if (stat.size === 0 || stat.size > MAX_BYTES) {
      warnOnce(`ไม่ใช้ไฟล์ "${file}" — ไฟล์ว่างหรือใหญ่เกิน 1 MB`);
      continue;
    }
    if (images.has(code)) warnOnce(`หมวด "${code}" มีหลายรูป ใช้ "${images.get(code).file}" ไม่ใช้ "${file}"`);
    else images.set(code, { file, version: Math.round(stat.mtimeMs) });
  }
  return images;
}

async function readShirts() {
  let raw;
  try {
    raw = JSON.parse((await fs.readFile(path.join(source.dir, 'shirts.json'), 'utf8')).replace(/^\uFEFF/, ''));
  } catch (err) {
    if (err.code !== 'ENOENT') warnOnce(`อ่าน shirts.json ไม่ได้ ใช้ลาย plain ทุกหมวด (${err.message})`);
    return new Map();
  }
  const shirts = new Map();
  for (const [code, shirt] of Object.entries(raw ?? {})) {
    // รหัสไม่สนตัวพิมพ์เหมือนชื่อไฟล์รูป · JSON.stringify เพราะค่าที่เป็นออบเจกต์แปลงเป็นข้อความตรง ๆ แล้ว throw ได้ (#99)
    if (SHIRTS.includes(shirt)) shirts.set(code.toLowerCase(), shirt);
    else warnOnce(`ไม่รู้จักลาย ${JSON.stringify(shirt)} ของหมวด "${code}" ใช้ plain แทน`);
  }
  return shirts;
}

// เติม imagePath (null = ไม่มีรูป) และ shirt ให้ทุกหมวด · ?v= เปลี่ยนเมื่อไฟล์ถูกแทน แอปจึงไม่ค้างรูปเก่าในแคช
async function withArt(categories) {
  const [images, shirts] = await Promise.all([readImages(), readShirts()]);
  for (const [code, { file }] of images) {
    if (!categories.some((c) => c.code === code)) warnOnce(`ไฟล์ "${file}" ไม่ตรงกับหมวดที่เปิดอยู่`);
  }
  return categories.map((c) => {
    const img = images.get(c.code);
    return { ...c, imagePath: img ? `${URL_PREFIX}${c.code}?v=${img.version}` : null, shirt: shirts.get(c.code) ?? 'plain' };
  });
}

// path เต็มของรูปจากรหัสหมวด — เทียบกับไฟล์ที่มีจริงในโฟลเดอร์ ไม่เอาค่าจากคำขอไปต่อเป็น path (กัน ../)
async function imageFileOf(code) {
  const img = (await readImages()).get(String(code).toLowerCase());
  return img ? path.join(source.dir, img.file) : null;
}

module.exports = { SHIRTS, MAX_BYTES, source, withArt, imageFileOf };
