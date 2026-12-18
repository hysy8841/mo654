<?php
declare(strict_types=1);
ini_set('session.use_strict_mode','1');
session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
session_start();
date_default_timezone_set('Asia/Tokyo');

$taskDir=dirname(__DIR__).'/task';
$configPath=$taskDir.'/config.php';
if(!is_file($configPath)){http_response_code(500);exit('task/config.php が見つかりません。サーバーに設定ファイルを配置してください。');}
$config=require $configPath;
require $taskDir.'/lib.php';
$db=db($config);
$me=me($db);
if(!isset($_SESSION['account_csrf']))$_SESSION['account_csrf']=bin2hex(random_bytes(32));
function h(mixed $v):string{return htmlspecialchars((string)$v,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
?><!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#355aa5"><title>アカウント - mo654</title><link rel="stylesheet" href="style.css"></head>
<body><main class="panel">
<a class="brand" href="/">mo654</a>
<h1>アカウント</h1>
<?php if($me): ?>
<div class="profile">
<?php if(!empty($me['icon'])): ?><img class="avatar" src="<?=h($me['icon'])?>" alt=""><?php else: ?><div class="avatar placeholder">●</div><?php endif; ?>
<div class="profile-text"><strong><?=h($me['username'])?></strong><span><?=h($me['email'])?></span></div>
</div>
<p class="description">Googleアカウントでログイン中です。mo654の対応サービスでこのログイン状態を共有します。</p>
<a class="primary" href="/task/">タスク管理を開く</a>\n<a class="secondary profile-settings" href="/task/account.php">表示名などの設定</a>
<form method="post" action="logout.php" class="logout-form"><input type="hidden" name="csrf" value="<?=h($_SESSION['account_csrf'])?>"><button class="secondary" type="submit">ログアウト</button></form>
<?php else: ?>
<p class="description">Googleアカウントでログインすると、mo654の対応サービスを共通のアカウントで利用できます。</p>
<a class="primary" href="login.php">Googleでログイン</a>
<?php endif; ?>
</main></body></html>
