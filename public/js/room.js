// Room Management and Socket Communication
class RoomSocketManager {
    constructor() {
        this.socket = null;
        this.roomCode = null;
        this.userId = null;
        this.nickname = '';
        this.color = '';
        this.isHost = false;
        this.isConnected = false;
        this.roomData = null;
        this.musicLibrary = [];
        this.dragSrcIndex = null;
        this.autoRequeue = false;
        this.noDuplicates = false;

        this.COLORS = [
            '#00f59b', '#00b4d8', '#e040fb', '#ff6b6b',
            '#ffb703', '#f77f00', '#06d6a0', '#a29bfe'
        ];

        this.initializeFromURL();
        this.initializeElements();
        this.showNicknameModal();
    }

    initializeFromURL() {
        const pathParts = window.location.pathname.split('/');
        this.roomCode = pathParts[2];
        const urlParams = new URLSearchParams(window.location.search);
        // The userId is this tab's identity (for the host it is the host
        // credential). Keep it in sessionStorage — per tab, survives refresh —
        // and remove it from the address bar so it can't be copied and shared.
        // A shared copy would make the server treat the friend as the host and
        // disconnect the real host.
        const key = `musicjam-uid-${this.roomCode}`;
        let stored = null;
        try { stored = sessionStorage.getItem(key); } catch {}
        this.userId = urlParams.get('userId') || stored || this.generateUserId();
        try { sessionStorage.setItem(key, this.userId); } catch {}
        if (urlParams.has('userId')) {
            history.replaceState(null, '', window.location.pathname);
        }
        if (!this.roomCode || this.roomCode.length !== 6) {
            this.showToast('Invalid room code', 'error');
            setTimeout(() => { window.location.href = '/'; }, 2000);
        }
    }

    /* ── Nickname modal ── */
    showNicknameModal() {
        const modal = document.getElementById('nickname-modal');
        const swatchContainer = document.getElementById('color-swatches');
        const input = document.getElementById('nickname-input');
        const confirmBtn = document.getElementById('nickname-confirm-btn');

        const saved = sessionStorage.getItem('mj_nickname');
        const savedColor = sessionStorage.getItem('mj_color');
        if (saved) input.value = saved;

        this.color = savedColor || this.COLORS[0];
        swatchContainer.innerHTML = this.COLORS.map(c => `
            <div class="color-swatch ${c === this.color ? 'active' : ''}"
                 style="background:${c};" data-color="${c}"></div>
        `).join('');

        swatchContainer.addEventListener('click', e => {
            const swatch = e.target.closest('.color-swatch');
            if (!swatch) return;
            this.color = swatch.dataset.color;
            swatchContainer.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
            swatch.classList.add('active');
        });

        const confirm = () => {
            const raw = input.value.trim();
            this.nickname = raw || 'Listener';
            sessionStorage.setItem('mj_nickname', this.nickname);
            sessionStorage.setItem('mj_color', this.color);
            modal.classList.add('hidden');
            this.initializeElements();
            this.bindEvents();
            this.stage = new VideoStage();
            this.subtitles = new Subtitles(this);
            this.initializeSocket();
            this.loadMusicLibrary();
            this.audioPlayer = new AudioPlayer(this);
            // Let add-ons (the Games hub) attach to this room's socket
            this.trackHeaderHeight();
            window.dispatchEvent(new CustomEvent('musicjam:socket', { detail: { socket: this.socket } }));
        };

        confirmBtn.addEventListener('click', confirm);
        input.addEventListener('keydown', e => { if (e.key === 'Enter') confirm(); });
        setTimeout(() => input.focus(), 100);
    }

    // Sticky panels sit just below the header, whose height depends on the device
    trackHeaderHeight() {
        const header = document.querySelector('.room-header');
        if (!header || !window.ResizeObserver) return;
        new ResizeObserver(() => {
            document.documentElement.style.setProperty('--room-header-h', `${header.offsetHeight}px`);
        }).observe(header);
    }

    initializeElements() {
        this.backBtn = document.getElementById('back-btn');
        this.shareRoomBtn = document.getElementById('share-room-btn');
        this.listenersBar = document.getElementById('listeners-bar');
        this.userCount = document.getElementById('user-count');
        this.connectionStatus = document.getElementById('connection-status');
        this.roomCodeDisplay = document.getElementById('room-code-display');
        this.queueCount = document.getElementById('queue-count');
        this.queueEmpty = document.getElementById('queue-empty');
        this.queueList = document.getElementById('queue-list');
        this.shareModal = document.getElementById('share-modal');
        this.shareRoomCode = document.getElementById('share-room-code');
        this.shareRoomUrl = document.getElementById('share-room-url');
        this.copyShareCodeBtn = document.getElementById('copy-share-code-btn');
        this.copyShareUrlBtn = document.getElementById('copy-share-url-btn');
        this.shareNativeBtn = document.getElementById('share-native-btn');
        // Library panel
        this.libraryPanelList = document.getElementById('library-panel-list');
        this.libraryPanelEmpty = document.getElementById('library-panel-empty');
        this.librarySearch = document.getElementById('library-search');
        // Upload
        this.roomUploadBtn = document.getElementById('room-upload-btn');
        this.roomUploadZone = document.getElementById('room-upload-zone');
        this.roomUploadArea = document.getElementById('room-upload-area');
        this.roomFileInput = document.getElementById('room-file-input');
        this.roomUploadProgress = document.getElementById('room-upload-progress');
        this.roomProgressFill = document.getElementById('room-progress-fill');
        this.roomProgressText = document.getElementById('room-progress-text');
        // Toggles
        this.autoRequeueBtn = document.getElementById('auto-requeue-btn');
        this.noDuplicatesBtn = document.getElementById('no-duplicates-btn');
        // Watch Together
        this.wtToggleBtn      = document.getElementById('wt-toggle-btn');
        this.wtZone           = document.getElementById('wt-zone');
        this.wtIdle           = document.getElementById('wt-idle');
        this.wtUploadArea     = document.getElementById('wt-upload-area');
        this.wtFileInput      = document.getElementById('wt-file-input');
        this.wtUploadProgress = document.getElementById('wt-upload-progress');
        this.wtProgressFill   = document.getElementById('wt-progress-fill');
        this.wtProgressText   = document.getElementById('wt-progress-text');
        this.wtLoaded         = document.getElementById('wt-loaded');
        this.wtFilename       = document.getElementById('wt-filename');
        this.wtMeta           = document.getElementById('wt-meta');
        this.wtViewerCount    = document.getElementById('wt-viewer-count');
        this.wtEndBtn         = document.getElementById('wt-end-btn');
        this.wtGuestWaiting   = document.getElementById('wt-guest-waiting');
        this.wtGuestFilename  = document.getElementById('wt-guest-filename');
        this.wtJoinBtn        = document.getElementById('wt-join-btn');
        this.wtFormatWarn     = document.getElementById('wt-format-warn');
        this.wtYtForm         = document.getElementById('wt-yt-form');
        this.wtYtInput        = document.getElementById('wt-yt-input');
        this.wtYtBtn          = document.getElementById('wt-yt-btn');
        this.ytDisplay        = document.getElementById('yt-display');
        this.ytHost           = document.getElementById('yt-player');
        // Watch Together state
        this.wtSessionVideoId = null;
        this.wtMode           = 'none'; // 'none' | 'host' | 'guest'
        this.wtKind           = '';     // '' = uploaded file, else 'youtube' | 'vimeo' | 'file' | 'hls'
        this.wtLive           = false;  // a live stream: there is no position to share
        this.yt               = null;   // YouTubeMedia or VimeoMedia while such a session is on

        if (this.roomCodeDisplay) this.roomCodeDisplay.textContent = this.roomCode;
    }

