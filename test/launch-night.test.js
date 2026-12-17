// Run with: npm test   (node test/launch-night-plans.js prints every score)
const test = require('node:test');
const assert = require('node:assert');
const game = require('../games/launch-night');
const CHAPTERS = require('../games/launch-night-chapters');
const ALERTS = require('../games/launch-night-pages');
const DATA = require('../public/js/games/launch-night-data');
const { createSim, act, bill, boost, earnBoost, step } = require('../games/launch-night-sim');
const { GOOD, WEAK, play } = require('./launch-night-plans');

const stars = r => r.stars.filter(s => s.got).length;

for (const c of CHAPTERS.slice(1)) {
  for (const pace of ['learning', 'challenge']) {
    test(`chapter ${c.id} (${pace}): doing nothing loses`, () => {
      const r = play(c.id, [], pace);
      assert.equal(r.survived, false);
      assert.ok(r.endedAt >= 35, `lost too early to react: ${r.endedAt}s`);
    });
    test(`chapter ${c.id} (${pace}): the taught fix earns every star`, () => {
      const r = play(c.id, GOOD[c.id], pace);
      assert.deepEqual(r.refused, []);
      assert.equal(stars(r), 3);
      assert.ok(c.review(r.sim).every(x => x.text));
    });
  }
}

test('weaker plans do worse than the taught fix', () => {
  for (const [id, name, script] of WEAK) {
    const weak = play(id, script), good = play(id, GOOD[id]);
    assert.ok(weak.success <= good.success, `${id} ${name}`);
    assert.ok(CHAPTERS[id].review(weak.sim).some(x => !x.good) || weak.success < good.success, `${id} ${name}: no lesson in the recap`);
  }
});

test('every chapter is complete', () => {
  CHAPTERS.forEach((c, i) => {
    assert.equal(c.id, i);
    assert.ok(DATA.cards[i].length >= 3, `cards ${i}`);
    assert.equal(c.diagnosis.options.filter(o => o.correct).length, 1);
    assert.ok(c.story.length && c.after.length && c.scene && c.hints.length);
    assert.ok(c.allow.every(a => DATA.parts[a] || ['db', 'replica', 'shard'].includes(a)), `allow ${i}`);
    if (i) assert.equal(c.quiz.length, 2);
    c.quiz.forEach(q => assert.ok(q.options[q.answer]));
  });
  assert.equal(new Set(ALERTS.map(a => a.fix)).size, ALERTS.length);
});

test('the Builder cannot overspend or use bad input', () => {
  const sim = createSim(CHAPTERS[1]);
  const bad = [
    { type: 'add-server', size: 'L' }, { type: 'add-server', size: '__proto__' }, { type: 'add-server' },
    { type: 'resize-server', id: 'nope', size: 'M' }, { type: 'remove-server', id: 'web-1' },
    { type: 'buy', part: 'lb' }, { type: 'buy', part: 'constructor' }, { type: 'set', part: 'lb', key: 'health', value: true },
    { type: 'set', part: '__proto__', key: 'x', value: 1 }, { type: 'worker', by: 5 }, { type: 'replica', by: 1 },
    { type: 'shard', by: 1 }, { type: 'promote' }, { type: 'purge-cache' }, {}
  ];
  bad.forEach(b => assert.equal(act(sim, b), false, JSON.stringify(b)));
  const ten = createSim(CHAPTERS[10]);
  assert.equal(act(ten, { type: 'set', part: 'db', key: 'auto', value: true }), false, 'failover needs a copy');
  assert.equal(act(ten, { type: 'worker', by: 1 }), false);
  for (let i = 0; i < 20; i++) ['cdn', 'limiter'].forEach(part => act(ten, { type: 'buy', part })), act(ten, { type: 'add-server', size: 'M' }), act(ten, { type: 'replica', by: 1 });
  assert.ok(bill(ten) <= ten.cap);
});

