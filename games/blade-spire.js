// ── Blade Spire ─────────────────────────────────────────────────
// A stone spire stands between the two players. Each throw sticks a knife
// into your face of the spire one step higher, and your climber hops onto
// it. First to the top wins. Bombs patrol up and down each face — throw a
// knife into a bomb and it explodes (game over, or a fall, by setting).
// Glowing orbs on the spire give power-ups when you climb past them.
//
// Bomb movement is a pure function of time (center + amplitude · sin), so
// every client draws bombs in exactly the same place as the server checks
// them, without streaming positions.

const STEP_HIT = 0.72;          // a bomb this close (in steps) to the target is hit
const MIN_THROW_MS = 95;        // fastest allowed throw rate per player
const FLUSH_MS = 50;            // batch broadcasts while players spam throws
const ROCKET_STEPS = 9, ROCKET_MS = 1500;
const DOUBLE_MS = 5000, FREEZE_MS = 2600, STUN_MS = 1300, FALL_STEPS = 10;

const POWERS = ['rocket', 'shield', 'double', 'freeze', 'gift'];

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r2 = n => Math.round(n * 100) / 100;

// Where a bomb is (in steps) at time t
function bombY(b, t) {
  return b.c + b.a * Math.sin(((t - b.t0) / b.p) * Math.PI * 2 + b.ph);
}

// The same layout of bombs and orbs for both players
function buildCourse(settings, seed) {
  const r = rng(seed);
  const top = settings.height;
  const gap = { few: [9, 13], normal: [6, 10], many: [4, 7] }[settings.bombs] || [6, 10];
  const bombs = [];
  let y = 7 + Math.floor(r() * 3);
  while (y < top - 3) {
    const amp = 1.2 + r() * 2.2;
    bombs.push({ c: r2(y), a: r2(amp), p: Math.round(1300 + r() * 1700), ph: r2(r() * Math.PI * 2) });
    y += gap[0] + Math.floor(r() * (gap[1] - gap[0] + 1));
  }
  const orbs = [];
  if (settings.powerups) {
    let oy = 5 + Math.floor(r() * 4);
    while (oy < top - 4) {
      // Rockets are rarer than the rest
      const roll = r();
      const type = roll < 0.16 ? 'rocket' : roll < 0.38 ? 'shield' : roll < 0.6 ? 'double' : roll < 0.8 ? 'freeze' : 'gift';
      orbs.push({ h: oy, type });
      oy += 8 + Math.floor(r() * 6);
    }
  }
  return { bombs, orbs };
}

function finish(game, ctx, winner, reason, extra = {}) {
  const s = game.state;
  s.endedAt = ctx.now();
  ctx.broadcast();
  ctx.finish({ winner, reason, ...extra });
}

function scheduleFlush(game, ctx) {
  const s = game.state;
  if (s.flushPending) return;
  s.flushPending = true;
  ctx.setTimer(() => { s.flushPending = false; ctx.broadcast(); }, FLUSH_MS);
}

function event(s, ev) {
  ev.id = ++s.eventSeq;
  s.events.push(ev);
  if (s.events.length > 40) s.events = s.events.slice(-40);
}

// Pick up any orbs between two heights
function collectOrbs(s, idx, from, to, now) {
  for (const o of s.orbs[idx]) {
    if (o.taken || o.h <= from || o.h > to) continue;
    o.taken = true;
    applyPower(s, idx, o.type, now);
    event(s, { type: 'power', side: idx, power: o.type, h: o.h });
  }
}

function applyPower(s, idx, type, now) {
  const other = 1 - idx;
  if (type === 'rocket') {
    const from = s.h[idx];
    s.h[idx] = Math.min(s.top, s.h[idx] + ROCKET_STEPS);
    s.rocketUntil[idx] = now + ROCKET_MS;
    s.rocketFrom[idx] = from;
    // Rocketing past more orbs collects them too (but not the rocket itself again)
    for (const o of s.orbs[idx]) {
      if (!o.taken && o.h > from && o.h <= s.h[idx]) {
        o.taken = true;
        if (o.type !== 'rocket') applyPower(s, idx, o.type, now);
        event(s, { type: 'power', side: idx, power: o.type, h: o.h });
      }
    }
  } else if (type === 'shield') {
    s.shield[idx] = true;
  } else if (type === 'double') {
    s.doubleUntil[idx] = now + DOUBLE_MS;
  } else if (type === 'freeze') {
    s.frozenUntil[other] = Math.max(s.frozenUntil[other], now) + FREEZE_MS;
  } else if (type === 'gift') {
    // Drop a fast bomb right above the opponent
    const h = s.h[other];
    s.bombs[other].push({ id: ++s.bombSeq, c: Math.min(s.top - 1, h + 3.5), a: 1.6, p: 1100, ph: 0, t0: now, gift: true });
  }
}

