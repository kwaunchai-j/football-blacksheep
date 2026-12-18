import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet, Text } from 'react-native';

import PlayerAvatar from '../src/components/PlayerAvatar';
import ProfileFrame from '../src/components/ProfileFrame';
import { FRAME_ART, MOTIONS, type FrameArtCode, type Motion } from '../src/config/frameArt';
import { FRAME_STYLES, frameBadge, frameRing, frameRingWidth, stripeStops } from '../src/config/frames';

// รายการ code ที่ seed ไว้ในฐานข้อมูลจริง — รวมทุก migration ปัจจุบัน (server/src/db/migrations/*.sql ตามลำดับชื่อไฟล์ ไม่รวม legacy/)
// ถ้าเพิ่ม code ใหม่ที่ฐาน (ไม่ว่าใน 0001 หรือ migration ถัดไป) แล้วแอปไม่มีสูตร เทสต์นี้ต้องแดง
// (types ของ node ไม่ได้เปิดในแอป จึงใช้ requireActual · path อิงตำแหน่งไฟล์เทสต์ ไม่ขึ้นกับ cwd ที่รัน jest)
declare const __dirname: string; // CommonJS ของ jest (ไม่เปิด @types/node ในแอป)

function seededFrameCodes(): string[] {
  const { readFileSync, readdirSync } = jest.requireActual<{
    readFileSync(p: string, enc: string): string;
    readdirSync(p: string): string[];
  }>('fs');
  const { join } = jest.requireActual<{ join(...p: string[]): string }>('path');
  const dir = join(__dirname, '..', '..', 'server', 'src', 'db', 'migrations');
  const codes = new Set<string>();
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(dir, file), 'utf8');
    for (const insert of Array.from(sql.matchAll(/INSERT\s+INTO\s+frames\b/gi))) {
      const start = insert.index ?? 0;
      const end = sql.indexOf(';', start);
      const block = sql.slice(start, end === -1 ? undefined : end);
      // ทุกแถว VALUES ขึ้นต้น `('code',` — รวมแถวแรกที่อยู่บรรทัดเดียวกับคำว่า VALUES (เช่น 0003 beta_tester)
      for (const m of Array.from(block.matchAll(/\(\s*'([a-z0-9_]+)'\s*,/g))) codes.add(m[1]);
    }
  }
  return Array.from(codes);
}

describe('frame recipes vs database frames.code (TP-1205 ข้อ 1 · MA-12)', () => {
  const codes = seededFrameCodes();

  it('finds the seeded codes', () => {
    expect(codes.length).toBeGreaterThanOrEqual(12);
    expect(codes).toContain('rank_1_s');
    expect(codes).toContain('beta_tester'); // กรอบ beta (0003 · RM-17) ต้องถูกนับด้วย — ไม่มีสูตร = ไม่มีกรอบบนจอ
  });

  it.each(codes)('has a recipe for %s', (code) => {
    expect(FRAME_STYLES).toHaveProperty(code);
    expect(frameRing(code, 48)).not.toBeNull();
  });

  it('has no recipe for a code that is not in the database', () => {
    expect(Object.keys(FRAME_STYLES).filter((c) => !codes.includes(c))).toEqual([]);
  });

  it('ring thickness scales with size, min 3px', () => {
    expect(frameRingWidth(20)).toBe(3);
    expect(frameRingWidth(100)).toBe(9);
  });

  it('returns null for unknown / empty codes (including Object.prototype names)', () => {
    for (const c of [null, undefined, '', 'brand_new_frame', 'toString', 'constructor']) expect(frameRing(c, 40)).toBeNull();
  });
});

describe('<ProfileFrame>', () => {
  it.each(seededFrameCodes())('draws a ring around the avatar for %s', async (code) => {
    await render(
      <ProfileFrame frameCode={code} size={48}>
        <Text>face</Text>
      </ProfileFrame>,
    );
    expect(screen.getByTestId('profile-frame-ring')).toBeTruthy();
    expect(screen.getByText('face')).toBeTruthy();
  });

  it('unknown code: no ring but the avatar is still shown (fallback, never empty)', async () => {
    await render(
      <ProfileFrame frameCode="brand_new_frame" size={48}>
        <Text>face</Text>
      </ProfileFrame>,
    );
    expect(screen.queryByTestId('profile-frame-ring')).toBeNull();
    expect(screen.getByText('face')).toBeTruthy();
  });

  it('no frame: renders children only', async () => {
    await render(
      <ProfileFrame frameCode={null} size={48}>
        <Text>face</Text>
      </ProfileFrame>,
    );
    expect(screen.queryByTestId('profile-frame-ring')).toBeNull();
    expect(screen.queryByTestId('profile-frame-asset')).toBeNull();
    expect(screen.getByText('face')).toBeTruthy();
  });

  it('assetUrl takes precedence over the recipe, and a failed image falls back to the recipe', async () => {
    await render(
      <ProfileFrame frameCode="aura_gold" size={48} assetUrl="https://cdn.example.test/aura_gold.png">
        <Text>face</Text>
      </ProfileFrame>,
    );
    expect(screen.getByTestId('profile-frame-asset')).toBeTruthy();
    expect(screen.queryByTestId('profile-frame-ring')).toBeNull();
        await fireEvent(screen.getByTestId('profile-frame-image'), 'error');
    expect(screen.queryByTestId('profile-frame-asset')).toBeNull();
    expect(screen.getByTestId('profile-frame-ring')).toBeTruthy();
    expect(screen.getByText('face')).toBeTruthy();
  });
});

