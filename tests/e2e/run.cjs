/*
 * UbiUp E2E テスト
 *   Android 端末相当（Pixel 7 エミュレーション + CDP タッチ入力）で content script を動かし、
 *   長押し / ボタン / パッド / 画面端ジェスチャー、フォント適用を検証する。
 *
 *   実行: NODE_PATH=$(npm root -g) node tests/e2e/run.cjs
 *   環境変数 CHROME_PATH で Chrome の実行ファイルを指定可能。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium, devices } = require('playwright');
const U_ = require(path.resolve(__dirname, '../../src/shared/core.js'));

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, 'tests/e2e/out');
fs.mkdirSync(OUT, { recursive: true });
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const MOCK = read('tests/e2e/mock-chrome.js');
const CORE = read('src/shared/i18n.js') + '\n' + read('src/shared/core.js');
const CONTENT = read('src/content/content.js');

const PARAS = Array.from({ length: 40 }, (_, i) => `<p>段落 ${i + 1}：吾輩は猫である。名前はまだ無い。The quick brown fox.</p>`).join('');
const PAGE = (meta) => `<!doctype html><html><head><meta charset="utf-8">${meta}
<title>UbiUp テストページ</title>
<style>
  body { font-family: Georgia, serif; margin: 16px; }
  .fa { font-family: "FontAwesome"; }
  #rel { font-size: 20px; } #rel span { font-size: .5em; }
  a#link { display:block; padding: 40px 0; background:#eef; font-size: 22px; }
</style></head><body>
<h1>UbiUp テスト</h1>
<a id="link" href="#clicked">リンク（ここで長押し→描画）</a>
<p id="p1">本文テキスト Body text</p>
<div id="rel">親 20px<span id="child">子 .5em</span></div>
<span class="fa fa-home" id="icon">x</span>
<pre id="code">const a = 1;</pre>
<div id="hs" style="overflow-x:auto;white-space:nowrap;width:300px;height:60px;background:#efe"><span style="display:inline-block;width:1400px">横スクロール領域 →→→</span></div>
<div id="car" style="touch-action:pan-y;height:60px;background:#fee">カルーセル（touch-action: pan-y）</div>
${PARAS}
<input id="inp" value="入力欄" style="font-size:20px;width:300px">
<a id="imglink" href="/big.png"><img id="img" src="https://ubiup.test/img.png" width="200" height="80" style="background:#ccd" alt=""></a>
<div id="dyn"></div>
</body></html>`;

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  — ' + JSON.stringify(detail) : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function newPage(browser, { settings, meta = '<meta name="viewport" content="width=device-width, initial-scale=1">', url = 'https://ubiup.test/page' } = {}) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'ja-JP' });
  await ctx.route('https://ubiup.test/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: PAGE(meta) }));
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/css', body: '/* stub */' }));
  const page = await ctx.newPage();
  await page.addInitScript((s) => { window.__UBIUP_INIT = s; }, settings || null);
  await page.addInitScript(MOCK);
  await page.addInitScript(CORE);
  await page.addInitScript(CONTENT);
  await page.goto(url);
  await page.waitForFunction(() => document.readyState === 'complete');
  await sleep(300);
  const cdp = await ctx.newCDPSession(page);
  const touch = {
    async draw(points, { hold = 0, step = 12, keepDown = false, before } = {}) {
      const [x0, y0] = points[0];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
      if (hold) await sleep(hold);
      for (const [x, y] of points.slice(1)) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
        await sleep(step);
      }
      if (before) await before();
      if (!keepDown) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(250);
    }
  };
  return { ctx, page, touch };
}

