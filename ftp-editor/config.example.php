<?php
// Copy this file to config.local.php and edit the values.
// Never commit config.local.php or share its contents.
return [
    'ftp_host' => 'YOUR_FTP_HOST',
    'ftp_port' => 21,
    'ftp_user' => 'YOUR_FTP_USERNAME',
    'ftp_password' => 'YOUR_FTP_PASSWORD',
    // FTP接続後に見えるルートを指定。通常は '.' から確認してください。
    'ftp_base_path' => '.',
    // FTPS対応サーバーなら true を推奨
    'ftps' => false,
    // Create a password hash with: php -r "echo password_hash('YOUR_PASSWORD', PASSWORD_DEFAULT), PHP_EOL;"
    'app_password_hash' => 'REPLACE_WITH_PASSWORD_HASH',
    'max_file_bytes' => 1048576,
];
