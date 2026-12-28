// ตัวห่อ native sign-in (MA-7 Google · MA-8 Apple) + crypto ที่ต้องใช้ — แยกจาก loginActions เพื่อให้เทสต์เสียบของปลอมได้
// native module ถูก `require` ในฟังก์ชัน (ไม่ import ที่หัวไฟล์) — โหลดไฟล์นี้ในเทสต์/บน web ไม่แตะ native module จนกว่าจะถูกเรียกจริง
// (ไม่ใช้ `import()` เพราะ jest ไม่แปลงให้ — Metro รวม module ที่ require แบบ static string ให้ตามปกติ)
import { Platform } from 'react-native';

export type GoogleAdapter = {
  /** มี client ID ครบหรือยัง — ยังเป็นค่าตัวอย่าง = จอ login ปิดปุ่มและบอกว่ายังไม่ได้ตั้งค่า */
  configured: boolean;
  /** ID token ของ Google · null = ผู้ใช้ยกเลิก */
  getIdToken(): Promise<string | null>;
};

export type AppleFullName = { givenName?: string | null; middleName?: string | null; familyName?: string | null };
/** authorizationCode = ใช้ตอนลบบัญชีเท่านั้น (server ใช้ยกเลิกสิทธิ์กับ Apple — DL-4) */
export type AppleCredential = { identityToken: string; fullName: AppleFullName | null; authorizationCode?: string | null };

export type AppleAdapter = {
  /** เครื่องนี้ใช้ Sign in with Apple ได้ไหม (iOS เท่านั้น — MA-8) */
  isAvailable(): Promise<boolean>;
  /** hashedNonce = sha256(nonce จาก server) ส่งให้ Apple · null = ผู้ใช้ยกเลิก */
  signIn(hashedNonce: string): Promise<AppleCredential | null>;
};

export type CryptoAdapter = {
  randomBytes(length: number): Promise<Uint8Array> | Uint8Array;
  sha256Hex(input: string): Promise<string>;
};

export type GoogleClientIds = { webClientId: string | null; iosClientId: string | null };

export function createGoogleAdapter({ webClientId, iosClientId }: GoogleClientIds): GoogleAdapter {
  return {
    configured: Boolean(webClientId),
    async getIdToken() {
      if (!webClientId) throw new Error('ยังไม่ได้ตั้งค่า Google Sign-In (GOOGLE_WEB_CLIENT_ID)');
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { GoogleSignin } = require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
      // webClientId = audience ของ ID token ที่ server ตรวจ (GOOGLE_CLIENT_IDS — MA-7) · iosClientId ใช้กับ iOS
      GoogleSignin.configure({ webClientId, ...(iosClientId ? { iosClientId } : null) });
      if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      const result = await GoogleSignin.signIn();
      if (result.type !== 'success') return null; // ยกเลิก
      const idToken = result.data.idToken;
      if (!idToken) throw new Error('Google ไม่ส่ง ID token กลับมา — ตรวจ webClientId');
      return idToken;
    },
  };
}

// Apple: iOS เท่านั้น (MA-8 · UQ-14) — Android ไม่มีปุ่ม
export function createAppleAdapter(): AppleAdapter | null {
  if (Platform.OS !== 'ios') return null;
  return {
    async isAvailable() {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Apple = require('expo-apple-authentication') as typeof import('expo-apple-authentication');
      return Apple.isAvailableAsync();
    },
    async signIn(hashedNonce) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Apple = require('expo-apple-authentication') as typeof import('expo-apple-authentication');
      try {
        const cred = await Apple.signInAsync({
          requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL],
          nonce: hashedNonce,
        });
        if (!cred.identityToken) throw new Error('Apple ไม่ส่ง identity token กลับมา');
        const n = cred.fullName;
        return {
          identityToken: cred.identityToken,
          authorizationCode: cred.authorizationCode ?? null,
          fullName: n ? { givenName: n.givenName, middleName: n.middleName, familyName: n.familyName } : null,
        };
      } catch (err) {
        if ((err as { code?: string } | null)?.code === 'ERR_REQUEST_CANCELED') return null;
        throw err;
      }
    },
  };
}

export const defaultCrypto: CryptoAdapter = {
  async randomBytes(length) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Crypto = require('expo-crypto') as typeof import('expo-crypto');
    return Crypto.getRandomBytes(length); // CSPRNG ของระบบ (device secret 256 บิต — GA-2)
  },
  async sha256Hex(input) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Crypto = require('expo-crypto') as typeof import('expo-crypto');
    return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input, { encoding: Crypto.CryptoEncoding.HEX });
  },
};
