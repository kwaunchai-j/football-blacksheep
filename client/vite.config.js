import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// frontend ทั้งหมดอยู่ในโฟลเดอร์นี้ build ออกไปที่ client/dist/
// (ไฟล์ใน client/public/ เช่นหน้าแอดมิน admin.html ถูกก๊อปตามไปด้วยอัตโนมัติ)
// backend เป็นคนเสิร์ฟ client/dist/ ตอน deploy จริง — ดู server/src/app.js
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    // ตอน dev รัน vite แยกจาก backend แล้ว proxy เฉพาะ API กับ websocket ไปที่ server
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
