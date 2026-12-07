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

// ---------------------------------------------------------------- browser features
const UNSUPPORTED = 'このブラウザでは使えない機能です';
const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

/**
 * 保存先の既定フォルダ。
 *   設定で選んだフォルダ → 無ければブックマークバー（Vivaldi ではブックマーク画面の最上位に表示される）。
 *   API の既定（「その他のブックマーク」）は Vivaldi のモバイル版で表示されないため使わない。
 */
async function defaultFolder() {
  const r = await chrome.storage.local.get(KEY);
  const pref = r[KEY] && r[KEY].bookmarkFolder;
  if (pref) {
    try {
      const [n] = await chrome.bookmarks.get(pref);
      if (n && !n.url) return n;
    } catch (e) { /* 削除されたフォルダ → 既定へ */ }
  }
  const [root] = await chrome.bookmarks.getTree();
  const kids = (root && root.children) || [];
  return kids.find((k) => k.folderType === 'bookmarks-bar') || kids.find((k) => k.id === '1') || kids[0];
}

/** 「その他のブックマーク」（Vivaldi のモバイル版では見えない場所） */
async function hiddenOtherFolderId() {
  const [root] = await chrome.bookmarks.getTree();
  const kids = (root && root.children) || [];
  const other = kids.find((k) => k.folderType === 'other') || kids.find((k) => k.id === '2');
  return other ? other.id : null;
}

/** 保存先フォルダ（フォルダ名の指定があれば既定フォルダの中に探し、無ければ作る） */
async function targetFolder(name) {
  const base = await defaultFolder();
  name = (name || '').trim();
  if (!name) return base;
  const children = await chrome.bookmarks.getChildren(base.id);
  const found = children.find((b) => !b.url && b.title === name);
  if (found) return found;
  return chrome.bookmarks.create({ parentId: base.id, title: name });
}

async function addBookmark(url, title, folderName) {
  if (!U.apiAvailable('bookmarks')) return UNSUPPORTED;
  if (!U.isSafeUrl(url)) return 'ブックマークできないページです';
  const folder = await targetFolder(folderName);
  const existing = await chrome.bookmarks.search({ url });
  if (existing.length) {
    // 以前の版で見えない場所に保存されたものは、保存先へ移す
    const hidden = await hiddenOtherFolderId();
    const stray = existing.filter((b) => b.parentId === hidden && hidden !== folder.id);
    if (stray.length && stray.length === existing.length) {
      await chrome.bookmarks.move(stray[0].id, { parentId: folder.id });
      return { message: '「{f}」に移動しました', vars: { f: folder.title } };
    }
    return 'すでにブックマークに追加されています';
  }
  await chrome.bookmarks.create({ parentId: folder.id, title: title || url, url });
  return { message: '「{f}」にブックマークしました', vars: { f: folder.title || 'ブックマーク' } };
}

async function toggleBookmark(url, title, folderName) {
  if (!U.apiAvailable('bookmarks')) return UNSUPPORTED;
  if (!U.isSafeUrl(url)) return 'ブックマークできないページです';
  const existing = await chrome.bookmarks.search({ url });
  if (existing.length) {
    for (const b of existing) await chrome.bookmarks.remove(b.id);
    return 'ブックマークを解除しました';
  }
  return addBookmark(url, title, folderName);
}

async function addReadingList(url, title) {
  if (!U.apiAvailable('readingList')) return UNSUPPORTED;
  if (!/^https?:/.test(url || '')) return 'リーディングリストに追加できないページです';
  const found = await chrome.readingList.query({ url }).catch(() => []);
  if (found && found.length) return 'すでにリーディングリストにあります';
  await chrome.readingList.addEntry({ url, title: title || url, hasBeenRead: false });
  return 'リーディングリストに追加しました';
}

async function openPrivate(url) {
  if (!U.apiAvailable('windows')) return UNSUPPORTED;
  try {
    await chrome.windows.create(Object.assign({ incognito: true }, url ? { url } : {}));
    return null;
  } catch (e) {
    return 'プライベートタブを開けませんでした';
  }
}

async function stepZoom(tab, dir) {
  if (!U.apiAvailable('zoom')) return UNSUPPORTED;
  if (dir === 0) {
    await chrome.tabs.setZoom(tab.id, 0);
    return 'ズームを元に戻しました';
  }
  const cur = await chrome.tabs.getZoom(tab.id);
  let next = dir > 0 ? ZOOM_STEPS.find((z) => z > cur + 0.001) : [...ZOOM_STEPS].reverse().find((z) => z < cur - 0.001);
  if (!next) next = cur;
  await chrome.tabs.setZoom(tab.id, next);
  return { message: 'ズーム {n}%', vars: { n: Math.round(next * 100) } };
}

