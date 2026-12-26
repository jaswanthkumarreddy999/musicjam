// ── Full screen and rotation ───────────────────────────────────────
// Makes whichever video is showing (uploaded, linked, YouTube, Vimeo) fill
// the screen:
//   • turning the phone sideways fills the screen, turning it back returns
//   • the full screen button also turns the picture sideways, even when the
//     phone's own auto-rotate is off
// Real full screen and orientation lock are used where the browser has them
// (Android). iPhones have neither, so there the page fills the screen and
// turns the picture itself.
class VideoStage {
    constructor() {
        this.on = false;        // filling the screen
        this.auto = false;      // …because the phone was turned
        this.sideways = false;  // asked for a sideways picture
        this.turn = false;      // …which the page has to do itself
        this.el = null;
        this._path = [];

        const turned = () => this._deviceTurned();
        if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', turned);
        else window.addEventListener('orientationchange', turned);
        window.addEventListener('resize', () => this._apply());
        ['fullscreenchange', 'webkitfullscreenchange'].forEach(ev => document.addEventListener(ev, () => {
            // Left with the back button or Esc
            if (this.on && this._real && !VideoStage.fullscreenElement()) this.exit();
        }));
        document.querySelectorAll('[data-stage]').forEach(b => b.addEventListener('click', e => {
            e.stopPropagation();
            if (b.dataset.stage === 'rotate') this.rotate(); else this.toggle();
        }));
    }

    static fullscreenElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
    static isPhone() {
        return matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
    }
    static deviceLandscape() {
        if (screen.orientation && screen.orientation.type) return screen.orientation.type.startsWith('landscape');
        return Math.abs(window.orientation || 0) === 90;
    }

    // The part of the page that is showing a video right now, if any
    current() {
        const shown = id => { const e = document.getElementById(id); return e && !e.classList.contains('hidden'); };
        if (shown('yt-display')) return document.getElementById('yt-stage');
        if (shown('video-display')) return document.getElementById('video-container');
        return null;
    }
    // Clips filmed upright look best upright
    _isWide() {
        const v = document.getElementById('video-element');
        return !(this.el && this.el.contains(v) && v.videoHeight > v.videoWidth);
    }

    toggle() { if (this.on) this.exit(); else this.enter(); }

    async enter({ auto = false } = {}) {
        const el = this.current();
        if (!el || this.on) return;
        this.on = true;
        this.auto = auto;
        this.el = el;
        this.turn = false;
        this.sideways = !auto && VideoStage.isPhone() && this._isWide();
        this._scrollY = window.scrollY;
        // Panels around the video would otherwise clip it
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { p.classList.add('v-path'); this._path.push(p); }
        el.classList.add('v-stage');
        document.body.classList.add('v-fill');
        this._changed();

        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        this._real = false;
        if (req) {
            try { await req.call(el, { navigationUI: 'hide' }); } catch { /* not allowed: the page fills the window instead */ }
            if (!this.on) { this._leaveReal(); return; }
            this._real = VideoStage.fullscreenElement() === el;
        }
        if (this.sideways) await this._goSideways();
    }

    async _goSideways() {
        this.sideways = true;
        try { await screen.orientation.lock('landscape'); this.turn = false; }
        catch { this.turn = true; }
        if (!this.on) this._unlock();
        this._apply();
    }

    // The ⟳ button: sideways ↔ upright
    rotate() {
        if (!this.on) return this.enter();
        this.auto = false;
        if (this.sideways) { this.sideways = this.turn = false; this._unlock(); this._apply(); }
        else this._goSideways();
    }

    exit() {
        if (!this.on) return;
        this.on = this.auto = this.sideways = this.turn = false;
        this._unlock();
        this._leaveReal();
        this._path.forEach(p => p.classList.remove('v-path'));
        this._path = [];
        if (this.el) this.el.classList.remove('v-stage');
        this.el = null;
        document.body.classList.remove('v-fill', 'v-turn');
        window.scrollTo(0, this._scrollY || 0);
        this._changed();
    }
    _leaveReal() {
        if (!VideoStage.fullscreenElement()) return;
        const exit = document.exitFullscreen || document.webkitExitFullscreen;
        if (exit) Promise.resolve(exit.call(document)).catch(() => {});
    }
    _unlock() { try { screen.orientation.unlock(); } catch { /* never locked */ } }

    _apply() {
        document.body.classList.toggle('v-turn', this.on && this.turn && window.innerHeight > window.innerWidth);
    }
    _changed() { this._apply(); document.dispatchEvent(new Event('video-stage')); }

    _deviceTurned() {
        this._apply();
        if (!VideoStage.isPhone()) return;
        if (!VideoStage.deviceLandscape()) { if (this.on && this.auto) this.exit(); return; }
        if (this.on || VideoStage.fullscreenElement()) return; // YouTube's own full screen turns by itself
        // Only when the video is what they are looking at
        if (document.querySelector('dialog[open], .games-overlay:not(.hidden)') || /^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName)) return;
        this.enter({ auto: true });
    }

    // How far along a bar a touch or click is, also when the picture is turned
    static alongBar(bar, x, y) {
        const r = bar.getBoundingClientRect();
        const f = document.body.classList.contains('v-turn') && bar.closest('.v-stage')
            ? (y - r.top) / r.height : (x - r.left) / r.width;
        return Math.max(0, Math.min(1, f));
    }
}
window.VideoStage = VideoStage;
