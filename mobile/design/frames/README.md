# แบบกรอบโปรไฟล์

แบบที่ผู้ใช้เลือก 2026-12-19 (เปิดในเบราว์เซอร์ ขยับได้): `storm-lightning.html` · `golden-ball-silver-cup.html`

แอปใช้ชิ้นภาพใน `mobile/assets/frames/` ที่สร้างจาก `source/` — แก้แบบแล้วสร้างใหม่:

1. `node mobile/design/frames/source/build.js <โฟลเดอร์ชั่วคราว>`
2. ถ่าย `sheet.html` เป็น `sheet.png` ด้วย Edge/Chrome: `--headless=new --default-background-color=00000000 --window-size=2560,2240 --force-device-scale-factor=2.2 --screenshot=...`
3. `python mobile/design/frames/source/slice.py <โฟลเดอร์ชั่วคราว> mobile` (ต้องมี Pillow) — เขียนทับภาพและ `src/config/frameArtLayers.ts`

ลำดับชิ้นและการขยับอยู่ที่ `mobile/src/config/frameArt.ts`
