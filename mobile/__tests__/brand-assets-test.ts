import makeConfig, { NATIVE_BG, SPLASH_LIGHT_BG } from '../app.config';
import { dark, light, GOOGLE_BUTTON, SHEEP_COLORS } from '../src/theme';

declare const __dirname: string; // CommonJS ของ jest (ไม่เปิด @types/node ในแอป)

// โลโก้ C บน splash และไอคอนแอป (T-2803 · TP-2803 ข้อ 5 · UX-23 · T-2806: ผู้ใช้เลือกแบบร่าง C ช่วง POC) — ไฟล์ต้องมีจริง ขนาดถูก และไม่ใช่รูปเทมเพลตเดิม
const fsx = () => jest.requireActual<{ existsSync(p: string): boolean; readFileSync(p: string, enc?: string): Uint8Array & string }>('fs');
const pathx = () => jest.requireActual<{ join(...p: string[]): string }>('path');
const asset = (...p: string[]) => pathx().join(__dirname, '..', 'assets', ...p);

type Png = { width: number; height: number; colorType: number };
function readPng(file: string): Png {
  const b = fsx().readFileSync(file) as Uint8Array;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  expect(Array.from(b.subarray(0, 8)).map((x) => x.toString(16).padStart(2, '0')).join('')).toBe('89504e470d0a1a0a'); // ลายเซ็น PNG
  return { width: view.getUint32(16), height: view.getUint32(20), colorType: b[25] };
}

describe('logo C assets (T-2803)', () => {
  it('app icon: 1024x1024 and opaque (no alpha channel — iOS rejects a transparent icon)', () => {
    const png = readPng(asset('icon.png'));
    expect(png).toMatchObject({ width: 1024, height: 1024 });
    expect([0, 2]).toContain(png.colorType); // 2 = RGB ไม่มี alpha
  });

  it.each(['android-icon-foreground.png', 'android-icon-monochrome.png'])('%s: 1024 with an alpha channel (adaptive icon layer)', (f) => {
    expect(readPng(asset(f))).toMatchObject({ width: 1024, height: 1024, colorType: 6 });
  });

  it('android adaptive background and favicon exist at the right size', () => {
    expect(readPng(asset('android-icon-background.png'))).toMatchObject({ width: 1024, height: 1024 });
    expect(readPng(asset('favicon.png'))).toMatchObject({ width: 48, height: 48 });
  });

  it('splash logos (light + dark) are transparent 1024 canvases', () => {
    for (const f of ['splash-icon.png', 'splash-icon-dark.png']) expect(readPng(asset(f))).toMatchObject({ width: 1024, height: 1024, colorType: 6 });
  });

  it('SVG sources are kept next to the exporter, drawn with the theme colours (5 bars, the 4th is the blue one)', () => {
    for (const [file, ink, blue] of [
      ['logo-c-mark-dark.svg', dark.ink, dark.primary],
      ['logo-c-mark-light.svg', light.ink, light.primary],
      ['logo-c-lockup-dark.svg', dark.ink, dark.primary],
      ['logo-c-lockup-light.svg', light.ink, light.primary],
    ] as const) {
      const svg = String(fsx().readFileSync(asset('brand', file), 'utf8'));
      expect(svg.match(/<path /g)).toHaveLength(5);
      expect(svg.match(new RegExp(`fill="${blue}"`, 'g'))).toHaveLength(1);
      expect(svg.match(new RegExp(`fill="${ink}"`, 'g'))).toHaveLength(4 + (file.includes('lockup') ? 1 : 0)); // ชื่อ FUTDiva ในป้ายรวมใช้ ink
    }
    expect(fsx().existsSync(asset('brand', 'export-brand.mjs'))).toBe(true);
  });

  it('the exporter keeps the same colours as theme.ts (it lives outside the bundle, so it holds a copy)', () => {
    const src = String(fsx().readFileSync(asset('brand', 'export-brand.mjs'), 'utf8'));
    for (const v of [dark.bg, dark.ink, dark.primary, light.bg, light.ink, light.primary]) expect(src).toContain(`'${v}'`);
  });
});

describe('app.config splash + icon wiring (T-2803 · MA-17)', () => {
  const cfg = makeConfig({ config: {} } as never);
  const plugin = (cfg.plugins ?? []).find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen') as [string, Record<string, unknown>] | undefined;

  it('uses the app icon and adaptive icon files made from logo C', () => {
    expect(cfg.icon).toBe('./assets/icon.png');
    expect(cfg.android?.adaptiveIcon).toMatchObject({
      foregroundImage: './assets/android-icon-foreground.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    });
    for (const rel of [cfg.icon, cfg.android?.adaptiveIcon?.foregroundImage, cfg.android?.adaptiveIcon?.backgroundImage, cfg.android?.adaptiveIcon?.monochromeImage]) {
      expect(fsx().existsSync(pathx().join(__dirname, '..', String(rel)))).toBe(true);
    }
  });

  it('configures expo-splash-screen with the logo on the theme background (light = image, dark = dark.image)', () => {
    expect(plugin).toBeDefined();
    expect(plugin?.[1]).toMatchObject({
      backgroundColor: SPLASH_LIGHT_BG,
      image: './assets/splash-icon.png',
      dark: { backgroundColor: NATIVE_BG, image: './assets/splash-icon-dark.png' },
    });
    for (const rel of ['./assets/splash-icon.png', './assets/splash-icon-dark.png']) expect(fsx().existsSync(pathx().join(__dirname, '..', rel))).toBe(true);
  });

  it('splash backgrounds equal the theme backgrounds in theme.ts', () => {
    expect(NATIVE_BG).toBe(dark.bg);
    expect(SPLASH_LIGHT_BG).toBe(light.bg);
  });

  it('declares the two approved dependencies (MA-12 · MA-17) and nothing else new', () => {
    const pkg = JSON.parse(String(fsx().readFileSync(pathx().join(__dirname, '..', 'package.json'), 'utf8'))) as { dependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies)).toEqual(expect.arrayContaining(['expo-splash-screen', 'react-native-svg']));
    expect(Object.keys(pkg.dependencies)).not.toEqual(expect.arrayContaining(['react-native-reanimated']));
  });
});

describe('colour constants outside the theme tokens (T-2803)', () => {
  it('Google button colours match the brand sheet checked on 2026-12-08', () => {
    expect(GOOGLE_BUTTON.light).toEqual({ fill: '#FFFFFF', stroke: '#747775', text: '#1F1F1F' });
    expect(GOOGLE_BUTTON.dark).toEqual({ fill: '#131314', stroke: '#8E918F', text: '#E3E3E3' });
    expect(GOOGLE_BUTTON.logoBackground).toBe('#FFFFFF');
    expect(Object.values(GOOGLE_BUTTON.logo)).toEqual(['#EA4335', '#4285F4', '#FBBC05', '#34A853']);
  });
  it('sheep are black and white in both themes (the meaning of the game, not a theme colour)', () => {
    expect(SHEEP_COLORS).toEqual({ black: '#0A1322', white: '#F2F6FF' });
  });
});
