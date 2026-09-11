import { createContext, useContext, useEffect, useReducer, useRef, useCallback } from 'react';
import { message } from 'antd';
import {
  socket,
  getOrCreatePid,
  saveSession,
  loadSession,
  clearSession,
  reconnectSocket,
  saveGuestRoomPass,
  loadGuestRoomPass,
} from './socket';
import { fetchMe, logout as logoutRequest } from './auth';
import { fetchFrameCatalog } from './profile';

const GameStateContext = createContext(null);
const GameActionsContext = createContext(null);

const initialState = {
  pid: getOrCreatePid(),
  // { id, email, displayName, publicName, coins, avatar } — null = ยังไม่ได้ล็อกอิน (guest)
  // displayName = ชื่อจริงจาก Google ใช้โชว์ให้ "เจ้าตัว" ดูบนการ์ดโปรไฟล์เท่านั้น
  // publicName = ชื่อที่คนอื่นเห็น (ตารางคะแนน + ค่าตั้งต้นของชื่อเล่นในห้อง)
  user: null,
  authChecked: false, // true หลังเช็ค /api/auth/me ครั้งแรกจบแล้ว (กันปุ่มกระพริบตอนโหลดหน้า)
  // code -> asset_url ของกรอบที่มีไฟล์รูปจริง (กรอบที่วาดด้วย CSS ไม่มีแถวที่นี่)
  // โหลดครั้งเดียวตอนเปิดเว็บ เพราะ playerList ส่งมาแค่ frameCode และทุกหน้าจอต้องแปลงเป็นรูปให้ได้ทันที
  frameAssets: {},
  // สิทธิ์สร้างห้อง 1 ครั้งของ guest ที่แลกมาจากการดูโฆษณา (สมาชิกใช้เหรียญแทน ไม่ต้องใช้ค่านี้)
  guestRoomPass: loadGuestRoomPass(),
  screen: 'home',
  code: null,
  mode: null, // 'blacksheep' | 'quiz' — ตั้งตอนสร้าง/เข้าห้อง คงที่ตลอดอายุห้อง
  clueRoundsSetting: 3, // จำนวนรอบใบ้ที่ host ตั้งไว้ (เฉพาะโหมดแกะดำ) คนละตัวกับ clue.roundsRequired ที่อาจขยับชั่วคราวตอนโหวตไม่ชี้ขาด
  isHost: false,
  players: [],
  myNickname: null,
  votedFor: null,
  turnTimeoutMs: 30000,
  clue: null,
  voting: null,
  result: null,
  quiz: null,
  quizReveal: null,
  quizFinal: null,
  whoami: null,
  whoamiReveal: null,
};

