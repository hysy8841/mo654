# mo654.com Web FTP Editor

公開先: `https://mo654.com/ftp-editor/`

## 現在の構成

- VS Code風のダークUI
- PC: 左にファイル一覧、右にエディター
- スマホ: ファイル一覧は左上の ☰ メニュー、タブバーは上部
- Monaco EditorによるHTML/CSS/JavaScript/PHP等の編集
- 複数タブ、保存、ファイル/フォルダの作成・名前変更・削除
- FTP認証情報はブラウザへ送信せず、PHPサーバー側に保持

## 初回セットアップ

1. `ftp-editor/api/config.example.php` を同じフォルダにコピーし、ファイル名を `config.local.php` にします。
2. `config.local.php` のFTPホスト・FTPユーザー名・FTPパスワードを設定します。
3. `ftp_base_path` は、FTPログイン直後の場所を基準にします。まずは `.` で接続し、表示される一覧が編集したいWebサイトのドキュメントルートか確認してください。違う場合はFTP上の `htdocs` などに変更します。
4. アプリのログインパスワードのハッシュを作り、`app_password_hash` に設定します。PHPが使える環境で次を実行します。

   ```sh
   php -r "echo password_hash('ここにログイン用パスワード', PASSWORD_DEFAULT), PHP_EOL;"
   ```

   出力された文字列を `app_password_hash` に貼り付けます。FTPパスワードとアプリのログインパスワードは別のものにしてください。
5. `config.local.php` をサーバーの `/ftp-editor/api/` にアップロードします。GitHubには絶対に登録しないでください。
6. `https://mo654.com/ftp-editor/` を開き、アプリのログインパスワードでログインします。

## 注意

- `config.local.php` は秘密情報を含むため、Gitに追加しないでください。`.htaccess` でも直接アクセスを拒否しています。
- HTTPSを有効にしてから使用してください。
- FTPは暗号化されない場合があります。サーバーが対応している場合はFTPSを利用し、`ftps` を `true` にします。
- PHPのFTP拡張が有効である必要があります。接続できない場合は、ホスティング側のFTP拡張・外部接続制限・FTPホスト名を確認してください。
- 削除は元に戻せません。初回はテスト用ファイルで確認してください。
- 現在はUTF-8テキストファイルを対象とし、1ファイル最大1MiBです。フォルダ削除は空のフォルダのみ対応します。
