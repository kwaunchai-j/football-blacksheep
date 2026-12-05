import { createContext, useContext } from 'react';

// context objects + hook สำหรับอ่านค่า แยกออกมาจาก GameContext.jsx ที่เป็นตัว provider
// เหตุผล: ไฟล์ที่ export ทั้งคอมโพเนนต์และสิ่งที่ไม่ใช่คอมโพเนนต์ทำให้ Fast Refresh ของ Vite
// โหลดทั้งโมดูลใหม่แทนการอัปเดตเฉพาะคอมโพเนนต์ (react-refresh/only-export-components)
// สถานะถูกแยกเป็นสอง context เพราะ actions ไม่เปลี่ยนตัวตนทุกเฟรมเหมือน state
export const GameStateContext = createContext(null);
export const GameActionsContext = createContext(null);

export function useGameState() {
  const ctx = useContext(GameStateContext);
  if (!ctx) throw new Error('useGameState must be used within GameProvider');
  return ctx;
}

export function useGameActions() {
  const ctx = useContext(GameActionsContext);
  if (!ctx) throw new Error('useGameActions must be used within GameProvider');
  return ctx;
}
