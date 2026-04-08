// game/state.js - Central game state management

const GAME_MODES = ['MOST_LIKELY', 'WOULD_YOU_RATHER', 'ANONYMOUS'];

const PROMPTS = {
  MOST_LIKELY: [
    'Most likely to accidentally reply-all to a company-wide email',
    'Most likely to bring a spreadsheet to a party',
    'Most likely to become famous one day',
    'Most likely to survive a zombie apocalypse',
    'Most likely to be the last one to leave the office',
    'Most likely to accidentally start a fire while cooking',
    'Most likely to forget their own birthday',
    'Most likely to talk to strangers in an elevator',
    'Most likely to be on a reality TV show',
    'Most likely to move to another country on a whim',
  ],
  WOULD_YOU_RATHER: [
    { a: 'Always be 10 minutes late', b: 'Always be 20 minutes early' },
    { a: 'Work from home forever', b: 'Work in office forever' },
    { a: 'Only eat pizza for a year', b: 'Never eat pizza again' },
    { a: 'Have too many meetings', b: 'Have zero meetings but 500 emails/day' },
    { a: 'Be always cold', b: 'Be always hot' },
    { a: 'Lose your phone', b: 'Lose your wallet' },
    { a: 'Speak every language', b: 'Play every instrument' },
    { a: 'Time travel to the past', b: 'Time travel to the future' },
    { a: 'Never use social media again', b: 'Never watch TV/movies again' },
    { a: 'Have a photographic memory', b: 'Be able to speak any language' },
  ],
  ANONYMOUS: [
    'What is your hot take about modern work culture?',
    'What is something you believed as a child that turned out to be wrong?',
    'What is the most useless skill you actually have?',
    'Describe your coworker\'s spirit animal in one sentence',
    'What would the title of your memoir be?',
    'What is your unpopular food opinion?',
    'If you could add one rule to the office, what would it be?',
    'What is a skill you wish you had but don\'t?',
    'What is the weirdest dream you remember?',
    'Describe your perfect day in 10 words or less',
  ],
};

const PHASE = {
  LOBBY: 'lobby',
  QUESTION: 'question',
  VOTING: 'voting',
  RESULTS: 'results',
  LEADERBOARD: 'leaderboard',
};

function createGameState() {
  return {
    gameCode: null,
    adminId: null,
    adminName: null,
    players: {}, // { socketId: { name, score, connected } }
    phase: PHASE.LOBBY,
    round: 0,
    totalRounds: 8,
    currentMode: null,
    currentPrompt: null,
    responses: {}, // { socketId: answer }
    votes: {},     // { socketId: targetId or option }
    usedPrompts: { MOST_LIKELY: [], WOULD_YOU_RATHER: [], ANONYMOUS: [] },
    roundWinner: null,
    modeIndex: 0,
  };
}

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function getUnusedPrompt(state, mode) {
  const all = PROMPTS[mode];
  const used = state.usedPrompts[mode];
  const available = all.filter((_, i) => !used.includes(i));
  if (available.length === 0) {
    state.usedPrompts[mode] = [];
    return { prompt: all[0], index: 0 };
  }
  const idx = Math.floor(Math.random() * available.length);
  const originalIdx = all.indexOf(available[idx]);
  return { prompt: available[idx], index: originalIdx };
}

function getActivePlayers(state) {
  return Object.entries(state.players)
    .filter(([, p]) => p.connected)
    .map(([id, p]) => ({ id, name: p.name, score: p.score }));
}

function calculateResults(state) {
  const mode = state.currentMode;
  const players = getActivePlayers(state);

  if (mode === 'MOST_LIKELY') {
    const tally = {};
    players.forEach(p => { tally[p.id] = 0; });
    Object.values(state.votes).forEach(targetId => {
      if (tally[targetId] !== undefined) tally[targetId]++;
    });
    const sorted = Object.entries(tally).sort((a, b) => b[1] - a[1]);
    const winnerId = sorted[0]?.[0];
    const winnerName = state.players[winnerId]?.name || 'Nobody';
    const winnerVotes = sorted[0]?.[1] || 0;

    // Award points
    if (winnerVotes > 0 && winnerId) {
      state.players[winnerId].score += 10;
    }
    // People who voted for winner get points too
    Object.entries(state.votes).forEach(([voterId, targetId]) => {
      if (targetId === winnerId && voterId !== winnerId && state.players[voterId]) {
        state.players[voterId].score += 5;
      }
    });

    return {
      mode,
      prompt: state.currentPrompt,
      winner: { id: winnerId, name: winnerName, votes: winnerVotes },
      tally: sorted.map(([id, votes]) => ({
        name: state.players[id]?.name || 'Unknown',
        votes,
      })),
    };
  }

  if (mode === 'WOULD_YOU_RATHER') {
    let countA = 0, countB = 0;
    Object.values(state.votes).forEach(v => {
      if (v === 'a') countA++;
      else if (v === 'b') countB++;
    });
    const total = countA + countB || 1;
    return {
      mode,
      prompt: state.currentPrompt,
      optionA: { label: state.currentPrompt.a, count: countA, pct: Math.round((countA / total) * 100) },
      optionB: { label: state.currentPrompt.b, count: countB, pct: Math.round((countB / total) * 100) },
    };
  }

  if (mode === 'ANONYMOUS') {
    // Collect answers with anonymous IDs
    const answers = Object.entries(state.responses).map(([id, text], i) => ({
      id,
      label: `Answer ${String.fromCharCode(65 + i)}`,
      text,
      votes: 0,
    }));
    // Tally votes
    Object.values(state.votes).forEach(answerId => {
      const a = answers.find(a => a.id === answerId);
      if (a) a.votes++;
    });
    const sorted = [...answers].sort((a, b) => b.votes - a.votes);
    const winner = sorted[0];
    if (winner && winner.votes > 0 && state.players[winner.id]) {
      state.players[winner.id].score += 15;
    }
    return {
      mode,
      prompt: state.currentPrompt,
      answers: sorted,
      winner: winner ? { label: winner.label, text: winner.text, votes: winner.votes } : null,
    };
  }
}

module.exports = { createGameState, generateCode, getUnusedPrompt, getActivePlayers, calculateResults, GAME_MODES, PHASE };
