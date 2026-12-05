import Constants from 'expo-constants';

// ค่าที่ฝังตอน build ต่อ profile — ถูกใส่ใน `extra` โดย app.config.ts (APP_ENV / API_BASE_URL จาก eas.json หรือ mobile/.env)
// แอปอ่านที่นี่ที่เดียว · ห้ามเขียน URL ของ server ไว้ที่อื่น
export type AppEnv = 'development' | 'preview' | 'production';

// googleWebClientId / googleIosClientId = null เมื่อยังไม่ได้ตั้ง (ผู้ใช้เป็นผู้ให้ — ดู mobile/README.md) → จอ login ปิดปุ่ม Google
export type AppConfig = { appEnv: AppEnv; apiBaseUrl: string; googleWebClientId: string | null; googleIosClientId: string | null };

const APP_ENVS: readonly string[] = ['development', 'preview', 'production'];

export function readAppConfig(extra: Record<string, unknown> | undefined = Constants.expoConfig?.extra): AppConfig {
  const appEnv = extra?.appEnv;
  const apiBaseUrl = extra?.apiBaseUrl;
  if (typeof appEnv !== 'string' || !APP_ENVS.includes(appEnv)) {
    throw new Error('แอปไม่มี extra.appEnv ที่ถูกต้อง — ตรวจ app.config.ts / eas.json');
  }
  if (typeof apiBaseUrl !== 'string' || !/^https?:\/\//.test(apiBaseUrl)) {
    throw new Error('แอปไม่มี extra.apiBaseUrl ที่ถูกต้อง — ตรวจ API_BASE_URL ใน eas.json หรือ mobile/.env');
  }
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return { appEnv: appEnv as AppEnv, apiBaseUrl, googleWebClientId: str(extra?.googleWebClientId), googleIosClientId: str(extra?.googleIosClientId) };
}

// socket.io-client แปลง http(s):// เป็น ws(s):// ให้เอง — T-1204 ส่ง apiBaseUrl เดียวกันนี้เข้า io()
export const appConfig: AppConfig = readAppConfig();
