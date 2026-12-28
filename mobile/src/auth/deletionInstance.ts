// ตัวสำเร็จรูปของการลบ/ยกเลิก — จอใช้ (แยกไฟล์ เพราะ import servicesInstance แตะ native module ตอนโหลด)
import { services } from '../servicesInstance';
import { localStore } from './defaultStores';
import { createDeletionActions } from './deletionActions';
import { defaultCrypto } from './nativeProviders';

export const createDefaultDeletionActions = () => createDeletionActions({ services, local: localStore, randomBytes: defaultCrypto.randomBytes });
