/* E2E 用の chrome.* モック（ページの main world に注入） */
(() => {
  window.__UBIUP_TEST = true;
  const L = { storage: [], message: [] };
  const store = {};
  const init = window.__UBIUP_INIT;
  if (init) store.settings = init;
  const copy = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  window.__sent = [];
  window.__calls = [];
  window.chrome = {
    storage: {
      local: {
        get: async (k) => (store[k] !== undefined ? { [k]: copy(store[k]) } : {}),
        set: async (o) => {
          for (const k of Object.keys(o)) {
            const old = store[k];
            store[k] = copy(o[k]);
            L.storage.forEach((f) => f({ [k]: { oldValue: old, newValue: copy(store[k]) } }, 'local'));
          }
        }
      },
      onChanged: { addListener: (f) => L.storage.push(f) }
    },
    runtime: {
      id: 'ubiuptest',
      sendMessage: async (m) => {
        window.__sent.push(m);
        return { ok: true, message: m.action === 'tab_reopen' ? '閉じたタブはありません' : null };
      },
      onMessage: { addListener: (f) => L.message.push(f) },
      getManifest: () => ({ version: '0.1.0' }),
      openOptionsPage: async () => window.__calls.push('openOptionsPage')
    },
    tabs: { query: async () => [{ url: window.__TAB_URL || location.href }] }
  };
  window.__store = store;
  window.__setSettings = (s) => window.chrome.storage.local.set({ settings: s });
  window.__vib = [];
  navigator.vibrate = (ms) => { window.__vib.push(ms); return true; };
  // ナビゲーション系はスタブ化して呼び出しを記録
  history.back = () => window.__calls.push('back');
  history.forward = () => window.__calls.push('forward');
})();
