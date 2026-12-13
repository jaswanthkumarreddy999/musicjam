// Media Player — handles audio (vinyl view) and video (overlay controls)
class AudioPlayer {
    constructor(socketManager) {
        this.socket = socketManager.socket;
        this.socketManager = socketManager;
        this.audioEl = document.getElementById('audio-element');
        this.videoEl = document.getElementById('video-element');
        this.media = this.audioEl;
        this.isSyncing = false;
        this.syncThreshold = 1.0;
        this.currentMediaType = 'audio';
        this._overlayTimer = null;
        this._isFullscreen = false;
        this._fsMouseTimer = null;
        this._fsMoveHandler = null;
        this._hlsInstance = null; // hls.js instance for HLS videos
        this.isSessionVideo = false; // true while a Watch Together session is active
        this.clockOffset = 0;        // serverClock - localClock, in ms (set by room.js)
        this._remoteUntil = 0;       // ignore native-player events until this time
        this.loadedSongId = null;    // id of the song currently loaded into the media element

        this.initializeElements();
        this.bindEvents();
        this.setupMediaListeners(this.audioEl);
        this.setupMediaListeners(this.videoEl);
        this.setupVideoOverlay();
        this.setupMobileUnlock();
    }

    initializeElements() {
        // Main controls
        this.playPauseBtn   = document.getElementById('play-pause-btn');
        this.prevBtn        = document.getElementById('prev-btn');
        this.nextBtn        = document.getElementById('next-btn');
        this.volumeBtn      = document.getElementById('volume-btn');
        this.repeatBtn      = document.getElementById('repeat-btn');
        this.repeatBadge    = document.getElementById('repeat-badge');
        this.progressBar    = document.getElementById('progress-bar');
        this.progressFill   = document.getElementById('progress-fill');
        this.progressHandle = document.getElementById('progress-handle');
        this.currentTimeEl  = document.getElementById('current-time');
        this.totalTimeEl    = document.getElementById('total-time');
        this.volumeRange    = document.getElementById('volume-range');
        this.playIcon       = this.playPauseBtn.querySelector('.play-icon');
        this.pauseIcon      = this.playPauseBtn.querySelector('.pause-icon');

        // Video overlay elements
        this.videoContainer    = document.getElementById('video-container');
        this.videoOverlay      = document.getElementById('video-overlay');
        this.videoCenterPlay   = document.getElementById('video-center-play');
        this.videoProgressBar  = document.getElementById('video-progress-bar');
        this.videoProgressFill = document.getElementById('video-progress-fill');
        this.videoCurrentEl    = document.getElementById('video-current');
        this.videoTotalEl      = document.getElementById('video-total');
        this.videoFullscreenBtn= document.getElementById('video-fullscreen-btn');
        this.vcPlayIcon        = this.videoCenterPlay?.querySelector('.vc-play-icon');
        this.vcPauseIcon       = this.videoCenterPlay?.querySelector('.vc-pause-icon');

        // New bottom-bar controls
        this.videoPlayBtn        = document.getElementById('video-play-btn');
        this.videoFullscreenBtn2 = null; // removed — single fullscreen btn now
        this.videoVolBtn         = document.getElementById('video-vol-btn');
        this.videoVolRange       = document.getElementById('video-vol-range');
        this.videoCurrentEl2     = document.getElementById('video-current2');
        this.videoTotalEl2       = document.getElementById('video-total2');
        this.vcPlayIcon2         = this.videoPlayBtn?.querySelector('.vc-play-icon2');
        this.vcPauseIcon2        = this.videoPlayBtn?.querySelector('.vc-pause-icon2');

        this.audioEl.volume = 0.5;
        this.videoEl.volume = 0.5;
        this.volumeRange.value = 50;
        if (this.videoVolRange) this.videoVolRange.value = 50;
    }