// 点列ユーティリティ
function path2(...segs) {
  const pts = [];
  for (let i = 0; i < segs.length - 1; i++) {
    const [ax, ay] = segs[i];
    const [bx, by] = segs[i + 1];
    const n = 10;
    for (let k = i === 0 ? 0 : 1; k <= n; k++) pts.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return pts;
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true });
  try {
    // ---------------------------------------------------------------- 長押しジェスチャー
    {
      const { ctx, page, touch } = await newPage(browser);
      await touch.draw(path2([300, 500], [120, 500]), { hold: 420 });
      check('長押し→← で「戻る」', (await page.evaluate(() => window.__calls)).includes('back'));

      await touch.draw(path2([200, 400], [200, 560], [340, 560]), {
        hold: 420,
        before: async () => page.screenshot({ path: path.join(OUT, 'gesture-longpress.png') })
      });
      const sent = await page.evaluate(() => window.__sent);
      check('長押し→↓→ で「タブを閉じる」を background に送信', sent.some((m) => m.type === 'exec' && m.action === 'tab_close'), sent);
      // 実機の動画の事例: 長押し → ↓ 約 72px → → 約 24px（曲がった後が短い）。以前は → が消えて「長押し↓」になっていた
      await page.evaluate(() => { window.__sent.length = 0; window.__calls.length = 0; });
      await touch.draw(path2([150, 300], [151, 372], [175, 373]), { hold: 420, step: 4 });
      const sent2 = await page.evaluate(() => window.__sent);
      check('長押し→↓（72px）→（24px）の短い曲がりでも「タブを閉じる」', sent2.some((m) => m.type === 'exec' && m.action === 'tab_close'), sent2);

      // 長押しせずにスワイプ → 通常スクロール（ジェスチャーにならない）
      await page.evaluate(() => { window.__sent.length = 0; window.__calls.length = 0; window.scrollTo(0, 0); });
      await touch.draw(path2([200, 700], [200, 300]), { hold: 0, step: 16 });
      await sleep(400);
      const st = await page.evaluate(() => ({ y: window.scrollY, sent: window.__sent.length, calls: window.__calls.length }));
      check('素早いスワイプは通常スクロールのまま', st.y > 100 && st.sent === 0 && st.calls === 0, st);

      // リンク上で長押し→描画してもリンクは開かない
      await page.evaluate(() => { window.scrollTo(0, 0); location.hash = ''; window.__calls.length = 0; });
      await sleep(200);
      const box = await page.locator('#link').boundingBox();
      const lx = box.x + box.width / 2;
      const ly = box.y + box.height / 2;
      await touch.draw(path2([lx, ly], [lx - 170, ly]), { hold: 420 });
      await sleep(300);
      const linkState = await page.evaluate(() => ({ hash: location.hash, calls: window.__calls }));
      check('リンク上のジェスチャーでリンクが開かない', linkState.hash === '' && linkState.calls.includes('back'), linkState);

      // 長押しで指を動かさずに離した → 何も実行しない
      await page.evaluate(() => { window.__calls.length = 0; window.__sent.length = 0; });
      await touch.draw([[200, 400], [201, 401]], { hold: 420 });
      const idle = await page.evaluate(() => window.__calls.length + window.__sent.length);
      check('長押しして動かさなければ何も実行しない', idle === 0, idle);
      await ctx.close();
    }

    // ---------------------------------------------------------------- 更新で入れ直したとき
    {
      // 拡張機能を更新すると古い content script は orphan になり、古い判定のまま動き続けていた。
      // 新しい content script を入れ直すと、古い方は後を譲って止まる（別の world 相当: 古い方の参照は見えない）
      const { ctx, page, touch } = await newPage(browser);
      await page.evaluate(({ core, content }) => {
        const old = window.chrome.runtime;
        window.chrome.runtime = Object.assign({}, old, { id: 'ubiupnew' });
        old.id = undefined; // 古い content script から見ると拡張機能と通信できない
        window.__ubiupInstance = undefined; // 別の world なので見えない
        window.__ubiupLoaded = undefined;
        globalThis.__ubiupReinject = true;
        (0, eval)(core);
        (0, eval)(content);
      }, { core: CORE, content: CONTENT });
      await sleep(400);
      const roots = await page.evaluate(() => document.querySelectorAll('ubiup-root').length);
      check('更新で入れ直すと、古い content script の UI が消えて 1 つだけになる', roots === 1, roots);
      await page.evaluate(() => { window.__sent.length = 0; });
      await touch.draw(path2([200, 400], [200, 520], [300, 520]), { hold: 420 });
      await sleep(200);
      const sentR = await page.evaluate(() => window.__sent.filter((m) => m.type === 'exec'));
      check('入れ直した後のジェスチャーは 1 回だけ実行される（古い方は動かない）', sentR.length === 1 && sentR[0].action === 'tab_close', sentR);

      // 入れ直さなかったタブ: 古い content script は拡張機能と通信できないと分かったら止まる
      const p2 = await newPage(browser);
      await p2.page.evaluate(() => { window.chrome.runtime.id = undefined; window.__sent.length = 0; });
      await p2.touch.draw(path2([200, 400], [200, 520], [300, 520]), { hold: 420 });
      await sleep(200);
      const st2 = await p2.page.evaluate(() => ({ sent: window.__sent.length, roots: document.querySelectorAll('ubiup-root').length }));
      check('拡張機能と通信できなくなった content script はジェスチャーを止める', st2.sent === 0 && st2.roots === 0, st2);
      await p2.ctx.close();
      await ctx.close();
    }

    // ---------------------------------------------------------------- 長押しをジェスチャーに含める
    {
      const U = require(path.join(ROOT, 'src/shared/core.js'));
      const s = U.clone(U.DEFAULTS);
      s.bindings.push({ g: 'H', action: 'scroll_top' }, { g: 'HR', action: 'tab_duplicate' }, { g: 'DHR', action: 'reload_nocache' });
      const { ctx, page, touch } = await newPage(browser, { settings: s });
      const cdp = await ctx.newCDPSession(page);

      // 長押しだけ（動かさずに離す）
      await page.evaluate(() => window.scrollTo(0, 1500));
      await sleep(200);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 500 }] });
      await sleep(380);
      await page.screenshot({ path: path.join(OUT, 'gesture-hold.png') });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(900);
      const y = await page.evaluate(() => window.scrollY);
      check('長押しだけ（すぐ離す）で「ページ先頭へ」', y < 50, y);

      // 長押しを続けてブラウザの長押し（contextmenu）が来たとき
      await page.evaluate(() => window.scrollTo(0, 0));
      await sleep(300);
      const pos = await page.evaluate(() => {
        const p = document.getElementById('p1');
        const r = document.createRange();
        r.setStart(p.firstChild, 1);
        r.setEnd(p.firstChild, 2);
        const g = r.getBoundingClientRect();
        const pr = p.getBoundingClientRect();
        return { tx: g.left + g.width / 2, ty: g.top + g.height / 2, bx: pr.right - 20, by: pr.top + pr.height / 2 };
      });
      async function holdAndMenu(x, yy) {
        await page.evaluate(() => { window.__calls.length = 0; window.__sent.length = 0; window.scrollTo(0, 0); });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: yy }] });
        await sleep(420);
        const r = await page.evaluate(([px, py]) => {
          const us = getComputedStyle(document.documentElement).webkitUserSelect;
          const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: px, clientY: py });
          document.elementFromPoint(px, py).dispatchEvent(ev);
          return { prevented: ev.defaultPrevented, userSelect: us };
        }, [x, yy]);
        await sleep(100);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(700);
        r.y = await page.evaluate(() => window.scrollY);
        return r;
      }
      // 猶予（既定 1.5 秒）: ブラウザの長押しが来てもジェスチャーを続け、1.2 秒後に描き始めても動く
      await page.evaluate(() => { window.__calls.length = 0; window.scrollTo(0, 0); });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pos.tx, y: pos.ty }] });
      await sleep(450);
      const winPrevented = await page.evaluate(([px, py]) => {
        const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: px, clientY: py });
        document.elementFromPoint(px, py).dispatchEvent(ev);
        return ev.defaultPrevented;
      }, [pos.tx, pos.ty]);
      await sleep(800);
      for (const [x, yy] of path2([pos.tx + 150, pos.ty], [pos.tx - 20, pos.ty]).map(([x, yy], i) => [pos.tx - i * 15, yy])) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: yy }] });
        await sleep(12);
      }
      await sleep(1000); // 猶予を過ぎても描いている間は続く
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(300);
      const late = await page.evaluate(() => window.__calls);
      check('長押し後 1.2 秒経ってから描いてもジェスチャーになる（猶予 1.5 秒）', winPrevented === true && late.includes('back'), { winPrevented, late });

      // 猶予を過ぎても動かさない（文字の上）→ 単語を選択
      await page.evaluate(() => { window.__calls.length = 0; getSelection().removeAllRanges(); });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pos.tx, y: pos.ty }] });
      await sleep(450);
      await page.evaluate(([px, py]) => {
        document.elementFromPoint(px, py).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: px, clientY: py }));
      }, [pos.tx, pos.ty]);
      await sleep(1500);
      const selText = await page.evaluate(() => String(getSelection()));
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(300);
      const after = await page.evaluate(() => window.__calls.length + window.__sent.length);
      check('猶予を過ぎて押し続けると指の位置の単語を選択', selText.trim().length > 0 && after === 0, selText);
      await page.evaluate(() => getSelection().removeAllRanges());

      // 以降は猶予 0（ブラウザの長押しで判定）の挙動
      s.gesture.drawWindowMs = 0;
      await page.evaluate((st) => window.__setSettings(st), s);
      await sleep(100);
      await page.evaluate(() => window.scrollTo(0, 300));
      const onText = await holdAndMenu(pos.tx, pos.ty);
      check('猶予 0: 文字の上で押し続けると標準の文字選択（UbiUp は取り消し）', onText.prevented === false && onText.userSelect !== 'none', onText);
      const onBlank = await holdAndMenu(pos.bx, pos.by);
      check('余白で押し続けると UbiUp（長押しメニューを抑止）', onBlank.prevented === true, onBlank);

      // 常にジェスチャー
      await page.evaluate((st) => window.__setSettings(Object.assign({}, st, { gesture: Object.assign({}, st.gesture, { holdPriority: 'ubiup' }) })), s);
      await sleep(100);
      const ub = await holdAndMenu(pos.tx, pos.ty);
      check('「常にジェスチャー」では文字の上でも UbiUp', ub.prevented === true, ub);

      // 文字選択モード → 次の長押しは標準の文字選択
      await page.evaluate(() => window.__ubiupDebug.runBinding({ action: 'text_select' }));
      const sm = await holdAndMenu(pos.tx, pos.ty);
      const armed = await page.evaluate(() => window.__calls.length + window.__sent.length);
      check('文字選択モード中は長押しで文字選択', sm.prevented === false && armed === 0, sm);
      // 選択して解除するとモード終了
      await page.evaluate(() => {
        const r = document.createRange();
        r.selectNodeContents(document.getElementById('p1'));
        getSelection().removeAllRanges();
        getSelection().addRange(r);
      });
      await sleep(100);
      await page.evaluate(() => getSelection().removeAllRanges());
      await sleep(100);
      await touch.draw(path2([300, 520], [100, 520]), { hold: 0 });
      check('選択を解除すると文字選択モードが終わる', (await page.evaluate(() => window.__calls)).includes('back'));
      await page.evaluate((st) => window.__setSettings(st), s);
      await sleep(100);

      // 「リンクや画像では長押しメニューを優先」ON のとき
      await page.evaluate((st) => window.__setSettings(Object.assign({}, st, { gesture: Object.assign({}, st.gesture, { menuOnLinks: true, drawWindowMs: 1500 }) })), s);
      await page.evaluate(() => { window.scrollTo(0, 0); window.__sent.length = 0; });
      await sleep(300);
      const lb = await page.locator('#link').boundingBox();
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: lb.x + 60, y: lb.y + lb.height / 2 }] });
      await sleep(450);
      const linkPrevented = await page.evaluate(() => {
        const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        document.getElementById('link').dispatchEvent(ev);
        return ev.defaultPrevented;
      });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(300);
      check('設定 ON: リンク上の長押しはブラウザ標準メニューを優先', linkPrevented === false, linkPrevented);
      await page.evaluate((st) => window.__setSettings(st), s);
      await sleep(100);

      // 長押し→（完全一致 HR を優先）
      await page.evaluate(() => { window.__sent.length = 0; window.__calls.length = 0; });
      await touch.draw(path2([150, 500], [320, 500]), { hold: 420 });
      const hr = await page.evaluate(() => ({ sent: window.__sent.map((m) => m.action), calls: window.__calls }));
      check('長押し → で「長押し →」の割り当て（→ 単体と区別）', hr.sent.includes('tab_duplicate') && !hr.calls.includes('forward'), hr);

      // 長押し ↓→ は「長押し ↓→」が無いので ↓→ として動く
      await page.evaluate(() => { window.__sent.length = 0; });
      await touch.draw(path2([200, 400], [200, 560], [360, 560]), { hold: 420 });
      check('長押し ↓→ は未登録なら ↓→（タブを閉じる）', (await page.evaluate(() => window.__sent.map((m) => m.action))).includes('tab_close'));

      // 途中で指を止める: ↓（止める）→
      const fx = 412 - 16 - 24;
      const fy = (await page.evaluate(() => window.innerHeight)) - 120 - 24;
      await page.evaluate(() => { window.__sent.length = 0; });
      // ボタンから ↑ に描いて途中で止め、← に描く（↑ 長押し ←）
      s.bindings.push({ g: 'UHL', action: 'tab_new' });
      await page.evaluate((st) => window.__setSettings(st), s);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: fx, y: fy }] });
      for (const [x, yy] of path2([fx, fy], [fx, fy - 180]).slice(1)) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: yy }] });
        await sleep(12);
      }
      await sleep(650);
      for (const [x, yy] of path2([fx, fy - 180], [fx - 180, fy - 180]).slice(1)) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: yy }] });
        await sleep(12);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(300);
      const mid = await page.evaluate(() => window.__sent.map((m) => m.action));
      check('描く途中で指を止める（↑ 長押し ←）', mid.includes('tab_new') && !mid.includes('tab_prev'), mid);
      await ctx.close();
    }

    // ---------------------------------------------------------------- 重いページ（タイマーより先にブラウザの長押しが届く）
    {
      const { ctx, page } = await newPage(browser);
      const cdp = await ctx.newCDPSession(page);
      const lb = await page.locator('#link').boundingBox();
      const x = lb.x + 80;
      const y = lb.y + lb.height / 2;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      // メインスレッドを 600ms 塞ぎ、その直後にブラウザの長押し（contextmenu）が届いた状況を再現
      const r = await page.evaluate(([px, py]) => {
        const end = performance.now() + 600;
        while (performance.now() < end) { /* busy */ }
        const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: px, clientY: py });
        document.elementFromPoint(px, py).dispatchEvent(ev);
        return { prevented: ev.defaultPrevented, hud: window.__ubiupDebug.hudVisible(), text: window.__ubiupDebug.hudText() };
      }, [x, y]);
      for (let i = 1; i <= 10; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + i * 15 }] });
        await sleep(12);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(300);
      const sent = await page.evaluate(() => window.__sent.map((m) => m.type + ':' + (m.active === false ? 'bg' : 'fg')));
      check('重いページでもブラウザの長押しを合図にジェスチャー開始（メニューを出さない）', r.prevented && r.hud && /長押し/.test(r.text) && sent.includes('open:bg'), { r, sent });

      // 入力欄の上では従来どおり標準メニュー
      const ib = await page.locator('#inp').boundingBox();
      await page.locator('#inp').scrollIntoViewIfNeeded();
      const ib2 = await page.locator('#inp').boundingBox();
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ib2.x + 30, y: ib2.y + ib2.height / 2 }] });
      const ri = await page.evaluate(() => {
        const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        document.getElementById('inp').dispatchEvent(ev);
        return ev.defaultPrevented;
      });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      check('入力欄ではブラウザの長押しメニューのまま', ri === false, ri);
      void ib;
      await ctx.close();
    }

    // ---------------------------------------------------------------- ジェスチャー開始の通知
    {
      const U = require(path.join(ROOT, 'src/shared/core.js'));
      for (const mode of ['show', 'vibrate', 'none']) {
        const s = U.clone(U.DEFAULTS);
        s.gesture.startFeedback = mode;
        const { ctx, page } = await newPage(browser, { settings: s });
        const cdp = await ctx.newCDPSession(page);
        if (mode === 'vibrate') {
          // ページをまだ一度もタップしていない間はブラウザが振動を拒否する（コンソールに警告が出る）ので呼ばない
          // テスト環境では最初からタップ済み扱いになるため、未タップの状態を再現する
          const act0 = await page.evaluate(() => {
            Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { hasBeenActive: false, isActive: false } });
            return navigator.userActivation.hasBeenActive;
          });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 600 }] });
          await sleep(450);
          const vib0 = await page.evaluate(() => window.__vib.slice());
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
          await sleep(200);
          await page.evaluate(() => { delete navigator.userActivation; });
          check('ページを一度もタップしていない間は振動を呼ばない', act0 === false && vib0.length === 0, { act0, vib0 });
        }
        // 1 回タップしてから（振動はタップ後に使える）
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 600 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(150);
        await page.evaluate(() => { window.__vib.length = 0; });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 600 }] });
        await sleep(450);
        const atStart = await page.evaluate(() => ({ hud: window.__ubiupDebug.hudVisible(), vib: window.__vib.slice() }));
        for (let i = 1; i <= 10; i++) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: 600 + i * 15 }] });
          await sleep(12);
        }
        const afterStroke = await page.evaluate(() => ({ hud: window.__ubiupDebug.hudVisible(), text: window.__ubiupDebug.hudText() }));
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await sleep(200);
        const ok = mode === 'show'
          ? atStart.hud && atStart.vib.length > 0
          : mode === 'vibrate'
            ? !atStart.hud && atStart.vib.includes(20)
            : !atStart.hud && atStart.vib.length === 0;
        check(`開始の通知「${mode}」: 開始時の表示=${atStart.hud} 振動=${JSON.stringify(atStart.vib)}、描くと表示`, ok && afterStroke.hud && /↓/.test(afterStroke.text), { atStart, afterStroke });
        await ctx.close();
      }
    }

    // ---------------------------------------------------------------- リンクの上で描く
    {
      const { ctx, page, touch } = await newPage(browser);
      const cdp = await ctx.newCDPSession(page);
      const lb = await page.locator('#link').boundingBox();
      const lx = lb.x + 80;
      const ly = lb.y + lb.height / 2;
      await touch.draw(path2([lx, ly], [lx, ly + 150]), { hold: 420, before: async () => page.screenshot({ path: path.join(OUT, 'gesture-link.png') }) });
      await sleep(200);
      let st = await page.evaluate(() => ({ sent: window.__sent, hash: location.hash }));
      const bg = st.sent.find((m) => m.type === 'open');
      check('リンク上で 長押し ↓ →「バックグラウンドで開く」（メニューなし）', bg && bg.active === false && /#clicked$/.test(bg.url) && st.hash === '', st);

      await page.evaluate(() => { window.__sent.length = 0; window.scrollTo(0, 0); });
      await sleep(200);
      await touch.draw(path2([lx, ly], [lx, ly - 150]), { hold: 420 });
      st = await page.evaluate(() => ({ sent: window.__sent, hash: location.hash }));
      const fg = st.sent.find((m) => m.type === 'open');
      check('リンク上で 長押し ↑ →「新しいタブで開く」', fg && fg.active === true && st.hash === '', st);

      // 長押しの猶予中、リンクの長押しメニューは出さない（既定）
      await page.evaluate(() => window.scrollTo(0, 0));
      await sleep(200);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: lx, y: ly }] });
      await sleep(450);
      const menu = await page.evaluate(() => {
        const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
        document.getElementById('link').dispatchEvent(ev);
        return ev.defaultPrevented;
      });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(300);
      check('リンクの長押しメニューを出さずにジェスチャー', menu === true, menu);

      // リンク以外では ↓ は通常の割り当て（ページ末尾へ）
      await page.evaluate(() => { window.__sent.length = 0; window.scrollTo(0, 0); });
      await sleep(200);
      await touch.draw(path2([200, 700], [200, 850]), { hold: 420 });
      await sleep(900);
      const y = await page.evaluate(() => ({ y: window.scrollY, sent: window.__sent.length }));
      check('リンク以外の 長押し ↓ は「ページ末尾へ」', y.y > 1000 && y.sent === 0, y);

      // 画像の上
      await page.evaluate(() => { window.__sent.length = 0; });
      await page.evaluate(() => {
        const cur = JSON.parse(JSON.stringify(window.__ubiupDebug.settings));
        cur.bindings.push({ g: 'R', action: 'image_bgtab' });
        return window.__setSettings(cur);
      });
      await page.locator('#img').scrollIntoViewIfNeeded();
      await sleep(200);
      const ib = await page.locator('#img').boundingBox();
      await touch.draw(path2([ib.x + 20, ib.y + 40], [ib.x + 190, ib.y + 40]), { hold: 0 });
      const img = await page.evaluate(() => window.__sent.find((m) => m.type === 'open'));
      check('画像の上で → 「画像をバックグラウンドで開く」（なぞるだけ）', img && img.active === false && /img\.png$/.test(img.url), img);

      // 入力欄の上では長押しジェスチャーにしない
      await page.evaluate(() => { window.__sent.length = 0; window.__calls.length = 0; });
      const inb = await page.locator('#inp').boundingBox();
      await touch.draw(path2([inb.x + 40, inb.y + inb.height / 2], [inb.x + 40, inb.y + 150]), { hold: 420 });
      const inp = await page.evaluate(() => window.__sent.length + window.__calls.length);
      check('入力欄の上では長押しジェスチャーにしない', inp === 0, inp);

      // リンク専用の割り当てをリンク以外で描いた → 実行せず案内
      await page.evaluate(() => {
        const cur = JSON.parse(JSON.stringify(window.__ubiupDebug.settings));
        cur.bindings.push({ g: 'DRU', action: 'link_bookmark' });
        return window.__setSettings(cur);
      });
      await page.evaluate(() => { window.__sent.length = 0; window.__calls.length = 0; window.scrollTo(0, 0); });
      await sleep(200);
      const pb = await page.locator('#p1').boundingBox();
      await touch.draw(path2([pb.x + 150, pb.y + 10], [pb.x + 150, pb.y + 160], [pb.x + 300, pb.y + 160], [pb.x + 300, pb.y + 10]), {
        hold: 420,
        before: async () => {
          const h = await page.evaluate(() => window.__ubiupDebug.hudText());
          check('リンク専用の割り当てはリンク以外では「リンクの上でのみ」と表示', /リンクの上でのみ: リンクをブックマークに追加/.test(h), h);
        }
      });
      const afterOff = await page.evaluate(() => ({ sent: window.__sent.length, hud: window.__ubiupDebug.hudText() }));
      check('リンク以外では実行せず「リンクの上で描いてください」', afterOff.sent === 0 && /リンクの上で描いてください/.test(afterOff.hud), afterOff);

      // ボタン → パッドでリンクの上に描く
      await page.evaluate(() => { window.scrollTo(0, 0); window.__sent.length = 0; });
      await sleep(300);
      const fx = 412 - 16 - 24;
      const fy = (await page.evaluate(() => window.innerHeight)) - 120 - 24;
      await touch.draw([[fx, fy]], { hold: 60 });
      await sleep(150);
      const lb2 = await page.locator('#link').boundingBox();
      await touch.draw(path2([lb2.x + 80, lb2.y + 20], [lb2.x + 80, lb2.y + 170]), { hold: 0 });
      const pad = await page.evaluate(() => window.__sent.find((m) => m.type === 'open'));
      check('パッドでもリンクの上で描けばリンク操作', pad && pad.active === false, pad);
      await ctx.close();
    }

    // ---------------------------------------------------------------- そのままなぞる（1タッチ）
    {
      const { ctx, page, touch } = await newPage(browser);
      await touch.draw(path2([300, 520], [100, 520]), { hold: 0 });
      check('なぞるだけ（待ちなし）で ← 「戻る」', (await page.evaluate(() => window.__calls)).includes('back'));

      await touch.draw(path2([100, 600], [280, 600], [280, 420]), {
        hold: 0,
        before: async () => page.screenshot({ path: path.join(OUT, 'gesture-direct.png') })
      });
      await sleep(200);
      const sc = await page.evaluate(() => (window.__store.settings.sites[location.hostname] || {}).scale);
      check('なぞるだけで →↑ 「文字を大きく」', sc === 110, sc);

      // ↓→ は縦から始まるのでスクロール扱い（実行しない）
      await page.evaluate(() => { window.__sent.length = 0; window.scrollTo(0, 0); });
      await touch.draw(path2([200, 400], [200, 600], [360, 600]), { hold: 0 });
      await sleep(300);
      const vs = await page.evaluate(() => ({ sent: window.__sent.length, y: window.scrollY }));
      check('縦から始まる動きはスクロールのまま（↓→ は実行しない）', vs.sent === 0, vs);

      // 横スクロール要素の上ではページ本来の横スクロール
      await page.evaluate(() => { window.scrollTo(0, 0); window.__calls.length = 0; });
      await sleep(200);
      const hb = await page.locator('#hs').boundingBox();
      await page.evaluate((y) => window.scrollTo(0, y), Math.max(0, hb.y - 300));
      await sleep(200);
      const hb2 = await page.locator('#hs').boundingBox();
      await touch.draw(path2([hb2.x + 250, hb2.y + 30], [hb2.x + 40, hb2.y + 30]), { hold: 0 });
      await sleep(400);
      const hsr = await page.evaluate(() => ({ calls: window.__calls.length, sl: document.getElementById('hs').scrollLeft }));
      check('横スクロール要素の上ではジェスチャーにしない', hsr.calls === 0 && hsr.sl > 50, hsr);

      const cb = await page.locator('#car').boundingBox();
      await touch.draw(path2([cb.x + 250, cb.y + 30], [cb.x + 40, cb.y + 30]), { hold: 0 });
      const car = await page.evaluate(() => window.__calls.length);
      check('touch-action: pan-y（カルーセル等）の上ではジェスチャーにしない', car === 0, car);

      // 文字列を選択中は使わない
      await page.evaluate(() => {
        const r = document.createRange();
        r.selectNodeContents(document.getElementById('p1'));
        getSelection().removeAllRanges();
        getSelection().addRange(r);
      });
      await touch.draw(path2([300, 520], [100, 520]), { hold: 0 });
      const selc = await page.evaluate(() => window.__calls.length);
      check('文字列を選択中はなぞって描かない', selc === 0, selc);
      await page.evaluate(() => getSelection().removeAllRanges());

      // サイト別に OFF
      await page.evaluate(() => window.__setSettings(Object.assign({}, window.__store.settings, { sites: { 'ubiup.test': { direct: false } } })));
      await sleep(100);
      await touch.draw(path2([300, 520], [100, 520]), { hold: 0 });
      const off = await page.evaluate(() => window.__calls.length);
      check('サイト別に「なぞって描く」を OFF', off === 0, off);
      await ctx.close();
    }

    // ---------------------------------------------------------------- ジェスチャーボタン
    {
      const { ctx, page, touch } = await newPage(browser);
      const fab = await page.evaluate(() => {
        // closed shadow のため elementFromPoint で位置を推定（既定: 右下 16/120, 48px）
        return { w: window.innerWidth, h: window.innerHeight };
      });
      const fx = fab.w - 16 - 24;
      const fy = fab.h - 120 - 24;
      await page.screenshot({ path: path.join(OUT, 'fab.png') });
      await touch.draw(path2([fx, fy], [fx - 160, fy]), { hold: 0 });
      check('ボタンから ← にドラッグで「戻る」', (await page.evaluate(() => window.__calls)).includes('back'));

      // タップでパッドを開き ↑ を描く → 先頭へスクロール
      await page.evaluate(() => window.scrollTo(0, 1200));
      await sleep(200);
      await touch.draw([[fx, fy]], { hold: 60 });
      await sleep(150);
      await page.screenshot({ path: path.join(OUT, 'pad-open.png') });
      await touch.draw(path2([200, 600], [200, 380]), { hold: 0 });
      await sleep(900);
      const y = await page.evaluate(() => window.scrollY);
      check('ボタンをタップ→パッドで ↑ で「ページ先頭へ」', y < 50, y);

      // 未割り当てのジェスチャー
      await page.evaluate(() => { window.__calls.length = 0; window.__sent.length = 0; });
      await touch.draw(path2([fx, fy], [fx - 120, fy], [fx - 120, fy - 120], [fx, fy - 120], [fx, fy]), { hold: 0 });
      const n = await page.evaluate(() => window.__calls.length + window.__sent.length);
      check('未割り当てのジェスチャーは何もしない', n === 0, n);
      await ctx.close();
    }

    // ---------------------------------------------------------------- 画面端トリガー
    {
      const s = JSON.parse(JSON.stringify(require(path.join(ROOT, 'src/shared/core.js')).DEFAULTS));
      s.gesture.edge = true;
      s.gesture.longpress = false;
      s.gesture.fab = false;
      const { ctx, page, touch } = await newPage(browser, { settings: s });
      await touch.draw(path2([4, 500], [200, 500]), { hold: 0 });
      check('画面端から → で「進む」', (await page.evaluate(() => window.__calls)).includes('forward'));
      await ctx.close();
    }

    // ---------------------------------------------------------------- デスクトップ表示（ズームアウト）
    {
      const { ctx, page, touch } = await newPage(browser, { meta: '' });
      const scale = await page.evaluate(() => window.visualViewport.scale);
      // CDP の座標は CSS px。画面上 21px（< 最短 30px）は無視し、画面上 63px は認識すること
      await touch.draw(path2([400, 900], [400 - 21 / scale, 900]), { hold: 420 });
      const ignored = (await page.evaluate(() => window.__calls.length)) === 0;
      await touch.draw(path2([400, 900], [400 - 63 / scale, 900]), { hold: 420 });
      const ok = (await page.evaluate(() => window.__calls)).includes('back');
      check(`デスクトップ表示(scale=${scale.toFixed(2)})では画面上の移動量で判定`, ignored && ok, { ignored, ok });
      await ctx.close();
    }

    // ---------------------------------------------------------------- 配色
    {
      const HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
        body{background:#fff;color:#333} #box .t{color:green !important;background:yellow !important}
        .card{background:#eef;border:1px solid red}
        .cover{position:absolute;left:0;top:0;width:100%;height:5000px;pointer-events:none;z-index:9}
        .cover.open{background:rgba(0,0,0,.5)}
        .grad{background:linear-gradient(#fff,#eee)}
      </style></head><body>
        <label class="cover" id="cover"></label>
        <div class="grad" id="grad">グラデーション</div>
        <h1 id="h">見出し<span id="hs">内側</span></h1>
        <p id="p">本文 <a id="a" href="https://example.com/x"><span id="as">リンク</span></a> <small id="sm">補足</small></p>
        <div id="box"><p class="t" id="imp">サイトが !important で色を指定</p></div>
        <div class="card" id="card">カード</div>
        <pre id="pre"><code id="code">code</code></pre>
        <input id="in" value="入力"> <button id="btn">ボタン</button>
        <img id="img" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="10" height="10">
        <p id="inl" style="color: rgb(1, 2, 3)">インライン指定</p>
        <ul class="footmenu" id="foot"><li><a href="#x" id="footA">イベント</a></li></ul>
        <div class="later" id="later">後から追加される CSS</div>
        <link rel="stylesheet" href="/late.css">
        <script>setTimeout(() => { const st = document.createElement('style'); st.textContent = '.later{background:#fff}'; document.head.appendChild(st); }, 700);</script>
      </body></html>`;
      const U = require(path.join(ROOT, 'src/shared/core.js'));
      const s = U.clone(U.DEFAULTS);
      s.color.enabled = true;
      s.color.theme = 'dark';
      const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'ja-JP' });
      await ctx.route('https://color.test/**', async (r) => {
        if (r.request().url().endsWith('/late.css')) {
          // 読み込みの遅い CSS（ページの下の方で読み込まれる、サイト固有の CSS など）
          await sleep(600);
          return r.fulfill({ contentType: 'text/css', body: '.footmenu{position:fixed;bottom:0;left:0;right:0;background:#fff;margin:0}.footmenu a{background:#fff;display:block}' });
        }
        return r.fulfill({ contentType: 'text/html; charset=utf-8', body: HTML });
      });
      const page = await ctx.newPage();
      await page.addInitScript((v) => { window.__UBIUP_INIT = v; }, s);
      await page.addInitScript(MOCK);
      await page.addInitScript(CORE);
      await page.addInitScript(CONTENT);
      await page.goto('https://color.test/');
      await sleep(1200);
      const read = () => page.evaluate(() => {
        const g = (id, p) => getComputedStyle(document.getElementById(id))[p || 'color'];
        return {
          bodyBg: getComputedStyle(document.body).backgroundColor, bodyFg: getComputedStyle(document.body).color,
          h: g('h'), hs: g('hs'), p: g('p'), a: g('a'), as: g('as'), sm: g('sm'),
          imp: g('imp'), impBg: g('imp', 'backgroundColor'), card: g('card', 'backgroundColor'), cardBorder: g('card', 'borderTopColor'),
          pre: g('pre', 'backgroundColor'), code: g('code'), inBg: g('in', 'backgroundColor'), btnBg: g('btn', 'backgroundColor'), btn: g('btn'),
          img: g('img', 'filter'), imgBg: g('img', 'backgroundColor'), inl: g('inl'),
          cover: g('cover', 'backgroundColor'), grad: g('grad', 'backgroundImage'), gradBg: g('grad', 'backgroundColor'),
          foot: g('foot', 'backgroundColor'), footA: g('footA', 'backgroundColor'), later: g('later', 'backgroundColor'),
          scheme: getComputedStyle(document.documentElement).colorScheme
        };
      });
      const rgb = (h) => `rgb(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ')})`;
      const D = U.COLOR_PRESETS.find((x) => x.id === 'dark').colors;
      const c = await read();
      check('配色: 背景と文字', c.bodyBg === rgb(D.bg) && c.bodyFg === rgb(D.fg) && c.p === rgb(D.fg) && c.scheme === 'dark', c);
      check('配色: 見出し（中の要素も）', c.h === rgb(D.heading) && c.hs === rgb(D.heading), c);
      check('配色: リンク（中の要素も）', c.a === rgb(D.link) && c.as === rgb(D.link), c);
      check('配色: 補足の文字', c.sm === rgb(D.muted), c);
      check('配色: サイトの !important より優先', c.imp === rgb(D.fg) && c.impBg === rgb(D.bg), c);
      check('配色: 背景色付きの要素と枠線', c.card === rgb(D.bg) && c.cardBorder === rgb(D.border), c);
      check('配色: コード', c.pre === rgb(D.codeBg) && c.code === rgb(D.codeFg), c);
      check('配色: 入力欄とボタン', c.inBg === rgb(D.inputBg) && c.btnBg === rgb(D.buttonBg) && c.btn === rgb(D.buttonFg), c);
      check('配色: 画像は色を変えず、少し暗くする', /brightness/.test(c.img) && c.imgBg === 'rgba(0, 0, 0, 0)', c);
      check('配色: style 属性の色指定も上書き', c.inl === rgb(D.fg), c);
      check('配色: もともと透明な全面の層は塗らない（ページが隠れない）', c.cover === 'rgba(0, 0, 0, 0)', c);
      check('配色: グラデーションの背景は配色の背景色にする', c.grad === 'none' && c.gradBg === rgb(D.bg), c);
      check('配色: 後から読み込まれた CSS で背景が付いた要素も塗る（下部の固定メニューなど）', c.foot === rgb(D.bg) && c.footA === rgb(D.bg) && c.later === rgb(D.bg), { foot: c.foot, footA: c.footA, later: c.later });
      // メニューを開くと背景が付き、閉じると透明に戻る層
      await page.evaluate(() => document.getElementById('cover').classList.add('open'));
      await sleep(150);
      const opened = await page.evaluate(() => getComputedStyle(document.getElementById('cover')).backgroundColor);
      await page.evaluate(() => document.getElementById('cover').classList.remove('open'));
      await sleep(150);
      const closed = await page.evaluate(() => getComputedStyle(document.getElementById('cover')).backgroundColor);
      check('配色: 開閉で背景が付いたり消えたりする層は、閉じたら透明に戻る（半透明の暗幕は半透明のまま）', /^(rgba\(30, 30, 30, 0\.7\)|color\(srgb 0\.11\d* 0\.11\d* 0\.11\d* \/ 0\.7\))$/.test(opened) && closed === 'rgba(0, 0, 0, 0)', { opened, closed });
      // 後から追加された要素にも配色の背景
      await page.evaluate(() => { const d = document.createElement('div'); d.id = 'late'; d.style.background = '#fff'; d.textContent = '後から'; document.body.appendChild(d); });
      await sleep(150);
      const late = await page.evaluate(() => getComputedStyle(document.getElementById('late')).backgroundColor);
      check('配色: 後から追加された背景付きの要素も塗る', late === rgb(D.bg), late);

      // ジェスチャーの色: 既定は自分で選んだ色、「配色に合わせる」で配色の色
      const ui0 = await page.evaluate(() => ({ trail: window.__ubiupDebug.gestureColors(), ui: window.__ubiupDebug.uiStyle() }));
      check('ジェスチャーの色: 既定は自分で選んだ色', ui0.trail === s.gesture.trailColor && ui0.ui.hudFg === 'rgb(255, 255, 255)' && ui0.ui.fabBg === 'rgb(31, 36, 48)', ui0);
      await page.evaluate(() => window.__ubiupDebug.saveSettings((st) => { st.gesture.uiColors = 'theme'; }));
      await sleep(250);
      const ui1 = await page.evaluate(() => ({ trail: window.__ubiupDebug.gestureColors(), ui: window.__ubiupDebug.uiStyle() }));
      check('ジェスチャーの色: 配色に合わせる（軌跡・ジェスチャー名・ボタン）',
        ui1.trail === D.link && ui1.ui.hudFg === rgb(D.fg) && ui1.ui.arrows === rgb(D.link) && ui1.ui.fabBg === rgb(D.buttonBg) && ui1.ui.fabStroke === rgb(D.buttonFg) && /30, 30, 30|0\.11/.test(ui1.ui.hudBg), ui1);
      // 次の配色（ジェスチャー）
      await page.evaluate(() => window.__ubiupDebug.runBinding({ action: 'color_next', param: '' }, {}));
      await sleep(300);
      const c2 = await read();
      const B = U.COLOR_PRESETS.find((x) => x.id === 'black').colors;
      const hud2 = await page.evaluate(() => window.__ubiupDebug.hudText());
      check('次の配色: ダーク → ブラック', c2.bodyBg === rgb(B.bg) && /ブラック/.test(hud2), { c2: c2.bodyBg, hud2 });
      const ui2 = await page.evaluate(() => window.__ubiupDebug.gestureColors());
      check('ジェスチャーの色: 配色を切り替えると追従する', ui2 === B.link, ui2);
      // 簡易ダークモードとは重ねない
      await page.evaluate(() => window.__ubiupDebug.saveSite({ dark: true }));
      await sleep(200);
      const filt = await page.evaluate(() => getComputedStyle(document.documentElement).filter);
      check('配色中は簡易ダークモード（反転）を重ねない', filt === 'none', filt);
      // 配色の切替（OFF）
      await page.evaluate(() => window.__ubiupDebug.runBinding({ action: 'color_toggle', param: '' }, {}));
      await sleep(300);
      const c3 = await page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, imp: getComputedStyle(document.getElementById('imp')).color, filt: getComputedStyle(document.documentElement).filter, tag: !!document.getElementById('ubiup-color-style') }));
      check('配色を OFF にするとサイトの色に戻る（簡易ダークモードが有効になる）', c3.bg === 'rgb(255, 255, 255)' && c3.imp === 'rgb(0, 128, 0)' && !c3.tag && /invert/.test(c3.filt), c3);
      const ui3 = await page.evaluate(() => ({ trail: window.__ubiupDebug.gestureColors(), ui: window.__ubiupDebug.uiStyle() }));
      check('ジェスチャーの色: 配色を OFF にしたサイトでは自分で選んだ色に戻る', ui3.trail === s.gesture.trailColor && ui3.ui.fabBg === 'rgb(31, 36, 48)', ui3);
      const left = await page.evaluate(() => document.querySelectorAll('[data-ubiup-bg]').length);
      check('配色を OFF にすると目印も消す', left === 0, left);
      await ctx.close();
    }

    // ---------------------------------------------------------------- 配色: 読み込み中に元の色を見せない
    {
      const U = require(path.join(ROOT, 'src/shared/core.js'));
      const s = U.clone(U.DEFAULTS);
      s.color.enabled = true;
      s.color.theme = 'dark';
      const D = U.COLOR_PRESETS.find((x) => x.id === 'dark').colors;
      const rgb = (h) => `rgb(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ')})`;
      // <head> と本文の途中に読み込みの遅いスクリプトがあり、HTML の読み込み完了（DOMContentLoaded）が遅れるページ
      const HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{background:#fff;color:#222}.box{background:#fff;padding:20px}.cover{position:fixed;inset:0;pointer-events:none}</style><script src="/head.js"></script></head><body>
        <div class="box" id="box">先に表示される部分</div><div class="cover" id="cover"></div>
        <script src="/slow.js"></script><p>後半</p></body></html>`;
      const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'ja-JP' });
      await ctx.route('https://slow.test/**', async (r) => {
        // <head> の遅いスクリプト: 設定を読み終えた時点ではまだ <body> が無い
        if (r.request().url().endsWith('/head.js')) { await sleep(300); return r.fulfill({ contentType: 'text/javascript', body: '' }); }
        if (r.request().url().endsWith('/slow.js')) { await sleep(1500); return r.fulfill({ contentType: 'text/javascript', body: '' }); }
        return r.fulfill({ contentType: 'text/html; charset=utf-8', body: HTML });
      });
      const page = await ctx.newPage();
      await page.addInitScript((v) => { window.__UBIUP_INIT = v; }, s);
      await page.addInitScript(MOCK);
      await page.addInitScript(CORE);
      await page.addInitScript(CONTENT);
      page.goto('https://slow.test/').catch(() => {});
      await page.waitForSelector('#box', { timeout: 5000 });
      await sleep(500);
      const during = await page.evaluate(() => ({ state: document.readyState, body: getComputedStyle(document.body).backgroundColor, box: getComputedStyle(document.getElementById('box')).backgroundColor, color: getComputedStyle(document.getElementById('box')).color, cover: getComputedStyle(document.getElementById('cover')).backgroundColor }));
      check('配色: HTML の読み込み中から配色を当てる（元の白い背景を見せない）', during.state === 'loading' && during.body === rgb(D.bg) && during.box === rgb(D.bg) && during.color === rgb(D.fg), during);
      check('配色: 読み込み中でも、調べ終わった透明な層はすぐ透明に戻す（ページが隠れたままにならない）', during.cover === 'rgba(0, 0, 0, 0)', during);
      await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 8000 });
      await sleep(400);
      const after = await page.evaluate(() => ({ loading: document.documentElement.hasAttribute('data-ubiup-loading'), box: getComputedStyle(document.getElementById('box')).backgroundColor, cover: getComputedStyle(document.getElementById('cover')).backgroundColor }));
      check('配色: 読み込みが終わったら、もともと背景のある要素だけを塗る（透明な層は透明に戻す）', !after.loading && after.box === rgb(D.bg) && after.cover === 'rgba(0, 0, 0, 0)', after);
      await ctx.close();
    }

    // ---------------------------------------------------------------- PC 向けページの自動拡大
    {
      // jikasei.me のように viewport が無く、幅 900px で組まれたページ（スマホでは縮小表示される）
      const DESK = `<!doctype html><html><head><meta charset="utf-8"><style>
        body{font-size:14px;line-height:180%;margin:0;background:#f6f6f6}
        #inner{width:900px;margin:0 auto;padding:1.5em 2.5em;background:#fff}
        h1{font-size:180%} .small{font-size:10px}
      </style></head><body><div id="inner"><h1 id="h1">見出し</h1>
      ${'<p class="tp">源柔ゴシックは、源ノ角ゴシックを元に角を丸めて丸ゴシック風にしたフリーフォントです。商用利用も可能です。</p>'.repeat(10)}
      <div class="small" id="sm">スポンサードリンク</div></div></body></html>`;
      const U = require(path.join(ROOT, 'src/shared/core.js'));
      const open = async (mut, html = DESK) => {
        const s = U.clone(U.DEFAULTS);
        if (mut) mut(s);
        const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'ja-JP' });
        await ctx.route('https://desk.test/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
        const page = await ctx.newPage();
        await page.addInitScript((v) => { window.__UBIUP_INIT = v; }, s);
        await page.addInitScript(MOCK);
        await page.addInitScript(CORE);
        await page.addInitScript(CONTENT);
        await page.goto('https://desk.test/');
        await page.waitForFunction(() => document.readyState === 'complete');
        await sleep(400);
        return { ctx, page };
      };
      const measure = (page) => page.evaluate(() => {
        const p = document.querySelector('.tp');
        const cs = getComputedStyle(p);
        const lines = p.getClientRects();
        return {
          fit: window.__ubiupDebug.autoFit, scale: window.__ubiupDebug.textScale(),
          fs: parseFloat(cs.fontSize), lh: parseFloat(cs.lineHeight),
          h1: parseFloat(getComputedStyle(document.getElementById('h1')).fontSize),
          onScreen: parseFloat(cs.fontSize) / (document.documentElement.clientWidth / screen.width),
          docW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth
        };
      });
      {
        const { ctx, page } = await open();
        const m = await measure(page);
        check(`PC 向けページ: 画面上の本文が ${m.onScreen.toFixed(1)}px（倍率 ${m.fit && m.fit.factor}）`, m.fit && m.fit.factor > 2 && m.onScreen >= 14 && m.onScreen <= 16, m);
        check('自動拡大で行間も同じ比率で広がる（行が重ならない）', Math.abs(m.lh / m.fs - 1.8) < 0.02, m);
        check('自動拡大で見出しも同じ比率', Math.abs(m.h1 / m.fs - 1.8) < 0.05, m);
        check('自動拡大でページの幅は変わらない', m.docW <= m.clientW + 1, m);
        // 文字サイズの倍率と掛け合わせる
        await page.evaluate(() => window.__ubiupDebug.saveSite({ scale: 120 }));
        await sleep(300);
        const m2 = await measure(page);
        check('文字サイズ 120% は自動拡大の倍率に掛け合わせる', Math.abs(m2.fs / m.fs - 1.2) < 0.02, { m, m2 });
        // サイトごとに OFF
        await page.evaluate(() => window.__ubiupDebug.saveSite({ scale: undefined, autoFit: false }));
        await sleep(300);
        const m3 = await page.evaluate(() => ({ fs: getComputedStyle(document.querySelector('.tp')).fontSize, lh: getComputedStyle(document.querySelector('.tp')).lineHeight, inline: document.querySelector('.tp').getAttribute('style') }));
        check('サイトごとに自動拡大を OFF にすると元に戻る', m3.fs === '14px' && m3.lh === '25.2px' && !m3.inline, m3);
        await ctx.close();
      }
      {
        const { ctx, page } = await open((s) => { s.font.autoFit = false; });
        const m = await measure(page);
        check('自動拡大 OFF では PC 向けページも変更しない', m.fs === 14 && m.scale === 1, m);
        await ctx.close();
      }
      {
        // スマホ向けのページ（viewport あり）は変更しない
        const { ctx, page } = await open(null, DESK.replace('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">').replace('width:900px', 'max-width:900px'));
        const m = await measure(page);
        check('スマホ向けのページでは自動拡大しない', m.fs === 14 && m.scale === 1, m);
        await ctx.close();
      }
    }

    // ---------------------------------------------------------------- フォント
    {
      const U = require(path.join(ROOT, 'src/shared/core.js'));
      const s = U.clone(U.DEFAULTS);
      s.font.enabled = true;
      s.font.preset = 'custom';
      s.font.family = '"Courier New", monospace';
      s.font.scale = 150;
      s.font.lineHeight = 2;
      const { ctx, page, touch } = await newPage(browser, { settings: s });
      await sleep(300);
      const f = await page.evaluate(() => {
        const cs = (id) => getComputedStyle(document.getElementById(id));
        return {
          p: cs('p1').fontFamily, pSize: cs('p1').fontSize, lh: cs('p1').lineHeight,
          icon: cs('icon').fontFamily, code: cs('code').fontFamily,
          parent: cs('rel').fontSize, child: cs('child').fontSize
        };
      });
      check('カスタムフォントを本文に適用', /Courier New/.test(f.p), f.p);
      check('アイコンフォントは保護', /FontAwesome/.test(f.icon), f.icon);
      check('コード部分は変更しない', !/Courier New/.test(f.code), f.code);
      check('文字サイズ 150%（16px→24px）', f.pSize === '24px', f.pSize);
      check('em 指定の子要素が二重拡大されない（10px→15px）', f.parent === '30px' && f.child === '15px', [f.parent, f.child]);
      check('行間を適用', f.lh === '48px', f.lh);

      // 動的に追加された要素
      await page.evaluate(() => {
        const d = document.getElementById('dyn');
        d.innerHTML = '<p id="late" style="font-size:12px">後から追加<span id="late2" style="font-size:2em">em</span></p>';
      });
      await sleep(400);
      const late = await page.evaluate(() => [getComputedStyle(document.getElementById('late')).fontSize, getComputedStyle(document.getElementById('late2')).fontSize]);
      check('後から追加された要素も拡大（12→18, 2em→36）', late[0] === '18px' && late[1] === '36px', late);
      await page.screenshot({ path: path.join(OUT, 'font.png') });

      // ジェスチャー →↑ で文字を大きく（このサイト）
      await touch.draw(path2([150, 600], [300, 600], [300, 450]), { hold: 420 });
      await sleep(300);
      const after = await page.evaluate(() => ({ size: getComputedStyle(document.getElementById('p1')).fontSize, site: window.__store.settings.sites[location.hostname] }));
      check('→↑ で「文字を大きく」→ サイト別 160%', after.size === '25.6px' && after.site && after.site.scale === 160, after);

      // ←↓ でカスタムフォント OFF（このサイト）→ 元に戻る
      await touch.draw(path2([300, 400], [150, 400], [150, 560]), { hold: 420 });
      await sleep(300);
      const off = await page.evaluate(() => ({ fam: getComputedStyle(document.getElementById('p1')).fontFamily, size: getComputedStyle(document.getElementById('p1')).fontSize, site: window.__store.settings.sites[location.hostname] }));
      check('←↓ でこのサイトのフォントを OFF（倍率はサイト別に維持）', !/Courier/.test(off.fam) && off.site.font === false && off.size === '25.6px', off);

      // 倍率リセット → inline style を元に戻す
      await page.evaluate(() => window.__ubiupDebug.runBinding({ action: 'font_reset' }));
      await sleep(300);
      const reset = await page.evaluate(() => ({ size: getComputedStyle(document.getElementById('p1')).fontSize, marked: document.querySelectorAll('[data-ubiup-fs]').length, late: document.getElementById('late').style.fontSize }));
      check('文字サイズを戻すと元の指定に復元', reset.size === '16px' && reset.marked === 0 && reset.late === '12px', reset);
      await ctx.close();
    }

    // ---------------------------------------------------------------- ページ全体拡大モード / ダーク
    {
      const U = require(path.join(ROOT, 'src/shared/core.js'));
      const s = U.clone(U.DEFAULTS);
      s.font.enabled = true;
      s.font.sizeMode = 'zoom';
      s.font.scale = 130;
      s.sites['ubiup.test'] = { dark: true };
      const { ctx, page } = await newPage(browser, { settings: s });
      await sleep(200);
      const z = await page.evaluate(() => ({ zoom: getComputedStyle(document.body).zoom, filter: getComputedStyle(document.documentElement).filter }));
      check('ページ全体拡大モードで body に zoom', z.zoom === '1.3', z.zoom);
      check('簡易ダークモードを適用', /invert/.test(z.filter), z.filter);
      await ctx.close();
    }

    // ---------------------------------------------------------------- サイト無効化
    {
      const U = require(path.join(ROOT, 'src/shared/core.js'));
      const s = U.clone(U.DEFAULTS);
      s.sites['ubiup.test'] = { gesture: false };
      const { ctx, page, touch } = await newPage(browser, { settings: s });
      await touch.draw(path2([300, 500], [120, 500]), { hold: 420 });
      check('サイト別にジェスチャー無効', (await page.evaluate(() => window.__calls.length)) === 0);
      await ctx.close();
    }

    // ---------------------------------------------------------------- 設定画面 / ポップアップ
    {
      const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'ja-JP' });
      await ctx.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/css', body: '' }));
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.addInitScript(MOCK);
      await page.goto('file://' + path.join(ROOT, 'src/options/options.html'));
      await page.waitForSelector('.binding');
      const count = await page.locator('.binding').count();
      check('設定画面: 既定の割り当てを一覧表示', count === 18, count);
      await page.screenshot({ path: path.join(OUT, 'options-gestures.png'), fullPage: true });

      // 追加ダイアログで ↓← を描いて「ページを翻訳」を割り当て
      await page.click('#add-binding');
      const cdp = await ctx.newCDPSession(page);
      const pad = await page.locator('#rec-pad').boundingBox();
      const cx = pad.x + pad.width / 2;
      const cy = pad.y + 40;
      const pts = path2([cx, cy], [cx, cy + 130], [cx - 140, cy + 130]);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1] }] });
      for (const [x, y] of pts.slice(1)) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
        await sleep(10);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(100);
      const cur = await page.textContent('#rec-current');
      check('記録ダイアログで描いたジェスチャーを認識', cur === '↓←', cur);

      // 長押しを含めて記録（止めて待つ → ↓）
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
      await sleep(650);
      for (const [x, y] of path2([cx, cy], [cx, cy + 130]).slice(1)) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
        await sleep(10);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(100);
      const curH = await page.textContent('#rec-current');
      check('記録ダイアログで長押しを含めて記録', curH === '長押し ↓', curH);
      await page.screenshot({ path: path.join(OUT, 'options-recorder-hold.png') });
      // ボタンで入力し直す: 長押し → ↓ ←（↓← に戻す）
      await page.click('.rec-buttons [data-dir="BS"]');
      await page.click('.rec-buttons [data-dir="BS"]');
      await page.click('.rec-buttons [data-dir="H"]');
      await page.click('.rec-buttons [data-dir="H"]');
      const hb = await page.textContent('#rec-current');
      check('長押しボタンで追加（連続は不可）', hb === '長押し', hb);
      await page.click('.rec-buttons [data-dir="BS"]');
      await page.click('.rec-buttons [data-dir="D"]');
      await page.click('.rec-buttons [data-dir="L"]');
      await page.selectOption('#rec-action', 'translate');
      await page.screenshot({ path: path.join(OUT, 'options-recorder.png') });
      await page.click('#rec-ok');
      await sleep(100);
      const saved = await page.evaluate(() => window.__store.settings.bindings.find((b) => b.g === 'DL'));
      check('記録したジェスチャーを保存（既存の ↓← を置換）', saved && saved.action === 'translate', saved);

      await page.click('.tab[data-tab="font"]');
      await page.check('[data-path="font.enabled"]', { force: true });
      await page.selectOption('#font-preset', 'gf_bizudp');
      await sleep(400);
      await page.screenshot({ path: path.join(OUT, 'options-font.png'), fullPage: true });
      const fp = await page.evaluate(() => window.__store.settings.font);
      check('設定画面: フォント設定を保存', fp.enabled && fp.preset === 'gf_bizudp', fp);
      await page.click('.tab[data-tab="trigger"]');
      await page.screenshot({ path: path.join(OUT, 'options-trigger.png'), fullPage: true });
      check('設定画面: スクリプトエラーなし', errors.length === 0, errors);

      const pop = await ctx.newPage();
      await pop.addInitScript(() => { window.__TAB_URL = 'https://news.example.jp/article/1'; });
      await pop.addInitScript(MOCK);
      await pop.setViewportSize({ width: 340, height: 520 });
      await pop.goto('file://' + path.join(ROOT, 'src/popup/popup.html'));
      await pop.waitForSelector('#site');
      await pop.click('#s-dark', { force: true });
      await sleep(100);
      const ps = await pop.evaluate(() => window.__store.settings.sites['news.example.jp']);
      check('ポップアップ: サイト別設定を保存', ps && ps.dark === true, ps);
      await pop.screenshot({ path: path.join(OUT, 'popup.png') });
      await ctx.close();
    }
    // ---------------------------------------------------------------- 英語表示
    {
      const JA = /[\u3040-\u30ff\u4e00-\u9fff]/;
      const ALLOWED = ['吾輩は猫である。', '名前はまだ無い。どこで生れたかとんと見当がつかぬ。', '日本語'];
      const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'en-US' });
      await ctx.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ contentType: 'text/css', body: '' }));
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.addInitScript(MOCK);
      await page.goto('file://' + path.join(ROOT, 'src/options/options.html'));
      await page.waitForSelector('.binding');
      // 全タブ・ダイアログを開いて、日本語が残っていないか調べる
      const leftovers = new Set();
      const scan = async () => {
        const found = await page.evaluate(([jaSrc, allowed]) => {
          const ja = new RegExp(jaSrc);
          const out = [];
          const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          let n;
          while ((n = w.nextNode())) {
            const el = n.parentElement;
            if (!el || el.closest('script,style') || !el.getClientRects().length) continue;
            const v = n.nodeValue.trim();
            if (v && ja.test(v) && !allowed.includes(v)) out.push(v);
          }
          document.querySelectorAll('[placeholder],[title],[aria-label],optgroup').forEach((el) => {
            for (const a of ['placeholder', 'title', 'aria-label', 'label']) {
              const v = el.getAttribute(a);
              if (v && ja.test(v)) out.push(a + ': ' + v);
            }
          });
          document.querySelectorAll('option').forEach((o) => { if (ja.test(o.textContent) && !allowed.includes(o.textContent)) out.push('option: ' + o.textContent); });
          return out;
        }, [JA.source, ALLOWED]);
        found.forEach((x) => leftovers.add(x));
      };
      await scan();
      const addText = await page.textContent('#add-binding');
      for (const tab of ['trigger', 'font', 'sites', 'backup']) {
        await page.click(`.tab[data-tab="${tab}"]`);
        await sleep(100);
        await scan();
      }
      await page.click('.tab[data-tab="gestures"]');
      await page.click('#add-binding');
      await page.selectOption('#rec-action', 'link_open_with');
      await sleep(100);
      await scan();
      await page.screenshot({ path: path.join(OUT, 'options-en-recorder.png') });
      await page.keyboard.press('Escape');
      await page.click('.tab[data-tab="trigger"]');
      await page.screenshot({ path: path.join(OUT, 'options-en-trigger.png'), fullPage: true });
      check('英語: 設定画面（ブラウザが英語なら自動で英語）', /Add gesture/.test(addText), addText);
      check('英語: 設定画面に日本語が残っていない', leftovers.size === 0, [...leftovers]);

      // 表示言語を日本語に切り替え → 元に戻る
      await page.click('.tab[data-tab="backup"]');
      await page.selectOption('[data-path="uiLang"]', 'ja');
      await sleep(200);
      const jaText = await page.textContent('#add-binding');
      const tabText = await page.textContent('.tab[data-tab="trigger"]');
      check('表示言語を日本語に切り替え', /ジェスチャーを追加/.test(jaText) && tabText === '操作方法', [jaText, tabText]);
      await page.selectOption('[data-path="uiLang"]', 'en');
      await sleep(200);
      check('表示言語を英語に戻す', (await page.textContent('.tab[data-tab="trigger"]')) === 'Controls');
      check('英語: スクリプトエラーなし', errors.length === 0, errors);

      // ポップアップ
      const pop = await ctx.newPage();
      await pop.addInitScript(() => { window.__TAB_URL = 'https://news.example.com/a'; });
      await pop.addInitScript(MOCK);
      await pop.setViewportSize({ width: 340, height: 520 });
      await pop.goto('file://' + path.join(ROOT, 'src/popup/popup.html'));
      await pop.waitForSelector('#site');
      const popText = await pop.evaluate(() => document.body.innerText);
      check('英語: ポップアップ', /This site/.test(popText) && !/[\u3040-\u30ff\u4e00-\u9fff]/.test(popText), popText.slice(0, 120));
      await pop.screenshot({ path: path.join(OUT, 'popup-en.png') });
      await ctx.close();

      // ページ上の表示（HUD）
      const s = U_.clone(U_.DEFAULTS);
      s.uiLang = 'en';
      const r = await newPage(browser, { settings: s });
      const c2 = await r.ctx.newCDPSession(r.page);
      await c2.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 600 }] });
      await sleep(420);
      for (let i = 1; i <= 10; i++) {
        await c2.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: 600 + i * 15 }] });
        await sleep(12);
      }
      const hud = await r.page.evaluate(() => window.__ubiupDebug.hudText());
      await r.page.screenshot({ path: path.join(OUT, 'gesture-en.png') });
      await c2.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(300);
      await r.page.evaluate(() => window.__ubiupDebug.runBinding({ action: 'font_bigger' }));
      await sleep(150);
      const msg = await r.page.evaluate(() => window.__ubiupDebug.hudText());
      check('英語: ジェスチャー中の表示とメッセージ', /Hold ↓/.test(hud) && /Scroll to bottom/.test(hud) && /Text size 110%/.test(msg), { hud, msg });
      await r.ctx.close();
    }
  } finally {
    await browser.close();
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
