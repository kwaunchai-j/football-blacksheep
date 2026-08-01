const socket = io();

function getOrCreatePid() {
  let pid = localStorage.getItem('fbs_pid');
  if (!pid) {
    pid = (window.crypto && crypto.randomUUID)
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem('fbs_pid', pid);
  }
  return pid;
}

const state = {
  pid: getOrCreatePid(),
  code: null,
  isHost: false,
  players: [], // {id, nickname, isHost, connected}
  myNickname: null,
  votedFor: null,
  turnTimeoutMs: 30000,
};

const $ = (id) => document.getElementById(id);

function saveSession() {
  localStorage.setItem('fbs_room', JSON.stringify({ code: state.code, nickname: state.myNickname }));
}

function clearSession() {
  localStorage.removeItem('fbs_room');
}

// เมื่อ socket ต่อ (ครั้งแรก หรือหลังเน็ตหลุดแล้วต่อกลับอัตโนมัติ) ถ้ามีห้องเดิมค้างอยู่ให้พยายามกลับเข้าไปใหม่
socket.on('connect', () => {
  const saved = localStorage.getItem('fbs_room');
  if (!saved) return;
  try {
    const { code, nickname } = JSON.parse(saved);
    if (!code || !nickname) throw new Error('invalid');
    state.myNickname = nickname;
    socket.emit('rejoinRoom', { code, pid: state.pid });
  } catch (err) {
    clearSession();
  }
});

socket.on('rejoinFailed', ({ message }) => {
  clearSession();
  toast(message);
  showScreen('screen-home');
});

socket.on('rejoined', (data) => {
  state.code = data.code;
  state.isHost = data.isHost;
  state.players = data.players;
  toast('เชื่อมต่อสำเร็จ กลับเข้าเกมแล้ว');

  if (data.status === 'lobby') {
    renderLobby();
    showScreen('screen-lobby');
    return;
  }

  if (data.status === 'clue') {
    state.turnTimeoutMs = data.turnTimeoutMs;
    $('clueCategory').textContent = data.category;
    $('yourWord').textContent = data.yourWord;
    renderClueLog(data.clues);
    updateClueRoundProgress(data.clueRoundNumber, data.clueRoundsRequired);
    updateTurnUI(data.currentTurnNickname, data.isYourTurn);
    startClueCountdown(data.turnTimeoutMs);
    showScreen('screen-clue');
    return;
  }

  if (data.status === 'voting') {
    stopClueCountdown();
    renderVotingScreen(data.clues, data.players);
    $('voteProgress').textContent = `โหวตแล้ว ${data.votesIn}/${data.totalPlayers} คน`;
    if (data.hasVoted) {
      state.votedFor = 'unknown';
      $('skipVoteBtn').disabled = true;
      document.querySelectorAll('#voteChoices li').forEach((el) => {
        el.style.pointerEvents = 'none';
      });
    }
    showScreen('screen-voting');
    return;
  }

  if (data.status === 'reveal' && data.result) {
    stopClueCountdown();
    renderRoundResult(data.result, data.readyTimeoutMs);
    $('readyProgressText').textContent = `พร้อมแล้ว ${data.readyCount}/${data.totalPlayers} คน`;
    if (data.alreadyReady) {
      $('readyBtn').disabled = true;
      $('readyBtn').textContent = 'รอผู้เล่นคนอื่น...';
    }
    showScreen('screen-result');
  }
});

socket.on('playerDisconnected', ({ nickname }) => {
  toast(`${nickname} หลุดการเชื่อมต่อ กำลังรอกลับมา...`);
});

function showScreen(id) {
  document.querySelectorAll('.screen').forEach((el) => el.classList.remove('active'));
  $(id).classList.add('active');
}

let toastTimer = null;
function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3500);
}

