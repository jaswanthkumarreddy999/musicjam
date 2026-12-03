// ── Typing Duel — client view ────────────────────────────────────
// Left shooter = seat 0, right shooter = seat 1. The server decides who
// typed the word first; this file only draws the duel and sends input.

(function () {
    const BULLET_MS = 320;

    // A little gunman facing right; the right-hand one is mirrored in CSS
    const gunner = `
        <svg class="td-gunner" viewBox="0 0 96 100" aria-hidden="true">
            <ellipse cx="32" cy="97" rx="22" ry="3" fill="rgba(0,0,0,.35)"/>
            <rect x="22" y="72" width="8" height="24" rx="3" class="td-body" opacity=".75"/>
            <rect x="34" y="72" width="8" height="24" rx="3" class="td-body" opacity=".75"/>
            <rect x="19" y="36" width="26" height="40" rx="9" class="td-body"/>
            <circle cx="32" cy="22" r="14" class="td-body"/>
            <rect x="24" y="15" width="18" height="6" rx="3" fill="#0b0b12" opacity=".85"/>
            <rect x="38" y="44" width="24" height="8" rx="4" class="td-body"/>
            <rect x="56" y="39" width="32" height="9" rx="2" fill="#d8dce6"/>
            <rect x="58" y="46" width="9" height="13" rx="2" fill="#9aa0ad"/>
            <circle class="td-flash" cx="92" cy="43.5" r="8"/>
        </svg>`;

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
                        <div class="td-shooter" data-side="0">${gunner}<div class="td-prog"><i></i></div></div>
                        <div class="td-center">
                            <div class="td-word" aria-live="polite"></div>
                            <div class="td-timer"><i></i></div>
                            <div class="td-msg"></div>
                        </div>
                        <div class="td-shooter right" data-side="1">${gunner}<div class="td-prog"><i></i></div></div>
                        <div class="td-bullet"></div>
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
                api.sound('hit');
                this.animating = false;
                this.displayHp = this.game.state ? this.game.state.hp.slice() : this.displayHp;
                this.renderHearts(this.displayHp, this.game.state ? this.game.state.maxHp : 0);
            };
        },

        showResult(game, api) {
            if (this.overShown === game.instanceId) return;
            this.overShown = game.instanceId;
            const r = game.result || {};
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
