// ── Vimeo player for Watch Together ────────────────────────────────
// The same <video>-like interface as YouTubeMedia, on top of Vimeo's
// Player SDK. Vimeo answers asynchronously, so the position is kept here
// from its events and filled in between them.
class VimeoMedia {
    constructor(container, { onUserAction } = {}) {
        this.container = container;
        this.onUserAction = onUserAction || (() => {});
        this.kind = 'vimeo';
        this._listeners = {};
        this._clear();
    }

    static loadApi() {
        if (window.Vimeo && window.Vimeo.Player) return Promise.resolve();
        if (!VimeoMedia._apiPromise) {
            VimeoMedia._apiPromise = new Promise((resolve, reject) => {
                const s = document.createElement('script');
                s.src = 'https://player.vimeo.com/api/player.js';
                s.onload = () => resolve();
                s.onerror = () => { VimeoMedia._apiPromise = null; reject(new Error('Could not load the Vimeo player')); };
                document.head.appendChild(s);
            });
        }
        return VimeoMedia._apiPromise;
    }

    _clear() {
        clearTimeout(this._pauseTimer);
        this.player = null;
        this.embedId = null;
        this._ready = false;
        this._playing = false;
        this._buffering = false;
        this._ended = false;
        this._duration = 0;
        this._time = 0;
        this._timeAt = 0;
        this._rate = 1;
        this._fineRate = true;
        this._pendingSeek = null;
        this._ownUntil = 0;     // play/pause before this time was caused by the app
        this._ownSeekUntil = 0; // …and a jump before this one
        this._expect = null;    // the play/pause the app asked for, arriving late
        this._seekingUntil = 0; // play/pause around a skip belong to the skip
    }

    async loadVideo(id, { hash } = {}) {
        this.destroy();
        this.embedId = id;
        await VimeoMedia.loadApi();
        if (this.embedId !== id) return; // replaced while the API loaded
        const target = document.createElement('div');
        this.container.innerHTML = '';
        this.container.appendChild(target);
        const opts = { playsinline: true, dnt: true, title: false, byline: false, portrait: false };
        if (hash) opts.url = `https://vimeo.com/${id}/${hash}`; else opts.id = Number(id);
        const p = this.player = new Vimeo.Player(target, opts);
        const on = (ev, fn) => p.on(ev, d => { if (this.player === p) fn(d || {}); });

        on('timeupdate', d => { this._setTime(d.seconds); this._emit('timeupdate'); });
        on('bufferstart', () => { this._setTime(this.currentTime); this._buffering = true; this._emit('waiting'); });
        on('bufferend', () => { this._setTime(this._time); this._buffering = false; });
        on('play', d => {
            const was = this._playing;
            this._setTime(d.seconds); this._playing = true; this._ended = false;
            clearTimeout(this._pauseTimer);
            const own = this._own('play');
            this._emit('play');
            if (!own && !was) this.onUserAction('play', this.currentTime);
        });
        on('playing', () => { this._setTime(this._time); this._playing = true; this._buffering = false; this._emit('playing'); });
        on('pause', d => {
            this._setTime(d.seconds); this._playing = false;
            const own = this._own('pause');
            this._emit('pause');
            if (own || (this._duration && this._time >= this._duration - 0.5)) return;
            clearTimeout(this._pauseTimer); // a skip pauses briefly first
            this._pauseTimer = setTimeout(() => {
                if (!this._playing && Date.now() > this._seekingUntil) this.onUserAction('pause', this.currentTime);
            }, 400);
        });
        on('seeked', d => {
            this._setTime(d.seconds);
            if (Date.now() < this._ownSeekUntil) return;
            this._seekingUntil = Date.now() + 1500;
            this.onUserAction('seek', d.seconds);
        });
        on('ended', () => { this._playing = false; this._ended = true; this._emit('ended'); });
        on('error', e => { if (e.name !== 'NotAllowedError' && !e.method) this._emit('error', e); });

        try {
            await p.ready();
            const d = await p.getDuration();
            if (this.player !== p) return;
            this._duration = d || 0;
        } catch (e) {
            if (this.player !== p) return;
            throw new Error(e && e.name === 'PrivacyError'
                ? "This video's owner doesn't allow it to be played on other sites"
                : 'Vimeo could not play this video. It may be private or deleted');
        }
        this._ready = true;
        this._emit('durationchange');
        if (this._pendingSeek !== null) { const t = this._pendingSeek; this._pendingSeek = null; this.currentTime = t; }
        this._emit('loadedmetadata');
        this._emit('canplay');
    }

