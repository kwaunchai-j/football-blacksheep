import { FEATURE_KEYS } from '../src/api/appConfig';
import { BETA_FEATURES, FALLBACK_APP_CONFIG, parseAppConfig } from '../src/config/releaseMode';
import { BETA_CONFIG, FULL_CONFIG } from '../test-utils/harness';

declare const __dirname: string; // CommonJS ของ jest (ไม่เปิด @types/node ในแอป)

// ตาราง FEATURES_BY_MODE ของ server (RM-3) — อ่านจากไฟล์จริงเพื่อให้ค่า beta ของแอป (ค่าตั้งต้นที่ปลอดภัย) ไม่เพี้ยนจาก server
function serverTable(mode: 'beta' | 'full'): Record<string, boolean> {
  const { readFileSync } = jest.requireActual<{ readFileSync(p: string, enc: string): string }>('fs');
  const { join } = jest.requireActual<{ join(...p: string[]): string }>('path');
  const src = readFileSync(join(__dirname, '..', '..', 'server', 'src', 'config', 'features.js'), 'utf8');
  const block = new RegExp(`\\n  ${mode}: \\{([\\s\\S]*?)\\n  \\},`).exec(src)?.[1] ?? '';
  const out: Record<string, boolean> = {};
  for (const m of Array.from(block.matchAll(/^\s*(\w+):\s*(true|false)/gm))) out[m[1]] = m[2] === 'true';
  return out;
}

describe('release mode fallback (T-2707 · RM-8)', () => {
  it('the app fallback equals the server beta table (RM-3)', () => {
    expect(serverTable('beta')).toEqual(BETA_FEATURES);
  });

  it('the app knows exactly the keys the server exposes', () => {
    expect([...FEATURE_KEYS].sort()).toEqual(Object.keys(serverTable('beta')).sort());
    expect([...FEATURE_KEYS].sort()).toEqual(Object.keys(serverTable('full')).sort());
  });

  it('fallback hides everything that can be hidden: only betaFrame and headsup (free categories) are on (RM-19 · #87)', () => {
    expect(FALLBACK_APP_CONFIG.releaseMode).toBe('beta');
    expect(Object.entries(FALLBACK_APP_CONFIG.features).filter(([, on]) => on).map(([k]) => k)).toEqual(['headsup', 'betaFrame']);
  });
});

describe('parseAppConfig', () => {
  it('accepts the server shape in both modes', () => {
    expect(parseAppConfig(BETA_CONFIG)).toEqual(BETA_CONFIG);
    expect(parseAppConfig(FULL_CONFIG)).toEqual(FULL_CONFIG);
  });

  it('drops unknown keys (a newer server does not break an older app)', () => {
    const parsed = parseAppConfig({ ...FULL_CONFIG, features: { ...FULL_CONFIG.features, somethingNew: true } });
    expect(parsed?.features).not.toHaveProperty('somethingNew');
  });

  it.each([
    ['null', null],
    ['a string', 'full'],
    ['unknown mode', { ...BETA_CONFIG, releaseMode: 'gamma' }],
    ['no features', { releaseMode: 'full' }],
    ['a missing feature key', { releaseMode: 'full', features: { ...FULL_CONFIG.features, economy: undefined } }],
    ['a non-boolean feature', { releaseMode: 'full', features: { ...FULL_CONFIG.features, economy: 'true' } }],
    ['"full" with a truthy-but-not-boolean value', { releaseMode: 'full', features: { ...FULL_CONFIG.features, shop: 1 } }],
  ])('rejects %s (caller then acts as beta)', (_name, raw) => {
    expect(parseAppConfig(raw)).toBeNull();
  });
});