    bindEvents() {
        this.playPauseBtn.addEventListener('click', () => this.handlePlayPause());
        this.nextBtn.addEventListener('click',      () => this.handleNext());
        this.prevBtn.addEventListener('click',      () => this.handlePrev());
        if (this.repeatBtn) this.repeatBtn.addEventListener('click', () => this.handleRepeatToggle());
        this.progressBar.addEventListener('click',      e => this.handleSeek(e));
        this.progressBar.addEventListener('mousedown',  e => this.startDrag(e, false));
        this.progressBar.addEventListener('touchstart', e => this.startDrag(e, false), { passive: false });
        this.volumeRange.addEventListener('input', e => this.handleVolumeChange(e));
        this.volumeBtn.addEventListener('click',   () => this.toggleMute());
    }

    /* ── Video overlay setup ── */
    setupVideoOverlay() {
        if (!this.videoContainer) return;

        // Show/hide overlay on hover (desktop) and tap (mobile)
        this.videoContainer.addEventListener('mouseenter', () => this._showOverlay());
        this.videoContainer.addEventListener('mouseleave', () => this._hideOverlay());
        this.videoContainer.addEventListener('mousemove',  () => this._showOverlayTemp());
        this.videoContainer.addEventListener('click',      () => this._toggleOverlay());

        // Center play/pause click (now outside overlay — always reachable)
        if (this.videoCenterPlay) {
            this.videoCenterPlay.addEventListener('click', e => {
                e.stopPropagation();
                this.handlePlayPause();
            });
        }

        // Video progress bar
        if (this.videoProgressBar) {
            this.videoProgressBar.addEventListener('click',     e => this._videoSeek(e));
            this.videoProgressBar.addEventListener('mousedown', e => this.startDrag(e, true));
            this.videoProgressBar.addEventListener('touchstart',e => this.startDrag(e, true), { passive: false });
        }

        // Single fullscreen button (bottom-right of controls bar)
        if (this.videoFullscreenBtn) {
            this.videoFullscreenBtn.addEventListener('click', e => {
                e.stopPropagation();
                this.toggleFullscreen();
            });
        }
        // Play button in bottom bar
        if (this.videoPlayBtn) {
            this.videoPlayBtn.addEventListener('click', e => {
                e.stopPropagation();
                this.handlePlayPause();
            });
        }
        // Volume slider in bottom bar
        if (this.videoVolRange) {
            this.videoVolRange.addEventListener('input', e => {
                const v = e.target.value / 100;
                this.audioEl.volume = v;
                this.videoEl.volume = v;
                this.volumeRange.value = e.target.value;
                this.updateVolumeIcon(v);
                this._updateVideoVolIcon(v);
            });
        }
        if (this.videoVolBtn) {
            this.videoVolBtn.addEventListener('click', e => {
                e.stopPropagation();
                this.toggleMute();
                if (this.videoVolRange) this.videoVolRange.value = this.media.volume * 100;
                this._updateVideoVolIcon(this.media.volume);
            });
        }

        // Listen for native fullscreen change
        document.addEventListener('fullscreenchange',       () => this._onFullscreenChange());
        document.addEventListener('webkitfullscreenchange', () => this._onFullscreenChange());
    }

    _showOverlay() {
        if (!this.videoOverlay) return;
        if (!this.videoOverlay.classList.contains('visible')) this._overlayShownAt = Date.now();
        this.videoOverlay.classList.add('visible');
        clearTimeout(this._overlayTimer);
    }
    _hideOverlay() {
        if (!this.videoOverlay) return;
        clearTimeout(this._overlayTimer);
        // Always keep overlay visible when paused
        if (!this.media.paused) this.videoOverlay.classList.remove('visible');
    }
    _showOverlayTemp() {
        this._showOverlay();
        clearTimeout(this._overlayTimer);
        this._overlayTimer = setTimeout(() => {
            if (!this.media.paused) this._hideOverlay();
        }, 2800);
    }
    _toggleOverlay() {
        if (!this.videoOverlay) return;
        const visible = this.videoOverlay.classList.contains('visible');
        // A tap or click arrives right after the mouseenter/mousemove it caused,
        // which has just shown the controls. Hiding them again would mean a tap
        // never brings the controls up, so only hide controls that were already showing.
        const justShown = Date.now() - (this._overlayShownAt || 0) < 500;
        if (visible && !this.media.paused && !justShown) this._hideOverlay();
        else this._showOverlayTemp();
    }

