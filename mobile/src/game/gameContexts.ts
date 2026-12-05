import { createContext, useContext } from 'react';

import type { GameActions, GameState } from './gameStore';

// context + hook สำหรับอ่านสถานะห้อง/เกม (ย้ายจาก client/src/gameContexts.js · T-1205 → รูปจริงใน T-2101)
// สถานะแยกเป็นสอง context เพราะ actions ไม่เปลี่ยนตัวตนทุกเฟรมเหมือน state
// ไม่มี logic ตัดสินเกม (MA-13) — สถานะมาจาก event ของ server เท่านั้น (ดู gameStore.ts)
export const GameStateContext = createContext<GameState | null>(null);
export const GameActionsContext = createContext<GameActions | null>(null);

export function useGameState(): GameState {
  const ctx = useContext(GameStateContext);
  if (!ctx) throw new Error('useGameState must be used within GameProvider');
  return ctx;
}

export function useGameActions(): GameActions {
  const ctx = useContext(GameActionsContext);
  if (!ctx) throw new Error('useGameActions must be used within GameProvider');
  return ctx;
}
