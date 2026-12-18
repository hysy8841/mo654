<?php
declare(strict_types=1);
ini_set('session.use_strict_mode','1');
session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
session_start();
date_default_timezone_set('Asia/Tokyo');
$config=require dirname(__DIR__,2).'/config.php';
require dirname(__DIR__,2).'/lib.php';
require dirname(__DIR__,2).'/calendar_sync.php';
function calendarFail(string $message): never { http_response_code(400);echo htmlspecialchars($message,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');exit; }
$state=(string)($_GET['state']??'');$expected=(string)($_SESSION['calendar_oauth_state']??'');$uid=(int)($_SESSION['uid']??0);$spaceId=(int)($_SESSION['calendar_oauth_space']??0);
unset($_SESSION['calendar_oauth_state'],$_SESSION['calendar_oauth_space']);
if(!$uid||!$spaceId||!$state||!$expected||!hash_equals($expected,$state))calendarFail('認証状態を確認できませんでした。最初から接続してください。');
if(isset($_GET['error']))calendarFail('Googleカレンダーへのアクセスがキャンセルされました。');
$code=(string)($_GET['code']??'');if(!$code)calendarFail('Googleから認証コードを受け取れませんでした。');
$redirect='https://app.mo654.com/task/auth/google/calendar_callback.php';
$ch=curl_init('https://oauth2.googleapis.com/token');
curl_setopt_array($ch,[CURLOPT_POST=>true,CURLOPT_POSTFIELDS=>http_build_query(['code'=>$code,'client_id'=>$config['google_client_id'],'client_secret'=>$config['google_client_secret'],'redirect_uri'=>$redirect,'grant_type'=>'authorization_code']),CURLOPT_RETURNTRANSFER=>true,CURLOPT_TIMEOUT=>20,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_HTTPHEADER=>['Content-Type: application/x-www-form-urlencoded']]);
$raw=curl_exec($ch);$status=(int)curl_getinfo($ch,CURLINFO_HTTP_CODE);curl_close($ch);$tokens=json_decode((string)$raw,true);
if($status!==200||!is_array($tokens)||empty($tokens['refresh_token']))calendarFail('Googleトークンを取得できませんでした。Googleの権限画面で許可し、もう一度お試しください。');
try{
 $db=db($config);$q=$db->prepare('SELECT role FROM space_members WHERE space_id=? AND user_id=?');$q->execute([$spaceId,$uid]);if($q->fetchColumn()!=='owner')calendarFail('カレンダー接続はスペースのオーナーのみ行えます。');
 $db->saveCalendarToken($uid,['refresh_token'=>calendarEncrypt($config,(string)$tokens['refresh_token']),'access_token'=>!empty($tokens['access_token'])?calendarEncrypt($config,(string)$tokens['access_token']):'','expires_at'=>time()+(int)($tokens['expires_in']??3600),'scope'=>(string)($tokens['scope']??'')]);
 header('Location: /task/index.php?space='.$spaceId.'&calendar=connected');exit;
}catch(Throwable $e){calendarFail('接続情報を保存できませんでした：'.$e->getMessage());}
