<?php
declare(strict_types=1);
ini_set('session.use_strict_mode','1');
session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
session_start();
date_default_timezone_set('Asia/Tokyo');

function fail(string $message,int $status=400):never{
 http_response_code($status);
 echo '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ログインエラー</title><p>'.htmlspecialchars($message,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8').'</p><p><a href="/account/">アカウントへ戻る</a></p></html>';
 exit;
}
$configPath=dirname(__DIR__).'/task/config.php';
if(!is_file($configPath))fail('サーバー設定が見つかりません。',500);
$config=require $configPath;
if(isset($_GET['error']))fail('Googleログインがキャンセルされたか、拒否されました。');
$state=(string)($_GET['state']??'');
$expected=(string)($_COOKIE['mo654_oauth_state']??'');
setcookie('mo654_oauth_state','',['expires'=>time()-3600,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
if($state===''||$expected===''||!hash_equals($expected,$state))fail('認証状態を確認できませんでした。最初からログインしてください。');
$code=(string)($_GET['code']??'');
if($code==='')fail('Googleから認証コードを受け取れませんでした。');
$clientId=(string)($config['google_client_id']??'');
$clientSecret=(string)($config['google_client_secret']??'');
$redirectUri=(string)($config['google_account_redirect_uri']??'https://app.mo654.com/account/callback.php');
if($clientId===''||$clientSecret===''||str_contains($clientId,'YOUR_CLIENT_ID')||str_contains($clientSecret,'YOUR_CLIENT_SECRET'))fail('Google OAuthの設定を確認してください。',500);

$ch=curl_init('https://oauth2.googleapis.com/token');
curl_setopt_array($ch,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>http_build_query(['code'=>$code,'client_id'=>$clientId,'client_secret'=>$clientSecret,'redirect_uri'=>$redirectUri,'grant_type'=>'authorization_code']),CURLOPT_RETURNTRANSFER=>true,CURLOPT_TIMEOUT=>15,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_HTTPHEADER=>['Content-Type: application/x-www-form-urlencoded']]);
$raw=curl_exec($ch);$status=(int)curl_getinfo($ch,CURLINFO_HTTP_CODE);curl_close($ch);
$tokens=json_decode((string)$raw,true);
if($status!==200||!is_array($tokens)||empty($tokens['id_token']))fail('Googleとのトークン交換に失敗しました。');

$verify=curl_init('https://oauth2.googleapis.com/tokeninfo?id_token='.rawurlencode((string)$tokens['id_token']));
curl_setopt_array($verify,[CURLOPT_RETURNTRANSFER=>true,CURLOPT_TIMEOUT=>12,CURLOPT_SSL_VERIFYPEER=>true]);
$verifiedRaw=curl_exec($verify);$verifyStatus=(int)curl_getinfo($verify,CURLINFO_HTTP_CODE);curl_close($verify);
$google=json_decode((string)$verifiedRaw,true);
if($verifyStatus!==200||!is_array($google)||!hash_equals($clientId,(string)($google['aud']??''))||!in_array((string)($google['iss']??''),['accounts.google.com','https://accounts.google.com'],true)||(int)($google['exp']??0)<=time()||(string)($google['email_verified']??'')!=='true'||empty($google['sub'])||empty($google['email']))fail('Googleアカウント情報を検証できませんでした。');

try{
 require __DIR__.'/../task/lib.php';
 $db=db($config);
 $q=$db->prepare('SELECT * FROM users WHERE google_id=?');$q->execute([(string)$google['sub']]);$user=$q->fetch();
 if(!$user){
  $db->beginTransaction();
  $db->prepare('INSERT INTO users(google_id,email,username,icon) VALUES(?,?,?,?)')->execute([(string)$google['sub'],mb_strtolower((string)$google['email']),(string)($google['name']??'ユーザー'),(string)($google['picture']??'')]);
  $userId=(int)$db->lastInsertId();
  $db->prepare('INSERT INTO spaces(name,owner_id) VALUES(?,?)')->execute(['個人',$userId]);
  $spaceId=(int)$db->lastInsertId();
  $db->prepare("INSERT INTO space_members(space_id,user_id,role) VALUES(?,?,'owner')")->execute([$spaceId,$userId]);
  $db->commit();
 }else{
  $userId=(int)$user['id'];
  $db->prepare('UPDATE users SET email=?,username=?,icon=? WHERE id=?')->execute([mb_strtolower((string)$google['email']),(string)$user['username'],(string)($google['picture']??$user['icon']??''),$userId]);
 }
 session_regenerate_id(true);
 $_SESSION['uid']=$userId;
 $returnTo=(string)($_SESSION['account_return_to']??'/account/');
 unset($_SESSION['account_return_to']);
 if(!str_starts_with($returnTo,'/')||str_starts_with($returnTo,'//')||str_contains($returnTo,"\\")||preg_match('/[\r\n]/',$returnTo))$returnTo='/account/';
 header('Location: '.$returnTo);exit;
}catch(Throwable $e){
 if(isset($db)&&$db->inTransaction())$db->rollBack();
 fail('ログイン処理中にエラーが発生しました。時間をおいて再度お試しください。',500);
}
