// ── Garden Wars ─────────────────────────────────────────────────
// A two-player lane battle. Each player has a garden on one side of a
// 5-lane field. You collect dew over time and spend it on plants (they
// make dew, shoot, block or explode) and on bugs that march down a lane
// into the other garden. A bug that reaches the far fence costs that
// player a heart. Lose all hearts and you lose; when time runs out the
// player with more hearts wins.
//
// The field runs from x = 0 (player 0's fence) to x = 100 (player 1's
// fence). Player 0 plants on the left, player 1 on the right.

const LANES = 5;
const COLS = 5;                       // planting columns per garden
const COL_X = [7, 15.5, 24, 32.5, 41]; // left garden; right garden mirrors
const TICK_MS = 100;
const SEND_EVERY = 2;                 // broadcast every 2nd tick (5×/s)
const START_DEW = 100;
const PASSIVE_DEW = 10, PASSIVE_EVERY = 3000;
const SPAWN_X = [47, 53];             // where each player's bugs appear
const SHOT_SPEED = 55;                // field units per second
const BITE_REACH = 5.2;                // bugs stop just in front of a plant

const PLANTS = {
  lily:   { name: 'Dew Lily',      cost: 50,  hp: 70,  cooldown: 5000,  makes: 25, every: 7000 },
  thorn:  { name: 'Thorn Shooter', cost: 100, hp: 70,  cooldown: 6000,  dmg: 20, rate: 1400, range: 52 },
  puff:   { name: 'Spore Puff',    cost: 25,  hp: 45,  cooldown: 3000,  dmg: 14, rate: 1100, range: 20 },
  acorn:  { name: 'Acorn Wall',    cost: 50,  hp: 450, cooldown: 15000 },
  frost:  { name: 'Frost Fern',    cost: 150, hp: 70,  cooldown: 10000, dmg: 14, rate: 1500, range: 52, slow: 3000 },
  pepper: { name: 'Pepper Pop',    cost: 125, hp: 999, cooldown: 25000, fuse: 900, blast: 450 }
};

const BUGS = {
  worm:   { name: 'Caterpillar', cost: 50,  hp: 130, speed: 3.0, dps: 22, cooldown: 4000 },
  bee:    { name: 'Buzz Bee',    cost: 75,  hp: 75,  speed: 6.2, dps: 16, cooldown: 6000 },
  snail:  { name: 'Shell Snail', cost: 125, hp: 420, speed: 1.7, dps: 26, cooldown: 10000 },
  beetle: { name: 'Rhino Beetle', cost: 200, hp: 720, speed: 2.2, dps: 55, cooldown: 18000 }
};

const colX = (owner, col) => owner === 0 ? COL_X[col] : 100 - COL_X[col];
const dirOf = owner => owner === 0 ? 1 : -1; // bugs of player 0 walk right

function finish(game, ctx, winner, reason) {
  game.state.endedAt = ctx.now();
  ctx.finish({ winner, reason });
}

