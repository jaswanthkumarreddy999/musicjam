// ── Type Climb ──────────────────────────────────────────────────
// Both players get the same paragraph. Every correct letter moves your
// climber up the wall; whoever finishes the paragraph first reaches the
// top and wins. With a time limit, the higher climber wins when time runs out.

const WORDS = require('./words');

// Original sentences used to build "Sentences" paragraphs
const SENTENCES = [
  'The bass dropped and the whole room started to move.',
  'We stayed up late making a playlist for the long drive home.',
  'Every great song starts with a simple idea and a bit of courage.',
  'She hummed the melody until it was stuck in everyone\'s head.',
  'Turn the volume up, close your eyes, and let the rhythm take over.',
  'The drummer counted four and the band came in right on time.',
  'Good friends, warm lights, and a shuffle that never misses.',
  'He learned three chords and wrote his first song that night.',
  'Rain on the window sounded like a soft, steady beat.',
  'The crowd sang the chorus louder than the speakers could play.',
  'A quiet piano note can say more than a hundred loud ones.',
  'We danced in the kitchen while the pasta water boiled over.',
  'Headphones on, the city faded into a soundtrack of its own.',
  'The old radio crackled, then found a station playing jazz.',
  'Practice is just playing the same mistake until it sounds right.',
  'Someone pressed repeat, and nobody complained at all.',
  'The guitar was out of tune, but the feeling was perfect.',
  'Between the verses, the silence felt like part of the song.',
  'Our road trip mix had exactly one song everybody agreed on.',
  'The violinist closed her eyes and the hall went completely still.',
  'Music turns ordinary moments into memories you can replay.',
  'He tapped the rhythm on the table while waiting for the bus.',
  'The festival lights flickered as the final song began.',
  'Every speaker in the house was playing the same happy tune.',
  'She saved the best track for the very end of the night.',
  'Even the neighbors started nodding along to the beat.',
  'A good chorus is a promise that the song will come back to you.',
  'The vinyl spun slowly, warm and crackly like an old friend.',
  'We argued about the playlist, then sang every word anyway.',
  'When the beat dropped, even the shy ones hit the dance floor.'
];

const LENGTHS = { short: 25, medium: 45, long: 70 }; // approx. words

function buildText(settings) {
  const target = LENGTHS[settings.length] || LENGTHS.medium;
  const words = [];
  if (settings.text === 'sentences') {
    const pool = SENTENCES.slice().sort(() => Math.random() - 0.5);
    for (const s of pool) {
      words.push(...s.split(' '));
      if (words.length >= target) break;
    }
  } else {
    const pool = settings.text === 'mixed-words' ? [...WORDS.easy, ...WORDS.medium] : WORDS.easy;
    let last = '';
    while (words.length < target) {
      const w = pool[Math.floor(Math.random() * pool.length)];
      if (w !== last) { words.push(w); last = w; }
    }
  }
  return words.join(' ');
}

function finish(game, ctx, winner, reason) {
  const s = game.state;
  s.endedAt = ctx.now();
  ctx.finish({ winner, reason });
}

module.exports = {
  id: 'type-climb',
  name: 'Type Climb',
  emoji: '🧗',
  description: 'Race up the wall by typing the same paragraph. First to finish reaches the top and wins.',
  minPlayers: 2,
  maxPlayers: 2,
  settings: [
    {
      key: 'length', label: 'Paragraph', default: 'short',
      options: [
        { value: 'short', label: 'Short (~25 words)' },
        { value: 'medium', label: 'Medium (~45 words)' },
        { value: 'long', label: 'Long (~70 words)' }
      ]
    },
    {
      key: 'text', label: 'Text', default: 'sentences',
      options: [
        { value: 'sentences', label: 'Sentences (punctuation)' },
        { value: 'easy-words', label: 'Easy words' },
        { value: 'mixed-words', label: 'Mixed words' }
      ]
    },
    {
      key: 'timeLimit', label: 'Time limit', default: 0,
      options: [
        { value: 0, label: 'No limit' },
        { value: 60, label: '1 minute' },
        { value: 120, label: '2 minutes' },
        { value: 180, label: '3 minutes' }
      ]
    }
  ],

  start(game, ctx) {
    const text = buildText(game.settings);
    game.state = {
      text,
      startedAt: ctx.now(),
      deadline: game.settings.timeLimit ? ctx.now() + game.settings.timeLimit * 1000 : null,
      pos: [0, 0],          // correctly typed characters
      mistakes: [0, 0],
      finishedAt: [null, null],
      endedAt: null
    };
    if (game.settings.timeLimit) {
      ctx.setTimer(() => {
        const [a, b] = game.state.pos;
        finish(game, ctx, a === b ? null : (a > b ? 0 : 1), 'time-up');
      }, game.settings.timeLimit * 1000);
    }
  },

  onInput(game, idx, data, ctx) {
    const s = game.state;
    if (!s || s.endedAt) return;

    if (data.type === 'progress') {
      const pos = Number.isInteger(data.pos) ? data.pos : -1;
      // Only forward movement within the text. Several words can arrive in
      // one update (autocomplete, swipe typing), so instead of rejecting big
      // jumps, cap progress at a humanly possible speed (~300 wpm).
      if (pos <= s.pos[idx] || pos > s.text.length) return;
      const maxReach = Math.floor((ctx.now() - s.startedAt) / 1000 * 25) + 20;
      const next = Math.min(pos, maxReach, s.text.length - 1); // the last letter only counts via 'finish'
      if (next <= s.pos[idx]) return;
      s.pos[idx] = next;
      if (Number.isInteger(data.mistakes) && data.mistakes >= s.mistakes[idx]) {
        s.mistakes[idx] = Math.min(data.mistakes, 9999);
      }
      ctx.broadcast();
      return;
    }

    if (data.type === 'finish') {
      // The full typed text must match exactly to win
      if (String(data.text || '') !== s.text) return;
      if (Number.isInteger(data.mistakes) && data.mistakes >= s.mistakes[idx]) {
        s.mistakes[idx] = Math.min(data.mistakes, 9999);
      }
      s.pos[idx] = s.text.length;
      s.finishedAt[idx] = ctx.now();
      ctx.broadcast(); // show the climber reaching the top
      finish(game, ctx, idx, 'summit');
    }
  },

  onPlayerLeft(game, idx, ctx) {
    finish(game, ctx, 1 - idx, 'opponent-left');
  },

  publicState(game) {
    const s = game.state;
    if (!s) return null;
    return {
      text: s.text,
      length: s.text.length,
      startedAt: s.startedAt,
      deadline: s.deadline,
      endedAt: s.endedAt,
      pos: s.pos,
      mistakes: s.mistakes,
      finishedAt: s.finishedAt
    };
  }
};
