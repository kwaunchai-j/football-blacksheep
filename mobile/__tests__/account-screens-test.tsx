import { act, fireEvent, screen } from '@testing-library/react-native';
import { useSyncExternalStore } from 'react';
import * as WebBrowser from 'expo-web-browser';

import { ApiError } from '../src/api/client';
import { createDeletionActions } from '../src/auth/deletionActions';
import { formatDueAt, timeLeft } from '../src/auth/deletionDate';
import { accountIdFromToken, pendingFromError } from '../src/auth/deletionStore';
import { entryGate } from '../src/auth/entryGate';
import { createLoginActions } from '../src/auth/loginActions';
import type { AppleAdapter, CryptoAdapter } from '../src/auth/nativeProviders';
import { createAgeStore } from '../src/auth/ageStore';
import { AGE_ANSWER_KEY, createMemoryStore, GUEST_DEVICE_SECRET_KEY, GUEST_TOKEN_KEY } from '../src/auth/storage';
import AccountSection from '../src/components/AccountSection';
import AccountDisabledScreen from '../src/screens/AccountDisabledScreen';
import LoginScreen from '../src/screens/LoginScreen';
import { openPrivacyPolicy, PRIVACY_FAILED_MESSAGE, PRIVACY_NOT_READY_MESSAGE } from '../src/privacy';
import AgeScreen from '../src/screens/AgeScreen';
import BlockedPlayersScreen, { UNBLOCK_FAILED } from '../src/screens/BlockedPlayersScreen';
import DeleteAccountScreen, { APPLE_CANCELLED, APPLE_FAILED, DELETE_FAILED } from '../src/screens/DeleteAccountScreen';
import DeletionPendingScreen, { CANCEL_DONE, CANCEL_FAILED } from '../src/screens/DeletionPendingScreen';
import { flush, makeServices, makeUser, renderWithSafeArea, type FakeHandler } from '../test-utils/harness';
import { renderGameScreen, setupGame } from '../test-utils/gameHarness';

// ลบบัญชี · บัญชีรอลบ · ด่านอายุ · รายการที่บล็อก (F-18 · design.md §3.21 · UX-61…68)
const DUE = new Date(2027, 0, 3, 21, 30).toISOString();
const PENDING_REPLY = { status: 403, body: { error: 'บัญชีกำลังรอลบ', code: 'ACCOUNT_DELETION_PENDING', deletionDueAt: DUE, cancelToken: 'CT-1' } };
const randomBytes = async (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + 3) % 256);
const crypto: CryptoAdapter = { randomBytes, sha256Hex: async (s) => `sha256(${s})` };
const appleWith = (signIn: AppleAdapter['signIn']): AppleAdapter => ({ isAvailable: async () => true, signIn });

afterEach(() => jest.restoreAllMocks());

describe('age gate (ST-19 · PP-3)', () => {
  it('store: unanswered → answer is kept on this device only; a failed write throws and stays unanswered', async () => {
    const local = createMemoryStore();
    const age = createAgeStore(local);
    expect(age.get()).toBe('checking');
    await age.load();
    expect(age.get()).toBe('unanswered');
    await age.answer('under');
    expect(await local.getItem(AGE_ANSWER_KEY)).toBe('under');
    expect(age.get()).toBe('under');

    const broken = createAgeStore({ ...createMemoryStore(), setItem: async () => Promise.reject(new Error('quota')) });
    await broken.load();
    await expect(broken.answer('adult')).rejects.toThrow();
    expect(broken.get()).toBe('unanswered');
  });

  it('comes before everything else, also for someone already signed in', () => {
    const base = { sessionLoaded: true, deletion: null, session: { token: 'T', kind: 'member' as const }, user: { status: 'ready' as const, user: makeUser(), error: null } };
    expect(entryGate({ ...base, age: 'checking' })).toBe('booting');
    expect(entryGate({ ...base, age: 'unanswered' })).toBe('age');
    expect(entryGate({ ...base, age: 'under' })).toBe('age');
    expect(entryGate({ ...base, age: 'adult' })).toBe('app');
    expect(entryGate({ ...base, age: 'adult', deletion: { status: 'gone' } })).toBe('deletion-pending');
  });

  it('screen: two equal buttons; a save failure says so and can be retried', async () => {
    const onAnswer = jest.fn().mockRejectedValueOnce(new Error('quota')).mockResolvedValue(undefined);
    await renderWithSafeArea(<AgeScreen age="unanswered" onAnswer={onAnswer} apiBaseUrl="https://api.test" />);
    expect(screen.getByText('คุณอายุ 13 ปีขึ้นไปหรือไม่')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('age-adult'));
    expect(screen.getByTestId('age-error')).toHaveTextContent(/บันทึกคำตอบไม่สำเร็จ/);
    await fireEvent.press(screen.getByTestId('age-under-button'));
    expect(onAnswer.mock.calls).toEqual([['adult'], ['under']]);
    expect(screen.queryByTestId('age-error')).toBeNull();
  });

  it('screen: under 13 → no way back into the app, only the policy link', async () => {
    await renderWithSafeArea(<AgeScreen age="under" onAnswer={jest.fn()} apiBaseUrl="https://api.test" />);
    expect(screen.getByTestId('age-under')).toBeTruthy();
    expect(screen.queryByTestId('age-adult')).toBeNull();
    expect(screen.getByTestId('policy-link')).toBeTruthy();
  });
});

