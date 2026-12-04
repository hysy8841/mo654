<?php
declare(strict_types=1);
if (session_status() !== PHP_SESSION_ACTIVE) {
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    session_set_cookie_params(['lifetime'=>0,'path'=>'/ftp-editor/','secure'=>$secure,'httponly'=>true,'samesite'=>'Strict']);
    session_start();
}
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
function respond(array $data, int $status=200): never { http_response_code($status); echo json_encode($data, JSON_UNESCAPED_UNICODE|JSON_INVALID_UTF8_SUBSTITUTE); exit; }
$configFile = __DIR__ . '/config.local.php';
if (!is_file($configFile)) respond(['ok'=>false,'error'=>'api/config.local.php がありません。config.example.php をコピーして設定してください。'], 503);
$config = require $configFile;
if (!is_array($config)) respond(['ok'=>false,'error'=>'設定ファイルを読み込めません。'], 500);
function input_json(): array { $v=json_decode(file_get_contents('php://input') ?: '{}', true); return is_array($v)?$v:[]; }
function require_login(): void { if (empty($_SESSION['logged_in'])) respond(['ok'=>false,'error'=>'ログインしてください。'], 401); }
function require_csrf(): void { $h=$_SERVER['HTTP_X_CSRF_TOKEN']??''; $b=input_json(); $t=$h?:($b['csrf']??''); if (empty($_SESSION['csrf']) || !hash_equals($_SESSION['csrf'], (string)$t)) respond(['ok'=>false,'error'=>'セッションが切れました。再ログインしてください。'], 403); }
function ftp_conn() { global $config; $host=(string)($config['ftp_host']??''); if($host===''||str_contains($host,'YOUR_')) respond(['ok'=>false,'error'=>'FTP接続設定が未入力です。'],503); $port=(int)($config['ftp_port']??21); $conn=(!empty($config['ftps'])&&function_exists('ftp_ssl_connect'))?@ftp_ssl_connect($host,$port,15):@ftp_connect($host,$port,15); if(!$conn) respond(['ok'=>false,'error'=>'FTPサーバーに接続できません。ホスト・ポート・FTPS設定を確認してください。'],502); if(!@ftp_login($conn,(string)$config['ftp_user'],(string)$config['ftp_password'])){ftp_close($conn);respond(['ok'=>false,'error'=>'FTPログインに失敗しました。'],502);} ftp_pasv($conn,true); $base=(string)($config['ftp_base_path']??'.'); if($base!=='.' && $base!=='' && !@ftp_chdir($conn,$base)){ftp_close($conn);respond(['ok'=>false,'error'=>'FTPの基準フォルダに移動できません。ftp_base_path を確認してください。'],500);} return $conn; }
function safe_path(string $path): string { $path=str_replace('\\','/',$path); $path=trim($path,'/'); if($path==='' )return ''; foreach(explode('/',$path) as $part){if($part===''||$part==='.'||$part==='..'||str_contains($part,"\0"))respond(['ok'=>false,'error'=>'不正なパスです。'],400);} return $path; }
function full_path(string $path): string { $p=safe_path($path); return $p===''?'.':$p; }
function parent_path(string $p): string { $p=safe_path($p); $i=strrpos($p,'/'); return $i===false?'':substr($p,0,$i); }
