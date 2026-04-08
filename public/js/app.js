/* public/js/app.js — Squad Game client */

const socket = io();

// ── State ─────────────────────────────────────────────────────────────────
const state = {
  playerName: '',
  gameCode: '',
  isAdmin: false,
  hasResponded: false,
  hasVoted: false,
  currentMode: null,
  currentPrompt: null,
  currentPlayers: [],
  currentAnswers: [],
};

// ── Utility ──────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const COLORS = ['#00f5c4','#ff3cac','#7b5ef8','#ffe84d','#3cf0ff','#ff9f3c','#a0ff3c'];
const MEDALS = ['🥇','🥈','🥉'];

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(id).classList.add('active');
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  $('toast-container').appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function avatarColor(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % COLORS.length;
  return COLORS[h];
}

function avatarInitials(name) {
  return (name || '?').substring(0, 2).toUpperCase();
}

function setProgress(pct) {
  $('progress-bar').style.width = pct + '%';
}

// ── Tab switching ─────────────────────────────────────────────────────────
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    $('tab-join').style.display = tab.dataset.tab === 'join' ? 'block' : 'none';
    $('tab-create').style.display = tab.dataset.tab === 'create' ? 'block' : 'none';
    $('join-error').style.display = 'none';
  });
});

// Uppercase code input
$('join-code').addEventListener('input', e => {
  e.target.value = e.target.value.toUpperCase();
});

// ── JOIN ──────────────────────────────────────────────────────────────────
$('btn-join').addEventListener('click', () => {
  const name = $('join-name').value.trim();
  const code = $('join-code').value.trim().toUpperCase();
  if (!name) return showError('Enter your name!');
  if (code.length < 4) return showError('Enter a valid game code!');

  $('btn-join').disabled = true;
  socket.emit('game:join', { gameCode: code, playerName: name }, (res) => {
    $('btn-join').disabled = false;
    if (!res.success) return showError(res.error || 'Could not join');
    state.playerName = res.playerName;
    state.gameCode = res.gameCode;
    state.isAdmin = false;
    enterLobby(res.gameCode, false);
  });
});

// ── CREATE ────────────────────────────────────────────────────────────────
$('btn-create').addEventListener('click', () => {
  const name = $('create-name').value.trim();
  if (!name) return showError('Enter your name!');

  $('btn-create').disabled = true;
  socket.emit('game:create', { adminName: name }, (res) => {
    $('btn-create').disabled = false;
    if (!res.success) return showError('Could not create game');
    state.playerName = name;
    state.gameCode = res.gameCode;
    state.isAdmin = true;
    enterLobby(res.gameCode, true);
  });
});

function showError(msg) {
  $('join-error').textContent = msg;
  $('join-error').style.display = 'block';
}

// ── LOBBY ─────────────────────────────────────────────────────────────────
function enterLobby(code, isAdmin) {
  $('lobby-code').textContent = code;
  $('lobby-hosted-by').textContent = isAdmin ? '👑 You are the host' : 'Waiting for the host…';
  $('btn-start').style.display = isAdmin ? 'block' : 'none';
  $('waiting-msg').style.display = isAdmin ? 'none' : 'block';
  showScreen('screen-lobby');
}

socket.on('lobby:update', ({ players, round, totalRounds, adminName }) => {
  $('lobby-round-info').textContent = `${players.length} player${players.length !== 1 ? 's' : ''}`;
  const grid = $('player-grid');
  grid.innerHTML = '';
  players.forEach(p => {
    const color = avatarColor(p.name);
    const chip = document.createElement('div');
    chip.className = 'player-chip' + (p.isAdmin ? ' admin' : '');
    chip.innerHTML = `
      <div class="player-avatar" style="background:${color}22;color:${color}">${avatarInitials(p.name)}</div>
      <div>
        <div class="player-chip-name">${p.name}</div>
        ${p.isAdmin ? '<div class="player-chip-tag">HOST</div>' : ''}
      </div>`;
    grid.appendChild(chip);
  });
  state.currentPlayers = players;
});

