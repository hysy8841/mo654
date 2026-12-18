<?php
declare(strict_types=1);

/**
 * 通知定期実行。
 * 5分ごとの実行を推奨（予定開始・60分前と課題の赤表示タイミング）。
 */
date_default_timezone_set('Asia/Tokyo');
if (!is_file(dirname(__DIR__) . '/config.php')) {
    http_response_code(500);
    exit("config.php is missing\n");
}
$config = require dirname(__DIR__) . '/config.php';
$secret = (string)($config['cron_secret'] ?? '');
$provided = (string)($_GET['key'] ?? '');
if ($secret === '' || !hash_equals($secret, $provided)) {
    http_response_code(403);
    exit("Forbidden\n");
}
require dirname(__DIR__) . '/lib.php';
require dirname(__DIR__) . '/mailer.php';
$db = db($config);
$now = new DateTimeImmutable('now');
$today = new DateTimeImmutable('today');
$sent = 0; $skipped = 0; $failed = 0;

foreach ($db->allSchedules() as $schedule) {
    $eventAt = DateTimeImmutable::createFromFormat('Y-m-d H:i:s', (string)$schedule['event_at']);
    if (!$eventAt) continue;
    $spaceId = (int)$schedule['space_id'];

    // 開始通知：開始時刻から10分以内に実行されたCronで1回だけ送信
    $secondsSinceStart = $now->getTimestamp() - $eventAt->getTimestamp();
    if ($secondsSinceStart >= 0 && $secondsSinceStart <= 600) {
        foreach ($db->notificationRecipients($spaceId, 'schedule_start') as $recipient) {
            if (empty($recipient['email_enabled']) || empty($recipient['email'])) continue;
            $key = 'email:schedule_start:' . (int)$schedule['id'] . ':' . (int)$recipient['user_id'];
            if ($db->notificationSent($key)) { $skipped++; continue; }
            $subject = '【Task】予定が開始しました：' . (string)$schedule['title'];
            $body = "予定の開始時刻になりました。\n\n"
                . '予定：' . (string)$schedule['title'] . "\n"
                . '開始：' . (string)$schedule['event_at'] . "\n\n"
                . 'https://app.mo654.com/task/';
            try {
                sendTaskMail($config, $recipient['email'], $recipient['username'], $subject, $body);
                $db->markNotificationSent($key); $sent++;
            } catch (Throwable $e) { error_log('[Task schedule start mail] ' . $e->getMessage()); $failed++; }
        }
    }

    // 60分前通知は従来どおり
    if ($eventAt <= $now) continue;
    $minutesLeft = (int)floor(($eventAt->getTimestamp() - $now->getTimestamp()) / 60);
    if ($minutesLeft > 60) continue;
    foreach ($db->notificationRecipients($spaceId, 'schedule60') as $recipient) {
        if (empty($recipient['email_enabled']) || empty($recipient['email'])) continue;
        $key = 'email:schedule60:' . (int)$schedule['id'] . ':' . (int)$recipient['user_id'];
        if ($db->notificationSent($key)) { $skipped++; continue; }
        $subject = '【Task】予定の60分前：' . (string)$schedule['title'];
        $body = "予定の開始時刻が近づいています。\n\n"
            . '予定：' . (string)$schedule['title'] . "\n"
            . '開始：' . (string)$schedule['event_at'] . "\n\n"
            . 'https://app.mo654.com/task/';
        try {
            sendTaskMail($config, $recipient['email'], $recipient['username'], $subject, $body);
            $db->markNotificationSent($key); $sent++;
        } catch (Throwable $e) { error_log('[Task schedule reminder] ' . $e->getMessage()); $failed++; }
    }
}

$redLimit = $today->modify('+3 days')->format('Y-m-d');
foreach ($db->allTasks() as $task) {
    $deadlineText = substr((string)($task['deadline'] ?? ''), 0, 10);
    if ($deadlineText === '') continue;
    $isRed = (($task['status'] ?? '') === '未提出' && $deadlineText >= $today->format('Y-m-d') && $deadlineText <= $redLimit)
        || (($task['status'] ?? '') === '完了' && $deadlineText === $today->format('Y-m-d'));
    if (!$isRed) continue;
    $spaceId = (int)$task['space_id'];
    foreach ($db->notificationRecipients($spaceId, 'deadline') as $recipient) {
        if (empty($recipient['email_enabled']) || empty($recipient['email'])) continue;
        $key = 'email:deadline:' . (int)$task['id'] . ':' . (int)$recipient['user_id'] . ':' . $deadlineText;
        if ($db->notificationSent($key)) { $skipped++; continue; }
        $subject = '【Task】課題が期限間近です：' . (string)$task['title'];
        $body = "課題が期限間近になりました。\n\n"
            . '課題：' . (string)$task['title'] . "\n"
            . '期限：' . $deadlineText . "\n"
            . '状態：' . (string)$task['status'] . "\n\n"
            . 'https://app.mo654.com/task/';
        try {
            sendTaskMail($config, $recipient['email'], $recipient['username'], $subject, $body);
            $db->markNotificationSent($key); $sent++;
        } catch (Throwable $e) { error_log('[Task deadline mail] ' . $e->getMessage()); $failed++; }
    }
}
header('Content-Type: text/plain; charset=UTF-8');
echo "sent={$sent} skipped={$skipped} failed={$failed}\n";
