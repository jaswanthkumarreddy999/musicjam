// ── Garden Wars — client view ────────────────────────────────────
// You always see your own garden on the left. Pick a plant card and tap a
// spot in your garden, or pick a bug card and tap a lane to send it at
// your partner. The server runs the battle; this file draws it and
// smooths movement between updates.

(function () {
    const LANES = 5, COLS = 5;
    const COL_X = [7, 15.5, 24, 32.5, 41];
    const SHOT_SPEED = 55;
    const TILE_HALF = 4.25;

    const PLANTS = [
        { id: 'lily',   name: 'Dew Lily',      cost: 50,  cooldown: 5000,  key: '1', tip: 'Makes 25 dew every 7s' },
        { id: 'thorn',  name: 'Thorn Shooter', cost: 100, cooldown: 6000,  key: '2', tip: 'Shoots thorns down its lane' },
        { id: 'puff',   name: 'Spore Puff',    cost: 25,  cooldown: 3000,  key: '3', tip: 'Cheap, short range' },
        { id: 'acorn',  name: 'Acorn Wall',    cost: 50,  cooldown: 15000, key: '4', tip: 'Tough wall that blocks bugs' },
        { id: 'frost',  name: 'Frost Fern',    cost: 150, cooldown: 10000, key: '5', tip: 'Ice shots slow bugs down' },
        { id: 'pepper', name: 'Pepper Pop',    cost: 125, cooldown: 25000, key: '6', tip: 'Blasts every bug in its lane' }
    ];
    const BUGS = [
        { id: 'worm',   name: 'Caterpillar',  cost: 50,  cooldown: 4000,  key: 'Q', tip: 'Steady and cheap' },
        { id: 'bee',    name: 'Buzz Bee',     cost: 75,  cooldown: 6000,  key: 'W', tip: 'Fast but fragile' },
        { id: 'snail',  name: 'Shell Snail',  cost: 125, cooldown: 10000, key: 'E', tip: 'Slow, very tough' },
        { id: 'beetle', name: 'Rhino Beetle', cost: 200, cooldown: 18000, key: 'R', tip: 'Heavy hitter, chomps walls' }
    ];

    // ── Art (original, all SVG) ──────────────────────────────────
    // Plants face right (toward the enemy) and stand on y≈41.
    const soil = `<ellipse cx="20" cy="41" rx="12.5" ry="3.2" fill="rgba(70,40,15,.6)"/>
        <ellipse cx="20" cy="41" rx="13.5" ry="3.6" fill="none" class="gw-oc-stroke" stroke-width="1.3"/>`;
    // Eyes blink now and then (see .gw-eye in the CSS)
    const eye = (x, y, r = 2.6) => `<g class="gw-eye"><circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><circle cx="${x + r * 0.35}" cy="${y}" r="${r * 0.5}" fill="#141414"/><circle cx="${x + r * 0.5}" cy="${y - r * 0.35}" r="${r * 0.18}" fill="#fff"/></g>`;
    const PLANT_ART = {
        lily: `<svg viewBox="0 0 40 44">${soil}
            <path d="M20 41 Q6 39 3 29 Q13 30 20 39Z" fill="#3f9a34"/><path d="M20 41 Q34 39 37 29 Q27 30 20 39Z" fill="#4cae3e"/>
            <path d="M20 40 Q19 30 20 22" stroke="#3a8a2d" stroke-width="2.6" fill="none"/>
            <g class="gw-sway">
                <path d="M20 24 Q9 22 8 12 Q15 15 20 21Z" fill="#f8d7e8"/><path d="M20 24 Q31 22 32 12 Q25 15 20 21Z" fill="#f3c1db"/>
                <path d="M20 24 Q14 14 20 6 Q26 14 20 24Z" fill="#fde9f2"/>
                <path class="gw-drop" d="M20 9 q-4.2 6 -4.2 8.6 a4.2 4.2 0 0 0 8.4 0 q0 -2.6 -4.2 -8.6z" fill="#6fcfff"/>
                <ellipse cx="18.6" cy="16" rx="1.2" ry="1.8" fill="rgba(255,255,255,.8)"/>
            </g></svg>`,
        thorn: `<svg viewBox="0 0 40 44">${soil}
            <path d="M20 41 Q7 38 5 29 Q14 31 20 38Z" fill="#3c8e2f"/><path d="M20 41 Q32 38 34 30 Q26 31 20 38Z" fill="#48a33a"/>
            <path d="M20 40 L20 28" stroke="#357a28" stroke-width="3.2"/>
            <g class="gw-sway gw-gun">
                <path d="M11 14 l-4 -6 l7 2.4z M17 10.5 l-.6 -7 l4.6 5.6z M25 11 l4.6 -5.6 l-.4 7.4z" fill="#2c6a20"/>
                <circle cx="19" cy="20" r="10.5" fill="#62c046"/>
                <path d="M9 22 a10.5 10.5 0 0 0 20 2" fill="rgba(0,0,0,.14)"/>
                <rect x="26" y="15.6" width="10.5" height="8.8" rx="3.4" fill="#55b23d"/>
                <ellipse cx="36.4" cy="20" rx="1.9" ry="3.8" fill="#1d3b13"/>
                ${eye(21, 17)}
                <ellipse cx="14.5" cy="14.5" rx="3.6" ry="2" fill="rgba(255,255,255,.35)"/>
            </g></svg>`,
        puff: `<svg viewBox="0 0 40 44">${soil}
            <g class="gw-sway gw-gun">
                <rect x="13" y="25" width="13" height="15" rx="5" fill="#f1e6d2"/>
                <rect x="13" y="25" width="5" height="15" rx="2.5" fill="rgba(0,0,0,.07)"/>
                ${eye(22, 31, 2.2)}
                <path d="M6 27 Q6 11 20 11 Q34 11 34 27 Q20 30 6 27Z" fill="#9450cf"/>
                <path d="M6 27 Q20 30 34 27 Q33 29 20 31 Q7 29 6 27Z" fill="#6d34a3"/>
                <circle cx="14" cy="18" r="2.6" fill="#f2e2ff"/><circle cx="23" cy="15" r="2" fill="#f2e2ff"/><circle cx="28" cy="21" r="2.4" fill="#f2e2ff"/><circle cx="19" cy="23" r="1.6" fill="#f2e2ff"/>
                <ellipse cx="13" cy="14.5" rx="3.4" ry="1.6" fill="rgba(255,255,255,.3)"/>
            </g></svg>`,
        acorn: `<svg viewBox="0 0 40 44">${soil}
            <g class="gw-wobble">
                <path d="M7 22 Q7 40 20 41.5 Q33 40 33 22Z" fill="#c07f3f"/>
                <path d="M7 22 Q8 39 20 41.5 Q12 37 11 22Z" fill="rgba(255,230,190,.22)"/>
                <path d="M33 22 Q32 39 20 41.5 Q29 36 29.5 22Z" fill="rgba(0,0,0,.16)"/>
                <path d="M5 23 Q5 8 20 8 Q35 8 35 23 Q20 27.5 5 23Z" fill="#6a4322"/>
                <path d="M9 13 l22 8 M8 18 l20 7 M14 9.5 l18 7 M20 8.4 l13 5 M31 12 l-22 9 M33 17 l-18 8 M25 9 l-16 7" stroke="#523216" stroke-width=".9"/>
                <rect x="18.6" y="3.4" width="2.8" height="5.4" rx="1.2" fill="#5a3a1c"/>
                ${eye(16, 30, 2.4)}${eye(25, 30, 2.4)}
                <path d="M13 26.4 l5.4 1.6 M28 26.4 l-5.4 1.6" stroke="#4a2c12" stroke-width="1.4" stroke-linecap="round"/>
                <path d="M17.5 36 q3 -1.6 6 0" stroke="#4a2c12" stroke-width="1.2" fill="none" stroke-linecap="round"/>
                <path class="gw-crack gw-crack1" d="M11 28 l3 3 l-1.5 3 l3 2.6" stroke="#3d240f" stroke-width="1" fill="none"/>
                <path class="gw-crack gw-crack2" d="M29 25 l-3 4 l2 3 l-3 4 M21 40 l1 -3 l-2 -2" stroke="#3d240f" stroke-width="1.1" fill="none"/>
            </g></svg>`,
        frost: `<svg viewBox="0 0 40 44">${soil}
            <path d="M20 41 Q5 37 3 27 Q12 31 20 38Z" fill="#5fb7c9"/><path d="M20 41 Q35 37 37 27 Q28 31 20 38Z" fill="#79cadb"/>
            <path d="M20 40 Q21 32 20 26" stroke="#4b9fb3" stroke-width="2.6" fill="none"/>
            <g class="gw-sway gw-gun">
                <path d="M19 6 L30 18 L19 32 L8 18Z" fill="#bfefff"/>
                <path d="M19 6 L30 18 L19 18Z" fill="#e8fbff"/><path d="M19 32 L8 18 L19 18Z" fill="#8fd8f2"/>
                <path d="M27 16 L37 18 L27 21Z" fill="#a6e6fb"/>
                ${eye(20, 17, 2.3)}
                <path d="M12 11 l-3 -3 M26 10 l2 -3.4 M19 4 v-2.6" stroke="#dffaff" stroke-width="1.1" stroke-linecap="round"/>
            </g></svg>`,
        pepper: `<svg viewBox="0 0 40 44">${soil}
            <g class="gw-fuse-shake">
                <path d="M14 14 Q8 26 13 36 Q18 42 25 38 Q31 33 28 20 Q26 13 20 12 Q16 12 14 14Z" fill="#e4352a"/>
                <path d="M14 14 Q9 26 14 35 Q12 25 17 15Z" fill="rgba(255,255,255,.28)"/>
                <path d="M28 20 Q31 33 25 38 Q29 30 26 19Z" fill="rgba(0,0,0,.18)"/>
                <path d="M15 13 Q20 6 26 12 Q22 10 20 13 Q18 10 15 13Z" fill="#3a8c2c"/>
                <path d="M20 9 Q21 4 25 2" stroke="#3a8c2c" stroke-width="1.8" fill="none" stroke-linecap="round"/>
                <circle class="gw-spark" cx="25" cy="2" r="2.2" fill="#ffd95a"/>
                ${eye(17, 22, 2.2)}${eye(24, 22, 2.2)}
                <path d="M14.5 18.6 l4 1.8 M26.5 18.6 l-4 1.8" stroke="#5a0f0a" stroke-width="1.3" stroke-linecap="round"/>
                <path d="M17 29 q3.4 2 7 0" stroke="#5a0f0a" stroke-width="1.2" fill="none" stroke-linecap="round"/>
            </g></svg>`
    };

    // Bugs face right and walk on y≈34; the view flips them to face their way.
    const scarf = (x, y) => `<path d="M${x} ${y} q4 3 8 0" stroke-width="2.6" fill="none" stroke-linecap="round" class="gw-oc-stroke"/>`;
    const BUG_ART = {
        worm: `<svg viewBox="0 0 48 36">
            <ellipse cx="24" cy="34" rx="18" ry="1.8" fill="rgba(0,0,0,.25)"/>
            <g class="gw-seg s1"><circle cx="8" cy="27" r="5.4" fill="#76bd3a"/><circle cx="8" cy="33" r="1.2" fill="#2d4a17"/></g>
            <g class="gw-seg s2"><circle cx="15" cy="26.4" r="6" fill="#8bd14a"/><circle cx="15" cy="33" r="1.2" fill="#2d4a17"/></g>
            <g class="gw-seg s3"><circle cx="22.5" cy="26" r="6.2" fill="#76bd3a"/><circle cx="22.5" cy="33" r="1.2" fill="#2d4a17"/></g>
            <g class="gw-seg s4"><circle cx="30" cy="25.6" r="6.2" fill="#8bd14a"/><circle cx="30" cy="33" r="1.2" fill="#2d4a17"/></g>
            <g class="gw-head">
                <path d="M36 15 Q34 7 31 5 M40 15 Q42 7 46 5" stroke="#3d6b1d" stroke-width="1.2" fill="none"/>
                <circle cx="31" cy="5" r="1.5" fill="#f2c94c"/><circle cx="46" cy="5" r="1.5" fill="#f2c94c"/>
                <circle cx="38" cy="21" r="8" fill="#a5e05c"/>
                <ellipse cx="35" cy="18" rx="2.6" ry="1.6" fill="rgba(255,255,255,.35)"/>
                ${eye(40, 19.5, 2.5)}
                <path d="M41.5 25 q2.4 1.2 4 -.6" stroke="#2d4a17" stroke-width="1.1" fill="none" stroke-linecap="round"/>
                ${scarf(31, 27)}
            </g></svg>`,
        bee: `<svg viewBox="0 0 48 36">
            <ellipse cx="24" cy="34" rx="12" ry="1.6" fill="rgba(0,0,0,.2)"/>
            <g class="gw-hover">
                <g class="gw-wings"><ellipse cx="20" cy="8" rx="7" ry="4.2" fill="rgba(220,240,255,.85)" stroke="rgba(120,160,200,.6)" stroke-width=".6"/>
                <ellipse cx="27" cy="7" rx="6" ry="3.6" fill="rgba(230,245,255,.75)" stroke="rgba(120,160,200,.6)" stroke-width=".6"/></g>
                <path d="M9 19 L3 20.5 L9 22Z" fill="#2b2b2b"/>
                <ellipse cx="22" cy="20" rx="13" ry="9" fill="#ffcf3a"/>
                <path d="M15 11.6 q-2 8.4 0 16.8 h4 q-2 -8.4 0 -16.8z M23 11 q-2 9 0 18 h4 q-2 -9 0 -18z" fill="#2b2b2b"/>
                <path d="M30.5 12.4 q-1.8 7.6 0 15.2 h2 q-1.6 -7.6 0 -15.2z" class="gw-oc-fill"/>
                <ellipse cx="17" cy="15" rx="5" ry="2" fill="rgba(255,255,255,.35)"/>
                <circle cx="37" cy="19" r="6.4" fill="#33302b"/>
                ${eye(38.5, 17.6, 2.4)}
                <path d="M38 13 Q38 8 35 6 M41 13.4 Q43 9 46 8" stroke="#33302b" stroke-width="1" fill="none"/>
            </g></svg>`,
        snail: `<svg viewBox="0 0 48 36">
            <ellipse cx="24" cy="34" rx="20" ry="2" fill="rgba(0,0,0,.25)"/>
            <path d="M3 32 Q4 27 12 27 L34 27 Q40 24 40 16 L44 16 Q46 26 40 31 Q36 34 26 34 L6 34 Q3 34 3 32Z" fill="#a9c48a"/>
            <path d="M3 32 Q5 30 12 30 L36 30" stroke="rgba(255,255,255,.3)" stroke-width="1" fill="none"/>
            <g class="gw-head"><path d="M40 16 Q38 9 36 6 M43 16 Q44 9 47 6" stroke="#93ae74" stroke-width="1.6" fill="none"/>
                <circle cx="36" cy="6" r="2" fill="#fff"/><circle cx="36.6" cy="6" r="1" fill="#141414"/>
                <circle cx="47" cy="6" r="2" fill="#fff"/><circle cx="47.4" cy="6" r="1" fill="#141414"/></g>
            <g class="gw-shell">
                <circle cx="20" cy="17" r="12" fill="#c8873e"/>
                <circle cx="20" cy="17" r="12" fill="none" class="gw-oc-stroke" stroke-width="1.8"/>
                <path d="M20 17 m0 -2 a2 2 0 1 1 -2 2 a4 4 0 1 1 4 4 a6 6 0 1 1 -6 -6 a8 8 0 1 1 8 8 a10 10 0 0 1 -10 -10" stroke="#8a5522" stroke-width="1.5" fill="none"/>
                <ellipse cx="15" cy="10" rx="4" ry="2.2" fill="rgba(255,255,255,.3)"/>
            </g></svg>`,
        beetle: `<svg viewBox="0 0 48 36">
            <ellipse cx="24" cy="34" rx="19" ry="2" fill="rgba(0,0,0,.3)"/>
            <g class="gw-legs"><path d="M12 26 l-3 7 M20 27 l-1 7 M28 27 l2 7" stroke="#1d1b45" stroke-width="2" stroke-linecap="round"/></g>
            <g class="gw-legs alt"><path d="M15 26 l-1 7 M24 27 l1 7 M31 26 l3 7" stroke="#2a2860" stroke-width="2" stroke-linecap="round"/></g>
            <ellipse cx="21" cy="19" rx="16" ry="11" fill="#3b3a92"/>
            <path d="M21 8.5 v21" stroke="#22205a" stroke-width="1.2"/>
            <ellipse cx="14" cy="13" rx="6.5" ry="3" fill="rgba(160,170,255,.45)"/>
            <path d="M8 18 q13 5 26 0" stroke-width="2.2" fill="none" class="gw-oc-stroke"/>
            <g class="gw-head">
                <circle cx="38" cy="22" r="6.4" fill="#2a2860"/>
                <path d="M41 19 Q47 16 46 6 Q44 12 39 16Z" fill="#4a48a8"/>
                ${eye(39.5, 23, 2)}
            </g></svg>`
    };

    const shovelArt = `<svg viewBox="0 0 40 40"><path d="M8 32 L24 16" stroke="#8b5a2b" stroke-width="3.4" stroke-linecap="round"/>
        <path d="M22 18 L30 6 Q36 4 35 10 L23 19Z" fill="#c9ced6" stroke="#7d838c" stroke-width="1"/><rect x="4" y="30" width="8" height="5" rx="2" transform="rotate(-45 8 32)" fill="#5b3a1d"/></svg>`;

    // ── Lawn ─────────────────────────────────────────────────────
    // Drawn in field units: 100 wide, lanes 7.72 tall (matches the board's shape)
    const LH = 7.72;
    const lawn = (() => {
        let tiles = '';
        for (let l = 0; l < LANES; l++) {
            for (let c = 0; c < COLS; c++) {
                const shade = (l + c) % 2 ? '#5fb13f' : '#6dbf4a';
                const shade2 = (l + c) % 2 ? '#6dbf4a' : '#5fb13f';
                tiles += `<rect x="${COL_X[c] - TILE_HALF}" y="${l * LH}" width="${TILE_HALF * 2}" height="${LH}" fill="${shade}"/>`;
                tiles += `<rect x="${100 - COL_X[c] - TILE_HALF}" y="${l * LH}" width="${TILE_HALF * 2}" height="${LH}" fill="${shade2}"/>`;
            }
        }
        let stones = '';
        let seed = 7;
        const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
        for (let k = 0; k < 34; k++) {
            const x = 46 + rnd() * 8, y = rnd() * LH * LANES, r = 0.5 + rnd() * 0.7;
            stones += `<ellipse cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" rx="${r.toFixed(2)}" ry="${(r * 0.8).toFixed(2)}" fill="${rnd() > 0.5 ? '#b8a27a' : '#a68f68'}"/>`;
        }
        return `<svg class="gw-lawn" viewBox="0 0 100 ${LH * LANES}" preserveAspectRatio="none" aria-hidden="true">
            <defs><filter id="gwGrain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="1.4 2.6" numOctaves="2" seed="4"/>
                <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 .1  0 0 0 0 0  0 0 0 .45 -.05"/><feComposite in2="SourceGraphic" operator="in"/></filter>
                <linearGradient id="gwPath" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b59c71"/><stop offset=".5" stop-color="#d2bd94"/><stop offset="1" stop-color="#b59c71"/></linearGradient></defs>
            <rect width="100" height="${LH * LANES}" fill="#6b4a2b"/>
            ${tiles}
            <rect x="2.75" width="42.5" height="${LH * LANES}" fill="#000" filter="url(#gwGrain)" opacity=".5"/>
            <rect x="54.75" width="42.5" height="${LH * LANES}" fill="#000" filter="url(#gwGrain)" opacity=".5"/>
            <rect x="45.25" width="9.5" height="${LH * LANES}" fill="url(#gwPath)"/>
            ${stones}
            <rect x="44.9" width=".5" height="${LH * LANES}" fill="rgba(40,60,20,.35)"/><rect x="54.6" width=".5" height="${LH * LANES}" fill="rgba(40,60,20,.35)"/>
        </svg>`;
    })();

    const fence = `<svg viewBox="0 0 10 100" preserveAspectRatio="none" aria-hidden="true">
        <rect x="2.2" width="1.6" height="100" fill="#a8885a"/><rect x="6.2" width="1.6" height="100" fill="#a8885a"/>
        ${Array.from({ length: 17 }, (_, i) => `<rect x=".6" y="${i * 6 + 0.8}" width="8.8" height="4.2" rx="1" fill="#f1e4c6" stroke="#b79b6b" stroke-width=".4"/>`).join('')}
    </svg>`;

    // ── View ─────────────────────────────────────────────────────
    const view = {
        seatLabels: ['Left garden', 'Right garden'],

        mount(el, api) {
            this.el = el;
            this.api = api;
            this.game = null;
            this.flip = false;
            this.selected = null;     // { kind: 'plant'|'bug'|'dig', id }
            this.nodes = new Map();   // entity id -> { el, kind }
            this.lastEventId = null;
            this.lastHp = new Map();
            this.lastShot = new Map();
            this.overShown = null;
            this.lastCount = null;
            this.hover = null;

            el.innerHTML = `
                <div class="gw">
                    <div class="gw-hud">
                        <div class="gw-side" data-view="0"><span class="gw-pname"></span><span class="gw-hearts"></span></div>
                        <div class="gw-mid"><span class="gw-clock-label">Get ready</span><b class="gw-clock"></b></div>
                        <div class="gw-side right" data-view="1"><span class="gw-pname"></span><span class="gw-hearts"></span></div>
                    </div>
                    <div class="gw-board">
                        <div class="gw-hedge top"></div>
                        <div class="gw-field">
                            ${lawn}
                            <div class="gw-fence left">${fence}</div>
                            <div class="gw-fence right">${fence}</div>
                            <div class="gw-trail"></div>
                            <div class="gw-clouds"><i></i><i></i></div>
                            <div class="gw-lanehl hidden"></div>
                            <div class="gw-ghost hidden"></div>
                            <div class="gw-ents"></div>
                            <div class="gw-fx"></div>
                            <div class="gw-ambient">
                                <span class="gw-fly f1"><i></i><i></i></span>
                                <span class="gw-fly f2"><i></i><i></i></span>
                            </div>
                        </div>
                        <div class="gw-hedge bottom"></div>
                        <div class="gw-center-msg"></div>
                        <div class="gw-banner hidden"></div>
                    </div>
                    <div class="gw-bar">
                        <div class="gw-dew" title="Your dew"><span class="gw-dew-drop">💧</span><b>0</b></div>
                        <div class="gw-deck" data-kind="plant"></div>
                        <div class="gw-deck bugs" data-kind="bug"></div>
                        <button class="gw-card gw-dig" data-kind="dig" data-id="dig" title="Shovel: dig up one of your plants (S)">${shovelArt}<span class="gw-card-name">Shovel</span></button>
                    </div>
                    <div class="gw-tip">Pick a plant and tap your garden, or pick a bug and tap a lane to attack.</div>
                    <div class="gw-flylayer"></div>
                </div>`;

            this.q = s => el.querySelector(s);
            this.field = this.q('.gw-field');
            this.ents = this.q('.gw-ents');
            this.fx = this.q('.gw-fx');
            this.trail = this.q('.gw-trail');
            this.synced = false;      // first sync draws what exists without "new" effects
            this.lastTrail = 0;

            const card = (d, kind) => `
                <button class="gw-card" data-kind="${kind}" data-id="${d.id}" title="${d.name} — ${d.tip} (${d.key})">
                    <span class="gw-card-art">${kind === 'plant' ? PLANT_ART[d.id] : BUG_ART[d.id]}</span>
                    <span class="gw-card-name">${d.name}</span>
                    <span class="gw-card-cost">💧${d.cost}</span>
                    <span class="gw-card-cd"></span>
                    <span class="gw-card-key">${d.key}</span>
                </button>`;
            this.q('.gw-deck[data-kind="plant"]').innerHTML = PLANTS.map(d => card(d, 'plant')).join('');
            this.q('.gw-deck[data-kind="bug"]').innerHTML = BUGS.map(d => card(d, 'bug')).join('');

            el.querySelectorAll('.gw-card').forEach(b => b.addEventListener('click', () => this.select(b.dataset.kind, b.dataset.id)));
            this.field.addEventListener('click', e => this.onFieldClick(e));
            this.field.addEventListener('pointermove', e => this.onFieldHover(e));
            this.field.addEventListener('pointerleave', () => { this.hover = null; this.renderHover(); });
            this.onKey = e => {
                if (!this.el || e.target.matches('input, textarea')) return;
                const k = e.key.toUpperCase();
                const p = PLANTS.find(d => d.key === k), b = BUGS.find(d => d.key === k);
                if (p) this.select('plant', p.id);
                else if (b) this.select('bug', b.id);
                else if (k === 'S') this.select('dig', 'dig');
                else if (e.key === 'Escape') this.select(null);
                else return;
                e.preventDefault();
            };
            document.addEventListener('keydown', this.onKey);

            const loop = () => { this.frame(); this.raf = requestAnimationFrame(loop); };
            this.raf = requestAnimationFrame(loop);
        },

        unmount() {
            cancelAnimationFrame(this.raf);
            document.removeEventListener('keydown', this.onKey);
            clearTimeout(this.bannerTimer);
            clearTimeout(this.tipTimer);
            this.el = null;
        },

        // Field x (0 = player 0's fence) → x on screen (your garden on the left)
        vx(x) { return this.flip ? 100 - x : x; },
        me() { return this.api.myIndex; },
        plantX(owner, col) { return owner === 0 ? COL_X[col] : 100 - COL_X[col]; },

        update(game, api) {
            this.game = game;
            this.api = api;
            this.flip = api.myIndex === 1;
            this.recvAt = performance.now();
            const s = game.state;

            // Names, colours and hearts (screen-left is you)
            const viewOwner = v => (this.flip ? 1 - v : v);
            [0, 1].forEach(v => {
                const o = viewOwner(v);
                const p = game.players[o];
                const side = this.q(`.gw-side[data-view="${v}"]`);
                const color = api.safeColor(p ? p.color : '#888');
                side.style.setProperty('--oc', color);
                side.querySelector('.gw-pname').textContent = p ? (o === api.myIndex ? `${p.nickname} (you)` : p.nickname) : 'Empty';
                const hearts = s ? s.hearts[o] : game.settings.hearts;
                const max = s ? s.maxHearts : game.settings.hearts;
                let h = '';
                for (let k = 0; k < max; k++) h += `<i class="${k < hearts ? '' : 'lost'}">❤</i>`;
                const hEl = side.querySelector('.gw-hearts');
                if (hEl.innerHTML !== h) hEl.innerHTML = h;
                this.q(`.gw-fence.${v === 0 ? 'left' : 'right'}`).style.setProperty('--oc', color);
            });
            this.colors = [0, 1].map(o => api.safeColor(game.players[o] ? game.players[o].color : '#888'));

            const playing = game.phase === 'playing';
            this.el.querySelector('.gw').classList.toggle('spectating', !api.isPlayer);
            if (!s) { this.renderCards(); return; }

            if (this.lastEventId === null) this.lastEventId = s.events.length ? s.events[s.events.length - 1].id : 0;
            this.syncEntities(s);
            this.playEvents(s);
            this.renderCards();
            if (!playing) this.select(null);
            if (game.phase === 'over') this.showResult(game, api);
        },

        // ── Entities ──
        syncEntities(s) {
            const seen = new Set();
            const fresh = this.synced; // only animate arrivals after the first sync
            const put = (key, kind, make) => {
                seen.add(key);
                let n = this.nodes.get(key);
                if (!n) {
                    const el = document.createElement('div');
                    make(el);
                    this.ents.appendChild(el);
                    n = { el, kind, isNew: true };
                    this.nodes.set(key, n);
                } else n.isNew = false;
                return n;
            };
            const laneY = l => (l + 0.5) * 20;

            for (const p of s.plants) {
                const n = put(`p${p.id}`, 'plant', el => {
                    el.className = `gw-ent gw-plant t-${p.t}${fresh ? ' sprout' : ''}`;
                    el.innerHTML = PLANT_ART[p.t] + '<span class="gw-hp"><i></i></span>';
                    el.style.setProperty('--oc', this.colors[p.o]);
                    el.style.left = `${this.vx(this.plantX(p.o, p.c))}%`;
                    el.style.top = `${laneY(p.l)}%`;
                    el.style.zIndex = 10 + p.l * 10;
                    el.classList.toggle('face-left', this.flip ? p.o === 0 : p.o === 1);
                    setTimeout(() => el.classList.remove('sprout'), 450);
                    this.lastShot.set(p.id, p.sa);
                });
                n.lane = p.l; n.px = this.plantX(p.o, p.c); n.owner = p.o; n.type = p.t;
                if (n.isNew && fresh) this.burst('gw-fx-dirt', this.vx(n.px), laneY(p.l), 7);
                this.setHp(n.el, `p${p.id}`, p.hp, p.m);
                if (p.t === 'acorn') {
                    n.el.classList.toggle('cracked1', p.hp / p.m < 0.66);
                    n.el.classList.toggle('cracked2', p.hp / p.m < 0.33);
                }
                if (p.t === 'pepper' && p.fx) n.el.classList.add('fuse');
                if (p.sa && this.lastShot.get(p.id) !== p.sa) {
                    n.el.classList.remove('fire'); void n.el.offsetWidth; n.el.classList.add('fire');
                    this.lastShot.set(p.id, p.sa);
                    // Little puff at the mouth, toward the enemy
                    const face = (p.o === 0 ? 1 : -1) * (this.flip ? -1 : 1);
                    this.spawnFx(`gw-fx-muzzle k-${p.t}`, this.vx(n.px) + face * 3.6, laneY(p.l));
                }
            }

            const now = performance.now();
            const dropTrail = now - this.lastTrail > 380;
            if (dropTrail) this.lastTrail = now;
            for (const b of s.bugs) {
                const dir = (b.o === 0 ? 1 : -1) * (this.flip ? -1 : 1); // on screen
                const n = put(`b${b.id}`, 'bug', el => {
                    el.className = `gw-ent gw-bug t-${b.t}${fresh ? ' spawn' : ''}`;
                    el.innerHTML = `<div class="gw-bug-body">${BUG_ART[b.t]}</div><span class="gw-hp"><i></i></span>`;
                    el.style.setProperty('--oc', this.colors[b.o]);
                    el.style.top = `${laneY(b.l)}%`;
                    el.style.zIndex = 11 + b.l * 10;
                    el.classList.toggle('face-left', dir < 0);
                    setTimeout(() => el.classList.remove('spawn'), 600);
                });
                n.x = b.x; n.v = b.v; n.lane = b.l; n.dir = dir; n.type = b.t;
                if (n.isNew && fresh) this.burst('gw-fx-dust', this.vx(b.x), laneY(b.l), 5);
                n.el.classList.toggle('eat', !!b.e);
                n.el.classList.toggle('slow', !!b.s);
                this.setHp(n.el, `b${b.id}`, b.hp, b.m);
                // Munching sends crumbs flying; snails leave a shiny trail
                if (b.e && Math.random() < 0.7) this.burst('gw-fx-crumb', this.vx(b.x) + dir * 3.2, laneY(b.l) - 2, 2);
                if (b.t === 'snail' && !b.e && dropTrail) this.slime(this.vx(b.x) - dir * 2.5, laneY(b.l));
            }

            for (const sh of s.shots) {
                const n = put(`s${sh.id}`, 'shot', el => {
                    el.className = `gw-ent gw-shot k-${sh.k}`;
                    el.style.top = `${laneY(sh.l)}%`;
                    el.style.zIndex = 12 + sh.l * 10;
                    if ((sh.o === 0) === this.flip) el.classList.add('face-left');
                });
                n.x = sh.x; n.v = SHOT_SPEED * (sh.o === 0 ? 1 : -1);
            }

            for (const [key, n] of this.nodes) {
                if (seen.has(key)) continue;
                if (n.kind === 'plant') {
                    this.lastShot.delete(Number(key.slice(1)));
                    if (n.type !== 'pepper') this.burst('gw-fx-dirt', this.vx(n.px), laneY(n.lane), 6);
                }
                n.el.remove();
                this.nodes.delete(key);
                this.lastHp.delete(key);
            }
            this.synced = true;
        },

        // A handful of particles flying out from a point
        burst(cls, xPct, yPct, count) {
            for (let k = 0; k < count; k++) {
                const d = document.createElement('i');
                d.className = `gw-part ${cls}`;
                d.style.left = `${xPct}%`;
                d.style.top = `${yPct}%`;
                const ang = -Math.PI * (0.1 + Math.random() * 0.8); // mostly upward
                const dist = 10 + Math.random() * 22;
                d.style.setProperty('--dx', `${Math.round(Math.cos(ang) * dist)}px`);
                d.style.setProperty('--dy', `${Math.round(Math.sin(ang) * dist)}px`);
                d.style.setProperty('--rot', `${Math.round(Math.random() * 360)}deg`);
                d.style.animationDelay = `${Math.round(Math.random() * 60)}ms`;
                this.fx.appendChild(d);
                setTimeout(() => d.remove(), 900);
            }
        },

        slime(xPct, yPct) {
            const d = document.createElement('i');
            d.className = 'gw-slime';
            d.style.left = `${xPct}%`;
            d.style.top = `${yPct}%`;
            this.trail.appendChild(d);
            setTimeout(() => d.remove(), 2600);
        },

        setHp(el, key, hp, max) {
            const prev = this.lastHp.get(key);
            if (prev != null && hp < prev) { el.classList.remove('hurt'); void el.offsetWidth; el.classList.add('hurt'); }
            this.lastHp.set(key, hp);
            const bar = el.querySelector('.gw-hp');
            bar.classList.toggle('show', hp < max);
            bar.firstChild.style.width = `${Math.max(0, hp / max) * 100}%`;
        },

        // Every frame: glide bugs and shots between server updates
        frame() {
            if (!this.el || !this.game) return;
            const g = this.game;
            const elapsed = g.phase === 'playing' ? Math.min(0.35, (performance.now() - this.recvAt) / 1000) : 0;
            for (const n of this.nodes.values()) {
                if (n.kind === 'plant') continue;
                const x = Math.max(0, Math.min(100, n.x + n.v * elapsed));
                n.el.style.left = `${this.vx(x)}%`;
            }
            this.tickClock();
            this.renderCooldowns();
        },

        tickClock() {
            const g = this.game, api = this.api, now = api.serverNow();
            const label = this.q('.gw-clock-label'), clock = this.q('.gw-clock'), msg = this.q('.gw-center-msg');
            const fmt = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
            if (g.phase === 'countdown' && g.countdownEndsAt) {
                const n = Math.max(1, Math.ceil((g.countdownEndsAt - now) / 1000));
                if (n !== this.lastCount) { this.lastCount = n; api.sound('tick'); msg.innerHTML = `<span class="gw-count">${n}</span>`; }
                label.textContent = 'Starting in'; clock.textContent = n;
                return;
            }
            if (this.lastCount !== null && g.phase === 'playing') {
                this.lastCount = null; api.sound('go');
                msg.innerHTML = '<span class="gw-count go">Grow!</span>';
                setTimeout(() => { if (this.el) msg.innerHTML = ''; }, 900);
            }
            const s = g.state;
            if (!s) return;
            if (g.phase === 'over') { label.textContent = 'Finished'; clock.textContent = fmt((s.endedAt || now) - s.startedAt); return; }
            if (s.deadline) { label.textContent = 'Time left'; clock.textContent = fmt(s.deadline - now); clock.classList.toggle('low', s.deadline - now < 20000); }
            else { label.textContent = 'Time'; clock.textContent = fmt(now - s.startedAt); }
        },

        // ── Cards ──
        renderCards() {
            const s = this.game && this.game.state, me = this.me();
            const dew = s && me !== -1 ? s.dew[me] : 0;
            this.q('.gw-dew b').textContent = s ? (me !== -1 ? dew : `${s.dew[0]} · ${s.dew[1]}`) : '—';
            this.el.querySelectorAll('.gw-card[data-kind="plant"], .gw-card[data-kind="bug"]').forEach(c => {
                const d = (c.dataset.kind === 'plant' ? PLANTS : BUGS).find(x => x.id === c.dataset.id);
                c.classList.toggle('poor', !s || dew < d.cost);
            });
            this.el.querySelectorAll('.gw-card').forEach(c => {
                c.classList.toggle('selected', !!this.selected && this.selected.id === c.dataset.id);
                c.disabled = !s || me === -1 || this.game.phase !== 'playing';
            });
        },

        renderCooldowns() {
            const s = this.game && this.game.state, me = this.me();
            if (!s || me === -1) return;
            const now = this.api.serverNow();
            this.el.querySelectorAll('.gw-card[data-kind="plant"], .gw-card[data-kind="bug"]').forEach(c => {
                const d = (c.dataset.kind === 'plant' ? PLANTS : BUGS).find(x => x.id === c.dataset.id);
                const left = Math.max(0, (s.ready[me][d.id] || 0) - now);
                const cd = c.querySelector('.gw-card-cd');
                const pct = left > 0 ? (left / d.cooldown) * 100 : 0;
                const want = `${pct.toFixed(1)}%`;
                if (cd.style.height !== want) cd.style.height = want;
                c.classList.toggle('cooling', left > 0);
            });
        },

        select(kind, id) {
            if (!kind || (this.selected && this.selected.id === id)) this.selected = null;
            else if (this.game && this.game.phase === 'playing' && this.me() !== -1) this.selected = { kind, id };
            this.renderCards();
            this.renderHover();
            this.field.classList.toggle('aiming', !!this.selected);
        },

        // ── Board input ──
        pointToCell(e) {
            const r = this.field.getBoundingClientRect();
            const sx = ((e.clientX - r.left) / r.width) * 100;
            const lane = Math.floor(((e.clientY - r.top) / r.height) * LANES);
            if (lane < 0 || lane >= LANES) return null;
            const x = this.vx(sx); // back to field coordinates
            const me = this.me();
            let col = -1;
            if (me !== -1) col = COL_X.findIndex((_, c) => Math.abs(this.plantX(me, c) - x) <= TILE_HALF);
            return { lane, col, x };
        },

        onFieldHover(e) {
            this.hover = this.pointToCell(e);
            this.renderHover();
        },

        renderHover() {
            const hl = this.q('.gw-lanehl'), ghost = this.q('.gw-ghost');
            const sel = this.selected, h = this.hover, me = this.me();
            hl.classList.add('hidden'); ghost.classList.add('hidden');
            if (!sel || !h || me === -1) return;
            if (sel.kind === 'bug') {
                hl.classList.remove('hidden');
                hl.style.top = `${h.lane * 20}%`;
                return;
            }
            if (h.col === -1) return;
            const taken = this.game.state && this.game.state.plants.some(p => p.o === me && p.l === h.lane && p.c === h.col);
            if (sel.kind === 'dig' ? !taken : taken) return;
            ghost.classList.remove('hidden');
            ghost.classList.toggle('dig', sel.kind === 'dig');
            ghost.style.left = `${this.vx(this.plantX(me, h.col))}%`;
            ghost.style.top = `${(h.lane + 0.5) * 20}%`;
            ghost.innerHTML = sel.kind === 'dig' ? shovelArt : PLANT_ART[sel.id];
        },

        onFieldClick(e) {
            const sel = this.selected, me = this.me();
            if (!sel || me === -1 || !this.game || this.game.phase !== 'playing') return;
            const h = this.pointToCell(e);
            if (!h) return;
            if (sel.kind === 'bug') {
                this.api.send({ type: 'send', bug: sel.id, lane: h.lane });
                this.select(null);
            } else if (h.col === -1) {
                this.tip('Plant inside your own garden (your side of the path).');
            } else if (sel.kind === 'dig') {
                this.api.send({ type: 'dig', lane: h.lane, col: h.col });
                this.select(null);
            } else {
                this.api.send({ type: 'plant', plant: sel.id, lane: h.lane, col: h.col });
                this.select(null);
            }
            this.hover = null; this.renderHover();
        },

        tip(text) {
            const t = this.q('.gw-tip');
            t.textContent = text; t.classList.add('flash');
            clearTimeout(this.tipTimer);
            this.tipTimer = setTimeout(() => { if (this.el) t.classList.remove('flash'); }, 1800);
        },

        // ── One-off effects ──
        playEvents(s) {
            const me = this.me();
            const lanePct = l => (l + 0.5) * 20;
            for (const ev of s.events) {
                if (ev.id <= this.lastEventId) continue;
                this.lastEventId = ev.id;
                if (ev.type === 'dew') {
                    const x = this.vx(this.plantX(ev.owner, ev.col));
                    if (ev.owner === me) this.flyDew(x, lanePct(ev.lane), ev.amount);
                    else this.spawnFx('gw-fx-dew', x, lanePct(ev.lane), `+${ev.amount}💧`);
                } else if (ev.type === 'hit') {
                    this.spawnFx(`gw-fx-hit k-${ev.kind}`, this.vx(ev.x), lanePct(ev.lane));
                    this.knockBug(ev.lane, ev.x);
                } else if (ev.type === 'pop') {
                    this.spawnFx('gw-fx-pop', this.vx(ev.x), lanePct(ev.lane));
                    this.deadBug(ev.bug, ev.owner, this.vx(ev.x), lanePct(ev.lane));
                } else if (ev.type === 'wilt') {
                    this.spawnFx('gw-fx-wilt', this.vx(this.plantX(ev.owner, ev.col)), lanePct(ev.lane));
                    this.burst('gw-fx-leaf', this.vx(this.plantX(ev.owner, ev.col)), lanePct(ev.lane) - 4, 6);
                } else if (ev.type === 'boom') {
                    const x = this.vx(this.plantX(ev.owner, ev.col));
                    const left = this.flip ? ev.owner === 0 : ev.owner === 1;
                    const fx = this.spawnFx('gw-fx-boom', x, lanePct(ev.lane));
                    fx.classList.toggle('toward-left', left);
                    const scorch = this.spawnFx('gw-fx-scorch', x, lanePct(ev.lane));
                    scorch.classList.toggle('toward-left', left);
                    for (let k = 0; k < 10; k++) this.burst('gw-fx-ember', x + (left ? -1 : 1) * k * 4, lanePct(ev.lane), 1);
                    this.shake('big');
                    this.api.sound('shoot');
                } else if (ev.type === 'fence') {
                    const side = (this.flip ? 1 - ev.owner : ev.owner) === 0 ? 'left' : 'right';
                    const f = this.q(`.gw-fence.${side}`);
                    f.classList.remove('struck'); void f.offsetWidth; f.classList.add('struck');
                    const fx = side === 'left' ? 1.5 : 98.5;
                    this.spawnFx('gw-fx-fence', fx, lanePct(ev.lane), '💔');
                    this.burst('gw-fx-splinter', fx, lanePct(ev.lane), 8);
                    this.shake(ev.owner === me ? 'big' : 'small');
                    this.api.sound(ev.owner === me ? 'lose' : 'hit');
                } else if (ev.type === 'nope' && ev.owner === me) {
                    this.tip(ev.msg);
                    this.api.sound('miss');
                }
            }
        },

        shake(size) {
            const b = this.q('.gw-board');
            b.classList.remove('shake', 'shake-big'); void b.offsetWidth;
            b.classList.add(size === 'big' ? 'shake-big' : 'shake');
        },

        // The bug that got hit jolts back a little (visual only)
        knockBug(lane, x) {
            let best = null, bestD = 6;
            for (const n of this.nodes.values()) {
                if (n.kind !== 'bug' || n.lane !== lane) continue;
                const d = Math.abs(n.x - x);
                if (d < bestD) { bestD = d; best = n; }
            }
            if (!best) return;
            const body = best.el.querySelector('.gw-bug-body');
            body.classList.remove('knock'); void body.offsetWidth; body.classList.add('knock');
        },

        // A defeated bug flips onto its back and floats away
        deadBug(type, owner, xPct, yPct) {
            if (!BUG_ART[type]) return;
            const d = document.createElement('div');
            d.className = 'gw-dead';
            const dir = (owner === 0 ? 1 : -1) * (this.flip ? -1 : 1);
            d.innerHTML = `<div class="gw-dead-in${dir < 0 ? ' face-left' : ''}">${BUG_ART[type]}</div>`;
            d.style.left = `${xPct}%`;
            d.style.top = `${yPct}%`;
            d.style.setProperty('--oc', this.colors ? this.colors[owner] : '#888');
            this.fx.appendChild(d);
            setTimeout(() => d.remove(), 1300);
        },

        // Your lily's dew flies into your dew counter
        flyDew(xPct, yPct, amount) {
            const root = this.q('.gw'), layer = this.q('.gw-flylayer'), counter = this.q('.gw-dew');
            const rr = root.getBoundingClientRect(), fr = this.field.getBoundingClientRect(), cr = counter.getBoundingClientRect();
            const sx = fr.left - rr.left + fr.width * xPct / 100, sy = fr.top - rr.top + fr.height * yPct / 100 - fr.height * 0.08;
            const ex = cr.left - rr.left + cr.width / 2, ey = cr.top - rr.top + cr.height / 2;
            const mx = (sx + ex) / 2 + (Math.random() - 0.5) * 40, my = Math.min(sy, ey) - 50;
            const d = document.createElement('div');
            d.className = 'gw-flydrop';
            d.innerHTML = `<span>💧</span><b>+${amount}</b>`;
            layer.appendChild(d);
            const anim = d.animate([
                { transform: `translate(${sx}px, ${sy}px) scale(.4)`, opacity: 0 },
                { transform: `translate(${sx}px, ${sy - 22}px) scale(1.15)`, opacity: 1, offset: 0.2 },
                { transform: `translate(${mx}px, ${my}px) scale(1)`, opacity: 1, offset: 0.55 },
                { transform: `translate(${ex}px, ${ey}px) scale(.5)`, opacity: 0.9 }
            ], { duration: 1100, easing: 'cubic-bezier(.4,0,.6,1)' });
            anim.onfinish = () => {
                d.remove();
                if (!this.el) return;
                counter.classList.remove('bump'); void counter.offsetWidth; counter.classList.add('bump');
            };
        },

        spawnFx(cls, xPct, yPct, text) {
            const d = document.createElement('div');
            d.className = `gw-fxi ${cls}`;
            d.style.left = `${xPct}%`;
            d.style.top = `${yPct}%`;
            if (text) d.textContent = text;
            this.fx.appendChild(d);
            setTimeout(() => d.remove(), 1400);
            return d;
        },

        showResult(game, api) {
            if (this.overShown === game.instanceId) return;
            this.overShown = game.instanceId;
            const r = game.result || {};
            const s = game.state || { hearts: [0, 0] };
            const names = game.players.map(p => p ? p.nickname : 'Player');
            const draw = r.winner == null;
            const youWon = !draw && r.winner === api.myIndex;
            const youLost = !draw && api.isPlayer && r.winner !== api.myIndex;
            const title = draw ? '🤝 It\'s a draw!' : youWon ? '🏆 Your garden wins!' : youLost ? '🥀 Your fence fell' : `🏆 ${names[r.winner]} wins!`;
            const sub = {
                fence: draw ? 'Both fences fell together' : `${names[1 - r.winner]}'s fence was broken through`,
                'time-up': draw ? 'Time\'s up — same hearts left' : `Time's up — ${names[r.winner]} kept more hearts`,
                'opponent-left': 'Opponent left the game'
            }[r.reason] || '';
            this.bannerTimer = setTimeout(() => {
                if (!this.el) return;
                const b = this.q('.gw-banner');
                b.innerHTML = `
                    <div class="gw-banner-title">${api.esc(title)}</div>
                    <div class="gw-banner-sub">${api.esc(sub)}</div>
                    <table class="td-stats">
                        <tr><th></th><th>${api.esc(names[0])}</th><th>${api.esc(names[1])}</th></tr>
                        <tr><td>Hearts left</td><td>${s.hearts[0]}</td><td>${s.hearts[1]}</td></tr>
                    </table>`;
                b.classList.remove('hidden');
                api.sound(youLost ? 'lose' : 'win');
            }, 700);
        }
    };

    window.MusicJamGames.register('garden-wars', view);
})();