$('btn-start').addEventListener('click', () => {
  $('btn-start').disabled = true;
  socket.emit('game:start', {}, (res) => {
    $('btn-start').disabled = false;
    if (res && !res.success) toast('⚠️ ' + res.error);
  });
});

// ── ROUND START ──────────────────────────────────────────────────────────
socket.on('round:start', ({ round, totalRounds, mode, prompt, players }) => {
  state.hasResponded = false;
  state.hasVoted = false;
  state.currentMode = mode;
  state.currentPrompt = prompt;
  state.currentPlayers = players;

  // Update badges
  $('game-round-badge').textContent = `Round ${round} / ${totalRounds}`;
  $('game-mode-badge').textContent = modeLabel(mode);
  setProgress((round / totalRounds) * 100);

  // Reset UI
  showPhase('question');
  $('q-submitted-msg').style.display = 'none';
  $('q-text-area').style.display = 'none';
  $('q-options').innerHTML = '';
  $('q-options').style.display = 'grid';
  $('q-text-input').value = '';
  $('char-left').textContent = '150';

  const modeTag = $('q-mode-tag');
  modeTag.textContent = modeLabel(mode);
  $('q-prompt').textContent = typeof prompt === 'object' ? 'Would you rather…' : prompt;

  if (mode === 'MOST_LIKELY') {
    buildPlayerOptions(players);
  } else if (mode === 'WOULD_YOU_RATHER') {
    buildWyrOptions(prompt);
  } else if (mode === 'ANONYMOUS') {
    $('q-options').style.display = 'none';
    $('q-text-area').style.display = 'block';
    $('q-prompt').textContent = prompt;
  }

  showScreen('screen-game');
});

function modeLabel(m) {
  return { MOST_LIKELY: '👀 MOST LIKELY', WOULD_YOU_RATHER: '🤔 WOULD YOU RATHER', ANONYMOUS: '🔒 ANONYMOUS' }[m] || m;
}

function buildPlayerOptions(players) {
  const me = players.find(p => p.name === state.playerName);
  $('q-options').className = 'q-options';
  players.forEach(p => {
    if (me && p.id === me.id) return; // can't vote for self in MOST_LIKELY
    const btn = document.createElement('button');
    btn.className = 'option-btn';
    const color = avatarColor(p.name);
    btn.innerHTML = `<span style="color:${color}">${avatarInitials(p.name)}</span> ${p.name}`;
    btn.addEventListener('click', () => submitResponse(p.id, btn));
    $('q-options').appendChild(btn);
  });
}

function buildWyrOptions(prompt) {
  $('q-options').className = 'q-options wyr-layout';
  const btnA = document.createElement('button');
  btnA.className = 'option-btn wyr-a';
  btnA.textContent = prompt.a;
  btnA.addEventListener('click', () => submitResponse('a', btnA));

  const vs = document.createElement('div');
  vs.className = 'wyr-vs';
  vs.textContent = 'VS';

  const btnB = document.createElement('button');
  btnB.className = 'option-btn wyr-b';
  btnB.textContent = prompt.b;
  btnB.addEventListener('click', () => submitResponse('b', btnB));

  $('q-options').appendChild(btnA);
  $('q-options').appendChild(vs);
  $('q-options').appendChild(btnB);
}

function submitResponse(answer, btn) {
  if (state.hasResponded) return;
  state.hasResponded = true;
  document.querySelectorAll('.option-btn').forEach(b => b.disabled = true);
  if (btn) btn.classList.add('selected');
  socket.emit('game:respond', { answer }, () => {});
  $('q-options').style.display = 'none';
  $('q-submitted-msg').style.display = 'block';
}

// Text submit
$('btn-submit-text').addEventListener('click', () => {
  const text = $('q-text-input').value.trim();
  if (!text) return toast('Write something first!');
  if (state.hasResponded) return;
  state.hasResponded = true;
  socket.emit('game:respond', { answer: text }, () => {});
  $('q-text-area').style.display = 'none';
  $('q-submitted-msg').style.display = 'block';
});

