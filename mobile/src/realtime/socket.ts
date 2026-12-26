// Socket.io ของแอป (T-1204 · MA-6 · MA-16)
//   io(apiBaseUrl, { auth: { token }, transports: ['websocket'] }) — server อ่าน socket.handshake.auth.token
//   ทุก socket ต้องมี token (guest ก็มี) → **ไม่มี token = ไม่เรียก io() เลย**
//   handshake ถูกปฏิเสธ = `connect_error` ที่ err.data.code === 'UNAUTHORIZED' (message 'unauthorized') → token ใช้ไม่ได้ → ล้าง session
//     (security #46) ล้างเฉพาะการปฏิเสธที่ "แน่ชัด" เท่านั้น: สมาชิก = ล้างทันที · guest = ถาม GET /api/auth/me ก่อน (token คือตัวตนเดียว กู้คืนไม่ได้)
//     `SERVICE_UNAVAILABLE` (ฐาน/ภายในล้ม) · ข้อผิดพลาดอื่น · เครือข่าย/5xx = ชั่วคราว → เก็บ token แล้วต่อใหม่แบบ backoff (socket.io ไม่ต่อเองหลัง middleware ปฏิเสธ)
//   server ตัด socket ตอน logout/ปิดบัญชี/รวมบัญชี (MA-16) = `disconnect` เหตุผล 'io server disconnect' (socket.io ไม่ต่อเองในกรณีนี้)
//   → ต่อใหม่ด้วย token ปัจจุบัน: ถ้า token ตายแล้ว handshake ปฏิเสธ → ล้าง session · ถ้าเป็นการอัปเกรด guest (GA-5) แล้ว
//   login ได้ token ใหม่ session.save() จะสั่งต่อใหม่ด้วย token ใหม่เอง
// ใช้ socket ตัวเดียวตลอดอายุแอป (เหมือน client/src/socket.js) — listener ที่ลงทะเบียนผ่าน on() อยู่รอดเมื่อ token เปลี่ยน
import { io as realIo, type ManagerOptions, type Socket, type SocketOptions } from 'socket.io-client';

import type { SessionStore } from '../auth/session';

type IoFactory = (url: string, opts: Partial<ManagerOptions & SocketOptions>) => Socket;
type Handler = (...args: never[]) => void;

/** ผลยืนยัน token ที่ถูกปฏิเสธ: rejected = server ยืนยันว่าตายจริง (401) · valid/unknown = ยังไม่ใช่หลักฐานว่าตาย (เครือข่าย/5xx/ยังใช้ได้) */
export type TokenVerdict = 'rejected' | 'valid' | 'unknown';

export const RETRY_BASE_MS = 1000;
export const RETRY_MAX_MS = 30000;

export type SocketManager = {
  /** ต่อ socket ด้วย token ปัจจุบัน · ไม่มี token → ไม่ต่อ คืน null */
  connect(): Socket | null;
  /** ปิด socket และเลิกต่อใหม่อัตโนมัติเมื่อ token เปลี่ยน (จนกว่าจะเรียก connect() อีก) */
  disconnect(): void;
  /** ลงทะเบียน listener — ใช้ได้ก่อนมี socket · คืนฟังก์ชันเลิกฟัง */
  on(event: string, handler: Handler): () => void;
  /** ส่ง event · คืน false เมื่อยังไม่มี socket (ไม่มี token) — **ไม่คิวไว้** ส่งตอนยังไม่ต่อ socket.io จะคิวเองถ้ามี socket */
  emit(event: string, ...args: unknown[]): boolean;
  isConnected(): boolean;
  /** socket จริง (หรือ null ถ้ายังไม่เคยต่อ) */
  getSocket(): Socket | null;
};

// มี data.code เป็นข้อความ = ยึด code เท่านั้น (SERVICE_UNAVAILABLE ห้ามถูกตีเป็น unauthorized) · ไม่มี code = ดู message (server เก่า)
export function isUnauthorizedError(err: unknown): boolean {
  const e = err as { message?: unknown; data?: { code?: unknown } } | null;
  const code = e?.data?.code;
  if (typeof code === 'string') return code === 'UNAUTHORIZED';
  return e?.message === 'unauthorized';
}

