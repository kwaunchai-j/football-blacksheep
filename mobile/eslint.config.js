// ด่าน lint ของแอปมือถือ (`npm run lint -w mobile`) — แยกจาก eslint.config.js ที่ root
// root ตัด mobile/** ออกจากขอบเขต (ดู ignores ที่นั่น) เพราะแอปใช้ TypeScript + RN ซึ่ง rule ชุดคนละโลกกับ client/server
const { defineConfig, globalIgnores } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  // design/futdiva = ร่างดีไซน์ที่เปิดในเบราว์เซอร์ (มีไลบรารีรวมไฟล์เดียวใน vendor/) แอปไม่ได้ import — ข้ามเฉพาะโฟลเดอร์นี้ (ผู้ใช้ตัดสิน 2026-12-19)
  globalIgnores(['node_modules/**', '.expo/**', 'dist/**', 'coverage/**', 'ios/**', 'android/**', 'design/futdiva/**']),
  expoConfig,
  {
    // rule สามตัวนี้ต้อง "parse ไฟล์ที่ถูก import" ด้วย @typescript-eslint/parser แต่ใน workspace นี้ตัว parser
    // ถูกซ้อนไว้ใต้ eslint-config-expo/node_modules (เพราะ root ใช้ typescript 7 ซึ่ง typescript-eslint ยังไม่รองรับ
    // จึงต้องบังคับ typescript ~6.0.3 ให้ชุดนี้ผ่าน `overrides` ที่ root) — eslint-module-utils ที่ถูก hoist ไปอยู่ root
    // เลยหา parser ไม่เจอ · และ tsc (`npm run typecheck -w mobile`) ตรวจเรื่อง import/namespace อยู่แล้ว
    // typescript-eslint เองก็แนะนำให้ปิดกลุ่มนี้ในโปรเจกต์ TS
    files: ['**/*.{ts,tsx}'],
    rules: {
      'import/namespace': 'off',
      'import/no-named-as-default': 'off',
      'import/no-named-as-default-member': 'off',
    },
  },
  {
    // `expo-router/testing-library` ถูกประกาศผ่าน `exports` ของแพ็กเกจ ซึ่ง resolver ของ eslint-plugin-import ไม่อ่าน
    // (jest และ tsc resolve ได้ปกติ) — ยกเว้นเฉพาะพาธนี้ ไม่ปิด rule ทั้งไฟล์
    files: ['__tests__/**/*.{ts,tsx}', 'test-utils/**/*.{ts,tsx}'],
    rules: {
      'import/no-unresolved': ['error', { ignore: ['^expo-router/testing-library$'] }],
      'import/no-duplicates': 'off', // เตือน resolver เดียวกันกับข้างบนเมื่อเจอ import นี้
    },
  },
]);
