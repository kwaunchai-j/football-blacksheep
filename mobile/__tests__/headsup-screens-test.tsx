import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { TimerBox } from '../src/components/CountdownTimer';
import type { HeadsUpDevice } from '../src/game/headsupDevice';
import { parseCategories } from '../src/game/headsup';
import HeadsUpScreen from '../src/screens/HeadsUpScreen';
import HeadsUpSetup from '../src/screens/headsup/HeadsUpSetup';
import { ART_LIGHT, ART_NAME_BAND, dark } from '../src/theme';
import { renderGameScreen, setupGame, type GameHarness } from '../test-utils/gameHarness';
import { FULL_CONFIG, flush, type FakeHandler } from '../test-utils/harness';

// T-2106 · RM-19 · UX-50…UX-59 · TP-RM19 ข้อ 14–25 — จอ "ทายนักเตะบนหัว" ด้วย server ปลอมและ "เครื่อง" ปลอม (เซ็นเซอร์ · แนวจอ · กันจอดับ · AppState)
// สิ่งที่ลองได้เฉพาะบนเครื่องจริง (การเอียงจริง · การล็อกแนวนอน · จอไม่ดับ · สลับแอปจริง) ไม่อยู่ในไฟล์นี้ — ดู T-2603

// ให้ "ออกไปหน้าแรก" ไม่ถอดจอเมื่อ hold = true (เลียนช่วงแอนิเมชันถอยกลับที่จอยังอยู่) — ปกติใช้ router จริง
const mockNav = { hold: false, back: jest.fn() };
jest.mock('expo-router', () => {
  const actual = jest.requireActual('expo-router');
  return { ...actual, useRouter: () => { const r = actual.useRouter(); return mockNav.hold ? { ...r, canGoBack: () => true, back: mockNav.back } : r; } };
});

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', apiBaseUrl: 'http://192.168.1.50:3000', googleWebClientId: null, googleIosClientId: null } } },
}));

// ค่าสมมติทั้งก้อน (ไม่ใช่ความลับ): รูป hd1.<userId>.<issuedAt>.<seconds>.<minSec>.<mac> — ตัวแปลงฝั่งแอปอ่านแค่ส่วนหน้า ไม่ตรวจ mac
const FAKE_DECK_TOKEN = ['hd1', '1', '1700000000', '60', '60', 'placeholder-mac-not-a-secret'].join('.');
const CATEGORIES = [
  { id: 1, code: 'mu', nameTh: 'นักเตะแมนยู', subtitle: 'ปีศาจแดง', isFree: true, owned: true, kitColor: '#c8333b', trimColor: '#f2f2f2', shirtNo: 7, playerCount: 30 },
  { id: 2, code: 'mc', nameTh: 'นักเตะแมนซิตี้', subtitle: 'เรือใบสีฟ้า', isFree: true, owned: true, kitColor: '#7fb8dc', trimColor: '#14243a', shirtNo: 9, playerCount: 30 },
  { id: 3, code: 'th', nameTh: 'ทีมชาติไทย', subtitle: 'ช้างศึก', isFree: true, owned: true, kitColor: '#2f4ea8', trimColor: '#f2f2f2', shirtNo: 18, playerCount: 30 },
];
const LONG_CATEGORY = {
  id: 4, code: 'old', nameTh: 'นักเตะตำนานยุคเก้าศูนย์ที่ยังจำได้ดี', subtitle: 'รวมกองหน้า กองกลาง กองหลัง และผู้รักษาประตูจากหลายลีก',
  isFree: true, owned: true, kitColor: '#d6a44a', trimColor: '#17181c', shirtNo: 10, playerCount: 30,
};
const LONG_NAME = 'วรชิต กนิษฐ์ศรีบำเพ็ญ';
const NAMES = ['เดวิด เบ็คแฮม', 'เอริก คันโตนา', 'รอย คีน', LONG_NAME, 'ฟิล โฟเดน', 'โรดรี'];
const players = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, nameTh: NAMES[i % NAMES.length], hint: 'นักเตะแมนยู' }));

const BASE: Record<string, FakeHandler> = {
  'GET /api/headsup/categories': { body: { categories: CATEGORIES } },
  'POST /api/headsup/deck': { body: { players: players(30), deckToken: FAKE_DECK_TOKEN } },
  'POST /api/headsup/finish': { body: { granted: true, newlyGranted: true } },
};

// "เครื่อง" ปลอม: บันทึกลำดับคำสั่งที่จอสั่ง และให้เทสต์ป้อนค่าเอียง/สถานะแอปเข้าไปเอง
function fakeDevice({ sensor = true }: { sensor?: boolean } = {}) {
  let feed: ((u: number) => void) | null = null;
  let onActive: ((active: boolean) => void) | null = null;
  const log: string[] = [];
  const device: HeadsUpDevice = {
    startTilt: jest.fn(async (cb) => {
      if (!sensor) return null;
      feed = cb;
      return () => {
        feed = null;
        log.push('tilt-stop');
      };
    }),
    lockLandscape: jest.fn(async () => void log.push('landscape')),
    lockPortrait: jest.fn(async () => void log.push('portrait')),
    keepAwake: jest.fn(async (on: boolean) => void log.push(on ? 'awake-on' : 'awake-off')),
    watchActive: jest.fn((cb) => {
      onActive = cb;
      return () => {
        onActive = null;
      };
    }),
  };
  return { device, log, tilt: (u: number) => feed?.(u), setActive: (a: boolean) => onActive?.(a), hasTilt: () => feed !== null };
}
type Dev = ReturnType<typeof fakeDevice>;

type OpenOpts = { kind?: 'member' | 'guest'; handlers?: Record<string, FakeHandler>; device?: Dev; config?: typeof FULL_CONFIG };

async function open({ kind = 'member', handlers = {}, device = fakeDevice(), config }: OpenOpts = {}) {
  const h: GameHarness = await setupGame({ kind, config, handlers: { ...BASE, ...handlers } });
  await renderGameScreen(h, <Text testID="home-route">home</Text>, {
    headsup: () => <HeadsUpScreen services={h.services} device={device.device} />,
    profile: () => <Text testID="profile-route">profile</Text>,
  });
  const { router } = jest.requireActual<typeof import('expo-router')>('expo-router');
  await act(async () => router.push('/headsup'));
  await flush();
  return { h, dev: device, router };
}

const press = async (id: string) => {
  await fireEvent.press(screen.getByTestId(id));
  await act(async () => void (await flush()));
};
const tick = async (ms: number) => {
  await act(async () => void jest.advanceTimersByTime(ms));
  await act(async () => void (await flush()));
};
const finishCalls = (h: GameHarness) => h.server.callsTo('POST', '/api/headsup/finish');
const deckCalls = (h: GameHarness) => h.server.callsTo('POST', '/api/headsup/deck');

