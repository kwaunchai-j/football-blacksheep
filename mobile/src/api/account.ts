// เส้นของการลบบัญชีและรายการที่บล็อก (design.md §3.21 DL-1 · DL-7 · BL-2)
import type { AvatarInfo, LoginResponse } from './auth';
import type { ApiClient } from './client';

export type BlockedUser = { userId: number; publicName: string; avatar: AvatarInfo };

/** `cancelToken` = ยกเลิกได้ทันทีโดยไม่ต้องเข้าระบบใหม่ · server รุ่นก่อนไม่ส่ง */
export type DeletionReceipt = { deletionDueAt: string; cancelToken?: string };

const deletionBody = (appleAuthorizationCode: string | undefined) => ({ confirm: true, ...(appleAuthorizationCode ? { appleAuthorizationCode } : null) });

export const requestDeletionRequest = (api: ApiClient, appleAuthorizationCode?: string) =>
  api.post<DeletionReceipt>('/api/account/deletion', deletionBody(appleAuthorizationCode));

// บัญชีที่ถูกปิด (DL-13): ไม่มี token ใช้งาน — server เชื่อ deletionToken ใน body
export const requestDisabledDeletionRequest = (api: ApiClient, deletionToken: string, appleAuthorizationCode?: string) =>
  api.post<DeletionReceipt>('/api/account/deletion', { ...deletionBody(appleAuthorizationCode), deletionToken }, { auth: false });

// `auth: false`: token ปกติตายตั้งแต่ขอลบ — server เชื่อ cancelToken ใน body
export const cancelDeletionRequest = (api: ApiClient, cancelToken: string) =>
  api.post<LoginResponse>('/api/account/deletion/cancel', { cancelToken }, { auth: false });

export const fetchBlocks = (api: ApiClient) => api.get<BlockedUser[]>('/api/blocks');

export const removeBlock = (api: ApiClient, userId: number) => api.delete<void>(`/api/blocks/${userId}`);
