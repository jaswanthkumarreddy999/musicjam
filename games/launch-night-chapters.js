// ── Launch Night: chapters ──────────────────────────────────────
// Everything that differs between chapters: the story, the traffic curve,
// what breaks and when, the diagnosis, the recap and the quiz. The rules of
// the simulation itself live in launch-night.js.
//
//   traffic   [[second, requests per second], …] – straight lines between points
//   setup     the system both players inherit
//   allow     what the Builder may use: size, lb, cache, db
//   cap/bonus monthly budget, and how much a correct diagnosis adds
//   lean      bill at the end that earns the "lean" star
//   events    one-off incidents: { at, run(sim, log) }
//   review    (sim) → [{ good, text }] shown in the recap
//   quiz      one question per seat

const usedServers = sim => sim.stats.maxServers;

module.exports = [
  {
    id: 1,
    title: 'The first 100 users',
    concept: 'Scaling up vs scaling out',
    story: [
      { who: 'Dev', role: 'founder', text: 'Hummingbird just got its first review. People are signing up right now!' },
      { who: 'Mira', role: 'your mentor', text: 'Lovely. The whole company runs on one small server, though. What happens when more people arrive than it can answer?' },
      { who: 'Dev', role: 'founder', text: '…We find out live?' }
    ],
    goal: 'Keep listeners happy for two and a half minutes while traffic grows more than six times.',
    toolbox: [
      { name: 'Scale up', text: 'Swap a server for a bigger one. Simple, but it restarts, gets expensive fast, and it is still one machine.' },
      { name: 'Scale out', text: 'Add more servers. If one dies the others keep going.' }
    ],
    duration: 150,
    traffic: [[0, 20], [20, 35], [50, 75], [90, 115], [120, 130], [150, 125]],
    setup: { servers: ['S'], lb: null, cache: null, db: null },
    allow: { size: true, lb: false, cache: false, db: false },
    cap: 90, bonus: 30, lean: 90,
    events: [
      { at: 92, warn: true, run: (sim, log) => log('warn', 'web-1: power supply warning, restart likely soon') },
      {
        at: 104,
        run: (sim, log) => {
          const s = sim.servers[0];
          s.downUntil = sim.t + 10;
          log('error', `${s.name}: lost power. Rebooting, about 10 seconds`);
          sim.mark('web-1 loses power', 'bad');
        }
      }
    ],
    diagnosis: {
      question: 'Why are listeners seeing errors?',
      options: [
        { text: 'Their phones and connections are slow', why: 'Then only some people would have trouble. These errors grow with traffic and come from our side.' },
        { text: 'One small machine gets more requests than it can process', correct: true, why: 'Right. Load has passed 100% of what web-1 can do, so the extra requests fail.' },
        { text: 'There is a bug in the new release', why: 'A bug would fail even when traffic was low. Here everything was fine until traffic grew.' }
      ]
    },
    hints: [
      'Detective: open web-1 and read its load out loud. Over 100% means requests are being dropped.',
      'Builder: a resize restarts the server. Add a second server first, so somebody is still answering.',
      'Two medium servers handle the peak and survive losing one for a moment.'
    ],
    review: sim => [
      usedServers(sim) > 1
        ? { good: true, text: 'You scaled out. When web-1 lost power, the other servers kept answering some of the listeners.' }
        : { good: false, text: 'You stayed on one machine. When it lost power, everybody lost the app: that is a single point of failure.' },
      sim.stats.resizes
        ? { good: true, text: 'You scaled up too. It is the quickest fix, but each step costs more per request and needs a restart.' }
        : { good: true, text: 'You never resized, so nothing had to restart for an upgrade.' }
    ],
    realWorld: 'Most products start on one big machine because it is simple. They add more machines when they need to survive a failure, or when the next size up costs too much.',
    quiz: [
      {
        q: 'Your app runs on one very large server with room to spare. What is still the biggest risk?',
        options: ['If it fails, everything is down', 'It cannot store any data', 'It answers requests too quickly'],
        answer: 0,
        why: 'Size does not remove the single point of failure. A second machine does.'
      },
      {
        q: 'Which app is easiest to scale out to ten servers?',
        options: ['One that keeps each login in that server\'s memory', 'One that keeps no user data on the server itself', 'One that saves uploads on the server\'s own disk'],
        answer: 1,
        why: 'This is called stateless. Any server can answer any request, so you can add or lose servers freely.'
      }
    ]
  },

  {
    id: 2,
    title: 'Going viral',
    concept: 'Load balancing and health checks',
    story: [
      { who: 'Dev', role: 'founder', text: 'A streamer played our app on air! I bought three servers, so we are safe. Right?' },
      { who: 'Mira', role: 'your mentor', text: 'Three servers only help if the visitors spread out. Right now each phone remembers whichever address it saw first.' },
      { who: 'Dev', role: 'founder', text: 'So two of my shiny servers might be doing nothing?' }
    ],
    goal: 'Get every server pulling its weight, and keep going when one of them misbehaves.',
    toolbox: [
      { name: 'Load balancer', text: 'One front door that hands each request to a server. Round robin takes turns. Least busy favours servers that finish quickly.' },
      { name: 'Health checks', text: 'The balancer keeps testing each server, and stops using one that fails for about 3 seconds.' }
    ],
    duration: 150,
    traffic: [[0, 90], [25, 170], [60, 260], [100, 290], [130, 300], [150, 290]],
    setup: { servers: ['M', 'M', 'M'], lb: null, cache: null, db: null },
    allow: { size: true, lb: true, cache: false, db: false },
    cap: 170, bonus: 50, lean: 210,
    events: [
      {
        at: 80,
        run: (sim, log) => {
          const s = sim.servers[Math.min(1, sim.servers.length - 1)];
          s.sick = 0.15;
          log('error', `${s.name}: memory leak, answering at a fraction of normal speed`);
          sim.mark(`${s.name} gets sick`, 'bad');
        }
      }
    ],
    diagnosis: {
      question: 'Three servers, and still errors. Why?',
      options: [
        { text: 'All three servers are too small', why: 'Compare their loads. Only one is full, so there is spare room we are not using.' },
        { text: 'Somebody is attacking us', why: 'These are normal visitors. The total would fit if it were shared out evenly.' },
        { text: 'Most visitors land on one server while the others sit idle', correct: true, why: 'Right. Nothing spreads the traffic, so one server drowns next to two bored ones.' }
      ]
    },
    hints: [
      'Detective: compare the load on all three servers. Is it even?',
      'Builder: buy the load balancer and turn on health checks straight away.',
      'When a server gets sick, the Builder can replace it. A fourth server covers the gap.'
    ],
    review: sim => [
      sim.lb
        ? { good: true, text: 'The load balancer spread visitors across every server, so you used what you were already paying for.' }
        : { good: false, text: 'Without a load balancer most visitors stayed on web-1, however many servers you owned.' },
      sim.lb && sim.lb.health
        ? { good: true, text: 'Health checks took failing servers out of rotation on their own, without anyone waking up.' }
        : { good: false, text: 'Health checks were off, so a sick server could keep receiving visitors and failing them.' },
      sim.stats.replaced
        ? { good: true, text: 'You replaced a server instead of nursing it. Treating servers as replaceable is normal practice.' }
        : { good: false, text: 'The sick server was never replaced, so you paid for a machine that did little work.' }
    ],
    realWorld: 'Nearly every large site sits behind a load balancer such as NGINX, HAProxy or a cloud provider\'s own. They run balancers in pairs, because a single one would be a new single point of failure.',
    quiz: [
      {
        q: 'One of your servers runs on older, slower hardware. Which strategy suits that best?',
        options: ['Round robin', 'Always pick the first server', 'Least busy (fewest open connections)'],
        answer: 2,
        why: 'Round robin gives the slow server an equal share. Least busy gives it less, because its requests stay open longer.'
      },
      {
        q: 'You now have one load balancer and ten servers. Where is the single point of failure?',
        options: ['The load balancer', 'Server number one', 'There is none any more'],
        answer: 0,
        why: 'If the only balancer dies, ten healthy servers are unreachable. That is why they are run in pairs.'
      }
    ]
  },

  {
    id: 3,
    title: 'The hit song',
    concept: 'Caching and stale data',
    story: [
      { who: 'Dev', role: 'founder', text: 'Number one in the charts! Everybody is opening the same song page.' },
      { who: 'Mira', role: 'your mentor', text: 'And every one of them makes the database look up the same answer, thousands of times over.' },
      { who: 'Dev', role: 'founder', text: 'Could we just… remember it?' },
      { who: 'Mira', role: 'your mentor', text: 'We could. Just be ready for the day the answer changes.' }
    ],
    goal: 'Protect the database, then make sure listeners get the right version of the song.',
    toolbox: [
      { name: 'Cache', text: 'Keeps recent answers in memory so most requests never reach the database. It needs a few seconds to fill up.' },
      { name: 'Expiry time', text: 'How long an answer is kept. Longer means fewer database trips, but an old answer can hang around.' },
      { name: 'Purge', text: 'Throws away everything in the cache now. The database takes the full load until it fills again.' }
    ],
    duration: 150,
    traffic: [[0, 30], [25, 60], [55, 160], [90, 240], [130, 260], [150, 250]],
    setup: { servers: ['M', 'M', 'M'], lb: { strategy: 'least', health: true }, cache: null, db: 'S' },
    allow: { size: true, lb: true, cache: true, db: true },
    cap: 250, bonus: 60, lean: 250,
    events: [
      {
        at: 88,
        run: (sim, log) => {
          log('info', 'catalogue: artist replaced the hit song with a corrected version');
          sim.mark('Artist fixes the song', 'info');
          if (sim.cache) {
            sim.cache.staleUntil = sim.t + sim.ttl().seconds;
            log('warn', 'cache: still holding the previous version of the song');
          }
        }
      }
    ],
    diagnosis: {
      question: 'Where is the bottleneck?',
      options: [
        { text: 'The database answers the same question over and over', correct: true, why: 'Right. The web servers have room, but every page view becomes another database lookup.' },
        { text: 'The web servers are overloaded', why: 'Look at their load: there is plenty of room. They are waiting for something else.' },
        { text: 'The load balancer is sending traffic to the wrong place', why: 'Traffic is shared evenly across the web servers. The trouble starts after them.' }
      ]
    },
    hints: [
      'Detective: follow the requests. The web servers are fine, so which part is over 100%?',
      'Builder: a bigger database helps a little. A cache removes most of the trips.',
      'If listeners complain about the old song, purge the cache. The answer it remembers is out of date.'
    ],
    review: sim => {
      const out = [
        sim.stats.cacheUsed
          ? { good: true, text: 'The cache answered most requests from memory, so a small database could serve a huge crowd.' }
          : { good: false, text: 'Without a cache, every view of the same song was a fresh trip to the database.' }
      ];
      if (sim.stats.staleSeconds >= 4) {
        out.push({ good: false, text: `Listeners heard the old version for about ${Math.round(sim.stats.staleSeconds)} seconds. Purging, or a shorter expiry time, limits that.` });
      } else if (sim.stats.cacheUsed) {
        out.push({ good: true, text: 'Almost nobody heard the old version, because it left the cache quickly.' });
      }
      if (sim.stats.dbResized) {
        out.push({ good: true, text: 'You gave the database more room. That buys time, but the price climbs much faster than the capacity.' });
      }
      return out;
    },
    realWorld: 'Redis and Memcached do this job at most big sites. The hard part is rarely storing the answer. It is knowing when the answer is no longer true.',
    quiz: [
      {
        q: 'Which of these is the worst thing to keep in a cache for an hour?',
        options: ['The artist\'s biography', 'How many concert tickets are left', 'The album cover'],
        answer: 1,
        why: 'Ticket counts change every second, and an old number means selling seats that do not exist.'
      },
      {
        q: 'A popular entry expires, and thousands of requests hit the database at the same moment. What helps most?',
        options: ['Let one request refresh it while the others wait or use the old answer', 'Make every entry expire at exactly the same time', 'Turn the cache off'],
        answer: 0,
        why: 'This is a cache stampede. Letting a single request do the refresh keeps the crowd away from the database.'
      }
    ]
  }
];
