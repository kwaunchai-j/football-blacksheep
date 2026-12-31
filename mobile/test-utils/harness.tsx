// เครื่องมือเทสต์ร่วมของจอ/store (ไม่ใช่เทสต์ — อยู่นอก __tests__) — server ปลอมแบบ route table + services จริงบน memory store
import type { ReactElement } from 'react';
import { render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { PublicUser } from '../src/api/auth';
import { createMemoryStore, GUEST_TOKEN_KEY, MEMBER_TOKEN_KEY } from '../src/auth/storage';
import { createServices, type Services } from '../src/services';

export type FakeRequest = { method: string; path: string; body: Record<string, unknown> | undefined; headers: Record<string, string> };
export type FakeReply = { status?: number; body?: unknown };
export type FakeHandler = FakeReply | ((req: FakeRequest) => FakeReply | Promise<FakeReply>) | 'network-error';

// `"METHOD /path"` → ตอบอะไร · ไม่มีใน table = 404 · 'network-error' = fetch โยน (ออฟไลน์)
export function createFakeServer(handlers: Record<string, FakeHandler>) {
  const table = { ...handlers };
  const calls: FakeRequest[] = [];
  const fetchImpl = jest.fn(async (url: string, init?: { method?: string; body?: string; headers?: Record<string, string> }) => {
    const path = url.replace('https://api.test', '');
    const method = init?.method ?? 'GET';
    const req: FakeRequest = { method, path, body: init?.body ? JSON.parse(init.body) : undefined, headers: init?.headers ?? {} };
    calls.push(req);
    const handler = table[`${method} ${path}`];
    if (handler === 'network-error') throw new TypeError('Network request failed');
    const reply = handler === undefined ? { status: 404, body: { error: 'not found' } } : typeof handler === 'function' ? await handler(req) : handler;
    const status = reply.status ?? 200;
    return { ok: status >= 200 && status < 300, status, json: async () => reply.body ?? {} } as unknown as Response;
  });
  return {
    fetchImpl,
    calls,
    callsTo: (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path),
    set: (key: string, handler: FakeHandler) => void (table[key] = handler),
  };
}

export function makeUser(overrides: Partial<PublicUser> = {}): PublicUser {
  return {
    id: 1,
    kind: 'member',
    publicName: 'สมชาย',
    needsName: false,
    email: 'a@example.test',
    provider: 'google',
    coins: 7,
    avatar: { kind: 'letter', ref: null, frameCode: null },
    ...overrides,
  };
}

export const BETA_CONFIG = {
  releaseMode: 'beta',
  features: {
    economy: false, ads: false, iap: false, shop: false, hard: false, queueFee: false,
    guestUpgrade: false, seasonFrames: false, headsup: true, betaFrame: true, leaderboard: false, seasonStats: false, whoami: false, whoamiWeb: false,
  },
} as const;

export const FULL_CONFIG = {
  releaseMode: 'full',
  features: {
    economy: true, ads: true, iap: true, shop: true, hard: true, queueFee: true,
    guestUpgrade: true, seasonFrames: true, headsup: true, betaFrame: false, leaderboard: true, seasonStats: true, whoami: true, whoamiWeb: true,
  },
} as const;

export const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

export function makeServices(handlers: Record<string, FakeHandler> = {}, opts: { token?: { kind: 'guest' | 'member'; value: string } } = {}) {
  const server = createFakeServer(handlers);
  const secure = createMemoryStore();
  const local = createMemoryStore();
  if (opts.token) (opts.token.kind === 'member' ? secure : local).setItem(opts.token.kind === 'member' ? MEMBER_TOKEN_KEY : GUEST_TOKEN_KEY, opts.token.value);
  const services: Services = createServices({
    apiBaseUrl: 'https://api.test',
    secure,
    local,
    fetchImpl: server.fetchImpl as unknown as typeof fetch,
    io: jest.fn(() => ({ on: jest.fn(), off: jest.fn(), emit: jest.fn(), connect: jest.fn(), disconnect: jest.fn(), connected: false, active: false })) as never,
  });
  return { services, server, secure, local };
}

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };

// useSafeAreaInsets ต้องมี provider — ให้ค่าคงที่ (ไม่รอ native)
export function renderWithSafeArea(ui: ReactElement) {
  return render(<SafeAreaProvider initialMetrics={METRICS}>{ui}</SafeAreaProvider>);
}
