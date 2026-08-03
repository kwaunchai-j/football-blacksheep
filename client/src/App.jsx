import { Button, Modal, Space } from 'antd';
import { TrophyOutlined, LogoutOutlined, ExclamationCircleFilled } from '@ant-design/icons';
import { useGameState, useGameActions } from './GameContext';
import HomeScreen from './screens/HomeScreen';
import LobbyScreen from './screens/LobbyScreen';
import ClueScreen from './screens/ClueScreen';
import VotingScreen from './screens/VotingScreen';
import ResultScreen from './screens/ResultScreen';
import LeaderboardScreen from './screens/LeaderboardScreen';
import QuestionScreen from './screens/QuestionScreen';
import QuizRevealScreen from './screens/QuizRevealScreen';
import QuizFinishedScreen from './screens/QuizFinishedScreen';
import WhoamiTurnScreen from './screens/WhoamiTurnScreen';
import WhoamiRevealScreen from './screens/WhoamiRevealScreen';
import { NEON_PINK } from './theme';

const SCREENS = {
  home: HomeScreen,
  lobby: LobbyScreen,
  clue: ClueScreen,
  voting: VotingScreen,
  result: ResultScreen,
  leaderboard: LeaderboardScreen,
  question: QuestionScreen,
  quizReveal: QuizRevealScreen,
  quizFinished: QuizFinishedScreen,
  whoamiTurn: WhoamiTurnScreen,
  whoamiReveal: WhoamiRevealScreen,
};

export default function App() {
  const { screen, code } = useGameState();
  const { goLeaderboard, leaveRoom } = useGameActions();
  const Screen = SCREENS[screen] || HomeScreen;
  const inRoom = Boolean(code) && screen !== 'home' && screen !== 'leaderboard';

  const confirmLeave = () => {
    Modal.confirm({
      title: 'ออกจากห้องนี้?',
      icon: <ExclamationCircleFilled style={{ color: NEON_PINK }} />,
      content: 'คุณจะออกจากห้องและกลับไปหน้าแรก ถ้ากำลังเล่นอยู่รอบนี้จะดำเนินต่อไปโดยไม่มีคุณ',
      okText: 'ออกจากห้อง',
      okButtonProps: { danger: true },
      cancelText: 'ยกเลิก',
      onOk: leaveRoom,
    });
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1 className="app-title">
          <span className="ball">⚽</span> แกะดำฟุตบอล
        </h1>
        <Space>
          {inRoom && (
            <Button ghost danger icon={<LogoutOutlined />} onClick={confirmLeave}>
              ออกจากห้อง
            </Button>
          )}
          <Button ghost icon={<TrophyOutlined />} onClick={goLeaderboard}>
            ตารางคะแนน
          </Button>
        </Space>
      </header>
      <div className="screen-enter" key={screen}>
        <Screen />
      </div>
    </div>
  );
}
