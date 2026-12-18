<?php
declare(strict_types=1);

date_default_timezone_set('Asia/Tokyo');
ini_set('session.use_strict_mode', '1');
session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'secure' => true,
    'httponly' => true,
    'samesite' => 'Lax'
]);

$origin = (string)($_SERVER['HTTP_ORIGIN'] ?? '');
if ($origin !== 'https://play.mo654.com') {
    http_response_code(403);
    exit;
}
header('Access-Control-Allow-Origin: https://play.mo654.com');
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Vary: Origin');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function response(array $data, int $status = 200): never {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function valid_game_id(mixed $value): string {
    $id = (string)$value;
    if (!preg_match('/^[a-z0-9_-]{1,40}$/', $id)) {
        response(['ok' => false, 'error' => 'invalid_game_id'], 400);
    }
    return $id;
}

try {
    session_start();

    $taskDir = dirname(__DIR__) . '/task';
    $configPath = $taskDir . '/config.php';
    if (!is_file($configPath)) response(['ok' => false, 'error' => 'server_config_missing'], 500);
    $config = require $configPath;
    require_once $taskDir . '/lib.php';
    require_once __DIR__ . '/store.php';

    $db = db($config);
    $me = me($db);
    $userId = $me ? (int)$me['id'] : 0;
    $storePath = $taskDir . '/data/ranking/store.json';

    $method = (string)($_SERVER['REQUEST_METHOD'] ?? 'GET');
    $input = [];
    if ($method === 'POST') {
        $raw = file_get_contents('php://input');
        $input = json_decode((string)$raw, true);
        if (!is_array($input)) response(['ok' => false, 'error' => 'invalid_json'], 400);
    }
    $action = (string)($method === 'POST' ? ($input['action'] ?? '') : ($_GET['action'] ?? ''));

    if ($action === 'profile' && $method === 'GET') {
        if (!$me) response(['ok' => true, 'logged_in' => false]);
        $profile = ranking_store($storePath, function (&$data) use ($userId, $me) {
            $key = (string)$userId;
            if (!isset($data['profiles'][$key])) {
                $data['profiles'][$key] = [
                    'display_name' => (string)($me['username'] ?? 'プレイヤー'),
                    'created_at' => date('c'),
                    'updated_at' => date('c')
                ];
            }
            return $data['profiles'][$key];
        });
        response(['ok' => true, 'logged_in' => true, 'display_name' => $profile['display_name']]);
    }

    if ($action === 'set_name' && $method === 'POST') {
        if (!$me) response(['ok' => false, 'error' => 'login_required'], 401);
        $name = trim((string)($input['display_name'] ?? ''));
        if ($name === '' || mb_strlen($name, 'UTF-8') > 24 || preg_match('/[\x00-\x1F\x7F]/u', $name)) {
            response(['ok' => false, 'error' => 'invalid_display_name', 'message' => '表示名は1〜24文字で入力してください。'], 400);
        }
        ranking_store($storePath, function (&$data) use ($userId, $name, $me) {
            $key = (string)$userId;
            $old = $data['profiles'][$key] ?? [];
            $data['profiles'][$key] = [
                'display_name' => $name,
                'created_at' => $old['created_at'] ?? date('c'),
                'updated_at' => date('c')
            ];
        });
        response(['ok' => true, 'display_name' => $name]);
    }

    if ($action === 'submit' && $method === 'POST') {
        if (!$me) response(['ok' => false, 'error' => 'login_required'], 401);
        $gameId = valid_game_id($input['game_id'] ?? '');
        $score = $input['score'] ?? null;
        if (!is_int($score) && !is_float($score)) {
            response(['ok' => false, 'error' => 'invalid_score'], 400);
        }
        if (!is_finite((float)$score) || $score < 0 || $score > 1000000000000000) {
            response(['ok' => false, 'error' => 'invalid_score'], 400);
        }

        $saved = ranking_store($storePath, function (&$data) use ($userId, $gameId, $score, $me) {
            $key = (string)$userId;
            if (!isset($data['profiles'][$key])) {
                $data['profiles'][$key] = [
                    'display_name' => (string)($me['username'] ?? 'プレイヤー'),
                    'created_at' => date('c'),
                    'updated_at' => date('c')
                ];
            }
            $data['scores'][] = [
                'game_id' => $gameId,
                'user_id' => $userId,
                'score' => 0 + $score,
                'created_at' => date('c'),
                'created_ts' => time()
            ];
            return count($data['scores']);
        });
        response(['ok' => true, 'saved' => true, 'score_count' => $saved]);
    }

    if ($action === 'leaderboard' && $method === 'GET') {
        $gameId = valid_game_id($_GET['game_id'] ?? '');
        $period = (string)($_GET['period'] ?? 'all');
        if (!in_array($period, ['all', 'week', 'month'], true)) {
            response(['ok' => false, 'error' => 'invalid_period'], 400);
        }
        $limit = max(1, min(100, (int)($_GET['limit'] ?? 50)));

        $now = new DateTimeImmutable('now', new DateTimeZone('Asia/Tokyo'));
        $startTs = 0;
        if ($period === 'week') {
            $startTs = $now->modify('monday this week')->setTime(0, 0)->getTimestamp();
        } elseif ($period === 'month') {
            $startTs = $now->modify('first day of this month')->setTime(0, 0)->getTimestamp();
        }

        $result = ranking_store($storePath, function (&$data) use ($gameId, $period, $startTs, $limit, $userId) {
            $best = [];
            foreach ($data['scores'] as $row) {
                if (($row['game_id'] ?? '') !== $gameId) continue;
                if ($startTs > 0 && (int)($row['created_ts'] ?? 0) < $startTs) continue;
                $uid = (int)($row['user_id'] ?? 0);
                if ($uid <= 0) continue;
                $score = (float)($row['score'] ?? 0);
                $ts = (int)($row['created_ts'] ?? 0);
                if (!isset($best[$uid]) || $score > (float)$best[$uid]['score'] ||
                    ($score === (float)$best[$uid]['score'] && $ts < (int)$best[$uid]['created_ts'])) {
                    $best[$uid] = $row;
                }
            }

            $rows = [];
            foreach ($best as $uid => $row) {
                $profile = $data['profiles'][(string)$uid] ?? [];
                $rows[] = [
                    'user_id' => (int)$uid,
                    'display_name' => (string)($profile['display_name'] ?? 'プレイヤー'),
                    'score' => 0 + $row['score'],
                    'created_at' => (string)($row['created_at'] ?? '')
                ];
            }
            usort($rows, function ($a, $b) {
                if ($a['score'] != $b['score']) return $b['score'] <=> $a['score'];
                return strcmp($a['created_at'], $b['created_at']) ?: ($a['user_id'] <=> $b['user_id']);
            });

            $lastScore = null;
            $rank = 0;
            foreach ($rows as $i => &$row) {
                if ($lastScore === null || $row['score'] != $lastScore) $rank = $i + 1;
                $row['rank'] = $rank;
                $lastScore = $row['score'];
            }
            unset($row);

            $myBest = null;
            $myRank = null;
            if ($userId > 0) {
                foreach ($rows as $row) {
                    if ((int)$row['user_id'] === $userId) {
                        $myBest = $row['score'];
                        $myRank = $row['rank'];
                        break;
                    }
                }
            }

            return [
                'period' => $period,
                'game_id' => $gameId,
                'total_players' => count($rows),
                'entries' => array_map(function ($row) { unset($row['user_id']); return $row; }, array_slice($rows, 0, $limit)),
                'my_best' => $myBest,
                'my_rank' => $myRank
            ];
        });

        response(['ok' => true] + $result);
    }

    response(['ok' => false, 'error' => 'unknown_action'], 400);
} catch (Throwable $e) {
    response(['ok' => false, 'error' => 'server_error'], 500);
}
