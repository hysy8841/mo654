<?php
declare(strict_types=1);
ini_set('session.use_strict_mode','1');
session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
session_start();
if (!file_exists(__DIR__.'/config.php')) exit('config.php を設定してください。');
$c=require __DIR__.'/config.php';
date_default_timezone_set('Asia/Tokyo');
require __DIR__.'/lib.php';
$db=db($c);
function accountH($v):string{return htmlspecialchars((string)$v,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');}
if(!isset($_SESSION['csrf']))$_SESSION['csrf']=bin2hex(random_bytes(32));
$me=me($db);$error='';$ok='';
if($_SERVER['REQUEST_METHOD']==='POST'){
 try{
  if(!hash_equals($_SESSION['csrf']??'',$_POST['csrf']??''))throw new RuntimeException('画面を再読み込みしてください。');
  if(!$me)throw new RuntimeException('ログインしてください。');
  $action=$_POST['action']??'';
  if($action==='logout'){$_SESSION=[];session_destroy();header('Location: index.php');exit;}
  if($action==='account_name'){
   $name=trim((string)($_POST['username']??''));
   if($name===''||mb_strlen($name)>40)throw new RuntimeException('名前は1〜40文字で入力してください。');
   $db->prepare('UPDATE users SET username=? WHERE id=?')->execute([$name,(int)$me['id']]);
   $ok='名前を変更しました。';
  }
 }catch(Throwable $e){$error=$e->getMessage();}
 $me=me($db);
}
?><!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#355aa5"><title>アカウント - Task</title><link rel="stylesheet" href="style.css"></head><body>
<header><a href="./" class="logo">Task</a><a class="link account-link" href="index.php">ホームへ戻る</a></header>
<main><h1>アカウント</h1>
<?php if($error):?><p class="alert error"><?=accountH($error)?></p><?php endif;?>
<?php if($ok):?><p class="alert"><?=accountH($ok)?></p><?php endif;?>
<?php if(!$me):?><section class="box"><p>ログインしてください。</p><a href="index.php">ホームへ戻る</a></section>
<?php else:?><section class="box account-box"><h2>表示名</h2><p class="settings-help">Task内で表示する名前を設定できます。Googleアカウントの名前とは別に保存されます。</p><form method="post" class="stack"><input type="hidden" name="csrf" value="<?=accountH($_SESSION['csrf'])?>"><input type="hidden" name="action" value="account_name"><label>名前<input name="username" value="<?=accountH($me['username'])?>" maxlength="40" required></label><div class="right"><button>保存</button></div></form><div class="settings-group"><h2>ログイン情報</h2><p><?=accountH($me['email'])?></p></div><div class="settings-group"><h2>ログアウト</h2><form method="post" onsubmit="return confirm('ログアウトしますか？')"><input type="hidden" name="csrf" value="<?=accountH($_SESSION['csrf'])?>"><button class="danger-button" name="action" value="logout">ログアウト</button></form></div></section><?php endif;?>
</main></body></html>