export function createSocketManager({
  apiBaseUrl,
  session,
  confirmRejected,
  explainRejection,
  io = realIo as IoFactory,
}: {
  apiBaseUrl: string;
  session: SessionStore;
  /** ยืนยันกับ server ว่า token ที่ handshake ปฏิเสธตายจริงไหม (ใช้กับ guest เท่านั้น) — ต้องไม่ล้างเอง */
  confirmRejected: (token: string) => Promise<TokenVerdict>;
  /** หลังเด้งสมาชิกออกแล้ว ถาม server ว่าเด้งเพราะอะไร (ไม่บล็อกการเด้ง · review.md #137) */
  explainRejection?: (token: string) => Promise<void>;
  io?: IoFactory;
}): SocketManager {
  let socket: Socket | null = null;
  let wantsConnection = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryAttempt = 0;
  const handlers = new Map<string, Set<Handler>>();

  const tokenOf = (s: Socket): string | undefined => (s.auth as { token?: string } | undefined)?.token;

  function cancelRetry() {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
  }

  // backoff 1s, 2s, 4s … สูงสุด 30s · รีเซ็ตเมื่อต่อสำเร็จ
  function scheduleRetry(s: Socket) {
    if (retryTimer) return;
    const delay = Math.min(RETRY_BASE_MS * 2 ** retryAttempt, RETRY_MAX_MS);
    retryAttempt += 1;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      const token = session.getToken();
      if (!wantsConnection || !token || s !== socket || s.connected) return;
      s.auth = { token };
      s.connect();
    }, delay);
  }

  async function onConnectError(s: Socket, err: unknown) {
    const used = tokenOf(s);
    if (!used) return;
    if (isUnauthorizedError(err)) {
      const current = session.get();
      if (current?.token === used) {
        if (current.kind === 'guest') {
          let verdict: TokenVerdict;
          try {
            verdict = await confirmRejected(used);
          } catch {
            verdict = 'unknown';
          }
          if (verdict === 'rejected') await session.invalidate(used);
        } else if (await session.invalidate(used)) {
          void explainRejection?.(used);
        }
      }
    }
    // token ยังอยู่ (ชั่วคราว / guest ยังไม่ยืนยัน / ถูก hold ระหว่าง login) และ socket.io จะไม่ต่อเอง (active=false) → ลองใหม่แบบ backoff
    if (wantsConnection && s === socket && session.getToken() === used && !s.connected && s.active === false) scheduleRetry(s);
  }

  function create(token: string): Socket {
    const s = io(apiBaseUrl, { auth: { token }, transports: ['websocket'] });
    for (const [event, set] of handlers) for (const h of set) s.on(event, h as never);

    s.on('connect', () => {
      retryAttempt = 0;
      cancelRetry();
    });
    s.on('connect_error', (err: unknown) => {
      void onConnectError(s, err);
    });
    s.on('disconnect', (reason: string) => {
      if (reason === 'io server disconnect' && wantsConnection && session.getToken()) {
        s.auth = { token: session.getToken() as string };
        s.connect();
      }
    });
    return s;
  }

  function connect(): Socket | null {
    const token = session.getToken();
    if (!token) {
      wantsConnection = true; // login แล้วค่อยต่อเอง
      socket?.disconnect();
      return null;
    }
    wantsConnection = true;
    cancelRetry();
    if (!socket) {
      socket = create(token);
    } else {
      // token อาจเปลี่ยนตั้งแต่ครั้งก่อน — handshake ใหม่ต้องใช้ตัวปัจจุบัน
      if (socket.connected && tokenOf(socket) !== token) socket.disconnect();
      socket.auth = { token };
      if (!socket.connected) socket.connect();
    }
    return socket;
  }

  // token เปลี่ยน/ถูกล้าง: ล้าง = ตัด socket ทันที (ไม่ให้ socket ของ token ที่ตายแล้วค้างอยู่) · token ใหม่ = ต่อใหม่ด้วย token ใหม่
  session.subscribe((state) => {
    if (!wantsConnection) return;
    if (!state) {
      cancelRetry();
      retryAttempt = 0;
      socket?.disconnect();
    } else if (!socket || tokenOf(socket) !== state.token) {
      retryAttempt = 0;
      connect(); // connect() ยกเลิก retry ที่ค้างเอง
    }
  });

  return {
    connect,
    disconnect() {
      wantsConnection = false;
      cancelRetry();
      retryAttempt = 0;
      socket?.disconnect();
    },
    on(event, handler) {
      let set = handlers.get(event);
      if (!set) handlers.set(event, (set = new Set()));
      set.add(handler);
      socket?.on(event, handler as never);
      return () => {
        set.delete(handler);
        socket?.off(event, handler as never);
      };
    },
    emit(event, ...args) {
      if (!socket) return false;
      socket.emit(event, ...args);
      return true;
    },
    isConnected: () => Boolean(socket?.connected),
    getSocket: () => socket,
  };
}
