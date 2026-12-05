import { useRouter, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useGameState } from './gameContexts';
import type { Screen } from './gameStore';

// สถานะของห้อง (ที่ server เป็นคนเปลี่ยน) → route ของแอป · จอเกมสลับตามสถานะ ไม่ใช่ URL (client/src/App.jsx: SCREENS[screen])
export const ROUTE_FOR_SCREEN: Record<Screen, Href> = {
  home: '/',
  queue: '/queue',
  lobby: '/lobby',
  clue: '/clue',
  voting: '/voting',
  result: '/result',
  question: '/question',
  quizReveal: '/quiz-reveal',
  quizFinished: '/quiz-finished',
  whoamiTurn: '/whoami-turn',
  whoamiReveal: '/whoami-reveal',
};

// ไม่มี UI — พาไปจอที่ตรงกับ state.screen เมื่อ screen เปลี่ยน · ใช้ replace เพราะจอในห้องไม่ใช่ลำดับให้ย้อนกลับ (ออกจากห้องต้องผ่านปุ่มออก + ยืนยัน)
// ต้องอยู่ใต้ Stack ที่ผ่านด่านทางเข้าแล้ว (ก่อนนั้นจอเกมถูกซ่อนด้วย Stack.Protected)
export default function GameNavigator() {
  const { screen } = useGameState();
  const router = useRouter();
  const last = useRef<Screen>('home');
  useEffect(() => {
    if (screen === last.current) return;
    last.current = screen;
    router.replace(ROUTE_FOR_SCREEN[screen]);
  }, [screen, router]);
  return null;
}
