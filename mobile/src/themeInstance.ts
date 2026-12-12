import { localStore } from './auth/defaultStores';
import { createThemeStore } from './themeStore';

// ตัวเดียวของแอป (แยกไฟล์จาก themeStore เพราะ defaultStores แตะ native module) — ใช้ AsyncStorage ตัวเดิม (MA-17)
export const themeStore = createThemeStore({ local: localStore });