/** ブラウザの内部ページ（chrome:// は Vivaldi では vivaldi:// として開かれる） */
const INTERNAL = {
  open_history: 'chrome://history/',
  open_bookmarks: 'chrome://bookmarks/',
  open_downloads: 'chrome://downloads/',
  open_browser_settings: 'chrome://settings/',
  open_extensions: 'chrome://extensions/'
};
async function openInternal(action, tab) {
  try {
    await chrome.tabs.create({ url: INTERNAL[action], index: tab.index + 1 });
    return null;
  } catch (e) {
    return 'このブラウザでは開けないページです';
  }
}

async function exec(action, tab, msg) {
  if (INTERNAL[action]) return openInternal(action, tab);
  switch (action) {
    case 'bookmark_add':
      return addBookmark(tab.url, tab.title, msg.param);
    case 'bookmark_toggle':
      return toggleBookmark(tab.url, tab.title, msg.param);
    case 'link_bookmark':
      return addBookmark(msg.link, msg.linkText, msg.param);
    case 'reading_list_add':
      return addReadingList(tab.url, tab.title);
    case 'link_reading_list':
      return addReadingList(msg.link, msg.linkText);
    case 'private_tab_new':
      return openPrivate();
    case 'link_private':
      return U.isSafeUrl(msg.link) ? openPrivate(msg.link) : '開けない URL です';
    case 'zoom_in':
      return stepZoom(tab, 1);
    case 'zoom_out':
      return stepZoom(tab, -1);
    case 'zoom_reset':
      return stepZoom(tab, 0);
    case 'screenshot': {
      if (!U.apiAvailable('capture')) return UNSUPPORTED;
      try {
        const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
        return { dataUrl };
      } catch (e) {
        return '画面を保存できませんでした';
      }
    }
    case 'tab_pin':
      await chrome.tabs.update(tab.id, { pinned: !tab.pinned });
      return tab.pinned ? 'タブの固定を解除しました' : 'タブを固定しました';
    case 'tab_mute': {
      const muted = !!(tab.mutedInfo && tab.mutedInfo.muted);
      await chrome.tabs.update(tab.id, { muted: !muted });
      return muted ? 'ミュートを解除しました' : 'タブをミュートしました';
    }
    case 'tab_move_left':
    case 'tab_move_right': {
      const tabs = await siblings(tab);
      const i = tabs.findIndex((t) => t.id === tab.id);
      const j = i + (action === 'tab_move_right' ? 1 : -1);
      if (j < 0 || j >= tabs.length) return action === 'tab_move_right' ? 'いちばん右のタブです' : 'いちばん左のタブです';
      await chrome.tabs.move(tab.id, { index: tabs[j].index });
      return null;
    }
    case 'tab_close_right': {
      const tabs = await siblings(tab);
      const ids = tabs.filter((t) => t.index > tab.index && !t.pinned).map((t) => t.id);
      if (!ids.length) return '右側にタブがありません';
      await chrome.tabs.remove(ids);
      return { message: '{n} 個のタブを閉じました', vars: { n: ids.length } };
    }
    case 'tab_reload_all': {
      const tabs = await siblings(tab);
      for (const t of tabs) chrome.tabs.reload(t.id).catch(() => {});
      return { message: '{n} 個のタブを再読み込みしました', vars: { n: tabs.length } };
    }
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
  if (details.reason === 'install' || details.reason === 'update') reinjectContentScripts();
  if (details.reason === 'install') {
    try { await chrome.runtime.openOptionsPage(); } catch (e) { /* ignore */ }
  }
});

/**
 * 開いているタブに content script を入れ直す。
 *   更新・再インストールすると、開いていたタブの古い content script は拡張機能と通信できなくなり、
 *   古い判定・古い設定のまま動き続ける（ページを再読み込みするまで直らない）。
 *   新しい content script は古い方を止めてから動き始める
 */
async function reinjectContentScripts() {
  if (!chrome.scripting) return;
  const cs = (chrome.runtime.getManifest().content_scripts || [])[0];
  if (!cs) return;
  let tabs = [];
  try { tabs = await chrome.tabs.query({}); } catch (e) { return; }
  for (const tab of tabs) {
    if (!tab.id || !/^(https?|file):/.test(tab.url || '') || tab.discarded) continue;
    const target = { tabId: tab.id };
    chrome.scripting.executeScript({ target, func: () => { globalThis.__ubiupReinject = true; } })
      .then(() => chrome.scripting.executeScript({ target, files: cs.js }))
      .catch(() => { /* 入れられないページ（ストアなど）は再読み込みで有効になる */ });
  }
}