// กรอบแบบภาพมีเอฟเฟกต์ (ผู้ใช้เลือกแบบ 2026-12-19)
describe('art frames', () => {
  const CODES = Object.keys(FRAME_ART) as FrameArtCode[];
  const hidden = { includeHiddenElements: true };
  const settle = () =>
    act(async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });
  const draw = async (code: string, size: number, reduceMotion = false) => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduceMotion);
    await render(
      <ProfileFrame frameCode={code} size={size}>
        <Text>face</Text>
      </ProfileFrame>,
    );
    await settle();
  };
  afterEach(() => jest.restoreAllMocks());

  it('covers the three approved frames', () => {
    expect(CODES.sort()).toEqual(['aura_storm', 'trophy_golden_ball', 'trophy_silver_cup']);
  });

  it.each(CODES)('%s moves on the profile (88) and stays a still picture in rooms and lists (30–48)', async (code) => {
    await draw(code, 88);
    expect(screen.getByTestId('frame-art-moving', hidden)).toBeTruthy();
    expect(screen.getByText('face')).toBeTruthy();
    for (const size of [30, 36, 40, 44, 48]) {
      await screen.unmount();
      await draw(code, size);
      expect(screen.getByTestId('frame-art-still', hidden)).toBeTruthy();
      expect(screen.queryByTestId('frame-art-moving', hidden)).toBeNull();
    }
  });

  it.each(CODES)('%s is still at any size when the device asks to reduce motion', async (code) => {
    await draw(code, 88, true);
    expect(screen.getByTestId('frame-art-still', hidden)).toBeTruthy();
    expect(screen.queryByTestId('frame-art-moving', hidden)).toBeNull();
  });

  it('takes the same room in a row as a plain ring, so names and rows do not shift', async () => {
    const width = () => StyleSheet.flatten(screen.getByTestId('profile-frame-ring').props.style).width;
    for (const size of [30, 40, 48]) {
      await draw('aura_storm', size);
      expect(width()).toBe(size + frameRingWidth(size) * 2 + 2);
      await screen.unmount();
    }
    // ขนาดใหญ่ไม่ได้อยู่ในแถว — จองที่ให้ของประดับ ไม่ถูกขอบจอตัด
    await draw('aura_storm', 88);
    expect(width()).toBeGreaterThan(88 * 1.4);
  });

  it('motion tracks are valid: same length, in order, covering the whole loop', () => {
    for (const [name, motion] of Object.entries<Motion>(MOTIONS)) {
      for (const [prop, track] of Object.entries(motion)) {
        const [at, values] = track;
        expect([name, prop, at.length]).toEqual([name, prop, values.length]);
        expect([at[0], at[at.length - 1]]).toEqual([0, 1]);
        expect([...at].sort((a, b) => a - b)).toEqual([...at]);
      }
    }
  });

  it('no layer flashes more than 3 times a second', () => {
    for (const code of CODES) {
      for (const layer of FRAME_ART[code].layers) {
        const opacity = layer.motion ? (MOTIONS[layer.motion] as Motion).opacity : undefined;
        if (!opacity) continue;
        const v = opacity[1];
        const peaks = v.filter((x, i) => x > v[(i - 1 + v.length) % v.length] && x >= v[(i + 1) % v.length]).length;
        expect((peaks * 1000) / (layer.period ?? 1000)).toBeLessThanOrEqual(3);
      }
    }
  });
});

describe('<PlayerAvatar>', () => {
  it('shows the first letter on a name-coloured face by default', async () => {
    await render(<PlayerAvatar name="สมชาย" />);
    expect(screen.getByText('ส')).toBeTruthy();
  });

  it('shows "?" for an empty name', async () => {
    await render(<PlayerAvatar name="  " />);
    expect(screen.getByText('?')).toBeTruthy();
  });

  it('preset shows the emoji only (no initial next to it)', async () => {
    await render(<PlayerAvatar name="Bob" avatar={{ kind: 'preset', ref: '🦊', frameCode: null }} />);
    expect(screen.getByText('🦊')).toBeTruthy();
    expect(screen.queryByText('B')).toBeNull();
  });

  it('dimmed ignores the preset and shows the initial', async () => {
    await render(<PlayerAvatar name="Bob" dimmed avatar={{ kind: 'preset', ref: '🦊', frameCode: null }} />);
    expect(screen.getByText('B')).toBeTruthy();
  });

  it('draws the equipped frame', async () => {
    await render(<PlayerAvatar name="Bob" avatar={{ kind: 'letter', ref: null, frameCode: 'rank_2_s' }} />);
    expect(screen.getByTestId('profile-frame-ring')).toBeTruthy();
  });
});

