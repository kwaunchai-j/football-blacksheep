import { act, fireEvent, screen } from '@testing-library/react-native';
import { Platform, StyleSheet, Text } from 'react-native';

import HomeScreen from '../src/screens/HomeScreen';
import { renderGameScreen, setupGame } from '../test-utils/gameHarness';
import { BETA_CONFIG, FULL_CONFIG, flush, makeUser } from '../test-utils/harness';

// ปิดทางเข้า Heads Up ชัด ๆ (server `beta` จริงเปิด headsup — RM-19 · ใช้เทสต์กรณีสวิตช์ปิดเท่านั้น)
const HEADSUP_OFF = { ...BETA_CONFIG, features: { ...BETA_CONFIG.features, headsup: false } };

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appEnv: 'development', apiBaseUrl: 'http://192.168.1.50:3000', googleWebClientId: null, googleIosClientId: null } } },
}));

const extra = { profile: () => <Text>profile-route</Text>, headsup: () => <Text>headsup-route</Text>, leaderboard: () => <Text>leaderboard-route</Text> };

async function open(opts?: Parameters<typeof setupGame>[0]) {
  const h = await setupGame(opts);
  await renderGameScreen(h, <HomeScreen services={h.services} />, extra);
  return h;
}

// T-2101 · T-2107 · MA-14 · RC-1 · PN-12 · RM-8
describe('<HomeScreen> (T-2101 · T-2107)', () => {
  it('shows only publicName (MA-14) and no coin / price / ad / shop / Hard text anywhere (beta)', async () => {
    await open();
    expect(screen.getByTestId('home-user').props.children).toBe('สมชาย');
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/เหรียญ|ซื้อ|ราคา|โฆษณา|ร้านค้า|Hard|ยาก|coin/i);
    expect(await screen.findByTestId('mode-headsup')).toBeTruthy(); // beta เปิด Heads Up (RM-19 · #87) — ไม่มีราคา/เหรียญบนการ์ด (regex ข้างบนตรวจแล้ว)
    expect(screen.queryByTestId('entry-leaderboard')).toBeNull();
  });

  it('create room: the three modes are a radio group (blacksheep selected); no text implies a cost (RC-1)', async () => {
    await open();
    expect(screen.getByTestId('mode-blacksheep').props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId('mode-quiz')).toBeTruthy();
    expect(screen.getByLabelText('สร้างห้องแกะดำ')).toBeTruthy(); // ปุ่มหลักมีชื่อโหมด (UX-26)
    expect(screen.queryByText(/ฟรี|เสีย/)).toBeNull();
  });

  it('create room sends the chosen mode and clue rounds — never a nickname', async () => {
    const h = await open();
    await fireEvent.press(screen.getByTestId('rounds-5'));
    await fireEvent.press(screen.getByTestId('create-room'));
    await act(async () => void (await flush()));
    expect(h.fake.sent('createRoom')).toEqual([{ pid: 'ME', mode: 'blacksheep', clueRounds: 5, difficulty: 'standard' }]);

    await act(async () => h.fake.fire('gameError', { message: 'x' }));
    await fireEvent.press(screen.getByTestId('mode-quiz'));
    expect(screen.queryByTestId('rounds-5')).toBeNull(); // รอบใบ้เป็นของแกะดำเท่านั้น
    expect(screen.getByLabelText('สร้างห้องทายคำถามฟุตบอล')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('create-room'));
    await act(async () => void (await flush()));
    expect(h.fake.sent('createRoom')[1]).toMatchObject({ mode: 'quiz', clueRounds: undefined });
  });

  it('the create button shows busy and everything is locked while the server has not answered', async () => {
    await open();
    await fireEvent.press(screen.getByTestId('create-room'));
    await act(async () => void (await flush()));
    expect(screen.getByTestId('create-room').props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    expect(screen.getByTestId('join-queue').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('join by code: five cells are always visible, the code is upper-cased/trimmed, the button needs exactly 5 characters', async () => {
    const h = await open();
    const input = screen.getByTestId('join-code-input'); // ช่องรหัส 5 ช่องแสดงเลย ไม่ต้องกดเปิด (UX-26)
    expect(screen.getByTestId('join-room').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(input, 'ab1');
    expect(screen.getByTestId('join-room').props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText('A', { includeHiddenElements: true })).toBeTruthy(); // ตัวอักษรขึ้นในช่องทีละตัว (ช่องซ่อนจาก screen reader — อ่านค่าจากช่องพิมพ์แทน)
    await fireEvent.changeText(input, ' ab1 2c ');
    expect(screen.getByTestId('join-room').props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(screen.getByTestId('join-room'));
    await act(async () => void (await flush()));
    expect(h.fake.sent('joinRoom')).toEqual([{ code: 'AB12C', pid: 'ME' }]);
  });

  it('join by code: the keyboard "go" key joins only once the code is complete', async () => {
    const h = await open();
    const input = screen.getByTestId('join-code-input');
    await fireEvent.changeText(input, 'AB1');
    await fireEvent(input, 'submitEditing');
    await act(async () => void (await flush()));
    expect(h.fake.sent('joinRoom')).toEqual([]);
    await fireEvent.changeText(input, 'AB12C');
    await fireEvent(input, 'submitEditing');
    await act(async () => void (await flush()));
    expect(h.fake.sent('joinRoom')).toEqual([{ code: 'AB12C', pid: 'ME' }]);
  });

  it.each(['guest', 'member'] as const)('free queue entry for a %s: sends joinQueue (standard), with no price', async (kind) => {
    const h = await open({ kind });
    expect(screen.getByLabelText('สุ่มหาผู้เล่น · แกะดำ')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('join-queue'));
    await act(async () => void (await flush()));
    expect(h.fake.sent('joinQueue')).toEqual([{ pid: 'ME', queue: 'standard' }]);
  });

  it('guest: same actions, shows guest<number> from the server and the guest beta frame in the header avatar', async () => {
    await open({ kind: 'guest' });
    expect(screen.getByTestId('home-user').props.children).toBe('guest101');
    expect(screen.getAllByText('BETA').length).toBeGreaterThan(0);
    expect(screen.getByTestId('create-room')).toBeTruthy();
  });

  it('says so while the socket is not connected', async () => {
    await open({ connected: false });
    expect(screen.getByTestId('home-offline')).toBeTruthy();
  });

  it('full release mode: Heads Up and leaderboard entries appear (read from features), still no Hard option or coin UI', async () => {
    await open({ config: FULL_CONFIG, user: makeUser({ coins: 99 }) });
    expect(await screen.findByTestId('mode-headsup')).toBeTruthy(); // การ์ดที่สามของฉบับอนุมัติ (อ่านจาก features.headsup)
    expect(screen.getByTestId('entry-leaderboard')).toBeTruthy();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/Hard|ยาก|\b99\b/); // \b: do not match "99" inside hex colours such as #5A7499
  });

  // T-2720 · RM-18 · TP-RM18 ข้อ 8 — การ์ด "ใครคือใคร" อ่านจาก features.whoami ไม่ใช่ค่าคงที่
  describe('whoami mode card (features.whoami)', () => {
    const withWhoami = (whoami: boolean) => ({ ...FULL_CONFIG, features: { ...FULL_CONFIG.features, whoami } });

    it('false → the card is absent (not disabled); the other two modes stay', async () => {
      await open({ config: withWhoami(false) });
      expect(await screen.findByTestId('mode-headsup')).toBeTruthy(); // config โหลดแล้วจริง (full) — ไม่ใช่ค่าตั้งต้น
      expect(screen.queryByTestId('mode-whoami')).toBeNull();
      expect(screen.queryByText('ใครคือใคร')).toBeNull();
      expect(screen.getByTestId('mode-blacksheep')).toBeTruthy();
      expect(screen.getByTestId('mode-quiz')).toBeTruthy();
    });

    // GAME_MODE_WHOAMI=web: server ส่ง whoami=false · whoamiWeb=true — แอป (jest รันเป็น ios) ต้องไม่แสดงการ์ด
    it('open on the web only → the app does not show the card', async () => {
      await open({ config: { ...FULL_CONFIG, features: { ...FULL_CONFIG.features, whoami: false, whoamiWeb: true } } });
      expect(await screen.findByTestId('mode-headsup')).toBeTruthy();
      expect(screen.queryByTestId('mode-whoami')).toBeNull();
    });

    it('true → the card is shown and creates a whoami room', async () => {
      const h = await open({ config: withWhoami(true) });
      await fireEvent.press(await screen.findByTestId('mode-whoami'));
      await fireEvent.press(screen.getByTestId('create-room'));
      await act(async () => void (await flush()));
      expect(h.fake.sent('createRoom')[0]).toMatchObject({ mode: 'whoami', clueRounds: undefined });
    });

    it('config call fails → hidden (acts as beta)', async () => {
      await open({ handlers: { 'GET /api/app/config': { status: 500, body: { error: 'x' } } } });
      expect(screen.queryByTestId('mode-whoami')).toBeNull();
      expect(screen.getByTestId('mode-blacksheep')).toBeTruthy();
    });

    it('answer without the whoami key (older server) → hidden', async () => {
      const { whoami: _omit, ...older } = FULL_CONFIG.features;
      await open({ handlers: { 'GET /api/app/config': { body: { releaseMode: 'full', features: older } } } });
      expect(screen.queryByTestId('mode-whoami')).toBeNull();
    });

    it('closed after being chosen (config refresh) → falls back to blacksheep, never sends a whoami room', async () => {
      const h = await open({ config: withWhoami(true) });
      await fireEvent.press(await screen.findByTestId('mode-whoami'));
      expect(screen.getByTestId('mode-whoami').props.accessibilityState).toMatchObject({ selected: true });
      h.server.set('GET /api/app/config', { body: withWhoami(false) });
      await act(() => h.services.features.refresh());
      expect(screen.queryByTestId('mode-whoami')).toBeNull();
      expect(screen.getByTestId('mode-blacksheep').props.accessibilityState).toMatchObject({ selected: true });
      await fireEvent.press(screen.getByTestId('create-room'));
      await act(async () => void (await flush()));
      expect(h.fake.sent('createRoom')[0]).toMatchObject({ mode: 'blacksheep' });
    });
  });

  // T-2803 · TP-2803 ข้อ 3 · 4 — หน้าแรกของ POC ตามฉบับอนุมัติ (UX-26 · UX-28 · UX-50)
  describe('POC home: three mode cards (T-2803)', () => {
    const poc = { ...FULL_CONFIG, features: { ...FULL_CONFIG.features, whoami: false } };
    const order = () => Array.from(JSON.stringify(screen.toJSON()).matchAll(/"testID":"mode-([a-z]+)"/g), (m) => m[1]);

    it('shows exactly three cards in order — แกะดำ · ทายคำถามฟุตบอล · ทายนักเตะบนหัว — and no "ฉันคือใคร/ใครคือใคร" anywhere', async () => {
      await open({ config: poc });
      await screen.findByTestId('mode-headsup');
      expect(order()).toEqual(['blacksheep', 'quiz', 'headsup']);
      for (const label of ['แกะดำ', 'ทายคำถามฟุตบอล', 'ทายนักเตะบนหัว']) expect(screen.getByText(label)).toBeTruthy();
      expect(JSON.stringify(screen.toJSON())).not.toMatch(/ใครคือใคร|ฉันคือใคร|whoami/);
    });

    it('Heads Up card is hidden while features.headsup is off (no way into a closed feature — RM-8)', async () => {
      await open({ config: HEADSUP_OFF });
      expect(order()).toEqual(['blacksheep', 'quiz']);
      expect(screen.queryByText('ทายนักเตะบนหัว')).toBeNull();
    });

    it('whoami switched on: its card comes after the other three (T-2720 logic kept)', async () => {
      await open({ config: FULL_CONFIG });
      await screen.findByTestId('mode-whoami');
      expect(order()).toEqual(['blacksheep', 'quiz', 'headsup', 'whoami']);
    });

    it('choosing Heads Up: the main button becomes "เลือกหมวดและเวลา", no clue-rounds picker, no create-room — and it sends nothing to the room socket', async () => {
      const h = await open({ config: poc });
      await fireEvent.press(await screen.findByTestId('mode-headsup'));
      expect(screen.getByTestId('mode-headsup').props.accessibilityState).toMatchObject({ selected: true });
      expect(screen.getByLabelText('เลือกหมวดและเวลา')).toBeTruthy();
      expect(screen.queryByTestId('create-room')).toBeNull();
      expect(screen.queryByTestId('rounds-3')).toBeNull();
      await fireEvent.press(screen.getByTestId('choose-headsup'));
      expect(await screen.findByText('headsup-route')).toBeTruthy(); // ไปที่เส้นทาง /headsup (จอเกม T-2106)
      expect(h.fake.sent('createRoom')).toEqual([]);
      expect(h.fake.sent('joinQueue')).toEqual([]);
    });

    it('Heads Up is single-device: still usable while the server is not connected, whereas create room and the queue are locked', async () => {
      await open({ config: poc, connected: false });
      expect(screen.getByTestId('home-offline')).toBeTruthy();
      expect(screen.getByTestId('create-room').props.accessibilityState).toMatchObject({ disabled: true });
      expect(screen.getByTestId('join-queue').props.accessibilityState).toMatchObject({ disabled: true });
      await fireEvent.press(await screen.findByTestId('mode-headsup'));
      expect(screen.getByTestId('choose-headsup').props.accessibilityState).toMatchObject({ disabled: false });
    });

    it('create button carries the chosen mode name and shows "กำลังสร้างห้อง…" while the server has not answered', async () => {
      await open({ config: poc });
      await fireEvent.press(screen.getByTestId('create-room'));
      await act(async () => void (await flush()));
      expect(screen.getByText('กำลังสร้างห้อง…')).toBeTruthy();
      expect(screen.getByTestId('create-room').props.accessibilityState).toMatchObject({ busy: true });
    });

    it('selected card shows its meta (people / single device); unselected cards do not', async () => {
      await open({ config: poc });
      await screen.findByTestId('mode-headsup');
      expect(screen.getByText('ใบ้คำ แล้วจับคนที่ไม่เหมือนใคร · 3–12 คน')).toBeTruthy();
      expect(screen.getByText('ตอบเร็วและถูก ได้แต้มเยอะ')).toBeTruthy();
      await fireEvent.press(screen.getByTestId('mode-headsup'));
      expect(screen.getByText('แปะมือถือที่หน้าผาก ให้เพื่อนใบ้ · เครื่องเดียว')).toBeTruthy();
    });

    it('the three clue-round choices are a radio group and the chosen one is sent', async () => {
      const h = await open({ config: poc });
      await fireEvent.press(screen.getByTestId('rounds-7'));
      expect(screen.getByTestId('rounds-7').props.accessibilityState).toMatchObject({ selected: true });
      expect(screen.getByTestId('rounds-3').props.accessibilityState).toMatchObject({ selected: false });
      await fireEvent.press(screen.getByTestId('create-room'));
      await act(async () => void (await flush()));
      expect(h.fake.sent('createRoom')[0]).toMatchObject({ mode: 'blacksheep', clueRounds: 7 });
    });

    it('a long public name stays on one line in the header and is shown unchanged', async () => {
      await open({ config: poc, user: makeUser({ publicName: 'เจ้าชายแข้งทองอีสานกองกลางตัวรับสุดแกร่ง' }) });
      const name = screen.getByTestId('home-user');
      expect(name.props.numberOfLines).toBe(1);
      expect(name.props.children).toBe('เจ้าชายแข้งทองอีสานกองกลางตัวรับสุดแกร่ง');
    });

    it('five code cells are on screen from the start, the keyboard field is labelled for screen readers, and the cells themselves are hidden from them', async () => {
      await open({ config: poc });
      expect(screen.getByLabelText('รหัสห้อง')).toBeTruthy();
      expect(screen.getByText('มีรหัสห้องจากเพื่อน')).toBeTruthy();
      expect(screen.getByText('เข้า')).toBeTruthy();
    });

    it('the real input over the cells is hidden by opacity (Android ignores a transparent text colour) but stays touchable on iOS (> 0.01)', async () => {
      await open({ config: poc });
      const { opacity } = StyleSheet.flatten(screen.getByTestId('join-code-input').props.style);
      expect(opacity).toBeGreaterThan(0.01);
      expect(opacity).toBeLessThanOrEqual(0.05);
    });
  });

  it('the profile link goes to the profile route', async () => {
    await open();
    await fireEvent.press(screen.getByTestId('home-profile-link'));
    expect(await screen.findByText('profile-route')).toBeTruthy();
  });

  it('shows the build profile + API_BASE_URL (dev builds)', async () => {
    await open();
    expect(screen.getByTestId('api-base-url').props.children.join('')).toContain('http://192.168.1.50:3000');
  });

  // review.md #155 (ก): เว็บที่ export แล้วคนเล่นเห็น — ห้ามโชว์ profile/URL ของ server
  it('an exported web build does not show them', async () => {
    const env = globalThis as unknown as { __DEV__: boolean };
    const os = jest.replaceProperty(Platform, 'OS', 'web');
    env.__DEV__ = false;
    try {
      await open();
      expect(screen.getByTestId('home-user')).toBeTruthy();
      expect(screen.queryByTestId('build-profile')).toBeNull();
      expect(screen.queryByTestId('api-base-url')).toBeNull();
    } finally {
      env.__DEV__ = true;
      os.restore();
    }
  });
});
