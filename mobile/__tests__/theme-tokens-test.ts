import { dark, fonts, light, parseThemePreference, resolveThemeName, SHAPE, themes, type ThemeColors } from '../src/theme';
import makeConfig, { FONT_FILES, NATIVE_BG } from '../app.config';

declare const __dirname: string; // CommonJS ของ jest (ไม่เปิด @types/node ในแอป)

const fsx = () =>
  jest.requireActual<{ existsSync(p: string): boolean; readFileSync(p: string, enc: string): string }>('fs');
const pathx = () => jest.requireActual<{ join(...p: string[]): string; basename(p: string, ext?: string): string }>('path');

// ความสว่างสัมพัทธ์ + อัตราส่วนความต่างตาม WCAG 2.x
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('theme tokens (T-2802 · TP-2802 ข้อ 2 · 4)', () => {
  it('dark and light have exactly the same keys (none missing, none extra)', () => {
    expect(Object.keys(light).sort()).toEqual(Object.keys(dark).sort());
    expect(Object.keys(themes).sort()).toEqual(['dark', 'light']);
  });

  it('every value is a non-empty colour string', () => {
    for (const set of [dark, light]) {
      for (const [key, value] of Object.entries(set)) {
        expect(typeof value).toBe('string');
        expect(value).toMatch(/^(#[0-9A-Fa-f]{6}|rgba?\(.+\))$/);
        expect(key).toBeTruthy();
      }
    }
  });

  it('matches the approved design values (redesign-v2.html · UX-21): black+blue dark, white+blue light', () => {
    expect(dark).toMatchObject({ bg: '#06090F', surface: '#101826', primary: '#41B8FF', ink: '#F2F6FF', onPrimary: '#03121F' });
    expect(light).toMatchObject({ bg: '#FFFFFF', surface: '#EEF4FC', primary: '#0862C9', ink: '#0A1322', onPrimary: '#FFFFFF' });
  });

  const textOnSurface: (keyof ThemeColors)[] = ['ink', 'muted', 'primary', 'success', 'danger', 'warn'];
  const surfaces: (keyof ThemeColors)[] = ['bg', 'surface', 'pitch'];
  const solids: (keyof ThemeColors)[] = ['primary', 'success', 'danger', 'warn'];

  for (const [name, set] of [['dark', dark], ['light', light]] as const) {
    it(`${name}: text on every surface is at least 4.5:1`, () => {
      for (const fg of textOnSurface) for (const bg of surfaces) expect(contrast(set[fg], set[bg])).toBeGreaterThanOrEqual(4.5);
    });
    it(`${name}: label on every solid fill (primary/success/danger/warn) is at least 4.5:1`, () => {
      for (const bg of solids) expect(contrast(set.onPrimary, set[bg])).toBeGreaterThanOrEqual(4.5);
    });
    it(`${name}: control border (edge) is at least 3:1 on bg and surface`, () => {
      expect(contrast(set.edge, set.bg)).toBeGreaterThanOrEqual(3);
      expect(contrast(set.edge, set.surface)).toBeGreaterThanOrEqual(3);
    });
  }

  it('green (success) is only the semantic "correct/success" colour — not reused as primary or accent', () => {
    for (const set of [dark, light]) {
      expect(set.success).not.toBe(set.primary);
      expect(set.success).not.toBe(set.warn);
      expect(set.success).not.toBe(set.danger);
    }
  });
});

describe('theme preference parsing (TP-2802 ข้อ 6 · 7)', () => {
  it('accepts only system | light | dark — anything else (missing, corrupt, wrong type) is system', () => {
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('dark')).toBe('dark');
    expect(parseThemePreference('system')).toBe('system');
    for (const bad of [null, undefined, '', 'LIGHT', 'blue', '{"x":1}', 1, true, {}, []]) expect(parseThemePreference(bad)).toBe('system');
  });

  it("'light'/'dark' win over the device; 'system' follows it (unknown device = dark, the app's original look)", () => {
    expect(resolveThemeName('light', 'dark')).toBe('light');
    expect(resolveThemeName('dark', 'light')).toBe('dark');
    expect(resolveThemeName('system', 'light')).toBe('light');
    expect(resolveThemeName('system', 'dark')).toBe('dark');
    expect(resolveThemeName('system', null)).toBe('dark');
    expect(resolveThemeName('system', undefined)).toBe('dark');
  });
});

describe('app.config for the redesign foundation (TP-2802 ข้อ 1 · 9 · 10)', () => {
  const cfg = makeConfig({ config: {} } as never);

  it("userInterfaceStyle is 'automatic' and native background matches the dark theme bg", () => {
    expect(cfg.userInterfaceStyle).toBe('automatic');
    expect(NATIVE_BG).toBe(dark.bg);
    expect(cfg.backgroundColor).toBe(dark.bg);
  });

  it('fonts are embedded at build time through the expo-font config plugin (not fetched at runtime)', () => {
    const plugin = (cfg.plugins ?? []).find((p) => Array.isArray(p) && p[0] === 'expo-font') as [string, { fonts: string[] }] | undefined;
    expect(plugin).toBeDefined();
    expect(plugin?.[1].fonts).toEqual([...FONT_FILES]);
  });

  it('every font family token has a bundled file named after it, plus an embeddable licence (SIL OFL)', () => {
    const { join, basename } = pathx();
    const { existsSync, readFileSync } = fsx();
    expect(FONT_FILES.map((f) => basename(f, '.ttf')).sort()).toEqual(Object.values(fonts).sort());
    for (const f of FONT_FILES) expect(existsSync(join(__dirname, '..', f))).toBe(true);
    for (const licence of ['OFL-ChakraPetch.txt', 'OFL-BaiJamjuree.txt']) {
      const text = readFileSync(join(__dirname, '..', 'assets', 'fonts', licence), 'utf8');
      expect(text).toMatch(/SIL OPEN FONT LICENSE Version 1\.1/i);
    }
  });

  it('adds only dependencies approved by MA-12/MA-17 and no animation library', () => {
    const { join } = pathx();
    const { readFileSync } = fsx();
    const pkg = JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8')) as { dependencies: Record<string, string> };
    const deps = Object.keys(pkg.dependencies);
    expect(deps).toContain('expo-font');
    for (const banned of ['react-native-reanimated', 'moti', 'lottie-react-native', 'react-native-gesture-handler']) expect(deps).not.toContain(banned);
  });
});

describe('button shape tokens (UX-22 · UX-30)', () => {
  it('corner 4, 10 degree slant, touch target at least 44', () => {
    expect(SHAPE.radius).toBe(4);
    expect(SHAPE.skew).toBe('-10deg');
    expect(SHAPE.unskew).toBe('10deg');
    expect(SHAPE.minTouch).toBeGreaterThanOrEqual(44);
  });
});
