// Run with: npm test   (SHOW=1 also prints how each strategy scored)
const test = require('node:test');
const assert = require('node:assert');
const game = require('../games/launch-night');
const { CHAPTERS, createSim, step, act, score, bill } = game._sim;

// Play a chapter with a script of [second, action] pairs
function play(index, script, pace = 'learning', bonusAt = 35) {
  const sim = createSim(CHAPTERS[index], pace);
  const todo = script.slice();
  let paid = false;
  while (sim.happiness > 0 && sim.t < sim.chapter.duration) {
    if (!paid && sim.t >= bonusAt) { paid = true; sim.cap += sim.chapter.bonus; }
    while (todo.length && sim.t >= todo[0][0]) {
      const [at, action] = todo.shift();
      assert.ok(act(sim, action), `action at ${at}s was refused: ${JSON.stringify(action)}`);
    }
    step(sim);
  }
  return { ...score(sim), endedAt: sim.t, sim };
}
const stars = r => r.stars.filter(s => s.got).length;
const show = (name, r) => {
  if (!process.env.SHOW) return;
  console.log(name.padEnd(44), r.survived ? 'WIN ' : 'LOSE', `${r.endedAt}s`, `good ${r.success}%`, `happy ${r.happiness}`, `$${r.bill}`, `stars ${stars(r)}`);
};

const add = size => ({ type: 'add-server', size });
const size = (id, s) => ({ type: 'resize-server', id, size: s });
const lb = { type: 'add-lb' }, health = { type: 'set-lb', health: true };
const cache = { type: 'add-cache' }, purge = { type: 'purge-cache' };
const ttl = t => ({ type: 'set-ttl', ttl: t });

const GOOD = [
  ['two mediums', [[25, add('M')], [40, size('web-1', 'M')]]],
  ['balancer, health, replace', [[25, lb], [28, health], [95, { type: 'replace-server', id: 'web-2' }]]],
  ['cache and purge', [[35, cache], [100, purge]]]
];

CHAPTERS.forEach((c, i) => {
  for (const pace of ['learning', 'challenge']) {
    test(`chapter ${c.id} (${pace}): doing nothing loses`, () => {
      const r = play(i, [], pace);
      show(`${c.id} ${pace} nothing`, r);
      assert.equal(r.survived, false);
      assert.ok(r.endedAt >= 35, `lost too early to react: ${r.endedAt}s`);
    });
    test(`chapter ${c.id} (${pace}): the taught fix wins`, () => {
      const r = play(i, GOOD[i][1], pace);
      show(`${c.id} ${pace} ${GOOD[i][0]}`, r);
      assert.equal(r.survived, true);
      if (pace === 'learning') assert.equal(stars(r), 3);
    });
  }
});

test('other approaches have the trade-offs the recap describes', () => {
  const big = play(0, [[25, size('web-1', 'M')], [60, size('web-1', 'L')]]);
  show('1 one big server', big);
  const servers = play(1, [[40, add('M')]]);
  show('2 more servers, no balancer', servers);
  const noHealth = play(1, [[25, lb]]);
  show('2 balancer, no health checks', noHealth);
  const least = play(1, [[25, lb], [26, { type: 'set-lb', strategy: 'least' }]]);
  show('2 least busy only', least);
  const bigDb = play(2, [[40, { type: 'resize-db', size: 'M' }]]);
  show('3 bigger database', bigDb);
  const noPurge = play(2, [[35, cache], [36, ttl('long')]]);
  show('3 long expiry, no purge', noPurge);
  const short = play(2, [[35, cache], [36, ttl('short')]]);
  show('3 short expiry', short);
  const best = play(2, GOOD[2][1]);
  assert.equal(servers.survived, false, 'servers without a balancer should not be enough');
  assert.ok(best.success > bigDb.success);
  assert.ok(best.sim.stats.staleSeconds < noPurge.sim.stats.staleSeconds);
  assert.ok(noHealth.success < play(1, GOOD[1][1]).success);
});