    _videoSeek(e) {
        const rect = this.videoProgressBar.getBoundingClientRect();
        const pct  = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const t    = pct * this.media.duration;
        if (isFinite(t)) this.socketManager.seek(t);
    }

    /* ── Fullscreen ── */
    toggleFullscreen() {
        const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
        if (isFs) {
            const exit = document.exitFullscreen || document.webkitExitFullscreen;
            // Prefixed APIs return undefined instead of a promise — wrap them
            if (exit) Promise.resolve(exit.call(document)).catch(() => {});
            return;
        }

        const el = this.videoContainer;
        const v  = this.videoEl;
        // iPhone Safari has no element fullscreen — only the video's native player
        const iosNative = () => {
            if (v && typeof v.webkitEnterFullscreen === 'function') {
                try { v.webkitEnterFullscreen(); return true; } catch { /* not ready yet */ }
            }
            return false;
        };

        const req = el && (el.requestFullscreen || el.webkitRequestFullscreen);
        if (!req) { iosNative(); return; }
        try {
            Promise.resolve(req.call(el)).catch(() => {
                if (!iosNative() && v) {
                    const vreq = v.requestFullscreen || v.webkitRequestFullscreen;
                    if (vreq) Promise.resolve(vreq.call(v)).catch(() => {});
                }
            });
        } catch {
            iosNative();
        }
    }

    _onFullscreenChange() {
        this._isFullscreen = !!(document.fullscreenElement || document.webkitFullscreenElement);
        const enterIcon = this.videoFullscreenBtn?.querySelector('.fs-icon-enter');
        const exitIcon  = this.videoFullscreenBtn?.querySelector('.fs-icon-exit');
        if (enterIcon) enterIcon.classList.toggle('hidden', this._isFullscreen);
        if (exitIcon)  exitIcon.classList.toggle('hidden', !this._isFullscreen);

        if (this._isFullscreen) {
            // Show overlay briefly on fullscreen enter, then auto-hide
            this._showOverlay();
            this._overlayTimer = setTimeout(() => {
                if (!this.media.paused) this._hideOverlay();
            }, 2500);

            // Show overlay + cursor on mouse move; auto-hide after 3s of no movement
            this._fsMoveHandler = () => {
                if (this.videoContainer) this.videoContainer.style.cursor = 'default';
                this._showOverlay();
                clearTimeout(this._fsMouseTimer);
                this._fsMouseTimer = setTimeout(() => {
                    if (!this.media.paused) {
                        this._hideOverlay();
                        if (this.videoContainer) this.videoContainer.style.cursor = 'none';
                    }
                }, 3000);
            };
            document.addEventListener('mousemove', this._fsMoveHandler);
        } else {
            // Cleanup on fullscreen exit
            if (this._fsMoveHandler) {
                document.removeEventListener('mousemove', this._fsMoveHandler);
                this._fsMoveHandler = null;
            }
            clearTimeout(this._fsMouseTimer);
            if (this.videoContainer) this.videoContainer.style.cursor = '';
            // Keep overlay visible if paused, hide if playing
            if (this.media.paused) this._showOverlay();
            else this._hideOverlay();
        }
    }

    _updateVideoVolIcon(v) {
        const icon = document.getElementById('video-vol-icon');
        if (!icon) return;
        if (v === 0) {
            icon.innerHTML = '<path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/>';
        } else {
            icon.innerHTML = '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>';
        }
    }

