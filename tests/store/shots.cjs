/*
 * Chrome ウェブストア用の画像を生成する
 *   1) Android 端末相当（Pixel 7）で実際の UbiUp の画面を撮影
 *   2) 1280x800 のスクリーンショット、440x280 / 1400x560 のプロモ画像に合成
 *
 *   実行: NODE_PATH=$(npm root -g) node tests/store/shots.cjs   → store/ に出力
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const LANG = process.argv.includes('--lang=en') ? 'en' : 'ja';
const RAW = path.join(ROOT, 'tests/store/raw', LANG);
const OUT = LANG === 'en' ? path.join(ROOT, 'store/en') : path.join(ROOT, 'store');
const LOCALE = LANG === 'en' ? 'en-US' : 'ja-JP';
fs.mkdirSync(RAW, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const MOCK = read('tests/e2e/mock-chrome.js');
const CORE = read('src/shared/i18n.js') + '\n' + read('src/shared/core.js');
const CONTENT = read('src/content/content.js');
const U = require(path.join(ROOT, 'src/shared/core.js'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 架空のブログ記事（デモ用）
const ARTICLE = `<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>海辺の町を歩く週末</title>
<style>
  body { margin: 0; font-family: "Noto Sans CJK JP", sans-serif; color: #222; background: #fff; font-size: 15px; line-height: 1.6; }
  header { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid #eee; }
  header .logo { width: 28px; height: 28px; border-radius: 8px; background: linear-gradient(135deg,#5aa9e6,#3a6fd8); }
  header b { font-size: 16px; }
  .hero { height: 170px; background: linear-gradient(180deg,#9fd3f7 0%,#cfeaf9 55%,#f3e2b8 56%,#e9cf93 100%); position: relative; }
  .hero::after { content: ""; position: absolute; left: 60%; top: 30px; width: 46px; height: 46px; border-radius: 50%; background: #fff4c4; box-shadow: 0 0 30px #fff4c4; }
  main { padding: 6px 16px 40px; }
  h1 { font-size: 22px; line-height: 1.4; margin: 14px 0 6px; }
  .meta { color: #888; font-size: 12px; }
  a { color: #1a5fc7; }
  .related { margin-top: 18px; border-top: 1px solid #eee; padding-top: 8px; }
  .related a { display: block; padding: 12px 0; border-bottom: 1px solid #f2f2f2; text-decoration: none; font-weight: 600; }
</style></head><body>
<header><span class="logo"></span><b>まちあるき手帖</b></header>
<div class="hero"></div>
<main>
<h1>海辺の町を歩く週末 ― 坂道と路地の小さな旅</h1>
<div class="meta">2026年11月7日 ・ 読了 5 分</div>
<p>駅を出ると、潮の香りがふわりと届く。今回は<a href="https://example.com/map">散策マップ</a>を片手に、坂の多い旧市街をゆっくり歩いてみた。</p>
<p>石畳の路地を抜けると、古い喫茶店や小さな書店が並ぶ。<a href="https://example.com/cafe">港の見える喫茶店</a>では、窓際の席で手書きのメニューを眺めながら休憩した。</p>
<p>夕方には灯台まで足をのばした。海に沈む夕日を見ながら、次はどの町を歩こうかと考える。</p>
<div class="related">
  <a href="https://example.com/a1">山あいの温泉街で過ごす一日</a>
  <a href="https://example.com/a2">朝市を巡る、港町の朝ごはん</a>
  <a href="https://example.com/a3">路面電車で行く、レトロな商店街</a>
  <a href="https://example.com/a4">島の灯台と、静かな入り江</a>
</div>
</main></body></html>`;

const ARTICLE_EN = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>A weekend by the sea</title>
<style>
  body { margin: 0; font-family: "Noto Sans", "DejaVu Sans", sans-serif; color: #222; background: #fff; font-size: 15px; line-height: 1.6; }
  header { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid #eee; }
  header .logo { width: 28px; height: 28px; border-radius: 8px; background: linear-gradient(135deg,#5aa9e6,#3a6fd8); }
  header b { font-size: 16px; }
  .hero { height: 170px; background: linear-gradient(180deg,#9fd3f7 0%,#cfeaf9 55%,#f3e2b8 56%,#e9cf93 100%); position: relative; }
  .hero::after { content: ""; position: absolute; left: 60%; top: 30px; width: 46px; height: 46px; border-radius: 50%; background: #fff4c4; box-shadow: 0 0 30px #fff4c4; }
  main { padding: 6px 16px 40px; }
  h1 { font-size: 22px; line-height: 1.35; margin: 14px 0 6px; }
  .meta { color: #888; font-size: 12px; }
  a { color: #1a5fc7; }
  .related { margin-top: 18px; border-top: 1px solid #eee; padding-top: 8px; }
  .related a { display: block; padding: 12px 0; border-bottom: 1px solid #f2f2f2; text-decoration: none; font-weight: 600; }
</style></head><body>
<header><span class="logo"></span><b>Town Walks Journal</b></header>
<div class="hero"></div>
<main>
<h1>A Weekend by the Sea: Hills, Alleys and Small Discoveries</h1>
<div class="meta">November 7, 2026 · 5 min read</div>
<p>Stepping out of the station, the smell of the sea drifts in. With a <a href="https://example.com/map">walking map</a> in hand, I wandered slowly through the hilly old town.</p>
<p>Past the cobbled lanes are old cafés and tiny bookshops. At a <a href="https://example.com/cafe">café overlooking the harbor</a>, I rested by the window with a handwritten menu.</p>
<p>In the evening I walked out to the lighthouse and watched the sun sink into the sea.</p>
<div class="related">
  <a href="https://example.com/a1">A day in a mountain hot-spring town</a>
  <a href="https://example.com/a2">Breakfast at a harbor morning market</a>
  <a href="https://example.com/a3">By tram to a retro shopping street</a>
  <a href="https://example.com/a4">An island lighthouse and a quiet cove</a>
</div>
</main></body></html>`;

function withLang(s) {
  s.uiLang = LANG;
  return s;
}

function line(pts, n = 10) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    for (let k = 1; k <= n; k++) out.push([pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * k) / n, pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * k) / n]);
  }
  return out;
}

async function phonePage(browser, settings) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: LOCALE });
  await ctx.route('https://machiaruki.example/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: LANG === 'en' ? ARTICLE_EN : ARTICLE }));
  const page = await ctx.newPage();
  await page.addInitScript((s) => { window.__UBIUP_INIT = s; }, withLang(settings || U.clone(U.DEFAULTS)));
  await page.addInitScript(MOCK);
  await page.addInitScript(CORE);
  await page.addInitScript(CONTENT);
  await page.goto('https://machiaruki.example/walk');
  await page.waitForFunction(() => document.readyState === 'complete');
  await sleep(400);
  const cdp = await ctx.newCDPSession(page);
  return { ctx, page, cdp };
}

async function drawAndShoot(page, cdp, pts, hold, file) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1] }] });
  if (hold) await sleep(hold);
  for (const [x, y] of pts.slice(1)) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await sleep(14);
  }
  await sleep(120);
  await page.screenshot({ path: file });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(300);
}

async function capture(browser) {
  // 1. 長押し → ↓ でリンクをバックグラウンドで開く
  {
    const s = U.clone(U.DEFAULTS);
    const { ctx, page, cdp } = await phonePage(browser, s);
    const b = await page.locator('.related a').nth(1).boundingBox();
    const x = b.x + 120;
    const y = b.y + b.height / 2;
    await drawAndShoot(page, cdp, line([[x, y], [x, y + 170]]), 450, path.join(RAW, 'link.png'));
    await ctx.close();
  }
  // 2. なぞるだけ ← で戻る
  {
    const { ctx, page, cdp } = await phonePage(browser, U.clone(U.DEFAULTS));
    await page.evaluate(() => window.scrollTo(0, 120));
    await sleep(200);
    await drawAndShoot(page, cdp, line([[340, 520], [90, 540]]), 0, path.join(RAW, 'back.png'));
    await ctx.close();
  }
  // 3. 長押し ↓ → でタブを閉じる
  {
    const { ctx, page, cdp } = await phonePage(browser, U.clone(U.DEFAULTS));
    await page.evaluate(() => window.scrollTo(0, 60));
    await sleep(200);
    await drawAndShoot(page, cdp, line([[130, 330], [130, 520], [320, 520]]), 450, path.join(RAW, 'close.png'));
    await ctx.close();
  }
  // 4. フォント変更 前 / 後
  {
    const { ctx, page } = await phonePage(browser, U.clone(U.DEFAULTS));
    await page.screenshot({ path: path.join(RAW, 'font-before.png') });
    await ctx.close();
    const s = U.clone(U.DEFAULTS);
    s.font.enabled = true;
    s.font.preset = 'serif';
    if (LANG === 'en') s.font.preset = 'custom', s.font.family = '"DejaVu Serif", serif';
    s.font.scale = 115;
    s.font.lineHeight = 1.9;
    s.font.letterSpacing = 3;
    const r = await phonePage(browser, s);
    await sleep(400);
    await r.page.screenshot({ path: path.join(RAW, 'font-after.png') });
    await r.ctx.close();
  }
  // 4b. 配色: ページに配色を適用 / 設定画面で VS Code のテーマを検索
  {
    const s = U.clone(U.DEFAULTS);
    s.color.enabled = true;
    s.color.theme = 'dark';
    const r = await phonePage(browser, s);
    await sleep(500);
    await r.page.screenshot({ path: path.join(RAW, 'colors-page.png') });
    await r.ctx.close();

    const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: LOCALE });
    const icon = fs.readFileSync(path.join(ROOT, 'icons/icon128.png'));
    // 架空のテーマ（デモ用）
    const demo = [
      ['harbor', 'midnight-harbor', 'Midnight Harbor', LANG === 'en' ? 'A calm dark theme with deep blue tones' : '深い青の落ち着いたダークテーマ', 812345, 4.8, 3],
      ['paperworks', 'washi-paper', 'Washi Paper', LANG === 'en' ? 'Soft light theme inspired by Japanese paper' : '和紙のようにやわらかいライトテーマ', 254300, 4.9, 2],
      ['forest-ui', 'moss', 'Moss Garden', LANG === 'en' ? 'Green and earthy, easy on the eyes' : '目にやさしい緑のテーマ', 96120, 4.6, 4],
      ['iconsmith', 'file-glyphs', 'File Glyphs', LANG === 'en' ? 'File icon theme' : 'ファイルアイコンのテーマ', 1520000, 4.5, 0]
    ];
    const cors = { 'Access-Control-Allow-Origin': '*' };
    await ctx.route('https://open-vsx.org/api/-/search**', (r) => r.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify({ offset: 0, totalSize: 2143, extensions: demo.map(([ns, n, dn, d, dc, ar]) => ({ namespace: ns, name: n, version: '1.0.0', displayName: dn, description: d, downloadCount: dc, averageRating: ar, files: { download: `https://open-vsx.org/api/${ns}/${n}/1.0.0/file/x.vsix`, icon: `https://open-vsx.org/api/${ns}/${n}/1.0.0/file/icon.png` } })) }) }));
    await ctx.route(/open-vsx\.org\/api\/[^-].*\/file\/package\.json/, (r) => { const e = demo.find((x) => r.request().url().includes('/' + x[1] + '/')); r.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify({ contributes: e && e[6] ? { themes: Array(e[6]).fill({}) } : { iconThemes: [{}] } }) }); });
    await ctx.route(/open-vsx\.org\/api\/.*\/file\/icon\.png/, (r) => r.fulfill({ headers: cors, contentType: 'image/png', body: icon }));
    const page = await ctx.newPage();
    await page.addInitScript((l) => { window.__UBIUP_INIT = { version: 2, uiLang: l, color: { enabled: true, theme: 'dark' } }; }, LANG);
    await page.addInitScript(MOCK);
    await page.goto('file://' + path.join(ROOT, 'src/options/options.html'));
    await page.waitForSelector('.binding');
    await page.addStyleTag({ content: '.toast{display:none!important}' });
    await page.click('.tab[data-tab="color"]');
    await page.click('#vsx-go');
    await page.waitForSelector('#vsx-list li');
    await sleep(800);
    await page.evaluate(() => {
      const card = document.querySelector('#vsx-list').closest('.card');
      window.scrollTo(0, card.getBoundingClientRect().top + window.scrollY - 70);
    });
    await sleep(300);
    await page.screenshot({ path: path.join(RAW, 'colors-search.png') });
    await ctx.close();
  }
  // 5. 設定画面・ポップアップ
  {
    const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: LOCALE });
    await ctx.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/css', body: '' }));
    const page = await ctx.newPage();
    await page.addInitScript(() => { window.__UBIUP_INIT = null; });
    await page.addInitScript((l) => { window.__UBIUP_INIT = { version: 2, uiLang: l }; }, LANG);
    await page.addInitScript(MOCK.replace("getManifest: () => ({ version: '0.1.0' })", "getManifest: () => ({ version: '1.0.0' })"));
    await page.goto('file://' + path.join(ROOT, 'src/options/options.html'));
    await page.waitForSelector('.binding');
    await page.addStyleTag({ content: '.toast{display:none!important}' });
    await page.screenshot({ path: path.join(RAW, 'options-list.png') });
    // 登録ダイアログ: 長押し ↓ にリンクをバックグラウンドで開く
    await page.click('#add-binding');
    const cdp = await ctx.newCDPSession(page);
    const pad = await page.locator('#rec-pad').boundingBox();
    const cx = pad.x + pad.width / 2;
    const cy = pad.y + 40;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
    await sleep(650);
    for (const [x, y] of line([[cx, cy], [cx, cy + 140]]).slice(1)) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
      await sleep(10);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(100);
    await page.selectOption('#rec-action', 'link_bgtab');
    await sleep(100);
    await page.screenshot({ path: path.join(RAW, 'options-recorder.png') });
    await page.keyboard.press('Escape');
    await sleep(100);
    await page.click('.tab[data-tab="trigger"]');
    await sleep(100);
    await page.screenshot({ path: path.join(RAW, 'options-trigger.png') });
    await page.click('.tab[data-tab="font"]');
    await page.check('[data-path="font.enabled"]', { force: true });
    await page.selectOption('#font-preset', LANG === 'en' ? 'custom' : 'serif');
    await sleep(300);
    await page.screenshot({ path: path.join(RAW, 'options-font.png') });

    const pop = await ctx.newPage();
    await pop.addInitScript((l) => { window.__TAB_URL = 'https://machiaruki.example/walk'; window.__UBIUP_INIT = { version: 2, uiLang: l }; }, LANG);
    await pop.addInitScript(MOCK);
    await pop.goto('file://' + path.join(ROOT, 'src/popup/popup.html'));
    await pop.waitForSelector('#site');
    await pop.click('#s-font', { force: true });
    await sleep(200);
    await pop.screenshot({ path: path.join(RAW, 'popup.png') });
    await ctx.close();
  }
}

// ---------------------------------------------------------------- 合成
const ICON = 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'icons/icon128.png')).toString('base64');
const img = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(RAW, f)).toString('base64');

const BASE_CSS = `
  * { box-sizing: border-box; margin: 0; }
  body { width: 1280px; height: 800px; overflow: hidden; font-family: "Noto Sans CJK JP", sans-serif;
         background: radial-gradient(circle at 15% 20%, #fff7f0 0, #ffe9d9 45%, #ffd9bd 100%); color: #1f2430; }
  .wrap { display: flex; height: 100%; align-items: center; padding: 0 50px 0 64px; gap: 36px; }
  .copy { flex: 0 0 450px; }
  .brand { display: flex; align-items: center; gap: 12px; font-weight: 800; font-size: 26px; color: #1f2430; margin-bottom: 34px; }
  .brand img { width: 48px; height: 48px; }
  h1 { font-size: 42px; line-height: 1.32; font-weight: 800; letter-spacing: .01em; white-space: nowrap; }
  h1 em { font-style: normal; color: #e85d00; }
  p { margin-top: 22px; font-size: 20px; line-height: 1.75; color: #4a4f5c; white-space: nowrap; }
  .phones { flex: 1; display: flex; justify-content: center; align-items: center; gap: 26px; }
  .phone { width: 326px; height: 640px; border-radius: 40px; background: #15171c; padding: 11px;
           box-shadow: 0 30px 60px rgba(120,60,10,.25), 0 6px 14px rgba(0,0,0,.18); }
  .phone img { width: 100%; height: 100%; border-radius: 32px; object-fit: cover; object-position: top; display: block; }
  .pw.small { transform: translateY(26px); }
  .pw { position: relative; }
  .label { position: absolute; left: 50%; top: -14px; transform: translateX(-50%); z-index: 2; background: #1f2430; color: #fff;
           font-weight: 700; font-size: 17px; padding: 4px 16px; border-radius: 999px; white-space: nowrap; }
`;

function shot(title, body, phones) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body>
  <div class="wrap">
    <div class="copy"><div class="brand"><img src="${ICON}">UbiUp</div><h1>${title}</h1><p>${body}</p></div>
    <div class="phones">${phones.map((p, i) => `<div class="pw${i ? ' small' : ''}">${p.label ? `<div class="label">${p.label}</div>` : ''}<div class="phone"><img src="${img(p.f)}"></div></div>`).join('')}</div>
  </div></body></html>`;
}

async function compose(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const C = LANG === 'en' ? {
    s1: ['Control your browser<br>with a <em>simple swipe</em>', 'Swipe across the page, or hold and draw.<br>Go back, close tabs and scroll<br>without hunting for buttons.'],
    s2: ['Open links in the<br>background, <em>no menu</em>', 'Draw ↓ on a link to open it<br>in a background tab, or ↑ for<br>a new tab. No waiting for the<br>long-press menu.'],
    s3: ['Assign gestures<br><em>your way</em>', 'Just draw to register a gesture.<br>Include "Hold", and give links<br>their own actions.'],
    s4: ['Switch to a font<br>that\'s <em>easy to read</em>', 'Change typeface, text size,<br>line height and spacing.<br>Import your own font files, too.'],
    s5: ['<em>Fine-tune</em> it<br>to fit how you browse', 'Adjust hold time, drawing delay,<br>start feedback (show / vibrate / none)<br>and per-site settings.'],
    s6: ['Recolor any page<br><em>your way</em>', 'Set background, text and link colors.<br>Search VS Code color themes<br>and import them in one tap.'],
    before: 'Before', after: 'After', dark: 'Dark scheme', search: 'VS Code themes',
    tile: 'Swipe to control<br>your mobile browser',
    marquee: 'Swipe to control your mobile browser.<br>Customize fonts and page colors, too.'
  } : {
    s1: ['指で<em>なぞるだけ</em>で<br>ブラウザを操作', 'ページを横になぞる、長押しして描く。<br>戻る・タブを閉じる・スクロールなどが<br>ボタンを探さずにできます。'],
    s2: ['リンクを<em>メニューなし</em>で<br>バックグラウンドへ', 'リンクの上で ↓ を描けば<br>バックグラウンドのタブで、↑ なら<br>新しいタブで開きます。<br>長押しメニューを待つ必要はありません。'],
    s3: ['ジェスチャーは<br><em>自由に割り当て</em>', '指で描いて登録するだけ。<br>「長押し」も組み込めて、リンクの上と<br>それ以外で別の機能にできます。'],
    s4: ['読みやすい<em>フォント</em>に<br>切り替え', '書体・文字サイズ・行間・字間を変更。<br>手持ちのフォントファイルも取り込めます。<br>サイトごとにオン・オフできます。'],
    s5: ['使い方に合わせて<br><em>細かく調整</em>', '長押しの時間や描き始めの猶予、<br>開始の通知（表示・振動・なし）、<br>サイト別の設定まで調整できます。'],
    s6: ['ページの<em>配色</em>も<br>思いのままに', '背景・文字・リンクなどの色を<br>好みの配色に。VS Code の色テーマも<br>検索して、そのまま取り込めます。'],
    before: '変更前', after: '変更後', dark: 'ダーク配色', search: 'VS Code のテーマ',
    tile: '指でなぞって、<br>スマホのブラウザを操作',
    marquee: '指でなぞって、スマホのブラウザを操作。<br>フォントや配色も自由にカスタマイズ。'
  };
  const screens = [
    ['01-gesture', shot(C.s1[0], C.s1[1], [{ f: 'back.png' }, { f: 'close.png' }])],
    ['02-link', shot(C.s2[0], C.s2[1], [{ f: 'link.png' }])],
    ['03-colors', shot(C.s6[0], C.s6[1], [{ f: 'colors-page.png', label: C.dark }, { f: 'colors-search.png', label: C.search }])],
    ['04-font', shot(C.s4[0], C.s4[1], [{ f: 'font-before.png', label: C.before }, { f: 'font-after.png', label: C.after }])],
    ['05-custom', shot(C.s3[0], C.s3[1], [{ f: 'options-list.png' }, { f: 'options-recorder.png' }])]
  ];
  for (const [name, html] of screens) {
    await page.setContent(html);
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(OUT, `screenshot-${name}.png`) });
  }

  // 小プロモタイル 440x280
  await page.setViewportSize({ width: 440, height: 280 });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    * { margin: 0; box-sizing: border-box; }
    body { width: 440px; height: 280px; overflow: hidden; font-family: "Noto Sans CJK JP", sans-serif;
           background: linear-gradient(135deg, #ff8a2a 0%, #e85d00 100%); color: #fff; display: flex; align-items: center; padding: 0 34px; gap: 22px; }
    img { width: 96px; height: 96px; filter: drop-shadow(0 6px 12px rgba(0,0,0,.2)); }
    h1 { font-size: 46px; font-weight: 800; letter-spacing: .01em; }
    p { font-size: 19px; font-weight: 700; margin-top: 6px; line-height: 1.45; opacity: .95; }
  </style></head><body><img src="${ICON}"><div><h1>UbiUp</h1><p>${C.tile}</p></div></body></html>`);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, 'promo-small-440x280.png') });

  // マーキー 1400x560
  await page.setViewportSize({ width: 1400, height: 560 });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    * { margin: 0; box-sizing: border-box; }
    body { width: 1400px; height: 560px; overflow: hidden; font-family: "Noto Sans CJK JP", sans-serif;
           background: linear-gradient(120deg, #ff8a2a 0%, #e85d00 60%, #c94c00 100%); color: #fff; display: flex; align-items: center; padding: 0 90px; gap: 60px; }
    .t { flex: 1; } .t img { width: 88px; height: 88px; }
    h1 { font-size: 64px; font-weight: 800; margin-top: 18px; }
    p { font-size: 28px; font-weight: 700; margin-top: 14px; line-height: 1.5; }
    .phone { width: 250px; height: 491px; border-radius: 34px; background: #15171c; padding: 9px; box-shadow: 0 24px 48px rgba(0,0,0,.3); margin-top: 150px; }
    .phone img { width: 100%; height: 100%; object-fit: cover; object-position: top; border-radius: 26px; }
  </style></head><body><div class="t"><img src="${ICON}"><h1>UbiUp</h1><p>${C.marquee}</p></div>
  <div class="phone"><img src="${img('link.png')}"></div><div class="phone"><img src="${img('colors-page.png')}"></div></body></html>`);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, 'promo-marquee-1400x560.png') });
  await page.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' });
  try {
    if (!process.argv.includes('--compose-only')) await capture(browser);
    await compose(browser);
  } finally {
    await browser.close();
  }
  console.log(fs.readdirSync(OUT).join('\n'));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