function renderLobby() {
  $('lobbyCode').textContent = state.code;
  const list = $('lobbyPlayers');
  list.innerHTML = '';
  state.players.forEach((p) => {
    const li = document.createElement('li');
    const tag = p.isHost ? '<span class="host-tag">หัวห้อง</span>' : '';
    const offline = p.connected === false ? ' <span class="hint">(หลุดการเชื่อมต่อ)</span>' : '';
    li.innerHTML = `<span>${escapeHtml(p.nickname)}${offline}</span>${tag}`;
    list.appendChild(li);
  });
  $('startRoundBtn').classList.toggle('hidden', !state.isHost);
  $('lobbyHostNotice').textContent = state.isHost
    ? (state.players.length < 3 ? 'ต้องมีผู้เล่นอย่างน้อย 3 คนถึงจะเริ่มได้' : '')
    : 'รอหัวห้องเริ่มเกม...';
  $('startRoundBtn').disabled = state.players.length < 3;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ---------- หน้าแรก ----------
$('createRoomBtn').addEventListener('click', () => {
  const nickname = $('createNickname').value.trim();
  if (!nickname) return toast('กรุณาใส่ชื่อเล่น');
  state.myNickname = nickname;
  socket.emit('createRoom', { nickname, pid: state.pid });
});

$('joinRoomBtn').addEventListener('click', () => {
  const code = $('joinCode').value.trim().toUpperCase();
  const nickname = $('joinNickname').value.trim();
  if (!code || !nickname) return toast('กรุณาใส่รหัสห้องและชื่อเล่น');
  state.myNickname = nickname;
  socket.emit('joinRoom', { code, nickname, pid: state.pid });
});

socket.on('roomCreated', ({ code, players, isHost }) => {
  state.code = code;
  state.isHost = isHost;
  state.players = players;
  saveSession();
  renderLobby();
  showScreen('screen-lobby');
});

socket.on('roomJoined', ({ code, players, isHost }) => {
  state.code = code;
  state.isHost = isHost;
  state.players = players;
  saveSession();
  renderLobby();
  showScreen('screen-lobby');
});

socket.on('roomError', ({ message }) => toast(message));
socket.on('gameError', ({ message }) => toast(message));

socket.on('playerListUpdate', ({ players }) => {
  state.players = players;
  const me = players.find((p) => p.id === state.pid);
  if (me) state.isHost = me.isHost;
  if ($('screen-lobby').classList.contains('active')) renderLobby();
});

// ---------- Lobby ----------
$('startRoundBtn').addEventListener('click', () => socket.emit('startRound'));

// ---------- Clue phase ----------
let countdownInterval = null;
function startClueCountdown(ms) {
  stopClueCountdown();
  const deadline = Date.now() + ms;
  const tick = () => {
    const remaining = Math.max(0, Math.round((deadline - Date.now()) / 1000));
    $('clueTimer').textContent = `⏱ เหลือเวลา ${remaining} วินาที`;
    if (remaining <= 0) stopClueCountdown();
  };
  tick();
  countdownInterval = setInterval(tick, 1000);
}

function stopClueCountdown() {
  if (countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
  $('clueTimer').textContent = '';
}

function updateClueRoundProgress(current, total) {
  $('clueRoundProgress').textContent = `รอบใบ้ที่ ${current} / ${total}`;
}

socket.on('gameStarted', ({ category, yourWord, currentTurnNickname, isYourTurn, clueRoundNumber, clueRoundsRequired, turnTimeoutMs }) => {
  stopReadyCountdown();
  state.turnTimeoutMs = turnTimeoutMs;
  $('clueCategory').textContent = category;
  $('yourWord').textContent = yourWord;
  $('clueLog').innerHTML = '';
  updateClueRoundProgress(clueRoundNumber, clueRoundsRequired);
  updateTurnUI(currentTurnNickname, isYourTurn);
  startClueCountdown(turnTimeoutMs);
  showScreen('screen-clue');
});

function updateTurnUI(currentTurnNickname, isYourTurn) {
  $('turnIndicator').textContent = isYourTurn
    ? '🎤 ถึงตาคุณแล้ว! พูดคำใบ้ของคุณ'
    : `รอ ${currentTurnNickname} พูดคำใบ้...`;
  $('clueInputWrap').classList.toggle('hidden', !isYourTurn);
}

$('submitClueBtn').addEventListener('click', submitClue);
$('clueInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') submitClue(); });

