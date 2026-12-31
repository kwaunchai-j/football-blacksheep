import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import type { FrameOption } from '../src/api/profile';
import ProfileScreen from '../src/screens/ProfileScreen';
import { BETA_CONFIG, FULL_CONFIG, flush, makeServices, makeUser, renderWithSafeArea } from '../test-utils/harness';

const BETA_FRAME: FrameOption = { code: 'beta_tester', nameTh: 'Beta Tester', source: 'event', priceCoins: null, rankMin: null, rankMax: null, assetUrl: null, owned: true, ownedVia: 'event' };
const SHOP_FRAME: FrameOption = { code: 'ring_bronze', nameTh: 'ทองแดง', source: 'coin', priceCoins: 30, rankMin: null, rankMax: null, assetUrl: null, owned: false, ownedVia: null };
const RANK_FRAME: FrameOption = { code: 'rank_1_s', nameTh: 'อันดับ 1', source: 'rank', priceCoins: null, rankMin: 1, rankMax: 1, assetUrl: null, owned: false, ownedVia: null };

type Kind = 'member' | 'guest';

async function setup(kind: Kind, config: typeof BETA_CONFIG | typeof FULL_CONFIG, user = makeUser({ kind }), frames: FrameOption[] = [BETA_FRAME, SHOP_FRAME, RANK_FRAME]) {
  const h = makeServices(
    {
      'GET /api/app/config': { body: config },
      'GET /api/auth/me': { body: { user } },
      'GET /api/frames': { body: { frames: frames.map((f) => ({ code: f.code, nameTh: f.nameTh, assetUrl: f.assetUrl })) } },
      'GET /api/profile/options': { body: { presets: ['🦊', '⚽'], frames, user } },
    },
    { token: { kind, value: 'T' } },
  );
  h.services.startSync();
  await h.services.session.load();
  await flush();
  await renderWithSafeArea(<ProfileScreen services={h.services} />);
  await flush();
  return h;
}

