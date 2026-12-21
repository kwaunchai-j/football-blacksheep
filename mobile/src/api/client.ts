// HTTP client ของแอป (T-1204 · design MA-4 · MA-11) — ส่ง `Authorization: Bearer <token>` ทุกคำขอที่ต้องมี token
// ไม่มี cookie (credentials) อีกแล้ว · base URL มาจาก src/config/env.ts ที่เดียว (ส่งเข้ามาตอนประกอบใน services.ts)
//
// 401 ที่ส่ง token ไปแล้ว = server บอกว่า token นี้ใช้ไม่ได้ (หมดอายุ · token_version เก่าหลัง logout/ปิดบัญชี/รวมบัญชี MA-16)
// → เรียก onUnauthorized(tokenที่ส่งไป) ให้ชั้น session ทิ้ง token แล้วพาไปหน้า login · server ตอบ 401 ข้อความเดียวกันทุกกรณี
// เส้นที่เป็น "ทางได้ token" (login) ต้องเรียกด้วย `auth: false` — ไม่แนบ Bearer และ 401 ของมัน (id token ผิด/nonce ผิด) ไม่แตะ session

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export const NETWORK_ERROR_MESSAGE = 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่';
const FALLBACK_ERROR_MESSAGE = 'เกิดข้อผิดพลาด';
const SIGN_IN_FIRST_MESSAGE = 'กรุณาเข้าสู่ระบบก่อน';

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  body?: unknown;
  headers?: Record<string, string>;
  /** false = เส้นที่ไม่ต้องมี Bearer (login/nonce/health/leaderboard) · ค่าตั้งต้น true */
  auth?: boolean;
  signal?: AbortSignal;
};

export type ApiClient = {
  request<T = unknown>(path: string, options?: RequestOptions): Promise<T>;
  get<T = unknown>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T>;
  post<T = unknown>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T>;
  put<T = unknown>(path: string, body?: unknown, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T>;
  delete<T = unknown>(path: string, options?: Omit<RequestOptions, 'method' | 'body'>): Promise<T>;
  /** ที่มาของรูปสำหรับ <Image> — แนบ Bearer เหมือนคำขออื่น (MA-11) · รับเฉพาะ path ใต้ /api/ ของ server เรา จึงไม่ส่ง token ไปที่อื่น · ใช้ไม่ได้ = null */
  imageSource(path: string | null): ImageSource | null;
};
export type ImageSource = { uri: string; headers: Record<string, string> };

export type ApiClientConfig = {
  baseUrl: string;
  getToken: () => string | null;
  /** ถูกเรียกเมื่อคำขอที่แนบ token ได้ 401 — ส่ง token ที่แนบไปให้ผู้รับเทียบกับ token ปัจจุบันเอง (กัน token ใหม่ถูกล้างเพราะคำขอเก่า) */
  onUnauthorized?: (tokenSent: string) => void;
  fetchImpl?: typeof fetch;
};

export function createApiClient({ baseUrl, getToken, onUnauthorized, fetchImpl }: ApiClientConfig): ApiClient {
  const base = baseUrl.replace(/\/+$/, '');

  async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const { method = 'GET', body, headers = {}, auth = true, signal } = options;
    const doFetch = fetchImpl ?? fetch;

    const finalHeaders: Record<string, string> = { Accept: 'application/json', ...headers };
    if (body !== undefined) finalHeaders['Content-Type'] = 'application/json';

    let tokenSent: string | null = null;
    if (auth) {
      tokenSent = getToken();
      // ไม่มี token แล้วเส้นนี้ต้องมี token → ไม่ต้องยิงให้เสียเที่ยว (server ก็ตอบ 401)
      if (!tokenSent) throw new ApiError(401, SIGN_IN_FIRST_MESSAGE);
      finalHeaders.Authorization = `Bearer ${tokenSent}`;
    }

    let res: Response;
    try {
      res = await doFetch(`${base}${path.startsWith('/') ? path : `/${path}`}`, {
        method,
        headers: finalHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new ApiError(0, NETWORK_ERROR_MESSAGE);
    }

    const data = (await res.json().catch(() => ({}))) as { error?: unknown } | undefined;
    if (!res.ok) {
      if (res.status === 401 && tokenSent) onUnauthorized?.(tokenSent);
      const message = typeof data?.error === 'string' && data.error ? data.error : FALLBACK_ERROR_MESSAGE;
      throw new ApiError(res.status, message);
    }
    return data as T;
  }

  return {
    request,
    get: (path, options) => request(path, { ...options, method: 'GET' }),
    post: (path, body, options) => request(path, { ...options, method: 'POST', body: body ?? {} }),
    put: (path, body, options) => request(path, { ...options, method: 'PUT', body: body ?? {} }),
    delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
    imageSource: (path) => {
      const token = getToken();
      return path?.startsWith('/api/') && token ? { uri: `${base}${path}`, headers: { Authorization: `Bearer ${token}` } } : null;
    },
  };
}
