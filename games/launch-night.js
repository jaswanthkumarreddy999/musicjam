// ── Launch Night ────────────────────────────────────────────────
// A co-op story that teaches system design. Two engineers keep a music
// startup alive while its traffic explodes. The Builder changes the system
// but cannot see how it is doing; the Detective sees every graph and log but
// cannot touch anything. They have to talk. Roles swap every chapter.
//
// Each chapter runs: story → incident → debrief → quiz. The incident is a
// small simulation of requests flowing through servers, a cache and a
// database. The server owns it and steps it twice a second. The story and
// numbers of each chapter are in launch-night-chapters.js.

const CHAPTERS = require('./launch-night-chapters');

const TICK_MS = 500;
const DT = TICK_MS / 1000;            // simulated seconds per tick
const SAMPLE_EVERY = 4;               // keep one graph point every 4 ticks (2 s)
const MAX_SERVERS = 5;
const DIAGNOSE_COOLDOWN = 12;         // seconds after a wrong diagnosis
const PING_MS = 700;                  // fastest allowed ping rate per player

const SERVER_SIZES = {
  S: { name: 'Small', capacity: 50, cost: 20 },
  M: { name: 'Medium', capacity: 110, cost: 45 },
  L: { name: 'Large', capacity: 200, cost: 110 }
};
const DB_SIZES = {
  S: { name: 'Small', capacity: 60, cost: 40 },
  M: { name: 'Medium', capacity: 150, cost: 100 },
  L: { name: 'Large', capacity: 320, cost: 260 }
};
const LB_COST = 25;
const CACHE_COST = 40;
const TTLS = {
  short: { name: '5 seconds', seconds: 5, hit: 0.72 },
  medium: { name: '1 minute', seconds: 60, hit: 0.92 },
  long: { name: '1 hour', seconds: 3600, hit: 0.98 }
};
const CATALOG = { servers: SERVER_SIZES, db: DB_SIZES, ttls: TTLS, lbCost: LB_COST, cacheCost: CACHE_COST, maxServers: MAX_SERVERS };

const BOOT_S = 5;                     // new, resized or replaced machines
const HEALTH_DELAY_S = 3;             // how long a health check takes to notice
const CACHE_WARM_S = 8;

// Without a load balancer, devices keep using the first address they saw,
// so the oldest server gets most of the traffic.
const DNS_SHARES = [[1], [0.6, 0.4], [0.7, 0.2, 0.1], [0.64, 0.18, 0.1, 0.08], [0.6, 0.17, 0.1, 0.07, 0.06]];

const PINGS = {
  over: '🔥 Too much load here',
  idle: '💤 This one is idle',
  broken: '💥 This is broken',
  good: '👍 That helped!',
  look: '👀 Check this one',
  change: '🛠️ I\'m changing this',
  money: '💸 We can\'t afford more'
};

const PACES = {
  learning: { damage: 0.6, traffic: 1, pause: true },
  challenge: { damage: 1, traffic: 1.1, pause: false }
};

/* ── Simulation ── */

function createSim(chapter, pace = 'learning') {
  const sim = {
    chapter,
    pace: PACES[pace],
    t: 0,
    ticks: 0,
    happiness: 80,
    cap: chapter.cap,
    servers: [],
    nextServer: 1,
    lb: chapter.setup.lb ? { ...chapter.setup.lb } : null,
    cache: null,
    db: chapter.setup.db ? { size: chapter.setup.db, ready: 0 } : null,
    traffic: 0, served: 0, stale: 0, latency: 0, quality: 1,
    history: [], marks: [], logs: [], nextLog: 1,
    fired: new Set(),
    totals: { asked: 0, good: 0 },
    stats: { maxServers: 0, resizes: 0, replaced: 0, cacheUsed: false, dbResized: false, staleSeconds: 0 }
  };
  sim.ttl = () => TTLS[sim.cache ? sim.cache.ttl : 'medium'];
  sim.mark = (text, kind = 'action') => sim.marks.push({ t: Math.round(sim.t), text, kind });
  chapter.setup.servers.forEach(size => addServer(sim, size, true));
  measure(sim);
  return sim;
}

