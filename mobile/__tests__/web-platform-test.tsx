import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { BackHandler, Dimensions, StyleSheet, Text } from 'react-native';

import { fetchGoogleSignInEnabled, loadGsi, type GsiApi } from '../src/auth/webGoogle';
import AuthImage from '../src/components/AuthImage.web';
import GoogleButton from '../src/components/GoogleButton.web';
import PhoneColumn from '../src/components/PhoneColumn.web';
import WebFrame, { COLUMN_WIDTH, WIDE_COLUMN_WIDTH } from '../src/components/WebFrame.web';
import { resolveApiBaseUrl } from '../src/config/apiBase.web';
import { screenUpness } from '../src/game/headsup';
import { openPrivacyPolicy as openPolicyOnWeb } from '../src/privacy.web';
import { useOnline } from '../src/useOnline.web';
import * as nativeRoomOptions from '../src/game/roomOptions';
import * as webRoomOptions from '../src/game/roomOptions.web';
import { MODE_CARDS } from '../src/screens/HomeScreen';
import LobbyScreen from '../src/screens/LobbyScreen';
import { DESIGN_WIDTH, useCardNameSize } from '../src/screens/headsup/cardNameSize.web';
import { shareText as shareOnWeb } from '../src/share.web';
import { setupWeb } from '../src/webSetup.web';
import { roomPayload } from '../test-utils/fakeSocket';
import { renderGameScreen, setupGame } from '../test-utils/gameHarness';
import { flush } from '../test-utils/harness';

// เว็บ (export จากโค้ดชุดเดียวกับแอป): ส่วนที่แยกเป็น `.web.*` — jest-expo รันเป็น ios จึง import ไฟล์ .web ตรง ๆ
// สิ่งที่ลองได้เฉพาะในเบราว์เซอร์จริง (การเอียงของมือถือ · แผ่นแชร์ · ปุ่มที่ Google วาด · การจัดวาง) ไม่อยู่ในไฟล์นี้

const mockPath = { value: '/' };
jest.mock('expo-router', () => ({ ...jest.requireActual('expo-router'), usePathname: () => mockPath.value }));

const mockLoadAsync = jest.fn<Promise<void>, [Record<string, unknown>]>(async () => undefined);
jest.mock('expo-font', () => ({ ...jest.requireActual('expo-font'), loadAsync: (map: Record<string, unknown>) => mockLoadAsync(map) }));

jest.mock('@react-native-async-storage/async-storage', () => jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const mockConfig = { appEnv: 'development', apiBaseUrl: 'https://api.test', googleWebClientId: 'web-client-id' as string | null, googleIosClientId: null };
jest.mock('../src/config/env', () => ({
  get appConfig() {
    return mockConfig; // อ่านตอนใช้ — factory ถูกยกขึ้นไปก่อนบรรทัดประกาศ
  },
}));

jest.mock('../src/auth/webGoogle', () => ({
  ...jest.requireActual('../src/auth/webGoogle'),
  fetchGoogleSignInEnabled: jest.fn(),
  loadGsi: jest.fn(),
}));

const mockShare = jest.fn<Promise<'shared' | 'copied' | 'failed'>, [string]>();
jest.mock('../src/share', () => ({ shareText: (message: string) => mockShare(message) }));

const real = jest.requireActual<typeof import('../src/auth/webGoogle')>('../src/auth/webGoogle');
const settle = () => act(async () => void (await flush()));
const g = globalThis as unknown as Record<string, unknown>;

// แทนค่า global ชั่วคราว แล้วคืนของเดิมหลังจบเทสต์
const restores: (() => void)[] = [];
function stub(target: object, key: string, value: unknown) {
  const before = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { configurable: true, writable: true, value });
  restores.push(() => {
    if (before) Object.defineProperty(target, key, before);
    else delete (target as Record<string, unknown>)[key];
  });
}

afterEach(() => {
  while (restores.length) restores.pop()!();
  jest.useRealTimers();
  jest.clearAllMocks();
  mockConfig.googleWebClientId = 'web-client-id';
  mockPath.value = '/';
});

