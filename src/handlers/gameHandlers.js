// handlers/gameHandlers.js

const {
  createGameState, generateCode, getUnusedPrompt,
  getActivePlayers, calculateResults, GAME_MODES, PHASE
} = require('../game/state');

// In-memory store: { gameCode: gameState }
const games = {};

// Helper to find game by socket id
function findGameBySocket(socketId) {
  for (const code in games) {
    const g = games[code];
    if (g.players[socketId] || g.adminId === socketId) return g;
  }
  return null;
}

function broadcastLobby(io, game) {
  const players = getActivePlayers(game);
  io.to(game.gameCode).emit('lobby:update', {
    players,
    round: game.round,
    totalRounds: game.totalRounds,
    adminName: game.adminName,
  });
}

function broadcastState(io, game) {
  broadcastLobby(io, game);
}

module.exports = function registerHandlers(io) {

  io.on('connection', (socket) => {
    console.log(`[+] Connected: ${socket.id}`);

    // ─── CREATE GAME (Admin) ───────────────────────────────────────────────
    socket.on('game:create', ({ adminName }, cb) => {
      let code;
      do { code = generateCode(); } while (games[code]);

      const game = createGameState();
      game.gameCode = code;
      game.adminId = socket.id;
      game.adminName = adminName || 'Admin';
      game.players[socket.id] = { name: game.adminName, score: 0, connected: true, isAdmin: true };
      games[code] = game;

      socket.join(code);
      console.log(`Game created: ${code} by ${adminName}`);
      cb({ success: true, gameCode: code, isAdmin: true });
      broadcastLobby(io, game);
    });

    // ─── JOIN GAME ─────────────────────────────────────────────────────────
    socket.on('game:join', ({ gameCode, playerName }, cb) => {
      const code = (gameCode || '').toUpperCase().trim();
      const game = games[code];
      if (!game) return cb({ success: false, error: 'Game not found. Check your code!' });
      if (game.phase !== PHASE.LOBBY) return cb({ success: false, error: 'Game already in progress.' });

      const name = (playerName || '').trim() || `Player${Object.keys(game.players).length + 1}`;
      game.players[socket.id] = { name, score: 0, connected: true, isAdmin: false };

      socket.join(code);
      console.log(`${name} joined ${code}`);
      cb({ success: true, gameCode: code, isAdmin: false, playerName: name });
      broadcastLobby(io, game);
      io.to(code).emit('notify', { msg: `${name} joined the game! 🎉` });
    });

    // ─── START GAME (Admin only) ───────────────────────────────────────────
    socket.on('game:start', (_, cb) => {
      const game = findGameBySocket(socket.id);
      if (!game || game.adminId !== socket.id) return cb?.({ success: false, error: 'Not admin' });
      if (getActivePlayers(game).length < 2) return cb?.({ success: false, error: 'Need at least 2 players!' });

      startNextRound(io, game);
      cb?.({ success: true });
    });

    // ─── SUBMIT RESPONSE ──────────────────────────────────────────────────
    socket.on('game:respond', ({ answer }, cb) => {
      const game = findGameBySocket(socket.id);
      if (!game || game.phase !== PHASE.QUESTION) return cb?.({ success: false });

      game.responses[socket.id] = answer;
      cb?.({ success: true });

      const active = getActivePlayers(game);
      const responded = active.filter(p => game.responses[p.id] !== undefined).length;
      io.to(game.gameCode).emit('game:progress', {
        responded,
        total: active.length,
        phase: 'responding',
      });

      // Auto-advance if everyone responded
      if (responded >= active.length) {
        setTimeout(() => moveToVoting(io, game), 800);
      }
    });

    // ─── SUBMIT VOTE ──────────────────────────────────────────────────────
    socket.on('game:vote', ({ vote }, cb) => {
      const game = findGameBySocket(socket.id);
      if (!game || game.phase !== PHASE.VOTING) return cb?.({ success: false });

      game.votes[socket.id] = vote;
      cb?.({ success: true });

      const active = getActivePlayers(game);
      const voted = active.filter(p => game.votes[p.id] !== undefined).length;
      io.to(game.gameCode).emit('game:progress', {
        responded: voted,
        total: active.length,
        phase: 'voting',
      });

      if (voted >= active.length) {
        setTimeout(() => showResults(io, game), 800);
      }
    });

    // ─── ADMIN: SKIP TIMER ─────────────────────────────────────────────────
    socket.on('admin:skip', () => {
      const game = findGameBySocket(socket.id);
      if (!game || game.adminId !== socket.id) return;
      if (game.phase === PHASE.QUESTION) moveToVoting(io, game);
      else if (game.phase === PHASE.VOTING) showResults(io, game);
      else if (game.phase === PHASE.RESULTS) {
        if (game.round >= game.totalRounds) endGame(io, game);
        else startNextRound(io, game);
      }
    });

    // ─── ADMIN: NEXT ROUND ─────────────────────────────────────────────────
    socket.on('admin:nextRound', () => {
      const game = findGameBySocket(socket.id);
      if (!game || game.adminId !== socket.id) return;
      if (game.round >= game.totalRounds) endGame(io, game);
      else startNextRound(io, game);
    });

    // ─── ADMIN: END GAME ──────────────────────────────────────────────────
    socket.on('admin:endGame', () => {
      const game = findGameBySocket(socket.id);
      if (!game || game.adminId !== socket.id) return;
      endGame(io, game);
    });

    // ─── DISCONNECT ───────────────────────────────────────────────────────
    socket.on('disconnect', () => {
      console.log(`[-] Disconnected: ${socket.id}`);
      const game = findGameBySocket(socket.id);
      if (!game) return;

      if (game.players[socket.id]) {
        const name = game.players[socket.id].name;
        game.players[socket.id].connected = false;
        io.to(game.gameCode).emit('notify', { msg: `${name} disconnected 👋` });
        broadcastLobby(io, game);

        // If in voting/question phase and all connected players responded, auto-advance
        autoAdvanceIfComplete(io, game);
      }

      // If admin disconnects and game in lobby, notify
      if (game.adminId === socket.id && game.phase === PHASE.LOBBY) {
        io.to(game.gameCode).emit('notify', { msg: '⚠️ Admin disconnected. Game may be unstable.' });
      }

      // Clean up empty games after 10 min
      setTimeout(() => {
        if (games[game.gameCode] && getActivePlayers(game).length === 0) {
          delete games[game.gameCode];
          console.log(`Game ${game.gameCode} cleaned up`);
        }
      }, 10 * 60 * 1000);
    });
  });

  // ─── GAME FLOW FUNCTIONS ──────────────────────────────────────────────────

  function startNextRound(io, game) {
    game.round++;
    game.phase = PHASE.QUESTION;
    game.responses = {};
    game.votes = {};
    game.roundWinner = null;

    // Rotate modes
    const modeIdx = (game.round - 1) % GAME_MODES.length;
    game.currentMode = GAME_MODES[modeIdx];

    const { prompt, index } = getUnusedPrompt(game, game.currentMode);
    game.currentPrompt = prompt;
    game.usedPrompts[game.currentMode].push(index);

    const payload = {
      round: game.round,
      totalRounds: game.totalRounds,
      mode: game.currentMode,
      prompt: game.currentPrompt,
      players: getActivePlayers(game),
    };

    io.to(game.gameCode).emit('round:start', payload);
    console.log(`Round ${game.round} started [${game.currentMode}] in ${game.gameCode}`);

    // Auto-advance question phase after 60s
    game._questionTimer = setTimeout(() => {
      if (game.phase === PHASE.QUESTION) moveToVoting(io, game);
    }, 60000);
  }

  function moveToVoting(io, game) {
    clearTimeout(game._questionTimer);
    if (game.phase !== PHASE.QUESTION) return;
    game.phase = PHASE.VOTING;

    const active = getActivePlayers(game);

    // For MOST_LIKELY: players vote for other players (not themselves)
    // For WOULD_YOU_RATHER: vote for a or b
    // For ANONYMOUS: vote for an answer id

    let votingPayload = {
      mode: game.currentMode,
      prompt: game.currentPrompt,
      players: active,
    };

    if (game.currentMode === 'ANONYMOUS') {
      // Send anonymized answers
      const answers = Object.entries(game.responses).map(([id, text], i) => ({
        id,
        label: `Answer ${String.fromCharCode(65 + i)}`,
        text,
      }));
      votingPayload.answers = answers;
    }

    io.to(game.gameCode).emit('round:vote', votingPayload);

    // Auto-advance voting after 45s
    game._voteTimer = setTimeout(() => {
      if (game.phase === PHASE.VOTING) showResults(io, game);
    }, 45000);
  }

  function showResults(io, game) {
    clearTimeout(game._voteTimer);
    if (game.phase !== PHASE.VOTING) return;
    game.phase = PHASE.RESULTS;

    const results = calculateResults(game);
    const leaderboard = getActivePlayers(game).sort((a, b) => b.score - a.score);

    io.to(game.gameCode).emit('round:results', {
      ...results,
      leaderboard,
      round: game.round,
      totalRounds: game.totalRounds,
      isLastRound: game.round >= game.totalRounds,
    });
  }

  function endGame(io, game) {
    game.phase = PHASE.LEADERBOARD;
    const leaderboard = getActivePlayers(game).sort((a, b) => b.score - a.score);
    io.to(game.gameCode).emit('game:end', { leaderboard });
    console.log(`Game ${game.gameCode} ended`);
  }

  function autoAdvanceIfComplete(io, game) {
    const active = getActivePlayers(game);
    if (active.length === 0) return;

    if (game.phase === PHASE.QUESTION) {
      const responded = active.filter(p => game.responses[p.id] !== undefined).length;
      if (responded >= active.length) setTimeout(() => moveToVoting(io, game), 800);
    } else if (game.phase === PHASE.VOTING) {
      const voted = active.filter(p => game.votes[p.id] !== undefined).length;
      if (voted >= active.length) setTimeout(() => showResults(io, game), 800);
    }
  }
};
