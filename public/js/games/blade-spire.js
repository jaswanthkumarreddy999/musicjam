// ── Blade Spire — client view ────────────────────────────────────
// A canvas split down the middle of a stone spire: your face of the spire
// on the left, your partner's on the right, each with its own camera. Hold
// the button / Space / the screen to keep throwing knives and climbing.

(function () {
    const STEP_HIT = 0.72;
    const THROW_EVERY = 120;   // ms between throws while holding
    const ROCKET_MS = 1500;
    const POWER = {
        rocket: { icon: '🚀', color: '#ff8a3c', label: 'ROCKET!' },
        shield: { icon: '🛡️', color: '#4cc9f0', label: 'SHIELD' },
        double: { icon: '⚡', color: '#ffd23f', label: 'DOUBLE STEP' },
        freeze: { icon: '❄️', color: '#9fe8ff', label: 'FREEZE!' },
        gift:   { icon: '🎁', color: '#e040fb', label: 'BOMB SENT!' }
    };

    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
    const mix = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], t))).join(',')})`; };
    const hash = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x); };
    const bombY = (b, t) => b.c + b.a * Math.sin(((t - b.t0) / b.p) * Math.PI * 2 + b.ph);
    const easeOut = t => 1 - Math.pow(1 - t, 3);

    // Clouds and far islands at fixed spots, shared by both sides
    const CLOUDS = Array.from({ length: 26 }, (_, i) => ({ step: 4 + i * 4.3 + hash(i, 1) * 3, x: hash(i, 2), s: 0.7 + hash(i, 3) * 0.8 }));
    const STARS = Array.from({ length: 70 }, (_, i) => ({ x: hash(i, 7), y: hash(i, 8), r: 0.5 + hash(i, 9) * 1.3, tw: hash(i, 10) * 6 }));

    const view = {
        seatLabels: ['Left climber', 'Right climber'],

        mount(el, api) {
            this.el = el;
            this.api = api;
            this.game = null;
            this.flip = false;
            this.sides = [this.freshSide(), this.freshSide()]; // by owner index
            this.flights = [];
            this.parts = [];
            this.pops = [];
            this.lastEventId = null;
            this.holding = false;
            this.lastAttempt = 0;
            this.localH = 0;
            this.overShown = null;
            this.lastCount = null;
            this.fireworksUntil = 0;

            el.innerHTML = `
                <div class="bs">
                    <div class="bs-hud">
                        <div class="bs-side" data-view="0"><div class="bs-pname"></div><div class="bs-meter"><i></i></div><div class="bs-chips"></div></div>
                        <div class="bs-mid"><span class="bs-clock-label">Get ready</span><b class="bs-clock"></b></div>
                        <div class="bs-side right" data-view="1"><div class="bs-pname"></div><div class="bs-meter"><i></i></div><div class="bs-chips"></div></div>
                    </div>
                    <div class="bs-stage">
                        <canvas class="bs-canvas"></canvas>
                        <div class="bs-count"></div>
                        <div class="bs-banner hidden"></div>
                    </div>
                    <button class="bs-throw" type="button"><span class="bs-throw-icon">🗡️</span><span class="bs-throw-text">Hold to throw</span><small>Space / hold the screen</small></button>
                </div>`;
            this.q = s => el.querySelector(s);
            this.canvas = this.q('.bs-canvas');
            this.cx2d = this.canvas.getContext('2d');
            this.stage = this.q('.bs-stage');

            const down = e => { if (e.button > 0) return; e.preventDefault(); this.setHold(true); };
            const up = () => this.setHold(false);
            this.stage.addEventListener('pointerdown', down);
            this.q('.bs-throw').addEventListener('pointerdown', down);
            this.onUp = up;
            window.addEventListener('pointerup', up);
            window.addEventListener('pointercancel', up);
            window.addEventListener('blur', up);
            this.onKey = e => {
                if (e.target.matches && e.target.matches('input, textarea, select')) return;
                if (e.code !== 'Space' && e.code !== 'ArrowUp') return;
                e.preventDefault();
                this.setHold(e.type === 'keydown');
            };
            document.addEventListener('keydown', this.onKey);
            document.addEventListener('keyup', this.onKey);

            this.ro = new ResizeObserver(() => this.resize());
            this.ro.observe(this.stage);
            this.resize();

            this.lastFrame = performance.now();
            const loop = t => {
                this.raf = requestAnimationFrame(loop);
                try { this.frame(t); } catch (err) { if (!this._warned) { this._warned = true; console.error(err); } }
            };
            this.raf = requestAnimationFrame(loop);
        },

        unmount() {
            cancelAnimationFrame(this.raf);
            this.ro && this.ro.disconnect();
            window.removeEventListener('pointerup', this.onUp);
            window.removeEventListener('pointercancel', this.onUp);
            window.removeEventListener('blur', this.onUp);
            document.removeEventListener('keydown', this.onKey);
            document.removeEventListener('keyup', this.onKey);
            clearTimeout(this.bannerTimer);
            clearInterval(this.holdTimer);
            this.el = null;
        },

        freshSide() {
            return { hDisp: 0, cam: 0, hopT: 0, throwT: 0, shake: 0, shakeMag: 0, combo: 0, lastStick: 0, dead: null, fallFrom: null, cheer: 0 };
        },

        resize() {
            const r = this.stage.getBoundingClientRect();
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            this.W = Math.max(200, r.width); this.H = Math.max(200, r.height);
            this.canvas.width = Math.round(this.W * dpr); this.canvas.height = Math.round(this.H * dpr);
            this.canvas.style.width = `${this.W}px`; this.canvas.style.height = `${this.H}px`;
            this.cx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
            this.SP = clamp(this.H / 13, 20, 34);              // pixels per step
            this.TW = clamp(this.W * 0.2, 84, 160);             // spire width
            this.groundY = this.H - 44;
        },

        me() { return this.api.myIndex; },
        ownerAt(v) { return this.flip ? 1 - v : v; },

        update(game, api) {
            this.game = game;
            this.api = api;
            this.flip = api.myIndex === 1;
            const s = game.state;
            this.colors = [0, 1].map(o => api.safeColor(game.players[o] ? game.players[o].color : '#888'));

            if (s) {
                if (this.lastEventId === null) this.lastEventId = s.events.length ? s.events[s.events.length - 1].id : 0;
                // Our own prediction gives way to the server when it disagrees for a moment
                const me = this.me();
                if (me !== -1) {
                    if (s.h[me] >= this.localH || performance.now() - this.lastAttempt > 350) this.localH = s.h[me];
                }
                this.playEvents(s);
            } else {
                this.localH = 0;
            }
            this.renderHud();
            this.q('.bs').classList.toggle('spectating', !api.isPlayer);
            this.q('.bs-throw').disabled = !api.isPlayer || game.phase !== 'playing';
            if (game.phase === 'over') { this.setHold(false); this.showResult(game, api); }
        },

        // ── Input ──
        setHold(on) {
            if (on && (!this.game || this.game.phase !== 'playing' || this.me() === -1)) on = false;
            this.holding = on;
            this.q('.bs-throw') && this.q('.bs-throw').classList.toggle('active', on);
            clearInterval(this.holdTimer);
            if (on) {
                if (performance.now() - this.lastAttempt >= THROW_EVERY) this.attempt();
                this.holdTimer = setInterval(() => { if (this.holding && performance.now() - this.lastAttempt >= THROW_EVERY - 5) this.attempt(); }, 20);
            }
        },

        attempt() {
            const g = this.game, s = g && g.state, me = this.me();
            if (!s || g.phase !== 'playing' || me === -1) return;
            const now = this.api.serverNow();
            this.lastAttempt = performance.now();
            if (now < s.frozenUntil[me] || now < s.stunnedUntil[me] || now < s.rocketUntil[me]) return;
            const steps = now < s.doubleUntil[me] ? 2 : 1;
            const from = Math.max(this.localH, s.h[me]);
            if (from >= s.top) return;
            this.api.send({ type: 'throw' });
            this.localH = Math.min(s.top, from + steps);
            const side = this.sides[me];
            side.throwT = performance.now();
            this.flights.push({ owner: me, to: this.localH, from: side.hDisp, t0: performance.now(), dur: 110, landed: false });
        },

        // ── Server events → effects ──
        playEvents(s) {
            const me = this.me();
            for (const ev of s.events) {
                if (ev.id <= this.lastEventId) continue;
                this.lastEventId = ev.id;
                const side = this.sides[ev.side];
                const nowP = performance.now();
                if (ev.type === 'stick') {
                    if (ev.side !== me) {
                        side.throwT = nowP;
                        this.flights.push({ owner: ev.side, to: ev.h, from: side.hDisp, t0: nowP, dur: 110, landed: false });
                    }
                    side.combo = nowP - side.lastStick < 450 ? side.combo + 1 : 1;
                    side.lastStick = nowP;
                    if (side.combo >= 3 && side.combo % 1 === 0) this.pop(ev.side, -30, ev.h + 0.6, `+${side.combo}`, '#ff3d7f', side.combo >= 10 ? 1.5 : 1.1);
                } else if (ev.type === 'power') {
                    const P = POWER[ev.power];
                    this.burst(ev.side, 18, ev.h, 22, 'spark', P.color);
                    this.pop(ev.side, -10, ev.h + 1.2, `${P.icon} ${P.label}`, P.color, 1);
                    this.api.sound(ev.power === 'rocket' ? 'whoosh' : ev.power === 'freeze' ? 'freeze' : 'power');
                    if (ev.power === 'freeze') {
                        const other = 1 - ev.side;
                        this.burst(other, 26, this.sides[other].hDisp + 0.6, 18, 'ice', '#dff8ff');
                    }
                    if (ev.power === 'gift') {
                        const other = 1 - ev.side;
                        this.pop(other, -10, this.sides[other].hDisp + 2.5, '💣 Incoming!', '#e040fb', 0.9);
                    }
                } else if (ev.type === 'boom') {
                    this.explode(ev.side, 13, ev.h);
                } else if (ev.type === 'shieldpop') {
                    this.burst(ev.side, 13, ev.h, 18, 'spark', '#ffb347');
                    this.burst(ev.side, 26, side.hDisp + 0.6, 22, 'shard', '#9be7ff');
                    this.pop(ev.side, -10, ev.h + 1, '🛡️ Saved!', '#4cc9f0', 1);
                    this.api.sound('boom');
                } else if (ev.type === 'fall') {
                    side.fallFrom = { from: ev.from, t0: nowP };
                    side.hDisp = ev.to;
                    if (ev.side === me) this.localH = ev.to;
                    this.pop(ev.side, -20, ev.to + 1.4, 'Ouch!', '#ffd166', 1);
                }
            }
        },

        // ── Particles ──
        burst(owner, ox, step, n, type, color) {
            for (let k = 0; k < n; k++) {
                const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 220;
                this.parts.push({
                    owner, ox, step, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (type === 'chip' ? 80 : 0),
                    life: 0, max: 0.5 + Math.random() * 0.6, type, color,
                    size: type === 'smoke' ? 8 + Math.random() * 10 : type === 'fire' ? 6 + Math.random() * 10 : 2 + Math.random() * 3,
                    rot: Math.random() * 6, dx: 0, dy: 0
                });
            }
        },

        pop(owner, ox, step, text, color, scale) {
            this.pops.push({ owner, ox, step, text, color, scale, t0: performance.now() });
        },

        explode(owner, ox, step) {
            this.burst(owner, ox, step, 26, 'fire', '#ff8a2e');
            this.burst(owner, ox, step, 14, 'smoke', '#555');
            this.burst(owner, ox, step, 16, 'chip', '#9a8f86');
            this.burst(owner, ox, step, 20, 'spark', '#ffe27a');
            this.parts.push({ owner, ox, step, vx: 0, vy: 0, life: 0, max: 0.45, type: 'ring', size: 10, dx: 0, dy: 0 });
            this.parts.push({ owner, ox, step, vx: 0, vy: 0, life: 0, max: 0.35, type: 'flash', size: 10, dx: 0, dy: 0 });
            const side = this.sides[owner];
            side.shake = performance.now(); side.shakeMag = 10;
            this.api.sound('boom');
        },

        // ── Frame ──
        frame(t) {
            if (!this.el) return;
            const dt = Math.min(0.05, (t - this.lastFrame) / 1000);
            this.lastFrame = t;
            this.tickClock();

            const g = this.game;
            const s = g && g.state;
            const top = s ? s.top : (g ? g.settings.height : 60);
            const sNow = this.api.serverNow();

            // Ease each climber toward their height; rockets glide smoothly
            for (let o = 0; o < 2; o++) {
                const side = this.sides[o];
                let target = s ? s.h[o] : 0;
                if (s && o === this.me() && !side.dead) target = Math.max(target, this.localH);
                if (s && sNow < s.rocketUntil[o]) {
                    const p = clamp(1 - (s.rocketUntil[o] - sNow) / ROCKET_MS, 0, 1);
                    side.hDisp = lerp(s.rocketFrom[o], s.h[o], easeOut(p));
                    if (Math.random() < 0.9) this.rocketTrail(o);
                } else {
                    const before = side.hDisp;
                    side.hDisp += (target - side.hDisp) * Math.min(1, dt * 16);
                    if (Math.abs(target - side.hDisp) < 0.01) side.hDisp = target;
                    if (side.hDisp > before + 0.02) side.hopT = t;
                }
                // Camera keeps the climber about a third of the way up
                const view = this.H / this.SP;
                const want = clamp(side.hDisp - view * 0.3, 0, Math.max(0, top + 8 - view));
                side.cam += (want - side.cam) * Math.min(1, dt * 6);
            }

            // Particles
            for (const p of this.parts) {
                p.life += dt;
                if (p.type === 'chip' || p.type === 'spark' || p.type === 'shard' || p.type === 'ice' || p.type === 'confetti') p.vy += 520 * dt;
                if (p.type === 'smoke') { p.vy -= 30 * dt; p.vx *= 0.96; }
                if (p.type === 'fire') { p.vx *= 0.9; p.vy *= 0.9; }
                if (p.type === 'flame') { p.vx *= 0.94; }
                p.dx += p.vx * dt; p.dy += p.vy * dt;
            }
            this.parts = this.parts.filter(p => p.life < p.max);
            this.pops = this.pops.filter(p => t - p.t0 < 1100);

            // Fireworks for the winner
            if (t < this.fireworksUntil && Math.random() < 0.08) {
                const o = this.winner;
                const side = this.sides[o];
                const colors = ['#ffd166', '#ef476f', '#06d6a0', '#4cc9f0', '#ffffff', this.colors[o]];
                this.burst(o, -40 - Math.random() * 120, side.hDisp + 2 + Math.random() * 6, 26, 'confetti', colors[Math.floor(Math.random() * colors.length)]);
            }

            this.draw(t, s, top, sNow);
        },

        rocketTrail(o) {
            const side = this.sides[o];
            this.parts.push({ owner: o, ox: 26 + (Math.random() - 0.5) * 6, step: side.hDisp - 0.2, vx: (Math.random() - 0.5) * 40, vy: 140 + Math.random() * 80, life: 0, max: 0.35 + Math.random() * 0.2, type: 'flame', size: 6 + Math.random() * 6, dx: 0, dy: 0 });
            if (Math.random() < 0.4) this.parts.push({ owner: o, ox: 26, step: side.hDisp - 0.4, vx: (Math.random() - 0.5) * 30, vy: 60, life: 0, max: 0.9, type: 'smoke', size: 8 + Math.random() * 8, dx: 0, dy: 0 });
        },

        // ── Drawing ──
        draw(t, s, top, sNow) {
            const c = this.cx2d, W = this.W, H = this.H, cx = W / 2;
            c.clearRect(0, 0, W, H);
            for (let v = 0; v < 2; v++) {
                const o = this.ownerAt(v);
                const side = this.sides[o];
                const d = v === 0 ? 1 : -1;
                c.save();
                c.beginPath();
                c.rect(v === 0 ? 0 : cx, 0, v === 0 ? cx : W - cx, H);
                c.clip();
                if (side.shake && t - side.shake < 450) {
                    const k = (1 - (t - side.shake) / 450) * side.shakeMag;
                    c.translate((Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
                }
                this.drawSide(c, v, o, d, side, t, s, top, sNow);
                c.restore();
            }
            // The seam where the two faces meet: a thin glowing line
            const gr = c.createLinearGradient(cx - 6, 0, cx + 6, 0);
            gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,240,200,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
            c.fillStyle = gr; c.fillRect(cx - 6, 0, 12, H);
        },

        sy(side, step) { return this.groundY - (step - side.cam) * this.SP; },

        drawSide(c, v, o, d, side, t, s, top, sNow) {
            const W = this.W, H = this.H, cx = W / 2, SP = this.SP, TW = this.TW;
            const faceX = cx - d * TW / 2;
            const X = ox => faceX - d * ox;           // ox > 0 = away from the spire
            const Y = step => this.sy(side, step);
            const prog = clamp(side.cam / Math.max(1, top), 0, 1);
            const x0 = v === 0 ? 0 : cx, x1 = v === 0 ? cx : W;

            // Sky: sunset at the bottom, starry night near the top
            const sky = c.createLinearGradient(0, 0, 0, H);
            sky.addColorStop(0, mix('#3b2b6e', '#060a22', prog));
            sky.addColorStop(0.55, mix('#c2577b', '#1c1d57', prog));
            sky.addColorStop(1, mix('#f7a75a', '#47398a', prog));
            c.fillStyle = sky; c.fillRect(x0, 0, x1 - x0, H);
            const starA = clamp((prog - 0.15) * 1.6, 0, 1);
            if (starA > 0) {
                for (const st of STARS) {
                    const sx = x0 + st.x * (x1 - x0), syy = st.y * H * 0.85;
                    c.globalAlpha = starA * (0.5 + 0.5 * Math.sin(t / 600 + st.tw));
                    c.fillStyle = '#fff';
                    c.beginPath(); c.arc(sx, syy, st.r, 0, Math.PI * 2); c.fill();
                }
                c.globalAlpha = 1;
            }
            // Sun sinking as you climb
            const sunY = this.groundY - 40 + side.cam * SP * 0.25;
            if (sunY < H + 60) {
                const sunX = v === 0 ? x0 + (x1 - x0) * 0.28 : x0 + (x1 - x0) * 0.72;
                const sg = c.createRadialGradient(sunX, sunY, 4, sunX, sunY, 90);
                sg.addColorStop(0, 'rgba(255,240,190,.95)'); sg.addColorStop(0.25, 'rgba(255,190,110,.6)'); sg.addColorStop(1, 'rgba(255,150,80,0)');
                c.fillStyle = sg; c.fillRect(sunX - 90, sunY - 90, 180, 180);
            }
            // Clouds (parallax)
            for (const cl of CLOUDS) {
                const yy = this.groundY - (cl.step - side.cam * 0.6) * SP;
                if (yy < -40 || yy > H + 40) continue;
                const xx = x0 + ((cl.x + t / 90000 * (v === 0 ? 1 : -1)) % 1 + 1) % 1 * (x1 - x0);
                this.cloud(c, xx, yy, cl.s * SP * 0.9, prog);
            }

            // Sea and island at the bottom
            const g0 = Y(0);
            if (g0 < H + 80) {
                const sea = c.createLinearGradient(0, g0 - 6, 0, H + 40);
                sea.addColorStop(0, '#3fa7c9'); sea.addColorStop(1, '#1d5f86');
                c.fillStyle = sea; c.fillRect(x0, g0 - 4, x1 - x0, H - g0 + 80);
                c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1.5;
                for (let k = 0; k < 5; k++) {
                    const wy = g0 + 6 + k * 9, off = (t / 30 + k * 40) % 60;
                    c.beginPath();
                    for (let xx = x0 - 60 + off; xx < x1; xx += 60) { c.moveTo(xx, wy); c.quadraticCurveTo(xx + 15, wy - 3, xx + 30, wy); }
                    c.stroke();
                }
                // Island
                c.fillStyle = '#e8cf95';
                c.beginPath(); c.ellipse(cx, g0 + 10, TW * 1.9, 20, 0, 0, Math.PI * 2); c.fill();
                c.fillStyle = '#5db552';
                c.beginPath(); c.ellipse(cx, g0 + 4, TW * 1.6, 13, 0, 0, Math.PI * 2); c.fill();
                c.fillStyle = '#4a9a42';
                c.beginPath(); c.ellipse(cx, g0 + 7, TW * 1.6, 9, 0, 0, Math.PI); c.fill();
                // a few flowers and rocks
                for (let k = 0; k < 6; k++) {
                    const fx = cx + (hash(k, 3) - 0.5) * TW * 2.8, fy = g0 + 2 + hash(k, 4) * 6;
                    c.fillStyle = ['#ff8fb1', '#ffe066', '#ffffff'][k % 3];
                    c.beginPath(); c.arc(fx, fy, 2.2, 0, Math.PI * 2); c.fill();
                }
            }

            this.drawSpire(c, side, t, top, faceX, d);

            if (s) {
                // Bomb rails, orbs, bombs
                for (const b of s.bombs[o]) {
                    const y1 = Y(b.c - b.a), y2 = Y(b.c + b.a);
                    if (y1 < -20 || y2 > H + 20) continue;
                    c.strokeStyle = 'rgba(40,20,10,.35)'; c.lineWidth = 2; c.setLineDash([3, 5]);
                    c.beginPath(); c.moveTo(X(13), y1); c.lineTo(X(13), y2); c.stroke(); c.setLineDash([]);
                }
                for (const orb of s.orbs[o]) {
                    if (orb.taken) continue;
                    const yy = Y(orb.h) + Math.sin(t / 300 + orb.h) * 3;
                    if (yy < -30 || yy > H + 30) continue;
                    this.orb(c, X(24), yy, SP * 0.48, POWER[orb.type], t);
                }
                const me = this.me();
                const nextStep = (o === me ? Math.max(this.localH, s.h[o]) : s.h[o]) + 1;
                let danger = false;
                for (const b of s.bombs[o]) {
                    const by = bombY(b, sNow);
                    const yy = Y(by);
                    if (yy < -30 || yy > H + 30) continue;
                    const near = Math.abs(by - nextStep) < STEP_HIT + 0.55;
                    if (near) danger = true;
                    this.bomb(c, X(13), yy, SP * 0.44, t, near, b.g);
                }
                // Where your next knife goes: green = safe, red = bomb in the way
                if (!side.dead && nextStep <= top && sNow >= (s.frozenUntil[o] || 0)) {
                    const yy = Y(nextStep);
                    c.globalAlpha = 0.5 + 0.2 * Math.sin(t / 120);
                    c.fillStyle = danger ? '#ff3b3b' : 'rgba(120,255,160,.9)';
                    c.beginPath(); c.ellipse(faceX - d * 2, yy, 4, 3, 0, 0, Math.PI * 2); c.fill();
                    c.globalAlpha = 1;
                    if (danger && o === me) {
                        c.fillStyle = '#ff3b3b'; c.font = `900 ${Math.round(SP * 0.7)}px system-ui, sans-serif`;
                        c.textAlign = 'center'; c.fillText('!', X(-14), yy + SP * 0.25);
                    }
                }
            }

            // Knives up to the climber
            const hKnives = Math.floor(side.hDisp + 0.0001);
            const firstVis = Math.max(1, Math.floor(side.cam) - 1), lastVis = Math.min(hKnives, Math.ceil(side.cam + this.H / SP) + 1);
            for (let k = firstVis; k <= lastVis; k++) this.knife(c, faceX, Y(k), d, this.colors[o], 0.12 + hash(k, o) * 0.1);

            // Flying knives
            for (const f of this.flights) {
                if (f.owner !== o) continue;
                const p = clamp((t - f.t0) / f.dur, 0, 1);
                const sx0 = X(30), sy0 = Y(f.from) - SP * 1.1;
                const sx1 = faceX, sy1 = Y(f.to);
                const xx = lerp(sx0, sx1, p), yy = lerp(sy0, sy1, p) - Math.sin(p * Math.PI) * SP * 0.6;
                c.save(); c.translate(xx, yy); c.scale(d, 1); c.rotate(p * Math.PI * 3);
                this.knifeShape(c, this.colors[o]);
                c.restore();
                if (p >= 1 && !f.landed) {
                    f.landed = true;
                    this.burst(o, 2, f.to, 6, 'chip', '#a59a8f');
                    this.burst(o, 2, f.to, 5, 'spark', '#fff2b0');
                    if (o === this.me()) this.api.sound('thunk');
                }
            }
            this.flights = this.flights.filter(f => t - f.t0 < f.dur + 30);

            // Climber
            this.climber(c, o, side, faceX, d, t, s, sNow);

            // Particles and popups
            for (const p of this.parts) {
                if (p.owner !== o) continue;
                const k = p.life / p.max;
                const px = X(p.ox) + p.dx * (p.type === 'ring' || p.type === 'flash' ? 0 : 1), py = Y(p.step) + p.dy;
                c.globalAlpha = 1 - k;
                if (p.type === 'fire') {
                    const r = p.size * (1 + k * 1.5);
                    const fg = c.createRadialGradient(px, py, 0, px, py, r);
                    fg.addColorStop(0, '#fff6c8'); fg.addColorStop(0.4, '#ffb347'); fg.addColorStop(1, 'rgba(230,60,20,0)');
                    c.fillStyle = fg; c.beginPath(); c.arc(px, py, r, 0, Math.PI * 2); c.fill();
                } else if (p.type === 'flame') {
                    const r = p.size * (1 - k * 0.6);
                    const fg = c.createRadialGradient(px, py, 0, px, py, r);
                    fg.addColorStop(0, '#fffbe0'); fg.addColorStop(0.45, '#ffb347'); fg.addColorStop(1, 'rgba(255,80,30,0)');
                    c.fillStyle = fg; c.beginPath(); c.arc(px, py, r, 0, Math.PI * 2); c.fill();
                } else if (p.type === 'smoke') {
                    c.globalAlpha = (1 - k) * 0.5;
                    c.fillStyle = '#6b6670'; c.beginPath(); c.arc(px, py, p.size * (1 + k * 1.4), 0, Math.PI * 2); c.fill();
                } else if (p.type === 'ring') {
                    c.strokeStyle = '#ffe6a8'; c.lineWidth = 4 * (1 - k);
                    c.beginPath(); c.arc(px, py, 10 + k * SP * 3, 0, Math.PI * 2); c.stroke();
                } else if (p.type === 'flash') {
                    const fg = c.createRadialGradient(px, py, 0, px, py, SP * 3);
                    fg.addColorStop(0, 'rgba(255,255,230,.95)'); fg.addColorStop(1, 'rgba(255,200,120,0)');
                    c.fillStyle = fg; c.beginPath(); c.arc(px, py, SP * 3, 0, Math.PI * 2); c.fill();
                } else if (p.type === 'confetti' || p.type === 'shard' || p.type === 'ice' || p.type === 'chip') {
                    c.save(); c.translate(px, py); c.rotate(p.rot + p.life * 8);
                    c.fillStyle = p.color;
                    if (p.type === 'confetti') c.fillRect(-3, -1.5, 6, 3);
                    else if (p.type === 'chip') c.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.8);
                    else { c.beginPath(); c.moveTo(0, -p.size * 1.5); c.lineTo(p.size * 0.7, 0); c.lineTo(0, p.size * 1.5); c.lineTo(-p.size * 0.7, 0); c.fill(); }
                    c.restore();
                } else { // spark
                    c.strokeStyle = p.color; c.lineWidth = 2;
                    c.beginPath(); c.moveTo(px, py); c.lineTo(px - p.vx * 0.03, py - p.vy * 0.03); c.stroke();
                }
                c.globalAlpha = 1;
            }
            for (const p of this.pops) {
                if (p.owner !== o) continue;
                const k = (t - p.t0) / 1100;
                const px = X(p.ox), py = Y(p.step) - k * 40;
                c.globalAlpha = k < 0.75 ? 1 : 1 - (k - 0.75) * 4;
                const size = Math.round(SP * 0.62 * p.scale * (k < 0.12 ? 0.6 + k * 3.4 : 1));
                c.font = `900 ${size}px system-ui, sans-serif`;
                c.textAlign = 'center';
                c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,.45)'; c.strokeText(p.text, px, py);
                c.fillStyle = p.color; c.fillText(p.text, px, py);
                c.globalAlpha = 1;
            }

            // Frozen: a cold blue wash over this side
            if (s && sNow < s.frozenUntil[o]) {
                c.fillStyle = 'rgba(150,220,255,.12)'; c.fillRect(x0, 0, x1 - x0, H);
            }
        },

        cloud(c, x, y, r, prog) {
            c.fillStyle = `rgba(255,${Math.round(lerp(236, 220, prog))},${Math.round(lerp(230, 255, prog))},${lerp(0.8, 0.35, prog)})`;
            c.beginPath();
            c.arc(x, y, r * 0.6, 0, Math.PI * 2);
            c.arc(x + r * 0.55, y + r * 0.1, r * 0.45, 0, Math.PI * 2);
            c.arc(x - r * 0.55, y + r * 0.12, r * 0.42, 0, Math.PI * 2);
            c.arc(x + r * 0.15, y - r * 0.3, r * 0.45, 0, Math.PI * 2);
            c.fill();
        },

        drawSpire(c, side, t, top, faceX, d) {
            const SP = this.SP, TW = this.TW, cx = this.W / 2, H = this.H;
            const left = cx - TW / 2;
            const Y = step => this.sy(side, step);
            const firstRow = Math.max(0, Math.floor((side.cam - 2) / 2));
            const lastRow = Math.min(Math.ceil((top + 1) / 2), Math.ceil((side.cam + H / SP + 2) / 2));
            for (let r = firstRow; r <= lastRow; r++) {
                const yBottom = Y(r * 2), yTop = Y(r * 2 + 2);
                const off = r % 2 ? TW / 4 : 0;
                for (let i = -1; i < 3; i++) {
                    let bx = left + i * TW / 2 + off, bw = TW / 2;
                    if (bx < left) { bw -= left - bx; bx = left; }
                    if (bx + bw > left + TW) bw = left + TW - bx;
                    if (bw <= 0) continue;
                    const n = hash(r, i);
                    c.fillStyle = `hsl(${26 + n * 14}, ${12 + n * 8}%, ${50 + n * 14}%)`;
                    c.fillRect(bx, yTop, bw, yBottom - yTop);
                    c.strokeStyle = 'rgba(70,52,40,.55)'; c.lineWidth = 1.5;
                    c.strokeRect(bx + 0.75, yTop + 0.75, bw - 1.5, yBottom - yTop - 1.5);
                    // top highlight
                    c.fillStyle = 'rgba(255,240,220,.14)'; c.fillRect(bx + 1.5, yTop + 1.5, bw - 3, 3);
                    if (n > 0.82) { // moss
                        c.fillStyle = 'rgba(90,150,70,.75)';
                        c.beginPath(); c.ellipse(bx + bw * 0.4, yBottom - 3, bw * 0.28, 4, 0, 0, Math.PI * 2); c.fill();
                    }
                }
                // Rune band every 10 steps, with the height written on each face
                if ((r * 2) % 10 === 0 && r > 0) {
                    const yy = Y(r * 2);
                    c.fillStyle = 'rgba(40,30,60,.55)'; c.fillRect(left, yy - 4, TW, 8);
                    c.fillStyle = `rgba(120,230,255,${0.55 + 0.3 * Math.sin(t / 400 + r)})`;
                    c.fillRect(left + 4, yy - 1, TW - 8, 2);
                    c.font = `800 ${Math.round(SP * 0.45)}px system-ui, sans-serif`;
                    c.textAlign = 'center';
                    c.fillStyle = 'rgba(255,255,255,.75)';
                    c.fillText(`${r * 2}`, faceX + d * 18, yy - 7);
                }
            }
            // Round shading so it reads as a column
            const yTopSpire = Y(top + 1);
            const shade = c.createLinearGradient(left, 0, left + TW, 0);
            shade.addColorStop(0, 'rgba(0,0,0,.42)'); shade.addColorStop(0.35, 'rgba(255,255,255,.08)');
            shade.addColorStop(0.6, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,.45)');
            c.fillStyle = shade; c.fillRect(left, Math.max(-10, yTopSpire), TW, Math.min(H + 20, Y(0) + 10) - Math.max(-10, yTopSpire));

            // The crown at the top: battlements and a glowing beacon
            if (yTopSpire > -120) {
                c.fillStyle = '#8f7f70';
                c.fillRect(left - 8, yTopSpire - 6, TW + 16, 10);
                for (let k = 0; k < 5; k++) c.fillRect(left - 8 + k * (TW + 16) / 4.5, yTopSpire - 18, (TW + 16) / 9, 14);
                const by = yTopSpire - 34;
                const glow = c.createRadialGradient(cx, by, 2, cx, by, 46);
                glow.addColorStop(0, `rgba(255,230,140,${0.85 + 0.15 * Math.sin(t / 200)})`); glow.addColorStop(1, 'rgba(255,200,80,0)');
                c.fillStyle = glow; c.fillRect(cx - 46, by - 46, 92, 92);
                c.fillStyle = '#ffd54a';
                c.beginPath(); c.moveTo(cx, by - 16); c.lineTo(cx + 10, by); c.lineTo(cx, by + 14); c.lineTo(cx - 10, by); c.closePath(); c.fill();
                c.fillStyle = 'rgba(255,255,255,.7)';
                c.beginPath(); c.moveTo(cx, by - 16); c.lineTo(cx + 4, by - 2); c.lineTo(cx - 3, by); c.closePath(); c.fill();
                c.font = `900 ${Math.round(SP * 0.5)}px system-ui, sans-serif`; c.textAlign = 'center';
                c.fillStyle = '#fff3c0'; c.fillText('TOP', faceX + d * 22, yTopSpire - 24);
            }
        },

        knifeShape(c, color) {
            // Drawn pointing +x (into the spire); handle sticks out toward -x
            c.fillStyle = '#d9dee6';
            c.beginPath(); c.moveTo(-12, -3); c.lineTo(8, -2); c.lineTo(14, 0); c.lineTo(8, 2.4); c.lineTo(-12, 3); c.closePath(); c.fill();
            c.fillStyle = 'rgba(255,255,255,.8)'; c.fillRect(-12, -2.6, 18, 1.1);
            c.fillStyle = '#d4a63a'; c.fillRect(-15, -5.5, 3, 11);
            c.fillStyle = color; c.fillRect(-31, -3.2, 16, 6.4);
            c.fillStyle = 'rgba(0,0,0,.3)';
            for (let k = 0; k < 4; k++) c.fillRect(-29 + k * 4, -3.2, 1.4, 6.4);
            c.fillStyle = '#d4a63a'; c.beginPath(); c.arc(-32, 0, 3.4, 0, Math.PI * 2); c.fill();
        },

        knife(c, faceX, y, d, color, tilt) {
            c.save(); c.translate(faceX, y); c.scale(d, 1); c.rotate(tilt);
            c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(-31, 3, 30, 2.5); // shadow on the wall
            this.knifeShape(c, color);
            c.restore();
        },

        bomb(c, x, y, r, t, danger, gift) {
            if (danger) {
                const pulse = 0.5 + 0.5 * Math.sin(t / 70);
                const dg = c.createRadialGradient(x, y, r * 0.5, x, y, r * 2.4);
                dg.addColorStop(0, `rgba(255,60,60,${0.45 + pulse * 0.35})`); dg.addColorStop(1, 'rgba(255,60,60,0)');
                c.fillStyle = dg; c.beginPath(); c.arc(x, y, r * 2.4, 0, Math.PI * 2); c.fill();
            }
            const body = c.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
            body.addColorStop(0, gift ? '#ff9cf2' : '#6d6d78'); body.addColorStop(0.6, gift ? '#b02ad1' : '#26262e'); body.addColorStop(1, gift ? '#5d0f73' : '#0b0b10');
            c.fillStyle = body; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
            if (gift) { c.fillStyle = '#ffe066'; c.fillRect(x - r, y - 1.5, r * 2, 3); c.fillRect(x - 1.5, y - r, 3, r * 2); }
            c.fillStyle = '#4a4a55'; c.fillRect(x - r * 0.35, y - r - 4, r * 0.7, 5);
            // fuse + spark
            c.strokeStyle = '#c9a26b'; c.lineWidth = 2;
            c.beginPath(); c.moveTo(x, y - r - 3); c.quadraticCurveTo(x + r * 0.5, y - r - 10, x + r * 0.2, y - r - 14); c.stroke();
            const sx = x + r * 0.2, sy = y - r - 14;
            const fl = 3 + Math.random() * 3;
            const sg = c.createRadialGradient(sx, sy, 0, sx, sy, fl * 2.2);
            sg.addColorStop(0, '#fff'); sg.addColorStop(0.3, '#ffd23f'); sg.addColorStop(1, 'rgba(255,120,30,0)');
            c.fillStyle = sg; c.beginPath(); c.arc(sx, sy, fl * 2.2, 0, Math.PI * 2); c.fill();
            c.fillStyle = 'rgba(255,255,255,.35)';
            c.beginPath(); c.ellipse(x - r * 0.35, y - r * 0.4, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2); c.fill();
        },

        orb(c, x, y, r, P, t) {
            const g = c.createRadialGradient(x, y, 0, x, y, r * 1.9);
            g.addColorStop(0, P.color); g.addColorStop(1, 'rgba(0,0,0,0)');
            c.globalAlpha = 0.55 + 0.25 * Math.sin(t / 250);
            c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 1.9, 0, Math.PI * 2); c.fill();
            c.globalAlpha = 1;
            const b = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
            b.addColorStop(0, 'rgba(255,255,255,.95)'); b.addColorStop(0.35, 'rgba(255,255,255,.25)'); b.addColorStop(1, 'rgba(255,255,255,.08)');
            c.fillStyle = b; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
            c.strokeStyle = P.color; c.lineWidth = 2; c.stroke();
            c.font = `${Math.round(r * 1.15)}px system-ui, "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
            c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillText(P.icon, x, y + 1);
            c.textBaseline = 'alphabetic';
        },

        climber(c, o, side, faceX, d, t, s, sNow) {
            const SP = this.SP, color = this.colors[o];
            const size = SP * 1.2;
            let step = side.hDisp;
            let x = faceX - d * 22, y = this.sy(side, step) - 4;
            let rot = 0, alpha = 1;
            // Little hop each time the climber moves up
            const hop = t - side.hopT;
            if (hop < 140) y -= Math.sin((hop / 140) * Math.PI) * 6;
            // Blown off the spire
            if (side.dead) {
                const k = (t - side.dead) / 1000;
                x -= d * k * 160; y += k * k * 900 - k * 260; rot = -d * k * 9; alpha = clamp(1.6 - k, 0, 1);
            }
            if (side.fallFrom && t - side.fallFrom.t0 < 500) rot = -d * ((t - side.fallFrom.t0) / 500) * Math.PI * 2;
            const rocketing = s && sNow < s.rocketUntil[o];
            const frozen = s && sNow < s.frozenUntil[o];
            const stunned = s && sNow < s.stunnedUntil[o];
            const won = this.game && this.game.phase === 'over' && this.game.result && this.game.result.winner === o && this.game.result.reason === 'top';
            if (won) y -= Math.abs(Math.sin(t / 180)) * 8;

            c.save();
            c.globalAlpha = alpha;
            c.translate(x, y); c.rotate(rot); c.scale(d, 1);
            const u = size / 30; c.scale(u, u);

            // Rocket pack
            if (rocketing) {
                c.fillStyle = '#d9dee6'; c.fillRect(-16, -22, 7, 18);
                c.fillStyle = '#e4352a'; c.beginPath(); c.moveTo(-16, -22); c.lineTo(-12.5, -28); c.lineTo(-9, -22); c.fill();
            }
            // Headband tails flutter behind
            const wave = Math.sin(t / 90) * 3;
            c.strokeStyle = color; c.lineWidth = 2.6; c.lineCap = 'round';
            c.beginPath(); c.moveTo(-6, -22); c.quadraticCurveTo(-14, -24 + wave, -20, -20 - wave); c.stroke();
            c.beginPath(); c.moveTo(-6, -21); c.quadraticCurveTo(-13, -18 - wave, -19, -15 + wave); c.stroke();
            // Feet
            c.fillStyle = '#20232b';
            c.beginPath(); c.ellipse(-4, -1.5, 4, 2.4, 0, 0, Math.PI * 2); c.fill();
            c.beginPath(); c.ellipse(5, -1.5, 4, 2.4, 0, 0, Math.PI * 2); c.fill();
            // Body (a bean)
            const bg = c.createLinearGradient(-10, -30, 10, 0);
            bg.addColorStop(0, '#2b2f3a'); bg.addColorStop(1, '#14161c');
            c.fillStyle = bg;
            c.beginPath(); c.ellipse(0, -14, 10, 13.5, 0, 0, Math.PI * 2); c.fill();
            // Coloured belt and headband
            c.fillStyle = color; c.fillRect(-10, -9, 20, 3.2);
            c.fillRect(-9.5, -24.5, 19, 3.4);
            // Eye slit with eyes looking at the spire
            c.fillStyle = '#f1d3b5'; c.beginPath(); c.ellipse(1.5, -19, 7.5, 3.4, 0, 0, Math.PI * 2); c.fill();
            const blink = (t % 3200) < 120;
            c.fillStyle = '#141414';
            if (blink) { c.fillRect(1, -19.5, 3, 1); c.fillRect(5.5, -19.5, 3, 1); }
            else { c.beginPath(); c.arc(3, -19, 1.5, 0, Math.PI * 2); c.arc(7, -19, 1.5, 0, Math.PI * 2); c.fill(); }
            // Throwing arm swings toward the spire
            const th = clamp((t - side.throwT) / 160, 0, 1);
            const armA = th < 1 ? lerp(-2.2, 0.5, easeOut(th)) : 0.3 + Math.sin(t / 400) * 0.1;
            c.save(); c.translate(6, -13); c.rotate(armA);
            c.fillStyle = '#20232b'; c.fillRect(0, -2, 9, 4);
            c.fillStyle = '#f1d3b5'; c.beginPath(); c.arc(9.5, 0, 2.4, 0, Math.PI * 2); c.fill();
            if (th < 0.4) { c.save(); c.translate(10, 0); c.scale(0.45, 0.45); this.knifeShape(c, color); c.restore(); }
            c.restore();
            c.restore();

            // Status effects drawn upright
            if (s && s.shield[o]) {
                c.strokeStyle = `rgba(110,220,255,${0.6 + 0.3 * Math.sin(t / 150)})`; c.lineWidth = 2.5;
                c.fillStyle = 'rgba(110,220,255,.12)';
                c.beginPath(); c.arc(x, y - size * 0.48, size * 0.75, 0, Math.PI * 2); c.fill(); c.stroke();
            }
            if (s && sNow < s.doubleUntil[o]) {
                c.strokeStyle = `rgba(255,210,63,${0.5 + 0.4 * Math.sin(t / 80)})`; c.lineWidth = 2;
                c.beginPath(); c.ellipse(x, y - 1, size * 0.5, size * 0.16, 0, 0, Math.PI * 2); c.stroke();
                c.font = `900 ${Math.round(SP * 0.42)}px system-ui, sans-serif`; c.textAlign = 'center';
                c.fillStyle = '#ffd23f'; c.fillText('x2', x, y - size * 1.15);
            }
            if (frozen) {
                c.fillStyle = 'rgba(190,240,255,.55)'; c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 1.5;
                const w = size * 0.9, h = size * 1.05;
                c.beginPath(); c.roundRect ? c.roundRect(x - w / 2, y - h, w, h, 5) : c.rect(x - w / 2, y - h, w, h); c.fill(); c.stroke();
                c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect(x - w / 2 + 3, y - h + 3, 3, h * 0.5);
                c.font = `900 ${Math.round(SP * 0.38)}px system-ui, sans-serif`; c.textAlign = 'center';
                c.fillStyle = '#e8fbff'; c.fillText('FROZEN', x, y - h - 4);
            }
            if (stunned) {
                for (let k = 0; k < 3; k++) {
                    const a = t / 200 + k * 2.1;
                    c.font = `${Math.round(SP * 0.4)}px system-ui`; c.textAlign = 'center';
                    c.fillText('⭐', x + Math.cos(a) * size * 0.45, y - size * 1.05 + Math.sin(a) * 4);
                }
            }
            // Name tag over your partner's climber, "YOU" over yours
            if (!side.dead) {
                const label = o === this.me() ? 'YOU' : (this.game && this.game.players[o] ? this.game.players[o].nickname : '');
                c.font = `800 ${Math.round(SP * 0.36)}px system-ui, sans-serif`; c.textAlign = 'center';
                c.fillStyle = 'rgba(0,0,0,.45)'; c.fillText(label, x + 1, y - size * 1.35 + 1);
                c.fillStyle = '#fff'; c.fillText(label, x, y - size * 1.35);
            }
        },

        // ── HUD / clock / result ──
        renderHud() {
            const g = this.game, s = g.state, api = this.api;
            const sNow = api.serverNow();
            for (let v = 0; v < 2; v++) {
                const o = this.ownerAt(v);
                const p = g.players[o];
                const el = this.q(`.bs-side[data-view="${v}"]`);
                el.style.setProperty('--pc', this.colors[o]);
                el.querySelector('.bs-pname').textContent = p ? (o === api.myIndex ? `${p.nickname} (you)` : p.nickname) : 'Empty';
                const top = s ? s.top : g.settings.height;
                const h = s ? s.h[o] : 0;
                el.querySelector('.bs-meter i').style.width = `${(h / top) * 100}%`;
                el.querySelector('.bs-meter').dataset.label = `${h} / ${top}`;
                let chips = '';
                if (s) {
                    if (s.shield[o]) chips += '<span>🛡️</span>';
                    if (sNow < s.doubleUntil[o]) chips += '<span class="gold">x2</span>';
                    if (sNow < s.frozenUntil[o]) chips += '<span class="ice">❄️</span>';
                    if (sNow < s.rocketUntil[o]) chips += '<span>🚀</span>';
                }
                el.querySelector('.bs-chips').innerHTML = chips;
            }
        },

        tickClock() {
            const g = this.game; if (!g) return;
            const now = this.api.serverNow();
            const label = this.q('.bs-clock-label'), clock = this.q('.bs-clock'), cnt = this.q('.bs-count');
            if (g.phase === 'countdown' && g.countdownEndsAt) {
                const n = Math.max(1, Math.ceil((g.countdownEndsAt - now) / 1000));
                if (n !== this.lastCount) { this.lastCount = n; this.api.sound('tick'); cnt.innerHTML = `<span>${n}</span>`; }
                label.textContent = 'Starting in'; clock.textContent = n;
                return;
            }
            if (this.lastCount !== null && g.phase === 'playing') {
                this.lastCount = null; this.api.sound('go');
                cnt.innerHTML = '<span class="go">Climb!</span>';
                setTimeout(() => { if (this.el) cnt.innerHTML = ''; }, 800);
            }
            const s = g.state;
            if (!s) return;
            const ms = (s.endedAt || now) - s.startedAt, sec = Math.max(0, Math.floor(ms / 1000));
            label.textContent = g.phase === 'over' ? 'Finished' : 'Time';
            clock.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
            // Keep status chips fresh while things time out
            if (!this._hudAt || performance.now() - this._hudAt > 250) { this._hudAt = performance.now(); this.renderHud(); }
        },

        showResult(game, api) {
            if (this.overShown === game.instanceId) return;
            this.overShown = game.instanceId;
            const r = game.result || {};
            const s = game.state || { h: [0, 0], throws: [0, 0], booms: [0, 0], top: 0 };
            const names = game.players.map(p => p ? p.nickname : 'Player');
            const draw = r.winner == null;
            const youWon = !draw && r.winner === api.myIndex;
            const youLost = !draw && api.isPlayer && r.winner !== api.myIndex;
            if (r.reason === 'bomb' && (r.loser === 0 || r.loser === 1)) this.sides[r.loser].dead = performance.now();
            if (r.reason === 'top') { this.winner = r.winner; this.fireworksUntil = performance.now() + 2600; }
            const title = draw ? '🤝 Draw!' : youWon ? (r.reason === 'top' ? '🏆 You reached the top!' : '🏆 You win!') : youLost ? (r.reason === 'bomb' ? '💥 Boom! You hit a bomb' : '😮‍💨 So close!') : `🏆 ${names[r.winner]} wins!`;
            const sub = {
                top: `${names[r.winner]} reached the top first`,
                bomb: `${names[r.loser]} threw a knife into a bomb`,
                'opponent-left': 'Opponent left the game'
            }[r.reason] || '';
            this.bannerTimer = setTimeout(() => {
                if (!this.el) return;
                const b = this.q('.bs-banner');
                b.innerHTML = `
                    <div class="bs-banner-title">${api.esc(title)}</div>
                    <div class="bs-banner-sub">${api.esc(sub)}</div>
                    <table class="td-stats">
                        <tr><th></th><th>${api.esc(names[0])}</th><th>${api.esc(names[1])}</th></tr>
                        <tr><td>Height</td><td>${s.h[0]} / ${s.top}</td><td>${s.h[1]} / ${s.top}</td></tr>
                        <tr><td>Knives thrown</td><td>${s.throws[0]}</td><td>${s.throws[1]}</td></tr>
                        <tr><td>Bombs hit</td><td>${s.booms[0]}</td><td>${s.booms[1]}</td></tr>
                    </table>`;
                b.classList.remove('hidden');
                api.sound(youLost ? 'lose' : 'win');
            }, r.reason === 'top' ? 1600 : 1200);
        }
    };

    window.MusicJamGames.register('blade-spire', view);
})();
