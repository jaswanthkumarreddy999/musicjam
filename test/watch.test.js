const test = require('node:test');
const assert = require('node:assert');
const { parse } = require('../public/js/watch-links');
const Subs = require('../public/js/subtitle-parser');

test('recognises every supported kind of link', () => {
    const id = 'dQw4w9WgXcQ';
    for (const l of [id, `https://www.youtube.com/watch?v=${id}&t=4`, `youtu.be/${id}?si=x`, `https://m.youtube.com/shorts/${id}`, `https://www.youtube.com/live/${id}`]) {
        assert.deepStrictEqual(parse(l), { ok: true, kind: 'youtube', id }, l);
    }
    assert.deepStrictEqual(parse('https://vimeo.com/76979871'), { ok: true, kind: 'vimeo', id: '76979871', hash: '' });
    assert.strictEqual(parse('https://vimeo.com/channels/staffpicks/76979871').id, '76979871');
    assert.strictEqual(parse('https://vimeo.com/76979871/ab12cd34ef').hash, 'ab12cd34ef');
    assert.strictEqual(parse('https://player.vimeo.com/video/76979871?h=ab12cd34ef').hash, 'ab12cd34ef');
    const f = parse('http://cdn.example.com/films/My_Film%20One.mp4?token=1');
    assert.deepStrictEqual([f.kind, f.title, f.url.startsWith('https://'), f.sure], ['file', 'My Film One', true, true]);
    const h = parse('https://cdn.example.com/a/index.m3u8');
    assert.deepStrictEqual([h.kind, h.title], ['hls', 'Video from cdn.example.com']);
    assert.strictEqual(parse('https://example.com/watch/123').sure, false);
});

test('a Dropbox share link becomes a link to the file itself', () => {
    const d = parse('https://www.dropbox.com/scl/fi/abc/Trip.mp4?rlkey=k&dl=0');
    assert.strictEqual(d.url, 'https://www.dropbox.com/scl/fi/abc/Trip.mp4?rlkey=k&raw=1');
    assert.strictEqual(parse('https://www.dropbox.com/scl/fo/abc/folder').ok, false);
});

test('explains links that cannot be played, and refuses private addresses', () => {
    for (const l of ['', 'hello', 'javascript:alert(1)', 'ftp://a.com/x.mp4', 'https://www.netflix.com/watch/1', 'https://drive.google.com/file/d/1/view',
        'https://www.instagram.com/reel/1', 'https://www.dailymotion.com/video/x1', 'https://localhost/x.mp4', 'https://192.168.1.4/x.mp4', 'https://[::1]/x.mp4',
        'http://router.local/x.mp4', 'https://user:pw@example.com/x.mp4', 'https://www.youtube.com/@someone', 'https://vimeo.com/features', null, {}]) {
        const r = parse(l);
        assert.ok(!r.ok && r.message, String(l));
    }
});

test('reads .srt, .vtt and .ass', () => {
    assert.deepStrictEqual(Subs.parse('\uFEFF1\r\n00:00:01,500 --> 00:00:03,000\r\n<i>Hi</i> there\r\nyou\r\n\r\n2\r\n01:00:00,000 --> 01:00:01,000\r\nBye'),
        [[1.5, 3, 'Hi there\nyou'], [3600, 3601, 'Bye']]);
    assert.deepStrictEqual(Subs.parse('WEBVTT\n\nNOTE x\n\nintro\n00:01.000 --> 00:02.000 align:start\nA &amp; B'), [[1, 2, 'A & B']]);
    const ass = '[Script Info]\nTitle: x\n[Events]\nFormat: Layer, Start, End, Style, Text\nDialogue: 0,0:00:05.00,0:00:06.50,D,{\\i1}Well, yes\\Nno\nDialogue: 1,0:00:05.00,0:00:06.50,D,Well, yes\\Nno\nDialogue: 0,0:00:01.00,0:00:02.00,D,{\\p1}m 0 0 l 1 1';
    assert.deepStrictEqual(Subs.parse(ass), [[5, 6.5, 'Well, yes\nno']]);
    assert.deepStrictEqual(Subs.parse('just words'), []);
});

test('drops broken cues, and finds the words for a moment', () => {
    const cues = Subs.clean([[4, 6, 'b'], [1, 5, 'a'], [9, 2, 'back'], ['1', 2, 'x'], [1, 2, ''], null, [0, Infinity, 'z']]);
    assert.deepStrictEqual(cues, [[1, 5, 'a'], [4, 6, 'b']]);
    assert.deepStrictEqual([0, 1, 4.5, 5.5, 6].map(t => Subs.textAt(cues, t)), ['', 'a', 'a\nb', 'b', '']);
    assert.deepStrictEqual(Subs.clean('nope'), []);
});

test('reads files that are not UTF-8', () => {
    assert.strictEqual(Subs.decode(Buffer.from([0x63, 0x61, 0x66, 0xE9])), 'café');
    assert.strictEqual(Subs.decode(Buffer.from('తెలుగు')), 'తెలుగు');
});
