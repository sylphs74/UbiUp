/* UbiUp ポップアップ（現在のサイト向けクイック設定） */
(function () {
  'use strict';
  const U = window.UbiUp;
  const KEY = 'settings';
  const $ = (s) => document.querySelector(s);
  let S = U.normalizeSettings({});
  let host = '';

  const site = () => S.sites[host] || {};
  const fontActive = () => (site().font !== undefined ? site().font : S.font.enabled);
  const effectiveScale = () => site().scale || (fontActive() ? S.font.scale : 100);

  async function save() {
    await chrome.storage.local.set({ [KEY]: S });
  }
  function patchSite(patch) {
    const cur = Object.assign({}, site(), patch);
    for (const k of Object.keys(cur)) if (cur[k] === undefined || cur[k] === null) delete cur[k];
    if (Object.keys(cur).length) S.sites[host] = cur;
    else delete S.sites[host];
    render();
    return save();
  }

  function render() {
    $('#master').checked = S.gesture.enabled;
    if (!host) return;
    const s = site();
    $('#s-gesture').checked = s.gesture !== false;
    $('#s-direct').checked = s.direct !== false;
    $('#s-direct').disabled = !S.gesture.direct || s.gesture === false;
    $('#s-fab').checked = s.fab !== false;
    $('#s-fab').disabled = !S.gesture.fab || s.gesture === false;
    $('#s-font').checked = fontActive();
    $('#s-dark').checked = !!s.dark;
    $('#s-autofit').checked = S.font.autoFit && s.autoFit !== false;
    $('#s-autofit').disabled = !S.font.autoFit;
    $('#s-scale').value = effectiveScale();
    $('#s-scale-out').textContent = effectiveScale() + '%';
  }

  async function init() {
    const r = await chrome.storage.local.get(KEY);
    S = U.normalizeSettings(r[KEY]);
    window.UbiUpI18n.setLang(S.uiLang);
    window.UbiUpI18n.apply(document);
    let tab = null;
    try {
      [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    } catch (e) { /* ignore */ }
    try {
      const u = new URL(tab && tab.url);
      if (/^(https?|file|ftp):$/.test(u.protocol)) host = u.hostname || u.protocol;
    } catch (e) { /* ignore */ }
    $('#site').textContent = host || '';
    $('#site-card').hidden = !host;
    $('#unsupported').hidden = !!host;
    render();

    $('#master').addEventListener('change', (e) => {
      S.gesture.enabled = e.target.checked;
      save();
    });
    $('#s-gesture').addEventListener('change', (e) => patchSite({ gesture: e.target.checked ? undefined : false }));
    $('#s-direct').addEventListener('change', (e) => patchSite({ direct: e.target.checked ? undefined : false }));
    $('#s-fab').addEventListener('change', (e) => patchSite({ fab: e.target.checked ? undefined : false }));
    $('#s-font').addEventListener('change', (e) => {
      const v = e.target.checked;
      patchSite({ font: v === S.font.enabled ? undefined : v });
    });
    $('#s-dark').addEventListener('change', (e) => patchSite({ dark: e.target.checked || undefined }));
    $('#s-autofit').addEventListener('change', (e) => patchSite({ autoFit: e.target.checked ? undefined : false }));
    $('#s-scale').addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      $('#s-scale-out').textContent = v + '%';
    });
    $('#s-scale').addEventListener('change', (e) => {
      const v = parseInt(e.target.value, 10);
      const base = fontActive() ? S.font.scale : 100;
      patchSite({ scale: v === base ? undefined : v });
    });
    $('#s-reset').addEventListener('click', () => {
      delete S.sites[host];
      render();
      save();
    });
    $('#options').addEventListener('click', () => {
      chrome.runtime.openOptionsPage();
      window.close();
    });
  }
  init();
})();
