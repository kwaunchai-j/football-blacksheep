import { DEVICE_SECRET_BYTES, DEVICE_SECRET_PATTERN, getOrCreateDeviceSecret, toHex } from '../src/auth/guestDevice';
import { createMemoryStore, GUEST_DEVICE_SECRET_KEY } from '../src/auth/storage';

const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 13 + 1) % 256);

describe('guest device secret (GA-2)', () => {
  it('is 256 bits = 64 lowercase hex characters', () => {
    expect(DEVICE_SECRET_BYTES * 8).toBe(256);
    expect(toHex(bytes(32))).toMatch(DEVICE_SECRET_PATTERN);
    expect(toHex(Uint8Array.from([0, 1, 255]))).toBe('0001ff');
  });

  it('is created once, stored in the given (AsyncStorage) store and then reused', async () => {
    const store = createMemoryStore();
    const random = jest.fn(bytes);
    const a = await getOrCreateDeviceSecret(store, random);
    const b = await getOrCreateDeviceSecret(store, random);
    expect(a).toBe(b);
    expect(random).toHaveBeenCalledTimes(1);
    expect(await store.getItem(GUEST_DEVICE_SECRET_KEY)).toBe(a);
  });

  it('survives an app restart (a new call on a store that already holds it)', async () => {
    const store = createMemoryStore();
    await store.setItem(GUEST_DEVICE_SECRET_KEY, 'ab'.repeat(32));
    // WeakMap ต่อ store ยังไม่มีค่า → อ่านจากที่เก็บ ไม่สุ่มใหม่
    const random = jest.fn(bytes);
    expect(await getOrCreateDeviceSecret(store, random)).toBe('ab'.repeat(32));
    expect(random).not.toHaveBeenCalled();
  });

  it('replaces a corrupt stored value', async () => {
    const store = createMemoryStore();
    await store.setItem(GUEST_DEVICE_SECRET_KEY, 'short');
    const secret = await getOrCreateDeviceSecret(store, bytes);
    expect(secret).toMatch(DEVICE_SECRET_PATTERN);
    expect(await store.getItem(GUEST_DEVICE_SECRET_KEY)).toBe(secret);
  });

  it('simultaneous callers share one secret', async () => {
    const store = createMemoryStore();
    const random = jest.fn(bytes);
    const [a, b] = await Promise.all([getOrCreateDeviceSecret(store, random), getOrCreateDeviceSecret(store, random)]);
    expect(a).toBe(b);
    expect(random).toHaveBeenCalledTimes(1);
  });

  it('refuses a random source that returns too few bytes (never stores a weak secret)', async () => {
    const store = createMemoryStore();
    await expect(getOrCreateDeviceSecret(store, () => new Uint8Array(4))).rejects.toThrow();
    expect(await store.getItem(GUEST_DEVICE_SECRET_KEY)).toBeNull();
    // ล้มแล้วต้องลองใหม่ได้
    expect(await getOrCreateDeviceSecret(store, bytes)).toMatch(DEVICE_SECRET_PATTERN);
  });
});
