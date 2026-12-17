// ── Launch Night: the simulation ────────────────────────────────
// Requests flow: listeners → rate limiter → CDN → load balancer → servers →
// cache → database, with side trips to the job queue, the suggestions
// service and payments. Each chapter switches on the pieces it teaches.
// Numbers are simplified, but every cause and effect points the right way.

const DATA = require('../public/js/games/launch-night-data');
const { servers: SERVERS, db: DBS, parts: PARTS, settings: SETTINGS } = DATA;

const TICK_MS = 500;
const DT = TICK_MS / 1000;            // simulated seconds per tick
const SAMPLE_EVERY = 4;               // keep one graph point every 2 s

const BOOT_S = 5;                     // new, resized or replaced machines
const HEALTH_DELAY_S = 3;             // how long a health check takes to notice
const WARM_S = 8;                     // cache and CDN fill up
const FAILOVER_S = 3;                 // automatic switch to a copy
const DISK_DEAD_S = 60;               // main database, if nobody steps in
const JOBS_PER_WORKER = 2;
const COMBO_S = 10;                   // healthy seconds per streak level
const MAX_COMBO = 5;
const MAX_BOOSTS = 2;

const TTL = { short: { seconds: 5, hit: 0.72 }, medium: { seconds: 60, hit: 0.92 }, long: { seconds: 3600, hit: 0.98 } };
const LIMITS = { loose: { bots: 0.45, real: 0 }, balanced: { bots: 0.97, real: 0.005 }, strict: { bots: 1, real: 0.14 } };

// Without a load balancer, devices keep using the first address they saw
const DNS_SHARES = [[1], [0.6, 0.4], [0.7, 0.2, 0.1], [0.64, 0.18, 0.1, 0.08], [0.6, 0.17, 0.1, 0.07, 0.06]];

const PACES = {
  learning: { damage: 0.6, traffic: 1, pause: true, pageTime: 30 },
  challenge: { damage: 0.9, traffic: 1.08, pause: false, pageTime: 18 }
};

const has = (table, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);

function newPart(id, given = {}) {
  const base = {
    lb: { strategy: 'robin', health: false },
    cache: { ttl: 'medium', staleUntil: 0, hit: 0 },
    cdn: { scope: 'files' },
    queue: { ack: 'early', backlog: 0, wait: 0, workers: 1, workersDownUntil: 0 },
    limiter: { level: 'loose' },
    db: { size: 'S', replicas: 0, shards: 1, auto: false, sync: false, key: 'signup', downUntil: 0, loads: [] },
    dep: { timeout: false, breaker: false, fallback: 'error' },
    pay: { idem: false },
    sync: { likes: 'consistent', tickets: 'available' }
  }[id];
  return { ...base, ready: 0, warmFrom: -WARM_S, ...given };
}

function createSim(chapter, pace = 'learning') {
  const sim = {
    chapter,
    pace: PACES[pace],
    t: 0, ticks: 0,
    happiness: 80,
    cap: chapter.cap,
    servers: [], nextServer: 1,
    parts: {},
    traffic: 0, bots: 0, jobs: 0, lost: 0, latency: 0, quality: 1, harm: {},
    flow: { edge: 0, blocked: 0, bots: 0 },
    depSlow: false, flaky: false, split: false, fame: 0.55,   // changed by chapter events
    effects: { surge: 0, waiting: 0 },                        // boosts, running until
    boosts: 0, boostsUsed: 0,
    combo: 1, healthyFor: 0, bestCombo: 1, points: 0,
    history: [], marks: [], logs: [], nextLog: 1, logged: {},
    talk: null,
    fired: new Set(), said: new Set(),
    totals: { asked: 0, good: 0 },
    stats: {
      maxServers: 0, resizes: 0, replaced: 0, used: {}, dbResized: false, staleSeconds: 0, leakSeconds: 0,
      jobsLost: 0, worstBacklog: 0, doubleSeconds: 0, failovers: 0, writesLost: false, wrongSeconds: {}
    }
  };
  sim.mark = (text, kind = 'action') => sim.marks.push({ t: Math.round(sim.t), text, kind });
  sim.log = (level, text) => log(sim, level, text);
  chapter.setup.servers.forEach(size => addServer(sim, size, true));
  Object.entries(chapter.setup.parts || {}).forEach(([id, given]) => { sim.parts[id] = newPart(id, given); });
  measure(sim);
  return sim;
}

