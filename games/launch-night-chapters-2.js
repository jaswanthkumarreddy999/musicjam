// ── Launch Night: chapters 6 to 10 ──────────────────────────────
// Same shape as launch-night-chapters.js, which loads this file.

module.exports = [
  {
    id: 6,
    title: 'The storm',
    concept: 'Database copies and failover',
    scene: 'storm',
    story: [
      { who: 'Dev', mood: 'worried', text: 'The lights are flickering. That is fine. Everything important is written on that one disk over there.' },
      { who: 'Mira', mood: 'worried', text: 'Every account, every playlist, every whale. On one disk.' },
      { who: 'Packet', mood: 'worried', text: 'Meow! (The disk is making a clicking sound.)' },
      { who: 'Mira', mood: 'calm', text: 'That is the sound of a disk that will not see the morning. We have about an hour. In here, about a minute.' }
    ],
    choice: {
      q: 'There is one umbrella in the garage.',
      options: [
        { text: 'Hold it over the server', reply: 'Heroic. Slightly silly. It works.', perk: '1 boost', effect: { boost: 1 } },
        { text: 'Hold it over the cat', reply: 'A photo of dry Packet gets 90,000 likes.', perk: '+10 happiness', effect: { happiness: 10 } }
      ]
    },
    goal: 'Survive the death of the main database without losing the app.',
    toolbox: [
      { name: 'Copies (replicas)', text: 'More databases that repeat everything the main one does. They answer reads too, so they also share the load.' },
      { name: 'Failover', text: 'A copy becomes the new main database. Automatic takes 3 seconds. By hand, somebody has to notice first.' },
      { name: 'Copy before saying done', text: 'Nothing saved is ever lost, but each save is slower. Otherwise the last moment can disappear.' }
    ],
    duration: 150,
    traffic: [[0, 80], [30, 120], [60, 165], [100, 190], [150, 200]],
    writes: 0.2,
    setup: { servers: ['M', 'M', 'M'], parts: { lb: { strategy: 'least', health: true }, db: { size: 'M' } } },
    allow: ['lb', 'db', 'replica'],
    cap: 290, bonus: 170, lean: 360,
    pages: [48, 122],
    events: [
      { at: 25, run: sim => sim.log('warn', 'database: disk reports 14 bad blocks') },
      { at: 62, run: sim => sim.log('warn', 'database: disk reports 2,300 bad blocks. Failure is close') },
      { at: 88, run: (sim, trouble) => trouble.dbDies(sim) }
    ],
    talk: [
      { at: 10, who: 'Dev', mood: 'worried', text: 'That lightning was close. I counted to one.' },
      { at: 32, who: 'Mira', mood: 'calm', text: 'Detective, read the database warnings. What happens if it stops?' },
      { at: 68, who: 'Mira', mood: 'worried', text: 'A copy is only half the plan. Who tells it to take over?', when: sim => sim.parts.db.replicas > 0 && !sim.parts.db.auto },
      { at: 89, who: 'Dev', mood: 'worried', text: 'CLICK. Click. …It stopped clicking. Is that good?' }
    ],
    diagnosis: {
      question: 'What is the biggest danger tonight?',
      options: [
        { text: 'Too many visitors for the web servers', why: 'The web servers have room. Look at the warnings in the log instead.' },
        { text: 'The storm is slowing the internet', why: 'Listeners do not notice the weather here. The trouble is inside the garage.' },
        { text: 'All data lives on one machine, and its disk is dying', correct: true, why: 'Right. The database is a single point of failure, and it is about to fail.' }
      ]
    },
    hints: [
      'Detective: find the root cause first. It pays for a copy of the database.',
      'Builder: tap the database, add a copy, then turn on automatic failover.',
      'Already too late? If you have a copy, press “Make a copy the main one”.'
    ],
    review: sim => {
      const used = sim.stats.used.replica;
      const out = [used
        ? { good: true, text: 'You had a copy of everything. One broken disk was a bad moment instead of the end of the company.' }
        : { good: false, text: 'There was no copy, so when the disk died nothing could answer until it was repaired.' }];
      if (used) {
        out.push(sim.marks.some(m => m.text.includes('automatic'))
          ? { good: true, text: 'Automatic failover moved to the copy within seconds. No human is that fast at night.' }
          : sim.stats.failovers ? { good: false, text: 'You switched over by hand. It worked, but every second of noticing was a second offline.' }
            : { good: false, text: 'The copy was there, but nobody told it to take over, so saving stopped until the repair.' });
        out.push(sim.stats.writesLost
          ? { good: false, text: 'The last saves had not reached the copy yet and were lost. Copying before saying done avoids that, at the price of slower saves.' }
          : { good: true, text: 'No saved playlist was lost.' });
      }
      return out;
    },
    after: [
      { who: 'Dev', mood: 'happy', text: 'The disk is dead, and nobody out there even noticed!' },
      { who: 'Mira', mood: 'calm', text: 'That is the best compliment an engineer ever gets. Silence.' },
      { who: 'Dev', mood: 'happy', text: 'Morning, everyone. We passed one million listeners while you slept.' }
    ],
    realWorld: 'Postgres, MySQL and MongoDB all offer copies and failover. In 2017 GitLab lost hours of data because several backups had silently stopped working. Test yours.',
    quiz: [
      {
        q: 'Someone deletes the wrong table by accident. Do your live copies save you?',
        options: ['Yes, they keep the old table', 'No, they repeat the deletion within moments', 'Only the biggest one does'],
        answer: 1,
        why: 'Copies repeat everything, mistakes included. Only a backup lets you go back in time.'
      },
      {
        q: 'You save a new profile name, reload, and see the old one. What probably happened?',
        options: ['You read from a copy that had not caught up yet', 'The save was refused', 'The browser is broken'],
        answer: 0,
        why: 'This is replication lag. A common fix is to let people read their own changes from the main database.'
      }
    ]
  },

  {
    id: 7,
    title: 'One million',
    concept: 'Sharding and shard keys',
    scene: 'city',
    story: [
      { who: 'Dev', mood: 'happy', text: 'New office! It has windows! And a plant!' },
      { who: 'Mira', mood: 'calm', text: 'And a new problem. Every play, like and skip is now saved. Almost all our traffic is writing.' },
      { who: 'Dev', mood: 'worried', text: 'So we add more copies, like last time?' },
      { who: 'Mira', mood: 'calm', text: 'Every copy repeats every write. Ten copies are ten tired databases. We have to split the data itself.' }
    ],
    choice: {
      q: 'What do you name the plant?',
      options: [
        { text: 'Shardonnay', reply: 'Mira laughs for the first time this year.', perk: '1 boost', effect: { boost: 1 } },
        { text: 'Let the listeners vote', reply: 'They chose “Planty McPlantface”. Obviously.', perk: '+10 happiness', effect: { happiness: 10 } }
      ]
    },
    goal: 'Split the database so that no single piece gets all the work.',
    toolbox: [
      { name: 'Shards', text: 'Each database keeps one part of the data, so each one does only part of the writing.' },
      { name: 'Shard key', text: 'Decides which part a row belongs to. A good key spreads the work evenly. A bad one sends everyone to the same place.' },
      { name: 'Why not just go bigger?', text: 'You can, until there is no bigger size. Then you are out of road.' }
    ],
    duration: 150,
    traffic: [[0, 100], [25, 150], [60, 260], [95, 380], [130, 415], [150, 415]],
    writes: 0.9,
    dbNote: 'most are INSERT play',
    setup: { servers: ['M', 'M', 'M', 'M'], parts: { lb: { strategy: 'least', health: true }, cache: {}, db: { size: 'M' } } },
    allow: ['lb', 'cache', 'db', 'replica', 'shard'],
    cap: 450, bonus: 100, lean: 545,
    pages: [54, 116],
    events: [
      {
        at: 85,
        run: sim => {
          sim.fame = 0.78;
          sim.log('info', 'charts: Nova released a surprise album. Two thirds of all plays are Nova');
          sim.mark('Nova drops a surprise album', 'info');
        }
      }
    ],
    talk: [
      { at: 8, who: 'Dev', text: 'The counter says 1,000,000! I took a photo. Then it said 1,000,400.' },
      { at: 38, who: 'Mira', mood: 'calm', text: 'More copies will not help with writing, Builder. Split it.' },
      { at: 62, who: 'Mira', mood: 'calm', text: 'Detective, is every shard equally busy? If not, the key is wrong.', when: sim => sim.parts.db.shards > 1 },
      { at: 86, who: 'Nova', text: 'Surprise! New album! Twelve songs about toast!' }
    ],
    diagnosis: {
      question: 'What is the database struggling with?',
      options: [
        { text: 'People keep reading the same song', why: 'That was chapter three. The cache answers those now. Look at what the timed-out queries do.' },
        { text: 'A flood of writes that one machine cannot keep up with', correct: true, why: 'Right. Neither a cache nor a copy helps with writing. The data has to be split.' },
        { text: 'The plant needs water', why: 'It might. But the database would like your attention first.' }
      ]
    },
    hints: [
      'Detective: read what the failing queries are. INSERT means saving something new.',
      'Builder: tap the database and add shards. You need three by the end.',
      'Split by listener. Sign-up month sends every new listener to one shard, and artist sends all of Nova\'s fans to another.'
    ],
    review: sim => {
      const { db } = sim.parts;
      const out = [sim.stats.used.shard
        ? { good: true, text: 'You split the data, so each database only did part of the writing.' }
        : { good: false, text: 'All writing stayed on one machine. A bigger one helps for a while, then there is no bigger one.' }];
      if (db.shards > 1) {
        out.push({
          listener: { good: true, text: 'Splitting by listener spread the work evenly, because no single listener makes much noise.' },
          artist: { good: false, text: 'Splitting by artist made Nova\'s shard boil while the others were bored. That is a hot shard.' },
          signup: { good: false, text: 'Splitting by sign-up month put almost all active listeners, the new ones, on the same shard.' }
        }[db.key]);
      }
      if (sim.stats.used.replica) out.push({ good: false, text: 'Copies have to repeat every write, so they did not make room for more writing.' });
      return out;
    },
    after: [
      { who: 'Nova', mood: 'happy', text: 'The toast album went platinum! Let us do a concert. A real one, with tickets.' },
      { who: 'Dev', mood: 'happy', text: 'Fifty thousand seats! On sale tonight!' },
      { who: 'Rex', mood: 'smug', text: 'Tickets, you say? How interesting. I do love tickets.' }
    ],
    realWorld: 'Instagram split its data by user, and Discord by channel and time. Teams put sharding off as long as they can, because it makes joins and changes harder.',
    quiz: [
      {
        q: 'You run a chat app with a few huge groups. Why is “group” a risky shard key?',
        options: ['Groups have names', 'One giant group can overload its shard', 'Shards cannot store text'],
        answer: 1,
        why: 'This is a hot shard. Splitting each group by time as well spreads the load.'
      },
      {
        q: 'You go from 4 shards to 5. With “user id modulo 4”, almost every row has to move. What avoids that?',
        options: ['Consistent hashing', 'A faster network', 'Deleting old users'],
        answer: 0,
        why: 'With consistent hashing only about a fifth of the rows move to the new shard.'
      }
    ]
  },

  {
    id: 8,
    title: 'Ticket war',
    concept: 'Rate limiting and safe retries',
    scene: 'alley',
    story: [
      { who: 'Nova', mood: 'happy', text: 'Tickets go on sale in two minutes. I am so nervous that I made nine sandwiches.' },
      { who: 'Dev', mood: 'worried', text: 'Strange. Twelve addresses are refreshing the page. Forty times a second. Each.' },
      { who: 'Mira', mood: 'worried', text: 'Those are not fans. Those are bots, and they want to buy every seat and sell them on.' },
      { who: 'Rex', mood: 'smug', text: 'Who, me? I simply have a lot of very fast friends.' }
    ],
    choice: {
      q: 'How do you answer Rex?',
      options: [
        { text: 'Post the bot addresses in public', reply: 'The fans are furious, and on your side.', perk: '+10 happiness', effect: { happiness: 10 } },
        { text: 'Quietly send Rex the hosting bill', reply: 'Magpie\'s accountant pays it by mistake.', perk: '+$20 budget', effect: { cap: 20 } }
      ]
    },
    goal: 'Keep the bots out, let the fans in, and charge everybody exactly once.',
    toolbox: [
      { name: 'Rate limiter', text: 'Gives each visitor a fair number of requests. Too loose and bots get through. Too strict and you block fans.' },
      { name: 'Order numbers on payments', text: 'Each order carries its own number. If the same number arrives twice, you charge once.' }
    ],
    duration: 150,
    traffic: [[0, 80], [30, 130], [70, 200], [110, 230], [150, 220]],
    bots: [[0, 0], [22, 10], [40, 220], [60, 420], [130, 450], [150, 300]],
    setup: { servers: ['M', 'M', 'M'], parts: { lb: { strategy: 'least', health: true }, cache: {}, db: { size: 'M' }, pay: {} } },
    allow: ['lb', 'cache', 'db', 'limiter'],
    cap: 325, bonus: 45, lean: 320, target: 94,
    pages: [58, 124],
    events: [
      {
        at: 92,
        run: sim => {
          sim.flaky = true;
          sim.log('warn', 'payments: the bank answers slowly, so phones send the payment again');
          sim.mark('The bank gets slow', 'bad');
        }
      },
      { at: 138, run: sim => { sim.flaky = false; sim.log('info', 'payments: the bank is back to normal'); } }
    ],
    talk: [
      { at: 14, who: 'Nova', text: 'Doors open! Oh, so many people. Hello, people!' },
      { at: 44, who: 'Mira', mood: 'calm', text: 'More servers just means more bots served. Who is at the door, Detective?' },
      { at: 70, who: 'Mira', mood: 'calm', text: 'Payments next. What if somebody presses “Pay” twice?' },
      { at: 94, who: 'Nova', mood: 'worried', text: 'A fan says they paid for one seat and got charged for two!', when: sim => !sim.parts.pay.idem }
    ],
    diagnosis: {
      question: 'Where does the sudden flood come from?',
      options: [
        { text: 'Fans are very excited', why: 'They are, but no fan loads a page forty times a second.' },
        { text: 'The database is asking itself questions', why: 'Databases only answer. Look at who is sending the requests.' },
        { text: 'A few addresses send thousands of automatic requests', correct: true, why: 'Right. Those are bots. Turning them away at the door is cheaper than serving them.' }
      ]
    },
    hints: [
      'Detective: the log shows how many requests come from a handful of addresses.',
      'Builder: buy the rate limiter, tap it and set it to “Balanced”. Strict blocks real fans too.',
      'Tap Payments and turn on order numbers before the bank gets slow.'
    ],
    review: sim => {
      const { limiter } = sim.parts;
      const out = [!limiter
        ? { good: false, text: 'Nothing stopped the bots, so you paid for servers to serve them.' }
        : limiter.level === 'loose' ? { good: false, text: 'The limit was so loose that about half of the bots still walked in.' }
          : { good: true, text: 'The rate limiter turned bots away at the door, before they cost you anything.' }];
      if (sim.stats.wrongSeconds.blocked > 8) out.push({ good: false, text: 'The strict limit also blocked real fans who clicked twice. Limits need tuning.' });
      out.push(sim.stats.doubleSeconds > 4
        ? { good: false, text: 'When the bank got slow, phones tried again and people were charged twice. An order number prevents that.' }
        : { good: true, text: 'Payments were safe to repeat. A second try with the same order number changed nothing.' });
      return out;
    },
    after: [
      { who: 'Nova', mood: 'happy', text: 'Sold out! To actual humans! One of them is my dentist!' },
      { who: 'Dev', mood: 'happy', text: 'We are hiring. Forty new people. Every team gets its own little program!' },
      { who: 'Mira', mood: 'worried', text: 'Forty little programs, all calling each other. That is a lot of cards in one house.' }
    ],
    realWorld: 'Stripe asks for an idempotency key on payments for exactly this reason. GitHub and most other public services limit how often you may call them.',
    quiz: [
      {
        q: 'Which request is safe to send twice without any extra care?',
        options: ['“Set my name to Nova”', '“Take $50 from my card”', '“Add one to the counter”'],
        answer: 0,
        why: 'Setting a value twice gives the same result. The other two do something new every time.'
      },
      {
        q: 'You limit each address to 100 requests a minute. A whole school shares one address. What is better?',
        options: ['Block the school', 'Limit each signed-in account instead', 'Remove all limits'],
        answer: 1,
        why: 'Count what you really mean to limit. Usually that is the user or the API key, with addresses as a backup.'
      }
    ]
  },

  {
    id: 9,
    title: 'House of cards',
    concept: 'When one service takes down the rest',
    scene: 'office',
    story: [
      { who: 'Dev', mood: 'happy', text: 'Meet “Suggestions”! It guesses what you want to hear next. A whole team built it!' },
      { who: 'Mira', mood: 'calm', text: 'And every page now waits for its answer. What happens when it takes a nap?' },
      { who: 'Dev', mood: 'worried', text: 'Then… you get no suggestions?' },
      { who: 'Mira', mood: 'worried', text: 'Then every server stands there, holding the phone, waiting. And nobody gets anything at all.' }
    ],
    choice: {
      q: 'The Suggestions team wants a launch party during your shift.',
      options: [
        { text: 'Party after the shift', reply: 'They leave you the good snacks.', perk: '1 boost', effect: { boost: 1 } },
        { text: 'Party now, but invite the listeners', reply: 'A live playlist of office karaoke. It is a hit.', perk: '+10 happiness', effect: { happiness: 10 } }
      ]
    },
    goal: 'Keep music playing when one part of the system stops answering.',
    toolbox: [
      { name: 'Timeout', text: 'Wait one second, then give up. Waiting forever is how one slow part freezes all the others.' },
      { name: 'Circuit breaker', text: 'After several failures, stop calling for a while. It needs a timeout, because waiting forever never counts as a failure.' },
      { name: 'Fallback', text: 'Something good enough to show instead, like the top charts.' }
    ],
    duration: 150,
    traffic: [[0, 110], [30, 160], [70, 220], [110, 270], [150, 280]],
    setup: { servers: ['M', 'M', 'M'], parts: { lb: { strategy: 'least', health: true }, cache: {}, db: { size: 'M' }, dep: {} } },
    allow: ['lb', 'cache', 'db'],
    cap: 350, bonus: 45, lean: 300,
    pages: [64, 120],
    events: [
      {
        at: 38,
        run: sim => {
          sim.depSlow = true;
          sim.log('warn', 'suggestions: answers are taking longer and longer');
          sim.mark('Suggestions stops answering', 'bad');
        }
      }
    ],
    talk: [
      { at: 10, who: 'Dev', text: 'It suggested the spoon player to me. It knows me so well.' },
      { at: 44, who: 'Mira', mood: 'worried', text: 'The servers are full, but what are they doing? Read the logs, Detective.' },
      { at: 76, who: 'Mira', mood: 'calm', text: 'What can we show instead of an error?', when: sim => sim.parts.dep.fallback === 'error' },
      { at: 110, who: 'Rex', mood: 'worried', text: 'Our app has been down since lunch. Hypothetically. What is a “circuit breaker”?' }
    ],
    diagnosis: {
      question: 'The servers are full. What are they busy with?',
      options: [
        { text: 'Waiting for Suggestions, which does not answer', correct: true, why: 'Right. They are not working, they are waiting. One slow service has used up everybody else.' },
        { text: 'There are far more visitors than usual', why: 'Traffic grew a little, but capacity collapsed. Look at what changed at that moment.' },
        { text: 'The database is down', why: 'The database is fine. Check the other services the servers talk to.' }
      ]
    },
    hints: [
      'Detective: the logs name the part that everybody is waiting for.',
      'Builder: tap Suggestions. Set a timeout first, it helps at once.',
      'Then turn on the circuit breaker and show the top charts instead of an error.'
    ],
    review: sim => {
      const { dep } = sim.parts;
      return [
        dep.timeout ? { good: true, text: 'The timeout freed your servers. They gave up after a second instead of waiting forever.' }
          : { good: false, text: 'Servers waited forever for one sleepy service. Every call to another service needs a timeout.' },
        dep.timeout && dep.breaker ? { good: true, text: 'The circuit breaker stopped the pointless calls, and gave Suggestions room to recover.' }
          : { good: false, text: 'Without a working circuit breaker you kept calling a service that was clearly down.' },
        dep.fallback === 'charts' ? { good: true, text: 'Listeners saw the top charts. Hardly anyone noticed that something was broken.' }
          : { good: false, text: 'People saw an error where a simple list would have done. Lose a feature, not the page.' }
      ];
    },
    after: [
      { who: 'Rex', mood: 'worried', text: 'All right. Magpie is finished. We had one server. One. It was under my desk.' },
      { who: 'Mira', mood: 'happy', text: 'Then come and work with us, Rex. We have spare desks. And a very good cat.' },
      { who: 'Nova', mood: 'happy', text: 'Everyone? I have news. The whole world wants a concert. On the same night.' }
    ],
    realWorld: 'Netflix made circuit breakers famous with a tool called Hystrix. When personal rows fail, it can show a general list, and most people never know.',
    quiz: [
      {
        q: 'A service is struggling. All its callers retry immediately, five times each. What happens?',
        options: ['It recovers faster', 'It receives about five times the traffic and sinks', 'Nothing changes'],
        answer: 1,
        why: 'This is a retry storm. Retry only a few times, with growing random pauses.'
      },
      {
        q: 'A startup has four engineers. Split the app into thirty services, or keep one?',
        options: ['Keep one well-organised program', 'Thirty, big companies do it', 'One service per engineer per day'],
        answer: 0,
        why: 'Every split adds network calls that can fail. Split when teams or scaling needs really demand it.'
      }
    ]
  },

  {
    id: 10,
    title: 'World tour',
    concept: 'Everything at once, and the CAP theorem',
    scene: 'stadium',
    story: [
      { who: 'Nova', mood: 'happy', text: 'One night, one song, the whole planet listening. No pressure!' },
      { who: 'Rex', mood: 'happy', text: 'I brought my old bots. To count them this time. Somebody else has started using them, sorry.' },
      { who: 'Mira', mood: 'calm', text: 'We run in two places now: Europe and Asia. A cable under the sea keeps them in agreement.' },
      { who: 'Dev', mood: 'worried', text: 'And if something happens to the cable?' },
      { who: 'Mira', mood: 'calm', text: 'Then you two must choose, for each thing: keep going and maybe disagree, or stop and stay correct. I cannot choose for you. I am retiring tonight.' }
    ],
    choice: {
      q: 'Mira\'s last piece of advice. What do you ask for?',
      options: [
        { text: '“Teach us to stay calm.”', reply: 'Look, talk, fix, look again. You already know.', perk: '1 boost', effect: { boost: 1 } },
        { text: '“Lend us your lucky credit card.”', reply: 'It expires at midnight. So does the concert.', perk: '+$40 budget', effect: { cap: 40 } }
      ]
    },
    goal: 'Use everything you have learned. Keep the world listening for three minutes.',
    toolbox: [
      { name: 'You have seen it all', text: 'CDN for distance, rate limiter for bots, copies and failover for the database, health checks for servers.' },
      { name: 'When the cable breaks', text: 'Keep going: both sides answer and may disagree for a while. Stop: nobody gets a wrong answer, but some get none.' },
      { name: 'Ask what a mistake costs', text: 'A like that shows up late hurts nobody. The same seat sold twice ruins two evenings.' }
    ],
    duration: 180,
    traffic: [[0, 90], [25, 180], [60, 330], [100, 470], [140, 540], [180, 520]],
    bots: [[0, 0], [66, 0], [74, 620], [100, 660], [108, 0], [180, 0]],
    files: 0.6, far: 0.5, writes: 0.3,
    setup: { servers: ['M', 'M', 'M'], parts: { lb: { strategy: 'least', health: false }, cache: {}, db: { size: 'M' }, sync: {} } },
    allow: ['lb', 'cache', 'cdn', 'limiter', 'db', 'replica'],
    cap: 390, bonus: 90, lean: 465, target: 94,
    pages: [46, 96, 152],
    events: [
      { at: 58, run: sim => sim.log('warn', 'access log: new visitors with very old Magpie addresses') },
      { at: 98, run: sim => sim.log('warn', 'database: disk reports bad blocks. You know that sound') },
      { at: 118, run: (sim, trouble) => trouble.dbDies(sim) },
      {
        at: 138,
        run: sim => {
          sim.split = true;
          sim.log('error', 'region link: cable cut. Europe and Asia cannot hear each other');
          sim.mark('A ship cuts the cable', 'bad');
        }
      }
    ],
    talk: [
      { at: 6, who: 'Nova', text: 'Hello, Earth! Can everybody hear me?' },
      { at: 28, who: 'Mira', mood: 'calm', text: 'Distance first. You know what moves songs closer.' },
      { at: 68, who: 'Rex', mood: 'worried', text: 'Those are my old bots! Shut the door, quickly!' },
      { at: 102, who: 'Packet', mood: 'worried', text: 'Meow. (Packet is staring at the database.)' },
      { at: 126, who: 'Dev', mood: 'worried', text: 'A ship has dropped its anchor right next to our cable. Likes and tickets: what do we do if it snaps?' },
      { at: 166, who: 'Nova', text: 'Last chorus! Everybody, about toast!' }
    ],
    diagnosis: {
      question: 'A cable cut is coming. What is the honest choice you have to make?',
      options: [
        { text: 'Buy a faster cable so that nothing is ever cut', why: 'Every cable can be cut. Plan for the moment it happens.' },
        { text: 'While it is cut, each feature either keeps going and may disagree, or stops and stays correct', correct: true, why: 'Right. That is the CAP theorem: during a split you choose availability or consistency, feature by feature.' },
        { text: 'Turn off one continent', why: 'That is one extreme answer to the right question. You can choose per feature instead.' }
      ]
    },
    hints: [
      'Builder: CDN first, then the rate limiter on “Balanced” before second 70.',
      'Solve the root cause to pay for a database copy, and turn on automatic failover.',
      'Tap the region link. Likes can keep going, tickets should stop.'
    ],
    review: sim => {
      const { sync, limiter } = sim.parts;
      return [
        sim.stats.used.cdn ? { good: true, text: 'The CDN carried the songs, so your three servers could carry the world.' }
          : { good: false, text: 'Without a CDN every song crossed the ocean and landed on your servers.' },
        limiter && limiter.level !== 'loose' ? { good: true, text: 'The bots hit a closed door.' }
          : { good: false, text: 'The bots walked straight in, at the worst possible time.' },
        sim.stats.failovers ? { good: true, text: 'The main database died on stage, and a copy finished the song.' }
          : { good: false, text: 'The database had no copy ready to take over.' },
        sync.likes === 'available' ? { good: true, text: 'Likes kept working during the split and agreed again afterwards: eventual consistency.' }
          : { good: false, text: 'You stopped likes to keep them exact. A like can be late, so that was stricter than needed.' },
        sync.tickets === 'consistent' ? { good: true, text: 'Ticket sales paused instead of selling a seat twice: consistency over availability.' }
          : { good: false, text: 'Both sides kept selling the same seats. Some things must stop rather than be wrong.' }
      ];
    },
    after: [
      { who: 'Nova', mood: 'happy', text: 'Goodnight, Earth! And thank you, whoever you two are, behind all of this!' },
      { who: 'Dev', mood: 'happy', text: 'From one server and a cat to the whole planet.' },
      { who: 'Mira', mood: 'happy', text: 'You look, you talk, you fix, you look again. You do not need me any more.' },
      { who: 'Packet', mood: 'happy', text: 'Meow. (Packet unplugs nothing.)' }
    ],
    realWorld: 'Amazon lets its shopping cart keep going during a split and sorts it out later. Banks and ticket shops would rather show an error than a wrong number.',
    quiz: [
      {
        q: 'The link between two regions is down. Which feature should stop rather than be wrong?',
        options: ['The number of plays on a song', 'Moving money between accounts', 'Who is online right now'],
        answer: 1,
        why: 'A wrong balance has real consequences. A play count can catch up later.'
      },
      {
        q: '“Design a music app.” What do you do first in an interview?',
        options: ['Draw Kafka', 'Name your favourite database', 'Ask who uses it, how much, and what matters most'],
        answer: 2,
        why: 'Requirements come first, then rough numbers, then a simple design, then the bottlenecks. You have now practised all of it.'
      }
    ]
  }
];
