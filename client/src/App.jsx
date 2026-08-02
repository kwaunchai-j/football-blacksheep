import { Button } from 'antd';
import { TrophyOutlined } from '@ant-design/icons';
import { useGameState, useGameActions } from './GameContext';
import HomeScreen from './screens/HomeScreen';
import LobbyScreen from './screens/LobbyScreen';
import ClueScreen from './screens/ClueScreen';
import VotingScreen from './screens/VotingScreen';
import ResultScreen from './screens/ResultScreen';
import LeaderboardScreen from './screens/LeaderboardScreen';

const SCREENS = {
  home: HomeScreen,
  lobby: LobbyScreen,
  clue: ClueScreen,
  voting: VotingScreen,
  result: ResultScreen,
  leaderboard: LeaderboardScreen,
};

export default function App() {
  const { screen } = useGameState();
  const { goLeaderboard } = useGameActions();
  const Screen = SCREENS[screen] || HomeScreen;

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1 className="app-title">
          <span className="ball">⚽</span> แกะดำฟุตบอล
        </h1>
        <Button ghost icon={<TrophyOutlined />} onClick={goLeaderboard}>
          ตารางคะแนน
        </Button>
      </header>
      <div className="screen-enter" key={screen}>
        <Screen />
      </div>
    </div>
  );
}
