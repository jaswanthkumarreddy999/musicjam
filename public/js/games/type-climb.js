// ── Type Climb — client view ─────────────────────────────────────
// Split screen: each player has their own cliff. Every correctly typed
// letter moves their climber up; the camera follows the climber up a tall
// rock face to the snowy summit. Words are typed one at a time — the input
// holds the current word and a space moves on to the next one.

(function () {
    // ── Scene art ────────────────────────────────────────────────
    // The cliff is drawn in a 200×360 box (y = 0 is the summit). It is the
    // same on both sides so the race looks fair; a seeded random keeps it so.
    const VB_W = 200, VB_H = 360;
    const GROUND_Y = 346;   // where the climber stands at the start
    const SUMMIT_Y = 46;    // where the climber stands at the top
    const ANCHOR_Y = 34;    // rope anchor just under the summit
    const ALTITUDE_M = 300; // shown on the altitude badge

    function rng(seed) {
        return () => {
            seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
            let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    const f1 = n => n.toFixed(1);

    function buildCliff() {
        const r = rng(20261203);
        // Ragged left/right edges, a bit wider at the bottom
        const left = [], right = [];
        for (let y = GROUND_Y; y >= 50; y -= 14) {
            const widen = (y - 50) / 300 * 12;
            left.push([58 - widen + (r() - 0.5) * 9, y]);
            right.push([142 + widen + (r() - 0.5) * 9, y]);
        }
        const peak = [[60, 46], [68, 40], [76, 37], [84, 30], [92, 25], [100, 19], [107, 24], [114, 28], [122, 33], [131, 38], [140, 46]];
        const outline = [...left, ...peak, ...right.slice().reverse()];
        const cliff = 'M' + outline.map(p => `${f1(p[0])} ${f1(p[1])}`).join(' L') + 'Z';

        // Snow cap following the peak, with a ragged lower edge
        const snowTop = peak.map(p => `${p[0]} ${p[1] - 0.6}`).join(' L');
        let snowEdge = '';
        for (let x = 140; x >= 60; x -= 6) snowEdge += ` L${x} ${f1(50 + r() * 9 + (Math.abs(x - 100) < 20 ? 3 : 0))}`;
        const snow = `M${snowTop}${snowEdge}Z`;

        // Ledges: a dark shadow band with a lit lip on top
        let ledges = '';
        for (let k = 0; k < 10; k++) {
            const y = 74 + k * 27 + (r() - 0.5) * 10;
            const x = 62 + r() * 40, len = 18 + r() * 34;
            const d = 1.8 + r() * 1.6;
            ledges += `<path d="M${f1(x)} ${f1(y)} Q${f1(x + len * 0.5)} ${f1(y + d * 1.4)} ${f1(x + len)} ${f1(y + 0.4)} L${f1(x + len - 2)} ${f1(y + d + 0.6)} Q${f1(x + len * 0.5)} ${f1(y + d * 2.4)} ${f1(x + 1)} ${f1(y + d)}Z" fill="rgba(20,14,10,.55)"/>`;
            ledges += `<path d="M${f1(x)} ${f1(y - 0.3)} Q${f1(x + len * 0.5)} ${f1(y + d * 1.1)} ${f1(x + len)} ${f1(y + 0.1)}" stroke="rgba(255,240,220,.35)" stroke-width=".7" fill="none"/>`;
            if (r() > 0.55) { // a tuft of grass growing on the ledge
                const gx = x + len * (0.2 + r() * 0.6), gy = y + 0.4;
                ledges += `<path d="M${f1(gx)} ${f1(gy)} l-1.6 -3 M${f1(gx)} ${f1(gy)} l0 -3.6 M${f1(gx)} ${f1(gy)} l1.8 -2.8" stroke="#5f7d3a" stroke-width=".8" stroke-linecap="round"/>`;
            }
        }

        // Cracks running down the face
        let cracks = '';
        for (let k = 0; k < 7; k++) {
            let x = 66 + r() * 68, y = 60 + r() * 250;
            let d = `M${f1(x)} ${f1(y)}`;
            const segs = 4 + Math.floor(r() * 4);
            for (let s = 0; s < segs; s++) { x += (r() - 0.5) * 7; y += 4 + r() * 6; d += ` L${f1(x)} ${f1(y)}`; }
            cracks += `<path d="${d}" stroke="rgba(15,10,8,.55)" stroke-width=".8" fill="none" stroke-linejoin="round"/>`;
            cracks += `<path d="${d}" stroke="rgba(255,235,210,.14)" stroke-width=".5" fill="none" transform="translate(.6 .3)"/>`;
        }

        // Bolts with quickdraws along the route
        let bolts = '';
        for (let y = GROUND_Y - 22; y > SUMMIT_Y + 10; y -= 26) {
            const x = 100 + (r() - 0.5) * 8 + 7;
            bolts += `<circle cx="${f1(x)}" cy="${f1(y)}" r="1.4" fill="#b9c0c8" stroke="#40454d" stroke-width=".4"/>` +
                `<rect x="${f1(x - 0.6)}" y="${f1(y + 1)}" width="1.2" height="4" rx=".5" fill="#e0533d"/>` +
                `<circle cx="${f1(x)}" cy="${f1(y + 5.6)}" r="1.1" fill="none" stroke="#c9ced6" stroke-width=".5"/>`;
        }

        // Ground: grass, rocks, pine trees and a little base camp
        const tree = (x, h) => {
            const y = GROUND_Y + 2;
            return `<rect x="${f1(x - 0.6)}" y="${f1(y - h * 0.25)}" width="1.2" height="${f1(h * 0.25)}" fill="#3b2a1d"/>` +
                [0, 1, 2].map(i => {
                    const w = h * (0.32 - i * 0.07), top = y - h + i * h * 0.22, base = y - h * 0.18 - (2 - i) * h * 0.02 - i * h * 0.15;
                    return `<path d="M${f1(x)} ${f1(top)} L${f1(x + w)} ${f1(base)} L${f1(x - w)} ${f1(base)}Z" fill="${['#1f3d2b', '#24472f', '#2a5235'][i]}"/>`;
                }).join('');
        };
        const ground = `
            <path d="M0 ${GROUND_Y - 2} Q40 ${GROUND_Y - 6} 80 ${GROUND_Y - 1} T160 ${GROUND_Y - 2} T200 ${GROUND_Y - 4} L200 ${VB_H} L0 ${VB_H}Z" fill="url(#tcDirt)"/>
            <path d="M0 ${GROUND_Y - 2} Q40 ${GROUND_Y - 6} 80 ${GROUND_Y - 1} T160 ${GROUND_Y - 2} T200 ${GROUND_Y - 4}" stroke="#6f8f3f" stroke-width="2.2" fill="none"/>
            <ellipse cx="74" cy="${GROUND_Y + 3}" rx="5" ry="2.4" fill="#7a7169"/><ellipse cx="73" cy="${GROUND_Y + 2.3}" rx="3.6" ry="1.2" fill="#9a918a"/>
            <ellipse cx="128" cy="${GROUND_Y + 4}" rx="3.4" ry="1.8" fill="#6e665f"/>
            ${tree(14, 26)}${tree(26, 20)}${tree(38, 15)}${tree(170, 24)}${tree(184, 30)}
            <path d="M146 ${GROUND_Y + 2} L153 ${GROUND_Y - 8} L160 ${GROUND_Y + 2}Z" fill="#e07a2e"/>
            <path d="M153 ${GROUND_Y - 8} L156 ${GROUND_Y + 2} L160 ${GROUND_Y + 2}Z" fill="#b85d1c"/>
            <path d="M151.4 ${GROUND_Y + 2} L153 ${GROUND_Y - 3} L154.6 ${GROUND_Y + 2}Z" fill="#3a2414"/>`;

        return { cliff, snow, ledges, cracks, bolts, ground };
    }
    const ART = buildCliff();

    const worldSvg = side => {
        const id = s => `${s}${side}`;
        return `
        <svg class="tc-world-svg" viewBox="0 0 ${VB_W} ${VB_H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
            <defs>
                <linearGradient id="${id('tcRockBase')}" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#a39686"/><stop offset=".5" stop-color="#8a7b69"/><stop offset="1" stop-color="#6f604f"/>
                </linearGradient>
                <linearGradient id="${id('tcRockShade')}" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset=".22" stop-color="#000" stop-opacity="0"/>
                    <stop offset=".7" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/>
                </linearGradient>
                <linearGradient id="${id('tcHaze')}" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#c8d6ea" stop-opacity=".28"/><stop offset=".35" stop-color="#c8d6ea" stop-opacity="0"/>
                </linearGradient>
                <linearGradient id="${id('tcSnow')}" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#e4edf7"/><stop offset="1" stop-color="#a9bdd6"/>
                </linearGradient>
                <linearGradient id="tcDirt" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#5b4a33"/><stop offset="1" stop-color="#3a2d1f"/>
                </linearGradient>
                <filter id="${id('tcRock')}" x="0" y="0" width="100%" height="100%" filterUnits="userSpaceOnUse">
                    <feTurbulence type="fractalNoise" baseFrequency="0.045 0.16" numOctaves="4" seed="9" result="noise"/>
                    <feDiffuseLighting in="noise" surfaceScale="3.5" lighting-color="#fff4e6" result="light">
                        <feDistantLight azimuth="225" elevation="48"/>
                    </feDiffuseLighting>
                    <feComposite in="SourceGraphic" in2="light" operator="arithmetic" k1="1.25" k2="0" k3="0" k4="0" result="lit"/>
                    <feComposite in="lit" in2="SourceGraphic" operator="in"/>
                </filter>
            </defs>
            <path d="${ART.cliff}" fill="url(#${id('tcRockBase')})" filter="url(#${id('tcRock')})"/>
            <path d="${ART.cliff}" fill="url(#${id('tcRockShade')})"/>
            <path d="${ART.cliff}" fill="url(#${id('tcHaze')})"/>
            ${ART.cracks}${ART.ledges}${ART.bolts}
            <path d="${ART.snow}" fill="url(#${id('tcSnow')})"/>
            <path d="${ART.snow}" fill="none" stroke="rgba(120,150,190,.45)" stroke-width=".6"/>
            <circle cx="100" cy="${ANCHOR_Y}" r="2" fill="none" stroke="#d6dbe2" stroke-width=".9"/>
            <rect x="99.4" y="2" width="1.2" height="20" fill="#5a4632"/>
            <path class="tc-flagcloth" d="M100.6 2.6 Q108 1 115 3.6 Q110 6.4 115 9.8 Q108 8 100.6 10Z"/>
            ${ART.ground}
        </svg>`;
    };

    const skySvg = `
        <svg class="tc-sky-svg" viewBox="0 0 200 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs>
                <linearGradient id="tcSkyG" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stop-color="#1d2d52"/><stop offset=".45" stop-color="#5a7cab"/>
                    <stop offset=".8" stop-color="#e3b487"/><stop offset="1" stop-color="#f4cf9c"/>
                </linearGradient>
                <radialGradient id="tcSunG"><stop offset="0" stop-color="#fff3c8" stop-opacity=".9"/><stop offset="1" stop-color="#ffcf7a" stop-opacity="0"/></radialGradient>
                <filter id="tcBlur"><feGaussianBlur stdDeviation="1.6"/></filter>
            </defs>
            <rect width="200" height="140" fill="url(#tcSkyG)"/>
            <circle cx="162" cy="96" r="30" fill="url(#tcSunG)"/>
            <circle cx="162" cy="96" r="7" fill="#fff4d6"/>
            <g class="tc-clouds" filter="url(#tcBlur)" fill="#fff" opacity=".55">
                <ellipse cx="30" cy="40" rx="22" ry="4"/><ellipse cx="44" cy="37" rx="12" ry="4"/>
                <ellipse cx="140" cy="24" rx="26" ry="4.5"/><ellipse cx="128" cy="21" rx="12" ry="4"/>
                <ellipse cx="90" cy="62" rx="18" ry="3"/>
            </g>
            <path d="M0 112 L18 96 L30 104 L52 84 L70 100 L88 90 L112 106 L134 86 L156 101 L178 92 L200 100 L200 140 L0 140Z" fill="#8094b4" opacity=".75"/>
            <path d="M0 124 L22 108 L42 118 L66 104 L88 119 L112 110 L136 122 L158 112 L182 121 L200 116 L200 140 L0 140Z" fill="#4c5f80"/>
        </svg>`;

    // Climber seen from behind: helmet, backpack, harness. Two poses that
    // alternate with every step so the arms and legs reach in turn.
    const climber = `
        <svg class="tc-climber-svg" viewBox="0 0 60 90" aria-hidden="true">
            <g class="tc-pose tc-pose-a">
                <polyline points="25,52 18,65 21,79" class="tc-leg"/><polyline points="35,52 40,69 37,84" class="tc-leg"/>
                <ellipse cx="21" cy="81" rx="3.8" ry="2.4" class="tc-shoe"/><ellipse cx="37" cy="86" rx="3.8" ry="2.4" class="tc-shoe"/>
                <polyline points="22,31 13,22 15,9" class="tc-arm"/><polyline points="38,31 46,28 47,16" class="tc-arm"/>
                <circle cx="15" cy="7" r="3" class="tc-hand"/><circle cx="47" cy="14" r="3" class="tc-hand"/>
            </g>
            <g class="tc-pose tc-pose-b">
                <polyline points="35,52 42,65 39,79" class="tc-leg"/><polyline points="25,52 20,69 23,84" class="tc-leg"/>
                <ellipse cx="39" cy="81" rx="3.8" ry="2.4" class="tc-shoe"/><ellipse cx="23" cy="86" rx="3.8" ry="2.4" class="tc-shoe"/>
                <polyline points="38,31 47,22 45,9" class="tc-arm"/><polyline points="22,31 14,28 13,16" class="tc-arm"/>
                <circle cx="45" cy="7" r="3" class="tc-hand"/><circle cx="13" cy="14" r="3" class="tc-hand"/>
            </g>
            <rect x="19" y="25" width="22" height="29" rx="8" class="tc-jacket"/>
            <path d="M31 25 h2 a8 8 0 0 1 8 8 v13 a8 8 0 0 1 -8 8 h-2z" fill="rgba(0,0,0,.22)"/>
            <rect x="22.5" y="28" width="15" height="18" rx="4" fill="#353b47"/>
            <rect x="24.5" y="30" width="11" height="5" rx="2" fill="#454d5c"/>
            <path d="M24 39 h12" stroke="#262a33" stroke-width="1"/>
            <rect x="19.5" y="49" width="21" height="4.2" rx="2" fill="#1d2129"/>
            <circle cx="30" cy="55" r="2.1" fill="none" stroke="#e2b23a" stroke-width="1.2"/>
            <rect x="34" y="52" width="5" height="5.5" rx="1.6" fill="#c4553e"/>
            <rect x="27" y="21" width="6" height="5" fill="#c99470"/>
            <circle cx="30" cy="16" r="8.6" fill="#f1f1ee"/>
            <path d="M21.4 16.5 a8.6 8.6 0 0 1 17.2 0 h-2.4 a6.2 6.2 0 0 0 -12.4 0z" class="tc-helmet-stripe"/>
            <path d="M24.5 10.5 q5.5 -4.6 11 0" stroke="rgba(255,255,255,.9)" stroke-width="1.1" fill="none" stroke-linecap="round"/>
            <path d="M22 19 q8 4 16 0" stroke="rgba(0,0,0,.18)" stroke-width="1.4" fill="none"/>
        </svg>`;

    const pane = side => `
        <div class="tc-pane" data-side="${side}">
            <div class="tc-pane-head">
                <span class="tc-name"></span>
                <span class="tc-stats"><b class="tc-wpm">0</b> wpm · <b class="tc-pct">0</b>%</span>
            </div>
            <div class="tc-wall">
                <div class="tc-sky">${skySvg}</div>
                <div class="tc-world">
                    ${worldSvg(side)}
                    <div class="tc-rope"></div>
                    <div class="tc-climber">${climber}</div>
                    <div class="tc-fx"></div>
                </div>
                <div class="tc-alt">⛰ <b>0</b> m</div>
                <div class="tc-place hidden"></div>
                <div class="tc-confetti"></div>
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
            this.lastMistakes = [0, 0];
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
            this.side = i => this.q(`.tc-pane[data-side="${i}"]`);
            this.input = this.q('.tc-input');
            this.input.addEventListener('input', () => this.onType(api));
            this.input.addEventListener('paste', e => e.preventDefault()); // no pasting your way up
            this.input.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });

            // Keep the camera right when the panel is resized / rotated
            this.ro = new ResizeObserver(() => this.layout());
            this.ro.observe(this.q('.tc-split'));
            this.layout();

            const loop = () => { this.tick(api); this.raf = requestAnimationFrame(loop); };
            this.raf = requestAnimationFrame(loop);
        },

        unmount() {
            cancelAnimationFrame(this.raf);
            clearTimeout(this.bannerTimer);
            if (this.ro) this.ro.disconnect();
            this.el = null;
        },

        update(game, api) {
            this.game = game;
            const s = game.state;

            [0, 1].forEach(i => {
                const p = game.players[i];
                const paneEl = this.side(i);
                paneEl.style.setProperty('--pc', api.safeColor(p ? p.color : '#888'));
                paneEl.classList.toggle('me', i === api.myIndex);
                paneEl.querySelector('.tc-name').textContent =
                    p ? (i === api.myIndex ? `${p.nickname} (you)` : p.nickname) : 'Empty';
            });

            if (game.phase === 'countdown' || !s) {
                this.input.disabled = true;
                this.input.placeholder = api.isPlayer ? 'Get ready…' : 'Spectating';
                this.layout();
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
                this.lastMistakes = [0, 0];
                this.input.value = '';
                this.input.classList.remove('bad');
            }

            // Step animation + slips
            [0, 1].forEach(i => {
                const c = this.side(i).querySelector('.tc-climber');
                if (s.pos[i] > this.lastPos[i]) {
                    this.stepFlip[i] = !this.stepFlip[i];
                    c.classList.toggle('step', this.stepFlip[i]);
                }
                this.lastPos[i] = s.pos[i];
                if (s.mistakes[i] > this.lastMistakes[i]) {
                    this.lastMistakes[i] = s.mistakes[i];
                    this.slip(i);
                }
                this.side(i).classList.toggle('summit', !!s.finishedAt[i]);
            });
            this.layout();

            this.input.disabled = !api.isPlayer || game.phase !== 'playing';
            this.input.placeholder = api.isPlayer ? 'Type here…' : 'Spectating';
            if (!this.input.disabled && document.activeElement !== this.input && matchMedia('(hover: hover)').matches) {
                this.input.focus();
            }

            this.renderText(api);
            this.renderStats(api);
            if (game.phase === 'over') this.showResult(game, api);
        },

        // ── Camera / positions ──
        // The world is a tall strip (≥3× the visible wall). Each climber is
        // placed on it by progress, and the world slides down so the camera
        // keeps the climber in view.
        layout() {
            if (!this.el) return;
            const s = this.game && this.game.state;
            [0, 1].forEach(i => {
                const paneEl = this.side(i);
                const wall = paneEl.querySelector('.tc-wall');
                const world = paneEl.querySelector('.tc-world');
                const wallH = wall.clientHeight, wallW = wall.clientWidth;
                if (!wallH) return;
                // Never wider than the art (200:360), or the summit would be cropped
                const worldH = Math.max(wallH * 3, wallW * (VB_H / VB_W) * 1.02);
                const unit = worldH / VB_H;
                world.style.height = `${worldH}px`;

                const pct = s ? Math.min(1, s.pos[i] / s.length) : 0;
                const feet = (VB_H - GROUND_Y + pct * (GROUND_Y - SUMMIT_Y)) * unit;
                const c = paneEl.querySelector('.tc-climber');
                c.style.bottom = `${feet}px`;
                const rope = paneEl.querySelector('.tc-rope');
                rope.style.top = `${ANCHOR_Y * unit}px`;
                rope.style.bottom = `${feet + c.offsetHeight * 0.4}px`;

                const cam = Math.max(0, Math.min(worldH - wallH, feet - wallH * 0.32));
                world.style.transform = `translateY(${cam}px)`;
                paneEl.querySelector('.tc-alt b').textContent = Math.round(pct * ALTITUDE_M);
            });
        },

        // A slip: the climber jolts and knocks a few pebbles loose
        slip(i) {
            const paneEl = this.side(i);
            const c = paneEl.querySelector('.tc-climber');
            c.classList.remove('slip'); void c.offsetWidth; c.classList.add('slip');
            const fx = paneEl.querySelector('.tc-fx');
            const bottom = parseFloat(c.style.bottom) || 0;
            for (let k = 0; k < 4; k++) {
                const p = document.createElement('i');
                p.className = 'tc-pebble';
                p.style.left = `calc(50% + ${Math.round((Math.random() - 0.5) * 26)}px)`;
                p.style.bottom = `${bottom + 4}px`;
                p.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 40)}px`);
                p.style.animationDelay = `${k * 40}ms`;
                fx.appendChild(p);
                setTimeout(() => p.remove(), 1100);
            }
        },

        confetti(i) {
            const box = this.side(i).querySelector('.tc-confetti');
            const colors = ['#ffd166', '#ef476f', '#06d6a0', '#4cc9f0', '#f8f9fa', getComputedStyle(this.side(i)).getPropertyValue('--pc')];
            for (let k = 0; k < 36; k++) {
                const p = document.createElement('i');
                p.style.left = `${50 + (Math.random() - 0.5) * 30}%`;
                p.style.background = colors[k % colors.length];
                p.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 220)}px`);
                p.style.setProperty('--dy', `${Math.round(120 + Math.random() * 160)}px`);
                p.style.setProperty('--rot', `${Math.round(Math.random() * 720)}deg`);
                p.style.animationDelay = `${Math.random() * 200}ms`;
                box.appendChild(p);
            }
            setTimeout(() => { box.innerHTML = ''; }, 2600);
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
            if (err && !this.inError) {
                this.mistakes++;
                api.sound('miss');
                // Slip right away on your own screen (the server hears about it later)
                if (api.myIndex !== -1 && this.mistakes > this.lastMistakes[api.myIndex]) {
                    this.lastMistakes[api.myIndex] = this.mistakes;
                    this.slip(api.myIndex);
                }
            }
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
                this.side(i).querySelector('.tc-wpm').textContent = st.wpm;
                this.side(i).querySelector('.tc-pct').textContent = st.pct;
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
                const place = this.side(r.winner).querySelector('.tc-place');
                place.textContent = '🏆 Winner';
                place.classList.remove('hidden');
                if (r.reason === 'summit') this.confetti(r.winner);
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
            }, 1400); // let the winner plant the flag and enjoy the confetti first
        }
    };

    window.MusicJamGames.register('type-climb', view);
})();