$('q-text-input').addEventListener('input', () => {
  $('char-left').textContent = 150 - $('q-text-input').value.length;
});

// ── VOTING ────────────────────────────────────────────────────────────────
socket.on('round:vote', ({ mode, prompt, players, answers }) => {
  state.hasVoted = false;
  state.currentMode = mode;
  state.currentAnswers = answers || [];

  showPhase('vote');
  $('v-prompt').textContent = typeof prompt === 'object' ? 'Would you rather…' : prompt;
  $('v-submitted-msg').style.display = 'none';
  $('v-options').innerHTML = '';

  if (mode === 'MOST_LIKELY') {
    $('v-heading').textContent = '🗳️ Who is most likely?';
    players.forEach(p => {
      if (p.name === state.playerName) return; // can't vote for self
      const btn = createVoteBtn(p.name, null, p.id);
      $('v-options').appendChild(btn);
    });
  } else if (mode === 'WOULD_YOU_RATHER') {
    $('v-heading').textContent = '🤔 What would you rather?';
    $('v-options').appendChild(createVoteBtn(prompt.a, 'Option A', 'a', 'wyr-a'));
    $('v-options').appendChild(createVoteBtn(prompt.b, 'Option B', 'b', 'wyr-b'));
  } else if (mode === 'ANONYMOUS') {
    $('v-heading').textContent = '⭐ Vote for the best answer';
    (answers || []).forEach(a => {
      const btn = createVoteBtn(a.text, a.label, a.id);
      $('v-options').appendChild(btn);
    });
  }
});

function createVoteBtn(text, label, value, extraClass) {
  const btn = document.createElement('button');
  btn.className = 'vote-option-btn' + (extraClass ? ' ' + extraClass : '');
  btn.innerHTML = (label ? `<span class="vote-option-label">${label}</span>` : '') +
    `<span class="vote-option-text">${text}</span>`;
  btn.addEventListener('click', () => {
    if (state.hasVoted) return;
    state.hasVoted = true;
    document.querySelectorAll('.vote-option-btn').forEach(b => b.disabled = true);
    btn.classList.add('selected');
    socket.emit('game:vote', { vote: value }, () => {});
    $('v-submitted-msg').style.display = 'block';
  });
  return btn;
}

// ── PROGRESS ──────────────────────────────────────────────────────────────
socket.on('game:progress', ({ responded, total, phase }) => {
  const txt = `${responded} / ${total} players`;
  if (phase === 'responding') $('q-progress-txt').textContent = txt;
  else $('v-progress-txt').textContent = txt;
});

// ── RESULTS ───────────────────────────────────────────────────────────────
socket.on('round:results', ({ mode, prompt, leaderboard, round, totalRounds, isLastRound, ...data }) => {
  showPhase('results');
  renderResults(mode, prompt, data);
  renderLeaderboard(leaderboard, 'results-leaderboard');

  $('btn-next-round').style.display = state.isAdmin && !isLastRound ? 'block' : 'none';
  $('btn-end-game').style.display = state.isAdmin ? 'block' : 'none';
  $('waiting-next').style.display = !state.isAdmin ? 'block' : 'none';
});

