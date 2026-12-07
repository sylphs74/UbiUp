/*
 * UbiUp 表示言語（日本語 / English）
 *   gettext と同じく「日本語の文言」をキーにして英語を引く。辞書に無ければ日本語のまま。
 *   - t('文字サイズ {n}%', { n: 120 })  … 文言の翻訳（{name} を差し込み）
 *   - apply(root)                         … HTML のテキスト・属性をまとめて翻訳（元の日本語は保持し、戻せる）
 *   - setLang('auto' | 'ja' | 'en')        … auto はブラウザの言語（日本語以外は英語）
 */
(function (root) {
  'use strict';

  const EN = {
    // ---- 共通
    'ジェスチャー': 'Gestures',
    '長押し': 'Hold',
    '保存しました': 'Saved',
    '削除': 'Delete',
    '編集': 'Edit',
    'キャンセル': 'Cancel',
    '保存': 'Save',
    '1つ消す': 'Delete last',
    'そのまま': 'Unchanged',
    'ブラウザ標準': 'Browser default',
    '{s} 秒': '{s} s',

    // ---- アクションのグループ
    'その他': 'Other',
    'ナビゲーション': 'Navigation',
    'スクロール': 'Scroll',
    'タブ': 'Tabs',
    'ページ': 'Page',
    'リンク（リンクの上で描く）': 'Links (draw on a link)',
    'フォント': 'Font',
    'UbiUp': 'UbiUp',

    // ---- アクション
    '（何もしない）': '(Do nothing)',
    '戻る': 'Back',
    '進む': 'Forward',
    '再読み込み': 'Reload',
    'キャッシュを無視して再読み込み': 'Hard reload (bypass cache)',
    '読み込み中止': 'Stop loading',
    '上の階層へ': 'Go up one level',
    'ページ先頭へ': 'Scroll to top',
    'ページ末尾へ': 'Scroll to bottom',
    '1画面上へ': 'Page up',
    '1画面下へ': 'Page down',
    '新しいタブ': 'New tab',
    'タブを閉じる': 'Close tab',
    '閉じたタブを開き直す': 'Reopen closed tab',
    'タブを複製': 'Duplicate tab',
    '次のタブ': 'Next tab',
    '前のタブ': 'Previous tab',
    '他のタブをすべて閉じる': 'Close other tabs',
    'URL をコピー': 'Copy URL',
    'タイトルと URL をコピー': 'Copy title and URL',
    '共有': 'Share',
    '全画面表示の切替': 'Toggle full screen',
    '簡易ダークモードの切替': 'Toggle simple dark mode',
    'ページを翻訳 (Google)': 'Translate page (Google)',
    '選択文字列を検索': 'Search selected text',
    '選択文字列をコピー': 'Copy selected text',
    '文字選択モード（10秒間 長押しで文字選択）': 'Text selection mode (hold to select text for 10 s)',
    '指定 URL を開く': 'Open URL',
    'リンクをバックグラウンドで開く': 'Open link in background',
    'リンクを新しいタブで開く': 'Open link in new tab',
    'リンクを現在のタブで開く': 'Open link in this tab',
    'リンクを指定 URL で開く': 'Open link with URL template',
    'リンクの URL をコピー': 'Copy link URL',
    'リンクの文字をコピー': 'Copy link text',
    'リンクを共有': 'Share link',
    '画像を新しいタブで開く': 'Open image in new tab',
    '画像をバックグラウンドで開く': 'Open image in background',
    'カスタムフォントの切替（このサイト）': 'Toggle custom font (this site)',
    '文字を大きく（このサイト）': 'Larger text (this site)',
    '文字を小さく（このサイト）': 'Smaller text (this site)',
    '文字サイズを戻す（このサイト）': 'Reset text size (this site)',
    'このサイトでジェスチャーを無効化': 'Disable gestures on this site',
    'ジェスチャーボタンの表示切替': 'Show/hide gesture button',
    'UbiUp の設定を開く': 'Open UbiUp settings',

    // ---- タブ・ブラウザ（v1.1）
    'ブラウザ': 'Browser',
    '右側のタブをすべて閉じる': 'Close tabs to the right',
    'すべてのタブを再読み込み': 'Reload all tabs',
    'タブの固定を切り替え': 'Pin / unpin tab',
    'タブのミュートを切り替え': 'Mute / unmute tab',
    'タブを左へ移動': 'Move tab left',
    'タブを右へ移動': 'Move tab right',
    'ブックマークに追加': 'Add bookmark',
    'ブックマークの追加／解除': 'Add / remove bookmark',
    'リーディングリストに追加': 'Add to reading list',
    '新しいプライベートタブ': 'New private tab',
    'ページを拡大（ズーム）': 'Zoom in',
    'ページを縮小（ズーム）': 'Zoom out',
    'ズームを元に戻す': 'Reset zoom',
    '表示中の画面を画像で保存': 'Save screenshot',
    '履歴を開く': 'Open history',
    'ブックマークを開く': 'Open bookmarks',
    'ダウンロードを開く': 'Open downloads',
    'ブラウザの設定を開く': 'Open browser settings',
    '拡張機能の管理を開く': 'Open extensions',
    'リンクをブックマークに追加': 'Bookmark link',
    'リンクをリーディングリストに追加': 'Add link to reading list',
    'リンクをプライベートタブで開く': 'Open link in private tab',
    'このブラウザでは使えない機能です': 'Not available in this browser',
    'ブックマークできないページです': 'This page cannot be bookmarked',
    'すでにブックマークに追加されています': 'Already bookmarked',
    '「{f}」にブックマークしました': 'Bookmarked to "{f}"',
    'ブックマークに追加しました': 'Bookmarked',
    'ブックマークを解除しました': 'Bookmark removed',
    'リーディングリストに追加できないページです': 'This page cannot be added to the reading list',
    'すでにリーディングリストにあります': 'Already in the reading list',
    'リーディングリストに追加しました': 'Added to reading list',
    'プライベートタブを開けませんでした': 'Could not open a private tab',
    'ズームを元に戻しました': 'Zoom reset',
    'ズーム {n}%': 'Zoom {n}%',
    'このブラウザでは開けないページです': 'This browser cannot open that page',
    '画面を保存できませんでした': 'Could not save the screen',
    '画面を保存しました': 'Screenshot saved',
    'タブの固定を解除しました': 'Tab unpinned',
    'タブを固定しました': 'Tab pinned',
    'ミュートを解除しました': 'Tab unmuted',
    'タブをミュートしました': 'Tab muted',
    'いちばん右のタブです': 'Already the rightmost tab',
    'いちばん左のタブです': 'Already the leftmost tab',
    '右側にタブがありません': 'No tabs to the right',
    '{n} 個のタブを再読み込みしました': 'Reloaded {n} tabs',
    'フォルダ名': 'Folder',
    'リンクの上でのみ: {a}': 'On links only: {a}',
    'ブックマークの保存先': 'Bookmark folder',
    '「ブックマークに追加」で使うフォルダ。フォルダ名を指定したジェスチャーは、この中にフォルダを作ります': 'Used by "Add bookmark". Gestures with a folder name create that folder inside it.',
    '自動（ブックマークバー）': 'Auto (bookmarks bar)',
    '（名前なし）': '(untitled)',
    '「{f}」に移動しました': 'Moved to "{f}"',
    'ブックマーク': 'Bookmarks',
    '空欄なら標準の場所': 'Leave blank for the default folder',
    '（このブラウザでは未対応）': ' (not available in this browser)',
    'フォルダ: {f}': 'Folder: {f}',
    'このブラウザでは未対応です': 'Not available in this browser',
    'この機能は、今お使いのブラウザでは使えません（拡張機能から操作できる仕組みがありません）。': 'This action is not available in your browser (it offers no extension API for it).',

    // ---- フォントのプリセット
    '（自由入力）': '(Custom)',
    'ゴシック（端末標準）': 'Sans-serif (system)',
    '明朝（端末標準）': 'Serif (system)',
    '等幅（端末標準）': 'Monospace (system)',
    'Noto Sans JP（Web）': 'Noto Sans JP (web)',
    'Noto Serif JP（Web）': 'Noto Serif JP (web)',
    'BIZ UDPゴシック（Web）': 'BIZ UDPGothic (web)',
    'BIZ UDP明朝（Web）': 'BIZ UDPMincho (web)',
    'Zen 角ゴシック New（Web）': 'Zen Kaku Gothic New (web)',
    'Zen 丸ゴシック（Web）': 'Zen Maru Gothic (web)',
    'M PLUS Rounded 1c（Web）': 'M PLUS Rounded 1c (web)',
    'しっぽり明朝（Web）': 'Shippori Mincho (web)',
    'Klee One（Web）': 'Klee One (web)',

    // ---- ページ上の表示（content script）
    'ジェスチャーを描いてください（タップで閉じる）': 'Draw a gesture (tap to close)',
    'UbiUp ジェスチャー': 'UbiUp gesture',
    'リンク: {host}': 'Link: {host}',
    '画像': 'Image',
    '{where}（そのまま描けます）': '{where} (keep drawing)',
    'そのまま描けます': 'Keep drawing',
    '（未割り当て）': '(Not assigned)',
    'ジェスチャーが長すぎます': 'Gesture too long',
    '文字を選択しました': 'Text selected',
    '文字選択モード：長押しで文字を選択できます': 'Text selection mode: hold to select text',
    'ドラッグしてボタンを移動': 'Drag to move the button',
    '拡張機能との通信に失敗しました': 'Could not reach the extension',
    '開けない URL です': 'This URL cannot be opened',
    'バックグラウンドで開きました': 'Opened in background',
    'コピーできませんでした': 'Could not copy',
    '読み込みを中止しました': 'Stopped loading',
    'これ以上、上の階層はありません': 'Already at the top level',
    'URL をコピーしました': 'URL copied',
    'タイトルと URL をコピーしました': 'Title and URL copied',
    '共有に未対応のため URL をコピーしました': 'Sharing not supported; URL copied',
    '全画面にできませんでした': 'Could not enter full screen',
    '文字列が選択されていません': 'No text selected',
    'URL が設定されていません': 'No URL set',
    'カスタムフォント: ON': 'Custom font: ON',
    'カスタムフォント: OFF': 'Custom font: OFF',
    '文字サイズを戻しました': 'Text size reset',
    'このサイトのジェスチャーを無効にしました（ポップアップで戻せます）': 'Gestures disabled on this site (undo in the popup)',
    'リンクの URL をコピーしました': 'Link URL copied',
    'リンクの文字をコピーしました': 'Link text copied',
    '選択文字列をコピーしました': 'Selected text copied',
    'ボタンを隠しました（ポップアップで戻せます）': 'Button hidden (undo in the popup)',
    '文字サイズ {n}%': 'Text size {n}%',
    'リンクの上で描いてください': 'Draw on a link',
    '画像の上で描いてください': 'Draw on an image',
    '実行に失敗しました': 'Action failed',
    // background からの応答
    '閉じたタブはありません': 'No closed tabs',
    'ほかのタブがありません': 'No other tabs',
    '{n} 個のタブを閉じました': 'Closed {n} tabs',
    '未対応のアクションです: {a}': 'Unsupported action: {a}',
    '実行できませんでした: {e}': 'Could not run: {e}',

    // ---- 設定画面
    'UbiUp の設定': 'UbiUp settings',
    '操作方法': 'Controls',
    'サイト別': 'Sites',
    'ジェスチャーを有効にする': 'Enable gestures',
    'ジェスチャーをタップすると描き直せます。同じジェスチャーは、リンクの上用（青）とそれ以外用に1つずつ割り当てられます。':
      'Tap a gesture to redraw it. Each gesture can have one action for links (blue) and one for everywhere else.',
    '＋ ジェスチャーを追加': '+ Add gesture',
    '割り当てを初期状態に戻す': 'Reset assignments to defaults',
    'ジェスチャーの始め方': 'How to start a gesture',
    'ページをそのままなぞって描く': 'Swipe across the page',
    '指1本・待ち時間なし。横（← →）に動かし始めるとジェスチャー、縦に動かすと普段どおりスクロールします。↑↓ から始まるジェスチャーは長押しかボタンで描いてください':
      'One finger, no waiting. Start moving sideways (← →) to draw a gesture; move vertically to scroll as usual. For gestures starting with ↑ or ↓, use hold or the button.',
    'ジェスチャーボタン': 'Gesture button',
    '画面のボタンから指を滑らせて描く／タップすると描画パッドが開く／長押しで移動':
      'Drag from the on-screen button to draw / tap it to open a drawing pad / hold it to move',
    'ページを長押しして描く': 'Hold, then draw',
    '指を置いたまま少し待ち、振動したらそのまま描く': 'Keep your finger down briefly, then draw when it vibrates',
    '長押しの時間': 'Hold time',
    'ジェスチャーを始めるとき': 'To start a gesture',
    '長押し後に描き始めるまでの猶予': 'Time to start drawing after hold',
    '「長押し」と表示されてから、この時間内に描き始めればジェスチャーになります。0 にするとブラウザの長押し（約 0.4 秒）までになります':
      'After "Hold" appears, start drawing within this time. At 0, it ends at the browser\'s own long press (about 0.4 s).',
    '途中の長押しの時間': 'Mid-gesture hold time',
    '描いている途中で指を止めたとき「長押し」とみなすまで': 'How long a pause while drawing counts as "Hold"',
    '文字の上での長押し': 'Holding on text',
    '長押しで始まるジェスチャーを登録しているときの動き': 'When gestures that start with Hold are assigned',
    '押し続けたら文字選択': 'Keep holding to select text',
    '常にジェスチャー': 'Always gesture',
    'リンクや画像では長押しメニューを優先': 'Prefer the long-press menu on links and images',
    '長押しで始まるジェスチャーを登録しているとき、リンク・画像・入力欄の上ではブラウザ標準のメニューを出します':
      'When gestures that start with Hold are assigned, show the browser menu on links, images and input fields.',
    '画面の端から描く': 'Draw from the screen edge',
    '左右の端から指を滑らせ始めるとジェスチャーになります': 'Swiping in from the left or right edge starts a gesture',
    '端の判定幅': 'Edge width',
    '位置': 'Position',
    '右下': 'Bottom right',
    '左下': 'Bottom left',
    '右上': 'Top right',
    '左上': 'Top left',
    '横の余白': 'Horizontal margin',
    '縦の余白': 'Vertical margin',
    '大きさ': 'Size',
    '不透明度': 'Opacity',
    '認識と表示': 'Recognition and display',
    'ジェスチャー開始の通知': 'Gesture start feedback',
    '長押しなどでジェスチャーが始まったときの知らせ方': 'How to signal that a gesture has started',
    '表示する（リングと「長押し」表示）': 'Show (ring and "Hold" label)',
    '振動のみ': 'Vibrate only',
    '通知しない': 'None',
    '1ストロークの長さ': 'Stroke length',
    '短いほど小さな動きで方向が切り替わります': 'Shorter values change direction with smaller moves',
    '軌跡を表示': 'Show trail',
    '軌跡の色': 'Trail color',
    '軌跡の太さ': 'Trail width',
    'ジェスチャー名を表示': 'Show gesture name',
    '振動で知らせる': 'Vibrate',
    '試し描き': 'Try it',
    'ここに描くと、認識結果と割り当て済みの機能が表示されます。': 'Draw here to see the recognized gesture and its action.',
    'ここに描いてください': 'Draw here',
    'カスタムフォントを使う': 'Use custom font',
    '全サイト共通の既定値。サイトごとの ON/OFF はポップアップやジェスチャーで切替':
      'Default for all sites. Turn it on or off per site from the popup or a gesture.',
    'CSS の書式で指定（例: "Noto Sans JP", sans-serif）': 'CSS syntax (e.g. "Noto Sans JP", sans-serif)',
    'Web フォントを読み込む': 'Load web font',
    'Google Fonts から取得します。サイトのセキュリティ設定によっては読み込めません':
      'Loaded from Google Fonts. Some sites\' security settings may block it.',
    '自分のフォント': 'My fonts',
    '端末に保存したフォントファイル（.ttf / .otf / .woff / .woff2）を取り込んで使えます。取り込んだフォントは上の「フォント」から選べます。':
      'Import font files saved on your device (.ttf / .otf / .woff / .woff2). Imported fonts appear in the Font list above.',
    'フォントファイルを追加': 'Add font file',
    'URL から追加': 'Add from URL',
    'サイトのセキュリティ設定に関係なく表示できます。日本語フォントは 10MB を超えることがあり、ページを開くたびの読み込みが少し重くなります（woff2 形式がおすすめ）。フォントの利用規約もご確認ください。':
      'Works regardless of a site\'s security settings. Large fonts (CJK fonts can exceed 10 MB) slow down each page load, so woff2 is recommended. Please check the font\'s license.',
    '文字サイズと行間': 'Text size and spacing',
    '拡大の方法': 'Scaling method',
    '文字だけ拡大': 'Text only',
    'ページ全体を拡大': 'Whole page',
    '文字サイズ': 'Text size',
    'サイトごとの倍率はジェスチャーやポップアップで変更できます': 'Per-site size can be changed with a gesture or the popup',
    '行間': 'Line height',
    '0 = サイトのまま': '0 = site default',
    '字間': 'Letter spacing',
    '1/100 em 単位。0 = サイトのまま': 'In 1/100 em. 0 = site default',
    'コード部分は変更しない': 'Leave code unchanged',
    'pre / code などは等幅のまま': 'Keep pre / code monospace',
    'アイコンフォントを保護': 'Protect icon fonts',
    'アイコンが文字化けする場合は ON のまま': 'Keep on if icons turn into garbled characters',
    'プレビュー': 'Preview',
    'サイトごとの設定は、ブラウザの拡張機能メニューから UbiUp のポップアップを開いて変更できます。':
      'Change per-site settings from the UbiUp popup in the browser\'s extensions menu.',
    'サイト別の設定はまだありません。': 'No per-site settings yet.',
    'バックアップ': 'Backup',
    '設定を書き出す（JSON）': 'Export settings (JSON)',
    '設定を読み込む': 'Import settings',
    '初期化': 'Reset',
    'すべての設定を初期状態に戻す': 'Reset all settings',
    'URL テンプレート': 'URL templates',
    '「指定 URL を開く」「選択文字列を検索」では次の記号が使えます。': 'These placeholders work in "Open URL", "Search selected text" and similar actions.',
    'ページの URL': 'Page URL',
    'ページのタイトル': 'Page title',
    '選択中の文字列': 'Selected text',
    'ホスト名': 'Host name',
    'リンクの URL（「リンクを指定 URL で開く」）': 'Link URL ("Open link with URL template")',
    'リンクの文字': 'Link text',
    '例:': 'Example:',
    'リンクを翻訳して開く:': 'Open a link translated:',
    'ジェスチャーを登録': 'Add gesture',
    'ジェスチャーを編集': 'Edit gesture',
    'ここに指で描く': 'Draw here with your finger',
    'もう一度描くと上書きします': 'Draw again to replace',
    '描く前や途中で指を止めて待つと「長押し」が入ります（ボタンでも追加できます）。':
      'Pause before or while drawing to add "Hold" (or use the button).',
    '長押しで始まるジェスチャーを登録すると、余白などでの長押しは UbiUp が優先されます。文字の上では、押し続ければ通常どおり文字を選択できます（設定 → 操作方法で変更可）。':
      'With a gesture that starts with Hold, UbiUp takes priority when you hold on blank areas. On text, keep holding to select text as usual (change this under Controls).',
    '機能': 'Action',
    '開き方': 'Open in',
    '現在のタブ': 'This tab',
    'バックグラウンドのタブ': 'Background tab',
    'リンク（画像）の上で描いたときだけ使われます。リンク以外の場所での同じジェスチャーとは別に割り当てられます。':
      'Used only when drawn on a link (or image). It is separate from the same gesture elsewhere.',
    'URL': 'URL',
    '表示言語': 'Language',
    '自動（ブラウザの言語）': 'Auto (browser language)',
    '「{a}」に割り当て済みです。保存すると置き換わります。': 'Already assigned to "{a}". Saving will replace it.',
    '画像の上': 'On image',
    'リンクの上': 'On link',
    '（URL 未設定）': '(No URL)',
    '　［新しいタブ］': '  [new tab]',
    '　［バックグラウンド］': '  [background]',
    '／リンク上: {a}': ' / on link: {a}',
    'http(s) の URL を指定してください': 'Enter an http(s) URL',
    'http(s) の URL を入力してください': 'Enter an http(s) URL',
    '標準': 'Standard',
    'フォントファイルとして認識できません（.ttf / .otf / .woff / .woff2 に対応）': 'Not a font file (.ttf / .otf / .woff / .woff2 supported)',
    'ファイルが大きすぎます（{size}、上限 40 MB）': 'File too large ({size}; limit 40 MB)',
    'このフォントは読み込めませんでした（壊れているか未対応の形式です）': 'Could not load this font (damaged or unsupported format)',
    'フォント名': 'Font',
    '読み込み中…': 'Loading…',
    '「{names}」を追加しました': 'Added: {names}',
    '・データがありません': ' · data missing',
    '使用中のフォント「{name}」のデータが見つかりません。削除して、もう一度ファイルから読み込んでください': 'The data for the font in use, "{name}", is missing. Delete it and load the file again.',
    '使う': 'Use',
    '名前': 'Rename',
    '使用中': 'In use',
    '表示名': 'Display name',
    '「{name}」を削除しますか？': 'Delete "{name}"?',
    'ダウンロードできませんでした': 'Download failed',
    'ダウンロードできませんでした（HTTP {status}）': 'Download failed (HTTP {status})',
    'ジェスチャー OFF': 'Gestures OFF',
    'なぞって描く OFF': 'Swipe OFF',
    'ボタン非表示': 'Button hidden',
    'フォント ON': 'Font ON',
    'フォント OFF': 'Font OFF',
    '文字 {n}%': 'Text {n}%',
    'ダーク': 'Dark',
    '（なし）': '(none)',
    '読み込みました': 'Imported',
    '読み込めませんでした: JSON を確認してください': 'Import failed: check the JSON file',
    'すべての設定を初期状態に戻しますか？（取り込んだフォントも削除されます）': 'Reset all settings? (Imported fonts will also be deleted.)',
    'ジェスチャーの割り当てを初期状態に戻しますか？': 'Reset gesture assignments to defaults?',

    // ---- ポップアップ
    '有効': 'On',
    'このサイト': 'This site',
    'そのままなぞって描く': 'Swipe to draw',
    'カスタムフォント': 'Custom font',
    '簡易ダークモード': 'Simple dark mode',
    '自動拡大 OFF': 'Auto-enlarge off',
    "最初の方向を決める長さです。曲がった後はこの 6 割（最大 24px）、指を離す直前は半分（最大 20px）の長さで次の方向になります": "Length that sets the first direction. After a turn, 60% of this (up to 24px) starts the next direction; just before lifting your finger, half of it (up to 20px)",
    "配色の色から選ぶ": "Pick from the color scheme",
    "配色「{name}」の色": "Colors of \"{name}\"",
    "ジェスチャーの色": "Gesture colors",
    "「配色に合わせる」にすると、配色を当てているサイトでは、軌跡・ジェスチャー名・ボタンを配色の色で表示します": "With \"Match color scheme\", the trail, gesture name and button use the scheme's colors on sites where a color scheme is applied",
    "自分で選ぶ": "Custom",
    "配色に合わせる": "Match color scheme",
    "配色に合わせるときも、配色を当てていないサイトではこの色を使います": "Also used on sites without a color scheme when matching the scheme",
    "この UbiUp は、ストア提出用の zip（ID が固定されていないもの）から読み込まれています。読み込むたびに別の拡張機能として扱われ、設定も別々になります。直接インストールするときは、名前が「-sideload.zip」で終わる zip を使ってください。": "This UbiUp was loaded from the store package (a zip without a fixed ID). Each time it is loaded it becomes a separate extension with separate settings. To install directly, use the zip whose name ends in \"-sideload.zip\".",
    "インストールの状態": "Installation",
    "ストアからインストール": "Installed from the store",
    "zip から直接読み込み（ID 固定なし）": "Loaded from a zip (no fixed ID)",
    "zip から直接読み込み（サイドロード版）": "Loaded from a zip (sideload build)",
    "不明": "Unknown",
    "拡張機能 ID: {id}（{how}）": "Extension ID: {id} ({how})",
    "サイドロード版の ID は {id} です。ID が違うと設定は引き継がれません": "The sideload build ID is {id}. Settings are not shared between different IDs.",
    '色テーマ {n} 種': "{n} color themes",
    '色テーマなし': "No color themes",
    'VS Code のテーマを探す': "Find VS Code themes",
    'Open VSX（open-vsx.org）で公開されている VS Code の色テーマを検索して、そのまま取り込めます。空欄のまま検索すると、人気のテーマを表示します。': "Search VS Code color themes published on Open VSX (open-vsx.org) and import them directly. Search with an empty box to see popular themes.",
    '例: dracula, night owl, tokyo': "e.g. dracula, night owl, tokyo",
    '検索': "Search",
    '並び順': "Sort by",
    '人気順': "Most downloaded",
    '関連度順': "Relevance",
    '評価順': "Rating",
    '新しい順': "Newest",
    'もっと見る': "Show more",
    '取り込み済み': "Imported",
    '取り込む': "Import",
    '取り込み中…': "Importing…",
    '検索しています…': "Searching…",
    '見つかりませんでした': "No results",
    '{n} 件': "{n} results",
    'Open VSX に接続できませんでした（{msg}）': "Could not connect to Open VSX ({msg})",
    '配色の切替（このサイト）': "Toggle color scheme (this site)",
    '次の配色にする（このサイト）': "Next color scheme (this site)",
    '背景': "Background",
    '文字': "Text",
    'リンク': "Link",
    '訪問済みリンク': "Visited link",
    '見出し': "Heading",
    '補足の文字': "Secondary text",
    '枠線': "Border",
    'コードの背景': "Code background",
    'コードの文字': "Code text",
    '入力欄の背景': "Input background",
    '入力欄の文字': "Input text",
    'ボタンの背景': "Button background",
    'ボタンの文字': "Button text",
    '選択範囲の背景': "Selection background",
    '選択範囲の文字': "Selection text",
    'ブラック（有機EL向け）': "Black (for OLED)",
    'ライト': "Light",
    'セピア': "Sepia",
    'Solarized ダーク': "Solarized Dark",
    'Solarized ライト': "Solarized Light",
    '配色: ON（{name}）': "Colors: ON ({name})",
    '配色: OFF': "Colors: OFF",
    '配色: {name}': "Colors: {name}",
    '配色': "Colors",
    'ページの配色を変える': "Change page colors",
    '全サイト共通の既定値。サイトごとの ON/OFF と配色は、ポップアップやジェスチャーで切り替えられます': "Default for all sites. Turn it on/off or pick a scheme per site from the popup or with gestures",
    '背景画像': "Background images",
    '画像の上の文字が読みにくいときは「消す」': "Choose \"Remove\" if text over images is hard to read",
    '消す': "Remove",
    '暗い配色では画像を少し暗くする': "Dim images slightly in dark schemes",
    '見出しのサンプル': "Sample heading",
    '本文のサンプルです。': "This is sample body text.",
    '訪問済みのリンク': "visited link",
    '入力欄': "Input",
    'ボタン': "Button",
    '選択範囲': "Selection",
    '配色を選ぶ': "Choose a color scheme",
    'VS Code の色テーマを取り込む': "Import a VS Code color theme",
    'VS Code の色テーマのファイル（.json）か、拡張機能のパッケージ（.vsix）を選んでください。.vsix に入っている色テーマはすべて取り込みます。': "Choose a VS Code color theme file (.json) or an extension package (.vsix). All color themes in a .vsix are imported.",
    'ファイルを選ぶ': "Choose files",
    'URL から取り込む': "Import from URL",
    '.vsix は Open VSX（open-vsx.org）の拡張機能のページからダウンロードできます。GitHub で公開されているテーマは、themes フォルダーの .json（Raw の URL）でも取り込めます。': "You can download a .vsix from the extension page on Open VSX (open-vsx.org). For themes published on GitHub, you can also import the .json in the themes folder (use the Raw URL).",
    '色の調整': "Adjust colors",
    '選択中の配色の色を変更できます。最初から入っている配色を変更すると、コピーを作ってから変更します。': "Change the colors of the selected scheme. Editing a built-in scheme makes a copy first.",
    '暗い': "Dark",
    '明るい': "Light",
    '最初から入っている配色': "Built-in",
    'VS Code から取り込み': "Imported from VS Code",
    '調整した配色': "Customized",
    '{name}（調整）': "{name} (custom)",
    'VS Code の色テーマ（.json / .vsix）として読めませんでした': "Could not read this as a VS Code color theme (.json / .vsix)",
    'package.json だけでは取り込めません。.vsix かテーマの .json を選んでください': "package.json alone cannot be imported. Choose the .vsix or the theme .json",
    '色の指定（colors）が見つかりません。VS Code の色テーマのファイルを選んでください': "No colors were found. Choose a VS Code color theme file",
    '取り込んでいます…': "Importing…",
    '取り込みました: {names}': "Imported: {names}",
    '取り込めませんでした: {msg}': "Import failed: {msg}",
    '配色 ON': "Colors ON",
    '配色 OFF': "Colors OFF",
    '使う配色': "Scheme",
    '既定（{name}）': "Default ({name})",
    'zip の形式ではありません': "Not a zip file",
    'zip が壊れています': "The zip file is damaged",
    '対応していない圧縮形式です': "Unsupported compression method",
    'package.json が見つかりません（VS Code の拡張機能ではないようです）': "package.json not found (this does not look like a VS Code extension)",
    'この拡張機能には色テーマが入っていません': "This extension contains no color themes",
    'include が深すぎます': "Too many nested includes",
    '縮小表示のページを自動で拡大': 'Enlarge text on zoomed-out pages',
    'PC 向けページの文字を自動で拡大': 'Auto-enlarge text on desktop pages',
    'スマホ用の表示に対応しておらず、縮小して表示されるページで、文字を読みやすい大きさにします（拡大の方法が「文字だけ拡大」のとき）': 'On pages without a mobile layout that are shown zoomed out, makes the text a readable size (when the scaling method is "Text only")',
    'このサイトの設定をリセット': 'Reset this site',
    'このページでは拡張機能を利用できません。': 'Extensions can\'t run on this page.',
    '設定を開く': 'Open settings'
  };

  // 文中に強調（<b>）を含むため、要素ごと置き換える文
  const EN_HTML = {
    holdHelp:
      'With "Keep holding to select text", hold on text and <b>release or draw within the time limit</b> for a gesture, or <b>keep holding past it</b> to select the word under your finger. When the time limit is 0, the browser\'s normal text selection (with handles) starts at its own long press.<br>Even with "Always gesture", a gesture assigned to "Text selection mode" lets you select text by holding for the next 10 seconds.'
  };

  let lang = 'ja';

  function detect(pref) {
    if (pref === 'ja' || pref === 'en') return pref;
    let l = '';
    try {
      if (root.chrome && root.chrome.i18n && root.chrome.i18n.getUILanguage) l = root.chrome.i18n.getUILanguage();
    } catch (e) { /* ignore */ }
    if (!l && root.navigator) l = root.navigator.language || '';
    return /^ja\b/i.test(l || 'ja') ? 'ja' : 'en';
  }

  function setLang(pref) {
    lang = detect(pref);
    return lang;
  }

  function fill(s, vars) {
    if (!vars) return s;
    return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
  }

  function t(key, vars) {
    const s = lang === 'en' && Object.prototype.hasOwnProperty.call(EN, key) ? EN[key] : key;
    return fill(s, vars);
  }

  // ---- DOM の翻訳（元の日本語を覚えておき、言語を切り替えても戻せる）
  const ORIG_TEXT = new WeakMap();
  const ATTRS = ['placeholder', 'title', 'aria-label', 'label'];
  const SKIP = /^(SCRIPT|STYLE|CODE|TEXTAREA)$/;

  function translateText(node) {
    if (!ORIG_TEXT.has(node)) ORIG_TEXT.set(node, node.nodeValue);
    const orig = ORIG_TEXT.get(node);
    const key = orig.trim();
    if (!key) return;
    const out = lang === 'en' && EN[key] !== undefined ? orig.replace(key, EN[key]) : orig;
    if (node.nodeValue !== out) node.nodeValue = out;
  }

  function apply(rootEl) {
    const doc = rootEl.ownerDocument || rootEl;
    const base = rootEl.body || rootEl;
    if (doc.documentElement) doc.documentElement.lang = lang;
    const walker = doc.createTreeWalker(base, 1 | 4, {
      acceptNode(n) {
        if (n.nodeType === 1) {
          if (SKIP.test(n.tagName)) return 2; // REJECT（中は翻訳しない）
          if (n.hasAttribute('data-i18n-html')) return 2;
          return 3; // SKIP 自身、子は見る
        }
        return 1;
      }
    });
    let n;
    while ((n = walker.nextNode())) translateText(n);
    base.querySelectorAll('[data-i18n-html]').forEach((el) => {
      if (el.__ubiupOrigHtml === undefined) el.__ubiupOrigHtml = el.innerHTML;
      const en = EN_HTML[el.getAttribute('data-i18n-html')];
      el.innerHTML = lang === 'en' && en ? en : el.__ubiupOrigHtml;
    });
    for (const a of ATTRS) {
      base.querySelectorAll('[' + a + ']').forEach((el) => {
        const keyAttr = 'data-i18n-orig-' + a;
        if (!el.hasAttribute(keyAttr)) el.setAttribute(keyAttr, el.getAttribute(a));
        const orig = el.getAttribute(keyAttr);
        el.setAttribute(a, lang === 'en' && EN[orig] !== undefined ? EN[orig] : orig);
      });
    }
    if (doc.title !== undefined) {
      if (doc.__ubiupOrigTitle === undefined) doc.__ubiupOrigTitle = doc.title;
      doc.title = t(doc.__ubiupOrigTitle);
    }
  }

  const api = {
    t,
    setLang,
    apply,
    get lang() { return lang; },
    _EN: EN
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.UbiUpI18n = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
