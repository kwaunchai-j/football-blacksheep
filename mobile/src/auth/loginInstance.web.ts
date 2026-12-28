// ตัวสำเร็จรูปของการเข้าระบบบนเว็บ — guest เหมือนแอป · Google ผ่านปุ่มของ Google (webGoogle.ts) · ไม่มี Apple
import { appConfig } from '../config/env';
import { services } from '../servicesInstance';
import { localStore } from './defaultStores';
import { createLoginActions } from './loginActions';
import { defaultCrypto, type AppleAdapter } from './nativeProviders';
import { createWebGoogleAdapter } from './webGoogle';

export const googleAdapter = createWebGoogleAdapter(appConfig.googleWebClientId);
export const appleAdapter: AppleAdapter | null = null;

export const createDefaultLoginActions = () =>
  createLoginActions({ services, local: localStore, google: googleAdapter, apple: appleAdapter, crypto: defaultCrypto });