function submitClue() {
  const val = $('clueInput').value.trim();
  if (!val) return;
  socket.emit('submitClue', val);
  $('clueInput').value = '';
}

function renderClueLog(clues) {
  const log = $('clueLog');
  log.innerHTML = '';
  clues.forEach((c) => {
    const li = document.createElement('li');
    li.innerHTML = `<b>${escapeHtml(c.nickname)}:</b> ${escapeHtml(c.clue)}`;
    log.appendChild(li);
  });
  log.scrollTop = log.scrollHeight;
}

socket.on('clueSubmitted', ({ clues, currentTurnNickname, currentTurnId, clueRoundNumber, clueRoundsRequired }) => {
  renderClueLog(clues);
  updateClueRoundProgress(clueRoundNumber, clueRoundsRequired);
  const isYourTurn = currentTurnId === state.pid;
  updateTurnUI(currentTurnNickname, isYourTurn);
  startClueCountdown(state.turnTimeoutMs);
});

socket.on('clueTimedOut', ({ skippedNickname }) => {
  toast(`${skippedNickname} หมดเวลาใบ้ ข้ามไปคนถัดไป`);
});

// ---------- Voting phase ----------
function renderVotingScreen(clues, players) {
  state.players = players;
  state.votedFor = null;
  const summary = $('clueSummary');
  summary.innerHTML = '';
  clues.forEach((c) => {
    const li = document.createElement('li');
    li.innerHTML = `<b>${escapeHtml(c.nickname)}:</b> ${escapeHtml(c.clue)}`;
    summary.appendChild(li);
  });

  const choices = $('voteChoices');
  choices.innerHTML = '';
  players
    .filter((p) => p.id !== state.pid)
    .forEach((p) => {
      const li = document.createElement('li');
      li.textContent = p.nickname;
      li.dataset.id = p.id;
      li.addEventListener('click', () => castVote(p.id, li));
      choices.appendChild(li);
    });

  $('skipVoteBtn').disabled = false;
  $('voteProgress').textContent = '';
}

socket.on('cluePhaseComplete', ({ clues, players }) => {
  stopClueCountdown();
  renderVotingScreen(clues, players);
  showScreen('screen-voting');
});

function castVote(targetId, li) {
  if (state.votedFor) return;
  state.votedFor = targetId;
  document.querySelectorAll('#voteChoices li').forEach((el) => el.classList.remove('selected'));
  li.classList.add('selected');
  $('skipVoteBtn').disabled = true;
  socket.emit('submitVote', targetId);
}

$('skipVoteBtn').addEventListener('click', () => {
  if (state.votedFor) return;
  state.votedFor = 'skip';
  document.querySelectorAll('#voteChoices li').forEach((el) => el.classList.remove('selected'));
  $('skipVoteBtn').disabled = true;
  socket.emit('submitVote', 'skip');
});

socket.on('voteProgress', ({ votesIn, totalPlayers }) => {
  $('voteProgress').textContent = `โหวตแล้ว ${votesIn}/${totalPlayers} คน`;
});

socket.on('votingInconclusive', ({ clues, clueRoundNumber, clueRoundsRequired, currentTurnNickname, currentTurnId }) => {
  toast('โหวตไม่ชี้ขาด (เสมอ หรือข้ามเยอะเกินไป) ไปให้คำใบ้กันต่ออีก 2 รอบ!');
  state.votedFor = null;
  renderClueLog(clues);
  updateClueRoundProgress(clueRoundNumber, clueRoundsRequired);
  const isYourTurn = currentTurnId === state.pid;
  updateTurnUI(currentTurnNickname, isYourTurn);
  startClueCountdown(state.turnTimeoutMs);
  showScreen('screen-clue');
});

// ---------- Result + คะแนนสะสม ----------
const OUTCOME_LABEL = {
  villagers_win: '🎉 ชาวบ้านชนะ! จับแกะดำได้สำเร็จ',
  blacksheep_win_survived: '🐺 แกะดำชนะ! ไม่มีใครจับได้',
};