describe('privacy page (ST-9)', () => {
  it('opens only when the server answers it (503 while unconfigured = cannot open)', async () => {
    const open = jest.spyOn(WebBrowser, 'openBrowserAsync').mockResolvedValue({ type: WebBrowser.WebBrowserResultType.OPENED });
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({ ok: false } as Response).mockResolvedValue({ ok: true } as Response);
    expect(await openPrivacyPolicy('https://api.test/')).toBe(PRIVACY_NOT_READY_MESSAGE);
    expect(open).not.toHaveBeenCalled();
    expect(await openPrivacyPolicy('https://api.test/')).toBeNull();
    expect(open).toHaveBeenCalledWith('https://api.test/privacy');
    // กดซ้ำระหว่างรอ = เปิดครั้งเดียว
    open.mockClear();
    await Promise.all([openPrivacyPolicy('https://api.test'), openPrivacyPolicy('https://api.test')]);
    expect(open).toHaveBeenCalledTimes(1);
    fetchSpy.mockRejectedValueOnce(new TypeError('offline'));
    expect(await openPrivacyPolicy('https://api.test')).toBe(PRIVACY_FAILED_MESSAGE);
  });

  it('profile section: three rows; a policy that cannot open is reported in the notice bar', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false } as Response);
    const onBlocked = jest.fn();
    const onDelete = jest.fn();
    const h = await setupGame({ kind: 'guest' });
    await renderGameScreen(h, <AccountSection guest apiBaseUrl="https://api.test" onBlocked={onBlocked} onDelete={onDelete} />);
    expect(screen.getByText('บัญชีและความเป็นส่วนตัว')).toBeTruthy();
    expect(screen.getByText('ลบข้อมูล guest ของเครื่องนี้ · รอ 7 วัน ยกเลิกได้')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('account-blocked'));
    await fireEvent.press(screen.getByTestId('account-delete'));
    expect([onBlocked.mock.calls.length, onDelete.mock.calls.length]).toEqual([1, 1]);
    await fireEvent.press(screen.getByTestId('account-policy'));
    await act(() => flush());
    expect(screen.getByTestId('notice-text').props.children).toBe(PRIVACY_NOT_READY_MESSAGE);
  });

  // review.md #152 · #155 (จ): จอก่อนเข้าแอปก็ต้องบอกเหตุ — 503 = หน้ายังไม่พร้อม · ติดต่อไม่ได้ = เช็กเน็ต
  it.each([
    ['age screen', <AgeScreen key="age" age="unanswered" onAnswer={jest.fn()} apiBaseUrl="https://api.test" />],
    [
      'login screen',
      <LoginScreen
        key="login"
        apiBaseUrl="https://api.test"
        actions={{ guest: jest.fn(), google: jest.fn(), apple: jest.fn() }}
        googleConfigured
        apple={null}
      />,
    ],
  ])('%s says why the policy cannot open', async (_name, ui) => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({ ok: false } as Response).mockRejectedValue(new TypeError('offline'));
    const notify = jest.fn();
    const { GameActionsContext } = jest.requireActual('../src/game/gameContexts');
    await renderWithSafeArea(<GameActionsContext.Provider value={{ notify }}>{ui}</GameActionsContext.Provider>);
    for (const message of [PRIVACY_NOT_READY_MESSAGE, PRIVACY_FAILED_MESSAGE]) {
      await fireEvent.press(screen.getByTestId('policy-link'));
      await act(() => flush());
      expect(notify).toHaveBeenLastCalledWith('error', message);
    }
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

async function signedIn(kind: 'guest' | 'member', handlers: Record<string, FakeHandler>, user = makeUser({ kind, provider: kind === 'guest' ? null : 'google' })) {
  const h = makeServices({ 'GET /api/auth/me': { body: { user } }, ...handlers }, { token: { kind, value: 'T' } });
  h.services.startSync();
  await h.services.session.load();
  await flush();
  const actions = createDeletionActions({ services: h.services, local: h.local, randomBytes });
  return { ...h, actions };
}

describe('delete account screen (ST-2 · ST-4 · ST-5)', () => {
  const ok = { 'POST /api/account/deletion': { body: { deletionDueAt: DUE } } };
  const mount = async (h: Awaited<ReturnType<typeof signedIn>>, apple: AppleAdapter | null = null) =>
    renderWithSafeArea(<DeleteAccountScreen services={h.services} actions={h.actions} apple={apple} crypto={crypto} onBack={jest.fn()} />);

  it('says what is deleted, what is kept and the 7-day wait; guest gets the "do not uninstall" warning', async () => {
    const h = await signedIn('guest', ok);
    await mount(h);
    expect(screen.getByText('บัญชี guest')).toBeTruthy();
    expect(screen.getByText('ลบบัญชีแล้วยังเปลี่ยนใจได้ใน 7 วัน')).toBeTruthy();
    expect(screen.getByTestId('delete-removed')).toHaveTextContent(/รหัสที่ผูก guest กับเครื่องนี้/);
    expect(screen.getByTestId('delete-kept')).toHaveTextContent(/เก็บต่อโดยตัดชื่อและตัวตนออก/);
    expect(screen.getByTestId('delete-guest-warning')).toBeTruthy();
  });

  it('asks twice; success → pending state, token gone, device secret kept', async () => {
    const h = await signedIn('guest', ok);
    await h.local.setItem(GUEST_DEVICE_SECRET_KEY, 'a'.repeat(64));
    await mount(h);
    await fireEvent.press(screen.getByTestId('delete-account'));
    expect(h.server.callsTo('POST', '/api/account/deletion')).toHaveLength(0);
    expect(screen.getByText(/ถูกลบถาวรในวันที่/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('delete-dialog-confirm'));
    await act(() => flush());
    expect(h.server.callsTo('POST', '/api/account/deletion')[0].body).toEqual({ confirm: true });
    expect(h.services.deletion.get()).toEqual({ status: 'pending', deletionDueAt: DUE, cancelToken: null, guest: true, userId: 1 });
    expect(h.services.session.getToken()).toBeNull();
    expect(await h.local.getItem(GUEST_TOKEN_KEY)).toBeNull();
    expect(await h.local.getItem(GUEST_DEVICE_SECRET_KEY)).toBe('a'.repeat(64));
  });

  it('the remembered room is forgotten with the request (no rejoin into a dead account)', async () => {
    const h = await signedIn('member', ok);
    await h.services.roomSession.save({ code: 'AB12C', nickname: 'สมชาย', rejoinToken: 'RT-1' });
    expect(await h.services.roomSession.load()).not.toBeNull();
    await h.actions.request();
    expect(await h.services.roomSession.load()).toBeNull();
  });

  it('a failed request says the account is not deleted and keeps the session', async () => {
    const h = await signedIn('member', { 'POST /api/account/deletion': 'network-error' });
    await mount(h);
    expect(screen.queryByTestId('delete-guest-warning')).toBeNull();
    await fireEvent.press(screen.getByTestId('delete-account'));
    await fireEvent.press(screen.getByTestId('delete-dialog-confirm'));
    await act(() => flush());
    expect(screen.getByTestId('delete-error')).toHaveTextContent(DELETE_FAILED);
    expect(screen.getByText('ลองใหม่')).toBeTruthy();
    expect(h.services.session.getToken()).toBe('T');
    expect(h.services.deletion.get()).toBeNull();
  });

  describe('Apple account', () => {
    const user = makeUser({ kind: 'member', provider: 'apple' });
    const press = async () => {
      await fireEvent.press(screen.getByTestId('delete-account'));
      await fireEvent.press(screen.getByTestId('delete-dialog-confirm'));
      await act(() => flush());
    };

    it("re-authenticates with Apple and sends Apple's authorization code", async () => {
      const h = await signedIn('member', ok, user);
      const signIn = jest.fn(async () => ({ identityToken: 'ID', fullName: null, authorizationCode: 'CODE-1' }));
      await mount(h, appleWith(signIn));
      expect(screen.getByText('เข้าสู่ระบบด้วย Apple')).toBeTruthy();
      await press();
      expect(signIn).toHaveBeenCalledTimes(1);
      expect(h.server.callsTo('POST', '/api/account/deletion')[0].body).toEqual({ confirm: true, appleAuthorizationCode: 'CODE-1' });
    });

    it('closing the Apple sheet sends nothing and says the account is not deleted', async () => {
      const h = await signedIn('member', ok, user);
      const notify = jest.fn();
      const { GameActionsContext } = jest.requireActual('../src/game/gameContexts');
      await renderWithSafeArea(
        <GameActionsContext.Provider value={{ notify }}>
          <DeleteAccountScreen services={h.services} actions={h.actions} apple={appleWith(async () => null)} crypto={crypto} onBack={jest.fn()} />
        </GameActionsContext.Provider>,
      );
      await press();
      expect(notify).toHaveBeenCalledWith('info', APPLE_CANCELLED);
      expect(h.server.callsTo('POST', '/api/account/deletion')).toHaveLength(0);
    });

    it('an Apple failure is reported and nothing is sent', async () => {
      const h = await signedIn('member', ok, user);
      await mount(h, appleWith(async () => Promise.reject(new Error('apple down'))));
      await press();
      expect(screen.getByTestId('delete-error')).toHaveTextContent(APPLE_FAILED);
      expect(h.server.callsTo('POST', '/api/account/deletion')).toHaveLength(0);
    });

    it('APPLE_REAUTH_REQUIRED from the server → asks Apple then sends again', async () => {
      let calls = 0;
      const h = await signedIn('member', {
        'POST /api/account/deletion': () => (++calls === 1 ? { status: 400, body: { error: 'ยืนยันกับ Apple ก่อน', code: 'APPLE_REAUTH_REQUIRED' } } : { body: { deletionDueAt: DUE } }),
      });
      const signIn = jest.fn(async () => ({ identityToken: 'ID', fullName: null, authorizationCode: 'CODE-2' }));
      await mount(h, appleWith(signIn));
      await press();
      expect(signIn).toHaveBeenCalledTimes(1);
      expect(h.server.callsTo('POST', '/api/account/deletion')[1].body).toEqual({ confirm: true, appleAuthorizationCode: 'CODE-2' });
      expect(h.services.deletion.get()).toMatchObject({ status: 'pending' });
    });
  });
});

describe('signing in to an account that is waiting for deletion (DL-3)', () => {
  it('guest sign-in → pending state with the cancel token, no error, no session', async () => {
    const h = makeServices({ 'POST /api/auth/guest': PENDING_REPLY });
    await h.services.session.load();
    const login = createLoginActions({ services: h.services, local: h.local, apple: null, google: { configured: false, getIdToken: async () => null }, crypto });
    await expect(login.guest()).resolves.toBeNull();
    expect(h.services.deletion.get()).toEqual({ status: 'pending', deletionDueAt: DUE, cancelToken: 'CT-1', guest: true });
    expect(h.services.session.getToken()).toBeNull();
  });

  it('other sign-in errors are still errors', async () => {
    const h = makeServices({ 'POST /api/auth/guest': { status: 403, body: { error: 'x', code: 'ACCOUNT_DISABLED' } } });
    const login = createLoginActions({ services: h.services, local: h.local, apple: null, google: { configured: false, getIdToken: async () => null }, crypto });
    await expect(login.guest()).rejects.toBeInstanceOf(ApiError);
    expect(h.services.deletion.get()).toBeNull();
  });
});

it('the 200 of a deletion carries a cancel token → a member can cancel at once, without signing in again', async () => {
  const h = await signedIn('member', {
    'POST /api/account/deletion': { body: { deletionDueAt: DUE, cancelToken: 'CT-200' } },
    'POST /api/account/deletion/cancel': { body: { token: 'T2', user: makeUser({ kind: 'member' }), guestMerge: 'none' } },
  });
  await h.actions.request();
  expect(h.services.deletion.get()).toEqual({ status: 'pending', deletionDueAt: DUE, cancelToken: 'CT-200', guest: false, userId: 1 });
  await expect(h.actions.cancel()).resolves.toBe('cancelled');
  expect(h.server.callsTo('POST', '/api/account/deletion/cancel')[0].body).toEqual({ cancelToken: 'CT-200' });
  expect(h.services.session.getToken()).toBe('T2');
  expect(h.services.deletion.get()).toBeNull();
});

describe('disabled account can still be deleted (DL-13)', () => {
  const DISABLED = (extra: Record<string, string>) => ({ status: 403, body: { error: 'บัญชีนี้ถูกปิดการใช้งาน', code: 'ACCOUNT_DISABLED', ...extra } });

  async function mount(handlers: Record<string, FakeHandler>, apple: AppleAdapter | null = null, method: 'guest' | 'apple' = 'guest') {
    const h = makeServices(handlers);
    await h.services.session.load();
    h.services.deletion.set({ status: 'disabled', deletionToken: 'DT-1', deletionDueAt: null, guest: method === 'guest', provider: method === 'guest' ? null : method });
    const actions = createDeletionActions({ services: h.services, local: h.local, randomBytes });
    function Disabled() {
      const { subscribe, get } = h.services.deletion;
      const account = useSyncExternalStore(subscribe, get, get);
      return account?.status === 'disabled' ? <AccountDisabledScreen account={account} services={h.services} actions={actions} apple={apple} crypto={crypto} /> : null;
    }
    await renderWithSafeArea(<Disabled />);
    return h;
  }
  const confirmDelete = async () => {
    await fireEvent.press(screen.getByTestId('disabled-delete'));
    await fireEvent.press(screen.getByTestId('delete-account'));
    await fireEvent.press(screen.getByTestId('delete-dialog-confirm'));
    await act(() => flush());
  };

  it('sign-in answered with a deletion token → the disabled state, not an error on the login screen', async () => {
    const h = makeServices({ 'POST /api/auth/guest': DISABLED({ deletionToken: 'DT-1' }) });
    await h.services.session.load();
    const login = createLoginActions({ services: h.services, local: h.local, apple: null, google: { configured: false, getIdToken: async () => null }, crypto });
    await expect(login.guest()).resolves.toBeNull();
    expect(h.services.deletion.get()).toEqual({ status: 'disabled', deletionToken: 'DT-1', deletionDueAt: null, guest: true, provider: null });
    expect(entryGate({ sessionLoaded: true, age: 'adult', deletion: h.services.deletion.get(), session: null, user: { status: 'idle', user: null, error: null } })).toBe('deletion-pending');
  });

  it('the form says it cannot be cancelled and sends the deletion token instead of a session token', async () => {
    const h = await mount({ 'POST /api/account/deletion': { body: { deletionDueAt: DUE, cancelToken: 'ignored' } } });
    expect(screen.getByTestId('disabled-detail')).toHaveTextContent(/จะยกเลิกเองไม่ได้/);
    await fireEvent.press(screen.getByTestId('disabled-delete'));
    expect(screen.getByText('ลบบัญชีที่ถูกปิด')).toBeTruthy();
    expect(screen.queryByText(/ยังเปลี่ยนใจได้/)).toBeNull();
    expect(screen.queryByText(/ครบกำหนดแล้วบัญชีใช้ไม่ได้ทันที/)).toBeNull();
    expect(screen.queryByTestId('delete-guest-warning')).toBeNull();
    await fireEvent.press(screen.getByTestId('delete-account'));
    expect(screen.getByText(/ถูกลบถาวรในวันที่ .*ยกเลิกเองไม่ได้/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('delete-dialog-confirm'));
    await act(() => flush());
    const [call] = h.server.callsTo('POST', '/api/account/deletion');
    expect(call.body).toEqual({ confirm: true, deletionToken: 'DT-1' });
    expect(screen.getByTestId('disabled-detail')).toHaveTextContent(`ส่งคำขอลบบัญชีแล้ว จะลบถาวรในวันที่ ${formatDueAt(DUE)} · ยกเลิกเองไม่ได้`);
    expect(screen.queryByTestId('disabled-delete')).toBeNull();
    await fireEvent.press(screen.getByTestId('disabled-to-login'));
    expect(h.services.deletion.get()).toBeNull();
  });

  it('an expired deletion token says to sign in again, and the account is not deleted', async () => {
    await mount({ 'POST /api/account/deletion': { status: 401, body: { error: 'หมดอายุ' } } });
    await confirmDelete();
    expect(screen.getByTestId('disabled-detail')).toHaveTextContent(/หมดเวลายืนยันตัวตน บัญชียังไม่ถูกลบ/);
    expect(screen.queryByTestId('disabled-delete')).toBeNull();
  });

  it('an Apple account still re-authenticates with Apple first', async () => {
    const signIn = jest.fn(async () => ({ identityToken: 'ID', fullName: null, authorizationCode: 'CODE-9' }));
    const h = await mount({ 'POST /api/account/deletion': { body: { deletionDueAt: DUE } } }, appleWith(signIn), 'apple');
    await confirmDelete();
    expect(h.server.callsTo('POST', '/api/account/deletion')[0].body).toEqual({ confirm: true, appleAuthorizationCode: 'CODE-9', deletionToken: 'DT-1' });
  });
});

describe('pending deletion screen (ST-12 · ST-20 · DL-7)', () => {
  const login = { token: 'T2', user: makeUser({ kind: 'member' }), guestMerge: 'none' };

  async function mount(pending: { guest: boolean; cancelToken: string | null; userId?: number }, handlers: Record<string, FakeHandler>) {
    const h = makeServices(handlers);
    await h.services.session.load();
    h.services.deletion.set({ status: 'pending', deletionDueAt: DUE, ...pending });
    const actions = createDeletionActions({ services: h.services, local: h.local, randomBytes });
    const notify = jest.fn();
    const { GameActionsContext } = jest.requireActual('../src/game/gameContexts');
    const view = (status: ReturnType<typeof h.services.deletion.get>) => (
      <GameActionsContext.Provider value={{ notify }}>
        <DeletionPendingScreen pending={status as Extract<typeof status, { status: 'pending' | 'gone' }>} actions={actions} apiBaseUrl="https://api.test" />
      </GameActionsContext.Provider>
    );
    await renderWithSafeArea(view(h.services.deletion.get()));
    return { ...h, notify };
  }
  const press = async (id: string) => {
    await fireEvent.press(screen.getByTestId(id));
    await act(() => flush());
  };

  it('dates: "3 ม.ค. 2570 · 21:30 น." and days left rounded up, hours under a day', () => {
    expect(formatDueAt(DUE)).toBe('3 ม.ค. 2570 · 21:30 น.');
    const due = new Date(DUE).getTime();
    expect(timeLeft(DUE, due - 6 * 864e5 - 1000)).toEqual({ value: 7, unit: 'วัน' });
    expect(timeLeft(DUE, due - 5 * 36e5)).toEqual({ value: 5, unit: 'ชั่วโมง' });
    expect(timeLeft(DUE, due + 1000)).toEqual({ value: 1, unit: 'ชั่วโมง' });
  });

  it('member: cancel with the token from sign-in → back in the app', async () => {
    const h = await mount({ guest: false, cancelToken: 'CT-1' }, { 'POST /api/account/deletion/cancel': { body: login } });
    expect(screen.getByText('บัญชีของคุณกำลังรอลบ')).toBeTruthy();
    expect(screen.getByTestId('deletion-due')).toHaveTextContent('วันที่ 3 ม.ค. 2570 · 21:30 น.');
    expect(screen.queryByTestId('deletion-guest-warning')).toBeNull();
    await press('deletion-cancel');
    const call = h.server.callsTo('POST', '/api/account/deletion/cancel')[0];
    expect(call.body).toEqual({ cancelToken: 'CT-1' });
    expect(call.headers.Authorization).toBeUndefined();
    expect(h.services.session.getToken()).toBe('T2');
    expect(h.services.deletion.get()).toBeNull();
    expect(h.notify).toHaveBeenCalledWith('success', CANCEL_DONE);
  });

  it('guest right after asking for deletion (no token yet): signs in again with the same secret to get one', async () => {
    const h = await mount({ guest: true, cancelToken: null }, { 'POST /api/auth/guest': PENDING_REPLY, 'POST /api/account/deletion/cancel': { body: login } });
    expect(screen.getByTestId('deletion-guest-warning')).toBeTruthy();
    await press('deletion-cancel');
    expect(h.server.callsTo('POST', '/api/account/deletion/cancel')[0].body).toEqual({ cancelToken: 'CT-1' });
    expect(h.services.session.getToken()).toBe('T2');
  });

  it('member without a usable token is told to sign in again, which leaves to the login screen', async () => {
    const h = await mount({ guest: false, cancelToken: 'OLD' }, { 'POST /api/account/deletion/cancel': { status: 401, body: { error: 'หมดอายุ' } } });
    await press('deletion-cancel');
    expect(screen.getByTestId('deletion-expired')).toBeTruthy();
    expect(screen.queryByTestId('deletion-cancel')).toBeNull();
    await press('deletion-relogin');
    expect(h.services.deletion.get()).toBeNull();
  });

  // บัญชีเดิมถูกลบระหว่างเปิดจอค้างไว้: secret เดิมได้ guest ใหม่ — ห้ามบอกว่ายกเลิกสำเร็จ (review.md #151)
  it('guest whose account is already purged: signing in gives another account → "gone", no session, no success notice', async () => {
    const jwt = (sub: string) => `x.${btoa(JSON.stringify({ sub })).replace(/=+$/, '')}.y`;
    const h = await mount(
      { guest: true, cancelToken: jwt('124'), userId: 124 },
      { 'POST /api/account/deletion/cancel': { status: 401, body: { error: 'หมดอายุ' } }, 'POST /api/auth/guest': { body: { token: 'G-NEW', user: makeUser({ id: 125, kind: 'guest' }) } } },
    );
    await press('deletion-cancel');
    expect(h.services.deletion.get()).toMatchObject({ status: 'pending', cancelToken: null, userId: 124 }); // ใบที่หมดอายุถูกทิ้ง
    await press('deletion-relogin');
    expect(h.services.deletion.get()).toEqual({ status: 'gone' });
    expect(h.services.session.getToken()).toBeNull();
    expect(h.notify).not.toHaveBeenCalled();
    expect(h.server.callsTo('POST', '/api/account/deletion/cancel')).toHaveLength(1);
  });

  it('guest whose account is no longer pending: the same account signs in → cancelled', async () => {
    const h = await mount({ guest: true, cancelToken: null, userId: 124 }, { 'POST /api/auth/guest': { body: { token: 'G2', user: makeUser({ id: 124, kind: 'guest' }) } } });
    await press('deletion-cancel');
    expect(h.services.deletion.get()).toBeNull();
    expect(h.services.session.getToken()).toBe('G2');
    expect(h.notify).toHaveBeenCalledWith('success', CANCEL_DONE);
  });

  it('the account id comes from the cancel token of the sign-in answer', () => {
    const token = `x.${btoa(JSON.stringify({ sub: '124', tv: 3 })).replace(/=+$/, '')}.y`;
    expect(accountIdFromToken(token)).toBe(124);
    expect(pendingFromError(new ApiError(403, 'x', 'ACCOUNT_DELETION_PENDING', { deletionDueAt: DUE, cancelToken: token }), true)).toMatchObject({ userId: 124 });
    const part = (text: string) => `x.${btoa(text).replace(/=+$/, '')}.y`;
    const broken = ['CT-1', 'a.b.c', '', null, undefined, 42, '..', 'x.$$$.y', 'x.abcde.y', part('not json'), part('null'), part('[]'), part('{}'), part('{"sub":"abc"}'), part('{"sub":0}'), part('{"sub":1.5}')];
    for (const bad of broken) expect(accountIdFromToken(bad)).toBeUndefined();
  });

  it('a failed cancel keeps the account pending and offers to retry', async () => {
    const h = await mount({ guest: false, cancelToken: 'CT-1' }, { 'POST /api/account/deletion/cancel': 'network-error' });
    await press('deletion-cancel');
    expect(screen.getByTestId('deletion-error')).toHaveTextContent(CANCEL_FAILED);
    expect(h.services.deletion.get()).toMatchObject({ status: 'pending', cancelToken: 'CT-1' });
  });

  it('410 = already deleted', async () => {
    const h = await mount({ guest: false, cancelToken: 'CT-1' }, { 'POST /api/account/deletion/cancel': { status: 410, body: { error: 'ลบแล้ว', code: 'ACCOUNT_DELETED' } } });
    await press('deletion-cancel');
    expect(h.services.deletion.get()).toEqual({ status: 'gone' });
  });

  it('the "gone" screen only leads back to login', async () => {
    const leave = jest.fn();
    await renderWithSafeArea(<DeletionPendingScreen pending={{ status: 'gone' }} actions={{ leave, cancel: jest.fn(), startNewGuest: jest.fn() }} apiBaseUrl="https://api.test" />);
    expect(screen.getByTestId('deletion-gone')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('deletion-to-login'));
    expect(leave).toHaveBeenCalled();
  });

  it('member can sign out of the pending screen', async () => {
    const h = await mount({ guest: false, cancelToken: 'CT-1' }, {});
    expect(screen.getByText('ออกจากระบบ')).toBeTruthy();
    await press('deletion-leave');
    expect(h.services.deletion.get()).toBeNull();
  });

  it('guest "start a new guest" asks first, then uses a new secret — kept only if the server accepts it', async () => {
    const OLD = 'a'.repeat(64);
    let fail = true;
    const h = await mount({ guest: true, cancelToken: 'CT-1' }, { 'POST /api/auth/guest': () => (fail ? { status: 500, body: {} } : { body: { token: 'G2', user: makeUser({ kind: 'guest' }) } }) });
    await h.local.setItem(GUEST_DEVICE_SECRET_KEY, OLD);
    await press('deletion-leave');
    expect(screen.getByText('เริ่มเป็น guest ใหม่?')).toBeTruthy();
    expect(h.server.callsTo('POST', '/api/auth/guest')).toHaveLength(0);
    await press('new-guest-dialog-confirm');
    expect(screen.getByTestId('deletion-error')).toBeTruthy();
    expect(await h.local.getItem(GUEST_DEVICE_SECRET_KEY)).toBe(OLD);
    fail = false;
    await press('deletion-leave');
    await press('new-guest-dialog-confirm');
    const sent = h.server.callsTo('POST', '/api/auth/guest')[1].body?.deviceSecret;
    expect(sent).not.toBe(OLD);
    expect(await h.local.getItem(GUEST_DEVICE_SECRET_KEY)).toBe(sent);
    expect(h.services.session.getToken()).toBe('G2');
  });
});

describe('blocked players list (ST-16 · BL-2)', () => {
  const PEOPLE = [
    { userId: 7, publicName: 'guest101', avatar: { kind: 'letter', ref: null, frameCode: null } },
    { userId: 9, publicName: 'มานี', avatar: { kind: 'preset', ref: '🦊', frameCode: null } },
  ];
  async function mount(handlers: Record<string, FakeHandler>) {
    const h = await setupGame({ handlers });
    await renderGameScreen(h, <BlockedPlayersScreen services={h.services} onBack={jest.fn()} />);
    await act(() => flush());
    return h;
  }

  it('lists name and picture with a count; unblock is one tap and reports it', async () => {
    const h = await mount({ 'GET /api/blocks': { body: PEOPLE }, 'DELETE /api/blocks/7': { status: 204 } });
    expect(screen.getByText('guest101')).toBeTruthy();
    expect(screen.getAllByText('2 คน').length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByTestId('unblock-7'));
    await act(() => flush());
    expect(h.server.callsTo('DELETE', '/api/blocks/7')).toHaveLength(1);
    expect(screen.queryByTestId('blocked-7')).toBeNull();
    expect(screen.getByTestId('notice-text').props.children).toBe('ยกเลิกบล็อก guest101 แล้ว · ถ้าอยู่ห้องเดียวกันจะเห็นชื่อและคำใบ้ตามปกติ');
  });

  it('a failed unblock keeps the row', async () => {
    await mount({ 'GET /api/blocks': { body: PEOPLE }, 'DELETE /api/blocks/7': { status: 500, body: {} } });
    await fireEvent.press(screen.getByTestId('unblock-7'));
    await act(() => flush());
    expect(screen.getByTestId('blocked-7')).toBeTruthy();
    expect(screen.getByTestId('notice-text').props.children).toBe(UNBLOCK_FAILED);
  });

  it('empty', async () => {
    await mount({ 'GET /api/blocks': { body: [] } });
    expect(screen.getByTestId('blocked-empty')).toBeTruthy();
  });

  it('loading, then load failure with retry', async () => {
    let fail = true;
    let release: () => void = () => undefined;
    const h = await mount({ 'GET /api/blocks': () => new Promise((resolve) => (release = () => resolve(fail ? { status: 500, body: {} } : { body: PEOPLE }))) });
    expect(screen.getByTestId('blocked-loading')).toBeTruthy();
    await act(async () => {
      release();
      await flush();
    });
    expect(screen.getByTestId('blocked-error')).toHaveTextContent('โหลดรายชื่อไม่สำเร็จ');
    fail = false;
    await fireEvent.press(screen.getByTestId('blocked-retry'));
    await act(async () => {
      release();
      await flush();
    });
    expect(screen.getByText('มานี')).toBeTruthy();
    expect(h.server.callsTo('GET', '/api/blocks')).toHaveLength(2);
  });

  it("asks for the list with the signed-in account's token", async () => {
    const h = await mount({ 'GET /api/blocks': { body: [] } });
    expect(h.server.callsTo('GET', '/api/blocks')[0].headers.Authorization).toBe('Bearer T');
  });
});
