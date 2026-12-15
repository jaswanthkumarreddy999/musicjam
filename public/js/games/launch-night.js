// ── Launch Night — client view ───────────────────────────────────
// Co-op system design story. The server runs the simulation and sends each
// player only what their role may know: the Builder gets `state.build`, the
// Detective gets `state.watch`, spectators get both. This file draws the
// stages (story, incident, debrief, quiz, finale) and sends button presses.

(function () {
    const FACES = { Dev: '🧑‍💻', Mira: '🧑‍🏫' };
    const ROLES = {
        builder: {
            name: 'Builder', icon: '🛠️',
            can: 'You add, resize and replace parts of the system, within the monthly budget.',
            cannot: 'You cannot see load, errors or logs. Ask the Detective what is wrong.'
        },
        detective: {
            name: 'Detective', icon: '🔍',
            can: 'You see every graph, log and complaint. Find the root cause to unlock more budget.',
            cannot: 'You cannot change anything. Tell the Builder what to fix.'
        },
        spectator: { name: 'Watching', icon: '👀', can: 'You can see what both players see.', cannot: '' }
    };
    const PINGS_FOR = { builder: ['change', 'look', 'money'], detective: ['over', 'idle', 'broken', 'good'] };
    const PING_SHOW_MS = 6000;
    const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Only touch the page when something changed, so buttons are never
    // replaced underneath a click while state streams in twice a second
    function setHtml(el, html) {
        if (el._html === html) return false;
        el._html = html;
        el.innerHTML = html;
        return true;
    }
    function setText(el, text) {
        if (el && el.textContent !== String(text)) el.textContent = text;
    }

    const loadClass = pct => (pct > 100 ? 'bad' : pct > 80 ? 'warn' : 'ok');
    const loadText = pct => (pct >= 900 ? 'No answer' : `${pct}%`);

    const view = {
        seatLabels: ['Builder first', 'Detective first'],

        mount(el, api) {
            this.el = el;
            this.api = api;
            this.stageKey = null;
            this.selected = null;
            this.dots = [];
            this.pingSeen = null;
            el.innerHTML = '<div class="ln"></div>';
            this.root = el.firstElementChild;
            this.root.addEventListener('click', e => this.onClick(e));
            this.last = performance.now();
            const loop = now => {
                this.draw(Math.min(0.1, (now - this.last) / 1000));
                this.last = now;
                this.raf = requestAnimationFrame(loop);
            };
            this.raf = requestAnimationFrame(loop);
        },

        unmount() {
            cancelAnimationFrame(this.raf);
            clearTimeout(this.pingTimer);
            this.canvas = null;
            this.el = null;
        },

        update(game, api) {
            this.game = game;
            this.api = api;
            const s = this.s = game.state;
            if (game.phase === 'over') return this.renderFinale();
            if (!s) {
                this.canvas = null;
                this.stageKey = null;
                setHtml(this.root, '<div class="ln-wait">🚀 Setting up the office…</div>');
                return;
            }

            const key = `${s.run}:${s.stage}`;
            const entering = this.stageKey !== key;
            if (entering) {
                const first = this.stageKey === null;
                this.stageKey = key;
                this.canvas = null;
                this.root._html = null;
                if (s.stage === 'incident') this.mountIncident();
                if (!first && s.stage === 'debrief') api.sound(s.result.survived ? 'win' : 'lose');
                if (!first && s.stage === 'incident') api.sound('go');
            }
            if (s.stage === 'story') this.renderStory();
            else if (s.stage === 'incident') this.renderIncident();
            else if (s.stage === 'debrief') this.renderDebrief();
            else if (s.stage === 'quiz') this.renderQuiz();
            if (entering) this.el.closest('.games-body')?.scrollTo({ top: 0 });
        },

        onClick(e) {
            const b = e.target.closest('button');
            if (!b || b.disabled) return;
            if (b.dataset.node) {
                this.selected = b.dataset.node;
                this.renderIncident();
            } else if (b.dataset.send) {
                this.api.send(JSON.parse(b.dataset.send));
            }
        },

        // A button that sends `data` to the server when pressed
        btn(label, data, { cls = '', off = false, title = '' } = {}) {
            const esc = this.api.esc;
            return `<button class="ln-btn ${cls}" data-send="${esc(JSON.stringify(data)).replace(/"/g, '&quot;')}"
                ${title ? `title="${esc(title)}"` : ''} ${off ? 'disabled' : ''}>${label}</button>`;
        },

        playerName(i) {
            const p = this.game.players[i];
            return this.api.esc(p ? p.nickname : 'Player');
        },

        header(extra = '') {
            const { chapter, role } = this.s;
            const r = ROLES[role];
            return `<div class="ln-head">
                <div><span class="ln-chapter">Chapter ${chapter.id} of ${chapter.total}</span>
                    <h2>${this.api.esc(chapter.title)}</h2></div>
                <span class="ln-role ${role}">${r.icon} ${r.name}</span>${extra}
            </div>`;
        },

        readyRow(label) {
            const s = this.s, me = this.api.myIndex;
            if (me === -1) return '<p class="ln-note">Waiting for the players…</p>';
            if (s.ready[me]) return `<p class="ln-note">Waiting for ${this.playerName(1 - me)}…</p>`;
            const other = s.ready[1 - me] ? `<span class="ln-note">${this.playerName(1 - me)} is ready</span>` : '';
            return this.btn(label, { type: 'ready' }, { cls: 'main' }) + other;
        },

        /* ── Story ── */
        renderStory() {
            const s = this.s, esc = this.api.esc;
            const roleCard = i => {
                const r = ROLES[s.roles[i]], mine = i === this.api.myIndex;
                return `<div class="ln-card ${mine ? 'mine' : ''}">
                    <h4>${r.icon} ${this.playerName(i)}${mine ? ' (you)' : ''}: ${r.name}</h4>
                    <p>${r.can}</p><p class="ln-dim">${r.cannot}</p></div>`;
            };
            setHtml(this.root, `${this.header()}
                <div class="ln-talk">${s.story.map((l, i) => `
                    <div class="ln-line ${l.who === 'Mira' ? 'mentor' : ''}" style="--i:${i}">
                        <span class="ln-face" aria-hidden="true">${FACES[l.who] || '🙂'}</span>
                        <div class="ln-bubble"><b>${esc(l.who)}, ${esc(l.role)}</b>${esc(l.text)}</div>
                    </div>`).join('')}</div>
                <p class="ln-goal"><b>Your goal:</b> ${esc(s.chapter.goal)}</p>
                <div class="ln-cols">${roleCard(0)}${roleCard(1)}</div>
                <h4 class="ln-sub">What you can use: ${esc(s.chapter.concept.toLowerCase())}</h4>
                <div class="ln-cols">${s.toolbox.map(t => `<div class="ln-card"><h4>${esc(t.name)}</h4><p>${esc(t.text)}</p></div>`).join('')}</div>
                <div class="ln-actions">${this.readyRow('We\'re ready')}</div>`);
        },

        /* ── Incident ── */
        mountIncident() {
            this.selected = null;
            this.dots = [];
            this.spawn = 0;
            this.pingSeen = this.s.ping ? this.s.ping.id : 0;
            this.root.innerHTML = `
                <div class="ln-top"></div>
                <div class="ln-meters">
                    <div class="ln-meter"><span>Listener happiness</span><b class="ln-happy-n"></b><i><u class="ln-happy"></u></i></div>
                    <div class="ln-meter"><span>Time left</span><b class="ln-time-n"></b><i><u class="ln-time"></u></i></div>
                </div>
                <div class="ln-map"><canvas aria-hidden="true"></canvas><div class="ln-nodes"></div>
                    <div class="ln-bubble-ping hidden" role="status"></div><div class="ln-paused hidden">Paused. Talk it over!</div></div>
                <div class="ln-pick"></div>
                <div class="ln-panels"></div>
                <div class="ln-help"></div>`;
            const q = c => this.root.querySelector(c);
            this.q = q;
            this.canvas = q('canvas');
        },

        renderIncident() {
            const s = this.s, q = this.q;
            const left = Math.max(0, s.chapter.duration - s.t);
            setHtml(q('.ln-top'), this.header(s.canPause && this.api.isPlayer
                ? this.btn(s.paused ? '▶ Resume' : '❚❚ Pause to talk', { type: 'pause' }) : ''));
            setText(q('.ln-happy-n'), `${s.happiness}%`);
            q('.ln-happy').style.width = `${s.happiness}%`;
            q('.ln-happy').className = `ln-happy ${s.happiness < 35 ? 'bad' : s.happiness < 65 ? 'warn' : 'ok'}`;
            setText(q('.ln-time-n'), `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
            q('.ln-time').style.width = `${(s.t / s.chapter.duration) * 100}%`;
            q('.ln-paused').classList.toggle('hidden', !s.paused);

            this.renderNodes();
            this.renderPick();
            setHtml(q('.ln-panels'), (s.build ? '<section class="ln-panel ln-shop"></section>' : '')
                + (s.watch ? '<section class="ln-panel ln-stats"></section><section class="ln-panel ln-diag"></section>' : ''));
            if (s.build) this.renderShop();
            if (s.watch) this.renderWatch();
            this.renderHelp();
            this.renderPing();
        },

        // Merge what this person may know about each part into one list
        nodes() {
            const { build, watch, traffic } = this.s;
            const src = build || watch;
            const sizes = build && this.s.catalog;
            const servers = src.servers.map((n, i) => {
                const b = build && build.servers[i], w = watch && watch.servers[i];
                return { id: n.id, icon: '🖥️', name: n.name, size: b && sizes.servers[b.size].name, busy: b ? b.booting : w.status === 'starting', w };
            });
            const cols = [[{ id: 'users', icon: '📱', name: 'Listeners', users: true, rps: traffic }]];
            if (src.lb) cols.push([{ id: 'lb', icon: '🚦', name: 'Load balancer', plain: true }]);
            cols.push(servers);
            if (src.cache) cols.push([{ id: 'cache', icon: '⚡', name: 'Cache', busy: build && build.cache.booting, cache: watch && watch.cache }]);
            if (src.db) cols.push([{ id: 'db', icon: '🗄️', name: 'Database', size: build && sizes.db[build.db.size].name, busy: build && build.db.booting, w: watch && watch.db }]);
            return cols;
        },

        renderNodes() {
            const esc = this.api.esc;
            const cols = this.nodes();
            const flat = cols.flat();
            if (!flat.some(n => n.id === this.selected)) this.selected = flat.find(n => n.id.startsWith('web-')).id;

            const box = this.q('.ln-nodes');
            setHtml(box, cols.map(col => `<div class="ln-col">${col.map(n => {
                const inner = `<span class="ln-ico" aria-hidden="true">${n.icon}</span><span class="ln-nname">${esc(n.name)}</span>
                    ${n.size ? `<span class="ln-nsize">${esc(n.size)}</span>` : ''}
                    ${n.users || n.w || n.cache ? '<span class="ln-nstat"></span>' : ''}
                    ${n.w ? '<i class="ln-bar"><u></u></i>' : ''}`;
                return n.users
                    ? `<div class="ln-node users" data-id="users">${inner}</div>`
                    : `<button class="ln-node" data-id="${esc(n.id)}" data-node="${esc(n.id)}">${inner}</button>`;
            }).join('')}</div>`).join(''));

            flat.forEach(n => {
                const el = box.querySelector(`[data-id="${CSS.escape(n.id)}"]`);
                const stat = el.querySelector('.ln-nstat');
                let state = '';
                if (n.users) setText(stat, `${n.rps} requests/s`);
                if (n.cache) { setText(stat, n.cache.stale ? `Old answers` : `${n.cache.hit}% answered`); state = n.cache.stale ? 'warn' : 'ok'; }
                if (n.w) {
                    const down = n.w.status === 'down', starting = n.w.status === 'starting', sick = n.w.status === 'sick';
                    // Health checks have stopped sending it requests
                    const resting = sick && n.w.share === 0;
                    setText(stat, starting ? 'Starting' : down ? 'Down' : resting ? 'Slow, not used' : sick ? `Slow, ${loadText(n.w.load)}` : loadText(n.w.load));
                    state = starting ? '' : down ? 'bad' : resting ? 'warn' : loadClass(n.w.load);
                    el.querySelector('.ln-bar u').style.width = `${starting || down ? 0 : Math.min(100, n.w.load)}%`;
                }
                el.className = `ln-node ${n.users ? 'users' : ''} ${state} ${n.busy ? 'busy' : ''} ${n.id === this.selected && !n.users ? 'picked' : ''}`;
            });
        },

        // Actions and quick messages for the selected part
        renderPick() {
            const s = this.s, id = this.selected, esc = this.api.esc;
            const b = s.build, parts = [];
            const afford = cost => b.bill + cost <= b.cap;
            const name = { lb: 'Load balancer', cache: 'Cache', db: 'Database' }[id] || id;

            if (b && s.role === 'builder') {
                const server = b.servers.find(x => x.id === id);
                const sizes = (table, now, make, busy) => Object.entries(table).map(([k, v]) => {
                    const diff = v.cost - table[now].cost;
                    return this.btn(`${v.name}<small>${k === now ? 'now' : `${diff > 0 ? '+' : '−'}$${Math.abs(diff)}`}</small>`, make(k),
                        { cls: k === now ? 'on' : '', off: k === now || busy || !afford(diff), title: `Handles about ${v.capacity} requests/s. Changing size restarts it.` });
                }).join('');
                if (server) {
                    parts.push(`<div class="ln-set"><span>Size</span>${sizes(s.catalog.servers, server.size, k => ({ type: 'resize-server', id, size: k }), server.booting)}</div>`);
                    parts.push(`<div class="ln-set">${this.btn('Replace', { type: 'replace-server', id }, { off: server.booting, title: 'Swap it for a fresh machine of the same size. Takes about 5 seconds.' })}
                        ${this.btn('Remove', { type: 'remove-server', id }, { off: b.servers.length < 2 })}</div>`);
                }
                if (id === 'lb' && b.lb) {
                    parts.push(`<div class="ln-set"><span>Strategy</span>${[['robin', 'Round robin'], ['least', 'Least busy']].map(([k, t]) =>
                        this.btn(t, { type: 'set-lb', strategy: k }, { cls: b.lb.strategy === k ? 'on' : '', off: b.lb.strategy === k })).join('')}</div>`);
                    parts.push(`<div class="ln-set"><span>Health checks</span>${[[true, 'On'], [false, 'Off']].map(([v, t]) =>
                        this.btn(t, { type: 'set-lb', health: v }, { cls: b.lb.health === v ? 'on' : '', off: b.lb.health === v })).join('')}</div>`);
                }
                if (id === 'cache' && b.cache) {
                    parts.push(`<div class="ln-set"><span>Keep answers for</span>${Object.entries(s.catalog.ttls).map(([k, v]) =>
                        this.btn(v.name, { type: 'set-ttl', ttl: k }, { cls: b.cache.ttl === k ? 'on' : '', off: b.cache.ttl === k })).join('')}</div>`);
                    parts.push(`<div class="ln-set">${this.btn('Purge now', { type: 'purge-cache' }, { off: b.cache.booting, title: 'Empty the cache. The database takes the full load while it refills.' })}
                        ${this.btn('Remove', { type: 'remove-cache' })}</div>`);
                }
                if (id === 'db' && b.db) {
                    parts.push(`<div class="ln-set"><span>Size</span>${sizes(s.catalog.db, b.db.size, k => ({ type: 'resize-db', size: k }), b.db.booting)}</div>`);
                }
            }
            if (PINGS_FOR[s.role]) {
                parts.push(`<div class="ln-set"><span>Tell ${this.playerName(1 - this.api.myIndex)}</span>${PINGS_FOR[s.role].map(k =>
                    this.btn(esc(s.pings[k]), { type: 'ping', target: id, msg: k }, { cls: 'ping' })).join('')}</div>`);
            }
            setHtml(this.q('.ln-pick'), parts.length ? `<h4>${esc(name)}</h4>${parts.join('')}` : '');
        },

        renderShop() {
            const { build: b, allow, catalog: c, role } = this.s;
            const afford = cost => b.bill + cost <= b.cap;
            const buy = (label, cost, text, data, off) => `<div class="ln-buy"><div><b>${label}</b><p>${text}</p></div>
                ${role === 'builder' ? this.btn(`$${cost}`, data, { cls: 'buy', off: off || !afford(cost), title: afford(cost) ? '' : 'Over budget' }) : `<span>$${cost}</span>`}</div>`;
            const full = b.servers.length >= c.maxServers;
            setHtml(this.q('.ln-shop'), `
                <h4>Monthly bill <span class="ln-bill">$${b.bill} of $${b.cap}</span></h4>
                <i class="ln-bar wide"><u style="width:${Math.min(100, (b.bill / b.cap) * 100)}%"></u></i>
                ${Object.entries(c.servers).map(([k, v]) => buy(`${v.name} server`, v.cost, `About ${v.capacity} requests/s`, { type: 'add-server', size: k }, full)).join('')}
                ${allow.lb && !b.lb ? buy('Load balancer', c.lbCost, 'One front door that shares out requests', { type: 'add-lb' }) : ''}
                ${allow.cache && !b.cache ? buy('Cache', c.cacheCost, 'Remembers recent database answers', { type: 'add-cache' }) : ''}
                <p class="ln-dim">${full ? 'You have the most servers allowed.' : 'New machines take about 5 seconds to start. Removing a part frees its cost.'}</p>`);
        },

        renderWatch() {
            const { watch: w, diagnosis: d, role } = this.s;
            const esc = this.api.esc;
            const box = this.q('.ln-stats');
            setHtml(box, `<h4>Live numbers</h4>
                <div class="ln-nums"><div><b data-n="ok"></b><span>answered</span></div><div><b data-n="lat"></b><span>typical wait</span></div><div><b data-n="lost"></b><span>failing each second</span></div></div>
                <div class="ln-spark"></div>
                <h4>Logs and messages</h4><div class="ln-logs" tabindex="0" aria-label="Logs"></div>`);
            const lost = Math.round(this.s.traffic * (1 - w.success / 100));
            const n = k => box.querySelector(`[data-n="${k}"]`);
            setText(n('ok'), `${w.success}%`); n('ok').className = w.success < 90 ? 'bad' : w.success < 97 ? 'warn' : 'ok';
            setText(n('lat'), `${w.latency} ms`); n('lat').className = w.latency > 600 ? 'bad' : w.latency > 250 ? 'warn' : 'ok';
            setText(n('lost'), lost); n('lost').className = lost > 5 ? 'bad' : 'ok';
            setHtml(box.querySelector('.ln-spark'), w.history.length > 1 ? this.chart(w.history, 60) : '<p class="ln-dim">The graph appears in a moment.</p>');
            const logs = box.querySelector('.ln-logs');
            if (setHtml(logs, w.logs.map(l => `<div class="${esc(l.level)}"><time>${l.t}s</time>${esc(l.text)}</div>`).join('')
                || '<div class="info">All quiet. For now.</div>')) logs.scrollTop = logs.scrollHeight;

            setHtml(this.q('.ln-diag'), d.solved
                ? `<h4>✅ Root cause found</h4><p>${esc(d.why)}</p><p class="ln-dim">Budget raised by $${d.bonus} a month.</p>`
                : `<h4>Root cause <span class="ln-bill">+$${d.bonus} budget</span></h4><p>${esc(d.question)}</p>
                    ${d.options.map((o, i) => this.btn(esc(o), { type: 'diagnose', i }, { cls: `wide ${d.wrong && d.wrong.i === i ? 'wrong' : ''}`, off: d.wait > 0 || role !== 'detective' })).join('')}
                    ${d.wrong ? `<p class="ln-why">${esc(d.wrong.why)}${d.wait > 0 ? ' Look again before your next guess.' : ''}</p>` : ''}`);
        },

        renderHelp() {
            const s = this.s;
            setHtml(this.q('.ln-help'), `${s.hints.map(h => `<p>💡 ${this.api.esc(h)}</p>`).join('')}
                ${this.api.isPlayer && s.hintsLeft ? this.btn(`Ask Mira for a hint (${s.hintsLeft} left)`, { type: 'hint' }, { cls: 'quiet' }) : ''}`);
        },

        renderPing() {
            const p = this.s.ping;
            if (!p || p.id === this.pingSeen) return;
            this.pingSeen = p.id;
            const el = this.q('.ln-bubble-ping'), node = this.q(`[data-id="${CSS.escape(p.target)}"]`);
            if (!node) return;
            const map = this.q('.ln-map').getBoundingClientRect(), r = node.getBoundingClientRect();
            el.textContent = `${this.game.players[p.by]?.nickname || 'Player'}: ${this.s.pings[p.msg]}`;
            el.classList.remove('hidden');
            const half = el.offsetWidth / 2 + 4;
            el.style.left = `${Math.max(half, Math.min(map.width - half, r.left - map.left + r.width / 2))}px`;
            el.style.top = `${Math.max(el.offsetHeight + 4, r.top - map.top + 4)}px`;
            this.api.sound('tick');
            clearTimeout(this.pingTimer);
            this.pingTimer = setTimeout(() => el.classList.add('hidden'), PING_SHOW_MS);
        },

        /* ── Moving requests ── */
        draw(dt) {
            const c = this.canvas, s = this.s;
            if (!c || !s || s.stage !== 'incident') return;
            const map = c.parentElement.getBoundingClientRect();
            if (!map.width) return;
            const dpr = window.devicePixelRatio || 1;
            const w = Math.round(map.width * dpr), h = Math.round(map.height * dpr);
            if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
            const g = c.getContext('2d');
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            g.clearRect(0, 0, map.width, map.height);

            const at = {};
            this.root.querySelectorAll('.ln-node').forEach(n => {
                const r = n.getBoundingClientRect();
                at[n.dataset.id] = [r.left - map.left + r.width / 2, r.top - map.top + r.height / 2];
            });
            const src = s.build || s.watch;
            const web = src.servers.map(x => x.id).filter(id => at[id]);
            if (!at.users || !web.length) return;

            g.strokeStyle = 'rgba(150,170,255,.2)';
            g.lineWidth = 1.5;
            const line = (a, b) => { if (at[a] && at[b]) { g.beginPath(); g.moveTo(...at[a]); g.lineTo(...at[b]); g.stroke(); } };
            const front = at.lb ? 'lb' : 'users';
            if (at.lb) line('users', 'lb');
            const back = at.cache ? 'cache' : at.db ? 'db' : null;
            web.forEach(id => { line(front, id); if (back) line(id, back); });
            if (at.cache) line('cache', 'db');
            if (calm()) return;

            const moving = !s.paused;
            if (moving) {
                this.spawn += dt * Math.max(2, Math.min(26, s.traffic / 10));
                while (this.spawn >= 1) { this.spawn--; this.dots.push(this.newDot(web, at)); }
            }
            this.dots = this.dots.filter(d => {
                const a = at[d.path[d.leg]], b = at[d.path[d.leg + 1]];
                if (!a || !b) return false;
                const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
                if (moving) d.p += (dt * 190) / len;
                if (d.p >= 1) {
                    d.leg++; d.p = 0;
                    if (d.leg >= d.path.length - 1) return false;
                    return true;
                }
                const lastLeg = d.leg === d.path.length - 2;
                g.fillStyle = d.fails && lastLeg && d.p > 0.35 ? '#ff5b52' : d.known ? '#2fe39a' : '#8fb4ff';
                g.beginPath();
                g.arc(a[0] + (b[0] - a[0]) * d.p, a[1] + (b[1] - a[1]) * d.p + d.off, d.fails && lastLeg ? 3.4 : 2.6, 0, 7);
                g.fill();
                return true;
            });
        },

        // The Builder only sees requests arrive: where they pile up or fail is
        // the Detective's knowledge
        newDot(web, at) {
            const w = this.s.watch;
            const dot = { leg: 0, p: 0, off: (Math.random() - 0.5) * 8, known: !!w, fails: false };
            const front = at.lb ? ['users', 'lb'] : ['users'];
            if (!w) { dot.path = at.lb ? front : ['users', web[0]]; return dot; }
            let pick = Math.random() * 100, server = w.servers[0];
            for (const x of w.servers) { if (pick < x.share) { server = x; break; } pick -= x.share; }
            dot.path = [...front, server.id];
            if (server.status === 'down' || (server.rps && Math.random() < server.failed / server.rps)) { dot.fails = true; return dot; }
            if (w.cache) { dot.path.push('cache'); if (Math.random() * 100 < w.cache.hit) return dot; }
            if (w.db) { dot.path.push('db'); dot.fails = w.db.status === 'down' || (w.db.rps > 0 && Math.random() < w.db.failed / w.db.rps); }
            return dot;
        },

        // Requests asked for (line) against requests answered well (area)
        chart(history, height) {
            const max = Math.max(10, ...history.map(p => p.asked)) * 1.1;
            const n = history.length - 1 || 1;
            const pts = k => history.map((p, i) => `${((i / n) * 300).toFixed(1)},${(height - (p[k] / max) * height).toFixed(1)}`).join(' ');
            return `<svg viewBox="0 0 300 ${height}" preserveAspectRatio="none" role="img" aria-label="Requests asked for and requests answered over time">
                <polygon class="lost" points="0,${height} ${pts('asked')} 300,${height}"/>
                <polygon class="good" points="0,${height} ${pts('good')} 300,${height}"/>
                <polyline points="${pts('asked')}" vector-effect="non-scaling-stroke"/></svg>
                <div class="ln-legend"><span class="good">Answered well</span><span class="lost">Failed or out of date</span></div>`;
        },

        /* ── Debrief ── */
        renderDebrief() {
            const s = this.s, r = s.result, esc = this.api.esc;
            const end = s.history.length ? s.history[s.history.length - 1].t : 1;
            const marks = s.marks.slice(0, 14);
            setHtml(this.root, `${this.header()}
                <div class="ln-result ${r.survived ? 'won' : 'lost'}">
                    <h3>${r.survived ? 'You kept Hummingbird online!' : 'The app went down. It happens to everyone.'}</h3>
                    <p>${r.success}% of requests answered well. Final bill: $${r.bill} a month.</p>
                    ${r.stars.length ? `<ul>${r.stars.map(x => `<li class="${x.got ? 'got' : ''}">${x.got ? '★' : '☆'} ${esc(x.name)}</li>`).join('')}</ul>` : ''}
                </div>
                <h4 class="ln-sub">What happened</h4>
                <div class="ln-timeline">${this.chart(s.history, 90)}
                    ${marks.map((m, i) => `<span class="ln-mark ${esc(m.kind)}" style="left:${Math.min(98, (m.t / end) * 100)}%">${i + 1}</span>`).join('')}</div>
                <ol class="ln-marks">${marks.map(m => `<li class="${esc(m.kind)}"><time>${m.t}s</time> ${esc(m.text)}</li>`).join('') || '<li>No changes were made.</li>'}</ol>
                <h4 class="ln-sub">The root cause</h4><p>${esc(s.cause)}</p>
                ${s.review ? `<h4 class="ln-sub">What your choices did</h4>${s.review.map(x => `<p class="ln-point">${x.good ? '✅' : '⚠️'} ${esc(x.text)}</p>`).join('')}` : ''}
                ${s.realWorld ? `<div class="ln-card"><h4>🌍 In real companies</h4><p>${esc(s.realWorld)}</p></div>` : ''}
                ${s.hints.length ? `<h4 class="ln-sub">Try this next time</h4>${s.hints.map(h => `<p class="ln-point">💡 ${esc(h)}</p>`).join('')}` : ''}
                <div class="ln-actions">${this.readyRow(r.survived ? 'Next: interview questions' : 'Try again')}
                    ${s.canSkip && this.api.isPlayer ? this.btn('Move on without winning', { type: 'skip' }, { cls: 'quiet' }) : ''}</div>`);
        },

        /* ── Quiz ── */
        renderQuiz() {
            const s = this.s, esc = this.api.esc, me = this.api.myIndex;
            const all = s.quiz.every(q => q.done);
            const card = (q, i) => `<div class="ln-card ${i === me ? 'mine' : ''}">
                <h4>${i === me ? 'Your question' : `${this.playerName(i)}'s question`}</h4><p>${esc(q.q)}</p>
                ${q.options.map((o, k) => {
                    const cls = q.done ? (k === q.answer ? 'right' : k === q.picked ? 'wrong' : '') : '';
                    return this.btn(`${cls === 'right' ? '✓ ' : cls === 'wrong' ? '✗ ' : ''}${esc(o)}`, { type: 'answer', i: k }, { cls: `wide ${cls}`, off: q.done || i !== me });
                }).join('')}
                ${q.done ? `<p class="ln-why">${esc(q.why)}</p>` : ''}</div>`;
            setHtml(this.root, `${this.header()}
                <p class="ln-goal">One interview question each. Talk it through together before you answer.</p>
                <div class="ln-cols">${s.quiz.map(card).join('')}</div>
                <div class="ln-actions">${all
                    ? this.readyRow(s.last ? 'See how we did' : 'Next chapter')
                    : `<p class="ln-note">${me !== -1 && s.quiz[me].done ? `Waiting for ${this.playerName(1 - me)} to answer…` : 'Both answers are needed to go on.'}</p>`}
                    ${!s.last ? `<span class="ln-note">Next: ${esc(s.nextTitle)}. You swap roles!</span>` : ''}</div>`);
        },

        /* ── The end ── */
        renderFinale() {
            const r = this.game.result || {}, esc = this.api.esc;
            const report = r.report || [];
            const first = this.stageKey !== 'over';
            if (first) { this.stageKey = 'over'; this.canvas = null; this.root._html = null; }
            const left = Number.isInteger(r.left);
            setHtml(this.root, `<div class="ln-result ${left ? 'lost' : 'won'}">
                    <h3>${left ? `${this.playerName(r.left)} left the game` : 'Hummingbird is still flying, thanks to you two.'}</h3>
                    <p>${left ? 'You can start again at the chapter you reached, from the game lobby.' : 'You now know scaling, load balancing and caching. More chapters are on the way.'}</p></div>
                ${report.map(c => `<div class="ln-report"><div><b>${c.chapter}. ${esc(c.title)}</b><span>${esc(c.concept)}</span></div>
                    <div><b aria-label="${c.stars} of 3 stars">${'★'.repeat(c.stars)}${'☆'.repeat(3 - c.stars)}</b><span>${c.right} of 2 questions right</span></div></div>`).join('')}`);
            if (first && !left) this.api.sound('win');
        }
    };

    window.MusicJamGames.register('launch-night', view);
})();
