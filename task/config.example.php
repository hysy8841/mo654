<?php
// Google Cloud Consoleで作成したOAuth 2.0 クライアント（ウェブアプリ）の値を設定してください。
// redirect_uriはGoogle Cloud Consoleの「承認済みのリダイレクトURI」と完全一致させます。
return [
    'google_client_id' => 'YOUR_CLIENT_ID.apps.googleusercontent.com',
    'google_client_secret' => 'YOUR_CLIENT_SECRET',
    'google_redirect_uri' => 'https://app.mo654.com/task/auth/google/callback.php',\n    'google_account_redirect_uri' => 'https://app.mo654.com/account/callback.php',
    // Brevo SMTP。実際の値はサーバー上のconfig.phpだけに設定してください。
    'brevo_smtp_host' => 'smtp-relay.brevo.com',
    'brevo_smtp_port' => 587,
    'brevo_smtp_login' => 'YOUR_BREVO_SMTP_LOGIN',
    'brevo_smtp_key' => 'YOUR_BREVO_SMTP_KEY',
    'mail_from' => 'task@mo654.com',
    'mail_from_name' => 'mo654 Task',
    // cron/deadline_notifications.php を呼び出すためのランダムな長い秘密文字列。
    'cron_secret' => 'REPLACE_WITH_A_LONG_RANDOM_SECRET',
];
