import { lazy, Suspense } from 'react';
import { Spin } from 'antd';
import { useGameState } from './gameContexts';
import HomeScreen from './screens/HomeScreen';
import SetNameScreen from './screens/SetNameScreen';
import { LeaveRoomButton } from './components/mobile';

// หน้าแรกโหลดมาพร้อมหน้าเว็บ ส่วนที่เหลือแยกเป็นไฟล์ต่างหากและโหลดตอนถูกเปิดจริง
// — ผู้เล่นที่เพิ่งเข้าเว็บไม่ต้องดาวน์โหลดโค้ดของ 10 หน้าจอระหว่างเกมก่อนเห็นอะไรเลย
// (Open Issue #7) · ทุกหน้าถูกโหลดผ่าน Suspense ตัวเดียวด้านล่าง
const LobbyScreen = lazy(() => import('./screens/LobbyScreen'));
const QueueScreen = lazy(() => import('./screens/QueueScreen'));
const ClueScreen = lazy(() => import('./screens/ClueScreen'));
const VotingScreen = lazy(() => import('./screens/VotingScreen'));
const ResultScreen = lazy(() => import('./screens/ResultScreen'));
const LeaderboardScreen = lazy(() => import('./screens/LeaderboardScreen'));
const QuestionScreen = lazy(() => import('./screens/QuestionScreen'));
const QuizRevealScreen = lazy(() => import('./screens/QuizRevealScreen'));
const QuizFinishedScreen = lazy(() => import('./screens/QuizFinishedScreen'));
const WhoamiTurnScreen = lazy(() => import('./screens/WhoamiTurnScreen'));
const WhoamiRevealScreen = lazy(() => import('./screens/WhoamiRevealScreen'));
const HeadsUpScreen = lazy(() => import('./screens/HeadsUpScreen'));

const SCREENS = {
  home: HomeScreen,
  lobby: LobbyScreen,
  queue: QueueScreen,
  clue: ClueScreen,
  voting: VotingScreen,
  result: ResultScreen,
  leaderboard: LeaderboardScreen,
  question: QuestionScreen,
  quizReveal: QuizRevealScreen,
  quizFinished: QuizFinishedScreen,
  whoamiTurn: WhoamiTurnScreen,
  whoamiReveal: WhoamiRevealScreen,
  headsup: HeadsUpScreen,
};

// หน้าที่ไม่ต้องมีแถบลูกศรออกจากห้องด้านบน: มีหัวของตัวเอง (หน้าแรก/ห้องรอ/ตารางคะแนน/ทายนักเตะบนหัว) หรือไม่มีห้อง (คิว)
const NO_TOPBAR = new Set(['home', 'lobby', 'queue', 'leaderboard', 'headsup']);

export default function App() {
  const { screen, code, user } = useGameState();
  // สมาชิกที่ยังไม่เคยตั้งชื่อสาธารณะเองต้องตั้งก่อนทำอะไรทั้งนั้น ข้ามไม่ได้ (design.md PN-7) — แทนทุกหน้าจอ
  const mustSetName = Boolean(user) && user.publicNameSet === false;
  const Screen = mustSetName ? SetNameScreen : SCREENS[screen] || HomeScreen;
  // ระหว่างเกม (ไม่ใช่ห้องรอ/หน้าแรก/ตารางคะแนน) ต้องยังออกจากห้องได้ — ห้องรอมีลูกศรกลับของตัวเองในหัวหน้า
  const showLeave = !mustSetName && Boolean(code) && !NO_TOPBAR.has(screen);

  return (
    <div className="app-shell">
      {showLeave && (
        <div className="m-topbar">
          <LeaveRoomButton />
        </div>
      )}
      <div className="screen-enter" key={screen}>
        {/* ระหว่างรอไฟล์ของหน้าจอที่เพิ่งถูกเปิด — ปกติเห็นแค่แวบเดียวบนเน็ตปกติ */}
        <Suspense
          fallback={
            <div style={{ display: 'flex', justifyContent: 'center', padding: 48 }}>
              <Spin size="large" />
            </div>
          }
        >
          <Screen />
        </Suspense>
      </div>
    </div>
  );
}