    /* ── Media listeners ── */
    setupMediaListeners(el) {
        el.addEventListener('loadedmetadata', () => {
            if (el !== this.media) return;
            this.updateTotalTime();
            if (this.currentMediaType === 'video') {
                const d = this.formatTime(el.duration);
                if (this.videoTotalEl)  this.videoTotalEl.textContent  = d;
                if (this.videoTotalEl2) this.videoTotalEl2.textContent = d;
            }
            // Check after metadata: does the video have actual visual frames?
            if (el === this.videoEl) {
                this._scheduleVideoCheck();
            }
        });
        el.addEventListener('timeupdate', () => {
            if (el !== this.media || this.isSyncing) return;
            this.updateCurrentTime();
            this.updateProgress();
            if (this.currentMediaType === 'video') {
                const t = this.formatTime(el.currentTime);
                if (this.videoCurrentEl)  this.videoCurrentEl.textContent  = t;
                if (this.videoCurrentEl2) this.videoCurrentEl2.textContent = t;
                if (this.videoProgressFill && isFinite(el.duration) && el.duration > 0) {
                    this.videoProgressFill.style.width = `${(el.currentTime / el.duration) * 100}%`;
                }
            }
        });
        el.addEventListener('ended', () => {
            if (el !== this.media) return;
            // Session videos must NOT trigger next-song — the host manages the session lifecycle.
            // Just flip the controls back to "play" (local UI only, nothing is sent).
            if (this.isSessionVideo) { this.pause(); return; }
            this.socketManager.nextSong();
        });
        el.addEventListener('error', () => {
            if (el !== this.media) return;
            // Clearing the source (reset / media switch) is not a playback failure
            if (!el.getAttribute('src') && !this._hlsInstance) return;
            this.socketManager.showToast('Playback error', 'error');
        });
        el.addEventListener('waiting', () => {
            if (el !== this.media) return;
            // Could show buffering indicator here
        });

        // iPhone native fullscreen uses the system player, which bypasses our
        // buttons. Forward the user's play/pause/seek from it to the room.
        if (el === this.videoEl) {
            const fromNativePlayer = () =>
                el === this.media && el.webkitDisplayingFullscreen && Date.now() > this._remoteUntil;
            el.addEventListener('play',   () => { if (fromNativePlayer()) this.socketManager.play(); });
            el.addEventListener('pause',  () => { if (fromNativePlayer() && !el.ended) this.socketManager.pause(); });
            el.addEventListener('seeked', () => { if (fromNativePlayer()) this.socketManager.seek(el.currentTime); });
        }
    }

    // Call before changing playback because of a server message, so the
    // native-player forwarding above doesn't echo it back to the room.
    markRemote() { this._remoteUntil = Date.now() + 800; }

    // Current time on the server's clock (device clocks are often seconds off)
    serverNow() { return Date.now() + this.clockOffset; }

    // Seconds elapsed since the server sent a message stamped with `timestamp`
    lagSince(timestamp) {
        if (!timestamp) return 0;
        const lag = (this.serverNow() - timestamp) / 1000;
        return Math.max(0, Math.min(lag, 5)); // clamp: bad clocks must not cause huge jumps
    }

    // Set currentTime, waiting for metadata if the media isn't ready yet
    // (setting it before loadedmetadata is ignored by some browsers).
    setTimeSafely(media, t) {
        if (!isFinite(t) || t < 0) return;
        this.markRemote();
        if (media.readyState >= 1) {
            this.isSyncing = true;
            media.currentTime = t;
            setTimeout(() => { this.isSyncing = false; }, 100);
        } else {
            const at = Date.now();
            media.addEventListener('loadedmetadata', () => {
                // account for time spent loading if still playing
                const late = media.paused ? 0 : (Date.now() - at) / 1000;
                this.isSyncing = true;
                media.currentTime = t + late;
                setTimeout(() => { this.isSyncing = false; }, 100);
            }, { once: true });
        }
    }