describe('web: API address', () => {
  it('always the origin of the page, so tokens never go to another host', () => {
    stub(globalThis.window, 'location', { origin: 'https://play.example' });
    expect(resolveApiBaseUrl('https://baked.example')).toBe('https://play.example');
  });

  it('keeps the built-in value when there is no page (export on Node)', () => {
    stub(globalThis.window, 'location', undefined);
    expect(resolveApiBaseUrl('https://baked.example')).toBe('https://baked.example');
  });
});

describe('web: token storage', () => {
  it('secure and local are the same browser storage (no keychain on the web)', async () => {
    const { localStore, secureStore } = jest.requireActual<typeof import('../src/auth/defaultStores.web')>('../src/auth/defaultStores.web');
    expect(secureStore).toBe(localStore);
    await secureStore.setItem('k', 'v');
    expect(await localStore.getItem('k')).toBe('v');
    await localStore.removeItem('k');
    expect(await secureStore.getItem('k')).toBeNull();
  });
});

describe('web: sign-in providers', () => {
  it('has no Apple sign-in; Google is configured only with a web client id', () => {
    jest.isolateModules(() => {
      jest.doMock('../src/servicesInstance', () => ({ services: {} }));
      const web = jest.requireActual<typeof import('../src/auth/loginInstance.web')>('../src/auth/loginInstance.web');
      expect(web.appleAdapter).toBeNull();
      expect(web.googleAdapter.configured).toBe(true);
    });
    expect(real.createWebGoogleAdapter(null).configured).toBe(false);
  });

  it('a Google ID token is handed out once; without one the sign-in counts as cancelled', async () => {
    const adapter = real.createWebGoogleAdapter('web-client-id');
    expect(await adapter.getIdToken()).toBeNull();
    real.deliverCredential('id-token');
    expect(await adapter.getIdToken()).toBe('id-token');
    expect(await adapter.getIdToken()).toBeNull();
  });

  it('the server switch is read strictly: anything but googleSignIn:true is off', async () => {
    const answer = (body: unknown, ok = true) => jest.fn(async () => ({ ok, json: async () => body })) as unknown as typeof fetch;
    expect(await real.fetchGoogleSignInEnabled(answer({ googleSignIn: true }))).toBe(true);
    expect(await real.fetchGoogleSignInEnabled(answer({ googleSignIn: 'true' }))).toBe(false);
    expect(await real.fetchGoogleSignInEnabled(answer({ googleSignIn: true }, false))).toBe(false);
    expect(await real.fetchGoogleSignInEnabled(answer(null))).toBe(false);
    const offline = jest.fn(async () => Promise.reject(new TypeError('offline'))) as unknown as typeof fetch;
    expect(await real.fetchGoogleSignInEnabled(offline)).toBe(false);
  });

  it('loads Google’s script once, gives null when it fails, and can try again', async () => {
    type FakeScript = { src?: string; async?: boolean; onload?: () => void; onerror?: () => void; remove: jest.Mock };
    const scripts: FakeScript[] = [];
    stub(globalThis, 'document', {
      createElement: () => ({ remove: jest.fn() }) as FakeScript,
      head: { appendChild: (s: FakeScript) => scripts.push(s) },
    });
    stub(globalThis, 'google', undefined);

    const first = real.loadGsi();
    expect(real.loadGsi()).toBe(first);
    expect(scripts.map((s) => s.src)).toEqual([real.GSI_SCRIPT_URL]);
    scripts[0].onerror!();
    expect(await first).toBeNull();
    expect(scripts[0].remove).toHaveBeenCalled();

    const second = real.loadGsi();
    expect(scripts).toHaveLength(2);
    const id = { initialize: jest.fn(), renderButton: jest.fn() };
    g.google = { accounts: { id } };
    scripts[1].onload!();
    expect(await second).toBe(id);
    expect(await real.loadGsi()).toBe(id);
    expect(scripts).toHaveLength(2);
  });
});

