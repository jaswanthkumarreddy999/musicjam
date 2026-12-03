// ── Type Climb — client view ─────────────────────────────────────
// Split screen: each player has a wall; every correctly typed letter
// moves their climber up. Words are typed one at a time — the input
// holds the current word and a space moves on to the next one.

(function () {
    // Climber seen from behind, arms reaching up. `.tc-arm-l/r` swap on each step.
    const climber = `
        <svg class="tc-climber-svg" viewBox="0 0 60 80" aria-hidden="true">
            <g class="tc-arm-l"><rect x="12" y="6" width="7" height="26" rx="3.5" class="tc-body"/></g>
            <g class="tc-arm-r"><rect x="41" y="6" width="7" height="26" rx="3.5" class="tc-body"/></g>
            <rect x="18" y="26" width="24" height="30" rx="9" class="tc-body"/>
            <rect x="21" y="30" width="18" height="18" rx="5" fill="rgba(0,0,0,.25)"/>
            <circle cx="30" cy="18" r="10" class="tc-body"/>
            <g class="tc-leg-l"><rect x="20" y="52" width="8" height="24" rx="4" class="tc-body" opacity=".8"/></g>
            <g class="tc-leg-r"><rect x="32" y="52" width="8" height="24" rx="4" class="tc-body" opacity=".8"/></g>
        </svg>`;

    const pane = side => `
        <div class="tc-pane" data-side="${side}">
            <div class="tc-pane-head">
                <span class="tc-name"></span>
                <span class="tc-stats"><b class="tc-wpm">0</b> wpm · <b class="tc-pct">0</b>%</span>
            </div>
            <div class="tc-wall">
                <div class="tc-summit"><span class="tc-flag">🚩</span></div>
                <div class="tc-rope"></div>
                <div class="tc-climber">${climber}</div>
                <div class="tc-place hidden"></div>
            </div>
        </div>`;

    const view = {
        seatLabels: ['Left climber', 'Right climber'],

        mount(el, api) {
            this.el = el;
            // The view object is reused for every match (rematch), so clear
            // everything from the previous round — especially the paragraph.
            this.game = null;
            this.words = null;
            this.text = null;
            this._statsAt = 0;
            this.wordIdx = 0;
            this.sentPos = 0;
            this.mistakes = 0;
            this.inError = false;
            this.finishedSent = false;
            this.lastPos = [0, 0];
            this.stepFlip = [false, false];
            this.lastCount = null;
            this.overShown = null;
            this.renderedKey = '';

            el.innerHTML = `
                <div class="tc">
                    <div class="tc-clock"><span class="tc-clock-label">Get ready</span> <b class="tc-clock-time"></b></div>
                    <div class="tc-split">
                        ${pane(0)}
                        <div class="tc-vs">VS</div>
                        ${pane(1)}
                        <div class="tc-banner hidden"></div>
                    </div>
                    <div class="tc-text" aria-label="Paragraph to type"></div>
                    <div class="tc-input-row">
                        <input class="tc-input" type="text" autocomplete="off" autocorrect="off"
                               autocapitalize="off" spellcheck="false" placeholder="Type here…" enterkeyhint="next">
                    </div>
                </div>`;
            this.q = s => el.querySelector(s);
            this.input = this.q('.tc-input');
            this.input.addEventListener('input', () => this.onType(api));
            this.input.addEventListener('paste', e => e.preventDefault()); // no pasting your way up
            this.input.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });

            const loop = () => { this.tick(api); this.raf = requestAnimationFrame(loop); };
            this.raf = requestAnimationFrame(loop);
        },

        unmount() {
            cancelAnimationFrame(this.raf);
            clearTimeout(this.bannerTimer);
            this.el = null;
        },

        update(game, api) {
            this.game = game;
            const s = game.state;

            [0, 1].forEach(i => {
                const p = game.players[i];
                const paneEl = this.q(`.tc-pane[data-side="${i}"]`);
                paneEl.style.setProperty('--pc', api.safeColor(p ? p.color : '#888'));
                paneEl.classList.toggle('me', i === api.myIndex);
                this.q(`.tc-pane[data-side="${i}"] .tc-name`).textContent =
                    p ? (i === api.myIndex ? `${p.nickname} (you)` : p.nickname) : 'Empty';
            });

            if (game.phase === 'countdown' || !s) {
                this.input.disabled = true;
                this.input.placeholder = api.isPlayer ? 'Get ready…' : 'Spectating';
                return;
            }

            if (this.text !== s.text) {
                // New paragraph: start typing from scratch
                this.words = s.text.split(' ');
                this.text = s.text;
                this.wordIdx = 0;
                this.sentPos = 0;
                this.mistakes = 0;
                this.inError = false;
                this.finishedSent = false;
                this.input.value = '';
                this.input.classList.remove('bad');
            }

            // Move climbers
            [0, 1].forEach(i => {
                const pct = s.pos[i] / s.length;
                const c = this.q(`.tc-pane[data-side="${i}"] .tc-climber`);
                c.style.bottom = `calc(${(pct * 78).toFixed(2)}% + 8px)`;
                if (s.pos[i] !== this.lastPos[i]) {
                    if (s.pos[i] > this.lastPos[i]) {
                        this.stepFlip[i] = !this.stepFlip[i];
                        c.classList.toggle('step', this.stepFlip[i]);
                    }
                    this.lastPos[i] = s.pos[i];
                }
                this.q(`.tc-pane[data-side="${i}"]`).classList.toggle('summit', !!s.finishedAt[i]);
            });

            this.input.disabled = !api.isPlayer || game.phase !== 'playing';
            this.input.placeholder = api.isPlayer ? 'Type here…' : 'Spectating';
            if (!this.input.disabled && document.activeElement !== this.input && matchMedia('(hover: hover)').matches) {
                this.input.focus();
            }

            this.renderText(api);
            this.renderStats(api);
            if (game.phase === 'over') this.showResult(game, api);
        },

        // ── Typing ──
        committedChars() {
            let n = 0;
            for (let k = 0; k < this.wordIdx; k++) n += this.words[k].length + 1;
            return n;
        },

        onType(api) {
            if (!this.words || this.finishedSent) return;
            // Extra spaces before a word are harmless
            let v = this.input.value.replace(/^ +/, '');
            // Commit every finished word. Phone keyboards (autocomplete, swipe)
            // can insert several words in one go, so loop rather than check once.
            while (this.wordIdx < this.words.length - 1) {
                const w = this.words[this.wordIdx];
                if (!v.startsWith(w + ' ')) break;
                this.wordIdx++;
                v = v.slice(w.length + 1).replace(/^ +/, '');
            }
            if (this.input.value !== v) this.input.value = v;
            const cur = this.words[this.wordIdx];
            let c = 0;
            while (c < v.length && c < cur.length && v[c] === cur[c]) c++;
            const err = v.length > c;
            if (err && !this.inError) { this.mistakes++; api.sound('miss'); }
            this.inError = err;
            this.input.classList.toggle('bad', err);

            const pos = this.committedChars() + c;
            if (this.wordIdx === this.words.length - 1 && v === cur) {
                this.finishedSent = true;
                api.send({ type: 'finish', text: this.words.join(' '), mistakes: this.mistakes });
            } else if (pos > this.sentPos) {
                this.sentPos = pos;
                api.send({ type: 'progress', pos, mistakes: this.mistakes });
            }
            this.renderText(api, true);
        },

        // ── Drawing ──
        renderText(api, force) {
            const s = this.game && this.game.state;
            if (!s) return;
            const mine = api.myIndex;
            const committed = this.committedChars();
            const typed = mine !== -1 ? this.input.value : '';
            let good = 0;
            const cur = this.words[this.wordIdx] || '';
            while (good < typed.length && good < cur.length && typed[good] === cur[good]) good++;
            const myPos = mine !== -1 ? committed + good : -1;
            const errEnd = mine !== -1 ? committed + Math.min(typed.length, cur.length) : -1;

            const key = `${s.pos.join()}|${myPos}|${errEnd}|${this.wordIdx}|${typed.length}`;
            if (!force && key === this.renderedKey) return;
            this.renderedKey = key;

            const t = s.text;
            let html = '';
            for (let i = 0; i < t.length; i++) {
                const cls = [];
                if (mine !== -1) {
                    if (i < myPos) cls.push('done');
                    else if (i < errEnd && typed.length > good) cls.push('err');
                    if (i === myPos) cls.push('cur');
                }
                // Markers showing where each climber is
                [0, 1].forEach(p => { if (p !== mine && i === s.pos[p] && !s.finishedAt[p]) cls.push(`m${p}`); });
                if (mine === -1 && i < Math.max(s.pos[0], s.pos[1])) cls.push('seen');
                const ch = t[i] === ' ' ? '&nbsp;<wbr>' : api.esc(t[i]);
                html += cls.length ? `<span class="${cls.join(' ')}">${ch}</span>` : ch;
            }
            const box = this.q('.tc-text');
            box.innerHTML = html;
            box.style.setProperty('--c0', api.safeColor(this.game.players[0] ? this.game.players[0].color : '#888'));
            box.style.setProperty('--c1', api.safeColor(this.game.players[1] ? this.game.players[1].color : '#888'));
            const cursor = box.querySelector('.cur') || box.querySelector('.m0, .m1');
            if (cursor) {
                const top = cursor.offsetTop - box.offsetTop;
                if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 30) box.scrollTop = top - 20;
            }
        },

        stats(i, now) {
            const s = this.game.state;
            const end = s.finishedAt[i] || s.endedAt || now;
            const mins = Math.max((end - s.startedAt) / 60000, 1 / 60);
            const wpm = Math.round((s.pos[i] / 5) / mins);
            const acc = s.pos[i] + s.mistakes[i] > 0 ? Math.round((s.pos[i] / (s.pos[i] + s.mistakes[i])) * 100) : 100;
            const pct = Math.round((s.pos[i] / s.length) * 100);
            return { wpm, acc, pct, secs: (end - s.startedAt) / 1000 };
        },

        renderStats(api) {
            const now = api.serverNow();
            [0, 1].forEach(i => {
                const st = this.stats(i, now);
                this.q(`.tc-pane[data-side="${i}"] .tc-wpm`).textContent = st.wpm;
                this.q(`.tc-pane[data-side="${i}"] .tc-pct`).textContent = st.pct;
            });
        },

        tick(api) {
            if (!this.el || !this.game) return;
            const g = this.game, now = api.serverNow();
            const label = this.q('.tc-clock-label'), time = this.q('.tc-clock-time');
            const fmt = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

            if (g.phase === 'countdown' && g.countdownEndsAt) {
                const n = Math.max(1, Math.ceil((g.countdownEndsAt - now) / 1000));
                if (n !== this.lastCount) { this.lastCount = n; api.sound('tick'); }
                label.textContent = 'Starting in';
                time.textContent = n;
                this.q('.tc-text').innerHTML = `<div class="tc-count">${n}</div>`;
                return;
            }
            if (this.lastCount !== null && g.phase === 'playing') { this.lastCount = null; api.sound('go'); }

            const s = g.state;
            if (!s) return;
            if (g.phase === 'over') { label.textContent = 'Finished'; time.textContent = fmt((s.endedAt || now) - s.startedAt); return; }
            if (s.deadline) {
                label.textContent = 'Time left';
                time.textContent = fmt(s.deadline - now);
                time.classList.toggle('low', s.deadline - now < 10000);
            } else {
                label.textContent = 'Time';
                time.textContent = fmt(now - s.startedAt);
            }
            if (!this._statsAt || now - this._statsAt > 500) { this._statsAt = now; this.renderStats(api); }
        },

        showResult(game, api) {
            if (this.overShown === game.instanceId) return;
            this.overShown = game.instanceId;
            this.input.disabled = true;
            const r = game.result || {};
            const names = game.players.map(p => p ? p.nickname : 'Player');
            const now = api.serverNow();
            const st = [this.stats(0, now), this.stats(1, now)];
            const draw = r.winner == null;
            const youWon = !draw && r.winner === api.myIndex;
            const youLost = !draw && api.isPlayer && r.winner !== api.myIndex;
            const title = draw ? '🤝 It\'s a draw!' : youWon ? '🏆 You reached the top!' : youLost ? '😮‍💨 So close!' : `🏆 ${names[r.winner]} wins!`;
            const sub = {
                summit: draw ? '' : `${names[r.winner]} finished the paragraph first`,
                'time-up': draw ? 'Time\'s up — you\'re at the same height' : `Time's up — ${names[r.winner]} climbed higher`,
                'opponent-left': 'Opponent left the game'
            }[r.reason] || '';

            if (!draw) {
                const place = this.q(`.tc-pane[data-side="${r.winner}"] .tc-place`);
                place.textContent = '🏆 Winner';
                place.classList.remove('hidden');
            }
            this.bannerTimer = setTimeout(() => {
                if (!this.el) return;
                const banner = this.q('.tc-banner');
                banner.innerHTML = `
                    <div class="tc-banner-title">${api.esc(title)}</div>
                    <div class="tc-banner-sub">${api.esc(sub)}</div>
                    <table class="td-stats">
                        <tr><th></th><th>${api.esc(names[0])}</th><th>${api.esc(names[1])}</th></tr>
                        <tr><td>Speed</td><td>${st[0].wpm} wpm</td><td>${st[1].wpm} wpm</td></tr>
                        <tr><td>Accuracy</td><td>${st[0].acc}%</td><td>${st[1].acc}%</td></tr>
                        <tr><td>Climbed</td><td>${st[0].pct}%</td><td>${st[1].pct}%</td></tr>
                    </table>`;
                banner.classList.remove('hidden');
                api.sound(youLost ? 'lose' : 'win');
            }, 900); // let the winner's climber reach the flag first
        }
    };

    window.MusicJamGames.register('type-climb', view);
})();