// เริ่มรอบ: กด "เริ่มเลย" → นับ 3 → จอเล่น (ใช้นาฬิกาจำลองตั้งแต่ก่อนกดเริ่ม เพื่อให้ engine ใช้เวลาเดียวกัน)
async function startRound(h: GameHarness) {
  jest.useFakeTimers();
  jest.setSystemTime(10_000_000);
  await press('headsup-start');
  expect(await screen.findByTestId('headsup-count')).toBeTruthy();
  await tick(1000);
  await tick(1000);
  await tick(1000);
  expect(await screen.findByTestId('headsup-card')).toBeTruthy();
  return h;
}
const cardName = () => String(screen.getByTestId('headsup-card').props.children);

afterEach(() => {
  jest.useRealTimers();
  mockNav.hold = false;
  mockNav.back.mockClear();
});

describe('<HeadsUpScreen> setup (UX-51)', () => {
  it('lists the categories with no price, defaults to 60 s and the first category only, and sends nothing else yet', async () => {
    const { h } = await open();
    expect(await screen.findByTestId('headsup-cat-mu')).toBeTruthy();
    expect(screen.getByText('นักเตะแมนยู')).toBeTruthy();
    expect(screen.getByTestId('headsup-cat-mu').props.accessibilityLabel).toBe('นักเตะแมนยู · ปีศาจแดง'); // คำอธิบายอยู่ในเสียงอ่านจอ ไม่เบียดภาพ
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/เหรียญ|ซื้อ|ราคา|ล็อก|🔒|coin/i);
    expect(screen.getByTestId('headsup-time-60').props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByTestId('headsup-cat-mu').props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByTestId('headsup-cat-mc').props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByTestId('headsup-cat-th').props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByTestId('headsup-pick-rule').props.children).toBe('เลือกได้ 1 หมวด');
    expect(screen.getByText('ถือแนวนอน · ก้มลง = ถูก · เงยขึ้น = ข้าม')).toBeTruthy();
    expect(deckCalls(h)).toHaveLength(0);
  });

  it('only one category at a time: picking another moves the choice; pressing it again keeps it', async () => {
    await open();
    await screen.findByTestId('headsup-cat-mu');
    const checked = (code: string) => screen.getByTestId(`headsup-cat-${code}`).props.accessibilityState.checked;
    await fireEvent.press(screen.getByTestId('headsup-cat-th'));
    expect([checked('mu'), checked('mc'), checked('th')]).toEqual([false, false, true]);
    await fireEvent.press(screen.getByTestId('headsup-cat-th'));
    expect(checked('th')).toBe(true);
  });

  it('a category not bought yet is shown locked: pressing it says why, and the choice stays where it was', async () => {
    const { h } = await open({ handlers: { 'GET /api/headsup/categories': { body: { categories: [{ ...LONG_CATEGORY, owned: false }, ...CATEGORIES] } } } });
    const row = await screen.findByTestId('headsup-cat-old');
    expect(screen.getByTestId('headsup-lock-old')).toBeTruthy();
    expect(screen.queryByTestId('headsup-lock-mu')).toBeNull();
    expect(row.props.accessibilityState).toMatchObject({ checked: false, disabled: true });
    expect(row.props.accessibilityLabel).toContain('ล็อกอยู่ ยังไม่ได้ซื้อ');
    expect(screen.queryByTestId('headsup-locked-reason-old')).toBeNull();
    expect(screen.getByTestId('headsup-cat-mu').props.accessibilityState).toMatchObject({ checked: true }); // ค่าเริ่มข้ามหมวดล็อก

    await fireEvent.press(row);
    expect(screen.getByTestId('headsup-locked-reason-old').props.children).toBe('ต้องซื้อก่อนเล่น\nยังไม่เปิดขาย');
    expect(screen.getByTestId('headsup-cat-old').props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByTestId('headsup-cat-mu').props.accessibilityState).toMatchObject({ checked: true });

    await fireEvent.press(screen.getByTestId('headsup-cat-mc'));
    expect(screen.queryByTestId('headsup-locked-reason-old')).toBeNull();
    await press('headsup-start');
    expect(deckCalls(h)[0].body).toMatchObject({ categories: ['mc'] });
  });

  it('a category with its own picture shows it once loaded; before that, and when it fails, the shirt is what you see', async () => {
    await open({ handlers: { 'GET /api/headsup/categories': { body: { categories: [{ ...CATEGORIES[0], shirt: 'hoops', imagePath: '/api/headsup/images/mu?v=3' }, CATEGORIES[1]] } } } });
    const image = () => screen.getByTestId('headsup-image-mu', { includeHiddenElements: true });
    await screen.findByTestId('headsup-cat-mu');
    expect(image().props.source.uri).toMatch(/\/api\/headsup\/images\/mu\?v=3$/);
    expect(image().props.source.headers.Authorization).toMatch(/^Bearer ./); // MA-11
    expect(screen.queryByTestId('headsup-image-mc', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByTestId('headsup-shirt-mu-hoops', { includeHiddenElements: true })).toBeTruthy(); // เสื้อรออยู่ข้างใต้
    const opacity = () => StyleSheet.flatten(image().props.style).opacity ?? 1;
    expect(opacity()).toBe(0);
    await fireEvent(image(), 'load');
    expect(opacity()).toBe(1);
    await fireEvent(image(), 'error');
    expect(opacity()).toBe(0);
  });

  it('long category names are shown in full (wrapping, not cut); the description goes to the screen reader', async () => {
    await open({ handlers: { 'GET /api/headsup/categories': { body: { categories: [LONG_CATEGORY, ...CATEGORIES] } } } });
    await screen.findByTestId('headsup-cat-old');
    expect(screen.getByText(LONG_CATEGORY.nameTh)).toBeTruthy();
    expect(screen.getByTestId('headsup-cat-old').props.accessibilityLabel).toContain(LONG_CATEGORY.subtitle);
    expect(screen.getByText(LONG_CATEGORY.nameTh).props.numberOfLines).toBeUndefined();
  });

  // jest ไม่คำนวณ layout จึงตรวจที่โครง: ช่องไม่ตรึงความสูง และชื่อ/ป้ายเรียงต่อกัน (ไม่ลอยทับ) → ชื่อยาวดันช่องให้สูงขึ้นแทนการถูกตัด (#98)
  it('a tile is square at least, two per row, and grows with a long name instead of cutting it or covering it with the badge', async () => {
    await open({ handlers: { 'GET /api/headsup/categories': { body: { categories: [{ ...LONG_CATEGORY, owned: false }, ...CATEGORIES] } } } });
    const tile = StyleSheet.flatten((await screen.findByTestId('headsup-cat-old')).props.style);
    expect(tile.width).toBe('49.6%');
    for (const style of [tile, StyleSheet.flatten(screen.getByTestId('headsup-picture-old').props.style)]) {
      expect([style.height, style.maxHeight, style.aspectRatio, style.flex]).toEqual([undefined, undefined, undefined, undefined]);
    }
    const strut = screen.getByTestId('headsup-cat-old').children[0] as unknown as { props: { style: object } };
    expect(StyleSheet.flatten(strut.props.style)).toMatchObject({ width: '100%', aspectRatio: 1, marginRight: '-100%' });
    const inFlow = (el: ReturnType<typeof screen.getByTestId>) => expect(StyleSheet.flatten(el.props.style)).not.toHaveProperty('position');
    inFlow(screen.getByText(LONG_CATEGORY.nameTh));
    inFlow(screen.getByTestId('headsup-lock-old'));
    inFlow(screen.getByTestId('headsup-on-mu'));
    await fireEvent.press(screen.getByTestId('headsup-cat-old'));
    inFlow(screen.getByTestId('headsup-locked-reason-old'));
    expect(screen.getByText(LONG_CATEGORY.nameTh).props.maxFontSizeMultiplier).toBe(1.3);
    expect(screen.getByTestId('headsup-locked-reason-old').props.maxFontSizeMultiplier).toBe(1.3);
  });

  it('the chosen tile has the blue border and "✓ เลือก"; a locked one is dimmed and says "ล็อก"; the others have neither', async () => {
    await open({ handlers: { 'GET /api/headsup/categories': { body: { categories: [...CATEGORIES, { ...LONG_CATEGORY, owned: false }] } } } });
    await screen.findByTestId('headsup-cat-mu');
    const border = (code: string) => StyleSheet.flatten(screen.getByTestId(`headsup-cat-${code}`).props.style).borderColor;
    expect([border('mu'), border('mc'), border('old')]).toEqual([dark.primary, dark.bg, dark.bg]);
    expect(screen.getAllByText('✓ เลือก')).toHaveLength(1);
    expect(within(screen.getByTestId('headsup-cat-mu')).getByText('✓ เลือก')).toBeTruthy();
    expect(screen.getAllByText('ล็อก')).toHaveLength(1);
    expect(within(screen.getByTestId('headsup-cat-old')).getByText('ล็อก')).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByTestId('headsup-dim-old').props.style)).toMatchObject({ backgroundColor: dark.scrim, opacity: 0.7 });
    expect(screen.queryByTestId('headsup-dim-mu')).toBeNull();

    await fireEvent.press(screen.getByTestId('headsup-cat-mc'));
    expect([border('mu'), border('mc')]).toEqual([dark.bg, dark.primary]);
    expect(within(screen.getByTestId('headsup-cat-mc')).getByText('✓ เลือก')).toBeTruthy();
  });

  it('a name of three lines or more reaches the shirt, so it gets the dark band too; two lines do not', async () => {
    await open();
    const name = () => screen.getByText('นักเตะแมนยู');
    await screen.findByTestId('headsup-cat-mu');
    const lines = async (n: number) => fireEvent(name(), 'textLayout', { nativeEvent: { lines: Array.from({ length: n }, () => ({})) } });
    const look = () => StyleSheet.flatten(name().props.style);
    await lines(2);
    expect(look().backgroundColor).toBeUndefined();
    await lines(3);
    expect(look()).toMatchObject({ backgroundColor: ART_NAME_BAND, color: ART_LIGHT });
  });

  it('the name gets a dark band only over a loaded picture, and a replaced picture starts from the shirt again', async () => {
    const props = {
      selected: 'mu', seconds: 60 as const, starting: false, startError: null,
      onPick: jest.fn(), onSeconds: jest.fn(), onStart: jest.fn(), onRetry: jest.fn(), onBack: jest.fn(),
      imageSource: (path: string | null) => (path ? { uri: `http://api.test${path}`, headers: { Authorization: 'Bearer changeme-token' } } : null),
    };
    const at = (v: number) => {
      const list = parseCategories({ categories: [{ ...CATEGORIES[0], imagePath: `/api/headsup/images/mu?v=${v}` }] });
      return (
        <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
          <HeadsUpSetup {...props} categories={{ status: 'ready', list }} />
        </SafeAreaProvider>
      );
    };
    const view = await render(at(1));
    const image = () => screen.getByTestId('headsup-image-mu', { includeHiddenElements: true });
    const look = () => [StyleSheet.flatten(image().props.style).opacity ?? 1, StyleSheet.flatten(screen.getByText('นักเตะแมนยู').props.style).backgroundColor];
    expect(look()).toEqual([0, undefined]);
    await fireEvent(image(), 'load');
    expect(look()).toEqual([1, ART_NAME_BAND]);
    await view.rerender(at(2));
    expect(image().props.source.uri).toMatch(/v=2$/);
    expect(look()).toEqual([0, undefined]);
  });

  it('when every category is locked the start button is off and says why', async () => {
    await open({ handlers: { 'GET /api/headsup/categories': { body: { categories: CATEGORIES.map((c) => ({ ...c, owned: false })) } } } });
    await screen.findByTestId('headsup-cat-mu');
    expect(screen.getByTestId('headsup-start').props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText('เลือก 1 หมวดก่อนเริ่ม')).toBeTruthy();
  });

  it('time can be picked 30 / 60 / 90', async () => {
    await open();
    await screen.findByTestId('headsup-cat-mu');
    expect(screen.getByTestId('headsup-start').props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(screen.getByTestId('headsup-time-90'));
    expect(screen.getByTestId('headsup-time-90').props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByTestId('headsup-time-60').props.accessibilityState).toMatchObject({ checked: false });
  });

  it('shows a loading state, then an error with retry that recovers', async () => {
    let attempts = 0;
    const handlers = { 'GET /api/headsup/categories': () => (++attempts === 1 ? { status: 500, body: { error: 'x' } } : { body: { categories: CATEGORIES } }) };
    await open({ handlers });
    expect(await screen.findByText('โหลดหมวดนักเตะไม่สำเร็จ')).toBeTruthy();
    expect(screen.getByTestId('headsup-start').props.accessibilityState).toMatchObject({ disabled: true });
    await press('headsup-categories-retry');
    expect(await screen.findByTestId('headsup-cat-mu')).toBeTruthy();
    expect(screen.queryByText('โหลดหมวดนักเตะไม่สำเร็จ')).toBeNull();
  });

  it('loading shows skeleton + text while the request is open', async () => {
    let release: (v: unknown) => void = () => undefined;
    const gate = new Promise((r) => (release = r));
    await open({ handlers: { 'GET /api/headsup/categories': async () => (await gate, { body: { categories: CATEGORIES } }) } });
    expect(screen.getByTestId('headsup-categories-loading')).toBeTruthy();
    expect(screen.getByText('กำลังโหลดหมวด...')).toBeTruthy();
    await act(async () => release(null));
    expect(await screen.findByTestId('headsup-cat-mu')).toBeTruthy();
  });

  it('offline (the request never reaches the server) says so — different from a server error', async () => {
    await open({ handlers: { 'GET /api/headsup/categories': 'network-error' } });
    expect(await screen.findByText('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่')).toBeTruthy();
    expect(screen.getByTestId('headsup-categories-retry')).toBeTruthy();
  });

  it('empty list: "ยังไม่มีหมวดให้เล่น" and the start button stays off', async () => {
    await open({ handlers: { 'GET /api/headsup/categories': { body: { categories: [] } } } });
    expect(await screen.findByText('ยังไม่มีหมวดให้เล่น')).toBeTruthy();
    expect(screen.getByTestId('headsup-start').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it.each(['guest', 'member'] as const)('a %s sees the same setup (no member gate — requireAuth only) and calls with its Bearer token', async (kind) => {
    const { h } = await open({ kind });
    expect(await screen.findByTestId('headsup-cat-mu')).toBeTruthy();
    expect(h.server.callsTo('GET', '/api/headsup/categories')[0].headers.Authorization).toMatch(/^Bearer /);
  });

  it('back goes to the home screen', async () => {
    await open();
    await screen.findByTestId('headsup-cat-mu');
    await press('headsup-back');
    expect(await screen.findByTestId('home-route')).toBeTruthy();
  });
});

describe('<HeadsUpScreen> deck request', () => {
  it('sends the one chosen category, the full deck size and the chosen seconds', async () => {
    const { h } = await open();
    await screen.findByTestId('headsup-cat-mu');
    await fireEvent.press(screen.getByTestId('headsup-time-30'));
    await fireEvent.press(screen.getByTestId('headsup-cat-th'));
    await press('headsup-start');
    expect(deckCalls(h)).toHaveLength(1);
    expect(deckCalls(h)[0].body).toEqual({ categories: ['th'], count: 60, seconds: 30 });
    expect(await screen.findByTestId('headsup-count')).toBeTruthy();
  });

  it.each([
    ['a category that is gone (404)', { status: 404, body: { error: 'ไม่พบหมวดที่เลือก' } }, 'ไม่พบหมวดที่เลือก'],
    ['a category that is locked (403)', { status: 403, body: { error: 'ยังไม่ได้ปลดล็อคหมวด “นักเตะแมนยู”' } }, 'ยังไม่ได้ปลดล็อคหมวด “นักเตะแมนยู”'],
    ['a category with no players', { body: { players: [], deckToken: FAKE_DECK_TOKEN } }, 'หมวดที่เลือกยังไม่มีนักเตะ'],
    ['a broken answer', { body: { oops: true } }, 'เตรียมชุดนักเตะไม่สำเร็จ'],
  ])('%s → an alert under the button, and we stay on setup', async (_n, reply, text) => {
    await open({ handlers: { 'POST /api/headsup/deck': reply as FakeHandler } });
    await screen.findByTestId('headsup-cat-mu');
    await press('headsup-start');
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByTestId('headsup-count')).toBeNull();
    expect(screen.getByTestId('headsup-start').props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('server unreachable → "เซิร์ฟเวอร์ไม่ตอบ กรุณาลองใหม่"', async () => {
    await open({ handlers: { 'POST /api/headsup/deck': 'network-error' } });
    await screen.findByTestId('headsup-cat-mu');
    await press('headsup-start');
    expect(await screen.findByText('เซิร์ฟเวอร์ไม่ตอบ กรุณาลองใหม่')).toBeTruthy();
  });

  it('while the deck is being prepared the button is busy and a second press does not send a second request', async () => {
    let release: (v: unknown) => void = () => undefined;
    const gate = new Promise((r) => (release = r));
    const { h } = await open({ handlers: { 'POST /api/headsup/deck': async () => (await gate, { body: { players: players(5), deckToken: FAKE_DECK_TOKEN } }) } });
    await screen.findByTestId('headsup-cat-mu');
    await press('headsup-start');
    expect(screen.getByTestId('headsup-start').props.accessibilityState).toMatchObject({ busy: true });
    expect(screen.getByText('กำลังเตรียมการ์ด…')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('headsup-start'));
    await act(async () => release(null));
    await flush();
    expect(deckCalls(h)).toHaveLength(1);
  });
});

describe('<HeadsUpScreen> playing a round', () => {
  it('tells the device inside the start press, before the deck request (web: iOS asks for the motion sensor only there)', async () => {
    const dev = fakeDevice();
    let deckWhenPrepared = -1;
    const { h } = await open({ device: dev });
    dev.device.prepare = jest.fn(() => {
      deckWhenPrepared = deckCalls(h).length;
    });
    await screen.findByTestId('headsup-cat-mu');
    await press('headsup-start');
    expect(dev.device.prepare).toHaveBeenCalledTimes(1);
    expect(deckWhenPrepared).toBe(0);
  });

  it('count-in → play: asks the device for landscape + keep-awake + tilt, locks portrait again on the summary', async () => {
    const dev = fakeDevice();
    const { h } = await open({ device: dev });
    await screen.findByTestId('headsup-cat-mu');
    expect(dev.log).toEqual([]); // ตั้งค่าเป็นแนวตั้ง ไม่ขอแนวนอน
    await startRound(h);
    expect(dev.log).toEqual(expect.arrayContaining(['landscape', 'awake-on']));
    expect(dev.hasTilt()).toBe(true);
    expect(screen.getByTestId('headsup-timer')).toBeTruthy();
    expect(cardName()).toBe(NAMES[0]);
    expect(screen.getByTestId('headsup-timer').props.accessibilityLabel).toBe('เหลือ 60 วินาที');
    // หมดเวลา → ปล่อยกันจอดับ · หยุดฟังเอียง · ยังแนวนอนจนกว่าจะไปสรุป
    await tick(60_000);
    expect(await screen.findByTestId('headsup-timeup')).toBeTruthy();
    expect(dev.log).toContain('awake-off');
    expect(dev.log).toContain('tilt-stop');
    expect(dev.log.filter((l) => l === 'portrait')).toHaveLength(0);
    await press('headsup-view-result');
    expect(dev.log.filter((l) => l === 'portrait')).toHaveLength(1);
  });

  it('buttons: ถูก counts, ข้าม does not cost anything; the card advances and the score shows both', async () => {
    const { h } = await open();
    await startRound(h);
    await tick(300);
    await press('headsup-hit');
    expect(screen.getByTestId('headsup-flash').props.children).toBe('✓ ถูก');
    await tick(700); // แฟลชหมด + พ้น 300 ms
    expect(cardName()).toBe(NAMES[1]);
    await press('headsup-pass');
    expect(screen.getByTestId('headsup-flash').props.children).toBe('↷ ข้าม');
    await tick(700);
    expect(cardName()).toBe(NAMES[2]);
    expect(screen.getByText('ถูก 1 · ข้าม 1')).toBeTruthy(); // ข้ามไม่หักแต้ม: ถูกยัง 1
  });

  it('buttons are off while the answer flash shows (the next name is not visible yet) and double taps count once', async () => {
    const { h } = await open();
    await startRound(h);
    await tick(300);
    await press('headsup-hit');
    expect(screen.getByTestId('headsup-hit').props.accessibilityState).toMatchObject({ disabled: true });
    await press('headsup-hit');
    await press('headsup-pass');
    await tick(700);
    expect(cardName()).toBe(NAMES[1]); // ไม่ข้ามไปใบที่ 3
  });

  it('tilt: down = ถูก, up = ข้าม — only after the phone has been seen upright; a tap then needs the phone upright again', async () => {
    const dev = fakeDevice();
    const { h } = await open({ device: dev });
    await startRound(h);
    expect(screen.getByTestId('headsup-hint').props.children).toBe('ตั้งเครื่องกลับให้ตรง ก่อนเอียงใบต่อไป');
    await act(async () => dev.tilt(-0.9)); // ยังไม่เคยตั้งตรง → ไม่นับ
    expect(cardName()).toBe(NAMES[0]);
    await act(async () => dev.tilt(0));
    expect(screen.getByTestId('headsup-hint').props.children).toBe('');
    await act(async () => dev.tilt(-0.9)); // ก้ม = ถูก
    await tick(700);
    expect(cardName()).toBe(NAMES[1]);
    await act(async () => dev.tilt(0));
    await act(async () => dev.tilt(0.9)); // เงย = ข้าม
    await tick(700);
    expect(cardName()).toBe(NAMES[2]);
    // แตะตอบ → ตัวตรวจถูกปลด: เครื่องยังเงยอยู่ ใบถัดไปไม่ถูกนับ
    await act(async () => dev.tilt(0));
    await press('headsup-hit');
    await tick(700);
    expect(cardName()).toBe(NAMES[3]);
    await act(async () => dev.tilt(0.9));
    expect(cardName()).toBe(NAMES[3]);
    await act(async () => dev.tilt(0));
    await act(async () => dev.tilt(0.9));
    await tick(700);
    expect(cardName()).toBe(NAMES[4]);
  });

  it('tilt is blocked during the answer flash (the next name is not visible yet); after the flash the phone must be upright again — screen → engine wiring (#96)', async () => {
    const dev = fakeDevice();
    const { h } = await open({ device: dev });
    await startRound(h);
    await act(async () => dev.tilt(0));
    await act(async () => dev.tilt(-0.9)); // ก้ม = ถูก ใบที่ 0
    expect(screen.getByTestId('headsup-flash')).toBeTruthy();
    await act(async () => dev.tilt(0)); // ในแฟลช: ตั้งตรงแล้วเงย — ต้องไม่นับ
    await act(async () => dev.tilt(0.9));
    await tick(700);
    expect(cardName()).toBe(NAMES[1]);
    expect(screen.getByText('ถูก 1 · ข้าม 0')).toBeTruthy();
    await act(async () => dev.tilt(0.9)); // หลังแฟลชยังไม่เคยเห็นตั้งตรง → ไม่นับ
    expect(cardName()).toBe(NAMES[1]);
    await act(async () => dev.tilt(0));
    await act(async () => dev.tilt(0.9));
    await tick(700);
    expect(cardName()).toBe(NAMES[2]);
  });

  it('long Thai names are shown whole on the card (shrunk to fit, never cut)', async () => {
    const { h } = await open({ handlers: { 'POST /api/headsup/deck': { body: { players: [{ id: 1, nameTh: LONG_NAME, hint: null }, ...players(5)], deckToken: FAKE_DECK_TOKEN } } } });
    await startRound(h);
    const card = screen.getByTestId('headsup-card');
    expect(card.props.children).toBe(LONG_NAME);
    expect(card.props.adjustsFontSizeToFit).toBe(true);
    expect(StyleSheet.flatten(card.props.style).fontSize).toBeLessThan(70);
  });

  it('time bar and clock: blue, then red at ≤ 10 s — no yellow band (UX-53)', async () => {
    const { h } = await open();
    await startRound(h);
    const bg = () => StyleSheet.flatten(screen.getByTestId('headsup-timer-box', { includeHiddenElements: true }).props.style).backgroundColor;
    const bar = () => StyleSheet.flatten(screen.getByTestId('headsup-timer-bar', { includeHiddenElements: true }).props.style).backgroundColor;
    expect(bg()).toBe(dark.primary);
    await tick(35_000); // เหลือ ~25 วิ (≈ 41%) — เกมห้องเป็นเหลืองช่วงนี้ Heads Up ยังฟ้า
    expect(bg()).toBe(dark.primary);
    expect(bar()).toBe(dark.primary);
    await tick(14_000); // เหลือ ~11 วิ
    expect(bg()).toBe(dark.primary);
    await tick(1_500); // เหลือ ~9.5 วิ
    expect(bg()).toBe(dark.danger);
    expect(bar()).toBe(dark.danger);
  });

  it('sensor unavailable: the count-in and the play screen say the buttons are the way — taps still work', async () => {
    const dev = fakeDevice({ sensor: false });
    const { h } = await open({ device: dev });
    jest.useFakeTimers();
    jest.setSystemTime(10_000_000);
    await press('headsup-start');
    expect(await screen.findByTestId('headsup-nosensor')).toBeTruthy();
    await tick(3000);
    await tick(0);
    await tick(1000);
    await tick(1000);
    expect(await screen.findByTestId('headsup-card')).toBeTruthy();
    expect(screen.getByTestId('headsup-hint').props.children).toBe('ใช้การเอียงไม่ได้ — แตะปุ่มแทน');
    await tick(300);
    await press('headsup-hit');
    expect(screen.getByTestId('headsup-flash')).toBeTruthy();
    expect(h).toBeTruthy();
  });
});

describe('<HeadsUpScreen> pause when the app is not active (UX-58)', () => {
  it('not active → paused: card name hidden, clock stops, answers ignored; "เล่นต่อ" continues from the time left', async () => {
    const dev = fakeDevice();
    const { h } = await open({ device: dev });
    await startRound(h);
    await tick(20_000);
    await act(async () => dev.setActive(false));
    expect(screen.getByTestId('headsup-paused')).toBeTruthy();
    expect(screen.queryByTestId('headsup-card')).toBeNull();
    expect(screen.queryByText(NAMES[0])).toBeNull(); // ชื่อบนการ์ดไม่โชว์ตอนพัก
    expect(screen.getByText(/เหลือ 0:40 · ถูก 0 · ข้าม 0/)).toBeTruthy();
    await act(async () => dev.tilt(0));
    await act(async () => dev.tilt(-0.9));
    await tick(5 * 60_000); // อยู่นอกแอป 5 นาที
    expect(screen.getByTestId('headsup-paused')).toBeTruthy(); // ไม่หมดเวลาเอง
    await act(async () => dev.setActive(true));
    expect(screen.getByTestId('headsup-paused')).toBeTruthy(); // กลับมาแล้วยังพักอยู่จนกว่าจะกด "เล่นต่อ"
    await press('headsup-resume');
    expect(cardName()).toBe(NAMES[0]); // คำตอบระหว่างพักไม่นับ
    expect(screen.getByTestId('headsup-timer').props.accessibilityLabel).toBe('เหลือ 40 วินาที');
    // หลังเล่นต่อ ต้องตั้งเครื่องตรงก่อนการเอียงถึงจะนับ
    await act(async () => dev.tilt(-0.9));
    expect(cardName()).toBe(NAMES[0]);
    await act(async () => dev.tilt(0));
    await act(async () => dev.tilt(-0.9));
    await tick(700);
    expect(cardName()).toBe(NAMES[1]);
  });

  it('leaving from the pause screen asks the same single confirmation', async () => {
    const dev = fakeDevice();
    const { h } = await open({ device: dev });
    await startRound(h);
    await act(async () => dev.setActive(false));
    await press('headsup-pause-leave');
    expect(screen.getByText('ออกจากเกมนี้?')).toBeTruthy();
    await press('headsup-leave-dialog-confirm');
    expect(await screen.findByTestId('home-route')).toBeTruthy();
    expect(finishCalls(h)).toHaveLength(0);
  });

  it('losing focus during the count-in restarts the count from 3 (the clock never started)', async () => {
    const dev = fakeDevice();
    await open({ device: dev });
    jest.useFakeTimers();
    await press('headsup-start');
    await tick(1000);
    await tick(1000);
    expect(screen.getByTestId('headsup-count').props.children).toBe(1);
    await act(async () => dev.setActive(false));
    expect(screen.getByTestId('headsup-count').props.children).toBe(3);
  });
});

describe('<HeadsUpScreen> leaving mid-game (UX-54)', () => {
  it('✕ asks once; cancel keeps playing; confirm goes home with no summary and no /finish call', async () => {
    const dev = fakeDevice();
    const { h } = await open({ device: dev });
    await startRound(h);
    await press('headsup-leave');
    expect(screen.getByText('ออกจากเกมนี้?')).toBeTruthy();
    expect(screen.getByText('ออกก่อนหมดเวลา เกมนี้จะไม่นับว่าเล่นจบ')).toBeTruthy();
    await press('headsup-leave-dialog-cancel');
    expect(screen.queryByText('ออกจากเกมนี้?')).toBeNull();
    expect(screen.getByTestId('headsup-card')).toBeTruthy(); // เล่นต่อ
    await press('headsup-leave');
    await press('headsup-leave-dialog-confirm');
    expect(await screen.findByTestId('home-route')).toBeTruthy();
    expect(screen.queryByTestId('headsup-frame-banner')).toBeNull();
    expect(screen.queryByTestId('headsup-hits')).toBeNull();
    await tick(120_000);
    expect(finishCalls(h)).toHaveLength(0);
    expect(dev.log).toContain('portrait'); // ล็อกแนวตั้งกลับตอนออก
  });

  it('the dialog stops the clock: nothing counts and time-up cannot fire while it is open; cancel resumes from the time left and the phone must be upright again (user decision 2026-12-12)', async () => {
    const dev = fakeDevice();
    const { h } = await open({ device: dev });
    await startRound(h);
    await tick(20_000);
    await press('headsup-leave');
    expect(screen.getByText('ออกจากเกมนี้?')).toBeTruthy();
    await act(async () => dev.tilt(0));
    await act(async () => dev.tilt(-0.9)); // เอียงระหว่างถาม → ไม่นับ
    await tick(10 * 60_000); // เกินเวลาที่เหลือทั้งหมด
    expect(finishCalls(h)).toHaveLength(0);
    await press('headsup-leave-dialog-cancel');
    expect(screen.queryByText('ออกจากเกมนี้?')).toBeNull();
    expect(screen.queryByTestId('headsup-timeup')).toBeNull();
    expect(cardName()).toBe(NAMES[0]);
    expect(screen.getByTestId('headsup-timer').props.accessibilityLabel).toBe('เหลือ 40 วินาที');
    await act(async () => dev.tilt(-0.9)); // ยังไม่ได้ตั้งตรงหลังเล่นต่อ → ไม่นับ
    expect(cardName()).toBe(NAMES[0]);
    await act(async () => dev.tilt(0));
    await act(async () => dev.tilt(-0.9));
    await tick(700);
    expect(cardName()).toBe(NAMES[1]);
  });

  it('opening it from the pause screen and cancelling leaves the game paused (it does not resume by itself)', async () => {
    const dev = fakeDevice();
    const { h } = await open({ device: dev });
    await startRound(h);
    await act(async () => dev.setActive(false));
    await press('headsup-pause-leave');
    await press('headsup-leave-dialog-cancel');
    expect(screen.getByTestId('headsup-paused')).toBeTruthy();
  });

  // #93 · #96: ให้ router ไม่ถอดจอ (เหมือนช่วงแอนิเมชันถอยกลับจริง) แล้วดูว่าจอยังถือรอบอยู่ไหม
  it('confirming marks the round abandoned before leaving: while the screen is still mounted (back animation) nothing of the round is drawn and no /finish follows, even with the clock far past the deadline (#93)', async () => {
    const { h } = await open();
    mockNav.hold = true;
    const back = mockNav.back;
    await startRound(h);
    await tick(55_000);
    await press('headsup-leave');
    await press('headsup-leave-dialog-confirm');
    expect(back).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('headsup-card')).toBeNull();
    expect(screen.queryByTestId('headsup-paused')).toBeNull(); // ไม่โชว์จอพักกะพริบระหว่างถอย
    await tick(10 * 60_000);
    expect(screen.queryByTestId('headsup-timeup')).toBeNull();
    expect(finishCalls(h)).toHaveLength(0);
  });

  it('a second open while the dialog is already open changes nothing: cancel still resumes the game it paused (#96)', async () => {
    const dev = fakeDevice();
    const { h } = await open({ device: dev });
    await startRound(h);
    await press('headsup-leave');
    await press('headsup-pause-leave'); // ปุ่มจอพักที่อยู่หลังกล่อง (หรือ back ซ้ำของ Android)
    await press('headsup-leave-dialog-cancel');
    expect(screen.queryByTestId('headsup-paused')).toBeNull();
    expect(cardName()).toBe(NAMES[0]);
  });

  it('✕ pressed after the deadline but before the next clock tick does not put the dialog over the time-up screen (#96)', async () => {
    const { h } = await open();
    await startRound(h);
    jest.setSystemTime(Date.now() + 61_000); // เลยเส้นตาย โดยที่ interval ยังไม่เดิน
    await press('headsup-leave');
    expect(screen.queryByText('ออกจากเกมนี้?')).toBeNull();
    expect(await screen.findByTestId('headsup-timeup')).toBeTruthy();
  });

  it('cancelling the count-in goes back to setup (nothing was played)', async () => {
    const { h } = await open();
    jest.useFakeTimers();
    await press('headsup-start');
    await press('headsup-cancel');
    expect(await screen.findByTestId('headsup-cat-mu')).toBeTruthy();
    expect(finishCalls(h)).toHaveLength(0);
  });
});

describe('<HeadsUpScreen> finishing + summary (UX-55 · UX-56 · UX-59)', () => {
  async function playToTimeUp(h: GameHarness, { answers = ['hit', 'pass', 'hit'] as ('hit' | 'pass')[] } = {}) {
    await startRound(h);
    for (const a of answers) {
      await tick(300);
      await press(a === 'hit' ? 'headsup-hit' : 'headsup-pass');
      await tick(700);
    }
    await tick(60_000);
    expect(await screen.findByText('หมดเวลา!')).toBeTruthy();
  }

  it('time-up → "หมดเวลา!" + "ลดเครื่องลงมาดูผล" + ดูผล · /finish is called with the deckToken exactly once · the card on screen at time-up is not counted', async () => {
    const { h } = await open();
    await playToTimeUp(h);
    expect(screen.getByText('ลดเครื่องลงมาดูผล')).toBeTruthy();
    await tick(1000);
    expect(finishCalls(h)).toHaveLength(1);
    expect(finishCalls(h)[0].body).toEqual({ deckToken: FAKE_DECK_TOKEN });
    await press('headsup-view-result');
    expect(screen.getByTestId('headsup-hits').props.children).toBe(2);
    expect(screen.getByTestId('headsup-totals').props.children.join('')).toBe('จาก 3 ใบ · ข้าม 1 ใบ · 60 วินาที');
    expect(finishCalls(h)).toHaveLength(1);
  });

  it('summary lists every judged card with ✓/↷ and the word; long Thai names are not cut; guest and member alike', async () => {
    const { h } = await open({ handlers: { 'POST /api/headsup/deck': { body: { players: [{ id: 1, nameTh: LONG_NAME, hint: null }, ...players(10)], deckToken: FAKE_DECK_TOKEN } } } });
    await playToTimeUp(h, { answers: ['hit', 'pass', 'hit', 'hit', 'pass'] });
    await press('headsup-view-result');
    expect(screen.getByTestId('headsup-row-0')).toBeTruthy();
    expect(screen.getByTestId('headsup-row-4')).toBeTruthy();
    expect(screen.queryByTestId('headsup-row-5')).toBeNull();
    expect(screen.getAllByText(LONG_NAME)[0].props.numberOfLines).toBeUndefined();
    expect(screen.getAllByText('ถูก').length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText('ข้าม').length).toBeGreaterThanOrEqual(2);
  });

  it('nothing judged → says so, still shows the result', async () => {
    const { h } = await open();
    await startRound(h);
    await tick(60_000);
    await press('headsup-view-result');
    expect(screen.getByText('ยังไม่มีการ์ดที่ตัดสินในรอบนี้')).toBeTruthy();
    expect(screen.getByTestId('headsup-hits').props.children).toBe(0);
  });

  it('cards run out first → "การ์ดหมดชุด!" and the round still finishes (/finish is called)', async () => {
    const { h } = await open({ handlers: { 'POST /api/headsup/deck': { body: { players: players(2), deckToken: FAKE_DECK_TOKEN } } } });
    await startRound(h);
    await tick(300);
    await press('headsup-hit');
    await tick(700);
    await press('headsup-pass');
    expect(await screen.findByText('การ์ดหมดชุด!')).toBeTruthy();
    await tick(1000);
    expect(finishCalls(h)).toHaveLength(1);
  });

  it('newlyGranted: the Beta Tester banner (reused component) with the profile hint + link for a member', async () => {
    const { h } = await open({ kind: 'member' });
    await playToTimeUp(h);
    await press('headsup-view-result');
    expect(screen.getByText('ได้กรอบ Beta Tester')).toBeTruthy();
    expect(screen.getByTestId('headsup-frame-banner').props.accessibilityLabel).toContain('เลือกใส่ได้ที่ โปรไฟล์ › กรอบ');
    await press('headsup-to-profile');
    expect(await screen.findByTestId('profile-route')).toBeTruthy();
    expect(h.server.callsTo('GET', '/api/auth/me').length).toBeGreaterThanOrEqual(2); // ดึงโปรไฟล์ใหม่หลังได้กรอบ
  });

  it('newlyGranted for a guest: the system put it on for them — no link to the profile frames', async () => {
    const { h } = await open({ kind: 'guest' });
    await playToTimeUp(h);
    await press('headsup-view-result');
    expect(screen.getByText('ได้กรอบ Beta Tester')).toBeTruthy();
    expect(screen.getByTestId('headsup-frame-banner').props.accessibilityLabel).toContain('ระบบใส่ให้บนบัญชี guest นี้');
    expect(screen.queryByTestId('headsup-to-profile')).toBeNull();
  });

  it('granted but not new → "คุณมีกรอบ Beta Tester แล้ว" (decided by newlyGranted, not granted)', async () => {
    const { h } = await open({ handlers: { 'POST /api/headsup/finish': { body: { granted: true, newlyGranted: false } } } });
    await playToTimeUp(h);
    await press('headsup-view-result');
    expect(screen.getByText('คุณมีกรอบ Beta Tester แล้ว')).toBeTruthy();
    expect(screen.queryByText('ได้กรอบ Beta Tester')).toBeNull();
  });

  it('betaFrame off (granted: false) → no frame block at all, result still there', async () => {
    const { h } = await open({ handlers: { 'POST /api/headsup/finish': { body: { granted: false, newlyGranted: false } } } });
    await playToTimeUp(h);
    await press('headsup-view-result');
    expect(screen.queryByTestId('headsup-frame-banner')).toBeNull();
    expect(screen.queryByTestId('headsup-frame-failed')).toBeNull();
    expect(screen.getByTestId('headsup-hits')).toBeTruthy();
  });

  it('while /finish is in flight the summary says "กำลังบันทึกกรอบ…" and already shows the result', async () => {
    let release: (v: unknown) => void = () => undefined;
    const gate = new Promise((r) => (release = r));
    const { h } = await open({ handlers: { 'POST /api/headsup/finish': async () => (await gate, { body: { granted: true, newlyGranted: true } }) } });
    await playToTimeUp(h);
    await press('headsup-view-result');
    expect(screen.getByTestId('headsup-frame-saving')).toBeTruthy();
    expect(screen.getByTestId('headsup-hits')).toBeTruthy();
    await act(async () => release(null));
    await tick(0);
    expect(await screen.findByText('ได้กรอบ Beta Tester')).toBeTruthy();
  });

  it('400 → "ไม่นับเป็นเกมที่เล่นจบ" shown calmly (no error banner, no retry), the summary stays', async () => {
    const { h } = await open({ handlers: { 'POST /api/headsup/finish': { status: 400, body: { error: 'ไม่นับเป็นเกมที่เล่นจบ' } } } });
    await playToTimeUp(h);
    await press('headsup-view-result');
    expect(await screen.findByTestId('headsup-frame-notcounted')).toBeTruthy();
    expect(screen.getByText('ไม่นับเป็นเกมที่เล่นจบ')).toBeTruthy();
    expect(screen.queryByTestId('headsup-finish-retry')).toBeNull();
    expect(screen.getByTestId('headsup-hits')).toBeTruthy();
    expect(finishCalls(h)).toHaveLength(1); // 400 ไม่ลองซ้ำ
  });

  it('500 ×4 → "บันทึกกรอบไม่สำเร็จ ลองใหม่" + ลองอีกครั้ง; the retry reuses the same token and can succeed', async () => {
    let mode: 'fail' | 'ok' = 'fail';
    const { h } = await open({ handlers: { 'POST /api/headsup/finish': () => (mode === 'fail' ? { status: 500, body: { error: 'บันทึกกรอบไม่สำเร็จ ลองใหม่' } } : { body: { granted: true, newlyGranted: true } }) } });
    await playToTimeUp(h);
    await tick(1_000);
    await tick(3_000);
    await tick(6_000);
    expect(finishCalls(h)).toHaveLength(4); // 1 + ลองซ้ำ 3 ครั้ง ไม่เกินนี้
    await press('headsup-view-result');
    expect(screen.getByTestId('headsup-frame-failed')).toBeTruthy();
    expect(screen.getByText('ผลเกมยังอยู่ครบ')).toBeTruthy();
    expect(screen.getByTestId('headsup-hits')).toBeTruthy();
    mode = 'ok';
    await press('headsup-finish-retry');
    await tick(0);
    expect(await screen.findByText('ได้กรอบ Beta Tester')).toBeTruthy();
    expect(finishCalls(h)).toHaveLength(5);
    expect(new Set(finishCalls(h).map((c) => (c.body as { deckToken: string }).deckToken))).toEqual(new Set([FAKE_DECK_TOKEN]));
  });

  it.each([
    ['400', { status: 400, body: { error: 'ไม่นับเป็นเกมที่เล่นจบ' } }],
    ['429', { status: 429, body: { error: 'x' } }],
    ['network', 'network-error' as const],
  ])('full mode (betaFrame off): a failed /finish (%s) says nothing about a frame — result only (#95)', async (_n, reply) => {
    const { h } = await open({ config: FULL_CONFIG, handlers: { 'POST /api/headsup/finish': reply as FakeHandler } });
    await playToTimeUp(h);
    await press('headsup-view-result');
    expect(screen.getByTestId('headsup-hits')).toBeTruthy();
    expect(screen.queryByTestId('headsup-frame-failed')).toBeNull();
    expect(screen.queryByTestId('headsup-frame-notcounted')).toBeNull();
    expect(screen.queryByTestId('headsup-frame-saving')).toBeNull();
    expect(screen.queryByTestId('headsup-finish-retry')).toBeNull();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/บันทึกกรอบ|ได้กรอบ|มีกรอบ|รับกรอบ|Beta/);
  });

  it('429 is not retried by the app (#88) — it shows the calm failure with a manual retry', async () => {
    const { h } = await open({ handlers: { 'POST /api/headsup/finish': { status: 429, body: { error: 'ปรับแต่งโปรไฟล์ถี่เกินไป กรุณารอสักครู่' } } } });
    await playToTimeUp(h);
    await tick(10_000);
    expect(finishCalls(h)).toHaveLength(1);
    await press('headsup-view-result');
    expect(screen.getByTestId('headsup-frame-failed')).toBeTruthy();
    expect(screen.queryByText(/ปรับแต่งโปรไฟล์/)).toBeNull(); // ข้อความถังโปรไฟล์ไม่เหมาะกับผู้เล่น Heads Up
  });

  it('เล่นอีกรอบ asks a fresh deck with the same categories and seconds, then counts in again', async () => {
    const { h } = await open();
    await playToTimeUp(h);
    await press('headsup-view-result');
    await press('headsup-again');
    expect(deckCalls(h)).toHaveLength(2);
    expect(deckCalls(h)[1].body).toEqual(deckCalls(h)[0].body);
    expect(await screen.findByTestId('headsup-count')).toBeTruthy();
  });

  it('เล่นอีกรอบ fails → alert on the summary, the result stays', async () => {
    const { h } = await open();
    await playToTimeUp(h);
    await press('headsup-view-result');
    h.server.set('POST /api/headsup/deck', 'network-error');
    await press('headsup-again');
    expect(await screen.findByText('เซิร์ฟเวอร์ไม่ตอบ กรุณาลองใหม่')).toBeTruthy();
    expect(screen.getByTestId('headsup-hits')).toBeTruthy();
  });

  it('เปลี่ยนหมวด/เวลา goes back to setup with the previous choices kept; กลับหน้าแรก goes home', async () => {
    const { h } = await open();
    await screen.findByTestId('headsup-cat-mu');
    await fireEvent.press(screen.getByTestId('headsup-time-30'));
    await playToTimeUp(h);
    await press('headsup-view-result');
    await press('headsup-settings');
    jest.useRealTimers();
    expect(await screen.findByTestId('headsup-cat-mu')).toBeTruthy();
    expect(screen.getByTestId('headsup-time-30').props.accessibilityState).toMatchObject({ checked: true });
    await press('headsup-back');
    expect(await screen.findByTestId('home-route')).toBeTruthy();
  });
});

describe('TimerBox scheme (UX-53)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(1_000_000);
  });

  it('with the Heads Up scheme: blue above 10 s, red from 10 s down, never the yellow band; clock format m:ss', async () => {
    const scheme = { dangerWithinSeconds: 10 };
    await render(<TimerBox deadline={1_090_000} totalMs={90_000} scheme={scheme} clock />);
    const box = () => StyleSheet.flatten(screen.getByTestId('countdown-timer-box').props.style).backgroundColor;
    expect(screen.getByTestId('countdown-timer-seconds').props.children).toBe('1:30');
    expect(box()).toBe(dark.primary);
    await act(async () => void jest.advanceTimersByTime(70_000)); // เหลือ 20 วิ = 22% (ช่วงเหลืองของเกมห้อง)
    expect(box()).toBe(dark.primary);
    await act(async () => void jest.advanceTimersByTime(10_000)); // เหลือ 10 วิ
    expect(box()).toBe(dark.danger);
    expect(screen.getByTestId('countdown-timer-seconds').props.children).toBe('0:10');
  });

  it('without a scheme the room-game bands are unchanged (blue → yellow → red)', async () => {
    await render(<TimerBox deadline={1_030_000} totalMs={30_000} />);
    await act(async () => void jest.advanceTimersByTime(20_000)); // เหลือ 10 วิ = 33%
    expect(StyleSheet.flatten(screen.getByTestId('countdown-timer-box').props.style).backgroundColor).toBe(dark.warn);
  });
});