describe('web: <GoogleButton>', () => {
  const api = () => ({ initialize: jest.fn(), renderButton: jest.fn() }) satisfies GsiApi;
  const enabled = jest.mocked(fetchGoogleSignInEnabled);
  const load = jest.mocked(loadGsi);
  const button = async (props: { onPress?: () => void; disabled?: boolean } = {}) => {
    await render(<GoogleButton label="Google" testID="google" onPress={props.onPress ?? jest.fn()} disabled={props.disabled} />);
    await settle();
  };

  it.each([
    ['there is no web client id', () => void (mockConfig.googleWebClientId = null)],
    ['the server has it switched off', () => void enabled.mockResolvedValue(false)],
    ['Google’s script does not load', () => void (enabled.mockResolvedValue(true), load.mockResolvedValue(null))],
  ])('draws nothing when %s', async (_name, arrange) => {
    enabled.mockResolvedValue(true);
    load.mockResolvedValue(api());
    arrange();
    await button();
    expect(screen.toJSON()).toBeNull();
  });

  it('lets Google draw the button (at most 400 wide) and passes the signed-in token on', async () => {
    const gsi = api();
    enabled.mockResolvedValue(true);
    load.mockResolvedValue(gsi);
    const onPress = jest.fn();
    await button({ onPress });
    expect(gsi.initialize).toHaveBeenCalledWith(expect.objectContaining({ client_id: 'web-client-id' }));

    await fireEvent(screen.getByTestId('google'), 'layout', { nativeEvent: { layout: { width: 900 } } });
    expect(gsi.renderButton).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ width: 400, locale: 'th' }));

    const { callback } = gsi.initialize.mock.calls[0][0] as Parameters<GsiApi['initialize']>[0];
    callback({});
    expect(onPress).not.toHaveBeenCalled();
    callback({ credential: 'from-google' });
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(await real.createWebGoogleAdapter('web-client-id').getIdToken()).toBe('from-google');
  });
});

