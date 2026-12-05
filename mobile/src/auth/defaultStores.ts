// พื้นที่เก็บจริงของแอป (MA-5): สมาชิก → expo-secure-store (Keychain/Keystore) · guest + pid → AsyncStorage
// แยกไฟล์จาก session.ts เพื่อให้ตรรกะ session โหลดในเทสต์ได้โดยไม่แตะ native module
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import type { KeyValueStore } from './storage';

export const secureStore: KeyValueStore = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  removeItem: (key) => SecureStore.deleteItemAsync(key),
};

export const localStore: KeyValueStore = {
  getItem: (key) => AsyncStorage.getItem(key),
  setItem: (key, value) => AsyncStorage.setItem(key, value),
  removeItem: (key) => AsyncStorage.removeItem(key),
};