describe('<ProfileScreen> — members (T-2003 · AV-1 · MA-12 · RM-17)', () => {
  it('beta: shows only publicName and how they signed in — no coins; the picker lists ONLY owned frames, with no prices or buy buttons', async () => {
    await setup('member', BETA_CONFIG, makeUser({ email: null, provider: 'apple' }));
    expect(screen.getByTestId('profile-name').props.children).toBe('สมชาย');
    expect(screen.getByTestId('profile-account-line').props.children).toBe('เข้าสู่ระบบด้วย Apple');
    expect(screen.queryByTestId('profile-coins')).toBeNull();
    expect(await screen.findByTestId('frame-beta_tester')).toBeTruthy();
    expect(screen.queryByTestId('frame-ring_bronze')).toBeNull(); // กรอบที่ต้องซื้อ
    expect(screen.queryByTestId('frame-rank_1_s')).toBeNull(); // กรอบรางวัลที่ยังไม่ได้
    const all = JSON.stringify(screen.toJSON());
    expect(all).not.toMatch(/ซื้อ|เหรียญ/);
  });

  it('shows the email when present, otherwise the provider line', async () => {
    await setup('member', BETA_CONFIG, makeUser({ email: 'me@example.test' }));
    expect(screen.getByTestId('profile-account-line').props.children).toBe('me@example.test');
  });

  it('letter is the first avatar choice and there is no "Google picture" option (AV-1 · AV-2)', async () => {
    await setup('member', BETA_CONFIG);
    await fireEvent.press(screen.getByTestId('profile-tab-avatar'));
    const tiles = screen.getAllByTestId(/^avatar-/);
    expect(tiles[0].props.testID).toBe('avatar-letter');
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/Google/);
  });

  it('choosing a preset / letter calls PUT /api/profile/avatar and shows the server user', async () => {
    const h = await setup('member', BETA_CONFIG);
    h.server.set('PUT /api/profile/avatar', { body: { user: makeUser({ avatar: { kind: 'preset', ref: '🦊', frameCode: null } }) } });
    await fireEvent.press(await screen.findByTestId('profile-tab-avatar'));
    await fireEvent.press(await screen.findByTestId('avatar-preset-🦊'));
    await waitFor(() => expect(h.server.callsTo('PUT', '/api/profile/avatar')).toHaveLength(1));
    expect(h.server.callsTo('PUT', '/api/profile/avatar')[0].body).toEqual({ kind: 'preset', ref: '🦊' });
    await waitFor(() => expect(h.services.user.get().user?.avatar?.ref).toBe('🦊'));
  });

  it('T-2804: opens on the frames tab, switches to pictures and back, and the tab state is announced', async () => {
    await setup('member', BETA_CONFIG);
    expect(screen.getByTestId('profile-tab-frame').props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.queryByTestId('avatar-letter')).toBeNull();
    await fireEvent.press(screen.getByTestId('profile-tab-avatar'));
    expect(screen.getByTestId('profile-tab-avatar').props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId('avatar-letter')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('profile-tab-frame'));
    expect(screen.getByTestId('frame-none')).toBeTruthy();
  });

  it('T-2804: has a labelled back button; while saving it says so and locks the choices', async () => {
    const h = await setup('member', BETA_CONFIG);
    expect(screen.getByTestId('profile-back').props.accessibilityLabel).toBe('กลับ');
    let release: (v: { body: unknown }) => void = () => undefined;
    h.server.set('PUT /api/profile/frame', () => new Promise<{ body: unknown }>((resolve) => (release = resolve)));
    await fireEvent.press(await screen.findByTestId('frame-beta_tester'));
    expect(await screen.findByTestId('profile-saving')).toBeTruthy();
    expect(screen.getByTestId('frame-none').props.accessibilityState).toMatchObject({ disabled: true });
    release({ body: { user: makeUser() } });
  });

  it('equips the beta frame, and pressing it again takes it off', async () => {
    const h = await setup('member', BETA_CONFIG);
    h.server.set('PUT /api/profile/frame', { body: { user: makeUser({ avatar: { kind: 'letter', ref: null, frameCode: 'beta_tester' } }) } });
    await fireEvent.press(await screen.findByTestId('frame-beta_tester'));
    await waitFor(() => expect(h.services.user.get().user?.avatar?.frameCode).toBe('beta_tester'));
    expect(h.server.callsTo('PUT', '/api/profile/frame')[0].body).toEqual({ code: 'beta_tester' });
    // เห็นกรอบ + ป้าย BETA บนอวาตาร์ตัวอย่างด้านบนด้วย
    expect(screen.getAllByText('BETA').length).toBeGreaterThan(0);

    h.server.set('PUT /api/profile/frame', { body: { user: makeUser() } });
    await fireEvent.press(screen.getByTestId('frame-beta_tester'));
    await waitFor(() => expect(h.services.user.get().user?.avatar?.frameCode).toBeNull());
    expect(h.server.callsTo('PUT', '/api/profile/frame')[1].body).toEqual({ code: null });
  });

  it('"no frame" tile takes the frame off', async () => {
    const h = await setup('member', BETA_CONFIG, makeUser({ avatar: { kind: 'letter', ref: null, frameCode: 'beta_tester' } }));
    h.server.set('PUT /api/profile/frame', { body: { user: makeUser() } });
    await fireEvent.press(await screen.findByTestId('frame-none'));
    await waitFor(() => expect(h.server.callsTo('PUT', '/api/profile/frame')[0]?.body).toEqual({ code: null }));
  });

  it('every frame choice has a text name and a selected state (not colour alone — UX-4)', async () => {
    await setup('member', BETA_CONFIG, makeUser({ avatar: { kind: 'letter', ref: null, frameCode: 'beta_tester' } }));
    const tile = await screen.findByTestId('frame-beta_tester');
    expect(tile.props.accessibilityLabel).toBe('Beta Tester');
    expect(tile.props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByText('✓ Beta Tester')).toBeTruthy();
  });

  it('with no frame yet, says how to get the beta frame (beta only)', async () => {
    await setup('member', BETA_CONFIG, makeUser(), []);
    expect((await screen.findByTestId('frame-empty')).props.children).toMatch(/Beta Tester/);
  });

  it('a server error while saving shows the message', async () => {
    const h = await setup('member', BETA_CONFIG);
    h.server.set('PUT /api/profile/frame', { status: 403, body: { error: 'คุณยังไม่มีกรอบนี้' } });
    await fireEvent.press(await screen.findByTestId('frame-beta_tester'));
    expect((await screen.findByTestId('profile-action-error')).props.children).toBe('คุณยังไม่มีกรอบนี้');
  });

  it('options failing to load shows a retry that works', async () => {
    const h = makeServices(
      { 'GET /api/app/config': { body: BETA_CONFIG }, 'GET /api/auth/me': { body: { user: makeUser() } }, 'GET /api/profile/options': 'network-error' },
      { token: { kind: 'member', value: 'T' } },
    );
    h.services.startSync();
    await h.services.session.load();
    await flush();
    await renderWithSafeArea(<ProfileScreen services={h.services} />);
    expect(await screen.findByTestId('profile-load-error')).toBeTruthy();
    h.server.set('GET /api/profile/options', { body: { presets: [], frames: [BETA_FRAME], user: makeUser() } });
    await fireEvent.press(screen.getByTestId('profile-retry'));
    expect(await screen.findByTestId('frame-beta_tester')).toBeTruthy();
  });
});

