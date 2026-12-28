// พื้นที่เก็บบนเว็บ: เบราว์เซอร์ไม่มี Keychain/Keystore — ทั้ง token สมาชิกและ guest เก็บใน localStorage (ผ่าน AsyncStorage)
// คีย์คนละชื่อ (storage.ts) จึงใช้ที่เดียวกันได้
// ข้อเสียที่รับไว้ (ให้ security ตรวจต่อ): สคริปต์ใดก็ตามที่รันใน origin นี้ (XSS) อ่าน token และ device secret ของ guest ได้
// — ด่านกันคือ CSP ของหน้าเว็บ (server/src/web/webApp.js: ไม่มี inline script) · token สมาชิกถูกตัดได้ด้วย logout (token_version)
// แต่ device secret ของ guest ตัดไม่ได้ · ทางที่แข็งกว่า (cookie HttpOnly) ต้องแก้ระบบ auth ของ server
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { KeyValueStore } from './storage';

export const localStore: KeyValueStore = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
};

export const secureStore: KeyValueStore = localStore;
