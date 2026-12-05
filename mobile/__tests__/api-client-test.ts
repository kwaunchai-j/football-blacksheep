import { ApiError, createApiClient, NETWORK_ERROR_MESSAGE } from '../src/api/client';
import { fetchAppleNonce, fetchMe, loginWithApple, loginWithGoogle } from '../src/api/auth';

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new Error('no body');
      return body;
    },
  } as unknown as Response;
}

function setup(token: string | null, response: Response | Error = jsonResponse(200, { ok: true })) {
  const fetchImpl = jest.fn(async () => {
    if (response instanceof Error) throw response;
    return response;
  });
  const onUnauthorized = jest.fn();
  const api = createApiClient({
    baseUrl: 'https://api.example.test/',
    getToken: () => token,
    onUnauthorized,
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
  const lastCall = () => {
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    return { url, init };
  };
  return { api, fetchImpl, onUnauthorized, lastCall };
}

// TP-1204 ข้อ 1: ทุกคำขอ HTTP แนบ Authorization: Bearer
describe('api client — Bearer header', () => {
  it.each(['get', 'post', 'put', 'delete'] as const)('attaches the Bearer token on %s', async (method) => {
    const { api, lastCall } = setup('tok-1');
    await (method === 'get' || method === 'delete' ? api[method]('/api/wallet') : api[method]('/api/wallet', { a: 1 }));
    const { url, init } = lastCall();
    expect(url).toBe('https://api.example.test/api/wallet'); // base URL ตัด / ท้าย
    expect(init.headers.Authorization).toBe('Bearer tok-1');
    expect(init.method).toBe(method.toUpperCase());
    expect(init).not.toHaveProperty('credentials'); // ไม่มี cookie แล้ว (MA-4)
  });

  it('sends JSON bodies with Content-Type and passes extra headers (Idempotency-Key)', async () => {
    const { api, lastCall } = setup('tok-1');
    await api.post('/api/items/x/purchase', undefined, { headers: { 'Idempotency-Key': 'k1' } });
    const { init } = lastCall();
    expect(init.headers['Idempotency-Key']).toBe('k1');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.body).toBe('{}');
  });

  it('does not call the server when a token is required but missing', async () => {
    const { api, fetchImpl, onUnauthorized } = setup(null);
    await expect(api.get('/api/wallet')).rejects.toMatchObject({ status: 401 });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('omits Authorization when auth:false even if a token is held (login endpoints)', async () => {
    const { api, lastCall } = setup('tok-1');
    await api.post('/api/auth/google', { idToken: 'x' }, { auth: false });
    expect(lastCall().init.headers).not.toHaveProperty('Authorization');
  });
});

// 401 / token_version revocation (MA-4 · MA-16)
describe('api client — 401 handling', () => {
  it('reports the rejected token and throws ApiError with the server message', async () => {
    const { api, onUnauthorized } = setup('tok-old', jsonResponse(401, { error: 'กรุณาเข้าสู่ระบบก่อน' }));
    await expect(api.get('/api/auth/me')).rejects.toEqual(expect.objectContaining({ status: 401, message: 'กรุณาเข้าสู่ระบบก่อน' }));
    expect(onUnauthorized).toHaveBeenCalledWith('tok-old');
  });

  it('does not treat a 401 from a no-Bearer login endpoint as session loss', async () => {
    const { api, onUnauthorized } = setup('guest-tok', jsonResponse(401, { error: 'เริ่มเข้าสู่ระบบใหม่อีกครั้ง' }));
    await expect(api.post('/api/auth/apple', {}, { auth: false })).rejects.toBeInstanceOf(ApiError);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it.each([403, 409, 500])('does not report %s as unauthorized', async (status) => {
    const { api, onUnauthorized } = setup('tok', jsonResponse(status, { error: 'x' }));
    await expect(api.get('/api/x')).rejects.toMatchObject({ status });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('falls back to a generic message when the error body is not JSON', async () => {
    const { api } = setup('tok', jsonResponse(500, undefined));
    await expect(api.get('/api/x')).rejects.toMatchObject({ status: 500, message: 'เกิดข้อผิดพลาด' });
  });

  it('maps a network failure to ApiError(0)', async () => {
    const { api, onUnauthorized } = setup('tok', new TypeError('Network request failed'));
    await expect(api.get('/api/x')).rejects.toMatchObject({ status: 0, message: NETWORK_ERROR_MESSAGE });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe('auth endpoint helpers (MA-4 · MA-8 · MA-14)', () => {
  it('fetchMe calls GET /api/auth/me with Bearer', async () => {
    const { api, lastCall } = setup('t', jsonResponse(200, { user: { id: 1 } }));
    await expect(fetchMe(api)).resolves.toEqual({ user: { id: 1 } });
    expect(lastCall().url).toBe('https://api.example.test/api/auth/me');
    expect(lastCall().init.headers.Authorization).toBe('Bearer t');
  });

  it('Apple flow: nonce first, no Bearer, null fields stripped from the login body', async () => {
    const nonce = setup('guest', jsonResponse(200, { nonce: 'v1.x', expiresInSeconds: 300 }));
    await fetchAppleNonce(nonce.api);
    expect(nonce.lastCall().url).toBe('https://api.example.test/api/auth/apple/nonce');
    expect(nonce.lastCall().init.headers).not.toHaveProperty('Authorization');

    const login = setup('guest', jsonResponse(200, { token: 't', user: {} }));
    await loginWithApple(login.api, { identityToken: 'jwt', rawNonce: 'raw', fullName: null, guestToken: 'guest' });
    expect(JSON.parse(login.lastCall().init.body as string)).toEqual({ identityToken: 'jwt', rawNonce: 'raw', guestToken: 'guest' });
    expect(login.lastCall().init.headers).not.toHaveProperty('Authorization');
  });

  it('Google login posts the idToken without Bearer', async () => {
    const { api, lastCall } = setup('guest', jsonResponse(200, { token: 't', user: {} }));
    await loginWithGoogle(api, { idToken: 'id', guestToken: null });
    expect(lastCall().url).toBe('https://api.example.test/api/auth/google');
    expect(JSON.parse(lastCall().init.body as string)).toEqual({ idToken: 'id' });
    expect(lastCall().init.headers).not.toHaveProperty('Authorization');
  });
});
