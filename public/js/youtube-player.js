// ── YouTube player for Watch Together ──────────────────────────────
// Wraps YouTube's IFrame Player API in the parts of the <video> element
// interface that Watch Together uses (paused, currentTime, duration,
// readyState, play(), pause(), events), so the same sync code drives an
// uploaded file or a YouTube video.
//
// People can also use YouTube's own controls inside the player. Those
// actions are reported through onUserAction(type, time) so the room can
// follow them; actions the app itself performs are not reported back.

class YouTubeMedia {
    constructor(container, { onUserAction } = {}) {
        this.container = container;
        this.onUserAction = onUserAction || (() => {});
        this.player = null;
        this.kind = 'youtube';
        this.embedId = null;
        this._ready = false;
        this._state = -1;          // YT.PlayerState; -1 = unstarted
        this._listeners = {};
        this._ownActionUntil = 0;  // state changes before this time were caused by the app
        this._pendingSeek = null;
        this._pendingPlay = false;
        this._lastTime = 0;
        this._lastTick = 0;
        this._watchTimer = null;
    }

    // ── Loading ──
    static loadApi() {
        if (window.YT && window.YT.Player) return Promise.resolve();
        if (!YouTubeMedia._apiPromise) {
            YouTubeMedia._apiPromise = new Promise((resolve, reject) => {
                const previous = window.onYouTubeIframeAPIReady;
                window.onYouTubeIframeAPIReady = () => {
                    if (typeof previous === 'function') previous();
                    resolve();
                };
                const s = document.createElement('script');
                s.src = 'https://www.youtube.com/iframe_api';
                s.onerror = () => { YouTubeMedia._apiPromise = null; reject(new Error('Could not load the YouTube player')); };
                document.head.appendChild(s);
            });
        }
        return YouTubeMedia._apiPromise;
    }

    async loadVideo(youtubeId) {
        this.destroy();
        this.embedId = youtubeId;
        await YouTubeMedia.loadApi();
        if (this.embedId !== youtubeId) return; // replaced while the API loaded

        // YT.Player replaces the element it is given, so give it a fresh child
        const target = document.createElement('div');
        this.container.innerHTML = '';
        this.container.appendChild(target);

        this.player = new YT.Player(target, {
            videoId: youtubeId,
            width: '100%',
            height: '100%',
            playerVars: {
                playsinline: 1,     // iPhone: play in the page, not forced fullscreen
                rel: 0,             // related videos only from the same channel
                modestbranding: 1,
                origin: location.origin
            },
            events: {
                onReady: () => {
                    this._ready = true;
                    if (this._pendingSeek !== null) { this._seek(this._pendingSeek); this._pendingSeek = null; }
                    this._emit('loadedmetadata');
                    this._emit('canplay');
                    if (this._pendingPlay) { this._pendingPlay = false; this._play(); }
                    this._startWatching();
                },
                onStateChange: (e) => this._onStateChange(e.data),
                onError: (e) => this._emit('error', { code: e.data })
            }
        });
    }

    destroy() {
        clearInterval(this._watchTimer);
        clearTimeout(this._pauseTimer);
        this._watchTimer = null;
        this._lastTime = 0;
        this._lastTick = 0;
        this._userSeekUntil = 0;
        if (this.player && typeof this.player.destroy === 'function') {
            try { this.player.destroy(); } catch {}
        }
        this.player = null;
        this._ready = false;
        this._state = -1;
        this._pendingSeek = null;
        this._pendingPlay = false;
        this._contentDuration = 0;
        this._adSeen = false;
        this._settled = undefined;
        this._expect = null;
        this._intent = 'pause';
        this._seekStartsPlay = false;
        this._rate = 1;
        if (this.container) this.container.innerHTML = '';
    }

