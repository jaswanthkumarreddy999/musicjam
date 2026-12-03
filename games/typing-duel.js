// ── Typing Duel ─────────────────────────────────────────────────
// Two shooters face each other. A word appears; whoever types it first
// fires a bullet at the other player, who loses a life. Last one standing
// wins. If nobody finishes the word in time, a new word appears.

const WORDS = require('./words');

const ROUND_GAP_MS = 1400; // pause after a shot so the bullet animation can play

function pickWord(game) {
  const pool = WORDS[game.settings.difficulty] || WORDS.medium;
  const recent = game.state.recent;
  let word;
  for (let i = 0; i < 20; i++) {
    word = pool[Math.floor(Math.random() * pool.length)];
    if (!recent.includes(word)) break;
  }
  recent.push(word);
  if (recent.length > 15) recent.shift();
  return word;
}

function nextRound(game, ctx) {
  const s = game.state;
  s.round += 1;
  s.word = pickWord(game);
  s.roundOpen = true;
  s.progress = [0, 0];
  s.roundStartedAt = ctx.now();
  s.deadline = s.roundStartedAt + game.settings.wordTime * 1000;
  const round = s.round;
  ctx.setTimer(() => {
    if (s.round !== round || !s.roundOpen) return;
    // Nobody made it in time
    s.roundOpen = false;
    s.lastEvent = { id: ++s.eventId, type: 'timeout', word: s.word };
    ctx.broadcast();
    ctx.setTimer(() => { nextRound(game, ctx); ctx.broadcast(); }, ROUND_GAP_MS);
  }, game.settings.wordTime * 1000);
}

module.exports = {
  id: 'typing-duel',
  name: 'Typing Duel',
  emoji: '🔫',
  description: 'Two shooters, one word. Type it first to fire at your opponent. Last one standing wins.',
  minPlayers: 2,
  maxPlayers: 2,
  settings: [
    {
      key: 'difficulty', label: 'Words', default: 'easy',
      options: [
        { value: 'easy', label: 'Easy (short)' },
        { value: 'medium', label: 'Medium' },
        { value: 'hard', label: 'Hard (long)' },
        { value: 'mixed', label: 'Mixed' }
      ]
    },
    {
      key: 'lives', label: 'Lives', default: 5,
      options: [3, 5, 7, 10].map(n => ({ value: n, label: `${n} lives` }))
    },
    {
      key: 'wordTime', label: 'Time per word', default: 10,
      options: [5, 10, 15, 20].map(n => ({ value: n, label: `${n} seconds` }))
    }
  ],

  start(game, ctx) {
    game.state = {
      hp: [game.settings.lives, game.settings.lives],
      hits: [0, 0],          // words won by each player
      reaction: [[], []],    // ms taken for each winning word
      round: 0,
      word: null,
      roundOpen: false,
      progress: [0, 0],
      deadline: 0,
      roundStartedAt: 0,
      recent: [],
      eventId: 0,
      lastEvent: null        // { id, type: 'shot' | 'timeout', from, to, word }
    };
    nextRound(game, ctx);
  },

  onInput(game, idx, data, ctx) {
    const s = game.state;
    if (!s || !s.roundOpen) return;

    if (data.type === 'progress') {
      // How many leading letters the player has right — shown to the opponent
      const len = Number.isInteger(data.len) ? Math.max(0, Math.min(data.len, s.word.length)) : 0;
      if (s.progress[idx] !== len) { s.progress[idx] = len; ctx.broadcast(); }
      return;
    }

    if (data.type === 'submit') {
      const typed = String(data.word || '').trim().toLowerCase();
      if (typed !== s.word) return; // wrong word — nothing happens
      // First correct submission wins the round (server decides who was first)
      const target = 1 - idx;
      s.roundOpen = false;
      s.hp[target] = Math.max(0, s.hp[target] - 1);
      s.hits[idx] += 1;
      s.reaction[idx].push(ctx.now() - s.roundStartedAt);
      s.progress[idx] = s.word.length;
      s.lastEvent = { id: ++s.eventId, type: 'shot', from: idx, to: target, word: s.word };
      ctx.clearTimers();

      if (s.hp[target] === 0) {
        ctx.broadcast(); // let clients play the final shot
        ctx.setTimer(() => ctx.finish({ winner: idx, reason: 'knockout' }), 900);
      } else {
        ctx.broadcast();
        ctx.setTimer(() => { nextRound(game, ctx); ctx.broadcast(); }, ROUND_GAP_MS);
      }
    }
  },

  onPlayerLeft(game, idx, ctx) {
    ctx.finish({ winner: 1 - idx, reason: 'opponent-left' });
  },

  publicState(game) {
    const s = game.state;
    if (!s) return null;
    const avg = arr => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;
    return {
      hp: s.hp,
      maxHp: game.settings.lives,
      hits: s.hits,
      avgReactionMs: [avg(s.reaction[0]), avg(s.reaction[1])],
      round: s.round,
      word: s.word,
      roundOpen: s.roundOpen,
      progress: s.progress,
      deadline: s.deadline,
      wordTime: game.settings.wordTime,
      lastEvent: s.lastEvent
    };
  }
};
