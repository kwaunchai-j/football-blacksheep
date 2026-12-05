// ตัวสำเร็จรูปของการเข้าระบบ — จอ login ใช้ (แยกไฟล์ เพราะ import servicesInstance แตะ native module ตอนโหลด)
import { appConfig } from '../config/env';
import { services } from '../servicesInstance';
import { localStore } from './defaultStores';
import { createLoginActions } from './loginActions';
import { createAppleAdapter, createGoogleAdapter, defaultCrypto } from './nativeProviders';

export const googleAdapter = createGoogleAdapter({ webClientId: appConfig.googleWebClientId, iosClientId: appConfig.googleIosClientId });
export const appleAdapter = createAppleAdapter();

// สร้างตอนเรียก (ไม่ใช่ตอนโหลดไฟล์) — เทสต์สลับ services ได้ · จอเรียกครั้งเดียวต่อการ mount (useMemo)
export const createDefaultLoginActions = () =>
  createLoginActions({ services, local: localStore, google: googleAdapter, apple: appleAdapter, crypto: defaultCrypto });
