import { TIME_OPTIONS, DECK_SIZE, createTiltDetector, headsItemCode, screenUpness, fetchHeadsDeck } from '../src/game/headsup';
import { AVATAR_PALETTE, colorForName } from '../src/theme';

describe('theme (T-1205)', () => {
  it('colorForName is stable per name and always picks from the palette', () => {
    expect(colorForName('Alice')).toBe(colorForName('Alice'));
    for (const n of ['', 'a', 'สมชาย', 'ผู้เล่น12']) expect(AVATAR_PALETTE).toContain(colorForName(n));
  });

  it('matches the web palette hash (same colour as client/src/theme.js)', () => {
    // hash = h*31 + code (>>> 0) mod 8 — คำนวณมือ: 'a' = 97 → 97 % 8 = 1
    expect(colorForName('a')).toBe(AVATAR_PALETTE[1]);
  });
});

describe('headsup helpers (T-1205)', () => {
  it('keeps the web constants', () => {
    expect([...TIME_OPTIONS]).toEqual([30, 60, 90]);
    expect(DECK_SIZE).toBe(60);
    expect(headsItemCode('legends')).toBe('headsup_cat_legends');
  });

  it('screenUpness: face-up = 1, face-down = -1, upright = 0', () => {
    expect(screenUpness(0, 0)).toBeCloseTo(1);
    expect(screenUpness(180, 0)).toBeCloseTo(-1);
    expect(screenUpness(90, 0)).toBeCloseTo(0);
    expect(screenUpness('x', 0)).toBeNull();
  });

  it('tilt detector fires only after re-arming upright', () => {
    const onHit = jest.fn();
    const onPass = jest.fn();
    const d = createTiltDetector({ onHit, onPass });
    d.feed(-0.9); // ยังไม่ armed
    expect(onHit).not.toHaveBeenCalled();
    d.feed(0); // armed
    d.feed(-0.9);
    d.feed(-0.9); // ไม่นับซ้ำ
    expect(onHit).toHaveBeenCalledTimes(1);
    d.feed(0);
    d.feed(0.9);
    expect(onPass).toHaveBeenCalledTimes(1);
    d.feed(null);
    d.feed(NaN);
  });

  it('headsup deck request goes through the Bearer client', async () => {
    const post = jest.fn(async () => ({ players: [] }));
    await fetchHeadsDeck({ post } as never, ['a'], 60, 90);
    // RM-19: `seconds` บังคับ (30/60/90) — ไม่ส่ง = 400
    expect(post).toHaveBeenCalledWith('/api/headsup/deck', { categories: ['a'], count: 60, seconds: 90 });
  });
});