    bindEvents() {
        if (this.backBtn) this.backBtn.addEventListener('click', () => { window.location.href = '/'; });
        if (this.shareRoomBtn) this.shareRoomBtn.addEventListener('click', () => this.showShareModal());
        if (this.copyShareCodeBtn) this.copyShareCodeBtn.addEventListener('click', () => this.copyToClipboard(this.roomCode, 'Code copied!'));
        if (this.copyShareUrlBtn) this.copyShareUrlBtn.addEventListener('click', () => this.copyToClipboard(this.shareUrl(), 'URL copied!'));

        if (navigator.share && this.shareNativeBtn) {
            this.shareNativeBtn.style.display = 'block';
            this.shareNativeBtn.addEventListener('click', () => this.shareNative());
        }

        if (this.shareModal) {
            this.shareModal.addEventListener('click', e => {
                if (e.target === this.shareModal || e.target.getAttribute('data-action') === 'close-share') this.closeShareModal();
            });
        }

        // Library search (delegated)
        document.addEventListener('input', e => {
            if (e.target.id === 'library-search') this.filterLibraryPanel(e.target.value);
        });

        // Library panel — click ➕ to add (delegated, works even if panel was hidden at bind time)
        document.addEventListener('click', e => {
            const btn = e.target.closest('.lp-add-btn');
            if (btn) this.addToQueue(btn.dataset.songId);
        });

        // Queue actions
        if (this.queueList) {
            this.queueList.addEventListener('click', e => {
                const removeBtn = e.target.closest('.queue-action-btn.remove');
                if (removeBtn) { this.removeFromQueue(removeBtn.dataset.songId); return; }
            });
        }

        // Toggle buttons
        if (this.autoRequeueBtn) {
            this.autoRequeueBtn.addEventListener('click', () => {
                this.autoRequeue = !this.autoRequeue;
                this.socket.emit('set-auto-requeue', { enabled: this.autoRequeue });
                this.updateToggleUI();
            });
        }
        if (this.noDuplicatesBtn) {
            this.noDuplicatesBtn.addEventListener('click', () => {
                this.noDuplicates = !this.noDuplicates;
                this.socket.emit('set-no-duplicates', { enabled: this.noDuplicates });
                this.updateToggleUI();
            });
        }

        // Upload
        if (this.roomUploadBtn) {
            this.roomUploadBtn.addEventListener('click', () => this.toggleUploadZone());
        }
        if (this.roomUploadArea) {
            this.roomUploadArea.addEventListener('click', () => this.roomFileInput.click());
            this.roomUploadArea.addEventListener('dragover', e => { e.preventDefault(); this.roomUploadArea.classList.add('dragover'); });
            this.roomUploadArea.addEventListener('dragleave', () => this.roomUploadArea.classList.remove('dragover'));
            this.roomUploadArea.addEventListener('drop', e => {
                e.preventDefault();
                this.roomUploadArea.classList.remove('dragover');
                const files = Array.from(e.dataTransfer.files).filter(f =>
                    f.type.startsWith('audio/') || f.type.startsWith('video/') ||
                    /\.(mp3|wav|ogg|m4a|flac|aac|wma|mp4|webm|mov|mkv|avi)$/i.test(f.name)
                );
                if (files.length) this.uploadFiles(files);
                else this.showToast('No audio or video files found', 'error');
            });
        }
        if (this.roomFileInput) {
            this.roomFileInput.addEventListener('change', e => this.uploadFiles(Array.from(e.target.files)));
        }

        document.addEventListener('keydown', e => this.handleKeyboardShortcuts(e));
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && this.isConnected) this.socket.emit('sync-request');
        });

        // History toggle
        const historyToggle = document.getElementById('history-toggle');
        if (historyToggle) {
            historyToggle.addEventListener('click', () => {
                const list = document.getElementById('history-list');
                const chevron = historyToggle.querySelector('.history-chevron');
                if (list) {
                    const open = !list.classList.contains('hidden');
                    list.classList.toggle('hidden', open);
                    if (chevron) chevron.style.transform = open ? '' : 'rotate(180deg)';
                }
            });
        }

        // ── Watch Together ──────────────────────────────────────
        if (this.wtToggleBtn) {
            this.wtToggleBtn.addEventListener('click', () => this.toggleWatchTogether());
        }
        if (this.wtUploadArea) {
            this.wtUploadArea.addEventListener('click', () => this.wtFileInput && this.wtFileInput.click());
            this.wtUploadArea.addEventListener('dragover', e => {
                e.preventDefault();
                this.wtUploadArea.classList.add('dragover');
            });
            this.wtUploadArea.addEventListener('dragleave', () => {
                this.wtUploadArea.classList.remove('dragover');
            });
            this.wtUploadArea.addEventListener('drop', e => {
                e.preventDefault();
                this.wtUploadArea.classList.remove('dragover');
                const files = Array.from(e.dataTransfer.files).filter(f =>
                    f.type.startsWith('video/') ||
                    /\.(mp4|webm|mov|mkv|avi)$/i.test(f.name)
                );
                if (files.length) this.uploadSessionVideo(files[0]);
                else this.showToast('Please drop a video file', 'error');
            });
        }
        if (this.wtFileInput) {
            this.wtFileInput.addEventListener('change', e => {
                if (e.target.files[0]) this.uploadSessionVideo(e.target.files[0]);
            });
        }
        const guestEndBtn = document.getElementById('wt-guest-end-btn');
        if (guestEndBtn) guestEndBtn.addEventListener('click', () => this.endWatchSession());
        if (this.wtEndBtn) {
            this.wtEndBtn.addEventListener('click', () => this.endWatchSession());
        }
        // Guest join button — acts as the required user gesture for autoplay
        if (this.wtJoinBtn) {
            this.wtJoinBtn.addEventListener('click', () => this._wtGuestJoin());
        }
        // Watch a video from a link together
        if (this.wtYtForm) {
            this.wtYtForm.addEventListener('submit', e => {
                e.preventDefault();
                this.startLinkSession();
            });
        }
    }

    generateUserId() {
        return 'user_' + Math.random().toString(36).substr(2, 9);
    }

    // Link to share with friends — never includes this tab's userId
    shareUrl() {
        return `${window.location.origin}/room/${this.roomCode}`;
    }

    // Estimate serverClock - localClock so lag maths isn't thrown off by
    // device clocks that are a few seconds wrong. Keeps the lowest-RTT sample.
    async syncClock(samples = 5) {
        let best = null;
        for (let i = 0; i < samples; i++) {
            const t0 = Date.now();
            const serverNow = await new Promise(resolve => {
                const timer = setTimeout(() => resolve(null), 3000);
                this.socket.emit('time-sync', t => { clearTimeout(timer); resolve(t); });
            });
            const t1 = Date.now();
            if (typeof serverNow !== 'number') continue;
            const rtt = t1 - t0;
            if (!best || rtt < best.rtt) best = { rtt, offset: serverNow - (t0 + rtt / 2) };
        }
        if (best && this.audioPlayer) this.audioPlayer.clockOffset = best.offset;
    }

    /* ── Socket ── */
    initializeSocket() {
        this.socket = io();
        this.subtitles.listen(this.socket);

        this.socket.on('connect', () => {
            this.joinRoom();
            this.syncClock();
            // Re-measure now and then: clocks drift and mobile networks change
            clearInterval(this._clockTimer);
            this._clockTimer = setInterval(() => this.syncClock(3), 60000);
        });

        // Server heartbeat while music / library video plays: fix slow drift
        this.socket.on('sync-tick', data => {
            if (this.wtSessionVideoId) return;
            this.audioPlayer.syncPlayback(data.currentTime, true, data.timestamp, { driftOnly: true });
        });

        this.socket.on('disconnect', () => { this.updateConnectionStatus(false); });

        this.socket.on('room-joined', data => {
            if (data.success) {
                this.isConnected = true;
                this.roomData = data.room;
                this.isHost = !!data.isHost;
                this.autoRequeue = !!data.room.autoRequeue;
                this.noDuplicates = !!data.room.noDuplicates;
                this.updateConnectionStatus(true);
                this.updateToggleUI();
                this.updateRoomState(data.room);
                this.renderListeners(data.room.userList || []);
                this.showToast(`Welcome, ${this.nickname}! 🎵`, 'success');
                document.getElementById('loading-screen').classList.add('hidden');
                document.getElementById('room-app').classList.remove('hidden');
                // Re-render library now that the panel is visible in the DOM
                this.renderLibraryPanel();
            }
        });

        this.socket.on('user-joined', data => {
            this.updateUserCount(data.userCount);
            this.renderListeners(data.userList || []);
            this.showToast(`${data.nickname || 'Someone'} joined 👋`, 'info');
        });

        this.socket.on('user-left', data => {
            this.updateUserCount(data.userCount);
            this.renderListeners(data.userList || []);
        });

        this.socket.on('queue-updated', data => { this.updateQueue(data.queue); });

        this.socket.on('playback-state', data => { this.handlePlaybackState(data); });

        this.socket.on('seek-update', data => {
            if (this.wtSessionVideoId) return;
            this.audioPlayer.syncPlayback(data.currentTime, !this.audioPlayer.media.paused, data.timestamp);
        });

        this.socket.on('repeat-mode-updated', data => {
            if (this.roomData) this.roomData.repeatMode = data.repeatMode;
            if (this.audioPlayer) this.audioPlayer.updateRepeatUI(data.repeatMode);
        });

        this.socket.on('room-settings-updated', data => {
            this.autoRequeue = !!data.autoRequeue;
            this.noDuplicates = !!data.noDuplicates;
            this.updateToggleUI();
        });

        // New song uploaded by anyone in the room — refresh library panel live
        this.socket.on('library-updated', data => {
            this.musicLibrary.unshift(data.song);
            this.renderLibraryPanel();
            this.showToast(`"${data.song.title}" added to library 🎵`, 'info');
        });

        this.socket.on('error', data => { this.showToast(data.message || 'An error occurred', 'error'); });

        this.socket.on('room-deleted', () => {
            this.showToast('Room deleted by host', 'error');
            setTimeout(() => { window.location.href = '/'; }, 3000);
        });

        // ── Watch Together socket events ─────────────────────────
        // A session video was loaded by the host — everyone loads it
        this.socket.on('session-video-loaded', data => {
            const { videoId, filename, duration } = data;

            // Already showing this video (a resync after switching tabs, a
            // reconnect, or the join tap): reloading would blank the screen,
            // re-buffer from scratch and cancel playback. The
            // session-playback-state that follows lines up the position.
            const isEmbed = !!data.embedId;
            const alreadyLoaded = isEmbed
                ? (this.yt && this.yt.embedId === data.embedId && this.audioPlayer.media === this.yt)
                : this.audioPlayer.loadedSongId === `session-${videoId}`;
            if (this.wtSessionVideoId === videoId && alreadyLoaded) {
                if (this.wtMode === 'host') this._wtUpdateLoadedPanel(filename, duration);
                return;
            }

            this.wtSessionVideoId = videoId;
            this.wtKind = data.kind || '';
            this.wtLive = !!data.live;
            this.subtitles.reset(data.subtitleTracks);
            this._wtRef = null; // the previous video's position no longer applies
            this._wtJumpAt = 0;

            // Determine role BEFORE loading so the UI branch is correct
            const wasNone = this.wtMode === 'none';
            if (wasNone) {
                // We received this without opening Watch — we're a guest
                this.wtMode = 'guest';
            }

            // Load into the player: our own copy of an upload, or the link itself
            const src = data.url || `/api/session-video/${videoId}`;
            const fakeSessionSong = {
                id: `session-${videoId}`,
                title: this._wtStripExtension(filename),
                artist: 'Watch Together Session',
                album: '',
                duration,
                mediaType: 'video',
                url: src,
                path: src,
                isHLS: data.kind === 'hls',
                isSession: true
            };
            if (isEmbed) {
                this._wtLoadEmbed(data);
            } else {
                this._wtTeardownEmbed();
                this.audioPlayer.loadSong(fakeSessionSong);
            }
            // A position that arrived while the video was still loading is
            // seconds out of date by the time playback really starts (YouTube
            // takes a few seconds to get going): ask for a fresh one then
            this.audioPlayer.media.addEventListener('playing', () => {
                if (this.wtSessionVideoId === videoId) this.socket.emit('sync-request');
            }, { once: true });

            if (this.wtMode === 'host') {
                // Host: update the loaded panel with probed duration from server
                this._wtUpdateLoadedPanel(filename, duration);
            } else {
                // Guest: force open the WT zone and show the guest panel
                if (this.wtZone) this.wtZone.classList.remove('hidden');
                if (this.wtToggleBtn) this.wtToggleBtn.classList.add('wt-active');

                this._wtShowState('guest');
                if (this.wtGuestFilename) this.wtGuestFilename.textContent = filename;

                // Show "Buffering…" while the video loads, then unlock the join button
                const joinBtn = document.getElementById('wt-join-btn');
                if (joinBtn) {
                    joinBtn.textContent = '⏳ Buffering…';
                    joinBtn.disabled = true;
                    joinBtn.style.display = '';
                }

                // Wait for canplay — then the browser has enough data to start playback
                const media = this.audioPlayer.media;
                const onCanPlay = () => {
                    media.removeEventListener('canplay', onCanPlay);
                    const btn = document.getElementById('wt-join-btn');
                    if (btn && btn.textContent.includes('Buffering')) {
                        btn.textContent = '▶ Tap to Watch';
                        btn.disabled = false;
                    }
                };
                media.addEventListener('canplay', onCanPlay);
                // Safety fallback — enable after 8s even if canplay never fires
                setTimeout(() => {
                    media.removeEventListener('canplay', onCanPlay);
                    const btn = document.getElementById('wt-join-btn');
                    if (btn && btn.textContent.includes('Buffering')) {
                        btn.textContent = '▶ Tap to Watch';
                        btn.disabled = false;
                    }
                }, 8000);

                if (wasNone) {
                    this.showToast(`🎬 "${this._wtStripExtension(filename)}" — tap Watch to join`, 'info');
                }
            }
        });

        // Playback state for session video — apply directly to media element.
        // We do NOT go through socketManager.play()/pause() here — that would
        // re-emit socket events and cause a feedback loop between devices.
        this.socket.on('session-playback-state', data => {
            if (!this.wtSessionVideoId) return; // guard — ignore if no session active
            const { isPlaying, currentTime, timestamp, heartbeat } = data;
            const ap = this.audioPlayer;
            const media = ap.media;

            // Lag-correct using the server clock (not this device's clock)
            const adjusted = isPlaying ? currentTime + ap.lagSince(timestamp) : currentTime;

            // Remember where the room is; _wtDriftTick keeps this device in
            // line with it every second without waiting for messages
            this._wtRef = { isPlaying, currentTime, timestamp };
            if (!this._wtDriftTimer) this._wtDriftTimer = setInterval(() => this._wtDriftTick(), 1000);

            // Periodic heartbeat: only refreshes the reference above. Never
            // auto-start or re-show the join button (that would flicker).
            if (heartbeat) return;

            // Play, pause or skip: jump only for a real gap. Small gaps (devices
            // starting a moment apart) are closed by _wtDriftTick through speed,
            // because every jump makes the video buffer. Paused: within a frame.
            const threshold = isPlaying ? this._wtHardGap(media) : 0.05;
            if (this.wtLive) {
                // Live: everyone watches the newest moment
                const edge = ap._hlsInstance && ap._hlsInstance.liveSyncPosition;
                if (isPlaying && media.paused && edge) media.currentTime = edge;
            } else if (Math.abs(media.currentTime - adjusted) > threshold || media.readyState < 1) {
                if (isPlaying) this._wtJump(media, adjusted);
                else { this._wtSetRate(media, 1); ap.setTimeSafely(media, adjusted); }
            }
            ap.markRemote();

            // Play/pause directly on media — update UI icons but DO NOT emit sockets
            if (isPlaying && media.paused) {
                // Update icons
                if (ap.playIcon)  ap.playIcon.classList.add('hidden');
                if (ap.pauseIcon) ap.pauseIcon.classList.remove('hidden');
                if (ap.vcPlayIcon)  ap.vcPlayIcon.classList.add('hidden');
                if (ap.vcPauseIcon) ap.vcPauseIcon.classList.remove('hidden');
                if (ap.vcPlayIcon2)  ap.vcPlayIcon2.classList.add('hidden');
                if (ap.vcPauseIcon2) ap.vcPauseIcon2.classList.remove('hidden');
                if (ap.videoContainer) ap.videoContainer.classList.add('is-playing');
                // Attempt to play — may be blocked by autoplay policy until user taps
                media.play().then(() => {
                    // Playing already (the browser allowed it) — the join button is no longer needed
                    if (this.wtMode === 'guest' && this.wtJoinBtn) this.wtJoinBtn.style.display = 'none';
                }).catch(() => {
                    // Browser blocked autoplay — put the icons back, the guest
                    // re-syncs to the live position when they tap the join button.
                    if (ap.playIcon)  ap.playIcon.classList.remove('hidden');
                    if (ap.pauseIcon) ap.pauseIcon.classList.add('hidden');
                    if (ap.vcPlayIcon)  ap.vcPlayIcon.classList.remove('hidden');
                    if (ap.vcPauseIcon) ap.vcPauseIcon.classList.add('hidden');
                    if (ap.vcPlayIcon2)  ap.vcPlayIcon2.classList.remove('hidden');
                    if (ap.vcPauseIcon2) ap.vcPauseIcon2.classList.add('hidden');
                    if (ap.videoContainer) ap.videoContainer.classList.remove('is-playing');
                    // Re-show the join button
                    const btn = document.getElementById('wt-join-btn');
                    if (btn) { btn.disabled = false; btn.textContent = '▶ Tap to Watch'; btn.style.display = ''; }
                });
            }
            if (!isPlaying && !media.paused) {
                media.pause();
                if (ap.playIcon)  ap.playIcon.classList.remove('hidden');
                if (ap.pauseIcon) ap.pauseIcon.classList.add('hidden');
                if (ap.vcPlayIcon)  ap.vcPlayIcon.classList.remove('hidden');
                if (ap.vcPauseIcon) ap.vcPauseIcon.classList.add('hidden');
                if (ap.vcPlayIcon2)  ap.vcPlayIcon2.classList.remove('hidden');
                if (ap.vcPauseIcon2) ap.vcPauseIcon2.classList.add('hidden');
                if (ap.videoContainer) ap.videoContainer.classList.remove('is-playing');
                if (typeof ap._showOverlay === 'function') ap._showOverlay();
            }
        });

        // Session ended by its starter or the room host
        this.socket.on('session-video-ended', (data = {}) => {
            this.wtSessionVideoId = null;
            this._wtRef = null;
            if (this.audioPlayer.media) this._wtSetRate(this.audioPlayer.media, 1);
            this._wtTeardownEmbed();
            this.audioPlayer.reset();
            this.stage.exit();
            this.subtitles.reset();
            // Reset join button for the next session
            if (this.wtJoinBtn) {
                this.wtJoinBtn.style.display = '';
                this.wtJoinBtn.textContent = '▶ Tap to Join & Sync';
                this.wtJoinBtn.disabled = false;
            }
            // Whoever pressed End Session already got their own message
            // (endWatchSession sets wtMode to 'none' first); everyone else,
            // the person who started it included, is told who ended it
            if (this.wtMode !== 'none') {
                this._wtShowState('idle');
                this.showToast(data.by ? `Watch Together session ended by ${data.by}` : 'Watch Together session ended', 'info');
            }
            this.wtMode = 'none';
            // Close the WT zone and reset button
            if (this.wtZone) this.wtZone.classList.add('hidden');
            if (this.wtToggleBtn) this.wtToggleBtn.classList.remove('wt-active');
        });
    }

    joinRoom() {
        this.socket.emit('join-room', {
            roomCode: this.roomCode,
            userId: this.userId,
            nickname: this.nickname,
            color: this.color
        });
    }

    updateConnectionStatus(connected) {
        this.isConnected = connected;
        if (this.connectionStatus) {
            this.connectionStatus.textContent = connected ? 'Connected' : 'Disconnected';
            this.connectionStatus.className = connected ? 'status-connected' : 'status-disconnected';
        }
    }

    updateUserCount(count) {
        if (this.userCount) this.userCount.textContent = count;
        if (this.roomData && typeof count === 'number') this.roomData.userCount = count;
        // Keep WT viewer count fresh
        if (this.wtSessionVideoId) this._wtUpdateViewerCount();
    }

    /* ── Toggle buttons UI ── */
    updateToggleUI() {
        if (this.autoRequeueBtn) {
            this.autoRequeueBtn.classList.toggle('toggle-active', this.autoRequeue);
            this.autoRequeueBtn.title = `Auto-requeue: ${this.autoRequeue ? 'ON' : 'OFF'} — finished songs rejoin queue`;
        }
        if (this.noDuplicatesBtn) {
            this.noDuplicatesBtn.classList.toggle('toggle-active', this.noDuplicates);
            this.noDuplicatesBtn.title = `No duplicates: ${this.noDuplicates ? 'ON' : 'OFF'} — same song can't be queued twice`;
        }
    }

    /* ── Listeners ── */
    renderListeners(userList) {
        if (!userList) return;
        if (this.listenersBar) {
            this.listenersBar.innerHTML = userList.slice(0, 8).map(u => `
                <div class="listener-avatar" style="background:${this.safeColor(u.color)};" title="${this.escapeHtml(u.nickname)}">
                    ${this.escapeHtml((u.nickname || '?').charAt(0).toUpperCase())}
                </div>
            `).join('') + (userList.length > 8 ? `<div class="listener-avatar more">+${userList.length - 8}</div>` : '');
        }
        const qlList = document.getElementById('ql-list');
        if (qlList) {
            qlList.innerHTML = userList.map(u => `
                <div class="ql-item">
                    <div class="ql-avatar" style="background:${this.safeColor(u.color)};">${this.escapeHtml((u.nickname || '?').charAt(0).toUpperCase())}</div>
                    <span class="ql-name">${this.escapeHtml(u.nickname)}</span>
                </div>
            `).join('');
        }
    }

    updateRoomState(roomData) {
        this.roomData = roomData;
        this.updateUserCount(roomData.userCount);
        if (roomData.currentSong) {
            if (this.audioPlayer.loadedSongId !== roomData.currentSong.id) {
                this.audioPlayer.loadSong(roomData.currentSong);
            }
            this.audioPlayer.syncPlayback(roomData.currentTime, roomData.isPlaying, roomData.timestamp);
        } else if (!this.wtSessionVideoId) {
            this.audioPlayer.reset();
        }
        this.updateQueue(roomData.queue);
        if (roomData.userList) this.renderListeners(roomData.userList);
        if (roomData.repeatMode !== undefined) this.audioPlayer.updateRepeatUI(roomData.repeatMode);
        if (roomData.hasPrev !== undefined) this.audioPlayer.updatePrevButton(roomData.hasPrev);
        if (roomData.history) this.renderHistory(roomData.history);
    }

    /* ── Queue ── */
    updateQueue(queue) {
        if (!this.queueCount) return;
        this.queueCount.textContent = queue.length;

        // Keep roomData in sync so library panel knows what's queued
        if (this.roomData) this.roomData.queue = queue;

        if (queue.length === 0) {
            this.queueEmpty.classList.remove('hidden');
            this.queueList.classList.add('hidden');
        } else {
            this.queueEmpty.classList.add('hidden');
            this.queueList.classList.remove('hidden');

            this.queueList.innerHTML = queue.map((song, index) => `
                <div class="queue-item" data-song-id="${song.id}" data-index="${index}" draggable="true">
                    <span class="queue-number">${index + 1}</span>
                    <div class="drag-handle" title="Drag to reorder">⠿</div>
                    <div class="queue-song-info">
                        <div class="queue-song-title">${this.escapeHtml(song.title)}</div>
                        <div class="queue-song-artist">
                            ${this.escapeHtml(song.artist)}
                            ${song.mediaType === 'video' ? ' <span class="media-type-pill video">video</span>' : ''}
                        </div>
                    </div>
                    <div class="queue-actions">
                        <button class="queue-action-btn remove" data-song-id="${song.id}" title="Remove">✕</button>
                    </div>
                </div>
            `).join('');

            this.bindDragToReorder();
        }

        // Re-render library to hide/show songs based on queue state
        this.renderLibraryPanel();
    }

    bindDragToReorder() {
        const items = this.queueList.querySelectorAll('.queue-item');
        items.forEach(item => {
            item.addEventListener('dragstart', e => {
                this.dragSrcIndex = parseInt(item.dataset.index);
                item.classList.add('dragging');
                e.dataTransfer.effectAllowed = 'move';
            });
            item.addEventListener('dragend', () => {
                item.classList.remove('dragging');
                this.queueList.querySelectorAll('.queue-item').forEach(i => i.classList.remove('drag-over'));
            });
            item.addEventListener('dragover', e => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                this.queueList.querySelectorAll('.queue-item').forEach(i => i.classList.remove('drag-over'));
                item.classList.add('drag-over');
            });
            item.addEventListener('drop', e => {
                e.preventDefault();
                const destIndex = parseInt(item.dataset.index);
                if (this.dragSrcIndex !== null && this.dragSrcIndex !== destIndex) {
                    this.socket.emit('reorder-queue', { fromIndex: this.dragSrcIndex, toIndex: destIndex });
                }
                this.dragSrcIndex = null;
            });
            // Phones and tablets have no drag-and-drop events: drag the handle instead
            item.querySelector('.drag-handle').addEventListener('pointerdown', e => {
                if (e.pointerType !== 'mouse') this.startTouchReorder(e, item);
            });
        });
    }

    startTouchReorder(e, item) {
        e.preventDefault();
        const list = this.queueList;
        const id = e.pointerId;
        const from = parseInt(item.dataset.index);
        const startY = e.clientY;
        let target = null, y = startY, moved = false, raf;
        item.draggable = false;           // keep a long press from starting a native drag
        item.classList.add('dragging');

        const mark = () => {
            const box = list.getBoundingClientRect();
            const row = document.elementFromPoint(box.left + box.width / 2, y)?.closest('.queue-item');
            const next = row && list.contains(row) ? row : null;
            if (next === target) return;
            target?.classList.remove('drag-over');
            target = next;
            if (target && target !== item) target.classList.add('drag-over');
        };
        // Near the top or bottom edge, scroll to reach songs further away
        let scroller = list;
        while (scroller && scroller !== document.body && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
        const follow = () => {
            const box = scroller.getBoundingClientRect();
            if (moved && y < box.top + 24) scroller.scrollTop -= 4;
            else if (moved && y > box.bottom - 24) scroller.scrollTop += 4;
            mark();
            raf = requestAnimationFrame(follow);
        };
        const move = ev => {
            if (ev.pointerId !== id) return;
            y = ev.clientY;
            if (Math.abs(y - startY) > 8) moved = true;
        };
        const stop = ev => {
            if (ev.pointerId !== id) return;
            cancelAnimationFrame(raf);
            document.removeEventListener('pointermove', move);
            document.removeEventListener('pointerup', stop);
            document.removeEventListener('pointercancel', stop);
            if (ev.type === 'pointerup') { y = ev.clientY; mark(); }
            const to = target ? parseInt(target.dataset.index) : from;
            target?.classList.remove('drag-over');
            item.classList.remove('dragging');
            item.draggable = true;
            // The queue may have been redrawn by someone else's change meanwhile
            if (ev.type === 'pointerup' && item.isConnected && to !== from) {
                this.socket.emit('reorder-queue', { fromIndex: from, toIndex: to });
            }
        };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', stop);
        document.addEventListener('pointercancel', stop);
        follow();
    }

    handlePlaybackState(data) {
        // Don't let music playback-state interfere while a session video is active
        if (this.wtSessionVideoId) return;
        const ap = this.audioPlayer;
        if (data.currentSong) {
            if (this.roomData) this.roomData.currentSong = data.currentSong;
            // Only (re)load when the song actually changed — reloading on every
            // play/pause restarted buffering and threw everyone out of sync
            if (ap.loadedSongId !== data.currentSong.id) ap.loadSong(data.currentSong);
        } else if (ap.loadedSongId) {
            ap.reset();
        }
        if (data.currentSong && data.currentTime !== undefined) {
            ap.syncPlayback(data.currentTime, !!data.isPlaying, data.timestamp);
        } else if (data.isPlaying) { ap.play(); }
        else { ap.pause(); }
        if (data.queue) this.updateQueue(data.queue);
        if (data.repeatMode !== undefined) {
            if (this.roomData) this.roomData.repeatMode = data.repeatMode;
            this.audioPlayer.updateRepeatUI(data.repeatMode);
        }
        if (data.hasPrev !== undefined) this.audioPlayer.updatePrevButton(data.hasPrev);
        if (data.history) this.renderHistory(data.history);
    }

    /* ── History panel ── */
    renderHistory(history) {
        const el = document.getElementById('history-list');
        if (!el) return;
        if (!history || history.length === 0) {
            el.innerHTML = '<p class="history-empty">No songs played yet</p>';
            return;
        }
        el.innerHTML = history.map(song => `
            <div class="history-item">
                <div class="history-song-info">
                    <div class="history-song-title">${this.escapeHtml(song.title)}</div>
                    <div class="history-song-artist">${this.escapeHtml(song.artist)}</div>
                </div>
            </div>
        `).join('');
    }

    play()    {
        if (this.wtSessionVideoId) { this.socket.emit('session-video-play'); return; }
        this.socket.emit('play');
    }
    pause()   {
        if (this.wtSessionVideoId) { this.socket.emit('session-video-pause'); return; }
        this.socket.emit('pause');
    }
    seek(t)   {
        if (this.wtSessionVideoId) { this.socket.emit('session-video-seek', { time: t }); return; }
        this.socket.emit('seek', { time: t });
    }
    nextSong(){ this.socket.emit('next-song'); }

    addToQueue(songId) {
        if (!this.socket || !this.isConnected) { this.showToast('Not connected to room', 'error'); return; }
        this.socket.emit('add-to-queue', { songId });
    }

    removeFromQueue(songId) {
        this.socket.emit('remove-from-queue', { songId });
    }

    /* ── Library panel ── */
    async loadMusicLibrary() {
        try {
            const res = await fetch('/api/library');
            const data = await res.json();
            if (data.success) {
                this.musicLibrary = data.songs;
                this.renderLibraryPanel();
            }
        } catch (e) { console.error('Error loading library:', e); }
    }

    renderLibraryPanel(filtered = null) {
        // Always look up fresh — element may have been hidden (display:none) at init time
        const list = document.getElementById('library-panel-list');
        if (!list) return;

        // Build set of song IDs already in queue or currently playing
        const queuedIds = new Set();
        if (this.roomData) {
            if (this.roomData.currentSong) {
                queuedIds.add(this.roomData.currentSong.originalSongId || this.roomData.currentSong.id);
            }
            (this.roomData.queue || []).forEach(q => {
                queuedIds.add(q.originalSongId || q.id);
            });
        }

        let songs = filtered !== null ? filtered : this.musicLibrary;
        // Hide songs already queued (unless a search term is active — user may want to see them)
        if (filtered === null) {
            songs = songs.filter(s => !queuedIds.has(s.id));
        }

        if (songs.length === 0) {
            list.innerHTML = `
                <div class="lp-empty">
                    <div class="empty-icon">🎵</div>
                    <p>${filtered !== null ? 'No songs match' : (this.musicLibrary.length === 0 ? 'No songs yet — upload some!' : 'All songs are in the queue!')}</p>
                </div>`;
            return;
        }

        list.innerHTML = songs.map(song => `
            <div class="lp-song-row" data-song-id="${song.id}">
                <div class="lp-song-info">
                    <div class="lp-song-title">${this.escapeHtml(song.title)}</div>
                    <div class="lp-song-meta">
                        <span class="lp-artist">${this.escapeHtml(song.artist)}</span>
                        <span class="lp-duration">${this.formatDuration(song.duration)}</span>
                        ${song.mediaType === 'video' ? '<span class="media-type-pill video">video</span>' : ''}
                    </div>
                </div>
                <button class="lp-add-btn" data-song-id="${song.id}" aria-label="Add to queue">
                    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 13H13v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>
                </button>
            </div>
        `).join('');
    }

    filterLibraryPanel(term) {
        if (!term.trim()) { this.renderLibraryPanel(); return; }
        const t = term.toLowerCase();
        this.renderLibraryPanel(this.musicLibrary.filter(s =>
            s.title.toLowerCase().includes(t) ||
            s.artist.toLowerCase().includes(t) ||
            (s.album || '').toLowerCase().includes(t)
        ));
    }

    /* ── Upload from room ── */
    toggleUploadZone() {
        const hidden = this.roomUploadZone.classList.contains('hidden');
        this.roomUploadZone.classList.toggle('hidden', !hidden);
        this.roomUploadBtn.textContent = hidden ? '✕ Cancel' : '⬆ Upload';
    }

    async uploadFiles(files) {
        if (!files.length) return;
        this.roomUploadZone.classList.remove('hidden');
        this.roomUploadArea.style.display = 'none';
        this.roomUploadProgress.classList.remove('hidden');
        this.roomUploadBtn.textContent = 'Uploading…';

        let uploaded = 0;
        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv|avi)$/i.test(file.name);
            this.roomProgressText.textContent = `${isVideo ? '🎬 ' : ''}Uploading ${file.name}… (0% - 0.0 MB / ${(file.size / 1024 / 1024).toFixed(1)} MB) (${i + 1}/${files.length})`;
            try {
                await this.uploadSingleFile(file, (adjPct, loaded, total) => {
                    this.roomProgressFill.style.width = `${((uploaded + adjPct / 100) / files.length) * 100}%`;
                    const loadedMB = (loaded / (1024 * 1024)).toFixed(1);
                    const totalMB = (total / (1024 * 1024)).toFixed(1);
                    this.roomProgressText.textContent = `${isVideo ? '🎬 ' : ''}Uploading ${file.name}… ${Math.round(adjPct * 2)}% (${loadedMB} MB / ${totalMB} MB) (${i + 1}/${files.length})`;
                }, i, files.length, uploaded);
                uploaded++;
            } catch (e) {
                this.showToast(`Failed: ${file.name} — ${e.message}`, 'error');
            }
        }

        setTimeout(() => {
            this.roomUploadProgress.classList.add('hidden');
            this.roomUploadArea.style.display = '';
            this.roomProgressFill.style.width = '0%';
            this.roomFileInput.value = '';
            this.roomUploadZone.classList.add('hidden');
            this.roomUploadBtn.textContent = '⬆ Upload';
        }, 800);
    }

    uploadSingleFile(file, onProgress, index, totalFiles, uploadedCount) {
        const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv|avi)$/i.test(file.name);
        return new Promise((resolve, reject) => {
            const fd = new FormData();
            fd.append('audio', file);
            const xhr = new XMLHttpRequest();
            xhr.upload.addEventListener('progress', e => {
                if (e.lengthComputable) {
                    const pct = (e.loaded / e.total) * 100;
                    const adjPct = isVideo ? pct / 2 : pct; // videos take transcription phase
                    onProgress(adjPct, e.loaded, e.total);
                }
            });
            xhr.addEventListener('load', () => {
                const r = JSON.parse(xhr.responseText);
                if (xhr.status === 409) {
                    this.showToast(`Skipped: ${r.message}`, 'warning');
                    resolve(null);
                } else if (xhr.status === 200 && r.success) {
                    if (r.isAsync) {
                        this.pollUploadStatus(r.jobId, resolve, reject, index, totalFiles, uploadedCount);
                    } else {
                        resolve(r.song);
                    }
                } else {
                    reject(new Error(r.message || `HTTP ${xhr.status}`));
                }
            });
            xhr.addEventListener('error', () => reject(new Error('Network error')));
            xhr.open('POST', '/api/upload');
            xhr.send(fd);
        });
    }

    pollUploadStatus(jobId, resolve, reject, index, totalFiles, uploadedCount) {
        const interval = setInterval(async () => {
            try {
                const res = await fetch(`/api/upload/status/${jobId}`);
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                
                if (data.success) {
                    if (data.status === 'transcoding') {
                        this.roomProgressText.textContent = `🎬 Converting to HLS… (${data.progress}%) (${index + 1}/${totalFiles})`;
                        const currentProgress = 50 + (data.progress / 2);
                        this.roomProgressFill.style.width = `${((uploadedCount + currentProgress / 100) / totalFiles) * 100}%`;
                    } else if (data.status === 'uploading') {
                        this.roomProgressText.textContent = `📤 Uploading segments to Cloudinary… (${index + 1}/${totalFiles})`;
                    } else if (data.status === 'completed') {
                        clearInterval(interval);
                        resolve(data.song);
                    } else if (data.status === 'failed') {
                        clearInterval(interval);
                        reject(new Error(data.error || 'Conversion failed'));
                    }
                } else {
                    clearInterval(interval);
                    reject(new Error(data.message || 'Status check failed'));
                }
            } catch (err) {
                clearInterval(interval);
                reject(err);
            }
        }, 1500);
    }

    /* ── Watch Together ─────────────────────────────────────── */

    toggleWatchTogether() {
        if (!this.wtZone) return;
        const open = !this.wtZone.classList.contains('hidden');
        if (open) {
            // Close — but only if no active session
            if (this.wtSessionVideoId) {
                this.showToast('End the session first before closing', 'info');
                return;
            }
            this.wtZone.classList.add('hidden');
            this.wtToggleBtn.classList.remove('wt-active');
        } else {
            // Also close music upload zone if open
            if (this.roomUploadZone && !this.roomUploadZone.classList.contains('hidden')) {
                this.roomUploadZone.classList.add('hidden');
                if (this.roomUploadBtn) this.roomUploadBtn.textContent = '⬆ Upload';
            }
            this.wtZone.classList.remove('hidden');
            this.wtToggleBtn.classList.add('wt-active');
            // Decide which sub-state to show
            if (this.wtSessionVideoId) {
                this._wtShowState(this.wtMode === 'host' ? 'loaded' : 'guest');
            } else {
                this._wtShowState('idle');
            }
        }
    }

    // Show one of three sub-states: 'idle' | 'loaded' | 'guest'
    _wtShowState(state) {
        if (this.wtIdle)         this.wtIdle.classList.toggle('hidden', state !== 'idle');
        if (this.wtLoaded)       this.wtLoaded.classList.toggle('hidden', state !== 'loaded');
        if (this.wtGuestWaiting) this.wtGuestWaiting.classList.toggle('hidden', state !== 'guest');
    }

    _wtStripExtension(filename) {
        // Only real video extensions: YouTube titles can contain dots ("Ep. 1")
        return filename.replace(/\.(mp4|m4v|webm|mov|mkv|avi)$/i, '');
    }

    _wtFormatDuration(s) {
        if (!s) return '';
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        const sec = Math.floor(s % 60);
        if (h > 0) return `${h}h ${m}m`;
        return `${m}m ${sec}s`;
    }

    _wtUpdateLoadedPanel(filename, duration) {
        if (this.wtFilename) this.wtFilename.textContent = filename;
        if (this.wtMeta) {
            const sizeMB = ''; // size not sent back, omit
            const dur = this._wtFormatDuration(duration);
            this.wtMeta.textContent = this.wtLive ? 'Live stream' : dur ? `Duration: ${dur}` : 'Session active';
        }
        this._wtUpdateViewerCount();
        this._wtShowState('loaded');
    }

    _wtUpdateViewerCount() {
        if (!this.wtViewerCount || !this.roomData) return;
        const n = this.roomData.userCount || (this.roomData.users ? this.roomData.users.length : 2);
        this.wtViewerCount.textContent = `${n} watching`;
    }

    async uploadSessionVideo(file) {
        if (!file) return;

        // Warn for MKV
        const isMkv = /\.mkv$/i.test(file.name);
        if (this.wtFormatWarn) {
            this.wtFormatWarn.style.display = isMkv ? 'block' : 'none';
        }

        // Show progress UI
        if (this.wtUploadArea) this.wtUploadArea.style.display = 'none';
        if (this.wtUploadProgress) this.wtUploadProgress.classList.remove('hidden');
        if (this.wtProgressText) this.wtProgressText.textContent =
            `Uploading ${file.name}… (0% — 0.0 MB / ${(file.size / 1024 / 1024).toFixed(1)} MB)`;

        const fd = new FormData();
        fd.append('roomCode', this.roomCode);
        fd.append('userId', this.userId);
        fd.append('video', file);

        try {
            const videoId = await new Promise((resolve, reject) => {
                const xhr = new XMLHttpRequest();
                xhr.upload.addEventListener('progress', e => {
                    if (!e.lengthComputable) return;
                    const pct = (e.loaded / e.total) * 100;
                    if (this.wtProgressFill) this.wtProgressFill.style.width = `${pct}%`;
                    const loadedMB = (e.loaded / 1024 / 1024).toFixed(1);
                    const totalMB  = (e.total  / 1024 / 1024).toFixed(1);
                    if (this.wtProgressText)
                        this.wtProgressText.textContent = `Uploading ${file.name}… ${Math.round(pct)}% (${loadedMB} MB / ${totalMB} MB)`;
                });
                xhr.addEventListener('load', () => {
                    let r;
                    try { r = JSON.parse(xhr.responseText); } catch { return reject(new Error('Bad response')); }
                    if (xhr.status === 200 && r.success) resolve(r.video.id);
                    else reject(new Error(r.message || `HTTP ${xhr.status}`));
                });
                xhr.addEventListener('error', () => reject(new Error('Network error')));
                xhr.open('POST', '/api/session-upload');
                xhr.send(fd);
            });

            // Upload done — now broadcast to the room
            this.wtSessionVideoId = videoId;
            this.wtMode = 'host';
            this.socket.emit('session-video-load', {
                videoId,
                filename: file.name,
                duration: 0 // server probes it; client gets it back via session-video-loaded
            });

            // The 'session-video-loaded' event will come back to us too (server broadcasts to ALL)
            // and _wtUpdateLoadedPanel will be called from there.
            // Show loaded panel immediately so host doesn't see a blank state
            this._wtUpdateLoadedPanel(file.name, 0);
            this.showToast('🎬 Watch Together session started!', 'success');

        } catch (err) {
            this.showToast(`Upload failed: ${err.message}`, 'error');
        } finally {
            // Reset progress UI
            if (this.wtUploadArea) this.wtUploadArea.style.display = '';
            if (this.wtUploadProgress) this.wtUploadProgress.classList.add('hidden');
            if (this.wtProgressFill) this.wtProgressFill.style.width = '0%';
            if (this.wtFileInput) this.wtFileInput.value = '';
        }
    }

    async endWatchSession() {
        if (!this.wtSessionVideoId) return;
        // Anyone in the room may end it, so a new one can start
        const wasLink = !!this.wtKind;
        this.wtSessionVideoId = null;
        this.wtMode = 'none';

        // Tell everyone session is done. The server deletes an uploaded file
        // itself, whoever in the room ends the session.
        this.socket.emit('session-video-end');

        // Reset player
        this._wtTeardownEmbed();
        this.audioPlayer.reset();
        this.stage.exit();
        this.subtitles.reset();

        // Reset WT UI back to idle
        this._wtShowState('idle');
        if (this.wtFormatWarn) this.wtFormatWarn.style.display = 'none';
        this.showToast(wasLink ? 'Watch Together session ended'
                                  : 'Watch Together session ended — file deleted', 'success');
    }

    /* ── Watch Together with a link ─────────────────────────── */
    async startLinkSession() {
        const url = (this.wtYtInput && this.wtYtInput.value || '').trim();
        if (this.wtSessionVideoId) { this.showToast('End the current session first', 'info'); return; }
        const link = WatchLinks.parse(url);
        if (!link.ok) { this._wtLinkNote(link.message); return; }

        const btn = this.wtYtBtn;
        if (btn) { btn.disabled = true; btn.textContent = 'Checking…'; }
        this._wtLinkNote('');
        try {
            // Files and streams: try it here first, so the room never gets a
            // link that shows a black screen
            const found = link.url ? await this._wtTryLink(link) : {};
            if (this.wtSessionVideoId) return; // someone else started one meanwhile

            // We become the session's host. Set this before asking: the server
            // announces the session to the room before it answers us.
            this.wtMode = 'host';
            const res = await new Promise(resolve => {
                const timer = setTimeout(resolve, 15000);
                this.socket.emit('session-link-load', { url, ...found }, r => { clearTimeout(timer); resolve(r); });
            });
            if (!res || !res.ok) {
                if (!this.wtSessionVideoId) this.wtMode = 'none';
                throw new Error((res && res.message) || 'No answer from the server. Try again');
            }
            if (this.wtYtInput) this.wtYtInput.value = '';
            this.showToast('▶ Watch Together started!', 'success');
        } catch (e) {
            this._wtLinkNote(e.message);
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Watch'; }
        }
    }

    _wtLinkNote(text) {
        const el = document.getElementById('wt-link-note');
        if (el) { el.textContent = text; el.classList.toggle('hidden', !text); }
    }

    // Load just the start of a link out of sight. Resolves with
    // { kind, duration, live }, or rejects with the reason it can't play.
    async _wtTryLink(link) {
        if (link.kind === 'hls') return this._wtTryStream(link.url);
        try { return await this._wtTryFile(link.url); }
        catch (e) {
            if (link.sure || e.final) throw e;
            // Some streams don't say so in their address
            try { return await this._wtTryStream(link.url); } catch { throw e; }
        }
    }

    _wtTryFile(url) {
        return new Promise((resolve, reject) => {
            const v = document.createElement('video');
            v.preload = 'metadata';
            v.muted = true;
            const end = (fn, value) => { clearTimeout(timer); v.onloadedmetadata = v.onerror = null; v.removeAttribute('src'); v.load(); fn(value); };
            const fail = (message, final) => end(reject, Object.assign(new Error(message), { final }));
            const timer = setTimeout(() => fail('That link took too long to answer. Try again, or use another link', true), 20000);
            v.onloadedmetadata = () => {
                if (!v.videoWidth) return fail("This browser can't show that video's picture format. An MP4 (H.264) works everywhere", true);
                const live = !isFinite(v.duration);
                end(resolve, { kind: 'file', live, duration: live ? 0 : v.duration });
            };
            v.onerror = () => fail("That link doesn't open a video directly, has expired, or its site blocks other sites. Links ending in .mp4, .webm or .m3u8 work best");
            v.src = url;
        });
    }

    _wtTryStream(url) {
        return new Promise((resolve, reject) => {
            const blocked = 'That stream is offline, has expired, or its site blocks other sites from playing it';
            if (typeof Hls === 'undefined' || !Hls.isSupported()) { // iPhones that play streams natively
                return this._wtTryFile(url).then(r => resolve({ ...r, kind: 'hls' }), () => reject(new Error(blocked)));
            }
            const hls = new Hls({ enableWorker: false });
            const end = (fn, value) => { clearTimeout(timer); hls.destroy(); fn(value); };
            const timer = setTimeout(() => end(reject, new Error('That stream took too long to answer. Try again, or use another link')), 20000);
            hls.on(Hls.Events.MANIFEST_PARSED, () => { hls.startLevel = 0; });
            hls.on(Hls.Events.LEVEL_LOADED, (e, d) => end(resolve, {
                kind: 'hls', live: !!d.details.live, duration: d.details.live ? 0 : d.details.totalduration
            }));
            hls.on(Hls.Events.ERROR, (e, d) => { if (d.fatal) end(reject, new Error(blocked)); });
            hls.loadSource(url);
            hls.attachMedia(document.createElement('video'));
        });
    }

    // ── Keeping viewers together smoothly ──
    // Where the room's video should be right now
    _wtTargetTime() {
        const r = this._wtRef;
        if (!r) return null;
        if (!r.isPlaying) return r.currentTime;
        const lag = Math.max(0, Math.min((this.audioPlayer.serverNow() - r.timestamp) / 1000, 15));
        let t = r.currentTime + lag;
        const d = this.audioPlayer.media && this.audioPlayer.media.duration;
        if (d > 0) t = Math.min(t, d);
        return t;
    }

    // Gaps bigger than this are fixed by jumping; smaller ones by speed.
    // (A jump costs a stall of its own, longer on YouTube.)
    _wtHardGap(media) { return media === this.yt ? 2.5 : 2.0; }

    _wtSetRate(media, r) {
        if (media && media.playbackRate !== r) { try { media.playbackRate = r; } catch {} }
    }

    // Jump to the room's position. A jump makes the video buffer, so aim a
    // little ahead by how long this device's last jumps took to get going.
    _wtJump(media, target) {
        const isYT = media === this.yt;
        const lead = media.paused ? 0 : (this._wtSeekLag ?? (isYT ? 0.5 : 0.25));
        this._wtSetRate(media, 1);
        this.audioPlayer.setTimeSafely(media, target + lead);
        this._wtJumpAt = Date.now();
        this._wtJumpLearned = false;
        this._wtSteadySince = 0;
    }

    // Runs every second during a session
    _wtDriftTick() {
        const media = this.audioPlayer.media;
        const r = this._wtRef;
        if (!this.wtSessionVideoId || !media || !r || this.wtLive) return;
        const isYT = media === this.yt;
        // Paused, buffering or showing an ad: nothing to correct
        if (!r.isPlaying || media.paused || media.readyState < 3 || (isYT && media.inAd)) {
            this._wtSetRate(media, 1);
            this._wtSteadySince = 0;
            return;
        }
        const now = Date.now();
        if (!this._wtSteadySince) this._wtSteadySince = now;
        if (now - this._wtSteadySince < 1500) return; // just started playing: let it settle

        const target = this._wtTargetTime();
        const drift = media.currentTime - target; // + ahead of the room, - behind
        const abs = Math.abs(drift);

        // First steady look after a jump: learn how far off it landed
        if (this._wtJumpAt && !this._wtJumpLearned && now - this._wtJumpAt < 15000) {
            this._wtJumpLearned = true;
            const base = this._wtSeekLag ?? (isYT ? 0.5 : 0.25);
            this._wtSeekLag = Math.max(0, Math.min(3, base - drift));
        }

        // Far off (a long stall): jump, but never twice within 10 s
        if (abs > this._wtHardGap(media)) {
            if (now - (this._wtJumpAt || 0) >= 10000) this._wtJump(media, target);
            return;
        }
        // Close enough: normal speed
        if (abs < 0.1 || (abs < 0.3 && media.playbackRate === 1)) {
            this._wtSetRate(media, 1);
            return;
        }
        // Small gap: play slightly faster or slower until it closes.
        // (Checked a tick later: a YouTube player that only offers 0.25 steps
        // ignores small changes, and then rare jumps are the fallback.)
        if (isYT && media.playbackRate !== 1 && !media.supportsFineRate) this._wtNoFineRate = true;
        if (isYT && this._wtNoFineRate) {
            this._wtSetRate(media, 1);
            if (abs > 1 && now - (this._wtJumpAt || 0) >= 10000) this._wtJump(media, target);
            return;
        }
        const rate = drift < 0 ? (abs > 1 ? 1.1 : 1.05) : (abs > 1 ? 0.9 : 0.95);
        this._wtSetRate(media, rate);
    }

    // Show a YouTube or Vimeo video in place of the music/video player
    _wtLoadEmbed({ videoId, filename, kind, embedId, hash }) {
        const ap = this.audioPlayer;
        this._wtTeardownEmbed();
        ap.reset(); // stops music or an earlier video
        this._wtNoFineRate = false;
        if (!this.yt || this.yt.kind !== kind) {
            const Player = kind === 'vimeo' ? VimeoMedia : YouTubeMedia;
            const yt = this.yt = new Player(this.ytHost, {
                onUserAction: (type, t) => this._wtOnEmbedAction(type, t)
            });
            yt.addEventListener('error', e => {
                const code = e && e.code;
                const msg = (code === 101 || code === 150)
                    ? "This video's owner doesn't allow it to be played on other sites"
                    : code === 100 ? 'This video was removed or is private'
                    : 'This video could not be played';
                this.showToast(msg, 'error');
            });
            // The session starter tells the server how long the video is
            yt.addEventListener('durationchange', () => {
                if (this.wtMode !== 'host' || !this.wtSessionVideoId || this.yt !== yt) return;
                this.socket.emit('session-video-duration', { duration: yt.contentDuration });
                this._wtUpdateLoadedPanel(this._wtYtTitle || 'Video', yt.contentDuration);
            });
        }
        this._wtYtTitle = filename;

        // Drive the site's player through the same code as a <video>
        ap.media = this.yt;
        ap.isSessionVideo = true;
        ap.loadedSongId = videoId;
        ap.currentMediaType = 'embed';

        document.getElementById('no-song-display')?.classList.add('hidden');
        document.getElementById('song-display')?.classList.add('hidden');
        document.getElementById('audio-player')?.classList.add('hidden');
        if (this.ytDisplay) this.ytDisplay.classList.remove('hidden');

        this.yt.loadVideo(embedId, { hash }).catch(err => this.showToast(err.message, 'error'));
    }

    _wtTeardownEmbed() {
        if (!this.yt) return;
        this.yt.destroy();
        this.yt.embedId = null;
        if (this.ytDisplay) this.ytDisplay.classList.add('hidden');
        if (this.audioPlayer.media === this.yt) this.audioPlayer.media = this.audioPlayer.audioEl;
    }

    // Someone used the site's own controls: share it with the room
    _wtOnEmbedAction(type, time) {
        if (!this.wtSessionVideoId) return;
        if (type === 'play') {
            this.play();
            if (this.wtMode === 'guest' && this.wtJoinBtn) this.wtJoinBtn.style.display = 'none';
        }
        if (type === 'pause') this.pause();
        if (type === 'seek') this.seek(time);
    }

    /* ── Guest: user taps "Join & Sync" — unlocks autoplay then syncs ── */
    async _wtGuestJoin() {
        if (this.wtJoinBtn) {
            this.wtJoinBtn.textContent = 'Syncing…';
            this.wtJoinBtn.disabled = true;
        }

        const ap = this.audioPlayer;
        const media = ap.media;

        // Ask server for the live current time.
        // The response comes back as session-playback-state which seeks + plays.
        // We also attempt to play right here while we're still inside the user-gesture
        // call stack — this is the only moment the browser allows autoplay.
        this.socket.emit('sync-request');

        try {
            await media.play();
        } catch {
            // Autoplay still blocked — session-playback-state will retry when it arrives.
            // Re-enable button so guest can try again.
            if (this.wtJoinBtn) {
                this.wtJoinBtn.textContent = '▶ Tap to Watch';
                this.wtJoinBtn.disabled = false;
            }
            return;
        }

        // Playback started — hide the button
        if (this.wtJoinBtn) this.wtJoinBtn.style.display = 'none';
        this.showToast('Synced! Enjoy 🍿', 'success');
    }

    /* ── Share modal ── */
    showShareModal() {
        if (this.shareRoomCode) this.shareRoomCode.textContent = this.roomCode;
        if (this.shareRoomUrl) this.shareRoomUrl.textContent = this.shareUrl();
        if (this.shareModal) this.shareModal.classList.remove('hidden');

        // Generate QR code
        const qrEl = document.getElementById('share-qr');
        if (qrEl && window.QRCode) {
            qrEl.innerHTML = '';
            new window.QRCode(qrEl, {
                text: this.shareUrl(),
                width: 140,
                height: 140,
                colorDark: '#ffffff',
                colorLight: '#0d0c18',
                correctLevel: window.QRCode.CorrectLevel.M
            });
        }
    }
    closeShareModal() { if (this.shareModal) this.shareModal.classList.add('hidden'); }

    async copyToClipboard(text, msg) {
        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(text);
            } else {
                const ta = document.createElement('textarea');
                ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px';
                document.body.appendChild(ta); ta.focus(); ta.select();
                document.execCommand('copy'); ta.remove();
            }
            this.showToast(msg, 'success');
        } catch { this.showToast('Failed to copy', 'error'); }
    }

    async shareNative() {
        if (navigator.share) {
            try { await navigator.share({ title: 'Join my MusicJam room!', text: `Room ${this.roomCode}`, url: this.shareUrl() }); }
            catch {}
        }
    }

    handleKeyboardShortcuts(e) {
        if (e.target.tagName.toLowerCase() === 'input') return;
        // Games use Space and other keys as controls while their panel is open
        if (window.gamesHub && window.gamesHub.open) return;
        switch (e.code) {
            case 'Space': e.preventDefault(); this.audioPlayer.handlePlayPause(); break;
            case 'ArrowRight': if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.nextSong(); } break;
        }
    }

    /* ── Utilities ── */
    formatDuration(s) {
        if (!s) return '0:00';
        return `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, '0')}`;
    }

    // Escapes for both element content and quoted attributes
    escapeHtml(text) {
        return String(text ?? '')
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    safeColor(c) {
        return /^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#00f59b';
    }

    showToast(message, type = 'info') {
        const container = document.getElementById('toast-container');
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.innerHTML = `<span>${this.escapeHtml(message)}</span>`;
        container.appendChild(toast);
        setTimeout(() => { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 4000);
    }
}

// Init
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        try {
            window.roomManager = new RoomSocketManager();
        } catch (error) {
            console.error('Failed to init room:', error);
            document.body.innerHTML = `
                <div style="padding:20px;text-align:center;color:#fff;background:#0a0918;min-height:100vh;">
                    <h1>🎵 MusicJam</h1>
                    <p style="color:#ff4444;margin:16px 0;">${error.message}</p>
                    <button onclick="location.reload()" style="padding:10px 20px;background:#00f59b;color:#000;border:none;border-radius:8px;cursor:pointer;font-weight:700;">Retry</button>
                    <a href="/" style="display:block;margin-top:10px;color:#00f59b;">← Home</a>
                </div>`;
        }
    }, 100);
});
