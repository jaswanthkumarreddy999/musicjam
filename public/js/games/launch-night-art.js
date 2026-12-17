// ── Launch Night: pictures ───────────────────────────────────────
// Every character and scene is drawn in code as SVG, so there are no image
// files to load. person(name, mood) is a bust, scene(name) is a backdrop.

(function () {
    const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
    const circle = (x, y, r, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
    const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
    const line = (d, stroke, w = 2, extra = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
    const text = (x, y, s, size, fill, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-family="system-ui, sans-serif" font-weight="800" ${extra}>${s}</text>`;
    const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
    // The same "random" number for the same input, so scenes never jump around
    const rnd = i => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5; return v - Math.floor(v); };

    /* ── Faces ── */
    function face(mood, ink, browY = 44) {
        const brows = {
            happy: `M36 ${browY}q5 -4 10 -1M54 ${browY - 1}q5 -3 10 1`,
            calm: `M36 ${browY}h10M54 ${browY}h10`,
            worried: `M36 ${browY + 2}l10 -5M54 ${browY - 3}l10 5`,
            smug: `M36 ${browY - 2}l10 3M54 ${browY}q5 -6 10 -3`
        }[mood];
        const mouth = {
            happy: path('M41 65q9 11 18 0z', '#7a2233') + path('M43.500 66h13l-2 2h-9z', '#fff'),
            calm: line('M43 67q7 4 14 0', ink, 2.4),
            worried: path('M45 70q5 -8 10 0q-5 3 -10 0z', '#7a2233'),
            smug: line('M43 68q8 2 15 -5', ink, 2.4)
        }[mood];
        const eyes = mood === 'smug'
            ? line('M37 52h8M55 52h8', ink, 3)
            : circle(41, 52, 3, ink) + circle(59, 52, 3, ink) + circle(42, 51, 1, '#fff') + circle(60, 51, 1, '#fff');
        return `<g class="la-eyes">${eyes}</g>${line(brows, ink, 2.6)}${mouth}`;
    }
    const head = skin => path('M43 74h14v14h-14z', skin) + path('M43 78q7 6 14 0v4q-7 5 -14 0z', 'rgba(0,0,0,.14)')
        + circle(27, 54, 5, skin) + circle(73, 54, 5, skin) + path('M28 46q0 -24 22 -24t22 24v10q0 24 -22 24t-22 -24z', skin);
    const body = (color, extra = '') => path('M10 124q0 -36 33 -38q7 7 14 0q33 2 33 38z', color) + extra;
    const blush = circle(34, 61, 4, 'rgba(255,90,90,.22)') + circle(66, 61, 4, 'rgba(255,90,90,.22)');

    const PEOPLE = {
        // Founder: messy hair, headphones, hoodie with a bird
        Dev: mood => body('#12b886', line('M42 88l-3 16M58 88l3 16', '#d8fff0', 2) + path('M45 108q6 -9 13 -3l6 -2l-5 5q-4 8 -14 5l-5 4z', '#eafff7'))
            + head('#c98a5e')
            + path('M26 48q-5 -27 20 -31q4 -7 10 -2q21 2 18 33q-5 -4 -7 -14q-10 5 -24 1q-11 2 -17 13z', '#2b1b17')
            + face(mood, '#2b1b17') + blush
            + line('M25 52q-3 -38 25 -38t25 38', '#39406b', 4) + rect(19, 47, 9, 17, '#5c7cfa', 'rx="4"') + rect(72, 47, 9, 17, '#5c7cfa', 'rx="4"'),
        // Mentor: silver bun, round glasses, cardigan
        Mira: mood => circle(50, 16, 11, '#cfd4e6') + body('#8a5cc7', path('M40 87l10 18l10 -18l-3 -2q-7 6 -14 0z', '#fff3d6') + circle(50, 112, 2, '#ffd479'))
            + head('#8d5a3b')
            + path('M26 50q-4 -30 24 -30t24 30q-4 -14 -14 -20q-18 8 -30 4q-3 8 -4 16z', '#dfe3f1')
            + face(mood, '#33202b', 41)
            + `<g fill="none" stroke="#ffd479" stroke-width="2.2"><circle cx="41" cy="52" r="8"/><circle cx="59" cy="52" r="8"/><path d="M49 51q1 -2 2 0M33 51l-6 -2M67 51l6 -2"/></g>`,
        // Singer: big pink hair, star earrings
        Nova: mood => path('M16 78q-8 -62 34 -62t34 62q-4 12 -14 10v-30h-40v30q-10 2 -14 -10z', '#ff6fae')
            + body('#ffb703', path('M38 88q12 12 24 0l4 3q-16 16 -32 0z', '#fff1c2')) + head('#f2c19b')
            + path('M27 48q-2 -28 24 -28q24 0 22 28q-8 -2 -12 -13q-14 12 -34 13z', '#ff8cc0')
            + face(mood, '#4a1f3a') + blush
            + times(2, i => path(`M${i ? 76 : 24} 62l2 4l4 .5l-3 3l1 4l-4 -2l-4 2l1 -4l-3 -3l4 -.5z`, '#ffe066')),
        // Rival CEO: slick hair, suit, bow tie
        Rex: mood => body('#23273f', path('M39 87l11 20l11 -20l-4 -2q-7 6 -14 0z', '#f4f6ff') + path('M41 90l9 5l9 -5v10l-9 -4l-9 4z', '#e03e52'))
            + head('#eac0a0')
            + path('M27 46q-2 -27 26 -27q22 1 20 27q-3 -13 -10 -17q-20 -3 -30 4q-4 5 -6 13z', '#171a2e')
            + line('M34 30q14 -9 30 -5', '#4a5280', 2)
            + face(mood, '#171a2e') + line('M44 62q6 -3 12 0', '#171a2e', 2),
        // The office cat
        Packet: mood => path('M16 124q0 -34 34 -34t34 34z', '#f08c3a') + path('M38 124q0 -24 12 -24t12 24z', '#ffe3c2')
            + path('M24 34l4 -22l18 12zM76 34l-4 -22l-18 12z', '#f08c3a') + path('M29 30l2 -11l9 6zM71 30l-2 -11l-9 6z', '#ffb3a7')
            + path('M20 56q0 -32 30 -32t30 32q0 32 -30 32t-30 -32z', '#f08c3a') + path('M34 68q0 -12 16 -12t16 12t-16 16t-16 -16z', '#ffe3c2')
            + line('M50 26v10M42 27l2 8M58 27l-2 8', '#b85d17', 3)
            + `<g class="la-eyes">${mood === 'worried' ? circle(38, 52, 7, '#fff8d6') + circle(62, 52, 7, '#fff8d6') + circle(38, 52, 4, '#2b1b17') + circle(62, 52, 4, '#2b1b17')
                : line('M32 54q6 -8 12 0M56 54q6 -8 12 0', '#2b1b17', 3)}</g>`
            + path('M46 64h8l-4 5z', '#e0566c') + line('M50 69q-5 7 -10 2M50 69q5 7 10 2', '#2b1b17', 2)
            + line('M30 66l-16 -3M30 71l-16 3M70 66l16 -3M70 71l16 3', '#fff', 1.5)
    };

    function person(who, mood = 'happy') {
        const draw = PEOPLE[who] || PEOPLE.Dev;
        return `<svg viewBox="0 0 100 124" aria-hidden="true">${draw(['happy', 'calm', 'worried', 'smug'].includes(mood) ? mood : 'happy')}</svg>`;
    }

    /* ── Scene pieces ── */
    const sky = (id, top, bottom) => `<defs><linearGradient id="la-${id}" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>${rect(0, 0, 800, 320, `url(#la-${id})`)}`;
    const stars = (n, h = 160) => times(n, i => circle(rnd(i) * 800, rnd(i + 99) * h, 0.8 + rnd(i + 7) * 1.4, '#fff', `class="la-twinkle" style="animation-delay:${-rnd(i + 3) * 4}s"`));
    const bird = (x, y, s = 1, color = '#2fe39a') => `<g transform="translate(${x} ${y}) scale(${s})">${path('M0 10q8 -16 22 -8l14 -8l-9 11q-3 15 -20 12l-12 9l3 -12z', color)}${circle(22, 3, 1.600, '#08121d')}</g>`;
    // A server rack with blinking lights
    const rack = (x, y, rows = 4, mood = '#2fe39a') => rect(x, y, 62, rows * 22 + 8, '#1b2138', 'rx="5"')
        + times(rows, r => rect(x + 6, y + 6 + r * 22, 50, 17, '#2b3354', 'rx="3"') + line(`M${x + 12} ${y + 12 + r * 22}h22M${x + 12} ${y + 17 + r * 22}h16`, '#48527f', 2)
            + circle(x + 48, y + 14 + r * 22, 2.600, mood, `class="la-blink" style="animation-delay:${-rnd(x + r) * 2}s"`));
    const crowd = (y, color, seed, n = 46) => times(n, i => {
        const x = i * (800 / (n - 1)), h = rnd(i + seed) * 14;
        return circle(x, y - h, 9, color) + path(`M${x - 13} 320v${-(312 - y + h)}q13 -12 26 0v${312 - y + h}z`, color)
            + (rnd(i * 3 + seed) > 0.6 ? line(`M${x + 8} ${y + 12 - h}l6 -30`, color, 5) : '');
    });
    const beam = (x, to, color, delay = 0) => path(`M${x - 5} 0h10L${to + 70} 260h-140z`, color, `class="la-beam" style="animation-delay:${delay}s"`);
    const note = (x, y, color, delay = 0) => `<g class="la-float" style="animation-delay:${delay}s">${line(`M${x} ${y}v-20l13 -4v20`, color, 3)}${circle(x - 4, y, 4.500, color)}${circle(x + 9, y - 4, 4.500, color)}</g>`;
    const desk = (y, color) => rect(0, y, 800, 320 - y, color) + rect(0, y, 800, 5, 'rgba(255,255,255,.12)');

    const SCENES = {
        garage: () => sky('garage', '#2a2350', '#4a2f55')
            + times(9, i => rect(0, i * 34, 800, 2, 'rgba(0,0,0,.14)'))
            + rect(70, 40, 150, 104, '#131a3a', 'rx="4" stroke="#7b5b46" stroke-width="8"') + circle(176, 74, 17, '#ffe9b0') + circle(169, 70, 15, '#131a3a') + line('M145 40v104M70 92h150', '#7b5b46', 5)
            + line('M0 18q100 34 200 8t200 8t200 -6t200 4', '#1a1533', 3)
            + times(15, i => circle(26 + i * 54, 26 + Math.sin(i) * 7, 5, ['#ffd166', '#ff7b9c', '#6ee7ff', '#9dff9a'][i % 4], `class="la-twinkle" style="animation-delay:${-i * 0.4}s"`))
            + rect(300, 60, 170, 92, '#e9dfc8', 'rx="4" transform="rotate(-2 385 106)"') + text(318, 98, 'HUMMINGBIRD', 18, '#2b2350', 'transform="rotate(-2 385 106)"') + bird(362, 120, 1, '#12a071')
            + desk(232, '#5f3d35')
            + rect(300, 168, 112, 66, '#12162b', 'rx="5"') + rect(306, 174, 100, 52, '#0d3b3a', 'rx="2"') + line('M312 214l16 -14l14 8l18 -22l16 10l22 -14', '#2fe39a', 3) + rect(346, 232, 20, 6, '#12162b')
            + rack(600, 138, 4) + rect(692, 186, 70, 48, '#a9784f') + line('M692 200h70M727 186v48', '#7d5434', 3)
            + rect(462, 214, 18, 20, '#ff7b5c', 'rx="3"') + line('M480 219q9 0 7 8t-7 3', '#ff7b5c', 3) + line('M466 206q4 -6 0 -12M474 206q4 -6 0 -12', 'rgba(255,255,255,.45)', 2)
            + line('M630 234q-20 40 -90 30t-120 40', '#1a1533', 4),

        studio: () => sky('studio', '#1b1140', '#3f1a5e')
            + rect(0, 60, 800, 3, '#ff4fd8', 'opacity=".7"') + rect(0, 196, 800, 3, '#4fe3ff', 'opacity=".5"')
            + times(14, i => path(`M${i * 60 + 10} 78l26 15v30l-26 15l-26 -15v-30z`, i % 3 ? '#2a1a52' : '#3b2270'))
            + `<g fill="none" stroke="#ffe9c9" stroke-width="9" opacity=".95"><circle cx="400" cy="112" r="64"/></g>` + circle(400, 112, 88, 'rgba(255,233,201,.09)')
            + rect(318, 66, 164, 96, '#0c0a1d', 'rx="7" stroke="#57408f" stroke-width="3"') + bird(372, 104, 1.700) + rect(328, 74, 42, 15, '#ff3b5c', 'rx="4"') + text(335, 86, 'LIVE', 11, '#fff', 'class="la-blink"')
            + text(420, 88, '2.1M', 14, '#fff')
            + rect(560, 72, 178, 130, '#130d2b', 'rx="6"') + times(6, i => circle(576, 90 + i * 19, 5, ['#ff7b9c', '#6ee7ff', '#ffd166'][i % 3]) + rect(588, 86 + i * 19, 50 + rnd(i) * 80, 7, 'rgba(255,255,255,.4)', 'rx="3"'))
            + desk(236, '#2a1846')
            + line('M220 236v-70l44 -22', '#8f93b5', 5) + rect(256, 124, 20, 34, '#d7daf0', 'rx="10"') + line('M258 134h16M258 141h16M258 148h16', '#8f93b5', 2)
            + times(3, i => rack(44 + i * 70, 142, 4, ['#ff5b52', '#5a6390', '#5a6390'][i])),

        stage: () => sky('stage', '#230b3f', '#6b1b54')
            + beam(120, 260, 'rgba(255,209,102,.24)') + beam(400, 400, 'rgba(255,255,255,.2)', -2) + beam(680, 540, 'rgba(110,231,255,.22)', -4)
            + rect(240, 26, 320, 126, '#15082b', 'rx="6" stroke="#ff8cc0" stroke-width="3"') + text(400, 78, 'No. 1', 40, '#ffe066', 'text-anchor="middle"') + text(400, 114, '“Kitchen Song”', 22, '#ff8cc0', 'text-anchor="middle"') + text(400, 138, 'NOVA', 13, '#fff', 'text-anchor="middle" letter-spacing="6"')
            + rect(130, 196, 540, 34, '#3a1547', 'rx="4"') + rect(130, 196, 540, 5, '#ff8cc0')
            + rect(150, 120, 56, 76, '#120823', 'rx="4"') + circle(178, 142, 13, '#3d2560') + circle(178, 172, 17, '#3d2560') + rect(594, 120, 56, 76, '#120823', 'rx="4"') + circle(622, 142, 13, '#3d2560') + circle(622, 172, 17, '#3d2560')
            + note(90, 110, '#ffd166') + note(706, 96, '#6ee7ff', -1.5) + note(60, 180, '#ff8cc0', -3) + note(744, 176, '#9dff9a', -2)
            + crowd(258, '#1c0a30', 5, 40) + crowd(286, '#10051d', 60, 34),

        world: () => sky('world', '#050b24', '#12315f') + stars(70, 300)
            + `<defs><radialGradient id="la-globe" cx=".35" cy=".3"><stop stop-color="#4fb4ff"/><stop offset="1" stop-color="#123b8f"/></radialGradient><clipPath id="la-clip"><circle cx="400" cy="200" r="150"/></clipPath></defs>`
            + circle(400, 200, 164, 'rgba(90,170,255,.16)') + circle(400, 200, 150, 'url(#la-globe)')
            + `<g clip-path="url(#la-clip)" fill="#3ecf8e">${path('M290 110q30 -30 62 -12q20 16 -2 30q10 24 -18 26q-12 30 -34 8q-26 -24 -8 -52z', '#3ecf8e')}${path('M320 206q28 -8 40 18q4 32 -22 70q-24 -18 -24 -48q-8 -28 6 -40z', '#3ecf8e')}${path('M418 108q34 -22 92 2q40 24 22 50q-34 4 -46 22q-26 2 -30 -18q-38 2 -44 -22q-10 -22 6 -34z', '#3ecf8e')}${path('M424 182q36 -8 48 20q0 40 -26 62q-22 -18 -22 -42q-16 -24 0 -40z', '#3ecf8e')}${path('M506 240q26 -10 36 10q-12 22 -36 14z', '#3ecf8e')}</g>`
            + `<g fill="none" stroke="rgba(255,255,255,.14)"><ellipse cx="400" cy="200" rx="60" ry="150"/><ellipse cx="400" cy="200" rx="115" ry="150"/><path d="M250 200h300M268 130h264M268 270h264"/></g>`
            + line('M442 130q60 -70 84 22', '#ffd166', 3, 'class="la-dash"') + line('M442 130q-60 -90 -112 100', '#ffd166', 3, 'class="la-dash"') + line('M442 130q30 40 8 88', '#ffd166', 3, 'class="la-dash"')
            + [[442, 130], [526, 152], [330, 230], [450, 218]].map(([x, y], i) => circle(x, y, 6, i ? '#ff6fae' : '#ffd166') + circle(x, y, 12, 'none', `stroke="${i ? '#ff6fae' : '#ffd166'}" stroke-width="2" class="la-blink"`)).join('')
            + `<g class="la-float">${path('M150 96l58 -14q10 2 2 8l-18 8l-8 24l-8 2l2 -22l-18 4l-6 8l-6 0l2 -12z', '#eef3ff')}</g>` + note(640, 110, '#6ee7ff', -1) + note(680, 220, '#ffd166', -2.5),

        factory: () => sky('factory', '#1d2746', '#39436b')
            + times(5, i => rect(40 + i * 160, 26, 100, 62, '#0f1630', 'rx="4"') + rect(44 + i * 160, 30, 92, 54, '#27386b', 'rx="2"'))
            + [[150, 150, 40, '#f4a259'], [214, 186, 26, '#5b8e7d'], [640, 144, 44, '#bc4b51']].map(([x, y, r, c], k) => `<g class="la-spin ${k === 1 ? 'back' : ''}" style="transform-origin:${x}px ${y}px">${times(8, i => rect(x - 6, y - r - 8, 12, 16, c, `rx="2" transform="rotate(${i * 45} ${x} ${y})"`))}${circle(x, y, r, c)}${circle(x, y, r * 0.4, '#1d2746')}</g>`).join('')
            + rect(318, 96, 164, 122, '#586394', 'rx="10"') + rect(336, 112, 128, 44, '#0f1630', 'rx="5"') + text(400, 140, 'MP3-O-MATIC', 15, '#2fe39a', 'text-anchor="middle"') + rect(344, 172, 112, 46, '#0b1024', 'rx="4"') + times(3, i => circle(352 + i * 14, 165, 3.500, ['#ff5b52', '#ffd166', '#2fe39a'][i], 'class="la-blink"'))
            + rect(0, 218, 800, 18, '#232b4d') + times(21, i => circle(i * 40, 227, 7, '#4b5687'))
            + `<g class="la-belt">${times(12, i => { const x = i * 80 - 80; return rect(x, 184, 46, 34, ['#c98f5a', '#b87a48', '#d8a06c'][i % 3], 'rx="3"') + text(x + 23, 208, ['♪', '♫', '🐋', '🥄'][i % 4], 18, '#3a2413', 'text-anchor="middle"'); })}</g>`
            + rect(318, 96, 20, 122, '#4a5484', 'rx="6"') + rect(462, 96, 20, 122, '#4a5484', 'rx="6"') + desk(250, '#171d38'),

        storm: () => sky('storm', '#0a0f22', '#1d2a44')
            + path('M0 0h800v70q-60 40 -120 8q-60 44 -130 6q-70 46 -140 4q-70 42 -140 2q-70 38 -130 -4q-70 34 -140 -6z', '#141c33')
            + `<g class="la-flash">${rect(0, 0, 800, 320, 'rgba(190,210,255,.16)')}${path('M566 40l-40 74h26l-30 70l76 -92h-30l28 -52z', '#ffe98a')}</g>`
            + times(60, i => line(`M${rnd(i) * 820} ${rnd(i + 40) * 250}l-7 22`, 'rgba(150,190,255,.4)', 1.500, `class="la-rain" style="animation-delay:${-rnd(i + 9)}s"`))
            + path('M60 152l150 -66l150 66z', '#2f2440') + rect(80, 152, 260, 120, '#453455') + rect(108, 178, 204, 94, '#1a1428') + rack(130, 190, 3, '#ff5b52') + rack(222, 190, 3, '#ffd166')
            + path('M86 152h248v8h-248z', '#241a33') + text(210, 146, 'HUMMINGBIRD', 14, '#8d7fa8', 'text-anchor="middle"')
            + rect(620, 130, 10, 142, '#241a33') + path('M582 150l86 -8M590 170l70 -6', 'none', 'stroke="#241a33" stroke-width="7"') + line('M340 176q150 46 284 -28', '#0d0a18', 3)
            + desk(270, '#141a2c') + times(6, i => `<ellipse cx="${60 + i * 140}" cy="${292 + (i % 2) * 12}" rx="46" ry="6" fill="rgba(140,180,255,.14)"/>`),

        city: () => sky('city', '#2b2e6e', '#f08a6b') + circle(610, 168, 46, '#ffd9a0')
            + times(18, i => { const w = 38 + rnd(i) * 26, h = 70 + rnd(i + 20) * 120, x = i * 46 - 10; return rect(x, 270 - h, w, h, '#3b3470') + times(12, k => (rnd(i * 13 + k) > 0.45 ? rect(x + 7 + (k % 3) * 11, 280 - h + Math.floor(k / 3) * 18, 6, 9, '#ffd98a') : '')); })
            + times(11, i => { const w = 56 + rnd(i + 50) * 30, h = 40 + rnd(i + 70) * 70, x = i * 78 - 20; return rect(x, 276 - h, w, h, '#241f4d') + times(8, k => (rnd(i * 17 + k) > 0.5 ? rect(x + 9 + (k % 4) * 13, 286 - h + Math.floor(k / 4) * 18, 7, 9, '#ffc46b') : '')); })
            + rect(0, 0, 800, 12, '#15122f') + rect(262, 0, 10, 272, '#15122f') + rect(530, 0, 10, 272, '#15122f')
            + desk(266, '#2c2350') + rect(404, 48, 96, 46, '#15122f', 'rx="8"') + text(452, 80, '1,000,000', 17, '#2fe39a', 'text-anchor="middle"')
            + path('M78 268l8 -42h44l8 42z', '#d9774a') + times(7, i => path(`M108 228q${(i - 3) * 22} -70 ${(i - 3) * 26} -96q${(3 - i) * 4} 50 ${(3 - i) * 22} 96z`, i % 2 ? '#2fae72' : '#3fcf8a')),

        alley: () => sky('alley', '#0b0d1f', '#23183a')
            + path('M0 0h220l60 320h-280z', '#191430') + path('M800 0h-220l-60 320h280z', '#191430')
            + times(26, i => rect((i % 5) * 46 + (i % 2) * 12, Math.floor(i / 5) * 46 + 14, 34, 13, 'rgba(255,255,255,.035)', 'rx="2"') + rect(800 - (i % 5) * 46 - 46, Math.floor(i / 5) * 46 + 24, 34, 13, 'rgba(255,255,255,.035)', 'rx="2"'))
            + circle(400, 62, 30, '#f3eccf') + path('M330 320l40 -150h60l40 150z', '#2c2347')
            + '<g transform="translate(168 0)">' + rect(28, 56, 156, 48, '#0a0817', 'rx="8" stroke="#ff3b5c" stroke-width="3"') + text(106, 90, 'MAGPIE', 27, '#ff5b75', 'text-anchor="middle" class="la-blink"') + '</g>'
            + '<g transform="translate(-176 0)">' + rect(630, 70, 136, 92, '#120d24', 'rx="6" stroke="#ffd166" stroke-width="2"') + text(698, 98, 'TICKETS', 19, '#ffd166', 'text-anchor="middle"') + rect(650, 112, 96, 36, '#ffe9b0', 'rx="4"') + '</g>'
            + times(7, i => { const x = 190 + i * 70, y = 214 + (i % 2) * 26, s = 1 + (i % 2) * 0.25; return `<g class="la-float" style="animation-delay:${-i * 0.7}s" transform="translate(${x} ${y}) scale(${s})">${line('M20 0v-12', '#6b7399', 3)}${circle(20, -14, 4, '#ff3b5c', 'class="la-blink"')}${rect(0, 0, 40, 30, '#8b93b8', 'rx="7"')}${rect(5, 8, 30, 12, '#14182e', 'rx="5"')}${circle(13, 14, 3.500, '#ff3b5c')}${circle(27, 14, 3.500, '#ff3b5c')}${rect(6, 32, 28, 24, '#6b7399', 'rx="5"')}</g>`; }),

        office: () => sky('office', '#d8e2f7', '#aebfe6')
            + times(4, i => rect(30 + i * 196, 24, 150, 104, '#eef4ff', 'rx="4" stroke="#8c9ccb" stroke-width="5"') + rect(34 + i * 196, 78, 142, 46, '#bfe0c8'))
            + times(4, r => times(4 - r, i => {
                const x = 268 + i * 66 + r * 33, y = 206 - r * 44;
                return `<g>${rect(x, y, 10, 48, '#fff', `rx="2" transform="rotate(20 ${x} ${y + 48})" stroke="#6b7bb5"`)}${rect(x + 42, y, 10, 48, '#fff', `rx="2" transform="rotate(-20 ${x + 52} ${y + 48})" stroke="#6b7bb5"`)}${rect(x - 2, y - 3, 58, 6, ['#ff7b9c', '#5c7cfa', '#2fae72', '#f4a259'][(r + i) % 4], 'rx="2"')}</g>`;
            }))
            + text(392, 46, 'Suggestions', 14, '#c2255c', 'text-anchor="middle"') + text(394, 64, 'z z Z', 14, '#5f3dc4', 'text-anchor="middle" class="la-float"')
            + desk(254, '#8a6a52')
            + times(2, i => rect(60 + i * 540, 182, 110, 66, '#262c4a', 'rx="5"') + rect(66 + i * 540, 188, 98, 54, i ? '#5b2333' : '#1f5d50', 'rx="2"') + rect(108 + i * 540, 246, 14, 10, '#262c4a'))
            + line('M76 222l20 -12l16 8l22 -18l18 10', '#7dffcb', 3) + text(655, 224, '…', 34, '#ff9aa8', 'text-anchor="middle" class="la-blink"'),

        stadium: () => sky('stadium', '#0a0a2c', '#4b1d6b') + stars(50, 110)
            + [[130, 70, '#ffd166'], [660, 60, '#6ee7ff'], [250, 44, '#ff6fae'], [560, 92, '#9dff9a']].map(([x, y, c], k) => `<g class="la-burst" style="transform-origin:${x}px ${y}px;animation-delay:${-k * 0.8}s">${times(12, i => { const a = i * Math.PI / 6; return line(`M${x + Math.cos(a) * 12} ${y + Math.sin(a) * 12}L${x + Math.cos(a) * 36} ${y + Math.sin(a) * 36}`, c, 3); })}</g>`).join('')
            + path('M0 170q400 -96 800 0v150h-800z', '#2b1650') + times(5, r => line(`M0 ${186 + r * 13}q400 -${92 - r * 8} 800 0`, 'rgba(255,255,255,.09)', 3))
            + times(120, i => circle(rnd(i) * 800, 168 + rnd(i + 31) * 70, 1.800, ['#ffd166', '#6ee7ff', '#ff8cc0', '#fff'][i % 4], `class="la-twinkle" style="animation-delay:${-rnd(i) * 4}s"`))
            + beam(200, 350, 'rgba(255,111,174,.22)') + beam(600, 450, 'rgba(110,231,255,.22)', -3)
            + rect(280, 104, 240, 106, '#0d0620', 'rx="8" stroke="#ffd166" stroke-width="3"') + circle(400, 152, 34, '#2c7be5') + path('M380 136q16 -12 26 2q-4 14 -16 12q-12 0 -10 -14zM400 160q16 -6 20 6q-6 14 -16 10z', '#3ecf8e') + bird(380, 148, 1.100, '#fff')
            + text(400, 203, 'LIVE FROM EVERYWHERE', 11, '#ffd166', 'text-anchor="middle"')
            + rect(230, 212, 340, 24, '#3a1c66', 'rx="4"') + rect(230, 212, 340, 4, '#ff8cc0') + crowd(264, '#170a30', 12, 44) + crowd(292, '#0c0519', 80, 36)
    };

    function scene(name) {
        return `<svg class="la-scene" viewBox="0 0 800 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${(SCENES[name] || SCENES.garage)()}</svg>`;
    }

    window.LaunchNightArt = { person, scene };
})();
