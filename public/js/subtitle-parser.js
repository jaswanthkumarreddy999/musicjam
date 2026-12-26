// ── Reads subtitle files: .srt, .vtt and .ass/.ssa ─────────────────
// Shared by the page (window.SubtitleParser) and the server. A cue is
// [start, end, text] in seconds, sorted by start.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.SubtitleParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    const MAX_CUES = 12000, MAX_TEXT = 500, MAX_TOTAL = 700000;

    const seconds = s => {
        const p = s.replace(',', '.').split(':').map(Number);
        return p.reduce((a, b) => a * 60 + b, 0);
    };
    const plain = s => s
        .replace(/\{\\[^}]*\}/g, '').replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
        .split('\n').map(l => l.trim()).filter(Boolean).join('\n');

    function parseAss(text) {
        const cues = [];
        let fields = null, inEvents = false;
        for (const line of text.split('\n')) {
            if (/^\s*\[/.test(line)) { inEvents = /^\s*\[events\]/i.test(line); continue; }
            if (!inEvents) continue;
            const m = /^(Format|Dialogue):\s*(.*)$/i.exec(line);
            if (!m) continue;
            if (/format/i.test(m[1])) { fields = m[2].split(',').map(f => f.trim().toLowerCase()); continue; }
            if (!fields) continue;
            const parts = m[2].split(',');
            const at = name => parts[fields.indexOf(name)] || '';
            const body = parts.slice(fields.length - 1).join(','); // the text may contain commas
            if (/\{[^}]*\\p[1-9]/.test(body)) continue;           // a drawing, not words
            cues.push([seconds(at('start').trim()), seconds(at('end').trim()), plain(body.replace(/\\[Nn]/g, '\n').replace(/\\h/g, ' '))]);
        }
        return cues;
    }

    function parseTimed(text) { // .srt and .vtt
        const cues = [];
        const TIME = /((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})/;
        const lines = text.split('\n');
        for (let i = 0; i < lines.length; i++) {
            const m = TIME.exec(lines[i]);
            if (!m) continue;
            const body = [];
            while (i + 1 < lines.length && lines[i + 1].trim() && !TIME.test(lines[i + 1])) body.push(lines[++i]);
            cues.push([seconds(m[1]), seconds(m[2]), plain(body.join('\n'))]);
        }
        return cues;
    }

    // Keep only usable cues. Also the server's check on what a page sends it.
    function clean(cues) {
        if (!Array.isArray(cues)) return [];
        const out = [], seen = new Set();
        let total = 0;
        const usable = cues.filter(c => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])
            && c[0] >= 0 && c[1] > c[0] && c[1] < 48 * 3600 && typeof c[2] === 'string' && c[2].trim());
        usable.sort((a, b) => a[0] - b[0]);
        for (const [a, b, t] of usable) {
            const cue = [Math.round(a * 1000) / 1000, Math.round(b * 1000) / 1000, t.slice(0, MAX_TEXT)];
            const key = cue.join('|');
            if (seen.has(key)) continue; // .ass files repeat a line once per layer
            seen.add(key);
            total += cue[2].length + 20;
            if (out.length >= MAX_CUES || total > MAX_TOTAL) break;
            out.push(cue);
        }
        return out;
    }

    function parse(text) {
        const t = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
        return clean(/^\s*\[(script info|events)\]/im.test(t) ? parseAss(t) : parseTimed(t));
    }

    // Older subtitle files are often not UTF-8
    function decode(buffer) {
        const b = new Uint8Array(buffer);
        if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b);
        if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b);
        try { return new TextDecoder('utf-8', { fatal: true }).decode(b); }
        catch { return new TextDecoder('windows-1252').decode(b); }
    }

    // The words to show at time t (cues may overlap)
    function textAt(cues, t) {
        let lo = 0, hi = cues.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (cues[mid][0] <= t) lo = mid + 1; else hi = mid; }
        const now = [];
        for (let i = lo - 1; i >= 0 && i >= lo - 40 && now.length < 3; i--) if (cues[i][1] > t) now.unshift(cues[i][2]);
        return now.join('\n');
    }

    return { parse, clean, decode, textAt };
});