    setupMobileUnlock() {
        const unlock = () => {
            [this.audioEl, this.videoEl].forEach(el => {
                el.play().then(() => { el.pause(); el.currentTime = 0; }).catch(() => {});
            });
            document.removeEventListener('touchstart', unlock);
            document.removeEventListener('click', unlock);
        };
        document.addEventListener('touchstart', unlock);
        document.addEventListener('click', unlock);
    }

    /* ── Switch between audio and video mode ── */
    _switchMedia(mediaType) {
        const audioDisplay = document.getElementById('audio-display');
        const videoDisplay = document.getElementById('video-display');
        const songDisplay  = document.getElementById('song-display');
        const audioPlayerEl = document.getElementById('audio-player');

        if (mediaType === 'video') {
            this.audioEl.pause();
            // Reset video element — _scheduleVideoCheck will adjust after load
            this.videoEl.style.opacity = '1';
            this.videoEl.style.pointerEvents = 'auto';
            const fallback = document.getElementById('video-audio-fallback');
            if (fallback) fallback.style.zIndex = '0';
            // Hide audio vinyl view, show video player
            if (audioDisplay) audioDisplay.classList.add('hidden');
            if (videoDisplay) videoDisplay.classList.remove('hidden');
            if (songDisplay)  songDisplay.classList.remove('hidden');
            // Hide the audio-player controls bar — video has its own overlay
            if (audioPlayerEl) audioPlayerEl.classList.add('hidden');
            this.media = this.videoEl;
            this.currentMediaType = 'video';
        } else {
            this.videoEl.pause();
            if (this.videoEl) { this.videoEl.removeAttribute('src'); this.videoEl.load(); }
            // Show audio vinyl view
            if (audioDisplay) audioDisplay.classList.remove('hidden');
            if (videoDisplay) videoDisplay.classList.add('hidden');
            if (songDisplay)  songDisplay.classList.remove('hidden');
            if (audioPlayerEl) audioPlayerEl.classList.remove('hidden');
            this.media = this.audioEl;
            this.currentMediaType = 'audio';
        }
    }

    /* ── Check for actual video track after load ── */
    _checkVideoTracks() {
        const video = this.videoEl;
        const fallback = document.getElementById('video-audio-fallback');
        const audioPlayerEl = document.getElementById('audio-player');

        // Session videos (Watch Together) are always real video files —
        // never fall back to audio-player controls for them, even while buffering.
        if (this.isSessionVideo) {
            video.style.opacity = '1';
            video.style.pointerEvents = 'auto';
            if (fallback) { fallback.style.zIndex = '0'; fallback.style.display = 'none'; }
            if (audioPlayerEl) audioPlayerEl.classList.add('hidden');
            return;
        }

        // videoWidth > 0 means real video frames exist
        // videoTracks API is more reliable but not supported everywhere
        const hasVideo = (video.videoWidth > 0)
            || (typeof video.videoTracks !== 'undefined' && video.videoTracks.length > 0);

        if (!hasVideo) {
            video.style.opacity = '0';
            video.style.pointerEvents = 'none';
            if (fallback) { fallback.style.zIndex = '2'; fallback.style.display = 'flex'; }
            if (audioPlayerEl) audioPlayerEl.classList.remove('hidden');
        } else {
            video.style.opacity = '1';
            video.style.pointerEvents = 'auto';
            if (fallback) { fallback.style.zIndex = '0'; }
            if (audioPlayerEl) audioPlayerEl.classList.add('hidden');
        }
    }

    /* Schedule multiple checks — videoWidth populates at different times per browser */
    _scheduleVideoCheck() {
        [100, 500, 1000, 2000].forEach(ms => setTimeout(() => {
            if (this.currentMediaType === 'video') this._checkVideoTracks();
        }, ms));
    }

    /* ── Controls ── */
    handlePlayPause() {
        if (this.media.paused) this.socketManager.play();
        else this.socketManager.pause();
    }
    handleNext() { this.socketManager.nextSong(); }
    handlePrev() { this.socket.emit('prev-song'); }

