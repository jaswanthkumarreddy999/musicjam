// ── Launch Night ────────────────────────────────────────────────
// A co-op story that teaches system design. Two engineers keep a music
// startup alive while its traffic explodes. The Builder changes the system
// but cannot see how it is doing; the Detective sees every graph and log but
// cannot touch anything. They have to talk. Roles swap every chapter.
//
// Each chapter runs: story → incident → debrief → quiz. This file is the game
// flow: whose turn it is, pager alerts, the tutorial and what each player may
// see. The system itself is simulated in launch-night-sim.js, and the story
// and numbers are in launch-night-chapters.js.

const CHAPTERS = require('./launch-night-chapters');
const ALERTS = require('./launch-night-pages');
const DATA = require('../public/js/games/launch-night-data');
const { TICK_MS, createSim, step, measure, act, boost, earnBoost, score, buildView, watchView } = require('./launch-night-sim');

const DIAGNOSE_COOLDOWN = 12;         // seconds after a wrong diagnosis
const PING_MS = 700;                  // fastest allowed ping rate per player
const PAGE_NOTE_S = 8;                // how long the answer to an alert stays up
const PAGE_OPTIONS = 4;

const own = (table, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);
const chapterOf = s => CHAPTERS[s.chapter];
// Seat 0 builds first, then the two swap every chapter
const roleOf = (s, idx) => ((s.chapter - s.firstChapter + idx) % 2 === 0 ? 'builder' : 'detective');

