// ── Launch Night: chapters ──────────────────────────────────────
// Everything that differs between chapters: the story, the traffic curve,
// what breaks and when, the diagnosis, the recap and the quiz. The rules of
// the simulation itself live in launch-night-sim.js. Chapters 6 to 10 are in
// launch-night-chapters-2.js.
//
//   scene     which picture is drawn behind the story (launch-night-art.js)
//   story     lines before the shift; `after` is the scene once it is won
//   choice    a decision in the story with a small perk: { cap, happiness, boost }
//   traffic   [[second, requests per second], …], straight lines between points
//   files/far share of requests for songs and images / from far away
//   writes    share of requests that save something
//   bots/jobs curves like traffic: unwanted requests / uploads to convert
//   setup     the system both players inherit
//   allow     what the Builder may buy or change, beyond servers
//   cap/bonus monthly budget, and how much a correct diagnosis adds
//   target    percentage of good answers for the second star (default 90)
//   lean      bill at the end that earns the "lean" star
//   events    one-off incidents: { at, run(sim, trouble) }
//   talk      radio messages during the shift: { at, who, mood, text, when(sim) }
//   pages     seconds at which a pager alert goes off
//   review    (sim) → [{ good, text }] shown in the recap
//   quiz      one question per seat

module.exports = [
  {
    id: 0,
    title: 'First day',
    concept: 'How to play',
    scene: 'garage',
    story: [
      { who: 'Dev', mood: 'happy', text: 'You came! Welcome to Hummingbird, the music app that will change the world. Mind the cables. And the cat.' },
      { who: 'Packet', mood: 'happy', text: 'Meow.' },
      { who: 'Mira', mood: 'calm', text: 'I kept big websites alive for twenty years. Tonight I will teach you two how to do it. The trick is that neither of you can do it alone.' },
      { who: 'Mira', mood: 'calm', text: 'One of you is the Detective and sees what is wrong. The other is the Builder and can fix it. So talk to each other, out loud or in chat.' }
    ],
    goal: 'Practise together. You cannot lose this one.',
    toolbox: [],
    safe: true,
    duration: 600,
    traffic: [[0, 45], [8, 62], [600, 62]],
    setup: { servers: ['S'] },
    allow: [],
    cap: 70, bonus: 20, lean: 90,
    pages: [],
    // Each step waits until `done` is true. `for` says whose turn it is.
    steps: [
      { for: 'detective', look: 'web-1', text: 'web-1 is our only server. Its load is over 100%, so people get errors. Tap web-1, then tell the Builder: “Too much load here”.', wait: 'The Detective is looking at web-1. Listen for what they find!', done: s => s.ping && s.ping.msg === 'over' },
      { for: 'builder', look: 'shop', text: 'The server is full. Buy a second small server from the shop.', wait: 'Ask the Builder to add a server.', done: s => s.sim.servers.length > 1 },
      { for: 'detective', look: 'diag', text: 'It is getting better. Now find the root cause: pick the right answer. That earns more budget.', wait: 'The Detective is working out the root cause. It pays for more servers.', done: s => s.diagnosis.solved },
      { for: 'both', look: 'page', page: 'disk', text: 'Beep! A pager alert. The Detective reads it out loud. The Builder has the buttons and presses the right fix.', done: s => s.pagesFixed > 0 },
      { for: 'detective', look: 'boosts', text: 'Fixing an alert earns a boost. The Detective holds the boosts, so use one now.', wait: 'The Detective now has a boost to use.', done: s => s.sim.boostsUsed > 0 }
    ],
    diagnosis: {
      question: 'Why were people getting errors?',
      options: [
        { text: 'The cat is sitting on the router', why: 'A good guess, but then everybody would be cut off, not just some people.' },
        { text: 'More people ask than one server can answer', correct: true, why: 'Right. A small server handles about 50 requests a second, and 62 are arriving.' }
      ]
    },
    hints: ['Do what the yellow box says. Each step waits for you.'],
    review: () => [
      { good: true, text: 'The Detective looked, the Builder changed, and you talked. Every chapter works like this.' },
      { good: true, text: 'Keep things healthy for 10 seconds and your streak grows, up to 5 times the points.' }
    ],
    after: [
      { who: 'Mira', mood: 'happy', text: 'That is the whole job: look, talk, fix, and look again.' },
      { who: 'Dev', mood: 'worried', text: 'Great! Because I may have just told the internet that we are open.' }
    ],
    realWorld: 'Real teams split it the same way in an emergency. One person watches the graphs, another makes the changes, and they keep talking.',
    quiz: []
  },

  {
    id: 1,
    title: 'The first 100 users',
    concept: 'Scaling up or scaling out',
    scene: 'garage',
    story: [
      { who: 'Dev', mood: 'happy', text: 'We got our first review! “Five stars, the bird is cute.” People are signing up right now!' },
      { who: 'Mira', mood: 'calm', text: 'Lovely. The whole company runs on one small server, though. What happens when more people arrive than it can answer?' },
      { who: 'Dev', mood: 'worried', text: '…We find out live?' },
      { who: 'Packet', mood: 'happy', text: 'Meow. (Packet is sitting next to the power cable.)' }
    ],
    choice: {
      q: 'Dev has $10 left for tonight. What do you spend it on?',
      options: [
        { text: 'More server budget', reply: 'Sensible. Boring, but sensible.', perk: '+$10 budget', effect: { cap: 10 } },
        { text: 'A thank-you post with stickers', reply: 'They love the stickers!', perk: '+10 happiness', effect: { happiness: 10 } }
      ]
    },
    goal: 'Keep listeners happy for two and a half minutes while traffic grows more than six times.',
    toolbox: [
      { name: 'Scale up', text: 'Swap a server for a bigger one. Simple, but it restarts, gets expensive fast, and it is still one machine.' },
      { name: 'Scale out', text: 'Add more servers. If one dies the others keep going.' }
    ],
    duration: 150,
    traffic: [[0, 20], [20, 35], [50, 75], [90, 115], [120, 130], [150, 125]],
    setup: { servers: ['S'] },
    allow: [],
    cap: 90, bonus: 30, lean: 90,
    pages: [68],
    events: [
      { at: 92, run: sim => sim.log('warn', 'web-1: power cable is moving. There is a cat on it') },
      {
        at: 104,
        run: sim => {
          const s = sim.servers[0];
          s.downUntil = sim.t + 10;
          sim.log('error', `${s.id}: lost power. Rebooting, about 10 seconds`);
          sim.mark(`Packet unplugs ${s.id}`, 'bad');
        }
      }
    ],
    talk: [
      { at: 6, who: 'Dev', text: 'Somebody in Finland just joined. Finland!' },
      { at: 45, who: 'Mira', mood: 'calm', text: 'Detective, say the load out loud. Over 100% means people are being turned away.' },
      { at: 88, who: 'Dev', mood: 'worried', text: 'Has anyone seen Packet? There is purring behind the servers.' },
      { at: 105, who: 'Packet', text: 'Meow! (The plug is out.)' }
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
      sim.stats.maxServers > 1
        ? { good: true, text: 'You scaled out. When Packet unplugged web-1, the other servers kept answering some of the listeners.' }
        : { good: false, text: 'You stayed on one machine. When the cat pulled the plug, everybody lost the app: that is a single point of failure.' },
      sim.stats.resizes
        ? { good: true, text: 'You scaled up too. It is the quickest fix, but each step costs more per request and needs a restart.' }
        : { good: true, text: 'You never resized, so nothing had to restart for an upgrade.' }
    ],
    after: [
      { who: 'Dev', mood: 'happy', text: 'A hundred and thirty a second, and we are still here!' },
      { who: 'Mira', mood: 'calm', text: 'We survived a cat. Next time it will be something bigger.' },
      { who: 'Dev', mood: 'worried', text: 'My phone will not stop buzzing. Who is “StreamQueenJo”, and why are two million people watching?' }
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
    scene: 'studio',
    story: [
      { who: 'Dev', mood: 'happy', text: 'A streamer is playing our app live on air! I bought three servers, so we are safe. Right?' },
      { who: 'Mira', mood: 'calm', text: 'Three servers only help if the visitors spread out. Right now each phone keeps using whichever address it saw first.' },
      { who: 'Dev', mood: 'worried', text: 'So two of my shiny servers might be doing nothing?' },
      { who: 'Rex', mood: 'smug', text: 'Hello, little birds. Rex here, from Magpie. Enjoy your fifteen minutes. We have had ours for ten years.' }
    ],
    choice: {
      q: 'Rex offers to buy Hummingbird for a fruit basket. What do you say?',
      options: [
        { text: '“We will beat you fair and square.”', reply: 'The stream heard that. They are cheering!', perk: '+10 happiness', effect: { happiness: 10 } },
        { text: 'Say nothing and eat the fruit', reply: 'Good fruit. It gives you energy.', perk: '1 boost', effect: { boost: 1 } }
      ]
    },
    goal: 'Get every server pulling its weight, and keep going when one of them misbehaves.',
    toolbox: [
      { name: 'Load balancer', text: 'One front door that hands each request to a server. Round robin takes turns. Least busy favours servers that finish quickly.' },
      { name: 'Health checks', text: 'The balancer keeps testing each server, and stops using one that fails for about 3 seconds.' }
    ],
    duration: 150,
    traffic: [[0, 90], [25, 170], [60, 260], [100, 290], [130, 300], [150, 290]],
    setup: { servers: ['M', 'M', 'M'] },
    allow: ['lb'],
    cap: 170, bonus: 50, lean: 210,
    pages: [55, 112],
    events: [
      {
        at: 80,
        run: sim => {
          const s = sim.servers[Math.min(1, sim.servers.length - 1)];
          s.sick = 0.15;
          sim.log('error', `${s.id}: memory leak, answering at a fraction of normal speed`);
          sim.mark(`${s.id} gets sick`, 'bad');
        }
      }
    ],
    talk: [
      { at: 5, who: 'Dev', text: 'The chat is typing our name. All of them. At once.' },
      { at: 30, who: 'Mira', mood: 'calm', text: 'Detective, compare the three servers. Is the work shared fairly?' },
      { at: 82, who: 'Dev', mood: 'worried', text: 'One of the servers is making a noise like a sad vacuum cleaner.' },
      { at: 120, who: 'Rex', mood: 'smug', text: 'Still online? How… sweet.' }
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
      'Builder: buy the load balancer, tap it, and turn on health checks straight away.',
      'When a server gets sick, the Builder can replace it. A fourth server covers the gap.'
    ],
    review: sim => {
      const { lb } = sim.parts;
      return [
        lb ? { good: true, text: 'The load balancer spread visitors across every server, so you used what you were already paying for.' }
          : { good: false, text: 'Without a load balancer most visitors stayed on web-1, however many servers you owned.' },
        lb && lb.health ? { good: true, text: 'Health checks took failing servers out of rotation on their own, without anyone waking up.' }
          : { good: false, text: 'Health checks were off, so a sick server could keep receiving visitors and failing them.' },
        sim.stats.replaced ? { good: true, text: 'You replaced a server instead of nursing it. Treating servers as replaceable is normal practice.' }
          : { good: false, text: 'The sick server was never replaced, so you paid for a machine that did little work.' }
      ];
    },
    after: [
      { who: 'Dev', mood: 'happy', text: 'We trended above Magpie for nine whole minutes!' },
      { who: 'Nova', mood: 'happy', text: 'Hi, is this Hummingbird? I am Nova. I write songs in my kitchen. Could you put one of mine on your app?' },
      { who: 'Mira', mood: 'calm', text: 'One song. How much trouble could that be?' }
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
    scene: 'stage',
    story: [
      { who: 'Nova', mood: 'worried', text: 'Um. My kitchen song is number one. In eleven countries. Everybody is opening the same page.' },
      { who: 'Mira', mood: 'calm', text: 'And every one of them makes the database look up the same answer, thousands of times over.' },
      { who: 'Dev', mood: 'happy', text: 'Could we just… remember it?' },
      { who: 'Mira', mood: 'calm', text: 'We could. Just be ready for the day the answer changes.' }
    ],
    choice: {
      q: 'Nova asks how to thank the fans.',
      options: [
        { text: 'A surprise livestream from the kitchen', reply: 'The toaster is now famous too.', perk: '+10 happiness', effect: { happiness: 10 } },
        { text: 'Let a sponsor pay for servers', reply: 'This hit is brought to you by Toasty Toasters.', perk: '+$20 budget', effect: { cap: 20 } }
      ]
    },
    goal: 'Protect the database, then make sure listeners get the right version of the song.',
    toolbox: [
      { name: 'Cache', text: 'Keeps recent answers in memory so most requests never reach the database. It needs a few seconds to fill up.' },
      { name: 'Expiry time', text: 'How long an answer is kept. Longer means fewer database trips, but an old answer can hang around.' },
      { name: 'Purge', text: 'Throws away everything in the cache now. The database takes the full load until it fills again.' }
    ],
    duration: 150,
    traffic: [[0, 30], [25, 60], [55, 160], [90, 240], [130, 260], [150, 250]],
    dbNote: 'most are SELECT song #1',
    setup: { servers: ['M', 'M', 'M'], parts: { lb: { strategy: 'least', health: true }, db: { size: 'S' } } },
    allow: ['lb', 'cache', 'db'],
    cap: 250, bonus: 60, lean: 250,
    pages: [62, 120],
    events: [
      {
        at: 88,
        run: sim => {
          const { cache } = sim.parts;
          sim.log('info', 'catalogue: Nova replaced the hit song with a corrected version');
          sim.mark('Nova fixes the song', 'info');
          if (cache) {
            cache.staleUntil = sim.t + { short: 5, medium: 60, long: 3600 }[cache.ttl];
            sim.log('warn', 'cache: still holding the previous version of the song');
          }
        }
      }
    ],
    talk: [
      { at: 8, who: 'Nova', text: 'My grandmother just requested it. Four times.' },
      { at: 40, who: 'Mira', mood: 'calm', text: 'Follow the requests, Detective. Which part is over 100%?' },
      { at: 86, who: 'Nova', mood: 'worried', text: 'Oh no. You can hear the dishwasher in verse two. I am uploading a clean version now!' },
      { at: 100, who: 'Nova', mood: 'worried', text: 'People still hear the dishwasher. Is the old one stuck somewhere?', when: sim => !!sim.harm.stale }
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
      'If listeners complain about the old song, tap the cache and purge it. The answer it remembers is out of date.'
    ],
    review: sim => {
      const out = [
        sim.stats.used.cache
          ? { good: true, text: 'The cache answered most requests from memory, so a small database could serve a huge crowd.' }
          : { good: false, text: 'Without a cache, every view of the same song was a fresh trip to the database.' }
      ];
      if (sim.stats.staleSeconds >= 15) {
        out.push({ good: false, text: `Listeners heard the dishwasher for about ${Math.round(sim.stats.staleSeconds)} seconds. Purging, or a shorter expiry time, limits that.` });
      } else if (sim.stats.used.cache) {
        out.push({ good: true, text: 'Hardly anybody heard the dishwasher, because the old version left the cache quickly.' });
      }
      if (sim.stats.dbResized) out.push({ good: true, text: 'You gave the database more room. That buys time, but the price climbs much faster than the capacity.' });
      return out;
    },
    after: [
      { who: 'Nova', mood: 'happy', text: 'Forty million plays. My kitchen has a fan club.' },
      { who: 'Dev', mood: 'happy', text: 'Letters are coming in from everywhere. Tokyo, São Paulo, Nairobi!' },
      { who: 'Mira', mood: 'worried', text: 'And our only servers are in a garage in one city. Hmm.' }
    ],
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
  },

  {
    id: 4,
    title: 'Hello, world',
    concept: 'CDNs and distance',
    scene: 'world',
    story: [
      { who: 'Dev', mood: 'happy', text: 'We are big in Japan! That is not a saying. We are actually big in Japan.' },
      { who: 'Nova', mood: 'worried', text: 'My fans in Tokyo say the song takes five seconds to start. They hum while they wait.' },
      { who: 'Mira', mood: 'calm', text: 'Every note travels from our garage, across an ocean, and back. You cannot upgrade the speed of light.' },
      { who: 'Dev', mood: 'worried', text: 'So… we move Tokyo closer?' },
      { who: 'Mira', mood: 'happy', text: 'We move the songs closer.' }
    ],
    choice: {
      q: 'A fan club in São Paulo wants to help.',
      options: [
        { text: 'Let them translate the app', reply: 'Olá, Hummingbird!', perk: '+10 happiness', effect: { happiness: 10 } },
        { text: 'Let them host a launch party', reply: 'They saved you some energy. And cake.', perk: '1 boost', effect: { boost: 1 } }
      ]
    },
    goal: 'Make songs start quickly on the other side of the world, without leaking anyone\'s private pages.',
    toolbox: [
      { name: 'CDN', text: 'Keeps copies of your files in many cities. Listeners get them from nearby, and your own servers hardly notice.' },
      { name: 'What to copy', text: 'Songs and images are the same for everyone. A page with your name on it is not.' }
    ],
    duration: 150,
    traffic: [[0, 70], [25, 130], [60, 230], [100, 320], [130, 340], [150, 330]],
    files: 0.7, far: 0.6,
    setup: { servers: ['M', 'M'], parts: { lb: { strategy: 'least', health: true }, cache: {}, db: { size: 'M' } } },
    allow: ['lb', 'cache', 'cdn', 'db'],
    cap: 305, bonus: 40, lean: 300,
    pages: [50, 108],
    events: [
      { at: 30, run: sim => sim.log('info', 'map: 6 in 10 requests now come from another continent') }
    ],
    talk: [
      { at: 10, who: 'Nova', text: 'Konnichiwa, everyone! Was that right? I practised.' },
      { at: 34, who: 'Mira', mood: 'calm', text: 'Read what the listeners write, Detective. Is it broken, or is it far away?' },
      { at: 72, who: 'Dev', text: 'What if the CDN stored EVERYTHING? Even faster, right?' },
      { at: 78, who: 'Mira', mood: 'worried', text: 'Dev. Think about whose playlists people would see.' }
    ],
    diagnosis: {
      question: 'Why does it take so long for people in Tokyo?',
      options: [
        { text: 'The database is too small', why: 'The database is calm. And people near the garage are happy.' },
        { text: 'Every song crosses the ocean from one place', correct: true, why: 'Right. Distance adds time to every trip, and songs make many trips.' },
        { text: 'Phones in Tokyo are older', why: 'Phones there are excellent. The delay is in the journey, not at the end of it.' }
      ]
    },
    hints: [
      'Detective: look at the typical wait and the messages from listeners. Who is complaining, and from where?',
      'Builder: buy the CDN. A third server helps with load, but does nothing about distance.',
      'Keep the CDN on “Songs and images”. Storing everything hands out private pages to strangers.'
    ],
    review: sim => {
      const out = [
        sim.stats.used.cdn
          ? { good: true, text: 'The CDN served songs from nearby cities. Your own servers only had to handle the personal parts.' }
          : { good: false, text: 'Without a CDN every song crossed the ocean. More servers cannot fix distance.' }
      ];
      if (sim.stats.leakSeconds) out.push({ good: false, text: `For ${Math.round(sim.stats.leakSeconds)} seconds the CDN stored private pages and showed them to strangers. Mark those pages “do not store”.` });
      else if (sim.stats.used.cdn) out.push({ good: true, text: 'You only copied files that are the same for everybody, so nobody saw somebody else\'s page.' });
      return out;
    },
    after: [
      { who: 'Nova', mood: 'happy', text: 'Tokyo says it starts before they press play. I think that is a compliment.' },
      { who: 'Dev', mood: 'happy', text: 'So I had an idea! I told every band on Earth they can upload their own songs. Tonight!' },
      { who: 'Mira', mood: 'worried', text: 'Every band. On Earth. Tonight.' }
    ],
    realWorld: 'Cloudflare, Akamai and Amazon CloudFront run CDNs in hundreds of cities. Netflix even puts boxes full of films inside internet providers.',
    quiz: [
      {
        q: 'Which of these should a CDN never store for everybody?',
        options: ['The logo', 'A page that shows your bank balance', 'A popular music video'],
        answer: 1,
        why: 'Anything personal must come from your own servers, or the next visitor may see it.'
      },
      {
        q: 'You changed the logo, but people still see the old one from the CDN. What is the usual fix?',
        options: ['Give the new file a new name, like logo-v2', 'Buy a bigger database', 'Ask everyone to restart their phone'],
        answer: 0,
        why: 'A new name is a new file, so no old copy can get in the way. It is called cache busting.'
      }
    ]
  },

  {
    id: 5,
    title: 'Upload night',
    concept: 'Queues and background work',
    scene: 'factory',
    story: [
      { who: 'Dev', mood: 'happy', text: 'Uploads are open! Metal bands, choirs, a man who plays the spoons. They are all here!' },
      { who: 'Mira', mood: 'worried', text: 'Each upload must be converted to five formats. That takes a server far longer than answering a page.' },
      { who: 'Dev', mood: 'worried', text: 'And while it converts, the server is…' },
      { who: 'Mira', mood: 'calm', text: 'Not answering anybody. Think of a busy kitchen. Does the waiter cook your meal while you stand at the counter?' }
    ],
    choice: {
      q: 'The spoon player asks to be on the front page.',
      options: [
        { text: 'Obviously yes', reply: 'Number three in Norway within the hour.', perk: '+10 happiness', effect: { happiness: 10 } },
        { text: 'Yes, if the spoons pay for ads', reply: 'A cutlery company calls back at once.', perk: '+$15 budget', effect: { cap: 15 } }
      ]
    },
    goal: 'Keep the app fast while thousands of songs are converted, and do not lose a single upload.',
    toolbox: [
      { name: 'Job queue', text: 'The server writes the job on a list, says “got it” and moves on. Workers do the list in their own time.' },
      { name: 'Workers', text: 'Each one finishes about 2 uploads a second. Too few, and the line keeps growing.' },
      { name: 'When to tick a job off', text: 'Tick it when it is picked up, and a crash loses it. Tick it when it is finished, and a crash only repeats it.' }
    ],
    duration: 150,
    traffic: [[0, 70], [30, 110], [70, 150], [150, 170]],
    jobs: [[0, 0.5], [20, 3], [45, 7], [80, 9], [110, 9], [130, 7], [150, 5]], jobCost: 36,
    setup: { servers: ['M', 'M'], parts: { lb: { strategy: 'least', health: true } } },
    allow: ['lb', 'queue'],
    cap: 180, bonus: 35, lean: 210,
    pages: [52, 118],
    events: [
      { at: 84, run: sim => { if (sim.parts.queue) sim.log('warn', 'workers: memory is filling up, a restart is coming'); } },
      { at: 98, run: (sim, trouble) => trouble.workersCrash(sim) }
    ],
    talk: [
      { at: 12, who: 'Dev', text: 'Someone uploaded eleven hours of whale song. Respect.' },
      { at: 36, who: 'Mira', mood: 'calm', text: 'Detective, what are the web servers busy with? Answering people, or something else?' },
      { at: 74, who: 'Mira', mood: 'calm', text: 'Builder, if a worker dies halfway through a song, who remembers that song?', when: sim => sim.parts.queue && sim.parts.queue.ack === 'early' },
      { at: 100, who: 'Dev', mood: 'worried', text: 'The workers just restarted! Please tell me we still have the whales.' }
    ],
    diagnosis: {
      question: 'Visitor numbers look normal. Why are the servers so busy?',
      options: [
        { text: 'They convert uploads while visitors wait', correct: true, why: 'Right. One conversion takes as long as dozens of normal requests, and it happens in the same place.' },
        { text: 'The load balancer is unfair', why: 'Both servers are equally busy. Sharing is not the problem, the work is.' },
        { text: 'Whale songs are too long to play', why: 'Playing a song is cheap. Look at what happens when one arrives.' }
      ]
    },
    hints: [
      'Detective: read the logs. The servers are converting uploads instead of answering people.',
      'Builder: buy the job queue, tap it, and add workers until the line stops growing.',
      'Set “Tick a job off” to “When it is finished”, before the workers restart.'
    ],
    review: sim => {
      const used = sim.stats.used.queue;
      const out = [used
        ? { good: true, text: 'The queue let servers say “got it” at once, so pages stayed quick while workers did the slow part.' }
        : { good: false, text: 'Uploads were converted on the web servers, so every band slowed down every listener.' }];
      if (used) {
        out.push(sim.stats.jobsLost
          ? { good: false, text: `${sim.stats.jobsLost} songs vanished when the workers restarted. They had been ticked off before they were done.` }
          : { good: true, text: 'Not one upload was lost in the restart, because unfinished jobs went back in line.' });
        out.push(sim.stats.worstBacklog > 120
          ? { good: false, text: `At worst ${Math.round(sim.stats.worstBacklog)} songs were waiting. Watch the length of the line and add workers early.` }
          : { good: true, text: 'You had enough workers, so the line never got out of hand.' });
      }
      return out;
    },
    after: [
      { who: 'Dev', mood: 'happy', text: 'Every song is in. The whales are in. I cried a little.' },
      { who: 'Mira', mood: 'calm', text: 'Good. All of it now sits in one database, on one disk.' },
      { who: 'Packet', mood: 'worried', text: 'Meow. (There is thunder outside.)' }
    ],
    realWorld: 'RabbitMQ, Amazon SQS and Kafka are the waiting lines behind most big products. YouTube shows your video page long before every quality is ready.',
    quiz: [
      {
        q: 'Which job belongs in a queue?',
        options: ['Checking a password at login', 'Sending a welcome email', 'Showing the search results'],
        answer: 1,
        why: 'Nobody has to wait for the email to be sent. The other two are what the user is waiting for.'
      },
      {
        q: 'A queue may deliver the same job twice after a crash. What should you do?',
        options: ['Make each job safe to run twice', 'Never use a queue', 'Delete every job once it is picked up'],
        answer: 0,
        why: 'For example, check whether the song is already converted before starting. This is called idempotency, and you will meet it again.'
      }
    ]
  },

  ...require('./launch-night-chapters-2')
];
