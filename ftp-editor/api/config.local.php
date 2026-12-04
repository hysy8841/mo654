<?php
// Copy this file to config.local.php and edit the values.
// Never commit config.local.php or share its contents.
return [
    'ftp_host' => 'ftpupload.net',
    'ftp_port' => 21,
    'ftp_user' => 'if0_42581341',
    'ftp_password' => 'hysy8841',
    // FTP接続後に見えるルートを指定。通常は '.' から確認してください。
    'ftp_base_path' => '.',
    // FTPS対応サーバーなら true を推奨
    'ftps' => true,
    // Create a password hash with: php -r "echo password_hash('YOUR_PASSWORD', PASSWORD_DEFAULT), PHP_EOL;"
    'app_password_hash' => 'REPLACE_WITH_PASSWORD_HASH',
    'max_file_bytes' => 1048576,
];
