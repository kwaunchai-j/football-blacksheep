// ประกาศชนิดของสิ่งที่ไม่ได้มาจากโค้ดเรา เพื่อให้ด่าน typecheck (tsconfig.json) ตรวจฝั่ง client ได้จริง
// ไฟล์นี้เป็นการประกาศล้วน ไม่มีโค้ดที่รัน

// สคริปต์ Google Identity Services แขวน object ไว้บน window ตอนโหลดเสร็จ (ดู auth.js#loadGoogleScript)
// ชนิดจริงของมันมาจาก @types/google.accounts ซึ่งยังไม่ได้ติดตั้ง — ประกาศเป็น optional ไว้ก่อน
// ให้ optional เพื่อให้ `window.google?.accounts` ยังต้องเช็คก่อนใช้เหมือนเดิม
interface Window {
  google?: any;
  // คิวคำสั่งของ AdSense (adsbygoogle.js) — AdBanner.jsx push({}) ต่อ <ins> หนึ่งครั้ง
  adsbygoogle?: unknown[];
}

// vite แปลง import ของ .css เป็น side effect ตอน build — tsc ไม่รู้จักจึงต้องบอก
declare module '*.css';