describe('<ProfileScreen> — release mode hiding (T-2707 · RM-8)', () => {
  it('full: coins are shown (economy on)', async () => {
    await setup('member', FULL_CONFIG);
    expect(screen.getByTestId('profile-coins').props.children.join('')).toBe('เหรียญ 7');
  });

  it('flipping the mode flips the screen with no rebuild: beta → full → beta', async () => {
    const h = await setup('member', BETA_CONFIG);
    expect(screen.queryByTestId('profile-coins')).toBeNull();
    h.server.set('GET /api/app/config', { body: FULL_CONFIG });
    await act(() => h.services.features.refresh());
    await waitFor(() => expect(screen.getByTestId('profile-coins')).toBeTruthy());
    h.server.set('GET /api/app/config', { body: BETA_CONFIG });
    await act(() => h.services.features.refresh());
    await waitFor(() => expect(screen.queryByTestId('profile-coins')).toBeNull());
  });

  it('when the config call fails the screen acts as beta (coins hidden)', async () => {
    const h = makeServices({ 'GET /api/app/config': { status: 500, body: {} }, 'GET /api/auth/me': { body: { user: makeUser() } }, 'GET /api/profile/options': { body: { presets: [], frames: [], user: makeUser() } } }, { token: { kind: 'member', value: 'T' } });
    h.services.startSync();
    await h.services.session.load();
    await flush();
    await renderWithSafeArea(<ProfileScreen services={h.services} />);
    await flush();
    expect(screen.queryByTestId('profile-coins')).toBeNull();
  });

  it('there is no season stats / rank section in beta (leaderboard · seasonStats off)', async () => {
    await setup('member', BETA_CONFIG);
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/อันดับ|ฤดูกาล|สถิติ/);
  });
});

