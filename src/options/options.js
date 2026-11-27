/* UbiUp 設定画面 */
(function () {
  'use strict';
  const U = window.UbiUp;
  const I = window.UbiUpI18n;
  const t = (x, v) => I.t(x, v);
  const KEY = 'settings';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];

  let S = U.normalizeSettings({});
  let saveTimer = 0;

  // ------------------------------------------------------------ storage
  async function load() {
    const r = await chrome.storage.local.get(KEY);
    S = U.normalizeSettings(r[KEY]);
  }
  function save(immediate) {
    clearTimeout(saveTimer);
    const run = async () => {
      await chrome.storage.local.set({ [KEY]: S });
      toast(t('保存しました'));
    };
    if (immediate) return run();
    saveTimer = setTimeout(run, 250);
  }
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local' || !ch[KEY]) return;
    // 別画面（ポップアップ等）での変更を反映。自分の保存でも差分はないので安全
    const next = U.normalizeSettings(ch[KEY].newValue);
    if (JSON.stringify(next) === JSON.stringify(S)) return;
    S = next;
    renderAll();
  });

  let toastTimer = 0;
  function toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1200);
  }

  // ------------------------------------------------------------ path binding
  function getPath(path) {
    return path.split('.').reduce((o, k) => (o ? o[k] : undefined), S);
  }
  function setPath(path, val) {
    const ks = path.split('.');
    let o = S;
    for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
    o[ks[ks.length - 1]] = val;
  }

  function renderFields() {
    renderFontPresets();
    $$('[data-path]').forEach((el) => {
      const v = getPath(el.dataset.path);
      if (el.type === 'checkbox') el.checked = !!v;
      else el.value = v;
    });
    $$('output[data-for]').forEach((o) => {
      const v = getPath(o.dataset.for);
      o.textContent = (o.dataset.for === 'gesture.drawWindowMs' ? (v ? t('{s} 秒', { s: (v / 1000).toFixed(1) }) : t('ブラウザ標準'))
        : o.dataset.for === 'font.lineHeight' && !v ? t('そのまま')
        : o.dataset.for === 'font.letterSpacing' && !v ? t('そのまま')
          : v + (o.dataset.unit || ''));
    });
    $('#font-family-row').hidden = S.font.preset !== 'custom';
    $('#trail-color-note').hidden = S.gesture.uiColors !== 'theme';
    renderTrailSwatches();
    renderColorPreview();
    $('#webfont-row').hidden = U.isUserPreset(S.font.preset);
    renderPreview();
  }

  function bindFields() {
    $$('[data-path]').forEach((el) => {
      const handler = () => {
        let v;
        if (el.type === 'checkbox') v = el.checked;
        else if (el.type === 'range' || el.type === 'number') v = parseFloat(el.value);
        else v = el.value;
        setPath(el.dataset.path, v);
        if (el.dataset.path === 'uiLang') renderAll();
        else renderFields();
        if (el.dataset.path === 'font.preset') renderUserFonts();
        save();
      };
      el.addEventListener(el.type === 'range' || el.type === 'text' ? 'input' : 'change', handler);
    });
  }

  // ------------------------------------------------------------ font
  function renderFontPresets() {
    const sel = $('#font-preset');
    const sig = I.lang + JSON.stringify(S.font.userFonts.map((f) => [f.id, f.name]));
    if (sel.dataset.sig === sig) return;
    sel.dataset.sig = sig;
    sel.innerHTML = '';
    const add = (parent, value, label) => {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = label;
      parent.appendChild(o);
    };
    if (S.font.userFonts.length) {
      const g = document.createElement('optgroup');
      g.label = t('自分のフォント');
      for (const f of S.font.userFonts) add(g, 'user:' + f.id, f.name);
      sel.appendChild(g);
    }
    const g2 = document.createElement('optgroup');
    g2.label = t('標準');
    for (const p of U.FONT_PRESETS) add(g2, p.id, U.presetLabel(p));
    sel.appendChild(g2);
  }

  // ------------------------------------------------------------ user fonts
  const faceCache = new Map(); // id -> Promise<FontFace>

  function bufferToBase64(bytes) {
    let bin = '';
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(bin);
  }
  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function fmtSize(n) {
    return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  }

  /** 設定画面内で使うために FontFace を登録（プレビュー・一覧表示用） */
  function loadFace(id) {
    if (!faceCache.has(id)) {
      faceCache.set(id, (async () => {
        const key = U.userFontKey(id);
        const r = await chrome.storage.local.get(key);
        if (!r[key]) throw new Error('missing');
        const face = new FontFace(U.userFontFamily(id), base64ToBytes(r[key]).buffer);
        await face.load();
        document.fonts.add(face);
        return face;
      })().catch((e) => {
        faceCache.delete(id);
        throw e;
      }));
    }
    return faceCache.get(id);
  }

  function setStatus(text, error) {
    const el = $('#ufont-status');
    el.hidden = !text;
    el.textContent = text || '';
    el.classList.toggle('error', !!error);
  }

  const MAX_FONT = 40 * 1048576;

  async function importFont(bytes, fileName) {
    const fmt = U.sniffFontFormat(bytes);
    if (!fmt) throw new Error(t('フォントファイルとして認識できません（.ttf / .otf / .woff / .woff2 に対応）'));
    if (bytes.length > MAX_FONT) throw new Error(t('ファイルが大きすぎます（{size}、上限 40 MB）', { size: fmtSize(bytes.length) }));
    // ブラウザで実際に読めるか確認
    try {
      await new FontFace('ubiup-check-' + Date.now(), bytes.slice().buffer).load();
    } catch (e) {
      throw new Error(t('このフォントは読み込めませんでした（壊れているか未対応の形式です）'));
    }
    const base = String(fileName || 'font').replace(/[?#].*$/, '').split('/').pop().replace(/\.[a-z0-9]+$/i, '');
    const name = (fmt === 'ttf' || fmt === 'otf' || fmt === 'ttc' ? U.readFontName(bytes) : '') || decodeURIComponent(base) || t('フォント');
    const id = U.newFontId();
    await chrome.storage.local.set({ [U.userFontKey(id)]: bufferToBase64(bytes) });
    S.font.userFonts.push({ id, name, format: fmt, size: bytes.length, added: Date.now() });
    S.font.preset = 'user:' + id;
    S.font.enabled = true;
    renderFields();
    renderUserFonts();
    await save(true);
    return name;
  }

  async function runImport(task) {
    $('#ufont-file-btn').classList.add('busy');
    setStatus(t('読み込み中…'));
    try {
      const names = await task();
      setStatus(t('「{names}」を追加しました', { names: names.join(I.lang === 'en' ? ', ' : '」「') }));
    } catch (e) {
      setStatus(e.message || String(e), true);
    } finally {
      $('#ufont-file-btn').classList.remove('busy');
    }
  }

  function renderUserFonts() {
    const ul = $('#ufonts');
    ul.innerHTML = '';
    for (const f of S.font.userFonts) {
      const li = document.createElement('li');
      li.className = 'ufont' + (S.font.preset === 'user:' + f.id ? ' current' : '');
      li.innerHTML = `<div class="uname"></div><div class="umeta"></div>
        <div class="uactions"><button class="btn small use">使う</button><button class="btn small ghost ren">名前</button><button class="btn small ghost del">削除</button></div>`;
      const nm = $('.uname', li);
      nm.textContent = f.name;
      nm.dataset.cur = t('使用中');
      $('.use', li).textContent = t('使う');
      $('.ren', li).textContent = t('名前');
      $('.del', li).textContent = t('削除');
      $('.umeta', li).textContent = `${f.format.toUpperCase()}・${fmtSize(f.size)}`;
      loadFace(f.id).then(() => { nm.style.fontFamily = `"${U.userFontFamily(f.id)}", sans-serif`; })
        .catch(() => {
          // 一覧にはあるのに本体が無い（読み込み直すまでページでは代わりのフォントで表示される）
          li.classList.add('missing');
          $('.umeta', li).textContent += t('・データがありません');
          if (S.font.preset === 'user:' + f.id) {
            setStatus(t('使用中のフォント「{name}」のデータが見つかりません。削除して、もう一度ファイルから読み込んでください', { name: f.name }), true);
          }
        });
      $('.use', li).addEventListener('click', () => {
        S.font.preset = 'user:' + f.id;
        S.font.enabled = true;
        renderFields();
        renderUserFonts();
        save(true);
      });
      $('.ren', li).addEventListener('click', () => {
        const v = prompt(t('表示名'), f.name);
        if (v === null || !v.trim()) return;
        f.name = v.trim();
        renderFields();
        renderUserFonts();
        save(true);
      });
      $('.del', li).addEventListener('click', async () => {
        if (!confirm(t('「{name}」を削除しますか？', { name: f.name }))) return;
        S.font.userFonts = S.font.userFonts.filter((x) => x.id !== f.id);
        if (S.font.preset === 'user:' + f.id) S.font.preset = 'sans';
        await chrome.storage.local.remove(U.userFontKey(f.id));
        faceCache.delete(f.id);
        renderFields();
        renderUserFonts();
        save(true);
      });
      ul.appendChild(li);
    }
  }

  function bindUserFonts() {
    $('#ufont-file').addEventListener('change', (e) => {
      const files = [...(e.target.files || [])];
      e.target.value = '';
      if (!files.length) return;
      runImport(async () => {
        const names = [];
        for (const f of files) {
          try {
            names.push(await importFont(new Uint8Array(await f.arrayBuffer()), f.name));
          } catch (err) {
            throw new Error(`${f.name}: ${err.message}`);
          }
        }
        return names;
      });
    });
    $('#ufont-url-btn').addEventListener('click', () => {
      const url = $('#ufont-url').value.trim();
      if (!U.isSafeUrl(url) || !/^https?:/.test(url)) {
        setStatus(t('http(s) の URL を入力してください'), true);
        return;
      }
      runImport(async () => {
        let res;
        try {
          res = await fetch(url, { cache: 'no-store' }); // 大きなファイルはブラウザのキャッシュに残さない
        } catch (e) {
          throw new Error(t('ダウンロードできませんでした'));
        }
        if (!res.ok) throw new Error(t('ダウンロードできませんでした（HTTP {status}）', { status: res.status }));
        const bytes = new Uint8Array(await res.arrayBuffer());
        const name = await importFont(bytes, url);
        $('#ufont-url').value = '';
        return [name];
      });
    });
  }
  function renderPreview() {
    const box = $('#font-preview');
    const f = S.font;
    const gf = U.webFontOf(f);
    if (gf) {
      const href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(gf).replace(/%20/g, '+')}:wght@400;700&display=swap`;
      let l = $('#preview-webfont');
      if (!l) {
        l = document.createElement('link');
        l.id = 'preview-webfont';
        l.rel = 'stylesheet';
        document.head.appendChild(l);
      }
      if (l.href !== href) l.href = href;
    }
    const uid = U.userFontId(f.preset);
    if (uid) loadFace(uid).catch(() => {});
    box.style.fontFamily = U.fontFamilyOf(f) || '';
    box.style.fontSize = (16 * f.scale) / 100 + 'px';
    box.style.lineHeight = f.lineHeight > 0 ? String(f.lineHeight) : '';
    box.style.letterSpacing = f.letterSpacing ? f.letterSpacing / 100 + 'em' : '';
    box.classList.toggle('off', !f.enabled);
  }

  // ------------------------------------------------------------ 配色
  const curTheme = () => U.colorThemeById(S, S.color.theme) || U.colorThemeById(S, 'dark');
  const typeLabel = (x) => (x.type === 'dark' ? t('暗い') : t('明るい'));
  const sourceLabel = (x) => (x.preset ? t('最初から入っている配色') : x.source === 'vscode' ? t('VS Code から取り込み') : t('調整した配色'));

  function renderColorPreview() {
    const box = $('#color-preview');
    if (!box) return;
    const th = curTheme();
    let st = $('#color-preview-style');
    if (!st) {
      st = document.createElement('style');
      st.id = 'color-preview-style';
      document.head.appendChild(st);
    }
    const c = U.completeColors(th.colors, th.type);
    st.textContent = U.buildColorCss(th, { scope: '#color-preview', bgImages: S.color.bgImages, dimImages: S.color.dimImages })
      + `\n#color-preview a.v:not(#\\9):not(#\\9) { color: ${c.visited} !important; }`
      + `\n#color-preview .pv-form input:not(#\\9):not(#\\9) { border-color: ${c.border} !important; }`;
  }

  function setThemeStatus(text, error) {
    const el = $('#theme-status');
    el.hidden = !text;
    el.textContent = text || '';
    el.classList.toggle('error', !!error);
  }

  function selectTheme(id) {
    S.color.theme = id;
    renderThemes();
    save(true);
  }

  function renderThemes() {
    const ul = $('#themes');
    if (!ul) return;
    ul.innerHTML = '';
    for (const th of U.colorThemes(S)) {
      const c = U.completeColors(th.colors, th.type);
      const li = document.createElement('li');
      li.className = 'theme' + (th.id === S.color.theme ? ' current' : '');
      li.dataset.id = th.id;
      li.innerHTML = `<div class="sw">Aa<i></i></div><div class="tname"></div><div class="tmeta"></div>
        <div class="tactions"><button class="btn small use"></button></div>`;
      const sw = $('.sw', li);
      sw.style.background = c.bg;
      sw.style.color = c.fg;
      $('i', sw).style.background = c.link;
      const nm = $('.tname', li);
      nm.textContent = th.name;
      nm.dataset.cur = t('使用中');
      $('.tmeta', li).textContent = `${typeLabel(th)}・${sourceLabel(th)}`;
      const use = $('.use', li);
      use.textContent = t('使う');
      use.addEventListener('click', () => selectTheme(th.id));
      if (!th.preset) {
        const acts = $('.tactions', li);
        const ren = document.createElement('button');
        ren.className = 'btn small ghost';
        ren.textContent = t('名前');
        ren.addEventListener('click', () => {
          const v = prompt(t('表示名'), th.name);
          if (v === null || !v.trim()) return;
          th.name = v.trim().slice(0, 80);
          renderThemes();
          save(true);
        });
        const del = document.createElement('button');
        del.className = 'btn small ghost';
        del.textContent = t('削除');
        del.addEventListener('click', () => {
          if (!confirm(t('「{name}」を削除しますか？', { name: th.name }))) return;
          S.color.themes = S.color.themes.filter((x) => x.id !== th.id);
          if (S.color.theme === th.id) S.color.theme = 'dark';
          for (const h of Object.keys(S.sites)) if (S.sites[h].colorTheme === th.id) delete S.sites[h].colorTheme;
          renderThemes();
          save(true);
        });
        acts.append(ren, del);
      }
      ul.appendChild(li);
    }
    renderColorEdit();
    renderColorPreview();
    renderTrailSwatches();
  }

  function renderColorEdit() {
    const box = $('#color-edit');
    if (!box) return;
    const th = curTheme();
    const c = U.completeColors(th.colors, th.type);
    box.innerHTML = '';
    for (const k of U.COLOR_KEYS) {
      const lab = document.createElement('label');
      lab.innerHTML = '<input type="color"><span></span>';
      const input = $('input', lab);
      input.value = c[k].slice(0, 7);
      input.dataset.key = k;
      $('span', lab).textContent = t(U.COLOR_KEY_LABELS[k]);
      input.addEventListener('input', () => editColor(k, input.value, false));
      input.addEventListener('change', () => editColor(k, input.value, true));
      box.appendChild(lab);
    }
  }

  /** 色を変える。最初から入っている配色は、コピーを作ってから変える */
  function editColor(key, value, commit) {
    let th = curTheme();
    if (th.preset) {
      const copy = {
        id: U.newThemeId(),
        name: t('{name}（調整）', { name: th.name }),
        type: th.type,
        colors: Object.assign({}, th.colors),
        source: 'custom'
      };
      S.color.themes.push(copy);
      S.color.theme = copy.id;
      th = copy;
      renderThemes();
    }
    th.colors[key] = value;
    if (key === 'bg') th.type = U.themeTypeOf(th.colors);
    if (commit) {
      renderThemes();
      save(true);
    } else {
      renderColorPreview();
      const li = $(`.theme[data-id="${th.id}"] .sw`);
      if (li) {
        li.style.background = th.colors.bg;
        li.style.color = th.colors.fg;
      }
    }
  }

  /** 取り込んだテーマを追加する。同じ名前の VS Code テーマがあれば置き換える */
  function addVscodeTheme(name, json, typeHint, ext) {
    const conv = U.vscodeThemeToColors(json, { type: typeHint });
    const same = S.color.themes.find((x) => x.source === 'vscode' && x.name === name);
    if (same) {
      same.type = conv.type;
      same.colors = conv.colors;
      if (ext) same.ext = ext;
      return same.id;
    }
    const id = U.newThemeId();
    const th = { id, name, type: conv.type, colors: conv.colors, source: 'vscode' };
    if (ext) th.ext = ext;
    S.color.themes.push(th);
    return id;
  }

  /** ext: Open VSX の拡張機能 ID（namespace.name）。検索から取り込んだとき「取り込み済み」の表示に使う */
  async function importThemeBytes(bytes, fileName, ext) {
    const V = window.UbiUpVsix;
    if (V.isZip(bytes)) {
      const list = await V.readVsixThemes(bytes, U);
      return list.map((x) => ({ id: addVscodeTheme(x.name, x.theme, x.type, ext), name: x.name }));
    }
    let json;
    try {
      json = U.parseJsonc(new TextDecoder().decode(bytes));
    } catch (e) {
      throw new Error(t('VS Code の色テーマ（.json / .vsix）として読めませんでした'));
    }
    if (json && json.contributes) throw new Error(t('package.json だけでは取り込めません。.vsix かテーマの .json を選んでください'));
    if (!json || typeof json !== 'object' || (!json.colors && !json.tokenColors)) {
      throw new Error(t('色の指定（colors）が見つかりません。VS Code の色テーマのファイルを選んでください'));
    }
    const base = String(fileName || '').split(/[\\/]/).pop().replace(/[?#].*$/, '').replace(/(-color-theme)?\.jsonc?$/i, '');
    const name = String(json.name || base || 'VS Code theme').slice(0, 80);
    return [{ id: addVscodeTheme(name, json, ''), name }];
  }

  async function runThemeImport(task, status) {
    status = status || setThemeStatus;
    status(t('取り込んでいます…'));
    try {
      const added = await task();
      if (added.length) S.color.theme = added[0].id;
      renderThemes();
      await save(true);
      status(t('取り込みました: {names}', { names: added.map((x) => x.name).join('、') }));
      return true;
    } catch (e) {
      status(t('取り込めませんでした: {msg}', { msg: t(e.message) }), true);
      return false;
    }
  }

  // ---- Open VSX でテーマを探す
  const VSX_SEARCH = 'https://open-vsx.org/api/-/search';
  const VSX_PAGE = 20;
  const vsx = { q: '', sort: 'downloadCount', offset: 0, total: 0, loading: false, searched: false };

  function vsxStatus(text, error) {
    const el = $('#vsx-status');
    el.hidden = !text;
    el.textContent = text || '';
    el.classList.toggle('error', !!error);
  }
  const fmtCount = (n) => {
    n = +n || 0;
    if (n >= 999500) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1e3) return (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k';
    return String(n);
  };
  const vsxId = (x) => `${x.namespace}.${x.name}`;
  const vsxImported = (x) => S.color.themes.some((th) => th.ext === vsxId(x));

  function vsxSetButton(btn, x) {
    const done = vsxImported(x);
    btn.textContent = done ? t('取り込み済み') : t('取り込む');
    btn.classList.toggle('done', done);
    btn.classList.toggle('primary', !done);
    btn.disabled = false;
  }

  /** 補足情報を「・」区切りで並べる（各項目の途中では改行しない） */
  function vsxMeta(el, parts, append) {
    if (!append) el.textContent = '';
    for (const p of parts) {
      if (el.childNodes.length) el.appendChild(document.createTextNode(' ・ '));
      const sp = document.createElement('span');
      sp.textContent = p;
      el.appendChild(sp);
    }
  }

  function vsxItem(x) {
    const li = document.createElement('li');
    li.innerHTML = `<img alt="" loading="lazy"><div class="vname"><a target="_blank" rel="noopener"></a></div>
      <div class="vmeta"></div><button class="btn small vbtn"></button><div class="vdesc"></div>`;
    const img = $('img', li);
    img.src = (x.files && x.files.icon) || '../../icons/icon48.png';
    img.addEventListener('error', () => { img.src = '../../icons/icon48.png'; }, { once: true });
    const a = $('.vname a', li);
    a.textContent = x.displayName || x.name;
    a.href = `https://open-vsx.org/extension/${encodeURIComponent(x.namespace)}/${encodeURIComponent(x.name)}`;
    const meta = [x.namespace, '↓' + fmtCount(x.downloadCount)];
    if (x.averageRating) meta.push('★' + (+x.averageRating).toFixed(1));
    vsxMeta($('.vmeta', li), meta);
    $('.vdesc', li).textContent = x.description || '';
    const btn = $('.vbtn', li);
    vsxSetButton(btn, x);
    li.__vsx = x;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = t('取り込み中…');
      await runThemeImport(async () => {
        let res;
        try {
          res = await fetch(x.files.download, { cache: 'no-store' });
        } catch (e) {
          throw new Error(t('ダウンロードできませんでした'));
        }
        if (!res.ok) throw new Error(t('ダウンロードできませんでした（HTTP {status}）', { status: res.status }));
        return importThemeBytes(new Uint8Array(await res.arrayBuffer()), x.displayName || x.name, vsxId(x));
      }, vsxStatus);
      vsxSetButton(btn, x);
    });
    return li;
  }

  async function vsxSearch(reset) {
    if (vsx.loading) return;
    if (reset) {
      vsx.q = $('#vsx-q').value.trim();
      vsx.sort = $('#vsx-sort').value;
      vsx.offset = 0;
      vsx.total = 0;
      $('#vsx-list').innerHTML = '';
    }
    vsx.loading = true;
    vsx.searched = true;
    $('#vsx-more').hidden = true;
    vsxStatus(t('検索しています…'));
    const u = new URL(VSX_SEARCH);
    if (vsx.q) u.searchParams.set('query', vsx.q);
    u.searchParams.set('category', 'Themes');
    u.searchParams.set('size', String(VSX_PAGE));
    u.searchParams.set('offset', String(vsx.offset));
    u.searchParams.set('sortBy', vsx.sort);
    u.searchParams.set('sortOrder', 'desc');
    try {
      const res = await fetch(u.href);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const list = (data.extensions || []).filter((x) => x && !x.deprecated && x.files && x.files.download);
      const items = list.map((x) => vsxItem(x));
      for (const li of items) $('#vsx-list').appendChild(li);
      vsxCheckManifests(items);
      vsx.offset += VSX_PAGE;
      vsx.total = +data.totalSize || 0;
      if (!vsx.total) vsxStatus(t('見つかりませんでした'));
      else vsxStatus(t('{n} 件', { n: vsx.total }));
      $('#vsx-more').hidden = vsx.offset >= vsx.total;
    } catch (e) {
      vsxStatus(t('Open VSX に接続できませんでした（{msg}）', { msg: e.message }), true);
    } finally {
      vsx.loading = false;
    }
  }

  /**
   * 「Themes」には色テーマの無いもの（アイコンテーマなど）も含まれるので、package.json を見て
   * 色テーマの数を表示し、無いものは取り込めない表示にする（4 件ずつ並行して確認）
   */
  async function vsxCheckManifests(items) {
    const queue = items.slice();
    const worker = async () => {
      for (let li = queue.shift(); li; li = queue.shift()) {
        const x = li.__vsx;
        if (!x || !x.version) continue;
        try {
          const u = `https://open-vsx.org/api/${encodeURIComponent(x.namespace)}/${encodeURIComponent(x.name)}/${encodeURIComponent(x.version)}/file/package.json`;
          const res = await fetch(u);
          if (!res.ok) continue;
          const pkg = await res.json();
          const n = ((pkg.contributes && pkg.contributes.themes) || []).length;
          const meta = $('.vmeta', li);
          if (n) {
            vsxMeta(meta, [t('色テーマ {n} 種', { n })], true);
          } else {
            li.classList.add('nothemes');
            const btn = $('.vbtn', li);
            btn.disabled = true;
            btn.classList.remove('primary');
            btn.textContent = t('色テーマなし');
          }
        } catch (e) { /* 確認できなくても取り込みは試せる */ }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
  }

  function bindVsx() {
    $('#vsx-go').addEventListener('click', () => vsxSearch(true));
    $('#vsx-q').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        vsxSearch(true);
      }
    });
    $('#vsx-sort').addEventListener('change', () => { if (vsx.searched) vsxSearch(true); });
    $('#vsx-more').addEventListener('click', () => vsxSearch(false));
  }

  function bindThemes() {
    $('#theme-file').addEventListener('change', (e) => {
      const files = [...(e.target.files || [])];
      e.target.value = '';
      if (!files.length) return;
      runThemeImport(async () => {
        const out = [];
        for (const f of files) {
          try {
            out.push(...(await importThemeBytes(new Uint8Array(await f.arrayBuffer()), f.name)));
          } catch (err) {
            throw new Error(`${f.name}: ${t(err.message)}`);
          }
        }
        return out;
      });
    });
    $('#theme-url-btn').addEventListener('click', () => {
      const url = $('#theme-url').value.trim();
      if (!U.isSafeUrl(url) || !/^https?:/.test(url)) {
        setThemeStatus(t('http(s) の URL を入力してください'), true);
        return;
      }
      runThemeImport(async () => {
        let res;
        try {
          res = await fetch(url, { cache: 'no-store' }); // 大きなファイルはブラウザのキャッシュに残さない
        } catch (e) {
          throw new Error(t('ダウンロードできませんでした'));
        }
        if (!res.ok) throw new Error(t('ダウンロードできませんでした（HTTP {status}）', { status: res.status }));
        const added = await importThemeBytes(new Uint8Array(await res.arrayBuffer()), url);
        $('#theme-url').value = '';
        return added;
      });
    });
    $('#color-preview').addEventListener('click', (e) => {
      if (e.target.closest('a')) e.preventDefault();
    });
  }

  // ------------------------------------------------------------ インストールの状態
  async function renderInstallInfo() {
    const info = await U.installInfo(chrome);
    $('#install-warn').hidden = !info.keyless;
    const how = info.type === 'normal' ? t('ストアからインストール')
      : info.keyless ? t('zip から直接読み込み（ID 固定なし）')
        : info.type === 'development' ? t('zip から直接読み込み（サイドロード版）')
          : info.type || t('不明');
    $('#install-info').textContent = t('拡張機能 ID: {id}（{how}）', { id: info.id, how })
      + (info.id === U.SIDELOAD_ID ? '' : info.type === 'development' ? '\n' + t('サイドロード版の ID は {id} です。ID が違うと設定は引き継がれません', { id: U.SIDELOAD_ID }) : '');
  }

  // ------------------------------------------------------------ bindings
  function actionOptions(select, selected) {
    select.innerHTML = '';
    const groups = {};
    for (const a of U.ACTIONS) {
      if (!groups[a.group]) {
        groups[a.group] = document.createElement('optgroup');
        groups[a.group].label = U.groupLabel(a.group);
        select.appendChild(groups[a.group]);
      }
      const o = document.createElement('option');
      o.value = a.id;
      o.textContent = U.actionLabel(a.id) + (U.apiAvailable(a.api, chrome) ? '' : t('（このブラウザでは未対応）'));
      groups[a.group].appendChild(o);
    }
    select.value = selected || 'back';
  }

  function renderBindings() {
    const ul = $('#bindings');
    ul.innerHTML = '';
    const order = 'LRUDH';
    const sorted = S.bindings
      .map((b, i) => ({ b, i }))
      .sort((x, y) => x.b.g.length - y.b.g.length || cmp(x.b.g, y.b.g));
    function cmp(a, b) {
      for (let i = 0; i < Math.min(a.length, b.length); i++) {
        const d = order.indexOf(a[i]) - order.indexOf(b[i]);
        if (d) return d;
      }
      return a.length - b.length;
    }
    for (const { b, i } of sorted) {
      const li = document.createElement('li');
      li.className = 'binding';
      const a = U.ACTION_MAP[b.action];
      li.innerHTML = `
        <button class="g" title="${t('編集')}"></button>
        <div class="desc"><div class="name"></div><div class="param"></div></div>
        <button class="edit" title="${t('編集')}" aria-label="${t('編集')}">›</button>`;
      $('.g', li).textContent = U.gestureToArrows(b.g);
      if (U.scopeOf(b) === 'link') {
        li.classList.add('link-scope');
        const tag = document.createElement('span');
        tag.className = 'scope';
        tag.textContent = a && a.target === 'image' ? t('画像の上') : t('リンクの上');
        $('.g', li).appendChild(tag);
      }
      $('.name', li).textContent = U.actionLabel(b.action);
      $('.param', li).textContent = a && a.param === 'url'
        ? (b.param || t('（URL 未設定）')) + (OPEN_LABEL[b.open] ? t(OPEN_LABEL[b.open]) : '')
        : a && a.param === 'folder' && b.param ? t('フォルダ: {f}', { f: b.param }) : '';
      if (a && !U.apiAvailable(a.api, chrome)) $('.param', li).textContent = t('このブラウザでは未対応です');
      li.addEventListener('click', () => openRecorder(i));
      ul.appendChild(li);
    }
  }

  const OPEN_LABEL = { current: '', new: '　［新しいタブ］', bg: '　［バックグラウンド］' };

  // ------------------------------------------------------------ recorder dialog
  const dlg = $('#recorder');
  let recIndex = -1; // -1 = 新規
  let recG = '';

  function recRender() {
    $('#rec-current').textContent = U.gestureToArrows(recG) || '—';
    const scope = U.scopeOf({ action: $('#rec-action').value });
    const conflict = S.bindings.findIndex((b, i) => b.g === recG && i !== recIndex && U.scopeOf(b) === scope);
    const c = $('#rec-conflict');
    if (recG && conflict >= 0) {
      const a = U.ACTION_MAP[S.bindings[conflict].action];
      c.textContent = t('「{a}」に割り当て済みです。保存すると置き換わります。', { a: U.actionLabel(S.bindings[conflict].action) });
      c.hidden = false;
    } else {
      c.hidden = true;
    }
    $('#rec-holdnote').hidden = recG[0] !== 'H' || U.hasHoldStart(S);
    const act = U.ACTION_MAP[$('#rec-action').value];
    const needParam = !!(act && act.param);
    const isUrl = needParam && act.param === 'url';
    $('#rec-param-row').hidden = !needParam;
    $('#rec-open-row').hidden = !isUrl;
    $('#rec-param-label').textContent = isUrl ? 'URL' : t('フォルダ名');
    $('#rec-param').placeholder = isUrl ? 'https://example.com/?q=%s' : t('空欄なら標準の場所');
    const unsupported = act && !U.apiAvailable(act.api, chrome);
    $('#rec-unsupported').hidden = !unsupported;
    $('#rec-scope-note').hidden = scope !== 'link';
    $('#rec-ok').disabled = !recG;
    $('#rec-delete').hidden = recIndex < 0;
  }

  function openRecorder(index) {
    recIndex = index;
    const b = index >= 0 ? S.bindings[index] : { g: '', action: 'back', param: '', open: 'current' };
    recG = b.g;
    $('#rec-title').textContent = index >= 0 ? t('ジェスチャーを編集') : t('ジェスチャーを登録');
    actionOptions($('#rec-action'), b.action);
    $('#rec-param').value = b.param || (b.action === 'search_selection' ? 'https://www.google.com/search?q=%s' : '');
    $('#rec-open').value = b.open || 'current';
    $('#rec-hint').textContent = t('ここに指で描く');
    recRender();
    if (dlg.showModal) dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  function closeRecorder() {
    if (dlg.close) dlg.close();
    else dlg.removeAttribute('open');
  }

  /**
   * 軌跡の色の候補: 選んでいる配色の色（背景色は軌跡が見えなくなるので除く）。
   * ボタンで選べるほか、色の選択画面（input type=color）の候補にも出す
   */
  const SWATCH_KEYS = ['link', 'visited', 'heading', 'fg', 'muted', 'codeFg', 'buttonBg', 'border'];
  function trailCandidates() {
    const th = curTheme();
    const c = U.completeColors(th.colors, th.type);
    const seen = new Set();
    const out = [];
    for (const k of SWATCH_KEYS) {
      const hex = c[k].slice(0, 7).toLowerCase();
      if (seen.has(hex) || U.contrastRatio(hex, c.bg) < 2) continue; // 同じ色・背景と見分けにくい色は出さない
      seen.add(hex);
      out.push({ key: k, hex });
    }
    return { theme: th, list: out };
  }

  function renderTrailSwatches() {
    const box = $('#trail-swatches');
    if (!box) return;
    const { theme, list } = trailCandidates();
    $('#trail-swatch-theme').textContent = t('配色「{name}」の色', { name: theme.name });
    const cur = String(S.gesture.trailColor || '').toLowerCase();
    box.innerHTML = '';
    box.style.setProperty('--sw-bg', U.completeColors(theme.colors, theme.type).bg);
    for (const { key, hex } of list) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch' + (hex === cur ? ' on' : '');
      b.style.setProperty('--sw', hex);
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(hex === cur));
      b.title = `${t(U.COLOR_KEY_LABELS[key])} ${hex}`;
      b.setAttribute('aria-label', b.title);
      b.dataset.hex = hex;
      b.addEventListener('click', () => {
        S.gesture.trailColor = hex;
        renderFields();
        save(true);
      });
      box.appendChild(b);
    }
    const dl = $('#trail-color-list');
    dl.innerHTML = '';
    for (const { hex } of list) {
      const o = document.createElement('option');
      o.value = hex;
      dl.appendChild(o);
    }
  }

  /** 設定画面で描くときの軌跡の色（「配色に合わせる」で配色が ON なら、選んでいる配色のリンク色） */
  function padColor() {
    if (S.gesture.uiColors === 'theme' && S.color.enabled) {
      const th = U.colorThemeById(S, S.color.theme);
      if (th) return U.completeColors(th.colors, th.type).link;
    }
    return S.gesture.trailColor;
  }

  function bindRecorder() {
    UbiUpPad.attachPad($('#rec-pad'), {
      getMinStroke: () => S.gesture.minStroke,
      getHoldMs: () => S.gesture.holdMs,
      getColor: () => padColor(),
      onChange: (g) => {
        $('#rec-hint').textContent = U.gestureToArrows(g) || '…';
      },
      onEnd: (g) => {
        if (g) recG = g;
        $('#rec-hint').textContent = g ? t('もう一度描くと上書きします') : t('ここに指で描く');
        recRender();
      }
    });
    $$('.rec-buttons button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = btn.dataset.dir;
        if (d === 'BS') recG = recG.slice(0, -1);
        else if (recG[recG.length - 1] !== d && recG.length < 12) recG += d;
        recRender();
      });
    });
    $('#rec-action').addEventListener('change', () => {
      const v = $('#rec-action').value;
      if (v === 'search_selection' && !$('#rec-param').value) {
        $('#rec-param').value = 'https://www.google.com/search?q=%s';
        $('#rec-open').value = 'new';
      }
      if (v === 'link_open_with' && !$('#rec-param').value) {
        $('#rec-param').value = 'https://translate.google.com/translate?sl=auto&tl=ja&u=%l';
        $('#rec-open').value = 'new';
      }
      recRender();
    });
    $('#rec-ok').addEventListener('click', () => {
      if (!recG) return;
      const action = $('#rec-action').value;
      const entry = {
        g: recG,
        action,
        param: U.ACTION_MAP[action].param ? $('#rec-param').value.trim() : '',
        open: U.ACTION_MAP[action].param === 'url' ? $('#rec-open').value : 'current'
      };
      if (entry.param && U.ACTION_MAP[action].param === 'url' && !U.isSafeUrl(entry.param.replace(/%[utshlk%]/g, 'x'))) {
        toast(t('http(s) の URL を指定してください'));
        return;
      }
      let list = S.bindings.slice();
      if (recIndex >= 0) list[recIndex] = entry;
      else list.push(entry);
      // 重複は今回の内容を優先
      const keep = recIndex >= 0 ? recIndex : list.length - 1;
      list = list.filter((b, i) => i === keep || b.g !== entry.g || U.scopeOf(b) !== U.scopeOf(entry));
      S.bindings = list;
      closeRecorder();
      renderBindings();
      save(true);
    });
    $('#rec-delete').addEventListener('click', () => {
      if (recIndex < 0) return;
      S.bindings.splice(recIndex, 1);
      closeRecorder();
      renderBindings();
      save(true);
    });
  }

  // ------------------------------------------------------------ test pad
  function bindTestPad() {
    UbiUpPad.attachPad($('#test-pad'), {
      getMinStroke: () => S.gesture.minStroke,
      getHoldMs: () => S.gesture.holdMs,
      getColor: () => padColor(),
      onChange: (g) => {
        $('#test-result').textContent = U.gestureToArrows(g) || '…';
      },
      onEnd: (g) => {
        const b = U.findBinding(S, g);
        const a = b && U.ACTION_MAP[b.action];
        const lb = U.findBinding(S, g, { link: 'x', image: 'x' });
        const la = lb && lb !== b && U.ACTION_MAP[lb.action];
        $('#test-result').textContent = g
          ? `${U.gestureToArrows(g)}　${a ? U.actionLabel(b.action) : t('（未割り当て）')}${la ? t('／リンク上: {a}', { a: U.actionLabel(lb.action) }) : ''}`
          : t('ここに描いてください');
      }
    });
  }

  // ------------------------------------------------------------ sites
  function renderSites() {
    const ul = $('#sites');
    ul.innerHTML = '';
    const hosts = Object.keys(S.sites).sort();
    $('#sites-empty').hidden = hosts.length > 0;
    for (const h of hosts) {
      const s = S.sites[h];
      const li = document.createElement('li');
      li.className = 'site';
      const tags = [];
      if (s.gesture === false) tags.push(t('ジェスチャー OFF'));
      if (s.direct === false) tags.push(t('なぞって描く OFF'));
      if (s.fab === false) tags.push(t('ボタン非表示'));
      if (s.font === true) tags.push(t('フォント ON'));
      if (s.font === false) tags.push(t('フォント OFF'));
      if (s.scale) tags.push(t('文字 {n}%', { n: s.scale }));
      if (s.dark) tags.push(t('ダーク'));
      if (s.autoFit === false) tags.push(t('自動拡大 OFF'));
      if (s.color === true) tags.push(t('配色 ON'));
      if (s.color === false) tags.push(t('配色 OFF'));
      if (s.colorTheme) {
        const th = U.colorThemeById(S, s.colorTheme);
        if (th) tags.push(t('配色: {name}', { name: th.name }));
      }
      li.innerHTML = '<div class="host"></div><div class="tags"></div><button class="btn small ghost"></button>';
      $('button', li).textContent = t('削除');
      $('.host', li).textContent = h;
      $('.tags', li).textContent = tags.join(' / ') || t('（なし）');
      $('button', li).addEventListener('click', () => {
        delete S.sites[h];
        renderSites();
        save(true);
      });
      ul.appendChild(li);
    }
  }

  // ------------------------------------------------------------ bookmarks
  async function renderBookmarkFolders() {
    const card = $('#bookmark-card');
    if (!U.apiAvailable('bookmarks', chrome)) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    const sel = $('#bookmark-folder');
    const tree = await chrome.bookmarks.getTree();
    sel.innerHTML = '';
    const add = (value, label) => {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = label;
      sel.appendChild(o);
    };
    add('', t('自動（ブックマークバー）'));
    const walk = (nodes, depth) => {
      for (const n of nodes || []) {
        if (n.url) continue;
        add(n.id, '\u3000'.repeat(depth) + (n.title || t('（名前なし）')));
        walk(n.children, depth + 1);
      }
    };
    walk(tree[0] && tree[0].children, 0);
    sel.value = [...sel.options].some((o) => o.value === S.bookmarkFolder) ? S.bookmarkFolder : '';
  }
  function bindBookmarkFolders() {
    $('#bookmark-folder').addEventListener('change', (e) => {
      S.bookmarkFolder = e.target.value;
      save(true);
    });
  }

  // ------------------------------------------------------------ backup
  function bindBackup() {
    $('#export').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `ubiup-settings-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });
    $('#import').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        // フォント本体は書き出しに含まれないため、この端末のフォント一覧を引き継ぐ
        if (data && data.font) data.font.userFonts = S.font.userFonts;
        S = U.normalizeSettings(data);
        renderAll();
        await save(true);
        toast(t('読み込みました'));
      } catch (err) {
        toast(t('読み込めませんでした: JSON を確認してください'));
      }
      e.target.value = '';
    });
    $('#reset-all').addEventListener('click', () => {
      if (!confirm(t('すべての設定を初期状態に戻しますか？（取り込んだフォントも削除されます）'))) return;
      chrome.storage.local.remove(S.font.userFonts.map((x) => U.userFontKey(x.id)));
      faceCache.clear();
      S = U.normalizeSettings({});
      renderAll();
      save(true);
    });
    $('#reset-bindings').addEventListener('click', () => {
      if (!confirm(t('ジェスチャーの割り当てを初期状態に戻しますか？'))) return;
      S.bindings = U.clone(U.DEFAULTS.bindings);
      S = U.normalizeSettings(S);
      renderBindings();
      save(true);
    });
  }

  // ------------------------------------------------------------ tabs
  function bindTabs() {
    $$('.tab').forEach((t) => {
      t.addEventListener('click', () => {
        $$('.tab').forEach((x) => x.classList.toggle('active', x === t));
        $$('.panel').forEach((p) => p.classList.toggle('active', p.id === 'panel-' + t.dataset.tab));
        if (t.dataset.tab === 'sites') renderSites();
        history.replaceState(null, '', '#' + t.dataset.tab);
        window.scrollTo(0, 0);
      });
    });
    const h = location.hash.slice(1);
    const t = h && $(`.tab[data-tab="${h}"]`);
    if (t) t.click();
  }

  function renderAll() {
    I.setLang(S.uiLang);
    renderFields();
    renderBindings();
    renderSites();
    renderUserFonts();
    renderThemes();
    renderBookmarkFolders().catch(() => {});
    I.apply(document);
  }

  // ------------------------------------------------------------ init
  (async function init() {
    $('#ver').textContent = 'v' + chrome.runtime.getManifest().version;
    await load();
    renderAll();
    bindFields();
    bindRecorder();
    bindTestPad();
    bindBackup();
    bindUserFonts();
    bindThemes();
    renderInstallInfo().catch(() => {});
    bindVsx();
    bindBookmarkFolders();
    bindTabs();
    $('#add-binding').addEventListener('click', () => openRecorder(-1));
  })();
})();
