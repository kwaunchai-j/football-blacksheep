import type { ConfigContext, ExpoConfig } from 'expo/config';

// Expo config แบบ dynamic (แทน app.json) — ค่าที่ต่างกันตาม build profile มาจาก environment ที่ eas.json ใส่ให้
// (`env` ของแต่ละ profile) หรือจากไฟล์ `mobile/.env` ตอนรัน `expo start` บนเครื่อง (ดู mobile/README.md)
// docs: https://docs.expo.dev/workflow/configuration/ · https://docs.expo.dev/eas/json/ (env ต่อ profile)

export type AppEnv = 'development' | 'preview' | 'production';

export const APP_ENVS: readonly AppEnv[] = ['development', 'preview', 'production'];

// ===== bundle id / package name — ผู้ใช้เลือก com.futdiva.app ทั้งสองแพลตฟอร์ม (2026-12-12) =====
// ต้องตรงกับที่ลงทะเบียนกับ App Store Connect / Google Play และ APPLE_BUNDLE_ID ฝั่ง server (MA-7 · MA-8)
export const IOS_BUNDLE_IDENTIFIER = 'com.futdiva.app';
export const ANDROID_PACKAGE = 'com.futdiva.app';
// โปรเจกต์ EAS (@futdiva-team/futdiva) จาก `eas init` — ผู้ใช้ลิงก์ 2026-12-13
export const EAS_OWNER = 'futdiva-team';
export const EAS_PROJECT_ID = '1b73fe9f-4d45-442d-a006-19a0a693549e';

// URL ตัวอย่างต่อ profile (ใช้เมื่อไม่มี API_BASE_URL ใน environment) — host ของ production ยังไม่ได้เลือก (UQ-13 · T-2302)
// development: เครื่องจริงต้องใช้ IP ใน LAN ของเครื่อง dev หรือ tunnel — ห้าม localhost (MA-3)
export const PLACEHOLDER_HOST_MARK = 'REPLACE-ME';
const PLACEHOLDER_API_BASE_URL: Record<AppEnv, string> = {
  development: `http://${PLACEHOLDER_HOST_MARK}-LAN-IP-OR-TUNNEL:3000`,
  preview: `https://${PLACEHOLDER_HOST_MARK}-preview-host.invalid`,
  production: `https://${PLACEHOLDER_HOST_MARK}-production-host-not-chosen.invalid`,
};

// ===== Google Sign-In (MA-7 · T-2001) — client ID ผู้ใช้เป็นผู้ให้ ห้ามแต่งค่าจริง =====
// GOOGLE_WEB_CLIENT_ID = OAuth client แบบ Web (เป็น audience ของ ID token ที่ server ตรวจ ต้องอยู่ใน GOOGLE_CLIENT_IDS ฝั่ง server)
// GOOGLE_IOS_CLIENT_ID = OAuth client แบบ iOS (รูป <เลข>-<ข้อความ>.apps.googleusercontent.com) → URL scheme ของ iOS คำนวณจากค่านี้
// Android: ไม่ต้องใส่ client ID ใน build แต่ต้องลงทะเบียน OAuth client แบบ Android (package + SHA-1) ที่ Google Cloud (RM-16)
export type GoogleConfig = {
  webClientId: string | null;
  iosClientId: string | null;
  /** com.googleusercontent.apps.<ส่วนหน้าของ iOS client ID> — null เมื่อไม่มี iOS client ID */
  iosUrlScheme: string | null;
  warnings: string[];
};

const GOOGLE_IOS_CLIENT_ID_PATTERN = /^([0-9]+-[a-z0-9]+)\.apps\.googleusercontent\.com$/i;
const GOOGLE_WEB_CLIENT_ID_PATTERN = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/i;

function readClientId(value: string | undefined): string | null {
  const v = value?.trim();
  return v && !v.includes(PLACEHOLDER_HOST_MARK) ? v : null; // ว่าง/ค่าตัวอย่าง (REPLACE-ME) = ยังไม่ได้ตั้ง
}