    handleRepeatToggle() {
        const modes = ['none', 'one', 'queue'];
        const cur   = this.socketManager.roomData?.repeatMode || 'none';
        const next  = modes[(modes.indexOf(cur) + 1) % modes.length];
        this.socket.emit('set-repeat-mode', { mode: next });
    }

    handleSeek(e) {
        const rect = this.progressBar.getBoundingClientRect();
        const pct  = (e.clientX - rect.left) / rect.width;
        const t    = pct * this.media.duration;
        if (isFinite(t)) this.socketManager.seek(t);
    }

    startDrag(e, isVideoBar) {
        e.preventDefault();
        const bar = isVideoBar ? this.videoProgressBar : this.progressBar;
        const move = ev => {
            const rect = bar.getBoundingClientRect();
            const x    = ev.touches ? ev.touches[0].clientX : ev.clientX;
            const pct  = Math.max(0, Math.min(1, (x - rect.left) / rect.width));
            const t    = pct * this.media.duration;
            if (isFinite(t)) {
                if (isVideoBar) {
                    if (this.videoProgressFill) this.videoProgressFill.style.width = `${pct * 100}%`;
                    if (this.videoCurrentEl) this.videoCurrentEl.textContent = this.formatTime(t);
                } else {
                    this.updateProgress(t);
                }
            }
        };
        const end = ev => {
            const rect = bar.getBoundingClientRect();
            const x    = ev.changedTouches ? ev.changedTouches[0].clientX : ev.clientX;
            const pct  = Math.max(0, Math.min(1, (x - rect.left) / rect.width));
            const t    = pct * this.media.duration;
            if (isFinite(t)) this.socketManager.seek(t);
            document.removeEventListener('mousemove', move);
            document.removeEventListener('mouseup', end);
            document.removeEventListener('touchmove', move);
            document.removeEventListener('touchend', end);
        };
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', end);
        document.addEventListener('touchmove', move, { passive: false });
        document.addEventListener('touchend', end);
    }

    handleVolumeChange(e) {
        const v = e.target.value / 100;
        this.audioEl.volume = v;
        this.videoEl.volume = v;
        this.updateVolumeIcon(v);
    }

    toggleMute() {
        const v = this.media.volume;
        if (v > 0) {
            this.previousVolume = v;
            this.audioEl.volume = 0; this.videoEl.volume = 0;
            this.volumeRange.value = 0;
        } else {
            const r = this.previousVolume || 0.5;
            this.audioEl.volume = r; this.videoEl.volume = r;
            this.volumeRange.value = r * 100;
        }
        this.updateVolumeIcon(this.media.volume);
    }

    updateVolumeIcon(v) {
        const icon = this.volumeBtn?.querySelector('svg');
        if (!icon) return;
        if (v === 0) {
            icon.innerHTML = '<path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/>';
        } else if (v < 0.5) {
            icon.innerHTML = '<path d="M18.5 12c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z"/>';
        } else {
            icon.innerHTML = '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>';
        }
    }

