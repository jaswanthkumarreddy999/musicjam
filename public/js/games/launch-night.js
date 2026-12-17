// ── Launch Night: client view ────────────────────────────────────
// Co-op system design story. The server runs the simulation and sends each
// player only what their role may know: the Builder gets `state.build`, the
// Detective gets `state.watch`, spectators get both. This file draws the
// stages (story, incident, debrief, quiz, finale) and sends button presses.
// Pictures are in launch-night-art.js, prices and cards in launch-night-data.js.

(function () {
    const D = window.LaunchNightData, Art = window.LaunchNightArt;
    const CAST = {
        Dev: 'founder', Mira: 'your mentor', Nova: 'singer', Rex: 'boss of Magpie, the rival', Packet: 'office cat'
    };
    const ROLES = {
        builder: {
            name: 'Builder', icon: '🛠️',
            can: 'You buy, change and repair parts of the system, within the monthly budget.',
            cannot: 'You cannot see load, errors or logs. Ask the Detective what is wrong.'
        },
        detective: {
            name: 'Detective', icon: '🔍',
            can: 'You see every graph, log and complaint, and you hold the boosts.',
            cannot: 'You cannot change anything. Tell the Builder what to fix.'
        },
        spectator: { name: 'Watching', icon: '👀', can: 'You can see what both players see.', cannot: '' }
    };
    const PINGS_FOR = { builder: ['change', 'look', 'money'], detective: ['over', 'idle', 'broken', 'good'] };
    const ABOUT = {
        server: 'Answers requests. Small: 50 a second, Medium: 110, Large: 200.',
        db: 'Remembers accounts, playlists and plays. The hardest part to grow.',
        dep: 'Another team\'s service that guesses what you want to hear next.',
        pay: 'Talks to the bank when somebody buys a ticket.',
        sync: 'The cable that keeps Europe and Asia in agreement.',
        workers: 'Do the slow jobs from the queue, one after another.'
    };
    const PING_SHOW_MS = 6000;
    const TALK_SHOW_MS = 9000;
    const SAVE_KEY = 'musicjam-launch-night';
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
    const partInfo = id => D.parts[id] || D.fixtures[id] || { name: id, icon: '🖥️' };
    const starRow = n => '★'.repeat(n) + '☆'.repeat(3 - n);

    /* ── Progress, kept on this device: best stars per chapter ── */
    const progress = {
        read() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } },
        save(chapter, stars) {
            const all = this.read();
            all[chapter] = Math.max(all[chapter] || 0, stars);
            try { localStorage.setItem(SAVE_KEY, JSON.stringify(all)); } catch {}
        },
        // The first chapter that has not been won yet
        next() { const all = this.read(); let i = 0; while (all[i] && i < 10) i++; return i; }
    };

    /* ── How to play and the notebook open in their own window ── */
    function openSheet(title, html) {
        const sheet = document.createElement('dialog');
        sheet.className = 'ln-sheet';
        sheet.setAttribute('aria-label', title);
        sheet.innerHTML = `<header><h2>${title}</h2><button class="ln-btn" data-shut>Close</button></header><div class="ln-sheet-body">${html}</div>`;
        sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('[data-shut]')) sheet.close(); });
        sheet.addEventListener('close', () => sheet.remove());
        document.body.append(sheet);
        sheet.showModal();
    }

    const said = (who, role, words) => `<div class="ln-say ${role}"><b>${who}</b>${words}</div>`;
    const howToPlay = () => openSheet('How to play', `
        <p class="ln-lead">You run a tiny music app together while the whole world signs up. <b>One of you can see the problem. The other can fix it.</b> Talk!</p>
        <div class="ln-how">
            <div class="ln-card"><h4>🔍 The Detective</h4><p>Sees how busy everything is, the logs, and what listeners complain about. Finds the root cause and uses boosts. Cannot change anything.</p></div>
            <div class="ln-card"><h4>🛠️ The Builder</h4><p>Has the shop and all the switches. Buys servers, turns things on, repairs. Cannot see whether it helped.</p></div>
        </div>
        <p>You swap roles after every chapter.</p>
        <h3>A shift, step by step</h3>
        <ol class="ln-steps">
            <li><b>Look.</b> The Detective taps the part that is red and reads it out loud.</li>
            <li><b>Fix.</b> The Builder taps a part to change it, or buys something in the shop.</li>
            <li><b>Look again.</b> The Detective says whether it helped.</li>
            <li><b>Find the root cause.</b> The right answer gives the Builder more money.</li>
            <li><b>Last until the clock runs out.</b> If happiness reaches 0, the app goes down and you try again.</li>
        </ol>
        <h3>It sounds like this</h3>
        <div class="ln-chat">${said('Detective', 'detective', 'web-1 is at 140% and the other two are at 20%!')}${said('Builder', 'builder', 'So the work is not shared. I will buy a load balancer.')}${said('Detective', 'detective', 'Better! All three are at 60% now.')}</div>
        <p class="ln-dim">Sit next to each other, call each other, or use the room chat. Without a call, the quick messages under the map do the job.</p>
        <h3>Reading the map</h3>
        <ul class="ln-legend2">
            <li><i style="background:#2fe39a"></i> A request on its way</li><li><i style="background:#ff5b52"></i> A request that failed</li>
            <li><i style="background:#c77dff"></i> A bot</li><li><i class="bar ok"></i> Fine</li><li><i class="bar warn"></i> Nearly full</li><li><i class="bar bad"></i> Over 100%: people are turned away</li>
        </ul>
        <h3>Extra excitement</h3>
        <div class="ln-how">
            <div class="ln-card"><h4>📟 Pager alerts</h4><p>A surprise problem. Only the Detective can read it, only the Builder has the buttons. Fix it in time to earn a boost.</p></div>
            <div class="ln-card"><h4>🎁 Boosts</h4>${Object.values(D.boosts).map(b => `<p>${b.icon} <b>${b.name}:</b> ${b.text}</p>`).join('')}</div>
            <div class="ln-card"><h4>🔥 Streak</h4><p>Every 10 healthy seconds raise your streak, up to 5 times the points. Errors end it.</p></div>
            <div class="ln-card"><h4>⭐ Stars</h4><p>One for surviving, one for answering enough requests well, one for a small bill.</p></div>
        </div>
        <p>Stuck? Press <b>Ask Mira for a hint</b>. In learning pace you can also pause and think together.</p>`);

    const chapterNames = () => {
        const def = window.gamesHub && window.gamesHub.def('launch-night');
        const list = def ? def.settings.find(s => s.key === 'chapter').options : [];
        return Object.fromEntries(list.map(o => [o.value, o.label]));
    };
    const card = ([name, words]) => `<div class="ln-card ln-concept"><h4>${name}</h4><p>${words}</p></div>`;
    function notebook() {
        const won = progress.read(), names = chapterNames();
        const ids = Object.keys(D.cards);
        const have = ids.filter(i => won[i]).reduce((n, i) => n + D.cards[i].length, 0);
        const all = ids.reduce((n, i) => n + D.cards[i].length, 0);
        openSheet('System design notebook', `
            <p class="ln-lead">${have} of ${all} cards collected. Win a chapter to collect its cards.</p>
            ${ids.map(i => `<section><h3>${i === '0' ? 'Training' : names[i] || `Chapter ${i}`} ${won[i] && i !== '0' ? `<span class="ln-stars">${starRow(won[i])}</span>` : ''}</h3>
                ${won[i] ? `<div class="ln-how">${D.cards[i].map(card).join('')}</div>`
                    : `<p class="ln-dim">🔒 ${D.cards[i].length} cards: ${D.cards[i].map(c => c[0]).join(', ')}</p>`}</section>`).join('')}
            <section><h3>How to answer a system design question</h3>
                <ol class="ln-steps">
                    <li><b>Ask.</b> Who uses it? What must it do? What matters most: speed, correctness or cost?</li>
                    <li><b>Estimate.</b> Users a day, requests a second, how much to store. Rough numbers are fine.</li>
                    <li><b>Draw the simple version.</b> Client, server, database. Name the data and the main requests.</li>
                    <li><b>Find what breaks first.</b> Then fix that: more servers, a cache, a queue, copies, shards.</li>
                    <li><b>Say the price.</b> Every fix costs something: money, old data, slower saves, more to look after.</li>
                </ol></section>`);
    }

    const view = {
        seatLabels: ['Builder first', 'Detective first'],
        extras: [{ label: '❓ How to play', open: howToPlay }, { label: '📓 Notebook', open: notebook }],
        // New games start at the first chapter this person has not won
        openSettings: () => ({ chapter: progress.next() }),

        mount(el, api) {
            this.el = el;
            this.api = api;
            this.stageKey = null;
            this.selected = null;
            this.dots = [];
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
            clearTimeout(this.talkTimer);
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
                setHtml(this.root, `<div class="ln-wait"><div class="ln-wait-cat">${Art.person('Packet')}</div>Packet is waking up the servers…</div>`);
                return;
            }

            const key = `${s.run}:${s.stage}`;
            const entering = this.stageKey !== key;
            if (entering) {
                const first = this.stageKey === null;
                this.stageKey = key;
                this.canvas = null;
                this.root._html = null;
                this.line = 0;
                clearTimeout(this.talkTimer);
                this.root.classList.toggle('ln-shift', s.stage === 'incident');
                this.root.classList.remove('ln-danger');
                if (s.stage === 'incident') this.mountIncident();
                if (s.stage === 'debrief') {
                    if (s.result.survived && api.isPlayer) progress.save(s.chapter.id, Math.max(1, s.result.stars.filter(x => x.got).length));
                    if (!first) api.sound(s.result.survived ? 'win' : 'lose');
                }
                if (!first && s.stage === 'incident') api.sound('go');
            }
            this.renderStage();
            if (entering) this.el.closest('.games-body')?.scrollTo({ top: 0 });
        },

        renderStage() {
            const { stage } = this.s;
            if (stage === 'story') this.renderStory();
            else if (stage === 'incident') this.renderIncident();
            else if (stage === 'debrief') this.renderDebrief();
            else if (stage === 'quiz') this.renderQuiz();
        },

        onClick(e) {
            const b = e.target.closest('button');
            if (!b || b.disabled) return;
            if (b.dataset.node) {
                this.selected = b.dataset.node;
                this.renderIncident();
            } else if (b.dataset.send) {
                this.api.send(JSON.parse(b.dataset.send));
            } else if (b.dataset.line) {
                this.line = b.dataset.line === 'end' ? Infinity : this.line + 1;
                this.api.sound('tick');
                this.renderStage();
                if (this.line === Infinity) this.root.querySelector('.ln-brief, .ln-result')?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
            } else if (b.dataset.open) {
                this.extras[Number(b.dataset.open)].open();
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
        // The person who has a role this chapter
        roleName(role) { return this.playerName(this.s.roles.indexOf(role)); },

        header(extra = '') {
            const { chapter, role } = this.s;
            const r = ROLES[role];
            return `<div class="ln-head">
                <div><span class="ln-chapter">${chapter.id ? `Chapter ${chapter.id} of ${chapter.total}` : 'Training'}</span>
                    <h2>${this.api.esc(chapter.title)}</h2></div>
                <span class="ln-role ${role}">${r.icon} ${r.name}</span>
                <button class="ln-btn quiet" data-open="0" aria-label="How to play" title="How to play">❓</button>
                <button class="ln-btn quiet" data-open="1" aria-label="Notebook" title="Notebook">📓</button>${extra}
            </div>`;
        },

        readyRow(label) {
            const s = this.s, me = this.api.myIndex;
            if (me === -1) return '<p class="ln-note">Waiting for the players…</p>';
            if (s.ready[me]) return `<p class="ln-note">Waiting for ${this.playerName(1 - me)}…</p>`;
            const other = s.ready[1 - me] ? `<span class="ln-note">${this.playerName(1 - me)} is ready</span>` : '';
            return this.btn(label, { type: 'ready' }, { cls: 'main' }) + other;
        },

        /* ── Cutscenes: one line at a time, at each player's own speed ── */
        cutscene(lines, endLabel) {
            const esc = this.api.esc;
            const at = Math.min(this.line, lines.length - 1), now = lines[at];
            const last = at === lines.length - 1;
            // Everyone who has spoken so far stands on stage, the speaker in front
            const cast = [...new Set(lines.slice(0, at + 1).map(l => l.who))].slice(-3);
            const mood = who => lines.slice(0, at + 1).filter(l => l.who === who).pop().mood;
            return `<div class="ln-scene">
                ${Art.scene(this.s.chapter.scene)}
                <div class="ln-cast">${cast.map(who => `<div class="ln-actor ${who === now.who ? 'speaking' : ''}">${Art.person(who, mood(who))}</div>`).join('')}</div>
                <div class="ln-dialog"><div class="ln-words"><b>${esc(now.who)}<span>${esc(CAST[now.who] || '')}</span></b><p>${esc(now.text)}</p></div>
                    <div class="ln-dialog-row"><span>${at + 1} / ${lines.length}</span>
                        ${this.line === Infinity ? '' : last ? `<button class="ln-btn next" data-line="end">${endLabel}</button>`
                            : '<button class="ln-btn quiet" data-line="end">Skip</button><button class="ln-btn next" data-line="1">Next ▸</button>'}</div></div>
            </div>`;
        },

        /* ── Story ── */
        renderStory() {
            const s = this.s, esc = this.api.esc;
            const scene = this.cutscene(s.story, 'To work ▸');
            if (this.line !== Infinity && !(this.api.isPlayer && s.ready[this.api.myIndex])) {
                setHtml(this.root, this.header() + scene);
                return;
            }
            const roleCard = i => {
                const r = ROLES[s.roles[i]], mine = i === this.api.myIndex;
                return `<div class="ln-card ${mine ? 'mine' : ''}">
                    <h4>${r.icon} ${this.playerName(i)}${mine ? ' (you)' : ''}: ${r.name}</h4>
                    <p>${r.can}</p><p class="ln-dim">${r.cannot}</p></div>`;
            };
            const c = s.choice;
            const choice = !c ? '' : `<div class="ln-choice"><h4>Decide together: ${esc(c.q)}</h4>
                <div class="ln-cols">${c.options.map((o, i) => this.btn(`${esc(o.text)}<small>${esc(o.perk)}</small>`, { type: 'choice', i },
                    { cls: `pick ${c.picked && c.picked.i === i ? 'on' : ''}`, off: !!c.picked || !this.api.isPlayer })).join('')}</div>
                ${c.picked ? `<p class="ln-why">${this.playerName(c.picked.by)} decided. ${esc(c.picked.reply)}</p>` : ''}</div>`;
            setHtml(this.root, `${this.header()}${scene}
                <div class="ln-brief">
                    <p class="ln-goal"><b>Tonight:</b> ${esc(s.chapter.goal)}</p>
                    <div class="ln-cols">${roleCard(0)}${roleCard(1)}</div>
                    ${s.toolbox.length ? `<h4 class="ln-sub">New today: ${esc(s.chapter.concept)}</h4>
                        <div class="ln-cols">${s.toolbox.map(t => `<div class="ln-card"><h4>${esc(t.name)}</h4><p>${esc(t.text)}</p></div>`).join('')}</div>` : ''}
                    ${choice}
                    <div class="ln-actions">${this.readyRow('Start the shift')}</div>
                </div>`);
        },

        /* ── Incident ── */
        mountIncident() {
            const s = this.s;
            this.selected = null;
            this.dots = [];
            this.spawn = 0;
            this.pingSeen = s.ping ? s.ping.id : 0;
            this.talkSeen = s.talk ? s.talk.id : -1;
            this.pageSeen = s.page ? s.page.n : 0;
            this.noteSeen = s.pageNote ? s.pageNote.n : 0;
            this.comboSeen = s.combo;
            this.coachSeen = -1;
            this.root.innerHTML = `
                <div class="ln-top"></div>
                <div class="ln-coach hidden" role="status"></div>
                <div class="ln-meters">
                    <div class="ln-meter"><span>Listener happiness</span><b class="ln-happy-n"></b><i><u class="ln-happy"></u></i></div>
                    <div class="ln-meter ln-clock"><span>Time left</span><b class="ln-time-n"></b><i><u class="ln-time"></u></i></div>
                    <div class="ln-score"><b class="ln-points"></b><span class="ln-combo"></span></div>
                </div>
                <div class="ln-page hidden" role="alert"></div>
                <div class="ln-map"><canvas aria-hidden="true"></canvas><div class="ln-nodes"></div>
                    <div class="ln-bubble-ping hidden" role="status"></div><div class="ln-paused hidden">Paused. Talk it over!</div></div>
                <div class="ln-radio hidden" role="status"></div>
                <div class="ln-pick"></div>
                <div class="ln-panels"></div>
                <div class="ln-help"></div>`;
            this.q = c => this.root.querySelector(c);
            this.canvas = this.q('canvas');
        },

        renderIncident() {
            const s = this.s, q = this.q;
            const left = Math.max(0, s.chapter.duration - s.t);
            setHtml(q('.ln-top'), this.header(s.canPause && this.api.isPlayer
                ? this.btn(s.paused ? '▶<span class="ln-pause-word"> Resume</span>' : '❚❚<span class="ln-pause-word"> Pause</span>', { type: 'pause' }, { title: s.paused ? 'Resume' : 'Pause and talk' }) : ''));
            setText(q('.ln-happy-n'), `${s.happiness}%`);
            q('.ln-happy').style.width = `${s.happiness}%`;
            q('.ln-happy').className = `ln-happy ${s.happiness < 35 ? 'bad' : s.happiness < 65 ? 'warn' : 'ok'}`;
            q('.ln-clock').classList.toggle('hidden', s.chapter.safe);
            setText(q('.ln-time-n'), `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
            q('.ln-time').style.width = `${(s.t / s.chapter.duration) * 100}%`;
            q('.ln-paused').classList.toggle('hidden', !s.paused);
            this.root.classList.toggle('ln-danger', s.happiness < 35);

            setText(q('.ln-points'), s.points.toLocaleString('en'));
            const combo = q('.ln-combo');
            setText(combo, s.combo > 1 ? `🔥 ×${s.combo} streak` : 'points');
            combo.className = `ln-combo ${s.combo > 1 ? 'hot' : ''}`;
            if (s.combo > this.comboSeen) { this.api.sound('tick'); combo.classList.add('pop'); }
            this.comboSeen = s.combo;

            this.renderCoach();
            this.renderPage();
            this.renderNodes();
            this.renderPick();
            setHtml(q('.ln-panels'), (s.build ? '<section class="ln-panel ln-shop"></section>' : '')
                + (s.watch ? '<section class="ln-panel ln-stats"></section><div class="ln-side"><section class="ln-panel ln-boosts"></section><section class="ln-panel ln-diag"></section></div>' : ''));
            if (s.build) this.renderShop();
            if (s.watch) this.renderWatch();
            this.renderHelp();
            this.renderRadio();
            this.renderPing();
            this.renderLook();
        },

        // Training: what to do now, and who does it
        renderCoach() {
            const c = this.s.coach, el = this.q('.ln-coach');
            el.classList.toggle('hidden', !c);
            if (!c) return;
            const mine = c.done || c.for === 'both' || c.for === this.s.role || this.s.role === 'spectator';
            const who = c.done ? 'Well done' : c.for === 'both' ? 'Both of you' : mine && this.s.role !== 'spectator' ? 'Your turn' : `${this.roleName(c.for)}'s turn`;
            setHtml(el, `<div class="ln-coach-face">${Art.person('Mira', 'happy')}</div>
                <div><b>${who} <span>${Math.min(c.i + 1, c.total)} / ${c.total}</span></b><p>${this.api.esc(mine ? c.text : c.wait || c.text)}</p></div>`);
            el.classList.toggle('mine', mine);
            if (this.coachSeen !== c.i) {
                if (this.coachSeen !== -1) this.api.sound('power');
                this.coachSeen = c.i;
            }
        },

        // Put a ring around whatever the current training step is about
        renderLook() {
            const c = this.s.coach;
            const want = !c || c.done ? null : { shop: '.ln-shop', diag: '.ln-diag', page: '.ln-page', boosts: '.ln-boosts' }[c.look] || `[data-id="${c.look}"]`;
            const target = want && this.q(want);
            this.root.querySelectorAll('.ln-look').forEach(el => { if (el !== target) el.classList.remove('ln-look'); });
            if (!target) return;
            target.classList.add('ln-look');
            const mine = c.for === 'both' || c.for === this.s.role;
            if (mine && this.lookSeen !== c.i) target.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
            this.lookSeen = c.i;
        },

        // Pager alert: the Detective reads, the Builder presses
        renderPage() {
            const { page: p, pageNote: note, role } = this.s;
            const el = this.q('.ln-page'), esc = this.api.esc;
            el.classList.toggle('hidden', !p && !note);
            el.classList.toggle('done', !p && !!note);
            el.classList.toggle('missed', !p && !!note && !note.fixed);
            if (p) {
                setHtml(el, `<div class="ln-page-head"><b>📟 Pager alert</b><span class="ln-page-left"></span></div>
                    ${p.alert ? `<p class="ln-page-text">${esc(p.alert)}</p>` : ''}
                    ${role === 'detective' ? `<p class="ln-dim">Read it out loud. ${this.roleName('builder')} has the buttons.</p>` : ''}
                    ${p.options ? `${role === 'builder' ? `<p class="ln-page-text">${this.roleName('detective')} can read the alert. Ask what it says, then pick the fix:</p>` : ''}
                        <div class="ln-fixes">${p.options.map((o, i) => this.btn(esc(o), { type: 'fix', n: p.n, i }, { cls: p.tried.includes(i) ? 'wrong' : '', off: p.tried.includes(i) || role !== 'builder' })).join('')}</div>` : ''}
                    <i class="ln-bar wide"><u></u></i>`);
                setText(el.querySelector('.ln-page-left'), p.left === null ? 'No rush' : `${p.left} s`);
                el.querySelector('.ln-bar u').style.width = p.left === null ? '100%' : `${(p.left / p.time) * 100}%`;
                if (p.n !== this.pageSeen) { this.pageSeen = p.n; this.api.sound('hit'); }
            } else if (note) {
                setHtml(el, `<b>${note.fixed ? '✅ Fixed! You earned a boost' : '⏰ Too late'}: ${esc(note.fix)}</b><p>${esc(note.why)}</p>`);
                if (note.n !== this.noteSeen) { this.noteSeen = note.n; this.api.sound(note.fixed ? 'power' : 'miss'); }
            }
        },

        // Merge what this person may know about each part into columns
        nodes() {
            const { build, watch, traffic } = this.s;
            const src = build || watch;
            const servers = src.servers.map((n, i) => {
                const b = build && build.servers[i], w = watch && watch.servers[i];
                const node = { id: n.id, icon: '🖥️', name: n.id, size: b && D.servers[b.size].name, busy: b ? b.booting : w.status === 'starting' };
                if (w) {
                    const resting = w.status === 'sick' && w.share === 0; // health checks stopped using it
                    node.load = w.status === 'starting' || w.status === 'down' ? 0 : w.load;
                    node.stat = { starting: 'Starting', down: 'Down', sick: resting ? 'Slow, not used' : `Slow, ${loadText(w.load)}`, up: loadText(w.load) }[w.status];
                    node.state = w.status === 'starting' ? '' : w.status === 'down' ? 'bad' : resting ? 'warn' : loadClass(w.load);
                }
                return node;
            });
            const part = id => {
                if (id === 'workers' ? !src.parts.queue : !src.parts[id]) return null;
                const b = build && build.parts[id], w = watch && watch.parts[id];
                const node = { id, ...partInfo(id), busy: b && b.booting, stat: w && w.text, state: w && w.state, load: w && w.load, loads: w && w.loads };
                if (id === 'db' && b) node.size = `${D.db[b.size].name}${b.shards > 1 ? `, ${b.shards} shards` : ''}${b.replicas ? ` + ${b.replicas} ${b.replicas > 1 ? 'copies' : 'copy'}` : ''}`;
                if (id === 'workers' && build) node.size = `${build.parts.queue.workers} working`;
                return node;
            };
            const group = ids => ids.map(part).filter(Boolean);
            return [
                [{ id: 'users', icon: '📱', name: 'Listeners', users: true, stat: `${traffic} requests/s` }],
                group(['limiter', 'cdn']), group(['lb']), servers,
                group(['cache', 'queue', 'dep', 'pay']), group(['db', 'workers', 'sync'])
            ].filter(col => col.length);
        },

        renderNodes() {
            const esc = this.api.esc;
            const cols = this.nodes(), flat = cols.flat();
            if (!flat.some(n => n.id === this.selected)) this.selected = flat.find(n => n.id.startsWith('web-')).id;

            const box = this.q('.ln-nodes');
            setHtml(box, cols.map(col => `<div class="ln-col">${col.map(n => {
                const inner = `<span class="ln-ico" aria-hidden="true">${n.icon}</span><span class="ln-nname">${esc(n.name)}</span>
                    ${n.size ? `<span class="ln-nsize">${esc(n.size)}</span>` : ''}
                    ${n.stat !== undefined && n.stat !== null ? '<span class="ln-nstat"></span>' : ''}
                    ${n.loads ? `<i class="ln-shards">${n.loads.map(() => '<u></u>').join('')}</i>` : Number.isFinite(n.load) ? '<i class="ln-bar"><u></u></i>' : ''}`;
                return n.users
                    ? `<div class="ln-node users" data-id="users">${inner}</div>`
                    : `<button class="ln-node" data-id="${esc(n.id)}" data-node="${esc(n.id)}">${inner}</button>`;
            }).join('')}</div>`).join(''));

            flat.forEach(n => {
                const el = box.querySelector(`[data-id="${CSS.escape(n.id)}"]`);
                setText(el.querySelector('.ln-nstat'), n.stat);
                const bar = el.querySelector('.ln-bar u');
                if (bar) bar.style.width = `${Math.min(100, n.load)}%`;
                el.querySelectorAll('.ln-shards u').forEach((u, i) => {
                    u.style.height = `${Math.max(8, Math.min(100, n.loads[i]))}%`;
                    u.className = loadClass(n.loads[i]);
                });
                const look = el.classList.contains('ln-look') ? 'ln-look' : '';
                el.className = `ln-node ${n.users ? 'users' : ''} ${n.state || ''} ${n.busy ? 'busy' : ''} ${n.id === this.selected && !n.users ? 'picked' : ''} ${look}`;
            });
        },

        // What the selected part is, its switches, and quick messages about it
        renderPick() {
            const s = this.s, id = this.selected, esc = this.api.esc;
            const b = s.build, rows = [];
            const isServer = id.startsWith('web-');
            const info = isServer ? { name: id, text: ABOUT.server } : { text: ABOUT[id], ...partInfo(id) };

            if (b && s.role === 'builder') {
                const afford = cost => cost <= 0 || b.bill + cost <= b.cap;
                const row = (label, html) => rows.push(`<div class="ln-set">${label ? `<span>${label}</span>` : ''}${html}</div>`);
                const sizes = (table, now, times, make, busy) => Object.entries(table).map(([k, v]) => {
                    const diff = (v.cost - table[now].cost) * times;
                    return this.btn(`${v.name}<small>${k === now ? 'now' : `${diff > 0 ? '+' : '−'}$${Math.abs(diff)}`}</small>`, make(k),
                        { cls: k === now ? 'on' : '', off: k === now || busy || !afford(diff), title: `Handles about ${v.capacity} requests/s. Changing size restarts it.` });
                }).join('');
                const stepper = (label, n, type, min, max, cost) => row(label, `${this.btn('−', { type, by: -1 }, { cls: 'step', off: n <= min })}
                    <b class="ln-count">${n}</b>${this.btn(`+<small>$${cost}</small>`, { type, by: 1 }, { cls: 'step', off: n >= max || !afford(cost) })}`);

                if (isServer) {
                    const server = b.servers.find(x => x.id === id);
                    row('Size', sizes(D.servers, server.size, 1, k => ({ type: 'resize-server', id, size: k }), server.booting));
                    row('', this.btn('Replace', { type: 'replace-server', id }, { off: server.booting, title: 'Swap it for a fresh machine of the same size. Takes about 5 seconds.' })
                        + this.btn('Remove', { type: 'remove-server', id }, { off: b.servers.length < 2 }));
                }
                const p = b.parts[id === 'workers' ? 'queue' : id];
                if (id === 'db') {
                    if (b.canPromote) row('', this.btn('Make a copy the main one', { type: 'promote' }, { cls: 'main' }));
                    if (b.allow.includes('db')) row('Size', sizes(D.db, p.size, p.shards + p.replicas, k => ({ type: 'resize-db', size: k }), p.booting));
                    if (b.allow.includes('replica')) stepper('Copies', p.replicas, 'replica', 0, D.maxReplicas, D.db[p.size].cost);
                    if (b.allow.includes('shard')) stepper('Shards', p.shards, 'shard', 1, D.maxShards, D.db[p.size].cost);
                }
                if (id === 'workers' || id === 'queue') stepper('Workers', p.workers, 'worker', 1, D.maxWorkers, D.workerCost);
                if (p && id !== 'workers') {
                    Object.entries(D.settings[id] || {}).filter(([key]) => key in p).forEach(([key, set]) =>
                        row(set.label, set.options.map(([value, label]) =>
                            this.btn(label, { type: 'set', part: id, key, value }, { cls: p[key] === value ? 'on' : '', off: p[key] === value })).join('')));
                    if (id === 'cache') row('', this.btn('Purge now', { type: 'purge-cache' }, { off: p.booting, title: 'Empty the cache. The database takes the full load while it refills.' }));
                    if (D.parts[id] && b.allow.includes(id)) row('', this.btn('Remove', { type: 'sell', part: id }, { cls: 'quiet' }));
                }
            }
            if (PINGS_FOR[s.role]) {
                rows.push(`<div class="ln-set ln-tell"><span>Tell ${this.playerName(1 - this.api.myIndex)}</span>${PINGS_FOR[s.role].map(k =>
                    this.btn(esc(D.pings[k]), { type: 'ping', target: id, msg: k }, { cls: 'ping' })).join('')}</div>`);
            }
            setHtml(this.q('.ln-pick'), `<div class="ln-about"><h4>${info.icon || '🖥️'} ${esc(info.name)}</h4><p class="ln-dim">${esc(info.text || '')}</p></div>${rows.join('')}`);
        },

        renderShop() {
            const { build: b, role } = this.s;
            const buy = (icon, label, cost, text, data, off) => {
                const ok = b.bill + cost <= b.cap;
                return `<div class="ln-buy"><span aria-hidden="true">${icon}</span><div><b>${label}</b><p>${text}</p></div>
                    ${role === 'builder' ? this.btn(`$${cost}`, data, { cls: 'buy', off: off || !ok, title: ok ? '' : 'Over budget' }) : `<span>$${cost}</span>`}</div>`;
            };
            const full = b.servers.length >= D.maxServers;
            setHtml(this.q('.ln-shop'), `
                <h4>Shop <span class="ln-bill">$${b.bill} of $${b.cap} a month</span></h4>
                <i class="ln-bar wide"><u style="width:${Math.min(100, (b.bill / b.cap) * 100)}%"></u></i>
                ${b.shop.map(id => { const p = D.parts[id]; return buy(p.icon, p.name, p.cost + (id === 'queue' ? D.workerCost : 0), id === 'queue' ? `${p.text}, with one worker` : p.text, { type: 'buy', part: id }); }).join('')}
                ${Object.entries(D.servers).map(([k, v]) => buy('🖥️', `${v.name} server`, v.cost, `About ${v.capacity} requests/s`, { type: 'add-server', size: k }, full)).join('')}
                <p class="ln-dim">${full ? 'You have the most servers allowed. ' : 'New machines take about 5 seconds to start. '}Tap any part on the map to change or remove it.</p>`);
        },

        renderWatch() {
            const { watch: w, diagnosis: d, role, boosts, active } = this.s;
            const esc = this.api.esc;
            const box = this.q('.ln-stats');
            setHtml(box, `<h4>Live numbers</h4>
                <div class="ln-nums"><div><b data-n="ok"></b><span>answered</span></div><div><b data-n="lat"></b><span>typical wait</span></div><div><b data-n="lost"></b><span>failing each second</span></div></div>
                <div class="ln-spark"></div>
                <h4>Logs and messages</h4><div class="ln-logs" tabindex="0" aria-label="Logs"></div>`);
            const n = (k, text, cls) => { const el = box.querySelector(`[data-n="${k}"]`); setText(el, text); el.className = cls; };
            n('ok', `${w.success}%`, w.success < 90 ? 'bad' : w.success < 97 ? 'warn' : 'ok');
            n('lat', `${w.latency} ms`, w.latency > 350 ? 'bad' : w.latency > 200 ? 'warn' : 'ok');
            n('lost', w.lost, w.lost > 5 ? 'bad' : 'ok');
            setHtml(box.querySelector('.ln-spark'), w.history.length > 1 ? this.chart(w.history, 60) : '<p class="ln-dim">The graph appears in a moment.</p>');
            const logs = box.querySelector('.ln-logs');
            if (setHtml(logs, w.logs.map(l => `<div class="${esc(l.level)}"><time>${l.t}s</time>${esc(l.text)}</div>`).join('')
                || '<div class="info">All quiet. For now.</div>')) logs.scrollTop = logs.scrollHeight;

            const running = Object.fromEntries(active.map(a => [a.kind, a.left]));
            setHtml(this.q('.ln-boosts'), `<h4>Boosts <span class="ln-bill">${boosts} ready</span></h4>
                <div class="ln-boost-row">${Object.entries(D.boosts).map(([k, v]) => this.btn(`${v.icon} ${v.name}${running[k] ? `<small>${running[k]} s</small>` : ''}`,
                    { type: 'boost', kind: k }, { cls: running[k] ? 'on' : '', off: role !== 'detective' || !boosts || !!running[k], title: v.text })).join('')}</div>
                <p class="ln-dim">${boosts ? 'Surge for overload, waiting room for a crowd, pizza to say sorry.' : 'Fix a pager alert to earn one.'}</p>`);

            setHtml(this.q('.ln-diag'), d.solved
                ? `<h4>✅ Root cause found</h4><p>${esc(d.why)}</p><p class="ln-dim">Budget raised by $${d.bonus} a month. Tell ${this.roleName('builder')}!</p>`
                : `<h4>Root cause <span class="ln-bill">+$${d.bonus} budget</span></h4><p>${esc(d.question)}</p>
                    ${d.options.map((o, i) => this.btn(esc(o), { type: 'diagnose', i }, { cls: `wide ${d.wrong && d.wrong.i === i ? 'wrong' : ''}`, off: d.wait > 0 || role !== 'detective' })).join('')}
                    ${d.wrong ? `<p class="ln-why">${esc(d.wrong.why)}${d.wait > 0 ? ' Look again before your next guess.' : ''}</p>` : ''}`);
        },

        renderHelp() {
            const s = this.s;
            setHtml(this.q('.ln-help'), `${s.hints.map(h => `<p>💡 ${this.api.esc(h)}</p>`).join('')}
                ${this.api.isPlayer && s.hintsLeft && !s.coach ? this.btn(`Ask Mira for a hint (${s.hintsLeft} left)`, { type: 'hint' }, { cls: 'quiet' }) : ''}`);
        },

        // Characters chat over the radio while you work
        renderRadio() {
            const t = this.s.talk;
            if (!t || t.id === this.talkSeen) return;
            this.talkSeen = t.id;
            const el = this.q('.ln-radio');
            el.innerHTML = `<div class="ln-radio-face">${Art.person(t.who, t.mood)}</div><p><b>${this.api.esc(t.who)}</b> ${this.api.esc(t.text)}</p>`;
            el.classList.remove('hidden');
            clearTimeout(this.talkTimer);
            this.talkTimer = setTimeout(() => el.classList.add('hidden'), TALK_SHOW_MS);
        },

        renderPing() {
            const p = this.s.ping;
            if (!p || p.id === this.pingSeen) return;
            this.pingSeen = p.id;
            const el = this.q('.ln-bubble-ping'), node = this.q(`[data-id="${CSS.escape(p.target)}"]`);
            if (!node) return;
            const map = this.q('.ln-map').getBoundingClientRect(), r = node.getBoundingClientRect();
            el.textContent = `${this.game.players[p.by]?.nickname || 'Player'}: ${D.pings[p.msg]}`;
            el.classList.remove('hidden');
            // Beside the part if there is room, so its numbers stay readable, else above it
            const half = el.offsetWidth / 2 + 4, x = r.left - map.left;
            const beside = x > el.offsetWidth + 14;
            el.style.left = `${beside ? x - half - 6 : Math.max(half, Math.min(map.width - half, x + r.width / 2))}px`;
            el.style.top = `${beside ? r.top - map.top + (r.height + el.offsetHeight) / 2 : Math.max(el.offsetHeight + 4, r.top - map.top + 4)}px`;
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
            const web = (s.build || s.watch).servers.map(x => x.id).filter(id => at[id]);
            if (!at.users || !web.length) return;

            g.strokeStyle = 'rgba(150,170,255,.2)';
            g.lineWidth = 1.5;
            const line = (a, b) => { if (at[a] && at[b]) { g.beginPath(); g.moveTo(...at[a]); g.lineTo(...at[b]); g.stroke(); } };
            const front = ['users', 'limiter', 'cdn', 'lb'].filter(id => at[id]);
            front.slice(1).forEach((id, i) => line(front[i], id));
            web.forEach(id => {
                line(front[front.length - 1], id);
                ['cache', 'queue', 'dep', 'pay'].forEach(x => line(id, x));
                if (!at.cache) line(id, 'db');
            });
            line('cache', 'db'); line('queue', 'workers'); line('db', 'sync');
            if (calm()) return;

            const moving = !s.paused;
            if (moving) {
                const bots = s.watch ? s.watch.flow.bots : 0;
                this.spawn += dt * Math.max(2, Math.min(30, (s.traffic + bots) / 10));
                while (this.spawn >= 1) { this.spawn--; this.dots.push(this.newDot(web, front, at, bots)); }
            }
            this.dots = this.dots.filter(d => {
                const a = at[d.path[d.leg]], b = at[d.path[d.leg + 1]];
                if (!a || !b) return false;
                const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
                if (moving) d.p += (dt * 190) / len;
                if (d.p >= 1) {
                    d.leg++; d.p = 0;
                    return d.leg < d.path.length - 1;
                }
                const failing = d.fails && d.leg === d.path.length - 2 && d.p > 0.35;
                g.fillStyle = failing ? '#ff5b52' : d.bot ? '#c77dff' : d.known ? '#2fe39a' : '#8fb4ff';
                g.beginPath();
                g.arc(a[0] + (b[0] - a[0]) * d.p, a[1] + (b[1] - a[1]) * d.p + d.off, failing ? 3.4 : 2.6, 0, 7);
                g.fill();
                return true;
            });
        },

        // The Builder only sees requests arrive: where they pile up or fail is
        // the Detective's knowledge
        newDot(web, front, at, bots) {
            const w = this.s.watch;
            const dot = { leg: 0, p: 0, off: (Math.random() - 0.5) * 8, known: !!w, fails: false, bot: false };
            const chance = p => Math.random() < p;
            if (!w) { dot.path = front.length > 1 ? front : ['users', web[0]]; return dot; }
            dot.bot = chance(bots / (bots + this.s.traffic || 1));
            if (at.limiter && dot.bot && chance(w.flow.blocked / (bots || 1))) return { ...dot, path: ['users', 'limiter'], fails: true };
            if (at.cdn && !dot.bot && chance(w.flow.edge / 100)) return { ...dot, path: front.slice(0, front.indexOf('cdn') + 1) };
            let pick = Math.random() * 100, server = w.servers[0];
            for (const x of w.servers) { if (pick < x.share) { server = x; break; } pick -= x.share; }
            dot.path = [...front, server.id];
            if (server.status === 'down' || (server.rps && chance(server.failed / server.rps))) return { ...dot, fails: true };
            const side = ['queue', 'dep', 'pay'].filter(id => at[id] && w.parts[id]);
            if (side.length && chance(0.35)) {
                const id = side[Math.floor(Math.random() * side.length)];
                dot.path.push(id);
                if (id === 'queue') dot.path.push('workers');
                else dot.fails = w.parts[id].state === 'bad';
                return dot;
            }
            if (w.parts.cache) { dot.path.push('cache'); if (chance(parseInt(w.parts.cache.text, 10) / 100 || 0.9)) return dot; }
            if (w.parts.db) {
                dot.path.push('db');
                const load = w.parts.db.load;
                dot.fails = load === 0 && w.parts.db.state === 'bad' ? true : load > 100 && chance(1 - 100 / load);
            }
            return dot;
        },

        // Requests asked for (line) against requests answered well (area)
        chart(history, height) {
            const max = Math.max(10, ...history.map(p => p.asked)) * 1.1;
            const n = history.length - 1 || 1;
            const pts = k => history.map((p, i) => `${((i / n) * 300).toFixed(1)},${(height - (p[k] / max) * height).toFixed(1)}`).join(' ');
            return `<svg class="ln-chart" viewBox="0 0 300 ${height}" preserveAspectRatio="none" role="img" aria-label="Requests asked for and requests answered over time">
                <polygon class="lost" points="0,${height} ${pts('asked')} 300,${height}"/>
                <polygon class="good" points="0,${height} ${pts('good')} 300,${height}"/>
                <polyline points="${pts('asked')}" vector-effect="non-scaling-stroke"/></svg>
                <div class="ln-legend"><span class="good">Answered well</span><span class="lost">Failed, slow or wrong</span></div>`;
        },

        /* ── Debrief ── */
        renderDebrief() {
            const s = this.s, r = s.result, esc = this.api.esc;
            const end = s.history.length ? s.history[s.history.length - 1].t : 1;
            const marks = s.marks.slice(0, 16);
            const scene = s.after ? this.cutscene(s.after, 'See the report ▸')
                : `<div class="ln-scene lost">${Art.scene(s.chapter.scene)}<div class="ln-cast"><div class="ln-actor speaking">${Art.person('Dev', 'worried')}</div><div class="ln-actor">${Art.person('Packet', 'worried')}</div></div>
                    <div class="ln-dialog"><div class="ln-words"><b>Dev<span>founder</span></b><p>We are offline. It happens to every company. Deep breath, read the report, and we go again.</p></div></div></div>`;
            if (s.after && this.line !== Infinity && !(this.api.isPlayer && s.ready[this.api.myIndex])) {
                setHtml(this.root, this.header() + scene);
                return;
            }
            const cards = D.cards[s.chapter.id] || [];
            setHtml(this.root, `${this.header()}${scene}
                <div class="ln-result ${r.survived ? 'won' : 'lost'}">
                    <h3>${r.survived ? 'You kept Hummingbird online!' : 'The app went down'}</h3>
                    <p>${r.success}% of requests answered well. Final bill: $${r.bill} a month. ${r.survived ? `${r.points.toLocaleString('en')} points, best streak ×${r.combo}.` : ''}</p>
                    ${r.stars.length && !s.chapter.safe ? `<ul>${r.stars.map(x => `<li class="${x.got ? 'got' : ''}">${x.got ? '★' : '☆'} ${esc(x.name)}</li>`).join('')}</ul>` : ''}
                </div>
                ${s.hints.length ? `<div><h4 class="ln-sub">Try this next time</h4>${s.hints.map(h => `<p class="ln-point">💡 ${esc(h)}</p>`).join('')}</div>` : ''}
                ${s.review ? `<div><h4 class="ln-sub">What your choices did</h4>${s.review.map(x => `<p class="ln-point">${x.good ? '✅' : '⚠️'} ${esc(x.text)}</p>`).join('')}</div>` : ''}
                <div><h4 class="ln-sub">The root cause</h4><p>${esc(s.cause)}</p></div>
                <div><h4 class="ln-sub">What happened</h4>
                    <div class="ln-timeline">${this.chart(s.history, 90)}
                        ${marks.map((m, i) => `<span class="ln-mark ${esc(m.kind)}" style="left:${Math.min(98, (m.t / end) * 100)}%">${i + 1}</span>`).join('')}</div>
                    <ol class="ln-marks">${marks.map(m => `<li class="${esc(m.kind)}"><time>${m.t}s</time> ${esc(m.text)}</li>`).join('') || '<li>No changes were made.</li>'}</ol></div>
                ${s.alerts.length ? `<div><h4 class="ln-sub">Pager alerts</h4>${s.alerts.map(a => `<p class="ln-point">${a.fixed ? '✅' : '⏰'} <b>${esc(a.fix)}.</b> ${esc(a.why)}</p>`).join('')}</div>` : ''}
                ${r.survived && cards.length ? `<div><h4 class="ln-sub">📓 New in your notebook</h4><div class="ln-cols">${cards.map(card).join('')}</div></div>` : ''}
                ${s.realWorld ? `<div class="ln-card"><h4>🌍 In real companies</h4><p>${esc(s.realWorld)}</p></div>` : ''}
                <div class="ln-actions">${this.readyRow(!r.survived ? 'Try again' : s.hasQuiz ? 'Next: interview questions' : 'Start chapter 1')}
                    ${s.canSkip && this.api.isPlayer ? this.btn('Move on without winning', { type: 'skip' }, { cls: 'quiet' }) : ''}</div>`);
        },

        /* ── Quiz ── */
        renderQuiz() {
            const s = this.s, esc = this.api.esc, me = this.api.myIndex;
            const all = s.quiz.every(q => q.done);
            const question = (q, i) => `<div class="ln-card ${i === me ? 'mine' : ''}">
                <h4>${i === me ? 'Your question' : `${this.playerName(i)}'s question`}</h4><p>${esc(q.q)}</p>
                ${q.options.map((o, k) => {
                    const cls = q.done ? (k === q.answer ? 'right' : k === q.picked ? 'wrong' : '') : '';
                    return this.btn(`${cls === 'right' ? '✓ ' : cls === 'wrong' ? '✗ ' : ''}${esc(o)}`, { type: 'answer', i: k }, { cls: `wide ${cls}`, off: q.done || i !== me });
                }).join('')}
                ${q.done ? `<p class="ln-why">${esc(q.why)}</p>` : ''}</div>`;
            setHtml(this.root, `${this.header()}
                <p class="ln-goal">One interview question each. Talk it through together before you answer.</p>
                <div class="ln-cols">${s.quiz.map(question).join('')}</div>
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
            const sum = k => report.reduce((n, c) => n + c[k], 0);
            const stars = sum('stars'), share = report.length ? stars / (report.length * 3) : 0;
            const rank = share >= 0.95 ? 'Legends of the garage' : share >= 0.75 ? 'Principal engineers' : share >= 0.5 ? 'Senior engineers' : 'Brave beginners';
            const cast = ['Dev', 'Mira', 'Packet', 'Nova', 'Rex'];
            setHtml(this.root, `${left ? '' : `<div class="ln-scene end">${Art.scene('stadium')}<div class="ln-cast">${cast.map(w => `<div class="ln-actor speaking">${Art.person(w, 'happy')}</div>`).join('')}</div></div>`}
                <div class="ln-result ${left ? 'lost' : 'won'}">
                    <h3>${left ? `${this.playerName(r.left)} left the game` : `${this.playerName(0)} and ${this.playerName(1)}: ${rank}`}</h3>
                    <p>${left ? 'Your progress is saved on this device. A new game starts at the chapter you reached.'
                        : `${stars} of ${report.length * 3} stars and ${sum('points').toLocaleString('en')} points. Hummingbird still flies, thanks to you two. Reread your notebook before an interview.`}</p>
                    <div class="ln-actions"><button class="ln-btn" data-open="1">📓 Open the notebook</button></div></div>
                ${report.map(c => `<div class="ln-report"><div><b>${c.chapter}. ${esc(c.title)}</b><span>${esc(c.concept)}</span></div>
                    <div><b aria-label="${c.stars} of 3 stars">${starRow(c.stars)}</b><span>${c.right} of 2 questions right</span></div></div>`).join('')}`);
            if (first && !left) this.api.sound('win');
        }
    };

    window.MusicJamGames.register('launch-night', view);
})();
