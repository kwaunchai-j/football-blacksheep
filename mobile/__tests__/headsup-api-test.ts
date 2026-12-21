import { ApiError } from '../src/api/client';
import {
  DECK_SIZE,
  FINISH_RETRY_DELAYS_MS,
  createTiltDetector,
  deckTokenExpiresAt,
  fetchHeadsCategories,
  fetchHeadsDeck,
  parseCategories,
  parseDeck,
  submitFinish,
  upnessFromRadians,
} from '../src/game/headsup';

// T-2106 · TP-RM19 ข้อ 16 · 17a — ตัวเรียก API ของ Heads Up (รูปคำตอบจริงของ server) + ลองซ้ำ /finish + ตัวตรวจเอียง
// ค่าสมมติทั้งก้อน (ไม่ใช่ความลับ): รูป hd1.<userId>.<issuedAt>.<seconds>.<minSec>.<mac> — ตัวแปลงฝั่งแอปอ่านแค่ส่วนหน้า ไม่ตรวจ mac · issuedAt 1_700_000_000 · seconds 60 · หมดอายุ = issuedAt + 60 + 3600
const FAKE_DECK_TOKEN = ['hd1', '7', '1700000000', '60', '60', 'placeholder-mac-not-a-secret'].join('.');
const EXPIRES_MS = (1_700_000_000 + 60 + 3600) * 1000;