    destroy() {
        const p = this.player;
        this._clear();
        if (p) p.destroy().catch(() => {});
        if (this.container) this.container.innerHTML = '';
    }

    _setTime(t) { if (Number.isFinite(t)) { this._time = t; this._timeAt = Date.now(); } }
    _own(what) {
        const own = Date.now() < this._ownUntil || this._expect === what;
        if (this._expect === what) this._expect = null;
        return own;
    }

    // ── <video>-like interface ──
    get readyState() { return !this._ready ? 0 : this._buffering ? 2 : 4; }
    get contentDuration() { return this._duration; }
    get duration() { return this._duration || NaN; }
    get inAd() { return false; }
    get paused() { return !this._playing; }
    get ended() { return this._ended; }
    get currentTime() {
        if (!this._ready) return this._pendingSeek || 0;
        // Vimeo reports about four times a second: fill in between
        const extra = this._playing && !this._buffering ? Math.min((Date.now() - this._timeAt) / 1000 * this._rate, 1) : 0;
        return this._duration ? Math.min(this._time + extra, this._duration) : this._time + extra;
    }
    set currentTime(t) {
        if (!Number.isFinite(t) || t < 0) return;
        if (!this._ready) { this._pendingSeek = t; return; }
        this._ownSeekUntil = Date.now() + 1500;
        this._setTime(t);
        this._ended = false;
        const p = this.player;
        p.setCurrentTime(t).then(() => { if (this.player === p) this._ownSeekUntil = Math.max(this._ownSeekUntil, Date.now() + 500); }).catch(() => {});
    }
    get playbackRate() { return this._rate; }
    set playbackRate(r) {
        this._setTime(this.currentTime);
        this._rate = r;
        if (this._ready) this.player.setPlaybackRate(r).catch(() => { this._fineRate = false; this._rate = 1; }); // some owners switch speed off
    }
    get supportsFineRate() { return this._fineRate; }
    get src() { return this.embedId ? `https://vimeo.com/${this.embedId}` : ''; }
    set src(_) {}
    load() {}
    getAttribute(name) { return name === 'src' ? this.src : null; }

    async play() {
        if (this._playing) return;
        if (!this._ready) await new Promise(r => this.addEventListener('canplay', r, { once: true }));
        this._ownUntil = Date.now() + 1500;
        this._expect = 'play';
        try { await this.player.play(); }
        catch (e) { this._expect = null; throw e; } // the browser wants a tap first
    }
    pause() {
        if (!this._ready) return;
        this._expect = null;
        if (this._playing) { this._ownUntil = Date.now() + 1500; this._expect = 'pause'; }
        this.player.pause().catch(() => {});
    }

    addEventListener(type, fn, options) {
        let handler = fn;
        if (options && options.once) {
            handler = d => { this.removeEventListener(type, handler); fn(d); };
            handler._original = fn;
        }
        (this._listeners[type] = this._listeners[type] || []).push(handler);
    }
    removeEventListener(type, fn) {
        const l = this._listeners[type];
        if (l) this._listeners[type] = l.filter(f => f !== fn && f._original !== fn);
    }
    _emit(type, detail) {
        (this._listeners[type] || []).slice().forEach(fn => { try { fn(detail); } catch (e) { console.error(e); } });
    }
}
window.VimeoMedia = VimeoMedia;
