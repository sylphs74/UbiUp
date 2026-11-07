/* UbiUp 設定画面 */
(function () {
  'use strict';
  const U = window.UbiUp;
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
      toast('保存しました');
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
    $$('[data-path]').forEach((el) => {
      const v = getPath(el.dataset.path);
      if (el.type === 'checkbox') el.checked = !!v;
      else el.value = v;
    });
    $$('output[data-for]').forEach((o) => {
      const v = getPath(o.dataset.for);
      o.textContent = (o.dataset.for === 'font.lineHeight' && !v ? 'そのまま'
        : o.dataset.for === 'font.letterSpacing' && !v ? 'そのまま'
          : v + (o.dataset.unit || ''));
    });
    $('#font-family-row').hidden = S.font.preset !== 'custom';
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
        renderFields();
        save();
      };
      el.addEventListener(el.type === 'range' || el.type === 'text' ? 'input' : 'change', handler);
    });
  }

  // ------------------------------------------------------------ font
  function renderFontPresets() {
    const sel = $('#font-preset');
    sel.innerHTML = '';
    for (const p of U.FONT_PRESETS) {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = p.label;
      sel.appendChild(o);
    }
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
    box.style.fontFamily = U.fontFamilyOf(f) || '';
    box.style.fontSize = (16 * f.scale) / 100 + 'px';
    box.style.lineHeight = f.lineHeight > 0 ? String(f.lineHeight) : '';
    box.style.letterSpacing = f.letterSpacing ? f.letterSpacing / 100 + 'em' : '';
    box.classList.toggle('off', !f.enabled);
  }

  // ------------------------------------------------------------ bindings
  function actionOptions(select, selected) {
    select.innerHTML = '';
    const groups = {};
    for (const a of U.ACTIONS) {
      if (!groups[a.group]) {
        groups[a.group] = document.createElement('optgroup');
        groups[a.group].label = a.group;
        select.appendChild(groups[a.group]);
      }
      const o = document.createElement('option');
      o.value = a.id;
      o.textContent = a.label;
      groups[a.group].appendChild(o);
    }
    select.value = selected || 'back';
  }

  function renderBindings() {
    const ul = $('#bindings');
    ul.innerHTML = '';
    const order = 'LRUD';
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
        <button class="g" title="編集"></button>
        <div class="desc"><div class="name"></div><div class="param"></div></div>
        <button class="edit" title="編集" aria-label="編集">›</button>`;
      $('.g', li).textContent = U.gestureToArrows(b.g);
      $('.name', li).textContent = a ? a.label : b.action;
      $('.param', li).textContent = a && a.param ? (b.param || '（URL 未設定）') + (b.newTab ? '　［新しいタブ］' : '') : '';
      li.addEventListener('click', () => openRecorder(i));
      ul.appendChild(li);
    }
  }

  // ------------------------------------------------------------ recorder dialog
  const dlg = $('#recorder');
  let recIndex = -1; // -1 = 新規
  let recG = '';

  function recRender() {
    $('#rec-current').textContent = U.gestureToArrows(recG) || '—';
    const conflict = S.bindings.findIndex((b, i) => b.g === recG && i !== recIndex);
    const c = $('#rec-conflict');
    if (recG && conflict >= 0) {
      const a = U.ACTION_MAP[S.bindings[conflict].action];
      c.textContent = `「${a ? a.label : ''}」に割り当て済みです。保存すると置き換わります。`;
      c.hidden = false;
    } else {
      c.hidden = true;
    }
    const act = U.ACTION_MAP[$('#rec-action').value];
    const needParam = !!(act && act.param);
    $('#rec-param-row').hidden = !needParam;
    $('#rec-newtab-row').hidden = !needParam;
    $('#rec-ok').disabled = !recG;
    $('#rec-delete').hidden = recIndex < 0;
  }

  function openRecorder(index) {
    recIndex = index;
    const b = index >= 0 ? S.bindings[index] : { g: '', action: 'back', param: '', newTab: false };
    recG = b.g;
    $('#rec-title').textContent = index >= 0 ? 'ジェスチャーを編集' : 'ジェスチャーを登録';
    actionOptions($('#rec-action'), b.action);
    $('#rec-param').value = b.param || (b.action === 'search_selection' ? 'https://www.google.com/search?q=%s' : '');
    $('#rec-newtab').checked = !!b.newTab;
    $('#rec-hint').textContent = 'ここに指で描く';
    recRender();
    if (dlg.showModal) dlg.showModal();
    else dlg.setAttribute('open', '');
  }

  function closeRecorder() {
    if (dlg.close) dlg.close();
    else dlg.removeAttribute('open');
  }

  function bindRecorder() {
    UbiUpPad.attachPad($('#rec-pad'), {
      getMinStroke: () => S.gesture.minStroke,
      getColor: () => S.gesture.trailColor,
      onChange: (g) => {
        $('#rec-hint').textContent = U.gestureToArrows(g) || '…';
      },
      onEnd: (g) => {
        if (g) recG = g;
        $('#rec-hint').textContent = g ? 'もう一度描くと上書きします' : 'ここに指で描く';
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
      if ($('#rec-action').value === 'search_selection' && !$('#rec-param').value) {
        $('#rec-param').value = 'https://www.google.com/search?q=%s';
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
        newTab: U.ACTION_MAP[action].param ? $('#rec-newtab').checked : false
      };
      if (entry.param && !U.isSafeUrl(entry.param.replace(/%[utsh%]/g, 'x'))) {
        toast('http(s) の URL を指定してください');
        return;
      }
      let list = S.bindings.slice();
      if (recIndex >= 0) list[recIndex] = entry;
      else list.push(entry);
      // 重複は今回の内容を優先
      const keep = recIndex >= 0 ? recIndex : list.length - 1;
      list = list.filter((b, i) => i === keep || b.g !== entry.g);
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
      getColor: () => S.gesture.trailColor,
      onChange: (g) => {
        $('#test-result').textContent = U.gestureToArrows(g) || '…';
      },
      onEnd: (g) => {
        const b = U.findBinding(S, g);
        const a = b && U.ACTION_MAP[b.action];
        $('#test-result').textContent = g ? `${U.gestureToArrows(g)}　${a ? a.label : '（未割り当て）'}` : 'ここに描いてください';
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
      if (s.gesture === false) tags.push('ジェスチャー OFF');
      if (s.fab === false) tags.push('ボタン非表示');
      if (s.font === true) tags.push('フォント ON');
      if (s.font === false) tags.push('フォント OFF');
      if (s.scale) tags.push(`文字 ${s.scale}%`);
      if (s.dark) tags.push('ダーク');
      li.innerHTML = '<div class="host"></div><div class="tags"></div><button class="btn small ghost">削除</button>';
      $('.host', li).textContent = h;
      $('.tags', li).textContent = tags.join(' / ') || '（なし）';
      $('button', li).addEventListener('click', () => {
        delete S.sites[h];
        renderSites();
        save(true);
      });
      ul.appendChild(li);
    }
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
        S = U.normalizeSettings(JSON.parse(await f.text()));
        renderAll();
        await save(true);
        toast('読み込みました');
      } catch (err) {
        toast('読み込めませんでした: JSON を確認してください');
      }
      e.target.value = '';
    });
    $('#reset-all').addEventListener('click', () => {
      if (!confirm('すべての設定を初期状態に戻しますか？')) return;
      S = U.normalizeSettings({});
      renderAll();
      save(true);
    });
    $('#reset-bindings').addEventListener('click', () => {
      if (!confirm('ジェスチャーの割り当てを初期状態に戻しますか？')) return;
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
    renderFields();
    renderBindings();
    renderSites();
  }

  // ------------------------------------------------------------ init
  (async function init() {
    $('#ver').textContent = 'v' + chrome.runtime.getManifest().version;
    renderFontPresets();
    await load();
    renderAll();
    bindFields();
    bindRecorder();
    bindTestPad();
    bindBackup();
    bindTabs();
    $('#add-binding').addEventListener('click', () => openRecorder(-1));
  })();
})();