module.exports = {
  id: 'blade-spire',
  name: 'Blade Spire',
  emoji: '🗡️',
  description: 'Hold to throw knives into the spire and climb. Dodge the patrolling bombs, grab power-ups, reach the top first.',
  minPlayers: 2,
  maxPlayers: 2,
  settings: [
    {
      key: 'height', label: 'Spire height', default: 60,
      options: [{ value: 40, label: 'Short (40)' }, { value: 60, label: 'Medium (60)' }, { value: 90, label: 'Tall (90)' }]
    },
    {
      key: 'bombs', label: 'Bombs', default: 'normal',
      options: [{ value: 'few', label: 'Few' }, { value: 'normal', label: 'Normal' }, { value: 'many', label: 'Lots 💣' }]
    },
    {
      key: 'onBomb', label: 'Hitting a bomb', default: 'lose',
      options: [{ value: 'lose', label: 'Game over' }, { value: 'fall', label: `Fall ${FALL_STEPS} steps` }]
    },
    {
      key: 'powerups', label: 'Power-ups', default: true,
      options: [{ value: true, label: 'On' }, { value: false, label: 'Off' }]
    }
  ],

  // exposed for tests
  bombY, buildCourse, constants: { STEP_HIT, MIN_THROW_MS, ROCKET_STEPS, FALL_STEPS },

  start(game, ctx) {
    const now = ctx.now();
    const seed = Math.floor(Math.random() * 1e9);
    const course = buildCourse(game.settings, seed);
    let bombSeq = 0;
    const side = () => course.bombs.map(b => ({ id: ++bombSeq, ...b, t0: now }));
    game.state = {
      startedAt: now, endedAt: null,
      top: game.settings.height,
      h: [0, 0],
      bombs: [side(), side()],
      orbs: [course.orbs.map(o => ({ ...o })), course.orbs.map(o => ({ ...o }))],
      shield: [false, false],
      doubleUntil: [0, 0], frozenUntil: [0, 0], stunnedUntil: [0, 0],
      rocketUntil: [0, 0], rocketFrom: [0, 0],
      lastThrow: [0, 0], throws: [0, 0], booms: [0, 0],
      events: [], eventSeq: 0, bombSeq, flushPending: false
    };
  },

  onInput(game, idx, data, ctx) {
    const s = game.state;
    if (!s || s.endedAt || data.type !== 'throw') return;
    const now = ctx.now();
    if (now - s.lastThrow[idx] < MIN_THROW_MS) return;
    if (now < s.frozenUntil[idx] || now < s.stunnedUntil[idx] || now < s.rocketUntil[idx]) return;
    s.lastThrow[idx] = now;
    s.throws[idx]++;

    const steps = now < s.doubleUntil[idx] ? 2 : 1;
    const from = s.h[idx];
    // Each step the knife covers must be clear of bombs
    for (let k = 1; k <= steps; k++) {
      const target = from + k;
      const bomb = s.bombs[idx].find(b => !b.dead && Math.abs(bombY(b, now) - target) < STEP_HIT);
      if (!bomb) continue;
      bomb.dead = true;
      s.booms[idx]++;
      if (s.shield[idx]) {
        s.shield[idx] = false;
        event(s, { type: 'shieldpop', side: idx, h: target });
        // The shield takes the blast; the knife still lands
        continue;
      }
      event(s, { type: 'boom', side: idx, h: target });
      if (game.settings.onBomb === 'fall') {
        s.h[idx] = Math.max(0, from + k - 1 - FALL_STEPS);
        s.stunnedUntil[idx] = now + STUN_MS;
        event(s, { type: 'fall', side: idx, from: from + k - 1, to: s.h[idx] });
        scheduleFlush(game, ctx);
        return;
      }
      s.h[idx] = from + k - 1;
      return finish(game, ctx, 1 - idx, 'bomb', { loser: idx });
    }

    s.h[idx] = Math.min(s.top, from + steps);
    event(s, { type: 'stick', side: idx, h: s.h[idx], n: steps });
    collectOrbs(s, idx, from, s.h[idx], now);

    if (s.h[idx] >= s.top) return finish(game, ctx, idx, 'top');
    scheduleFlush(game, ctx);
  },

  onPlayerLeft(game, idx, ctx) {
    finish(game, ctx, 1 - idx, 'opponent-left');
  },

  publicState(game) {
    const s = game.state;
    if (!s) return null;
    return {
      startedAt: s.startedAt, endedAt: s.endedAt, top: s.top,
      h: s.h, shield: s.shield,
      doubleUntil: s.doubleUntil, frozenUntil: s.frozenUntil, stunnedUntil: s.stunnedUntil,
      rocketUntil: s.rocketUntil, rocketFrom: s.rocketFrom,
      throws: s.throws, booms: s.booms,
      bombs: s.bombs.map(list => list.filter(b => !b.dead).map(b => ({ id: b.id, c: b.c, a: b.a, p: b.p, ph: b.ph, t0: b.t0, g: b.gift ? 1 : 0 }))),
      orbs: s.orbs.map(list => list.map(o => ({ h: o.h, type: o.type, taken: o.taken ? 1 : 0 }))),
      events: s.events.slice(-25)
    };
  }
};
