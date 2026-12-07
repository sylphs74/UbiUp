'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const U = require('../src/shared/core.js');

const line = (x0, y0, x1, y1, n = 20) =>
  Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);

test('単純な4方向', () => {
  assert.strictEqual(U.recognizePoints(line(200, 200, 50, 200)), 'L');
  assert.strictEqual(U.recognizePoints(line(50, 200, 200, 200)), 'R');
  assert.strictEqual(U.recognizePoints(line(100, 300, 100, 100)), 'U');
  assert.strictEqual(U.recognizePoints(line(100, 100, 100, 300)), 'D');
});

test('複合ストローク（↓→）', () => {
  const pts = [...line(100, 100, 100, 250), ...line(100, 250, 260, 250)];
  assert.strictEqual(U.recognizePoints(pts), 'DR');
});

test('手ぶれ程度の斜め成分は無視', () => {
  const pts = line(100, 100, 260, 120, 40);
  assert.strictEqual(U.recognizePoints(pts), 'R');
});

test('最短距離未満は認識しない', () => {
  assert.strictEqual(U.recognizePoints(line(100, 100, 115, 100), { minStroke: 30 }), '');
});

test('ズームアウト時は画面 px に換算する', () => {
  // CSS px で 50 動いても scale 0.4 なら画面上は 20px → 未満
  assert.strictEqual(U.recognizePoints(line(100, 100, 150, 100), { minStroke: 30, scale: 0.4 }), '');
  assert.strictEqual(U.recognizePoints(line(100, 100, 200, 100), { minStroke: 30, scale: 0.4 }), 'R');
});

test('最大ストローク数を超えたら無効', () => {
  const pts = [];
  let x = 100;
  for (let i = 0; i < 10; i++) {
    pts.push(...line(x, 100, x, 200), ...line(x, 200, x + 60, 200), ...line(x + 60, 200, x + 60, 100));
    x += 60;
  }
  assert.strictEqual(U.recognizePoints(pts, { maxStrokes: 4 }), '');
});

test('設定の正規化：欠損補完と不正値の除去', () => {
  const s = U.normalizeSettings({
    gesture: { minStroke: 40 },
    bindings: [{ g: 'L', action: 'back' }, { g: 'X', action: 'back' }, { g: 'R', action: 'nope' }],
    font: { scale: 120 }
  });
  assert.strictEqual(s.gesture.minStroke, 40);
  assert.strictEqual(s.gesture.longpressMs, U.DEFAULTS.gesture.longpressMs);
  assert.deepStrictEqual(s.bindings, [{ g: 'L', action: 'back', param: '', open: 'current' }]);
  assert.strictEqual(s.font.scale, 120);
  assert.strictEqual(s.font.preset, U.DEFAULTS.font.preset);
  assert.deepStrictEqual(s.sites, {});
});

test('既定の割り当てに重複がない', () => {
  const gs = U.DEFAULTS.bindings.map((b) => b.g + ':' + U.scopeOf(b));
  assert.strictEqual(new Set(gs).size, gs.length);
  for (const b of U.DEFAULTS.bindings) assert.ok(U.ACTION_MAP[b.action], b.action);
});

test('URL テンプレート展開', () => {
  const ctx = { url: 'https://ex.com/a?b=1', title: 'タイトル', selection: '猫 犬', host: 'ex.com' };
  assert.strictEqual(
    U.expandTemplate('https://s.example/?q=%s&u=%u&h=%h&p=100%%', ctx),
    'https://s.example/?q=%E7%8C%AB%20%E7%8A%AC&u=https%3A%2F%2Fex.com%2Fa%3Fb%3D1&h=ex.com&p=100%'
  );
});

test('危険な URL を拒否', () => {
  assert.ok(U.isSafeUrl('https://example.com'));
  assert.ok(!U.isSafeUrl('javascript:alert(1)'));
  assert.ok(!U.isSafeUrl('data:text/html,hi'));
  assert.ok(!U.isSafeUrl('not a url'));
});