// ค่าที่ตั้งแล้วแต่รูปผิด = throw (พิมพ์ผิดต้องรู้ตอนอ่าน config ไม่ใช่ตอนกดปุ่มบนเครื่อง) · ยังไม่ได้ตั้ง: production = throw · อื่น ๆ = เตือน (guest/Apple ยังใช้ได้)
export function resolveGoogle(env: Record<string, string | undefined>, appEnv: AppEnv): GoogleConfig {
  const webClientId = readClientId(env.GOOGLE_WEB_CLIENT_ID);
  const iosClientId = readClientId(env.GOOGLE_IOS_CLIENT_ID);
  if (webClientId && !GOOGLE_WEB_CLIENT_ID_PATTERN.test(webClientId)) {
    throw new Error('GOOGLE_WEB_CLIENT_ID รูปไม่ถูกต้อง — ต้องเป็น <เลข>-<ข้อความ>.apps.googleusercontent.com');
  }
  const iosMatch = iosClientId ? GOOGLE_IOS_CLIENT_ID_PATTERN.exec(iosClientId) : null;
  if (iosClientId && !iosMatch) {
    throw new Error('GOOGLE_IOS_CLIENT_ID รูปไม่ถูกต้อง — ต้องเป็น <เลข>-<ข้อความ>.apps.googleusercontent.com');
  }
  const warnings: string[] = [];
  if (!webClientId || !iosClientId) {
    const missing = [!webClientId && 'GOOGLE_WEB_CLIENT_ID', !iosClientId && 'GOOGLE_IOS_CLIENT_ID'].filter(Boolean).join(' · ');
    if (appEnv === 'production') {
      throw new Error(`profile production ต้องมี ${missing} จริง — ล็อกอิน Google เปิดทั้งสองโหมด (RM-9) · ผู้ใช้เป็นผู้ให้ค่า (eas.json build.production.env)`);
    }
    warnings.push(`${missing} ยังไม่ได้ตั้ง — ปุ่ม Google บนจอ login จะใช้ไม่ได้ (guest และ Apple ยังใช้ได้) · ตั้งใน mobile/.env หรือ eas.json`);
  }
  return {
    webClientId,
    iosClientId,
    iosUrlScheme: iosMatch ? `com.googleusercontent.apps.${iosMatch[1]}` : null,
    warnings,
  };
}

export type ResolvedEnv = { appEnv: AppEnv; apiBaseUrl: string; warnings: string[] };

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']);

function isPlaceholder(url: string): boolean {
  return url.includes(PLACEHOLDER_HOST_MARK);
}

// เลือก profile + API_BASE_URL จาก environment · production ต้องเป็น HTTPS (→ socket เป็น WSS) และต้องไม่ใช่ค่าตัวอย่าง
// ผิดกติกา = throw ทำให้ `eas build --profile production` ล้มตั้งแต่อ่าน config แทนที่จะ build แอปที่ต่อ server ไม่ได้
export function resolveEnv(env: Record<string, string | undefined>): ResolvedEnv {
  const rawEnv = (env.APP_ENV ?? 'development').trim();
  if (!(APP_ENVS as readonly string[]).includes(rawEnv)) {
    throw new Error(`APP_ENV="${rawEnv}" ไม่ถูกต้อง — ต้องเป็นหนึ่งใน ${APP_ENVS.join(' | ')}`);
  }
  const appEnv = rawEnv as AppEnv;
  const fromEnv = env.API_BASE_URL?.trim();
  const apiBaseUrl = (fromEnv || PLACEHOLDER_API_BASE_URL[appEnv]).replace(/\/+$/, '');
  const warnings: string[] = [];

  let parsed: URL;
  try {
    parsed = new URL(apiBaseUrl);
  } catch {
    throw new Error(`API_BASE_URL="${apiBaseUrl}" ไม่ใช่ URL ที่ถูกต้อง`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`API_BASE_URL ต้องขึ้นต้นด้วย http:// หรือ https:// (ได้ "${parsed.protocol}")`);
  }

  if (appEnv === 'production') {
    if (parsed.protocol !== 'https:') {
      throw new Error('API_BASE_URL ของ profile production ต้องเป็น https:// (HTTPS/WSS — MA-3)');
    }
    if (isPlaceholder(apiBaseUrl) || parsed.hostname.endsWith('.invalid')) {
      throw new Error(
        'API_BASE_URL ของ profile production ยังเป็นค่าตัวอย่าง — host production ยังไม่ได้เลือก (T-2302) · ตั้งค่าใน eas.json (build.production.env) ก่อน build',
      );
    }
  }
  if (appEnv !== 'production' && isPlaceholder(apiBaseUrl)) {
    warnings.push(`API_BASE_URL ของ profile ${appEnv} ยังเป็นค่าตัวอย่าง — ตั้งใน mobile/.env หรือ eas.json`);
  }
  if (LOCAL_HOSTS.has(parsed.hostname)) {
    warnings.push(
      `API_BASE_URL ชี้ ${parsed.hostname} — ใช้ได้เฉพาะ simulator/emulator บนเครื่องเดียวกัน · เครื่องจริงต้องใช้ IP ใน LAN หรือ tunnel (MA-3)`,
    );
  }
  return { appEnv, apiBaseUrl, warnings };
}