function addServer(sim, size, ready) {
  const server = {
    id: `web-${sim.nextServer}`, size,
    ready: ready ? 0 : sim.t + BOOT_S,
    fresh: !ready,                    // never been online yet: nobody routes to it
    downUntil: 0, sick: 0, badSince: null,
    load: 0, share: 0, rps: 0, failed: 0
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
  if (sim.logged[key] !== undefined && sim.t - sim.logged[key] < gap) return;
  sim.logged[key] = sim.t;
  log(sim, level, text);
}

const isUp = (sim, s) => sim.t >= s.ready && sim.t >= s.downUntil;
const warmth = (sim, part) => (sim.t < part.ready ? 0 : Math.min(1, Math.max(0, (sim.t - part.warmFrom) / WARM_S)));
const surge = sim => (sim.t < sim.effects.surge ? 1.6 : 1);
const dbMainUp = (sim, db) => sim.t >= db.ready && sim.t >= db.downUntil;

// A slow service makes servers wait, and a waiting server cannot do other work
function waitingFactor(sim) {
  const { dep } = sim.parts;
  if (!dep || !sim.depSlow) return 1;
  if (!dep.timeout) return 0.28;      // a breaker counts failures, and waiting forever never fails
  return dep.breaker ? 1 : 0.72;
}
const capacityOf = (sim, s) => (isUp(sim, s) ? SERVERS[s.size].capacity * (s.sick || 1) * waitingFactor(sim) * surge(sim) : 0);

const dbCost = db => DBS[db.size].cost * (db.shards + db.replicas);

function bill(sim) {
  let sum = sim.servers.reduce((n, s) => n + SERVERS[s.size].cost, 0);
  for (const [id, part] of Object.entries(sim.parts)) {
    if (PARTS[id]) sum += PARTS[id].cost;
    if (id === 'db') sum += dbCost(part);
    if (id === 'queue') sum += part.workers * DATA.workerCost;
  }
  return sum;
}

function curve(points, t) {
  if (!points) return 0;
  for (let i = 1; i < points.length; i++) {
    const [t0, v0] = points[i - 1], [t1, v1] = points[i];
    if (t <= t1) return v0 + (v1 - v0) * ((t - t0) / (t1 - t0));
  }
  return points[points.length - 1][1];
}

// What fraction of the traffic each server receives
function routeShares(sim) {
  const { lb } = sim.parts;
  const known = sim.servers.filter(s => !s.fresh);
  const shares = new Map(sim.servers.map(s => [s, 0]));
  if (!known.length) return shares;

  if (!lb) {
    known.forEach((s, i) => shares.set(s, DNS_SHARES[known.length - 1][i]));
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
  if (lb.health) {
    const healthy = known.filter(s => s.badSince === null || sim.t - s.badSince < HEALTH_DELAY_S);
    if (healthy.length) pool = healthy;
  }
  // "Least busy" follows real speed, but a dead server that fails instantly
  // never looks busy, so it still gets its turn unless health checks remove it.
  const weights = pool.map(s => (lb.strategy === 'least' ? capacityOf(sim, s) || SERVERS[s.size].capacity : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  pool.forEach((s, i) => shares.set(s, weights[i] / total));
  return shares;
}

const delay = load => Math.min(12, 1 / Math.max(0.08, 1 - Math.min(load, 0.99)));
const fitInto = load => (load > 1 ? 1 / load : 1);

// How evenly the chosen key spreads rows over the shards
function shardWeights(sim, db) {
  if (db.shards === 1) return [1];
  const hot = { listener: 1 / db.shards, artist: Math.max(sim.fame, 1 / db.shards), signup: 0.85 }[db.key];
  return Array.from({ length: db.shards }, (_, i) => (i === 0 ? hot : (1 - hot) / (db.shards - 1)));
}

function measureDb(sim, reads, writes) {
  const { db } = sim.parts;
  const size = DBS[db.size].capacity * surge(sim);
  const mainUp = dbMainUp(sim, db);
  const readers = db.replicas + (mainUp ? 1 : 0);
  const writeWork = writes * (db.sync && db.replicas ? 1.15 : 1);
  let okReads = 0, okWrites = 0;
  db.loads = shardWeights(sim, db).map(w => {
    const readPart = readers ? (reads * w) / readers : 0;
    // Copies answer reads, and repeat every write to stay up to date
    const load = (writeWork * w + readPart) / size;
    const fit = fitInto(load);
    if (readers) okReads += reads * w * fit;
    if (mainUp) okWrites += writes * w * fit;
    return readers ? load : 0;
  });
  db.load = Math.max(...db.loads);
  db.failed = reads + writes - okReads - okWrites;
  return { okReads, okWrites };
}

const workRate = sim => (sim.t < sim.parts.queue.workersDownUntil ? 0 : sim.parts.queue.workers * JOBS_PER_WORKER * surge(sim));

// Work out where every request ends up at this moment
function measure(sim) {
  const { chapter: c, parts } = sim;
  const wave = 1 + 0.03 * Math.sin(sim.t * 0.9) + 0.02 * Math.sin(sim.t * 2.3);
  sim.traffic = curve(c.traffic, sim.t) * sim.pace.traffic * wave * (sim.t < sim.effects.waiting ? 0.55 : 1);
  sim.bots = curve(c.bots, sim.t) * sim.pace.traffic;
  sim.jobs = curve(c.jobs, sim.t) * sim.pace.traffic;
  const harm = sim.harm = {};         // reason → unhappy requests per second

  // Front door
  const limit = parts.limiter && sim.t >= parts.limiter.ready ? LIMITS[parts.limiter.level] : { bots: 0, real: 0 };
  const bots = sim.bots * (1 - limit.bots);
  let real = sim.traffic * (1 - limit.real);
  harm.blocked = sim.traffic - real;

  // Copies near the listener
  const files = c.files || 0, far = c.far || 0;
  let edge = 0, edgeFiles = 0;
  if (parts.cdn) {
    const warm = warmth(sim, parts.cdn);
    edge = edgeFiles = real * files * 0.95 * warm;
    if (parts.cdn.scope === 'all') {
      const personal = real * (1 - files) * 0.9 * warm;
      edge += personal;
      harm.leaked = personal * 0.8;
    }
  }
  const longTrips = (real * files - edgeFiles) * far;
  harm.far = longTrips * 0.5;
  real -= edge;

  // Web servers. Slow jobs steal their time unless a queue takes them away
  const shares = routeShares(sim);
  const arriving = real + bots;
  const jobWork = parts.queue ? 0 : sim.jobs * (c.jobCost || 0);
  let pass = 0, slow = 0;
  sim.servers.forEach(s => {
    const share = shares.get(s);
    const asked = (arriving + jobWork) * share;
    const capacity = capacityOf(sim, s);
    const fit = asked ? Math.min(1, capacity / asked) : 1;
    s.share = share;
    s.rps = arriving * share;
    s.load = capacity ? asked / capacity : (asked > 0 ? 9.99 : 0);
    s.failed = s.rps * (1 - fit);
    pass += share * fit;
    slow += share * fit * delay(s.load);
  });
  harm.servers = real * (1 - pass);
  let latency = pass ? 40 * (slow / pass) : 0;
  const through = real * pass;
  const all = arriving * pass;

  if (parts.db) {
    const w = c.writes || 0;
    const hit = parts.cache ? TTL[parts.cache.ttl].hit * warmth(sim, parts.cache) : 0;
    const reads = all * (1 - w) * (1 - hit), writes = all * w;
    const { okReads, okWrites } = measureDb(sim, reads, writes);
    harm.db = through * ((reads ? (1 - w) * (1 - hit) * (1 - okReads / reads) : 0) + (writes ? w * (1 - okWrites / writes) : 0));
    latency += 60 * ((1 - w) * (1 - hit) + w) * delay(parts.db.load) + (parts.db.sync && parts.db.replicas ? 35 : 0);
    if (parts.cache) {
      parts.cache.hit = hit;
      // An out-of-date answer is better than none, but listeners notice
      if (parts.cache.staleUntil > sim.t) harm.stale = through * hit * 0.2;
    }
  }

  if (parts.queue) {
    parts.queue.wait = parts.queue.backlog / Math.max(0.5, workRate(sim));
    if (parts.queue.wait > 12) harm.waiting = sim.traffic * Math.min(0.35, (parts.queue.wait - 12) / 60);
  }
  if (parts.dep && sim.depSlow && parts.dep.timeout && parts.dep.fallback === 'error') harm.dep = through * 0.3;
  if (parts.pay && sim.flaky && !parts.pay.idem) harm.double = through * 0.22;
  if (parts.sync && sim.split) {
    if (parts.sync.likes === 'consistent') harm.likes = through * 0.28;
    if (parts.sync.tickets === 'available') harm.seats = through * 0.22;
  }

  const sum = keys => keys.reduce((a, k) => a + (harm[k] || 0), 0);
  sim.quality = sim.traffic ? Math.max(0, 1 - sum(Object.keys(harm)) / sim.traffic) : 1;
  sim.lost = Math.min(sim.traffic, sum(['blocked', 'servers', 'db', 'dep', 'likes']));
  const atEdge = sim.traffic ? edge / sim.traffic : 0;
  sim.latency = Math.round(latency * (1 - atEdge) + 25 * atEdge + (sim.traffic ? 600 * (longTrips / sim.traffic) : 0));
  sim.flow = { edge: atEdge, bots, blocked: sim.bots - bots };
}

/* ── Things that go wrong, used by the chapters ── */

const trouble = {
  // The main database's disk dies. A copy can take over, by itself or by hand
  dbDies(sim) {
    const { db } = sim.parts;
    if (!db) return;
    db.downUntil = sim.t + DISK_DEAD_S;
    sim.mark('The main database dies', 'bad');
    log(sim, 'error', 'database: main disk has failed, not answering');
    if (db.auto && db.replicas) db.failoverAt = sim.t + FAILOVER_S;
  },
  workersCrash(sim) {
    const { queue } = sim.parts;
    if (!queue) return;
    queue.workersDownUntil = sim.t + 5;
    sim.mark('Every worker restarts', 'bad');
    if (queue.ack === 'early') {
      const lost = 20 + queue.workers * 4;
      sim.stats.jobsLost += lost;
      sim.happiness -= 14;
      log(sim, 'error', `workers: restarted. ${lost} uploads were ticked off but never finished`);
      log(sim, 'user', '“It said my song was uploaded. Where is it?”');
    } else {
      log(sim, 'warn', 'workers: restarted. Unfinished jobs went back in line');
    }
  }
};

function promote(sim, how) {
  const { db } = sim.parts;
  db.failoverAt = null;
  if (!db.replicas || db.downUntil <= sim.t) return;
  db.replicas--;
  db.downUntil = 0;
  db.rebuildAt = sim.t + 20;          // the dead machine returns as a fresh copy
  sim.stats.failovers++;
  sim.mark(`A copy becomes the main database (${how})`, 'good');
  log(sim, 'info', 'database: a copy is now the main database');
  if (!db.sync) {
    sim.stats.writesLost = true;
    sim.happiness -= 5;
    log(sim, 'user', '“The playlist I saved a second ago is gone.”');
  }
}

/* ── One tick ── */

function step(sim) {
  sim.t += DT;
  sim.ticks++;
  const { chapter: c, parts } = sim;

  sim.servers.forEach(s => { if (s.fresh && isUp(sim, s)) { s.fresh = false; log(sim, 'info', `${s.id}: online`); } });
  (c.events || []).forEach((e, i) => {
    if (sim.t >= e.at && !sim.fired.has(i)) { sim.fired.add(i); e.run(sim, trouble); }
  });
  (c.talk || []).forEach((line, i) => {
    if (sim.t < line.at || sim.said.has(i)) return;
    sim.said.add(i);
    if (!line.when || line.when(sim)) sim.talk = { id: i, who: line.who, mood: line.mood || 'happy', text: line.text };
  });
  const { db, queue } = parts;
  if (db && db.failoverAt && sim.t >= db.failoverAt) promote(sim, 'automatic');
  if (db && db.rebuildAt && sim.t >= db.rebuildAt) {
    db.rebuildAt = null;
    if (db.replicas < DATA.maxReplicas && bill(sim) + DBS[db.size].cost <= sim.cap) {
      db.replicas++;
      log(sim, 'info', 'database: the repaired machine is back as a copy');
    }
  }
  sim.servers.forEach(s => {
    const bad = !isUp(sim, s) || !!s.sick;
    if (!bad) s.badSince = null;
    else if (s.badSince === null) {
      s.badSince = sim.t;
      if (parts.lb && parts.lb.health && !s.fresh) log(sim, 'warn', `load balancer: ${s.id} is failing health checks`);
    }
  });

  if (queue) {
    queue.backlog = Math.max(0, queue.backlog + (sim.jobs - workRate(sim)) * DT);
    sim.stats.worstBacklog = Math.max(sim.stats.worstBacklog, queue.backlog);
  }
  measure(sim);
  writeLogs(sim);

  const q = sim.quality;
  if (q >= 0.97) sim.happiness += 1.4 * DT;
  else sim.happiness -= (1 - q) * 9 * sim.pace.damage * DT;
  sim.happiness = Math.max(c.safe ? 25 : 0, Math.min(100, sim.happiness));

  // Streak: ten healthy seconds raise it, a bad moment ends it
  if (q >= 0.95) {
    sim.healthyFor += DT;
    sim.combo = Math.min(MAX_COMBO, 1 + Math.floor(sim.healthyFor / COMBO_S));
    sim.bestCombo = Math.max(sim.bestCombo, sim.combo);
  } else if (q < 0.88) {
    sim.healthyFor = 0;
    sim.combo = 1;
  }
  sim.points += sim.traffic * q * DT * sim.combo;

  sim.totals.asked += sim.traffic * DT;
  sim.totals.good += sim.traffic * q * DT;
  if (sim.harm.stale) sim.stats.staleSeconds += DT;
  if (sim.harm.leaked) sim.stats.leakSeconds += DT;
  if (sim.harm.double) sim.stats.doubleSeconds += DT;
  ['likes', 'seats', 'dep', 'blocked'].forEach(k => {
    if (sim.harm[k] > sim.traffic * 0.05) sim.stats.wrongSeconds[k] = (sim.stats.wrongSeconds[k] || 0) + DT;
  });

  if (sim.ticks % SAMPLE_EVERY === 0) {
    sim.history.push({ t: Math.round(sim.t), asked: Math.round(sim.traffic), good: Math.round(sim.traffic * q) });
  }
}

function writeLogs(sim) {
  const { parts, harm } = sim;
  const { db, queue, dep } = parts;
  const user = (key, gap, text) => logEvery(sim, key, gap, 'user', text);

  sim.servers.forEach(s => {
    if (s.fresh) return;
    if (!isUp(sim, s)) {
      if (s.share > 0) logEvery(sim, `${s.id}-down`, 5, 'error', `${s.id}: connection refused`);
    } else if (s.failed > 1) {
      logEvery(sim, `${s.id}-full`, 9, 'error', waitingFactor(sim) < 0.5
        ? `${s.id}: every thread is waiting for "suggestions"`
        : `${s.id}: queue full, dropping ${Math.round(s.failed)} requests/s`);
    } else if (s.load > 0.85) logEvery(sim, `${s.id}-hot`, 12, 'warn', `${s.id}: CPU ${Math.round(s.load * 100)}%`);
  });
  if (db) {
    const load = Math.round(db.load * 100);
    if (!dbMainUp(sim, db)) logEvery(sim, 'db-down', 5, 'error', db.replicas ? 'database: main is down, the copies can only be read' : 'database: not accepting queries');
    else if (db.failed > 1) logEvery(sim, 'db-full', 7, 'error', `database: ${Math.round(db.failed)} queries/s timed out${sim.chapter.dbNote ? `, ${sim.chapter.dbNote}` : ''}`);
    else if (db.load > 0.85) logEvery(sim, 'db-hot', 12, 'warn', `database: CPU ${load}%`);
    if (db.shards > 1 && db.load > 0.9 && db.loads[0] > db.loads[1] * 1.5) {
      logEvery(sim, 'db-shard', 10, 'warn', `database: shard 1 is at ${load}%, the others at ${Math.round(db.loads[1] * 100)}%`);
    }
  }
  if (sim.bots > 20) logEvery(sim, 'bots', 10, 'warn', `access log: ${Math.round(sim.bots)} requests/s from a handful of addresses`);
  if (queue && queue.wait > 12) logEvery(sim, 'queue', 9, 'warn', `queue: ${Math.round(queue.backlog)} jobs waiting, about ${Math.round(queue.wait)} s behind`);
  if (!queue && sim.jobs * (sim.chapter.jobCost || 0) > 40) logEvery(sim, 'jobs', 11, 'warn', `web servers: busy converting ${Math.round(sim.jobs)} uploads/s`);
  if (dep && sim.depSlow) {
    logEvery(sim, 'dep', 9, 'error', !dep.timeout ? 'suggestions: no answer after 30 s, still waiting'
      : dep.breaker ? 'circuit breaker: open, not calling suggestions' : 'suggestions: timed out after 1 s');
  }
  if (harm.stale) user('stale', 8, '“Why am I still hearing the old version of this song?”');
  if (harm.leaked) user('leak', 7, '“Why can I see someone else\'s playlists?!”');
  if (harm.far > sim.traffic * 0.04) user('far', 9, '“Songs take forever to start here in Tokyo.”');
  if (harm.double) user('double', 7, '“You charged my card twice for one ticket!”');
  if (harm.seats) user('seats', 8, '“Two of us have a ticket for the same seat.”');
  if (harm.likes) user('likes', 8, '“The like button just shows an error.”');
  if (harm.blocked > sim.traffic * 0.05) user('blocked', 8, '“It says too many requests. I only clicked twice!”');
  if (harm.waiting) user('slowjobs', 10, '“My upload has been processing for ages.”');
  if (sim.lost > sim.traffic * 0.1) user('user-err', 9, '“It just says something went wrong. Is the app down?”');
  else if (sim.latency > 350) user('user-slow', 12, '“Works, but it takes ages to load.”');
}

/* ── The Builder's changes: returns true when something changed ── */

const settingOpen = (part, setting) => !setting.needs
  || (setting.needs === 'replicas' ? part.replicas > 0 : part.shards > 1);
const oneStep = by => by === 1 || by === -1;

function act(sim, data) {
  const { parts, chapter } = sim;
  const allowed = id => chapter.allow.includes(id);
  const affordable = extra => extra <= 0 || bill(sim) + extra <= sim.cap;
  const server = () => sim.servers.find(s => s.id === data.id);
  const { db, queue, cache } = parts;

  switch (data.type) {
    case 'add-server': {
      if (!has(SERVERS, data.size) || sim.servers.length >= DATA.maxServers || !affordable(SERVERS[data.size].cost)) return false;
      const s = addServer(sim, data.size, false);
      sim.mark(`Added ${s.id} (${SERVERS[data.size].name})`);
      log(sim, 'info', `${s.id}: starting up`);
      return true;
    }
    case 'resize-server': {
      const s = server();
      if (!s || !has(SERVERS, data.size) || data.size === s.size || sim.t < s.ready) return false;
      if (!affordable(SERVERS[data.size].cost - SERVERS[s.size].cost)) return false;
      s.size = data.size;
      s.ready = sim.t + BOOT_S;
      sim.stats.resizes++;
      sim.mark(`Resized ${s.id} to ${SERVERS[s.size].name}`);
      log(sim, 'info', `${s.id}: restarting with a new size`);
      return true;
    }
    case 'replace-server': {
      const s = server();
      if (!s || sim.t < s.ready) return false;
      s.ready = sim.t + BOOT_S;
      if (s.sick) sim.stats.replaced++;
      s.sick = 0;
      s.downUntil = 0;
      sim.mark(`Replaced ${s.id}`);
      log(sim, 'info', `${s.id}: being replaced by a fresh machine`);
      return true;
    }
    case 'remove-server': {
      const s = server();
      if (!s || sim.servers.length < 2) return false;
      sim.servers = sim.servers.filter(x => x !== s);
      sim.mark(`Removed ${s.id}`);
      log(sim, 'info', `${s.id}: shut down`);
      return true;
    }
    case 'buy': {
      const id = data.part;
      if (!has(PARTS, id) || !allowed(id) || parts[id]) return false;
      if (!affordable(PARTS[id].cost + (id === 'queue' ? DATA.workerCost : 0))) return false;
      parts[id] = newPart(id, { ready: sim.t + 2, warmFrom: sim.t + 2 });
      sim.stats.used[id] = true;
      sim.mark(`Added: ${PARTS[id].name}`);
      log(sim, 'info', `${PARTS[id].name.toLowerCase()}: online`);
      return true;
    }
    case 'sell': {
      const id = data.part;
      if (!has(PARTS, id) || !parts[id] || !allowed(id)) return false;
      delete parts[id];
      sim.mark(`Removed: ${PARTS[id].name}`);
      return true;
    }
    case 'set': {
      const part = has(SETTINGS, data.part) && parts[data.part];
      const setting = part && has(SETTINGS[data.part], data.key) && SETTINGS[data.part][data.key];
      const option = setting && setting.options.find(o => o[0] === data.value);
      if (!option || part[data.key] === data.value || !settingOpen(part, setting)) return false;
      part[data.key] = data.value;
      // A shorter expiry also applies to what is already stored
      if (data.key === 'ttl' && part.staleUntil > sim.t) part.staleUntil = Math.min(part.staleUntil, sim.t + TTL[data.value].seconds);
      if (data.key === 'auto' && data.value && db.downUntil > sim.t) db.failoverAt = sim.t + FAILOVER_S;
      if (data.key === 'key') {
        part.ready = sim.t + 2;
        log(sim, 'info', 'database: moving rows to their new shards');
      }
      sim.mark(`${setting.label}: ${option[1].toLowerCase()}`);
      return true;
    }
    case 'purge-cache':
      if (!cache || sim.t < cache.ready) return false;
      cache.staleUntil = 0;
      cache.warmFrom = sim.t;
      sim.mark('Purged the cache');
      log(sim, 'info', 'cache: emptied, filling up again');
      return true;
    case 'worker': {
      if (!queue || !oneStep(data.by)) return false;
      const n = queue.workers + data.by;
      if (n < 1 || n > DATA.maxWorkers || !affordable(data.by * DATA.workerCost)) return false;
      queue.workers = n;
      sim.mark(data.by > 0 ? `Added worker ${n}` : 'Removed a worker');
      return true;
    }
    case 'resize-db':
      if (!allowed('db') || !db || !has(DBS, data.size) || data.size === db.size || !dbMainUp(sim, db)) return false;
      if (!affordable((DBS[data.size].cost - DBS[db.size].cost) * (db.shards + db.replicas))) return false;
      db.size = data.size;
      db.ready = sim.t + BOOT_S;
      sim.stats.dbResized = true;
      sim.mark(`Resized the database to ${DBS[data.size].name}`);
      log(sim, 'info', 'database: restarting with a new size');
      return true;
    case 'replica': {
      if (!allowed('replica') || !db || !oneStep(data.by)) return false;
      const n = db.replicas + data.by;
      if (n < 0 || n > DATA.maxReplicas || !affordable(data.by * DBS[db.size].cost)) return false;
      if (data.by > 0 && db.downUntil > sim.t && !db.replicas) return false; // nothing left to copy from
      db.replicas = n;
      sim.stats.used.replica = true;
      sim.mark(data.by > 0 ? 'Added a database copy' : 'Removed a database copy');
      log(sim, 'info', `database: ${n} ${n === 1 ? 'copy' : 'copies'} running`);
      return true;
    }
    case 'shard': {
      if (!allowed('shard') || !db || !oneStep(data.by)) return false;
      const n = db.shards + data.by;
      if (n < 1 || n > DATA.maxShards || !affordable(data.by * DBS[db.size].cost)) return false;
      db.shards = n;
      sim.stats.used.shard = true;
      sim.mark(n === 1 ? 'The database is one piece again' : `Split the database into ${n} shards`);
      log(sim, 'info', `database: data split over ${n} ${n === 1 ? 'machine' : 'shards'}`);
      return true;
    }
    case 'promote':
      if (!db || !db.replicas || db.downUntil <= sim.t) return false;
      promote(sim, 'by hand');
      return true;
    default:
      return false;
  }
}

function boost(sim, kind) {
  if (!has(DATA.boosts, kind) || sim.boosts < 1) return false;
  sim.boosts--;
  sim.boostsUsed++;
  if (kind === 'cheer') sim.happiness = Math.min(100, sim.happiness + 15);
  else sim.effects[kind] = sim.t + DATA.boosts[kind].seconds;
  sim.mark(`Boost: ${DATA.boosts[kind].name}`, 'good');
  return true;
}
const earnBoost = sim => { sim.boosts = Math.min(MAX_BOOSTS, sim.boosts + 1); };

function score(sim) {
  const success = sim.totals.asked ? sim.totals.good / sim.totals.asked : 1;
  const cost = bill(sim);
  const survived = sim.happiness > 0;
  const target = sim.chapter.target || 90;
  return {
    survived,
    success: Math.round(success * 100),
    happiness: Math.round(sim.happiness),
    bill: cost,
    points: Math.round(sim.points),
    combo: sim.bestCombo,
    stars: !survived ? [] : [
      { name: 'Kept the app alive', got: true },
      { name: `${target}% of requests answered well`, got: success * 100 >= target },
      { name: `Final bill of $${sim.chapter.lean} or less`, got: cost <= sim.chapter.lean }
    ]
  };
}

/* ── What each role may know ── */

function buildView(sim) {
  const { allow } = sim.chapter;
  const parts = {};
  for (const [id, p] of Object.entries(sim.parts)) {
    const out = parts[id] = { booting: sim.t < p.ready };
    Object.entries(SETTINGS[id] || {}).forEach(([key, s]) => { if (settingOpen(p, s)) out[key] = p[key]; });
    if (id === 'queue') out.workers = p.workers;
    if (id === 'db') Object.assign(out, { size: p.size, replicas: p.replicas, shards: p.shards });
  }
  return {
    servers: sim.servers.map(s => ({ id: s.id, size: s.size, booting: sim.t < s.ready })),
    parts, bill: bill(sim), cap: sim.cap, allow,
    shop: Object.keys(PARTS).filter(id => allow.includes(id) && !sim.parts[id])
  };
}

const pct = v => Math.round(Math.min(v, 9.99) * 100);
const level = load => (load > 1 ? 'bad' : load > 0.8 ? 'warn' : 'ok');

function watchView(sim) {
  const { parts: p, harm } = sim;
  const parts = {};
  const put = (id, state, text, load) => { parts[id] = { state, text, load }; };
  if (p.lb) put('lb', '', 'Sharing out');
  if (p.limiter) {
    const tooStrict = harm.blocked > sim.traffic * 0.05;
    put('limiter', tooStrict || sim.flow.bots > 30 ? 'warn' : 'ok', tooStrict ? 'Blocking real people' : `${Math.round(sim.flow.blocked)}/s blocked`);
  }
  if (p.cdn) put('cdn', harm.leaked ? 'bad' : 'ok', harm.leaked ? 'Sharing private pages' : `${pct(sim.flow.edge)}% answered`);
  if (p.cache) put('cache', harm.stale ? 'warn' : 'ok', harm.stale ? 'Old answers' : `${pct(p.cache.hit)}% answered`);
  if (p.queue) {
    const down = sim.t < p.queue.workersDownUntil;
    put('queue', p.queue.wait > 12 ? 'bad' : p.queue.wait > 6 ? 'warn' : 'ok', `${Math.round(p.queue.backlog)} waiting`);
    put('workers', down ? 'bad' : 'ok', down ? 'Restarting' : 'Working');
  }
  if (p.db) {
    const down = !dbMainUp(sim, p.db), load = pct(p.db.load);
    put('db', down ? 'bad' : level(p.db.load), down ? (p.db.replicas ? 'Main is down' : 'Down') : p.db.shards > 1 ? `Busiest: ${load}%` : `${load}%`, down ? 0 : load);
    if (p.db.shards > 1) parts.db.loads = p.db.loads.map(pct);
  }
  if (p.dep) put('dep', sim.depSlow ? 'bad' : 'ok', !sim.depSlow ? 'Fast' : p.dep.breaker && p.dep.timeout ? 'Switched off' : 'Not answering');
  if (p.pay) put('pay', !sim.flaky ? 'ok' : p.pay.idem ? 'warn' : 'bad', !sim.flaky ? 'Fine' : p.pay.idem ? 'Retrying safely' : 'Charging twice');
  if (p.sync) put('sync', sim.split ? 'bad' : 'ok', sim.split ? 'Cut off' : 'Connected');
  return {
    servers: sim.servers.map(s => ({
      id: s.id,
      status: s.fresh ? 'starting' : !isUp(sim, s) ? 'down' : s.sick ? 'sick' : 'up',
      load: pct(s.load), share: Math.round(s.share * 100),
      rps: Math.round(s.rps), failed: Math.round(s.failed)
    })),
    parts,
    flow: { edge: pct(sim.flow.edge), bots: Math.round(sim.bots), blocked: Math.round(sim.flow.blocked) },
    success: Math.round((sim.traffic ? 1 - sim.lost / sim.traffic : 1) * 100),
    lost: Math.round(sim.lost),
    latency: sim.latency,
    logs: sim.logs.slice(-9),
    history: sim.history.slice(-30)
  };
}

module.exports = { TICK_MS, createSim, step, measure, act, boost, earnBoost, score, bill, buildView, watchView };
