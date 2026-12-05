import { readAppConfig } from '../src/config/env';

// src/config/env.ts อ่าน Constants ตอนโหลดไฟล์ — ให้ extra ที่ถูกต้องหนึ่งชุด
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', apiBaseUrl: 'http://192.168.1.50:3000' } } },
}));

describe('readAppConfig (Google IDs)', () => {
  const base = { appEnv: 'development', apiBaseUrl: 'http://192.168.1.50:3000' };
  it('passes the IDs through and treats missing/empty as null', () => {
    expect(readAppConfig({ ...base, googleWebClientId: 'w', googleIosClientId: 'i' })).toMatchObject({ googleWebClientId: 'w', googleIosClientId: 'i' });
    expect(readAppConfig({ ...base })).toMatchObject({ googleWebClientId: null, googleIosClientId: null });
    expect(readAppConfig({ ...base, googleWebClientId: '' })).toMatchObject({ googleWebClientId: null });
  });
});
