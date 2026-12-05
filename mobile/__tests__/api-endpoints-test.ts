import { fetchAppConfig } from '../src/api/appConfig';
import { loginAsGuest } from '../src/api/auth';
import { fetchFrameCatalog, fetchProfileOptions, setAvatar, setFrame, setPublicName } from '../src/api/profile';
import { createFakeServer } from '../test-utils/harness';
import { createApiClient } from '../src/api/client';

function api(handlers: Parameters<typeof createFakeServer>[0], token: string | null = 'T') {
  const server = createFakeServer(handlers);
  return { server, client: createApiClient({ baseUrl: 'https://api.test', getToken: () => token, fetchImpl: server.fetchImpl as unknown as typeof fetch }) };
}

describe('endpoint helpers use the contract paths and bodies', () => {
  it('POST /api/auth/guest { deviceSecret } with no Bearer (GA-2 · MA-11)', async () => {
    const { client, server } = api({ 'POST /api/auth/guest': { body: { token: 'g', user: {} } } });
    await loginAsGuest(client, 'abc');
    expect(server.calls[0]).toMatchObject({ method: 'POST', path: '/api/auth/guest', body: { deviceSecret: 'abc' } });
    expect(server.calls[0].headers.Authorization).toBeUndefined();
  });

  it('GET /api/app/config carries the Bearer token (RM-8 · MA-11)', async () => {
    const { client, server } = api({ 'GET /api/app/config': { body: {} } });
    await fetchAppConfig(client);
    expect(server.calls[0]).toMatchObject({ method: 'GET', path: '/api/app/config' });
    expect(server.calls[0].headers.Authorization).toBe('Bearer T');
  });

  it('profile endpoints', async () => {
    const { client, server } = api({
      'GET /api/profile/options': { body: { presets: [], frames: [], user: {} } },
      'PUT /api/profile/name': { body: { user: {} } },
      'PUT /api/profile/avatar': { body: { user: {} } },
      'PUT /api/profile/frame': { body: { user: {} } },
      'GET /api/frames': { body: { frames: [] } },
    });
    await fetchProfileOptions(client);
    await setPublicName(client, 'นักเตะ');
    await setAvatar(client, { kind: 'letter' });
    await setAvatar(client, { kind: 'preset', ref: '🦊' });
    await setFrame(client, 'beta_tester');
    await setFrame(client, null);
    await fetchFrameCatalog(client);
    expect(server.calls.map((c) => [c.method, c.path, c.body])).toEqual([
      ['GET', '/api/profile/options', undefined],
      ['PUT', '/api/profile/name', { name: 'นักเตะ' }],
      ['PUT', '/api/profile/avatar', { kind: 'letter' }],
      ['PUT', '/api/profile/avatar', { kind: 'preset', ref: '🦊' }],
      ['PUT', '/api/profile/frame', { code: 'beta_tester' }],
      ['PUT', '/api/profile/frame', { code: null }],
      ['GET', '/api/frames', undefined],
    ]);
  });
});