function addServer(sim, size, ready) {
  const server = {
    id: `web-${sim.nextServer}`, name: `web-${sim.nextServer}`, size,
    ready: ready ? 0 : sim.t + BOOT_S,
    fresh: !ready,                    // never been online yet: nobody routes to it
    downUntil: 0, sick: 0, badSince: null,
    load: 0, share: 0, failed: 0
  };
  sim.nextServer++;
  sim.servers.push(server);
  sim.stats.maxServers = Math.max(sim.stats.maxServers, sim.servers.length);
  return server;
}

function log(sim, level, text) {
  sim.logs.push({ id: sim.nextLog++, t: Math.round(sim.t), level, text });
  if (sim.logs.length > 40) sim.logs.shift();
}

// Repeating problems are logged at most every `gap` seconds
function logEvery(sim, key, gap, level, text) {
  sim.logged = sim.logged || {};
  if (sim.logged[key] !== undefined && sim.t - sim.logged[key] < gap) return;
  sim.logged[key] = sim.t;
  log(sim, level, text);
}

const isUp = (sim, s) => sim.t >= s.ready && sim.t >= s.downUntil;
const capacityOf = (sim, s) => (isUp(sim, s) ? SERVER_SIZES[s.size].capacity * (s.sick || 1) : 0);
const dbUp = sim => !sim.db || sim.t >= sim.db.ready;

function bill(sim) {
  return sim.servers.reduce((sum, s) => sum + SERVER_SIZES[s.size].cost, 0)
    + (sim.lb ? LB_COST : 0)
    + (sim.cache ? CACHE_COST : 0)
    + (sim.db ? DB_SIZES[sim.db.size].cost : 0);
}

function trafficAt(chapter, t) {
  const points = chapter.traffic;
  for (let i = 1; i < points.length; i++) {
    const [t0, v0] = points[i - 1], [t1, v1] = points[i];
    if (t <= t1) return v0 + (v1 - v0) * ((t - t0) / (t1 - t0));
  }
  return points[points.length - 1][1];
}