// state ของ "รอบที่กำลังเล่น" ทุกโหมด — ต้องล้างพร้อมกันทุกตัวเสมอเวลากลับห้องรอ/ออกห้อง/รอบถูกยกเลิก
// (ลืมล้างตัวใดตัวหนึ่ง = หน้าจอของโหมดเก่าค้างข้ามห้อง)
const CLEARED_ROUND_STATE = {
  clue: null,
  voting: null,
  result: null,
  quiz: null,
  quizReveal: null,
  quizFinal: null,
  whoami: null,
  whoamiReveal: null,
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

    case 'SET_USER':
      return { ...state, user: action.user, authChecked: true };

    // อัปเดต user หลังเปลี่ยนรูป/กรอบ — ไม่ใช้ SET_USER ด้วยเหตุผลเดียวกับ SET_COINS
    // (SET_USER ผูกกับการต่อ socket ใหม่ ซึ่งจะเตะผู้เล่นออกจากห้องที่นั่งอยู่)
    case 'SET_PROFILE':
      return state.user ? { ...state, user: { ...state.user, ...action.user } } : state;

    case 'SET_FRAME_ASSETS':
      return { ...state, frameAssets: action.frameAssets };

    // อัปเดตเฉพาะยอดเหรียญ (เช่นหลังดูโฆษณาจบ) — ไม่ใช้ SET_USER เพราะการตั้ง user ใหม่
    // ผูกกับการต่อ socket ใหม่ ซึ่งจะเตะผู้เล่นออกจากห้องที่นั่งอยู่โดยไม่จำเป็น
    case 'SET_COINS':
      return state.user ? { ...state, user: { ...state.user, coins: action.coins } } : state;

    case 'SET_GUEST_PASS':
      return { ...state, guestRoomPass: action.pass };

    case 'ROOM_CREATED':
      return {
        ...state,
        screen: 'lobby',
        code: action.code,
        mode: action.mode,
        clueRoundsSetting: action.clueRoundsRequired ?? state.clueRoundsSetting,
        isHost: true,
        players: action.players,
        user: action.coinBalance != null && state.user ? { ...state.user, coins: action.coinBalance } : state.user,
        guestRoomPass: null, // สร้างห้องสำเร็จ = บัตรผ่านถูกใช้ไปแล้ว
      };

    case 'ROOM_JOINED':
      return {
        ...state,
        screen: 'lobby',
        code: action.code,
        mode: action.mode,
        clueRoundsSetting: action.clueRoundsRequired ?? state.clueRoundsSetting,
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
      if (state.result) {
        return { ...state, result: { ...state.result, readyCount: action.readyCount, totalPlayers: action.totalPlayers } };
      }
      if (state.whoamiReveal) {
        return { ...state, whoamiReveal: { ...state.whoamiReveal, readyCount: action.readyCount, totalPlayers: action.totalPlayers } };
      }
      return state;

    case 'MARK_READY_LOCAL':
      if (state.result) return { ...state, result: { ...state.result, alreadyReady: true } };
      if (state.whoamiReveal) return { ...state, whoamiReveal: { ...state.whoamiReveal, alreadyReady: true } };
      return state;

    case 'BACK_TO_LOBBY': {
      const me = action.players.find((p) => p.id === state.pid);
      return {
        ...state,
        ...CLEARED_ROUND_STATE,
        screen: 'lobby',
        players: action.players,
        isHost: me ? me.isHost : state.isHost,
        votedFor: null,
      };
    }

    case 'ROUND_ABORTED':
      return { ...state, ...CLEARED_ROUND_STATE, screen: 'lobby', votedFor: null };

    case 'QUIZ_QUESTION':
      return {
        ...state,
        screen: 'question',
        quizReveal: null,
        quiz: {
          questionIndex: action.questionIndex,
          totalQuestions: action.totalQuestions,
          question: action.question,
          choices: action.choices,
          category: action.category,
          timeoutMs: action.timeoutMs,
          deadline: Date.now() + action.timeoutMs,
          myAnswer: null,
          answersIn: 0,
          totalPlayers: state.players.length,
        },
      };

    case 'ANSWER_PROGRESS':
      if (!state.quiz) return state;
      return { ...state, quiz: { ...state.quiz, answersIn: action.answersIn, totalPlayers: action.totalPlayers } };

    case 'SUBMIT_ANSWER_LOCAL':
      if (!state.quiz) return state;
      return { ...state, quiz: { ...state.quiz, myAnswer: action.choice } };

    case 'QUIZ_REVEAL':
      return { ...state, screen: 'quizReveal', quizReveal: action.data };

    case 'QUIZ_FINISHED':
      return { ...state, screen: 'quizFinished', quizFinal: { scoreboard: action.scoreboard } };

    case 'WHOAMI_ROUND_STARTED':
      return {
        ...state,
        screen: 'whoamiTurn',
        whoamiReveal: null,
        whoami: {
          others: action.others,
          entityChoices: action.entityChoices,
          currentTurnId: action.currentTurnId,
          currentTurnNickname: action.currentTurnNickname,
          nextTargetId: action.nextTargetId,
          nextTargetNickname: action.nextTargetNickname,
          pendingQuestion: action.pendingQuestion,
          questionLog: action.questionLog,
          finishedPids: action.finishedPids,
          turnsTaken: action.turnsTaken,
          maxTurns: action.maxTurns,
          turnTimeoutMs: action.turnTimeoutMs,
          deadline: Date.now() + action.turnTimeoutMs,
        },
      };

    case 'WHOAMI_TURN_UPDATE':
      if (!state.whoami) return state;
      return {
        ...state,
        whoami: {
          ...state.whoami,
          currentTurnId: action.currentTurnId,
          currentTurnNickname: action.currentTurnNickname,
          nextTargetId: action.nextTargetId,
          nextTargetNickname: action.nextTargetNickname,
          pendingQuestion: action.pendingQuestion,
          questionLog: action.questionLog,
          finishedPids: action.finishedPids,
          turnsTaken: action.turnsTaken,
          deadline: Date.now() + action.turnTimeoutMs,
        },
      };

    case 'WHOAMI_REVEAL':
      return {
        ...state,
        screen: 'whoamiReveal',
        whoami: null,
        whoamiReveal: {
          ...action.data,
          readyCount: 0,
          totalPlayers: state.players.length,
          alreadyReady: false,
          deadline: Date.now() + action.data.readyTimeoutMs,
        },
      };

    case 'REJOINED': {
      const { data } = action;
      const base = {
        ...state,
        code: data.code,
        mode: data.mode,
        clueRoundsSetting: data.clueRoundsRequired ?? state.clueRoundsSetting,
        isHost: data.isHost,
        players: data.players,
      };
      if (data.status === 'lobby') {
        return { ...base, ...CLEARED_ROUND_STATE, screen: 'lobby', votedFor: null };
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
      if (data.status === 'question') {
        return {
          ...base,
          screen: 'question',
          quiz: {
            questionIndex: data.questionIndex,
            totalQuestions: data.totalQuestions,
            question: data.question,
            choices: data.choices,
            category: data.category,
            timeoutMs: data.timeoutMs,
            deadline: Date.now() + data.timeoutMs,
            myAnswer: data.hasAnswered ? 'unknown' : null,
            answersIn: 0,
            totalPlayers: data.players.length,
          },
        };
      }
      if (data.status === 'question_reveal') {
        return { ...base, screen: 'quizReveal', quizReveal: data.reveal };
      }
      if (data.status === 'quiz_over') {
        return { ...base, screen: 'quizFinished', quizFinal: { scoreboard: data.scoreboard } };
      }
      if (data.status === 'whoami_turn') {
        return {
          ...base,
          screen: 'whoamiTurn',
          whoami: {
            others: data.others,
            entityChoices: data.entityChoices,
            currentTurnId: data.currentTurnId,
            currentTurnNickname: data.currentTurnNickname,
            nextTargetId: data.nextTargetId,
            nextTargetNickname: data.nextTargetNickname,
            pendingQuestion: data.pendingQuestion,
            questionLog: data.questionLog,
            finishedPids: data.finishedPids,
            turnsTaken: data.turnsTaken,
            maxTurns: data.maxTurns,
            turnTimeoutMs: data.turnTimeoutMs,
            deadline: Date.now() + data.turnTimeoutMs,
          },
        };
      }
      if (data.status === 'whoami_reveal') {
        return {
          ...base,
          screen: 'whoamiReveal',
          whoamiReveal: {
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

    case 'LEAVE_ROOM':
      return {
        ...state,
        ...CLEARED_ROUND_STATE,
        screen: 'home',
        code: null,
        mode: null,
        isHost: false,
        players: [],
        votedFor: null,
      };

    default:
      return state;
  }
}

export function GameProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const nicknameRef = useRef(null);
  const codeRef = useRef(state.code);
  const startRoundGuardRef = useRef(null);

  useEffect(() => {
    codeRef.current = state.code;
  }, [state.code]);

  // แคตตาล็อกกรอบ: โหลดครั้งเดียวตอนเปิดเว็บ ไม่ต้องล็อกอิน (guest ก็ต้องเห็นกรอบของคนอื่นในห้อง)
  // โหลดไม่สำเร็จไม่ควรทำให้อะไรพัง — แค่ตกกลับไปวาดกรอบด้วยสูตร CSS ซึ่งเป็นกรณีปกติของกรอบส่วนใหญ่อยู่แล้ว
  useEffect(() => {
    fetchFrameCatalog()
      .then(({ frames }) => {
        const frameAssets = {};
        for (const frame of frames) if (frame.assetUrl) frameAssets[frame.code] = frame.assetUrl;
        dispatch({ type: 'SET_FRAME_ASSETS', frameAssets });
      })
      .catch(() => {});
  }, []);

  // เช็ค session ค้างตอนเปิดเว็บ (ล็อกอินด้วย Google ไว้แล้ว cookie ยังไม่หมดอายุ)
  useEffect(() => {
    fetchMe()
      .then(({ user }) => dispatch({ type: 'SET_USER', user }))
      .catch(() => dispatch({ type: 'SET_USER', user: null }));
  }, []);

  // เผื่อ event ตอบกลับ (เช่น gameStarted) หลุดหายไประหว่างทาง (เน็ตกระตุก/race condition อื่นๆ)
  // ถ้ากดเริ่มเกมแล้วไม่มีอะไรเกิดขึ้นภายในเวลานี้ ให้ sync สถานะจริงจากเซิร์ฟเวอร์เองแทนที่จะค้างรอเฉยๆ
  function scheduleStartRoundGuard() {
    clearStartRoundGuard();
    startRoundGuardRef.current = setTimeout(() => {
      startRoundGuardRef.current = null;
      const saved = loadSession();
      if (codeRef.current && saved) {
        socket.emit('rejoinRoom', { code: codeRef.current, pid: state.pid, rejoinToken: saved.rejoinToken });
      }
    }, 5000);
  }

  function clearStartRoundGuard() {
    if (startRoundGuardRef.current) {
      clearTimeout(startRoundGuardRef.current);
      startRoundGuardRef.current = null;
    }
  }

  useEffect(() => {
    function onConnect() {
      const saved = loadSession();
      if (!saved) return;
      nicknameRef.current = saved.nickname;
      dispatch({ type: 'SET_NICKNAME', nickname: saved.nickname });
      socket.emit('rejoinRoom', { code: saved.code, pid: state.pid, rejoinToken: saved.rejoinToken });
    }

    function onRejoinFailed({ message: msg }) {
      clearSession();
      message.error(msg);
      dispatch({ type: 'GO_HOME' });
    }

    function onRejoined(data) {
      clearStartRoundGuard();
      dispatch({ type: 'REJOINED', data });
      message.success('เชื่อมต่อสำเร็จ กลับเข้าเกมแล้ว');
    }

    function onPlayerDisconnected({ nickname }) {
      message.warning(`${nickname} หลุดการเชื่อมต่อ กำลังรอกลับมา...`);
    }

    function onRoomCreated({ code, players, mode, clueRoundsRequired, rejoinToken, coinBalance }) {
      saveSession(code, nicknameRef.current, rejoinToken);
      saveGuestRoomPass(null); // สมาชิกจ่ายด้วยเหรียญ / guest เพิ่งใช้บัตรผ่านไป — ทั้งสองทางไม่เหลือสิทธิ์ค้าง
      // coinBalance เป็น null ถ้าคนสร้างเป็น guest (จ่ายด้วยโฆษณา ไม่มีกระเป๋าเหรียญ)
      dispatch({ type: 'ROOM_CREATED', code, players, mode, clueRoundsRequired, coinBalance });
    }

    function onRoomJoined({ code, players, isHost, mode, clueRoundsRequired, rejoinToken }) {
      saveSession(code, nicknameRef.current, rejoinToken);
      dispatch({ type: 'ROOM_JOINED', code, players, isHost, mode, clueRoundsRequired });
    }

    function onError({ message: msg }) {
      clearStartRoundGuard();
      message.error(msg);
    }

    function onPlayerListUpdate({ players }) {
      dispatch({ type: 'PLAYER_LIST_UPDATE', players });
    }

    function onGameStarted(data) {
      clearStartRoundGuard();
      dispatch({ type: 'GAME_STARTED', ...data });
    }

    function onClueSubmitted(data) {
      dispatch({ type: 'CLUE_SUBMITTED', ...data });
    }

    function onClueTimedOut({ skippedNickname, voluntary }) {
      message.info(voluntary ? `${skippedNickname} ข้ามตาตัวเอง` : `${skippedNickname} หมดเวลาใบ้ ข้ามไปคนถัดไป`);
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

    function onQuizQuestion(data) {
      clearStartRoundGuard();
      dispatch({ type: 'QUIZ_QUESTION', ...data });
    }

    function onAnswerProgress({ answersIn, totalPlayers }) {
      dispatch({ type: 'ANSWER_PROGRESS', answersIn, totalPlayers });
    }

    function onQuizQuestionReveal(data) {
      dispatch({ type: 'QUIZ_REVEAL', data });
    }

    function onQuizFinished({ scoreboard }) {
      dispatch({ type: 'QUIZ_FINISHED', scoreboard });
    }

    function onWhoamiRoundStarted(data) {
      clearStartRoundGuard();
      dispatch({ type: 'WHOAMI_ROUND_STARTED', ...data });
    }

    function onWhoamiTurnUpdate(data) {
      dispatch({ type: 'WHOAMI_TURN_UPDATE', ...data });
    }

    function onWhoamiReveal(data) {
      dispatch({ type: 'WHOAMI_REVEAL', data });
    }

    // ปิดห้องทิ้งก่อนเริ่มเกม server คืนสิทธิ์ที่แลกมาจากโฆษณาให้ (คู่ขนานกับการคืนเหรียญของสมาชิก)
    function onGuestPassRestored({ pass }) {
      saveGuestRoomPass(pass);
      dispatch({ type: 'SET_GUEST_PASS', pass });
      message.info('คืนสิทธิ์สร้างห้องให้แล้ว เพราะห้องถูกปิดก่อนเริ่มเกม');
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
    socket.on('guestPassRestored', onGuestPassRestored);
    socket.on('backToLobby', onBackToLobby);
    socket.on('roundAborted', onRoundAborted);
    socket.on('quizQuestion', onQuizQuestion);
    socket.on('answerProgress', onAnswerProgress);
    socket.on('quizQuestionReveal', onQuizQuestionReveal);
    socket.on('quizFinished', onQuizFinished);
    socket.on('whoamiRoundStarted', onWhoamiRoundStarted);
    socket.on('whoamiTurnUpdate', onWhoamiTurnUpdate);
    socket.on('whoamiReveal', onWhoamiReveal);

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
      socket.off('quizQuestion', onQuizQuestion);
      socket.off('answerProgress', onAnswerProgress);
      socket.off('quizQuestionReveal', onQuizQuestionReveal);
      socket.off('quizFinished', onQuizFinished);
      socket.off('whoamiRoundStarted', onWhoamiRoundStarted);
      socket.off('whoamiTurnUpdate', onWhoamiTurnUpdate);
      socket.off('whoamiReveal', onWhoamiReveal);
      socket.off('guestPassRestored', onGuestPassRestored);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // roomPass ใช้เฉพาะตอนไม่ได้ล็อกอิน — server มองข้ามค่านี้ไปเลยถ้า socket มี session ของสมาชิกอยู่
  const createRoom = useCallback(
    (nickname, mode, clueRounds) => {
      nicknameRef.current = nickname;
      dispatch({ type: 'SET_NICKNAME', nickname });
      socket.emit('createRoom', {
        nickname,
        pid: state.pid,
        mode,
        clueRounds,
        roomPass: state.user ? undefined : state.guestRoomPass || undefined,
      });
    },
    [state.pid, state.user, state.guestRoomPass]
  );

  const joinRoom = useCallback((code, nickname) => {
    nicknameRef.current = nickname;
    dispatch({ type: 'SET_NICKNAME', nickname });
    socket.emit('joinRoom', { code, nickname, pid: state.pid });
  }, [state.pid]);

  const startRound = useCallback(() => {
    socket.emit('startRound');
    scheduleStartRoundGuard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitClue = useCallback((clue) => socket.emit('submitClue', clue), []);

  const skipTurn = useCallback(() => socket.emit('skipTurn'), []);

  const submitVote = useCallback((targetId) => {
    dispatch({ type: 'CAST_VOTE_LOCAL', targetId });
    socket.emit('submitVote', targetId);
  }, []);

  const markReady = useCallback(() => {
    dispatch({ type: 'MARK_READY_LOCAL' });
    socket.emit('readyForNextRound');
  }, []);

  const submitAnswer = useCallback((choice) => {
    dispatch({ type: 'SUBMIT_ANSWER_LOCAL', choice });
    socket.emit('submitAnswer', choice);
  }, []);

  const askQuestion = useCallback((targetId, question) => socket.emit('whoamiAskQuestion', { targetId, question }), []);
  const answerQuestion = useCallback((answer) => socket.emit('whoamiAnswerQuestion', answer), []);
  const submitGuess = useCallback((entityId) => socket.emit('whoamiSubmitGuess', entityId), []);

  const playAgain = useCallback(() => socket.emit('playAgain'), []);

  const leaveRoom = useCallback(() => {
    clearStartRoundGuard();
    socket.emit('leaveRoom');
    clearSession();
    dispatch({ type: 'LEAVE_ROOM' });
  }, []);

  const goLeaderboard = useCallback(() => dispatch({ type: 'GO_LEADERBOARD' }), []);
  const goHome = useCallback(() => dispatch({ type: 'GO_HOME' }), []);

  // เรียกตอนเพิ่งล็อกอินสำเร็จ — ต้องต่อ socket ใหม่ให้ handshake อ่าน cookie ที่เพิ่งได้มา
  // ไม่งั้น socket.data.user ฝั่ง server จะยังเป็น null จนกว่าจะรีเฟรชหน้า (สร้างห้องไม่ได้ทั้งที่ UI บอกว่าล็อกอินแล้ว)
  const setUser = useCallback((user) => {
    dispatch({ type: 'SET_USER', user });
    reconnectSocket();
  }, []);

  // หลังดูโฆษณาจบ: อัปเดตยอดเหรียญที่การ์ดสมาชิกโดยไม่แตะ session/socket
  const setCoins = useCallback((coins) => dispatch({ type: 'SET_COINS', coins }), []);

  // หลังเปลี่ยนรูปโปรไฟล์/กรอบ — เซิร์ฟเวอร์ตอบ user ชุดเต็มกลับมาเสมอ ใช้ค่านั้นตรงๆ ไม่ต้องเดาเอง
  // คนอื่นในห้องจะยังเห็นของเดิมจนกว่าจะออกแล้วเข้าใหม่ (Room ถ่ายสำเนาอวาตาร์ไว้ตอนเข้าห้อง)
  const setProfile = useCallback((user) => dispatch({ type: 'SET_PROFILE', user }), []);

  const setGuestRoomPass = useCallback((pass) => {
    saveGuestRoomPass(pass);
    dispatch({ type: 'SET_GUEST_PASS', pass });
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } finally {
      dispatch({ type: 'SET_USER', user: null });
      reconnectSocket(); // เช่นเดียวกับตอนล็อกอิน — กัน socket.data.user ค้างเป็นบัญชีเดิมหลัง logout
    }
  }, []);

  const actions = {
    createRoom,
    joinRoom,
    startRound,
    submitClue,
    skipTurn,
    submitVote,
    submitAnswer,
    askQuestion,
    answerQuestion,
    submitGuess,
    markReady,
    leaveRoom,
    playAgain,
    goLeaderboard,
    goHome,
    setUser,
    setCoins,
    setProfile,
    setGuestRoomPass,
    logout,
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