const apiWith = (...replies: unknown[]) => {
  const post = jest.fn(async () => {
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  return { api: { post, get: jest.fn() } as never, post };
};

describe('categories + deck (RM-19)', () => {
  it('parses the server rows and keeps locked ones too (owned: false); broken rows are dropped one by one', async () => {
    const get = jest.fn(async () => ({
      categories: [
        { id: 1, code: 'mu', nameTh: 'นักเตะแมนยู', subtitle: 'ปีศาจแดง', owned: true, isFree: true, kitColor: '#c8333b', trimColor: '#f2f2f2', shirtNo: 7, playerCount: 40 },
        { id: 2, code: 'paid', nameTh: 'หมวดเสียเงิน', subtitle: '', owned: false },
        { code: '', nameTh: 'ไม่มีรหัส' },
        { code: 'x', nameTh: '   ' },
        { code: 'bad', nameTh: 'สีเพี้ยน', owned: true, kitColor: 'red', shirtNo: 'x' },
      ],
    }));
    const list = await fetchHeadsCategories({ get } as never);
    expect(get).toHaveBeenCalledWith('/api/headsup/categories');
    expect(list.map((c) => c.code)).toEqual(['mu', 'paid', 'bad']);
    expect(list.map((c) => c.owned)).toEqual([true, false, true]);
    expect(list[0]).toMatchObject({ nameTh: 'นักเตะแมนยู', subtitle: 'ปีศาจแดง', kitColor: '#c8333b', shirtNo: 7 });
    expect(list[2]).toMatchObject({ kitColor: null, shirtNo: null });
    // server รุ่นเก่าไม่ส่งลาย/รูป → เสื้อสีเดียว ไม่มีรูป
    expect(list[2]).toMatchObject({ shirt: 'plain', imagePath: null });
    expect(parseCategories(null)).toEqual([]);
    expect(parseCategories({ categories: 'x' })).toEqual([]);
  });

  it('asks for the full deck size and sends `seconds` exactly as chosen (30 / 60 / 90)', async () => {
    for (const s of [30, 60, 90] as const) {
      const { api, post } = apiWith({ players: [], deckToken: FAKE_DECK_TOKEN });
      await fetchHeadsDeck(api, 'mu', DECK_SIZE, s);
      expect(post).toHaveBeenCalledWith('/api/headsup/deck', { categories: ['mu'], count: DECK_SIZE, seconds: s });
    }
  });

  it('parseDeck needs players[] and a deckToken; unusable players are dropped', () => {
    expect(parseDeck({ players: [{ id: 1, nameTh: 'เดวิด เบ็คแฮม', hint: 'นักเตะแมนยู' }, { id: 'x', nameTh: 'a' }, { id: 2, nameTh: ' ' }], deckToken: FAKE_DECK_TOKEN })).toEqual({
      players: [{ id: 1, nameTh: 'เดวิด เบ็คแฮม', hint: 'นักเตะแมนยู' }],
      deckToken: FAKE_DECK_TOKEN,
    });
    expect(parseDeck({ players: [] })).toBeNull();
    expect(parseDeck({ deckToken: FAKE_DECK_TOKEN })).toBeNull();
    expect(parseDeck(null)).toBeNull();
  });
});

describe('submitFinish (U-45 · RM-19 · #88)', () => {
  const noWait = { sleep: jest.fn(async () => undefined) };

  it('reads { granted, newlyGranted } from the server (newlyGranted, not granted, decides "new")', async () => {
    const { api, post } = apiWith({ granted: true, newlyGranted: false });
    expect(await submitFinish(api, FAKE_DECK_TOKEN, noWait)).toEqual({ kind: 'done', granted: true, newlyGranted: false });
    expect(post).toHaveBeenCalledWith('/api/headsup/finish', { deckToken: FAKE_DECK_TOKEN });
    expect(await submitFinish(apiWith({ granted: true, newlyGranted: true }).api, FAKE_DECK_TOKEN, noWait)).toEqual({ kind: 'done', granted: true, newlyGranted: true });
    expect(await submitFinish(apiWith({ granted: false, newlyGranted: false }).api, FAKE_DECK_TOKEN, noWait)).toEqual({ kind: 'done', granted: false, newlyGranted: false });
    expect(await submitFinish(apiWith({}).api, FAKE_DECK_TOKEN, noWait)).toEqual({ kind: 'done', granted: false, newlyGranted: false }); // ไม่เดาว่าได้
  });

  it('400 → notCounted at once (no retry) — every verification failure reads the same', async () => {
    const { api, post } = apiWith(new ApiError(400, 'ไม่นับเป็นเกมที่เล่นจบ'));
    expect(await submitFinish(api, FAKE_DECK_TOKEN, noWait)).toEqual({ kind: 'notCounted' });
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('500 → retries with the SAME token, at most 3 times, with growing gaps', async () => {
    const sleeps: number[] = [];
    const { api, post } = apiWith(new ApiError(500, 'x'), new ApiError(500, 'x'), { granted: true, newlyGranted: true });
    const out = await submitFinish(api, FAKE_DECK_TOKEN, { sleep: async (ms) => void sleeps.push(ms), now: () => EXPIRES_MS - 1000 });
    expect(out).toEqual({ kind: 'done', granted: true, newlyGranted: true });
    expect(post).toHaveBeenCalledTimes(3);
    expect(post.mock.calls.every((c) => (c as unknown[])[1] && ((c as unknown[])[1] as { deckToken: string }).deckToken === FAKE_DECK_TOKEN)).toBe(true);
    expect(sleeps).toEqual([1_000, 3_000]);
    expect(FINISH_RETRY_DELAYS_MS.length).toBe(3);
    expect([...FINISH_RETRY_DELAYS_MS]).toEqual([...FINISH_RETRY_DELAYS_MS].sort((a, b) => a - b));
  });

  it('gives up after 3 retries (4 calls in all) → failed, so the player can try again by hand', async () => {
    const { api, post } = apiWith(...Array.from({ length: 6 }, () => new ApiError(500, 'x')));
    expect(await submitFinish(api, FAKE_DECK_TOKEN, { sleep: async () => undefined, now: () => EXPIRES_MS - 1000 })).toEqual({ kind: 'failed' });
    expect(post).toHaveBeenCalledTimes(4);
  });

  it('does not retry 429 (#88) or a dropped connection — failed at once', async () => {
    const a = apiWith(new ApiError(429, 'ปรับแต่งโปรไฟล์ถี่เกินไป'));
    expect(await submitFinish(a.api, FAKE_DECK_TOKEN, noWait)).toEqual({ kind: 'failed' });
    expect(a.post).toHaveBeenCalledTimes(1);
    const b = apiWith(new ApiError(0, 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้'));
    expect(await submitFinish(b.api, FAKE_DECK_TOKEN, noWait)).toEqual({ kind: 'failed' });
    expect(b.post).toHaveBeenCalledTimes(1);
  });

  it('stops retrying once the token window (issuedAt + seconds + 3600) has passed', async () => {
    let t = EXPIRES_MS - 500;
    const { api, post } = apiWith(new ApiError(500, 'x'), { granted: true, newlyGranted: true });
    const out = await submitFinish(api, FAKE_DECK_TOKEN, { sleep: async () => void (t += 1000), now: () => t });
    expect(out).toEqual({ kind: 'notCounted' }); // server จะตอบ 400 อยู่ดี
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('reads the token window from the token shape', () => {
    expect(deckTokenExpiresAt(FAKE_DECK_TOKEN)).toBe(EXPIRES_MS);
    expect(deckTokenExpiresAt('garbage')).toBeNull();
  });
});

describe('tilt helpers', () => {
  it('expo-sensors gives radians: face up = 1 · face down = -1 · upright = 0', () => {
    expect(upnessFromRadians(0, 0)).toBeCloseTo(1);
    expect(upnessFromRadians(Math.PI, 0)).toBeCloseTo(-1);
    expect(upnessFromRadians(Math.PI / 2, 0)).toBeCloseTo(0);
    expect(upnessFromRadians(undefined, 0)).toBeNull();
  });

  it('disarm() makes the detector wait for an upright phone again', () => {
    const onHit = jest.fn();
    const d = createTiltDetector({ onHit, onPass: jest.fn() });
    d.feed(0);
    expect(d.isArmed()).toBe(true);
    d.disarm();
    d.feed(-0.9);
    expect(onHit).not.toHaveBeenCalled();
    d.feed(0);
    d.feed(-0.9);
    expect(onHit).toHaveBeenCalledTimes(1);
  });
});
