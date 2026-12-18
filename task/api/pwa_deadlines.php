<?php
declare(strict_types=1);
ini_set('session.use_strict_mode', '1');
session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
session_start();
date_default_timezone_set('Asia/Tokyo');
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store, private');
if (!is_file(dirname(__DIR__) . '/config.php')) {
    http_response_code(500); echo json_encode(['error'=>'config_missing']); exit;
}
$config = require dirname(__DIR__) . '/config.php';
require dirname(__DIR__) . '/lib.php';
$db = db($config);
$user = me($db);
if (!$user) { http_response_code(401); echo json_encode(['error'=>'login_required']); exit; }
if ($_SERVER['REQUEST_METHOD'] !== 'GET') { http_response_code(405); echo json_encode(['error'=>'method_not_allowed']); exit; }
$device = (string)($_GET['device'] ?? '');
if (!preg_match('/^[a-zA-Z0-9_-]{8,80}$/', $device)) { http_response_code(400); echo json_encode(['error'=>'invalid_device']); exit; }
$uid = (int)$user['id'];
$now = new DateTimeImmutable('now');
$today = new DateTimeImmutable('today');
$notifications = [];
foreach ($db->pendingPwaNotifications($uid, $device) as $notice) {
    $notifications[] = $notice;
    $db->markPwaNotificationDelivered((int)$notice['id'], $device);
}
foreach ($db->allSchedules() as $schedule) {
    $spaceId = (int)$schedule['space_id'];
    if (!$db->userIsSpaceMember($uid, $spaceId)) continue;
    $eventAt = DateTimeImmutable::createFromFormat('Y-m-d H:i:s', (string)$schedule['event_at']);
    if (!$eventAt) continue;
    $prefs = $db->notificationSettings($uid, $spaceId);

    // Periodic Background Syncは実行時刻が不定期なので、開始後1時間まで確認対象にする
    $secondsSinceStart = $now->getTimestamp() - $eventAt->getTimestamp();
    if ($secondsSinceStart >= 0 && $secondsSinceStart <= 3600 && !empty($prefs['schedule_start_pwa'])) {
        $key = 'pwa:schedule_start:' . (int)$schedule['id'] . ':' . $uid . ':' . $device;
        if (!$db->notificationSent($key)) {
            $notifications[] = [
                'title'=>'【Task】予定が開始しました',
                'body'=>(string)$schedule['title'] . '（開始：' . (string)$schedule['event_at'] . '）',
                'tag'=>'schedule-start-' . (int)$schedule['id']
            ];
            $db->markNotificationSent($key);
        }
    }

    if ($eventAt <= $now) continue;
    $minutesLeft = (int)floor(($eventAt->getTimestamp() - $now->getTimestamp()) / 60);
    if ($minutesLeft <= 60 && !empty($prefs['schedule60_pwa'])) {
        $key = 'pwa:schedule60:' . (int)$schedule['id'] . ':' . $uid . ':' . $device;
        if (!$db->notificationSent($key)) {
            $notifications[] = [
                'title'=>'【Task】予定の60分前',
                'body'=>(string)$schedule['title'] . '（開始：' . (string)$schedule['event_at'] . '）',
                'tag'=>'schedule-' . (int)$schedule['id'] . '-60'
            ];
            $db->markNotificationSent($key);
        }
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
    if (!$db->userIsSpaceMember($uid, $spaceId)) continue;
    $prefs = $db->notificationSettings($uid, $spaceId);
    if (empty($prefs['deadline_pwa'])) continue;
    $key = 'pwa:deadline:' . (int)$task['id'] . ':' . $uid . ':' . $deadlineText . ':' . $device;
    if ($db->notificationSent($key)) continue;
    $notifications[] = [
        'title'=>'【Task】課題が期限間近です',
        'body'=>(string)$task['title'] . '（期限：' . $deadlineText . '）',
        'tag'=>'task-deadline-' . (int)$task['id']
    ];
    $db->markNotificationSent($key);
}
echo json_encode(['notifications'=>$notifications], JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);