test('boosts help and are limited to two', () => {
  const sim = createSim(CHAPTERS[1]);
  assert.equal(boost(sim, 'surge'), false);
  for (let i = 0; i < 4; i++) earnBoost(sim);
  assert.equal(sim.boosts, 2);
  assert.equal(boost(sim, 'toString'), false);
  while (sim.t < 60) step(sim);
  const before = sim.quality;
  boost(sim, 'surge');
  step(sim);
  assert.ok(sim.quality > before);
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
  const m = {
    g, s: g.state,
    send(idx, data) { now += 1000; game.onInput(g, idx, data, ctx); },
    run(seconds) { for (let i = 0; i < seconds * 2 && timers.length; i++) timers.shift()(); },
    see: idx => game.playerState(g, idx),
    both() { m.send(0, { type: 'ready' }); m.send(1, { type: 'ready' }); },
    fixPage(builder) {
      const { page } = m.s;
      m.send(builder, { type: 'fix', n: page.n, i: page.options.indexOf(page.alert.fix) });
    }
  };
  return m;
}

test('each role only receives its own information', () => {
  const m = match();
  m.both();
  m.run(70);
  const builder = m.see(0), detective = m.see(1), spectator = game.publicState(m.g);
  assert.equal(builder.role, 'builder');
  assert.equal(builder.watch, undefined);
  assert.equal(detective.build, undefined);
  assert.equal(builder.diagnosis.options, undefined);
  assert.ok(detective.page.alert && !detective.page.options);
  assert.ok(builder.page.options && !builder.page.alert);
  assert.ok(spectator.build && spectator.watch);
  m.send(1, { type: 'add-server', size: 'S' }); // the Detective cannot build
  assert.equal(m.s.sim.servers.length, 1);
  m.send(0, { type: 'diagnose', i: 1 });        // and the Builder cannot diagnose
  assert.equal(m.s.diagnosis.solved, false);
});

test('pager alerts: wrong fix, right fix, and running out of time', () => {
  const m = match();
  m.both();
  m.s.sim.happiness = 1000; // only the alert matters here
  m.run(68);
  const { page } = m.s;
  const right = page.options.indexOf(page.alert.fix), wrong = (right + 1) % 4;
  m.send(1, { type: 'fix', n: page.n, i: right }); // Detective has no buttons
  assert.ok(m.s.page);
  m.send(0, { type: 'fix', n: page.n, i: wrong });
  assert.deepEqual(m.see(0).page.tried, [wrong]);
  m.send(0, { type: 'fix', n: page.n, i: right });
  assert.equal(m.s.page, null);
  assert.equal(m.see(0).boosts, 1);
  assert.equal(m.see(1).pageNote.fixed, true);
  m.send(0, { type: 'boost', kind: 'cheer' });     // boosts belong to the Detective
  assert.equal(m.see(0).boosts, 1);
  m.send(1, { type: 'boost', kind: 'surge' });
  assert.equal(m.see(1).active[0].kind, 'surge');

  const late = match();
  late.both();
  late.run(68);
  for (let i = 0; i < 62 && late.s.page; i++) { late.s.sim.happiness = 80; late.run(0.5); }
  assert.equal(late.s.pageLog[0].fixed, false);
});

test('pausing stops the clock and a wrong diagnosis has to wait', () => {
  const m = match();
  m.both();
  m.run(5);
  const { t } = m.s.sim;
  m.send(0, { type: 'pause' });
  m.run(5);
  assert.equal(m.s.sim.t, t);
  m.send(1, { type: 'pause' });
  m.run(1);
  assert.ok(m.s.sim.t > t);
  m.send(1, { type: 'diagnose', i: 0 });
  m.send(1, { type: 'diagnose', i: 1 });
  assert.equal(m.see(1).diagnosis.solved, false);
  m.run(13);
  m.send(1, { type: 'diagnose', i: 1 });
  assert.equal(m.see(1).diagnosis.solved, true);
  assert.equal(m.see(0).build.cap, 120);
});

test('training waits for each step and cannot be lost', () => {
  const m = match({ chapter: 0, pace: 'learning' });
  m.both();
  m.run(200);
  assert.equal(m.see(0).stage, 'incident', 'idling never loses');
  assert.equal(m.see(0).coach.i, 0);
  m.send(1, { type: 'ping', target: 'web-1', msg: 'over' });
  m.run(1);
  m.send(0, { type: 'add-server', size: 'S' });
  m.run(1);
  m.send(1, { type: 'diagnose', i: 1 });
  m.run(1);
  assert.match(m.see(1).page.alert, /no space left/);
  m.run(60);
  assert.ok(m.s.page, 'the practice alert does not run out');
  m.fixPage(0);
  m.run(1);
  m.send(1, { type: 'boost', kind: 'surge' });
  m.run(8);
  assert.equal(m.see(0).stage, 'debrief');
  assert.equal(m.see(0).result.survived, true);
  m.both();
  assert.equal(m.see(0).stage, 'story');
  assert.equal(m.see(0).chapter.id, 1);
  assert.equal(m.see(0).role, 'detective', 'roles swap after training');
});

test('a story choice is made once and survives a retry', () => {
  const m = match();
  m.send(1, { type: 'choice', i: 0 });
  m.send(0, { type: 'choice', i: 1 });
  assert.equal(m.see(0).choice.picked.i, 0);
  assert.equal(m.s.sim.cap, 100);
  m.both();
  m.run(160);
  m.both();
  assert.equal(m.see(0).stage, 'incident');
  assert.equal(m.s.sim.cap, 100);
});

test('the whole story can be played from chapter 1 to the end', () => {
  const m = match();
  m.both();
  m.run(160);
  assert.equal(m.see(0).stage, 'debrief');
  assert.equal(m.see(0).result.survived, false);
  m.both();

  for (let c = 1; c < CHAPTERS.length; c++) {
    if (c > 1) { assert.equal(m.see(0).stage, 'story'); m.both(); }
    const builder = (c - 1) % 2, detective = 1 - builder;
    assert.equal(m.see(builder).role, 'builder');
    const script = GOOD[c].slice();
    while (m.see(0).stage === 'incident') {
      const { t } = m.s.sim;
      if (t === 35) m.send(detective, { type: 'diagnose', i: CHAPTERS[c].diagnosis.options.findIndex(o => o.correct) });
      while (script.length && t >= script[0][0]) m.send(builder, script.shift()[1]);
      if (m.s.page) m.fixPage(builder);
      JSON.stringify([m.see(0), m.see(1), game.publicState(m.g)]);
      m.run(0.5);
    }
    const view = m.see(0);
    assert.equal(view.result.survived, true, `chapter ${c}`);
    assert.equal(view.alerts.length, CHAPTERS[c].pages.length);
    m.both();
    assert.equal(m.see(0).stage, 'quiz');
    assert.equal(m.see(0).quiz[0].answer, null, 'answers stay hidden');
    m.both(); // ignored until both have answered
    assert.equal(m.see(0).stage, 'quiz');
    m.send(0, { type: 'answer', i: CHAPTERS[c].quiz[0].answer });
    m.send(1, { type: 'answer', i: CHAPTERS[c].quiz[1].answer });
    m.both();
  }
  assert.equal(m.g.phase, 'over');
  assert.equal(m.g.result.report.length, CHAPTERS.length - 1);
  assert.ok(m.g.result.report.every(r => r.right === 2 && r.stars === 3));
});
