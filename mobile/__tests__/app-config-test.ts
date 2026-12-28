import type { ConfigContext } from 'expo/config';

import makeConfig, { PLACEHOLDER_HOST_MARK, resolveEnv, resolveGoogle } from '../app.config';

// TP-1203 ข้อ 2: เลือก API_BASE_URL ตาม profile ถูกต้อง · production ต้องเป็น HTTPS (→ WSS)
describe('resolveEnv (profile + API_BASE_URL)', () => {
  it('defaults to development', () => {
    expect(resolveEnv({}).appEnv).toBe('development');
  });

  it.each(['development', 'preview', 'production'] as const)('picks the URL given for %s', (appEnv) => {
    const url = 'https://api.example.test';
    const r = resolveEnv({ APP_ENV: appEnv, API_BASE_URL: url });
    expect(r.appEnv).toBe(appEnv);
    expect(r.apiBaseUrl).toBe(url);
    expect(r.warnings).toEqual([]);
  });

  it('strips trailing slashes', () => {
    expect(resolveEnv({ APP_ENV: 'preview', API_BASE_URL: 'https://api.example.test//' }).apiBaseUrl).toBe(
      'https://api.example.test',
    );
  });

  it('rejects an unknown profile', () => {
    expect(() => resolveEnv({ APP_ENV: 'staging' })).toThrow(/APP_ENV/);
  });

  it('production rejects http:// (must be HTTPS/WSS)', () => {
    expect(() => resolveEnv({ APP_ENV: 'production', API_BASE_URL: 'http://api.example.test' })).toThrow(/https/);
  });

  it('production rejects the placeholder host and an unset URL', () => {
    expect(() => resolveEnv({ APP_ENV: 'production' })).toThrow(/ค่าตัวอย่าง/);
    expect(() => resolveEnv({ APP_ENV: 'production', API_BASE_URL: `https://${PLACEHOLDER_HOST_MARK}-x.invalid` })).toThrow(
      /ค่าตัวอย่าง/,
    );
  });

  it('rejects a malformed URL and non-http schemes', () => {
    expect(() => resolveEnv({ API_BASE_URL: 'not a url' })).toThrow(/URL/);
    expect(() => resolveEnv({ API_BASE_URL: 'ftp://x.test' })).toThrow(/http/);
  });

  it('warns for localhost (real devices need a LAN IP or tunnel) and for placeholders in dev/preview', () => {
    expect(resolveEnv({ API_BASE_URL: 'http://localhost:3000' }).warnings.join()).toMatch(/localhost/);
    expect(resolveEnv({ APP_ENV: 'preview' }).warnings.join()).toMatch(/ค่าตัวอย่าง/);
    expect(resolveEnv({}).warnings.join()).toMatch(/ค่าตัวอย่าง/);
  });
});

describe('app.config.ts', () => {
  const ctx = { config: { name: 'x', slug: 'x' } } as ConfigContext;
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    jest.restoreAllMocks();
  });

  it('embeds appEnv and apiBaseUrl in extra and follows the device theme (userInterfaceStyle automatic)', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    process.env.APP_ENV = 'preview';
    process.env.API_BASE_URL = 'https://preview.example.test';
    const cfg = makeConfig(ctx);
    expect(cfg.extra).toMatchObject({ appEnv: 'preview', apiBaseUrl: 'https://preview.example.test' });
    expect(cfg.userInterfaceStyle).toBe('automatic'); // MA-17: ธีมตามเครื่อง
  });

  // review.md #155: ชื่อแท็บของเว็บที่ export ไม่ต่อท้าย profile · แอป native รุ่น preview ยังแยกชื่อจากรุ่นจริง
  it('keeps the profile suffix on the native app name but not on the web tab title', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    process.env.APP_ENV = 'preview';
    process.env.API_BASE_URL = 'https://preview.example.test';
    const cfg = makeConfig(ctx);
    expect(cfg.name).toBe('FUTDiva (preview)');
    expect(cfg.web?.name).toBe('FUTDiva');
  });

  it('uses com.futdiva.app as iOS bundle identifier and Android package (user decision 2026-12-12)', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    process.env.APP_ENV = 'preview';
    process.env.API_BASE_URL = 'https://preview.example.test';
    const cfg = makeConfig(ctx);
    expect(cfg.ios?.bundleIdentifier).toBe('com.futdiva.app');
    expect(cfg.android?.package).toBe('com.futdiva.app');
    expect(cfg.slug).toBe('futdiva');
    expect(cfg.scheme).toBe('futdiva');
  });
});

