// ── Launch Night: shared facts ──────────────────────────────────
// Prices, sizes, settings and concept cards. The server needs them to run
// the simulation and the page needs them to draw it, so both load this file.
// Nothing here gives an answer away: those stay on the server.

(function (root, make) {
    if (typeof module === 'object' && module.exports) module.exports = make();
    else root.LaunchNightData = make();
})(this, function () {
    return {
        maxServers: 5,
        maxWorkers: 6,
        maxReplicas: 3,
        maxShards: 4,

        servers: {
            S: { name: 'Small', capacity: 50, cost: 20 },
            M: { name: 'Medium', capacity: 110, cost: 45 },
            L: { name: 'Large', capacity: 200, cost: 110 }
        },
        db: {
            S: { name: 'Small', capacity: 60, cost: 40 },
            M: { name: 'Medium', capacity: 150, cost: 100 },
            L: { name: 'Large', capacity: 320, cost: 320 }
        },

        // Things the Builder can buy once
        parts: {
            lb: { name: 'Load balancer', icon: '🚦', cost: 25, text: 'One front door that shares out requests' },
            cache: { name: 'Cache', icon: '⚡', cost: 40, text: 'Remembers recent database answers' },
            cdn: { name: 'CDN', icon: '🌍', cost: 45, text: 'Copies of your files in cities everywhere' },
            queue: { name: 'Job queue', icon: '📥', cost: 20, text: 'A waiting line for slow work' },
            limiter: { name: 'Rate limiter', icon: '🛡️', cost: 20, text: 'Turns away visitors who ask too often' }
        },
        // Things that are simply there in some chapters
        fixtures: {
            db: { name: 'Database', icon: '🗄️' },
            dep: { name: 'Suggestions', icon: '🔮' },
            pay: { name: 'Payments', icon: '💳' },
            sync: { name: 'Region link', icon: '🔗' },
            workers: { name: 'Workers', icon: '👷' }
        },
        workerCost: 15,

        // Every switch the Builder can flip, by part: [value, label]
        settings: {
            lb: {
                strategy: { label: 'Strategy', options: [['robin', 'Round robin'], ['least', 'Least busy']] },
                health: { label: 'Health checks', options: [[true, 'On'], [false, 'Off']] }
            },
            cache: { ttl: { label: 'Keep answers for', options: [['short', '5 seconds'], ['medium', '1 minute'], ['long', '1 hour']] } },
            cdn: { scope: { label: 'Store copies of', options: [['files', 'Songs and images'], ['all', 'Everything']] } },
            queue: { ack: { label: 'Tick a job off', options: [['early', 'When it is picked up'], ['late', 'When it is finished']] } },
            limiter: { level: { label: 'Strictness', options: [['loose', 'Loose'], ['balanced', 'Balanced'], ['strict', 'Strict']] } },
            db: {
                auto: { label: 'Automatic failover', needs: 'replicas', options: [[true, 'On'], [false, 'Off']] },
                sync: { label: 'Copy writes', needs: 'replicas', options: [[false, 'A moment later'], [true, 'Before saying done']] },
                key: { label: 'Split data by', needs: 'shards', options: [['signup', 'Sign-up month'], ['artist', 'Artist'], ['listener', 'Listener']] }
            },
            dep: {
                timeout: { label: 'Wait at most', options: [[false, 'Forever'], [true, '1 second']] },
                breaker: { label: 'Circuit breaker', options: [[true, 'On'], [false, 'Off']] },
                fallback: { label: 'If it fails, show', options: [['error', 'An error'], ['charts', 'The top charts']] }
            },
            pay: { idem: { label: 'Order numbers on payments', options: [[true, 'On'], [false, 'Off']] } },
            sync: {
                likes: { label: 'Likes, if the link breaks', options: [['available', 'Keep going'], ['consistent', 'Stop']] },
                tickets: { label: 'Tickets, if the link breaks', options: [['available', 'Keep going'], ['consistent', 'Stop']] }
            }
        },

        pings: {
            over: '🔥 Too much load here',
            idle: '💤 This one is idle',
            broken: '💥 This is broken',
            good: '👍 That helped!',
            look: '👀 Check this one',
            change: '🛠️ I\'m changing this',
            money: '💸 We can\'t afford more'
        },

        boosts: {
            surge: { name: 'Surge', icon: '🚀', seconds: 10, text: 'Everything handles 60% more for 10 seconds' },
            waiting: { name: 'Waiting room', icon: '🎟️', seconds: 10, text: 'Almost half the visitors queue politely for 10 seconds' },
            cheer: { name: 'Pizza', icon: '🍕', seconds: 0, text: 'Say sorry with free pizza: +15 happiness' }
        },

        // The notebook: cards unlocked by finishing each chapter
        cards: {
            0: [
                ['Client and server', 'A client (phone, browser) asks. A server answers. Everything in system design is about making that exchange fast, cheap and hard to break.'],
                ['Requests per second', 'How many questions arrive each second. 1 million visits a day is only about 12 a second on average, but peaks can be 10 times that.'],
                ['Monitoring', 'Graphs, logs and alerts that show what the system is doing. You cannot fix what you cannot see.']
            ],
            1: [
                ['Vertical scaling', 'Use a bigger machine. Simple, but it has a price curve, a ceiling, and it is still one machine.'],
                ['Horizontal scaling', 'Use more machines. Nearly unlimited, and it survives failures, but needs something to share out the work.'],
                ['Single point of failure', 'Any one part whose failure stops everything. Look for it first in every design.'],
                ['Stateless service', 'Servers keep nothing about the user between requests, so any server can answer anyone.']
            ],
            2: [
                ['Load balancer', 'Receives every request and passes it to a server. Run two of them, or it becomes the single point of failure.'],
                ['Health check', 'A small test sent to each server every few seconds. Fail a few in a row and you stop getting traffic.'],
                ['Round robin or least busy', 'Round robin takes turns. Least connections favours servers that are finishing work quickly.'],
                ['DNS', 'The phone book that turns a name into an address. Answers are remembered for a while, so changes spread slowly.']
            ],
            3: [
                ['Cache', 'A small, fast copy of popular answers. Great when the same thing is read far more often than it changes.'],
                ['TTL and invalidation', 'TTL is how long a copy lives. Invalidation is removing it early because the truth changed.'],
                ['Cache stampede', 'A popular entry expires and everybody asks the database at once. Let one request refresh it.'],
                ['Eviction (LRU)', 'When the cache is full something must go. LRU drops whatever was used least recently.']
            ],
            4: [
                ['CDN', 'Servers in many cities that keep copies of your files, so data travels 50 km instead of 10,000.'],
                ['Latency', 'The time one trip takes. Light in fibre needs about 100 ms for a long ocean round trip. No server upgrade changes that.'],
                ['Static and dynamic content', 'Songs and images are the same for everyone, so copy them anywhere. Personal pages are not, so do not.'],
                ['Object storage', 'Cheap storage for big files, such as Amazon S3. Databases keep the facts about a file, not the file itself.']
            ],
            5: [
                ['Message queue', 'A waiting line between the part that accepts work and the part that does it. It smooths out spikes.'],
                ['Asynchronous work', 'Say "got it" now and do the slow part later. The user never waits for it.'],
                ['At-least-once delivery', 'A job is only ticked off when finished, so a crash means it runs again. Jobs must be safe to repeat.'],
                ['Backpressure', 'When the line keeps growing, add workers or slow the senders. A queue hides a problem, it does not solve it.']
            ],
            6: [
                ['Replication', 'Copies of the database. They share the reading and stand ready to take over.'],
                ['Failover', 'A copy becomes the new main database. Automatic takes seconds. A human at 3 a.m. takes much longer.'],
                ['Sync or async copying', 'Synchronous never loses a saved write but makes saving slower. Asynchronous is fast but can lose the last moment.'],
                ['Backups are not replicas', 'A replica copies your mistakes instantly. A backup lets you go back in time. You need both.']
            ],
            7: [
                ['Sharding', 'Split the data so each database owns a part. It is the main way to scale writes.'],
                ['Shard key', 'The field that decides where a row lives. A good key spreads load evenly and matches how you look things up.'],
                ['Hot shard', 'One shard gets most of the traffic, usually because of a famous user or a date-based key.'],
                ['Consistent hashing', 'A way to place data so that adding a shard moves only a small part of it, not everything.'],
                ['SQL or NoSQL', 'SQL gives joins and strict transactions. Many NoSQL stores give up some of that for easy spreading. Choose by how you read and write.']
            ],
            8: [
                ['Rate limiting', 'Allow each visitor so many requests a minute. It stops bots, bugs and abuse from hurting everyone.'],
                ['Token bucket', 'Each visitor has a bucket that refills steadily. Each request costs a token. Short bursts are fine, floods are not.'],
                ['Idempotency', 'Doing it twice has the same result as doing it once. Send a unique key, and a repeated payment is recognised.'],
                ['Authentication and authorisation', 'Authentication: who are you? Authorisation: what may you do? Check both on the server.']
            ],
            9: [
                ['Cascading failure', 'One slow part makes its callers wait, which makes their callers wait, until everything is stuck.'],
                ['Timeout and retry', 'Never wait forever. Retry a few times, with growing random pauses, or your retries become the attack.'],
                ['Circuit breaker', 'After enough failures, stop calling for a while. Try again later with one careful request.'],
                ['Graceful degradation', 'Lose a feature, not the whole product. Top charts instead of personal suggestions is fine.'],
                ['Microservices', 'Separate programs per job. Teams and scaling become independent, and every call can now fail.']
            ],
            10: [
                ['CAP theorem', 'When the network between copies breaks, you must choose: refuse some requests, or risk answers that disagree.'],
                ['Eventual consistency', 'Copies may differ for a moment, then agree. Fine for likes. Not for seats or money.'],
                ['Multi-region', 'Run in more than one place. It survives losing a whole data centre, and it makes agreement harder.'],
                ['Chaos engineering', 'Break things on purpose, carefully, to find weaknesses before real life does.'],
                ['SLO and error budget', 'Decide how good is good enough, such as 99.9%. The rest is room to take risks.']
            ]
        }
    };
});
