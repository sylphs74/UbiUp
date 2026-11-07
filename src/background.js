/*
 * UbiUp background (service worker)
 *   タブ操作など、content script から実行できないアクションを担当する。
 */
importScripts('shared/core.js');

const U = self.UbiUp;
const KEY = 'settings';
const CLOSED_MAX = 25;

// ---------------------------------------------------------------- storage helpers
const sessionArea = chrome.storage.session || null;
const memory = {};
async function sget(key, def) {
  if (!sessionArea) return key in memory ? memory[key] : def;
  const r = await sessionArea.get(key);
  return key in r ? r[key] : def;
}
async function sset(key, val) {
  if (!sessionArea) {
    memory[key] = val;
    return;
  }
  await sessionArea.set({ [key]: val });
}

// ---------------------------------------------------------------- closed tab stack (sessions API の代替)
let tabMap = null; // tabId -> { url, title }
let saveTimer = 0;

async function loadTabMap() {
  if (tabMap) return tabMap;
  tabMap = (await sget('tabmap', null)) || {};
  try {
    const tabs = await chrome.tabs.query({});
    for (const t of tabs) if (t.url) tabMap[t.id] = { url: t.url, title: t.title || '' };
  } catch (e) { /* ignore */ }
  return tabMap;
}
function saveTabMapSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => sset('tabmap', tabMap), 300);
}
function restorable(url) {
  return !!url && /^(https?|ftp|file):/.test(url);
}

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (!info.url && !info.title) return;
  await loadTabMap();
  tabMap[tabId] = { url: tab.url || '', title: tab.title || '' };
  saveTabMapSoon();
});
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await loadTabMap();
  const t = tabMap[tabId];
  delete tabMap[tabId];
  saveTabMapSoon();
  if (t && restorable(t.url)) {
    const stack = await sget('closed', []);
    stack.push(t);
    while (stack.length > CLOSED_MAX) stack.shift();
    await sset('closed', stack);
  }
});

async function reopenClosed(tab) {
  // 1) sessions API（履歴ごと復元できる）
  if (chrome.sessions && chrome.sessions.getRecentlyClosed) {
    try {
      const list = await chrome.sessions.getRecentlyClosed({ maxResults: 1 });
      if (list && list.length) {
        await chrome.sessions.restore();
        await popClosed(list[0].tab && list[0].tab.url);
        return null;
      }
    } catch (e) { /* フォールバック */ }
  }
  // 2) 自前の履歴
  const stack = await sget('closed', []);
  const t = stack.pop();
  await sset('closed', stack);
  if (!t) return '閉じたタブはありません';
  await chrome.tabs.create({ url: t.url, index: tab ? tab.index + 1 : undefined });
  return null;
}
async function popClosed(url) {
  if (!url) return;
  const stack = await sget('closed', []);
  const i = stack.map((x) => x.url).lastIndexOf(url);
  if (i >= 0) {
    stack.splice(i, 1);
    await sset('closed', stack);
  }
}

// ---------------------------------------------------------------- actions
async function siblings(tab) {
  const tabs = await chrome.tabs.query({ windowId: tab.windowId });
  return tabs.sort((a, b) => a.index - b.index);
}

async function exec(action, tab, msg) {
  switch (action) {
    case 'reload_nocache':
      await chrome.tabs.reload(tab.id, { bypassCache: true });
      return null;
    case 'tab_new':
      await chrome.tabs.create({ index: tab.index + 1, openerTabId: tab.id });
      return null;
    case 'tab_close':
      await chrome.tabs.remove(tab.id);
      return null;
    case 'tab_reopen':
      return reopenClosed(tab);
    case 'tab_duplicate':
      await chrome.tabs.duplicate(tab.id);
      return null;
    case 'tab_next':
    case 'tab_prev': {
      const tabs = await siblings(tab);
      if (tabs.length < 2) return 'ほかのタブがありません';
      const i = tabs.findIndex((t) => t.id === tab.id);
      const d = action === 'tab_next' ? 1 : -1;
      const next = tabs[(i + d + tabs.length) % tabs.length];
      await chrome.tabs.update(next.id, { active: true });
      return null;
    }
    case 'tab_close_others': {
      const tabs = await siblings(tab);
      const ids = tabs.filter((t) => t.id !== tab.id && !t.pinned).map((t) => t.id);
      if (!ids.length) return 'ほかのタブがありません';
      await chrome.tabs.remove(ids);
      return { message: '{n} 個のタブを閉じました', vars: { n: ids.length } };
    }
    case 'open_options':
      await chrome.runtime.openOptionsPage();
      return null;
    case 'open': {
      if (!U.isSafeUrl(msg.url)) return '開けない URL です';
      const props = { url: msg.url, active: msg.active !== false, index: tab.index + 1, openerTabId: tab.id };
      try {
        await chrome.tabs.create(props);
      } catch (e) {
        // openerTabId / index に未対応の環境向け
        await chrome.tabs.create({ url: msg.url, active: props.active });
      }
      return null;
    }
    default:
      return { message: '未対応のアクションです: {a}', vars: { a: action } };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || (msg.type !== 'exec' && msg.type !== 'open')) return false;
  const tab = sender.tab;
  if (!tab) {
    sendResponse({ ok: false });
    return false;
  }
  const action = msg.type === 'open' ? 'open' : msg.action;
  exec(action, tab, msg)
    // 文言は content script 側で表示言語に合わせて翻訳する（日本語の文言がキー）
    .then((r) => sendResponse(Object.assign({ ok: true }, typeof r === 'object' && r ? r : { message: r })))
    .catch((e) => sendResponse({ ok: false, message: '実行できませんでした: {e}', vars: { e: e && e.message ? e.message : String(e) } }));
  return true;
});

// ---------------------------------------------------------------- install
chrome.runtime.onInstalled.addListener(async (details) => {
  const r = await chrome.storage.local.get(KEY);
  await chrome.storage.local.set({ [KEY]: U.normalizeSettings(r[KEY]) });
  if (details.reason === 'install') {
    try { await chrome.runtime.openOptionsPage(); } catch (e) { /* ignore */ }
  }
});
