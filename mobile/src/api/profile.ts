// เส้นโปรไฟล์ (design §3.2 PN · §3.3 AV · MA-12 · RM-17) — ทุกเส้นต้องมี Bearer · ตอบ { user } รูปเดียวกับ login (MA-14)
// สิทธิ์ตาม account_kind ตัดสินที่ server (GA-4: guest ตั้งรูป/กรอบเองไม่ได้ → 403) แอปแค่ซ่อนปุ่ม
// ชื่อ: ร้านปิด = ทุกคนเปลี่ยนได้ฟรี · ร้านเปิด = สมาชิกใช้การ์ด guest เปลี่ยนไม่ได้
import type { ApiClient } from './client';
import type { PublicUser } from './auth';

// รูปเดียวกับ frameRepository.listWithOwnership ของ server
export type FrameOption = {
  code: string;
  nameTh: string;
  source: 'coin' | 'rank' | 'event';
  priceCoins: number | null;
  rankMin: number | null;
  rankMax: number | null;
  assetUrl: string | null;
  owned: boolean;
  ownedVia: 'purchase' | 'rank' | 'event' | null;
};

export type ProfileOptions = { presets: string[]; frames: FrameOption[]; user: PublicUser };

// GET /api/profile/options — guest เรียกได้ (อ่านข้อมูลของตัวเอง)
export const fetchProfileOptions = (api: ApiClient) => api.get<ProfileOptions>('/api/profile/options');

export const setPublicName = (api: ApiClient, name: string) => api.put<{ user: PublicUser }>('/api/profile/name', { name });

export const setAvatar = (api: ApiClient, choice: { kind: 'letter' } | { kind: 'preset'; ref: string }) =>
  api.put<{ user: PublicUser }>('/api/profile/avatar', choice);

// code = null → ถอดกรอบ · ใส่ได้เฉพาะกรอบที่ผู้เล่นมี (server ตรวจ owns)
export const setFrame = (api: ApiClient, code: string | null) => api.put<{ user: PublicUser }>('/api/profile/frame', { code });

// GET /api/frames — แคตตาล็อกทุกกรอบ (ต้องมี Bearer · guest ก็มี) ไว้วาดกรอบของผู้เล่นคนอื่นจาก code (MA-12)
export type FrameCatalogEntry = { code: string; nameTh: string; assetUrl: string | null };
export const fetchFrameCatalog = (api: ApiClient) => api.get<{ frames: FrameCatalogEntry[] }>('/api/frames');