    /* ── Load song ── */
    loadSong(song) {
        if (!song) return;
        const mediaType = song.mediaType || 'audio';
        const url = song.url || song.path;
        const isHLS = !!song.isHLS;

        // Track whether this is an ephemeral Watch Together session video
        this.isSessionVideo = !!song.isSession;
        this.loadedSongId = song.id || url;

        // Destroy any previous HLS.js instance
        if (this._hlsInstance) {
            this._hlsInstance.destroy();
            this._hlsInstance = null;
        }

        this._switchMedia(mediaType);

        if (isHLS && mediaType === 'video') {
            // ── HLS playback via hls.js (or native for Safari) ──
            if (typeof Hls !== 'undefined' && Hls.isSupported()) {
                const hls = new Hls({
                    enableWorker: true,
                    lowLatencyMode: false,
                    backBufferLength: 90,
                });
                hls.loadSource(url);
                hls.attachMedia(this.videoEl);
                hls.on(Hls.Events.ERROR, (event, data) => {
                    if (data.fatal) {
                        console.error('HLS fatal error:', data);
                        this.socketManager.showToast('Video playback error', 'error');
                    }
                });
                this._hlsInstance = hls;
            } else if (this.videoEl.canPlayType('application/vnd.apple.mpegurl')) {
                // Native HLS support (Safari)
                this.videoEl.src = url;
                this.videoEl.load();
            } else {
                this.socketManager.showToast('HLS not supported in this browser', 'error');
            }
        } else {
            // ── Direct src (audio or non-HLS video) ──
            this.media.src = url;
            this.media.load();
        }

        // Update UI labels
        document.getElementById('song-title').textContent  = song.title;
        document.getElementById('song-artist').textContent = song.artist;
        document.getElementById('song-album').textContent  = song.album || '';

        // Media badge
        const badge = document.getElementById('media-type-badge');
        if (badge) {
            badge.textContent = mediaType === 'video' ? (isHLS ? 'Video HLS' : 'Video') : 'Audio';
            badge.className   = `media-badge media-badge-${mediaType}`;
        }

        // Video overlay info
        if (document.getElementById('video-title-text'))  document.getElementById('video-title-text').textContent  = song.title;
        if (document.getElementById('video-song-name'))   document.getElementById('video-song-name').textContent   = song.title;
        if (document.getElementById('video-song-artist')) document.getElementById('video-song-artist').textContent = song.artist;
        if (document.getElementById('video-fallback-title'))  document.getElementById('video-fallback-title').textContent  = song.title;
        if (document.getElementById('video-fallback-artist')) document.getElementById('video-fallback-artist').textContent = song.artist;

        document.getElementById('no-song-display').classList.add('hidden');
    }

    /* ── Play / Pause ── */
    play() {
        this.markRemote();
        this.playIcon.classList.add('hidden');
        this.pauseIcon.classList.remove('hidden');
        if (this.vcPlayIcon)  this.vcPlayIcon.classList.add('hidden');
        if (this.vcPauseIcon) this.vcPauseIcon.classList.remove('hidden');
        if (this.vcPlayIcon2)  this.vcPlayIcon2.classList.add('hidden');
        if (this.vcPauseIcon2) this.vcPauseIcon2.classList.remove('hidden');
        document.getElementById('song-display')?.classList.add('playing');
        if (this.videoContainer) this.videoContainer.classList.add('is-playing');
        const p = this.media.play();
        if (p) p.catch(err => {
            this.socketManager.showToast('Tap to play', 'info');
            this.playIcon.classList.remove('hidden');
            this.pauseIcon.classList.add('hidden');
            if (this.vcPlayIcon)  this.vcPlayIcon.classList.remove('hidden');
            if (this.vcPauseIcon) this.vcPauseIcon.classList.add('hidden');
        });
        // Auto-hide overlay when playing video
        if (this.currentMediaType === 'video') {
            this._showOverlay();
            setTimeout(() => this._hideOverlay(), 2000);
        }
    }

    pause() {
        this.markRemote();
        this.media.pause();
        this.playIcon.classList.remove('hidden');
        this.pauseIcon.classList.add('hidden');
        if (this.vcPlayIcon)  this.vcPlayIcon.classList.remove('hidden');
        if (this.vcPauseIcon) this.vcPauseIcon.classList.add('hidden');
        if (this.vcPlayIcon2)  this.vcPlayIcon2.classList.remove('hidden');
        if (this.vcPauseIcon2) this.vcPauseIcon2.classList.add('hidden');
        document.getElementById('song-display')?.classList.remove('playing');
        if (this.videoContainer) this.videoContainer.classList.remove('is-playing');
        // Keep overlay visible when paused
        if (this.currentMediaType === 'video') this._showOverlay();
    }

    seek(time) {
        this.setTimeSafely(this.media, time);
        this.updateCurrentTime();
        this.updateProgress(time);
    }

