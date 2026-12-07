/*
 * UbiUp content script
 *   - タッチジェスチャー（ボタン / 長押し / 画面端）
 *   - 軌跡・HUD 表示
 *   - ページ側アクションの実行
 *   - フォント / 文字サイズ / 簡易ダークモードの適用
 */
(() => {
  'use strict';
  if (window.top !== window) return;
  // 拡張機能を更新・再インストールすると、開いていたタブの content script は拡張機能と通信できなくなり（orphan）、
  // 古い判定・古い設定のまま動き続ける。更新時は background が新しい content script を入れ直すので、
  // 古い方は後を譲って止まる（ページを再読み込みしなくても新しい版になる）
  const TAKEOVER = 'ubiup:takeover';
  const prev = window.__ubiupInstance;
  if (prev && prev.alive()) return; // 同じ拡張機能の content script がすでに動いている
  if (window.__ubiupLoaded && !prev) return; // 1.4.3 以前の古い版が残っている（再読み込みまでそのまま）
  if (prev) prev.shutdown();
  // 別の world で動いている古い版にも知らせる
  document.dispatchEvent(new CustomEvent(TAKEOVER));
  // 1.4.3 以前の古い版は止められない。二重に動かないよう、入れ直しのときは何もしない
  if (globalThis.__ubiupReinject && document.querySelector('ubiup-root')) return;
  window.__ubiupLoaded = true;

  const U = globalThis.UbiUp;
  const I = globalThis.UbiUpI18n || { t: (x, v) => (v ? x.replace(/\{(\w+)\}/g, (m, k) => v[k]) : x), setLang: () => 'ja' };
  const t = (x, v) => I.t(x, v);
  const HOST_TAG = 'ubiup-root';
  const KEY = 'settings';
  const host = location.hostname || location.protocol;

  let S = U.normalizeSettings({});
  let ready = false;
  let dead = false;

  /** 拡張機能と通信できるか（更新・削除されると false）。読み込んだときの runtime を見る */
  const RUNTIME = chrome.runtime;
  function alive() {
    try {
      return !dead && !!(RUNTIME && RUNTIME.id);
    } catch (e) {
      return false;
    }
  }

  // ---------------------------------------------------------------- settings
  const site = () => S.sites[host] || {};
  const gestureActive = () => !dead && S.gesture.enabled && site().gesture !== false;
  const fabVisible = () => gestureActive() && S.gesture.fab && site().fab !== false;
  const directActive = () => S.gesture.direct && site().direct !== false;
  const fontActive = () => (site().font !== undefined ? site().font : S.font.enabled);
  const colorActive = () => (site().color !== undefined ? site().color : S.color.enabled);
  const colorTheme = () => U.colorThemeById(S, site().colorTheme || S.color.theme) || U.colorThemeById(S, 'dark');
  const effectiveScale = () => {
    const s = site();
    if (s.scale) return s.scale;
    return fontActive() ? S.font.scale : 100;
  };

  async function loadSettings() {
    try {
      const r = await chrome.storage.local.get(KEY);
      S = U.normalizeSettings(r[KEY]);
    } catch (e) {
      S = U.normalizeSettings({});
    }
    I.setLang(S.uiLang);
  }

  async function saveSettings(mutate) {
    const r = await chrome.storage.local.get(KEY);
    const st = U.normalizeSettings(r[KEY]);
    mutate(st);
    S = st;
    applyAll();
    await chrome.storage.local.set({ [KEY]: st });
  }

  function saveSite(patch) {
    return saveSettings((st) => {
      const cur = Object.assign({}, st.sites[host] || {}, patch);
      for (const k of Object.keys(cur)) if (cur[k] === undefined || cur[k] === null) delete cur[k];
      if (Object.keys(cur).length) st.sites[host] = cur;
      else delete st.sites[host];
    });
  }

  // ---------------------------------------------------------------- viewport
  function vp() {
    const v = window.visualViewport;
    if (v) return { x: v.offsetLeft, y: v.offsetTop, w: v.width, h: v.height, scale: v.scale || 1 };
    return { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight, scale: 1 };
  }

  // ---------------------------------------------------------------- UI (shadow DOM)
  let rootEl = null;
  let shadow = null;
  const ui = {};

  const UI_CSS = `
    :host { all: initial; position: fixed !important; left: 0 !important; top: 0 !important;
            width: 0 !important; height: 0 !important; z-index: 2147483647 !important;
            display: block !important; }
    @media print { :host { display: none !important; } }
    * { box-sizing: border-box; }
    canvas { position: fixed; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; display: none; }
    .hud { position: fixed; transform: translateX(-50%); pointer-events: none; display: none;
           background: var(--u-hud-bg, rgba(20,20,24,.86)); color: var(--u-hud-fg, #fff); border-radius: 12px; padding: .45em .9em;
           border: 1px solid var(--u-hud-border, transparent);
           font: 600 16px/1.35 system-ui, -apple-system, "Noto Sans JP", sans-serif; white-space: nowrap;
           box-shadow: 0 4px 18px rgba(0,0,0,.3); text-align: center; letter-spacing: 0; }
    .hud .arrows { font-size: 1.35em; letter-spacing: .08em; display: block; color: var(--u-accent, inherit); }
    .hud .label { font-size: .85em; opacity: .9; display: block; }
    .hud.none .label { opacity: .6; }
    .fab { position: fixed; border-radius: 50%; display: none; touch-action: none; user-select: none;
           -webkit-user-select: none; -webkit-tap-highlight-color: transparent; cursor: pointer;
           background: var(--u-fab-bg, #1f2430); box-shadow: 0 3px 10px rgba(0,0,0,.35); border: 2px solid var(--u-fab-border, rgba(255,255,255,.75));
           align-items: center; justify-content: center; }
    .fab svg { width: 58%; height: 58%; pointer-events: none; stroke: var(--u-fab-fg, #fff); }
    .fab.moving { outline: 3px dashed #ff6a00; outline-offset: 3px; opacity: 1 !important; }
    .pad { position: fixed; left: 0; top: 0; width: 100%; height: 100%; display: none; touch-action: none;
           background: rgba(10,12,20,.18); -webkit-tap-highlight-color: transparent; }
    .pad .hint { position: fixed; transform: translateX(-50%); pointer-events: none; color: var(--u-hud-fg, #fff);
           background: var(--u-hint-bg, rgba(20,20,24,.7)); border-radius: 999px; padding: .35em 1em;
           font: 500 14px/1.4 system-ui, "Noto Sans JP", sans-serif; white-space: nowrap; }
  `;

  const FAB_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M5 17 L5 7 L12 7"/><path d="M9.5 4.5 L12 7 L9.5 9.5"/><path d="M12 17 L19 17"/><path d="M16.5 14.5 L19 17 L16.5 19.5"/></svg>`;

  function ensureUI() {
    if (dead || rootEl && rootEl.isConnected) return;
    if (!rootEl) {
      rootEl = document.createElement(HOST_TAG);
      shadow = rootEl.attachShadow({ mode: 'closed' });
      shadow.innerHTML = `<style>${UI_CSS}</style>
        <canvas></canvas>
        <div class="pad"><div class="hint"></div></div>
        <div class="hud"><span class="arrows"></span><span class="label"></span></div>
        <div class="fab" role="button">${FAB_SVG}</div>`;
      ui.canvas = shadow.querySelector('canvas');
      ui.ctx = ui.canvas.getContext('2d');
      ui.hud = shadow.querySelector('.hud');
      ui.hudArrows = shadow.querySelector('.hud .arrows');
      ui.hudLabel = shadow.querySelector('.hud .label');
      ui.fab = shadow.querySelector('.fab');
      ui.pad = shadow.querySelector('.pad');
      ui.padHint = shadow.querySelector('.pad .hint');
      bindFab();
      bindPad();
    }
    localizeUI();
    applyUiColors();
    (document.documentElement || document).appendChild(rootEl);
  }

  /** ジェスチャーの表示色。「配色に合わせる」で、そのサイトに配色を当てているときは配色の色を使う */
  function gestureColors() {
    if (S.gesture.uiColors === 'theme' && colorActive()) {
      const th = colorTheme();
      const c = U.completeColors(th.colors, th.type);
      return {
        trail: c.link,
        vars: {
          '--u-accent': c.link,
          '--u-hud-bg': `color-mix(in srgb, ${c.bg} 94%, transparent)`,
          '--u-hud-fg': c.fg,
          '--u-hud-border': c.border,
          '--u-hint-bg': `color-mix(in srgb, ${c.bg} 85%, transparent)`,
          '--u-fab-bg': c.buttonBg,
          '--u-fab-fg': c.buttonFg,
          '--u-fab-border': `color-mix(in srgb, ${c.buttonFg} 70%, transparent)`
        }
      };
    }
    return { trail: S.gesture.trailColor, vars: null };
  }
  const UI_VARS = ['--u-accent', '--u-hud-bg', '--u-hud-fg', '--u-hud-border', '--u-hint-bg', '--u-fab-bg', '--u-fab-fg', '--u-fab-border'];
  function applyUiColors() {
    if (!rootEl) return;
    const { vars } = gestureColors();
    for (const k of UI_VARS) {
      if (vars) rootEl.style.setProperty(k, vars[k]);
      else rootEl.style.removeProperty(k);
    }
  }

  function localizeUI() {
    if (!ui.padHint) return;
    ui.padHint.textContent = t('ジェスチャーを描いてください（タップで閉じる）');
    ui.fab.setAttribute('aria-label', t('UbiUp ジェスチャー'));
  }

  // ---------------------------------------------------------------- trail
  let trailRatio = 1;
  function trailBegin(x, y) {
    if (!S.gesture.showTrail) return;
    const c = ui.canvas;
    c.style.display = 'block';
    const r = c.getBoundingClientRect();
    const v = vp();
    trailRatio = Math.min(3, Math.max(1, (window.devicePixelRatio || 1) * v.scale));
    c.width = Math.max(1, Math.round(r.width * trailRatio));
    c.height = Math.max(1, Math.round(r.height * trailRatio));
    const ctx = ui.ctx;
    ctx.setTransform(trailRatio, 0, 0, trailRatio, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = gestureColors().trail;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = S.gesture.trailWidth / v.scale;
    ctx.beginPath();
    ctx.moveTo(x, y);
    // 開始位置のリング（ジェスチャーが始まったことを示す）
    if (S.gesture.startFeedback === 'show') {
      ctx.save();
      ctx.beginPath();
      ctx.lineWidth = 2 / v.scale;
      ctx.arc(x, y, 18 / v.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.moveTo(x, y);
    trailLast = { x, y };
  }
  let trailLast = null;
  function trailMove(x, y) {
    if (!S.gesture.showTrail || !trailLast) return;
    const ctx = ui.ctx;
    ctx.beginPath();
    ctx.moveTo(trailLast.x, trailLast.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    trailLast = { x, y };
  }
  function trailEnd() {
    trailLast = null;
    if (!ui.canvas) return;
    ui.ctx.setTransform(1, 0, 0, 1, 0, 0);
    ui.ctx.clearRect(0, 0, ui.canvas.width, ui.canvas.height);
    ui.canvas.style.display = 'none';
  }

  // ---------------------------------------------------------------- HUD
  let hudTimer = 0;
  function placeHud() {
    const v = vp();
    ui.hud.style.left = v.x + v.w / 2 + 'px';
    ui.hud.style.top = v.y + 56 / v.scale + 'px';
    ui.hud.style.fontSize = 16 / v.scale + 'px';
  }
  function hudGesture(g) {
    if (!S.gesture.showHud || !ui.hud) return;
    // 開始の通知を表示しない設定では、方向が出るまで（長押しのみの間）表示しない
    if (S.gesture.startFeedback !== 'show' && /^H*$/.test(g || '')) return;
    clearTimeout(hudTimer);
    placeHud();
    const gctx = session ? session.ctx : null;
    const b = U.findBinding(S, g, gctx);
    ui.hudArrows.textContent = U.gestureToArrows(g) || '・';
    const where = gctx && gctx.link ? t('リンク: {host}', { host: shortHost(gctx.link) }) : gctx && gctx.image ? t('画像') : '';
    const onlyOnLink = !b && g ? linkOnlyBinding(g, gctx) : null;
    ui.hudLabel.textContent = g
      ? (b ? actionLabel(b)
        : onlyOnLink ? t('リンクの上でのみ: {a}', { a: actionLabel(onlyOnLink) })
          : /^H+$/.test(g) ? (where ? t('{where}（そのまま描けます）', { where }) : t('そのまま描けます')) : t('（未割り当て）'))
      : where;
    ui.hud.classList.toggle('none', !b);
    ui.hud.style.display = 'block';
  }
  function shortHost(u) {
    try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
  }

  /** ジェスチャーを始めた位置のリンク・画像 */
  function targetContext(el) {
    const ctx = { link: '', linkText: '', image: '' };
    if (!el || el.nodeType !== 1 || !el.closest) return ctx;
    const a = el.closest('a[href], area[href]');
    if (a) {
      let href = a.href;
      if (href && typeof href === 'object') {
        try { href = new URL(href.baseVal, location.href).href; } catch (e) { href = ''; } // SVG の <a>
      }
      if (U.isSafeUrl(href)) {
        ctx.link = href;
        ctx.linkText = (a.innerText || a.textContent || '').trim().slice(0, 500);
      }
    }
    let img = el.closest('img');
    if (!img && /^(PICTURE|FIGURE|A)$/.test(el.tagName)) img = el.querySelector('img');
    if (img) {
      const src = img.currentSrc || img.src;
      if (U.isSafeUrl(src)) ctx.image = src;
    }
    return ctx;
  }
  function contextAt(x, y) {
    const list = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
    const el = list.find((n) => n !== rootEl && n !== document.documentElement && !(rootEl && rootEl.contains(n)));
    return targetContext(el);
  }

  function hudMessage(text, ms, vars) {
    text = t(text, vars);
    ensureUI();
    clearTimeout(hudTimer);
    placeHud();
    ui.hudArrows.textContent = '';
    ui.hudArrows.style.display = 'none';
    ui.hudLabel.textContent = text;
    ui.hud.classList.remove('none');
    ui.hud.style.display = 'block';
    hudTimer = setTimeout(hudHide, ms || 1200);
  }
  function hudFlash(ms) {
    clearTimeout(hudTimer);
    hudTimer = setTimeout(hudHide, ms || 700);
  }
  function hudHide() {
    if (!ui.hud) return;
    ui.hud.style.display = 'none';
    ui.hudArrows.style.display = '';
  }
  function actionLabel(b) {
    return U.actionLabel(b.action);
  }

  /** 振動。ページを一度もタップしていない間はブラウザが振動を拒否する（警告がコンソールに出る）ので呼ばない */
  function canVibrate() {
    if (!navigator.vibrate) return false;
    const ua = navigator.userActivation;
    return !ua || ua.hasBeenActive;
  }
  function buzz(force) {
    if ((force || S.gesture.vibrate) && canVibrate()) {
      try { navigator.vibrate(force ? 20 : 12); } catch (e) { /* ignore */ }
    }
  }

  // ---------------------------------------------------------------- gesture session
  const rec = new U.Recognizer({});
  let session = null; // { source, moved }

  function beginGesture(source, x, y, ctx) {
    ensureUI();
    rec.minStroke = S.gesture.minStroke;
    rec.maxStrokes = S.gesture.maxStrokes;
    rec.start(x, y);
    session = { source, moved: false, hx: x, hy: y, ctx: ctx || { link: '', linkText: '', image: '' } };
    trailBegin(x, y);
    if (S.gesture.showHud) hudGesture('');
    if (S.gesture.startFeedback === 'vibrate') buzz(true);
    armHold();
  }
  /** 指を止めたまま holdMs 経過したら「長押し」を追加 */
  let holdTimer = 0;
  function armHold() {
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      if (session && rec.hold()) {
        hudGesture(rec.gesture);
        buzz();
      }
    }, S.gesture.holdMs);
  }
  function addHold() {
    if (session && rec.hold()) hudGesture(rec.gesture);
  }
  function moveGesture(x, y) {
    if (!session) return;
    const v = vp();
    const changed = rec.move(x, y, v.scale);
    if (rec.travel > 8 && !session.moved) {
      session.moved = true;
      // 描き始めたら文字選択を止める（動かすまでは標準の長押し選択を妨げない）
      document.documentElement.style.setProperty('-webkit-user-select', 'none', 'important');
    }
    if (Math.hypot(x - session.hx, y - session.hy) * v.scale > 6) {
      session.hx = x;
      session.hy = y;
      armHold();
    }
    trailMove(x, y);
    if (changed) {
      hudGesture(rec.gesture);
      buzz();
    }
  }
  function endGesture(execute) {
    if (!session) return '';
    clearTimeout(holdTimer);
    if (execute) rec.finish(); // 描き終わりの短いストロークも拾う
    const g = rec.gesture;
    const moved = session.moved;
    const gctx = session.ctx;
    session = null;
    trailEnd();
    document.documentElement.style.removeProperty('-webkit-user-select');
    if (execute && g) {
      runGesture(g, gctx);
      hudFlash(800);
    } else if (execute && moved && rec.overflow) {
      hudMessage('ジェスチャーが長すぎます', 900);
    } else {
      hudHide();
    }
    return moved ? g || '?' : '';
  }

  // 直後の click を 1 回だけ握りつぶす（ジェスチャー終了時のリンク誤タップ防止）
  function swallowNextClick() {
    const kill = (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };
    window.addEventListener('click', kill, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', kill, { capture: true }), 450);
  }

  // ---------------------------------------------------------------- page touch (long press / edge)
  let touch = null; // { id, x, y, armed, timer }
  const SLOP = 10; // 画面 px

  function inOurUI(e) {
    return rootEl && e.composedPath && e.composedPath().includes(rootEl);
  }

  function onTouchStart(e) {
    if (!ready || !gestureActive() || session && session.source !== 'touch') return;
    if (!alive()) return shutdown();
    if (inOurUI(e)) return;
    // 文字選択モード中は UbiUp のタッチ操作を一時停止
    if (Date.now() < selectModeUntil) return;
    if (e.touches.length !== 1) {
      cancelTouch();
      return;
    }
    const t = e.touches[0];
    cancelTouch();
    touch = { id: t.identifier, x: t.clientX, y: t.clientY, lx: t.clientX, ly: t.clientY, armed: false, timer: 0 };
    const startEl = (e.composedPath && e.composedPath()[0]) || e.target;
    // 入力欄の上では長押し（貼り付けメニュー等）を妨げない
    if (startEl && startEl.closest && startEl.closest(EDITABLE)) {
      touch.ctx = targetContext(null);
      touch.direct = false;
      return;
    }
    touch.ctx = targetContext(startEl);
    const v = vp();
    const sx = (t.clientX - v.x) * v.scale;
    const sw = v.w * v.scale;
    if (S.gesture.edge && (sx <= S.gesture.edgeWidth || sx >= sw - S.gesture.edgeWidth)) {
      touch.armed = true;
      beginGesture('touch', t.clientX, t.clientY, touch.ctx);
      return;
    }
    // 指1本でそのまま描く: 横方向に動かし始めたらジェスチャー（判定は最初の touchmove で行う）
    touch.direct = directActive() && !blocksDirect(e.target);
    if (S.gesture.longpress) {
      touch.longpress = true;
      touch.timer = setTimeout(armLongPress, S.gesture.longpressMs);
    }
  }

  /** 長押しでジェスチャーを開始（タイマー、またはブラウザの長押しの合図で呼ばれる） */
  function armLongPress() {
    if (!touch || touch.armed || !touch.longpress) return false;
    clearTimeout(touch.timer);
    touch.armed = true;
    if (S.gesture.startFeedback === 'show') buzz();
    beginGesture('touch', touch.lx, touch.ly, touch.ctx);
    addHold(); // 長押しで始めたジェスチャーは「長押し」から始まる
    // 描き始めるまでの猶予。この間はブラウザの長押しより UbiUp を優先する
    if (S.gesture.drawWindowMs > 0) {
      touch.inWindow = true;
      touch.win = setTimeout(onDrawWindowEnd, S.gesture.drawWindowMs);
    }
    return true;
  }

  const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
  const DIRECT_DECIDE = 6; // この距離（画面 px）動いた時点で方向を判定
  const DIRECT_RATIO = 1.2; // 横 > 縦 × この比率なら横方向とみなす
  const NO_DIRECT_TAGS = /^(INPUT|TEXTAREA|SELECT|OPTION|VIDEO|AUDIO|CANVAS|IFRAME|EMBED|OBJECT)$/;

  /** 横方向のドラッグをページ側が使う場所では「そのまま描く」を使わない */
  function blocksDirect(target) {
    const root = document.documentElement;
    const v = window.visualViewport;
    // ピンチで拡大中（横スクロールで見回す必要がある）
    if (v && v.width < root.clientWidth - 2) return true;
    // ページ自体が横スクロールする
    if (root.scrollWidth > root.clientWidth + 8 && getComputedStyle(document.body || root).overflowX !== 'hidden') return true;
    // 文字列を選択中（選択範囲の調整と競合する）
    const sel = window.getSelection && window.getSelection();
    if (sel && !sel.isCollapsed && String(sel).trim()) return true;
    for (let el = target; el && el.nodeType === 1 && el !== root; el = el.parentElement) {
      if (NO_DIRECT_TAGS.test(el.tagName) || el.isContentEditable) return true;
      const cs = getComputedStyle(el);
      const ta = cs.touchAction;
      // カルーセル等が横スワイプを自前で扱う（touch-action: pan-y / none など）
      if (ta && ta !== 'auto' && ta !== 'manipulation' && !ta.includes('pan-x')) return true;
      // 横スクロールできる要素（表、コード、横並びリスト等）
      if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 1) return true;
      if (el.draggable && el.tagName !== 'A' && el.tagName !== 'IMG') return true;
    }
    return false;
  }

  function findTouch(list) {
    if (!touch) return null;
    for (const t of list) if (t.identifier === touch.id) return t;
    return null;
  }

  function onTouchMove(e) {
    if (!touch) return;
    if (e.touches.length > 1) {
      cancelTouch();
      return;
    }
    const t = findTouch(e.changedTouches);
    if (!t) return;
    touch.lx = t.clientX;
    touch.ly = t.clientY;
    if (!touch.armed) {
      const v = vp();
      const dx = (t.clientX - touch.x) * v.scale;
      const dy = (t.clientY - touch.y) * v.scale;
      const dist = Math.hypot(dx, dy);
      if (touch.direct && !touch.decided && dist >= DIRECT_DECIDE) {
        touch.decided = true;
        if (Math.abs(dx) > Math.abs(dy) * DIRECT_RATIO) {
          clearTimeout(touch.timer);
          touch.armed = true;
          beginGesture('touch', touch.x, touch.y, touch.ctx);
          if (e.cancelable) e.preventDefault();
          moveGesture(t.clientX, t.clientY);
          return;
        }
      }
      if (dist > SLOP) cancelTouch();
      return;
    }
    if (e.cancelable) e.preventDefault();
    moveGesture(t.clientX, t.clientY);
    if (session && session.moved && touch.inWindow) {
      // 描き始めたら猶予は不要（離すまでジェスチャー）
      clearTimeout(touch.win);
      touch.inWindow = false;
    }
  }

  /** 猶予内に描き始めなかった */
  function onDrawWindowEnd() {
    if (!touch || !touch.armed || (session && session.moved)) return;
    const { lx, ly, menuBlocked } = touch;
    const overText = isOverText(lx, ly);
    cancelTouch();
    // ブラウザの長押しを止めていた場合は、代わりに指の位置の単語を選択する
    if (menuBlocked && S.gesture.holdPriority === 'text' && overText) selectWordAt(lx, ly);
    else hudHide();
  }

  function selectWordAt(x, y) {
    const r = document.caretRangeFromPoint && document.caretRangeFromPoint(x, y);
    if (!r) return;
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    try {
      sel.modify('move', 'backward', 'word');
      sel.modify('extend', 'forward', 'word');
    } catch (e) { /* ignore */ }
    if (hasSelection()) {
      buzz();
      hudMessage('文字を選択しました', 900);
    }
  }

  function onTouchEnd(e) {
    if (!touch) return;
    const t = findTouch(e.changedTouches);
    if (!t) return;
    clearTimeout(touch.timer);
    clearTimeout(touch.win);
    const armed = touch.armed;
    touch = null;
    if (!armed) return;
    const moved = session && session.moved;
    if (moved) {
      if (e.cancelable) e.preventDefault();
      swallowNextClick();
    }
    endGesture(true);
  }

  function cancelTouch() {
    if (!touch) return;
    clearTimeout(touch.timer);
    clearTimeout(touch.win);
    const armed = touch.armed;
    touch = null;
    if (armed && session && session.source === 'touch') endGesture(false);
  }

  /** 指の位置に選択できる文字があるか（文字の上で押し続けたら標準の文字選択を優先するため） */
  function isOverText(x, y) {
    let r = null;
    try {
      if (document.caretRangeFromPoint) r = document.caretRangeFromPoint(x, y);
      else if (document.caretPositionFromPoint) {
        const p = document.caretPositionFromPoint(x, y);
        if (p) r = { startContainer: p.offsetNode, startOffset: p.offset };
      }
    } catch (e) { return false; }
    if (!r || !r.startContainer || r.startContainer.nodeType !== 3) return false;
    const node = r.startContainer;
    const text = node.nodeValue || '';
    const parent = node.parentElement;
    if (!parent || !text.trim()) return false;
    if (getComputedStyle(parent).userSelect === 'none') return false;
    const range = document.createRange();
    for (const o of [r.startOffset - 1, r.startOffset]) {
      if (o < 0 || o >= text.length || /\s/.test(text[o])) continue;
      range.setStart(node, o);
      range.setEnd(node, o + 1);
      for (const rc of range.getClientRects()) {
        if (x >= rc.left - 3 && x <= rc.right + 3 && y >= rc.top - 3 && y <= rc.bottom + 3) return true;
      }
    }
    return false;
  }
  function hasSelection() {
    const sel = window.getSelection && window.getSelection();
    return !!(sel && !sel.isCollapsed && String(sel).trim());
  }

  // 「文字選択モード」: 一定時間 UbiUp のタッチ操作を止め、標準の長押し選択を使えるようにする
  //   10 秒以内に選択しなければ終了。選択した場合は選択を解除するまで続く
  let selectModeUntil = 0;
  let selectModeTimer = 0;
  let selectModeSeen = false;
  function onSelectModeChange() {
    if (hasSelection()) {
      selectModeSeen = true;
      selectModeUntil = Infinity;
    } else if (selectModeSeen) {
      endSelectMode();
    }
  }
  function startSelectMode() {
    endSelectMode();
    selectModeUntil = Date.now() + 10000;
    selectModeSeen = false;
    hudMessage('文字選択モード：長押しで文字を選択できます', 1800);
    document.addEventListener('selectionchange', onSelectModeChange);
    selectModeTimer = setTimeout(() => { if (!selectModeSeen) endSelectMode(); }, 10000);
  }
  function endSelectMode() {
    selectModeUntil = 0;
    selectModeSeen = false;
    clearTimeout(selectModeTimer);
    document.removeEventListener('selectionchange', onSelectModeChange);
  }

  const MENU_TARGET = 'a[href], img, video, audio, input, textarea, select, [contenteditable=""], [contenteditable="true"]';

  function onContextMenu(e) {
    if (!touch) return;
    // 重いページではタイマーが遅れ、ブラウザの長押しが先に届くことがある。
    // そのときはブラウザの長押しを合図に、ここで長押しジェスチャーを開始する
    if (!touch.armed && !armLongPress()) return;
    if (session && session.moved) {
      e.preventDefault();
      return;
    }
    // 動かさずに長押しを続けた:
    //  長押しで始まるジェスチャーが割り当て済みなら UbiUp を優先（リンク・画像などの上は設定に従う）
    const t = e.target && e.target.closest ? e.target : null;
    const onMenuTarget = t && t.closest(MENU_TARGET);
    // 描き始めるまでの猶予中は UbiUp を優先（リンク・画像などの上は設定に従う）
    if (touch.inWindow) {
      if (S.gesture.menuOnLinks && onMenuTarget) {
        cancelTouch();
        return;
      }
      e.preventDefault();
      touch.menuBlocked = true;
      return;
    }
    const keepSelect = S.gesture.holdPriority === 'text' && (isOverText(touch.lx, touch.ly) || hasSelection());
    if (U.hasHoldStart(S) && !(S.gesture.menuOnLinks && onMenuTarget) && !keepSelect) {
      e.preventDefault();
      return;
    }
    // それ以外はブラウザ標準の長押しメニュー（リンクを開く・文字選択など）を優先
    cancelTouch();
  }

  window.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
  window.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
  window.addEventListener('touchend', onTouchEnd, { capture: true, passive: false });
  window.addEventListener('touchcancel', cancelTouch, { capture: true, passive: true });
  window.addEventListener('contextmenu', onContextMenu, { capture: true });
  window.addEventListener('selectstart', (e) => { if (session && session.moved) e.preventDefault(); }, true);

  // ---------------------------------------------------------------- floating button
  let fabState = null; // { id, x, y, mode: 'press'|'gesture'|'move', timer }

  function placeFab() {
    if (!ui.fab) return;
    if (!fabVisible() || padOpen) {
      ui.fab.style.display = 'none';
      return;
    }
    const v = vp();
    const g = S.gesture;
    const size = g.fabSize / v.scale;
    const ox = g.fabX / v.scale;
    const oy = g.fabY / v.scale;
    const left = g.fabCorner.includes('l') ? v.x + ox : v.x + v.w - ox - size;
    const top = g.fabCorner.includes('t') ? v.y + oy : v.y + v.h - oy - size;
    Object.assign(ui.fab.style, {
      display: 'flex',
      width: size + 'px',
      height: size + 'px',
      left: left + 'px',
      top: top + 'px',
      opacity: String(g.fabOpacity),
      borderWidth: 2 / v.scale + 'px'
    });
  }

  function bindFab() {
    const fab = ui.fab;
    fab.addEventListener('pointerdown', (e) => {
      if (fabState) return;
      e.preventDefault();
      e.stopPropagation();
      try { fab.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      fabState = { id: e.pointerId, x: e.clientX, y: e.clientY, mode: 'press', timer: 0 };
      fabState.timer = setTimeout(() => {
        if (!fabState || fabState.mode !== 'press') return;
        fabState.mode = 'move';
        fab.classList.add('moving');
        buzz();
        hudMessage('ドラッグしてボタンを移動', 1500);
      }, 650);
    });
    fab.addEventListener('pointermove', (e) => {
      if (!fabState || e.pointerId !== fabState.id) return;
      e.preventDefault();
      const v = vp();
      if (fabState.mode === 'press') {
        if (Math.hypot(e.clientX - fabState.x, e.clientY - fabState.y) * v.scale > SLOP) {
          clearTimeout(fabState.timer);
          fabState.mode = 'gesture';
          beginGesture('fab', fabState.x, fabState.y);
          moveGesture(e.clientX, e.clientY);
        }
      } else if (fabState.mode === 'gesture') {
        moveGesture(e.clientX, e.clientY);
      } else if (fabState.mode === 'move') {
        const size = S.gesture.fabSize / v.scale;
        fab.style.left = e.clientX - size / 2 + 'px';
        fab.style.top = e.clientY - size / 2 + 'px';
      }
    });
    const finish = (e, cancelled) => {
      if (!fabState || e.pointerId !== fabState.id) return;
      clearTimeout(fabState.timer);
      const st = fabState;
      fabState = null;
      fab.classList.remove('moving');
      if (st.mode === 'gesture') {
        endGesture(!cancelled);
      } else if (st.mode === 'press' && !cancelled) {
        openPad();
      } else if (st.mode === 'move' && !cancelled) {
        saveFabPosition(e.clientX, e.clientY);
      } else {
        placeFab();
      }
    };
    fab.addEventListener('pointerup', (e) => finish(e, false));
    fab.addEventListener('pointercancel', (e) => finish(e, true));
    fab.addEventListener('contextmenu', (e) => e.preventDefault());
    fab.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
  }

  function saveFabPosition(cx, cy) {
    const v = vp();
    const sx = (cx - v.x) * v.scale;
    const sy = (cy - v.y) * v.scale;
    const W = v.w * v.scale;
    const H = v.h * v.scale;
    const half = S.gesture.fabSize / 2;
    const horiz = sx < W / 2 ? 'l' : 'r';
    const vert = sy < H / 2 ? 't' : 'b';
    const fabX = Math.round(Math.max(0, horiz === 'l' ? sx - half : W - sx - half));
    const fabY = Math.round(Math.max(0, vert === 't' ? sy - half : H - sy - half));
    saveSettings((st) => {
      st.gesture.fabCorner = vert + horiz;
      st.gesture.fabX = fabX;
      st.gesture.fabY = fabY;
    });
  }

  // ---------------------------------------------------------------- gesture pad (tap the button)
  let padOpen = false;
  let padPointer = null;

  function openPad() {
    ensureUI();
    padOpen = true;
    const v = vp();
    ui.padHint.style.left = v.x + v.w / 2 + 'px';
    ui.padHint.style.top = v.y + v.h - 90 / v.scale + 'px';
    ui.padHint.style.fontSize = 14 / v.scale + 'px';
    ui.pad.style.display = 'block';
    placeFab();
  }
  function closePad() {
    padOpen = false;
    padPointer = null;
    if (ui.pad) ui.pad.style.display = 'none';
    placeFab();
  }

  function bindPad() {
    const pad = ui.pad;
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (padPointer !== null) return;
      padPointer = e.pointerId;
      try { pad.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      beginGesture('pad', e.clientX, e.clientY, contextAt(e.clientX, e.clientY));
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== padPointer) return;
      e.preventDefault();
      moveGesture(e.clientX, e.clientY);
    });
    const up = (e, cancelled) => {
      if (e.pointerId !== padPointer) return;
      padPointer = null;
      closePad();
      endGesture(!cancelled);
    };
    pad.addEventListener('pointerup', (e) => up(e, false));
    pad.addEventListener('pointercancel', (e) => up(e, true));
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  let vpRaf = 0;
  const onViewport = () => {
    if (vpRaf) return;
    vpRaf = requestAnimationFrame(() => {
      vpRaf = 0;
      placeFab();
    });
  };
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', onViewport);
    window.visualViewport.addEventListener('scroll', onViewport);
  }
  window.addEventListener('resize', onViewport);

  // ---------------------------------------------------------------- actions
  /** リンク（画像）の上でだけ使える割り当て。リンク以外で描いたときの案内用 */
  function linkOnlyBinding(g, gctx) {
    if (gctx && gctx.link && gctx.image) return null;
    const lb = U.findBinding(S, g, { link: 'x', linkText: '', image: 'x' });
    return lb && U.scopeOf(lb) === 'link' ? lb : null;
  }

  function runGesture(g, gctx) {
    const b = U.findBinding(S, g, gctx);
    if (!b || b.action === 'none') {
      const lb = !b && linkOnlyBinding(g, gctx);
      if (lb) {
        const a = U.ACTION_MAP[lb.action];
        hudMessage(a && a.target === 'image' ? '画像の上で描いてください' : 'リンクの上で描いてください', 1400);
      }
      return;
    }
    runBinding(b, gctx);
  }

  function sendBg(msg) {
    return chrome.runtime.sendMessage(msg).then((res) => {
      if (res && res.message) hudMessage(res.message, undefined, res.vars);
      return res;
    }).catch(() => hudMessage('拡張機能との通信に失敗しました'));
  }

  /** mode: 'current' | 'new' | 'bg'（バックグラウンドのタブ） */
  function openUrl(url, mode) {
    if (!U.isSafeUrl(url)) {
      hudMessage('開けない URL です');
      return;
    }
    if (mode === 'new' || mode === 'bg') {
      sendBg({ type: 'open', url, active: mode !== 'bg' }).then((res) => {
        if (mode === 'bg' && res && res.ok && !res.message) hudMessage('バックグラウンドで開きました', 900);
      });
    } else {
      location.href = url;
    }
  }

  function copyText(text, done) {
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.documentElement.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      hudMessage(ok ? done : 'コピーできませんでした');
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => hudMessage(done), fallback);
    } else {
      fallback();
    }
  }

  function scrollTarget() {
    return document.scrollingElement || document.documentElement;
  }

  function parentUrl() {
    const u = new URL(location.href);
    u.hash = '';
    if (u.search) {
      u.search = '';
      return u.href;
    }
    let p = u.pathname;
    if (p === '/' || p === '') return null;
    p = p.endsWith('/') ? p.replace(/[^/]+\/$/, '') : p.replace(/[^/]*$/, '');
    u.pathname = p || '/';
    return u.href;
  }

  const contentActions = {
    back: () => history.back(),
    forward: () => history.forward(),
    reload: () => location.reload(),
    stop: () => { window.stop(); hudMessage('読み込みを中止しました'); },
    go_up: () => {
      const u = parentUrl();
      if (u) location.href = u;
      else hudMessage('これ以上、上の階層はありません');
    },
    scroll_top: () => scrollTarget().scrollTo({ top: 0, behavior: 'smooth' }),
    scroll_bottom: () => scrollTarget().scrollTo({ top: scrollTarget().scrollHeight, behavior: 'smooth' }),
    page_up: () => window.scrollBy({ top: -vp().h * 0.85, behavior: 'smooth' }),
    page_down: () => window.scrollBy({ top: vp().h * 0.85, behavior: 'smooth' }),
    copy_url: () => copyText(location.href, 'URL をコピーしました'),
    copy_title_url: () => copyText(`${document.title}\n${location.href}`, 'タイトルと URL をコピーしました'),
    share: () => {
      if (navigator.share) {
        navigator.share({ title: document.title, url: location.href }).catch(() => {});
      } else {
        copyText(location.href, '共有に未対応のため URL をコピーしました');
      }
    },
    fullscreen: () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen().catch(() => hudMessage('全画面にできませんでした'));
    },
    dark_toggle: () => saveSite({ dark: site().dark ? undefined : true }),
    color_toggle: () => {
      const next = !colorActive();
      saveSite({ color: next === S.color.enabled ? undefined : next });
      hudMessage(next ? '配色: ON（{name}）' : '配色: OFF', 1100, { name: colorTheme().name });
    },
    color_next: () => {
      const list = U.colorThemes(S);
      const cur = colorActive() ? colorTheme().id : '';
      const i = list.findIndex((x) => x.id === cur);
      const next = list[(i + 1) % list.length];
      saveSite({
        colorTheme: next.id === S.color.theme ? undefined : next.id,
        color: S.color.enabled ? undefined : true
      });
      hudMessage('配色: {name}', 1100, { name: next.name });
    },
    translate: () => {
      const tl = (navigator.language || 'ja').split('-')[0];
      openUrl(`https://translate.google.com/translate?sl=auto&tl=${tl}&u=${encodeURIComponent(location.href)}`, false);
    },
    search_selection: (b) => {
      const sel = String(window.getSelection ? window.getSelection() : '').trim();
      if (!sel) {
        hudMessage('文字列が選択されていません');
        return;
      }
      const tpl = b.param || 'https://www.google.com/search?q=%s';
      openUrl(U.expandTemplate(tpl, ctx(sel)), b.open);
    },
    open_url: (b) => {
      if (!b.param) {
        hudMessage('URL が設定されていません');
        return;
      }
      openUrl(U.expandTemplate(b.param, ctx()), b.open);
    },
    font_toggle: () => {
      const next = !fontActive();
      saveSite({ font: next === S.font.enabled ? undefined : next });
      hudMessage(next ? 'カスタムフォント: ON' : 'カスタムフォント: OFF', 900);
    },
    font_bigger: () => stepScale(10),
    font_smaller: () => stepScale(-10),
    font_reset: () => {
      saveSite({ scale: undefined });
      hudMessage('文字サイズを戻しました', 900);
    },
    gesture_site_off: () => {
      saveSite({ gesture: false });
      hudMessage('このサイトのジェスチャーを無効にしました（ポップアップで戻せます）', 2200);
    },
    link_open: (b, g) => openUrl(g.link, 'current'),
    link_newtab: (b, g) => openUrl(g.link, 'new'),
    link_bgtab: (b, g) => openUrl(g.link, 'bg'),
    link_open_with: (b, g) => {
      if (!b.param) {
        hudMessage('URL が設定されていません');
        return;
      }
      openUrl(U.expandTemplate(b.param, Object.assign(ctx(), { link: g.link, linkText: g.linkText })), b.open);
    },
    link_copy: (b, g) => copyText(g.link, 'リンクの URL をコピーしました'),
    link_copy_text: (b, g) => copyText(g.linkText || g.link, 'リンクの文字をコピーしました'),
    link_share: (b, g) => {
      if (navigator.share) navigator.share({ title: g.linkText || undefined, url: g.link }).catch(() => {});
      else copyText(g.link, '共有に未対応のため URL をコピーしました');
    },
    image_newtab: (b, g) => openUrl(g.image, 'new'),
    image_bgtab: (b, g) => openUrl(g.image, 'bg'),
    text_select: () => startSelectMode(),
    copy_selection: () => {
      const sel = String(window.getSelection ? window.getSelection() : '').trim();
      if (sel) copyText(sel, '選択文字列をコピーしました');
      else hudMessage('文字列が選択されていません');
    },
    fab_toggle: () => {
      const visible = site().fab !== false;
      saveSite({ fab: visible ? false : undefined });
      if (visible) hudMessage('ボタンを隠しました（ポップアップで戻せます）', 1800);
    }
  };

  function ctx(selection) {
    return {
      url: location.href,
      title: document.title,
      host: location.hostname,
      selection: selection !== undefined ? selection : String(window.getSelection ? window.getSelection() : '')
    };
  }

  function stepScale(delta) {
    const next = Math.max(50, Math.min(300, effectiveScale() + delta));
    saveSite({ scale: next === 100 && !fontActive() ? undefined : next });
    hudMessage('文字サイズ {n}%', 900, { n: next });
  }

  /** スクリーンショットをファイルとして保存（ダウンロード） */
  function saveImage(dataUrl) {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `screenshot-${(location.hostname || 'page').replace(/[^a-z0-9.-]/gi, '_')}-${stamp}.png`;
    a.style.display = 'none';
    document.documentElement.appendChild(a);
    a.click();
    a.remove();
    hudMessage('画面を保存しました', 1000);
  }

  function runBinding(b, gctx) {
    const def = U.ACTION_MAP[b.action];
    if (!def) return;
    gctx = gctx || { link: '', linkText: '', image: '' };
    if (def.target === 'link' && !gctx.link) return hudMessage('リンクの上で描いてください');
    if (def.target === 'image' && !gctx.image) return hudMessage('画像の上で描いてください');
    if (def.where === 'bg') {
      sendBg({ type: 'exec', action: b.action, param: b.param, open: b.open, link: gctx.link, linkText: gctx.linkText }).then((res) => {
        if (res && res.dataUrl) saveImage(res.dataUrl);
      });
      return;
    }
    const fn = contentActions[b.action];
    if (fn) {
      try { fn(b, gctx); } catch (e) { hudMessage('実行に失敗しました'); }
    }
  }

  // ---------------------------------------------------------------- font
  const FONT_STYLE_ID = 'ubiup-font-style';
  const DARK_STYLE_ID = 'ubiup-dark-style';
  const COLOR_STYLE_ID = 'ubiup-color-style';
  const WEBFONT_ID = 'ubiup-webfont';

  function styleTag(id) {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('style');
      el.id = id;
      (document.head || document.documentElement).appendChild(el);
    }
    return el;
  }
  function removeTag(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
  }

  function buildFontCss() {
    const f = S.font;
    const parts = [];
    const not = ['svg', 'svg *', 'math', 'math *', HOST_TAG];
    if (f.keepIcons) {
      not.push('[class*="icon" i]', '[class*="glyph" i]', '[class*="material-symbols"]', '.material-icons',
        '.fa', '.fas', '.far', '.fab', '.fal', '.fad', '[class^="fa-"]', '[class*=" fa-"]', '[class*="emoji" i]', '[data-icon]');
    }
    if (f.excludeCode) not.push('pre', 'pre *', 'code', 'code *', 'kbd', 'kbd *', 'samp', 'samp *', 'tt', 'var');
    const sel = `html body *:not(${not.join(', ')})`;
    const fam = U.fontFamilyOf(f);
    if (fam) parts.push(`${sel} { font-family: ${fam} !important; }`);
    if (f.lineHeight > 0) parts.push(`${sel} { line-height: ${f.lineHeight} !important; }`);
    if (f.letterSpacing) parts.push(`${sel} { letter-spacing: ${f.letterSpacing / 100}em !important; }`);
    return parts.join('\n');
  }

  // ユーザーが読み込んだフォント（FontFace にバイナリを直接渡すのでサイトの CSP の影響を受けない）
  const userFaces = new Map(); // id -> FontFace | 'loading' | 'error'

  function base64ToBuffer(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }

  async function ensureUserFont(id) {
    // 使わなくなったフォントは外す
    for (const [k, face] of userFaces) {
      if (k !== id && typeof face === 'object') {
        try { document.fonts.delete(face); } catch (e) { /* ignore */ }
        userFaces.delete(k);
      }
    }
    if (!id || userFaces.has(id)) return;
    userFaces.set(id, 'loading');
    try {
      const key = U.userFontKey(id);
      const r = await chrome.storage.local.get(key);
      if (!r[key]) {
        // 一覧にはあるが本体が無い（設定画面で読み込み直す必要がある）。ページでは代わりのフォントで表示する
        userFaces.set(id, 'error');
        console.info('[UbiUp] 取り込んだフォントのデータが見つかりません。設定画面でフォントを読み込み直してください');
        return;
      }
      const face = new FontFace(U.userFontFamily(id), base64ToBuffer(r[key]), { display: 'swap' });
      await face.load();
      if (userFaces.get(id) !== 'loading') return; // 途中で切り替えられた
      document.fonts.add(face);
      userFaces.set(id, face);
    } catch (e) {
      userFaces.set(id, 'error');
      console.warn('[UbiUp] フォントを読み込めませんでした', e);
    }
  }

  function applyFontFace() {
    const active = fontActive();
    ensureUserFont(active ? U.userFontId(S.font.preset) : '');
    if (active) {
      const css = buildFontCss();
      if (css) styleTag(FONT_STYLE_ID).textContent = css;
      else removeTag(FONT_STYLE_ID);
      const gf = U.webFontOf(S.font);
      const link = document.getElementById(WEBFONT_ID);
      if (gf) {
        const href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(gf).replace(/%20/g, '+')}:wght@400;700&display=swap`;
        if (!link || link.href !== href) {
          if (link) link.remove();
          const l = document.createElement('link');
          l.id = WEBFONT_ID;
          l.rel = 'stylesheet';
          l.href = href;
          (document.head || document.documentElement).appendChild(l);
        }
      } else if (link) {
        link.remove();
      }
    } else {
      removeTag(FONT_STYLE_ID);
      removeTag(WEBFONT_ID);
    }
  }

  // 文字だけを拡大する（computed font-size × 倍率 を inline で上書き）
  const TextScaler = {
    scale: 1,
    observer: null,
    queue: new Set(),
    timer: 0,
    SKIP: /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HEAD|TITLE|META|LINK|BR|HR|IMG|VIDEO|AUDIO|CANVAS|IFRAME|OBJECT|EMBED|PICTURE|SOURCE|svg|math|UBIUP-ROOT)$/i,
    FORM: /^(INPUT|TEXTAREA|SELECT|BUTTON|OPTION)$/,

    isTarget(el) {
      if (this.FORM.test(el.tagName)) return true;
      for (let n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3 && n.nodeValue.trim()) return true;
      }
      return false;
    },
    collect(root, out) {
      if (!root || root.nodeType !== 1 || this.SKIP.test(root.tagName)) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
        acceptNode: (n) => (this.SKIP.test(n.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
      });
      let n = root;
      while (n) {
        if (!n.hasAttribute('data-ubiup-fs') && this.isTarget(n)) out.push(n);
        n = walker.nextNode();
      }
    },
    nearestScaled(el) {
      for (let p = el.parentElement; p; p = p.parentElement) if (p.hasAttribute('data-ubiup-fs')) return p;
      return null;
    },
    setSize(el, px) {
      el.style.setProperty('font-size', px + 'px', 'important');
    },
    process(roots) {
      const list = [...roots].filter((r) => r && r.isConnected);
      if (!list.length) return;
      // 祖先を一時的に元サイズへ戻してから計測（em / % の二重拡大を防ぐ）
      const anc = new Set();
      for (const r of list) {
        const a = this.nearestScaled(r);
        if (a) anc.add(a);
      }
      for (const a of anc) this.setSize(a, parseFloat(a.dataset.ubiupFs));
      const targets = [];
      for (const r of list) this.collect(r, targets);
      const sizes = targets.map((el) => parseFloat(getComputedStyle(el).fontSize) || 0);
      for (const a of anc) this.setSize(a, parseFloat(a.dataset.ubiupFs) * this.scale);
      const lhs = targets.map((el, i) => (sizes[i] ? getComputedStyle(el).lineHeight : ''));
      targets.forEach((el, i) => {
        if (!sizes[i]) return;
        el.dataset.ubiupFs = String(sizes[i]);
        el.dataset.ubiupFsPrev = el.style.getPropertyValue('font-size') + '|' + el.style.getPropertyPriority('font-size');
        this.setSize(el, +(sizes[i] * this.scale).toFixed(2));
      });
      this.fixLineHeights(targets, sizes, lhs);
    },
    /**
     * 行間が親から px で受け継がれている（例: body { line-height: 180% }）と、文字だけ大きくなって行が重なる。
     * 拡大前の「行間 ÷ 文字サイズ」を倍率（単位なし）で指定し直して、比率を保つ
     */
    fixLineHeights(targets, sizes, lhs) {
      const fix = [];
      targets.forEach((el, i) => {
        const before = parseFloat(lhs[i]);
        if (!sizes[i] || !before || el.hasAttribute('data-ubiup-lh')) return;
        const ratio = before / sizes[i];
        const after = parseFloat(getComputedStyle(el).lineHeight);
        if (after && Math.abs(after - ratio * sizes[i] * this.scale) > 0.5) fix.push([el, ratio]);
      });
      for (const [el, ratio] of fix) {
        el.dataset.ubiupLh = el.style.getPropertyValue('line-height') + '|' + el.style.getPropertyPriority('line-height');
        el.style.setProperty('line-height', String(+ratio.toFixed(3)), 'important');
      }
    },
    enqueue(node) {
      if (node.nodeType === 3) node = node.parentElement;
      if (!node || node.nodeType !== 1) return;
      this.queue.add(node);
      if (!this.timer) {
        this.timer = setTimeout(() => {
          this.timer = 0;
          const q = [...this.queue];
          this.queue.clear();
          // 他のルートに含まれるものは除外
          const roots = q.filter((n) => !q.some((m) => m !== n && m.contains(n)));
          this.process(roots);
        }, 120);
      }
    },
    set(scale) {
      if (scale === this.scale) return;
      if (scale === 1) return this.clear();
      const first = this.scale === 1;
      this.scale = scale;
      if (first) {
        if (!document.body) return;
        this.process([document.body]);
        this.observer = new MutationObserver((muts) => {
          for (const m of muts) {
            if (m.type === 'characterData') this.enqueue(m.target);
            else m.addedNodes.forEach((n) => this.enqueue(n));
          }
        });
        this.observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      } else {
        document.querySelectorAll('[data-ubiup-fs]').forEach((el) => {
          this.setSize(el, +(parseFloat(el.dataset.ubiupFs) * scale).toFixed(2));
        });
      }
    },
    clear() {
      this.scale = 1;
      if (this.observer) this.observer.disconnect();
      this.observer = null;
      clearTimeout(this.timer);
      this.timer = 0;
      this.queue.clear();
      document.querySelectorAll('[data-ubiup-fs]').forEach((el) => {
        const [v, p] = (el.dataset.ubiupFsPrev || '|').split('|');
        if (v) el.style.setProperty('font-size', v, p || '');
        else el.style.removeProperty('font-size');
        delete el.dataset.ubiupFs;
        delete el.dataset.ubiupFsPrev;
      });
      document.querySelectorAll('[data-ubiup-lh]').forEach((el) => {
        const [v, p] = (el.dataset.ubiupLh || '|').split('|');
        if (v) el.style.setProperty('line-height', v, p || '');
        else el.style.removeProperty('line-height');
        delete el.dataset.ubiupLh;
      });
    }
  };

  // ---- PC 向けページの自動拡大
  //   スマホ用の表示設定（viewport）が無いページは、PC 用の幅で組んだものを画面幅まで縮小して表示されるため、
  //   文字がとても小さくなる。縮小の度合いと本文の文字サイズから、画面上で読みやすい大きさになる倍率を求める
  const AUTOFIT_TARGET = 15; // 画面上の本文の目標サイズ（px）
  const AUTOFIT_MIN = 12; // 画面上でこれ以上あれば拡大しない
  let autoFitCache = null; // { factor, ratio, base }

  function autoFitEnabled() {
    return S.font.autoFit && site().autoFit !== false && S.font.sizeMode === 'text';
  }

  /** 本文の代表的な文字サイズ（CSS px）。文字数で重み付けした中央値 */
  function bodyTextSize() {
    const body = document.body;
    if (!body) return 0;
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => {
        const el = n.parentElement;
        if (!el || TextScaler.SKIP.test(el.tagName) || el.closest(HOST_TAG)) return NodeFilter.FILTER_REJECT;
        return n.nodeValue.trim().length >= 2 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    });
    const samples = [];
    let total = 0;
    for (let n = walker.nextNode(), i = 0; n && i < 600; n = walker.nextNode(), i++) {
      const el = n.parentElement;
      if (!el.getClientRects().length) continue; // 非表示
      const fs = el.dataset.ubiupFs ? parseFloat(el.dataset.ubiupFs) : parseFloat(getComputedStyle(el).fontSize);
      if (!fs) continue;
      const w = n.nodeValue.trim().length;
      samples.push([fs, w]);
      total += w;
    }
    if (total < 40) return 0; // 本文と呼べる文字が無い
    samples.sort((a, b) => a[0] - b[0]);
    let acc = 0;
    for (const [fs, w] of samples) {
      acc += w;
      if (acc >= total / 2) return fs;
    }
    return 0;
  }

  function computeAutoFit() {
    const root = document.documentElement;
    const sw = window.screen && screen.width;
    const lw = root.clientWidth;
    if (!sw || !lw) return { factor: 1, ratio: 1, base: 0 };
    const ratio = lw / sw; // 縮小表示の度合い（PC 向けページでは 2〜3 程度）
    if (ratio < 1.25) return { factor: 1, ratio, base: 0 };
    const base = bodyTextSize();
    if (!base) return { factor: 1, ratio, base };
    const onScreen = base / ratio;
    if (onScreen >= AUTOFIT_MIN) return { factor: 1, ratio, base };
    const factor = Math.min(4, Math.max(1, Math.round((AUTOFIT_TARGET / onScreen) * 20) / 20));
    return { factor, ratio, base };
  }

  function autoFitFactor() {
    if (!autoFitEnabled()) return 1;
    if (!autoFitCache) autoFitCache = computeAutoFit();
    return autoFitCache.factor;
  }

  // 画面の向きが変わったら計算し直す
  window.addEventListener('orientationchange', () => {
    autoFitCache = null;
    setTimeout(() => { if (ready && document.body) applyScale(); }, 400);
  });

  const ZOOM_STYLE_ID = 'ubiup-zoom-style';
  function applyScale() {
    const pct = effectiveScale();
    const mode = S.font.sizeMode;
    if (mode === 'zoom' && pct !== 100) styleTag(ZOOM_STYLE_ID).textContent = `html body { zoom: ${pct / 100} !important; }`;
    else removeTag(ZOOM_STYLE_ID);
    const textScale = mode === 'zoom' ? 1 : (pct / 100) * autoFitFactor();
    TextScaler.set(+textScale.toFixed(3));
  }

  /**
   * 配色で背景を塗る要素に印（data-ubiup-bg）を付ける
   *   もともと背景色を持つ要素 → "1"（不透明）/ "t"（半透明）、グラデーションの背景 → "g"（単色に置き換える）、透明 → "0"
   *   透明な要素には付けない（全面を覆う透明な層を塗りつぶして、ページが見えなくなるのを防ぐ）
   */
  const BgMarker = {
    on: false,
    mo: null,
    pending: [],
    recheck: new Set(),
    again: [], // 全体を調べ直す（CSS が後から読み込まれたとき）
    againTimer: 0,
    timer: 0,
    start() {
      if (this.on) return;
      this.on = true;
      this.mo = new MutationObserver((list) => {
        for (const m of list) {
          if (m.type === 'childList') {
            for (const n of m.addedNodes) {
              if (n.nodeType !== 1) continue;
              this.pending.push(n);
              // CSS が後から追加された: 背景の有無が変わるので全体を調べ直す
              if (n.tagName === 'STYLE' || (n.tagName === 'LINK' && /stylesheet/i.test(n.rel)) ) this.rescanSoon();
            }
          } else if (m.target.nodeType === 1 && m.target.tagName !== 'UBIUP-ROOT') {
            // class や style が変わった: 背景が付いた・消えた（メニューの開閉など）を調べ直す
            this.recheck.add(m.target);
            if (m.attributeName === 'class') {
              let i = 0;
              for (const c of m.target.getElementsByTagName('*')) {
                if (++i > 300) break;
                this.recheck.add(c);
              }
            }
          }
        }
        this.schedule();
      });
      this.mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
      // 最初に調べ終わるまでは、すべての要素を配色の背景で塗っておく（元の背景色が一瞬見えるのを防ぐ）。
      // 調べ終わったら、もともと背景のある要素だけを塗る状態に切り替える（同じ色なので見た目は変わらない）
      document.documentElement.setAttribute('data-ubiup-loading', '');
      clearTimeout(this.loadingTimer);
      this.loadingTimer = setTimeout(() => this.endLoading(), 4000); // 念のため（調べるのに時間がかかっても長くは続けない）
      const begin = () => {
        if (!this.on || !document.body) return;
        this.pending.push(document.body);
        this.schedule();
      };
      document.addEventListener('DOMContentLoaded', this.onReady = () => this.schedule(), { once: true });
      if (document.body) begin();
      else document.addEventListener('DOMContentLoaded', begin, { once: true });
      // 読み込み中に調べた要素は、まだサイトの CSS が当たっていないことがある。
      // 読み込みが終わったとき・CSS ファイルを読み終えたときに全体を調べ直す
      this.onLoad = () => this.rescanSoon();
      this.onSheet = (e) => { if (e.target && e.target.tagName === 'LINK') this.rescanSoon(); };
      document.addEventListener('DOMContentLoaded', this.onLoad);
      window.addEventListener('load', this.onLoad);
      document.addEventListener('load', this.onSheet, true);
      if (document.readyState === 'complete') this.rescanSoon();
    },
    endLoading() {
      clearTimeout(this.loadingTimer);
      this.loadingTimer = 0;
      document.documentElement.removeAttribute('data-ubiup-loading');
    },
    rescanSoon() {
      if (!this.on || this.againTimer) return;
      this.againTimer = setTimeout(() => {
        this.againTimer = 0;
        if (!this.on || !document.body) return;
        this.again = [document.body, ...document.body.getElementsByTagName('*')];
        this.schedule();
      }, 150);
    },
    stop() {
      if (!this.on) return;
      this.on = false;
      this.endLoading();
      if (this.onReady) document.removeEventListener('DOMContentLoaded', this.onReady);
      if (this.mo) this.mo.disconnect();
      this.mo = null;
      this.pending = [];
      this.recheck.clear();
      this.again = [];
      clearTimeout(this.againTimer);
      this.againTimer = 0;
      document.removeEventListener('DOMContentLoaded', this.onLoad);
      window.removeEventListener('load', this.onLoad);
      document.removeEventListener('load', this.onSheet, true);
      clearTimeout(this.timer);
      this.timer = 0;
      document.querySelectorAll('[data-ubiup-bg]').forEach((el) => el.removeAttribute('data-ubiup-bg'));
      for (const el of document.getElementsByTagName('*')) delete el.__ubiupScanned;
    },
    schedule() {
      if (!this.timer) this.timer = setTimeout(() => this.run(), 0);
    },
    /** サイト本来の背景を調べて印を付け直す（調べる間は <html data-ubiup-measure> で配色の背景を外している） */
    mark(el) {
      if (el.tagName === 'UBIUP-ROOT') return;
      const cs = getComputedStyle(el);
      const m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor);
      const parts = m ? m[1].split(/[\s,\/]+/).filter(Boolean) : [];
      const alpha = parts.length >= 4 ? parseFloat(parts[3]) : parts.length === 3 ? 1 : 0;
      // 半透明の背景（メニューの後ろの暗幕など）は、配色の背景色も半透明で塗る
      // 透明な要素は "0"（調べ済みの印。読み込み中の「すべて塗る」から外す）
      const v = alpha >= 0.9 ? '1' : alpha >= 0.3 ? 't' : cs.backgroundImage.includes('gradient(') ? 'g' : '0';
      if (el.getAttribute('data-ubiup-bg') !== v) el.setAttribute('data-ubiup-bg', v);
    },
    /** 少しずつ調べる（大きなページでも操作を止めない） */
    run() {
      this.timer = 0;
      if (!this.on) return;
      const t0 = performance.now();
      const root = document.documentElement;
      root.setAttribute('data-ubiup-measure', '');
      const over = () => performance.now() - t0 > 12;
      try {
        if (this.recheck.size) {
          const list = [...this.recheck];
          this.recheck.clear();
          for (const el of list) if (el.isConnected) this.mark(el);
        }
        while (this.again.length && !over()) {
          const el = this.again.pop();
          if (el.isConnected) this.mark(el);
        }
        while (this.pending.length && !over()) {
          const el = this.pending.shift();
          if (!el.isConnected) continue;
          this.mark(el);
          // 子孫は後ろに積む（getElementsByTagName は速いので一度に取り出す）
          if (el.firstElementChild && !el.__ubiupScanned) {
            el.__ubiupScanned = true;
            for (const c of el.getElementsByTagName('*')) c.__ubiupScanned = true, this.pending.push(c);
          }
        }
      } finally {
        root.removeAttribute('data-ubiup-measure');
      }
      if (this.again.length || this.pending.length) this.timer = setTimeout(() => this.run(), 16);
      // HTML を読み終え、最初の確認が終わった
      else if (document.readyState !== 'loading' && root.hasAttribute('data-ubiup-loading')) this.endLoading();
    }
  };

  function applyColors() {
    if (colorActive()) {
      const css = U.buildColorCss(colorTheme(), { bgImages: S.color.bgImages, dimImages: S.color.dimImages });
      const tag = styleTag(COLOR_STYLE_ID);
      if (tag.textContent !== css) tag.textContent = css;
      BgMarker.start();
    } else {
      removeTag(COLOR_STYLE_ID);
      BgMarker.stop();
    }
  }

  function applyDark() {
    // 配色を使っているときは、色を反転する簡易ダークモードは重ねない
    if (site().dark && !colorActive()) {
      styleTag(DARK_STYLE_ID).textContent = `
        html { filter: invert(1) hue-rotate(180deg) !important; background: #fff !important; }
        img, video, picture, canvas, iframe, embed, object, svg image, [style*="background-image"] {
          filter: invert(1) hue-rotate(180deg) !important; }`;
    } else {
      removeTag(DARK_STYLE_ID);
    }
  }

  // ---------------------------------------------------------------- lifecycle
  function applyAll() {
    applyFontFace();
    applyColors();
    applyDark();
    if (document.body) applyScale();
    if (document.documentElement) {
      if (gestureActive()) ensureUI();
      applyUiColors();
      placeFab();
      if (!gestureActive()) {
        cancelTouch();
        closePad();
      }
    }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[KEY]) return;
    S = U.normalizeSettings(changes[KEY].newValue);
    I.setLang(S.uiLang);
    localizeUI();
    applyAll();
  });

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'hud') hudMessage(msg.text, msg.ms);
    if (msg.type === 'run' && msg.binding) runBinding(msg.binding);
    if (msg.type === 'ping') sendResponse({ ok: true, host });
  });

  // SPA で <ubiup-root> が消されても戻す
  const keepAlive = new MutationObserver(() => {
    if (rootEl && !rootEl.isConnected && gestureActive()) ensureUI();
  });

  // document_start 直後は <html> がまだ無いことがあるので待つ
  function whenRoot(fn) {
    if (document.documentElement) return fn();
    const mo = new MutationObserver(() => {
      if (!document.documentElement) return;
      mo.disconnect();
      fn();
    });
    mo.observe(document, { childList: true });
  }

  loadSettings().then(() => whenRoot(() => {
    ready = true;
    applyFontFace();
    // 配色は HTML の読み込みを待たずに当てる（読み込み中に元の色が見えないように）
    applyColors();
    applyDark();
    const start = () => {
      applyAll();
      keepAlive.observe(document.documentElement, { childList: true });
    };
    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
  }));

  /**
   * 後を譲って止まる: ジェスチャーと UI を止める。
   * 配色・フォントの <style> は同じ id なので新しい content script がそのまま引き継ぐ（消すと一瞬元の色に戻る）。
   * 文字の拡大は要素ごとに書き込んでいて引き継げないので、元に戻しておく
   */
  function shutdown() {
    if (dead) return;
    try {
      cancelTouch();
      closePad();
      if (session) endGesture(false);
    } catch (e) { /* ignore */ }
    dead = true;
    ready = false;
    try {
      BgMarker.stop();
      TextScaler.clear();
    } catch (e) { /* ignore */ }
    keepAlive.disconnect();
    clearTimeout(holdTimer);
    if (rootEl) rootEl.remove();
    document.removeEventListener(TAKEOVER, onTakeover);
    if (window.__ubiupInstance === instance) window.__ubiupInstance = null;
  }
  // 新しい content script が入ってきた（別の world から）。自分が orphan なら止まる
  function onTakeover() {
    if (!alive()) shutdown();
  }
  const instance = { alive, shutdown };
  window.__ubiupInstance = instance;
  document.addEventListener(TAKEOVER, onTakeover);

  // テスト用フック（E2E テストが __UBIUP_TEST を立てたときだけ公開）
  if (globalThis.__UBIUP_TEST) window.__ubiupDebug = {
    get autoFit() { return autoFitCache; },
    textScale: () => TextScaler.scale,
    gestureColors: () => gestureColors().trail,
    uiStyle: () => {
      ensureUI();
      const h = getComputedStyle(ui.hud);
      const f = getComputedStyle(ui.fab);
      return { hudBg: h.backgroundColor, hudFg: h.color, arrows: getComputedStyle(ui.hudArrows).color, fabBg: f.backgroundColor, fabStroke: getComputedStyle(ui.fab.querySelector('svg')).stroke };
    },
    saveSite,
    saveSettings,
    get settings() { return S; },
    runBinding,
    hudMessage,
    endSelectMode,
    hudVisible: () => !!(ui.hud && ui.hud.style.display === 'block'),
    hudText: () => (ui.hud ? ui.hud.textContent : '')
  };
})();
