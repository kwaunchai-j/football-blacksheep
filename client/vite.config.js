import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// เคลียร์เฉพาะ public/assets/ (ไฟล์ hashed JS/CSS จากรอบ build ก่อนหน้า) ก่อน build ใหม่ทุกครั้ง
// ทำแบบนี้แทน emptyOutDir:true เพราะ outDir คือ ../public ทั้งโฟลเดอร์ ซึ่งมี admin.html, style.css
// ของหน้าแอดมิน static เดิมอยู่ด้วย ถ้า empty ทั้งโฟลเดอร์จะลบไฟล์พวกนั้นไปด้วย
function cleanPreviousAssets() {
  return {
    name: 'clean-previous-assets',
    buildStart() {
      rmSync(fileURLToPath(new URL('../public/assets', import.meta.url)), { recursive: true, force: true });
    },
  };
}

export default defineConfig({
  plugins: [react(), cleanPreviousAssets()],
  build: {
    outDir: '../public',
    emptyOutDir: false,
  },
  server: {
    proxy: {
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true,
      },
      '/api': {
        target: 'http://localhost:3000',
      },
    },
  },
});
