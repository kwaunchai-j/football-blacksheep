import { flush, makeServices } from '../test-utils/harness';

describe('frame catalog (MA-12 · T-2716/T-2717)', () => {
  it('loads code → assetUrl once a token exists; null when the frame has no picture yet', async () => {
    const { services, server } = makeServices(
      { 'GET /api/frames': { body: { frames: [{ code: 'beta_tester', nameTh: 'Beta Tester', assetUrl: null }, { code: 'aura_gold', nameTh: 'x', assetUrl: 'https://cdn.example.test/a.png' }] } } },
      { token: { kind: 'guest', value: 'T' } },
    );
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(services.frames.get().get('beta_tester')).toBeNull();
    expect(services.frames.get().get('aura_gold')).toBe('https://cdn.example.test/a.png');
    expect(server.callsTo('GET', '/api/frames')[0].headers.Authorization).toBe('Bearer T'); // guest ก็เรียกได้ (MA-11)
    stop();
  });

  it('a failed load leaves it empty — frames are then drawn from code, nothing breaks', async () => {
    const { services } = makeServices({ 'GET /api/frames': 'network-error' }, { token: { kind: 'guest', value: 'T' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(services.frames.get().size).toBe(0);
    stop();
  });

  it('logout empties it', async () => {
    const { services } = makeServices({ 'GET /api/frames': { body: { frames: [{ code: 'a', nameTh: 'a', assetUrl: 'u' }] } } }, { token: { kind: 'member', value: 'T' } });
    const stop = services.startSync();
    await services.session.load();
    await flush();
    expect(services.frames.get().size).toBe(1);
    await services.session.clear();
    expect(services.frames.get().size).toBe(0);
    stop();
  });
});