test('フォント指定の解決', () => {
  assert.match(U.fontFamilyOf({ preset: 'serif' }), /serif$/);
  assert.strictEqual(U.fontFamilyOf({ preset: 'custom', family: ' "Foo", sans-serif ' }), '"Foo", sans-serif');
  assert.strictEqual(U.webFontOf({ preset: 'gf_bizudp', loadWebFont: true }), 'BIZ UDPGothic');
  assert.strictEqual(U.webFontOf({ preset: 'gf_bizudp', loadWebFont: false }), '');
  assert.strictEqual(U.webFontOf({ preset: 'custom', family: '"Kosugi Maru", sans-serif', loadWebFont: true }), 'Kosugi Maru');
  assert.strictEqual(U.webFontOf({ preset: 'custom', family: 'sans-serif', loadWebFont: true }), '');
});

const fs = require('fs');
const FONT_SAMPLES = [
  ['/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 'ttf', /DejaVu Sans Mono/],
  ['/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc', 'ttc', /Noto|源/]
];
for (const [file, fmt, re] of FONT_SAMPLES) {
  test(`ユーザーフォント: 形式判定と名前の読み取り (${file.split('/').pop()})`, { skip: !fs.existsSync(file) && '端末にフォントなし' }, () => {
    const bytes = new Uint8Array(fs.readFileSync(file));
    assert.strictEqual(U.sniffFontFormat(bytes), fmt);
    assert.match(U.readFontName(bytes), re);
  });
}

test('ユーザーフォント: 形式判定（WOFF/WOFF2/不正）', () => {
  const b = (s) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));
  assert.strictEqual(U.sniffFontFormat(b('wOF2xxxx')), 'woff2');
  assert.strictEqual(U.sniffFontFormat(b('wOFFxxxx')), 'woff');
  assert.strictEqual(U.sniffFontFormat(b('OTTOxxxx')), 'otf');
  assert.strictEqual(U.sniffFontFormat(b('<html>')), '');
  assert.strictEqual(U.readFontName(b('garbage')), '');
});

test('ユーザーフォント: 設定の解決と不整合の補正', () => {
  const s = U.normalizeSettings({ font: { preset: 'user:abc123', userFonts: [{ id: 'abc123', name: '私の字', format: 'ttf', size: 10 }] } });
  assert.strictEqual(U.fontFamilyOf(s.font), '"UbiUp User abc123", sans-serif');
  assert.strictEqual(U.webFontOf(s.font), '');
  // 一覧に無いフォントを指していたら標準に戻す
  const t = U.normalizeSettings({ font: { preset: 'user:gone', userFonts: [] } });
  assert.strictEqual(t.font.preset, 'sans');
  // 不正な id は除外
  const u = U.normalizeSettings({ font: { userFonts: [{ id: '../x' }, { id: 'ok1', name: 'A' }] } });
  assert.deepStrictEqual(u.font.userFonts.map((f) => f.id), ['ok1']);
});

test('長押し: 認識器への追加と連続の抑止', () => {
  const r = new U.Recognizer({ minStroke: 30 });
  r.start(0, 0);
  assert.ok(r.hold());
  assert.ok(!r.hold()); // 連続はしない
  r.move(0, 60);
  r.hold();
  r.move(80, 60);
  assert.strictEqual(r.gesture, 'HDHR');
});

test('長押し: 完全一致を優先し、無ければ長押しを除いた方向で探す', () => {
  const s = U.normalizeSettings({ bindings: [
    { g: 'H', action: 'scroll_top' }, { g: 'HR', action: 'tab_duplicate' }, { g: 'R', action: 'forward' }, { g: 'DR', action: 'tab_close' }
  ] });
  assert.strictEqual(U.findBinding(s, 'H').action, 'scroll_top');
  assert.strictEqual(U.findBinding(s, 'HR').action, 'tab_duplicate');
  assert.strictEqual(U.findBinding(s, 'HDR').action, 'tab_close');
  assert.strictEqual(U.findBinding(s, 'DHR').action, 'tab_close');
  assert.strictEqual(U.findBinding(s, 'HU'), null);
  assert.ok(U.hasHoldStart(s));
  assert.ok(!U.hasHoldStart(U.normalizeSettings({})));
  assert.strictEqual(U.gestureToArrows('DHR'), '↓ 長押し →');
  // "HH" は不正
  assert.strictEqual(U.normalizeSettings({ bindings: [{ g: 'HH', action: 'back' }] }).bindings.length, 0);
});