// T-2001 · MA-7: client ID ของ Google ผ่าน env → extra (ผู้ใช้เป็นผู้ให้ค่า — ไม่มีค่าจริงในรีโพ)
describe('resolveGoogle (client IDs for native Google Sign-In)', () => {
  const WEB = '123456789012-abcdefghijklmnop.apps.googleusercontent.com';
  const IOS = '987654321098-zyxwvutsrqponmlk.apps.googleusercontent.com';

  it('is unset (null) for empty values and for the REPLACE-ME placeholders in eas.json, with a warning outside production', () => {
    const g = resolveGoogle({ GOOGLE_WEB_CLIENT_ID: 'REPLACE-ME-google-web-client-id', GOOGLE_IOS_CLIENT_ID: '' }, 'development');
    expect(g).toMatchObject({ webClientId: null, iosClientId: null, iosUrlScheme: null });
    expect(g.warnings.join()).toMatch(/GOOGLE_WEB_CLIENT_ID/);
    expect(g.warnings.join()).toMatch(/GOOGLE_IOS_CLIENT_ID/);
  });

  it('derives the iOS URL scheme from the iOS client ID', () => {
    const g = resolveGoogle({ GOOGLE_WEB_CLIENT_ID: WEB, GOOGLE_IOS_CLIENT_ID: IOS }, 'preview');
    expect(g).toMatchObject({ webClientId: WEB, iosClientId: IOS, iosUrlScheme: 'com.googleusercontent.apps.987654321098-zyxwvutsrqponmlk' });
    expect(g.warnings).toEqual([]);
  });

  it('rejects a malformed ID (a typo is found when the config is read, not at the button)', () => {
    expect(() => resolveGoogle({ GOOGLE_WEB_CLIENT_ID: 'nope', GOOGLE_IOS_CLIENT_ID: IOS }, 'development')).toThrow(/GOOGLE_WEB_CLIENT_ID/);
    expect(() => resolveGoogle({ GOOGLE_WEB_CLIENT_ID: WEB, GOOGLE_IOS_CLIENT_ID: 'nope' }, 'development')).toThrow(/GOOGLE_IOS_CLIENT_ID/);
  });

  it('production refuses to build without both IDs (Google login is on in both modes — RM-9)', () => {
    expect(() => resolveGoogle({}, 'production')).toThrow(/production/);
    expect(() => resolveGoogle({ GOOGLE_WEB_CLIENT_ID: WEB }, 'production')).toThrow(/GOOGLE_IOS_CLIENT_ID/);
    expect(() => resolveGoogle({ GOOGLE_WEB_CLIENT_ID: WEB, GOOGLE_IOS_CLIENT_ID: IOS }, 'production')).not.toThrow();
  });
});

describe('app.config.ts — sign-in wiring', () => {
  const ctx = { config: { name: 'x', slug: 'x' } } as ConfigContext;
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    jest.restoreAllMocks();
  });
  const WEB = '123456789012-abcdefghijklmnop.apps.googleusercontent.com';
  const IOS = '987654321098-zyxwvutsrqponmlk.apps.googleusercontent.com';

  it('always enables Sign in with Apple; the Google plugin is added only once an iOS client ID exists', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    delete process.env.GOOGLE_WEB_CLIENT_ID;
    delete process.env.GOOGLE_IOS_CLIENT_ID;
    const without = makeConfig(ctx);
    expect(without.ios?.usesAppleSignIn).toBe(true);
    expect(without.plugins).toContain('expo-apple-authentication');
    expect(JSON.stringify(without.plugins)).not.toMatch(/google-signin/);
    expect(without.extra).toMatchObject({ googleWebClientId: null, googleIosClientId: null });

    process.env.GOOGLE_WEB_CLIENT_ID = WEB;
    process.env.GOOGLE_IOS_CLIENT_ID = IOS;
    const withIds = makeConfig(ctx);
    expect(withIds.plugins).toContainEqual(['@react-native-google-signin/google-signin', { iosUrlScheme: 'com.googleusercontent.apps.987654321098-zyxwvutsrqponmlk' }]);
    expect(withIds.extra).toMatchObject({ googleWebClientId: WEB, googleIosClientId: IOS });
  });
});