// สีกรอบไม่ขึ้นกับธีม (MA-17) — อ่านจากสูตรของกรอบเอง
const betaSpec = FRAME_STYLES.beta_tester;
const [ACCENT, INK] = betaSpec.kind === 'stripes' ? betaSpec.colors : ['', ''];

describe('beta_tester frame — concept B (T-2716 · UX-1 · UX-2 · RM-17)', () => {
  it('is drawn from code: 9 sharp stripes alternating ACCENT / INK, starting and ending with ACCENT, no glow', () => {
    const ring = frameRing('beta_tester', 48);
    expect(ring).not.toBeNull();
    expect(ring?.glowColor).toBeNull();
    const stops = stripeStops([ACCENT, INK], 9);
    expect(stops.colors).toHaveLength(18);
    expect(stops.locations).toHaveLength(18);
    expect(stops.colors[0]).toBe(ACCENT);
    expect(stops.colors[17]).toBe(ACCENT);
    expect(stops.colors.filter((c) => c === ACCENT)).toHaveLength(10); // 5 แถบ × 2 จุด
    expect(stops.colors.filter((c) => c === INK)).toHaveLength(8); // 4 แถบ × 2 จุด
    expect(stops.locations[0]).toBe(0);
    expect(stops.locations[17]).toBe(1);
    // ขอบคม: แต่ละรอยต่อมีสองจุดที่ตำแหน่งเดียวกัน
    expect(stops.locations[1]).toBe(stops.locations[2]);
    expect(ring?.colors).toEqual(stops.colors);
    expect(ring?.locations).toEqual(stops.locations);
  });

  it('badge text is "BETA" with font max(8, 11.5%) and padding max(3, 7%)', () => {
    const spec = FRAME_STYLES.beta_tester;
    if (spec.kind !== 'stripes') throw new Error('beta_tester must be a stripes frame');
    expect(frameBadge(spec, 36)).toMatchObject({ text: 'BETA', fontSize: 8, paddingHorizontal: 3 });
    expect(frameBadge(spec, 88)).toMatchObject({ fontSize: 10, paddingHorizontal: 6 });
    expect(frameBadge(spec, 200)).toMatchObject({ fontSize: 23, paddingHorizontal: 14 });
    expect(frameBadge(spec, 88).a11yLabel).toMatch(/Beta Tester/);
  });

  it.each([36, 44, 88])('<ProfileFrame> at %dpx draws the ring, the avatar and the BETA label', async (size) => {
    await render(
      <ProfileFrame frameCode="beta_tester" size={size}>
        <Text>face</Text>
      </ProfileFrame>,
    );
    expect(screen.getByTestId('profile-frame-ring')).toBeTruthy();
    expect(screen.getByText('face')).toBeTruthy();
    expect(screen.getByText('BETA')).toBeTruthy();
    expect(screen.getByLabelText('กรอบ Beta Tester')).toBeTruthy();
  });

  it('other frames have no label', async () => {
    await render(
      <ProfileFrame frameCode="aura_gold" size={48}>
        <Text>face</Text>
      </ProfileFrame>,
    );
    expect(screen.queryByTestId('profile-frame-badge')).toBeNull();
  });

  it('assetUrl (after T-2717) replaces both the ring and the label with the picture', async () => {
    await render(
      <ProfileFrame frameCode="beta_tester" size={48} assetUrl="https://cdn.example.test/beta.png">
        <Text>face</Text>
      </ProfileFrame>,
    );
    expect(screen.getByTestId('profile-frame-asset')).toBeTruthy();
    expect(screen.queryByTestId('profile-frame-ring')).toBeNull();
    expect(screen.queryByText('BETA')).toBeNull();
  });

  it('a failed picture falls back to the code-drawn frame with the label', async () => {
    await render(
      <ProfileFrame frameCode="beta_tester" size={48} assetUrl="https://cdn.example.test/beta.png">
        <Text>face</Text>
      </ProfileFrame>,
    );
    await fireEvent(screen.getByTestId('profile-frame-image'), 'error');
    expect(screen.getByText('BETA')).toBeTruthy();
  });

  it('<PlayerAvatar> keeps the letter readable inside the beta frame', async () => {
    await render(<PlayerAvatar name="สมชาย" avatar={{ kind: 'letter', ref: null, frameCode: 'beta_tester' }} size={40} />);
    expect(screen.getByText('ส')).toBeTruthy();
    expect(screen.getByText('BETA')).toBeTruthy();
  });
});
