import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';

import type { Services } from '../services';
import { GameActionsContext, GameStateContext } from './gameContexts';
import { createGameStore } from './gameStore';

// ผูก store ของห้อง/เกมเข้ากับ React (T-2101) — ติดตั้งครั้งเดียวที่ราก (app/_layout.tsx) เหนือ Stack ทั้งหมด
// start() ต่อ socket + ลงทะเบียน listener ทุก event ของห้อง · ใช้ socket ตัวเดียวของแอป (services.socket)
export default function GameProvider({
  services,
  children,
}: {
  services: Pick<Services, 'socket' | 'getPid' | 'roomSession' | 'session' | 'user'>;
  children: ReactNode;
}) {
  const store = useMemo(
    () =>
      createGameStore({
        socket: services.socket,
        getPid: services.getPid,
        roomSession: services.roomSession,
        session: services.session,
        onBetaFrameGranted: () => void services.user.refresh(),
      }),
    [services.socket, services.getPid, services.roomSession, services.session, services.user],
  );
  useEffect(() => store.start(), [store]);
  const state = useSyncExternalStore(store.subscribe, store.get, store.get);
  return (
    <GameStateContext.Provider value={state}>
      <GameActionsContext.Provider value={store.actions}>{children}</GameActionsContext.Provider>
    </GameStateContext.Provider>
  );
}
