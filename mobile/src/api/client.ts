// HTTP client ของแอป (T-1204 · design MA-4 · MA-11) — ส่ง `Authorization: Bearer <token>` ทุกคำขอที่ต้องมี token
// ไม่มี cookie (credentials) อีกแล้ว · base URL มาจาก src/config/env.ts ที่เดียว (ส่งเข้ามาตอนประกอบใน services.ts)
//
// 401 ที่ส่ง token ไปแล้ว = server บอกว่า token นี้ใช้ไม่ได้ (หมดอายุ · token_version เก่าหลัง logout/ปิดบัญชี/รวมบัญชี MA-16)
// → เรียก onUnauthorized(tokenที่ส่งไป) ให้ชั้น session ทิ้ง token แล้วพาไปหน้า login · server ตอบ 401 ข้อความเดียวกันทุกกรณี
// เส้นที่เป็น "ทางได้ token" (login) ต้องเรียกด้วย `auth: false` — ไม่แนบ Bearer และ 401 ของมัน (id token ผิด/nonce ผิด) ไม่แตะ session
//
// `code` ใน body ของ error (GA-12) ติดไปกับ ApiError · คำขอที่แนบ token แล้วได้ `ACCOUNT_DISABLED` = บัญชีถูกปิด → แจ้งเหตุผลให้ชั้น session (review.md #137)
// ทุกคำขอมีเพดานเวลา (review.md #128): เกิน = ApiError เครือข่าย จอจึงกดลองใหม่ได้ ไม่หมุนค้างตลอด — ตั้งไว้ยาวกว่าเวลาตื่นของ server แผนฟรี (~1 นาที)

export class ApiError extends Error {
  readonly status: number;
  /** รหัสจาก server (เช่น ACCOUNT_DISABLED) — ไม่มี = undefined */
  readonly code?: string;
  /** body ของคำตอบที่ล้ม — ใช้กับ code ที่มีข้อมูลประกอบ (ACCOUNT_DELETION_PENDING: deletionDueAt · cancelToken) */
  readonly data?: Record<string, unknown>;
  constructor(status: number, message: string, code?: string, data?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export const ACCOUNT_DISABLED_CODE = 'ACCOUNT_DISABLED';
/** เพดานเวลาของคำขอหนึ่งครั้ง — ต้องยาวพอให้ server ที่กำลังตื่น (~1 นาที) ตอบทัน */
export const API_TIMEOUT_MS = 90_000;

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
  /** ถูกเรียกเมื่อคำขอที่แนบ token ได้ 401 (หรือ code ACCOUNT_DISABLED) — ส่ง token ที่แนบไปให้ผู้รับเทียบกับ token ปัจจุบันเอง (กัน token ใหม่ถูกล้างเพราะคำขอเก่า) */
  onUnauthorized?: (tokenSent: string, code?: string) => void;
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

    // ยกเลิกได้สองทาง: ผู้เรียก (signal) หรือครบเพดานเวลา — อย่างหลังรายงานเป็น "เชื่อมต่อไม่ได้" เหมือนเครือข่ายล่ม
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort);
    const timer = setTimeout(abort, API_TIMEOUT_MS);

    let res: Response;
    let data: { error?: unknown; code?: unknown } | undefined;
    try {
      res = await doFetch(`${base}${path.startsWith('/') ? path : `/${path}`}`, {
        method,
        headers: finalHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      data = (await res.json().catch(() => ({}))) as typeof data;
      if (controller.signal.aborted) throw new Error('aborted');
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new ApiError(0, NETWORK_ERROR_MESSAGE);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }

    if (!res.ok) {
      const code = typeof data?.code === 'string' ? data.code : undefined;
      if (tokenSent && (res.status === 401 || code === ACCOUNT_DISABLED_CODE)) {
        if (code) onUnauthorized?.(tokenSent, code);
        else onUnauthorized?.(tokenSent);
      }
      const message = typeof data?.error === 'string' && data.error ? data.error : FALLBACK_ERROR_MESSAGE;
      throw new ApiError(res.status, message, code, data as Record<string, unknown> | undefined);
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