function shuffle(list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* ── Stages ── */

function enter(game, stage) {
  const s = game.state;
  s.stage = stage;
  s.ready = [false, false];
}

function beginChapter(game, index) {
  const s = game.state;
  s.chapter = index;
  s.attempts = 0;
  s.choice = null;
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
  s.page = null;
  s.pageNote = null;
  s.pagesOpened = 0;
  s.pagesFixed = 0;
  s.pageLog = [];
  s.step = 0;
  s.stepsDoneAt = null;
  if (s.choice) applyChoice(s);
}

// The perk from the decision in the story
function applyChoice(s) {
  const { effect } = chapterOf(s).choice.options[s.choice.i];
  if (effect.cap) s.sim.cap += effect.cap;
  if (effect.happiness) s.sim.happiness = Math.min(100, s.sim.happiness + effect.happiness);
  if (effect.boost) earnBoost(s.sim);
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
    const { sim } = s;
    step(sim);
    runPages(game);
    runTutorial(game);
    const taught = s.stepsDoneAt !== null && sim.t >= s.stepsDoneAt + 5;
    if (sim.happiness <= 0 || sim.t >= sim.chapter.duration || taught) {
      if (s.page) closePage(s, false);
      s.result = score(sim);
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
  const c = chapterOf(s);
  if (s.stage === 'story') return beginIncident(game, ctx);
  if (s.stage === 'debrief') {
    if (!s.result.survived) {
      prepare(game);
      return beginIncident(game, ctx);
    }
    if (c.quiz.length) return enter(game, 'quiz');
  }
  if (c.quiz.length) {
    s.report.push({
      chapter: c.id, title: c.title, concept: c.concept,
      stars: s.result.survived ? s.result.stars.filter(x => x.got).length : 0,
      points: s.result.survived ? s.result.points : 0,
      right: s.answers.filter((a, i) => a === c.quiz[i].answer).length
    });
  }
  if (s.chapter + 1 < CHAPTERS.length) return beginChapter(game, s.chapter + 1);
  s.stage = 'finale';
  ctx.finish({ coop: true, report: s.report });
}

/* ── Pager alerts: one player reads the problem, the other has the buttons ── */

function runPages(game) {
  const s = game.state;
  const { sim } = s;
  if (s.page && sim.t >= s.page.until) closePage(s, false);
  const due = sim.chapter.pages[s.pagesOpened];
  if (!s.page && due !== undefined && sim.t >= due) openPage(s);
}

function openPage(s, id) {
  if (!id) {
    let pool = ALERTS.filter(a => !s.seenAlerts.includes(a.id));
    if (!pool.length) { s.seenAlerts = []; pool = ALERTS; }
    id = shuffle(pool)[0].id;
  }
  s.seenAlerts.push(id);
  const alert = ALERTS.find(a => a.id === id);
  const others = shuffle(ALERTS.filter(a => a !== alert)).slice(0, PAGE_OPTIONS - 1);
  s.page = {
    n: ++s.pageId, alert, tried: [],
    options: shuffle([alert, ...others]).map(a => a.fix),
    until: s.sim.chapter.safe ? Infinity : s.sim.t + s.sim.pace.pageTime
  };
  s.pagesOpened++;
  s.pageNote = null;
}

function closePage(s, fixed) {
  const { alert, n } = s.page;
  const { sim } = s;
  s.page = null;
  s.pageLog.push({ alert: alert.alert, fix: alert.fix, why: alert.why, fixed });
  s.pageNote = { n, fixed, fix: alert.fix, why: alert.why, until: sim.t + PAGE_NOTE_S };
  if (fixed) {
    s.pagesFixed++;
    earnBoost(sim);
    sim.happiness = Math.min(100, sim.happiness + 5);
    sim.points += 250 * sim.combo;
    sim.mark(`Alert fixed: ${alert.fix.toLowerCase()}`, 'good');
  } else {
    // An alert alone never ends the shift, and never revives a lost one
    sim.happiness = Math.min(sim.happiness, Math.max(1, sim.happiness - 8));
    sim.mark('An alert was missed', 'bad');
  }
}

/* ── Training: one step at a time ── */

function runTutorial(game) {
  const s = game.state;
  const { steps } = chapterOf(s);
  if (!steps || s.stepsDoneAt !== null) return;
  while (s.step < steps.length && steps[s.step].done(s)) {
    s.step++;
    const next = steps[s.step];
    if (next && next.page && !s.page) openPage(s, next.page);
  }
  if (s.step >= steps.length) s.stepsDoneAt = s.sim.t;
}

function coachView(s) {
  const { steps } = chapterOf(s);
  if (!steps) return null;
  const now = steps[s.step];
  if (!now) return { i: steps.length, total: steps.length, done: true, text: 'Perfect! You two are ready for the real thing.' };
  return { i: s.step, total: steps.length, for: now.for, look: now.look, text: now.text, wait: now.wait };
}

/* ── What each person may see ── */

function incidentView(s, role, out) {
  const { sim } = s;
  const c = chapterOf(s);
  Object.assign(out, {
    t: Math.round(sim.t),
    happiness: Math.round(sim.happiness),
    traffic: Math.round(sim.traffic),
    points: Math.round(sim.points), combo: sim.combo,
    paused: s.paused, canPause: sim.pace.pause,
    ping: s.ping, talk: sim.talk,
    boosts: sim.boosts,
    active: Object.keys(sim.effects).filter(k => sim.t < sim.effects[k]).map(k => ({ kind: k, left: Math.ceil(sim.effects[k] - sim.t) })),
    hints: c.hints.slice(0, s.hintsShown),
    hintsLeft: c.hints.length - s.hintsShown,
    coach: coachView(s),
    diagnosis: { solved: s.diagnosis.solved, bonus: c.bonus },
    pageNote: s.pageNote && sim.t < s.pageNote.until ? { n: s.pageNote.n, fixed: s.pageNote.fixed, fix: s.pageNote.fix, why: s.pageNote.why } : null
  });
  if (s.page) {
    out.page = { n: s.page.n, left: Number.isFinite(s.page.until) ? Math.ceil(s.page.until - sim.t) : null, time: sim.pace.pageTime };
    if (role !== 'builder') out.page.alert = s.page.alert.alert;
    if (role !== 'detective') Object.assign(out.page, { options: s.page.options, tried: s.page.tried });
  }
  if (role !== 'detective') {
    out.build = buildView(sim);
    // The Builder finds out that a switch by hand is possible, not why
    out.build.canPromote = !!sim.parts.db && sim.parts.db.replicas > 0 && sim.parts.db.downUntil > sim.t;
  }
  if (role !== 'builder') {
    out.watch = watchView(sim);
    const { wrong } = s.diagnosis;
    Object.assign(out.diagnosis, {
      question: c.diagnosis.question,
      options: c.diagnosis.options.map(o => o.text),
      wait: Math.max(0, Math.ceil(s.diagnosis.retryAt - sim.t)),
      wrong: wrong === null ? null : { i: wrong, why: c.diagnosis.options[wrong].why },
      why: s.diagnosis.solved ? c.diagnosis.options.find(o => o.correct).why : null
    });
  }
}

function viewFor(game, idx) {
  const s = game.state;
  const c = chapterOf(s);
  const role = idx === -1 ? 'spectator' : roleOf(s, idx);
  const out = {
    stage: s.stage, role, roles: [roleOf(s, 0), roleOf(s, 1)],
    run: s.run, attempts: s.attempts,
    chapter: { id: c.id, total: CHAPTERS.length - 1, title: c.title, concept: c.concept, goal: c.goal, duration: c.duration, scene: c.scene, safe: !!c.safe },
    ready: s.ready
  };

  if (s.stage === 'story') {
    out.story = c.story;
    out.toolbox = c.toolbox;
    if (c.choice) {
      out.choice = {
        q: c.choice.q,
        options: c.choice.options.map(o => ({ text: o.text, perk: o.perk })),
        picked: s.choice && { i: s.choice.i, by: s.choice.by, reply: c.choice.options[s.choice.i].reply }
      };
    }
  }

  if (s.stage === 'incident') incidentView(s, role, out);

  if (s.stage === 'debrief') {
    const won = s.result.survived;
    Object.assign(out, {
      result: s.result,
      history: s.sim.history,
      marks: s.sim.marks,
      cause: c.diagnosis.options.find(o => o.correct).why.replace(/^Right\. /, ''),
      alerts: s.pageLog,
      after: won ? c.after : null,
      review: won ? c.review(s.sim) : null,
      realWorld: won ? c.realWorld : null,
      hints: won ? [] : c.hints,
      canSkip: !won && s.attempts >= 2,
      hasQuiz: c.quiz.length > 0
    });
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

/* ── What players send ── */

const inputs = {
  ready(game, idx, data, ctx) {
    const s = game.state;
    if (s.stage === 'incident' || s.ready[idx]) return;
    if (s.stage === 'quiz' && s.answers.includes(null)) return;
    s.ready[idx] = true;
    if (s.ready.every(Boolean)) advance(game, ctx);
    // ctx.finish has already told everyone about the finale
    if (game.phase === 'playing') ctx.broadcast();
  },

  // A decision in the story. The first pick counts
  choice(game, idx, data, ctx) {
    const s = game.state;
    const { choice } = chapterOf(s);
    if (s.stage !== 'story' || !choice || s.choice || !Number.isInteger(data.i) || !choice.options[data.i]) return;
    s.choice = { i: data.i, by: idx };
    applyChoice(s);
    ctx.broadcast();
  },

  skip(game, idx, data, ctx) {
    const s = game.state;
    if (s.stage !== 'debrief' || s.result.survived || s.attempts < 2) return;
    enter(game, 'quiz');
    ctx.broadcast();
  },

  answer(game, idx, data, ctx) {
    const s = game.state;
    if (s.stage !== 'quiz' || s.answers[idx] !== null) return;
    if (!Number.isInteger(data.i) || !chapterOf(s).quiz[idx].options[data.i]) return;
    s.answers[idx] = data.i;
    ctx.broadcast();
  }
};

const incidentInputs = {
  pause(game, idx, data, ctx) {
    const s = game.state;
    if (!s.sim.pace.pause) return;
    s.paused = s.paused ? null : { by: idx };
    ctx.broadcast();
  },

  hint(game, idx, data, ctx) {
    const s = game.state;
    if (s.hintsShown >= chapterOf(s).hints.length) return;
    s.hintsShown++;
    ctx.broadcast();
  },

  ping(game, idx, data, ctx) {
    const s = game.state;
    const known = typeof data.target === 'string' && (own(s.sim.parts, data.target)
      || (data.target === 'workers' && s.sim.parts.queue) || s.sim.servers.some(x => x.id === data.target));
    if (!known || !own(DATA.pings, data.msg)) return;
    if (ctx.now() - s.lastPing[idx] < PING_MS) return;
    s.lastPing[idx] = ctx.now();
    s.ping = { id: ++s.pingId, by: idx, target: data.target, msg: data.msg };
    ctx.broadcast();
  },

  // The Builder picks a fix for the alert the Detective is reading
  fix(game, idx, data, ctx) {
    const s = game.state;
    const { page } = s;
    if (roleOf(s, idx) !== 'builder' || !page || data.n !== page.n) return;
    if (!Number.isInteger(data.i) || !page.options[data.i] || page.tried.includes(data.i)) return;
    if (page.options[data.i] === page.alert.fix) closePage(s, true);
    else {
      page.tried.push(data.i);
      s.sim.happiness = Math.max(1, s.sim.happiness - 4);
    }
    ctx.broadcast();
  },

  boost(game, idx, data, ctx) {
    const s = game.state;
    if (roleOf(s, idx) !== 'detective' || !boost(s.sim, data.kind)) return;
    measure(s.sim);
    ctx.broadcast();
  },

  diagnose(game, idx, data, ctx) {
    const s = game.state;
    const d = s.diagnosis;
    const { options } = chapterOf(s).diagnosis;
    if (roleOf(s, idx) !== 'detective' || d.solved || s.sim.t < d.retryAt) return;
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
  }
};

module.exports = {
  id: 'launch-night',
  name: 'Launch Night',
  emoji: '🚀',
  description: 'Co-op story in 10 chapters. One of you sees the problem, the other can fix it. Keep a tiny music app alive as it conquers the world, and learn real system design on the way.',
  minPlayers: 2,
  maxPlayers: 2,
  coop: true,
  settings: [
    {
      key: 'chapter', label: 'Start at', default: 0,
      options: CHAPTERS.map(c => ({ value: c.id, label: c.id ? `${c.id}. ${c.title}` : 'Training (start here)' }))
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
    const first = game.settings.chapter;
    game.state = { firstChapter: first, run: 0, report: [], lastPing: [0, 0], pingId: 0, pageId: 0, seenAlerts: [] };
    beginChapter(game, first);
  },

  onInput(game, idx, data, ctx) {
    const s = game.state;
    if (!data || typeof data !== 'object') return;
    if (own(inputs, data.type)) return inputs[data.type](game, idx, data, ctx);
    if (s.stage !== 'incident') return;
    if (own(incidentInputs, data.type)) incidentInputs[data.type](game, idx, data, ctx);
    else if (roleOf(s, idx) === 'builder' && act(s.sim, data)) {
      measure(s.sim);
      ctx.broadcast();
    }
  },

  onPlayerLeft(game, idx, ctx) {
    ctx.finish({ coop: true, left: idx, report: game.state.report });
  },

  publicState(game) { return viewFor(game, -1); },
  playerState(game, idx) { return viewFor(game, idx); }
};
