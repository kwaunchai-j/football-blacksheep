import { resolveApiBaseUrl } from './config/apiBase';
import { appConfig } from './config/env';
import { localStore, secureStore } from './auth/defaultStores';
import { createServices } from './services';

// ตัวเดียวของแอป — จอ/hook ทั้งหมดใช้ตัวนี้ · เรียก `services.session.load()` ครั้งเดียวตอนเปิดแอป ก่อนตัดสินว่าจะไปหน้า login หรือหน้าแรก
export const services = createServices({ apiBaseUrl: resolveApiBaseUrl(appConfig.apiBaseUrl), secure: secureStore, local: localStore });
