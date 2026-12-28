// สัญญา (contract) ของช่องทาง realtime ระหว่าง client กับ server อยู่ที่ไฟล์นี้ที่เดียว
// ชื่อ event ต้องตรงกับที่ client ใช้ใน client/src/GameContext.jsx เป๊ะๆ

// client -> server
const CLIENT_EVENTS = {
  CREATE_ROOM: 'createRoom',
  JOIN_ROOM: 'joinRoom',
  REJOIN_ROOM: 'rejoinRoom',
  LEAVE_ROOM: 'leaveRoom',
  DISCONNECT: 'disconnect',
  START_ROUND: 'startRound',
  // รายงานผู้เล่นในห้องเดียวกัน — guest กดได้ (design.md MD-5) · ผลคือ log ให้คนดู ไม่มีอะไรอัตโนมัติ (MD-6)
  REPORT_PLAYER: 'reportPlayer',
  // บล็อกผู้เล่นในห้องเดียวกันด้วย pid (design.md BL-1) — guest กดได้ · payload { targetId }
  BLOCK_PLAYER: 'blockPlayer',
  // คิวสุ่มหาผู้เล่น (design.md §3.11) — สมาชิกเท่านั้น
  JOIN_QUEUE: 'joinQueue',
  LEAVE_QUEUE: 'leaveQueue',
  READY_FOR_NEXT_ROUND: 'readyForNextRound',
  PLAY_AGAIN: 'playAgain',
  // โหมดแกะดำ
  SUBMIT_CLUE: 'submitClue',
  SKIP_TURN: 'skipTurn',
  SUBMIT_VOTE: 'submitVote',
  // โหมดทายคำถาม
  SUBMIT_ANSWER: 'submitAnswer',
  // โหมดใครคือใคร
  WHOAMI_ASK_QUESTION: 'whoamiAskQuestion',
  WHOAMI_ANSWER_QUESTION: 'whoamiAnswerQuestion',
  WHOAMI_SUBMIT_GUESS: 'whoamiSubmitGuess',
};

// server -> client
const SERVER_EVENTS = {
  ROOM_CREATED: 'roomCreated',
  ROOM_JOINED: 'roomJoined',
  REJOINED: 'rejoined',
  REJOIN_FAILED: 'rejoinFailed',
  PLAYER_LIST_UPDATE: 'playerListUpdate',
  PLAYER_DISCONNECTED: 'playerDisconnected',
  GAME_ERROR: 'gameError',
  ROUND_ABORTED: 'roundAborted',
  BACK_TO_LOBBY: 'backToLobby',
  READY_PROGRESS: 'readyProgress',
  // หัวห้องถูกหักค่าเข้าโหมด hard ตอนเกมเริ่ม — ส่งให้หัวห้องคนเดียว
  HARD_MODE_CHARGED: 'hardModeCharged',
  // ตอบกลับผู้รายงานคนเดียว — ข้อความต้องไม่สัญญาว่าจะมีการลงโทษ (design.md R-13)
  PLAYER_REPORTED: 'playerReported',
  // ส่งให้ผู้บล็อกคนเดียว — ผู้ถูกบล็อกไม่ได้รับอะไรเลย (BL-1 · BL-4)
  PLAYER_BLOCKED: 'playerBlocked', // { targetId }
  BLOCKED_PLAYERS: 'blockedPlayers', // { pids, nicknames } = คนที่ผู้รับบล็อกไว้ (pid + ชื่อในห้อง · รวมคนที่ออกระหว่างเกม) ให้แอปซ่อน
  // คิวสุ่มหาผู้เล่น
  QUEUE_UPDATE: 'queueUpdate', // สถานะรอ (ส่งให้คนในคิวแต่ละคน)
  QUEUE_LEFT: 'queueLeft',
  MATCH_FOUND: 'matchFound', // จับคู่ได้ + หักค่าเข้าแล้ว + เกมกำลังเริ่ม (payload เหมือน roomJoined + matchmade/balance)
  MATCH_FAILED: 'matchFailed', // จับคู่แล้วเริ่มไม่ได้ (คนหลุด/เหรียญไม่พอ) — ไม่มีใครถูกหัก
  // โหมดแกะดำ
  GAME_STARTED: 'gameStarted',
  CLUE_SUBMITTED: 'clueSubmitted',
  CLUE_TIMED_OUT: 'clueTimedOut',
  CLUE_PHASE_COMPLETE: 'cluePhaseComplete',
  VOTE_PROGRESS: 'voteProgress',
  VOTE_RETURNED: 'voteReturned', // คนที่คุณโหวตออกจากห้อง โหวตใหม่ได้ — ส่งเฉพาะเจ้าตัว { message }
  VOTING_INCONCLUSIVE: 'votingInconclusive',
  ROUND_RESULT: 'roundResult',
  // โหมดทายคำถาม
  QUIZ_QUESTION: 'quizQuestion',
  QUIZ_QUESTION_REVEAL: 'quizQuestionReveal',
  QUIZ_FINISHED: 'quizFinished',
  ANSWER_PROGRESS: 'answerProgress',
  // โหมดใครคือใคร
  WHOAMI_ROUND_STARTED: 'whoamiRoundStarted',
  WHOAMI_TURN_UPDATE: 'whoamiTurnUpdate',
  WHOAMI_REVEAL: 'whoamiReveal',
  // ยอดเหรียญเปลี่ยน (เหรียญจากโฆษณา rewarded ผ่าน SSV · AD-3) — ส่งเข้า room user:<id> ของเจ้าของคนเดียว payload { balance, coins }
  WALLET_UPDATED: 'walletUpdated',
  // เพิ่งได้กรอบ beta ครั้งแรกหลังเกมห้องจบ (RM-17 · T-2722) — ส่งเข้า room user:<id> ของผู้ได้คนเดียว payload { frameCode } ไม่อยู่ใน payload ผลเกมของห้อง
  BETA_FRAME_GRANTED: 'betaFrameGranted',
};

module.exports = { CLIENT_EVENTS, SERVER_EVENTS };
