<?php
declare(strict_types=1);

/**
 * ランキング専用JSONストア。
 * 読み書き中はflockで排他制御します。
 */
function ranking_store(string $path, callable $callback): mixed {
    $dir = dirname($path);
    if (!is_dir($dir) && !mkdir($dir, 0750, true) && !is_dir($dir)) {
        throw new RuntimeException('ランキング保存フォルダーを作成できません。');
    }

    $fp = fopen($path, 'c+');
    if (!$fp || !flock($fp, LOCK_EX)) {
        throw new RuntimeException('ランキングデータを開けません。');
    }

    try {
        rewind($fp);
        $raw = stream_get_contents($fp);
        $data = $raw ? json_decode($raw, true, 512, JSON_THROW_ON_ERROR) : [];
        if (!is_array($data)) $data = [];
        if (!isset($data['profiles']) || !is_array($data['profiles'])) $data['profiles'] = [];
        if (!isset($data['scores']) || !is_array($data['scores'])) $data['scores'] = [];

        $result = $callback($data);

        $json = json_encode(
            $data,
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR
        );
        rewind($fp);
        ftruncate($fp, 0);
        if (fwrite($fp, $json) === false) {
            throw new RuntimeException('ランキングデータを保存できません。');
        }
        fflush($fp);
        flock($fp, LOCK_UN);
        fclose($fp);
        return $result;
    } catch (Throwable $e) {
        flock($fp, LOCK_UN);
        fclose($fp);
        throw $e;
    }
}
