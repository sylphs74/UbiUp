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
    { id: 'color_toggle', group: 'ページ', label: '配色の切替（このサイト）', where: 'content' },
    { id: 'color_next', group: 'ページ', label: '次の配色にする（このサイト）', where: 'content' },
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
      // 軌跡・ジェスチャー名・ボタンの色: custom = 自分で選んだ色 / theme = 配色を当てているサイトでは配色に合わせる
      uiColors: 'custom',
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
    // ページの配色（VS Code の色テーマも取り込める）
    color: {
      enabled: false,
      theme: 'dark', // プリセットまたは取り込んだテーマの id
      bgImages: 'keep', // keep = 背景画像はそのまま / remove = 消す
      dimImages: true, // 暗い配色のとき画像を少し暗くする
      // 取り込んだ・調整したテーマ { id, name, type: 'dark'|'light', colors: {...}, source: 'vscode'|'custom' }
      themes: []
    },
    // host → { gesture?, direct?, font?, scale?, fab?, dark?, autoFit?: false, color?: bool, colorTheme?: id }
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
    if (!Array.isArray(s.color.themes)) s.color.themes = [];
    s.color.themes = s.color.themes
      .filter((x) => x && typeof x.id === 'string' && /^[a-z0-9-]+$/.test(x.id) && !COLOR_PRESETS.some((p) => p.id === x.id))
      .map((x) => sanitizeTheme(x));
    if (!colorThemeById(s, s.color.theme)) s.color.theme = 'dark';
    if (!['keep', 'remove'].includes(s.color.bgImages)) s.color.bgImages = 'keep';
    if (!['custom', 'theme'].includes(s.gesture.uiColors)) s.gesture.uiColors = 'custom';
    for (const h of Object.keys(s.sites)) {
      const st = s.sites[h];
      if (st && st.colorTheme && !colorThemeById(s, st.colorTheme)) delete st.colorTheme;
    }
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
  /**
   * ジェスチャーの認識器（上下左右 + 長押し）
   *
   *   最初の方向: 始点から minStroke 以上動いたら、縦横の大きい方で決める
   *   曲がり角:   今の方向に進み続けている間は「角の候補（pivot）」を指先に合わせて進める。
   *               進まなくなってから pivot を起点に別の方向へ turn 以上動いたら、次の方向として確定する
   *               （以前は minStroke ごとに区切っていたため、区切りが角をまたぐと次のストロークが
   *                 削られ、曲がった後に 45〜60px ほど描かないと認識されなかった）
   *   指を離したとき: 最後の曲がりは finish() で end 以上あれば確定する（描き終わりは短くなりやすい）
   *   手ぶれ:     STEP 未満の細かい動きでは pivot を動かさない。斜めに流れても主な向きで判定する
   */
  const STEP = 6; // この距離（画面 px）ごとに、動いている向きを見る
  const TURN_MAX = 24; // 曲がった後の次の方向を決める長さの上限（画面 px）
  const END_MAX = 20; // 指を離す直前のストロークの上限（画面 px）
  class Recognizer {
    constructor(opts) {
      this.minStroke = (opts && opts.minStroke) || 30;
      this.maxStrokes = (opts && opts.maxStrokes) || 8;
      this.reset();
    }
    reset() {
      this.dirs = [];
      this.anchor = null; // 始点（最初の方向を決めるまで）
      this.pivot = null; // 角の候補（最後に今の方向へ進んだ位置）
      this.stepFrom = null; // 動いている向きを見るための基準
      this.overflow = false;
      this.travel = 0;
      this.last = null;
    }
    // 曲がった後のストロークは短くなりやすいので、最初より短くてよい。
    // 1ストロークを長めに設定していても、曲がった後は TURN_MAX を超えない（長くすると曲がりを取りこぼす）
    get turn() {
      return Math.min(TURN_MAX, Math.max(10, this.minStroke * 0.6));
    }
    get endMin() {
      return Math.min(END_MAX, Math.max(8, this.minStroke * 0.5)); // 指を離す直前の最後のストローク
    }
    start(x, y) {
      this.reset();
      this.anchor = { x, y };
      this.pivot = { x, y };
      this.stepFrom = { x, y };
      this.last = { x, y };
    }
    static quantize(dx, dy) {
      return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : dy > 0 ? 'D' : 'U';
    }
    get current() {
      return this.dirs[this.dirs.length - 1] || '';
    }
    push(dir) {
      if (this.current === dir) return false;
      if (this.dirs.length >= this.maxStrokes) {
        this.overflow = true;
        return false;
      }
      this.dirs.push(dir);
      return true;
    }
    /** @returns {boolean} 方向列が変化したら true */
    move(x, y, scale) {
      if (!this.anchor) return false;
      const s = scale || 1;
      this.lastScale = s;
      this.travel += Math.hypot(x - this.last.x, y - this.last.y) * s;
      this.last = { x, y };
      const cur = this.current;
      // まだ方向が無い（長押しの直後も含む）: 起点から minStroke で決める
      //   長押しの後は指が少しずれやすいので、短い基準（turn）にはしない
      if (!cur || cur === 'H') {
        const from = cur === 'H' ? this.pivot : this.anchor;
        const dx = (x - from.x) * s;
        const dy = (y - from.y) * s;
        if (Math.hypot(dx, dy) < this.minStroke) return false;
        const dir = Recognizer.quantize(dx, dy);
        this.pivot = { x, y };
        this.stepFrom = { x, y };
        return this.push(dir);
      }
      // 今の方向に進んでいる間は pivot を進める（手ぶれ程度の細かい動きは見ない）
      const sx = (x - this.stepFrom.x) * s;
      const sy = (y - this.stepFrom.y) * s;
      if (Math.hypot(sx, sy) >= STEP) {
        if (Recognizer.quantize(sx, sy) === cur) this.pivot = { x, y };
        this.stepFrom = { x, y };
      }
      return this.tryTurn(x, y, s, this.turn);
    }
    /** pivot から別の方向へ min 以上動いていたら、次の方向として確定する */
    tryTurn(x, y, s, min) {
      const cur = this.current;
      if (!cur || cur === 'H' || !this.pivot) return false;
      const dx = (x - this.pivot.x) * s;
      const dy = (y - this.pivot.y) * s;
      const dir = Recognizer.quantize(dx, dy);
      if (dir === cur) return false;
      // 新しい向きの成分（主な軸）が min 以上
      const main = dir === 'L' || dir === 'R' ? Math.abs(dx) : Math.abs(dy);
      if (main < min) return false;
      this.pivot = { x, y };
      this.stepFrom = { x, y };
      return this.push(dir);
    }
    /** 指を離した: 描き終わりの短いストロークも拾う */
    finish() {
      if (!this.last) return false;
      return this.tryTurn(this.last.x, this.last.y, this.lastScale || 1, this.endMin);
    }
    /** 指を止めた（長押し）。直前も長押しなら何もしない */
    hold() {
      if (!this.anchor || this.current === 'H') return false;
      if (!this.push('H')) return false;
      if (this.last) {
        this.pivot = { x: this.last.x, y: this.last.y };
        this.stepFrom = { x: this.last.x, y: this.last.y };
      }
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
    if (!(opts && opts.noFinish)) r.finish();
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


  // ================================================================ 配色
  /** 配色で使う色。ページのどこに使うかは buildColorCss を参照 */
  const COLOR_KEYS = ['bg', 'fg', 'link', 'visited', 'heading', 'muted', 'border', 'codeBg', 'codeFg', 'inputBg', 'inputFg', 'buttonBg', 'buttonFg', 'selBg', 'selFg'];
  const COLOR_KEY_LABELS = {
    bg: '背景', fg: '文字', link: 'リンク', visited: '訪問済みリンク', heading: '見出し', muted: '補足の文字',
    border: '枠線', codeBg: 'コードの背景', codeFg: 'コードの文字', inputBg: '入力欄の背景', inputFg: '入力欄の文字',
    buttonBg: 'ボタンの背景', buttonFg: 'ボタンの文字', selBg: '選択範囲の背景', selFg: '選択範囲の文字'
  };
  const COLOR_PRESETS = [
    { id: 'dark', label: 'ダーク', type: 'dark', colors: {
      bg: '#1e1e1e', fg: '#d4d4d4', link: '#4daafc', visited: '#c586c0', heading: '#f0f0f0', muted: '#9d9d9d', border: '#3c3c3c',
      codeBg: '#2b2b2b', codeFg: '#ce9178', inputBg: '#313131', inputFg: '#cccccc', buttonBg: '#0e639c', buttonFg: '#ffffff', selBg: '#264f78', selFg: '#ffffff' } },
    { id: 'black', label: 'ブラック（有機EL向け）', type: 'dark', colors: {
      bg: '#000000', fg: '#e0e0e0', link: '#6cb6ff', visited: '#d2a8ff', heading: '#ffffff', muted: '#8b949e', border: '#30363d',
      codeBg: '#161b22', codeFg: '#ffa657', inputBg: '#0d1117', inputFg: '#e0e0e0', buttonBg: '#238636', buttonFg: '#ffffff', selBg: '#1f3a5f', selFg: '#ffffff' } },
    { id: 'light', label: 'ライト', type: 'light', colors: {
      bg: '#ffffff', fg: '#1f1f1f', link: '#005fb8', visited: '#8250df', heading: '#000000', muted: '#616161', border: '#d4d4d4',
      codeBg: '#f3f3f3', codeFg: '#a31515', inputBg: '#ffffff', inputFg: '#1f1f1f', buttonBg: '#005fb8', buttonFg: '#ffffff', selBg: '#add6ff', selFg: '#000000' } },
    { id: 'sepia', label: 'セピア', type: 'light', colors: {
      bg: '#f4ecd8', fg: '#5b4636', link: '#9c4f1c', visited: '#7a4f8a', heading: '#3e2c1c', muted: '#8a7a66', border: '#d8c9a8',
      codeBg: '#ebe0c4', codeFg: '#6d4c2f', inputBg: '#fbf6ea', inputFg: '#5b4636', buttonBg: '#9c6b3c', buttonFg: '#ffffff', selBg: '#e3cfa0', selFg: '#3e2c1c' } },
    { id: 'solarized-dark', label: 'Solarized ダーク', type: 'dark', colors: {
      bg: '#002b36', fg: '#93a1a1', link: '#268bd2', visited: '#6c71c4', heading: '#eee8d5', muted: '#657b83', border: '#0e4552',
      codeBg: '#073642', codeFg: '#2aa198', inputBg: '#073642', inputFg: '#93a1a1', buttonBg: '#268bd2', buttonFg: '#fdf6e3', selBg: '#274642', selFg: '#eee8d5' } },
    { id: 'solarized-light', label: 'Solarized ライト', type: 'light', colors: {
      bg: '#fdf6e3', fg: '#586e75', link: '#268bd2', visited: '#6c71c4', heading: '#073642', muted: '#93a1a1', border: '#e4ddc8',
      codeBg: '#eee8d5', codeFg: '#2aa198', inputBg: '#fffbef', inputFg: '#586e75', buttonBg: '#268bd2', buttonFg: '#fdf6e3', selBg: '#eee8d5', selFg: '#073642' } }
  ];

  /** #rgb / #rgba / #rrggbb / #rrggbbaa を #rrggbb(aa) にそろえる。色でなければ '' */
  function normColor(v) {
    if (typeof v !== 'string') return '';
    let h = v.trim().toLowerCase();
    if (!/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(h)) return '';
    if (h.length <= 5) h = '#' + [...h.slice(1)].map((c) => c + c).join('');
    if (h.length === 9 && h.endsWith('ff')) h = h.slice(0, 7);
    return h;
  }
  const opaque = (c) => (c ? c.slice(0, 7) : '');
  function rgbOf(c) {
    const h = opaque(normColor(c)) || '#000000';
    return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  /** a と b を t（0..1, 1 で b）で混ぜる */
  function mixColor(a, b, t) {
    const x = rgbOf(a);
    const y = rgbOf(b);
    return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }
  function luminance(c) {
    const [r, g, b] = rgbOf(c).map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrastRatio(a, b) {
    const x = luminance(a);
    const y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  /** bg の上で読める文字色（白か黒） */
  const readableOn = (bg) => (contrastRatio(bg, '#ffffff') >= contrastRatio(bg, '#000000') ? '#ffffff' : '#000000');

  /** 足りない色を、背景・文字・リンクから補う */
  function completeColors(c, type) {
    const base = (COLOR_PRESETS.find((p) => p.id === (type === 'light' ? 'light' : 'dark')) || COLOR_PRESETS[0]).colors;
    const o = {};
    for (const k of COLOR_KEYS) o[k] = normColor(c && c[k]);
    o.bg = opaque(o.bg) || base.bg;
    o.fg = opaque(o.fg) || base.fg;
    o.link = opaque(o.link) || base.link;
    o.visited = opaque(o.visited) || mixColor(o.link, o.fg, 0.45);
    o.heading = opaque(o.heading) || o.fg;
    o.muted = opaque(o.muted) || mixColor(o.fg, o.bg, 0.4);
    o.border = o.border || mixColor(o.fg, o.bg, 0.78);
    o.codeBg = opaque(o.codeBg) || mixColor(o.bg, o.fg, 0.07);
    o.codeFg = opaque(o.codeFg) || o.fg;
    o.inputBg = opaque(o.inputBg) || mixColor(o.bg, o.fg, 0.06);
    o.inputFg = opaque(o.inputFg) || o.fg;
    o.buttonBg = opaque(o.buttonBg) || o.link;
    o.buttonFg = opaque(o.buttonFg) || readableOn(o.buttonBg);
    o.selBg = o.selBg || mixColor(o.link, o.bg, 0.55);
    o.selFg = opaque(o.selFg) || o.fg;
    return o;
  }
  const themeTypeOf = (colors) => (luminance(colors.bg) < 0.3 ? 'dark' : 'light');

  function sanitizeTheme(x) {
    const type = x.type === 'light' || x.type === 'dark' ? x.type : themeTypeOf(completeColors(x.colors || {}, 'dark'));
    return {
      id: x.id,
      name: String(x.name || x.id).slice(0, 80),
      type,
      colors: completeColors(x.colors || {}, type),
      source: x.source === 'vscode' ? 'vscode' : 'custom',
      ext: typeof x.ext === 'string' && /^[\w.-]{1,120}$/.test(x.ext) ? x.ext : undefined
    };
  }

  function colorThemeById(s, id) {
    const p = COLOR_PRESETS.find((x) => x.id === id);
    if (p) return { id: p.id, name: tr(p.label), type: p.type, colors: p.colors, preset: true };
    return (s.color.themes || []).find((x) => x.id === id) || null;
  }
  function colorThemes(s) {
    return COLOR_PRESETS.map((p) => colorThemeById(s, p.id)).concat(s.color.themes || []);
  }
  const newThemeId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  /** コメントと末尾のカンマを許す JSON（VS Code のテーマ・設定の書式）を読む */
  function parseJsonc(text) {
    text = String(text).replace(/^﻿/, '');
    let out = '';
    let i = 0;
    const n = text.length;
    while (i < n) {
      const ch = text[i];
      if (ch === '"') {
        let j = i + 1;
        while (j < n && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
        out += text.slice(i, j + 1);
        i = j + 1;
      } else if (ch === '/' && text[i + 1] === '/') {
        while (i < n && text[i] !== '\n') i++;
      } else if (ch === '/' && text[i + 1] === '*') {
        const e = text.indexOf('*/', i + 2);
        i = e < 0 ? n : e + 2;
      } else {
        out += ch;
        i++;
      }
    }
    // 末尾のカンマ（文字列の外）
    out = out.replace(/("(?:[^"\\]|\\.)*")|,(\s*[}\]])/g, (m, str, close) => str || close);
    return JSON.parse(out);
  }

  /** tokenColors から scope に合う文字色を探す（完全一致を優先し、次に前方一致） */
  function tokenColor(tokenColors, scopes) {
    if (!Array.isArray(tokenColors)) return '';
    const list = [];
    for (const tc of tokenColors) {
      if (!tc || !tc.settings || !tc.settings.foreground) continue;
      const sc = Array.isArray(tc.scope) ? tc.scope : typeof tc.scope === 'string' ? tc.scope.split(',') : [];
      list.push({ sc: sc.map((x) => String(x).trim()), fg: tc.settings.foreground });
    }
    for (const want of scopes) {
      const hit = list.find((x) => x.sc.includes(want)) || list.find((x) => x.sc.some((y) => y.startsWith(want + '.') || want.startsWith(y + '.')));
      if (hit && normColor(hit.fg)) return normColor(hit.fg);
    }
    return '';
  }

  /**
   * VS Code の色テーマ（colors と tokenColors）を Web ページ用の配色にする
   *   theme: テーマの JSON（include を解決済みのもの）
   *   hint.type: package.json の uiTheme から分かる明暗（'dark' | 'light'）
   */
  function vscodeThemeToColors(theme, hint) {
    const c = (theme && theme.colors) || {};
    const tok = (theme && (theme.tokenColors || theme.settings)) || [];
    const pick = (...keys) => {
      for (const k of keys) {
        const v = normColor(c[k]);
        if (v) return v;
      }
      return '';
    };
    let type = (hint && hint.type) || '';
    if (!type && theme && typeof theme.type === 'string') type = /light/i.test(theme.type) ? 'light' : 'dark';
    const raw = {
      bg: pick('editor.background', 'sideBar.background', 'panel.background'),
      fg: pick('editor.foreground', 'foreground') || tokenColor(tok, ['source', 'text']),
      link: pick('textLink.foreground', 'editorLink.activeForeground') || tokenColor(tok, ['entity.name.function', 'support.function']) || pick('focusBorder', 'button.background'),
      visited: tokenColor(tok, ['keyword', 'storage']) || pick('textLink.activeForeground'),
      heading: tokenColor(tok, ['markup.heading', 'entity.name.section', 'entity.name.type']),
      muted: pick('descriptionForeground', 'editorLineNumber.foreground') || tokenColor(tok, ['comment']),
      border: pick('editorGroup.border', 'panel.border', 'widget.border', 'sideBar.border', 'contrastBorder', 'input.border'),
      codeBg: pick('textCodeBlock.background', 'editorWidget.background', 'sideBar.background', 'editorGroupHeader.tabsBackground'),
      codeFg: pick('textPreformat.foreground') || tokenColor(tok, ['string']),
      inputBg: pick('input.background', 'dropdown.background'),
      inputFg: pick('input.foreground', 'dropdown.foreground'),
      buttonBg: pick('button.background'),
      buttonFg: pick('button.foreground'),
      selBg: pick('editor.selectionBackground', 'selection.background'),
      selFg: pick('editor.selectionForeground')
    };
    if (!type) type = raw.bg ? themeTypeOf({ bg: raw.bg }) : 'dark';
    const colors = completeColors(raw, type);
    // 見出し・訪問済みリンクの色が背景に溶ける場合は使わない
    if (contrastRatio(colors.heading, colors.bg) < 3) colors.heading = colors.fg;
    if (contrastRatio(colors.visited, colors.bg) < 3) colors.visited = mixColor(colors.link, colors.fg, 0.45);
    if (contrastRatio(colors.link, colors.bg) < 3) colors.link = completeColors({}, type).link;
    if (contrastRatio(colors.buttonFg, colors.buttonBg) < 3) colors.buttonFg = readableOn(colors.buttonBg);
    if (colors.visited === colors.link) colors.visited = mixColor(colors.link, colors.fg, 0.45);
    if (contrastRatio(colors.muted, colors.bg) < 3) colors.muted = mixColor(colors.fg, colors.bg, 0.35);
    if (contrastRatio(colors.codeFg, colors.codeBg) < 3) colors.codeFg = colors.fg;
    if (contrastRatio(colors.inputFg, colors.inputBg) < 4.5) colors.inputFg = readableOn(colors.inputBg);
    // 枠線が背景と同じ色だと見えないので、背景と文字の間の色にする
    if (contrastRatio(opaque(colors.border), colors.bg) < 1.3) colors.border = mixColor(colors.fg, colors.bg, 0.75);
    return { type, colors };
  }

  /**
   * 配色の CSS。scope を指定するとその要素の中だけに効く（設定画面のプレビュー用）
   *   opts.bgImages: 'keep' | 'remove'、opts.dimImages: 暗い配色で画像を少し暗くする
   */
  function buildColorCss(theme, opts) {
    const c = completeColors(theme.colors, theme.type);
    const o = opts || {};
    const hi = ':not(#\\9):not(#\\9)'; // 詳細度を上げて、サイトの !important より優先させる
    const media = 'img, video, picture, canvas, iframe, embed, object, svg, svg *, math, math *, ubiup-root';
    const pre = o.scope ? o.scope : `html${hi} body`;
    // 個別のルール（見出し・リンクなど）は、全体のルールより詳細度が 1 つ高くなるようにする
    //   全体: pre + *hi:where(...)  / 個別: pre + tag hi（とその中身 :where(...)）
    const el = (tags, withInside) => {
      const t = `${pre} :is(${tags})${hi}`;
      return withInside ? `${t}, ${t} :where(*:not(${media}))` : t;
    };
    const parts = [];
    parts.push(`${o.scope ? o.scope : `html${hi}, html${hi} body`} { background-color: ${c.bg} !important; color: ${c.fg} !important;${o.scope ? '' : ` color-scheme: ${theme.type} !important;`} }`);
    // 文字色はすべての要素に。背景色は、もともと背景色を持つ要素（data-ubiup-bg、content script が付ける）だけに塗る。
    // 透明な要素まで塗ると、ページ全体を覆う透明な要素（メニューを閉じるための層など）が画面を隠してしまう
    parts.push(`${pre} *${hi}:where(:not(${media})) { color: ${c.fg} !important; border-color: ${c.border} !important; text-shadow: none !important;${o.bgImages === 'remove' ? ' background-image: none !important;' : ''} }`);
    // 背景を調べる間（<html data-ubiup-measure>）は配色の背景を外す。:where で詳細度は増やさない
    const bgPre = o.scope ? o.scope : `html${hi}:where(:not([data-ubiup-measure])) body`;
    parts.push(`${bgPre} *${hi}:where([data-ubiup-bg="1"], [data-ubiup-bg="g"]):where(:not(${media})) { background-color: ${c.bg} !important; }`);
    // 背景を調べ終わるまで（<html data-ubiup-loading>）は、すべての要素を塗っておく（元の背景が一瞬見えないように）
    //   調べ終わった要素（data-ubiup-bg が付いた要素。透明なら "0"）は、読み込み中でもその結果に従う
    if (!o.scope) parts.push(`html${hi}:where([data-ubiup-loading]):where(:not([data-ubiup-measure])) body *${hi}:where(:not([data-ubiup-bg])):where(:not(${media})) { background-color: ${c.bg} !important; }`);
    parts.push(`${bgPre} *${hi}:where([data-ubiup-bg="t"]):where(:not(${media})) { background-color: color-mix(in srgb, ${c.bg} 70%, transparent) !important; }`);
    parts.push(`${bgPre} *${hi}:where([data-ubiup-bg="g"]):where(:not(${media})) { background-image: none !important; }`);
    parts.push(`${el('h1, h2, h3, h4, h5, h6', true)} { color: ${c.heading} !important; }`);
    parts.push(`${el('small, figcaption, caption, time, cite', true)} { color: ${c.muted} !important; }`);
    parts.push(`${el('a', true)} { color: ${c.link} !important; }`);
    parts.push(`${pre} a:visited${hi}, ${pre} a:visited${hi} :where(*:not(${media})) { color: ${c.visited} !important; }`);
    parts.push(`${el('pre, code, kbd, samp, tt', true)} { background-color: ${c.codeBg} !important; color: ${c.codeFg} !important; }`);
    parts.push(`${el('input, textarea, select', false)} { background-color: ${c.inputBg} !important; color: ${c.inputFg} !important; border-color: ${c.border} !important; }`);
    parts.push(`${el('button, input[type="button"], input[type="submit"], input[type="reset"]', false)}, ${pre} :is(button)${hi} :where(*:not(${media})) { background-color: ${c.buttonBg} !important; color: ${c.buttonFg} !important; }`);
    parts.push(`${el('hr', false)} { border-color: ${c.border} !important; background-color: ${c.border} !important; }`);
    parts.push(`${el('mark', true)} { background-color: ${c.selBg} !important; color: ${c.selFg} !important; }`);
    parts.push(`${pre} ::placeholder { color: ${c.muted} !important; }`);
    parts.push(`${o.scope ? `${o.scope} ::selection, ${o.scope}::selection` : '::selection'} { background-color: ${c.selBg} !important; color: ${c.selFg} !important; }`);
    if (theme.type === 'dark' && o.dimImages) parts.push(`${pre} :is(img, picture, video) { filter: brightness(.88) !important; }`);
    return parts.join('\n');
  }


  // ================================================================ インストールの状態
  /** サイドロード版（manifest に公開鍵 key 入り）の拡張機能 ID。どこから読み込んでも同じ ID になる */
  const SIDELOAD_ID = 'ooiddeookapnajocmgfjdnpbfajabcfp';
  /**
   * どう入っているかを調べる
   *   keyless: zip から直接読み込まれたのに ID 固定の key が無い（ストア提出用の zip を入れた）
   *            → 読み込むたびに別の拡張機能（別の ID・別の設定）になる
   */
  async function installInfo(ch) {
    let type = '';
    try {
      const me = ch.management && ch.management.getSelf ? await ch.management.getSelf() : null;
      type = (me && me.installType) || '';
    } catch (e) { /* 取れなくてもよい */ }
    const m = ch.runtime.getManifest ? ch.runtime.getManifest() : {};
    return { id: ch.runtime.id || '', type, keyed: !!m.key, keyless: type === 'development' && !m.key };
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
    readFontName,
    COLOR_KEYS,
    COLOR_KEY_LABELS,
    COLOR_PRESETS,
    normColor,
    mixColor,
    contrastRatio,
    completeColors,
    themeTypeOf,
    colorThemeById,
    colorThemes,
    newThemeId,
    parseJsonc,
    vscodeThemeToColors,
    buildColorCss,
    SIDELOAD_ID,
    installInfo
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.UbiUp = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