    // Bring local playback in line with the server.
    // `driftOnly` (periodic heartbeat): only correct position while already
    // playing and buffered — never start playback or seek a buffering player.
    syncPlayback(serverTime, isPlaying, timestamp, { driftOnly = false } = {}) {
        if (!isFinite(serverTime)) return;
        const adjusted = isPlaying ? serverTime + this.lagSince(timestamp) : serverTime;
        if (driftOnly) {
            if (this.media.paused || this.media.readyState < 3) return;
            if (Math.abs(this.media.currentTime - adjusted) > this.syncThreshold) this.seek(adjusted);
            return;
        }
        // When paused, line everyone up exactly; while playing allow small drift
        const threshold = isPlaying ? this.syncThreshold : 0.3;
        if (Math.abs(this.media.currentTime - adjusted) > threshold || this.media.readyState < 1) {
            this.seek(adjusted);
        }
        if (isPlaying && this.media.paused)   this.play();
        if (!isPlaying && !this.media.paused) this.pause();
    }

    /* ── Progress / time updates ── */
    updateCurrentTime() { if (this.currentTimeEl) this.currentTimeEl.textContent = this.formatTime(this.media.currentTime); }
    updateTotalTime()   { if (this.totalTimeEl)   this.totalTimeEl.textContent   = this.formatTime(this.media.duration); }

    updateProgress(customTime = null) {
        const t = customTime !== null ? customTime : this.media.currentTime;
        const d = this.media.duration;
        if (isFinite(d) && d > 0) {
            this.progressFill.style.width = `${(t / d) * 100}%`;
            if (customTime !== null && this.currentTimeEl) this.currentTimeEl.textContent = this.formatTime(t);
        }
    }

    formatTime(s) {
        if (!isFinite(s) || s < 0) return '0:00';
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        const sec = Math.floor(s % 60);
        if (h > 0) return `${h}:${m.toString().padStart(2,'0')}:${sec.toString().padStart(2,'0')}`;
        return `${m}:${sec.toString().padStart(2, '0')}`;
    }

    reset() {
        // Destroy any active HLS.js instance
        if (this._hlsInstance) {
            this._hlsInstance.destroy();
            this._hlsInstance = null;
        }
        this.isSessionVideo = false;
        this.loadedSongId = null;
        // removeAttribute (not src = '') so the element doesn't try to load the page URL
        [this.audioEl, this.videoEl].forEach(el => { el.removeAttribute('src'); el.load(); });
        const audioDisplay  = document.getElementById('audio-display');
        const videoDisplay  = document.getElementById('video-display');
        const audioPlayerEl = document.getElementById('audio-player');
        const songDisplay   = document.getElementById('song-display');
        if (audioDisplay)  audioDisplay.classList.remove('hidden');
        if (videoDisplay)  videoDisplay.classList.add('hidden');
        if (audioPlayerEl) audioPlayerEl.classList.remove('hidden');
        if (songDisplay)   { songDisplay.classList.remove('playing'); songDisplay.classList.add('hidden'); }
        if (this.videoContainer) this.videoContainer.classList.remove('is-playing');
        document.getElementById('no-song-display')?.classList.remove('hidden');
        this.media = this.audioEl;
        this.currentMediaType = 'audio';
        this.playIcon.classList.remove('hidden');
        this.pauseIcon.classList.add('hidden');
        this.progressFill.style.width = '0%';
        this.currentTimeEl.textContent = '0:00';
        this.totalTimeEl.textContent   = '0:00';
    }

    updateRepeatUI(mode) {
        if (!this.repeatBtn) return;
        this.repeatBtn.classList.toggle('active-theme', mode !== 'none');
        if (this.repeatBadge) this.repeatBadge.style.display = mode === 'one' ? 'flex' : 'none';
        this.repeatBtn.title = `Repeat: ${mode}`;
    }

    updatePrevButton(hasPrev) {
        if (this.prevBtn) this.prevBtn.disabled = !hasPrev;
    }

    get audio() { return this.media; }
}