function tick(game, ctx) {
  const s = game.state;
  if (!s || s.endedAt) return;
  const now = ctx.now();
  const dt = TICK_MS / 1000;
  s.tick++;

  // Passive dew
  if (now >= s.nextPassive) {
    s.dew[0] += PASSIVE_DEW; s.dew[1] += PASSIVE_DEW;
    s.nextPassive = now + PASSIVE_EVERY;
  }

  // Plants: make dew, shoot, explode
  for (const p of s.plants) {
    const def = PLANTS[p.type];
    if (p.type === 'lily' && now >= p.next) {
      s.dew[p.owner] += def.makes;
      p.next = now + def.every;
      s.events.push({ id: ++s.eventSeq, type: 'dew', owner: p.owner, lane: p.lane, col: p.col, amount: def.makes });
    } else if (p.type === 'pepper' && now >= p.next) {
      // Burn every enemy bug in this lane on the owner's half (plus the middle)
      for (const b of s.bugs) {
        if (b.owner === p.owner || b.lane !== p.lane) continue;
        const onMySide = p.owner === 0 ? b.x < 60 : b.x > 40;
        if (onMySide) b.hp -= def.blast;
      }
      p.hp = 0;
      s.events.push({ id: ++s.eventSeq, type: 'boom', owner: p.owner, lane: p.lane, col: p.col });
    } else if (def.dmg && now >= p.next) {
      const dir = dirOf(p.owner);
      const target = s.bugs.some(b => b.owner !== p.owner && b.lane === p.lane &&
        (b.x - p.x) * dir > -1.5 && (b.x - p.x) * dir <= def.range && b.hp > 0);
      if (target) {
        s.shots.push({ id: ++s.shotSeq, owner: p.owner, lane: p.lane, x: p.x + dir * 2, start: p.x, kind: p.type, dmg: def.dmg, slow: def.slow || 0, range: def.range });
        p.next = now + def.rate;
        p.shotAt = now;
      }
    }
  }

  // Shots fly and hit the first enemy bug they reach
  for (const sh of s.shots) {
    const dir = dirOf(sh.owner);
    const from = sh.x, to = sh.x + dir * SHOT_SPEED * dt;
    let hit = null, best = Infinity;
    for (const b of s.bugs) {
      if (b.owner === sh.owner || b.lane !== sh.lane || b.hp <= 0) continue;
      const d = (b.x - from) * dir;
      if (d >= -1 && d <= Math.abs(to - from) + 1 && d < best) { best = d; hit = b; }
    }
    if (hit) {
      hit.hp -= sh.dmg;
      if (sh.slow) hit.slowUntil = now + sh.slow;
      sh.dead = true;
      s.events.push({ id: ++s.eventSeq, type: 'hit', kind: sh.kind, lane: sh.lane, x: hit.x });
    } else {
      sh.x = to;
      if (Math.abs(sh.x - sh.start) > sh.range + 4 || sh.x < 0 || sh.x > 100) sh.dead = true;
    }
  }
  s.shots = s.shots.filter(sh => !sh.dead);

  // Bugs walk, or stop and munch the first enemy plant in their way
  for (const b of s.bugs) {
    if (b.hp <= 0) continue;
    const def = BUGS[b.type];
    const dir = dirOf(b.owner);
    const slowed = b.slowUntil && now < b.slowUntil;
    const blocker = s.plants.find(p => p.owner !== b.owner && p.lane === b.lane && p.hp > 0 && p.type !== 'pepper' &&
      (p.x - b.x) * dir >= -1 && (p.x - b.x) * dir <= BITE_REACH);
    b.eating = !!blocker;
    b.slowed = !!slowed;
    if (blocker) {
      blocker.hp -= def.dps * dt * (slowed ? 0.5 : 1);
      b.speed = 0;
    } else {
      b.speed = def.speed * (slowed ? 0.5 : 1) * dir;
      b.x += b.speed * dt;
    }
    // Reached the far fence
    if ((dir === 1 && b.x >= 99) || (dir === -1 && b.x <= 1)) {
      const victim = 1 - b.owner;
      s.hearts[victim] = Math.max(0, s.hearts[victim] - 1);
      b.hp = 0; b.reached = true;
      s.events.push({ id: ++s.eventSeq, type: 'fence', owner: victim, lane: b.lane });
    }
  }

  // Clean up the fallen
  for (const b of s.bugs) {
    if (b.hp <= 0 && !b.reached) s.events.push({ id: ++s.eventSeq, type: 'pop', owner: b.owner, lane: b.lane, x: b.x, bug: b.type });
  }
  for (const p of s.plants) {
    if (p.hp <= 0 && p.type !== 'pepper') s.events.push({ id: ++s.eventSeq, type: 'wilt', owner: p.owner, lane: p.lane, col: p.col });
  }
  s.bugs = s.bugs.filter(b => b.hp > 0);
  s.plants = s.plants.filter(p => p.hp > 0);
  // Only keep recent events (clients replay the ones they haven't seen)
  if (s.events.length > 60) s.events = s.events.slice(-60);

  // Win checks
  if (s.hearts[0] === 0 || s.hearts[1] === 0) {
    const winner = s.hearts[0] === 0 && s.hearts[1] === 0 ? null : (s.hearts[0] === 0 ? 1 : 0);
    ctx.broadcast();
    return finish(game, ctx, winner, 'fence');
  }
  if (s.deadline && now >= s.deadline) {
    const [a, b] = s.hearts;
    ctx.broadcast();
    return finish(game, ctx, a === b ? null : (a > b ? 0 : 1), 'time-up');
  }

  if (s.tick % SEND_EVERY === 0) ctx.broadcast();
  ctx.setTimer(() => tick(game, ctx), TICK_MS);
}

