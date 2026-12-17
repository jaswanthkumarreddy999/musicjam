// Ways to play each Launch Night chapter, used by the tests. Run this file
// directly (node test/launch-night-plans.js) to print how every plan scores.
const sims = require('../games/launch-night-sim');
const CHAPTERS = require('../games/launch-night-chapters');

const add = size => ({ type: 'add-server', size });
const size = (id, s) => ({ type: 'resize-server', id, size: s });
const replace = id => ({ type: 'replace-server', id });
const buy = part => ({ type: 'buy', part });
const set = (part, key, value) => ({ type: 'set', part, key, value });
const purge = { type: 'purge-cache' }, worker = { type: 'worker', by: 1 };
const replica = { type: 'replica', by: 1 }, shard = { type: 'shard', by: 1 };
const db = s => ({ type: 'resize-db', size: s });

// The fix each chapter teaches, at the pace of people who talk first
const GOOD = {
  1: [[25, add('M')], [40, size('web-1', 'M')]],
  2: [[25, buy('lb')], [28, set('lb', 'health', true)], [95, replace('web-2')]],
  3: [[35, buy('cache')], [100, purge]],
  4: [[35, buy('cdn')]],
  5: [[30, buy('queue')], [34, set('queue', 'ack', 'late')], [36, worker], [40, worker], [44, worker], [48, worker]],
  6: [[40, replica], [45, set('db', 'auto', true)]],
  7: [[45, shard], [50, set('db', 'key', 'listener')], [75, shard]],
  8: [[45, buy('limiter')], [49, set('limiter', 'level', 'balanced')], [80, set('pay', 'idem', true)]],
  9: [[50, set('dep', 'timeout', true)], [55, set('dep', 'breaker', true)], [60, set('dep', 'fallback', 'charts')]],
  10: [[30, buy('cdn')], [72, buy('limiter')], [75, set('limiter', 'level', 'balanced')], [85, replica], [90, set('db', 'auto', true)],
    [130, set('sync', 'likes', 'available')], [134, set('sync', 'tickets', 'consistent')]]
};

// Tempting but weaker plans: [chapter, name, script]
const WEAK = [
  [1, 'one big server', [[25, size('web-1', 'M')], [60, size('web-1', 'L')]]],
  [2, 'more servers, no balancer', [[40, add('M')]]],
  [2, 'no health checks', [[25, buy('lb')]]],
  [3, 'bigger database', [[40, db('M')]]],
  [3, 'long expiry, no purge', [[35, buy('cache')], [38, set('cache', 'ttl', 'long')]]],
  [4, 'a third server', [[30, add('M')]]],
  [4, 'CDN stores everything', [[30, buy('cdn')], [40, set('cdn', 'scope', 'all')]]],
  [5, 'more servers, no queue', [[30, add('M')], [40, add('S')]]],
  [5, 'queue with one worker', [[30, buy('queue')]]],
  [5, 'jobs ticked off early', [[30, buy('queue')], [36, worker], [40, worker], [44, worker], [48, worker]]],
  [6, 'copy, no failover', [[40, replica]]],
  [6, 'copy, promoted by hand', [[40, replica], [96, { type: 'promote' }]]],
  [7, 'shards by sign-up month', [[45, shard], [60, shard]]],
  [7, 'shards by artist', [[45, shard], [50, set('db', 'key', 'artist')], [75, shard]]],
  [7, 'a copy instead', [[45, replica]]],
  [8, 'a fourth server', [[45, { type: 'sell', part: 'cache' }], [46, add('M')]]],
  [8, 'strict limit', [[45, buy('limiter')], [49, set('limiter', 'level', 'strict')], [80, set('pay', 'idem', true)]]],
  [8, 'no order numbers', [[45, buy('limiter')], [49, set('limiter', 'level', 'balanced')]]],
  [9, 'a fourth server', [[50, add('M')]]],
  [9, 'timeout only', [[50, set('dep', 'timeout', true)]]],
  [9, 'breaker without timeout', [[50, set('dep', 'breaker', true)]]],
  [10, 'no limiter', GOOD[10].filter(([t]) => t !== 72 && t !== 75)],
  [10, 'no database copy', GOOD[10].filter(([t]) => t !== 85 && t !== 90)],
  [10, 'wrong sync choices', GOOD[10].slice(0, -2)]
];

// Play a chapter with a script of [second, action] pairs
function play(id, script, pace = 'learning', bonusAt = 35) {
  const sim = sims.createSim(CHAPTERS[id], pace);
  const todo = script.slice();
  const refused = [];
  let paid = false;
  while (sim.happiness > 0 && sim.t < sim.chapter.duration) {
    if (!paid && sim.t >= bonusAt) { paid = true; sim.cap += sim.chapter.bonus; }
    while (todo.length && sim.t >= todo[0][0]) {
      const [at, action] = todo.shift();
      if (!sims.act(sim, action)) refused.push(`${at}s ${JSON.stringify(action)}`);
    }
    sims.step(sim);
  }
  return { ...sims.score(sim), endedAt: sim.t, sim, refused };
}

module.exports = { GOOD, WEAK, play };

if (require.main === module) {
  const show = (name, r) => console.log(name.padEnd(46), r.survived ? 'WIN ' : 'LOSE', `${r.endedAt}s`.padEnd(7), `good ${r.success}%`.padEnd(10),
    `happy ${r.happiness}`.padEnd(10), `$${r.bill}`.padEnd(5), `stars ${r.stars.filter(s => s.got).length}`, `x${r.combo}`, r.refused.join(' '));
  for (let id = 1; id < CHAPTERS.length; id++) {
    for (const pace of ['learning', 'challenge']) {
      show(`${id} ${pace}: nothing`, play(id, [], pace));
      show(`${id} ${pace}: taught fix`, play(id, GOOD[id], pace));
    }
    WEAK.filter(w => w[0] === id).forEach(([, name, script]) => show(`   ${id} ${name}`, play(id, script)));
  }
}
