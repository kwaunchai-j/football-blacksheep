// GET /api/app/config (design §3.17 RM-8 · T-2705) — แอปรู้โหมดปล่อยจาก server ไม่ใช่จาก build · ต้องมี Bearer (MA-11)
// คืน { releaseMode, features } ค่าเดียวกับที่ server ใช้ตัดสิน (server/src/config/features.js) · ไม่มีค่าลับ
import type { ApiClient } from './client';

export const FEATURE_KEYS = [
  'economy',
  'ads',
  'iap',
  'shop',
  'hard',
  'queueFee',
  'guestUpgrade',
  'seasonFrames',
  'headsup',
  'betaFrame',
  'leaderboard',
  'seasonStats',
  'whoami',
  'whoamiWeb',
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type Features = Readonly<Record<FeatureKey, boolean>>;
export type ReleaseMode = 'beta' | 'full';
export type AppConfig = { releaseMode: ReleaseMode; features: Features };

// คืนค่าดิบ (ยังไม่ตรวจรูป) — ผู้เรียกต้องผ่าน parseAppConfig ใน src/config/releaseMode.ts ก่อนใช้
export const fetchAppConfig = (api: ApiClient) => api.get<unknown>('/api/app/config');
