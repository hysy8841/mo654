<?php
declare(strict_types=1);

/**
 * Minimal SMTP client for Brevo SMTP relay (STARTTLS on port 587).
 * Credentials are read only from the server-side config.php.
 */
function smtpRead($socket, array $expected): string {
    $response = '';
    do {
        $line = fgets($socket, 515);
        if ($line === false) throw new RuntimeException('SMTPサーバーから応答がありません。');
        $response .= $line;
    } while (isset($line[3]) && $line[3] === '-');
    $code = (int)substr($response, 0, 3);
    if (!in_array($code, $expected, true)) throw new RuntimeException('SMTPエラー: ' . trim($response));
    return $response;
}
function smtpWrite($socket, string $command, array $expected): string {
    if (fwrite($socket, $command . "\r\n") === false) throw new RuntimeException('SMTP送信に失敗しました。');
    return smtpRead($socket, $expected);
}
function sendTaskMail(array $config, string $to, string $toName, string $subject, string $body): void {
    foreach (['brevo_smtp_host','brevo_smtp_port','brevo_smtp_login','brevo_smtp_key','mail_from'] as $key) {
        if (empty($config[$key])) throw new RuntimeException('config.php のSMTP設定が不足しています: ' . $key);
    }
    if (!filter_var($to, FILTER_VALIDATE_EMAIL) || !filter_var($config['mail_from'], FILTER_VALIDATE_EMAIL)) {
        throw new RuntimeException('メールアドレスが不正です。');
    }
    $host = (string)$config['brevo_smtp_host'];
    $port = (int)$config['brevo_smtp_port'];
    $socket = stream_socket_client('tcp://' . $host . ':' . $port, $errno, $errstr, 15, STREAM_CLIENT_CONNECT);
    if (!$socket) throw new RuntimeException('SMTP接続に失敗しました: ' . $errstr);
    stream_set_timeout($socket, 15);
    try {
        smtpRead($socket, [220]);
        $ehlo = gethostname() ?: 'localhost';
        smtpWrite($socket, 'EHLO ' . preg_replace('/[^a-zA-Z0-9.-]/', '', $ehlo), [250]);
        smtpWrite($socket, 'STARTTLS', [220]);
        if (!stream_socket_enable_crypto($socket, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) {
            throw new RuntimeException('SMTPのTLS接続に失敗しました。');
        }
        smtpWrite($socket, 'EHLO ' . preg_replace('/[^a-zA-Z0-9.-]/', '', $ehlo), [250]);
        smtpWrite($socket, 'AUTH LOGIN', [334]);
        smtpWrite($socket, base64_encode((string)$config['brevo_smtp_login']), [334]);
        smtpWrite($socket, base64_encode((string)$config['brevo_smtp_key']), [235]);
        smtpWrite($socket, 'MAIL FROM:<' . $config['mail_from'] . '>', [250]);
        smtpWrite($socket, 'RCPT TO:<' . $to . '>', [250,251]);
        smtpWrite($socket, 'DATA', [354]);
        $fromName = (string)($config['mail_from_name'] ?? 'Task');
        $encodedSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
        $encodedFrom = '=?UTF-8?B?' . base64_encode($fromName) . '?=';
        $encodedTo = $toName !== '' ? '=?UTF-8?B?' . base64_encode($toName) . '?=' : $to;
        $safeBody = str_replace(["\r\n", "\r"], "\n", $body);
        $safeBody = preg_replace('/^\./m', '..', $safeBody);
        $message = "Date: " . date(DATE_RFC2822) . "\r\n"
            . "From: {$encodedFrom} <{$config['mail_from']}>\r\n"
            . "To: {$encodedTo} <{$to}>\r\n"
            . "Subject: {$encodedSubject}\r\n"
            . "MIME-Version: 1.0\r\n"
            . "Content-Type: text/plain; charset=UTF-8\r\n"
            . "Content-Transfer-Encoding: base64\r\n"
            . "\r\n" . chunk_split(base64_encode($safeBody), 76, "\r\n");
        if (fwrite($socket, $message . "\r\n.\r\n") === false) throw new RuntimeException('メール本文の送信に失敗しました。');
        smtpRead($socket, [250]);
        smtpWrite($socket, 'QUIT', [221]);
    } finally {
        fclose($socket);
    }
}
function notifySpace(JsonStore $db, array $config, int $spaceId, int $actorId, string $category, string $subject, string $body): void {
    foreach ($db->notificationRecipients($spaceId, $category, $actorId) as $recipient) {
        if (!empty($recipient['pwa_enabled'])) {
            try { $db->addPwaNotification((int)$recipient['user_id'], $subject, $body); }
            catch (Throwable $e) { error_log('[Task PWA notification] ' . $e->getMessage()); }
        }
        if (!empty($recipient['email_enabled']) && !empty($recipient['email'])) {
            try { sendTaskMail($config, $recipient['email'], $recipient['username'], $subject, $body); }
            catch (Throwable $e) { error_log('[Task mail] ' . $e->getMessage()); }
        }
    }
}
function notifyEmail(array $config, ?string $email, string $subject, string $body): void {
    if (!$email) return;
    try { sendTaskMail($config, $email, '', $subject, $body); }
    catch (Throwable $e) { error_log('[Task mail] ' . $e->getMessage()); }
}