let readyCountdownInterval = null;
function startReadyCountdown(ms) {
  stopReadyCountdown();
  const deadline = Date.now() + ms;
  const tick = () => {
    const remaining = Math.max(0, Math.round((deadline - Date.now()) / 1000));
    $('readyTimer').textContent = `⏱ ทุกคนต้องกดพร้อมภายใน ${remaining} วินาที`;
    if (remaining <= 0) stopReadyCountdown();
  };
  tick();
  readyCountdownInterval = setInterval(tick, 1000);
}

function stopReadyCountdown() {
  if (readyCountdownInterval) {
    clearInterval(readyCountdownInterval);
    readyCountdownInterval = null;
  }
  $('readyTimer').textContent = '';
}

function renderScoreboard(scoreboard) {
  const list = $('scoreboardList');
  list.innerHTML = '';
  scoreboard.forEach((row) => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${escapeHtml(row.nickname)}</span><span>${row.points} แต้ม</span>`;
    list.appendChild(li);
  });
}

function renderRoundResult(data, readyTimeoutMs) {
  $('resultOutcome').textContent = OUTCOME_LABEL[data.outcome] || data.outcome;
  $('resultDetail').textContent = `ผู้เล่นที่ถูกโหวตออก: ${data.eliminatedNickname}`;

  $('resultBlacksheep').textContent = data.blacksheepNickname;
  $('resultMajorityWord').textContent = data.majorityWord;
  $('resultBlacksheepWord').textContent = data.blacksheepWord;

  const pointsText = (data.pointsAwarded || [])
    .map((p) => `${p.nickname} +${p.points} แต้ม`)
    .join(', ');
  $('resultPoints').textContent = pointsText ? `ได้คะแนน: ${pointsText}` : '';

  renderScoreboard(data.scoreboard || []);

  $('readyBtn').disabled = false;
  $('readyBtn').textContent = 'พร้อมเล่นรอบต่อไป';
  $('readyProgressText').textContent = '';
  $('endSessionBtn').classList.toggle('hidden', !state.isHost);
  startReadyCountdown(readyTimeoutMs);
}

socket.on('roundResult', (data) => {
  stopClueCountdown();
  renderRoundResult(data, data.readyTimeoutMs);
  showScreen('screen-result');
});

$('readyBtn').addEventListener('click', () => {
  $('readyBtn').disabled = true;
  $('readyBtn').textContent = 'รอผู้เล่นคนอื่น...';
  socket.emit('readyForNextRound');
});

socket.on('readyProgress', ({ readyCount, totalPlayers }) => {
  $('readyProgressText').textContent = `พร้อมแล้ว ${readyCount}/${totalPlayers} คน`;
});

$('endSessionBtn').addEventListener('click', () => socket.emit('playAgain'));

socket.on('backToLobby', ({ players }) => {
  stopClueCountdown();
  stopReadyCountdown();
  state.players = players;
  const me = players.find((p) => p.id === state.pid);
  if (me) state.isHost = me.isHost;
  renderLobby();
  showScreen('screen-lobby');
});

socket.on('roundAborted', ({ message }) => {
  stopClueCountdown();
  stopReadyCountdown();
  toast(message);
  showScreen('screen-lobby');
});

// ---------- Leaderboard ----------
$('leaderboardBtn').addEventListener('click', async () => {
  try {
    const res = await fetch('/api/leaderboard');
    const data = await res.json();
    const body = $('leaderboardBody');
    body.innerHTML = '';
    (data.leaderboard || []).forEach((row) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${escapeHtml(row.nickname)}</td><td>${row.games_played}</td><td>${row.games_won}</td><td>${row.times_as_blacksheep}</td><td>${row.blacksheep_wins}</td>`;
      body.appendChild(tr);
    });
    showScreen('screen-leaderboard');
  } catch (err) {
    toast('โหลดตารางคะแนนไม่สำเร็จ');
  }
});

$('backHomeBtn').addEventListener('click', () => showScreen('screen-home'));
