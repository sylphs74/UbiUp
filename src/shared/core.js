/*
 * UbiUp 共通定義
 *   - 既定設定 / アクション一覧 / 設定マージ
 *   - 4方向ストローク認識器
 *   - URL テンプレート展開
 * content script / background / options / popup / node テストから共有する。
 */
(function (root) {
  'use strict';

  const VERSION = 2;

  /** 表示用の翻訳（i18n.js が読み込まれていなければ日本語のまま） */
  const tr = (s, v) => (root.UbiUpI18n ? root.UbiUpI18n.t(s, v) : s);

  /** 方向記号 → 表示用矢印 */
  const ARROWS = { U: '↑', D: '↓', L: '←', R: '→', H: '長押し' };

  /**
   * アクション一覧
   *   where: 'content' = ページ側で実行 / 'bg' = background で実行
   *   param: パラメータ入力欄の種類（'url' = URL テンプレート）
   */
  const ACTIONS = [
    { id: 'none', group: 'その他', label: '（何もしない）', where: 'content' },

    { id: 'back', group: 'ナビゲーション', label: '戻る', where: 'content' },
    { id: 'forward', group: 'ナビゲーション', label: '進む', where: 'content' },
    { id: 'reload', group: 'ナビゲーション', label: '再読み込み', where: 'content' },
    { id: 'reload_nocache', group: 'ナビゲーション', label: 'キャッシュを無視して再読み込み', where: 'bg' },
    { id: 'stop', group: 'ナビゲーション', label: '読み込み中止', where: 'content' },
    { id: 'go_up', group: 'ナビゲーション', label: '上の階層へ', where: 'content' },

    { id: 'scroll_top', group: 'スクロール', label: 'ページ先頭へ', where: 'content' },
    { id: 'scroll_bottom', group: 'スクロール', label: 'ページ末尾へ', where: 'content' },
    { id: 'page_up', group: 'スクロール', label: '1画面上へ', where: 'content' },
    { id: 'page_down', group: 'スクロール', label: '1画面下へ', where: 'content' },

    { id: 'tab_new', group: 'タブ', label: '新しいタブ', where: 'bg' },
    { id: 'tab_close', group: 'タブ', label: 'タブを閉じる', where: 'bg' },
    { id: 'tab_reopen', group: 'タブ', label: '閉じたタブを開き直す', where: 'bg' },
    { id: 'tab_duplicate', group: 'タブ', label: 'タブを複製', where: 'bg' },
    { id: 'tab_next', group: 'タブ', label: '次のタブ', where: 'bg' },
    { id: 'tab_prev', group: 'タブ', label: '前のタブ', where: 'bg' },
    { id: 'tab_close_others', group: 'タブ', label: '他のタブをすべて閉じる', where: 'bg' },
    { id: 'tab_close_right', group: 'タブ', label: '右側のタブをすべて閉じる', where: 'bg' },
    { id: 'tab_reload_all', group: 'タブ', label: 'すべてのタブを再読み込み', where: 'bg' },
    { id: 'tab_pin', group: 'タブ', label: 'タブの固定を切り替え', where: 'bg' },
    { id: 'tab_mute', group: 'タブ', label: 'タブのミュートを切り替え', where: 'bg' },
    { id: 'tab_move_left', group: 'タブ', label: 'タブを左へ移動', where: 'bg' },
    { id: 'tab_move_right', group: 'タブ', label: 'タブを右へ移動', where: 'bg' },

    // ブラウザの機能（ブラウザが対応する拡張機能 API を使う。api = 必要な API）
    { id: 'bookmark_add', group: 'ブラウザ', label: 'ブックマークに追加', where: 'bg', api: 'bookmarks', param: 'folder' },
    { id: 'bookmark_toggle', group: 'ブラウザ', label: 'ブックマークの追加／解除', where: 'bg', api: 'bookmarks', param: 'folder' },
    { id: 'reading_list_add', group: 'ブラウザ', label: 'リーディングリストに追加', where: 'bg', api: 'readingList' },
    { id: 'private_tab_new', group: 'ブラウザ', label: '新しいプライベートタブ', where: 'bg', api: 'windows' },
    { id: 'zoom_in', group: 'ブラウザ', label: 'ページを拡大（ズーム）', where: 'bg', api: 'zoom' },
    { id: 'zoom_out', group: 'ブラウザ', label: 'ページを縮小（ズーム）', where: 'bg', api: 'zoom' },
    { id: 'zoom_reset', group: 'ブラウザ', label: 'ズームを元に戻す', where: 'bg', api: 'zoom' },
    { id: 'screenshot', group: 'ブラウザ', label: '表示中の画面を画像で保存', where: 'bg', api: 'capture' },
    { id: 'open_history', group: 'ブラウザ', label: '履歴を開く', where: 'bg' },
    { id: 'open_bookmarks', group: 'ブラウザ', label: 'ブックマークを開く', where: 'bg' },
    { id: 'open_downloads', group: 'ブラウザ', label: 'ダウンロードを開く', where: 'bg' },
    { id: 'open_browser_settings', group: 'ブラウザ', label: 'ブラウザの設定を開く', where: 'bg' },
    { id: 'open_extensions', group: 'ブラウザ', label: '拡張機能の管理を開く', where: 'bg' },

    { id: 'copy_url', group: 'ページ', label: 'URL をコピー', where: 'content' },
    { id: 'copy_title_url', group: 'ページ', label: 'タイトルと URL をコピー', where: 'content' },
    { id: 'share', group: 'ページ', label: '共有', where: 'content' },
    { id: 'fullscreen', group: 'ページ', label: '全画面表示の切替', where: 'content' },
    { id: 'dark_toggle', group: 'ページ', label: '簡易ダークモードの切替', where: 'content' },
    { id: 'translate', group: 'ページ', label: 'ページを翻訳 (Google)', where: 'content' },
    { id: 'search_selection', group: 'ページ', label: '選択文字列を検索', where: 'content', param: 'url' },
    { id: 'copy_selection', group: 'ページ', label: '選択文字列をコピー', where: 'content' },
    { id: 'text_select', group: 'ページ', label: '文字選択モード（10秒間 長押しで文字選択）', where: 'content' },
    { id: 'open_url', group: 'ページ', label: '指定 URL を開く', where: 'content', param: 'url' },

    // リンク・画像の上で始めたジェスチャーでだけ使われる（target）
    { id: 'link_bgtab', group: 'リンク（リンクの上で描く）', label: 'リンクをバックグラウンドで開く', where: 'content', target: 'link' },
    { id: 'link_newtab', group: 'リンク（リンクの上で描く）', label: 'リンクを新しいタブで開く', where: 'content', target: 'link' },
    { id: 'link_open', group: 'リンク（リンクの上で描く）', label: 'リンクを現在のタブで開く', where: 'content', target: 'link' },
    { id: 'link_open_with', group: 'リンク（リンクの上で描く）', label: 'リンクを指定 URL で開く', where: 'content', target: 'link', param: 'url' },
    { id: 'link_copy', group: 'リンク（リンクの上で描く）', label: 'リンクの URL をコピー', where: 'content', target: 'link' },
    { id: 'link_copy_text', group: 'リンク（リンクの上で描く）', label: 'リンクの文字をコピー', where: 'content', target: 'link' },
    { id: 'link_share', group: 'リンク（リンクの上で描く）', label: 'リンクを共有', where: 'content', target: 'link' },
    { id: 'image_newtab', group: 'リンク（リンクの上で描く）', label: '画像を新しいタブで開く', where: 'content', target: 'image' },
    { id: 'image_bgtab', group: 'リンク（リンクの上で描く）', label: '画像をバックグラウンドで開く', where: 'content', target: 'image' },
    { id: 'link_bookmark', group: 'リンク（リンクの上で描く）', label: 'リンクをブックマークに追加', where: 'bg', target: 'link', api: 'bookmarks', param: 'folder' },
    { id: 'link_reading_list', group: 'リンク（リンクの上で描く）', label: 'リンクをリーディングリストに追加', where: 'bg', target: 'link', api: 'readingList' },
    { id: 'link_private', group: 'リンク（リンクの上で描く）', label: 'リンクをプライベートタブで開く', where: 'bg', target: 'link', api: 'windows' },

    { id: 'font_toggle', group: 'フォント', label: 'カスタムフォントの切替（このサイト）', where: 'content' },
    { id: 'font_bigger', group: 'フォント', label: '文字を大きく（このサイト）', where: 'content' },
    { id: 'font_smaller', group: 'フォント', label: '文字を小さく（このサイト）', where: 'content' },
    { id: 'font_reset', group: 'フォント', label: '文字サイズを戻す（このサイト）', where: 'content' },

    { id: 'gesture_site_off', group: 'UbiUp', label: 'このサイトでジェスチャーを無効化', where: 'content' },
    { id: 'fab_toggle', group: 'UbiUp', label: 'ジェスチャーボタンの表示切替', where: 'content' },
    { id: 'open_options', group: 'UbiUp', label: 'UbiUp の設定を開く', where: 'bg' }
  ];
  const ACTION_MAP = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));

  /** フォントのプリセット。gf = Google Fonts のファミリー名（読み込み用） */
  const FONT_PRESETS = [
    { id: 'custom', label: '（自由入力）', family: '' },
    { id: 'sans', label: 'ゴシック（端末標準）', family: '"Noto Sans JP","Noto Sans CJK JP","Hiragino Sans",sans-serif' },
    { id: 'serif', label: '明朝（端末標準）', family: '"Noto Serif JP","Noto Serif CJK JP","Hiragino Mincho ProN",serif' },
    { id: 'mono', label: '等幅（端末標準）', family: 'monospace' },
    { id: 'gf_notosans', label: 'Noto Sans JP（Web）', family: '"Noto Sans JP",sans-serif', gf: 'Noto Sans JP' },
    { id: 'gf_notoserif', label: 'Noto Serif JP（Web）', family: '"Noto Serif JP",serif', gf: 'Noto Serif JP' },
    { id: 'gf_bizudp', label: 'BIZ UDPゴシック（Web）', family: '"BIZ UDPGothic",sans-serif', gf: 'BIZ UDPGothic' },
    { id: 'gf_bizudpm', label: 'BIZ UDP明朝（Web）', family: '"BIZ UDPMincho",serif', gf: 'BIZ UDPMincho' },
    { id: 'gf_zenkaku', label: 'Zen 角ゴシック New（Web）', family: '"Zen Kaku Gothic New",sans-serif', gf: 'Zen Kaku Gothic New' },
    { id: 'gf_zenmaru', label: 'Zen 丸ゴシック（Web）', family: '"Zen Maru Gothic",sans-serif', gf: 'Zen Maru Gothic' },
    { id: 'gf_mplusround', label: 'M PLUS Rounded 1c（Web）', family: '"M PLUS Rounded 1c",sans-serif', gf: 'M PLUS Rounded 1c' },
    { id: 'gf_shippori', label: 'しっぽり明朝（Web）', family: '"Shippori Mincho",serif', gf: 'Shippori Mincho' },
    { id: 'gf_klee', label: 'Klee One（Web）', family: '"Klee One",cursive', gf: 'Klee One' }
  ];

  /** リンクの上で使う既定の割り当て（リンク以外の同じジェスチャーとは別扱い） */
  const LINK_DEFAULTS = [
    { g: 'D', action: 'link_bgtab' },
    { g: 'U', action: 'link_newtab' },
    { g: 'DU', action: 'link_copy' }
  ];

  const OPEN_MODES = ['current', 'new', 'bg'];

  const DEFAULTS = {
    version: VERSION,
    uiLang: 'auto', // 表示言語: auto（ブラウザの言語）/ ja / en
    bookmarkFolder: '', // ブックマークの保存先フォルダの id（空 = ブックマークバー）
    gesture: {
      enabled: true,
      // トリガー
      direct: true, // ページを指1本でそのまま横になぞる（1タッチ・待ち時間なし）
      fab: true, // フローティングボタンからドラッグ / タップでパッド
      longpress: true, // ページ上で長押し → そのまま描く
      edge: false, // 画面端から描き始める
      longpressMs: 300,
      holdMs: 500, // 描いている途中で指を止めたときに「長押し」とみなす時間
      drawWindowMs: 1500, // 長押し後、描き始めるまでの猶予（0 = ブラウザの長押しまで）
      menuOnLinks: false, // true: リンク・画像・入力欄の上ではブラウザ標準の長押しメニューを優先
      // 長押し始まりのジェスチャーがあるときの、文字の上での長押し
      //   text  = 押し続けたら標準の文字選択（短く押して離せば UbiUp）
      //   ubiup = 常に UbiUp（文字選択は「文字選択モード」で）
      holdPriority: 'text',
      edgeWidth: 28,
      // 認識
      minStroke: 30, // 1ストロークとみなす最短距離（画面 px）
      maxStrokes: 8,
      // 表示
      showTrail: true,
      trailColor: '#ff6a00',
      trailWidth: 6,
      showHud: true,
      startFeedback: 'show', // ジェスチャー開始の通知: show = リングと表示 / vibrate = 振動のみ / none = なし
      vibrate: true,
      // ボタン
      fabCorner: 'br', // br / bl / tr / tl
      fabX: 16,
      fabY: 120,
      fabSize: 48,
      fabOpacity: 0.55
    },
    bindings: [
      { g: 'L', action: 'back' },
      { g: 'R', action: 'forward' },
      { g: 'U', action: 'scroll_top' },
      { g: 'D', action: 'scroll_bottom' },
      { g: 'UD', action: 'reload' },
      { g: 'DR', action: 'tab_close' },
      { g: 'DL', action: 'tab_reopen' },
      { g: 'DU', action: 'tab_new' },
      { g: 'UR', action: 'tab_next' },
      { g: 'UL', action: 'tab_prev' },
      { g: 'RD', action: 'copy_url' },
      { g: 'LD', action: 'font_toggle' },
      { g: 'RU', action: 'font_bigger' },
      { g: 'LU', action: 'font_smaller' },
      { g: 'RL', action: 'search_selection', param: 'https://www.google.com/search?q=%s', open: 'new' },
      ...LINK_DEFAULTS
    ],
    font: {
      enabled: false,
      preset: 'sans',
      family: '',
      loadWebFont: true,
      sizeMode: 'text', // text = 文字だけ拡大 / zoom = ページ全体を拡大
      scale: 100, // %
      // PC 向けのページ（スマホ用の表示設定が無く、縮小して表示されるページ）で文字を自動で読みやすい大きさにする
      autoFit: true,
      lineHeight: 0, // 0 = 変更しない
      letterSpacing: 0, // em * 100（0 = 変更しない）
      excludeCode: true,
      keepIcons: true,
      // ユーザーが読み込んだフォント（本体は storage.local の "ufont:<id>" に base64 で保存）
      // { id, name, format, size, added }
      userFonts: []
    },
    // host → { gesture?: bool, direct?: bool, font?: bool, scale?: number, fab?: bool, dark?: bool, autoFit?: false }
    sites: {}
  };

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  /** defaults に stored を再帰的に重ねる（配列は stored を優先） */
  function deepMerge(base, over) {
    if (!isPlainObject(base)) return over === undefined ? base : over;
    const out = {};
    for (const k of Object.keys(base)) out[k] = base[k];
    if (!isPlainObject(over)) return out;
    for (const k of Object.keys(over)) {
      const b = base[k];
      const o = over[k];
      if (isPlainObject(b) && isPlainObject(o)) out[k] = deepMerge(b, o);
      else if (o !== undefined) out[k] = o;
    }
    return out;
  }

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function normalizeSettings(stored) {
    const s = deepMerge(clone(DEFAULTS), stored || {});
    if (!Array.isArray(s.bindings)) s.bindings = clone(DEFAULTS.bindings);
    s.bindings = s.bindings
      .filter((b) => b && typeof b.g === 'string' && /^[UDLRH]+$/.test(b.g) && !/HH/.test(b.g) && ACTION_MAP[b.action])
      .map((b) => ({
        g: b.g,
        action: b.action,
        param: b.param || '',
        open: OPEN_MODES.includes(b.open) ? b.open : b.newTab ? 'new' : 'current'
      }));
    // v1 → v2: リンク操作の追加に合わせ、リンク上の長押しは UbiUp を優先し、リンク用の既定を追加
    const from = stored && stored.version ? stored.version : VERSION; // version の無い設定（手書き等）は移行しない
    if (stored && from < 2) {
      s.gesture.menuOnLinks = false;
      for (const d of LINK_DEFAULTS) {
        if (!s.bindings.some((b) => b.g === d.g && scopeOf(b) === 'link')) s.bindings.push({ g: d.g, action: d.action, param: '', open: 'current' });
      }
    }
    if (!['auto', 'ja', 'en'].includes(s.uiLang)) s.uiLang = 'auto';
    if (typeof s.bookmarkFolder !== 'string') s.bookmarkFolder = '';
    if (!isPlainObject(s.sites)) s.sites = {};
    if (!Array.isArray(s.font.userFonts)) s.font.userFonts = [];
    s.font.userFonts = s.font.userFonts
      .filter((f) => f && typeof f.id === 'string' && /^[a-z0-9]+$/.test(f.id))
      .map((f) => ({ id: f.id, name: String(f.name || f.id), format: String(f.format || ''), size: +f.size || 0, added: +f.added || 0 }));
    if (isUserPreset(s.font.preset) && !s.font.userFonts.some((f) => 'user:' + f.id === s.font.preset)) s.font.preset = 'sans';
    s.version = VERSION;
    return s;
  }

  /** 割り当ての適用範囲: 'link' = リンク・画像の上で描いたときだけ / 'any' = どこでも */
  function scopeOf(b) {
    const a = ACTION_MAP[b.action];
    return a && a.target ? 'link' : 'any';
  }
  function usable(b, ctx) {
    const a = ACTION_MAP[b.action];
    if (!a || !a.target) return true;
    return a.target === 'link' ? !!(ctx && ctx.link) : !!(ctx && ctx.image);
  }

  /**
   * ジェスチャーに対応する割り当てを探す。
   *   1. 完全一致 → 2. 「長押し」を除いた方向（長押しで始めた ↓→ も ↓→ として動く）
   *   それぞれで、リンク・画像の上ならリンク用の割り当てを優先する
   * @param ctx { link?: string, image?: string }  ジェスチャーを始めた位置の情報
   */
  function findBinding(settings, g, ctx) {
    if (!g) return null;
    const cands = [g];
    const dirs = g.replace(/H/g, '');
    if (dirs && dirs !== g) cands.push(dirs);
    for (const c of cands) {
      const list = settings.bindings.filter((b) => b.g === c && usable(b, ctx));
      const hit = list.find((b) => scopeOf(b) === 'link') || list[0];
      if (hit) return hit;
    }
    return null;
  }

  /** 長押しで始まるジェスチャーが割り当てられているか */
  function hasHoldStart(settings) {
    return settings.bindings.some((b) => b.g[0] === 'H' && b.action !== 'none');
  }

  function gestureToArrows(g) {
    return (g || '').split('').map((c, i, a) => {
      if (c !== 'H') return ARROWS[c] || c;
      // 「長押し」の前後に区切りを入れて読みやすく
      return (i > 0 ? ' ' : '') + tr(ARROWS.H) + (i < a.length - 1 ? ' ' : '');
    }).join('');
  }

  /**
   * 4方向ストローク認識器。
   *   scale: 画面 px と CSS px の比（visualViewport.scale）。
   *   minStroke は画面 px で指定し、ズーム倍率に依存しないようにする。
   */
  class Recognizer {
    constructor(opts) {
      this.minStroke = (opts && opts.minStroke) || 30;
      this.maxStrokes = (opts && opts.maxStrokes) || 8;
      this.reset();
    }
    reset() {
      this.dirs = [];
      this.anchor = null;
      this.overflow = false;
      this.travel = 0;
      this.last = null;
    }
    start(x, y) {
      this.reset();
      this.anchor = { x, y };
      this.last = { x, y };
    }
    /** @returns {boolean} 方向列が変化したら true */
    move(x, y, scale) {
      if (!this.anchor) return false;
      const s = scale || 1;
      this.travel += Math.hypot(x - this.last.x, y - this.last.y) * s;
      this.last = { x, y };
      const dx = (x - this.anchor.x) * s;
      const dy = (y - this.anchor.y) * s;
      if (Math.hypot(dx, dy) < this.minStroke) return false;
      let dir;
      if (Math.abs(dx) > Math.abs(dy)) dir = dx > 0 ? 'R' : 'L';
      else dir = dy > 0 ? 'D' : 'U';
      this.anchor = { x, y };
      if (this.dirs[this.dirs.length - 1] === dir) return false;
      if (this.dirs.length >= this.maxStrokes) {
        this.overflow = true;
        return false;
      }
      this.dirs.push(dir);
      return true;
    }
    /** 指を止めた（長押し）。直前も長押しなら何もしない */
    hold() {
      if (!this.anchor || this.dirs[this.dirs.length - 1] === 'H') return false;
      if (this.dirs.length >= this.maxStrokes) {
        this.overflow = true;
        return false;
      }
      this.dirs.push('H');
      if (this.last) this.anchor = { x: this.last.x, y: this.last.y };
      return true;
    }
    get gesture() {
      return this.overflow ? '' : this.dirs.join('');
    }
  }

  /** 文字列から方向列を作る（テスト・記録用） */
  function recognizePoints(points, opts) {
    const r = new Recognizer(opts);
    if (!points.length) return '';
    r.start(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) r.move(points[i][0], points[i][1], opts && opts.scale);
    return r.gesture;
  }

  /**
   * URL テンプレート展開
   *   %u = URL, %t = タイトル, %s = 選択文字列, %h = ホスト名,
   *   %l = リンクの URL, %k = リンクの文字, %%= %
   */
  function expandTemplate(tpl, ctx) {
    const enc = (v) => encodeURIComponent(v || '');
    return String(tpl || '').replace(/%([utshlk%])/g, (m, k) => {
      switch (k) {
        case 'u': return enc(ctx.url);
        case 't': return enc(ctx.title);
        case 's': return enc(ctx.selection);
        case 'h': return enc(ctx.host);
        case 'l': return enc(ctx.link);
        case 'k': return enc(ctx.linkText);
        default: return '%';
      }
    });
  }

  /** javascript: 等を弾き、開いてよい URL か判定 */
  function isSafeUrl(u) {
    try {
      const url = new URL(u);
      return ['http:', 'https:', 'ftp:', 'mailto:'].includes(url.protocol);
    } catch (e) {
      return false;
    }
  }

  // ---- ユーザーフォント
  const USER_FONT_PREFIX = 'ufont:';
  const FONT_EXT = { ttf: 'truetype', otf: 'opentype', woff: 'woff', woff2: 'woff2', ttc: 'collection' };
  function isUserPreset(preset) {
    return typeof preset === 'string' && preset.startsWith('user:');
  }
  function userFontId(preset) {
    return isUserPreset(preset) ? preset.slice(5) : '';
  }
  function userFontKey(id) {
    return USER_FONT_PREFIX + id;
  }
  /** ページ側で使う CSS ファミリー名（サイトのフォント名と衝突しないよう固有名にする） */
  function userFontFamily(id) {
    return 'UbiUp User ' + id;
  }
  function newFontId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  /** ファイル先頭のシグネチャから形式を判定 */
  function sniffFontFormat(bytes) {
    if (!bytes || bytes.length < 4) return '';
    const tag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
    if (tag === 'wOFF') return 'woff';
    if (tag === 'wOF2') return 'woff2';
    if (tag === 'OTTO') return 'otf';
    if (tag === 'ttcf') return 'ttc';
    if (tag === 'true' || (bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0)) return 'ttf';
    return '';
  }

  /**
   * TrueType / OpenType の name テーブルからファミリー名を読む（日本語名を優先）。
   * WOFF / WOFF2 は圧縮されているため対象外（呼び出し側でファイル名を使う）。
   */
  function readFontName(bytes) {
    try {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let base = 0;
      const sig = dv.getUint32(0);
      if (sig === 0x74746366) base = dv.getUint32(12); // ttcf → 先頭のフォント
      const numTables = dv.getUint16(base + 4);
      let nameOff = -1;
      for (let i = 0; i < numTables; i++) {
        const rec = base + 12 + i * 16;
        if (dv.getUint32(rec) === 0x6e616d65) nameOff = dv.getUint32(rec + 8); // 'name'
      }
      if (nameOff < 0) return '';
      const count = dv.getUint16(nameOff + 2);
      const strOff = nameOff + dv.getUint16(nameOff + 4);
      const found = {};
      for (let i = 0; i < count; i++) {
        const r = nameOff + 6 + i * 12;
        const platform = dv.getUint16(r);
        const encoding = dv.getUint16(r + 2);
        const lang = dv.getUint16(r + 4);
        const nameId = dv.getUint16(r + 6);
        const len = dv.getUint16(r + 8);
        const off = dv.getUint16(r + 10);
        if (nameId !== 1 && nameId !== 16) continue;
        let str = '';
        if (platform === 3 || platform === 0) {
          for (let k = 0; k + 1 < len; k += 2) str += String.fromCharCode(dv.getUint16(strOff + off + k));
        } else if (platform === 1 && encoding === 0) {
          for (let k = 0; k < len; k++) str += String.fromCharCode(dv.getUint8(strOff + off + k));
        } else {
          continue;
        }
        str = str.replace(/\0/g, '').trim();
        if (!str) continue;
        // 優先度: 16(Typographic) > 1、日本語(0x411) > 英語(0x409) > その他
        const score = (nameId === 16 ? 10 : 0) + (platform === 3 && lang === 0x411 ? 3 : platform === 3 && lang === 0x409 ? 2 : 1);
        if (!found.score || score > found.score) {
          found.score = score;
          found.name = str;
        }
      }
      return found.name || '';
    } catch (e) {
      return '';
    }
  }

  /** この環境でアクションに必要な拡張機能 API が使えるか（chrome が無い node では常に true） */
  function apiAvailable(api, c) {
    c = c || root.chrome;
    if (!api || !c) return true;
    switch (api) {
      case 'bookmarks': return !!(c.bookmarks && c.bookmarks.create);
      case 'readingList': return !!(c.readingList && c.readingList.addEntry);
      case 'windows': return !!(c.windows && c.windows.create);
      case 'zoom': return !!(c.tabs && c.tabs.setZoom);
      case 'capture': return !!(c.tabs && c.tabs.captureVisibleTab);
      default: return true;
    }
  }

  /** 表示用のラベル（現在の表示言語） */
  function actionLabel(id) {
    const a = ACTION_MAP[id];
    return a ? tr(a.label) : id;
  }
  function groupLabel(g) {
    return tr(g);
  }
  function presetLabel(p) {
    return tr(p.label);
  }

  function fontFamilyOf(font) {
    if (isUserPreset(font.preset)) {
      const id = userFontId(font.preset);
      return `"${userFontFamily(id)}", sans-serif`;
    }
    if (font.preset === 'custom' || !font.preset) return (font.family || '').trim();
    const p = FONT_PRESETS.find((x) => x.id === font.preset);
    return p ? p.family : '';
  }

  function webFontOf(font) {
    if (!font.loadWebFont) return '';
    const p = FONT_PRESETS.find((x) => x.id === font.preset);
    if (p && p.gf) return p.gf;
    if (font.preset === 'custom') {
      // 自由入力の先頭ファミリー名を Google Fonts から読み込む（generic は除外）
      const first = (font.family || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
      if (first && !/^(serif|sans-serif|monospace|cursive|fantasy|system-ui)$/i.test(first)) return first;
    }
    return '';
  }

  const api = {
    VERSION,
    ARROWS,
    ACTIONS,
    ACTION_MAP,
    FONT_PRESETS,
    DEFAULTS,
    deepMerge,
    clone,
    normalizeSettings,
    findBinding,
    apiAvailable,
    actionLabel,
    groupLabel,
    presetLabel,
    scopeOf,
    OPEN_MODES,
    hasHoldStart,
    gestureToArrows,
    Recognizer,
    recognizePoints,
    expandTemplate,
    isSafeUrl,
    fontFamilyOf,
    webFontOf,
    FONT_EXT,
    isUserPreset,
    userFontId,
    userFontKey,
    userFontFamily,
    newFontId,
    sniffFontFormat,
    readFontName
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.UbiUp = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
