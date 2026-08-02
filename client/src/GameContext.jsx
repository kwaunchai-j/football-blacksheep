import { createContext, useContext, useEffect, useReducer, useRef, useCallback } from 'react';
import { message } from 'antd';
import { socket, getOrCreatePid, saveSession, loadSession, clearSession } from './socket';

const GameStateContext = createContext(null);
const GameActionsContext = createContext(null);

const initialState = {
  pid: getOrCreatePid(),
  screen: 'home',
  code: null,
  isHost: false,
  players: [],
  myNickname: null,
  votedFor: null,
  turnTimeoutMs: 30000,
  clue: null,
  voting: null,
  result: null,
};

function clueFromGameStarted(data) {
  return {
    category: data.category,
    yourWord: data.yourWord,
    clues: [],
    currentTurnNickname: data.currentTurnNickname,
    currentTurnId: data.currentTurnId,
    isYourTurn: data.isYourTurn,
    roundNumber: data.clueRoundNumber,
    roundsRequired: data.clueRoundsRequired,
    deadline: Date.now() + data.turnTimeoutMs,
  };
}

function reducer(state, action) {
  switch (action.type) {
    case 'SET_NICKNAME':
      return { ...state, myNickname: action.nickname };

    case 'ROOM_CREATED':
      return {
        ...state,
        screen: 'lobby',
        code: action.code,
        isHost: true,
        players: action.players,
      };

    case 'ROOM_JOINED':
      return {
        ...state,
        screen: 'lobby',
        code: action.code,
        isHost: action.isHost,
        players: action.players,
      };

    case 'PLAYER_LIST_UPDATE': {
      const me = action.players.find((p) => p.id === state.pid);
      return { ...state, players: action.players, isHost: me ? me.isHost : state.isHost };
    }

    case 'GAME_STARTED':
      return {
        ...state,
        screen: 'clue',
        turnTimeoutMs: action.turnTimeoutMs,
        clue: clueFromGameStarted(action),
      };

    case 'CLUE_SUBMITTED':
      return {
        ...state,
        clue: {
          ...state.clue,
          clues: action.clues,
          currentTurnNickname: action.currentTurnNickname,
          currentTurnId: action.currentTurnId,
          isYourTurn: action.currentTurnId === state.pid,
          roundNumber: action.clueRoundNumber,
          roundsRequired: action.clueRoundsRequired,
          deadline: Date.now() + state.turnTimeoutMs,
        },
      };

    case 'CLUE_PHASE_COMPLETE':
      return {
        ...state,
        screen: 'voting',
        votedFor: null,
        voting: {
          clues: action.clues,
          players: action.players,
          votesIn: 0,
          totalPlayers: action.players.length,
          hasVoted: false,
        },
      };

    case 'VOTE_PROGRESS':
      if (!state.voting) return state;
      return { ...state, voting: { ...state.voting, votesIn: action.votesIn, totalPlayers: action.totalPlayers } };

    case 'CAST_VOTE_LOCAL':
      return { ...state, votedFor: action.targetId };

    case 'VOTING_INCONCLUSIVE':
      return {
        ...state,
        screen: 'clue',
        votedFor: null,
        voting: null,
        clue: {
          ...state.clue,
          clues: action.clues,
          currentTurnNickname: action.currentTurnNickname,
          currentTurnId: action.currentTurnId,
          isYourTurn: action.currentTurnId === state.pid,
          roundNumber: action.clueRoundNumber,
          roundsRequired: action.clueRoundsRequired,
          deadline: Date.now() + state.turnTimeoutMs,
        },
      };

    case 'ROUND_RESULT':
      return {
        ...state,
        screen: 'result',
        result: {
          ...action.data,
          readyCount: 0,
          totalPlayers: state.players.length,
          alreadyReady: false,
          deadline: Date.now() + action.data.readyTimeoutMs,
        },
      };

    case 'READY_PROGRESS':
      if (!state.result) return state;
      return { ...state, result: { ...state.result, readyCount: action.readyCount, totalPlayers: action.totalPlayers } };

    case 'MARK_READY_LOCAL':
      if (!state.result) return state;
      return { ...state, result: { ...state.result, alreadyReady: true } };

    case 'BACK_TO_LOBBY': {
      const me = action.players.find((p) => p.id === state.pid);
      return {
        ...state,
        screen: 'lobby',
        players: action.players,
        isHost: me ? me.isHost : state.isHost,
        clue: null,
        voting: null,
        result: null,
      };
    }

    case 'ROUND_ABORTED':
      return { ...state, screen: 'lobby', clue: null, voting: null, result: null };

    case 'REJOINED': {
      const { data } = action;
      const base = {
        ...state,
        code: data.code,
        isHost: data.isHost,
        players: data.players,
      };
      if (data.status === 'lobby') {
        return { ...base, screen: 'lobby', clue: null, voting: null, result: null };
      }
      if (data.status === 'clue') {
        return {
          ...base,
          screen: 'clue',
          turnTimeoutMs: data.turnTimeoutMs,
          clue: {
            category: data.category,
            yourWord: data.yourWord,
            clues: data.clues,
            currentTurnNickname: data.currentTurnNickname,
            currentTurnId: data.currentTurnId,
            isYourTurn: data.isYourTurn,
            roundNumber: data.clueRoundNumber,
            roundsRequired: data.clueRoundsRequired,
            deadline: Date.now() + data.turnTimeoutMs,
          },
        };
      }
      if (data.status === 'voting') {
        return {
          ...base,
          screen: 'voting',
          votedFor: data.hasVoted ? 'unknown' : null,
          voting: {
            clues: data.clues,
            players: data.players,
            votesIn: data.votesIn,
            totalPlayers: data.totalPlayers,
            hasVoted: data.hasVoted,
          },
        };
      }
      if (data.status === 'reveal' && data.result) {
        return {
          ...base,
          screen: 'result',
          result: {
            ...data.result,
            readyTimeoutMs: data.readyTimeoutMs,
            readyCount: data.readyCount,
            totalPlayers: data.totalPlayers,
            alreadyReady: data.alreadyReady,
            deadline: Date.now() + data.readyTimeoutMs,
          },
        };
      }
      return base;
    }

    case 'GO_HOME':
      return { ...state, screen: 'home' };

    case 'GO_LEADERBOARD':
      return { ...state, screen: 'leaderboard' };

    default:
      return state;
  }
}

