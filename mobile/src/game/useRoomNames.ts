// ชื่อที่จอในห้องต้องแสดง (F-18 UX-67): คนที่บล็อกถูกซ่อนจนกว่าจะแตะดู · สิ่งที่แตะดูแล้วจำไว้จนออกจากจอนั้น (ไม่ส่ง server ไม่เก็บถาวร)
import { useState } from 'react';

import { nameStatus } from './blockState';
import { useGameState } from './gameContexts';

export type Who = {
  /** ข้อความที่แสดงได้ — '' เมื่อ pending */
  name: string;
  /** ยังไม่รู้ว่าบล็อกไว้ไหม (รอ blockedPlayers) — ห้ามวาดชื่อ รูป หรือคำใบ้ */
  pending: boolean;
  /** บล็อกไว้ (ไม่ว่าจะแตะดูแล้วหรือยัง) */
  blocked: boolean;
  /** บล็อกไว้และยังไม่ได้แตะดู — ซ่อนชื่อ รูป และกรอบ */
  covered: boolean;
  /** กุญแจของการแตะดู */
  key: string;
};

export function useRoomNames() {
  const state = useGameState();
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(() => new Set());

  const who = (pid: string | null | undefined, nickname: string): Who => {
    const s = nameStatus(state, pid, nickname);
    const base = { key: nickname, pending: false, blocked: false, covered: false };
    if (s.status === 'pending') return { ...base, name: '', pending: true };
    if (s.status === 'blocked') {
      const open = revealed.has(nickname);
      return { ...base, name: open ? nickname : s.label, blocked: true, covered: !open };
    }
    return { ...base, name: nickname };
  };

  const toggle = (key: string) =>
    setRevealed((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return { who, toggle, isRevealed: (key: string) => revealed.has(key) };
}