module.exports = {
  id: 'garden-wars',
  name: 'Garden Wars',
  emoji: '🌱',
  description: 'Grow plants to defend your garden and send bugs down the lanes to break through your partner\'s fence.',
  minPlayers: 2,
  maxPlayers: 2,
  settings: [
    {
      key: 'hearts', label: 'Fence hearts', default: 5,
      options: [{ value: 3, label: '3 (quick)' }, { value: 5, label: '5' }, { value: 8, label: '8 (long)' }]
    },
    {
      key: 'timeLimit', label: 'Time limit', default: 300,
      options: [{ value: 180, label: '3 minutes' }, { value: 300, label: '5 minutes' }, { value: 480, label: '8 minutes' }, { value: 0, label: 'No limit' }]
    }
  ],

  PLANTS, BUGS, LANES, COLS, // exposed for tests

  start(game, ctx) {
    const now = ctx.now();
    game.state = {
      startedAt: now,
      deadline: game.settings.timeLimit ? now + game.settings.timeLimit * 1000 : null,
      endedAt: null,
      tick: 0,
      dew: [START_DEW, START_DEW],
      hearts: [game.settings.hearts, game.settings.hearts],
      maxHearts: game.settings.hearts,
      nextPassive: now + PASSIVE_EVERY,
      ready: [{}, {}],      // card -> time it can be used again
      plants: [], bugs: [], shots: [], events: [],
      idSeq: 0, shotSeq: 0, eventSeq: 0
    };
    ctx.setTimer(() => tick(game, ctx), TICK_MS);
  },

  onInput(game, idx, data, ctx) {
    const s = game.state;
    if (!s || s.endedAt) return;
    const now = ctx.now();
    const fail = msg => s.events.push({ id: ++s.eventSeq, type: 'nope', owner: idx, msg });

    if (data.type === 'plant') {
      const def = PLANTS[data.plant];
      const lane = data.lane, col = data.col;
      if (!def || !Number.isInteger(lane) || !Number.isInteger(col) || lane < 0 || lane >= LANES || col < 0 || col >= COLS) return;
      if ((s.ready[idx][data.plant] || 0) > now) return fail('Still growing…');
      if (s.dew[idx] < def.cost) return fail('Not enough dew');
      if (s.plants.some(p => p.owner === idx && p.lane === lane && p.col === col)) return fail('Spot taken');
      s.dew[idx] -= def.cost;
      s.ready[idx][data.plant] = now + def.cooldown;
      s.plants.push({
        id: ++s.idSeq, owner: idx, type: data.plant, lane, col, x: colX(idx, col),
        hp: def.hp, maxHp: def.hp,
        next: data.plant === 'lily' ? now + def.every : data.plant === 'pepper' ? now + def.fuse : now + 400,
        shotAt: 0
      });
      ctx.broadcast();
      return;
    }

    if (data.type === 'send') {
      const def = BUGS[data.bug];
      const lane = data.lane;
      if (!def || !Number.isInteger(lane) || lane < 0 || lane >= LANES) return;
      if ((s.ready[idx][data.bug] || 0) > now) return fail('Not ready yet');
      if (s.dew[idx] < def.cost) return fail('Not enough dew');
      s.dew[idx] -= def.cost;
      s.ready[idx][data.bug] = now + def.cooldown;
      s.bugs.push({ id: ++s.idSeq, owner: idx, type: data.bug, lane, x: SPAWN_X[idx], hp: def.hp, maxHp: def.hp, speed: def.speed * dirOf(idx), eating: false, slowed: false });
      ctx.broadcast();
      return;
    }

    if (data.type === 'dig') { // shovel: remove your own plant
      const i = s.plants.findIndex(p => p.owner === idx && p.lane === data.lane && p.col === data.col);
      if (i !== -1) { s.plants.splice(i, 1); ctx.broadcast(); }
    }
  },

  onPlayerLeft(game, idx, ctx) {
    finish(game, ctx, 1 - idx, 'opponent-left');
  },

  publicState(game) {
    const s = game.state;
    if (!s) return null;
    const r = n => Math.round(n * 100) / 100;
    return {
      startedAt: s.startedAt, deadline: s.deadline, endedAt: s.endedAt,
      dew: s.dew, hearts: s.hearts, maxHearts: s.maxHearts, ready: s.ready,
      plants: s.plants.map(p => ({ id: p.id, o: p.owner, t: p.type, l: p.lane, c: p.col, hp: Math.ceil(p.hp), m: p.maxHp, sa: p.shotAt, fx: p.type === 'pepper' ? p.next : undefined })),
      bugs: s.bugs.map(b => ({ id: b.id, o: b.owner, t: b.type, l: b.lane, x: r(b.x), v: r(b.speed), hp: Math.ceil(b.hp), m: b.maxHp, e: b.eating ? 1 : 0, s: b.slowed ? 1 : 0 })),
      shots: s.shots.map(sh => ({ id: sh.id, o: sh.owner, l: sh.lane, x: r(sh.x), k: sh.kind })),
      events: s.events.slice(-30)
    };
  }
};

module.exports.CATALOG = {
  plants: Object.entries(PLANTS).map(([id, d]) => ({ id, name: d.name, cost: d.cost, cooldown: d.cooldown })),
  bugs: Object.entries(BUGS).map(([id, d]) => ({ id, name: d.name, cost: d.cost, cooldown: d.cooldown }))
};
module.exports.constants = { LANES, COLS, COL_X, SHOT_SPEED, SPAWN_X };
