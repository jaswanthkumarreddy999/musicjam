// ── Mini-games hub (client) ──────────────────────────────────────
// Shows the Games overlay on top of the room (music keeps playing),
// lists the games the server offers, runs the shared lobby, and hands
// the playing screen to the game's own view.
//
// A game view registers itself with:
//   MusicJamGames.register('game-id', {
//     seatLabels: ['Left', 'Right'],      // optional names for player seats
//     extras: [{ label, open() {} }],     // optional lobby buttons, such as a guide
//     openSettings() {},                  // optional settings for a new game
//     mount(container, api) {},           // build the play screen
//     update(game, api) {},               // called on every state change
//     unmount() {}                        // clean up timers / listeners
//   });
// api: { socket, myId, myIndex, isPlayer, send(data), serverNow(), esc(str), sound(name) }

(function () {
    const views = new Map();
    window.MusicJamGames = { register: (id, view) => views.set(id, view) };

    class GamesHub {
        constructor(room, socket) {
            this.room = room;            // RoomSocketManager
            this.socket = socket;
            this.catalog = [];
            this.game = null;            // latest game-state from the server
            this.open = false;
            this.mounted = null;         // { key, view } of the mounted play view
            this.muted = false;
            try { this.muted = localStorage.getItem('musicjam-games-muted') === '1'; } catch {}

            this.buildDom();
            this.bindSocket();
            this.loadCatalog();
        }

        /* ── DOM ── */
        buildDom() {
            // Header button
            const actions = document.querySelector('.room-actions');
            this.btn = document.createElement('button');
            this.btn.className = 'btn btn-outline btn-small games-btn';
            this.btn.id = 'games-btn';
            this.btn.innerHTML = '<span aria-hidden="true">🎮</span> Games<span class="games-badge hidden"></span>';
            this.btn.addEventListener('click', () => this.show());
            if (actions) actions.prepend(this.btn);
            this.badge = this.btn.querySelector('.games-badge');

            // Overlay
            this.overlay = document.createElement('div');
            this.overlay.className = 'games-overlay hidden';
            this.overlay.innerHTML = `
                <div class="games-panel" role="dialog" aria-label="Mini games">
                    <header class="games-header">
                        <button class="games-back hidden" title="All games">←</button>
                        <div class="games-title">🎮 Mini Games</div>
                        <div class="games-np" title="Music keeps playing while you play">
                            <button class="games-np-btn" title="Play / pause music">▶</button>
                            <div class="games-np-text"><span class="games-np-title">Nothing playing</span></div>
                        </div>
                        <button class="games-icon-btn games-mute" title="Game sounds"></button>
                        <button class="games-icon-btn games-close" title="Close">✕</button>
                    </header>
                    <div class="games-body"></div>
                </div>`;
            document.body.appendChild(this.overlay);
            this.body = this.overlay.querySelector('.games-body');
            this.backBtn = this.overlay.querySelector('.games-back');
            this.npTitle = this.overlay.querySelector('.games-np-title');
            this.npBtn = this.overlay.querySelector('.games-np-btn');
            this.muteBtn = this.overlay.querySelector('.games-mute');

            this.overlay.querySelector('.games-close').addEventListener('click', () => this.hide());
            this.overlay.addEventListener('click', e => { if (e.target === this.overlay) this.hide(); });
            document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.open && !document.querySelector('dialog[open]')) this.hide(); });
            this.npBtn.addEventListener('click', () => this.room.audioPlayer && this.room.audioPlayer.handlePlayPause());
            this.muteBtn.addEventListener('click', () => {
                this.muted = !this.muted;
                try { localStorage.setItem('musicjam-games-muted', this.muted ? '1' : '0'); } catch {}
                this.renderMute();
            });
            this.backBtn.addEventListener('click', () => this.leaveToCatalog());
            this.renderMute();
        }

        renderMute() { this.muteBtn.textContent = this.muted ? '🔇' : '🔊'; }

        show() {
            this.open = true;
            this.overlay.classList.remove('hidden');
            this.badge.classList.add('hidden');
            document.body.classList.add('games-open');
            this.render();
            this.updateNowPlaying();
            clearInterval(this.npTimer);
            this.npTimer = setInterval(() => this.updateNowPlaying(), 1000);
        }

        hide() {
            this.open = false;
            this.overlay.classList.add('hidden');
            document.body.classList.remove('games-open');
            clearInterval(this.npTimer);
            this.unmountView();
        }

        updateNowPlaying() {
            const ap = this.room.audioPlayer;
            const title = document.getElementById('song-title');
            const hasSong = ap && ap.loadedSongId && title && title.textContent.trim();
            this.npTitle.textContent = hasSong ? title.textContent.trim() : 'Nothing playing';
            this.npBtn.textContent = hasSong && !ap.media.paused ? '❚❚' : '▶';
            this.npBtn.disabled = !hasSong;
        }

        /* ── Server ── */
        async loadCatalog() {
            try {
                const res = await fetch('/api/games');
                const data = await res.json();
                this.catalog = data.games || [];
            } catch { this.catalog = []; }
            if (this.open) this.render();
        }

        bindSocket() {
            const s = this.socket;
            s.on('room-joined', () => s.emit('game-sync'));
            if (this.room.isConnected) s.emit('game-sync');

            s.on('game-error', e => this.room.showToast(e.message || 'Game error', 'error'));

            s.on('game-state', game => {
                const prev = this.game;
                this.game = game;
                // Let people outside the overlay know a game is waiting for players
                if (game && game.phase === 'lobby' && (!prev || prev.instanceId !== game.instanceId)) {
                    const owner = game.players.find(p => p && p.socketId === game.ownerId);
                    const def = this.def(game.gameId);
                    if (game.ownerId !== s.id) {
                        if (!this.open) this.badge.classList.remove('hidden');
                        this.room.showToast(`🎮 ${owner ? owner.nickname : 'Someone'} opened ${def ? def.name : 'a game'} — tap Games to join`, 'info');
                    }
                }
                if (!game) this.badge.classList.add('hidden');
                if (this.open) this.render();
            });
        }

        def(id) { return this.catalog.find(g => g.id === id); }
        myIndex() { return this.game ? this.game.players.findIndex(p => p && p.socketId === this.socket.id) : -1; }

        /* ── Rendering ── */
        // A finished game this viewer chose to leave is shown as "no game"
        current() {
            const g = this.game;
            return g && g.phase === 'over' && this.dismissed === g.instanceId ? null : g;
        }

        render() {
            if (!this.open) return;
            const g = this.current();
            this.backBtn.classList.toggle('hidden', !g);
            if (!g) { this.unmountView(); this.renderCatalog(); return; }
            if (g.phase === 'lobby') { this.unmountView(); this.renderLobby(); return; }
            this.renderPlay();
        }

        renderCatalog() {
            const esc = s => this.room.escapeHtml(s);
            if (!this.catalog.length) {
                this.body.innerHTML = '<p class="games-empty">Loading games…</p>';
                return;
            }
            this.body.innerHTML = `
                <p class="games-intro">Play with people in this room while the music keeps going.</p>
                <div class="games-grid">
                    ${this.catalog.map(g => `
                        <div class="game-card">
                            <div class="game-card-emoji">${esc(g.emoji)}</div>
                            <div class="game-card-info">
                                <h3>${esc(g.name)}</h3>
                                <p>${esc(g.description)}</p>
                                <span class="game-card-players">${g.minPlayers === g.maxPlayers ? g.minPlayers : `${g.minPlayers}–${g.maxPlayers}`} players</span>
                            </div>
                            <button class="btn btn-primary btn-small" data-open="${esc(g.id)}">Play</button>
                        </div>`).join('')}
                    <div class="game-card game-card-soon">
                        <div class="game-card-emoji">✨</div>
                        <div class="game-card-info"><h3>More games coming</h3><p>New mini games will show up here.</p></div>
                    </div>
                </div>`;
            this.body.querySelectorAll('[data-open]').forEach(b =>
                b.addEventListener('click', () => {
                    const view = views.get(b.dataset.open);
                    this.socket.emit('game-open', { gameId: b.dataset.open, settings: view && view.openSettings ? view.openSettings() : {} });
                }));
        }

        renderLobby() {
            const g = this.game, def = this.def(g.gameId);
            const view = views.get(g.gameId) || {};
            const esc = s => this.room.escapeHtml(s);
            const me = this.socket.id, mine = this.myIndex();
            const isOwner = g.ownerId === me;
            const filled = g.players.filter(Boolean).length;
            const canStart = isOwner && def && filled >= def.minPlayers;

            const seats = g.players.map((p, i) => {
                const label = (view.seatLabels && view.seatLabels[i]) || `Player ${i + 1}`;
                if (p) {
                    const you = p.socketId === me;
                    return `<div class="lobby-seat filled" style="--seat:${this.room.safeColor(p.color)}">
                        <div class="lobby-seat-label">${esc(label)}</div>
                        <div class="lobby-avatar">${esc(p.nickname.charAt(0).toUpperCase())}</div>
                        <div class="lobby-name">${esc(p.nickname)}${you ? ' (you)' : ''}${p.socketId === g.ownerId ? ' 👑' : ''}</div>
                        ${you ? '<button class="btn btn-small lobby-leave" data-leave>Leave seat</button>' : ''}
                    </div>`;
                }
                const action = mine === -1 ? 'Take seat' : 'Switch here';
                return `<div class="lobby-seat empty">
                    <div class="lobby-seat-label">${esc(label)}</div>
                    <div class="lobby-avatar">?</div>
                    <div class="lobby-name">Waiting for player…</div>
                    <button class="btn btn-outline btn-small" data-seat="${i}">${action}</button>
                </div>`;
            }).join(`<div class="lobby-vs">${def && def.coop ? '+' : 'VS'}</div>`);

            const settings = (def ? def.settings : []).map(s => {
                const current = g.settings[s.key];
                if (!isOwner) {
                    const opt = s.options.find(o => o.value === current);
                    return `<div class="lobby-setting"><span>${esc(s.label)}</span><strong>${esc(opt ? opt.label : String(current))}</strong></div>`;
                }
                return `<label class="lobby-setting"><span>${esc(s.label)}</span>
                    <select data-setting="${esc(s.key)}">
                        ${s.options.map((o, i) => `<option value="${i}" ${o.value === current ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
                    </select></label>`;
            }).join('');

            this.body.innerHTML = `
                <div class="lobby">
                    <div class="lobby-head">
                        <span class="lobby-emoji">${esc(def ? def.emoji : '🎮')}</span>
                        <div><h2>${esc(def ? def.name : g.gameId)}</h2><p>${esc(def ? def.description : '')}</p></div>
                    </div>
                    ${view.extras ? `<div class="lobby-extras">${view.extras.map((x, i) => `<button class="btn btn-outline btn-small" data-extra="${i}">${esc(x.label)}</button>`).join('')}</div>` : ''}
                    <div class="lobby-seats">${seats}</div>
                    <div class="lobby-settings">
                        <h4>Game settings${isOwner ? '' : ' <small>(chosen by 👑)</small>'}</h4>
                        <div class="lobby-settings-grid">${settings}</div>
                    </div>
                    <div class="lobby-actions">
                        ${isOwner
                            ? `<button class="btn btn-primary" data-start ${canStart ? '' : 'disabled'}>${canStart ? 'Start game' : `Waiting for ${def ? def.minPlayers - filled : ''} more player(s)…`}</button>
                               <button class="btn btn-small lobby-cancel" data-close>Cancel game</button>`
                            : `<p class="lobby-wait">${mine === -1 ? 'Take a seat to play, or stay to watch.' : 'Waiting for 👑 to start…'}</p>`}
                    </div>
                </div>`;

            this.body.querySelectorAll('[data-seat]').forEach(b => b.addEventListener('click', () => {
                const slot = Number(b.dataset.seat);
                this.socket.emit(mine === -1 ? 'game-join' : 'game-switch-slot', { slot });
            }));
            this.body.querySelectorAll('[data-extra]').forEach(b => b.addEventListener('click', () => view.extras[Number(b.dataset.extra)].open()));
            this.body.querySelector('[data-leave]')?.addEventListener('click', () => this.socket.emit('game-leave'));
            this.body.querySelector('[data-start]')?.addEventListener('click', () => this.socket.emit('game-start'));
            this.body.querySelector('[data-close]')?.addEventListener('click', () => this.socket.emit('game-close'));
            this.body.querySelectorAll('[data-setting]').forEach(sel => sel.addEventListener('change', () => {
                const s = def.settings.find(x => x.key === sel.dataset.setting);
                this.socket.emit('game-settings', { settings: { [s.key]: s.options[Number(sel.value)].value } });
            }));
        }

        renderPlay() {
            const g = this.game;
            const view = views.get(g.gameId);
            if (!view) { this.body.innerHTML = '<p class="games-empty">This game needs a newer version of the page. Refresh to play.</p>'; return; }

            const key = g.instanceId;
            if (!this.mounted || this.mounted.key !== key) {
                this.unmountView();
                this.body.innerHTML = '<div class="game-stage"></div><div class="game-footer"></div>';
                this.stage = this.body.querySelector('.game-stage');
                this.footer = this.body.querySelector('.game-footer');
                view.mount(this.stage, this.api());
                this.mounted = { key, view };
                this.footerKey = null;
            }
            view.update(g, this.api());
            this.renderFooter();
        }

        renderFooter() {
            const g = this.game, mine = this.myIndex();
            // Games that stream state would otherwise rebuild the buttons mid-click
            const key = `${g.phase === 'over'}:${mine}`;
            if (this.footerKey === key) return;
            this.footerKey = key;
            if (g.phase !== 'over') {
                this.footer.innerHTML = mine === -1
                    ? '<span class="game-footer-note">👀 Spectating</span>'
                    : '<button class="btn btn-small lobby-cancel" data-forfeit>Leave game</button>';
                this.footer.querySelector('[data-forfeit]')?.addEventListener('click', () => {
                    if (confirm(this.leaveWarning())) this.socket.emit('game-leave');
                });
                return;
            }
            this.footer.innerHTML = `
                ${mine !== -1 ? `<button class="btn btn-primary" data-rematch>${this.def(g.gameId)?.coop ? 'Play again' : 'Rematch'}</button>` : ''}
                <button class="btn btn-outline" data-done>Back to games</button>`;
            this.footer.querySelector('[data-rematch]')?.addEventListener('click', () => this.socket.emit('game-rematch'));
            this.footer.querySelector('[data-done]').addEventListener('click', () => this.leaveToCatalog());
        }

        leaveWarning() {
            const def = this.def(this.game.gameId);
            return def && def.coop
                ? 'Leave the game? It ends for your teammate too.'
                : 'Leave the game? Your opponent wins.';
        }

        // "←" button: leave whatever game we are in and show the list
        leaveToCatalog() {
            const g = this.game;
            if (!g) return;
            if (g.phase === 'over') { this.dismissed = g.instanceId; this.render(); return; }
            if (g.ownerId === this.socket.id && g.phase === 'lobby') { this.socket.emit('game-close'); return; }
            if (this.myIndex() !== -1) {
                if (g.phase === 'playing' && !confirm(this.leaveWarning())) return;
                this.socket.emit('game-leave');
            } else {
                this.hide(); // spectator: just close the overlay
            }
        }

        unmountView() {
            if (this.mounted) {
                try { this.mounted.view.unmount && this.mounted.view.unmount(); } catch (e) { console.error(e); }
                this.mounted = null;
            }
        }

        api() {
            const idx = this.myIndex();
            return {
                socket: this.socket,
                myId: this.socket.id,
                myIndex: idx,
                isPlayer: idx !== -1,
                send: data => this.socket.emit('game-input', data),
                serverNow: () => this.room.audioPlayer ? this.room.audioPlayer.serverNow() : Date.now(),
                esc: s => this.room.escapeHtml(s),
                safeColor: c => this.room.safeColor(c),
                sound: name => this.playSound(name)
            };
        }

        /* ── Tiny synthesized sound effects (no audio files) ── */
        playSound(name) {
            if (this.muted) return;
            try {
                this.ac = this.ac || new (window.AudioContext || window.webkitAudioContext)();
                const ac = this.ac, t = ac.currentTime;
                const tone = (freq, endFreq, dur, type = 'square', vol = 0.08, delay = 0) => {
                    const o = ac.createOscillator(), gn = ac.createGain();
                    o.type = type;
                    o.frequency.setValueAtTime(freq, t + delay);
                    o.frequency.exponentialRampToValueAtTime(endFreq, t + delay + dur);
                    gn.gain.setValueAtTime(vol, t + delay);
                    gn.gain.exponentialRampToValueAtTime(0.001, t + delay + dur);
                    o.connect(gn).connect(ac.destination);
                    o.start(t + delay); o.stop(t + delay + dur);
                };
                if (name === 'shoot') tone(900, 120, 0.18, 'square', 0.07);
                else if (name === 'hit') tone(160, 40, 0.3, 'sawtooth', 0.12);
                else if (name === 'tick') tone(660, 660, 0.06, 'sine', 0.05);
                else if (name === 'go') tone(880, 1320, 0.2, 'sine', 0.08);
                else if (name === 'win') [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.08, i * 0.12));
                else if (name === 'lose') [392, 330, 262].forEach((f, i) => tone(f, f * 0.98, 0.22, 'triangle', 0.08, i * 0.15));
                else if (name === 'miss') tone(300, 200, 0.15, 'sine', 0.05);
                else if (name === 'thunk') { tone(220, 90, 0.07, 'triangle', 0.09); this.noise(0.04, 0.05, 2400); }
                else if (name === 'boom') { this.noise(0.6, 0.35, 700); tone(120, 30, 0.5, 'sawtooth', 0.12); }
                else if (name === 'power') [660, 880, 1175, 1568].forEach((f, i) => tone(f, f * 1.02, 0.1, 'sine', 0.07, i * 0.06));
                else if (name === 'whoosh') { this.noise(0.7, 0.12, 1800); tone(200, 900, 0.6, 'sine', 0.05); }
                else if (name === 'freeze') [1568, 1319, 1047].forEach((f, i) => tone(f, f, 0.12, 'triangle', 0.05, i * 0.05));
            } catch { /* audio not available */ }
        }

        // Filtered white noise — thuds, blasts and whooshes
        noise(dur, vol, freq) {
            try {
                const ac = this.ac, t = ac.currentTime;
                const len = Math.max(1, Math.floor(ac.sampleRate * dur));
                const buf = ac.createBuffer(1, len, ac.sampleRate);
                const data = buf.getChannelData(0);
                for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
                const src = ac.createBufferSource(), filt = ac.createBiquadFilter(), gn = ac.createGain();
                src.buffer = buf;
                filt.type = 'lowpass'; filt.frequency.value = freq;
                gn.gain.setValueAtTime(vol, t);
                gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
                src.connect(filt).connect(gn).connect(ac.destination);
                src.start(t);
            } catch { /* audio not available */ }
        }
    }

    // room.js fires this once its socket exists (after the nickname step)
    window.addEventListener('musicjam:socket', e => {
        if (window.gamesHub) return;
        window.gamesHub = new GamesHub(window.roomManager, e.detail.socket);
    });
})();
