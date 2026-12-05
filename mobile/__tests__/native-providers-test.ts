import { Platform } from 'react-native';

import { createAppleAdapter, createGoogleAdapter } from '../src/auth/nativeProviders';

describe('native provider adapters', () => {
  const originalOS = Platform.OS;
  afterEach(() => {
    Platform.OS = originalOS;
  });

  it('Google: configured only when a web client ID exists; without it getIdToken refuses (never calls native)', async () => {
    expect(createGoogleAdapter({ webClientId: null, iosClientId: 'i' }).configured).toBe(false);
    expect(createGoogleAdapter({ webClientId: 'w', iosClientId: null }).configured).toBe(true);
    await expect(createGoogleAdapter({ webClientId: null, iosClientId: null }).getIdToken()).rejects.toThrow(/GOOGLE_WEB_CLIENT_ID/);
  });

  it('Apple: iOS only (MA-8) — no adapter on Android', () => {
    Platform.OS = 'android';
    expect(createAppleAdapter()).toBeNull();
    Platform.OS = 'ios';
    expect(createAppleAdapter()).not.toBeNull();
  });
});
