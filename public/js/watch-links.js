// ── Which kind of video a pasted link is ───────────────────────────
// Shared by the page (window.WatchLinks) and the server (require), so both
// always agree. parse() returns one of
//   { ok: true, kind: 'youtube' | 'vimeo', id, hash? }
//   { ok: true, kind: 'file' | 'hls', url, title, sure }   sure = the address says so
//   { ok: false, message }                                 why it can't be played
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.WatchLinks = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    const YT_ID = /^[A-Za-z0-9_-]{11}$/;
    const no = message => ({ ok: false, message });

    // Sites that play only inside their own page or app
    const CLOSED = [
        [/(^|\.)(netflix|primevideo|hotstar|jiohotstar|disneyplus|hulu|max|hbomax|sonyliv|zee5|crunchyroll)\.com$/, 'That service copy-protects its videos, so they only play in its own app'],
        [/(^|\.)tv\.apple\.com$/, 'That service copy-protects its videos, so they only play in its own app'],
        [/(^|\.)(instagram|facebook|tiktok|twitter|x)\.com$|(^|\.)fb\.watch$/, "That site doesn't let other sites keep its videos in sync. Download the video and upload it here instead"],
        [/(^|\.)(dailymotion\.com|dai\.ly)$/, 'Dailymotion only lets partner sites play its videos'],
        [/(^|\.)(drive|docs)\.google\.com$/, "Google Drive doesn't let other sites play its videos reliably. Download the video and upload it here, or use a Dropbox link"]
    ];

    function youTubeId(url, host) {
        if (host === 'youtu.be') return url.pathname.split('/')[1];
        if (url.pathname === '/watch') return url.searchParams.get('v');
        const m = url.pathname.match(/^\/(shorts|embed|live|v)\/([^/?#]+)/);
        return m && m[2];
    }

    function titleOf(url) {
        let name = url.pathname.split('/').filter(Boolean).pop() || '';
        try { name = decodeURIComponent(name); } catch { /* keep it as written */ }
        const bare = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_+]+/g, ' ').trim();
        // Streams are usually all called index.m3u8 or similar
        if (!bare || /^(index|master|playlist|manifest|chunklist.*|video|download)$/i.test(bare)) return `Video from ${url.hostname}`;
        return bare.slice(0, 200);
    }

    function parse(input) {
        const s = typeof input === 'string' ? input.trim() : '';
        if (!s) return no('Paste a video link first');
        if (s.length > 4000) return no('That link is too long');
        if (YT_ID.test(s) && !s.includes('.')) return { ok: true, kind: 'youtube', id: s };

        let url;
        try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/]+:\d+(\/|$)/.test(s) ? s : 'https://' + s); }
        catch { return no("That doesn't look like a link"); }
        if (url.protocol === 'http:') url.protocol = 'https:'; // a secure page can only play secure video
        if (url.protocol !== 'https:') return no('The link has to start with https://');
        const full = url.hostname.toLowerCase();
        const host = full.replace(/^(www|m|music)\./, '');
        // Only addresses everyone can reach: not someone's own computer or home network
        if (url.username || url.password || !/\.[a-z][a-z0-9-]*$/.test(full) || /\.(local|localhost|internal|lan|home|arpa)$/.test(full)) {
            return no("That link only works on one computer or network, so others can't open it");
        }

        if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
            const id = youTubeId(url, host);
            return id && YT_ID.test(id) ? { ok: true, kind: 'youtube', id } : no("That YouTube link isn't a video. Open the video and copy its link");
        }
        if (host === 'vimeo.com' || host === 'player.vimeo.com') {
            const m = url.pathname.match(/(?:^|\/)(\d{5,12})(?:\/([0-9a-f]{6,20}))?\/?$/);
            if (!m) return no("That Vimeo link isn't a video. Open the video and copy its link");
            const hash = m[2] || url.searchParams.get('h') || '';
            return { ok: true, kind: 'vimeo', id: m[1], hash: /^[0-9a-f]{6,20}$/.test(hash) ? hash : '' };
        }
        for (const [re, why] of CLOSED) if (re.test(full)) return no(why);

        const title = titleOf(url);
        if (host === 'dropbox.com') {
            if (!/^\/(s|scl\/fi)\//.test(url.pathname)) return no('Use the share link of one video file, not a Dropbox folder');
            url.searchParams.delete('dl');
            url.searchParams.set('raw', '1'); // the file itself instead of the preview page
            return { ok: true, kind: 'file', url: url.href, title, sure: true };
        }
        if (/\.m3u8$/i.test(url.pathname)) return { ok: true, kind: 'hls', url: url.href, title, sure: true };
        if (/\.mpd$/i.test(url.pathname)) return no("This stream type (.mpd) isn't supported. Look for an .m3u8 or .mp4 link");
        return { ok: true, kind: 'file', url: url.href, title, sure: /\.(mp4|m4v|webm|mov|mkv|ogv)$/i.test(url.pathname) };
    }

    return { parse };
});