export function GameProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const nicknameRef = useRef(null);

  useEffect(() => {
    function onConnect() {
      const saved = loadSession();
      if (!saved) return;
      nicknameRef.current = saved.nickname;
      dispatch({ type: 'SET_NICKNAME', nickname: saved.nickname });
      socket.emit('rejoinRoom', { code: saved.code, pid: state.pid });
    }

    function onRejoinFailed({ message: msg }) {
      clearSession();
      message.error(msg);
      dispatch({ type: 'GO_HOME' });
    }

    function onRejoined(data) {
      dispatch({ type: 'REJOINED', data });
      message.success('เชื่อมต่อสำเร็จ กลับเข้าเกมแล้ว');
    }

    function onPlayerDisconnected({ nickname }) {
      message.warning(`${nickname} หลุดการเชื่อมต่อ กำลังรอกลับมา...`);
    }

    function onRoomCreated({ code, players }) {
      saveSession(code, nicknameRef.current);
      dispatch({ type: 'ROOM_CREATED', code, players });
    }

    function onRoomJoined({ code, players, isHost }) {
      saveSession(code, nicknameRef.current);
      dispatch({ type: 'ROOM_JOINED', code, players, isHost });
    }

    function onError({ message: msg }) {
      message.error(msg);
    }

    function onPlayerListUpdate({ players }) {
      dispatch({ type: 'PLAYER_LIST_UPDATE', players });
    }

    function onGameStarted(data) {
      dispatch({ type: 'GAME_STARTED', ...data });
    }

    function onClueSubmitted(data) {
      dispatch({ type: 'CLUE_SUBMITTED', ...data });
    }

    function onClueTimedOut({ skippedNickname }) {
      message.info(`${skippedNickname} หมดเวลาใบ้ ข้ามไปคนถัดไป`);
    }

    function onCluePhaseComplete({ clues, players }) {
      dispatch({ type: 'CLUE_PHASE_COMPLETE', clues, players });
    }

    function onVoteProgress({ votesIn, totalPlayers }) {
      dispatch({ type: 'VOTE_PROGRESS', votesIn, totalPlayers });
    }

    function onVotingInconclusive(data) {
      message.info('โหวตไม่ชี้ขาด (เสมอ หรือข้ามเยอะเกินไป) ไปให้คำใบ้กันต่ออีก 2 รอบ!');
      dispatch({ type: 'VOTING_INCONCLUSIVE', ...data });
    }

    function onRoundResult(data) {
      dispatch({ type: 'ROUND_RESULT', data });
    }

    function onReadyProgress({ readyCount, totalPlayers }) {
      dispatch({ type: 'READY_PROGRESS', readyCount, totalPlayers });
    }

    function onBackToLobby({ players }) {
      dispatch({ type: 'BACK_TO_LOBBY', players });
    }

    function onRoundAborted({ message: msg }) {
      message.warning(msg);
      dispatch({ type: 'ROUND_ABORTED' });
    }

    socket.on('connect', onConnect);
    socket.on('rejoinFailed', onRejoinFailed);
    socket.on('rejoined', onRejoined);
    socket.on('playerDisconnected', onPlayerDisconnected);
    socket.on('roomCreated', onRoomCreated);
    socket.on('roomJoined', onRoomJoined);
    socket.on('roomError', onError);
    socket.on('gameError', onError);
    socket.on('playerListUpdate', onPlayerListUpdate);
    socket.on('gameStarted', onGameStarted);
    socket.on('clueSubmitted', onClueSubmitted);
    socket.on('clueTimedOut', onClueTimedOut);
    socket.on('cluePhaseComplete', onCluePhaseComplete);
    socket.on('voteProgress', onVoteProgress);
    socket.on('votingInconclusive', onVotingInconclusive);
    socket.on('roundResult', onRoundResult);
    socket.on('readyProgress', onReadyProgress);
    socket.on('backToLobby', onBackToLobby);
    socket.on('roundAborted', onRoundAborted);

    return () => {
      socket.off('connect', onConnect);
      socket.off('rejoinFailed', onRejoinFailed);
      socket.off('rejoined', onRejoined);
      socket.off('playerDisconnected', onPlayerDisconnected);
      socket.off('roomCreated', onRoomCreated);
      socket.off('roomJoined', onRoomJoined);
      socket.off('roomError', onError);
      socket.off('gameError', onError);
      socket.off('playerListUpdate', onPlayerListUpdate);
      socket.off('gameStarted', onGameStarted);
      socket.off('clueSubmitted', onClueSubmitted);
      socket.off('clueTimedOut', onClueTimedOut);
      socket.off('cluePhaseComplete', onCluePhaseComplete);
      socket.off('voteProgress', onVoteProgress);
      socket.off('votingInconclusive', onVotingInconclusive);
      socket.off('roundResult', onRoundResult);
      socket.off('readyProgress', onReadyProgress);
      socket.off('backToLobby', onBackToLobby);
      socket.off('roundAborted', onRoundAborted);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createRoom = useCallback((nickname) => {
    nicknameRef.current = nickname;
    dispatch({ type: 'SET_NICKNAME', nickname });
    socket.emit('createRoom', { nickname, pid: state.pid });
  }, [state.pid]);

  const joinRoom = useCallback((code, nickname) => {
    nicknameRef.current = nickname;
    dispatch({ type: 'SET_NICKNAME', nickname });
    socket.emit('joinRoom', { code, nickname, pid: state.pid });
  }, [state.pid]);

  const startRound = useCallback(() => socket.emit('startRound'), []);

  const submitClue = useCallback((clue) => socket.emit('submitClue', clue), []);

  const submitVote = useCallback((targetId) => {
    dispatch({ type: 'CAST_VOTE_LOCAL', targetId });
    socket.emit('submitVote', targetId);
  }, []);

  const markReady = useCallback(() => {
    dispatch({ type: 'MARK_READY_LOCAL' });
    socket.emit('readyForNextRound');
  }, []);

  const playAgain = useCallback(() => socket.emit('playAgain'), []);

  const goLeaderboard = useCallback(() => dispatch({ type: 'GO_LEADERBOARD' }), []);
  const goHome = useCallback(() => dispatch({ type: 'GO_HOME' }), []);

  const actions = {
    createRoom,
    joinRoom,
    startRound,
    submitClue,
    submitVote,
    markReady,
    playAgain,
    goLeaderboard,
    goHome,
  };

  return (
    <GameStateContext.Provider value={state}>
      <GameActionsContext.Provider value={actions}>{children}</GameActionsContext.Provider>
    </GameStateContext.Provider>
  );
}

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