    // ── <video>-like interface ──
    get readyState() {
        if (!this._ready) return 0;
        // Buffering or showing an ad → HAVE_CURRENT_DATA, so drift correction waits
        return (this._state === 3 || this.inAd) ? 2 : 4;
    }
    // The video's own length, read before anything plays so an ad's length
    // can't be mistaken for it (0 until known)
    get contentDuration() { return this._contentDuration || 0; }
    // YouTube reports the ad's length while an ad plays
    get inAd() {
        if (!this._ready || !this._contentDuration) return false;
        const d = this.player.getDuration();
        return d > 0 && Math.abs(d - this._contentDuration) > 1;
    }
    get paused() {
        // Like <video>: not paused while playing, or while buffering on the way
        // to playing. Buffering also happens after a seek while paused, so
        // whether it is heading for play or pause decides.
        if (this._state === 1) return false;
        if (this._state === 3) return this._intent !== 'play';
        return true;
    }
    get ended() { return this._state === 0; }
    get duration() { return this._contentDuration || NaN; }
    get currentTime() {
        if (!this._ready) return this._pendingSeek || 0;
        return this.player.getCurrentTime() || 0;
    }
    set currentTime(t) {
        if (!isFinite(t) || t < 0) return;
        if (!this._ready) { this._pendingSeek = t; return; }
        this._seek(t);
    }
    // Speed, used to close small sync gaps without a jump (which would buffer)
    get playbackRate() { return this._rate || 1; }
    set playbackRate(r) {
        this._rate = r;
        if (this._ready) { try { this.player.setPlaybackRate(r); } catch {} }
    }
    // Some players only offer 0.25 steps: true if a small change really took
    get supportsFineRate() {
        if (!this._ready) return false;
        try { return Math.abs(this.player.getPlaybackRate() - this.playbackRate) < 0.001; } catch { return false; }
    }
    get volume() { return this._ready ? this.player.getVolume() / 100 : 1; }
    set volume(v) { if (this._ready) this.player.setVolume(Math.round(Math.max(0, Math.min(1, v)) * 100)); }
    get src() { return this.embedId ? `https://www.youtube.com/watch?v=${this.embedId}` : ''; }
    set src(_) {}
    load() {}
    getAttribute(name) { return name === 'src' ? this.src : null; }

    // Resolves once the video is really playing; rejects if the browser
    // blocks it (autoplay rules) so the caller can ask for a tap.
    play() {
        return new Promise((resolve, reject) => {
            if (this._state === 1) return resolve();
            const done = () => { clearTimeout(timer); this.removeEventListener('playing', done); resolve(); };
            const timer = setTimeout(() => {
                this.removeEventListener('playing', done);
                // Still buffering is not a refusal: give it longer
                if (this._state === 3) {
                    const t2 = setTimeout(() => { this.removeEventListener('playing', ok2); this._expect = null; reject(new Error('Playback did not start')); }, 10000);
                    const ok2 = () => { clearTimeout(t2); this.removeEventListener('playing', ok2); resolve(); };
                    this.addEventListener('playing', ok2);
                } else {
                    this._expect = null;
                    reject(new Error('Playback was blocked'));
                }
            }, 4000);
            this.addEventListener('playing', done);
            if (!this._ready) { this._pendingPlay = true; return; }
            this._play();
        });
    }
    pause() {
        this._pendingPlay = false;
        if (!this._ready) { this._intent = 'pause'; return; }
        this._markOwn();
        this._expect = (this._state === 1 || (this._state === 3 && this._intent === 'play')) ? 'pause' : null;
        this._intent = 'pause';
        this.player.pauseVideo();
    }

    addEventListener(type, fn, options) {
        let handler = fn;
        if (options && options.once) {
            handler = (d) => { this.removeEventListener(type, handler); fn(d); };
            handler._original = fn;
        }
        (this._listeners[type] = this._listeners[type] || []).push(handler);
    }
    removeEventListener(type, fn) {
        const l = this._listeners[type];
        if (l) this._listeners[type] = l.filter(f => f !== fn && f._original !== fn);
    }

    // ── Internals ──
    _markOwn() { this._ownActionUntil = Date.now() + 1500; }
    _play() {
        this._markOwn();
        this._intent = 'play';
        this._seekStartsPlay = false;
        if (this._state !== 1) this._expect = 'play';
        this.player.playVideo();
    }
    _seek(t) {
        this._markOwn();
        // YouTube starts playing when you seek a video that is ended, cued or
        // not started yet. If it should stay paused, stop that playback.
        const autoPlays = this._state !== 1 && this._state !== 2 && this._state !== 3;
        this._seekStartsPlay = autoPlays && this._intent !== 'play';
        this.player.seekTo(t, true);
        this._lastTime = t;
        this._lastTick = Date.now();
    }
    _emit(type, detail) {
        (this._listeners[type] || []).slice().forEach(fn => { try { fn(detail); } catch (e) { console.error(e); } });
    }