test('リンク上の割り当て: 同じジェスチャーでも場所で使い分け', () => {
  const s = U.normalizeSettings({});
  assert.strictEqual(U.findBinding(s, 'D').action, 'scroll_bottom');
  assert.strictEqual(U.findBinding(s, 'D', { link: 'https://a' }).action, 'link_bgtab');
  assert.strictEqual(U.findBinding(s, 'HD', { link: 'https://a' }).action, 'link_bgtab');
  assert.strictEqual(U.findBinding(s, 'U', { link: 'https://a' }).action, 'link_newtab');
  // リンク用に割り当てが無いジェスチャーはリンク上でも通常どおり
  assert.strictEqual(U.findBinding(s, 'L', { link: 'https://a' }).action, 'back');
  // 画像用はリンクだけでは使われない
  const t = U.normalizeSettings({ bindings: [{ g: 'R', action: 'image_newtab' }, { g: 'R', action: 'forward' }] });
  assert.strictEqual(U.findBinding(t, 'R', { link: 'https://a' }).action, 'forward');
  assert.strictEqual(U.findBinding(t, 'R', { image: 'https://a/i.png' }).action, 'image_newtab');
});

test('v1 設定からの移行: newTab → open、リンク用の既定を追加', () => {
  const s = U.normalizeSettings({ version: 1, gesture: { menuOnLinks: true }, bindings: [{ g: 'RL', action: 'search_selection', newTab: true }] });
  assert.strictEqual(s.bindings[0].open, 'new');
  assert.ok(s.bindings.some((b) => b.g === 'D' && b.action === 'link_bgtab'));
  assert.strictEqual(s.gesture.menuOnLinks, false);
  assert.strictEqual(s.version, 2);
  // 2 回目以降は重複しない
  const again = U.normalizeSettings(s);
  assert.strictEqual(again.bindings.filter((b) => b.action === 'link_bgtab').length, 1);
});

test('URL テンプレート: リンク', () => {
  assert.strictEqual(U.expandTemplate('x?u=%l&k=%k', { link: 'https://a/b?c', linkText: 'リンク' }), 'x?u=https%3A%2F%2Fa%2Fb%3Fc&k=%E3%83%AA%E3%83%B3%E3%82%AF');
});

// ---------------------------------------------------------------- 配色
test('JSONC（コメント・末尾カンマ）を読める', () => {
  const j = U.parseJsonc('{\n // c\n "a": "x // not comment", /* b */ "b": [1, 2,],\n}');
  assert.deepEqual(j, { a: 'x // not comment', b: [1, 2] });
});

