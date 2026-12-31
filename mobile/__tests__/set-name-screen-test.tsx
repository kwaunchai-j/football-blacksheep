import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import SetNameScreen from '../src/screens/SetNameScreen';
import { BETA_CONFIG, FULL_CONFIG, flush, makeServices, makeUser, renderWithSafeArea } from '../test-utils/harness';

async function setup(config: typeof BETA_CONFIG | typeof FULL_CONFIG, extra: Parameters<typeof makeServices>[0] = {}) {
  const h = makeServices({ 'GET /api/app/config': { body: config }, 'GET /api/auth/me': { body: { user: makeUser({ needsName: true }) } }, ...extra }, { token: { kind: 'member', value: 'T' } });
  h.services.startSync();
  await h.services.session.load();
  await flush();
  await renderWithSafeArea(<SetNameScreen services={h.services} />);
  return h;
}

describe('<SetNameScreen> (T-2002 · PN-7 · PN-11)', () => {
  it('beta: tells the member the name can be changed later on the profile screen', async () => {
    await setup(BETA_CONFIG);
    expect(screen.getByTestId('set-name-change-later').props.children).toMatch(/เปลี่ยนทีหลังได้ที่หน้าโปรไฟล์/);
  });

  it('full (rename cards purchasable): no "change it later" line — read from features, not hard-coded', async () => {
    await setup(FULL_CONFIG);
    expect(screen.queryByTestId('set-name-change-later')).toBeNull();
  });

  it('before any answer from the server the notice is shown (fallback = beta)', async () => {
    const h = makeServices({ 'GET /api/app/config': { status: 500, body: {} } }, { token: { kind: 'member', value: 'T' } });
    await renderWithSafeArea(<SetNameScreen services={h.services} />);
    expect(screen.getByTestId('set-name-change-later')).toBeTruthy();
  });

  it('has no way to skip: only "confirm" and "sign out"', async () => {
    await setup(BETA_CONFIG);
    expect(screen.queryByText(/ข้าม/)).toBeNull();
    expect(screen.getByTestId('set-name-submit')).toBeTruthy();
    expect(screen.getByTestId('set-name-signout')).toBeTruthy();
  });

  it('counts code points like the server: "น้ำ" is 3 and is accepted; the counter shows it', async () => {
    const h = await setup(BETA_CONFIG, { 'PUT /api/profile/name': { body: { user: makeUser({ publicName: 'น้ำ', needsName: false }) } } });
    await fireEvent.changeText(screen.getByTestId('set-name-input'), 'น้ำ');
    expect(screen.getByTestId('set-name-counter').props.children.join('')).toContain('3/20');
    await fireEvent.press(screen.getByTestId('set-name-submit'));
    await waitFor(() => expect(h.server.callsTo('PUT', '/api/profile/name')).toHaveLength(1));
    expect(h.server.callsTo('PUT', '/api/profile/name')[0].body).toEqual({ name: 'น้ำ' });
  });

  it.each([
    ['too short', 'ab', /3–20/],
    ['too long', 'a'.repeat(21), /3–20/],
    ['a space', 'ab cd', /ช่องว่าง/],
    ['a symbol', 'ab-cd', /ตัวอักษร/],
    ['guest<number>', 'guest42', /guest/],
  ])('rejects %s locally without calling the server', async (_label, input, message) => {
    const h = await setup(BETA_CONFIG);
    await fireEvent.changeText(screen.getByTestId('set-name-input'), input);
    await fireEvent.press(screen.getByTestId('set-name-submit'));
    expect((await screen.findByTestId('set-name-error')).props.children).toMatch(message);
    expect(h.server.callsTo('PUT', '/api/profile/name')).toHaveLength(0);
  });

  it('success hands the server user to the store — needsName false lets the layout through', async () => {
    const h = await setup(BETA_CONFIG, { 'PUT /api/profile/name': { body: { user: makeUser({ publicName: 'นักเตะ', needsName: false }) } } });
    await fireEvent.changeText(screen.getByTestId('set-name-input'), '  นักเตะ  ');
    await fireEvent.press(screen.getByTestId('set-name-submit'));
    await waitFor(() => expect(h.services.user.get().user?.needsName).toBe(false));
    expect(h.server.callsTo('PUT', '/api/profile/name')[0].body).toEqual({ name: 'นักเตะ' }); // ตัดช่องว่างหัวท้าย
  });

  it('shows the server message for a duplicate (409) and lets the member retry', async () => {
    const h = await setup(BETA_CONFIG, { 'PUT /api/profile/name': { status: 409, body: { error: 'ชื่อนี้มีคนใช้แล้ว' } } });
    await fireEvent.changeText(screen.getByTestId('set-name-input'), 'ซ้ำ555');
    await fireEvent.press(screen.getByTestId('set-name-submit'));
    expect((await screen.findByTestId('set-name-error')).props.children).toBe('ชื่อนี้มีคนใช้แล้ว');
    expect(h.services.user.get().user?.needsName).toBe(true);
    await fireEvent.changeText(screen.getByTestId('set-name-input'), 'ซ้ำ556');
    expect(screen.queryByTestId('set-name-error')).toBeNull();
  });

  it('the submit button is off until something is typed', async () => {
    await setup(BETA_CONFIG);
    expect(screen.getByTestId('set-name-submit').props.accessibilityState).toMatchObject({ disabled: true });
  });
});