// ชื่อแอปต่อ profile — ให้ติดตั้ง dev/preview คู่กับ production บนเครื่องเดียวกันแล้วแยกออก
// ชื่อแอป FUTDiva — ผู้ใช้เปลี่ยนชื่อ 2026-11-27 (ชื่อแอป + slug + scheme เท่านั้น; repo/package/โมดูลคงเดิม)
const APP_NAME: Record<AppEnv, string> = {
  development: 'FUTDiva (dev)',
  preview: 'FUTDiva (preview)',
  production: 'FUTDiva',
};

// ไฟล์ฟอนต์ที่ฝังตอน build ด้วย config plugin `expo-font` (MA-17 · UX-22) — ชื่อ family ใน src/theme.ts `fonts` = ชื่อไฟล์ (เทสต์ theme-config เทียบให้ตรงกัน)
// config นี้โหลด `./src/...` ไม่ได้ (Expo อ่านไฟล์นี้ตามลำพัง) จึงประกาศรายการไว้ที่นี่
export const FONT_FILES: readonly string[] = [
  './assets/fonts/ChakraPetch-SemiBold.ttf',
  './assets/fonts/ChakraPetch-Bold.ttf',
  './assets/fonts/BaiJamjuree-Regular.ttf',
  './assets/fonts/BaiJamjuree-Medium.ttf',
  './assets/fonts/BaiJamjuree-SemiBold.ttf',
];


// สีพื้นของ native root/splash/ไอคอน adaptive ก่อน JS ทำงาน — ใช้พื้นของธีม dark (src/theme.ts `dark.bg`) · ตอนแอปรันจริง ThemeProvider ตั้งพื้นตามธีมที่ใช้ (expo-system-ui)
// ไฟล์นี้อ่านตอน build (อยู่นอก bundle ของแอป) จึงเก็บสำเนาค่าเดียวกัน — เทสต์ theme-config เทียบสองที่ให้ตรงกัน
export const NATIVE_BG = '#06090F';
// splash ธีมสว่าง (src/theme.ts `light.bg`) — splash ตามธีมของเครื่อง (ตัวเลือกธีมในแอปยังไม่ทำงานตอน splash) · เทสต์ brand-assets เทียบกับ theme.ts
export const SPLASH_LIGHT_BG = '#FFFFFF';