test('VS Code テーマを Web の配色に変換', () => {
  const th = {
    type: 'dark',
    colors: { 'editor.background': '#282A36', 'editor.foreground': '#f8f8f2', 'textLink.foreground': '#8be9fd', 'editor.selectionBackground': '#44475a80' },
    tokenColors: [
      { scope: ['keyword', 'storage.type'], settings: { foreground: '#ff79c6' } },
      { scope: 'string', settings: { foreground: '#f1fa8c' } },
      { scope: 'comment', settings: { foreground: '#6272a4' } }
    ]
  };
  const { type, colors } = U.vscodeThemeToColors(th);
  assert.equal(type, 'dark');
  assert.equal(colors.bg, '#282a36');
  assert.equal(colors.fg, '#f8f8f2');
  assert.equal(colors.link, '#8be9fd');
  assert.equal(colors.visited, '#ff79c6');
  assert.equal(colors.codeFg, '#f1fa8c');
  assert.equal(colors.muted, '#6272a4');
  assert.equal(colors.selBg, '#44475a80'); // 透明度は残す
  for (const k of U.COLOR_KEYS) assert.match(colors[k], /^#[0-9a-f]{6}([0-9a-f]{2})?$/, k);
  assert.ok(U.contrastRatio(colors.buttonFg, colors.buttonBg) >= 3);
});

test('色の少ないテーマも足りない色を補う・明暗を推定', () => {
  const { type, colors } = U.vscodeThemeToColors({ colors: { 'editor.background': '#fdf6e3' } });
  assert.equal(type, 'light');
  assert.ok(U.contrastRatio(colors.fg, colors.bg) >= 7);
  assert.ok(U.contrastRatio(colors.link, colors.bg) >= 3);
});

test('配色の設定を正規化（存在しないテーマは既定に戻す）', () => {
  const s = U.normalizeSettings({ color: { theme: 'nope', themes: [{ id: 'x1', name: 'Mine', colors: { bg: '#fff', fg: '#123' } }, { id: 'dark' }, { id: 'BAD ID' }] }, sites: { 'a.test': { colorTheme: 'gone' } } });
  assert.equal(s.color.theme, 'dark');
  assert.equal(s.color.themes.length, 1);
  assert.equal(s.color.themes[0].type, 'light');
  assert.equal(s.color.themes[0].colors.fg, '#112233');
  assert.equal(s.sites['a.test'].colorTheme, undefined);
});

test('配色の CSS（見出し・リンクは全体より優先）', () => {
  const css = U.buildColorCss(U.colorThemeById(U.normalizeSettings({}), 'dark'), { bgImages: 'remove', dimImages: true });
  assert.match(css, /background-image: none/);
  assert.match(css, /brightness/);
  assert.match(css, /color-scheme: dark/);
});

test('.vsix から色テーマを取り出す（include と表示名の置き換え）', async () => {
  const zlib = require('zlib');
  const V = require(path.join(__dirname, '..', 'src/shared/vsix.js'));
  // 小さな zip を作る（deflate と無圧縮を混ぜる）
  const files = {
    'extension/package.json': JSON.stringify({ contributes: { themes: [{ label: '%t.name%', uiTheme: 'vs-dark', path: './themes/child.json' }] } }),
    'extension/package.nls.json': JSON.stringify({ 't.name': 'Child Theme' }),
    'extension/themes/child.json': '{ // jsonc\n "include": "./base.json", "colors": { "editor.foreground": "#eeeeee" }, }',
    'extension/themes/base.json': JSON.stringify({ colors: { 'editor.background': '#101010', 'editor.foreground': '#999999', 'textLink.foreground': '#55aaff' } })
  };
  const local = [];
  const central = [];
  let off = 0;
  let i = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text);
    const deflate = i++ % 2 === 0;
    const data = deflate ? zlib.deflateRawSync(raw) : raw;
    const nb = Buffer.from(name);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(deflate ? 8 : 0, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nb.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(deflate ? 8 : 0, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    local.push(h, nb, data);
    central.push(c, nb);
    off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(central);
  const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  const zip = new Uint8Array(Buffer.concat([...local, cd, e]));
  assert.ok(V.isZip(zip));
  const list = await V.readVsixThemes(zip, U);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Child Theme');
  assert.equal(list[0].type, 'dark');
  const { colors } = U.vscodeThemeToColors(list[0].theme, { type: list[0].type });
  assert.equal(colors.bg, '#101010'); // include 元から
  assert.equal(colors.fg, '#eeeeee'); // 子が優先
  assert.equal(colors.link, '#55aaff');
});

// ---------------------------------------------------------------- 認識の判定基準（曲がり角・描き終わり）
const recog = (pts, opts) => U.recognizePoints(pts, Object.assign({ minStroke: 30 }, opts));

test('動画の事例: 長押し → ↓ 約 72px → → 約 24px は「長押し↓→」（以前は → が消えて「長押し↓」）', () => {
  const r = new U.Recognizer({ minStroke: 30 });
  r.start(100, 100);
  r.hold();
  for (const [x, y] of [...line(100, 100, 102, 172, 24), ...line(102, 172, 126, 174, 8)]) r.move(x, y, 1);
  r.finish();
  assert.strictEqual(r.gesture, 'HDR');
});

test('区切りが角をまたいでも、曲がった後のストロークを削らない（↓55 → 30）', () => {
  assert.strictEqual(recog([...line(0, 0, 0, 55, 11), ...line(0, 55, 30, 55, 10)]), 'DR');
});

test('曲がった後は minStroke の 6 割で次の方向になる（↓80 → 20 で ↓→、描いている途中でも）', () => {
  assert.strictEqual(recog([...line(0, 0, 0, 80), ...line(0, 80, 20, 80, 6)], { noFinish: true }), 'DR');
});

test('描き終わりは minStroke の半分で拾う（↓80 → 16）', () => {
  const pts = [...line(0, 0, 0, 80), ...line(0, 80, 16, 80, 6)];
  assert.strictEqual(recog(pts, { noFinish: true }), 'D');
  assert.strictEqual(recog(pts), 'DR');
});

test('指を離すときの小さなぶれは拾わない（↓100 → 8）', () => {
  assert.strictEqual(recog([...line(0, 0, 0, 100), ...line(0, 100, 8, 102, 4)]), 'D');
});

test('曲がった後の横線が斜めに下がっていても →（↓ のあと 25° 下がりの →）', () => {
  assert.strictEqual(recog([...line(0, 0, 0, 80), ...line(0, 80, 60, 108, 20)]), 'DR');
});

test('斜めに流れた縦線は ↓ のまま（35° 傾いた ↓）', () => {
  assert.strictEqual(recog(line(0, 0, 70, 100, 40)), 'D');
});

test('角が丸くても ↓→ になる', () => {
  const arc = [];
  for (let i = 0; i <= 12; i++) {
    const t = (Math.PI / 2) * (i / 12);
    arc.push([20 - 20 * Math.cos(t), 80 + 20 * Math.sin(t)]);
  }
  assert.strictEqual(recog([...line(0, 0, 0, 80), ...arc, ...line(20, 100, 60, 100)]), 'DR');
});

test('折り返し（↓ のあと ↑）', () => {
  assert.strictEqual(recog([...line(0, 0, 0, 80), ...line(0, 80, 0, 55, 6)]), 'DU');
});

test('3 ストローク（↑→↓）でも途中のストロークを削らない', () => {
  assert.strictEqual(recog([...line(0, 100, 0, 40), ...line(0, 40, 28, 40, 7), ...line(28, 40, 28, 100)]), 'URD');
});

test('1ストロークを長くしても、曲がった後の基準は 24px・描き終わりは 20px まで（minStroke 80: 長押し → ↓120 → →28）', () => {
  const r = new U.Recognizer({ minStroke: 80 });
  assert.strictEqual(r.turn, 24);
  assert.strictEqual(r.endMin, 20);
  r.start(0, 0);
  r.hold();
  for (const [x, y] of [...line(0, 0, 1, 120, 20), ...line(1, 120, 29, 121, 7)]) r.move(x, y, 1);
  r.finish();
  assert.strictEqual(r.gesture, 'HDR');
  // 最初の方向は minStroke のまま
  assert.strictEqual(recog(line(0, 0, 0, 60), { minStroke: 80 }), '');
});

test('長押しの直後の最初の方向は、曲がり角の短い基準ではなく minStroke で決める（指のずれで誤作動しない）', () => {
  const r = new U.Recognizer({ minStroke: 30 });
  r.start(0, 0);
  r.hold();
  for (const [x, y] of line(0, 0, -21, 0, 7)) r.move(x, y, 1);
  r.finish();
  assert.strictEqual(r.gesture, 'H');
  for (const [x, y] of line(-21, 0, -40, 0, 7)) r.move(x, y, 1);
  assert.strictEqual(r.gesture, 'HL');
});
