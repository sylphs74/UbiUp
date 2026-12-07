/*
 * 実際に拡張機能として読み込んだ状態での E2E テスト（Chrome for Testing / Chromium が必要）
 *   - 設定画面からのフォントファイル取り込み → ページへの適用（isolated world → ページの document.fonts）
 *   - 厳しい CSP のページでもユーザーフォント・文字サイズが効くこと
 *   - background のタブ操作（新しいタブ / 閉じる / 開き直す）
 *
 *   実行: NODE_PATH=$(npm root -g) node tests/e2e/extension.cjs
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium, devices } = require('playwright');

const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, 'tests/e2e/out');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  — ' + JSON.stringify(detail) : ''}`);
}

const MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf';
const CJK = ['/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc', '/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc'].find((f) => fs.existsSync(f));

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>CSP テスト</title></head><body>
<p id="p1" style="font-family: Georgia, serif">本文テキスト WWWWiiii</p>
<p><a id="lk" href="https://strict.test/linked" style="display:block;padding:30px 0;font-size:22px">リンク先へ</a></p>
${Array.from({ length: 30 }, (_, i) => `<p>段落 ${i}</p>`).join('')}
</body></html>`;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ubiup-'));
  const ctx = await chromium.launchPersistentContext(dir, {
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true,
    ...devices['Pixel 7'],
    locale: 'ja-JP',
    args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`, '--lang=ja']
  });
  try {
    // 厳しい CSP（インライン style・外部フォント禁止）
    await ctx.route('https://strict.test/**', (r) => r.fulfill({
      contentType: 'text/html; charset=utf-8',
      headers: { 'Content-Security-Policy': "default-src 'none'; style-src 'self'; font-src 'none'" },
      body: PAGE
    }));
    let sw = ctx.serviceWorkers()[0];
    if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 10000 });
    const extId = new URL(sw.url()).host;
    check('拡張機能を読み込み', !!extId, extId);
    // 初回に拡張機能が自動で開く設定画面を待ってから閉じる（後から開くと以降の操作と競合する）
    {
      const isOpt = (pg) => pg.url().includes('/src/options/options.html');
      let auto = ctx.pages().find(isOpt);
      if (!auto) auto = await ctx.waitForEvent('page', { predicate: isOpt, timeout: 5000 }).catch(() => null);
      if (auto) await auto.close();
    }

    // ---------------------------------------------------------------- 設定画面でフォント取り込み
    const opt = await ctx.newPage();
    const optErrors = [];
    opt.on('pageerror', (e) => optErrors.push(String(e)));
    await opt.goto(`chrome-extension://${extId}/src/options/options.html#font`);
    await opt.waitForSelector('#ufont-file', { state: 'attached' });

    let cjkName = null;
    if (CJK) {
      const t0 = Date.now();
      await opt.setInputFiles('#ufont-file', CJK);
      await opt.waitForFunction(() => /追加しました|できません|大きすぎ/.test(document.querySelector('#ufont-status').textContent), null, { timeout: 60000 });
      const st = await opt.textContent('#ufont-status');
      cjkName = st;
      check(`日本語フォント（${(fs.statSync(CJK).size / 1048576).toFixed(0)}MB）を取り込み: ${Date.now() - t0}ms`, /追加しました/.test(st), st);
    }
    await opt.setInputFiles('#ufont-file', MONO);
    await opt.waitForFunction(() => /DejaVu Sans Mono」を追加しました/.test(document.querySelector('#ufont-status').textContent), null, { timeout: 30000 });
    const settings = await sw.evaluate(async () => (await chrome.storage.local.get('settings')).settings);
    const mono = settings.font.userFonts.find((f) => /Mono/.test(f.name));
    check('フォント名をファイルから読み取り・選択状態に', mono && settings.font.preset === 'user:' + mono.id && settings.font.enabled, { fonts: settings.font.userFonts.map((f) => f.name), preset: settings.font.preset });
    await opt.waitForTimeout(500);
    await opt.screenshot({ path: path.join(OUT, 'options-userfont.png'), fullPage: true });

    // 不正なファイル
    const bogus = path.join(dir, 'bogus.ttf');
    fs.writeFileSync(bogus, '<html>not a font</html>');
    await opt.setInputFiles('#ufont-file', bogus);
    await opt.waitForFunction(() => document.querySelector('#ufont-status').classList.contains('error'));
    check('フォントでないファイルは拒否', true, await opt.textContent('#ufont-status'));

    // 文字サイズ 150% も設定
    await sw.evaluate(async () => {
      const r = await chrome.storage.local.get('settings');
      r.settings.font.scale = 150;
      await chrome.storage.local.set({ settings: r.settings });
    });

    // ---------------------------------------------------------------- CSP の厳しいページで適用
    const page = await ctx.newPage();
    const t1 = Date.now();
    await page.goto('https://strict.test/a');
    const fam = `UbiUp User ${mono.id}`;
    await page.waitForFunction((f) => [...document.fonts].some((x) => x.family.replace(/"/g, '') === f && x.status === 'loaded'), fam, { timeout: 10000 }).catch(() => {});
    // 読み込み途中に追加された要素は少し遅れて（最大 120ms）拡大される
    await page.waitForFunction(() => getComputedStyle(document.getElementById('p1')).fontSize === '24px', null, { timeout: 3000 }).catch(() => {});
    const r = await page.evaluate((f) => {
      const p = document.getElementById('p1');
      const cs = getComputedStyle(p);
      const probe = document.createElement('span');
      probe.textContent = 'WWWWiiii';
      p.appendChild(probe);
      const w = probe.getBoundingClientRect().width;
      return {
        family: cs.fontFamily,
        size: cs.fontSize,
        loaded: [...document.fonts].some((x) => x.family.replace(/"/g, '') === f && x.status === 'loaded'),
        check: document.fonts.check(`16px "${f}"`),
        // 等幅なら W と i の幅が同じ → 8 文字 × 0.602em × 24px ≒ 115.6px
        width: Math.round(w * 10) / 10
      };
    }, fam);
    check(`厳しい CSP のページでもユーザーフォントを登録（${Date.now() - t1}ms）`, r.loaded && r.check, r);
    check('ページ本文にユーザーフォントを適用', r.family.includes(fam), r.family);
    check('実際に等幅（DejaVu Sans Mono）で描画', Math.abs(r.width - 115.6) < 3, r.width);
    check('厳しい CSP のページでも文字サイズ 150%', r.size === '24px', r.size);
    await page.screenshot({ path: path.join(OUT, 'csp-userfont.png') });

    // ---------------------------------------------------------------- background のタブ操作
    const cdp = await ctx.newCDPSession(page);
    async function gesture(points) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: points[0][0], y: points[0][1] }] });
      await sleep(420);
      for (const [x, y] of points.slice(1)) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
        await sleep(12);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(600);
    }
    const line = (pts) => {
      const out = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        for (let k = 1; k <= 8; k++) out.push([pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * k) / 8, pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * k) / 8]);
      }
      return out;
    };
    await page.bringToFront();
    const tabsBefore = await sw.evaluate(async () => (await chrome.tabs.query({})).length);
    await gesture(line([[200, 450], [200, 620], [200, 450]])); // ↓↑ = 新しいタブ
    const tabsAfterNew = await sw.evaluate(async () => (await chrome.tabs.query({})).length);
    check('↓↑ で新しいタブ（background 経由）', tabsAfterNew === tabsBefore + 1, [tabsBefore, tabsAfterNew]);

    await page.bringToFront();
    await sw.evaluate(async () => {
      const [t] = await chrome.tabs.query({ url: 'https://strict.test/*' });
      await chrome.tabs.update(t.id, { active: true });
    });
    await gesture(line([[200, 400], [200, 560], [360, 560]])); // ↓→ = タブを閉じる
    const closed = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'https://strict.test/*' })).length);
    check('↓→ でタブを閉じる', closed === 0, closed);

    // 開き直す（ジェスチャーを描くタブとして別のページを用意）
    const p2 = await ctx.newPage();
    await p2.goto('https://strict.test/b');
    await sleep(500);
    const cdp2 = await ctx.newCDPSession(p2);
    await cdp2.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 400 }] });
    await sleep(420);
    for (const [x, y] of line([[200, 400], [200, 560], [40, 560]]).slice(1)) {
      await cdp2.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
      await sleep(12);
    }
    await cdp2.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(1200);
    const reopened = await sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => t.url));
    check('↓← で閉じたタブを開き直す', reopened.includes('https://strict.test/a'), reopened);

    // リンクの上で 長押し ↓ → バックグラウンドのタブで開く（実際のタブ）
    {
      const p3 = await ctx.newPage();
      await p3.goto('https://strict.test/d');
      await sleep(500);
      const box = await p3.locator('#lk').boundingBox();
      const c3 = await ctx.newCDPSession(p3);
      const x = box.x + 60;
      const y0 = box.y + box.height / 2;
      await c3.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
      await sleep(420);
      for (let i = 1; i <= 10; i++) {
        await c3.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + i * 15 }] });
        await sleep(12);
      }
      await c3.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(1000);
      const tabs = await sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => ({ url: t.url || t.pendingUrl, active: t.active })));
      const linked = tabs.find((t) => /linked$/.test(t.url));
      const self = tabs.find((t) => /strict\.test\/d$/.test(t.url));
      check('リンク上で 長押し ↓ でバックグラウンドのタブに開く（元のタブはそのまま）', linked && !linked.active && self && self.active, tabs);
    }

    // ---------------------------------------------------------------- ブラウザの機能（v1.1）
    {
      const p4 = await ctx.newPage();
      await p4.goto('https://strict.test/browser');
      await sleep(400);
      const r = await sw.evaluate(async () => {
        const [tab] = await chrome.tabs.query({ url: 'https://strict.test/browser' });
        const get = async () => (await chrome.tabs.query({ url: 'https://strict.test/browser' }))[0];
        const out = {};
        out.add1 = await exec('bookmark_add', tab, {});
        out.add2 = await exec('bookmark_add', tab, {});
        out.bm = (await chrome.bookmarks.search({ url: 'https://strict.test/browser' })).length;
        out.toggle = await exec('bookmark_toggle', tab, {});
        out.bmAfterToggle = (await chrome.bookmarks.search({ url: 'https://strict.test/browser' })).length;
        out.folder = await exec('bookmark_add', tab, { param: 'UbiUp テスト' });
        const f = (await chrome.bookmarks.search({ title: 'UbiUp テスト' })).find((b) => !b.url);
        out.inFolder = f ? (await chrome.bookmarks.getChildren(f.id)).map((b) => b.url) : null;
        out.folderParent = f ? f.parentId : null;
        // 以前の版で「その他のブックマーク」に入ったものは、追加し直すと保存先へ移す
        const stray = await chrome.bookmarks.create({ parentId: '2', title: 'stray', url: 'https://strict.test/stray' });
        out.strayFix = await exec('link_bookmark', tab, { link: 'https://strict.test/stray', linkText: 'stray' });
        out.strayParent = (await chrome.bookmarks.get(stray.id))[0].parentId;
        // 設定で保存先フォルダを選ぶ
        const chosen = await chrome.bookmarks.create({ parentId: '1', title: 'あとで読む' });
        const st = (await chrome.storage.local.get('settings')).settings;
        st.bookmarkFolder = chosen.id;
        await chrome.storage.local.set({ settings: st });
        out.chosen = await exec('link_bookmark', tab, { link: 'https://strict.test/chosen', linkText: 'chosen' });
        out.chosenKids = (await chrome.bookmarks.getChildren(chosen.id)).map((b) => b.url);
        st.bookmarkFolder = '';
        await chrome.storage.local.set({ settings: st });
        out.linkBm = await exec('link_bookmark', tab, { link: 'https://strict.test/linked2', linkText: 'リンク2' });
        out.rl = await exec('reading_list_add', tab, {});
        out.rl2 = await exec('reading_list_add', tab, {});
        out.rlCount = (await chrome.readingList.query({ url: 'https://strict.test/browser' })).length;
        out.pin = await exec('tab_pin', tab, {});
        out.pinned = (await get()).pinned;
        await exec('tab_pin', await get(), {});
        out.mute = await exec('tab_mute', await get(), {});
        out.muted = (await get()).mutedInfo.muted;
        out.zoomIn = await exec('zoom_in', await get(), {});
        out.zoom = await chrome.tabs.getZoom(tab.id);
        out.zoomReset = await exec('zoom_reset', await get(), {});
        out.zoom2 = await chrome.tabs.getZoom(tab.id);
        const shot = await exec('screenshot', await get(), {});
        out.shot = shot && shot.dataUrl ? shot.dataUrl.slice(0, 22) : shot;
        const before = (await chrome.tabs.query({})).length;
        out.hist = await exec('open_history', await get(), {});
        const tabsNow = await chrome.tabs.query({});
        out.histTab = tabsNow.some((t) => /^chrome:\/\/history/.test(t.url || t.pendingUrl || ''));
        out.tabsDelta = tabsNow.length - before;
        out.moveLeft = await exec('tab_move_left', await get(), {});
        return out;
      });
      const bmMsg = (x) => x && x.message === '「{f}」にブックマークしました';
      check('ブックマークに追加（ブックマークバーへ）/ 重複 / 追加・解除', bmMsg(r.add1) && r.add2 === 'すでにブックマークに追加されています' && r.bm === 1 && r.toggle === 'ブックマークを解除しました' && r.bmAfterToggle === 0, r);
      check('フォルダを指定してブックマーク（ブックマークバーの中に作成）', r.inFolder && r.inFolder.includes('https://strict.test/browser') && r.folderParent === '1', [r.inFolder, r.folderParent]);
      check('リンクをブックマーク', bmMsg(r.linkBm), r.linkBm);
      check('「その他のブックマーク」にあったものは保存先へ移動', r.strayFix && r.strayFix.message === '「{f}」に移動しました' && r.strayParent === '1', [r.strayFix, r.strayParent]);
      check('設定で選んだ保存先フォルダに追加', r.chosenKids.includes('https://strict.test/chosen'), r.chosenKids);
      check('リーディングリストに追加 / 重複', r.rl === 'リーディングリストに追加しました' && r.rl2 === 'すでにリーディングリストにあります' && r.rlCount === 1, [r.rl, r.rl2, r.rlCount]);
      check('タブの固定・ミュート', r.pinned === true && r.muted === true, [r.pin, r.mute]);
      check('ページのズーム', r.zoom > 1.05 && Math.abs(r.zoom2 - 1) < 0.01, [r.zoomIn, r.zoom, r.zoom2]);
      check('スクリーンショット', r.shot === 'data:image/png;base64,', r.shot);
      check('履歴を開く', r.histTab && r.tabsDelta === 1, [r.hist, r.histTab]);

      // 実際のジェスチャーから（content script → background）
      await sw.evaluate(async () => {
        const st = (await chrome.storage.local.get('settings')).settings;
        st.bindings = st.bindings.filter((b) => b.g !== 'R');
        st.bindings.push({ g: 'R', action: 'bookmark_toggle', param: '', open: 'current' });
        await chrome.storage.local.set({ settings: st });
        // 先のテストで付いたブックマークを外してから
        for (const b of await chrome.bookmarks.search({ url: 'https://strict.test/browser' })) await chrome.bookmarks.remove(b.id);
      });
      await p4.bringToFront();
      await sleep(300);
      const c4 = await ctx.newCDPSession(p4);
      await c4.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 100, y: 500 }] });
      for (let i = 1; i <= 12; i++) {
        await c4.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 100 + i * 18, y: 500 }] });
        await sleep(12);
      }
      await c4.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await sleep(800);
      const viaGesture = await sw.evaluate(async () => (await chrome.bookmarks.search({ url: 'https://strict.test/browser' })).length);
      check('ジェスチャー（→）でブックマーク', viaGesture === 1, viaGesture);
    }

    // ---------------------------------------------------------------- 削除
    await opt.bringToFront();
    opt.on('dialog', (d) => d.accept());
    const before = await sw.evaluate(async (k) => !!(await chrome.storage.local.get(k))[k], 'ufont:' + mono.id);
    await opt.locator('.ufont', { hasText: 'DejaVu Sans Mono' }).locator('.del').click();
    await sleep(500);
    const after = await sw.evaluate(async (k) => {
      const s = (await chrome.storage.local.get('settings')).settings;
      return { data: !!(await chrome.storage.local.get(k))[k], preset: s.font.preset, n: s.font.userFonts.length };
    }, 'ufont:' + mono.id);
    check('フォントを削除するとデータも消える', before && !after.data && !after.preset.includes(mono.id), after);
    // 一覧にあるのにデータが無いフォントを使っている: 設定画面ではっきり知らせる
    {
      await sw.evaluate(async () => {
        const s = (await chrome.storage.local.get('settings')).settings;
        s.font.userFonts.push({ id: 'gone1', name: 'Lost Font', format: 'ttf', size: 1000, added: Date.now() });
        s.font.preset = 'user:gone1';
        await chrome.storage.local.set({ settings: s });
      });
      await opt.reload();
      await opt.waitForFunction(() => document.querySelector('#ufont-status').classList.contains('error'), null, { timeout: 5000 }).catch(() => {});
      const miss = await opt.evaluate(() => ({
        status: document.querySelector('#ufont-status').textContent,
        error: document.querySelector('#ufont-status').classList.contains('error'),
        missing: !!document.querySelector('.ufont.missing')
      }));
      check('データが無いフォントを使用中なら設定画面で知らせる', miss.error && miss.missing && /Lost Font/.test(miss.status), miss);
      await sw.evaluate(async () => {
        const s = (await chrome.storage.local.get('settings')).settings;
        s.font.userFonts = s.font.userFonts.filter((f) => f.id !== 'gone1');
        s.font.preset = 'sans';
        await chrome.storage.local.set({ settings: s });
      });
      await opt.reload();
    }

    // 配色: VS Code の色テーマ（.json と .vsix）を取り込む
    {
      const os = require('os');
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ubiup-theme-'));
      const jsonPath = path.join(tmp, 'night-owl-color-theme.json');
      fs.writeFileSync(jsonPath, '{\n  // コメント付き\n  "name": "Test Night",\n  "type": "dark",\n  "colors": { "editor.background": "#011627", "editor.foreground": "#d6deeb", "textLink.foreground": "#82aaff", },\n  "tokenColors": [{ "scope": "keyword", "settings": { "foreground": "#c792ea" } }]\n}');
      // 無圧縮の .vsix（テーマ 2 つ）
      const files = {
        'extension/package.json': JSON.stringify({ contributes: { themes: [
          { label: 'Paper Light', uiTheme: 'vs', path: './themes/paper.json' },
          { label: 'Paper Dark', uiTheme: 'vs-dark', path: './themes/paperdark.json' }
        ] } }),
        'extension/themes/paper.json': JSON.stringify({ colors: { 'editor.background': '#f7f3e8', 'editor.foreground': '#333333' } }),
        'extension/themes/paperdark.json': JSON.stringify({ colors: { 'editor.background': '#222222', 'editor.foreground': '#dddddd' } })
      };
      const parts = [];
      const cen = [];
      let off = 0;
      for (const [n, txt] of Object.entries(files)) {
        const d = Buffer.from(txt);
        const nb = Buffer.from(n);
        const h = Buffer.alloc(30);
        h.writeUInt32LE(0x04034b50, 0); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(nb.length, 26);
        const c = Buffer.alloc(46);
        c.writeUInt32LE(0x02014b50, 0); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
        parts.push(h, nb, d);
        cen.push(c, nb);
        off += 30 + nb.length + d.length;
      }
      const cd = Buffer.concat(cen);
      const e = Buffer.alloc(22);
      const cnt = Object.keys(files).length;
      e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(cnt, 8); e.writeUInt16LE(cnt, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
      const vsixPath = path.join(tmp, 'paper.vsix');
      fs.writeFileSync(vsixPath, Buffer.concat([...parts, cd, e]));

      await opt.click('.tab[data-tab="color"]');
      await opt.setInputFiles('#theme-file', jsonPath);
      await opt.waitForFunction(() => /Test Night/.test(document.querySelector('#theme-status').textContent), null, { timeout: 5000 }).catch(() => {});
      const r1 = await opt.evaluate(() => ({
        status: document.querySelector('#theme-status').textContent,
        current: document.querySelector('.theme.current .tname') && document.querySelector('.theme.current .tname').textContent,
        previewBg: getComputedStyle(document.querySelector('#color-preview')).backgroundColor,
        previewLink: getComputedStyle(document.querySelector('#color-preview a.lk')).color
      }));
      check('VS Code テーマ（.json）を取り込んで選択・プレビューに反映', r1.current === 'Test Night' && r1.previewBg === 'rgb(1, 22, 39)' && r1.previewLink === 'rgb(130, 170, 255)', r1);
      await opt.setInputFiles('#theme-file', vsixPath);
      await opt.waitForFunction(() => /Paper Dark/.test(document.querySelector('#theme-status').textContent), null, { timeout: 5000 }).catch(() => {});
      const st = await sw.evaluate(async () => (await chrome.storage.local.get('settings')).settings.color);
      const names = st.themes.map((x) => `${x.name}:${x.type}`);
      check('VS Code の拡張機能（.vsix）から複数のテーマを取り込む', names.includes('Paper Light:light') && names.includes('Paper Dark:dark') && names.includes('Test Night:dark'), { names, status: await opt.textContent('#theme-status') });
      // プリセットの色を変えるとコピーができる
      await opt.click('.theme[data-id="sepia"] .use');
      await opt.evaluate(() => {
        const i = document.querySelector('#color-edit input[data-key="link"]');
        i.value = '#ff0000';
        i.dispatchEvent(new Event('input', { bubbles: true }));
        i.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await sleep(400);
      const st2 = await sw.evaluate(async () => (await chrome.storage.local.get('settings')).settings.color);
      const cur = st2.themes.find((x) => x.id === st2.theme);
      check('最初から入っている配色を調整するとコピーを作る', cur && cur.source === 'custom' && cur.colors.link === '#ff0000' && /セピア/.test(cur.name), cur);
      // Open VSX でテーマを探して取り込む（応答はテスト用のもの）
      let searchUrl = '';
      await ctx.route('https://open-vsx.org/api/-/search**', (r) => {
        searchUrl = r.request().url();
        r.fulfill({ contentType: 'application/json', body: JSON.stringify({ offset: 0, totalSize: 2, extensions: [
          { namespace: 'icons', name: 'file-icons', version: '2.0.0', displayName: 'File Icons', downloadCount: 999999, files: { download: 'https://open-vsx.org/api/icons/file-icons/2.0.0/file/icons.file-icons-2.0.0.vsix' } },
          { namespace: 'acme', name: 'paper-theme', version: '1.0.0', displayName: 'Paper Theme', description: 'Light and dark paper', downloadCount: 123456, averageRating: 4.5,
            files: { download: 'https://open-vsx.org/api/acme/paper-theme/1.0.0/file/acme.paper-theme-1.0.0.vsix', icon: 'https://open-vsx.org/api/acme/paper-theme/1.0.0/file/icon.png' } },
          { namespace: 'old', name: 'gone', displayName: 'Deprecated', deprecated: true, files: { download: 'https://open-vsx.org/x.vsix' } }
        ] }) });
      });
      await ctx.route('https://open-vsx.org/api/acme/**', (r) => (r.request().url().endsWith('.vsix')
        ? r.fulfill({ contentType: 'application/octet-stream', body: fs.readFileSync(vsixPath) })
        : r.request().url().endsWith('/package.json')
          ? r.fulfill({ contentType: 'application/json', body: JSON.stringify({ contributes: { themes: [{}, {}] } }) })
          : r.fulfill({ status: 404, body: '' })));
      await ctx.route('https://open-vsx.org/api/icons/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ contributes: { iconThemes: [{}] } }) }));
      await opt.fill('#vsx-q', 'paper');
      await opt.click('#vsx-go');
      await opt.waitForSelector('#vsx-list li', { timeout: 5000 }).catch(() => {});
      await opt.waitForFunction(() => document.querySelector('#vsx-list li.nothemes') && /色テーマ 2 種/.test(document.querySelector('#vsx-list').textContent), null, { timeout: 5000 }).catch(() => {});
      const sr = await opt.evaluate(() => ({
        items: [...document.querySelectorAll('#vsx-list li .vname')].map((x) => x.textContent),
        meta: [...document.querySelectorAll('#vsx-list li .vmeta')].map((x) => x.textContent),
        icons: document.querySelector('#vsx-list li.nothemes .vbtn') && document.querySelector('#vsx-list li.nothemes .vbtn').textContent,
        status: document.querySelector('#vsx-status').textContent
      }));
      const q = new URL(searchUrl || 'https://x/');
      check('Open VSX でテーマを検索（色テーマのカテゴリ・非推奨は出さない）',
        sr.items.join() === 'File Icons,Paper Theme' && /123k.*色テーマ 2 種/.test(sr.meta[1]) && /1M/.test(sr.meta[0]) && q.searchParams.get('query') === 'paper' && q.searchParams.get('category') === 'Themes', { sr, searchUrl });
      check('色テーマの無いもの（アイコンテーマ）は取り込めない表示', sr.icons === '色テーマなし', sr);
      await opt.click('#vsx-list li:not(.nothemes) .vbtn');
      await opt.waitForFunction(() => /取り込みました/.test(document.querySelector('#vsx-status').textContent), null, { timeout: 5000 }).catch(() => {});
      const after = await opt.evaluate(() => ({ status: document.querySelector('#vsx-status').textContent, btn: document.querySelector('#vsx-list li:not(.nothemes) .vbtn').textContent }));
      const st3 = await sw.evaluate(async () => (await chrome.storage.local.get('settings')).settings.color);
      const fromVsx = st3.themes.filter((x) => x.ext === 'acme.paper-theme').map((x) => x.name);
      check('検索結果から取り込む（取り込み済みの表示）', fromVsx.includes('Paper Light') && fromVsx.includes('Paper Dark') && after.btn === '取り込み済み', { after, fromVsx });
      // 軌跡の色の候補: 選んでいる配色の色。押すと軌跡の色になり、配色を変えると候補も変わる
      await opt.click('.theme[data-id="dark"] .use');
      await sleep(300);
      await opt.click('.tab[data-tab="trigger"]');
      const sw1 = await opt.evaluate(() => ({
        hexes: [...document.querySelectorAll('#trail-swatches .swatch')].map((b) => b.dataset.hex),
        list: [...document.querySelectorAll('#trail-color-list option')].map((o) => o.value),
        inputList: document.querySelector('input[data-path="gesture.trailColor"]').getAttribute('list')
      }));
      await opt.click('#trail-swatches .swatch[data-hex="#c586c0"]');
      await sleep(300);
      const trail = await sw.evaluate(async () => (await chrome.storage.local.get('settings')).settings.gesture.trailColor);
      const sel = await opt.evaluate(() => ({ input: document.querySelector('input[data-path="gesture.trailColor"]').value, on: document.querySelector('#trail-swatches .swatch.on') && document.querySelector('#trail-swatches .swatch.on').dataset.hex }));
      check('軌跡の色の候補に配色の色を出し、押すと軌跡の色になる',
        sw1.hexes.includes('#4daafc') && sw1.hexes.includes('#c586c0') && !sw1.hexes.includes('#1e1e1e') && sw1.list.join() === sw1.hexes.join() && sw1.inputList === 'trail-color-list'
        && trail === '#c586c0' && sel.input === '#c586c0' && sel.on === '#c586c0', { sw1, trail, sel });
      await opt.click('.tab[data-tab="color"]');
      await opt.click('.theme[data-id="solarized-light"] .use');
      await sleep(300);
      const sw2 = await opt.evaluate(() => [...document.querySelectorAll('#trail-swatches .swatch')].map((b) => b.dataset.hex));
      check('配色を変えると軌跡の色の候補も変わる', sw2.includes('#268bd2') && !sw2.includes('#4daafc'), sw2);
      fs.rmSync(tmp, { recursive: true, force: true });
    }
    // 大きな日本語フォントをページで使ったときの所要時間
    if (CJK) {
      const cjk = await sw.evaluate(async () => {
        const r = await chrome.storage.local.get('settings');
        const f = r.settings.font.userFonts.find((x) => /CJK/.test(x.name));
        r.settings.font.preset = 'user:' + f.id;
        await chrome.storage.local.set({ settings: r.settings });
        return f.id;
      });
      const pg = await ctx.newPage();
      const t = Date.now();
      await pg.goto('https://strict.test/c');
      const ok = await pg.waitForFunction((f) => [...document.fonts].some((x) => x.family.replace(/"/g, '') === f && x.status === 'loaded'), `UbiUp User ${cjk}`, { timeout: 20000 }).then(() => true, () => false);
      check(`日本語フォント（25MB）をページに適用: ${Date.now() - t}ms`, ok);
      await pg.screenshot({ path: path.join(OUT, 'csp-cjkfont.png') });
    }
    check('設定画面: スクリプトエラーなし', optErrors.length === 0, optErrors);

    // ---------------------------------------------------------------- 更新時の入れ直し（開いているタブ）
    // テスト環境では chrome.runtime.reload() で拡張機能が無効になるため、入れ直しの処理だけを直接呼ぶ。
    // 動いている content script があるタブでは二重に動かない（UI が 1 つのまま、応答も 1 つ）
    {
      const pg = await ctx.newPage();
      await pg.goto('https://strict.test/reload');
      await sleep(500);
      const before = await pg.evaluate(() => document.querySelectorAll('ubiup-root').length);
      const res = await sw.evaluate(async () => {
        await reinjectContentScripts();
        await new Promise((r) => setTimeout(r, 800));
        const [tab] = await chrome.tabs.query({ url: 'https://strict.test/reload' });
        const inj = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => !!globalThis.__ubiupReinject });
        let pong;
        try { pong = await chrome.tabs.sendMessage(tab.id, { type: 'ping' }); } catch (e) { pong = String(e); }
        return { injected: inj[0] && inj[0].result, pong };
      });
      await sleep(300);
      const after = await pg.evaluate(() => document.querySelectorAll('ubiup-root').length);
      check('更新時に開いているタブへ content script を入れ直せる（動いているタブでは二重にならない）',
        res.injected === true && res.pong && res.pong.ok === true && before === after, { before, after, res });
      await pg.close();
    }
  } finally {
    await ctx.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  // ---------------------------------------------------------------- 英語環境（ブラウザの言語が英語）
  {
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'ubiup-en-'));
    const ctx2 = await chromium.launchPersistentContext(dir2, {
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
      headless: true,
      ...devices['Pixel 7'],
      locale: 'en-US',
      args: [`--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`, '--lang=en-US']
    });
    try {
      let sw2 = ctx2.serviceWorkers()[0];
      if (!sw2) sw2 = await ctx2.waitForEvent('serviceworker', { timeout: 10000 });
      const id2 = new URL(sw2.url()).host;
      const names = await sw2.evaluate(() => ({ name: chrome.i18n.getMessage('extName'), ui: chrome.i18n.getUILanguage() }));
      // インストール直後に拡張機能自身が設定画面を開く（onInstalled）。
      // 自分で開くとそのナビゲーションと競合するので、自動で開いた画面を使う
      const isOptions = (pg) => pg.url().startsWith(`chrome-extension://${id2}/src/options/options.html`);
      let p = ctx2.pages().find(isOptions);
      if (!p) p = await ctx2.waitForEvent('page', { predicate: isOptions, timeout: 5000 }).catch(() => null);
      if (!p) {
        p = await ctx2.newPage();
        await p.goto(`chrome-extension://${id2}/src/options/options.html`);
      }
      await p.waitForSelector('.binding');
      const add = await p.textContent('#add-binding');
      check('英語環境: 拡張名と設定画面が英語', names.name === 'UbiUp - Touch Gestures & Fonts' && /Add gesture/.test(add), { names, add });
    } finally {
      await ctx2.close();
      fs.rmSync(dir2, { recursive: true, force: true });
    }
  }

  // インストールの状態: リポジトリをそのまま読み込む（ID 固定の key なし）と警告、サイドロード版は ID 固定で警告なし
  for (const variant of ['keyless', 'sideload']) {
    const os = require('os');
    const { execFileSync } = require('child_process');
    const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'ubiup-inst-'));
    let extDir = ROOT;
    if (variant === 'sideload') {
      const zip = execFileSync('bash', [path.join(ROOT, 'scripts/build.sh'), '--sideload'], { cwd: ROOT }).toString().trim();
      extDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ubiup-side-'));
      execFileSync('unzip', ['-q', path.join(ROOT, zip), '-d', extDir]);
    }
    const ctx3 = await chromium.launchPersistentContext(dir3, {
      executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
      headless: true,
      ...devices['Pixel 7'],
      locale: 'ja-JP',
      args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, '--lang=ja']
    });
    try {
      let sw3 = ctx3.serviceWorkers()[0];
      if (!sw3) sw3 = await ctx3.waitForEvent('serviceworker', { timeout: 10000 });
      const id3 = new URL(sw3.url()).host;
      const isOptions = (pg) => pg.url().startsWith(`chrome-extension://${id3}/src/options/options.html`);
      let p = ctx3.pages().find(isOptions);
      if (!p) p = await ctx3.waitForEvent('page', { predicate: isOptions, timeout: 5000 }).catch(() => null);
      if (!p) {
        p = await ctx3.newPage();
        await p.goto(`chrome-extension://${id3}/src/options/options.html`);
      }
      await p.waitForSelector('.binding');
      await sleep(400);
      const st = await p.evaluate(() => ({ warn: !document.getElementById('install-warn').hidden, info: document.getElementById('install-info').textContent }));
      const pop = await ctx3.newPage();
      await pop.goto(`chrome-extension://${id3}/src/popup/popup.html`);
      await sleep(500);
      const popWarn = await pop.evaluate(() => !document.getElementById('install-warn').hidden);
      if (variant === 'keyless') {
        check('ID 固定なしで読み込むと、設定画面とポップアップに警告を出す', st.warn && popWarn && /ID 固定なし/.test(st.info), { st, popWarn, id3 });
      } else {
        check('サイドロード版は ID が固定（ooidd…）で、警告を出さない', id3 === 'ooiddeookapnajocmgfjdnpbfajabcfp' && !st.warn && !popWarn && /サイドロード版/.test(st.info), { st, popWarn, id3 });
      }
    } finally {
      await ctx3.close();
      fs.rmSync(dir3, { recursive: true, force: true });
      if (extDir !== ROOT) fs.rmSync(extDir, { recursive: true, force: true });
    }
  }

  const failed = results.filter((x) => !x.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