test('the Builder cannot overspend or use bad input', () => {
  const sim = createSim(CHAPTERS[0]);
  assert.equal(act(sim, add('L')), false);
  const bad = [add('__proto__'), add(undefined), size('nope', 'M'), lb, cache, ttl('constructor'), { type: 'remove-server', id: 'web-1' }, {}];
  bad.forEach(b => assert.equal(act(sim, b), false));
  assert.ok(bill(sim) <= sim.cap);
});

// A tiny stand-in for the manager in games/index.js
function match(settings = { chapter: 1, pace: 'learning' }) {
  const timers = [];
  let now = 0;
  const g = { phase: 'playing', settings };
  const ctx = {
    now: () => now, broadcast() {}, setTimer: fn => timers.push(fn), clearTimers() {},
    finish(r) { g.phase = 'over'; g.result = r; }
  };
  game.start(g, ctx);
  return {
    g, ctx,
    send(idx, data) { now += 1000; game.onInput(g, idx, data, ctx); },
    run(seconds) { for (let i = 0; i < seconds * 2 && timers.length; i++) timers.shift()(); },
    see: idx => game.playerState(g, idx)
  };
}

test('each role only receives its own information', () => {
  const m = match();
  m.send(0, { type: 'ready' });
  m.send(1, { type: 'ready' });
  m.run(30);
  const builder = m.see(0), detective = m.see(1);
  assert.equal(builder.role, 'builder');
  assert.equal(detective.role, 'detective');
  assert.equal(builder.watch, undefined);
  assert.equal(detective.build, undefined);
  assert.equal(builder.diagnosis.options, undefined);
  m.send(1, add('S')); // the Detective cannot build
  assert.equal(m.g.state.sim.servers.length, 1);
});

test('pausing stops the clock and a wrong diagnosis has to wait', () => {
  const m = match();
  m.send(0, { type: 'ready' });
  m.send(1, { type: 'ready' });
  m.run(5);
  const t = m.g.state.sim.t;
  m.send(0, { type: 'pause' });
  m.run(5);
  assert.equal(m.g.state.sim.t, t);
  m.send(1, { type: 'pause' });
  m.run(1);
  assert.ok(m.g.state.sim.t > t);
  m.send(1, { type: 'diagnose', i: 0 });
  m.send(1, { type: 'diagnose', i: 1 });
  assert.equal(m.see(1).diagnosis.solved, false);
  m.run(13);
  m.send(1, { type: 'diagnose', i: 1 });
  assert.equal(m.see(1).diagnosis.solved, true);
  assert.equal(m.see(0).build.cap, 120);
});

test('a full story: lose, retry, win, quiz, swap roles, finish', () => {
  const m = match();
  const both = () => { m.send(0, { type: 'ready' }); m.send(1, { type: 'ready' }); };
  both();
  m.run(160);
  assert.equal(m.see(0).stage, 'debrief');
  assert.equal(m.see(0).result.survived, false);
  both();
  assert.equal(m.see(0).stage, 'incident');

  for (let c = 0; c < CHAPTERS.length; c++) {
    if (c > 0) { assert.equal(m.see(0).stage, 'story'); both(); }
    const builder = c % 2;
    assert.equal(m.see(builder).role, 'builder');
    let at = 0;
    for (const [t, action] of GOOD[c][1]) { m.run(t - at); at = t; m.send(builder, action); }
    m.run(160);
    assert.equal(m.see(0).result.survived, true, `chapter ${c + 1}`);
    assert.ok(m.see(0).review.length);
    both();
    assert.equal(m.see(0).stage, 'quiz');
    assert.equal(m.see(0).quiz[0].answer, null, 'answers stay hidden');
    both(); // ignored until both have answered
    assert.equal(m.see(0).stage, 'quiz');
    m.send(0, { type: 'answer', i: CHAPTERS[c].quiz[0].answer });
    m.send(1, { type: 'answer', i: CHAPTERS[c].quiz[1].answer });
    both();
  }
  assert.equal(m.g.phase, 'over');
  assert.equal(m.g.result.report.length, CHAPTERS.length);
  assert.ok(m.g.result.report.every(r => r.right === 2 && r.stars >= 2));
});