export default ({ config }: ConfigContext): ExpoConfig => {
  const { appEnv, apiBaseUrl, warnings } = resolveEnv(process.env);
  for (const w of warnings) console.warn(`[app.config] ${w}`);

  const google = resolveGoogle(process.env, appEnv);
  for (const w of google.warnings) console.warn(`[app.config] ${w}`);

  return {
    ...config,
    name: APP_NAME[appEnv],
    slug: 'futdiva',
    // โปรเจกต์ EAS ที่ผู้ใช้สร้าง/ลิงก์ด้วย `eas init` (2026-12-13) — config แบบ dynamic ทำให้ eas เขียนเองไม่ได้ · ไม่ใช่ความลับ
    owner: EAS_OWNER,
    version: '1.0.0',
    // RM-19 3.6: จอเล่น Heads Up เป็นแนวนอน — config ต้องไม่ล็อกแนวตั้งทั้งแอป (ล็อกแล้ว iOS/Android หมุนไม่ได้เลย) · ทั้งแอปล็อกแนวตั้งตอนเปิดแทน
    // (iOS: ปลั๊กอิน expo-screen-orientation `initialOrientation` · ทุกแพลตฟอร์ม: `lockAsync` ใน app/_layout.tsx) แล้วปลดแนวนอนเฉพาะจอ Heads Up · ต้อง build dev client ใหม่
    orientation: 'default',
    icon: './assets/icon.png',
    // MA-17: ธีมตามเครื่อง (ผู้ใช้ตั้งทับได้ในโปรไฟล์) — 'automatic' ให้ useColorScheme ของ RN รายงานค่าเครื่องและเปลี่ยนตามขณะเปิดแอป
    userInterfaceStyle: 'automatic',
    backgroundColor: NATIVE_BG,
    // scheme ของ deep link ที่ expo-router ต้องมี — ผู้ใช้ยืนยัน 2026-11-27 (#54): futdiva
    scheme: 'futdiva',
    ios: {
      supportsTablet: true,
      bundleIdentifier: IOS_BUNDLE_IDENTIFIER,
      // Sign in with Apple (MA-8) — เพิ่ม entitlement ตอน prebuild/EAS build · ต้องเปิด capability ที่ Apple Developer ด้วย
      usesAppleSignIn: true,
    },
    android: {
      package: ANDROID_PACKAGE,
      adaptiveIcon: {
        backgroundColor: NATIVE_BG,
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
      },
      predictiveBackGestureEnabled: false,
    },
    // เว็บ: SPA ไฟล์เดียว (ทุก path ได้ index.html จาก server/src/web/webApp.js) · สร้างด้วย `npm run export:web -w mobile`
    // `name` = ชื่อแท็บเบราว์เซอร์ของเว็บที่ export (คนเล่นเห็น) — ไม่ต่อท้ายชื่อ profile เหมือนแอป native (review.md #155)
    web: { name: APP_NAME.production, favicon: './assets/favicon.png', bundler: 'metro', output: 'single' },
    plugins: [
      'expo-router',
      'expo-status-bar',
      'expo-apple-authentication',
      'expo-web-browser', // เปิดหน้านโยบายในแอป (UX-62) · ต้อง build dev client ใหม่
      // Heads Up (RM-19 · MA-12 รับรอง 2026-12-07): ตรวจการเอียงด้วย DeviceMotion (iOS ต้องมีคำอธิบายสิทธิ์ motion) · เปิดแอปแนวตั้งแล้วปลดแนวนอนเฉพาะจอเล่น · ต้อง build dev client ใหม่
      ['expo-sensors', { motionPermission: 'ใช้ตรวจการก้มและเงยเครื่องในเกมทายนักเตะบนหัว' }],
      ['expo-screen-orientation', { initialOrientation: 'PORTRAIT' }],
      // ฝังฟอนต์ตอน build (MA-17 · UX-22) — Chakra Petch + Bai Jamjuree (SIL OFL) ไม่ดึงจากเน็ต · ต้อง build dev client ใหม่
      ['expo-font', { fonts: [...FONT_FILES] }],
      // splash (T-2803 · MA-17): โลโก้ C ค้างจน JS บูตเสร็จ (src/splash.ts) แล้วต่อด้วย BootOverlay · ไฟล์ภาพสร้างจาก assets/brand/export-brand.mjs
      // รูปธีมสว่างเป็น image (พื้นขาว) · รูปธีมมืดเป็น dark.image (พื้น NATIVE_BG) · ต้อง build dev client ใหม่
      [
        'expo-splash-screen',
        {
          backgroundColor: SPLASH_LIGHT_BG,
          image: './assets/splash-icon.png',
          imageWidth: 300,
          resizeMode: 'contain',
          dark: { backgroundColor: NATIVE_BG, image: './assets/splash-icon-dark.png' },
        },
      ],
      // ปลั๊กอิน Google (ไม่ใช้ Firebase) ต้องมี iosUrlScheme — ใส่เฉพาะเมื่อผู้ใช้ให้ GOOGLE_IOS_CLIENT_ID แล้ว
      ...(google.iosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme: google.iosUrlScheme }] as [string, object]] : []),
    ],
    extra: {
      ...config.extra,
      eas: { ...config.extra?.eas, projectId: EAS_PROJECT_ID },
      // อ่านฝั่งแอปผ่าน src/config/env.ts (Constants.expoConfig.extra) — ฝังตอน build ต่อ profile
      appEnv,
      apiBaseUrl,
      // client ID ของ Google ไม่ใช่ความลับ (อยู่ใน binary ของแอปทุกตัวอยู่แล้ว) · null = ยังไม่ได้ตั้ง
      googleWebClientId: google.webClientId,
      googleIosClientId: google.iosClientId,
    },
  };
};
