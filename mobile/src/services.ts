// ประกอบชั้นเชื่อมต่อของแอป (T-1204): session + HTTP client + socket ใช้ตัวเดียวทั้งแอป
// ฐาน URL อ่านจาก src/config/env.ts ที่เดียว — createServices รับค่าเข้ามาเพื่อให้เทสต์ประกอบเองได้
// ตัวสำเร็จรูป `services` อยู่ใน src/servicesInstance.ts (แยกไฟล์ เพราะ import ตัวนั้นแตะ Constants/native module)
import { ApiError, createApiClient, type ApiClient } from './api/client';
import { fetchMe, logoutRequest, type LoginResponse } from './api/auth';
import { createSessionStore, type SessionStore } from './auth/session';
import { getOrCreatePid } from './auth/pid';
import type { KeyValueStore } from './auth/storage';
import { createSocketManager, type SocketManager, type TokenVerdict } from './realtime/socket';
import { createFeatureStore, type FeatureStore } from './features/featureStore';
import { createUserStore, type UserStore } from './auth/userStore';
import { createFrameCatalog, type FrameCatalog } from './frames/catalog';
import { createRoomSessionStore, type RoomSessionStore } from './game/roomSession';

export type Services = {
  session: SessionStore;
  api: ApiClient;
  socket: SocketManager;
  getPid(): Promise<string>;
  /** ห้องที่นั่งอยู่ + rejoinToken (กลับเข้าห้องหลังเน็ตหลุด/เปิดแอปใหม่) */
  roomSession: RoomSessionStore;
  /** โหมดปล่อยจาก GET /api/app/config (T-2707) — ก่อนมีคำตอบ/เรียกไม่ได้ = beta */
  features: FeatureStore;
  /** ผู้ใช้ปัจจุบัน (/me · ผลของ login · ผลของ PUT /api/profile/*) */
  user: UserStore;
  /** code → assetUrl ของกรอบ (GET /api/frames) */
  frames: FrameCatalog;
  /** ผูก features/user/frames เข้ากับ session (token เปลี่ยน → โหลดใหม่) · เรียกครั้งเดียวก่อน session.load() ตอนเปิดแอป · คืนฟังก์ชันเลิกผูก */
  startSync(): () => void;
  /** รับผลของเส้น login (`{ token, user }`) → เก็บ token ตามชนิดบัญชีที่ server บอก (`user.kind`) แล้ว socket ต่อใหม่ด้วย token ใหม่ถ้าเคยสั่งต่อไว้ */
  acceptLogin(response: LoginResponse): Promise<void>;
  /**
   * #66 (GA-5): เรียกเส้น login/อัปเกรดผ่านตัวนี้ — ระหว่างรอผล การปฏิเสธ token เก่า (socket ถูกตัดแล้วต่อใหม่ด้วย token เก่า) จะไม่ล้าง session
   * จึงไม่มีหน้า login กระพริบ · ได้ผลแล้วเก็บ token ใหม่ก่อนปล่อย hold · ล้มเหลว = ปล่อย hold แล้วโยน error ต่อ
   */
  login(request: () => Promise<LoginResponse>): Promise<LoginResponse>;
  /** ออกจากระบบ: บอก server (เพิ่ม token_version ตัดทุกเครื่อง) แล้วล้าง token ในเครื่อง **เสมอ** แม้เรียก server ไม่สำเร็จ */
  signOut(): Promise<void>;
};

export function createServices({
  apiBaseUrl,
  secure,
  local,
  fetchImpl,
  io,
}: {
  apiBaseUrl: string;
  secure: KeyValueStore;
  local: KeyValueStore;
  fetchImpl?: typeof fetch;
  io?: Parameters<typeof createSocketManager>[0]['io'];
}): Services {
  const session = createSessionStore({ secure, local });
  const api = createApiClient({
    baseUrl: apiBaseUrl,
    getToken: () => session.getToken(),
    onUnauthorized: (tokenSent) => void session.invalidate(tokenSent),
    fetchImpl,
  });
  // security #46: handshake ตอบ UNAUTHORIZED กับ guest → ถามเส้น HTTP ก่อนล้าง · มีแค่ 401 เท่านั้นที่นับว่า token ตาย (เครือข่าย/5xx = ไม่รู้)
  const confirmRejected = async (token: string): Promise<TokenVerdict> => {
    if (session.getToken() !== token) return 'unknown';
    try {
      await fetchMe(api);
      return 'valid';
    } catch (err) {
      return err instanceof ApiError && err.status === 401 ? 'rejected' : 'unknown';
    }
  };
  const socket = createSocketManager({ apiBaseUrl, session, confirmRejected, io });
  const features = createFeatureStore({ api, session, local, apiBaseUrl });
  const user = createUserStore({ api, session });
  const frames = createFrameCatalog({ api, session });

  return {
    session,
    api,
    socket,
    getPid: () => getOrCreatePid(local),
    roomSession: createRoomSessionStore(local),
    features,
    user,
    frames,
    startSync() {
      const stops = [features.start(), user.start(), frames.start()];
      return () => stops.forEach((stop) => stop());
    },
    acceptLogin: ({ token, user: loggedIn }) => {
      user.accept(loggedIn);
      return session.save(token, loggedIn.kind);
    },
    async login(request) {
      const release = session.hold();
      try {
        const response = await request();
        user.accept(response.user); // ก่อน save — จอไม่ต้องรอ /me หลัง login
        await session.save(response.token, response.user.kind);
        return response;
      } finally {
        await release();
      }
    },
    async signOut() {
      try {
        await logoutRequest(api);
      } catch {
        // 401 (token ตายอยู่แล้ว) หรือเครือข่ายล่ม — ผลที่ผู้ใช้ต้องการคือ "ออกจากระบบในเครื่องนี้" ซึ่งทำต่อด้านล่างเสมอ
      }
      await session.clear();
    },
  };
}
