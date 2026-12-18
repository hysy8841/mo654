<?php
declare(strict_types=1);

ini_set('session.use_strict_mode', '1');
session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'secure' => true,
    'httponly' => true,
    'samesite' => 'Lax',
]);
session_start();
date_default_timezone_set('Asia/Tokyo');

$configPath = dirname(__DIR__, 2) . '/config.php';
if (!is_file($configPath)) {
    http_response_code(500);
    exit('config.php を設定してください。');
}
$config = require $configPath;
require dirname(__DIR__, 2) . '/lib.php';

function failLogin(string $message): never {
    http_response_code(400);
    echo htmlspecialchars($message, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    failLogin('不正なリクエストです。');
}

$state = (string)($_GET['state'] ?? '');
$expectedState = (string)($_COOKIE['oauth_state'] ?? '');
setcookie('oauth_state', '', [
    'expires' => time() - 3600,
    'path' => '/task/auth/google/',
    'secure' => true,
    'httponly' => true,
    'samesite' => 'Lax',
]);
if ($state === '' || $expectedState === '' || !hash_equals($expectedState, $state)) {
    failLogin('認証状態を確認できませんでした。最初からログインしてください。');
}
if (isset($_GET['error'])) {
    failLogin('Googleログインがキャンセルされたか、拒否されました。');
}
$code = (string)($_GET['code'] ?? '');
if ($code === '') {
    failLogin('Googleから認証コードを受け取れませんでした。');
}

$ch = curl_init('https://oauth2.googleapis.com/token');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => http_build_query([
        'code' => $code,
        'client_id' => $config['google_client_id'],
        'client_secret' => $config['google_client_secret'],
        'redirect_uri' => $config['google_redirect_uri'],
        'grant_type' => 'authorization_code',
    ]),
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_SSL_VERIFYPEER => true,
    CURLOPT_HTTPHEADER => ['Content-Type: application/x-www-form-urlencoded'],
]);
$response = curl_exec($ch);
$status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);
$tokens = json_decode((string)$response, true);
if ($status !== 200 || !is_array($tokens) || empty($tokens['id_token'])) {
    failLogin('Googleとのトークン交換に失敗しました。設定を確認してください。');
}

// IDトークンの検証。tokeninfoは追加の検証に使用し、クライアントID・発行者・有効期限も確認します。
$verify = curl_init('https://oauth2.googleapis.com/tokeninfo?id_token=' . rawurlencode($tokens['id_token']));
curl_setopt_array($verify, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 12,
    CURLOPT_SSL_VERIFYPEER => true,
]);
$verifiedRaw = curl_exec($verify);
$verifyStatus = (int)curl_getinfo($verify, CURLINFO_HTTP_CODE);
curl_close($verify);
$google = json_decode((string)$verifiedRaw, true);

if (
    $verifyStatus !== 200 ||
    !is_array($google) ||
    !hash_equals((string)$config['google_client_id'], (string)($google['aud'] ?? '')) ||
    !in_array((string)($google['iss'] ?? ''), ['accounts.google.com', 'https://accounts.google.com'], true) ||
    (int)($google['exp'] ?? 0) <= time() ||
    (string)($google['email_verified'] ?? '') !== 'true' ||
    empty($google['sub']) ||
    empty($google['email'])
) {
    failLogin('Googleアカウント情報を検証できませんでした。');
}

try {
    $db = db($config);
    $q = $db->prepare('SELECT * FROM users WHERE google_id=?');
    $q->execute([$google['sub']]);
    $user = $q->fetch();

    if (!$user) {
        $db->beginTransaction();
        $db->prepare('INSERT INTO users(google_id,email,username,icon) VALUES(?,?,?,?)')->execute([
            $google['sub'],
            mb_strtolower($google['email']),
            $google['name'] ?? 'ユーザー',
            $google['picture'] ?? '',
        ]);
        $userId = (int)$db->lastInsertId();
        $db->prepare('INSERT INTO spaces(name,owner_id) VALUES(?,?)')->execute(['個人', $userId]);
        $spaceId = (int)$db->lastInsertId();
        $db->prepare("INSERT INTO space_members(space_id,user_id,role) VALUES(?,?,'owner')")->execute([$spaceId, $userId]);
        $db->commit();
    } else {
        $userId = (int)$user['id'];
        $db->prepare('UPDATE users SET email=?,username=?,icon=? WHERE id=?')->execute([
            mb_strtolower($google['email']),
            $user['username'],
            $google['picture'] ?? $user['icon'],
            $userId,
        ]);
    }

    session_regenerate_id(true);
    $_SESSION['uid'] = $userId;
    header('Location: /task/index.php');
    exit;
} catch (Throwable $e) {
    if (isset($db) && $db->inTransaction()) $db->rollBack();
    failLogin('ログイン処理中にエラーが発生しました。');
}
