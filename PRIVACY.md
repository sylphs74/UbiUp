# UbiUp プライバシーポリシー / Privacy Policy

最終更新 / Last updated: 2026-11-26

## 日本語

UbiUp（以下「本拡張機能」）は、利用者の個人情報や閲覧情報を収集・送信・販売しません。

### 収集しない情報

閲覧履歴、ページの内容、入力した文字、位置情報、氏名やメールアドレスなどの個人を特定できる情報を、一切収集しません。アクセス解析や広告の仕組みも使っていません。

### 端末内に保存するもの

次のデータは、ブラウザ内（拡張機能のストレージ）にだけ保存し、外部には送りません。拡張機能を削除すると消去されます。

- ジェスチャーの割り当て、表示や操作の設定
- サイトごとの設定（対象サイトのホスト名と、ジェスチャーやフォントのオン・オフ、文字サイズ）
- 利用者が取り込んだフォントファイルと、取り込んだ・調整した配色（色テーマ）
- 「閉じたタブを開き直す」のための、直近に閉じたタブの URL とタイトル（最大 25 件。ブラウザを終了すると消去）

### 通信する場合

本拡張機能が自ら通信するのは、次の場合だけです。いずれも利用者の操作によるもので、閲覧情報は含みません。

- Web フォントを選んだとき: Google Fonts（fonts.googleapis.com）からフォントを読み込みます。この通信には [Google のプライバシーポリシー](https://policies.google.com/privacy) が適用されます。
- フォントや色テーマを URL から取り込むとき: 利用者が入力した URL からファイルを取得します。
- VS Code のテーマを探すとき: 設定画面の「配色」タブで検索したときに、検索した言葉を Open VSX（open-vsx.org）に送って結果を受け取り、取り込むテーマのファイルを Open VSX からダウンロードします。この通信には [Eclipse Foundation のプライバシーポリシー](https://www.eclipse.org/legal/privacy/) が適用されます。

「翻訳」「検索」「指定 URL を開く」などの機能は、利用者が実行したときに、そのページをブラウザで開くだけです。

### 権限の用途

| 権限 | 用途 |
| --- | --- |
| すべてのサイトへのアクセス | ページ上で描いたジェスチャーの認識、フォントと配色の適用、「画面を画像で保存」、URL からのフォント・色テーマの取り込み、Open VSX でのテーマの検索と取り込み |
| タブ | タブを閉じる・切り替える・固定する・バックグラウンドで開くなどの操作、ポップアップでのサイト判定 |
| 最近閉じたタブ | 「閉じたタブを開き直す」 |
| ブックマーク | ジェスチャーでブックマークに追加・解除（ブックマークの内容を読み取って送信することはありません） |
| リーディングリスト | ジェスチャーでリーディングリストに追加 |
| ストレージ（容量無制限を含む） | 設定と、取り込んだフォントの保存 |
| スクリプトの実行 | 拡張機能を更新したとき、開いているタブに同梱の content script を入れ直す（外部のコードは実行しません） |

### お問い合わせと変更

本ポリシーを変更する場合は、このページを更新します。お問い合わせは Chrome ウェブストアの UbiUp のページにあるサポート欄からお願いします。

## English

UbiUp ("the extension") does not collect, transmit or sell any personal or browsing data.

### Data we do not collect

We do not collect browsing history, page content, text you type, location, or anything that identifies you, such as your name or email address. The extension uses no analytics or advertising.

### Data stored on your device

The following data is stored only in the browser's extension storage and is never sent anywhere. It is deleted when you remove the extension.

- Gesture assignments and display and control settings
- Per-site settings (the site's host name, gesture and font on/off, text size)
- Font files you import, and color themes you import or adjust
- URLs and titles of recently closed tabs, for "Reopen closed tab" (up to 25; cleared when the browser closes)

### When the extension connects to the network

The extension makes network requests only in these cases, all started by you and none including your browsing data:

- When you choose a web font: fonts are loaded from Google Fonts (fonts.googleapis.com), which is covered by the [Google Privacy Policy](https://policies.google.com/privacy).
- When you import a font or a color theme from a URL: the file is downloaded from the URL you enter.
- When you search for VS Code themes: on the Colors tab of the settings, your search words are sent to Open VSX (open-vsx.org) to get results, and the theme you import is downloaded from Open VSX. This is covered by the [Eclipse Foundation Privacy Policy](https://www.eclipse.org/legal/privacy/).

Actions such as "Translate", "Search" and "Open URL" simply open that page in your browser when you run them.

### How permissions are used

| Permission | Used for |
| --- | --- |
| Access to all sites | Recognizing gestures drawn on pages, applying font and color settings, "Save screenshot", importing fonts and color themes from a URL, searching and importing themes from Open VSX |
| Tabs | Closing, switching, pinning and opening tabs (including background tabs); identifying the site in the popup |
| Recently closed tabs | "Reopen closed tab" |
| Bookmarks | Adding or removing a bookmark with a gesture (bookmarks are never read out or sent anywhere) |
| Reading list | Adding a page to the reading list with a gesture |
| Storage (including unlimited storage) | Saving settings and imported fonts |
| Scripting | Re-injecting UbiUp's own packaged content script into open tabs after an update (no remote code) |

### Changes and contact

If this policy changes, this page will be updated. For questions, please use the support section on UbiUp's Chrome Web Store page.