describe('web: <AuthImage>', () => {
  const headers = { Authorization: 'Bearer t' };
  const img = () => screen.getByTestId('pic');

  beforeEach(() => {
    stub(URL, 'createObjectURL', jest.fn(() => 'blob:picture'));
    stub(URL, 'revokeObjectURL', jest.fn());
  });

  it('without headers the source is used as it is, and nothing is fetched', async () => {
    const fetchMock = jest.fn();
    stub(globalThis, 'fetch', fetchMock);
    await render(<AuthImage testID="pic" source={{ uri: 'https://x/pic.png' }} />);
    expect(img().props.source).toEqual({ uri: 'https://x/pic.png' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('with headers it fetches with them, draws a blob address and releases it on the way out', async () => {
    const fetchMock = jest.fn(async () => ({ ok: true, blob: async () => ({}) }));
    stub(globalThis, 'fetch', fetchMock);
    const view = await render(<AuthImage testID="pic" source={{ uri: 'https://x/pic.png', headers }} />);
    await settle();
    expect(fetchMock).toHaveBeenCalledWith('https://x/pic.png', expect.objectContaining({ headers }));
    expect(img().props.source).toEqual({ uri: 'blob:picture' });
    await view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:picture');
  });

  it('a refused picture reports an error and draws nothing', async () => {
    stub(globalThis, 'fetch', jest.fn(async () => ({ ok: false, status: 401 })));
    const onError = jest.fn();
    await render(<AuthImage testID="pic" source={{ uri: 'https://x/pic.png', headers }} onError={onError} />);
    await settle();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('pic')).toBeNull();
  });
});

describe('web: Heads Up tilt', () => {
  type Device = typeof import('../src/game/headsupDevice.web');
  const listeners = new Set<(e: unknown) => void>();
  const emit = (beta: unknown, gamma: unknown) => listeners.forEach((l) => l({ beta, gamma }));
  let web: Device;

  beforeEach(() => {
    listeners.clear();
    stub(globalThis.window, 'addEventListener', (type: string, l: (e: unknown) => void) => type === 'deviceorientation' && listeners.add(l));
    stub(globalThis.window, 'removeEventListener', (_type: string, l: (e: unknown) => void) => listeners.delete(l));
    jest.isolateModules(() => {
      web = jest.requireActual<Device>('../src/game/headsupDevice.web'); // สิทธิ์ที่ขอไว้เป็นสถานะของโมดูล — เริ่มใหม่ทุกเทสต์
    });
    jest.useFakeTimers();
  });

  it('no orientation support → null, so the screen offers the tap buttons', async () => {
    stub(globalThis, 'DeviceOrientationEvent', undefined);
    expect(await web.headsUpDevice.startTilt(jest.fn())).toBeNull();
    expect(listeners.size).toBe(0);
  });

  it('the API exists but never reports (a desktop) → null after the wait, and stops listening', async () => {
    stub(globalThis, 'DeviceOrientationEvent', {});
    const started = web.headsUpDevice.startTilt(jest.fn());
    await flush();
    emit(null, null);
    jest.advanceTimersByTime(web.FIRST_READING_TIMEOUT_MS);
    expect(await started).toBeNull();
    expect(listeners.size).toBe(0);
  });

  it('with readings it feeds how upright the screen is, until stopped', async () => {
    stub(globalThis, 'DeviceOrientationEvent', {});
    const onUpness = jest.fn();
    const started = web.headsUpDevice.startTilt(onUpness);
    await flush();
    emit(90, 0);
    const stop = await started;
    emit(0, 0);
    expect(onUpness.mock.calls).toEqual([[screenUpness(90, 0)], [screenUpness(0, 0)]]);
    stop!();
    expect(listeners.size).toBe(0);
  });

  it('iOS asks permission inside the start press, once; a refusal means tapping', async () => {
    const requestPermission = jest.fn(async () => 'denied');
    stub(globalThis, 'DeviceOrientationEvent', { requestPermission });
    web.headsUpDevice.prepare!();
    expect(requestPermission).toHaveBeenCalledTimes(1); // เรียกทันที ไม่รอ await (เงื่อนไขของ Safari)
    expect(await web.headsUpDevice.startTilt(jest.fn())).toBeNull();
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
  });
});

describe('web: sharing the room code', () => {
  const nav = (over: { share?: unknown; writeText?: unknown }) =>
    stub(globalThis, 'navigator', { share: over.share, clipboard: over.writeText ? { writeText: over.writeText } : undefined });

  it('uses the browser share sheet when there is one', async () => {
    const share = jest.fn(async () => undefined);
    const writeText = jest.fn();
    nav({ share, writeText });
    expect(await shareOnWeb('AB12C')).toBe('shared');
    expect(share).toHaveBeenCalledWith({ text: 'AB12C' });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('closing the sheet copies nothing', async () => {
    const writeText = jest.fn();
    nav({ share: jest.fn(async () => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' }))), writeText });
    expect(await shareOnWeb('AB12C')).toBe('failed');
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies when there is no sheet or it breaks; says failed when it cannot copy either', async () => {
    const writeText = jest.fn(async () => undefined);
    nav({ writeText });
    expect(await shareOnWeb('AB12C')).toBe('copied');
    nav({ share: jest.fn(async () => Promise.reject(new Error('not allowed'))), writeText });
    expect(await shareOnWeb('AB12C')).toBe('copied');
    nav({});
    expect(await shareOnWeb('AB12C')).toBe('failed');
  });

  it('the lobby says "copied" for a moment, only when the code was copied', async () => {
    const h = await setupGame();
    await renderGameScreen(h, <LobbyScreen services={h.services} />);
    await act(async () => {
      h.fake.fire('roomCreated', roomPayload());
      await flush();
    });
    jest.useFakeTimers();
    const label = () => screen.getByTestId('share-code').props.accessibilityLabel as string;
    const before = label();

    mockShare.mockResolvedValueOnce('shared');
    await fireEvent.press(screen.getByTestId('share-code'));
    await settle();
    expect(label()).toBe(before);

    mockShare.mockResolvedValueOnce('copied');
    await fireEvent.press(screen.getByTestId('share-code'));
    await settle();
    expect(label()).toBe('คัดลอกรหัสแล้ว ✓');
    await act(async () => void jest.advanceTimersByTime(3000));
    expect(label()).toBe(before);
  });
});

describe('web: page layout and start-up', () => {
  it.each([
    ['/', COLUMN_WIDTH],
    ['/lobby', COLUMN_WIDTH],
    ['/headsup', WIDE_COLUMN_WIDTH],
  ])('%s is a centred column at most %i wide', async (path, width) => {
    mockPath.value = path;
    await render(
      <WebFrame>
        <Text>inside</Text>
      </WebFrame>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('web-frame').props.style).maxWidth).toBe(width);
    expect(screen.getByText('inside')).toBeTruthy();
  });

  it('Heads Up setup and summary stay phone-wide inside the wide Heads Up frame', async () => {
    await render(
      <PhoneColumn>
        <Text>inside</Text>
      </PhoneColumn>,
    );
    expect(StyleSheet.flatten(screen.getByTestId('phone-column').props.style)).toMatchObject({ maxWidth: COLUMN_WIDTH, alignSelf: 'center' });
  });

  it('a long name on Heads Up shrinks on a narrow window and never grows past the design size', async () => {
    const window = Dimensions.get('window');
    const at = async (width: number) => {
      await act(async () => Dimensions.set({ window: { ...window, width }, screen: { ...window, width } }));
      const hook = await renderHook(() => useCardNameSize(70));
      const size = hook.result.current;
      await hook.unmount();
      return size;
    };
    expect(await at(375)).toBe(Math.round((70 * 375) / DESIGN_WIDTH));
    expect(await at(DESIGN_WIDTH)).toBe(70);
    expect(await at(1200)).toBe(70);
    await act(async () => Dimensions.set({ window, screen: window }));
  });

  it('loads the app fonts by their family names and keeps the back-button listener quiet', () => {
    const original = BackHandler.addEventListener;
    mockLoadAsync.mockRejectedValueOnce(new Error('offline')); // โหลดฟอนต์ไม่ได้ต้องไม่โยน
    setupWeb();
    expect(Object.keys(mockLoadAsync.mock.calls[0][0]).sort()).toEqual(
      ['BaiJamjuree-Medium', 'BaiJamjuree-Regular', 'BaiJamjuree-SemiBold', 'ChakraPetch-Bold', 'ChakraPetch-SemiBold'].sort(),
    );
    expect(() => BackHandler.addEventListener('hardwareBackPress', () => true).remove()).not.toThrow();
    BackHandler.addEventListener = original;
  });
});

describe('เพดานคนของห้อง — ค่าที่ต่างกันระหว่างแอปกับเว็บ', () => {
  it('เว็บขอห้องแบบเว็บ (server ให้ 30) · แอปไม่ส่งอะไรเพิ่ม (ได้เพดาน 12 ตามเดิม)', () => {
    expect(webRoomOptions.CREATE_ROOM_OPTIONS).toEqual({ webRoom: true });
    expect(nativeRoomOptions.CREATE_ROOM_OPTIONS).toEqual({});
    // ป้ายต้องตรงกับเพดานที่ server บังคับจริง — เปลี่ยนเลขฝั่ง server แล้วลืมป้าย เทสต์นี้แดง
    const limits = jest.requireActual<{ MIN_PLAYERS: number; MAX_PLAYERS: number; MAX_PLAYERS_WEB: number; MAX_PLAYERS_WHOAMI: number }>('../../server/src/game/constants');
    expect(webRoomOptions.PLAYERS_LABEL).toBe(`${limits.MIN_PLAYERS}–${limits.MAX_PLAYERS_WEB} คน`);
    expect(nativeRoomOptions.PLAYERS_LABEL).toBe(`${limits.MIN_PLAYERS}–${limits.MAX_PLAYERS} คน`);
    expect(MODE_CARDS.find((c) => c.value === 'whoami')?.meta).toContain(`${limits.MIN_PLAYERS}–${limits.MAX_PLAYERS_WHOAMI} คน`);
    // ใครคือใครเปิดเฉพาะเว็บได้: การ์ดบนเว็บอ่านคนละสวิตช์กับแอป
    expect(webRoomOptions.WHOAMI_FEATURE).toBe('whoamiWeb');
    expect(nativeRoomOptions.WHOAMI_FEATURE).toBe('whoami');
  });
});

describe('ไฟล์ .web', () => {
  // บนเว็บ `./ชื่อ` ชี้ไปที่ `ชื่อ.web` เอง — import ค่าจากไฟล์ฐานจะกลายเป็น import ตัวเอง (jest รันเป็น ios จึงจับไม่ได้)
  it('ไม่ import ค่า (ที่ไม่ใช่ type) จากไฟล์ชื่อเดียวกับตัวเอง', () => {
    const { readdirSync, readFileSync } = jest.requireActual('fs') as typeof import('fs');
    const { join } = jest.requireActual('path') as typeof import('path');
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
    const offenders = walk('src')
      .filter((f) => /\.web\.tsx?$/.test(f))
      .filter((f) => {
        const base = f.replace(/^.*[\\/]/, '').replace(/\.web\.tsx?$/, '');
        return new RegExp(`^(import|export) (?!type )[^;]*from '\\./${base}';`, 'm').test(readFileSync(f, 'utf8'));
      });
    expect(offenders).toEqual([]);
  });
});

describe('F-18 บนเว็บ', () => {
  afterEach(() => jest.restoreAllMocks());

  it('นโยบาย: เปิดแท็บทันทีตอนกด แล้วพาไปเมื่อ server ตอบ · เปิดไม่ได้ (503) = ปิดแท็บและบอกว่าไม่สำเร็จ', async () => {
    const tab = { opener: 'me' as unknown, location: { href: '' }, close: jest.fn() };
    const open = jest.fn(() => tab);
    const before = (window as { open?: unknown }).open;
    (window as unknown as { open: unknown }).open = open;
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({ ok: true } as Response).mockResolvedValue({ ok: false } as Response);
    const first = openPolicyOnWeb('https://api.test');
    expect(open).toHaveBeenCalledWith('', '_blank'); // ก่อนคำตอบมาถึง — กันตัวบล็อกป๊อปอัป
    await expect(first).resolves.toBeNull();
    expect(tab).toMatchObject({ opener: null, location: { href: 'https://api.test/privacy' } });
    await expect(openPolicyOnWeb('https://api.test')).resolves.toBe('หน้านโยบายยังไม่พร้อมให้เปิดตอนนี้');
    expect(tab.close).toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    (window as unknown as { open: unknown }).open = before;
  });

  it('สถานะออนไลน์ตามเบราว์เซอร์', async () => {
    const listeners = new Map<string, () => void>();
    const w = window as unknown as Record<string, unknown>;
    const saved = { add: w.addEventListener, remove: w.removeEventListener, nav: w.navigator };
    const nav = { onLine: true };
    Object.assign(w, { addEventListener: (e: string, h: () => void) => listeners.set(e, h), removeEventListener: (e: string) => listeners.delete(e) });
    Object.defineProperty(window, 'navigator', { value: nav, configurable: true });
    const hook = await renderHook(() => useOnline());
    expect(hook.result.current).toBe(true);
    await act(async () => {
      nav.onLine = false;
      listeners.get('offline')?.();
    });
    expect(hook.result.current).toBe(false);
    await hook.unmount();
    expect(listeners.size).toBe(0);
    Object.defineProperty(window, 'navigator', { value: saved.nav, configurable: true });
    Object.assign(w, { addEventListener: saved.add, removeEventListener: saved.remove });
  });
});

