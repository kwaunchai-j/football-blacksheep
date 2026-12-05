const js = require('@eslint/js');
const globals = require('globals');
const reactHooks = require('eslint-plugin-react-hooks');
const reactRefresh = require('eslint-plugin-react-refresh').default;

// ด่าน lint ของทั้ง monorepo — `.agent-team/config.yaml` ประกาศ `npm run lint` ไว้เป็นด่านกลไกของ QA
// สองเวิร์กสเปซคนละโลกกัน: server เป็น CommonJS รันบน Node, client เป็น ESM + JSX รันบนเบราว์เซอร์
// จึงแยก block กันแทนที่จะตั้งค่ารวมแล้วปิด rule ทีหลัง
module.exports = [
  {
    // mobile/ มี eslint.config.js ของตัวเอง (TypeScript + RN) — รันด้วย `npm run lint -w mobile` ไม่ให้ด่าน root ลากเข้ามา
    ignores: ['node_modules/**', 'client/dist/**', 'client/public/**', 'coverage/**', 'mobile/**'],
  },

  // ฝั่ง server + สคริปต์ Node ทั้งหมด (db-init, db-seed)
  {
    files: ['server/**/*.js'],
    ...js.configs.recommended,
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    rules: {
      ...js.configs.recommended.rules,
      // err ที่รับมาแล้วไม่ได้ใช้ใน catch เป็นสำนวนปกติ — ปล่อยผ่านเฉพาะที่ขึ้นต้นด้วย _
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      'no-console': 'error', // ทุกอย่างต้องผ่าน shared/logger ไม่งั้น log ระดับ production คุมไม่ได้
      eqeqeq: ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },

  // หน้าแอดมิน static (server/admin/ · T-2401) — สคริปต์ธรรมดาที่รันบนเบราว์เซอร์ ไม่ใช่ CommonJS ของ Node
  // ต้องอยู่หลัง block ของ server และก่อน block อื่นที่ไม่เกี่ยว เพื่อให้ sourceType/globals ทับของ server ได้
  {
    files: ['server/admin/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'script',
      globals: { ...globals.browser },
    },
  },

  // ฝั่ง client (React + Vite)
  {
    files: ['client/**/*.{js,jsx}'],
    ...js.configs.recommended,
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...js.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      // หนี้เก่าที่ react-hooks 7 เพิ่งเริ่มจับ — การแก้เปลี่ยนพฤติกรรม UI จริง (จังหวะ re-render/ค่าที่ค้าง
      // ไปสูงสุด 200 ms) จึงแยกเป็นงานของตัวเองแทนที่จะแก้พ่วงมากับการตั้งด่าน lint — ดู review.md
      'react-hooks/set-state-in-effect': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },

  // ชุดทดสอบ: รันบน Node ตรงๆ และรายงานผลผ่าน console เป็นเรื่องปกติของมัน
  {
    files: ['tests/**/*.js'],
    ...js.configs.recommended,
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      eqeqeq: ['error', 'smart'],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },

  // ตัว logger เองคือที่เดียวในระบบที่เรียก console ได้ — ทุกที่ที่เหลือต้องผ่านมันเท่านั้น
  {
    files: ['server/src/shared/logger.js'],
    rules: { 'no-console': 'off' },
  },

  // ไฟล์ตั้งค่าที่รันบน Node ไม่ใช่บนเบราว์เซอร์
  {
    files: ['eslint.config.js'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } },
  },
  {
    files: ['client/vite.config.js'],
    languageOptions: { sourceType: 'module', globals: { ...globals.node } },
  },
];