// What fraction of the traffic each server receives
function routeShares(sim) {
  const known = sim.servers.filter(s => !s.fresh);
  const shares = new Map(sim.servers.map(s => [s, 0]));
  if (!known.length) return shares;

  if (!sim.lb) {
    const weights = DNS_SHARES[known.length - 1];
    known.forEach((s, i) => shares.set(s, weights[i]));
    // Devices that get no answer at all try another address; about half make it
    const up = known.filter(s => isUp(sim, s));
    if (up.length) {
      known.filter(s => !isUp(sim, s)).forEach(s => {
        const moved = shares.get(s) / 2;
        shares.set(s, moved);
        up.forEach(u => shares.set(u, shares.get(u) + moved / up.length));
      });
    }
    return shares;
  }

  let pool = known;
  if (sim.lb.health) {
    const healthy = known.filter(s => s.badSince === null || sim.t - s.badSince < HEALTH_DELAY_S);
    if (healthy.length) pool = healthy;
  }
  // "Least busy" follows real speed, but a dead server that fails instantly
  // never looks busy, so it still gets its turn unless health checks remove it.
  const weights = pool.map(s => {
    if (sim.lb.strategy !== 'least') return 1;
    return capacityOf(sim, s) || SERVER_SIZES[s.size].capacity;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  pool.forEach((s, i) => shares.set(s, weights[i] / total));
  return shares;
}

const delay = load => Math.min(12, 1 / Math.max(0.08, 1 - Math.min(load, 0.99)));

// Work out where every request ends up at this moment
function measure(sim) {
  const wave = 1 + 0.03 * Math.sin(sim.t * 0.9) + 0.02 * Math.sin(sim.t * 2.3);
  sim.traffic = trafficAt(sim.chapter, sim.t) * sim.pace.traffic * wave;

  const shares = routeShares(sim);
  let through = 0, slow = 0;
  sim.servers.forEach(s => {
    const asked = sim.traffic * shares.get(s);
    const capacity = capacityOf(sim, s);
    const ok = Math.min(asked, capacity);
    s.share = shares.get(s);
    s.load = capacity ? asked / capacity : (asked > 0 ? 9.99 : 0);
    s.failed = asked - ok;
    through += ok;
    slow += ok * delay(s.load);
  });
  let latency = through ? 40 * (slow / through) : 0;

  sim.served = through;
  sim.stale = 0;
  if (sim.db) {
    const hit = cacheHit(sim);
    const lookups = through * (1 - hit);
    const capacity = dbUp(sim) ? DB_SIZES[sim.db.size].capacity : 0;
    const answered = Math.min(lookups, capacity);
    sim.db.load = capacity ? lookups / capacity : (lookups > 0 ? 9.99 : 0);
    sim.db.lookups = lookups;
    sim.db.failed = lookups - answered;
    if (through) latency += 60 * (1 - hit) * delay(sim.db.load);
    sim.served = through * hit + answered;
    if (sim.cache) {
      sim.cache.hit = hit;
      if (sim.cache.staleUntil > sim.t) sim.stale = through * hit;
    }
  }
  sim.latency = Math.round(latency);
  // An out-of-date answer is better than none, but listeners notice
  sim.quality = sim.traffic ? Math.max(0, (sim.served - sim.stale * 0.2) / sim.traffic) : 1;
}

function cacheHit(sim) {
  if (!sim.cache || sim.t < sim.cache.ready) return 0;
  const warm = Math.min(1, (sim.t - sim.cache.warmFrom) / CACHE_WARM_S);
  return sim.ttl().hit * Math.max(0, warm);
}

function step(sim) {
  sim.t += DT;
  sim.ticks++;

  sim.servers.forEach(s => { if (s.fresh && isUp(sim, s)) { s.fresh = false; log(sim, 'info', `${s.name}: online`); } });
  sim.chapter.events.forEach((e, i) => {
    if (sim.t >= e.at && !sim.fired.has(i)) {
      sim.fired.add(i);
      e.run(sim, (level, text) => log(sim, level, text));
    }
  });
  sim.servers.forEach(s => {
    const bad = !isUp(sim, s) || !!s.sick;
    if (!bad) s.badSince = null;
    else if (s.badSince === null) {
      s.badSince = sim.t;
      if (sim.lb && sim.lb.health && !s.fresh) log(sim, 'warn', `load balancer: ${s.name} is failing health checks`);
    }
  });

  measure(sim);
  writeLogs(sim);

  const q = sim.quality;
  if (q >= 0.97) sim.happiness += 1.4 * DT;
  else sim.happiness -= (1 - q) * 9 * sim.pace.damage * DT;
  sim.happiness = Math.max(0, Math.min(100, sim.happiness));

  sim.totals.asked += sim.traffic * DT;
  sim.totals.good += sim.traffic * q * DT;
  if (sim.stale > 0) sim.stats.staleSeconds += DT;

  if (sim.ticks % SAMPLE_EVERY === 0) {
    sim.history.push({ t: Math.round(sim.t), asked: Math.round(sim.traffic), good: Math.round(sim.traffic * q) });
  }
}

function writeLogs(sim) {
  sim.servers.forEach(s => {
    if (s.fresh) return;
    if (!isUp(sim, s)) {
      if (s.share > 0) logEvery(sim, `${s.id}-down`, 5, 'error', `${s.name}: connection refused`);
    } else if (s.failed > 1) {
      logEvery(sim, `${s.id}-full`, 7, 'error', `${s.name}: queue full, dropping ${Math.round(s.failed)} requests/s`);
    } else if (s.load > 0.85) {
      logEvery(sim, `${s.id}-hot`, 12, 'warn', `${s.name}: CPU ${Math.round(s.load * 100)}%`);
    }
  });
  if (sim.db) {
    if (!dbUp(sim)) logEvery(sim, 'db-down', 5, 'error', 'database: restarting, not accepting queries');
    else if (sim.db.failed > 1) logEvery(sim, 'db-full', 7, 'error', `database: ${Math.round(sim.db.failed)} queries/s timed out, most are SELECT song #1`);
    else if (sim.db.load > 0.85) logEvery(sim, 'db-hot', 12, 'warn', `database: CPU ${Math.round(sim.db.load * 100)}%`);
  }
  if (sim.stale > 0) logEvery(sim, 'stale', 8, 'user', '“Why am I still hearing the old version of this song?”');
  if (sim.served / (sim.traffic || 1) < 0.9) logEvery(sim, 'user-err', 9, 'user', '“It just says something went wrong. Is the app down?”');
  else if (sim.latency > 350) logEvery(sim, 'user-slow', 12, 'user', '“Works, but it takes ages to load.”');
}

// The Builder's changes. Returns true when something changed.
function act(sim, data) {
  const { allow } = sim.chapter;
  const affordable = extra => bill(sim) + extra <= sim.cap;
  const server = () => sim.servers.find(s => s.id === data.id);
  const has = (table, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);

  switch (data.type) {
    case 'add-server': {
      if (!has(SERVER_SIZES, data.size) || sim.servers.length >= MAX_SERVERS || !affordable(SERVER_SIZES[data.size].cost)) return false;
      const s = addServer(sim, data.size, false);
      sim.mark(`Added ${s.name} (${SERVER_SIZES[data.size].name})`);
      log(sim, 'info', `${s.name}: starting up`);
      return true;
    }
    case 'resize-server': {
      const s = server();
      if (!s || !allow.size || !has(SERVER_SIZES, data.size) || data.size === s.size || sim.t < s.ready) return false;
      if (!affordable(SERVER_SIZES[data.size].cost - SERVER_SIZES[s.size].cost)) return false;
      s.size = data.size;
      s.ready = sim.t + BOOT_S;
      sim.stats.resizes++;
      sim.mark(`Resized ${s.name} to ${SERVER_SIZES[s.size].name}`);
      log(sim, 'info', `${s.name}: restarting with a new size`);
      return true;
    }
    case 'replace-server': {
      const s = server();
      if (!s || sim.t < s.ready) return false;
      s.ready = sim.t + BOOT_S;
      if (s.sick) sim.stats.replaced++;
      s.sick = 0;
      s.downUntil = 0;
      sim.mark(`Replaced ${s.name}`);
      log(sim, 'info', `${s.name}: being replaced by a fresh machine`);
      return true;
    }
    case 'remove-server': {
      const s = server();
      if (!s || sim.servers.length < 2) return false;
      sim.servers = sim.servers.filter(x => x !== s);
      sim.mark(`Removed ${s.name}`);
      log(sim, 'info', `${s.name}: shut down`);
      return true;
    }
    case 'add-lb':
      if (!allow.lb || sim.lb || !affordable(LB_COST)) return false;
      sim.lb = { strategy: 'robin', health: false };
      sim.mark('Added a load balancer');
      log(sim, 'info', 'load balancer: online');
      return true;
    case 'set-lb':
      if (!allow.lb || !sim.lb) return false;
      if (data.strategy === 'robin' || data.strategy === 'least') sim.lb.strategy = data.strategy;
      if (typeof data.health === 'boolean' && data.health !== sim.lb.health) {
        sim.lb.health = data.health;
        sim.mark(`Health checks ${data.health ? 'on' : 'off'}`);
      }
      return true;
    case 'add-cache':
      if (!allow.cache || sim.cache || !affordable(CACHE_COST)) return false;
      sim.cache = { ttl: 'medium', ready: sim.t + 2, warmFrom: sim.t + 2, staleUntil: 0, hit: 0 };
      sim.stats.cacheUsed = true;
      sim.mark('Added a cache');
      log(sim, 'info', 'cache: online and empty, filling up');
      return true;
    case 'set-ttl':
      if (!sim.cache || !has(TTLS, data.ttl) || data.ttl === sim.cache.ttl) return false;
      sim.cache.ttl = data.ttl;
      // A shorter expiry also applies to what is already stored
      if (sim.cache.staleUntil > sim.t) sim.cache.staleUntil = Math.min(sim.cache.staleUntil, sim.t + TTLS[data.ttl].seconds);
      sim.mark(`Cache expiry: ${TTLS[data.ttl].name}`);
      return true;
    case 'purge-cache':
      if (!sim.cache || sim.t < sim.cache.ready) return false;
      sim.cache.staleUntil = 0;
      sim.cache.warmFrom = sim.t;
      sim.mark('Purged the cache');
      log(sim, 'info', 'cache: emptied, filling up again');
      return true;
    case 'remove-cache':
      if (!sim.cache) return false;
      sim.cache = null;
      sim.mark('Removed the cache');
      return true;
    case 'resize-db':
      if (!allow.db || !sim.db || !has(DB_SIZES, data.size) || data.size === sim.db.size || sim.t < sim.db.ready) return false;
      if (!affordable(DB_SIZES[data.size].cost - DB_SIZES[sim.db.size].cost)) return false;
      sim.db.size = data.size;
      sim.db.ready = sim.t + BOOT_S;
      sim.stats.dbResized = true;
      sim.mark(`Resized the database to ${DB_SIZES[data.size].name}`);
      log(sim, 'info', 'database: restarting with a new size');
      return true;
    default:
      return false;
  }
}

function score(sim) {
  const success = sim.totals.asked ? sim.totals.good / sim.totals.asked : 1;
  const cost = bill(sim);
  const survived = sim.happiness > 0;
  return {
    survived,
    success: Math.round(success * 100),
    happiness: Math.round(sim.happiness),
    bill: cost,
    stars: !survived ? [] : [
      { name: 'Kept the app alive', got: true },
      { name: '90% of requests answered well', got: success >= 0.9 },
      { name: `Final bill of $${sim.chapter.lean} or less`, got: cost <= sim.chapter.lean }
    ]
  };
}

/* ── Game flow ── */

const chapterOf = s => CHAPTERS[s.chapter];
// Seat 0 builds first, then the two swap every chapter
const roleOf = (s, idx) => ((s.chapter - s.firstChapter + idx) % 2 === 0 ? 'builder' : 'detective');

function enter(game, stage) {
  const s = game.state;
  s.stage = stage;
  s.ready = [false, false];
}

function beginChapter(game, index) {
  const s = game.state;
  s.chapter = index;
  s.attempts = 0;
  prepare(game);
  enter(game, 'story');
}

function prepare(game) {
  const s = game.state;
  s.sim = createSim(chapterOf(s), game.settings.pace);
  s.run++;
  s.paused = null;
  s.hintsShown = 0;
  s.diagnosis = { solved: false, retryAt: 0, wrong: null };
  s.ping = null;
  s.answers = [null, null];
  s.result = null;
}

function beginIncident(game, ctx) {
  enter(game, 'incident');
  game.state.attempts++;
  ctx.setTimer(() => tick(game, ctx), TICK_MS);
}

function tick(game, ctx) {
  const s = game.state;
  if (s.stage !== 'incident') return;
  if (!s.paused) {
    step(s.sim);
    if (s.sim.happiness <= 0 || s.sim.t >= s.sim.chapter.duration) {
      s.result = score(s.sim);
      enter(game, 'debrief');
      ctx.broadcast();
      return;
    }
    ctx.broadcast();
  }
  ctx.setTimer(() => tick(game, ctx), TICK_MS);
}

// Both players pressed the button that moves the story on
function advance(game, ctx) {
  const s = game.state;
  if (s.stage === 'story') return beginIncident(game, ctx);
  if (s.stage === 'debrief') {
    if (s.result.survived) return enter(game, 'quiz');
    prepare(game);
    return beginIncident(game, ctx);
  }
  if (s.stage === 'quiz') {
    const stars = s.result.survived ? s.result.stars.filter(x => x.got).length : 0;
    const right = s.answers.filter((a, i) => a === chapterOf(s).quiz[i].answer).length;
    s.report.push({ chapter: chapterOf(s).id, title: chapterOf(s).title, concept: chapterOf(s).concept, stars, right });
    if (s.chapter + 1 < CHAPTERS.length) return beginChapter(game, s.chapter + 1);
    s.stage = 'finale';
    ctx.finish({ coop: true, report: s.report });
  }
}

/* ── What each person may see ── */

function buildView(sim) {
  return {
    servers: sim.servers.map(s => ({ id: s.id, name: s.name, size: s.size, booting: sim.t < s.ready })),
    lb: sim.lb && { ...sim.lb },
    cache: sim.cache && { ttl: sim.cache.ttl, booting: sim.t < sim.cache.ready },
    db: sim.db && { size: sim.db.size, booting: sim.t < sim.db.ready },
    bill: bill(sim),
    cap: sim.cap
  };
}

function watchView(sim) {
  const pct = v => Math.round(Math.min(v, 9.99) * 100);
  return {
    servers: sim.servers.map(s => ({
      id: s.id, name: s.name,
      status: s.fresh ? 'starting' : !isUp(sim, s) ? 'down' : s.sick ? 'sick' : 'up',
      load: pct(s.load), share: Math.round(s.share * 100),
      rps: Math.round(sim.traffic * s.share), failed: Math.round(s.failed)
    })),
    lb: !!sim.lb,
    cache: sim.cache && { hit: pct(sim.cache.hit || 0), stale: sim.stale > 0 },
    db: sim.db && { status: dbUp(sim) ? 'up' : 'down', load: pct(sim.db.load), rps: Math.round(sim.db.lookups), failed: Math.round(sim.db.failed) },
    success: Math.round((sim.traffic ? sim.served / sim.traffic : 1) * 100),
    latency: sim.latency,
    logs: sim.logs.slice(-9),
    history: sim.history.slice(-30)
  };
}

function viewFor(game, idx) {
  const s = game.state;
  const { sim } = s;
  const c = chapterOf(s);
  const role = idx === -1 ? 'spectator' : roleOf(s, idx);
  const out = {
    stage: s.stage, role, roles: [roleOf(s, 0), roleOf(s, 1)],
    run: s.run, attempts: s.attempts,
    chapter: { id: c.id, total: CHAPTERS.length, title: c.title, concept: c.concept, goal: c.goal, duration: c.duration },
    ready: s.ready
  };

  if (s.stage === 'story') {
    out.story = c.story;
    out.toolbox = c.toolbox;
  }

  if (s.stage === 'incident') {
    out.t = Math.round(sim.t);
    out.happiness = Math.round(sim.happiness);
    out.traffic = Math.round(sim.traffic);
    out.paused = s.paused;
    out.canPause = sim.pace.pause;
    out.ping = s.ping;
    out.pings = PINGS;
    out.hints = c.hints.slice(0, s.hintsShown);
    out.hintsLeft = c.hints.length - s.hintsShown;
    out.diagnosis = { solved: s.diagnosis.solved, bonus: c.bonus };
    if (role !== 'detective') {
      out.build = buildView(sim);
      out.allow = c.allow;
      out.catalog = CATALOG;
    }
    if (role !== 'builder') {
      out.watch = watchView(sim);
      const right = c.diagnosis.options.find(o => o.correct);
      Object.assign(out.diagnosis, {
        question: c.diagnosis.question,
        options: c.diagnosis.options.map(o => o.text),
        wait: Math.max(0, Math.ceil(s.diagnosis.retryAt - sim.t)),
        wrong: s.diagnosis.wrong === null ? null : { i: s.diagnosis.wrong, why: c.diagnosis.options[s.diagnosis.wrong].why },
        why: s.diagnosis.solved ? right.why : null
      });
    }
  }

  if (s.stage === 'debrief') {
    out.result = s.result;
    out.history = sim.history;
    out.marks = sim.marks;
    out.cause = c.diagnosis.options.find(o => o.correct).why.replace(/^Right\. /, '');
    out.review = s.result.survived ? c.review(sim) : null;
    out.realWorld = s.result.survived ? c.realWorld : null;
    out.hints = s.result.survived ? [] : c.hints;
    out.canSkip = !s.result.survived && s.attempts >= 2;
  }

  if (s.stage === 'quiz') {
    // Right answers stay on the server until that player has answered
    out.quiz = c.quiz.map((q, i) => {
      const done = s.answers[i] !== null;
      return {
        q: q.q, options: q.options, done, picked: s.answers[i],
        answer: done ? q.answer : null, why: done ? q.why : null
      };
    });
    out.last = s.chapter + 1 === CHAPTERS.length;
    out.nextTitle = out.last ? null : CHAPTERS[s.chapter + 1].title;
  }
  return out;
}

module.exports = {
  id: 'launch-night',
  name: 'Launch Night',
  emoji: '🚀',
  description: 'Co-op story. Keep a music startup online as it goes viral, and learn real system design together.',
  minPlayers: 2,
  maxPlayers: 2,
  coop: true,
  settings: [
    {
      key: 'chapter', label: 'Start at', default: 1,
      options: CHAPTERS.map(c => ({ value: c.id, label: `${c.id}. ${c.title}` }))
    },
    {
      key: 'pace', label: 'Pace', default: 'learning',
      options: [
        { value: 'learning', label: 'Learning (you can pause to talk)' },
        { value: 'challenge', label: 'Challenge (no pausing, more traffic)' }
      ]
    }
  ],

  start(game) {
    const first = game.settings.chapter - 1;
    game.state = { firstChapter: first, run: 0, report: [], lastPing: [0, 0], pingId: 0 };
    beginChapter(game, first);
  },

  onInput(game, idx, data, ctx) {
    const s = game.state;
    if (!data || typeof data !== 'object') return;
    const role = roleOf(s, idx);

    if (data.type === 'ready') {
      if (s.stage === 'incident' || s.ready[idx]) return;
      if (s.stage === 'quiz' && s.answers.includes(null)) return;
      s.ready[idx] = true;
      if (s.ready.every(Boolean)) advance(game, ctx);
      // ctx.finish has already told everyone about the finale
      if (game.phase === 'playing') ctx.broadcast();
      return;
    }

    if (data.type === 'skip') {
      if (s.stage !== 'debrief' || s.result.survived || s.attempts < 2) return;
      enter(game, 'quiz');
      ctx.broadcast();
      return;
    }

    if (data.type === 'answer') {
      const q = chapterOf(s).quiz[idx];
      if (s.stage !== 'quiz' || s.answers[idx] !== null) return;
      if (!Number.isInteger(data.i) || !q.options[data.i]) return;
      s.answers[idx] = data.i;
      ctx.broadcast();
      return;
    }

    if (s.stage !== 'incident') return;

    if (data.type === 'pause') {
      if (!s.sim.pace.pause) return;
      s.paused = s.paused ? null : { by: idx };
      ctx.broadcast();
    } else if (data.type === 'hint') {
      if (s.hintsShown >= chapterOf(s).hints.length) return;
      s.hintsShown++;
      ctx.broadcast();
    } else if (data.type === 'ping') {
      const known = ['lb', 'cache', 'db'].includes(data.target) || s.sim.servers.some(x => x.id === data.target);
      if (!known || typeof data.msg !== 'string' || !Object.prototype.hasOwnProperty.call(PINGS, data.msg)) return;
      if (ctx.now() - s.lastPing[idx] < PING_MS) return;
      s.lastPing[idx] = ctx.now();
      s.ping = { id: ++s.pingId, by: idx, target: data.target, msg: data.msg };
      ctx.broadcast();
    } else if (data.type === 'diagnose') {
      const options = chapterOf(s).diagnosis.options;
      const d = s.diagnosis;
      if (role !== 'detective' || d.solved || s.sim.t < d.retryAt) return;
      if (!Number.isInteger(data.i) || !options[data.i]) return;
      if (options[data.i].correct) {
        d.solved = true;
        d.wrong = null;
        s.sim.cap += chapterOf(s).bonus;
        s.sim.mark('Found the root cause', 'good');
      } else {
        d.wrong = data.i;
        d.retryAt = s.sim.t + DIAGNOSE_COOLDOWN;
      }
      ctx.broadcast();
    } else if (role === 'builder' && act(s.sim, data)) {
      measure(s.sim);
      ctx.broadcast();
    }
  },

  onPlayerLeft(game, idx, ctx) {
    ctx.finish({ coop: true, left: idx, report: game.state.report });
  },

  publicState(game) { return viewFor(game, -1); },
  playerState(game, idx) { return viewFor(game, idx); },

  // For tests
  _sim: { CHAPTERS, createSim, step, act, score, bill }
};