    _onStateChange(state) {
        // Compare with the last settled state: resuming often passes through
        // buffering (3) on its way from paused to playing
        const prev = this._settled === undefined ? -1 : this._settled;
        if (state === 1 && this._seekStartsPlay) {
            // Playback that only a seek started (see _seek): undo it quietly
            this._seekStartsPlay = false;
            this._markOwn();
            this._expect = 'pause';
            this.player.pauseVideo();
            this._state = state;
            return;
        }
        // Where the video should be now if nothing jumped (checked before the
        // state changes: skipping ±10 s reports paused → buffering → playing
        // with the new time already in place)
        const now = Date.now();
        const t = this.currentTime;
        const expected = this._lastTime + (this._state === 1 ? (now - this._lastTick) / 1000 * this.playbackRate : 0);
        const jumped = this._lastTick > 0 && Math.abs(t - expected) > 2;

        this._state = state;
        if (state !== 3) this._settled = state;
        if (state === 1) this._intent = 'play';
        if (state === 2 || state === 0) this._intent = 'pause';
        // Caused by the app: a recent action, or the play/pause it asked for
        // arriving late (YouTube can buffer for several seconds first)
        let own = Date.now() < this._ownActionUntil;
        if (state === 1 && this._expect === 'play')  { own = true; this._expect = null; }
        if (state === 2 && this._expect === 'pause') { own = true; this._expect = null; }
        if (state === 1) { this._emit('play'); this._emit('playing'); }
        if (state === 2) this._emit('pause');
        if (state === 0) this._emit('ended');
        if (state === 3) this._emit('waiting');

        // Someone used YouTube's own play/pause button. Only a pause straight
        // out of playing counts: ads and buffering also change the state.
        // When an ad ends the video resumes by itself: that's not a person
        // pressing play either (_adSeen is still set until the watcher's next look).
        const aroundAd = this.inAd || this._adSeen || now < (this._afterAdUntil || 0);
        if (state !== 2) clearTimeout(this._pauseTimer); // the "pause" was part of a skip
        if (!own && !aroundAd) {
            if (jumped && (state === 1 || state === 2 || state === 3)) {
                // A skip from YouTube's own controls (keys, double-tap, progress
                // bar). The play/pause states around it are part of the skip.
                clearTimeout(this._pauseTimer);
                this._userSeekUntil = now + 1500;
                this.onUserAction('seek', t);
            } else if (now >= (this._userSeekUntil || 0)) {
                if (state === 1 && prev !== 1) this.onUserAction('play', t);
                if (state === 2 && prev === 1) {
                    // Wait a moment: a skip pauses briefly before buffering
                    clearTimeout(this._pauseTimer);
                    this._pauseTimer = setTimeout(() => {
                        if (this._state === 2 && Date.now() >= (this._userSeekUntil || 0)) {
                            this.onUserAction('pause', this.currentTime);
                        }
                    }, 400);
                }
            }
        }
        this._lastTime = t;
        this._lastTick = now;
    }

    // YouTube has no "seeked" event: notice when someone drags YouTube's own
    // progress bar by watching for jumps the app didn't make.
    _startWatching() {
        clearInterval(this._watchTimer);
        this._lastTime = this.currentTime;
        this._lastTick = Date.now();
        this._watchTimer = setInterval(() => {
            if (!this._ready) return;
            const now = Date.now();
            // Learn the video's length while nothing has played yet (no ad possible)
            if (!this._contentDuration && (this._state === -1 || this._state === 5)) {
                const d = this.player.getDuration();
                if (d > 0) { this._contentDuration = d; this._emit('durationchange'); }
            }
            // During an ad the time is the ad's: don't treat it as a jump
            if (this.inAd) { this._lastTick = now; this._adSeen = true; return; }
            if (this._adSeen) { // first look after an ad: take the time as it is
                this._adSeen = false;
                this._afterAdUntil = now + 3000; // the video may still be resuming
                this._lastTime = this.currentTime;
                this._lastTick = now;
                return;
            }
            const t = this.currentTime;
            const expected = this._lastTime + (this._state === 1 ? (now - this._lastTick) / 1000 * this.playbackRate : 0);
            const jumped = Math.abs(t - expected) > 2;
            if (jumped && now >= this._ownActionUntil && (this._state === 1 || this._state === 2)) {
                this.onUserAction('seek', t);
            }
            this._lastTime = t;
            this._lastTick = now;
        }, 500);
    }
}

window.YouTubeMedia = YouTubeMedia;
