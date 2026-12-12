// harness ของจอห้อง/เกม: services จริงบน memory store + socket ปลอม · ห่อด้วย GameProvider (+ router จำลองเพราะจอใช้ <Link>)
import { renderRouter } from 'expo-router/testing-library';
import { Slot } from 'expo-router';
import type { ReactElement } from 'react';

import NoticeBar from '../src/components/NoticeBar';
import GameProvider from '../src/game/GameProvider';
import type { Services } from '../src/services';
import { createFakeSocket, type FakeSocket } from './fakeSocket';
import { BETA_CONFIG, flush, makeServices, makeUser, type FakeHandler } from './harness';

export type GameHarness = ReturnType<typeof makeServices> & { fake: FakeSocket; gameServices: Services };

export async function setupGame({
  kind = 'member',
  config = BETA_CONFIG,
  user,
  handlers = {},
  connected = true,
}: {
  kind?: 'member' | 'guest';
  config?: { releaseMode: string; features: Readonly<Record<string, boolean>> };
  user?: ReturnType<typeof makeUser>;
  handlers?: Record<string, FakeHandler>;
  connected?: boolean;
} = {}): Promise<GameHarness> {
  const u = user ?? makeUser({ kind, publicName: kind === 'guest' ? 'guest101' : 'สมชาย', avatar: { kind: 'letter', ref: null, frameCode: kind === 'guest' ? 'beta_tester' : null } });
  const h = makeServices(
    { 'GET /api/app/config': { body: config }, 'GET /api/auth/me': { body: { user: u } }, 'GET /api/frames': { body: { frames: [] } }, ...handlers },
    { token: { kind, value: 'T' } },
  );
  h.services.startSync();
  await h.services.session.load();
  await flush();
  const fake = createFakeSocket({ connected });
  const gameServices: Services = { ...h.services, socket: fake.socket, getPid: async () => 'ME' };
  return { ...h, fake, gameServices };
}

// จอทั้งหมดอยู่ใต้ GameProvider ตัวเดียวกับในแอป · route อื่นเป็นตัวแทนว่างเพื่อให้ <Link> ใช้งานได้
export async function renderGameScreen(h: GameHarness, ui: ReactElement, extraRoutes: Record<string, () => ReactElement> = {}) {
  const result = await renderRouter(
    {
      _layout: () => (
        <GameProvider services={h.gameServices}>
          <Slot />
          <NoticeBar />
        </GameProvider>
      ),
      index: () => ui,
      ...extraRoutes,
    },
    { initialUrl: '/' },
  );
  await flush();
  return result;
}