describe('<ProfileScreen> — guests (GA-4 · RM-17)', () => {
  const guest = (frameCode: string | null) => makeUser({ kind: 'guest', publicName: 'guest12', email: null, provider: null, avatar: { kind: 'letter', ref: null, frameCode } });

  it('sees the beta frame the system put on them, and cannot change or remove it (no pickers at all)', async () => {
    const h = await setup('guest', BETA_CONFIG, guest('beta_tester'));
    expect(screen.getAllByText('BETA').length).toBeGreaterThan(0);
    expect(screen.queryByTestId('avatar-letter')).toBeNull();
    expect(screen.queryByTestId('frame-none')).toBeNull();
    expect(screen.queryByTestId('frame-beta_tester')).toBeNull();
    expect(screen.getByTestId('profile-guest-note')).toBeTruthy();
    expect(h.server.callsTo('GET', '/api/profile/options')).toHaveLength(0); // guest ไม่มีอะไรให้เลือก
  });

  it('a guest without a frame shows no frame', async () => {
    await setup('guest', BETA_CONFIG, guest(null));
    expect(screen.queryByText('BETA')).toBeNull();
  });

  it('beta: no upgrade button, no "sign up" nudge, no coin wording (guestUpgrade · economy off)', async () => {
    await setup('guest', BETA_CONFIG, guest('beta_tester'));
    expect(screen.queryByTestId('profile-guest-upgrade')).toBeNull();
    expect(screen.getByTestId('profile-account-line').props.children).toBe('บัญชี guest · ผูกกับเครื่องนี้');
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/สมัครสมาชิก|เหรียญ/);
  });

  it('full: shows the MA-14 guest line and the upgrade button (not wired yet — T-2006)', async () => {
    await setup('guest', FULL_CONFIG, guest(null));
    expect(screen.getByTestId('profile-account-line').props.children).toBe('บัญชี guest · ผูกกับเครื่องนี้ · ลบแอปแล้วเหรียญหาย');
    expect(screen.getByTestId('profile-guest-upgrade').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('never shows displayName / email for a guest (MA-14)', async () => {
    await setup('guest', BETA_CONFIG, guest(null));
    expect(screen.getByTestId('profile-name').props.children).toBe('guest12');
  });
});

describe('<ProfileScreen> — changing the name (pencil next to it)', () => {
  const guest = (publicName = 'guest12') => makeUser({ kind: 'guest', publicName, email: null, provider: null });
  const openForm = async (kind: Kind = 'guest', user = guest()) => {
    const h = await setup(kind, BETA_CONFIG, user);
    await fireEvent.press(screen.getByTestId('profile-rename'));
    return h;
  };

  it.each(['guest', 'member'] as const)('%s: the pencil opens the form with the current name; saving shows the new one and closes the form', async (kind) => {
    const before = kind === 'guest' ? guest() : makeUser();
    const h = await openForm(kind, before);
    expect(screen.getByTestId('rename-input').props.value).toBe(before.publicName);
    // เว็บ: ไม่ตั้ง position → แผ่นพื้นหลังทับตัวหนังสือที่พิมพ์
    expect(StyleSheet.flatten(screen.getByTestId('rename-input').props.style)).toMatchObject({ position: 'relative' });
    h.server.set('PUT /api/profile/name', { body: { user: { ...before, publicName: 'กองหน้า9' } } });
    await fireEvent.changeText(screen.getByTestId('rename-input'), ' กองหน้า9 ');
    await fireEvent.press(screen.getByTestId('rename-save'));
    await waitFor(() => expect(screen.getByTestId('profile-name').props.children).toBe('กองหน้า9'));
    expect(h.server.callsTo('PUT', '/api/profile/name')[0].body).toEqual({ name: 'กองหน้า9' });
    expect(screen.queryByTestId('rename-form')).toBeNull();
    expect(screen.getByTestId('profile-rename').props.accessibilityLabel).toBe('แก้ไขชื่อ');
  });

  it('save is off until the name differs, and cancel keeps the old name', async () => {
    const h = await openForm();
    expect(screen.getByTestId('rename-save').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByTestId('rename-input'), 'อีกชื่อ');
    expect(screen.getByTestId('rename-save').props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(screen.getByTestId('rename-cancel'));
    expect(screen.queryByTestId('rename-form')).toBeNull();
    expect(screen.getByTestId('profile-name').props.children).toBe('guest12');
    expect(h.server.callsTo('PUT', '/api/profile/name')).toHaveLength(0);
  });

  it('a wrong format is caught here; a taken name shows the server message, keeps the form and what was typed', async () => {
    const h = await openForm();
    await fireEvent.changeText(screen.getByTestId('rename-input'), 'a b');
    await fireEvent.press(screen.getByTestId('rename-save'));
    expect((await screen.findByTestId('rename-error')).props.children).toMatch(/3–20|ช่องว่าง/);
    expect(h.server.callsTo('PUT', '/api/profile/name')).toHaveLength(0);
    h.server.set('PUT /api/profile/name', { status: 409, body: { error: 'ชื่อนี้มีคนใช้แล้ว กรุณาเลือกชื่ออื่น' } });
    await fireEvent.changeText(screen.getByTestId('rename-input'), 'ซ้ำ555');
    await fireEvent.press(screen.getByTestId('rename-save'));
    expect((await screen.findByTestId('rename-error')).props.children).toBe('ชื่อนี้มีคนใช้แล้ว กรุณาเลือกชื่ออื่น');
    expect(screen.getByTestId('rename-input').props.value).toBe('ซ้ำ555');
    expect(screen.getByTestId('profile-name').props.children).toBe('guest12');
  });

  it('full (rename needs a card): no pencil', async () => {
    await setup('member', FULL_CONFIG);
    expect(screen.queryByTestId('profile-rename')).toBeNull();
  });
});
