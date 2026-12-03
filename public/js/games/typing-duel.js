// ── Typing Duel — client view ────────────────────────────────────
// Left shooter = seat 0, right shooter = seat 1. The server decides who
// typed the word first; this file only draws the duel and sends input.

(function () {
    const BULLET_MS = 320;

    // A gunslinger facing right (the right-hand one is mirrored in CSS):
    // hat, bandana, vest, jeans, boots with spurs and a revolver. The shirt
    // and sleeves take the player's colour. Muzzle sits at (92, 43.5).
    const gunner = `
        <svg class="td-gunner" viewBox="0 0 96 100" aria-hidden="true">
            <ellipse cx="33" cy="97" rx="25" ry="3.2" fill="rgba(0,0,0,.45)"/>
            <path d="M25 40 L21 56 L23 65" class="td-sleeve back"/>
            <circle cx="23" cy="66.5" r="3" fill="#c98f62"/>
            <path d="M28 66 L25 81 L24 91" class="td-jeans"/>
            <path d="M37 66 L40 80 L42 91" class="td-jeans"/>
            <path d="M19 88.5 h8 v5 h3.5 q2.2 0 2.2 2.2 v1 h-13.7z" fill="#3d2616"/>
            <path d="M38 88.5 h8 v5 h3.5 q2.2 0 2.2 2.2 v1 h-13.7z" fill="#4a2e1a"/>
            <circle cx="18.6" cy="95" r="1.5" fill="none" stroke="#c3c8d0" stroke-width=".8"/>
            <circle cx="37.6" cy="95" r="1.5" fill="none" stroke="#c3c8d0" stroke-width=".8"/>
            <path d="M21 37 q11 -4.5 23 0 l1 30 h-25z" class="td-shirt"/>
            <path d="M21 37.5 q4 -2 8.5 -2.4 l-.6 31.9 h-8.9z" fill="#3b2a1d"/>
            <path d="M44 37 q-3.6 -1.6 -7.2 -1.9 l.8 31.9 h7.4z" fill="#33241a"/>
            <circle cx="24.5" cy="46" r=".9" fill="#d4af37"/><circle cx="24.5" cy="52" r=".9" fill="#d4af37"/>
            <rect x="19.5" y="62" width="26" height="5" rx="1" fill="#2a1a10"/>
            <rect x="30.5" y="62.4" width="5" height="4.2" rx=".8" fill="#d4af37"/>
            <path d="M17.5 63 h6.5 l-1.2 12.5 q-2 1.2 -4.2 0z" fill="#5a3a22"/>
            <path d="M18.5 62.5 h5 v3 h-5z" fill="#3a2414"/>
            <rect x="29" y="29.5" width="8" height="7" fill="#c98f62"/>
            <path d="M25 34.5 L33 42.5 L41 34.5 q-8 3 -16 0z" fill="#b5332a"/>
            <ellipse cx="33.5" cy="23.5" rx="8.6" ry="9.6" fill="#d9a074"/>
            <path d="M26 26 q2 7 8 7.6 q6.5 -.4 8 -6.6 q-3 2.4 -8 2.6 q-5.6 -.2 -8 -3.6z" fill="rgba(70,45,30,.35)"/>
            <path d="M41.6 22.2 l2.6 3.6 l-2.4 .8z" fill="#c98f62"/>
            <ellipse cx="38.6" cy="21.8" rx="1.2" ry="1.05" fill="#1b1410"/>
            <path d="M36.4 19.2 l4 -.6" stroke="#4a3020" stroke-width="1" stroke-linecap="round"/>
            <path d="M37.6 28.6 h3" stroke="#7a4a30" stroke-width=".8" stroke-linecap="round"/>
            <g class="td-hat">
                <path d="M15.5 17.5 q18.5 -5.5 37 0 q-18.5 3.4 -37 0z" fill="#5a3b22"/>
                <path d="M23 16.8 q-.4 -11.4 11 -11.4 q11.4 0 11 11.4z" fill="#6e4a2b"/>
                <path d="M27.5 7.6 q6.5 3 13 0" stroke="#4e321c" stroke-width="1.1" fill="none"/>
                <path d="M23.1 13.6 h21.8 v3 h-21.8z" fill="#2a1a10"/>
                <path d="M25 9 q3 -3.4 8 -3.4" stroke="rgba(255,230,190,.25)" stroke-width="1" fill="none"/>
            </g>
            <path d="M41 40.5 L52 44 L57 45.2" class="td-sleeve"/>
            <circle cx="58" cy="45.6" r="3.4" fill="#d9a074"/>
            <path d="M56.4 44.6 h4.4 l-1 9 q-.6 1.6 -2.8 1.1 l-2.4 -1z" fill="#6b4226"/>
            <path d="M58.5 47 q1.5 3.6 4.6 2.4" stroke="#4f545c" stroke-width=".9" fill="none"/>
            <rect x="57.5" y="40.6" width="9" height="6" rx="1" fill="#6f757f"/>
            <rect x="59.4" y="39.4" width="7.2" height="7.4" rx="1.6" fill="#9aa1ad" stroke="#4f545c" stroke-width=".5"/>
            <path d="M60 41.4 h6 M60 43.2 h6 M60 45 h6" stroke="#6f757f" stroke-width=".45"/>
            <path d="M57.6 40.6 l-2 -2.4 l1.4 -.6 l2.2 2.4z" fill="#4f545c"/>
            <rect x="66" y="41.3" width="25" height="4.3" rx=".8" fill="#b9bfc9"/>
            <rect x="66" y="41.5" width="25" height="1.1" fill="rgba(255,255,255,.6)"/>
            <rect x="66" y="44.6" width="25" height=".9" fill="rgba(0,0,0,.25)"/>
            <rect x="88.4" y="40" width="1.6" height="1.5" fill="#8a9099"/>
            <g class="td-flash">
                <path d="M92 43.5 L104 40 L98 43.5 L106 47.5 L96 45.2 L97 51 L92 45 L88 50 L90 43.5 L86 37 L93 41.8 L96 35z" fill="#ffd166"/>
                <circle cx="94" cy="43.5" r="4" fill="#fff6d8"/>
            </g>
        </svg>`;

    // Desert at sunset: sky, sun, mesas, cacti and sand. Drawn once.
    const scene = `
        <svg class="td-scene" viewBox="0 0 800 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
            <defs>
                <linearGradient id="tdSky" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#140d2c"/><stop offset=".3" stop-color="#3c1f4f"/>
                    <stop offset=".55" stop-color="#a23f52"/><stop offset=".72" stop-color="#ec8740"/><stop offset=".78" stop-color="#f8c46a"/>
                </linearGradient>
                <radialGradient id="tdSun"><stop offset="0" stop-color="#fff0b8"/><stop offset=".35" stop-color="#ffc46b" stop-opacity=".9"/><stop offset="1" stop-color="#ff8a3c" stop-opacity="0"/></radialGradient>
                <linearGradient id="tdSand" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#c47c42"/><stop offset=".45" stop-color="#94592b"/><stop offset="1" stop-color="#5a3418"/>
                </linearGradient>
                <linearGradient id="tdHaze" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#ffcf8a" stop-opacity="0"/><stop offset=".5" stop-color="#ffcf8a" stop-opacity=".45"/><stop offset="1" stop-color="#ffcf8a" stop-opacity="0"/>
                </linearGradient>
                <filter id="tdGrain" x="0" y="0" width="100%" height="100%">
                    <feTurbulence type="fractalNoise" baseFrequency=".9 .35" numOctaves="2" seed="3" result="n"/>
                    <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .22 0"/>
                    <feComposite in2="SourceGraphic" operator="in"/>
                </filter>
            </defs>
            <rect width="800" height="230" fill="url(#tdSky)"/>
            <g fill="#fff" opacity=".7"><circle cx="90" cy="30" r=".9"/><circle cx="210" cy="18" r=".7"/><circle cx="330" cy="44" r=".6"/><circle cx="520" cy="22" r=".8"/><circle cx="650" cy="40" r=".7"/><circle cx="740" cy="16" r=".9"/></g>
            <g fill="#2a1630" opacity=".55"><path d="M120 80 q40 -8 90 -2 q-45 6 -90 2z"/><path d="M560 60 q50 -9 120 -1 q-60 7 -120 1z"/></g>
            <circle cx="400" cy="200" r="120" fill="url(#tdSun)" opacity=".55"/>
            <circle cx="400" cy="200" r="34" fill="#ffd98a"/>
            <path d="M0 210 L48 210 L60 168 L150 165 L162 210 L300 210 L312 186 L372 183 L380 210 L520 210 L534 158 L646 155 L660 210 L800 210 L800 226 L0 226Z" fill="#6c2f4a" opacity=".9"/>
            <path d="M0 220 L26 220 L38 190 L112 187 L120 220 L672 220 L684 194 L762 191 L772 220 L800 220 L800 228 L0 228Z" fill="#3e1d33"/>
            <rect y="212" width="800" height="22" fill="url(#tdHaze)"/>
            <path d="M0 222 Q200 216 400 221 T800 220 L800 300 L0 300Z" fill="url(#tdSand)"/>
            <path d="M0 222 Q200 216 400 221 T800 220 L800 300 L0 300Z" filter="url(#tdGrain)" fill="#000"/>
            <path d="M330 300 Q380 250 396 222 M470 300 Q420 250 404 222" stroke="rgba(60,30,12,.28)" stroke-width="3" fill="none"/>
            <g fill="#2a2a1c">
                <path d="M226 232 v-46 q0 -6 6 -6 q6 0 6 6 v46z"/><path d="M226 206 h-8 q-5 0 -5 -5 v-12 q0 -4 3.5 -4 q3.5 0 3.5 4 v9 h6z"/><path d="M238 212 h7 v-16 q0 -4 3.5 -4 q3.5 0 3.5 4 v19 q0 4 -4 4 h-10z"/>
                <path d="M610 236 v-36 q0 -5 5 -5 q5 0 5 5 v36z"/><path d="M620 214 h6 v-12 q0 -3.5 3 -3.5 q3 0 3 3.5 v15 q0 3 -3 3 h-9z"/>
                <path d="M150 226 v-16 q0 -3 3 -3 q3 0 3 3 v16z" opacity=".7"/><path d="M700 225 v-14 q0 -3 3 -3 q3 0 3 3 v14z" opacity=".7"/>
            </g>
            <g fill="#3d2a17" opacity=".8">
                <ellipse cx="90" cy="262" rx="14" ry="4"/><ellipse cx="560" cy="276" rx="18" ry="5"/><ellipse cx="300" cy="286" rx="10" ry="3"/>
                <path d="M690 262 q6 -10 12 0 q6 -8 10 0z"/><path d="M120 284 q5 -9 10 0 q5 -7 9 0z"/>
            </g>
            <g fill="#a87a55"><ellipse cx="88" cy="260" rx="12" ry="3"/><ellipse cx="558" cy="273" rx="15" ry="3.6"/></g>
        </svg>`;

    const tumbleweed = `
        <svg viewBox="0 0 40 40" aria-hidden="true"><g fill="none" stroke="#a07848" stroke-width="1.4" stroke-linecap="round">
            <circle cx="20" cy="20" r="15"/><path d="M6 16 q14 -10 28 4 M8 27 q12 -16 24 -10 M12 8 q4 18 18 24 M28 7 q-14 10 -16 27 M5 22 q16 6 30 -4"/>
            <path d="M14 12 q8 2 12 12 M22 30 q-2 -10 -12 -12" stroke="#7d5a32"/></g></svg>`;

    const view = {
        seatLabels: ['Left shooter', 'Right shooter'],

        mount(el, api) {
            this.el = el;
            this.lastEventId = null;   // events already animated
            this.round = null;
            this.submittedRound = null;
            this.displayHp = null;     // hearts lag behind until the bullet lands
            this.lastCountdown = null;
            this.overShown = null;

            el.innerHTML = `
                <div class="td">
                    <div class="td-hud">
                        <div class="td-player" data-side="0">
                            <div class="td-pname"></div><div class="td-hearts"></div>
                        </div>
                        <div class="td-round"><span class="td-round-label"></span><span class="td-secs"></span></div>
                        <div class="td-player right" data-side="1">
                            <div class="td-pname"></div><div class="td-hearts"></div>
                        </div>
                    </div>
                    <div class="td-arena">
                        ${scene}
                        <div class="td-tumble"><div class="td-tumble-roll">${tumbleweed}</div></div>
                        <div class="td-shooter" data-side="0">${gunner}<div class="td-prog"><i></i></div></div>
                        <div class="td-center">
                            <div class="td-word" aria-live="polite"></div>
                            <div class="td-timer"><i></i></div>
                            <div class="td-msg"></div>
                        </div>
                        <div class="td-shooter right" data-side="1">${gunner}<div class="td-prog"><i></i></div></div>
                        <div class="td-bullet"></div>
                        <div class="td-fx"></div>
                        <div class="td-banner hidden"></div>
                    </div>
                    <div class="td-input-row">
                        <input class="td-input" type="text" placeholder="Type the word…" autocomplete="off"
                               autocorrect="off" autocapitalize="off" spellcheck="false" maxlength="40" enterkeyhint="send">
                    </div>
                </div>`;

            this.q = sel => el.querySelector(sel);
            this.input = this.q('.td-input');
            this.input.addEventListener('input', () => this.onType(api));
            this.input.addEventListener('keydown', e => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                if (!this.trySubmit(api, true)) {
                    this.input.classList.remove('shake'); void this.input.offsetWidth;
                    this.input.classList.add('shake');
                    api.sound('miss');
                }
            });

            const loop = () => { this.tick(api); this.raf = requestAnimationFrame(loop); };
            this.raf = requestAnimationFrame(loop);
        },

        unmount() {
            cancelAnimationFrame(this.raf);
            clearTimeout(this.hitTimer);
            this.el = null;
        },

        update(game, api) {
            this.game = game;
            this.api = api;
            const s = game.state;
            const players = game.players;

            // Names / colours
            [0, 1].forEach(i => {
                const p = players[i];
                const color = api.safeColor(p ? p.color : '#888');
                const name = p ? (i === api.myIndex ? `${p.nickname} (you)` : p.nickname) : 'Empty';
                this.q(`.td-player[data-side="${i}"] .td-pname`).textContent = name;
                this.q(`.td-player[data-side="${i}"]`).style.setProperty('--pc', color);
                this.q(`.td-shooter[data-side="${i}"]`).style.setProperty('--pc', color);
            });

            if (game.phase === 'countdown' || !s) {
                const lives = game.settings.lives;
                this.renderHearts([lives, lives], lives);
                this.q('.td-word').innerHTML = '<span class="td-get-ready">Get ready…</span>';
                this.q('.td-round-label').textContent = 'Starting';
                this.input.disabled = true;
                this.input.placeholder = api.isPlayer ? 'Type the word…' : 'Spectating';
                return;
            }

            // First state after mount: don't replay old shots
            if (this.lastEventId === null) {
                this.lastEventId = s.lastEvent ? s.lastEvent.id : 0;
                this.displayHp = s.hp.slice();
            }

            // New shot / timeout
            if (s.lastEvent && s.lastEvent.id > this.lastEventId) {
                this.lastEventId = s.lastEvent.id;
                this.playEvent(s.lastEvent, api);
            } else if (!this.animating) {
                this.displayHp = s.hp.slice();
            }
            this.renderHearts(this.displayHp, s.maxHp);

            // New round → reset the input
            if (s.round !== this.round) {
                this.round = s.round;
                this.input.value = '';
                this.input.classList.remove('bad');
                if (s.roundOpen) this.setMsg('');
            }

            this.q('.td-round-label').textContent = `Word ${s.round}`;
            this.input.placeholder = api.isPlayer ? 'Type the word…' : 'Spectating';
            this.input.disabled = !api.isPlayer || !s.roundOpen || game.phase !== 'playing';
            if (!this.input.disabled && document.activeElement !== this.input && matchMedia('(hover: hover)').matches) {
                this.input.focus();
            }

            this.renderWord(s, api);
            [0, 1].forEach(i => {
                const pct = s.word ? Math.min(100, (s.progress[i] / s.word.length) * 100) : 0;
                this.q(`.td-shooter[data-side="${i}"] .td-prog i`).style.width = `${pct}%`;
            });

            if (game.phase === 'over') this.showResult(game, api);
            else this.q('.td-banner').classList.add('hidden');
        },

        // ── Input ──
        onType(api) {
            const s = this.game && this.game.state;
            if (!s || !s.word) return;
            const typed = this.input.value.toLowerCase();
            let len = 0;
            while (len < typed.length && len < s.word.length && typed[len] === s.word[len]) len++;
            const bad = len < typed.trimEnd().length;
            this.input.classList.toggle('bad', bad);
            if (len !== this.sentLen) { this.sentLen = len; api.send({ type: 'progress', len }); }
            this.renderWord(s, api);
            this.trySubmit(api, false);
        },

        // Auto-fires the moment the word is complete; Enter also tries
        trySubmit(api, viaEnter) {
            const s = this.game && this.game.state;
            if (!s || !s.roundOpen || this.submittedRound === s.round) return viaEnter ? false : true;
            if (this.input.value.trim().toLowerCase() !== s.word) return false;
            this.submittedRound = s.round;
            api.send({ type: 'submit', word: s.word });
            return true;
        },

        // ── Drawing ──
        renderWord(s, api) {
            const wordEl = this.q('.td-word');
            if (!s.word) { wordEl.textContent = ''; return; }
            const typed = api.isPlayer ? this.input.value.toLowerCase() : '';
            let html = '', ok = true;
            for (let i = 0; i < s.word.length; i++) {
                const ch = s.word[i];
                let cls = '';
                if (i < typed.length) {
                    if (ok && typed[i] === ch) cls = 'ok';
                    else { ok = false; cls = 'bad'; }
                }
                html += `<span class="${cls}">${api.esc(ch)}</span>`;
            }
            wordEl.innerHTML = html;
            wordEl.classList.toggle('closed', !s.roundOpen);
        },

        renderHearts(hp, max) {
            [0, 1].forEach(i => {
                const el = this.q(`.td-player[data-side="${i}"] .td-hearts`);
                let h = '';
                for (let k = 0; k < max; k++) h += `<span class="${k < hp[i] ? '' : 'lost'}">♥</span>`;
                if (el.innerHTML !== h) el.innerHTML = h;
            });
        },

        setMsg(text, cls = '') {
            const m = this.q('.td-msg');
            m.textContent = text;
            m.className = `td-msg ${cls}`;
        },

        tick(api) {
            if (!this.el || !this.game) return;
            const g = this.game, now = api.serverNow();
            const secsEl = this.q('.td-secs'), bar = this.q('.td-timer i');

            if (g.phase === 'countdown' && g.countdownEndsAt) {
                const n = Math.max(1, Math.ceil((g.countdownEndsAt - now) / 1000));
                if (n !== this.lastCountdown) { this.lastCountdown = n; api.sound('tick'); }
                this.q('.td-word').innerHTML = `<span class="td-count">${n}</span>`;
                secsEl.textContent = '';
                bar.style.width = '100%';
                return;
            }
            if (this.lastCountdown !== null && g.phase === 'playing') { this.lastCountdown = null; api.sound('go'); }

            const s = g.state;
            if (!s || !s.roundOpen || g.phase !== 'playing') { secsEl.textContent = ''; bar.style.width = '0%'; return; }
            const left = Math.max(0, s.deadline - now);
            const pct = Math.min(100, (left / (s.wordTime * 1000)) * 100);
            bar.style.width = `${pct}%`;
            bar.classList.toggle('low', pct < 30);
            secsEl.textContent = `${Math.ceil(left / 1000)}s`;
        },

        playEvent(ev, api) {
            const names = this.game.players.map(p => p ? p.nickname : '?');
            if (ev.type === 'timeout') {
                this.setMsg(`⏱ Too slow! Nobody typed “${ev.word}”`, 'timeout');
                this.displayHp = this.game.state.hp.slice();
                return;
            }
            // Shot: animate a bullet from shooter to target, then update hearts
            const youShot = ev.from === api.myIndex, youGotHit = ev.to === api.myIndex;
            this.setMsg(youShot ? '🎯 You fired first!' : youGotHit ? `💥 ${names[ev.from]} got you!` : `💥 ${names[ev.from]} hits ${names[ev.to]}!`,
                youGotHit ? 'hurt' : 'hit');
            api.sound('shoot');

            const arena = this.q('.td-arena');
            const from = this.q(`.td-shooter[data-side="${ev.from}"]`);
            const to = this.q(`.td-shooter[data-side="${ev.to}"]`);
            const a = arena.getBoundingClientRect();
            const fr = from.querySelector('svg').getBoundingClientRect();
            const tr = to.querySelector('svg').getBoundingClientRect();
            const y = fr.top - a.top + fr.height * 0.435;
            const startX = ev.from === 0 ? fr.right - a.left : fr.left - a.left;
            const endX = ev.from === 0 ? tr.left - a.left + tr.width * 0.35 : tr.right - a.left - tr.width * 0.35;

            from.classList.remove('firing'); void from.offsetWidth; from.classList.add('firing');
            this.puff('td-smoke', startX, y, 3);
            const bullet = this.q('.td-bullet');
            bullet.classList.toggle('reverse', ev.from === 1);
            bullet.style.top = `${y}px`;
            this.animating = true;
            const anim = bullet.animate(
                [{ transform: `translateX(${startX}px)`, opacity: 1 }, { transform: `translateX(${endX}px)`, opacity: 1 }],
                { duration: BULLET_MS, easing: 'linear' });
            anim.onfinish = () => {
                if (!this.el) return;
                bullet.style.opacity = 0;
                to.classList.remove('hit'); void to.offsetWidth; to.classList.add('hit');
                arena.classList.remove('shake'); void arena.offsetWidth; arena.classList.add('shake');
                this.puff('td-spark', endX, y, 8);
                this.puff('td-dust', endX, tr.bottom - a.top - 4, 4);
                api.sound('hit');
                this.animating = false;
                this.displayHp = this.game.state ? this.game.state.hp.slice() : this.displayHp;
                this.renderHearts(this.displayHp, this.game.state ? this.game.state.maxHp : 0);
            };
        },

        // Short-lived particles (smoke, sparks, dust) at a point in the arena
        puff(cls, x, y, count) {
            const fx = this.q('.td-fx');
            if (!fx) return;
            for (let k = 0; k < count; k++) {
                const p = document.createElement('i');
                p.className = cls;
                p.style.left = `${x}px`;
                p.style.top = `${y}px`;
                const ang = Math.random() * Math.PI * 2, dist = 14 + Math.random() * 26;
                p.style.setProperty('--dx', `${Math.round(Math.cos(ang) * dist)}px`);
                p.style.setProperty('--dy', `${Math.round(Math.sin(ang) * dist)}px`);
                p.style.setProperty('--rot', `${Math.round(ang * 57.3)}deg`);
                p.style.animationDelay = `${k * 25}ms`;
                fx.appendChild(p);
                setTimeout(() => p.remove(), 1300);
            }
        },

        showResult(game, api) {
            if (this.overShown === game.instanceId) return;
            this.overShown = game.instanceId;
            const r = game.result || {};
            // Knockout: the loser goes down once the last bullet lands
            if (r.reason !== 'opponent-left' && (r.winner === 0 || r.winner === 1)) {
                const loser = this.q(`.td-shooter[data-side="${1 - r.winner}"]`);
                setTimeout(() => { if (this.el) loser.classList.add('down'); }, this.animating ? BULLET_MS + 60 : 0);
            }
            const s = game.state || { hits: [0, 0], avgReactionMs: [null, null] };
            const names = game.players.map(p => p ? p.nickname : 'Player');
            const winner = r.winner;
            const youWon = winner === api.myIndex, youLost = api.isPlayer && winner !== api.myIndex;
            const title = youWon ? '🏆 You win!' : youLost ? '💀 You lost' : `🏆 ${names[winner]} wins!`;
            const sub = r.reason === 'opponent-left' ? 'Opponent left the game' : 'Knockout';
            const fmt = ms => ms == null ? '—' : `${(ms / 1000).toFixed(2)}s`;

            const banner = this.q('.td-banner');
            const showIt = () => {
                if (!this.el) return;
                banner.innerHTML = `
                    <div class="td-banner-title">${api.esc(title)}</div>
                    <div class="td-banner-sub">${api.esc(sub)}</div>
                    <table class="td-stats">
                        <tr><th></th><th>${api.esc(names[0])}</th><th>${api.esc(names[1])}</th></tr>
                        <tr><td>Words won</td><td>${s.hits[0]}</td><td>${s.hits[1]}</td></tr>
                        <tr><td>Avg. speed</td><td>${fmt(s.avgReactionMs[0])}</td><td>${fmt(s.avgReactionMs[1])}</td></tr>
                    </table>`;
                banner.classList.remove('hidden');
                api.sound(youLost ? 'lose' : 'win');
            };
            // Let the final bullet land first
            this.hitTimer = setTimeout(showIt, this.animating ? BULLET_MS + 150 : 0);
            this.input.disabled = true;
        }
    };

    window.MusicJamGames.register('typing-duel', view);
})();
