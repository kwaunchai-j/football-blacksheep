// ด่านกันค่าสีตรงในจอ/คอมโพเนนต์ (T-2802 · MA-17 · TP-2802 ข้อ 3) — สีต้องมาจาก useTheme() เท่านั้น
// ยกเว้น 2 ไฟล์: src/theme.ts (token) และ src/config/frames.ts (สูตรสีกรอบรูป ซึ่งตั้งใจไม่ขึ้นกับธีม)
declare const __dirname: string; // CommonJS ของ jest (ไม่เปิด @types/node ในแอป)

type Fs = { readFileSync(p: string, enc: string): string; readdirSync(p: string, o: { withFileTypes: true }): { name: string; isDirectory(): boolean }[] };
const fs = () => jest.requireActual<Fs>('fs');
const { join, relative } = (() => jest.requireActual<{ join(...p: string[]): string; relative(a: string, b: string): string }>('path'))();

const SRC = join(__dirname, '..', 'src');
const EXEMPT = new Set(['theme.ts', 'config/frames.ts']);

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs().readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

const files = sourceFiles(SRC).map((p) => ({ path: p, rel: relative(SRC, p).split('\\').join('/') }));
const checked = files.filter((f) => !EXEMPT.has(f.rel));

// เอาคอมเมนต์ออก (เลข hex/ชื่อสีในคำอธิบายไม่นับ) แล้วหาค่าสีที่เป็นโค้ดจริง
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
}

const HEX = /#[0-9a-fA-F]{3,8}\b/;
const FUNC = /\b(rgb|rgba|hsl|hsla)\s*\(/i;
const NAMED = /['"`](white|black|red|green|blue|gray|grey|yellow|orange|purple|pink|silver|gold|navy|teal|cyan|magenta)['"`]/i;
const OLD_TOKENS = /\b(BG_BASE|SURFACE_ALT|SURFACE|BORDER|INK_MUTED|INK_SUBTLE|INK|ON_SOLID|ACCENT|SUCCESS|HIGHLIGHT|INFO|DANGER|PLUM)\b/;

describe('no hard-coded colours outside the token file and frame recipes (TP-2802 ข้อ 3)', () => {
  it('scans a meaningful set of files', () => {
    expect(checked.length).toBeGreaterThan(40);
    expect(checked.some((f) => f.rel === 'screens/HomeScreen.tsx')).toBe(true);
    expect(checked.some((f) => f.rel === 'components/Button.tsx')).toBe(true);
    expect(files.some((f) => f.rel === 'config/frames.ts')).toBe(true);
  });

  it.each(checked.map((f) => [f.rel, f.path]))('%s has no hex / rgb() / named colour literals', (_rel, path) => {
    const text = code(fs().readFileSync(path, 'utf8'));
    expect(text).not.toMatch(HEX);
    expect(text).not.toMatch(FUNC);
    expect(text).not.toMatch(NAMED);
  });

  it.each(checked.map((f) => [f.rel, f.path]))('%s does not use the old fixed colour constants', (_rel, path) => {
    const text = code(fs().readFileSync(path, 'utf8'));
    expect(text).not.toMatch(OLD_TOKENS);
  });

  it('frame recipes do not read the theme (frame colours are identical in both themes — MA-17)', () => {
    const frames = fs().readFileSync(join(SRC, 'config', 'frames.ts'), 'utf8');
    expect(code(frames)).not.toMatch(/from\s+['"]\.\.\/(theme|useTheme)['"]/);
    const profileFrame = fs().readFileSync(join(SRC, 'components', 'ProfileFrame.tsx'), 'utf8');
    expect(code(profileFrame)).not.toMatch(/useTheme|from\s+['"]\.\.\/theme['"]/);
  });

  it('the guard itself catches a violation (self-test)', () => {
    expect(code("const a = { color: '#fff' };")).toMatch(HEX);
    expect(code("const a = 'rgba(0,0,0,0.5)';")).toMatch(FUNC);
    expect(code("const a = { color: 'white' };")).toMatch(NAMED);
    expect(code("// color: '#fff'\nconst a = 1;")).not.toMatch(HEX);
  });
});
