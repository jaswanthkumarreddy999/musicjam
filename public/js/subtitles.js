// ── Subtitles for Watch Together ───────────────────────────────────
// Anyone adds a subtitle file and the whole room gets it, people who join
// later included. The timing fix is shared too. Showing them and their size
// is each person's own choice.
class Subtitles {
    constructor(room) {
        this.room = room;
        this.set = null;   // { id, name, offset, cues }
        this.tracks = [];  // subtitles found inside an uploaded file
        const saved = (() => { try { return JSON.parse(localStorage.getItem('musicjam-subtitles')) || {}; } catch { return {}; } })();
        this.show = saved.show !== false;
        this.size = ['s', 'm', 'l'].includes(saved.size) ? saved.size : 'm';

        const $ = id => document.getElementById(id);
        this.dialog = $('cc-dialog');
        this.file = $('cc-file');
        this.outs = [$('video-captions'), $('embed-captions')];

        document.querySelectorAll('[data-cc-open]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); this.open(); }));
        $('cc-close').addEventListener('click', () => this.dialog.close());
        this.dialog.addEventListener('click', e => { if (e.target === this.dialog) this.dialog.close(); });
        $('cc-add').addEventListener('click', () => this.file.click());
        this.file.addEventListener('change', () => { const f = this.file.files[0]; this.file.value = ''; if (f) this.addFile(f); });
        $('cc-show').addEventListener('change', e => { this.show = e.target.checked; this._save(); });
        $('cc-remove').addEventListener('click', () => this._send('session-subtitles-remove', {}));
        this.dialog.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b) return;
            if (b.dataset.size) { this.size = b.dataset.size; this._save(); }
            if (b.dataset.shift && this.set) this._send('session-subtitles-offset', { offset: Math.round((this.set.offset + Number(b.dataset.shift)) * 10) / 10 });
            if (b.dataset.track) this.useTrack(b);
            if (b.dataset.stream) this.useStreamTrack(Number(b.dataset.stream));
        });
        this.render();
    }

    listen(socket) {
        // Only a short note arrives; the lines are fetched once per person
        socket.on('session-subtitles', info => {
            if (!info) { this.set = null; this._refresh(); return; }
            if (this.set && this.set.id === info.id) { this.set.offset = info.offset; this._refresh(); return; }
            socket.emit('session-subtitles-get', { id: info.id }, res => {
                if (!res || !res.ok) return;
                this.set = { id: info.id, name: info.name, offset: res.offset, cues: res.cues };
                this._refresh();
                if (info.by) this.room.showToast(`💬 ${info.by} added subtitles`, 'info');
            });
        });
    }

    // A different video, or none
    reset(tracks = []) {
        this.set = null;
        this.tracks = tracks;
        if (this.dialog.open && !this.room.wtSessionVideoId) this.dialog.close();
        this._refresh();
    }

    open() {
        if (!this.room.wtSessionVideoId) { this.room.showToast('Subtitles work in Watch Together', 'info'); return; }
        this.render();
        if (!this.dialog.open) this.dialog.showModal();
    }

    async addFile(file) {
        const toast = (m, t) => this.room.showToast(m, t);
        if (file.size > 5 * 1024 * 1024) return toast('That file is too big to be subtitles', 'error');
        let cues = [];
        try { cues = SubtitleParser.parse(SubtitleParser.decode(await file.arrayBuffer())); } catch { /* handled below */ }
        if (!cues.length) return toast('No subtitles found in that file. Use an .srt, .vtt or .ass file', 'error');
        this._send('session-subtitles-add', { name: file.name, cues });
    }
    async useTrack(button) {
        button.disabled = true;
        await this._send('session-subtitles-track', { index: Number(button.dataset.track) }, 180000);
        button.disabled = false;
    }
    // Subtitles that are part of a stream: shown by the browser, just for you
    useStreamTrack(i) {
        const hls = this.room.audioPlayer._hlsInstance;
        if (hls) { hls.subtitleDisplay = i >= 0; hls.subtitleTrack = i; }
        setTimeout(() => this.render(), 300);
    }

    _send(event, data, wait = 20000) {
        return new Promise(resolve => {
            const done = res => {
                clearTimeout(timer);
                if (!res || !res.ok) this.room.showToast((res && res.message) || 'No answer from the server. Try again', 'error');
                resolve();
            };
            const timer = setTimeout(done, wait);
            this.room.socket.emit(event, data, done);
        });
    }
    _save() {
        try { localStorage.setItem('musicjam-subtitles', JSON.stringify({ show: this.show, size: this.size })); } catch { /* private window */ }
        this._refresh();
    }
    _refresh() {
        this.render();
        clearInterval(this._timer);
        const active = this.set && this.show;
        this.outs.forEach(o => { o.dataset.size = this.size; o.classList.toggle('on', !!active); });
        if (active) this._timer = setInterval(() => this._tick(), 100);
        this._tick();
    }
    _tick() {
        const media = this.room.audioPlayer && this.room.audioPlayer.media;
        const text = this.set && this.show && media && !media.inAd
            ? SubtitleParser.textAt(this.set.cues, media.currentTime - this.set.offset) : '';
        if (text === this._text) return;
        this._text = text;
        this.outs.forEach(o => {
            o.replaceChildren();
            if (!text) return;
            const s = document.createElement('span');
            s.dir = 'auto';
            s.textContent = text;
            o.appendChild(s);
        });
    }

    render() {
        const $ = id => document.getElementById(id);
        const s = this.set;
        $('cc-now').textContent = s ? s.name : 'No subtitles yet';
        $('cc-set').classList.toggle('hidden', !s);
        $('cc-add').textContent = s ? 'Use a different file' : 'Add a subtitle file';
        $('cc-show').checked = this.show;
        $('cc-offset').textContent = s ? (s.offset ? `${s.offset > 0 ? '+' : '−'}${Math.abs(s.offset).toFixed(1)} s` : 'On time') : '';
        this.dialog.querySelectorAll('[data-size]').forEach(b => b.classList.toggle('on', b.dataset.size === this.size));

        const box = $('cc-tracks');
        box.replaceChildren();
        const add = (label, key, value, on) => {
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'cc-chip' + (on ? ' on' : ''); b.dataset[key] = value; b.textContent = label;
            box.appendChild(b);
        };
        this.tracks.forEach(t => add(t.label, 'track', t.index));
        const hls = this.room.audioPlayer && this.room.audioPlayer._hlsInstance;
        if (hls && this.room.wtSessionVideoId && hls.subtitleTracks && hls.subtitleTracks.length) {
            hls.subtitleTracks.forEach((t, i) => add(t.name || t.lang || `Track ${i + 1}`, 'stream', i, hls.subtitleTrack === i));
            add('Off', 'stream', -1, hls.subtitleTrack === -1);
        }
        $('cc-found').classList.toggle('hidden', !box.children.length);
        const site = { youtube: 'YouTube', vimeo: 'Vimeo' }[this.room.wtKind];
        $('cc-tip').classList.toggle('hidden', !site);
        if (site) $('cc-tip').textContent = `This video may have its own subtitles: press CC in the ${site} player.`;
    }
}
window.Subtitles = Subtitles;