function renderResults(mode, prompt, data) {
  const el = $('results-content');
  if (mode === 'MOST_LIKELY') {
    const maxVotes = data.tally[0]?.votes || 1;
    el.innerHTML = `
      <div class="result-winner">
        <div style="font-size:.8rem;letter-spacing:2px;text-transform:uppercase;color:var(--muted);margin-bottom:.5rem">Most Likely…</div>
        <div style="font-size:.95rem;color:var(--text);margin-bottom:.6rem">${typeof prompt === 'string' ? prompt : ''}</div>
        <div class="result-winner-name">🎯 ${data.winner.name}</div>
        <div class="result-winner-votes">${data.winner.votes} vote${data.winner.votes !== 1 ? 's' : ''}</div>
      </div>
      <div class="result-tally">
        ${data.tally.map(t => `
          <div class="tally-row">
            <div class="tally-name">${t.name}</div>
            <div class="tally-bar-wrap"><div class="tally-bar" style="width:${maxVotes ? (t.votes/maxVotes*100) : 0}%"></div></div>
            <div class="tally-count">${t.votes}</div>
          </div>`).join('')}
      </div>`;
  } else if (mode === 'WOULD_YOU_RATHER') {
    el.innerHTML = `
      <div style="text-align:center;margin-bottom:1rem;color:var(--muted);font-size:.85rem">WOULD YOU RATHER…</div>
      <div class="wyr-results">
        <div class="wyr-result-opt">
          <div class="wyr-result-pct a">${data.optionA.pct}%</div>
          <div class="wyr-result-label">${data.optionA.label}</div>
          <div style="font-size:.75rem;color:var(--muted);margin-top:.3rem">${data.optionA.count} votes</div>
        </div>
        <div class="wyr-result-opt">
          <div class="wyr-result-pct b">${data.optionB.pct}%</div>
          <div class="wyr-result-label">${data.optionB.label}</div>
          <div style="font-size:.75rem;color:var(--muted);margin-top:.3rem">${data.optionB.count} votes</div>
        </div>
      </div>`;
  } else if (mode === 'ANONYMOUS') {
    el.innerHTML = `
      <div style="margin-bottom:.75rem;font-size:.8rem;letter-spacing:2px;text-transform:uppercase;color:var(--muted)">Best Answer</div>
      <div class="anon-answers">
        ${data.answers.map((a, i) => `
          <div class="anon-answer ${i === 0 && a.votes > 0 ? 'winner' : ''}">
            <div class="anon-answer-label">${a.label} ${i === 0 && a.votes > 0 ? '⭐' : ''}</div>
            <div class="anon-answer-text">${a.text}</div>
            <div class="anon-answer-votes">${a.votes} vote${a.votes !== 1 ? 's' : ''}</div>
          </div>`).join('')}
      </div>`;
  }
}

function renderLeaderboard(players, targetId) {
  const el = $(targetId);
  el.innerHTML = players.map((p, i) => `
    <div class="lb-row ${i === 0 ? 'rank-1' : ''}">
      <div class="lb-rank">${MEDALS[i] || `${i+1}.`}</div>
      <div class="lb-name">${p.name}</div>
      <div class="lb-score">${p.score} pts</div>
    </div>`).join('');
}

$('btn-next-round').addEventListener('click', () => socket.emit('admin:nextRound'));
$('btn-end-game').addEventListener('click', () => socket.emit('admin:endGame'));

// ── GAME END ──────────────────────────────────────────────────────────────
socket.on('game:end', ({ leaderboard }) => {
  const el = $('final-leaderboard');
  el.innerHTML = leaderboard.map((p, i) => `
    <div class="final-lb-row">
      <div class="final-lb-rank">${MEDALS[i] || `${i+1}`}</div>
      <div class="final-lb-name">${p.name}</div>
      <div class="final-lb-score">${p.score}</div>
    </div>`).join('');
  showScreen('screen-end');
});

$('btn-play-again').addEventListener('click', () => {
  state.isAdmin = false;
  state.gameCode = '';
  state.playerName = '';
  showScreen('screen-join');
});

// ── NOTIFICATIONS ─────────────────────────────────────────────────────────
socket.on('notify', ({ msg }) => toast(msg));

// ── HELPERS ───────────────────────────────────────────────────────────────
function showPhase(name) {
  ['question', 'vote', 'results'].forEach(p => {
    $(`phase-${p}`).style.display = p === name ? 'flex' : 'none';
  });
}

socket.on('disconnect', () => toast('⚠️ Connection lost. Reconnecting…'));
socket.on('connect', () => {
  if (state.gameCode) toast('✅ Reconnected');
});
